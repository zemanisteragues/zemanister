/**
 * The fence: where the life of a world may grow and stand (see `WorldLifeDef` in
 * contract/life.ts, whose rule this implements).
 *
 * `makeFence(ctx, world)` answers "may something stand at (x, z) with this much room round
 * it" from the world's DATA and its built ground, and from nothing else. Fenced, so the answer
 * is no:
 *   - beyond the world's `radius`;
 *   - a zone's disc, a road, ROCKET.apron round the pad, a `WorldDef.clear` strip;
 *   - the settlement's disc (`WorldLifeDef.settlement`), unless the caller says it belongs there;
 *   - where there is no ground ('void'), on 'lava', and where a body of water or of lava
 *     (`ctx.water.bodies`, swimmable or not) stands over the ground;
 *   - ground steeper than `maxSlope`;
 *   - whatever the pack adds: discs and strips (its activity's course, a yard, a sight line),
 *     or a distance function of its own (the ground its rock field has claimed).
 *
 * HOW IT IS FAST. The answers are worked out once per 48 m stream cell, on a 2 m lattice, the
 * first time anything asks about that cell (about a tenth of a millisecond), and kept for the
 * visit. A test is then one lookup between four lattice points: about forty nanoseconds,
 * whatever the world holds. Discs, roads and strips are measured exactly at the lattice points
 * and their edges come out within a few centimetres; void, lava, water and steep ground are
 * found by sampling, so their edge is known to within one lattice step, and the fence errs
 * towards them (up to 2 m of good ground at such an edge is given up, none of the bad is ever
 * let through).
 *
 * IN PIECES. The first question about a cell works its tile out in one go, which is right
 * behind a curtain and too long for one step of a streamed layer on a slow machine. A layer
 * says `yield* fence.prepare(x, z)` before it asks about a cell: the same tile, a few rows at
 * a time (`sliced` and `sliceDue` below are how the kits' layers cut their own work the same
 * way). The answers are the same whichever way a tile was worked out.
 *
 * One fence serves every layer of a world: make it once in the pack and hand the same one to
 * the plants and to the beings.
 */
import { NO_GROUND, ROCKET, STREAM, WORLDS } from '../../config';
import { roadPaths } from '../roads';
import type { GameContext, TerrainWorldApi, WaterBodyDef, WorldDef, WorldId } from '../../types';

/** A disc of ground, scene coordinates. The shape of `WorldLifeDef.settlement`. */
export interface FenceDisc {
  readonly center: readonly [number, number];
  readonly radius: number;
}

/** A strip of ground: everything within `halfWidth` of the line. The shape of a `ClearStrip`. */
export interface FenceStrip {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly halfWidth: number;
}

export interface FenceOptions {
  /** More ground to keep bare, besides what the world's data fences. */
  discs?: readonly FenceDisc[];
  strips?: readonly FenceStrip[];
  /** Steepest ground anything stands on, rise over run. Default 0.65 (about 33 degrees). */
  maxSlope?: number;
  /**
   * Anything else to keep off, as a distance: metres from (x, z) to the nearest of it, 0 or
   * less on it (the ground a pack's own rock field or finds have claimed). Asked once per
   * lattice point of a cell, 625 times, so keep it cheap; it must answer the same every time.
   * It may ask another fence, or this one about another cell; never this one about the cell
   * being worked out.
   */
  gap?(x: number, z: number): number;
  /**
   * With `gap`, for a pack whose ground lies in a few places: is any of it inside this box
   * (a cell and FENCE_REACH round it)? Asked once per cell; where it says no, `gap` is not
   * asked for that cell at all. It must never say no where `gap` would answer less than
   * FENCE_REACH for a point of the cell.
   */
  gapNear?(x0: number, z0: number, x1: number, z1: number): boolean;
}

