/**
 * A world's rock field, built by cell round the rover (decision 12 C).
 *
 *  - boulders, alone or two or three leaning together, and now and then a pile: big enough to
 *    matter, so they cast shadows and are solid, a rover's width apart and well back from
 *    every road;
 *  - pebbles with no collider, gathered where rubble would be: round the boulders and in a
 *    few stony patches;
 *  - a few loose standing stones near the roads, for the rover to knock away.
 *
 * All of it is in the world's own tones and drawn from a handful of pooled instanced meshes
 * (three rock shapes, a pile, a pebble, the loose stone: at most eleven draw calls with their
 * shadows, however large the world). What stands in a cell is a pure function of the cell:
 * `plan` works it out once from `cellRandom` and the fence and keeps it, and four readers
 * share it: the layer that draws the rocks, the layer that draws the pebbles, the exact layer
 * that makes the rocks near the rover solid (`STREAM.touch`), and `gap`, which tells the plant
 * fence where the rocks are, also in cells that are not built.
 *
 * Every layer builds its cell in pieces of about a millisecond (`sliced`, world/life/fence.ts):
 * the fence's part of the cell first, then the plan, then a boulder's hulls or a loose stone's
 * body at a time, so a slow machine never spends a whole cell's worth in one step.
 *
 * Nothing here knows a world by name: densities are the caller's, colours are the world's.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { STREAM, WORLDS } from '../../config';
import { cellKey, cellRandom, makeCell } from '../../core/stream/cells';
import { createInstancePool, type InstancePool, type PoolRun } from '../../core/stream/pool';
import type { DynamicHandle, GameContext, StreamCell, StreamChunk, StreamLayer, WorldId } from '../../types';
import { sliceDue, sliced, type Fence } from '../life/fence';
import { addStaticColliders, makeBoulders, makeRock, pebbleGeometry, rockTones, spawnProp, type PropMeta, type RockTones } from '../props';
import { rockMaterial } from '../rockSurface';
import { CLAIM_REACH, CLAIM_SLACK, groundQuaternion, meshesOf } from '../scatter/shared';
import { createNoise2D } from '../terrain/noise';

/** Kit rock shapes used for boulders, the kit pile, and the shape the loose stones are stretched from. */
const ROCK_SHAPES = [0, 5, 9] as const;
const PILE_SHAPE = 1;
const LOOSE_SHAPE = 5;
/** A pile at size 1 reaches about this far from its centre. */
const PILE_REACH = 3.1;
/** Clear ground kept between two obstacles so the rover always fits through. */
const PASSAGE = 5;
/** A hectare, in square metres: densities are given per hectare. */
const HECTARE = 10000;
/** Largest rock without a collider: low enough for a wheel to pass through without it looking wrong. */
const SMALL_MAX = 0.3;
/** Loose stones stand upright and narrow, so the rover's bumper knocks them away instead of riding over them. */
const LOOSE_HEIGHT = [0.8, 1.05] as const;
const LOOSE_WIDTH = [0.3, 0.4] as const;
/** They stand between this far and this far from the edge of a road. */
const LOOSE_BAND = [2.6, 9] as const;
/** Numbers kept per obstacle and per pebble in a plan. */
const ROCK = 11;
const BIT = 7;

export interface RockFieldSpec {
  /** Prefix of the layer ids. Default `<world>:rocks`. */
  id?: string;
  /** The rock's colours. Default: the world's own (`rockTones(world)`). */
  tones?: RockTones;
  /** Boulder groups per hectare of free ground. Default 6. 0 for none. */
  boulders?: number;
  /** Boulder piles per hectare. Default 0.7. */
  piles?: number;
  /** Pebbles per hectare at full detail (lower tiers draw a share of the same ones). Default 140. */
  pebbles?: number;
  /** Loose standing stones tried per cell that a road passes. Default 2. 0 for none. */
  loose?: number;
  /** Radius of a boulder, metres: from, to. Default [0.95, 1.9]. */
  size?: readonly [number, number];
  /** 0 spreads the rock evenly; 1 gathers it into stony fields with bare ground between. Default 0.6. */
  patchy?: number;
  /** 0 … 1: how much the rock thickens towards the edge of the drivable ground. Default 0.5. */
  rim?: number;
  /** Your own say on where rock lies: multiplies the density at a point, 0 … 1. Must be pure. */
  where?(x: number, z: number): number;
  /** Metres from the edge of a road to the nearest boulder. Default 7; a pile keeps 3 m more. */
  roadBerth?: number;
  /** Reach of what is drawn, metres, before quality scaling. Default 150 and 200; pebbles 90 and 140. */
  near?: number;
  far?: number;
  /** The rocks throw shadows. Default true. */
  shadows?: boolean;
  /**
   * Things no rock may stand on that the fence does not know: metres from (x, z) to the nearest
   * of them, 0 or less on it (the lamps, signs and markers of the dressing; a pack's own finds).
   * Asked for every boulder, pile and loose stone as its cell is planned. Must not ask `gap` here.
   */
  keepOff?(x: number, z: number): number;
}

