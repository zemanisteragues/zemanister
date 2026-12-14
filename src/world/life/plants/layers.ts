/**
 * The plants of one world as layers of the stream (contract/stream.ts, decision 12 C).
 *
 * `plantLayers(ctx, world, species)` gives two `StreamLayer`s to register with
 * `ctx.stream.add`, and is itself the `System` that keeps them alive (install it with
 * `host.install`, so it is stepped while its world is shown). `createPlants` does both.
 *
 *   the visual layer   every plant of a cell, as runs in the species' pooled meshes
 *                      (near 150, far 200, scaled with quality by the stream);
 *   the touch layer    `exact`, the cells within STREAM.touch of the rover: colliders for
 *                      'solid' trunks, and the plants the rover's hull is tested against each
 *                      frame to bend them, lift them, fold them or snap them.
 *
 * WHAT A CELL GROWS is a pure function of the cell's seed and the species: both layers ask
 * the same plan for a cell, and a cell released and built again holds the same plants in the
 * same places. Each species is tried on its own jittered lattice (its spacing follows from
 * its density), and a lattice point grows a plant if its patch noise, the fence and the
 * species' own rules all agree. What does not follow from the seed is kept beside it: a
 * plant that was snapped is remembered by its lattice point until the rover leaves the world,
 * and what a visitor planted is kept beside the cells, in a block per species that no cell holds.
 * At lower quality the same lattice is thinned (never the trunks: they are solid).
 *
 * STOOD BY HAND (`rootAt`, `standBy`, `shareMeshes`: for src/world/mark.ts, what a visitor
 * plants). `rootAt` asks one point what `grow` asks a lattice point: which species would take
 * root there. `standBy` stands one plant of a species now, in that species' own meshes: no
 * program, no material, and no draw call while a wild plant of its kind is in the same mesh.
 * It belongs to NO CELL (the stream neither builds nor releases it, a cell planned again does
 * not forget it); it is placed by `stand`, judged a species at a time as a cell is (hidden out
 * of view and beyond the edge of what is built), bent by the springs and snapped by `snap`
 * like any plant, with three differences: one that is `tender` never snaps, a 'solid' one has
 * no collider until it has SAPLING metres of trunk AND SAPLING_TALL metres of height, and a
 * snapped one is remembered on itself until `mend`. At most BY_HAND of one species. They are
 * packed before the cells' runs, so on a trip between worlds they are the last the stream's
 * share thins away. With nothing stood by hand every mesh holds what it held and `digest()`
 * answers what it did.
 *
 * A CELL IS BUILT IN PIECES of about a millisecond (`sliced`, world/life/fence.ts): the
 * fence's part of the cell, then the plan a row of a species' lattice at a time, then the
 * trunks' colliders. The plan is one piece of work whichever layer asked for it first: both
 * layers hold it, and whichever of them the stream calls gives it its next piece.
 *
 * WHAT IS DRAWN. Each frame a cell is judged from the camera: hidden when out of view, in its
 * full shape within about 70 m, in its simple shape beyond. The runs of the cells in view are
 * packed end to end into the species' two meshes whenever that changes, so draw calls never
 * grow with the planted area (two per species; one for a species with no simple shape; one
 * more in the shadow pass for a species that casts) and triangles follow what is in view.
 * A species with no simple shape (small plants, by default) grows out of the ground as the
 * camera comes within that distance; everything grows in at the edge of what the stream has
 * built, so nothing pops. On a trip between worlds each mesh draws only the stream's share of
 * what is packed into it (`followPoolShare`): whole up to 60 m, none from 110 m.
 *
 * List the big species first: the smaller ones then keep off their trunks.
 */
import * as THREE from 'three';
import { NO_GROUND, STREAM, WORLDS } from '../../../config';
import { ringNear } from '../../../contract/ring';
import { followPoolShare } from '../../../core/stream/pool';
import type { GameContext, GameEvents, StreamCell, StreamChunk, StreamLayer, SurfaceKind, System, TerrainWorldApi, WorldId } from '../../../types';
import { makeFence, sliceDue, sliced, type Fence } from '../fence';
import { FULL as FULL_SHAPE, LIGHT as LIGHT_SHAPE, SIMPLE as SIMPLE_SHAPE, shapeGeometry } from './archetypes';
import { createBursts } from './burst';
import { plantMaterial, plantSetUniforms, type PlantMaterial } from './material';
import { Pool, makeBlock, sealBlock, type Block } from './pool';
import { hash3, hashString, patchNoise } from './rand';
import { regionsOf, type Region } from './regions';
import { enrol } from './roster';
import type { PlantKind, PlantSpecies, PlantSpot } from './species';

export interface PlantOptions {
  /** The world's fence. Default: one made here from the world's data. Share one with the beings. */
  fence?: Fence;
  /** The visual layer's distances before quality scaling. Default 150 and 200. */
  near?: number;
  far?: number;
  /** A cell nearer than this is drawn in full shape. Default 70. */
  lod?: number;
  /** The heading the wind blows towards, radians. Default: one that follows from the world's seed. */
  wind?: number;
  /** Scales every species' density (the lab's dense planting). Default 1. */
  density?: number;
  /** Added to every species' margin from fenced ground, metres. Default 0. */
  margin?: number;
  /** Prefix of the layers' ids. Default '<world>:plants'. */
  id?: string;
  /**
   * The share of `near` in force right now. Default: `ctx.stream.stats().reach`. Whoever
   * drives the layers with a loop of their own says what that loop does.
   */
  reach?(): number;
}

export interface PlantStats {
  /** Cells drawn from, cells the rover can touch, cells whose plan is held. */
  cells: number;
  touchCells: number;
  plans: number;
  /** Plants standing in the cells held, drawn or not. */
  standing: number;
  /** Plants in the meshes now, by level of detail, and the triangles and draw calls that is. */
  near: number;
  far: number;
  triangles: number;
  drawCalls: number;
  /** One line per species. */
  species: { id: string; near: number; far: number; triangles: number; drawCalls: number; capacity: number }[];
  /**
   * Milliseconds to plan a cell, all its pieces together: the last, the mean, the worst; how
   * many were planned, and how many of those took over a millisecond. `piece` is the longest
   * single piece of any of them.
   */
  fill: { last: number; mean: number; worst: number; count: number; slow: number; piece: number };
  /**
   * Milliseconds since the last `stats()`: of one frame's touch tests and springs; of one
   * packing of the meshes (and how many there were); of one whole `update`.
   */
  touch: { mean: number; worst: number };
  pack: { mean: number; worst: number; count: number };
  frame: { mean: number; worst: number; frames: number };
  /** Blocks of plant data made since the start: flat once every reachable cell has been seen. */
  blocks: number;
  colliders: number;
  bending: number;
  snapped: number;
  chips: number;
}

/** One plant stood by hand after the layers were made: see `PlantLayers.standBy`. */
export interface PlantByHand {
  readonly species: PlantSpecies;
  /** Its root as it stands (let into a slope like any plant), scene coordinates. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The heading it stands at, radians: the one it was given, or the one its species' `face` gave it. */
  readonly heading: number;
  /** Its height now, metres, and the radius of its trunk (0 for a species that is not 'solid'). */
  readonly height: number;
  readonly trunk: number;
  /** Its trunk has a collider: a 'solid' species with SAPLING metres of trunk AND SAPLING_TALL metres of height. Until then it is a sapling and lies over under the rover. */
  readonly firm: boolean;
  /** It gives way under the rover whatever its species does (it never snaps): what was just planted. */
  readonly tender: boolean;
  /** It was snapped: it draws nothing and nothing touches it until `mend`. */
  readonly broken: boolean;
  /** Would it have a collider at this size? For whoever must not grow one into the rover. */
  firmAt(size: number): boolean;
  /** Give it another size (the shape's scale, as `PlantSpot.size`) and, if given, say whether it is still tender. It is stood again; its collider follows. */
  resize(size: number, tender?: boolean): void;
  /** Stand it again after a snap. */
  mend(): void;
  /** Take it away, with its collider. */
  remove(): void;
}