export interface Fence {
  readonly world: WorldId;
  /**
   * Nothing fenced lies within `margin` metres of (x, z): something may grow or stand there.
   * `settlement` true lets the settlement's own disc pass (for what belongs to it). Margins
   * are honoured against discs, roads and strips up to FENCE_REACH (ask for more and nothing
   * is clear), and against void, water, lava and steep ground up to 10 m.
   */
  clear(x: number, z: number, margin?: number, settlement?: boolean): boolean;
  /** Metres to the nearest fenced ground, 0 on it, capped at FENCE_REACH. The settlement does not count. */
  gap(x: number, z: number): number;
  /** Metres beyond the edge of the nearest road, 0 on one, capped at FENCE_REACH. */
  roadGap(x: number, z: number): number;
  /** Metres to the nearest water or lava, 0 in it; FENCE_REACH where there is none within 12 m. */
  wetGap(x: number, z: number): number;
  /** Steepness of the ground at (x, z), rise over run, measured over 4 m. */
  slope(x: number, z: number): number;
  /** Metres to the edge of the settlement's disc, negative inside it; Infinity on a world without one. */
  settlementGap(x: number, z: number): number;
  /**
   * The clear spot nearest to (x, z) within `search` metres, on a 2 m step; null when there is
   * none. For standing one thing (a hut, a planter) by hand.
   */
  nearest(x: number, z: number, margin: number, search: number, settlement?: boolean): { x: number; z: number } | null;
  /** Fence more ground after the fact. What was worked out is thrown away, so do it before the layers are registered. */
  add(extra: FenceOptions): void;
  /** Forget what was worked out: after the ground or the water of the world changed. */
  refresh(): void;
  /**
   * Work out ahead, and in pieces of about a millisecond, what the first question about the
   * 48 m cell holding (x, z) would work out in one go. For a streamed layer, before it asks
   * about a cell: `if (fence.prepare) yield* fence.prepare(cell.x + 24, cell.z + 24);`. It
   * changes no answer, and does nothing for a cell that is worked out already. A fence put
   * together by hand may not have it.
   */
  prepare?(x: number, z: number): Generator<void, void, void>;
  /** How many cells are worked out, and the milliseconds the slowest of them took. */
  readonly stats: { readonly tiles: number; readonly worstMs: number };
}

/** Distances the fence reports are capped here, metres: how far it looks for a road or a disc round a point. */
export const FENCE_REACH = 16;

/** Lattice step, metres. */
const STEP = 2;
/** Lattice cells along a tile's edge, and lattice points. A tile is one stream cell. */
const CELLS = Math.round(STREAM.cell / STEP);
const NODES = CELLS + 1;
/** Lattice points of ground looked at beyond a tile's edge: how far void, water and steep ground are seen coming. */
const HALO = 6;
const LAT = NODES + HALO * 2;
const SEEN = HALO * STEP;
/** One unit of a stored distance, metres; of a stored slope. */
const UNIT = 0.125;
const SLOPE_UNIT = 0.02;
/** The stored value for "at least FENCE_REACH away". */
const FAR = Math.round(FENCE_REACH / UNIT);
/**
 * The gap is kept signed, down to this many metres inside fenced ground: between a lattice
 * point on a road and one beside it the edge then falls where it really is, instead of
 * sliding up to a step onto the road.
 */
const INSIDE = 4;
const DIAGONAL = Math.SQRT2 * STEP;
const BIG = 1e6;

/* ------------------------------------------------------- work in pieces */

/** A piece of work done for the stream runs about this long before the stream has its turn, milliseconds. */
export const PIECE = 1;
/**
 * The most pieces one build is cut into. The stream takes a cell that is not finished after
 * 50 steps and half a second for a loop that never ends, and switches its layer off: so a
 * slow machine gets longer pieces, not more of them.
 */
const MOST_PIECES = 44;
/** When the piece now running began, and how many `sliced` generators are running, one inside another. */
let pieceBegan = 0;
let slicing = 0;