/** What stands in one cell: worked out once, read by every layer. */
interface Plan {
  /** Per obstacle: x, z, size, squash, heading, tiltX, tiltZ, sunk, gain, shape, pile (0 or 1). */
  rocks: Float32Array;
  /** Per pebble: x, z, size, heading, tiltX, tiltZ, gain. Shuffled, so a share of it thins evenly. */
  bits: Float32Array;
  /** Per loose stone: x, z, width, tall, heading, gain. */
  loose: Float32Array;
  /** The slots its loose stones are drawn in while the cell is in view, and their bodies while it is in the touch ring. */
  looseRun: PoolRun | null;
  bodies: DynamicHandle[] | null;
  /** Where each of those bodies was last drawn: x, y, z and the w of its turn. */
  drawn: Float32Array;
  /** The cell's minimum corner. */
  x: number;
  z: number;
}

export interface RockStats {
  /** Instances drawn now: boulders (with piles), pebbles, loose stones. */
  rocks: number;
  pebbles: number;
  loose: number;
  /** Static colliders and loose bodies that exist now (the touch ring only). */
  colliders: number;
  bodies: number;
  /** How far from the rover the farthest cell whose rocks are solid now begins, metres (0 when none is). */
  solidReach: number;
  /** Cells whose content has been worked out. */
  planned: number;
  /** Draw calls the field costs at most, shadow pass included. */
  draws: number;
}

export interface RockField {
  readonly world: WorldId;
  /** Its three layers, registered with `ctx.stream` (drawn rocks, drawn pebbles, the touch ring). */
  readonly layers: readonly StreamLayer[];
  /**
   * Metres from (x, z) to the nearest boulder, pile or loose stone, 0 or less on it, capped at
   * CLAIM_REACH; each is taken CLAIM_SLACK larger than it is, for the plant fence's lattice.
   * Answers for every cell, built or not, and allocates nothing once a cell is planned.
   */
  gap(x: number, z: number): number;
  /**
   * Work out now every cell that `gap` reads for a point of the stream cell holding (x, z).
   * A fence that is fed `gap` would otherwise work those cells out one after another in the
   * middle of its own tile, where nothing can be cut into pieces: whoever feeds `gap` to a
   * fence calls this first, from outside it (`Dressing.lifeFence` does).
   */
  settle(x: number, z: number): void;
  /**
   * `settle` in pieces of about a millisecond, for whoever builds a cell of a streamed layer
   * (the `prepare` of `Dressing.lifeFence` does): `yield* rocks.prepare(x, z)`.
   */
  prepare(x: number, z: number): Generator<void, void, void>;
  /** The boulders and piles of the cells planned so far, for checks. */
  census(): { x: number; z: number; size: number; pile: boolean }[];
  /**
   * Up to `count` slots of the loose stones' own pool for a pack's stones of that shape (what a
   * meteor leaves): drawn in the pool's one call. `geometry` is the stone, for a hull. A slot
   * is taken from the pool when it is first `set` and handed back when it is hidden: the pool
   * draws up to its highest slot in use, so a slot held empty would be drawn, and its shadow.
   * (All `count` were first taken at once: 24 on Mercury, 3,840 triangles a frame from the
   * first landing on for stones that were not there.) What is still held goes with the pool.
   */
  spare(count: number): { readonly geometry: THREE.BufferGeometry; readonly count: number; set(i: number, matrix: THREE.Matrix4, color?: THREE.Color): void; hide(i: number): void };
  stats(): RockStats;
  /** Copy the loose stones that moved into their instances. */
  update(): void;
  dispose(): void;
}

/**
 * Make a world's rock field and register its layers. `fence` decides where rock may lie: it
 * is the dressing's own fence (zone discs, roads, the pad's apron, clear strips, the
 * settlement, void, lava, water, steep ground, and what the pack added), and it must NOT be
 * the one the plants ask, which asks `gap` here in turn.
 */
