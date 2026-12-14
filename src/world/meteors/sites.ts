/**
 * Where a meteor may come down (see ./index.ts for what a shower is): the line the rover is
 * driving, the pool of sites found round where it WILL BE, and the choice of one when a rock
 * is marked.
 *
 * WHY ROUND WHERE IT WILL BE. A landing is felt within 26 m, and a rock lands two seconds and
 * more after it is marked: by then a rover at speed is 30 to 60 m on. So sites are looked for
 * round `ahead`, the point the rover reaches if it holds its line (./plan.ts `lane`), and a
 * rock takes the one nearest its own distance from that point (12 to 22 m), with a site the
 * chase view will have in frame counted as nearer.
 *
 * THE GROUND IS SCARCE, AND A SEARCH LEAVES NONE OF IT OUT. Both worlds were finished before
 * anything fell on them: the open ground between the roads and the places is where their
 * seeded craters, boulders, pebbles and plants are. Reckoned on the worlds' data, a bowl can
 * lie on some 4 % of the Moon and 3 % of Mercury; with their plants laid out as the game
 * grows them, on 0.8 % and 0.3 %; the boulders and the lamps take their share of that.
 * So a search tries every spot of a lattice (AIM.grid) within AIM.reach of `ahead`, a site
 * takes the largest bowl that fits it, from the wanted radius down to the world's smallest (a
 * tight site gets a small bowl), and the pebbles that lie on a bowl's ground go down with it
 * (`notePebbles`, `layPebbles`) instead of barring it.
 *
 * A BIG ROCK'S SITE passes all of these (`R`: the crater's radius; reach = 2.1 R x 1.06):
 *   rover, ahead  at least 12 m from the rover as it stands and from `ahead`
 *   lane          at least 10 m from the line it is driving, every stretch of it
 *   far           at most 45 m from `ahead`
 *   fence         the reach and FRESH.berth (2 m) from everything fenced (`fence.gap`): every
 *                 disc, road, bare strip, apron, lamp, sign, find, boulder and loose stone;
 *                 and from the settlement's disc
 *   place         FRESH.discs outside every place's disc
 *   edge          FRESH.edge inside the world's radius
 *   crater        from every crater, seeded or fresh, what the world's own craters keep from
 *                 one another: 1.6 radii (its own and the other's together) and a metre
 *   where         the pack's own say (Mercury: the ring solid things keep to, off every ray)
 *   unbuilt       `ctx.stream.ready`: what stands there can be seen
 *   clutter       no plant within 1.5 R + 0.5 m: beyond that the ground moves under 5 cm
 *                 (the snapshot, below)
 *   trunk         no solid plant within the reach and 2 m
 *   level         33 heights (the middle, 8 each at R and 1.5 R, 16 at 2.2 R, the ring's first
 *                 circle): all within 0.3 m of a plane no steeper than 0.25. The ring stands on
 *                 that plane, lifted clear of every sample of it
 *   tracks        not across the rover's last 11 s of positions
 *   solid         ONE `intersectionsWithShape` with a ball of the reach and 1 m: no collider
 *                 but the heightfield and dynamic bodies
 * The rules from `fence` to `level` are asked when a site is found. Those that move with the
 * rover, `unbuilt`, `crater` (a bowl may have been dug since), the plants as they stand at
 * that moment and `solid` are asked again when a rock takes it. The 20 m from places, the
 * lane's 10 m and the 12 m from the rover never give. A small rock digs nothing, so it needs
 * little: 8 to 40 m from `ahead` and from the rover, off the lane, 2 m of the fence, 6 m
 * outside every disc and the settlement's, inside the edge.
 *
 * THE SNAPSHOT is taken at the start of every search, round that search's middle, out to
 * 60 m: every plant of `plants.forEach` (what a visitor planted is among them). One
 * pre-allocated list of 4,096 points in 4 m buckets; a bucket that could not take a point
 * counts as full.
 *
 * THE PEBBLES are the instances of EVERY mesh of each name the pack gives (found once, by
 * walking the world's group: the scatter makes one pebble mesh per sector). They have no
 * collider and are stood on the ground when they are built, so a bowl dug under one would
 * leave it hanging. At a landing that digs, every instance within the bowl's reach is noted
 * with the ground's height under it BEFORE the dig, and moved by what the ground moved
 * AFTER it. Every instance is read up to the buffer's own count, not the mesh's: a lower tier
 * thins what is drawn, and the pebble still lies there. A matrix of zeros (a hidden instance,
 * a pool's free slot) is skipped. (They first barred a site within 1.5 R + 0.5 m, as the
 * plants do: up to 2,600 of them lie on the Moon's open ground, each barring 80 to 145 m² of it.)
 *
 * THE RULES IT KEEPS. Nothing is allocated once the first search has run: the pool, the
 * snapshot, the ring of positions and every scratch are made once. A search is a generator
 * for `ctx.stream.run`, in slices of about a millisecond; a stale one stops at its next slice.
 *
 * DEBUG: through ./index.ts (`debug.sites`, with `failed`: every spot tried in this visit by
 * the first rule that failed it; `debug.test`, `debug.find`, `debug.ahead`).
 *
 * Reckoned, not driven: how much ground passes is not known until it is driven.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { WORLDS } from '../../config';
import { FRESH, freshReach, type ShowerDef } from '../../contract/meteors';
import type { GameContext, RoverSystem } from '../../types';
import type { Fence } from '../life/fence';
import type { PlantLayers } from '../life/plants';
import type { Random } from '../terrain/noise';
import { AIM, METEORS, createLane, fitPlane, lane, laneGap, type Lane, type Plane, type Rock } from './plan';

/** The rover's last positions: this many, one every this many seconds (11 s: as long as a tyre track lasts). */
const TRACK = 22;
const TRACK_EVERY = 0.5;
/** The snapshot: points it holds, the edge of a bucket, buckets a side (the square 60 m either way of its middle). */
const POINTS = 4096;
const BUCKET = 4;
const SIDE = Math.ceil((2 * AIM.snapshot) / BUCKET);
/** Numbers kept for a big site: x, z, radius, the plane's height and two slopes, the ring's lift. */
const BIG = 7;
/** Two sites nearer than this are one. */
const SAME = 3;
/** The heights a ring's ground is judged by: the middle, 8 each at R and 1.5 R, 16 at METEORS.ring R. */
const SAMPLES = 33;
/** A site in the frame is judged this high over its ground. */
const SEEN_UP = 0.5;
/** Metres of ground a bowl changes for every metre of its radius (`freshReach`). */
const REACH = freshReach(1);
/** The pebbles one landing can take down with its ground: far more than lie on a bowl's reach (those past it stay where they were). */
const PEBBLES = 256;
/** What a spot tried by a search can fail by, in the order they are asked; and 'passed'. */
const RULES = ['rover', 'ahead', 'lane', 'fence', 'place', 'edge', 'crater', 'where', 'unbuilt', 'clutter', 'trunk', 'level', 'passed'] as const;