export interface PlantLayers extends System {
  readonly world: WorldId;
  /** The visual layer and the touch layer: register both with `ctx.stream.add`. */
  readonly layers: readonly [StreamLayer, StreamLayer];
  readonly fence: Fence;
  readonly species: readonly PlantSpecies[];
  /** Turn the wind: the heading it blows towards, radians. Plants that face the wind keep the heading they grew with. */
  setWind(heading: number): void;
  /** Brightness of one species' self-lit parts (1 is as built). */
  setGlow(speciesId: string, gain: number): void;
  /** Every snapped plant stands again. */
  regrow(): void;
  /**
   * Does a 'solid' plant stand within `radius` metres of (x, z)? Answers only for cells that
   * are built (within reach of the rover), and for what was stood by hand (`standBy`, a
   * sapling included: it will be a trunk); false elsewhere.
   */
  trunkNear(x: number, z: number, radius: number): boolean;
  /**
   * Which of this world's species would take root at (x, z): the first in the list's order (the
   * big ones first) whose own rules of WHERE it grows hold there: the fence at the species'
   * margin and everything its `where` says but `density` and `clumps`. Null where there is no
   * ground, where none would, and within a trunk's berth. Only species that grow by themselves
   * are answered with (one that stands on spots alone is the pack's to stand). For what a visitor
   * plants (src/world/mark.ts). THE SAME TESTS, IN THE SAME ORDER, AS `grow` MAKES FOR A LATTICE
   * POINT: keep the two the same by hand. Not for every frame.
   */
  rootAt(x: number, z: number): PlantSpecies | null;
  /**
   * Stand one plant by hand, now: what a visitor planted. It is asked no rule and no fence (ask
   * `rootAt` first). It stands in its species' own meshes, so it adds no program or material,
   * and no draw call while a wild plant of its species is in the same mesh; it sways, leans and
   * strains as its species does; it is judged as a cell is (hidden out of view and beyond the
   * edge of what is built; in the full shape while any hand-stood plant of its species in view
   * is within the LOD distance of the camera, in the simple shape beyond); and it is touched as
   * its species is: it bends, folds, lifts, snaps (and stays snapped until `mend`) or, with a
   * trunk of SAPLING metres and a height of SAPLING_TALL, stops the rover. `tender`: it never
   * snaps, it gives way. It belongs to NO CELL: the stream neither builds nor releases it, and
   * it is gone only by `remove` or with the layers. `size` is not held to the species' range;
   * `heading`, radians (left out: the way its species faces, as a wild one would); `tint`
   * 0 … 1 picks among the species' tints. Null for a species that is not this world's, and
   * beyond BY_HAND of one.
   */
  standBy(speciesId: string, spot: { x: number; z: number; size: number; heading?: number; tint?: number; tender?: boolean }): PlantByHand | null;
  /**
   * While on, what stands by hand opens no shadow caster of its own: a species' hand-stood
   * plants are packed into whichever of its two meshes holds a wild run in that packing, in
   * the other shape if need be; where neither does they open the far mesh (the near one, with
   * its shadow off, for a species that has no far one): one draw call, none in the shadow
   * pass. They are never left undrawn. For a view with next to no draw call to spare
   * (contract/mark.ts, `MARK.tight`).
   */
  shareMeshes(on: boolean): void;
  stats(): PlantStats;
  /**
   * Every plant standing in the cells that are built: its species, where its root is, how near
   * the rover must come to touch it, how tall it is. For checks and for a pack that wants to
   * know what stands round a point; not for every frame.
   */
  forEach(visit: (species: PlantSpecies, x: number, y: number, z: number, reach: number, tall: number) => void): void;
  /**
   * A lab aid: hold every standing plant of one species as if the rover were pushing it, leant
   * by (leanX, leanZ) and lifted or folded by `raise`; they come back by themselves.
   */
  preview(speciesId: string, leanX: number, leanZ: number, raise: number): void;
  /**
   * A number per held cell that changes if any plant in it stands elsewhere, is another size or
   * is turned another way: for checking that a cell built again is the cell it was.
   */
  digest(): Record<string, number>;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/* ---------------------------------------------------------------- numbers */

const NEAR = 150;
const FAR = 200;
const LOD = 70;
/** A cell goes back to its simple shape this much further out than it left it: no flicker on the line. */
const LOD_BACK = 8;
/** Cells this near are drawn whatever the camera sees: their shadows fall into the picture. */
const KEEP = 28;
/** The frustum is a frame old when the cells are judged: their boxes are this much larger. */
const SLACK = 10;
/** A camera above this is looking at the whole map: everything in its simple shape. */
const HIGH_VIEW = 70;
/** A cell is cut into this many squares a side for the touch tests. */
const BUCKETS = 8;
/** The most plants of one species in one cell: a lattice no finer than 1.5 m. */
const MAX_PER_CELL = 1024;
/** Height of the rover's origin above the bottoms of its wheels, metres. */
const RIDE = 0.9;
/** Plants that can be bent at one time. */
const SPRINGS = 192;
/** No plant's touch radius is larger than this. */
const MAX_REACH = 1.6;
/** A snap is heard at most this often, seconds. */
const SNAP_GAP = 0.07;
/** The stream looks for ground in a cell on a grid this fine, metres (core/stream.ts). */
const GROUND_PROBE = 4;
/** A plant stood by hand over no ground is built with a cell of ground at most this many cells away. */
const SPOT_REACH = 2;
/** A foot narrower than this, metres, is not let into a slope: nothing of it shows. */
const FOOT = 0.12;
/** The most plants of one species that may be stood by hand after the layers were made (`standBy`): contract/mark.ts keeps a world's seeds under it. */
const BY_HAND = 8;
/** A 'solid' plant stood by hand is a sapling while its trunk is thinner than this, metres … */
const SAPLING = 0.12;
/** … or while it is lower than this, metres: it has no collider and gives way under the rover as a small plant does. (A bottle's `trunk` is its belly and a streamer tree's its planter: thickness alone makes a knee-high bulb solid.) */
const SAPLING_TALL = 1.2;

const HIDDEN = 0;
const FULL = 1;
const SIMPLE = 2;

interface Kind extends PlantKind {
  readonly pool: Pool;
  readonly material: PlantMaterial;
  /** Lattice step, metres; 0 for a species that only stands on spots. */
  readonly spacing: number;
  readonly tints: readonly THREE.Color[];
  readonly regions: readonly Region[] | null;
  readonly barred: readonly Region[] | null;
  readonly spots: Map<number, PlantSpot[]> | null;
  readonly burst: THREE.Color;
}

/** One cell's plants. Shared by the visual and the touch layer; reused. */
interface Plan {
  key: number;
  cell: StreamCell;
  refs: number;
  drawn: boolean;
  touched: boolean;
  /** One block per species, in the species' order. */
  blocks: Block[];
  total: number;
  box: THREE.Box3;
  state: number;
  /** Where each species' run starts in the mesh it is packed into; -1 when it is in none. */
  offset: Int32Array;
  bucketStart: Uint16Array;
  bucketItems: Uint32Array;
  buckets: boolean;
  /** The planning of it while that is under way; null once it is whole. */
  work: Generator<void, void, void> | null;
  /** Milliseconds its planning has taken so far. */
  ms: number;
}

/** Trunks grown so far in a cell being planned: later species keep off them. */
interface Trunks {
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly r: Float32Array;
  n: number;
}

const cellKey = (ix: number, iz: number): number => (ix + 512) * 1024 + (iz + 512);

const _frustum = new THREE.Frustum();
const _ball = new THREE.Sphere();
const _view = new THREE.Matrix4();
const _color = new THREE.Color();
const _spot = { x: 0, y: 0, z: 0 };
const _impact: GameEvents['physics:impact'] = { kind: 'soft', other: 'ground', force: 0, position: new THREE.Vector3() };

export function plantLayers(ctx: GameContext, world: WorldId, list: readonly PlantSpecies[], options: PlantOptions = {}): PlantLayers {
  const def = WORLDS[world];
  const [cx, cz] = def.center;
  const size = STREAM.cell;
  const fence = options.fence ?? makeFence(ctx, world);
  const prefix = options.id ?? `${world}:plants`;
  const densityScale = options.density ?? 1;
  const extraMargin = options.margin ?? 0;
  const nearRange = options.near ?? NEAR;
  const farRange = Math.max(options.far ?? FAR, nearRange + size);
  const lodRange = options.lod ?? LOD;
  const regions = regionsOf(world);
  const shared = plantSetUniforms();
  let wind = options.wind ?? ((def.seed % 628) / 100);
  shared.uWind.value.set(-Math.sin(wind), -Math.cos(wind));

  const group = new THREE.Group();
  group.name = `plants:${world}`;
  // Its meshes hold plants all round the camera; the far-cull has nothing to judge them by.
  group.userData.selfCulled = true;
  group.matrixAutoUpdate = false;
  ctx.worlds.root(world).add(group);

  /* ---------------------------------------------------------------- kinds */

  let detail = ctx.quality.settings.detail;
  /** Share of a species' lattice points that grow at this quality. Trunks are never thinned: they are solid. */
  const shareOf = (kind: PlantKind): number => (kind.touch === 'solid' ? 1 : Math.min(1, 0.4 + 0.6 * detail));

  /**
   * Does the stream ever build this cell? It hands a layer no cell that lies outside the
   * world's radius or holds no ground (it looks on a 4 m grid; the same is done here).
   */
  const built = new Map<number, boolean>();
  const groundKnown = typeof ctx.terrain?.has === 'function' ? ctx.terrain.has(world) : ctx.terrain !== undefined;
  function isBuilt(ix: number, iz: number): boolean {
    const key = cellKey(ix, iz);
    let known = built.get(key);
    if (known === undefined) {
      known = false;
      const x0 = cx + ix * size;
      const z0 = cz + iz * size;
      const dx = Math.max(x0 - cx, 0, cx - x0 - size);
      const dz = Math.max(z0 - cz, 0, cz - z0 - size);
      if (Math.hypot(dx, dz) < def.radius) {
        const n = Math.ceil(size / GROUND_PROBE);
        const pitch = size / n;
        for (let j = 0; j < n && !known; j++) {
          for (let i = 0; i < n && !known; i++) known = ctx.terrain.surfaceAt(x0 + (i + 0.5) * pitch, z0 + (j + 0.5) * pitch) !== 'void';
        }
      }
      built.set(key, known);
    }
    return known;
  }
  /**
   * The cell a plant stood by hand is built with: its own, or, where the stream never builds
   * that one (kelp hanging past a deck's edge, over nothing), the nearest cell it does build.
   */
  function spotCell(x: number, z: number): number {
    const ix = Math.floor((x - cx) / size);
    const iz = Math.floor((z - cz) / size);
    if (!groundKnown || isBuilt(ix, iz)) return cellKey(ix, iz);
    let best = -1;
    let nearest = Infinity;
    for (let dz = -SPOT_REACH; dz <= SPOT_REACH; dz++) {
      for (let dx = -SPOT_REACH; dx <= SPOT_REACH; dx++) {
        if ((dx === 0 && dz === 0) || !isBuilt(ix + dx, iz + dz)) continue;
        const x0 = cx + (ix + dx) * size;
        const z0 = cz + (iz + dz) * size;
        const distance = Math.hypot(Math.max(x0 - x, 0, x - x0 - size), Math.max(z0 - z, 0, z - z0 - size));
        if (distance < nearest) {
          nearest = distance;
          best = cellKey(ix + dx, iz + dz);
        }
      }
    }
    if (best < 0) {
      console.warn(`[zemanister] plants: a spot at (${x.toFixed(1)}, ${z.toFixed(1)}) on ${world} has no ground within ${SPOT_REACH * size} m: it is never built`);
      return cellKey(ix, iz);
    }
    return best;
  }

  const kinds: Kind[] = list.map((species, index) => {
    const shape = species.shape;
    const maxSize = Math.max(species.size[0], species.size[1]);
    const tall = shape.height * (species.size[0] + species.size[1]) * 0.5;
    const give = species.give ?? 'lean';
    const density = Math.max(0, (species.where?.density ?? 0) * densityScale);
    let spacing = density > 0 ? Math.sqrt(100 / density) : 0;
    if (spacing > 0) spacing = Math.max(spacing, size / (Math.sqrt(MAX_PER_CELL) - 1));

    let spots: Map<number, PlantSpot[]> | null = null;
    let mostSpots = 0;
    if (species.spots && species.spots.length > 0) {
      spots = new Map();
      for (const spot of species.spots) {
        const key = spotCell(spot.x, spot.z);
        const here = spots.get(key);
        if (here) here.push(spot);
        else spots.set(key, [spot]);
      }
      for (const here of spots.values()) mostSpots = Math.max(mostSpots, here.length);
    }
    const lattice = spacing > 0 ? Math.ceil(size / spacing) + 1 : 0;
    const perCell = Math.max(1, Math.min(MAX_PER_CELL + mostSpots, lattice * lattice + mostSpots));

    const far = species.far ?? tall >= 1;
    const shadow = species.shadow ?? tall >= 1.5;
    const salt = hashString(`${world}:${species.id}`);
    const speed = species.sway?.speed ?? shape.swaySpeed ?? Math.min(3.2, Math.max(0.8, 2.4 / Math.sqrt(Math.max(0.2, shape.height))));
    const material = plantMaterial(
      shared,
      {
        height: shape.height,
        swayAmount: species.sway?.amount ?? shape.sway * 0.075 * Math.max(0.6, shape.height),
        swaySpeed: speed,
        swayBias: species.sway?.bias ?? shape.swayBias ?? 0.15,
        swayMix: species.sway?.mix ?? shape.swayMix ?? [1, 0.35, 0.1],
        fold: give === 'fold',
        head: shape.head ?? 0.7,
        glow: species.finish?.glow ?? 1,
        roughness: species.finish?.roughness ?? 0.85,
        metalness: species.finish?.metalness ?? 0,
        nearOnly: !far,
      },
      ctx.reducedMotion,
    );
    const pool = new Pool(
      group,
      `plants:${species.id}`,
      material,
      // A tree is worth its full shape; of small plants there are hundreds, and they get the light one.
      shapeGeometry(shape, (species.detail ?? (tall >= 1.6 ? 'full' : 'light')) === 'full' ? FULL_SHAPE : LIGHT_SHAPE, salt),
      far ? shapeGeometry(shape, SIMPLE_SHAPE, salt) : null,
      perCell,
      shadow && ctx.quality.settings.shadows,
    );
    const named = (ids: readonly string[] | undefined): Region[] | null => {
      if (!ids) return null;
      const out: Region[] = [];
      for (const id of ids) {
        const region = regions.get(id);
        if (region) out.push(region);
        // A misspelt id would otherwise grow nothing, or everything, without a word.
        else console.warn(`[zemanister] plants: "${species.id}" names "${id}", which is no landform or deck of ${world}`);
      }
      return out;
    };
    const found = named(species.where?.within);
    const barred = named(species.where?.outside);
    return {
      species,
      index,
      salt,
      shape,
      touch: species.touch,
      give,
      snapSpeed: species.snapSpeed ?? 2.5,
      spring: species.spring ?? 5,
      hold: species.hold ?? (give === 'lift' ? 1.6 : give === 'fold' ? 2.5 : 0),
      margin: (species.where?.margin ?? shape.spread * maxSize * 0.6 + 1) + extraMargin,
      follow: species.follow ?? (tall >= 2 ? 0 : 0.5),
      squash: species.squash ?? 0.12,
      vary: species.vary ?? 0.1,
      faceJitter: species.faceJitter ?? 0.2,
      shadow,
      far,
      maxSize,
      pool,
      material,
      spacing,
      tints: (species.tints ?? []).map((tint) => new THREE.Color(tint)),
      regions: found,
      barred: barred && barred.length > 0 ? barred : null,
      spots,
      burst: new THREE.Color(species.burst ?? shape.color),
    };
  });

  /* ---------------------------------------------------------------- plans */

  const plans = new Map<number, Plan>();
  const spare: Plan[] = [];
  const drawn: Plan[] = [];
  const touching: Plan[] = [];
  /** Snapped plants by cell: species index and lattice point. Forgotten when the rover leaves the world. */
  const snapped = new Map<number, Set<number>>();
  let snappedCount = 0;
  let colliderCount = 0;
  let packDirty = true;
  /** Every chunk handed to the stream and not yet given back. */
  const chunks = new Set<StreamChunk>();

  const fillStats = { last: 0, sum: 0, worst: 0, count: 0, slow: 0, piece: 0 };
  const touchStats = { sum: 0, worst: 0, frames: 0 };
  const packStats = { sum: 0, worst: 0, count: 0 };
  const frameStats = { sum: 0, worst: 0, frames: 0 };

  // A set of trunks per cell being planned: several can be under way at one time, each between two of its pieces.
  const spareTrunks: Trunks[] = [];

  /* ------------------------------------------------------- stood by hand */

  /** One plant stood by hand (`standBy`). `at`: where it is in its species' hand block, -1 while it stands over no ground. */
  interface Hand {
    kind: Kind;
    x: number;
    z: number;
    size: number;
    heading: number;
    tint: number;
    tender: boolean;
    snapped: boolean;
    at: number;
    collider: ReturnType<GameContext['physics']['addStatic']> | null;
  }
  const hand: Hand[] = [];
  const noTrunks: Trunks = { x: new Float32Array(0), z: new Float32Array(0), r: new Float32Array(0), n: 0 };
  /** The hand blocks as a plan that no cell holds: the springs, `snap` and the packing treat it as one. Its `state` stays FULL: a spring writes to the near mesh only while `offset` says its block is in it. */
  const byHand: Plan = {
    key: -1,
    cell: { world, ix: 0, iz: 0, x: cx, z: cz, size: 0, seed: 0 },
    refs: 1,
    drawn: true,
    touched: true,
    blocks: kinds.map(() => makeBlock(BY_HAND)),
    total: 0,
    box: new THREE.Box3(),
    state: FULL,
    offset: new Int32Array(kinds.length).fill(-1),
    bucketStart: new Uint16Array(BUCKETS * BUCKETS + 1),
    bucketItems: new Uint32Array(0),
    buckets: true,
    work: null,
    ms: 0,
  };
  /** HIDDEN, FULL or SIMPLE per species: whether its hand-stood plants are in the picture, and in which shape. `handSeen` is the same being worked out. */
  const handState = new Uint8Array(kinds.length);
  const handSeen = new Uint8Array(kinds.length);
  /** `shareMeshes`: what stands by hand opens no shadow caster of its own. */
  let handShares = false;
  /** 1 per species whose near mesh is open for its hand-stood plants alone while `handShares` is on: it casts no shadow then. */
  const handAlone = new Uint8Array(kinds.length);

  /** The world's own ground, where it is built: asking it directly saves the search for the world on every call. */
  const ownGround = (): TerrainWorldApi | null => {
    try {
      const ground = ctx.terrain.of(world);
      return ground.world === world ? ground : null;
    } catch {
      return null;
    }
  };
  let heightAt = (x: number, z: number): number => ctx.terrain.heightAt(x, z);
  let surfaceAt = (x: number, z: number): SurfaceKind => ctx.terrain.surfaceAt(x, z);
  let craters: readonly { readonly x: number; readonly z: number; readonly radius: number }[] = [];
  let lookedUp: TerrainWorldApi | null = null;
  /** Point the lookups at the world's own ground once it is there (and again if it is ever rebuilt). */
  const resolveGround = (): void => {
    const ground = ownGround();
    if (ground === lookedUp) return;
    lookedUp = ground;
    heightAt = ground ? (x, z) => ground.heightAt(x, z) : (x, z) => ctx.terrain.heightAt(x, z);
    surfaceAt = ground ? (x, z) => ground.surfaceAt(x, z) : (x, z) => ctx.terrain.surfaceAt(x, z);
    craters = ground ? ground.craters : [];
  };

  /**
   * Stand one plant in `block`. Returns false when the block is full. `rooted`: its root was
   * put on the ground here (not at a height the pack gave), so it may be let into the ground.
   */
  function stand(kind: Kind, block: Block, trunks: Trunks, x: number, y: number, z: number, scale: number, squash: number, yaw: number, tint: number, bright: number, tag: number, dead: boolean, rooted: boolean): boolean {
    const k = block.n;
    if (k >= block.capacity) return false;
    const species = kind.species;
    // Which way is up for it: plumb, square to the slope, or leaning as the species does.
    let ux = 0;
    let uy = 1;
    let uz = 0;
    // Radius of what meets the ground: on a slope a plumb foot hangs in the air on its downhill side.
    const foot = rooted ? kind.shape.trunk * scale : 0;
    if (kind.follow > 0 || foot >= FOOT) {
      // The slope under it from two more heights: enough for something that only leans with the ground.
      const sx = (heightAt(x + 0.7, z) - y) / 0.7;
      const sz = (heightAt(x, z + 0.7) - y) / 0.7;
      if (Math.abs(sx) < 2 && Math.abs(sz) < 2) {
        if (kind.follow > 0) {
          const flat = 1 / Math.sqrt(sx * sx + 1 + sz * sz);
          ux = -sx * flat * kind.follow;
          uy = 1 - kind.follow + flat * kind.follow;
          uz = -sz * flat * kind.follow;
        }
        // Down it goes until its downhill side meets the ground, as far as it does not lean with the slope.
        if (foot >= FOOT) y -= Math.min(foot * Math.sqrt(sx * sx + sz * sz) * (1 - kind.follow), kind.shape.height * scale * 0.25);
      }
    }
    if (species.lean) {
      let dx: number;
      let dz: number;
      let angle: number;
      if (species.lean.toward === 'center') {
        dx = cx - x;
        dz = cz - z;
        const distance = Math.hypot(dx, dz) || 1;
        dx /= distance;
        dz /= distance;
        const from = species.lean.from ?? 0;
        const to = species.lean.to ?? def.radius;
        const t = Math.min(1, Math.max(0, (distance - from) / Math.max(1, to - from)));
        angle = species.lean.near + (species.lean.far - species.lean.near) * t;
      } else {
        dx = -Math.sin(wind);
        dz = -Math.cos(wind);
        angle = species.lean.near;
      }
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      ux = ux * cos + dx * sin;
      uy = uy * cos;
      uz = uz * cos + dz * sin;
    }
    const length = Math.hypot(ux, uy, uz) || 1;
    ux /= length;
    uy /= length;
    uz /= length;
    // Its back (+Z of the shape), as near to the heading as the up vector allows; then its right.
    let bx = Math.sin(yaw);
    let by = 0;
    let bz = Math.cos(yaw);
    const along = bx * ux + by * uy + bz * uz;
    bx -= along * ux;
    by -= along * uy;
    bz -= along * uz;
    const back = Math.hypot(bx, by, bz) || 1;
    bx /= back;
    by /= back;
    bz /= back;
    const rx = uy * bz - uz * by;
    const ry = uz * bx - ux * bz;
    const rz = ux * by - uy * bx;
    const wide = dead ? 0 : scale;
    const high = dead ? 0 : scale * squash;
    const m = block.mat;
    const o = k * 16;
    m[o] = rx * wide;
    m[o + 1] = ry * wide;
    m[o + 2] = rz * wide;
    m[o + 3] = 0;
    m[o + 4] = ux * high;
    m[o + 5] = uy * high;
    m[o + 6] = uz * high;
    m[o + 7] = 0;
    m[o + 8] = bx * wide;
    m[o + 9] = by * wide;
    m[o + 10] = bz * wide;
    m[o + 11] = 0;
    m[o + 12] = x;
    m[o + 13] = y;
    m[o + 14] = z;
    m[o + 15] = 1;
    const gain = 1 + (bright - 0.5) * 2 * kind.vary;
    if (kind.tints.length > 0) {
      const pick = kind.tints[Math.min(kind.tints.length - 1, Math.floor(tint * kind.tints.length))];
      block.col[k * 3] = pick.r * gain;
      block.col[k * 3 + 1] = pick.g * gain;
      block.col[k * 3 + 2] = pick.b * gain;
    } else {
      block.col[k * 3] = block.col[k * 3 + 1] = block.col[k * 3 + 2] = gain;
    }
    const rest = species.pose ? Math.min(1, Math.max(0, species.pose(x, z))) : 0;
    block.touch[k * 3] = 0;
    block.touch[k * 3 + 1] = 0;
    block.touch[k * 3 + 2] = rest;
    block.rest[k] = rest;
    block.rad[k] = kind.touch === 'solid' ? kind.shape.trunk * scale + 0.3 : Math.min(MAX_REACH, Math.max(0.3, kind.shape.spread * scale * 0.6));
    block.top[k] = kind.shape.height * scale * squash;
    block.tag[k] = tag;
    block.dead[k] = dead ? 1 : 0;
    block.slot[k] = -1;
    block.n = k + 1;
    if (kind.touch === 'solid' && trunks.n < trunks.x.length) {
      trunks.x[trunks.n] = x;
      trunks.z[trunks.n] = z;
      trunks.r[trunks.n++] = kind.shape.trunk * scale + 0.35;
    }
    return true;
  }

  /** Lay one species' hand block out afresh: every plant of it that stands by hand, and the colliders of those that are trees by now. */
  function layHand(kind: Kind): void {
    // This species' own springs only: another species' hand-stood plant may be in mid-lean, and its block is not laid again here.
    for (let s = springs - 1; s >= 0; s--) if (springPlan[s] === byHand && springKind[s] === kind.index) freeSpring(s);
    const block = byHand.blocks[kind.index];
    block.n = 0;
    resolveGround();
    for (let i = 0; i < hand.length; i++) {
      const item = hand[i];
      if (item.kind !== kind) continue;
      if (item.collider) {
        ctx.physics.removeStatic(item.collider);
        item.collider = null;
        colliderCount--;
      }
      item.at = -1;
      const y = heightAt(item.x, item.z);
      if (!(y > NO_GROUND + 1)) continue;
      const k = block.n;
      // The tag is its place in `hand`: what the touch tests and a snap find it again by.
      if (!stand(kind, block, noTrunks, item.x, y, item.z, item.size, 1, item.heading, item.tint, 1, i, item.snapped, true)) continue;
      item.at = k;
      const trunk = kind.touch === 'solid' ? kind.shape.trunk * item.size : 0;
      // A trunk stops the rover once it is one: thick enough AND tall enough. Short of either it is a sapling and gives way (`meet`).
      if (trunk >= SAPLING && block.top[k] >= SAPLING_TALL) {
        // As tall as the plant and never taller (a wild trunk's floor of 0.4 would stand over a short one's top), up to what the rover could reach.
        const half = Math.min(1.6, block.top[k] * 0.5);
        _spot.x = block.mat[k * 16 + 12];
        _spot.y = block.mat[k * 16 + 13] + half - 0.15;
        _spot.z = block.mat[k * 16 + 14];
        item.collider = ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(half, trunk), { position: _spot, friction: 0.6 });
        colliderCount++;
      }
    }
    sealBlock(block);
    packDirty = true;
  }

