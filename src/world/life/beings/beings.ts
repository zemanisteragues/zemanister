/**
 * The beings of one world: its herds (the instanced meshes of each people that lives or
 * visits there), the bands that live at its places, and the few that roam the open ground.
 *
 * A pack installs this with its world, outside any site:
 *
 *   const fence = makeFence(ctx, 'venus');
 *   const folk = await host.install('venus:beings', 'Waking the Drifters',
 *     (ctx) => createBeings(ctx, 'venus', { fence, species: [DRIFTER] }));
 *
 * That is cheap (a few empty instanced meshes), and it is what lets the world's loader compile
 * whatever the beings need before the visitor drives. The settlement's own beings are a band
 * made later, by its site (`declareSettlement`), and stepped by the site's system, so they
 * sleep with it. This system's own `update` only steps the roamers there are cells for.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import type { GameContext, StreamCell, StreamChunk, StreamLayer, System, WorldId } from '../../../types';
import type { Fence } from '../fence';
import { createKeepOff, type KeepOff } from '../keepoff';
import { createBand, type Band, type BandOptions, type SpotDef, type SpotKind } from './band';
import { createHerd, type Herd } from './herd';
import { buildSpecies, type BuiltSpecies } from './parts';
import type { SpeciesDef } from './species';

/** One people on this world, and how it is drawn here. */
export interface SpeciesEntry {
  def: SpeciesDef;
  /** Most of them alive at once on this world. Default 24. */
  capacity?: number;
  /**
   * Limbs and ornament baked into the body: one draw call (two with what glows) for a people
   * of which only one or two are about, such as visitors. They still walk, hop, turn and
   * greet; their limbs do not swing.
   */
  merged?: boolean;
  /** False: they cast no shadow (one draw call fewer per people where there are shadows). Default true. */
  shadow?: boolean;
}

export interface BeingsOptions {
  /** The world's fence (fence.ts): the same one the plants use. */
  fence: Fence;
  species: readonly (SpeciesDef | SpeciesEntry)[];
}

/** A band, by the peoples in it instead of their herds. */
export interface BandSpec extends Omit<BandOptions, 'members' | 'keepOff'> {
  members: readonly { species: SpeciesDef | string; count: number }[];
  /** The place's own footprints to walk round. Default: none (open ground). */
  keepOff?: KeepOff;
}

export interface RoamOptions {
  species: SpeciesDef | string;
  /** They roam round this point. Default: the world's settlement. */
  around?: readonly [number, number];
  /** Between these distances from it, metres. Default 30 and 110. */
  inner?: number;
  outer?: number;
  /** How many of them. Default 2. */
  count?: number;
  /** Stream distances of the layer, metres. Default 120 and 170. */
  near?: number;
  far?: number;
}

export interface BeingsStats {
  /** Alive, over all herds. */
  beings: number;
  /** Instanced meshes with something to draw, and those of them that also go into the shadow pass. */
  meshes: number;
  casters: number;
  /** Triangles of everyone alive. */
  triangles: number;
  /** Roamers there are cells for right now. */
  roamers: number;
}

export interface Beings extends System {
  readonly world: WorldId;
  readonly fence: Fence;
  /** The herd of one people, by its def or its id. Throws for a people this world was not given. */
  herd(species: SpeciesDef | string): Herd;
  /**
   * A band of them living at a place. Whoever makes it steps it (`band.update`) and disposes
   * of it: the system of the site it belongs to.
   */
  band(spec: BandSpec): Band;
  /** The few that wander the open ground: a cell layer of `ctx.stream`. Returns its removal. */
  roam(opts: RoamOptions): () => void;
  /** The cell layers `roam` registered (for a test that builds a cell by hand). */
  readonly layers: readonly StreamLayer[];
  stats(): BeingsStats;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** What a roamer does on its patch, in turn. */
const ROAM_KINDS: readonly SpotKind[] = ['gaze', 'idle', 'tend', 'rest', 'idle'];

function hash(a: number, b: number, c: number, d: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) ^ Math.imul(c + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39) ^ d;
  return (h ^ (h >>> 16)) >>> 0;
}