export function createRockField(ctx: GameContext, world: WorldId, fence: Fence, spec: RockFieldSpec = {}): RockField {
  const def = WORLDS[world];
  const id = spec.id ?? `${world}:rocks`;
  const tones = spec.tones ?? rockTones(world);
  const terrain = ctx.terrain;
  const paint = rockMaterial();
  const [cx, cz] = def.center;
  const area = (STREAM.cell * STREAM.cell) / HECTARE;
  const boulderRate = (spec.boulders ?? 6) * area;
  const pileRate = (spec.piles ?? 0.7) * area;
  const pebbleRate = (spec.pebbles ?? 140) * area;
  const looseTries = Math.max(0, Math.round(spec.loose ?? 2));
  const [sizeFrom, sizeTo] = spec.size ?? [0.95, 1.9];
  const patchy = THREE.MathUtils.clamp(spec.patchy ?? 0.6, 0, 1);
  const rim = THREE.MathUtils.clamp(spec.rim ?? 0.5, 0, 1);
  const roadBerth = spec.roadBerth ?? 7;
  const patches = createNoise2D(def.seed + 7717);

  /* ----------------------------------------------------------------- pools */
  // Made here, not in a cell: their programs compile with the world.
  const cast = spec.shadows ?? true;
  const rockPools: InstancePool[] = ROCK_SHAPES.map((shape, n) => {
    const pool = createInstancePool(meshesOf(makeRock({ seed: shape, tones }))[0].geometry, paint, { capacity: 64, colors: true });
    pool.mesh.name = `${id}:shape-${n}`;
    return pool;
  });
  const pilePool = createInstancePool(meshesOf(makeBoulders({ seed: PILE_SHAPE, tones }))[0].geometry, paint, { capacity: 16, colors: true });
  pilePool.mesh.name = `${id}:piles`;
  const looseShape = meshesOf(makeRock({ seed: LOOSE_SHAPE, tones }))[0].geometry;
  const loosePool = createInstancePool(looseShape, paint, { capacity: 32, colors: true });
  loosePool.mesh.name = `${id}:loose`;
  const bitPool = createInstancePool(pebbleGeometry(1, tones), paint, { capacity: 1024, colors: true });
  bitPool.mesh.name = `${id}:pebbles`;
  for (const pool of [...rockPools, pilePool, loosePool]) {
    pool.mesh.castShadow = cast;
    pool.mesh.receiveShadow = true;
    ctx.scene.add(pool.mesh);
  }
  bitPool.mesh.receiveShadow = true;
  ctx.scene.add(bitPool.mesh);

  // The loose stone's hull, from the corners of its shape.
  const corners = looseShape.userData.hull as Float32Array;
  let cornersTop = 0;
  for (let i = 1; i < corners.length; i += 3) cornersTop = Math.max(cornersTop, corners[i]);

  /* ----------------------------------------------------------------- plans */

  const plans = new Map<number, Plan>();
  /** Cells whose loose stones have bodies: what `update` looks at. */
  const live = new Set<Plan>();
  /** Cells whose rocks are solid now. */
  const solidNow = new Set<Plan>();

  /** 0 … 1: how much rock a point wants. */
  const density = (x: number, z: number): number => {
    // Fields of rock with bare ground between, and more of it under the rim.
    const patch = patches(x / 46, z / 46) + patches(x / 13, z / 13) * 0.4;
    const field = 1 - patchy + patchy * THREE.MathUtils.clamp(0.5 + patch * 1.6, 0, 1.6);
    const out = Math.hypot(x - cx, z - cz) / def.radius;
    const edge = 1 - rim + rim * 2 * out * out;
    const own = spec.where ? spec.where(x, z) : 1;
    return 0.5 * field * edge * own;
  };

  const plan = (cell: StreamCell): Plan => {
    const key = cellKey(cell.ix, cell.iz);
    const known = plans.get(key);
    if (known) return known;
    const random = cellRandom(cell, id);
    const rocks: number[] = [];
    /** Obstacles of this cell so far, as x, z, reach. */
    const taken: number[] = [];
    const apart = (x: number, z: number, reach: number, room: number): boolean => {
      for (let i = 0; i < taken.length; i += 3) {
        if (Math.hypot(x - taken[i], z - taken[i + 1]) < taken[i + 2] + reach + room) return false;
      }
      return !spec.keepOff || spec.keepOff(x, z) >= reach + Math.min(room, 2);
    };
    /** A spot `reach` metres and half a passage inside the cell: then two cells' obstacles always leave a passage between them. */
    const inside = (reach: number): [number, number] => {
      const inset = Math.min(cell.size * 0.45, reach + PASSAGE / 2);
      return [cell.x + inset + random() * (cell.size - 2 * inset), cell.z + inset + random() * (cell.size - 2 * inset)];
    };
    /** Numbers `rock` draws: a spot that is refused spends them all the same, so it never moves the rest. */
    const SPENT = 6;
    const rock = (x: number, z: number, size: number, shape: number, pile: boolean): void => {
      // Squash, heading, two tilts, how far it is sunk, and its shade: as the moon's boulders are drawn.
      const squash = 0.72 + random() * 0.5;
      rocks.push(x, z, size, pile ? 1 : squash, random() * Math.PI * 2, (random() - 0.5) * 0.28, (random() - 0.5) * 0.28, size * (0.06 + random() * 0.1), 0.9 + random() * 0.16, shape, pile ? 1 : 0);
    };

    // Piles first: the landmarks. Then boulders, alone or with one or two leaning on them.
    const pileTries = Math.floor(pileRate * 2 + random());
    for (let n = 0; n < pileTries; n++) {
      const size = 0.85 + random() * 0.5;
      const reach = PILE_REACH * size;
      const [x, z] = inside(reach);
      const wanted = random() < density(x, z);
      if (!wanted || !fence.clear(x, z, reach + 1) || fence.roadGap(x, z) < Math.min(CLAIM_REACH - 0.5, roadBerth + 3 + reach) || !apart(x, z, reach, PASSAGE)) {
        for (let c = 0; c < SPENT; c++) random();
        continue;
      }
      rock(x, z, size, 0, true);
      taken.push(x, z, reach);
    }
    const tries = Math.floor(boulderRate * 2 + random());
    for (let n = 0; n < tries; n++) {
      const size = (sizeFrom + random() * (sizeTo - sizeFrom)) * (random() < 0.2 ? 1.25 : 1);
      const companions = random() < 0.55 ? 1 + Math.floor(random() * 2) : 0;
      const reach = size * (companions > 0 ? 2.3 : 1.2);
      const [x, z] = inside(reach);
      const shape = Math.floor(random() * ROCK_SHAPES.length);
      const around = random() * Math.PI * 2;
      const wanted = random() < density(x, z);
      if (!wanted || !fence.clear(x, z, reach + 1) || fence.roadGap(x, z) < Math.min(CLAIM_REACH - 0.5, roadBerth + reach) || !apart(x, z, reach, PASSAGE)) {
        // Three numbers place each companion, on top of what a rock spends.
        for (let c = 0; c < SPENT + companions * (SPENT + 3); c++) random();
        continue;
      }
      rock(x, z, size, shape, false);
      for (let c = 0; c < companions; c++) {
        const small = Math.max(0.9, size * (0.45 + random() * 0.25));
        const turn = around + c * (1.6 + random());
        const out = (size + small) * (0.78 + random() * 0.17);
        rock(x + Math.cos(turn) * out, z + Math.sin(turn) * out, small, (shape + c + 1) % ROCK_SHAPES.length, false);
      }
      taken.push(x, z, reach);
    }

    // Loose stones beside the roads.
    const loose: number[] = [];
    for (let n = 0; n < looseTries; n++) {
      const x = cell.x + random() * cell.size;
      const z = cell.z + random() * cell.size;
      const width = LOOSE_WIDTH[0] + random() * (LOOSE_WIDTH[1] - LOOSE_WIDTH[0]);
      const tall = LOOSE_HEIGHT[0] + random() * (LOOSE_HEIGHT[1] - LOOSE_HEIGHT[0]);
      const heading = random() * Math.PI * 2;
      const gain = 1.1 + random() * 0.1;
      if (!fence.clear(x, z, 1.2) || !apart(x, z, width, 1)) continue;
      const road = fence.roadGap(x, z);
      if (road < LOOSE_BAND[0] || road > LOOSE_BAND[1]) continue;
      loose.push(x, z, width, tall / cornersTop, heading, gain);
      taken.push(x, z, width);
    }

    // Pebbles: half of them round the obstacles (what has crumbled off), the rest in the stony patches.
    const bits: number[] = [];
    const bit = (x: number, z: number): void => {
      const size = random() < 0.3 ? 0.17 + random() * (SMALL_MAX - 0.17) : 0.05 + random() * 0.11;
      const heading = random() * Math.PI * 2;
      const tiltX = (random() - 0.5) * 0.5;
      const tiltZ = (random() - 0.5) * 0.5;
      const gain = 0.86 + random() * 0.22;
      if (x < cell.x || x >= cell.x + cell.size || z < cell.z || z >= cell.z + cell.size || !fence.clear(x, z, size * 1.5 + 0.4)) return;
      // Not buried inside a boulder (the gaps of a pile are fair game).
      for (let i = 0; i < taken.length; i += 3) if (Math.hypot(x - taken[i], z - taken[i + 1]) < Math.min(taken[i + 2], 2.2) * 0.8 + size) return;
      bits.push(x, z, size, heading, tiltX, tiltZ, gain);
    };
    const obstacles = taken.length / 3;
    for (let o = 0; o < obstacles; o++) {
      const count = Math.round(taken[o * 3 + 2] * (2.4 + random() * 2));
      for (let i = 0; i < count; i++) {
        const a = random() * Math.PI * 2;
        const d = taken[o * 3 + 2] * (0.75 + random() * 0.4) + random() * random() * 5;
        bit(taken[o * 3] + Math.cos(a) * d, taken[o * 3 + 1] + Math.sin(a) * d);
      }
    }
    const strewn = Math.floor(pebbleRate * 2 + random());
    for (let n = 0; n < strewn; n++) {
      const x = cell.x + random() * cell.size;
      const z = cell.z + random() * cell.size;
      if (random() < density(x, z) + 0.05) bit(x, z);
      else for (let c = 0; c < 6; c++) random();
    }
    // Shuffled, so a lower tier that draws only the first part thins evenly.
    for (let i = bits.length / BIT - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      for (let k = 0; k < BIT; k++) {
        const swap = bits[i * BIT + k];
        bits[i * BIT + k] = bits[j * BIT + k];
        bits[j * BIT + k] = swap;
      }
    }

    const made: Plan = {
      rocks: Float32Array.from(rocks),
      bits: Float32Array.from(bits),
      loose: Float32Array.from(loose),
      looseRun: null,
      bodies: null,
      drawn: new Float32Array((loose.length / 6) * 4),
      x: cell.x,
      z: cell.z,
    };
    plans.set(key, made);
    return made;
  };

  /**
   * `plan` for a streamed layer: the fence's part of the cell is worked out in pieces first,
   * so that the plan itself, which asks the fence about its own cell alone, is short.
   */
  function* planned(cell: StreamCell): Generator<void, Plan, void> {
    const known = plans.get(cellKey(cell.ix, cell.iz));
    if (known) return known;
    if (fence.prepare) yield* fence.prepare(cell.x + cell.size / 2, cell.z + cell.size / 2);
    if (sliceDue()) yield;
    return plan(cell);
  }

  /* ------------------------------------------------------------- drawing */

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const tilt = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();
  const tint = new THREE.Color();

  /** Where obstacle `i` of a plan stands: `position`, `quaternion` and `scale` are left holding it. */
  const stand = (rocks: Float32Array, i: number): void => {
    const o = i * ROCK;
    const x = rocks[o];
    const z = rocks[o + 1];
    const size = rocks[o + 2];
    const pile = rocks[o + 10] === 1;
    groundQuaternion(terrain, x, z, rocks[o + 4], quaternion, pile ? 1 : 0.7);
    if (!pile) quaternion.multiply(tilt.setFromEuler(euler.set(rocks[o + 5], 0, rocks[o + 6])));
    // Sunk a little: a boulder that has sat here for an age, not one put down yesterday.
    position.set(x, terrain.heightAt(x, z) - (pile ? 0.1 * size : rocks[o + 7]), z);
    scale.set(size, size * rocks[o + 3], size);
  };

  /** A loose stone at home. */
  const home = (loose: Float32Array, i: number): THREE.Matrix4 => {
    const o = i * 6;
    position.set(loose[o], terrain.heightAt(loose[o], loose[o + 1]) + 0.02, loose[o + 1]);
    quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, loose[o + 4]);
    return matrix.compose(position, quaternion, scale.set(loose[o + 2], loose[o + 3], loose[o + 2]));
  };

  let drawnRocks = 0;
  let drawnBits = 0;
  let drawnLoose = 0;

  const rockLayer: StreamLayer = {
    id,
    world,
    near: spec.near ?? 150,
    far: spec.far ?? 200,
    build: (cell) => sliced(drawRocks(cell)),
  };

  function* drawRocks(cell: StreamCell): Generator<void, StreamChunk | null, void> {
    const made = yield* planned(cell);
    const count = made.rocks.length / ROCK;
    const stones = made.loose.length / 6;
    if (count === 0 && stones === 0) return null;
    // Working the cell out was one piece; drawing it is the next. The slots are taken after
    // the last yield: a cell given up before this point holds nothing.
    if (sliceDue()) yield;
    // One run per pool that this cell uses; the slots within it in the plan's order.
    const want = [0, 0, 0, 0];
    for (let i = 0; i < count; i++) want[made.rocks[i * ROCK + 10] === 1 ? 3 : made.rocks[i * ROCK + 9]]++;
    const runs = [rockPools[0].take(want[0]), rockPools[1].take(want[1]), rockPools[2].take(want[2]), pilePool.take(want[3])];
    const next = [0, 0, 0, 0];
    for (let i = 0; i < count; i++) {
      const o = i * ROCK;
      const slot = made.rocks[o + 10] === 1 ? 3 : made.rocks[o + 9];
      stand(made.rocks, i);
      runs[slot].set(next[slot]++, matrix.compose(position, quaternion, scale), tint.setScalar(made.rocks[o + 8]));
    }
    const looseRun = loosePool.take(stones);
    for (let i = 0; i < stones; i++) {
      const body = made.bodies?.[i];
      // A stone that was knocked about while its cell was out of view is drawn where it lies.
      if (body) matrix.compose(body.object.position, body.object.quaternion, scale.set(made.loose[i * 6 + 2], made.loose[i * 6 + 3], made.loose[i * 6 + 2]));
      else home(made.loose, i);
      looseRun.set(i, matrix, tint.setScalar(made.loose[i * 6 + 5]));
    }
    made.looseRun = looseRun;
    drawnRocks += count;
    drawnLoose += stones;
    return {
      dispose() {
        for (const run of runs) run.free();
        looseRun.free();
        if (made.looseRun === looseRun) made.looseRun = null;
        drawnRocks -= count;
        drawnLoose -= stones;
      },
    };
  }

  const bitLayer: StreamLayer = {
    id: `${id}:pebbles`,
    world,
    near: Math.min(spec.near ?? 150, 90),
    far: Math.min(spec.far ?? 200, 140),
    build: (cell) => sliced(drawBits(cell)),
  };

  function* drawBits(cell: StreamCell): Generator<void, StreamChunk | null, void> {
    const made = yield* planned(cell);
    const all = made.bits.length / BIT;
    // Thinned by detail: the first share of one fixed, shuffled list.
    const count = Math.ceil(all * Math.min(1, 0.3 + 0.7 * ctx.quality.settings.detail));
    if (count === 0) return null;
    if (sliceDue()) yield;
    // The slots are taken last: a cell given up before this point holds nothing.
    const run = bitPool.take(count);
    for (let i = 0; i < count; i++) {
      const o = i * BIT;
      const x = made.bits[o];
      const z = made.bits[o + 1];
      const size = made.bits[o + 2];
      groundQuaternion(terrain, x, z, made.bits[o + 3], quaternion, 0.8);
      quaternion.multiply(tilt.setFromEuler(euler.set(made.bits[o + 4], 0, made.bits[o + 5])));
      position.set(x, terrain.heightAt(x, z) - size * 0.07, z);
      run.set(i, matrix.compose(position, quaternion, scale.set(size, size, size)), tint.setScalar(made.bits[o + 6]));
    }
    drawnBits += count;
    return {
      dispose() {
        run.free();
        drawnBits -= count;
      },
    };
  }

  /* ---------------------------------------------------------- the touch ring */

  let colliders = 0;
  let bodies = 0;

  const solidLayer: StreamLayer = {
    id: `${id}:solid`,
    world,
    near: STREAM.touch,
    far: STREAM.touch + STREAM.cell,
    exact: true,
    build: (cell) => sliced(makeSolid(cell)),
  };

  function* makeSolid(cell: StreamCell): Generator<void, StreamChunk | null, void> {
    const made = yield* planned(cell);
    const count = made.rocks.length / ROCK;
    const stones = made.loose.length / 6;
    if (count === 0 && stones === 0) return null;
    const fixed: RAPIER.Collider[] = [];
    const loose: DynamicHandle[] = [];
    // Working the cell out is one piece. Then the hulls, a tenth of a millisecond or so each
    // on a desktop and dozens of them where a pack has strewn rock thickly, and the loose
    // stones' bodies: the stream may have its turn after any boulder and before any stone.
    let whole = false;
    try {
      if (sliceDue()) yield;
      for (let i = 0; i < count; i++) {
        const o = i * ROCK;
        const pile = made.rocks[o + 10] === 1;
        const size = made.rocks[o + 2];
        // The kit's own rock, standing exactly as the instance is drawn: its colliders are the kit's.
        const rock = pile ? makeBoulders({ seed: PILE_SHAPE, size, tones }) : makeRock({ size, seed: ROCK_SHAPES[made.rocks[o + 9]], tones });
        stand(made.rocks, i);
        rock.position.copy(position);
        rock.quaternion.copy(quaternion);
        if (!pile) rock.scale.set(1, made.rocks[o + 3], 1);
        const hulls = addStaticColliders(ctx, rock);
        for (let n = 0; n < hulls.length; n++) fixed.push(hulls[n]);
        if (sliceDue()) yield;
      }
      for (let i = 0; i < stones; i++) {
        if (i > 0 && sliceDue()) yield;
        const o = i * 6;
        const width = made.loose[o + 2];
        const tall = made.loose[o + 3];
        // The body is a kit-style prop with only a collider; its picture is an instance.
        const rock = new THREE.Group();
        rock.name = 'rock';
        rock.userData.prop = {
          kind: 'rock',
          colliders: [{ shape: 'hull', points: Float32Array.from(corners, (v, k) => v * (k % 3 === 1 ? tall : width)) }],
          // Light for its size, and a little drag: a knocked stone should sail off, but not far.
          body: { mass: 36 * width * width * tall * cornersTop, friction: 0.85, restitution: 0.08, angularDamping: 0.6, linearDamping: 0.25, impact: 'rock' },
          owned: [],
        } satisfies PropMeta;
        rock.position.set(made.loose[o], terrain.heightAt(made.loose[o], made.loose[o + 1]) + 0.02, made.loose[o + 1]);
        rock.rotation.y = made.loose[o + 4];
        loose.push(spawnProp(ctx, rock));
      }
      whole = true;
    } finally {
      // Given up half way (the cell fell behind, the world was parked): nothing of it stays.
      if (!whole) {
        for (const collider of fixed) ctx.physics.removeStatic(collider);
        for (const handle of loose) {
          ctx.physics.remove(handle);
          handle.object.removeFromParent();
        }
      }
    }
    made.bodies = loose;
    made.drawn.fill(Number.NaN);
    if (stones > 0) live.add(made);
    solidNow.add(made);
    colliders += fixed.length;
    bodies += loose.length;
    return {
      dispose() {
        for (const collider of fixed) ctx.physics.removeStatic(collider);
        for (const handle of loose) {
          ctx.physics.remove(handle);
          handle.object.removeFromParent();
        }
        if (made.bodies === loose) {
          made.bodies = null;
          live.delete(made);
          solidNow.delete(made);
          // Out of reach again: what is still drawn of them stands at home.
          const run = made.looseRun;
          if (run) for (let i = 0; i < stones; i++) run.set(i, home(made.loose, i));
        }
        colliders -= fixed.length;
        bodies -= loose.length;
      },
    };
  }

  // Exact first: the stream builds exact layers first anyway, this only keeps the list tidy.
  const layers = [solidLayer, rockLayer, bitLayer];
  const removals = layers.map((layer) => ctx.stream.add(layer));

  /* ------------------------------------------------------------------- gap */

  /** A plan for any cell of the world, built or not. */
  const planAt = (ix: number, iz: number): Plan => plans.get(cellKey(ix, iz)) ?? plan(makeCell(world, cx, cz, def.seed, ix, iz));

  /** As far as one rock reaches from its middle: the largest boulder, or the largest pile. Every rock lies inside its own cell. */
  const widest = Math.max(sizeTo * 1.25 * 1.2, PILE_REACH * 1.35) + CLAIM_SLACK;

  const gap = (x: number, z: number): number => {
    let nearest = CLAIM_REACH;
    const look = CLAIM_REACH + widest;
    const ix0 = Math.floor((x - cx - look) / STREAM.cell);
    const ix1 = Math.floor((x - cx + look) / STREAM.cell);
    const iz0 = Math.floor((z - cz - look) / STREAM.cell);
    const iz1 = Math.floor((z - cz + look) / STREAM.cell);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const made = planAt(ix, iz);
        const rocks = made.rocks;
        for (let o = 0; o < rocks.length; o += ROCK) {
          // A kit rock of radius 1 has corners as far as 1.2 from its middle; and the fence's lattice needs its slack.
          const reach = (rocks[o + 10] === 1 ? rocks[o + 2] * PILE_REACH : rocks[o + 2] * 1.2) + CLAIM_SLACK;
          const d = Math.hypot(x - rocks[o], z - rocks[o + 1]) - reach;
          if (d < nearest) nearest = d;
        }
        const loose = made.loose;
        for (let o = 0; o < loose.length; o += 6) {
          const d = Math.hypot(x - loose[o], z - loose[o + 1]) - 0.6;
          if (d < nearest) nearest = d;
        }
      }
    }
    return nearest;
  };

  /** The cells `gap` reads for a point of the stream cell holding (x, z): the first and the last index each way. */
  const cellsRound = (x: number, z: number): [number, number, number, number] => {
    const look = CLAIM_REACH + widest;
    const ix = Math.floor((x - cx) / STREAM.cell);
    const iz = Math.floor((z - cz) / STREAM.cell);
    return [
      Math.floor((ix * STREAM.cell - look) / STREAM.cell),
      Math.floor(((ix + 1) * STREAM.cell + look) / STREAM.cell),
      Math.floor((iz * STREAM.cell - look) / STREAM.cell),
      Math.floor(((iz + 1) * STREAM.cell + look) / STREAM.cell),
    ];
  };

  function* settleInPieces(x: number, z: number): Generator<void, void, void> {
    const [ix0, ix1, iz0, iz1] = cellsRound(x, z);
    for (let i = ix0; i <= ix1; i++) {
      for (let j = iz0; j <= iz1; j++) {
        if (plans.has(cellKey(i, j))) continue;
        yield* planned(makeCell(world, cx, cz, def.seed, i, j));
        if (sliceDue()) yield;
      }
    }
  }

  return {
    world,
    layers,
    gap,
    settle(x, z) {
      const [ix0, ix1, iz0, iz1] = cellsRound(x, z);
      for (let i = ix0; i <= ix1; i++) {
        for (let j = iz0; j <= iz1; j++) planAt(i, j);
      }
    },
    prepare: (x, z) => sliced(settleInPieces(x, z)),
    census() {
      const out: { x: number; z: number; size: number; pile: boolean }[] = [];
      for (const made of plans.values()) {
        for (let o = 0; o < made.rocks.length; o += ROCK) out.push({ x: made.rocks[o], z: made.rocks[o + 1], size: made.rocks[o + 2], pile: made.rocks[o + 10] === 1 });
      }
      return out;
    },
    spare(count) {
      // A run of one a stone, taken when the stone is first stood and freed when it is hidden (a few a landing, never a frame).
      const runs: (PoolRun | null)[] = new Array<PoolRun | null>(Math.max(0, Math.floor(count))).fill(null);
      return {
        geometry: looseShape,
        count: runs.length,
        set(i, matrix, color) {
          if (!(i >= 0 && i < runs.length)) return;
          let run = runs[i];
          if (!run) {
            run = loosePool.take(1);
            runs[i] = run;
          }
          run.set(0, matrix, color);
        },
        hide(i) {
          if (!(i >= 0 && i < runs.length)) return;
          runs[i]?.free();
          runs[i] = null;
        },
      };
    },
    stats() {
      let solidReach = 0;
      const rover = ctx.rover?.position;
      if (rover) {
        for (const made of solidNow) {
          // To the nearest point of the cell: what the stream itself measures.
          const dx = Math.max(made.x - rover.x, 0, rover.x - made.x - STREAM.cell);
          const dz = Math.max(made.z - rover.z, 0, rover.z - made.z - STREAM.cell);
          solidReach = Math.max(solidReach, Math.hypot(dx, dz));
        }
      }
      return {
        rocks: drawnRocks,
        pebbles: drawnBits,
        loose: drawnLoose,
        colliders,
        bodies,
        solidReach,
        planned: plans.size,
        draws: (rockPools.length + 2) * (cast ? 2 : 1) + 1,
      };
    },
    update() {
      for (const made of live) {
        const run = made.looseRun;
        const loose = made.bodies;
        if (!run || !loose) continue;
        const drawn = made.drawn;
        for (let i = 0; i < loose.length; i++) {
          // Asleep or awake: a stone the physics fetched home has moved without waking.
          const p = loose[i].object.position;
          const q = loose[i].object.quaternion;
          const d = i * 4;
          if (drawn[d] === p.x && drawn[d + 1] === p.y && drawn[d + 2] === p.z && drawn[d + 3] === q.w) continue;
          drawn[d] = p.x;
          drawn[d + 1] = p.y;
          drawn[d + 2] = p.z;
          drawn[d + 3] = q.w;
          const o = i * 6;
          run.set(i, matrix.compose(p, q, scale.set(made.loose[o + 2], made.loose[o + 3], made.loose[o + 2])));
        }
      }
    },
    dispose() {
      // Layers first (they hand their slots, colliders and bodies back), then the pools.
      for (const remove of removals) remove();
      for (const pool of [...rockPools, pilePool, loosePool, bitPool]) pool.dispose();
      paint.dispose();
      plans.clear();
      live.clear();
    },
  };
}