  /** Which way a plant of `kind` at (x, z) faces. */
  function facing(kind: Kind, x: number, z: number, random: number): number {
    const face = kind.species.face ?? 'any';
    if (face === 'any') return random * Math.PI * 2;
    const jitter = (random - 0.5) * 2 * kind.faceJitter;
    if (face === 'wind') return wind + jitter;
    if (typeof face === 'number') return face + jitter;
    // forward(h) = (-sin h, -cos h) on the ground plane.
    const toCenter = Math.atan2(-(cx - x), -(cz - z));
    return (face === 'center' ? toCenter : toCenter + Math.PI) + jitter;
  }

  /** A plan with nothing in it yet, for `cell`: a block of every species, so that it can be read at any time. */
  function begin(plan: Plan, cell: StreamCell): void {
    plan.cell = cell;
    plan.key = cellKey(cell.ix, cell.iz);
    plan.total = 0;
    plan.buckets = false;
    plan.state = HIDDEN;
    plan.ms = 0;
    for (const kind of kinds) {
      plan.blocks[kind.index] = kind.pool.takeBlock();
      plan.offset[kind.index] = -1;
    }
  }

  /**
   * Plan one cell: every species' plants, from the cell's seed. It may stop after any row of
   * a species' lattice; what it grows does not depend on where it stopped.
   */
  function* fill(plan: Plan, cell: StreamCell): Generator<void, void, void> {
    const trunks = spareTrunks.pop() ?? { x: new Float32Array(512), z: new Float32Array(512), r: new Float32Array(512), n: 0 };
    trunks.n = 0;
    try {
      yield* grow(plan, cell, trunks);
    } finally {
      spareTrunks.push(trunks);
    }
  }

