/**
 * Background building inside one frame budget, and the cells that fill free ground.
 * The specification is contract/stream.ts; this is its one implementation.
 *
 * THE FRAME. `tick` opens the frame's slice of background time: STREAM.budget milliseconds
 * while the visitor drives, STREAM.curtainBudget behind a curtain, the loading card, the start
 * screen or a pause. "Drives" is whenever the game runs and no curtain is up: also on a trip
 * between worlds and while a world loads in open space or in a wormhole's throat. Those are
 * played (the visitor explores a ship, or flies the rover at 140 m/s), and a long step is a
 * frame they feel; what it costs is that a first trip's open space is longer. (A quick trip
 * and a warmed point are curtains: `state.transit`, `warm`.) Inside the slice, in this order:
 * chunks that fell behind are disposed, cells are built (exact layers first, then nearest to
 * the focus, ahead of the rover before behind), then jobs given to `run`. Whoever waits in
 * `breath` is resumed after the frame has been drawn, one at a time, while time is left. Every
 * step is timed. A step is started only if its layer's usual cost still fits, so a frame runs
 * over by at most the one step that was slower than usual; when the frame is all but unused a
 * step is started whatever it costs, so a coarse layer still gets built.
 *
 * THE SHARE. `setShare` says how much of what the pooled meshes hold is drawn (a trip thins
 * the dressing out as the ground falls away: world/space sets it from the height, and puts 1
 * back). It is kept here, handed to the pools (stream/pool.ts: what is planted through
 * `createInstancePool`) and shown in `stats().share`; nothing is built or released by it, and
 * the cells, their order and the budget do not know of it.
 *
 * CELLS. Each world is cut into squares of STREAM.cell metres from its centre. A layer's cell
 * is wanted while any part of it is within the layer's `near` of a focus point and kept until
 * all of it is beyond `far`. The focus points are the rover and the rover moved ahead by
 * STREAM.lead seconds of its velocity (so the ground under the wheels is never given up for
 * the ground ahead), or the one point given to `setFocus`, plus the points being warmed.
 * `near` and `far` are multiplied by the reach (quality tier times what the frame watchdog
 * took, see core/quality.ts) unless the layer is `exact`; a scaled `near` never falls below
 * the touch ring. A cell that lies outside the world's radius is never asked for, and a cell
 * with no ground in it is settled without calling the layer.
 *
 * THE FAR SIDE. On a world that ends in its own curve the rover drives out over the edge and
 * is carried round to the far side where nothing can tell (contract/edge.ts). So that the far
 * side stands before the rover gets there, the stream builds round two more points whenever
 * the rover or its point ahead is past the radius: the rover's IMAGE (`edgeImage`: where the
 * carry would put it) and that image moved ahead by the same velocity. The carry puts the
 * rover on its image and leaves its velocity as it was, so the four points are the same four
 * before and after it: the scan that follows a carry lets nothing go and asks for nothing, in
 * any layer, the exact ones included. The stream does not hear of the carry at all: it is no
 * teleport, nothing is settled outside the budget, and the budget stays the one of driving.
 * The far side's cells wait a cell longer than the rover's own. Once the rover and its point
 * ahead are back inside the radius the two points go, and the far side falls behind like any
 * other ground.
 *
 * A RING (contract/ring.ts) is a strip whose two ends are one place: the ground across an end
 * is the other end, drawn beside the rover, and the carry there is one length along the
 * strip. The same two points stand in for it: while the rover is within RING.mirror of an
 * end the stream also builds round its image one length back (and that image moved ahead),
 * so both ends stand and the carry swaps the four points as it does on a planet. Until the
 * image is within a layer's reach of the other end it asks for nothing.
 *
 * HALF-BUILT CELLS. A cell whose generator is given up half way (the cell fell behind, its
 * world was parked, its layer was removed) is closed with `.return(null)`, as the contract
 * says: what it made so far is given back by its own `finally` block. A generator that never
 * returns is closed the same way and its layer switched off, so one loop without an end
 * cannot take every frame's budget from the other layers.
 *
 * WHAT IS NOT BUDGETED, on purpose: the exact layers' cells round the rover after a teleport
 * (nothing may be drawn there that is not solid), and the release of a world that is parked.
 * `stats().unbudgeted` says how much of a frame that was.
 */
import { WORLDS, worldAt } from '../config';
import { edgeFall, edgeImage } from '../contract/edge';
import { RING, ringLength } from '../contract/ring';
import { STREAM } from '../contract/stream';
import type {
  GameContext,
  StreamApi,
  StreamCell,
  StreamChunk,
  StreamFocus,
  StreamLayer,
  StreamStats,
  System,
  WorldDef,
  WorldId,
} from '../types';
import type { Quality } from './quality';
import { cellIndex, cellKey, makeCell } from './stream/cells';
import type { StreamLab } from './stream/lab';
import { setPoolShare } from './stream/pool';

/** `stats()` with what the debug overlay and scripts/perf.mjs want on top of the contract's. */
export interface StreamReport extends StreamStats {
  /** Milliseconds a frame may give to the background right now. */
  budget: number;
  /** Of `ms`, what was built outside the budget on purpose (after a teleport, parking a world). */
  unbudgeted: number;
  /** The longest step of the last frame, and what took it. */
  frameWorst: number;
  frameWorstLabel: string;
  /** What took `worstStep` (the longest step while the visitor was driving). */
  worstLabel: string;
  /** The longest step behind a curtain, where a long step is allowed. */
  curtainWorst: number;
  /** Cells built and released since boot (cells with ground in them). */
  built: number;
  released: number;
  /** Jobs given to `run` that are not finished, and callers of `breath` waiting for time. */
  jobs: number;
  waiters: number;
  layers: number;
  /** ?stream=0: every cell of the world is built and none is released, whatever `reach` says. */
  whole: boolean;
  /** The far side of a world that ends in its own curve, or the other end of a ring, is being kept built (see THE FAR SIDE and A RING above). */
  mirror: boolean;
  /** How much of what the pooled meshes hold is drawn, 0 … 1 (`setShare`): 1 but on a trip between worlds. */
  share: number;
}