function textHash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function createBeings(ctx: GameContext, world: WorldId, opts: BeingsOptions): Beings {
  const def = WORLDS[world];
  const fence = opts.fence;
  const root = new THREE.Group();
  root.name = `beings:${world}`;
  ctx.scene.add(root);

  const built: BuiltSpecies[] = [];
  const herds = new Map<string, Herd>();
  for (const item of opts.species) {
    const entry: SpeciesEntry = 'def' in item ? item : { def: item };
    if (herds.has(entry.def.id)) continue;
    const species = buildSpecies(entry.def, ctx.quality.settings.detail, entry.merged === true);
    built.push(species);
    herds.set(entry.def.id, createHerd(root, species, Math.max(1, entry.capacity ?? 24), ctx.reducedMotion, entry.shadow !== false));
  }

  const herdOf = (species: SpeciesDef | string): Herd => {
    const id = typeof species === 'string' ? species : species.id;
    const herd = herds.get(id);
    if (!herd) throw new Error(`[zemanister] ${world} has no herd of "${id}": list the people in createBeings`);
    return herd;
  };

  const roamers = new Set<Band>();
  const layers: StreamLayer[] = [];
  const removals: (() => void)[] = [];
  const open = createKeepOff(fence);

  function roam(roamOpts: RoamOptions): () => void {
    const herd = herdOf(roamOpts.species);
    const around = roamOpts.around ?? def.life.settlement?.center ?? def.center;
    const inner = roamOpts.inner ?? 30;
    const outer = roamOpts.outer ?? 110;
    const want = roamOpts.count ?? 2;
    const size = ctx.stream.cell;
    const id = `${world}:roamers:${herd.species.def.id}`;
    const salt = textHash(id);
    const reach = herd.species.radius + 1;

    /** Cell key to the patch a roamer lives on there. Worked out once, the first time a cell is asked for. */
    let chosen: Map<number, { x: number; z: number }> | null = null;
    const keyOf = (ix: number, iz: number): number => (ix + 512) * 1024 + (iz + 512);
    const resolve = (): Map<number, { x: number; z: number }> => {
      const found = new Map<number, { x: number; z: number }>();
      const candidates: { ix: number; iz: number; rank: number }[] = [];
      const span = Math.ceil((outer + size) / size);
      const ax = Math.floor((around[0] - def.center[0]) / size);
      const az = Math.floor((around[1] - def.center[1]) / size);
      for (let ix = ax - span; ix <= ax + span; ix++) {
        for (let iz = az - span; iz <= az + span; iz++) {
          const x = def.center[0] + (ix + 0.5) * size;
          const z = def.center[1] + (iz + 0.5) * size;
          const distance = Math.hypot(x - around[0], z - around[1]);
          if (distance < inner || distance > outer) continue;
          if (Math.hypot(x - def.center[0], z - def.center[1]) > def.radius - 12) continue;
          candidates.push({ ix, iz, rank: hash(def.seed, ix, iz, salt) });
        }
      }
      candidates.sort((a, b) => a.rank - b.rank);
      for (const cell of candidates) {
        if (found.size >= want) break;
        // Its patch: free ground near a point of the cell that is the cell's own, away from the edges.
        const u = 0.25 + ((cell.rank & 0xff) / 255) * 0.5;
        const v = 0.25 + (((cell.rank >>> 8) & 0xff) / 255) * 0.5;
        const spot = fence.nearest(def.center[0] + (cell.ix + u) * size, def.center[1] + (cell.iz + v) * size, reach + 4, 12);
        if (spot) found.set(keyOf(cell.ix, cell.iz), spot);
      }
      return found;
    };

    const layer: StreamLayer = {
      id,
      world,
      near: roamOpts.near ?? 120,
      far: roamOpts.far ?? 170,
      build(cell: StreamCell): StreamChunk | null {
        chosen ??= resolve();
        const patch = chosen.get(keyOf(cell.ix, cell.iz));
        if (!patch) return null;
        // A few places on its patch to stand at, the same every time the cell is built.
        const spots: SpotDef[] = [];
        let state = (cell.seed ^ salt) >>> 0;
        const next = (): number => {
          state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
          return state / 4294967296;
        };
        for (let tries = 0; tries < 16 && spots.length < 5; tries++) {
          const angle = next() * Math.PI * 2;
          const distance = 2 + next() * 7;
          const x = patch.x + Math.cos(angle) * distance;
          const z = patch.z + Math.sin(angle) * distance;
          if (!fence.clear(x, z, reach)) continue;
          spots.push({ x, z, kind: ROAM_KINDS[spots.length % ROAM_KINDS.length], faceAt: [patch.x, patch.z] });
        }
        if (spots.length === 0) spots.push({ x: patch.x, z: patch.z, kind: 'gaze' });
        const band = createBand(ctx, {
          members: [{ herd, count: 1 }],
          keepOff: open,
          center: [patch.x, patch.z],
          radius: 10,
          spots,
          seed: cell.seed ^ salt,
        });
        roamers.add(band);
        return {
          dispose() {
            roamers.delete(band);
            band.dispose();
          },
        };
      },
    };
    layers.push(layer);
    const remove = ctx.stream.add(layer);
    const off = (): void => {
      remove();
      const at = layers.indexOf(layer);
      if (at >= 0) layers.splice(at, 1);
    };
    removals.push(off);
    return off;
  }

  return {
    world,
    fence,
    herd: herdOf,
    band(spec) {
      return createBand(ctx, {
        ...spec,
        keepOff: spec.keepOff ?? open,
        members: spec.members.map((member) => ({ herd: herdOf(member.species), count: member.count })),
      });
    },
    roam,
    layers,
    stats() {
      const out: BeingsStats = { beings: 0, meshes: 0, casters: 0, triangles: 0, roamers: roamers.size };
      for (const herd of herds.values()) {
        out.beings += herd.count;
        out.triangles += herd.count * herd.species.triangles;
        for (const mesh of herd.meshes) {
          if (!mesh.visible || mesh.count === 0) continue;
          out.meshes++;
          if (mesh.castShadow) out.casters++;
        }
      }
      return out;
    },
    update(dt, elapsed) {
      for (const band of roamers) band.update(dt, elapsed);
    },
    dispose() {
      for (const off of [...removals]) off();
      removals.length = 0;
      // A layer the stream did not empty for us still gives its beings back.
      for (const band of [...roamers]) band.dispose();
      roamers.clear();
      for (const herd of herds.values()) herd.dispose();
      herds.clear();
      for (const species of built) species.dispose();
      built.length = 0;
      root.removeFromParent();
    },
  };
}