  function* grow(plan: Plan, cell: StreamCell, trunks: Trunks): Generator<void, void, void> {
    const gone = snapped.get(plan.key);
    const x0 = cell.x;
    const z0 = cell.z;
    let low = Infinity;
    let high = -Infinity;
    let tallest = 0;
    let west = Infinity;
    let east = -Infinity;
    let north = Infinity;
    let south = -Infinity;
    // Has the fence been asked about this cell yet? A cell where nothing comes that far never asks it.
    let fenced = false;
    // Rows of lattice gone through: the clock is read after every fourth, a look at it costs as much as a few plants.
    let rows = 0;
    resolveGround();

    for (const kind of kinds) {
      const block = plan.blocks[kind.index];
      const where = kind.species.where;
      const share = shareOf(kind);
      let worthIt = where !== undefined && kind.spacing > 0;
      if (worthIt && kind.regions) {
        // Not near any of its landforms: nothing of it grows in this cell.
        const reach = (where?.edge ? where.edge[1] : 0) + kind.spacing;
        worthIt = kind.regions.some((region) => region.x1 + reach >= x0 && region.x0 - reach <= x0 + size && region.z1 + reach >= z0 && region.z0 - reach <= z0 + size);
      }
      if (worthIt && where) {
        // Each lattice point draws its own numbers from the cell's seed: what one point does never shifts the next.
        const seed = hash3(cell.seed, kind.salt, 0x51ed);
        const step = kind.spacing;
        // A cell grows what stands on its own ground. A lattice square that lies across an edge
        // is tried by both cells, each with its own numbers, and each keeps the plant only if
        // it falls on its side. A trunk keeps its own width from the edge as well: so no two
        // cells' trunks stand in one another, and no small plant in a neighbour's trunk (within
        // a cell the list of trunks sees to that).
        const i0 = Math.ceil((x0 - cx) / step) - 1;
        const i1 = Math.ceil((x0 + size - cx) / step) - 1;
        const j0 = Math.ceil((z0 - cz) / step) - 1;
        const j1 = Math.ceil((z0 + size - cz) / step) - 1;
        const keep = kind.touch === 'solid' ? kind.shape.trunk * kind.maxSize + 0.4 : 0;
        const patch = where.clumps ? 1 / Math.max(4, where.clumps.size) : 0;
        const threshold = where.clumps ? 1 - Math.min(1, Math.max(0, where.clumps.cover)) : 0;
        let tag = 0;
        for (let j = j0; j <= j1; j++) {
          for (let i = i0; i <= i1; i++, tag++) {
            const h1 = hash3(i, j, seed);
            if ((h1 & 0xff) / 256 >= share) continue;
            const r3 = ((h1 >>> 8) & 0xff) / 256;
            const h2 = hash3(j, i, seed ^ 0x2545f491);
            const x = cx + (i + 0.5 + ((h2 & 0xffff) / 65536 - 0.5) * 0.84) * step;
            const z = cz + (j + 0.5 + ((h2 >>> 16) / 65536 - 0.5) * 0.84) * step;
            if (x < x0 + keep || x >= x0 + size - keep || z < z0 + keep || z >= z0 + size - keep) continue;
            if (where.clumps) {
              // Value noise gathers round one half: stretch it so `cover` means what it says, with a soft edge.
              const n = patchNoise(x * patch, z * patch, kind.salt);
              const spread = Math.min(1, Math.max(0, (n - 0.5) * 1.9 + 0.5));
              if (spread < threshold - 0.06 + r3 * 0.12) continue;
            }
            if (!fenced) {
              // The fence's part of the cell, in pieces of its own, before the first question: every one after it is a lookup.
              fenced = true;
              if (fence.prepare) yield* fence.prepare(x0 + size / 2, z0 + size / 2);
            }
            if (!fence.clear(x, z, kind.margin)) continue;
            if (where.ring) {
              const d = Math.hypot(x - cx, z - cz);
              if (d < where.ring[0] || d > where.ring[1]) continue;
            }
            if (where.alongRoads) {
              const d = fence.roadGap(x, z);
              if (d < where.alongRoads[0] || d > where.alongRoads[1]) continue;
            }
            if (where.nearWater) {
              const d = fence.wetGap(x, z);
              if (d < where.nearWater[0] || d > where.nearWater[1]) continue;
            }
            if (where.slope) {
              const s = fence.slope(x, z);
              if (s < where.slope[0] || s > where.slope[1]) continue;
            }
            if (where.surfaces && !where.surfaces.includes(surfaceAt(x, z))) continue;
            if (kind.regions) {
              let inside = false;
              for (const region of kind.regions) {
                const gap = region.gap(x, z);
                if (where.edge ? gap >= -where.edge[0] && gap <= where.edge[1] : gap <= 0) {
                  inside = true;
                  break;
                }
              }
              if (!inside) continue;
            }
            if (kind.barred) {
              let on = false;
              for (const region of kind.barred) {
                if (x >= region.x0 && x <= region.x1 && z >= region.z0 && z <= region.z1 && region.gap(x, z) <= 0) {
                  on = true;
                  break;
                }
              }
              if (on) continue;
            }
            if (where.craters) {
              let inside = false;
              for (const crater of craters) {
                const t = Math.hypot(x - crater.x, z - crater.z) / crater.radius;
                if (t >= where.craters[0] && t <= where.craters[1]) {
                  inside = true;
                  break;
                }
              }
              if (!inside) continue;
            }
            if (where.only && !where.only(x, z)) continue;
            const h3 = hash3(i ^ 0x5bd1e995, j, seed);
            const r4 = (h3 & 0xff) / 256;
            const r5 = ((h3 >>> 8) & 0xff) / 256;
            const r6 = ((h3 >>> 16) & 0xff) / 256;
            const r8 = (h3 >>> 24) / 256;
            const scale = kind.species.size[0] + (kind.species.size[1] - kind.species.size[0]) * r4;
            let free = true;
            const room = kind.touch === 'solid' ? kind.shape.trunk * scale + 0.4 : kind.shape.trunk * scale;
            for (let t = 0; t < trunks.n; t++) {
              const dx = x - trunks.x[t];
              const dz = z - trunks.z[t];
              const need = trunks.r[t] + room;
              if (dx * dx + dz * dz < need * need) {
                free = false;
                break;
              }
            }
            if (!free) continue;
            const y = heightAt(x, z);
            if (!(y > NO_GROUND + 1)) continue;
            const dead = gone !== undefined && gone.has((kind.index << 16) | tag);
            if (!stand(kind, block, trunks, x, y, z, scale, 1 + (r5 - 0.5) * 2 * kind.squash, facing(kind, x, z, r6), r3, r8, tag, dead, true)) break;
            if (y < low) low = y;
            if (y > high) high = y;
          }
          if ((++rows & 3) === 0 && sliceDue()) yield;
        }
      }
      const spots = kind.spots?.get(plan.key);
      if (spots) {
        const seed = hash3(cell.seed, kind.salt, 0x5707);
        for (let n = 0; n < spots.length; n++) {
          const spot = spots[n];
          const h = hash3(n, 0, seed);
          const r1 = (h & 0xff) / 256;
          const r2 = ((h >>> 8) & 0xff) / 256;
          const r3 = ((h >>> 16) & 0xff) / 256;
          const y = spot.y ?? heightAt(spot.x, spot.z);
          if (!(y > NO_GROUND + 1)) continue;
          const scale = spot.size ?? (kind.species.size[0] + kind.species.size[1]) * 0.5;
          // Spots are numbered from the top of the tag range, clear of the lattice's.
          const tag = 65535 - n;
          const dead = gone !== undefined && gone.has((kind.index << 16) | tag);
          if (!stand(kind, block, trunks, spot.x, y, spot.z, scale, 1, spot.heading ?? facing(kind, spot.x, spot.z, r1), r2, r3, tag, dead, spot.y === undefined)) break;
          if (y < low) low = y;
          if (y > high) high = y;
          // A spot may stand outside the cell it is built with.
          if (spot.x < west) west = spot.x;
          if (spot.x > east) east = spot.x;
          if (spot.z < north) north = spot.z;
          if (spot.z > south) south = spot.z;
        }
      }
      sealBlock(block);
      plan.total += block.n;
      if (block.n > 0) tallest = Math.max(tallest, kind.shape.height * kind.maxSize * 1.2);
    }
    if (plan.total === 0) {
      low = 0;
      high = 0;
    }
    // Crowns and leaning plants reach over the cell's edge; hanging ones reach below their root.
    plan.box.min.set(Math.min(x0, west) - 6 - SLACK, low - tallest - 1, Math.min(z0, north) - 6 - SLACK);
    plan.box.max.set(Math.max(x0 + size, east) + 6 + SLACK, high + tallest + 1, Math.max(z0 + size, south) + 6 + SLACK);
  }