export interface StreamSystem extends System, StreamApi {
  /** `failures`: the game's list of things that failed to build; a layer that throws is added to it once. */
  attach(ctx: GameContext, failures?: string[]): void;
  /**
   * Once per rendered frame, before the systems, paused or not (a world loads behind a pause
   * too): opens the frame's slice of background time and builds what is waiting.
   */
  tick(now: number): void;
  stats(): StreamReport;
  /** As the contract's, with a name for the work that follows (shown where a step was too long). */
  breath(label?: string): Promise<void>;
  /**
   * Run one piece of work now and count it as a background step: for work that cannot wait
   * for `breath` (a factory called by the pack loader) but belongs in the frame's accounts.
   */
  step<T>(label: string, work: () => T): T;
  /** The numbers the frame's accounts are held to (from STREAM): what scripts/perf.mjs judges by. */
  readonly limits: { readonly budget: number; readonly curtainBudget: number; readonly maxStep: number };
  /** The test layer of ?streamlab=1, once it is planted. */
  readonly lab: StreamLab | null;
}

const DONE: Promise<void> = Promise.resolve();

const WAITING = 0;
const BUILDING = 1;
const BUILT = 2;
const GONE = 3;

/** The cells are looked over again once the focus has moved this far, metres. */
const RESCAN_AFTER = 4;
/** The far side of a curve world, once asked for, is kept until the rover is this far inside the radius, metres. */
const MIRROR_SLACK = 8;
/** Ground is looked for in a cell on a grid this fine, metres: no deck is narrower. */
const GROUND_PROBE = 4;
/** A warmed point keeps its cells this long after `warm` resolved: time for the caller to put the rover there. */
const HOLD_AFTER = 3000;
/** `warm` gives up waiting after this long (a layer that never finishes must not hold a curtain for ever). */
const WARM_LIMIT = 20000;
/** Microtasks a resumed piece of work is followed for before it is taken to have stopped. */
const HOPS = 8;
/** A call to `breath` this soon after a turn was given comes from someone else, milliseconds. */
const NEWCOMER = 0.05;
/** Share of a frame's budget kept back for whoever waits in `breath`, while cells are also waiting. */
const BREATH_SHARE = 1 / 3;
/** A waiter in `breath` is resumed after this many frames without a turn, whatever the budget says. */
const STARVED_FRAMES = 4;
/** A shorter reach is worth a step of the watchdog only if it takes this much off some layer's radius, metres. */
const WORTH = STREAM.cell / 4;
/** A layer or job is not reported slow more often than this, milliseconds. */
const WARN_EVERY = 10000;
/**
 * A cell whose generator has not returned after this many steps never will, and neither will
 * one that has taken this many milliseconds once it is past a few steps (one hitch does not
 * condemn it). Its layer is switched off: a loop that does not end would otherwise take every
 * frame's budget for itself and keep every other layer from being built.
 */
const RUNAWAY_STEPS = 5000;
const RUNAWAY_MS = 500;
const RUNAWAY_FEW = 50;

type Work = Generator<void, StreamChunk | null, void>;

interface Entry {
  readonly layer: StreamLayer;
  readonly world: WorldDef;
  readonly exact: boolean;
  readonly near: number;
  readonly far: number;
  readonly slots: Map<number, Slot>;
  /** What one of its steps usually costs, milliseconds. */
  cost: number;
  failures: number;
  removed: boolean;
  /** One of its cells never finished: it is asked for nothing more. */
  broken: boolean;
}

interface Slot {
  readonly entry: Entry;
  readonly key: number;
  readonly cell: StreamCell;
  /** Centre of the cell. */
  readonly cx: number;
  readonly cz: number;
  state: 0 | 1 | 2 | 3;
  chunk: StreamChunk | null;
  work: Work | null;
  /** No ground in it: settled without asking the layer. */
  empty: boolean;
  /** Lower is built sooner. */
  rank: number;
  /** Steps its generator has taken without returning, and what they took, milliseconds. */
  steps: number;
  took: number;
}

interface Job {
  readonly work: Generator<void, void, void>;
  readonly world: WorldId | undefined;
  readonly priority: (() => number) | undefined;
  readonly label: string;
  readonly resolve: () => void;
  rank: number;
  cost: number;
}

interface Hold {
  readonly world: WorldDef;
  readonly x: number;
  readonly z: number;
  /** Set while `warm` is still waiting on it. */
  resolve: (() => void) | null;
  readonly deadline: number;
  /** Once resolved: when its cells may be let go. */
  until: number;
}

interface Waiter {
  readonly resolve: () => void;
  readonly label: string;
}

function isWork(made: unknown): made is Work {
  return made !== null && typeof made === 'object' && typeof (made as { next?: unknown }).next === 'function';
}

/** Distance from (px, pz) to the cell whose minimum corner is (x, z): 0 inside it. */
function gap(x: number, z: number, px: number, pz: number): number {
  const dx = Math.max(x - px, 0, px - x - STREAM.cell);
  const dz = Math.max(z - pz, 0, pz - z - STREAM.cell);
  return Math.sqrt(dx * dx + dz * dz);
}

const bestLast = (a: Slot, b: Slot): number => b.rank - a.rank;