export interface SiteDeps {
  readonly fence: Fence;
  readonly plants: PlantLayers | null;
  /** Names of the instanced meshes of small things with no collider (pebbles): what lies on a bowl's ground goes down with it. */
  readonly clutter: readonly string[];
  /** The pack's own say on where a crater of `reach` may lie. */
  where?(x: number, z: number, reach: number): boolean;
}

export interface SiteStats {
  /** Sites in hand. */
  big: number;
  small: number;
  /** Spots the last search tried and how many passed as big sites; its milliseconds; the pebble meshes found; the plants in the snapshot. */
  tried: number;
  passed: number;
  ms: number;
  meshes: number;
  clutter: number;
  /** Every spot tried by every search of this visit, by the first rule that failed it (see the header), and those that 'passed'. One live object. */
  readonly failed: Record<(typeof RULES)[number], number>;
}

export interface Sites {
  /** The line the rover is driving, as of the last `track`. One live object. */
  readonly line: Readonly<Lane>;
  readonly stats: Readonly<SiteStats>;
  /** One fixed step: the ring of the rover's positions, the turn read from it, and the lane (`T`: seconds from a mark to its landing; `boost`: the world's boost speed). */
  track(rover: RoverSystem, dt: number, T: number, boost: number): void;
  /** The lane alone, as the rover stands and goes now: for whoever asks between two steps. */
  aim(rover: RoverSystem, T: number, boost: number): void;
  /** The rover was put somewhere, or carried: its positions and the pool mean nothing now. */
  reset(): void;
  /** Metres from (x, z) to the edge of the nearest place's disc; negative inside one. */
  placeGap(x: number, z: number): number;
  /**
   * A search, for `ctx.stream.run`: every spot of a lattice of AIM.grid metres within
   * AIM.reach of (ax, az), the lattice lying elsewhere at every search. It stops at its next
   * slice once `wanted()` is false.
   */
  search(wanted: () => boolean, ax: number, az: number, roll: Random): Generator<void, void, void>;
  /**
   * Take a site for `rock` (its `big`, `target` and, a big one, its `radius` are read; where it
   * lands, its plane and `aimed` are written). `first`: the first big rock of a shower to find
   * ground. False if no site in hand passes as the ground and the rover stand now.
   */
  pick(rock: Rock, first: boolean, rover: RoverSystem, camera: THREE.Camera, roll: Random): boolean;
  /** Why no big rock may land at (x, z) whatever else is true of it: 'rover', 'ahead', 'lane', or ''. The rules that are never forced. */
  near(x: number, z: number, rover: RoverSystem): string;
  /** Why a crater of `radius` may not land at (x, z): '' if it may, else the first rule that fails (see the header). */
  test(x: number, z: number, radius: number, rover: RoverSystem): string;
  /** A bowl that changes the ground out to `reach` is about to be dug at (x, z): note the pebbles that lie there, with the ground under each. Call it BEFORE the dig. */
  notePebbles(x: number, z: number, reach: number): void;
  /** The bowl was dug: every pebble noted goes down, or up, with the ground under it. Returns how many there were. */
  layPebbles(): number;
  /** Lay `rock` at (x, z) on the plane of the ground there (its `radius` is read): for a rock that is put down by hand. */
  lay(rock: Rock, x: number, z: number): void;
  /** The nearest spot to (x, z) within `search` metres where a crater of `radius` passes every rule that does not move with the rover; null if none. Allocates its answer: for checks. */
  find(x: number, z: number, search: number, radius: number): { x: number; z: number } | null;
  /** Is (x, z) in the camera's frame, half a metre over its ground? */
  seen(x: number, z: number, camera: THREE.Camera): boolean;
}

