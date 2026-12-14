/**
 * The beings' half of the life lab (?lifelab=1, on the moon).
 *
 * THE PARADE: every world's people side by side, three of each on a patch of their own with a
 * name plate, in a row on free ground near the landing pad (`lab.parade` says where; Earth's
 * patch shows three visitors in sun hats, drawn merged; a twelfth patch shows the kit's other
 * parts and gaits on three made-up beings). Drive along it or through it.
 *
 * THE BURROWS: the moon's own settlement. The moon's pack declares it ('moon:burrows') and
 * installs its people ('moon:beings'); the lab looks at those and declares nothing a second
 * time (two settlements on one disc, and the second's roamers took the first's stream layer).
 * Only on a moon whose pack declared no burrows does the lab raise them itself
 * (`declareMoonLife`), through a stand-in host that builds a declared site at once.
 *
 * ANOTHER WORLD: `await lab.visit('saturn')` lends that world a stand-in pack
 * (sample-pack.ts: its own people in plain huts on its `life.settlement` ground), has the real
 * loader build it and puts the rover beside the settlement: the kit on that world's data,
 * through `host.site`. Only before the world is loaded. A world that has a pack of its own
 * keeps it, unless the stand-in is asked for: `lab.visit('saturn', true)` builds the stand-in
 * in its place for this one load (the world's own pack is back in the table afterwards).
 *
 * FOR TESTS (window.__zemanister.systems.lifelab.beings):
 *   probe()        everyone's place and how far the nearest is from the rover's hull, now
 *   watch(true)    start a log: from then on every frame's smallest gap is kept; watch() reads it
 *   bench(n)       step a band of n beings round the rover for ten simulated seconds; milliseconds per frame
 *   show(false)    hide every being (to count their draw calls by difference)
 *   roamByHand()   build the roamers' cells round the rover, where the stream does not (the lab's own burrows only)
 *   teardown()     dispose of everything and say what is left; rebuild() raises it all again
 */
import * as THREE from 'three';
import { WORLDS, WORLD_IDS, WORLD_PACKS, isWorldId } from '../../../config';
import type { GameContext, SiteHandle, SiteState, StreamChunk, System, WorldHost, WorldId } from '../../../types';
import { makeLabel, type Label } from '../../text';
import { makeFence, type Fence } from '../fence';
import { declareMoonLife } from '../moon';
import type { Settlement, SettlementSystem } from '../settlement';
import type { Band, BandCensus, SpotDef } from './band';
import { createBeings, type Beings, type SpeciesEntry } from './beings';
import { BURROWER, GASFARER, LANTERNKEEPER, PEOPLES, holidayMaker } from './peoples';
import type { Sample } from './sample-pack';
import type { SpeciesDef } from './species';

/**
 * Three made-up beings for the last patch of the parade, built from the parts and gaits none of
 * the eleven peoples use: a bell on tentacles that glides, a finned ball that rolls, and a
 * segmented crawler with a shell, a crest and one broad foot that slithers.
 */
const KIT_SAMPLES: readonly SpeciesDef[] = [
  {
    id: 'lab:bell',
    name: 'Kit samples',
    size: 0.9,
    body: { shape: 'bell' },
    colors: { skin: '#ff8fb3', accent: '#ffd166', glow: '#ffd166' },
    eyes: { count: 3, size: 0.09, glow: true },
    limbs: { kind: 'tentacles', count: 5 },
    ornament: { kind: 'none' },
    gait: { kind: 'glide', hover: 0.5 },
  },
  {
    id: 'lab:roller',
    name: 'Kit samples',
    size: 0.8,
    body: { shape: 'blob' },
    colors: { skin: '#6fdc8c', accent: '#2a2742' },
    eyes: { count: 1, size: 0.2 },
    limbs: { kind: 'fins' },
    ornament: { kind: 'crest' },
    gait: { kind: 'roll' },
  },
  {
    id: 'lab:crawler',
    name: 'Kit samples',
    size: 0.6,
    body: { shape: 'segmented', segments: 4, trail: true },
    colors: { skin: '#5fc8ff', accent: '#ff7a3d' },
    eyes: { count: 2, size: 0.16, stalks: 0.4 },
    limbs: { kind: 'foot' },
    ornament: { kind: 'shell' },
    gait: { kind: 'slither' },
  },
];