  /** A plan's planning has come to its end: what it took goes into the figures. */
  function planned(plan: Plan): void {
    plan.work = null;
    const ms = plan.ms;
    fillStats.last = ms;
    fillStats.sum += ms;
    fillStats.count++;
    if (ms > 1) fillStats.slow++;
    if (ms > fillStats.worst) fillStats.worst = ms;
  }

  /** The next piece of a plan's planning; true once it is whole. */
  function advance(plan: Plan): boolean {
    const work = plan.work;
    if (!work) return true;
    const started = performance.now();
    let done = false;
    try {
      done = work.next().done === true;
    } catch (err) {
      // A rule of a species or of the fence threw. Nothing grows in the cell, for either layer;
      // the one that was building it reports the failure.
      plan.work = null;
      plan.total = 0;
      for (const kind of kinds) {
        const block = plan.blocks[kind.index];
        block.n = 0;
        sealBlock(block);
      }
      throw err;
    }
    const ms = performance.now() - started;
    plan.ms += ms;
    if (ms > fillStats.piece) fillStats.piece = ms;
    if (done) planned(plan);
    return done;
  }

  /**
   * See a plan to its end, a piece at a time. Both layers may hold a plan that is still being
   * worked out: whichever is called gives it the next piece, so neither ever waits.
   */
  function* whole(plan: Plan): Generator<void, void, void> {
    while (!advance(plan)) yield;
  }

  /** Give up a planning that is under way: what it holds goes back in its own `finally`. */
  function stop(plan: Plan): void {
    const work = plan.work;
    plan.work = null;
    if (work) work.return();
  }

  function acquire(cell: StreamCell): Plan {
    const key = cellKey(cell.ix, cell.iz);
    let plan = plans.get(key);
    if (!plan) {
      plan = spare.pop() ?? {
        key,
        cell,
        refs: 0,
        drawn: false,
        touched: false,
        blocks: new Array<Block>(kinds.length),
        total: 0,
        box: new THREE.Box3(),
        state: HIDDEN,
        offset: new Int32Array(kinds.length).fill(-1),
        bucketStart: new Uint16Array(BUCKETS * BUCKETS + 1),
        bucketItems: new Uint32Array(64),
        buckets: false,
        work: null,
        ms: 0,
      };
      begin(plan, cell);
      plan.work = fill(plan, cell);
      plans.set(key, plan);
    }
    plan.refs++;
    return plan;
  }

  function release(plan: Plan): void {
    if (--plan.refs > 0) return;
    plans.delete(plan.key);
    stop(plan);
    dropSprings(plan);
    for (const kind of kinds) kind.pool.giveBlock(plan.blocks[kind.index]);
    plan.drawn = plan.touched = false;
    spare.push(plan);
  }

  const removeFrom = (list: Plan[], plan: Plan): void => {
    const at = list.indexOf(plan);
    if (at < 0) return;
    list[at] = list[list.length - 1];
    list.pop();
  };

  /** Sort a cell's living plants into squares, so the touch tests look at a handful. */
  function bucket(plan: Plan): void {
    plan.buckets = true;
    if (plan.bucketItems.length < plan.total) plan.bucketItems = new Uint32Array(Math.ceil(plan.total * 1.25));
    const start = plan.bucketStart;
    start.fill(0);
    const edge = size / BUCKETS;
    const squareOf = (block: Block, k: number): number => {
      const bx = Math.min(BUCKETS - 1, Math.max(0, Math.floor((block.mat[k * 16 + 12] - plan.cell.x) / edge)));
      const bz = Math.min(BUCKETS - 1, Math.max(0, Math.floor((block.mat[k * 16 + 14] - plan.cell.z) / edge)));
      return bz * BUCKETS + bx;
    };
    for (const kind of kinds) {
      const block = plan.blocks[kind.index];
      for (let k = 0; k < block.n; k++) if (!block.dead[k]) start[squareOf(block, k) + 1]++;
    }
    for (let b = 0; b < BUCKETS * BUCKETS; b++) start[b + 1] += start[b];
    // `start` now holds where each square begins; fill from there, then put the starts back.
    for (const kind of kinds) {
      const block = plan.blocks[kind.index];
      for (let k = 0; k < block.n; k++) {
        if (block.dead[k]) continue;
        const square = squareOf(block, k);
        plan.bucketItems[start[square]++] = (kind.index << 16) | k;
      }
    }
    for (let b = BUCKETS * BUCKETS; b > 0; b--) start[b] = start[b - 1];
    start[0] = 0;
  }

  /* --------------------------------------------------------------- layers */

  const visual: StreamLayer = {
    id: prefix,
    world,
    near: nearRange,
    far: farRange,
    build: (cell) => sliced(draw(cell)),
  };

  function* draw(cell: StreamCell): Generator<void, StreamChunk | null, void> {
    const plan = acquire(cell);
    let kept = false;
    try {
      yield* whole(plan);
      if (plan.total === 0) return null;
      plan.drawn = true;
      drawn.push(plan);
      packDirty = true;
      const chunk: StreamChunk = {
        dispose() {
          if (!chunks.delete(chunk)) return;
          plan.drawn = false;
          plan.state = HIDDEN;
          plan.offset.fill(-1);
          removeFrom(drawn, plan);
          packDirty = true;
          // The last cell went (the world was parked): nobody steps this system while its world
          // is not shown, so the meshes are emptied here instead of at the next packing.
          if (drawn.length === 0) {
            for (const kind of kinds) {
              kind.pool.near.begin();
              kind.pool.near.end();
              kind.pool.far?.begin();
              kind.pool.far?.end();
            }
          }
          release(plan);
        },
      };
      chunks.add(chunk);
      kept = true;
      return chunk;
    } finally {
      // Nothing stands here, or the cell was given up before its plan was whole.
      if (!kept) release(plan);
    }
  }

  const touch: StreamLayer = {
    id: `${prefix}:touch`,
    world,
    near: STREAM.touch,
    far: STREAM.touch + size,
    exact: true,
    build: (cell) => sliced(makeTouchable(cell)),
  };