/**
 * Has the piece of work now running gone on long enough? Work that can be cut asks wherever
 * it may stop: `if (sliceDue()) yield;`. It is `sliced` that starts the clock: work that asks
 * this and is run with none round it stops at every such point, which costs little, and
 * whoever runs it calls it again at once.
 */
export function sliceDue(): boolean {
  return performance.now() - pieceBegan >= PIECE;
}

/**
 * `work` as a streamed layer's `build` answers with it: it starts the clock `sliceDue` reads
 * at the beginning of every step, and hands a `yield` of `work` on to the stream only once
 * the step has run its time. Sixteen pieces of a millisecond, then sixteen of two, then of
 * four, and after MOST_PIECES the rest in one. One `sliced` inside another hands everything
 * on: the one outside decides. Closed half way, it closes `work`.
 */
export function* sliced<T>(work: Generator<void, T, void>): Generator<void, T, void> {
  let pieces = 0;
  let began = 0;
  let fresh = true;
  try {
    for (;;) {
      const outer = slicing === 0;
      if (outer && fresh) {
        began = pieceBegan = performance.now();
        fresh = false;
      }
      let step: IteratorResult<void, T>;
      slicing++;
      try {
        step = work.next();
      } finally {
        slicing--;
      }
      if (step.done) return step.value;
      if (!outer) {
        yield;
        continue;
      }
      const now = performance.now();
      if (pieces < MOST_PIECES && now - began >= (pieces < 16 ? PIECE : pieces < 32 ? PIECE * 2 : PIECE * 4)) {
        pieces++;
        fresh = true;
        yield;
      } else if (now - pieceBegan >= PIECE) {
        // A longer piece was chosen: the work inside is asked again a millisecond on.
        pieceBegan = now;
      }
    }
  } finally {
    work.return(undefined as never);
  }
}

/** A tile: four values per lattice point (the signed gap, the road gap, the wet gap, the slope). */
interface Tile {
  data: Uint8Array;
  /** Water bodies there were when it was worked out: a body added later makes it stale. */
  water: number;
}