/** The names the moon's pack declares its burrows and installs its people under (life/moon.ts). */
const PACK_BURROWS = 'moon:burrows';
const PACK_BEINGS = 'moon:beings';

/** A system the game installed, by the name it was installed under (the game's debug handle), or null. */
function installed(name: string): System | null {
  return (window as unknown as { __zemanister?: { systems: Record<string, System> } }).__zemanister?.systems[name] ?? null;
}

/** A settlement its world's pack declared, as the lab's tests read one: the site and what was built on it. */
function declared(site: SiteHandle): Settlement {
  const system = installed(site.id) as Partial<SettlementSystem> | null;
  const built = system && system.keepOff && system.counts && system.spots ? (system as SettlementSystem) : null;
  return {
    id: site.id,
    world: site.world,
    center: site.center,
    radius: site.radius,
    site,
    built,
    build: () => Promise.resolve(built),
    // What shows from afar is the pack's to install.
    skyline: () => ({}),
  };
}

/** Metres between the patches of the parade, and how many beings stand on each. */
const PITCH = 4.8;
const EACH = 3;
/** Height of the rover's chassis centre above its wheel bottoms at rest, metres. */
const RIDE = 0.87;

export interface Gap {
  /** Smallest distance between a being and the rover's hull, metres; Infinity when none is near. Negative: touched. */
  gap: number;
  /** Which being that was: the band and its number. */
  who: string;
}

export interface VisitReport {
  world: WorldId;
  center: readonly [number, number];
  radius: number;
  counts: { dwellings: number; furniture: number; lamps: number; skipped: number; beings: number } | null;
  staticMeshes: number;
  spots: number;
  /** Where the rover was put. */
  rover: { x: number; z: number } | null;
  /** The site as the loader sees it. */
  site: { state: string; awake: boolean } | null;
}

export interface BeingsLab extends System {
  /** Where the parade stands: the middle of the row, and the bearing it runs along (degrees). Null: no free ground was found. */
  readonly parade: { x: number; z: number; bearing: number } | null;
  readonly settlement: Settlement | null;
  readonly beings: Beings | null;
  /** The sample settlement of the world last visited, and that world's beings. */
  readonly visiting: Settlement | null;
  readonly visitors: Beings | null;
  probe(): Gap & { beings: (BandCensus & { band: string })[] };
  watch(reset?: boolean): { frames: number; min: Gap; pushes: number; lifts: number; dodgingMost: number; outside: number; fenced: number };
  bench(count: number): { beings: number; frames: number; msPerFrame: number };
  show(visible: boolean): void;
  roamByHand(): number;
  timing(): { frames: number; msPerFrame: number; worst: number; stepped: number };
  teardown(): { colliders: number; children: number };
  rebuild(): Promise<void>;
  visit(world: WorldId, standIn?: boolean): Promise<VisitReport>;
}

interface Named {
  name: string;
  system: System;
}

/** A host that builds what is declared at once: what the lab stands in for the world's loader with. */
function standInHost(ctx: GameContext, world: WorldId, systems: Named[], pending: Promise<void>[]): WorldHost {
  const host: WorldHost = {
    ctx,
    world: WORLDS[world],
    async install(name, _label, factory) {
      try {
        const system = await factory(ctx);
        systems.push({ name, system });
        return system;
      } catch (err) {
        console.error(`[zemanister] lifelab: "${name}" failed to build`, err);
        return null;
      }
    },
    site(def, build) {
      let state: SiteState = 'building';
      const done = Promise.resolve()
        .then(() => build(host))
        .then(
          () => {
            state = 'ready';
            return true;
          },
          (err) => {
            console.error(`[zemanister] lifelab: site "${def.id}" failed to build`, err);
            state = 'failed';
            return false;
          },
        );
      pending.push(done.then(() => undefined));
      const handle: SiteHandle = {
        id: def.id,
        world,
        center: def.center ?? WORLDS[world].center,
        radius: def.radius ?? 0,
        get state() {
          return state;
        },
        awake: true,
        ensure: () => done,
      };
      return handle;
    },
    breath: () => ctx.stream.breath(),
  };
  return host;
}