  function* makeTouchable(cell: StreamCell): Generator<void, StreamChunk | null, void> {
    const plan = acquire(cell);
    const colliders: ReturnType<GameContext['physics']['addStatic']>[] = [];
    let kept = false;
    try {
      yield* whole(plan);
      if (plan.total === 0) return null;
      for (const kind of kinds) {
        if (kind.touch !== 'solid') continue;
        for (let k = 0; k < plan.blocks[kind.index].n; k++) {
          // A few trunks to a piece. The block is looked up each time: a change of quality
          // between two pieces plans the cell again, with the same trunks in other blocks.
          if ((k & 7) === 7 && sliceDue()) yield;
          const block = plan.blocks[kind.index];
          const o = k * 16;
          const scale = Math.hypot(block.mat[o], block.mat[o + 1], block.mat[o + 2]);
          // As tall as the trunk, but no taller than anything the rover could reach.
          const half = Math.min(1.6, Math.max(0.4, block.top[k] * 0.5));
          _spot.x = block.mat[o + 12];
          _spot.y = block.mat[o + 13] + half - 0.15;
          _spot.z = block.mat[o + 14];
          colliders.push(ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(half, Math.max(0.08, kind.shape.trunk * scale)), { position: _spot, friction: 0.6 }));
        }
      }
      colliderCount += colliders.length;
      plan.touched = true;
      touching.push(plan);
      if (!plan.buckets) bucket(plan);
      const chunk: StreamChunk = {
        dispose() {
          if (!chunks.delete(chunk)) return;
          for (const collider of colliders) ctx.physics.removeStatic(collider);
          colliderCount -= colliders.length;
          colliders.length = 0;
          plan.touched = false;
          removeFrom(touching, plan);
          dropSprings(plan);
          release(plan);
        },
      };
      chunks.add(chunk);
      kept = true;
      return chunk;
    } finally {
      if (!kept) {
        for (const collider of colliders) ctx.physics.removeStatic(collider);
        release(plan);
      }
    }
  }

  /* -------------------------------------------------------------- springs */

  // A bent plant: where it leans now, how fast that changes, and where the rover is pushing it.
  const springPlan: (Plan | null)[] = new Array<Plan | null>(SPRINGS).fill(null);
  const springKind = new Int16Array(SPRINGS);
  const springAt = new Int32Array(SPRINGS);
  const leanX = new Float32Array(SPRINGS);
  const leanZ = new Float32Array(SPRINGS);
  const lift = new Float32Array(SPRINGS);
  const speedX = new Float32Array(SPRINGS);
  const speedZ = new Float32Array(SPRINGS);
  const speedL = new Float32Array(SPRINGS);
  const aimX = new Float32Array(SPRINGS);
  const aimZ = new Float32Array(SPRINGS);
  const aimL = new Float32Array(SPRINGS);
  const held = new Float32Array(SPRINGS);
  const pressed = new Uint8Array(SPRINGS);
  let springs = 0;

  function freeSpring(s: number): void {
    const plan = springPlan[s];
    if (plan) plan.blocks[springKind[s]].slot[springAt[s]] = -1;
    const last = --springs;
    if (s !== last) {
      springPlan[s] = springPlan[last];
      springKind[s] = springKind[last];
      springAt[s] = springAt[last];
      leanX[s] = leanX[last];
      leanZ[s] = leanZ[last];
      lift[s] = lift[last];
      speedX[s] = speedX[last];
      speedZ[s] = speedZ[last];
      speedL[s] = speedL[last];
      aimX[s] = aimX[last];
      aimZ[s] = aimZ[last];
      aimL[s] = aimL[last];
      held[s] = held[last];
      pressed[s] = pressed[last];
      const moved = springPlan[s];
      if (moved) moved.blocks[springKind[s]].slot[springAt[s]] = s;
    }
    springPlan[last] = null;
  }

  function dropSprings(plan: Plan): void {
    for (let s = springs - 1; s >= 0; s--) if (springPlan[s] === plan) freeSpring(s);
  }

  /** The rover is pushing this plant: lean it (dx, dz), lift or fold it by `raise`. */
  function press(plan: Plan, kind: Kind, k: number, dx: number, dz: number, raise: number): void {
    const block = plan.blocks[kind.index];
    let s = block.slot[k];
    if (s < 0) {
      if (springs >= SPRINGS) return;
      s = springs++;
      springPlan[s] = plan;
      springKind[s] = kind.index;
      springAt[s] = k;
      leanX[s] = block.touch[k * 3];
      leanZ[s] = block.touch[k * 3 + 1];
      lift[s] = block.touch[k * 3 + 2];
      speedX[s] = speedZ[s] = speedL[s] = 0;
      block.slot[k] = s;
    }
    aimX[s] = dx;
    aimZ[s] = dz;
    aimL[s] = Math.max(block.rest[k], raise);
    pressed[s] = 1;
  }

  let sinceSnap = 1;

  function snap(plan: Plan, kind: Kind, k: number, carryX: number, carryZ: number, speed: number): void {
    const block = plan.blocks[kind.index];
    if (block.dead[k]) return;
    block.dead[k] = 1;
    const o = k * 16;
    const x = block.mat[o + 12];
    const y = block.mat[o + 13];
    const z = block.mat[o + 14];
    // No size: it draws nothing, in whichever mesh its run is packed.
    for (let n = 0; n < 11; n++) if (n !== 3 && n !== 7) block.mat[o + n] = 0;
    if (block.slot[k] >= 0) freeSpring(block.slot[k]);
    if (plan === byHand) {
      // Remembered on the plant itself: `mend` stands it again.
      hand[block.tag[k]].snapped = true;
    } else {
      let gone = snapped.get(plan.key);
      if (!gone) {
        gone = new Set();
        snapped.set(plan.key, gone);
      }
      gone.add((kind.index << 16) | block.tag[k]);
      snappedCount++;
      plan.buckets = false;
    }
    packDirty = true;
    const chips = Math.max(2, Math.round((ctx.reducedMotion ? 4 : 9) * (0.5 + 0.5 * detail)));
    _color.setRGB(block.col[k * 3] * kind.burst.r, block.col[k * 3 + 1] * kind.burst.g, block.col[k * 3 + 2] * kind.burst.b);
    bursts.spawn(x, y, z, block.top[k], _color, carryX, carryZ, chips);
    if (sinceSnap >= SNAP_GAP) {
      sinceSnap = 0;
      _impact.force = 120 + speed * 40 + block.top[k] * 60;
      _impact.position.set(x, y + block.top[k] * 0.5, z);
      ctx.events.emit('physics:impact', _impact);
    }
  }

  // The hull as the touch tests see it this frame: where it is, its nose on the ground plane, its velocity and speed, its box, the height of its wheels. Set by `touchPass`, read by `meet`.
  let hullX = 0;
  let hullZ = 0;
  let hullFx = 0;
  let hullFz = 0;
  let hullVx = 0;
  let hullVz = 0;
  let hullSpeed = 0;
  let hullHalfWidth = 0;
  let hullHalfLength = 0;
  let hullWheels = 0;

  /** The hull against one plant of a plan: bend it, shake it or snap it. */
  function meet(plan: Plan, kind: Kind, k: number): void {
    const block = plan.blocks[kind.index];
    if (block.dead[k]) return;
    const o = k * 16;
    const dx = block.mat[o + 12] - hullX;
    const dz = block.mat[o + 14] - hullZ;
    const rx = -hullFz;
    const rz = hullFx;
    const along = dx * hullFx + dz * hullFz;
    const side = dx * rx + dz * rz;
    const radius = block.rad[k];
    // How far the plant stands outside the hull's box, on each of its axes.
    const beyondSide = Math.abs(side) - hullHalfWidth;
    const beyondLength = Math.abs(along) - hullHalfLength;
    if (beyondSide > radius || beyondLength > radius) return;
    const gx = beyondSide > 0 ? beyondSide : 0;
    const gz = beyondLength > 0 ? beyondLength : 0;
    const gap = Math.sqrt(gx * gx + gz * gz);
    if (gap > radius) return;
    // Clear over the top of it: a hop.
    if (hullWheels > block.mat[o + 13] + block.top[k]) return;
    // (What was just planted by hand never snaps: it falls through to the lean below.)
    if (kind.touch === 'snap' && hullSpeed >= kind.snapSpeed && !(plan === byHand && hand[block.tag[k]].tender)) {
      snap(plan, kind, k, hullVx, hullVz, hullSpeed);
      return;
    }
    // (A sapling stood by hand, which `layHand` gave no collider, falls through as well: what the physics does not stop, the picture lays over.)
    if (kind.touch === 'solid' && !(plan === byHand && hand[block.tag[k]].collider === null)) {
      // A trunk only shivers, and only when it is struck.
      if (hullSpeed < 1.5) return;
      const shake = Math.min(0.07, hullSpeed * 0.006);
      const away = Math.hypot(dx, dz) || 1;
      press(plan, kind, k, (dx / away) * shake, (dz / away) * shake, 0);
      return;
    }
    // Under the hull it is laid over the way the rover goes; beside it, pushed aside.
    const depth = 1 - gap / radius;
    let ax = dx;
    let az = dz;
    if (gap === 0 && hullSpeed > 0.5) {
      ax = hullVx / hullSpeed + (side * rx) * 0.4;
      az = hullVz / hullSpeed + (side * rz) * 0.4;
    }
    const away = Math.hypot(ax, az) || 1;
    if (kind.give === 'lean') {
      const amount = (gap === 0 ? 0.95 : 0.25 + 0.6 * depth) * (hullSpeed > 0.5 || gap === 0 ? 1 : 0.6);
      press(plan, kind, k, (ax / away) * amount, (az / away) * amount, 0);
    } else if (kind.give === 'lift') {
      press(plan, kind, k, (ax / away) * 0.12, (az / away) * 0.12, 0.5);
    } else {
      press(plan, kind, k, 0, 0, 1);
    }
  }

  /** Test the rover's hull against the plants round it: those of the cells it can touch, and those stood by hand. */
  function touchPass(): void {
    const rover = ctx.rover;
    if (!rover || rover.stowed || (touching.length === 0 && hand.length === 0)) return;
    const px = rover.position.x;
    const pz = rover.position.z;
    let fx = rover.forward.x;
    let fz = rover.forward.z;
    const flat = Math.hypot(fx, fz) || 1;
    fx /= flat;
    fz /= flat;
    const halfWidth = rover.footprint.halfWidth;
    const halfLength = rover.footprint.halfLength;
    hullX = px;
    hullZ = pz;
    hullFx = fx;
    hullFz = fz;
    hullVx = rover.velocity.x;
    hullVz = rover.velocity.z;
    hullSpeed = Math.hypot(hullVx, hullVz);
    hullHalfWidth = halfWidth;
    hullHalfLength = halfLength;
    hullWheels = rover.position.y - RIDE;
    const reach = Math.max(halfWidth, halfLength) * 1.42 + MAX_REACH;
    const edge = size / BUCKETS;
    for (let p = 0; p < touching.length; p++) {
      const plan = touching[p];
      const ox = plan.cell.x;
      const oz = plan.cell.z;
      // A plant on one of a pack's `spots` may stand a little outside its cell; the squares at the edge hold it.
      if (px < ox - reach - 6 || px > ox + size + reach + 6 || pz < oz - reach - 6 || pz > oz + size + reach + 6) continue;
      if (!plan.buckets) bucket(plan);
      const bx0 = Math.min(BUCKETS - 1, Math.max(0, Math.floor((px - reach - ox) / edge)));
      const bx1 = Math.min(BUCKETS - 1, Math.max(0, Math.floor((px + reach - ox) / edge)));
      const bz0 = Math.min(BUCKETS - 1, Math.max(0, Math.floor((pz - reach - oz) / edge)));
      const bz1 = Math.min(BUCKETS - 1, Math.max(0, Math.floor((pz + reach - oz) / edge)));
      for (let bz = bz0; bz <= bz1; bz++) {
        for (let bx = bx0; bx <= bx1; bx++) {
          const square = bz * BUCKETS + bx;
          const end = plan.bucketStart[square + 1];
          for (let n = plan.bucketStart[square]; n < end; n++) {
            const item = plan.bucketItems[n];
            meet(plan, kinds[item >>> 16], item & 0xffff);
          }
        }
      }
    }
    // What stands by hand is in no cell's squares: each is tested by itself (a handful at most).
    for (let i = 0; i < hand.length; i++) if (hand[i].at >= 0) meet(byHand, hand[i].kind, hand[i].at);
  }

  /** Move every bent plant towards where it is pushed, or back to rest. */
  function springPass(dt: number): void {
    const step = Math.min(dt, 1 / 30);
    for (let s = springs - 1; s >= 0; s--) {
      const plan = springPlan[s];
      if (!plan) continue;
      const kind = kinds[springKind[s]];
      const k = springAt[s];
      const block = plan.blocks[kind.index];
      let pushing = false;
      if (pressed[s]) {
        pressed[s] = 0;
        held[s] = kind.hold;
        pushing = true;
      } else if (held[s] > 0) {
        held[s] -= dt;
        pushing = true;
      }
      if (pushing) {
        const rate = kind.give === 'lift' ? 1.6 : kind.give === 'fold' ? 7 : 18;
        const a = 1 - Math.exp(-rate * dt);
        leanX[s] += (aimX[s] - leanX[s]) * a;
        leanZ[s] += (aimZ[s] - leanZ[s]) * a;
        lift[s] += (aimL[s] - lift[s]) * a;
        speedX[s] = speedZ[s] = speedL[s] = 0;
      } else {
        // A damped spring back to rest: grass and trunks overshoot a little, heads and petals do not.
        const w = kind.spring;
        const damping = ctx.reducedMotion || kind.give !== 'lean' ? 1 : 0.3;
        const rest = block.rest[k];
        speedX[s] += (-w * w * leanX[s] - 2 * damping * w * speedX[s]) * step;
        speedZ[s] += (-w * w * leanZ[s] - 2 * damping * w * speedZ[s]) * step;
        speedL[s] += (-w * w * (lift[s] - rest) - 2 * w * speedL[s]) * step;
        leanX[s] += speedX[s] * step;
        leanZ[s] += speedZ[s] * step;
        lift[s] += speedL[s] * step;
        const still = Math.abs(leanX[s]) + Math.abs(leanZ[s]) + Math.abs(lift[s] - rest) < 0.004 && Math.abs(speedX[s]) + Math.abs(speedZ[s]) + Math.abs(speedL[s]) < 0.02;
        if (still) {
          leanX[s] = leanZ[s] = 0;
          lift[s] = rest;
        }
        block.touch[k * 3] = leanX[s];
        block.touch[k * 3 + 1] = leanZ[s];
        block.touch[k * 3 + 2] = lift[s];
        const at = plan.offset[kind.index];
        if (at >= 0 && plan.state === FULL) kind.pool.near.writeTouch(at + k, leanX[s], leanZ[s], lift[s]);
        if (still) freeSpring(s);
        continue;
      }
      block.touch[k * 3] = leanX[s];
      block.touch[k * 3 + 1] = leanZ[s];
      block.touch[k * 3 + 2] = lift[s];
      const at = plan.offset[kind.index];
      if (at >= 0 && plan.state === FULL) kind.pool.near.writeTouch(at + k, leanX[s], leanZ[s], lift[s]);
    }
  }

  /* ------------------------------------------------------------ what is drawn */

  const bursts = createBursts(ctx, group, shared, def.gravity);
  // The plants thin out with the stream's own pools as a world falls away under a trip (core/stream/pool.ts, THE
  // SHARE): each mesh draws that share of what is packed into it. Called at once with the share in force.
  const unfollow = followPoolShare((share) => {
    for (const kind of kinds) {
      kind.pool.near.thin(share);
      kind.pool.far?.thin(share);
    }
  });
  const reachNow = options.reach ?? ((): number => ctx.stream.stats().reach || 1);
  const lodScale = (): number => (detail >= 0.9 ? 1 : detail >= 0.6 ? 0.8 : 0.6);

  /** Decide each cell's state from the camera; true if any changed. */
  function judge(): boolean {
    const camera = ctx.camera;
    const eye = camera.position;
    _frustum.setFromProjectionMatrix(_view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const rover = ctx.rover;
    // Plants grow in at the edge of what the stream has built round the rover.
    const still = !rover || rover.stowed || ctx.state.cinematic || ctx.worlds.travelling;
    const outer = still ? 1e6 : Math.max(size, nearRange * reachNow() - 6);
    const fx = still ? eye.x : rover.position.x;
    const fz = still ? eye.z : rover.position.z;
    shared.uFade.value.set(fx, fz, outer * 0.85, outer);
    const full = lodRange * lodScale();
    // Every cell within `full` of the eye is in its full shape, so what is only drawn near may stand out to there.
    shared.uFadeNear.value.set(eye.x, eye.z, Math.min(full, outer) * 0.78, Math.min(full, outer));
    const high = eye.y > HIGH_VIEW;
    let changed = false;
    for (let p = 0; p < drawn.length; p++) {
      const plan = drawn[p];
      const x0 = plan.cell.x;
      const z0 = plan.cell.z;
      // On a ring (src/contract/ring.ts) the eye and the rover are taken at their images nearest the cell: a cell across
      // an end of the strip is drawn beside them, and is judged there. Off a ring both are themselves.
      const mid = z0 + size / 2;
      const ez = ringNear(eye.z, mid);
      const rz = ringNear(fz, mid);
      const nx = eye.x < x0 ? x0 : eye.x > x0 + size ? x0 + size : eye.x;
      const nz = ez < z0 ? z0 : ez > z0 + size ? z0 + size : ez;
      const distance = Math.hypot(eye.x - nx, ez - nz);
      const gx = fx < x0 ? x0 : fx > x0 + size ? x0 + size : fx;
      const gz = rz < z0 ? z0 : rz > z0 + size ? z0 + size : rz;
      let state = HIDDEN;
      if (Math.hypot(fx - gx, rz - gz) < outer && (distance < KEEP || _frustum.intersectsBox(plan.box))) {
        state = !high && distance < (plan.state === FULL ? full + LOD_BACK : full) ? FULL : SIMPLE;
      }
      if (state !== plan.state) {
        plan.state = state;
        changed = true;
      }
    }
    // What stands by hand, a species at a time. HIDDEN unless one of its plants is inside the grow-in ring round the rover and is
    // either near the eye or in the frustum: a pooled mesh is never culled and is drawn whenever it holds anything, so a plant that
    // was merely "there" would keep its species' mesh open behind the camera. In the full shape while such a plant is within `full`.
    handSeen.fill(HIDDEN);
    for (let i = 0; i < hand.length; i++) {
      const item = hand[i];
      if (item.at < 0 || item.snapped) continue;
      const index = item.kind.index;
      if (handSeen[index] === FULL) continue;
      const block = byHand.blocks[index];
      const o = item.at * 16;
      const x = block.mat[o + 12];
      const z = block.mat[o + 14];
      // On a ring, by its image nearest the rover and nearest the eye, as the cells are.
      if (Math.hypot(fx - x, ringNear(fz, z) - z) >= outer) continue;
      const distance = Math.hypot(eye.x - x, ringNear(eye.z, z) - z);
      if (distance >= KEEP) {
        const reach = (item.kind.shape.height + item.kind.shape.spread) * item.size;
        _ball.center.set(x, block.mat[o + 13] + reach * 0.5, z);
        _ball.radius = reach + SLACK;
        if (!_frustum.intersectsSphere(_ball)) continue;
      }
      handSeen[index] = !high && distance < (handState[index] === FULL ? full + LOD_BACK : full) ? FULL : SIMPLE;
    }
    for (let i = 0; i < kinds.length; i++) {
      if (handSeen[i] === handState[i]) continue;
      handState[i] = handSeen[i];
      changed = true;
    }
    return changed;
  }

  /** Pack the runs of the cells in view into the species' meshes. */
  function pack(): void {
    const started = performance.now();
    for (const kind of kinds) {
      let near = 0;
      let far = 0;
      for (let p = 0; p < drawn.length; p++) {
        const plan = drawn[p];
        if (plan.state === FULL) near += plan.blocks[kind.index].n;
        else if (plan.state === SIMPLE) far += plan.blocks[kind.index].n;
      }
      const pool = kind.pool;
      const mine = byHand.blocks[kind.index];
      // Where this species' hand-stood plants go in this packing: FULL the near mesh, SIMPLE the far one, HIDDEN neither.
      let to = mine.n > 0 ? handState[kind.index] : HIDDEN;
      // A species with no simple shape is not drawn out there, as in a cell (its shader has it grown away by then).
      if (to === SIMPLE && !pool.far) to = HIDDEN;
      if (handShares && to !== HIDDEN) {
        // No shadow caster is opened for them: they join the wild runs, in the other shape if need be, and where
        // neither mesh holds a wild run they open the far one (which never casts). They are never left undrawn.
        if (to === FULL && near === 0) {
          if (pool.far) to = SIMPLE;
        } else if (to === SIMPLE && far === 0 && near > 0) {
          to = FULL;
        }
      }
      // A species with no far mesh opens its near one for them: without its shadow while they are alone in it.
      const alone = handShares && to === FULL && near === 0 ? 1 : 0;
      if (alone !== handAlone[kind.index]) {
        handAlone[kind.index] = alone;
        pool.near.setCast(kind.shadow && ctx.quality.settings.shadows && alone === 0);
      }
      pool.near.reserve(near + (to === FULL ? mine.n : 0));
      pool.near.begin();
      if (pool.far) {
        pool.far.reserve(far + (to === SIMPLE ? mine.n : 0));
        pool.far.begin();
      }
      // Before the cells' runs: on a trip the stream's share thins a mesh from its end, so what a visitor planted is
      // the last to go. A spring finds a hand-stood plant in the near mesh by this offset.
      byHand.offset[kind.index] = to === FULL ? pool.near.put(mine) : -1;
      if (to === SIMPLE && pool.far) pool.far.put(mine);
      for (let p = 0; p < drawn.length; p++) {
        const plan = drawn[p];
        const block = plan.blocks[kind.index];
        let at = -1;
        if (block.n > 0) {
          if (plan.state === FULL) at = pool.near.put(block);
          else if (plan.state === SIMPLE && pool.far) at = pool.far.put(block);
        }
        plan.offset[kind.index] = at;
      }
      pool.near.end();
      pool.far?.end();
    }
    const ms = performance.now() - started;
    packStats.sum += ms;
    packStats.count++;
    if (ms > packStats.worst) packStats.worst = ms;
  }

  /* --------------------------------------------------------------- events */

  /** Plan every held cell again (the quality changed what grows): same plants, thinned or not. */
  function replan(): void {
    // (Not the springs of what stands by hand: its blocks are no cell's and are not planned again.)
    for (let s = springs - 1; s >= 0; s--) if (springPlan[s] !== byHand) freeSpring(s);
    for (const plan of plans.values()) {
      // A planning under way began with the old detail: it is begun again like the rest, and
      // the layer that was giving it its pieces finds it whole.
      stop(plan);
      for (const kind of kinds) kind.pool.giveBlock(plan.blocks[kind.index]);
      begin(plan, plan.cell);
      plan.work = fill(plan, plan.cell);
      while (!advance(plan));
      if (plan.touched) bucket(plan);
    }
    packDirty = true;
  }

  const off = [
    ctx.events.on('quality:change', ({ settings }) => {
      // (A near mesh that is open for hand-stood plants alone on a tight view goes on casting none: `pack`.)
      for (const kind of kinds) kind.pool.near.setCast(kind.shadow && settings.shadows && handAlone[kind.index] === 0);
      if (settings.detail !== detail) {
        detail = settings.detail;
        replan();
      }
    }),
    ctx.events.on('world:change', ({ from }) => {
      // What was snapped is remembered for the visit to the world, no longer. (A hand-stood plant
      // stays snapped until `mend` or `remove`: whoever stood it says when.)
      if (from === world) {
        snapped.clear();
        snappedCount = 0;
      }
    }),
  ];

  /** Does a 'solid' plant stand within `radius` metres of (x, z): in the cells that are built, or by hand. */
  function trunkWithin(x: number, z: number, radius: number): boolean {
    const ix = Math.floor((x - cx) / size);
    const iz = Math.floor((z - cz) / size);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const plan = plans.get(cellKey(ix + dx, iz + dz));
        if (!plan || plan.work) continue;
        for (const kind of kinds) {
          if (kind.touch !== 'solid') continue;
          const block = plan.blocks[kind.index];
          for (let k = 0; k < block.n; k++) {
            const reach = radius + block.rad[k];
            const px = block.mat[k * 16 + 12] - x;
            const pz = block.mat[k * 16 + 14] - z;
            if (px * px + pz * pz < reach * reach) return true;
          }
        }
      }
    }
    for (let i = 0; i < hand.length; i++) {
      const item = hand[i];
      if (item.kind.touch !== 'solid' || item.at < 0) continue;
      const reach = radius + byHand.blocks[item.kind.index].rad[item.at];
      const px = item.x - x;
      const pz = item.z - z;
      if (px * px + pz * pz < reach * reach) return true;
    }
    return false;
  }

  return {
    world,
    layers: [visual, touch],
    fence,
    species: list,
    setWind(heading) {
      wind = heading;
      shared.uWind.value.set(-Math.sin(heading), -Math.cos(heading));
    },
    setGlow(speciesId, gain) {
      for (const kind of kinds) if (kind.species.id === speciesId) kind.material.setGlow(gain);
    },
    regrow() {
      snapped.clear();
      snappedCount = 0;
      replan();
      // What stands by hand as well: every species that had a snapped one is laid out again.
      for (const kind of kinds) {
        let had = false;
        for (const item of hand) {
          if (item.kind !== kind || !item.snapped) continue;
          item.snapped = false;
          had = true;
        }
        if (had) layHand(kind);
      }
    },
    stats() {
      const species = kinds.map((kind) => {
        const near = kind.pool.near.count;
        const far = kind.pool.far?.count ?? 0;
        return {
          id: kind.species.id,
          near,
          far,
          triangles: near * kind.pool.nearTriangles + far * kind.pool.farTriangles,
          drawCalls: (near > 0 ? 1 : 0) + (far > 0 ? 1 : 0),
          capacity: kind.pool.near.capacity + (kind.pool.far?.capacity ?? 0),
        };
      });
      const out: PlantStats = {
        cells: drawn.length,
        touchCells: touching.length,
        plans: plans.size,
        standing: [...plans.values()].reduce((sum, plan) => sum + (plan.work ? 0 : plan.total), 0),
        near: species.reduce((sum, s) => sum + s.near, 0),
        far: species.reduce((sum, s) => sum + s.far, 0),
        triangles: species.reduce((sum, s) => sum + s.triangles, 0),
        drawCalls: species.reduce((sum, s) => sum + s.drawCalls, 0) + (bursts.alive > 0 ? 1 : 0),
        species,
        fill: { last: fillStats.last, mean: fillStats.count ? fillStats.sum / fillStats.count : 0, worst: fillStats.worst, count: fillStats.count, slow: fillStats.slow, piece: fillStats.piece },
        touch: { mean: touchStats.frames ? touchStats.sum / touchStats.frames : 0, worst: touchStats.worst },
        pack: { mean: packStats.count ? packStats.sum / packStats.count : 0, worst: packStats.worst, count: packStats.count },
        frame: { mean: frameStats.frames ? frameStats.sum / frameStats.frames : 0, worst: frameStats.worst, frames: frameStats.frames },
        blocks: kinds.reduce((sum, kind) => sum + kind.pool.made, 0),
        colliders: colliderCount,
        bending: springs,
        // The wild ones by their count, the hand-stood ones counted now (a handful at most).
        snapped: snappedCount + hand.reduce((sum, item) => sum + (item.snapped ? 1 : 0), 0),
        chips: bursts.alive,
      };
      touchStats.sum = touchStats.worst = touchStats.frames = 0;
      packStats.sum = packStats.worst = packStats.count = 0;
      frameStats.sum = frameStats.worst = frameStats.frames = 0;
      return out;
    },
    trunkNear: trunkWithin,
    rootAt(x, z) {
      resolveGround();
      const y = heightAt(x, z);
      if (!(y > NO_GROUND + 1)) return null;
      for (const kind of kinds) {
        const where = kind.species.where;
        if (!where || kind.spacing <= 0) continue;
        if (!fence.clear(x, z, kind.margin)) continue;
        if (where.ring) {
          const d = Math.hypot(x - cx, z - cz);
          if (d < where.ring[0] || d > where.ring[1]) continue;
        }
        if (where.alongRoads) {
          const d = fence.roadGap(x, z);
          if (d < where.alongRoads[0] || d > where.alongRoads[1]) continue;
        }
        if (where.nearWater) {
          const d = fence.wetGap(x, z);
          if (d < where.nearWater[0] || d > where.nearWater[1]) continue;
        }
        if (where.slope) {
          const s = fence.slope(x, z);
          if (s < where.slope[0] || s > where.slope[1]) continue;
        }
        if (where.surfaces && !where.surfaces.includes(surfaceAt(x, z))) continue;
        if (kind.regions) {
          let inside = false;
          for (const region of kind.regions) {
            const gap = region.gap(x, z);
            if (where.edge ? gap >= -where.edge[0] && gap <= where.edge[1] : gap <= 0) {
              inside = true;
              break;
            }
          }
          if (!inside) continue;
        }
        if (kind.barred) {
          let on = false;
          for (const region of kind.barred) {
            if (x >= region.x0 && x <= region.x1 && z >= region.z0 && z <= region.z1 && region.gap(x, z) <= 0) {
              on = true;
              break;
            }
          }
          if (on) continue;
        }
        if (where.craters) {
          let inside = false;
          for (const crater of craters) {
            const t = Math.hypot(x - crater.x, z - crater.z) / crater.radius;
            if (t >= where.craters[0] && t <= where.craters[1]) {
              inside = true;
              break;
            }
          }
          if (!inside) continue;
        }
        if (where.only && !where.only(x, z)) continue;
        // Not in the berth of a trunk that stands there.
        if (trunkWithin(x, z, kind.touch === 'solid' ? 2.5 : 0.8)) continue;
        return kind.species;
      }
      return null;
    },
    standBy(speciesId, spot) {
      const kind = kinds.find((candidate) => candidate.species.id === speciesId);
      if (!kind) return null;
      let count = 0;
      for (const other of hand) if (other.kind === kind) count++;
      if (count >= BY_HAND) return null;
      // Given no heading it faces as a wild one of its species would there (downwind, at the centre, any way: a number drawn from the spot).
      const heading = spot.heading ?? facing(kind, spot.x, spot.z, (hash3(Math.round(spot.x * 100), Math.round(spot.z * 100), kind.salt) & 0xffff) / 65536);
      const item: Hand = { kind, x: spot.x, z: spot.z, size: spot.size, heading, tint: spot.tint ?? 0.5, tender: spot.tender === true, snapped: false, at: -1, collider: null };
      hand.push(item);
      layHand(kind);
      const block = byHand.blocks[kind.index];
      return {
        species: kind.species,
        get x() {
          return item.at >= 0 ? block.mat[item.at * 16 + 12] : item.x;
        },
        get y() {
          return item.at >= 0 ? block.mat[item.at * 16 + 13] : heightAt(item.x, item.z);
        },
        get z() {
          return item.at >= 0 ? block.mat[item.at * 16 + 14] : item.z;
        },
        heading,
        get height() {
          return kind.shape.height * item.size;
        },
        get trunk() {
          return kind.touch === 'solid' ? kind.shape.trunk * item.size : 0;
        },
        get firm() {
          return item.collider !== null;
        },
        get tender() {
          return item.tender;
        },
        get broken() {
          return item.snapped;
        },
        firmAt(size) {
          return kind.touch === 'solid' && kind.shape.trunk * size >= SAPLING && kind.shape.height * size >= SAPLING_TALL;
        },
        resize(size, tender) {
          if (!hand.includes(item)) return;
          if (tender !== undefined) item.tender = tender;
          if (size === item.size) return;
          item.size = size;
          layHand(kind);
        },
        mend() {
          if (!item.snapped || !hand.includes(item)) return;
          item.snapped = false;
          layHand(kind);
        },
        remove() {
          const at = hand.indexOf(item);
          if (at < 0) return;
          if (item.collider) {
            ctx.physics.removeStatic(item.collider);
            item.collider = null;
            colliderCount--;
          }
          hand.splice(at, 1);
          // It stands nowhere now: its handle answers with where it was put, not with whatever has its place in the block.
          item.at = -1;
          // Every tag after it has moved down one: lay every species that has any out again.
          for (const other of kinds) if (other === kind || byHand.blocks[other.index].n > 0) layHand(other);
        },
      };
    },
    shareMeshes(on) {
      if (on === handShares) return;
      handShares = on;
      packDirty = true;
    },
    forEach(visit) {
      for (const plan of plans.values()) {
        // A cell whose plan is still being worked out is not built yet.
        if (plan.work) continue;
        for (const kind of kinds) {
          const block = plan.blocks[kind.index];
          for (let k = 0; k < block.n; k++) {
            if (block.dead[k]) continue;
            visit(kind.species, block.mat[k * 16 + 12], block.mat[k * 16 + 13], block.mat[k * 16 + 14], block.rad[k], block.top[k]);
          }
        }
      }
      // What stands by hand, a snapped one too: it will stand again, and whoever asks what stands round a point must still find it.
      for (const kind of kinds) {
        const block = byHand.blocks[kind.index];
        for (let k = 0; k < block.n; k++) visit(kind.species, block.mat[k * 16 + 12], block.mat[k * 16 + 13], block.mat[k * 16 + 14], block.rad[k], block.top[k]);
      }
    },
    preview(speciesId, leanX, leanZ, raise) {
      for (const plan of plans.values()) {
        if (plan.work) continue;
        for (const kind of kinds) {
          if (kind.species.id !== speciesId) continue;
          const block = plan.blocks[kind.index];
          for (let k = 0; k < block.n; k++) if (!block.dead[k]) press(plan, kind, k, leanX, leanZ, raise);
        }
      }
    },
    digest() {
      const out: Record<string, number> = {};
      const bits = new Uint32Array(1);
      const float = new Float32Array(bits.buffer);
      for (const plan of plans.values()) {
        if (plan.work) continue;
        let h = 2166136261;
        for (const kind of kinds) {
          const block = plan.blocks[kind.index];
          h = Math.imul(h ^ block.n, 16777619);
          for (let k = 0; k < block.n; k++) {
            if (block.dead[k]) continue;
            for (let n = 0; n < 16; n++) {
              float[0] = block.mat[k * 16 + n];
              h = Math.imul(h ^ bits[0], 16777619);
            }
            float[0] = block.col[k * 3];
            h = Math.imul(h ^ bits[0], 16777619);
          }
        }
        out[`${plan.cell.ix},${plan.cell.iz}`] = h >>> 0;
      }
      return out;
    },
    update(dt) {
      if (!ctx.reducedMotion) shared.uTime.value += dt;
      sinceSnap += dt;
      const started = performance.now();
      touchPass();
      springPass(dt);
      const ms = performance.now() - started;
      touchStats.sum += ms;
      touchStats.frames++;
      if (ms > touchStats.worst) touchStats.worst = ms;
      if (judge() || packDirty) {
        packDirty = false;
        pack();
      } else {
        for (const kind of kinds) kind.pool.near.flushTouch();
      }
      bursts.update(dt);
      const whole = performance.now() - started;
      frameStats.sum += whole;
      frameStats.frames++;
      if (whole > frameStats.worst) frameStats.worst = whole;
    },
    dispose() {
      for (const stop of off) stop();
      // What stands by hand goes with the layers, its colliders first.
      for (const item of hand) if (item.collider) ctx.physics.removeStatic(item.collider);
      hand.length = 0;
      // Whatever the stream still holds is given back here: colliders must not outlive their plants.
      for (const chunk of [...chunks]) chunk.dispose();
      unfollow();
      bursts.dispose();
      for (const kind of kinds) kind.pool.dispose();
      group.removeFromParent();
      plans.clear();
      drawn.length = touching.length = spare.length = 0;
      snapped.clear();
    },
  };
}

/**
 * The one call for a pack: make a world's plant layers and register them with the stream.
 * Install what it returns (`host.install`) so it is stepped; its `dispose` takes the layers
 * out of the stream again.
 */
export function createPlants(ctx: GameContext, world: WorldId, list: readonly PlantSpecies[], options: PlantOptions = {}): PlantLayers {
  const plants = plantLayers(ctx, world, list, options);
  const remove = plants.layers.map((layer) => ctx.stream.add(layer));
  // Whoever stands something of the visitor's among them (world/mark.ts) finds the world's plants here.
  const forget = enrol(plants);
  const dispose = plants.dispose;
  return Object.assign(plants, {
    dispose() {
      forget();
      for (const stop of remove) stop();
      dispose();
    },
  });
}