/** A capsule: a disc when both ends coincide. */
interface Capsule {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  r: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

function capsule(ax: number, az: number, bx: number, bz: number, r: number): Capsule {
  return { ax, az, bx, bz, r, x0: Math.min(ax, bx) - r, x1: Math.max(ax, bx) + r, z0: Math.min(az, bz) - r, z1: Math.max(az, bz) + r };
}

/** Distance from (x, z) to the capsule's edge; negative inside. */
function capsuleGap(c: Capsule, x: number, z: number): number {
  const abx = c.bx - c.ax;
  const abz = c.bz - c.az;
  const lengthSq = abx * abx + abz * abz;
  let t = lengthSq > 0 ? ((x - c.ax) * abx + (z - c.az) * abz) / lengthSq : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = x - (c.ax + abx * t);
  const dz = z - (c.az + abz * t);
  return Math.sqrt(dx * dx + dz * dz) - c.r;
}

/** Does this world's ground ever answer 'lava'? Only then is `surfaceAt` asked at every lattice point. */
function mayHoldLava(world: WorldDef): boolean {
  if (world.surface === 'custom') return true;
  if (world.surface === 'platforms') return world.shapes.some((shape) => shape.surface === 'lava');
  return world.landforms.some((form) => (form.kind === 'channel' && form.glow === true) || (form.kind === 'plain' && form.surface === 'lava'));
}

/**
 * What one tile is worked out in, and how far it has got. A tile has a set to itself for as
 * long as it is under way: one begun in the middle of another (a `gap` function that asks a
 * fence; a tile prepared in pieces while others are asked for) never writes into its numbers.
 * Sets are kept and used again, so nothing is allocated per tile but the tile itself.
 */
interface Job {
  readonly height: Float32Array;
  readonly block: Float32Array;
  readonly wet: Float32Array;
  readonly near: Capsule[];
  readonly nearRoads: Capsule[];
  readonly pools: WaterBodyDef[];
  /** The pack's distance functions that have anything near this tile. */
  readonly asked: ((x: number, z: number) => number)[];
  tx: number;
  tz: number;
  /** Rows done: the LAT rows of the ground first, then the NODES rows of the tile. */
  row: number;
  /** The world's own ground where it is built: asked directly, with no search for the world per call. */
  ground: TerrainWorldApi | null;
  /** Water bodies there were when it was begun. */
  bodies: number;
  data: Uint8Array;
}

const NO_DATA = new Uint8Array(0);
const spareJobs: Job[] = [];

function takeJob(): Job {
  return (
    spareJobs.pop() ?? {
      height: new Float32Array(LAT * LAT),
      block: new Float32Array(LAT * LAT),
      wet: new Float32Array(LAT * LAT),
      near: [],
      nearRoads: [],
      pools: [],
      asked: [],
      tx: 0,
      tz: 0,
      row: 0,
      ground: null,
      bodies: 0,
      data: NO_DATA,
    }
  );
}

function giveJob(job: Job): void {
  // A spare set holds nothing of the tile or the world it was last used for.
  job.near.length = job.nearRoads.length = job.pools.length = job.asked.length = 0;
  job.ground = null;
  job.data = NO_DATA;
  spareJobs.push(job);
}

/** Two-pass chamfer distance over the lattice: 0 stays 0, everything else becomes its distance to the nearest 0. */
function spread(field: Float32Array): void {
  for (let j = 0; j < LAT; j++) {
    for (let i = 0; i < LAT; i++) {
      const k = j * LAT + i;
      let d = field[k];
      if (d === 0) continue;
      if (i > 0 && field[k - 1] + STEP < d) d = field[k - 1] + STEP;
      if (j > 0) {
        if (field[k - LAT] + STEP < d) d = field[k - LAT] + STEP;
        if (i > 0 && field[k - LAT - 1] + DIAGONAL < d) d = field[k - LAT - 1] + DIAGONAL;
        if (i < LAT - 1 && field[k - LAT + 1] + DIAGONAL < d) d = field[k - LAT + 1] + DIAGONAL;
      }
      field[k] = d;
    }
  }
  for (let j = LAT - 1; j >= 0; j--) {
    for (let i = LAT - 1; i >= 0; i--) {
      const k = j * LAT + i;
      let d = field[k];
      if (d === 0) continue;
      if (i < LAT - 1 && field[k + 1] + STEP < d) d = field[k + 1] + STEP;
      if (j < LAT - 1) {
        if (field[k + LAT] + STEP < d) d = field[k + LAT] + STEP;
        if (i < LAT - 1 && field[k + LAT + 1] + DIAGONAL < d) d = field[k + LAT + 1] + DIAGONAL;
        if (i > 0 && field[k + LAT - 1] + DIAGONAL < d) d = field[k + LAT - 1] + DIAGONAL;
      }
      field[k] = d;
    }
  }
}

const quantise = (metres: number): number => (metres <= 0 ? 0 : Math.min(FAR, Math.round(metres / UNIT)));
const quantiseSigned = (metres: number): number => Math.min(255, Math.max(0, Math.round((Math.min(metres, FENCE_REACH) + INSIDE) / UNIT)));

/**
 * The fence of one world. Cheap to make (nothing is worked out until it is asked); make it
 * after the world's ground is built and, where the pack adds water, after the water.
 */
export function makeFence(ctx: GameContext, world: WorldId | WorldDef, extra: FenceOptions = {}): Fence {
  const def = typeof world === 'string' ? WORLDS[world] : world;
  const id = def.id;
  const [cx, cz] = def.center;
  const radius = def.radius;
  const cell = STREAM.cell;
  const lava = mayHoldLava(def);
  let maxSlope = extra.maxSlope ?? 0.65;

  /** What the data fences, as capsules: the roads, which have a channel of their own, and everything else. */
  const solid: Capsule[] = [];
  const roads: Capsule[] = [];
  for (const zone of def.zones) solid.push(capsule(zone.center[0], zone.center[1], zone.center[0], zone.center[1], zone.radius));
  solid.push(capsule(def.pad.x, def.pad.z, def.pad.x, def.pad.z, ROCKET.apron));
  for (const strip of def.clear) solid.push(capsule(strip.from[0], strip.from[1], strip.to[0], strip.to[1], strip.halfWidth));
  for (const path of roadPaths(id)) {
    // Every fourth sample of the 1 m centre-line: the chord then strays from a bend of 30 m radius by 7 cm.
    const points = path.points;
    let from = 0;
    while (from < points.length - 1) {
      const to = Math.min(from + 4, points.length - 1);
      roads.push(capsule(points[from][0], points[from][1], points[to][0], points[to][1], path.width / 2));
      from = to;
    }
  }
  /** The pack's own distance functions, each with its per-cell test where it gave one. */
  const others: { gap: (x: number, z: number) => number; near?: (x0: number, z0: number, x1: number, z1: number) => boolean }[] = [];
  const addExtra = (more: FenceOptions): void => {
    for (const disc of more.discs ?? []) solid.push(capsule(disc.center[0], disc.center[1], disc.center[0], disc.center[1], disc.radius));
    for (const strip of more.strips ?? []) solid.push(capsule(strip.from[0], strip.from[1], strip.to[0], strip.to[1], strip.halfWidth));
    if (more.maxSlope !== undefined) maxSlope = more.maxSlope;
    if (more.gap) others.push({ gap: more.gap, near: more.gapNear });
  };
  addExtra(extra);

  const settlement = def.life.settlement ?? null;
  const tiles = new Map<number, Tile>();
  const stats = { tiles: 0, worstMs: 0 };
  let lastKey = -1;
  let lastTile: Tile | null = null;
  /** Counts the times everything worked out was thrown away: a tile half way through then is dropped. */
  let generation = 0;
  /** Tiles being worked out in one go right now, innermost last. */
  const underWay: number[] = [];

  const terrainReady = (): boolean => (typeof ctx.terrain?.has === 'function' ? ctx.terrain.has(id) : ctx.terrain !== undefined);

  /** Start a tile: a set to work it out in, the ground to ask and the bodies of liquid that reach it. */
  function begin(tx: number, tz: number): Job {
    const job = takeJob();
    job.tx = tx;
    job.tz = tz;
    job.row = 0;
    try {
      const own = ctx.terrain.of(id);
      if (own.world === id) job.ground = own;
    } catch {
      // Not built: the shared lookups answer 'void' there, which is right.
    }
    const water = ctx.water;
    job.bodies = water ? water.bodies.length : 0;
    const x0 = cx + tx * cell - HALO * STEP;
    const z0 = cz + tz * cell - HALO * STEP;
    // The bodies that reach this tile, measured here from their own data: `levelAt` answers
    // only for water a thing can float in, and a lava lake (not `swimmable`) is a body too.
    const span = (LAT - 1) * STEP;
    for (let n = 0; n < job.bodies; n++) {
      const body = water.bodies[n];
      if (body.x + body.radius >= x0 && body.x - body.radius <= x0 + span && body.z + body.radius >= z0 && body.z - body.radius <= z0 + span) job.pools.push(body);
    }
    job.data = new Uint8Array(NODES * NODES * 4);
    return job;
  }

  /** 1. One row of the ground itself: where it is missing, molten or under any liquid. */
  function groundRow(job: Job, j: number): void {
    const terrain = ctx.terrain;
    const own = job.ground;
    const pools = job.pools;
    const x0 = cx + job.tx * cell - HALO * STEP;
    const z0 = cz + job.tz * cell - HALO * STEP;
    const z = z0 + j * STEP;
    for (let i = 0; i < LAT; i++) {
      const x = x0 + i * STEP;
      const k = j * LAT + i;
      const h = own ? own.heightAt(x, z) : terrain.heightAt(x, z);
      job.height[k] = h;
      let blocked = !(h > NO_GROUND + 1);
      let wet = false;
      if (!blocked && lava) {
        const kind = own ? own.surfaceAt(x, z) : terrain.surfaceAt(x, z);
        if (kind === 'lava') blocked = wet = true;
        else if (kind === 'void') blocked = true;
      }
      for (let n = 0; n < pools.length && !blocked; n++) {
        const body = pools[n];
        if (!(body.level > h + 0.02)) continue;
        const dx = x - body.x;
        const dz = z - body.z;
        const inner = body.innerRadius ?? 0;
        const distanceSq = dx * dx + dz * dz;
        if (distanceSq <= body.radius * body.radius && distanceSq >= inner * inner) blocked = wet = true;
      }
      job.block[k] = blocked ? 0 : BIG;
      job.wet[k] = wet ? 0 : BIG;
    }
  }

  /**
   * 2. Steep ground, from the same heights, and how far every point is from the bad ground.
   *    A neighbour with no ground lends no slope: the edge of a deck is not a cliff face, it
   *    is fenced as void already. Then what the data and the pack fence near this tile.
   */
  function steepAndNear(job: Job): void {
    const height = job.height;
    const block = job.block;
    const data = job.data;
    for (let j = 0; j < LAT; j++) {
      for (let i = 0; i < LAT; i++) {
        const k = j * LAT + i;
        const h = height[k];
        if (!(h > NO_GROUND + 1)) continue;
        const w = i > 0 && height[k - 1] > NO_GROUND + 1 ? height[k - 1] : h;
        const e = i < LAT - 1 && height[k + 1] > NO_GROUND + 1 ? height[k + 1] : h;
        const n = j > 0 && height[k - LAT] > NO_GROUND + 1 ? height[k - LAT] : h;
        const s = j < LAT - 1 && height[k + LAT] > NO_GROUND + 1 ? height[k + LAT] : h;
        const slope = Math.hypot(e - w, s - n) / (2 * STEP);
        if (slope > maxSlope) block[k] = 0;
        if (i >= HALO && i < HALO + NODES && j >= HALO && j < HALO + NODES) {
          data[((j - HALO) * NODES + (i - HALO)) * 4 + 3] = Math.min(255, Math.round(slope / SLOPE_UNIT));
        }
      }
    }
    spread(block);
    spread(job.wet);

    const tx0 = cx + job.tx * cell - FENCE_REACH;
    const tx1 = cx + (job.tx + 1) * cell + FENCE_REACH;
    const tz0 = cz + job.tz * cell - FENCE_REACH;
    const tz1 = cz + (job.tz + 1) * cell + FENCE_REACH;
    for (const c of solid) if (c.x1 >= tx0 && c.x0 <= tx1 && c.z1 >= tz0 && c.z0 <= tz1) job.near.push(c);
    for (const c of roads) if (c.x1 >= tx0 && c.x0 <= tx1 && c.z1 >= tz0 && c.z0 <= tz1) job.nearRoads.push(c);
    for (const other of others) if (!other.near || other.near(tx0, tz0, tx1, tz1)) job.asked.push(other.gap);
  }

  /** 3. One row of the tile: the nearest of everything fenced, at each of its lattice points. */
  function fencedRow(job: Job, j: number): void {
    const near = job.near;
    const nearRoads = job.nearRoads;
    const asked = job.asked;
    const data = job.data;
    const z = cz + job.tz * cell + j * STEP;
    for (let i = 0; i < NODES; i++) {
      const x = cx + job.tx * cell + i * STEP;
      const k = (j + HALO) * LAT + (i + HALO);
      // One step is taken off what was sampled: the true edge lies somewhere short of the
      // first bad lattice point. Beyond what the halo sees, the ground is taken as sound.
      const seen = job.block[k];
      let gap = seen >= SEEN ? FENCE_REACH : seen - STEP;
      const rim = radius - Math.hypot(x - cx, z - cz);
      if (rim < gap) gap = rim;
      // A capsule lies inside its box, so a point less than |d| inside the box is less than |d| inside the capsule.
      let road = FENCE_REACH;
      for (let n = 0; n < nearRoads.length && road > -INSIDE; n++) {
        const c = nearRoads[n];
        if (x < c.x0 - road || x > c.x1 + road || z < c.z0 - road || z > c.z1 + road) continue;
        const d = capsuleGap(c, x, z);
        if (d < road) road = d;
      }
      if (road < gap) gap = road;
      for (let n = 0; n < near.length && gap > -INSIDE; n++) {
        const c = near[n];
        if (x < c.x0 - gap || x > c.x1 + gap || z < c.z0 - gap || z > c.z1 + gap) continue;
        const d = capsuleGap(c, x, z);
        if (d < gap) gap = d;
      }
      for (let n = 0; n < asked.length && gap > -INSIDE; n++) {
        const d = asked[n](x, z);
        if (d < gap) gap = d;
      }
      const at = (j * NODES + i) * 4;
      data[at] = quantiseSigned(gap);
      data[at + 1] = quantise(road);
      data[at + 2] = job.wet[k] >= SEEN ? FAR : quantise(job.wet[k]);
    }
  }

  /** The next row of a tile; true when that was its last. */
  function step(job: Job): boolean {
    const row = job.row++;
    if (row < LAT) {
      groundRow(job, row);
      if (row === LAT - 1) steepAndNear(job);
      return false;
    }
    fencedRow(job, row - LAT);
    return row === LAT + NODES - 1;
  }

  const tileKey = (tx: number, tz: number): number => (tx + 512) * 1024 + (tz + 512);

  /** A tile in one go. */
  function build(tx: number, tz: number): Tile {
    const key = tileKey(tx, tz);
    // Its own `gap` function asked about the very cell it is being asked for: there is no answer to give.
    if (underWay.includes(key)) throw new Error(`[zemanister] fence of ${id}: a gap function asked the fence about the cell it is being worked out for`);
    const started = performance.now();
    const job = begin(tx, tz);
    underWay.push(key);
    try {
      while (!step(job));
      return { data: job.data, water: job.bodies };
    } finally {
      underWay.pop();
      giveJob(job);
      const ms = performance.now() - started;
      if (ms > stats.worstMs) stats.worstMs = ms;
    }
  }

  /**
   * The same tile a few rows at a time, for `prepare`. Nothing is kept of it until it is whole;
   * if the tile was asked for meanwhile (and so worked out in one go), or everything was
   * thrown away, it stops.
   */
  function* inPieces(tx: number, tz: number): Generator<void, void, void> {
    const key = tileKey(tx, tz);
    const whole = (): boolean => tiles.get(key)?.water === (ctx.water ? ctx.water.bodies.length : 0);
    if (whole() || !terrainReady()) return;
    // Nothing is clear beyond the radius, and `clear` says so without a tile: none is made ahead for a cell wholly out there.
    const nearX = Math.max(tx * cell, Math.min(0, (tx + 1) * cell));
    const nearZ = Math.max(tz * cell, Math.min(0, (tz + 1) * cell));
    if (nearX * nearX + nearZ * nearZ >= radius * radius) return;
    const mine = generation;
    const job = begin(tx, tz);
    let started = performance.now();
    let ms = 0;
    try {
      while (!step(job)) {
        // The clock is read every fourth row: a row is a few microseconds, a look at the clock a tenth of one.
        if ((job.row & 3) !== 0 || !sliceDue()) continue;
        ms += performance.now() - started;
        yield;
        if (generation !== mine || whole()) return;
        started = performance.now();
      }
      tiles.set(key, { data: job.data, water: job.bodies });
      stats.tiles = tiles.size;
      ms += performance.now() - started;
      if (ms > stats.worstMs) stats.worstMs = ms;
    } finally {
      giveJob(job);
    }
  }

  /** One cell's tile, worked out if need be; null where the world's ground is not built. */
  function tileAt(tx: number, tz: number): Tile | null {
    const key = tileKey(tx, tz);
    const bodies = ctx.water ? ctx.water.bodies.length : 0;
    if (key === lastKey && lastTile && lastTile.water === bodies) return lastTile;
    let tile = tiles.get(key);
    if (!tile || tile.water !== bodies) {
      if (!terrainReady()) return null;
      tile = build(tx, tz);
      tiles.set(key, tile);
      stats.tiles = tiles.size;
    }
    lastKey = key;
    lastTile = tile;
    return tile;
  }

  /** One channel at (x, z), between the four lattice points round it, in stored units. */
  function sample(x: number, z: number, channel: number, missing: number): number {
    const tx = Math.floor((x - cx) / cell);
    const tz = Math.floor((z - cz) / cell);
    const tile = tileAt(tx, tz);
    if (!tile) return missing;
    // Within the tile, in lattice steps: 0 … CELLS.
    const lx = (x - cx) / STEP - tx * CELLS;
    const lz = (z - cz) / STEP - tz * CELLS;
    let i = lx | 0;
    let j = lz | 0;
    if (i >= CELLS) i = CELLS - 1;
    if (j >= CELLS) j = CELLS - 1;
    const u = lx - i;
    const v = lz - j;
    const data = tile.data;
    const at = (j * NODES + i) * 4 + channel;
    const a = data[at];
    const b = data[at + 4];
    const c = data[at + NODES * 4];
    const d = data[at + NODES * 4 + 4];
    const top = a + (b - a) * u;
    return top + (c + (d - c) * u - top) * v;
  }

  function settlementGap(x: number, z: number): number {
    if (!settlement) return Infinity;
    return Math.hypot(x - settlement.center[0], z - settlement.center[1]) - settlement.radius;
  }

  function clear(x: number, z: number, margin = 0, inSettlement = false): boolean {
    const dx = x - cx;
    const dz = z - cz;
    // Also false for NaN.
    if (!(dx * dx + dz * dz < radius * radius)) return false;
    if (!inSettlement && settlement && settlementGap(x, z) < margin) return false;
    return sample(x, z, 0, 0) * UNIT - INSIDE > margin;
  }

  function refresh(): void {
    tiles.clear();
    stats.tiles = 0;
    lastKey = -1;
    lastTile = null;
    generation++;
  }

  return {
    world: id,
    clear,
    gap: (x, z) => Math.max(0, sample(x, z, 0, 0) * UNIT - INSIDE),
    roadGap: (x, z) => sample(x, z, 1, FAR) * UNIT,
    wetGap: (x, z) => sample(x, z, 2, FAR) * UNIT,
    slope: (x, z) => sample(x, z, 3, 0) * SLOPE_UNIT,
    settlementGap,
    nearest(x, z, margin, search, inSettlement = false) {
      if (clear(x, z, margin, inSettlement)) return { x, z };
      // Rings of growing radius: the first clear point found on the nearest ring wins.
      for (let r = STEP; r <= search; r += STEP) {
        const count = Math.max(8, Math.round((2 * Math.PI * r) / STEP));
        for (let n = 0; n < count; n++) {
          const angle = (n / count) * Math.PI * 2;
          const px = x + Math.sin(angle) * r;
          const pz = z - Math.cos(angle) * r;
          if (clear(px, pz, margin, inSettlement)) return { x: px, z: pz };
        }
      }
      return null;
    },
    add(more) {
      addExtra(more);
      refresh();
    },
    refresh,
    prepare: (x, z) => sliced(inPieces(Math.floor((x - cx) / cell), Math.floor((z - cz) / cell))),
    stats,
  };
}