/** Everything the lab raised on the moon. */
interface Raised {
  systems: Named[];
  bands: { name: string; band: Band }[];
  labels: Label[];
  labelRoot: THREE.Group;
  paradeBeings: Beings;
  settlement: Settlement | null;
  moonBeings: Beings | null;
  /** The burrows and their people are the pack's: looked at, and neither stepped nor taken down here. */
  packs: boolean;
  parade: { x: number; z: number; bearing: number } | null;
}

/** The world the lab went to, and what the stand-in pack built there. */
interface Visit {
  world: WorldId;
  sample: Sample;
}

export async function createBeingsLab(base: GameContext): Promise<BeingsLab> {
  // As a pack's context is: the scene is the moon's own group.
  const moonRoot = base.worlds.root('moon');
  const ctx = Object.create(base, { scene: { value: moonRoot } }) as GameContext;
  // The pack's burrows are built before anything is counted: they are not the lab's to take
  // down, and the tests drive through them at once.
  await base.worlds.site(PACK_BURROWS)?.ensure();
  const before = { colliders: base.physics.world.colliders.len(), children: moonRoot.children.length };
  const fence: Fence = makeFence(ctx, 'moon');

  async function raise(): Promise<Raised> {
    const systems: Named[] = [];
    const pending: Promise<void>[] = [];
    const host = standInHost(ctx, 'moon', systems, pending);

    /* -------------------------------------------------------- the burrows */
    let settlement: Settlement | null = null;
    let moonBeings: Beings | null = null;
    const site = base.worlds.site(PACK_BURROWS);
    if (site) {
      await site.ensure();
      settlement = declared(site);
      moonBeings = installed(PACK_BEINGS) as Beings | null;
    } else {
      try {
        const life = await declareMoonLife(host, fence);
        settlement = life.settlement;
        moonBeings = life.beings;
        await Promise.all(pending);
      } catch (err) {
        console.error('[zemanister] lifelab: the burrows failed to build', err);
      }
    }

    /* --------------------------------------------------------- the parade */
    const visitors: SpeciesDef[] = [holidayMaker(BURROWER), holidayMaker(GASFARER), holidayMaker(LANTERNKEEPER)];
    const stalls: { world: WorldId | null; species: SpeciesDef[] }[] = WORLD_IDS.map((id) => ({ world: id, species: id === 'earth' ? visitors : [PEOPLES[id]] }));
    stalls.push({ world: null, species: [...KIT_SAMPLES] });
    const entries: SpeciesEntry[] = [];
    for (const stall of stalls) for (const def of stall.species) entries.push({ def, capacity: 8, merged: stall.world === 'earth' });
    const paradeBeings = createBeings(ctx, 'moon', { fence, species: entries });
    const bands: { name: string; band: Band }[] = [];
    const labels: Label[] = [];
    const labelRoot = new THREE.Group();
    labelRoot.name = 'lifelab:plates';
    ctx.scene.add(labelRoot);

    // A straight strip of free, level ground for the row, as near the landing pad as there is one.
    const length = PITCH * (stalls.length - 1);
    let parade: { x: number; z: number; bearing: number } | null = null;
    const wanted = ctx.params.get('parade')?.split(',').map(Number);
    if (wanted && wanted.length === 3 && wanted.every(Number.isFinite)) parade = { x: wanted[0], z: wanted[1], bearing: wanted[2] };
    // What already stands on the open ground (boulders, lamps, signs): the row keeps clear of it.
    const solids: number[] = [];
    base.physics.world.colliders.forEach((collider) => {
      const at = collider.translation();
      if (Math.hypot(at.x, at.z) < 140 && Math.abs(at.y) < 30) solids.push(at.x, at.z);
    });
    const bare = (x: number, z: number): boolean => {
      for (let i = 0; i < solids.length; i += 2) if (Math.hypot(solids[i] - x, solids[i + 1] - z) < 4.2) return false;
      return true;
    };
    for (let ring = 34; ring <= 110 && !parade; ring += 4) {
      for (let turn = 0; turn < 36 && !parade; turn++) {
        // Starting west of north and going round by the west: the east is the prop gallery's.
        const at = (-(turn + 1) * 10 * Math.PI) / 180;
        const x = Math.sin(at) * ring;
        const z = -Math.cos(at) * ring;
        for (let bearing = 0; bearing < 180 && !parade; bearing += 15) {
          const ax = Math.sin((bearing * Math.PI) / 180);
          const az = -Math.cos((bearing * Math.PI) / 180);
          let good = true;
          let low = Infinity;
          let high = -Infinity;
          for (let i = 0; i < stalls.length && good; i++) {
            const s = -length / 2 + i * PITCH;
            const px = x + ax * s;
            const pz = z + az * s;
            good = fence.clear(px, pz, 3.4) && fence.slope(px, pz) < 0.12 && bare(px, pz);
            const h = ctx.terrain.heightAt(px, pz);
            low = Math.min(low, h);
            high = Math.max(high, h);
          }
          if (good && high - low < 0.9) parade = { x, z, bearing };
        }
      }
    }

    if (parade) {
      const row = parade;
      const ax = Math.sin((row.bearing * Math.PI) / 180);
      const az = -Math.cos((row.bearing * Math.PI) / 180);
      // The row is looked at from its right-hand side (the plates stand on that side).
      const nx = -az;
      const nz = ax;
      stalls.forEach((stall, i) => {
        const s = -length / 2 + i * PITCH;
        const x = row.x + ax * s;
        const z = row.z + az * s;
        const out: readonly [number, number] = [x + nx * 20, z + nz * 20];
        const spots: SpotDef[] = [
          { x: x + nx * 1.1 - ax * 1.1, z: z + nz * 1.1 - az * 1.1, kind: 'idle', faceAt: out },
          { x: x + nx * 1.1 + ax * 1.1, z: z + nz * 1.1 + az * 1.1, kind: 'tend', faceAt: out },
          { x: x - nx * 0.6, z: z - nz * 0.6, kind: 'gaze', faceAt: out },
          { x: x - nx * 1.6 + ax * 1.2, z: z - nz * 1.6 + az * 1.2, kind: 'rest', faceAt: out },
          { x: x - nx * 1.6 - ax * 1.2, z: z - nz * 1.6 - az * 1.2, kind: 'mend', faceAt: [x, z] },
        ];
        const members = stall.species.map((def) => ({ species: def, count: Math.max(1, Math.round(EACH / stall.species.length)) }));
        const band = paradeBeings.band({ members, center: [x, z], radius: 2.6, spots, seed: 1000 + i * 77, rooted: stall.world === 'blackhole', faceAt: out });
        bands.push({ name: stall.world ?? 'samples', band });
        const people = stall.world === 'earth' ? 'Holiday-makers' : stall.species[0].name;
        const label = makeLabel(`${people}\n${stall.world ? WORLDS[stall.world].name : 'bell, roller, crawler'}`, { font: 'mono', weight: 600, plate: true, anchorY: 'bottom', fontSize: 44, height: 0.22, align: 'center' });
        label.object.position.set(x + nx * 2.9, ctx.terrain.heightAt(x + nx * 2.9, z + nz * 2.9) + 0.08, z + nz * 2.9);
        // A label's face looks towards -z of its own space.
        label.object.rotation.y = Math.atan2(-nx, -nz);
        labelRoot.add(label.object);
        labels.push(label);
      });
    } else {
      console.warn('[zemanister] lifelab: no free strip for the parade; pass ?parade=x,z,bearing');
    }
    return { systems, bands, labels, labelRoot, paradeBeings, settlement, moonBeings, packs: site !== null, parade };
  }

  function lower(up: Raised): void {
    for (const { band } of up.bands) band.dispose();
    up.bands.length = 0;
    up.paradeBeings.dispose();
    for (const label of up.labels) {
      label.object.removeFromParent();
      label.dispose();
    }
    up.labels.length = 0;
    up.labelRoot.removeFromParent();
    // In reverse: the settlement's place, then the world's beings it borrowed from.
    for (let i = up.systems.length - 1; i >= 0; i--) up.systems[i].system.dispose?.();
    up.systems.length = 0;
  }

  let raised: Raised | null = await raise();
  let visiting: Visit | null = null;

  const log = { on: false, frames: 0, min: { gap: Infinity, who: '' } as Gap, dodgingMost: 0 };
  const clock = { frames: 0, total: 0, worst: 0, stepped: 0 };
  const chunks: StreamChunk[] = [];
  let hidden = false;

  /* -------------------------------------------------------- another world */
  function leave(): void {
    if (visiting) visiting.sample.onFrame = null;
    visiting = null;
  }

  async function visit(world: WorldId, standIn = false): Promise<VisitReport> {
    leave();
    if (!isWorldId(world)) throw new Error(`no such world: ${String(world)}`);
    const { SAMPLES } = await import('./sample-pack');
    if (!SAMPLES.has(world)) {
      if (base.worlds.loaded(world)) throw new Error(`"${world}" is already loaded: visit it before anything else loads it`);
      // Lend it the stand-in pack: where it has none, or in place of its own when that is asked for.
      const own = WORLD_PACKS[world];
      if (!own || standIn) WORLD_PACKS[world] = () => import('./sample-pack');
      try {
        if (!(await base.worlds.load(world))) throw new Error(`"${world}" could not be loaded`);
      } finally {
        if (own) WORLD_PACKS[world] = own;
      }
    }
    const sample = SAMPLES.get(world);
    if (!sample) throw new Error(`"${world}" has a pack of its own: nothing for the lab to show there (lab.visit(world, true) builds the stand-in instead)`);
    const def = WORLDS[world];
    const settlement = sample.settlement;
    await settlement.site?.ensure();

    // Beside it, on whatever ground there is on the side of the world's middle.
    const theirFence = sample.beings?.fence ?? makeFence(base, world);
    const [sx, sz] = settlement.center;
    const reach = Math.hypot(def.center[0] - sx, def.center[1] - sz) || 1;
    const ux = (def.center[0] - sx) / reach;
    const uz = (def.center[1] - sz) / reach;
    const stand = theirFence.nearest(sx + ux * (settlement.radius + 7), sz + uz * (settlement.radius + 7), 1.5, 24, true);
    let rover: { x: number; z: number } | null = null;
    if (stand && base.rover) {
      base.rover.teleport(stand.x, stand.z, Math.atan2(-(sx - stand.x), -(sz - stand.z)));
      rover = stand;
    }
    sample.onFrame = () => {
      if (hidden) show(false);
      if (log.on) record();
    };
    visiting = { world, sample };
    const site = base.worlds.site(settlement.id);
    return {
      world,
      center: settlement.center,
      radius: settlement.radius,
      counts: settlement.built?.counts ?? null,
      staticMeshes: settlement.built?.staticMeshes ?? 0,
      spots: settlement.built?.spots.length ?? 0,
      rover,
      site: site ? { state: site.state, awake: site.awake } : null,
    };
  }

  /* ------------------------------------------------------------ the tests */
  const away = (): boolean => visiting !== null && base.worlds.current.id === visiting.world;

  const allBands = (): { name: string; band: Band }[] => {
    if (away() && visiting) return visiting.sample.settlement.built?.band ? [{ name: visiting.world, band: visiting.sample.settlement.built.band }] : [];
    const out = raised ? raised.bands.slice() : [];
    if (raised?.settlement?.built?.band) out.push({ name: 'burrows', band: raised.settlement.built.band });
    return out;
  };

  /** The settlement a pass is driven through: the visited world's while there, else the burrows. */
  const subject = (): Settlement | null => (away() && visiting ? visiting.sample.settlement : (raised?.settlement ?? null));

  /** Distance from every being to the hull, the smallest of them. */
  function nearest(collect?: (BandCensus & { band: string })[]): Gap {
    const rover = base.rover;
    const out: Gap = { gap: Infinity, who: '' };
    const fl = rover ? Math.hypot(rover.forward.x, rover.forward.z) || 1 : 1;
    for (const { name, band } of allBands()) {
      const census = band.census();
      census.forEach((being, i) => {
        collect?.push({ ...being, band: name });
        if (!rover || rover.stowed || being.hidden) return;
        const rx = being.x - rover.position.x;
        const rz = being.z - rover.position.z;
        const fx = rover.forward.x / fl;
        const fz = rover.forward.z / fl;
        const lx = Math.abs(rx * -fz + rz * fx) - rover.footprint.halfWidth;
        const lz = Math.abs(rx * fx + rz * fz) - rover.footprint.halfLength;
        // Outside the hull's rectangle: distance to it. Inside: how deep, as a negative number.
        const flat = lx > 0 || lz > 0 ? Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) : Math.max(lx, lz);
        const ground = base.terrain.heightAt(being.x, being.z);
        const bottom = rover.position.y - RIDE + rover.footprint.bottom;
        const top = rover.position.y - RIDE + rover.footprint.top;
        const feet = ground + being.rise;
        // Clear above or below the hull counts as its height apart.
        const over = Math.max(feet - top, bottom - (feet + being.top));
        const gap = over > 0 ? Math.hypot(Math.max(flat - being.girth, 0), over) : flat - being.girth;
        if (gap < out.gap) {
          out.gap = gap;
          out.who = `${name}#${i}`;
        }
      });
    }
    return out;
  }

  function record(): void {
    log.frames++;
    const gap = nearest();
    if (gap.gap < log.min.gap) log.min = gap;
    const band = subject()?.built?.band;
    if (band && band.stats.dodging > log.dodgingMost) log.dodgingMost = band.stats.dodging;
  }

  function strays(): { outside: number; fenced: number } {
    let outside = 0;
    let fenced = 0;
    const settlement = subject();
    const band = settlement?.built?.band;
    if (band && settlement) {
      const theirs = settlement.built?.keepOff.fence ?? fence;
      for (const being of band.census()) {
        if (Math.hypot(being.x - settlement.center[0], being.z - settlement.center[1]) > settlement.radius + 0.5) outside++;
        if (!theirs.clear(being.x, being.z, 0, true)) fenced++;
      }
    }
    return { outside, fenced };
  }

  function show(visible: boolean): void {
    hidden = !visible;
    base.scene.traverse((node) => {
      if (node.name.startsWith('beings:') && (node as THREE.InstancedMesh).isInstancedMesh) node.visible = visible && (node as THREE.InstancedMesh).count > 0;
    });
  }

  function teardown(): { colliders: number; children: number } {
    leave();
    for (const chunk of chunks) chunk.dispose();
    chunks.length = 0;
    if (raised) lower(raised);
    raised = null;
    return { colliders: base.physics.world.colliders.len() - before.colliders, children: moonRoot.children.length - before.children };
  }

  return {
    get parade() {
      return raised?.parade ?? null;
    },
    get settlement() {
      return raised?.settlement ?? null;
    },
    get beings() {
      return raised?.moonBeings ?? null;
    },
    get visiting() {
      return visiting?.sample.settlement ?? null;
    },
    get visitors() {
      return visiting?.sample.beings ?? null;
    },
    probe() {
      const beings: (BandCensus & { band: string })[] = [];
      const gap = nearest(beings);
      return { ...gap, beings };
    },
    watch(reset = false) {
      const band = subject()?.built?.band;
      const result = {
        frames: log.frames,
        min: { ...log.min },
        pushes: band?.stats.pushes ?? 0,
        lifts: band?.stats.lifts ?? 0,
        dodgingMost: log.dodgingMost,
        ...strays(),
      };
      if (reset) {
        log.on = true;
        log.frames = 0;
        log.min = { gap: Infinity, who: '' };
        log.dodgingMost = 0;
      }
      return result;
    },
    bench(count) {
      // A band of its own round the rover (so everyone is awake and watching it), stepped flat out.
      const at = base.rover ? { x: base.rover.position.x + 7, z: base.rover.position.z } : { x: 0, z: 0 };
      const spots: SpotDef[] = [];
      for (let i = 0; i < count; i++) {
        const a = i * 2.399963;
        const r = 1.5 + Math.sqrt(i) * 1.3;
        spots.push({ x: at.x + Math.cos(a) * r, z: at.z + Math.sin(a) * r, kind: (['idle', 'tend', 'mend', 'rest', 'gaze'] as const)[i % 5] });
      }
      const bench = createBeings(ctx, 'moon', { fence, species: [{ def: BURROWER, capacity: count }] });
      const band = bench.band({ members: [{ species: BURROWER, count }], center: [at.x, at.z], radius: 12, spots, seed: 99, wake: 0 });
      const frames = 600;
      let stepped = 0;
      const started = performance.now();
      for (let i = 0; i < frames; i++) {
        band.update(1 / 60, i / 60);
        stepped += band.stats.stepped;
      }
      const ms = performance.now() - started;
      band.dispose();
      bench.dispose();
      return { beings: stepped / frames, frames, msPerFrame: ms / frames };
    },
    show,
    roamByHand() {
      const moonBeings = raised?.moonBeings;
      // The pack's roamers are the stream's to build: a cell built here as well would stand twice.
      if (!moonBeings || !base.rover || raised?.packs) return 0;
      const size = ctx.stream.cell;
      const world = WORLDS.moon;
      const fx = base.rover.position.x;
      const fz = base.rover.position.z;
      let made = 0;
      for (const layer of moonBeings.layers) {
        const span = Math.ceil(layer.near / size);
        const cx = Math.floor((fx - world.center[0]) / size);
        const cz = Math.floor((fz - world.center[1]) / size);
        for (let ix = cx - span; ix <= cx + span; ix++) {
          for (let iz = cz - span; iz <= cz + span; iz++) {
            const x = world.center[0] + ix * size;
            const z = world.center[1] + iz * size;
            const dx = Math.max(x - fx, 0, fx - (x + size));
            const dz = Math.max(z - fz, 0, fz - (z + size));
            if (Math.hypot(dx, dz) > layer.near) continue;
            const seed = (Math.imul(world.seed ^ Math.imul(ix, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(iz, 0xc2b2ae35)) >>> 0;
            const chunk = layer.build({ world: 'moon', ix, iz, x, z, size, seed });
            if (chunk && 'dispose' in chunk) {
              chunks.push(chunk);
              made++;
            }
          }
        }
      }
      return made;
    },
    timing() {
      return { frames: clock.frames, msPerFrame: clock.frames ? clock.total / clock.frames : 0, worst: clock.worst, stepped: clock.stepped };
    },
    teardown,
    async rebuild() {
      teardown();
      raised = await raise();
    },
    visit,
    update(dt, elapsed) {
      if (!raised) return;
      const started = performance.now();
      let stepped = 0;
      for (const { system } of raised.systems) system.update?.(dt, elapsed);
      for (const { band } of raised.bands) {
        band.update(dt, elapsed);
        stepped += band.stats.stepped;
      }
      raised.paradeBeings.update(dt, elapsed);
      const band = raised.settlement?.built?.band;
      if (band) stepped += band.stats.stepped;
      const ms = performance.now() - started;
      clock.frames++;
      clock.total += ms;
      clock.stepped = stepped;
      if (ms > clock.worst) clock.worst = ms;
      if (clock.frames > 600) {
        // A rolling figure: forget the far past.
        clock.frames = 300;
        clock.total /= 2;
        clock.worst = ms;
      }
      if (hidden) show(false);
      if (log.on) record();
    },
    fixedUpdate(dt) {
      if (!raised) return;
      for (const { system } of raised.systems) system.fixedUpdate?.(dt);
    },
    dispose() {
      teardown();
    },
  };
}