export function createStream(): StreamSystem {
  let ctx: GameContext | null = null;
  let failureList: string[] | null = null;
  const unsubscribe: (() => void)[] = [];

  const entries: Entry[] = [];
  /** Waiting and half-built slots, best last. Settled ones are dropped as they come to the end. */
  const pending: Slot[] = [];
  /** Built slots that fell behind, still to be disposed. */
  const releases: Slot[] = [];
  const jobs: Job[] = [];
  const holds: Hold[] = [];
  const waiters: Waiter[] = [];
  /** Per world, per cell: is there any ground in it. Forgotten when the world is parked. */
  const ground = new Map<WorldId, Map<number, boolean>>();

  /** ?stream=0: every cell of the world, and nothing is released. */
  let unbounded = false;
  let verbose = false;

  /* The focus: the rover and where it will be, or the point it was told to build round. */
  let override: StreamFocus | null = null;
  const focus = { world: null as WorldDef | null, x: 0, z: 0, px: 0, pz: 0, vx: 0, vz: 0, speed: 0 };
  /**
   * The far side (see the header): the rover's image on a world that ends in its own curve,
   * or one length back along a ring (px, pz), and that image moved ahead as the rover's own
   * point is (x, z). `on` while the rover or its point ahead is past the radius, or the rover
   * is within RING.mirror of a ring's end.
   */
  const mirror = { on: false, x: 0, z: 0, px: 0, pz: 0 };
  const image = { x: 0, z: 0 };
  /** The focus's world has its ground and its places: its cells may be built. */
  let focusOpen = false;
  let scanDirty = true;
  let scanX = Infinity;
  let scanZ = Infinity;
  let scanPX = Infinity;
  let scanPZ = Infinity;
  let reach = 1;
  /**
   * The reach has just been cut: the next scan keeps only what lies within `near`. A cut is
   * meant to take load off at once (the watchdog judges it by the next seconds), and `far`
   * would hold on to nearly everything that stands until the rover has moved on.
   */
  let trim = false;
  /** Scratch for the points one layer builds round, and for its radii in force. */
  const pointX: number[] = [];
  const pointZ: number[] = [];
  let points = 0;
  let nearNow = 0;
  let farNow = 0;

  /* The frame's accounts. */
  let limit: number = STREAM.curtainBudget;
  let spent = 0;
  let unbudgeted = 0;
  let frameWorst = 0;
  let frameWorstLabel = '';
  let lastMs = 0;
  let lastUnbudgeted = 0;
  let lastWorst = 0;
  let lastWorstLabel = '';
  let worstStep = 0;
  let worstLabel = '';
  let curtainWorst = 0;
  let builtNow = 0;
  let builtTotal = 0;
  let releasedTotal = 0;
  let warming = 0;
  let lastTick = -Infinity;
  let lastStamp = 0;
  /** A layer's `build` or a job is running: nothing may rearrange the queues under it. */
  let inStep = false;
  /** The cell whose step is running. */
  let stepping: Slot | null = null;
  let touchDue = false;
  /** The touch ring after a teleport, or a world being parked: outside the budget on purpose. */
  let exempt = false;
  const warned = new Map<string, number>();

  /* Work resumed through `breath`: one piece has the turn at a time, timed from `mark` while `live`. */
  let live = false;
  let mark = 0;
  let turn = 0;
  /** A piece was given its turn and has not been heard of since. */
  let inFlight = false;
  let grantedAt = 0;
  /** The name the piece of work that has the turn was given it with: what a finished piece is counted under. */
  let turnLabel = '';
  let flushQueued = false;
  let starved = 0;
  let pumpArmed = false;
  const channel = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
  if (channel) {
    // A message is a task of its own: when it arrives, the work that was resumed has stopped.
    channel.port1.onmessage = () => {
      live = false;
    };
  }

  let labModule: typeof import('./stream/lab') | null = null;
  let lab: StreamLab | null = null;

  const report: StreamReport = {
    cells: 0,
    waiting: 0,
    sites: 0,
    sitesWaiting: 0,
    ms: 0,
    worstStep: 0,
    reach: 1,
    budget: STREAM.curtainBudget,
    unbudgeted: 0,
    frameWorst: 0,
    frameWorstLabel: '',
    worstLabel: '',
    curtainWorst: 0,
    built: 0,
    released: 0,
    jobs: 0,
    waiters: 0,
    layers: 0,
    whole: false,
    mirror: false,
    share: 1,
  };

  /* --------------------------------------------------------------- accounts */

  /**
   * Milliseconds a frame may give to the background right now. The driving budget whenever
   * the game runs and no curtain is up: also on a trip between worlds and while a world loads
   * (see THE FRAME in the header).
   */
  function allowance(): number {
    if (!ctx) return STREAM.curtainBudget;
    const state = ctx.state;
    const driving = state.started && !state.paused && !state.cinematic && !state.transit && warming === 0;
    return driving ? STREAM.budget : STREAM.curtainBudget;
  }

  function record(ms: number, label: string): void {
    spent += ms;
    // What is built outside the budget on purpose is not held to the length of a step either.
    if (exempt) return;
    if (ms > frameWorst) {
      frameWorst = ms;
      frameWorstLabel = label;
    }
    if (limit !== STREAM.budget) {
      // Behind a curtain a long step is allowed: an eager site cannot always be cut.
      if (ms > curtainWorst) curtainWorst = ms;
      return;
    }
    if (ms > worstStep) {
      worstStep = ms;
      worstLabel = label;
    }
    if (ms > STREAM.maxStep && verbose) {
      const now = performance.now();
      if (now - (warned.get(label) ?? -Infinity) > WARN_EVERY) {
        warned.set(label, now);
        console.warn(`[zemanister] background step "${label}" took ${ms.toFixed(1)} ms while driving (limit ${STREAM.maxStep} ms): cut it into smaller pieces`);
      }
    }
  }

  /** May a step that usually costs `estimate` be started in what is left of the frame? */
  function admit(available: number, estimate: number): boolean {
    return spent + estimate <= available || spent <= available * 0.25;
  }

  /** Among the game's failures, once per layer. */
  function note(entry: Entry): void {
    const name = `stream:${entry.layer.id}`;
    const list = failureList ?? (window as unknown as { __zemanister?: { failures?: string[] } }).__zemanister?.failures;
    if (list && !list.includes(name)) list.push(name);
  }

  function fail(entry: Entry, err: unknown): void {
    entry.failures++;
    if (entry.failures > 1) return;
    console.error(`[zemanister] stream layer "${entry.layer.id}" threw; its cell stays empty`, err);
    note(entry);
  }

  function dispose(entry: Entry, chunk: StreamChunk): void {
    try {
      chunk.dispose();
    } catch (err) {
      fail(entry, err);
    }
  }

  /* ------------------------------------------------------------------ worlds */

  function hasGround(id: WorldId): boolean {
    const terrain = ctx?.terrain;
    if (!terrain) return false;
    return typeof terrain.has === 'function' ? terrain.has(id) : true;
  }

  function isLoaded(id: WorldId): boolean {
    const worlds = ctx?.worlds;
    if (!worlds) return false;
    return typeof worlds.loaded === 'function' ? worlds.loaded(id) : true;
  }

  /** Is there any ground in the cell? Asked once per cell and visit. */
  function holdsGround(world: WorldDef, key: number, x: number, z: number): boolean {
    let cache = ground.get(world.id);
    if (!cache) {
      cache = new Map();
      ground.set(world.id, cache);
    }
    const known = cache.get(key);
    if (known !== undefined) return known;
    const terrain = ctx!.terrain;
    const n = Math.ceil(STREAM.cell / GROUND_PROBE);
    const pitch = STREAM.cell / n;
    let found = false;
    for (let j = 0; j < n && !found; j++) {
      for (let i = 0; i < n; i++) {
        if (terrain.surfaceAt(x + (i + 0.5) * pitch, z + (j + 0.5) * pitch) !== 'void') {
          found = true;
          break;
        }
      }
    }
    cache.set(key, found);
    return found;
  }

  /* ------------------------------------------------------------------- focus */

  /** The reach of the quality tier, before the watchdog's share. */
  function tierReach(): number {
    if (!ctx) return 1;
    const detail = ctx.quality.settings.detail;
    return STREAM.reach[detail >= 0.9 ? 2 : detail >= 0.6 ? 1 : 0];
  }

  function reachNow(): number {
    if (!ctx) return 1;
    const watchdog = (ctx.quality as Partial<Quality>).reach;
    const share = typeof watchdog === 'number' ? Math.min(1, Math.max(STREAM.minReach, watchdog)) : 1;
    return tierReach() * share;
  }

  function refocus(): void {
    if (!ctx) return;
    if (override) {
      focus.world = WORLDS[override.world];
      focus.x = focus.px = override.x;
      focus.z = focus.pz = override.z;
      focus.vx = focus.vz = focus.speed = 0;
    } else if (ctx.rover) {
      const p = ctx.rover.position;
      const v = ctx.rover.velocity;
      focus.world = ctx.worlds.current;
      focus.px = p.x;
      focus.pz = p.z;
      focus.vx = v.x;
      focus.vz = v.z;
      focus.speed = Math.hypot(v.x, v.z);
      focus.x = p.x + v.x * STREAM.lead;
      focus.z = p.z + v.z * STREAM.lead;
    } else {
      focus.world = null;
    }
    reflect();
    const open = focus.world !== null && hasGround(focus.world.id) && isLoaded(focus.world.id);
    if (open !== focusOpen) {
      focusOpen = open;
      scanDirty = true;
    }
    const next = reachNow();
    if (next !== reach) {
      if (next < reach) trim = true;
      reach = next;
      scanDirty = true;
    }
  }

  /**
   * The far side, from the focus just taken: the rover's image and that image moved ahead,
   * while the stream follows a rover that drives a world that ends in its own curve and the
   * rover is past the radius, or will be within `lead` seconds at the speed it is making
   * outward (and, once on, until it is MIRROR_SLACK inside again). The second point is the image moved by the
   * rover's own velocity, not the image of the rover's point ahead: the carry leaves the
   * velocity as it is, so that is where the point ahead will be once the rover is carried,
   * and it is what makes the four points the same four on both sides of a carry, whichever
   * way the rover is heading. (The image of the point ahead has the sideways part of the
   * rover's way turned round.)
   *
   * On a ring the image is the rover one length back along the strip, from when the rover is
   * within RING.mirror of an end: the same rule for the second point, and no slack is wanted
   * (the test is the rover's place alone, and it is not crossed back and forth by a swerve).
   */
  function reflect(): void {
    const world = focus.world;
    let on = false;
    if (world && !override && ctx && ctx.rover && !ctx.rover.stowed && edgeFall(world) !== null) {
      const cx = world.center[0];
      const cz = world.center[1];
      const dx = focus.px - cx;
      const dz = focus.pz - cz;
      const r = Math.hypot(dx, dz);
      // The rover's distance from the centre plus what it gains on it in `lead` seconds. Once
      // on, the far side is kept until the rover is MIRROR_SLACK inside the radius: a rover
      // that weaves along the rim, or runs a lap just inside it, does not build and drop the
      // far side with every swerve.
      const outward = r > 1e-6 ? Math.max(0, (dx * focus.vx + dz * focus.vz) / r) : 0;
      const out = r + outward * STREAM.lead > world.radius - (mirror.on ? MIRROR_SLACK : 0);
      if (out && edgeImage(world, focus.px, focus.pz, image)) {
        on = true;
        mirror.px = image.x;
        mirror.pz = image.z;
        mirror.x = image.x + focus.vx * STREAM.lead;
        mirror.z = image.z + focus.vz * STREAM.lead;
      }
    }
    // A ring (contract/ring.ts): the ground across an end is the other end. Both stand while the rover is near one.
    const round = world && !override && ctx && ctx.rover && !ctx.rover.stowed ? ringLength(world) : 0;
    if (round > 0 && world) {
      const dz = focus.pz - world.center[1];
      if (Math.abs(dz) > round / 2 - RING.mirror) {
        on = true;
        mirror.px = focus.px;
        mirror.pz = focus.pz - Math.sign(dz) * round;
        mirror.x = mirror.px + focus.vx * STREAM.lead;
        mirror.z = mirror.pz + focus.vz * STREAM.lead;
      }
    }
    if (on !== mirror.on) {
      // On: the far side is asked for now, not when the rover has moved on. Off: it falls behind now.
      mirror.on = on;
      scanDirty = true;
    }
  }

  /**
   * Would the watchdog's share of the reach, taken down to `share`, let go of anything worth
   * the step? (It asks before each step: a radius that already stands at the touch ring gives
   * nothing more, and slow seconds spent finding that out are wasted.)
   */
  function shrinkable(share: number): boolean {
    if (unbounded) return false;
    const next = tierReach() * Math.min(1, Math.max(STREAM.minReach, share));
    for (let e = 0; e < entries.length; e++) {
      const entry = entries[e];
      if (entry.exact || entry.slots.size === 0) continue;
      const least = Math.min(entry.near, STREAM.touch);
      if (Math.max(least, entry.near * reach) - Math.max(least, entry.near * next) >= WORTH) return true;
    }
    return false;
  }

  /** The points a world's layers build round, into `pointX`, `pointZ`. */
  function gather(world: WorldDef): void {
    points = 0;
    if (focusOpen && focus.world === world) {
      pointX[points] = focus.x;
      pointZ[points++] = focus.z;
      if (!override) {
        pointX[points] = focus.px;
        pointZ[points++] = focus.pz;
        if (mirror.on) {
          // The far side: the same two points, where the carry would put them.
          pointX[points] = mirror.x;
          pointZ[points++] = mirror.z;
          pointX[points] = mirror.px;
          pointZ[points++] = mirror.pz;
        }
      }
    }
    for (let i = 0; i < holds.length; i++) {
      const hold = holds[i];
      if (hold.world !== world || !hasGround(world.id)) continue;
      pointX[points] = hold.x;
      pointZ[points++] = hold.z;
    }
  }

  /** A layer's radii in force, into `nearNow`, `farNow`. */
  function radii(entry: Entry): void {
    if (unbounded) {
      nearNow = farNow = Infinity;
    } else if (entry.exact) {
      nearNow = entry.near;
      farNow = entry.far;
    } else {
      // However far the reach is cut, what is drawn still covers the ground the rover can touch.
      nearNow = Math.max(Math.min(entry.near, STREAM.touch), entry.near * reach);
      farNow = Math.max(nearNow + STREAM.cell, entry.far * reach);
    }
  }

  function rankOf(slot: Slot): number {
    const world = slot.entry.world;
    let distance = 1e5;
    if (focusOpen && focus.world === world) {
      distance = Math.hypot(slot.cx - focus.x, slot.cz - focus.z);
      // What the rover has passed can wait a cell longer than what it is heading for.
      if (!override && focus.speed > 1 && (slot.cx - focus.px) * focus.vx + (slot.cz - focus.pz) * focus.vz < 0) distance += STREAM.cell;
      if (mirror.on) {
        // The far side is ranked the same way from the rover's image, and waits a cell longer
        // than the side the rover is on: what can be seen now comes before what will be.
        let far = Math.hypot(slot.cx - mirror.x, slot.cz - mirror.z) + STREAM.cell;
        if (focus.speed > 1 && (slot.cx - mirror.px) * focus.vx + (slot.cz - mirror.pz) * focus.vz < 0) far += STREAM.cell;
        if (far < distance) distance = far;
      }
    }
    for (let i = 0; i < holds.length; i++) {
      const hold = holds[i];
      if (hold.world === world) distance = Math.min(distance, Math.hypot(slot.cx - hold.x, slot.cz - hold.z));
    }
    // A cell that was begun is finished before its neighbour is begun.
    if (slot.state === BUILDING) distance -= STREAM.cell;
    return slot.entry.exact ? distance - 1e6 : distance;
  }

  /** Drop what is settled from the queue and put the rest in order. */
  function order(): void {
    let n = 0;
    for (let i = 0; i < pending.length; i++) {
      const slot = pending[i];
      if (slot.state !== WAITING && slot.state !== BUILDING) continue;
      slot.rank = rankOf(slot);
      pending[n++] = slot;
    }
    pending.length = n;
    pending.sort(bestLast);
  }

  /** A cell has fallen behind. */
  function drop(slot: Slot): void {
    slot.entry.slots.delete(slot.key);
    if (slot.state === BUILT) {
      if (!slot.empty) builtNow--;
      if (slot.chunk) releases.push(slot);
      else {
        slot.state = GONE;
        if (!slot.empty) releasedTotal++;
      }
    } else {
      // Half-built: its generator is closed and gives back what it made.
      if (slot.state === BUILDING) shut(slot);
      slot.state = GONE;
    }
  }

  function request(entry: Entry, ix0: number, ix1: number, iz0: number, iz1: number, point: number): void {
    const world = entry.world;
    const cx = world.center[0];
    const cz = world.center[1];
    const edge = cellIndex(world.radius);
    const fromX = Math.max(ix0, -edge - 1);
    const toX = Math.min(ix1, edge);
    const fromZ = Math.max(iz0, -edge - 1);
    const toZ = Math.min(iz1, edge);
    for (let iz = fromZ; iz <= toZ; iz++) {
      for (let ix = fromX; ix <= toX; ix++) {
        const key = cellKey(ix, iz);
        if (entry.slots.has(key)) continue;
        const x = cx + ix * STREAM.cell;
        const z = cz + iz * STREAM.cell;
        // Wholly outside the world: never built.
        if (gap(x, z, cx, cz) >= world.radius) continue;
        if (point >= 0 && gap(x, z, pointX[point], pointZ[point]) > nearNow) continue;
        const slot: Slot = {
          entry,
          key,
          cell: makeCell(world.id, cx, cz, world.seed, ix, iz),
          cx: x + STREAM.cell / 2,
          cz: z + STREAM.cell / 2,
          state: WAITING,
          chunk: null,
          work: null,
          empty: false,
          rank: 0,
          steps: 0,
          took: 0,
        };
        entry.slots.set(key, slot);
        pending.push(slot);
      }
    }
  }

  /** Which cells are wanted now, and which have fallen behind. */
  function scan(): void {
    scanDirty = false;
    scanX = focus.x;
    scanZ = focus.z;
    scanPX = focus.px;
    scanPZ = focus.pz;
    for (let e = 0; e < entries.length; e++) {
      const entry = entries[e];
      const world = entry.world;
      gather(world);
      radii(entry);
      const keep = trim && !entry.exact ? nearNow : farNow;
      for (const slot of entry.slots.values()) {
        let distance = Infinity;
        for (let p = 0; p < points; p++) distance = Math.min(distance, gap(slot.cell.x, slot.cell.z, pointX[p], pointZ[p]));
        if (points === 0 || distance > keep) drop(slot);
      }
      if (points === 0) continue;
      if (unbounded) {
        const edge = cellIndex(world.radius);
        request(entry, -edge - 1, edge, -edge - 1, edge, -1);
        continue;
      }
      const cx = world.center[0];
      const cz = world.center[1];
      for (let p = 0; p < points; p++) {
        request(
          entry,
          cellIndex(pointX[p] - nearNow - cx),
          cellIndex(pointX[p] + nearNow - cx),
          cellIndex(pointZ[p] - nearNow - cz),
          cellIndex(pointZ[p] + nearNow - cz),
          p,
        );
      }
    }
    trim = false;
    order();
  }

  /* ------------------------------------------------------------------- steps */

  function settle(slot: Slot, chunk: StreamChunk | null): void {
    slot.work = null;
    slot.state = BUILT;
    slot.chunk = chunk;
    if (!slot.empty) {
      builtNow++;
      builtTotal++;
    }
  }

  /** Dispose a chunk that fell behind, as one step. */
  function release(slot: Slot): void {
    const started = performance.now();
    if (slot.chunk) dispose(slot.entry, slot.chunk);
    slot.chunk = null;
    slot.state = GONE;
    releasedTotal++;
    record(performance.now() - started, slot.entry.layer.id);
  }

  /**
   * Before a cell is built again, the chunk it held before goes, if it is still waiting to be
   * let go (the rover left and came back within a frame). There are never two chunks of one
   * layer in one cell, so a layer may keep things by cell.
   */
  function clearOld(entry: Entry, key: number): void {
    for (let i = releases.length - 1; i >= 0; i--) {
      const old = releases[i];
      if (old.entry !== entry || old.key !== key) continue;
      releases.splice(i, 1);
      release(old);
    }
  }

  /**
   * Close the generator of a half-built cell (`.return(null)`): its `finally` blocks give back
   * what it made so far. The caller says what becomes of the slot.
   */
  function shut(slot: Slot): void {
    // Its own step is running (its layer was removed from inside the build): `advance` closes it after the step.
    if (slot === stepping) return;
    const work = slot.work;
    slot.work = null;
    if (!work) return;
    const started = performance.now();
    try {
      const last = work.return(null);
      // A `finally` that answers with a chunk after all: it is not wanted any more.
      if (last.done && last.value) last.value.dispose();
    } catch (err) {
      fail(slot.entry, err);
    }
    record(performance.now() - started, slot.entry.layer.id);
  }

  /** A cell that never finishes: its layer is switched off, so that the others get built. */
  function giveUp(entry: Entry, slot: Slot): void {
    entry.broken = true;
    console.error(
      `[zemanister] stream layer "${entry.layer.id}" did not finish a cell in ${slot.steps} steps (${slot.took.toFixed(0)} ms): the layer is switched off, its cells stay empty`,
    );
    note(entry);
    for (let i = 0; i < pending.length; i++) {
      const other = pending[i];
      if (other.entry !== entry || other.state !== BUILDING) continue;
      shut(other);
      settle(other, null);
    }
  }

  /** One step of one cell: the layer's `build`, or the next piece of the generator it answered with. */
  function advance(slot: Slot): void {
    const entry = slot.entry;
    if (slot.state === WAITING && releases.length > 0) clearOld(entry, slot.key);
    const started = performance.now();
    let done = false;
    let chunk: StreamChunk | null = null;
    inStep = true;
    stepping = slot;
    try {
      if (slot.state === WAITING) {
        if (entry.broken) {
          done = true;
        } else if (!holdsGround(entry.world, slot.key, slot.cell.x, slot.cell.z)) {
          slot.empty = true;
          done = true;
        } else {
          const made = entry.layer.build(slot.cell);
          if (isWork(made)) {
            slot.work = made;
            slot.state = BUILDING;
            const first = made.next();
            if (first.done) {
              chunk = first.value ?? null;
              done = true;
            }
          } else {
            chunk = made ?? null;
            done = true;
          }
        }
      } else if (slot.work) {
        const next = slot.work.next();
        if (next.done) {
          chunk = next.value ?? null;
          done = true;
        }
      } else {
        done = true;
      }
    } catch (err) {
      fail(entry, err);
      chunk = null;
      done = true;
    }
    inStep = false;
    stepping = null;
    const ms = performance.now() - started;
    if (!slot.empty) entry.cost += (ms - entry.cost) * 0.25;
    record(ms, entry.layer.id);
    if (slot.state === GONE) {
      // Given up while its own step ran: what it made, or would still make, goes.
      if (done) {
        slot.work = null;
        if (chunk) dispose(entry, chunk);
      } else {
        shut(slot);
      }
      return;
    }
    if (done) {
      settle(slot, chunk);
      return;
    }
    slot.steps++;
    slot.took += ms;
    if (slot.steps > RUNAWAY_STEPS || (slot.took > RUNAWAY_MS && slot.steps > RUNAWAY_FEW)) giveUp(entry, slot);
  }

  /** Give back a slot at once, whatever state it is in. */
  function discard(slot: Slot): void {
    if (slot.state === BUILDING) {
      // A half-built cell holds things only its generator knows of: closed, it gives them back.
      shut(slot);
    } else if (slot.state === BUILT) {
      if (!slot.empty) {
        builtNow--;
        releasedTotal++;
      }
      if (slot.chunk) dispose(slot.entry, slot.chunk);
      slot.chunk = null;
    }
    slot.state = GONE;
  }

  function releaseAll(entry: Entry): void {
    for (const slot of entry.slots.values()) discard(slot);
    entry.slots.clear();
    for (let i = releases.length - 1; i >= 0; i--) {
      const slot = releases[i];
      if (slot.entry !== entry) continue;
      releases.splice(i, 1);
      if (slot.chunk) dispose(entry, slot.chunk);
      slot.chunk = null;
      slot.state = GONE;
      releasedTotal++;
    }
  }

  function runnable(job: Job): boolean {
    return job.world === undefined || job.world === ctx?.worlds.current.id || (focus.world !== null && job.world === focus.world.id);
  }

  function nextJob(): Job | null {
    let best: Job | null = null;
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      if (runnable(job) && (!best || job.rank < best.rank)) best = job;
    }
    return best;
  }

  function advanceJob(job: Job): void {
    const started = performance.now();
    let done = false;
    inStep = true;
    try {
      done = job.work.next().done === true;
    } catch (err) {
      console.error(`[zemanister] background job "${job.label}" failed`, err);
      done = true;
    }
    inStep = false;
    const ms = performance.now() - started;
    job.cost += (ms - job.cost) * 0.25;
    record(ms, job.label);
    if (done) {
      jobs.splice(jobs.indexOf(job), 1);
      job.resolve();
    }
  }

  /** Spend what is left of `available` on releases, then cells and jobs, best first. */
  function work(available: number): void {
    while (releases.length > 0 && spent < available) release(releases.pop()!);
    for (;;) {
      let slot: Slot | null = null;
      while (pending.length > 0) {
        const last = pending[pending.length - 1];
        if (last.state === WAITING || last.state === BUILDING) {
          slot = last;
          break;
        }
        pending.pop();
      }
      const job = jobs.length > 0 ? nextJob() : null;
      if (slot && (!job || slot.rank <= job.rank)) {
        if (!admit(available, slot.entry.cost)) break;
        advance(slot);
      } else if (job) {
        if (!admit(available, job.cost)) break;
        advanceJob(job);
      } else {
        break;
      }
    }
  }

  /** After a teleport: the exact layers' cells round the rover, now, whatever the budget says. */
  function settleTouch(): void {
    const before = spent;
    refocus();
    scan();
    exempt = true;
    for (let i = pending.length - 1; i >= 0; i--) {
      const slot = pending[i];
      if (!slot.entry.exact) continue;
      while (slot.state === WAITING || slot.state === BUILDING) advance(slot);
    }
    exempt = false;
    unbudgeted += spent - before;
  }

  function arrive(): void {
    if (inStep) touchDue = true;
    else settleTouch();
  }

  /* ---------------------------------------------------------------- warming */

  function settledRound(hold: Hold): boolean {
    for (let e = 0; e < entries.length; e++) {
      const entry = entries[e];
      if (entry.world !== hold.world) continue;
      radii(entry);
      for (const slot of entry.slots.values()) {
        if (slot.state !== BUILT && gap(slot.cell.x, slot.cell.z, hold.x, hold.z) <= nearNow) return false;
      }
    }
    return true;
  }

  function tendHolds(now: number): void {
    for (let i = holds.length - 1; i >= 0; i--) {
      const hold = holds[i];
      if (hold.resolve) {
        const late = now > hold.deadline;
        if (!late && !settledRound(hold)) continue;
        if (late) console.warn(`[zemanister] stream.warm gave up on ${hold.world.id} after ${WARM_LIMIT / 1000} s`);
        const resolve = hold.resolve;
        hold.resolve = null;
        hold.until = now + HOLD_AFTER;
        warming--;
        resolve();
      } else if (now > hold.until) {
        holds.splice(i, 1);
        scanDirty = true;
      }
    }
  }

  /* ----------------------------------------------------------------- breath */

  /** Work resumed through `breath` starts to be timed here. */
  function open(): void {
    live = true;
    mark = performance.now();
    channel?.port2.postMessage(0);
  }

  /** Count the piece of resumed work that has just ended. */
  function measure(label: string): void {
    const now = performance.now();
    const ms = now - mark;
    mark = now;
    if (ms > 0.02) record(ms, label);
  }

  /** Give one piece of work its turn, and follow it. */
  function grant(label: string): void {
    inFlight = true;
    grantedAt = performance.now();
    turnLabel = label;
    // If it stops without asking for another breath (it finished, or it waits on something
    // else), nothing calls back: a short chain of microtasks behind it notices, times it and
    // gives the next waiter its turn.
    const mine = ++turn;
    let hops = HOPS;
    const hop = (): void => {
      if (turn !== mine || !live) return;
      if (--hops > 0) {
        queueMicrotask(hop);
        return;
      }
      measure(label);
      inFlight = false;
      resume(false);
    };
    queueMicrotask(hop);
  }

  /** Let the first waiter run, while there is time (or `anyway`). */
  function resume(anyway: boolean): void {
    if (waiters.length === 0) return;
    if (!anyway && spent >= allowance()) return;
    const next = waiters.shift()!;
    next.resolve();
    grant(next.label);
  }

  function wait(label: string): Promise<void> {
    armPump();
    return new Promise<void>((resolve) => {
      waiters.push({ resolve, label });
    });
  }

  /** After the frame was drawn: whoever waits in `breath` gets what is left of the budget. */
  function flush(): void {
    flushQueued = false;
    if (waiters.length === 0) return;
    const short = spent >= allowance();
    if (short && ++starved < STARVED_FRAMES) return;
    starved = 0;
    open();
    resume(short);
  }

  function breath(label = 'breath'): Promise<void> {
    if (!live) {
      // From outside any resumed work: a new piece of work asking for its first turn.
      if (waiters.length > 0 || spent >= allowance()) return wait(label);
      open();
      grant(label);
      return DONE;
    }
    // Someone else was given the turn this instant: this caller is new, and waits behind them.
    if (inFlight && performance.now() - grantedAt < NEWCOMER) return wait(label);
    // The piece that had the turn ends here. It is counted under the name it was GIVEN its turn
    // with (`label` names the work that follows this breath, as the contract says): counted
    // under `label`, every piece but the last was reported by the next one's name, and a long
    // step was looked for in the wrong function.
    measure(turnLabel || label);
    inFlight = false;
    if (spent >= allowance()) {
      turn++;
      return wait(label);
    }
    if (waiters.length === 0) {
      grant(label);
      return DONE;
    }
    // Others are waiting: to the back of the line, and the first of them goes.
    const later = wait(label);
    resume(false);
    return later;
  }

  /* ------------------------------------------------------------------ slices */

  /** Something waits on the background that only a slice can serve. */
  function wanted(): boolean {
    return waiters.length > 0 || warming > 0 || jobs.length > 0;
  }

  /** While the game draws no frames (boot, a hidden tab) the stream opens its own slices. */
  function armPump(): void {
    if (pumpArmed) return;
    pumpArmed = true;
    let fired = false;
    const fire = (): void => {
      if (fired) return;
      fired = true;
      pumpArmed = false;
      // The game's own tick does this whenever frames are being drawn.
      if (performance.now() - lastTick > 100) slice(false);
      if (wanted()) armPump();
    };
    // At the pace of frames while the game draws none; the timer alone keeps watch otherwise,
    // and is what still fires in a hidden tab.
    if (performance.now() - lastTick > 100) requestAnimationFrame(fire);
    setTimeout(fire, 120);
  }

  function slice(fromFrame: boolean): void {
    if (!ctx) return;
    const now = performance.now();
    live = false;
    lastMs = spent;
    lastUnbudgeted = unbudgeted;
    lastWorst = frameWorst;
    lastWorstLabel = frameWorstLabel;
    spent = 0;
    unbudgeted = 0;
    frameWorst = 0;
    limit = allowance();

    if (fromFrame && labModule && !lab && ctx.terrain && ctx.rover) {
      const module = labModule;
      labModule = null;
      try {
        lab = module.createStreamLab(ctx);
      } catch (err) {
        console.error('[zemanister] the stream lab could not be planted', err);
      }
    }

    if (touchDue) {
      touchDue = false;
      settleTouch();
    }
    refocus();
    if (
      scanDirty ||
      Math.abs(focus.x - scanX) + Math.abs(focus.z - scanZ) > RESCAN_AFTER ||
      Math.abs(focus.px - scanPX) + Math.abs(focus.pz - scanPZ) > RESCAN_AFTER
    ) {
      // The stream's own bookkeeping is background work like any other: it grows with the
      // number of layers, and belongs in the frame's accounts.
      const started = performance.now();
      const before = spent;
      scan();
      // What the scan closed on its way is already counted under its layer.
      if (entries.length > 0) record(Math.max(0, performance.now() - started - (spent - before)), 'stream:scan');
    }
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      const rank = job.priority ? job.priority() : Infinity;
      job.rank = Number.isNaN(rank) ? Infinity : rank;
    }
    // Whoever waits in `breath` runs after the frame: keep a share of the budget for them.
    // Leave more time to draw under pressure. Keep the separate load and wake budgets intact.
    const available = limit === STREAM.budget && ctx?.quality.pressure ? limit * 0.6 : limit;
    work(waiters.length > 0 ? available * (1 - BREATH_SHARE) : available);
    // After the scan, never before it: a point warmed a moment ago has its cells listed by now.
    if (holds.length > 0) tendHolds(now);
    if (waiters.length > 0 && !flushQueued) {
      flushQueued = true;
      queueMicrotask(flush);
    }
  }

  /* --------------------------------------------------------------------- api */

  function park(id: WorldId): void {
    const before = spent;
    exempt = true;
    for (let e = 0; e < entries.length; e++) {
      if (entries[e].world.id === id) releaseAll(entries[e]);
    }
    exempt = false;
    ground.delete(id);
    for (let i = holds.length - 1; i >= 0; i--) {
      const hold = holds[i];
      if (hold.world.id !== id) continue;
      holds.splice(i, 1);
      if (hold.resolve) {
        warming--;
        hold.resolve();
      }
    }
    scanDirty = true;
    unbudgeted += spent - before;
  }

  /** Is every layer's cell under (x, z) built (or one that never will be)? */
  function covered(x: number, z: number, exactOnly: boolean): boolean {
    const world = worldAt(x, z);
    const ix = cellIndex(x - world.center[0]);
    const iz = cellIndex(z - world.center[1]);
    const key = cellKey(ix, iz);
    const cellX = world.center[0] + ix * STREAM.cell;
    const cellZ = world.center[1] + iz * STREAM.cell;
    for (let e = 0; e < entries.length; e++) {
      const entry = entries[e];
      if (entry.world !== world || (exactOnly && !entry.exact)) continue;
      const slot = entry.slots.get(key);
      if (slot) {
        if (slot.state !== BUILT) return false;
        continue;
      }
      if (gap(cellX, cellZ, world.center[0], world.center[1]) >= world.radius) continue;
      if (hasGround(world.id) && !holdsGround(world, key, cellX, cellZ)) continue;
      return false;
    }
    return true;
  }

  return {
    cell: STREAM.cell,
    limits: { budget: STREAM.budget, curtainBudget: STREAM.curtainBudget, maxStep: STREAM.maxStep },

    get lab() {
      return lab;
    },

    attach(context, failures) {
      ctx = context;
      failureList = failures ?? null;
      unbounded = context.params.get('stream') === '0';
      verbose = context.debug;
      (context.quality as Partial<Quality>).follow?.(shrinkable);
      const events = context.events;
      unsubscribe.push(
        // A world the rover leaves is parked: its dressing goes, its ground and places stay.
        events.on('world:change', ({ from }) => park(from)),
        // The rover was put somewhere at once, with no curtain (a recall counts): what stands
        // round it must be solid before it moves.
        events.on('rover:teleport', arrive),
        events.on('rover:respawn', arrive),
        events.on('quality:change', () => {
          scanDirty = true;
        }),
      );
      if (context.params.has('streamlab')) {
        import('./stream/lab').then(
          (module) => {
            labModule = module;
          },
          (err) => console.error('[zemanister] the stream lab could not be fetched', err),
        );
      }
    },

    tick(stamp) {
      const dt = lastStamp > 0 ? (stamp - lastStamp) / 1000 : 0;
      lastStamp = stamp;
      lastTick = performance.now();
      slice(true);
      // The watchdog's reach comes back by itself, on frames the visitor actually drove.
      if (ctx && limit === STREAM.budget && dt > 0) (ctx.quality as Partial<Quality>).observe?.(dt);
    },

    add(layer) {
      const known = entries.findIndex((entry) => entry.layer.id === layer.id);
      if (known >= 0) {
        console.error(`[zemanister] stream layer "${layer.id}" was added twice; the first is replaced`);
        const old = entries[known];
        old.removed = true;
        releaseAll(old);
        entries.splice(known, 1);
      }
      const near = Math.max(0, layer.near);
      const entry: Entry = {
        layer,
        world: WORLDS[layer.world],
        exact: layer.exact === true,
        near,
        // A cell on the line must not flicker.
        far: Math.max(layer.far, near + STREAM.cell),
        slots: new Map(),
        cost: 0.5,
        failures: 0,
        removed: false,
        broken: false,
      };
      entries.push(entry);
      scanDirty = true;
      return () => {
        if (entry.removed) return;
        entry.removed = true;
        releaseAll(entry);
        const i = entries.indexOf(entry);
        if (i >= 0) entries.splice(i, 1);
        scanDirty = true;
      };
    },

    setFocus(next) {
      override = next ? { world: next.world, x: next.x, z: next.z } : null;
      scanDirty = true;
    },

    warm(target) {
      if (!ctx) return DONE;
      refocus();
      const world = target ? WORLDS[target.world] : focus.world;
      if (!world || !hasGround(world.id) || (!target && !focusOpen)) return DONE;
      if (!entries.some((entry) => entry.world === world)) return DONE;
      const now = performance.now();
      const hold: Hold = {
        world,
        x: target ? target.x : focus.x,
        z: target ? target.z : focus.z,
        resolve: null,
        deadline: now + WARM_LIMIT,
        until: now + HOLD_AFTER,
      };
      holds.push(hold);
      if (inStep) {
        scanDirty = true;
      } else {
        scan();
        if (settledRound(hold)) return DONE;
      }
      warming++;
      armPump();
      return new Promise<void>((resolve) => {
        hold.resolve = resolve;
      });
    },

    solid: (x, z) => covered(x, z, true),
    ready: (x, z) => covered(x, z, false),

    setShare(share) {
      // Held to 0 … 1 (what is no number: all of it), kept for `stats`, and handed to the pools.
      const next = Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 1;
      if (next === report.share) return;
      report.share = next;
      setPoolShare(next);
    },

    run(job, opts) {
      return new Promise<void>((resolve) => {
        const priority = opts?.priority;
        jobs.push({ work: job, world: opts?.world, priority, label: opts?.label ?? 'job', resolve, rank: Infinity, cost: 1 });
        armPump();
      });
    },

    breath,

    step(label, work) {
      const started = performance.now();
      try {
        return work();
      } finally {
        const ms = performance.now() - started;
        // Inside resumed work the time is already being counted up to the next breath.
        if (!live) record(ms, label);
      }
    },

    park,

    stats() {
      let waiting = 0;
      for (let i = 0; i < pending.length; i++) {
        const slot = pending[i];
        if (slot.state === WAITING || slot.state === BUILDING) waiting++;
      }
      let sites = 0;
      let sitesWaiting = 0;
      const worlds = ctx?.worlds;
      if (worlds && typeof worlds.sites === 'function') {
        const list = worlds.sites(worlds.current.id);
        for (let i = 0; i < list.length; i++) {
          const state = list[i].state;
          if (state === 'ready') sites++;
          else if (state !== 'failed') sitesWaiting++;
        }
      }
      report.cells = builtNow;
      report.waiting = waiting;
      report.sites = sites;
      report.sitesWaiting = sitesWaiting;
      report.ms = lastMs;
      report.worstStep = worstStep;
      report.reach = reach;
      report.whole = unbounded;
      report.mirror = mirror.on;
      report.budget = allowance();
      report.unbudgeted = lastUnbudgeted;
      report.frameWorst = lastWorst;
      report.frameWorstLabel = lastWorstLabel;
      report.worstLabel = worstLabel;
      report.curtainWorst = curtainWorst;
      report.built = builtTotal;
      report.released = releasedTotal;
      report.jobs = jobs.length;
      report.waiters = waiters.length;
      report.layers = entries.length;
      return report;
    },

    dispose() {
      lab?.dispose();
      lab = null;
      // The pools outlive this system in their module: what they draw is whole again.
      report.share = 1;
      setPoolShare(1);
      for (const off of unsubscribe) off();
      unsubscribe.length = 0;
      for (const entry of [...entries]) {
        entry.removed = true;
        releaseAll(entry);
      }
      entries.length = 0;
      pending.length = 0;
      releases.length = 0;
      if (channel) channel.port1.onmessage = null;
    },
  };
}