export function createSites(ctx: GameContext, def: Readonly<ShowerDef>, deps: SiteDeps): Sites {
  const world = WORLDS[def.world];
  const ground = ctx.terrain.of(def.world);
  const terrain = ctx.terrain;
  const { fence, plants } = deps;
  const [cx, cz] = world.center;
  const inside = world.radius - FRESH.edge;
  const camp = world.life.settlement;

  const line = createLane();
  const failed = Object.fromEntries(RULES.map((rule) => [rule, 0])) as Record<(typeof RULES)[number], number>;
  const stats: SiteStats = { big: 0, small: 0, tried: 0, passed: 0, ms: 0, meshes: 0, clutter: 0, failed };

  /* ------------------------------------------------- the rover's positions */

  const trackX = new Float32Array(TRACK);
  const trackZ = new Float32Array(TRACK);
  let tracked = 0;
  let trackAt = 0;
  let trackClock = 0;
  /** The bearing of the rover's velocity at the last sample (NaN: it stood), and how fast it has turned since, rad/s. */
  let bearing = Number.NaN;
  let turn = 0;

  /* --------------------------------------------------------- the snapshot */

  // Made at the first search: nothing of it exists on a world whose sky never fell.
  let points: Float32Array | null = null;
  let bucketOf = new Uint16Array(0);
  let order = new Uint16Array(0);
  /** Where each bucket's points begin in `order` (one entry more than there are buckets), and how many it has taken so far. */
  let starts = new Uint16Array(0);
  let filled = new Uint16Array(0);
  /** A bucket that could not take a point: counted as full. */
  let full = new Uint8Array(0);
  let held = 0;
  /** The corner of the square the snapshot covers; `snapped` false until one is taken. */
  let snapX = 0;
  let snapZ = 0;
  let snapped = false;
  /** The pebbles: the instanced meshes of the names the pack gave, found once. */
  let meshes: THREE.InstancedMesh[] | null = null;

  const add = (x: number, z: number): void => {
    const bx = Math.floor((x - snapX) / BUCKET);
    const bz = Math.floor((z - snapZ) / BUCKET);
    if (bx < 0 || bz < 0 || bx >= SIDE || bz >= SIDE || !points) return;
    const bucket = bz * SIDE + bx;
    if (held >= POINTS) {
      full[bucket] = 1;
      return;
    }
    points[held * 2] = x;
    points[held * 2 + 1] = z;
    bucketOf[held++] = bucket;
  };
  const addPlant = (_species: unknown, x: number, _y: number, z: number): void => add(x, z);

  const findMeshes = (): void => {
    const list: THREE.InstancedMesh[] = [];
    const names = deps.clutter;
    const counts = names.map(() => 0);
    ctx.scene.traverse((object) => {
      const at = names.indexOf(object.name);
      if (at < 0 || !(object instanceof THREE.InstancedMesh)) return;
      list.push(object);
      counts[at]++;
    });
    names.forEach((name, i) => {
      if (counts[i] === 0) console.warn(`[zemanister] ${def.world}: the meteors found no mesh named "${name}": nothing of that name goes down with a crater's ground`);
    });
    meshes = list;
    stats.meshes = list.length;
  };

  /** Read every plant that stands within AIM.snapshot of (x, z) into the buckets. */
  const snap = (x: number, z: number): void => {
    if (!points) {
      points = new Float32Array(POINTS * 2);
      bucketOf = new Uint16Array(POINTS);
      order = new Uint16Array(POINTS);
      starts = new Uint16Array(SIDE * SIDE + 1);
      filled = new Uint16Array(SIDE * SIDE);
      full = new Uint8Array(SIDE * SIDE);
    }
    // The pebbles' meshes, at the first search: a name that finds none is warned of then, not at the first landing.
    if (!meshes) findMeshes();
    snapX = x - AIM.snapshot;
    snapZ = z - AIM.snapshot;
    snapped = true;
    held = 0;
    full.fill(0);
    plants?.forEach(addPlant);
    // Sorted into their buckets: a count, then each to its place.
    starts.fill(0);
    for (let i = 0; i < held; i++) starts[bucketOf[i] + 1]++;
    for (let i = 0; i < SIDE * SIDE; i++) starts[i + 1] += starts[i];
    filled.fill(0);
    for (let i = 0; i < held; i++) order[starts[bucketOf[i]] + filled[bucketOf[i]]++] = i;
    stats.clutter = held;
  };

  /**
   * Metres from (x, z) to the nearest plant of the snapshot within `radius` of it; Infinity if
   * there is none that near. Outside the snapshot nothing is known, and that counts as a plant
   * on the very spot (0); so does a bucket that could not take one.
   */
  const plantGap = (x: number, z: number, radius: number): number => {
    if (!snapped || !points) return 0;
    const bx0 = Math.floor((x - radius - snapX) / BUCKET);
    const bx1 = Math.floor((x + radius - snapX) / BUCKET);
    const bz0 = Math.floor((z - radius - snapZ) / BUCKET);
    const bz1 = Math.floor((z + radius - snapZ) / BUCKET);
    if (bx0 < 0 || bz0 < 0 || bx1 >= SIDE || bz1 >= SIDE) return 0;
    let nearestSq = radius * radius;
    let found = false;
    for (let bz = bz0; bz <= bz1; bz++) {
      for (let bx = bx0; bx <= bx1; bx++) {
        const bucket = bz * SIDE + bx;
        if (full[bucket] === 1) return 0;
        for (let k = starts[bucket]; k < starts[bucket + 1]; k++) {
          const i = order[k];
          const dx = points[i * 2] - x;
          const dz = points[i * 2 + 1] - z;
          const dSq = dx * dx + dz * dz;
          if (dSq <= nearestSq) {
            nearestSq = dSq;
            found = true;
          }
        }
      }
    }
    return found ? Math.sqrt(nearestSq) : Infinity;
  };

  /* ---------------------------------------------------------- the pebbles */

  // The pebbles on the ground a bowl is about to change: which mesh, which instance, and the ground's height under each before the dig. Made at the first landing that digs.
  let pebbleMesh = new Uint16Array(0);
  let pebbleAt = new Uint32Array(0);
  let pebbleGround = new Float32Array(0);
  let pebbles = 0;

  const notePebbles = (x: number, z: number, reach: number): void => {
    if (!meshes) findMeshes();
    if (pebbleMesh.length === 0) {
      pebbleMesh = new Uint16Array(PEBBLES);
      pebbleAt = new Uint32Array(PEBBLES);
      pebbleGround = new Float32Array(PEBBLES);
    }
    pebbles = 0;
    const list = meshes ?? [];
    const reachSq = reach * reach;
    for (let m = 0; m < list.length; m++) {
      // The buffer as it stands (a pool that grew has a new one), and all of it: a lower tier draws fewer, they all lie there.
      const array = list[m].instanceMatrix.array;
      const count = list[m].instanceMatrix.count;
      for (let i = 0; i < count; i++) {
        const o = i * 16;
        // A matrix of zeros: hidden, or a free slot.
        if (array[o + 15] === 0) continue;
        const dx = array[o + 12] - x;
        const dz = array[o + 14] - z;
        if (dx * dx + dz * dz > reachSq) continue;
        if (pebbles >= PEBBLES) return;
        pebbleMesh[pebbles] = m;
        pebbleAt[pebbles] = i;
        pebbleGround[pebbles] = terrain.heightAt(array[o + 12], array[o + 14]);
        pebbles++;
      }
    }
  };

  const layPebbles = (): number => {
    const list = meshes ?? [];
    // They were noted mesh by mesh, each mesh's from its lowest instance up: one range a mesh, sent as its owner sends its own (by range).
    let k = 0;
    while (k < pebbles) {
      const mesh = list[pebbleMesh[k]];
      const matrices = mesh.instanceMatrix;
      const array = matrices.array;
      const first = pebbleAt[k];
      let last = first;
      for (; k < pebbles && list[pebbleMesh[k]] === mesh; k++) {
        const o = pebbleAt[k] * 16;
        array[o + 13] += terrain.heightAt(array[o + 12], array[o + 14]) - pebbleGround[k];
        last = pebbleAt[k];
      }
      matrices.addUpdateRange(first * 16, (last - first + 1) * 16);
      matrices.needsUpdate = true;
    }
    const laid = pebbles;
    pebbles = 0;
    return laid;
  };

  /* ------------------------------------------------------------ the rules */

  const placeGap = (x: number, z: number): number => {
    let nearest = Infinity;
    for (const zone of world.zones) {
      const gap = Math.hypot(x - zone.center[0], z - zone.center[1]) - zone.radius;
      if (gap < nearest) nearest = gap;
    }
    return nearest;
  };

  /** The rules that are never forced: the rover as it stands, where it will be, the line it is driving. */
  const near = (x: number, z: number, rover: RoverSystem): string => {
    const p = rover.position;
    if (Math.hypot(x - p.x, z - p.z) < AIM.rover) return 'rover';
    if (Math.hypot(x - line.aheadX, z - line.aheadZ) < AIM.rover) return 'ahead';
    if (laneGap(x, z, line) < AIM.off) return 'lane';
    return '';
  };

  /** Is (x, z) across the rover's fresh tracks, within `reach`? */
  const tracksCross = (x: number, z: number, reach: number): boolean => {
    for (let i = 0; i < tracked; i++) {
      if (Math.hypot(x - trackX[i], z - trackZ[i]) < reach) return true;
    }
    return false;
  };

  /**
   * The largest bowl the craters, seeded and fresh, leave room for at (x, z), as its radius: it
   * keeps from each what the world's own craters keep from one another (AIM.apart radii, its
   * own and the other's together, and AIM.apartMore metres). Infinity where there is none near.
   */
  const craterRoom = (x: number, z: number): number => {
    let most = Infinity;
    for (const other of ground.craters) {
      const room = (Math.hypot(x - other.x, z - other.z) - AIM.apartMore) / AIM.apart - other.radius;
      if (room < most) most = room;
    }
    for (const other of ground.fresh) {
      const room = (Math.hypot(x - other.x, z - other.z) - AIM.apartMore) / AIM.apart - other.radius;
      if (room < most) most = room;
    }
    return most;
  };

  // The ring's ground: where its heights are taken, as unit offsets (the middle first), and what they are fitted to.
  const offsets = new Float32Array(SAMPLES * 2);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    offsets[(1 + i) * 2] = Math.cos(a);
    offsets[(1 + i) * 2 + 1] = Math.sin(a);
    offsets[(9 + i) * 2] = Math.cos(a + Math.PI / 8) * 1.5;
    offsets[(9 + i) * 2 + 1] = Math.sin(a + Math.PI / 8) * 1.5;
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    offsets[(17 + i) * 2] = Math.cos(a) * METEORS.ring;
    offsets[(17 + i) * 2 + 1] = Math.sin(a) * METEORS.ring;
  }
  const samples = new Float32Array(SAMPLES * 3);
  const plane: Plane = { y: 0, sx: 0, sz: 0, over: 0, off: 0 };

  /** Fit the plane of the ground a ring of `radius` at (x, z) closes over into `plane`. */
  const fitGround = (x: number, z: number, radius: number): void => {
    for (let i = 0; i < SAMPLES; i++) {
      const dx = offsets[i * 2] * radius;
      const dz = offsets[i * 2 + 1] * radius;
      samples[i * 3] = dx;
      samples[i * 3 + 1] = dz;
      samples[i * 3 + 2] = terrain.heightAt(x + dx, z + dz);
    }
    fitPlane(samples, SAMPLES, plane);
  };

  /** The radius of the bowl the last `fixed` that passed found room for. */
  let fitted = 0;

  /**
   * The rules that do not move with the rover, cheapest first: '' if a bowl may lie at (x, z),
   * else the first that fails. `shrink`: the bowl may be smaller than `wanted`, down to the
   * world's smallest (a tight site gets a small bowl); without it, it is `wanted` or nothing.
   * Where it passes, the bowl's radius is left in `fitted` and the plane of its ground in `plane`.
   */
  const fixed = (x: number, z: number, wanted: number, shrink: boolean): string => {
    const least = shrink ? Math.min(wanted, def.radius[0]) : wanted;
    // The ground a bowl changes ends FRESH.berth short of everything fenced. (The fence's `gap` leaves the settlement out: asked apart.)
    let radius = Math.min(wanted, (Math.min(fence.gap(x, z), fence.settlementGap(x, z)) - FRESH.berth) / REACH);
    if (!(radius >= least)) return 'fence';
    if (placeGap(x, z) < FRESH.discs) return 'place';
    if (!(Math.hypot(x - cx, z - cz) <= inside)) return 'edge';
    radius = Math.min(radius, craterRoom(x, z));
    if (!(radius >= least)) return 'crater';
    if (deps.where !== undefined && !deps.where(x, z, radius * REACH)) {
      // The pack may still let the smallest lie here.
      if (radius === least || !deps.where(x, z, least * REACH)) return 'where';
      radius = least;
    }
    if (!ctx.stream.ready(x, z)) return 'unbuilt';
    // No plant where the ground moves: the nearest says how large the bowl may be.
    radius = Math.min(radius, (plantGap(x, z, AIM.clutter * radius + AIM.clutterMore) - AIM.clutterMore) / AIM.clutter);
    if (!(radius >= least)) return 'clutter';
    if (plants?.trunkNear(x, z, radius * REACH + AIM.trunkMore)) {
      if (radius === least || plants.trunkNear(x, z, least * REACH + AIM.trunkMore)) return 'trunk';
      radius = least;
    }
    fitGround(x, z, radius);
    if (plane.off > AIM.level || Math.hypot(plane.sx, plane.sz) > AIM.slope) return 'level';
    fitted = radius;
    return '';
  };

  // The plants as they stand now (one thing planted since the snapshot was not in it).
  let plantX = 0;
  let plantZ = 0;
  let plantSq = 0;
  let plantHit = false;
  const meetPlant = (_species: unknown, x: number, _y: number, z: number): void => {
    if ((x - plantX) ** 2 + (z - plantZ) ** 2 <= plantSq) plantHit = true;
  };
  const planted = (x: number, z: number, radius: number): boolean => {
    if (!plants) return false;
    plantX = x;
    plantZ = z;
    plantSq = radius * radius;
    plantHit = false;
    plants.forEach(meetPlant);
    return plantHit;
  };

  // The collider probe: whatever a later feature stands on open ground without telling anyone.
  const { rapier } = ctx.physics;
  const ball = new rapier.Ball(1);
  const upright = { x: 0, y: 0, z: 0, w: 1 };
  const probeAt = { x: 0, y: 0, z: 0 };
  let blocked = false;
  const meet = (collider: RAPIER.Collider): boolean => {
    if (collider.shapeType() === rapier.ShapeType.HeightField) return true;
    const body = collider.parent();
    if (body && body.isDynamic()) return true;
    blocked = true;
    return false;
  };
  const solid = (x: number, z: number, reach: number): boolean => {
    ball.radius = reach + AIM.solidMore;
    probeAt.x = x;
    probeAt.y = terrain.heightAt(x, z);
    probeAt.z = z;
    blocked = false;
    ctx.physics.world.intersectionsWithShape(probeAt, upright, ball, meet, rapier.QueryFilterFlags.EXCLUDE_SENSORS);
    return blocked;
  };

  /** The rules asked again when a rock takes a site: as the ground stands at that moment. */
  const late = (x: number, z: number, radius: number): string => {
    const reach = radius * REACH;
    if (!ctx.stream.ready(x, z)) return 'unbuilt';
    if (craterRoom(x, z) < radius) return 'crater';
    if (planted(x, z, AIM.clutter * radius + AIM.clutterMore)) return 'clutter';
    if (plants?.trunkNear(x, z, reach + AIM.trunkMore)) return 'trunk';
    if (tracksCross(x, z, reach)) return 'tracks';
    if (solid(x, z, reach)) return 'solid';
    return '';
  };

  const smallOk = (x: number, z: number, rover: RoverSystem): boolean => {
    const p = rover.position;
    const ahead = Math.hypot(x - line.aheadX, z - line.aheadZ);
    if (ahead < AIM.small[0] || ahead > AIM.small[1]) return false;
    const here = Math.hypot(x - p.x, z - p.z);
    return here >= AIM.small[0] && here <= AIM.small[1] && laneGap(x, z, line) >= AIM.off;
  };
  const smallFixed = (x: number, z: number): boolean =>
    fence.clear(x, z, AIM.smallFence) &&
    placeGap(x, z) >= AIM.smallDiscs &&
    (!camp || Math.hypot(x - camp.center[0], z - camp.center[1]) - camp.radius >= AIM.smallDiscs) &&
    Math.hypot(x - cx, z - cz) <= inside;

  /* ------------------------------------------------------------- the pool */

  const big = new Float32Array(AIM.big * BIG);
  const small = new Float32Array(AIM.smalls * 2);
  /** The small sites of the search under way: they take the others' place when it is done. */
  const smallNext = new Float32Array(AIM.smalls * 2);

  const dropBig = (index: number): void => {
    stats.big--;
    big.copyWithin(index * BIG, stats.big * BIG, stats.big * BIG + BIG);
  };
  const dropSmall = (index: number): void => {
    stats.small--;
    small.copyWithin(index * 2, stats.small * 2, stats.small * 2 + 2);
  };

  /** Keep a big site: in a free place, or in the place of the one furthest from (ax, az). */
  const keepBig = (x: number, z: number, radius: number, ax: number, az: number): void => {
    let at = stats.big;
    let furthest = -1;
    for (let i = 0; i < stats.big; i++) {
      const d = Math.hypot(big[i * BIG] - x, big[i * BIG + 1] - z);
      if (d < SAME) return;
      const out = Math.hypot(big[i * BIG] - ax, big[i * BIG + 1] - az);
      if (out > furthest) {
        furthest = out;
        if (stats.big >= AIM.big) at = i;
      }
    }
    if (stats.big >= AIM.big) {
      if (furthest <= Math.hypot(x - ax, z - az)) return;
    } else stats.big++;
    const o = at * BIG;
    big[o] = x;
    big[o + 1] = z;
    big[o + 2] = radius;
    big[o + 3] = plane.y;
    big[o + 4] = plane.sx;
    big[o + 5] = plane.sz;
    // Lifted by the most any sample stands above the plane, and a little: no sampled point of the ground is above the ring.
    big[o + 6] = plane.over + 0.05;
  };

  /** Let go of every site further than AIM.snapshot from (ax, az). */
  const prune = (ax: number, az: number): void => {
    for (let i = stats.big - 1; i >= 0; i--) {
      if (Math.hypot(big[i * BIG] - ax, big[i * BIG + 1] - az) > AIM.snapshot) dropBig(i);
    }
    for (let i = stats.small - 1; i >= 0; i--) {
      if (Math.hypot(small[i * 2] - ax, small[i * 2 + 1] - az) > AIM.snapshot) dropSmall(i);
    }
  };

  /* ------------------------------------------------------------ the frame */

  const frustum = new THREE.Frustum();
  const screen = new THREE.Matrix4();
  const spot = new THREE.Vector3();
  const frame = (camera: THREE.Camera): void => {
    frustum.setFromProjectionMatrix(screen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  };
  const framed = (x: number, y: number, z: number): boolean => frustum.containsPoint(spot.set(x, y, z));

  const writeBig = (rock: Rock, index: number): void => {
    const o = index * BIG;
    rock.x = big[o];
    rock.z = big[o + 1];
    rock.radius = big[o + 2];
    rock.plane.y = big[o + 3];
    rock.plane.sx = big[o + 4];
    rock.plane.sz = big[o + 5];
    rock.lift = big[o + 6];
    rock.y = rock.plane.y;
    rock.aimed = Math.hypot(rock.x - line.aheadX, rock.z - line.aheadZ);
  };

  return {
    line,
    stats,

    track(rover, dt, T, boost) {
      const p = rover.position;
      const v = rover.velocity;
      trackClock += dt;
      if (tracked === 0 || trackClock >= TRACK_EVERY) {
        const speed = Math.hypot(v.x, v.z);
        const now = speed >= AIM.slow ? Math.atan2(v.x, v.z) : Number.NaN;
        if (tracked > 0 && !Number.isNaN(now) && !Number.isNaN(bearing)) {
          // The short way round, over the time since the last sample.
          const swing = Math.atan2(Math.sin(now - bearing), Math.cos(now - bearing));
          turn = swing / Math.max(trackClock, TRACK_EVERY);
        } else turn = 0;
        bearing = now;
        trackClock = 0;
        trackX[trackAt] = p.x;
        trackZ[trackAt] = p.z;
        trackAt = (trackAt + 1) % TRACK;
        if (tracked < TRACK) tracked++;
      }
      lane(p.x, p.z, v.x, v.z, turn, T, boost, line);
    },

    aim(rover, T, boost) {
      lane(rover.position.x, rover.position.z, rover.velocity.x, rover.velocity.z, turn, T, boost, line);
    },

    reset() {
      tracked = 0;
      trackAt = 0;
      trackClock = 0;
      bearing = Number.NaN;
      turn = 0;
      stats.big = 0;
      stats.small = 0;
      snapped = false;
    },

    placeGap,

    *search(wanted, ax, az, roll) {
      const rover = ctx.rover as RoverSystem | undefined;
      if (!rover) return;
      // Given up before it began (the stream holds a world's jobs while the rover is away): nothing is worked out.
      if (!wanted()) return;
      let from = performance.now();
      let ms = 0;
      // The fence's part of the ground the candidates fall on, in pieces of its own.
      if (fence.prepare) {
        for (let i = -1; i <= 1; i++) {
          for (let j = -1; j <= 1; j++) {
            ms += performance.now() - from;
            yield* fence.prepare(ax + i * ctx.stream.cell, az + j * ctx.stream.cell);
            from = performance.now();
            if (!wanted()) return;
          }
        }
      }
      snap(ax, az);
      prune(ax, az);
      // Every spot of a lattice within the reach: the little ground there is must not be missed. The lattice lies elsewhere at every search, so what one stepped over the next lands on.
      const steps = Math.ceil(AIM.reach / AIM.grid);
      const shiftX = (roll() - 0.5) * AIM.grid;
      const shiftZ = (roll() - 0.5) * AIM.grid;
      let tried = 0;
      let passed = 0;
      let smalls = 0;
      for (let j = -steps; j <= steps; j++) {
        for (let i = -steps; i <= steps; i++) {
          const x = ax + i * AIM.grid + shiftX;
          const z = az + j * AIM.grid + shiftZ;
          if (Math.hypot(x - ax, z - az) > AIM.reach) continue;
          if (performance.now() - from >= 1) {
            ms += performance.now() - from;
            yield;
            from = performance.now();
            if (!wanted()) return;
          }
          tried++;
          // The largest bowl the spot has room for, from a radius drawn for it down to the world's smallest.
          const reason = near(x, z, rover) || fixed(x, z, def.radius[0] + roll() * (def.radius[1] - def.radius[0]), true);
          if (reason === '') {
            keepBig(x, z, fitted, ax, az);
            passed++;
            failed.passed++;
          } else failed[reason as (typeof RULES)[number]]++;
          if (!smallFixed(x, z)) continue;
          // Any of them, from all round: each has the same chance of being one of those kept.
          const at = smalls < AIM.smalls ? smalls : Math.floor(roll() * (smalls + 1));
          smalls++;
          if (at >= AIM.smalls) continue;
          smallNext[at * 2] = x;
          smallNext[at * 2 + 1] = z;
        }
      }
      small.set(smallNext);
      stats.small = Math.min(smalls, AIM.smalls);
      stats.tried = tried;
      stats.passed = passed;
      stats.ms = ms + performance.now() - from;
    },

    pick(rock, first, rover, camera, roll) {
      if (!rock.big) {
        // Any that still stands right for the rover: from a place in the list drawn each time.
        const start = Math.floor(roll() * stats.small);
        for (let k = 0; k < stats.small; k++) {
          const i = (start + k) % stats.small;
          const x = small[i * 2];
          const z = small[i * 2 + 1];
          if (!smallOk(x, z, rover)) continue;
          rock.x = x;
          rock.z = z;
          rock.y = terrain.heightAt(x, z);
          rock.aimed = Math.hypot(x - line.aheadX, z - line.aheadZ);
          dropSmall(i);
          return true;
        }
        return false;
      }
      frame(camera);
      // Where the chase view will be at the landing: carried along the lane to `ahead`.
      const carryX = line.aheadX - rover.position.x;
      const carryZ = line.aheadZ - rover.position.z;
      for (;;) {
        let best = -1;
        let least = Infinity;
        for (let i = 0; i < stats.big; i++) {
          const o = i * BIG;
          const x = big[o];
          const z = big[o + 1];
          const out = Math.hypot(x - line.aheadX, z - line.aheadZ);
          if (out > AIM.reach || near(x, z, rover) !== '') continue;
          // Nearest its target; one the view will have in frame counts as nearer; one beyond the band only when none nearer passes.
          let score = Math.abs(out - rock.target);
          if (out > AIM.others[1]) score += 1000;
          else if (framed(x - carryX, big[o + 3] + SEEN_UP, z - carryZ)) score -= AIM.frame[first ? 0 : 1];
          if (score < least) {
            least = score;
            best = i;
          }
        }
        if (best < 0) return false;
        const o = best * BIG;
        if (late(big[o], big[o + 1], big[o + 2]) === '') {
          writeBig(rock, best);
          dropBig(best);
          return true;
        }
        // It no longer stands: dropped, and the next is taken.
        dropBig(best);
      }
    },

    near,

    test(x, z, radius, rover) {
      const moving = near(x, z, rover);
      if (moving !== '') return moving;
      if (Math.hypot(x - line.aheadX, z - line.aheadZ) > AIM.reach) return 'far';
      // What grows round it, as it stands now: a snapshot of its own if the last one does not reach.
      const margin = AIM.clutter * radius + AIM.clutterMore;
      if (!snapped || Math.abs(x - snapX - AIM.snapshot) + margin > AIM.snapshot || Math.abs(z - snapZ - AIM.snapshot) + margin > AIM.snapshot) snap(x, z);
      return fixed(x, z, radius, false) || late(x, z, radius);
    },

    notePebbles,
    layPebbles,

    lay(rock, x, z) {
      fitGround(x, z, rock.radius);
      rock.x = x;
      rock.z = z;
      rock.plane.y = plane.y;
      rock.plane.sx = plane.sx;
      rock.plane.sz = plane.sz;
      rock.lift = plane.over + 0.05;
      rock.y = plane.y;
      rock.aimed = Math.hypot(x - line.aheadX, z - line.aheadZ);
    },

    find(x, z, search, radius) {
      snap(x, z);
      const reach = radius * REACH;
      const passes = (px: number, pz: number): boolean => fixed(px, pz, radius, false) === '' && !solid(px, pz, reach);
      if (passes(x, z)) return { x, z };
      // Rings of growing radius: the first spot that passes on the nearest ring wins.
      const step = 2;
      for (let r = step; r <= Math.min(search, AIM.snapshot - 8); r += step) {
        const count = Math.max(8, Math.round((2 * Math.PI * r) / step));
        for (let n = 0; n < count; n++) {
          const angle = (n / count) * Math.PI * 2;
          const px = x + Math.sin(angle) * r;
          const pz = z + Math.cos(angle) * r;
          if (passes(px, pz)) return { x: px, z: pz };
        }
      }
      return null;
    },

    seen(x, z, camera) {
      frame(camera);
      return framed(x, terrain.heightAt(x, z) + SEEN_UP, z);
    },
  };
}
