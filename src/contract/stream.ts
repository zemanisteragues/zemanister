/**
 * Streaming: nothing is built before it is needed (decision 12).
 *
 * Only the shown world is drawn, core/farcull hides far small things and the scatter's sector
 * batches range-cull themselves: those cut DRAWING. This module cuts BUILDING, so that the
 * cost of a world does not grow with how much is planted on it. Three levels:
 *
 *   WORLDS  only the world the rover is on is built (`ctx.worlds.load`). A world the rover
 *           leaves is PARKED: its cells are released and its sites sleep; its ground and its
 *           built places stay, so coming back is instant.
 *   SITES   a place's detail is not part of the wait for a world. A pack DECLARES its places
 *           (`host.site`); the core builds the one the rover arrives at before the curtain
 *           lifts and the others afterwards, nearest first, inside the frame budget.
 *   CELLS   everything that fills free ground (plants, roaming beings, rock fields, pebbles,
 *           loose props, small lights) is built by square cell round the rover and released
 *           behind it (`ctx.stream.add`).
 *
 * OWNER: the core (src/core/stream.ts implements `StreamApi`; the pack loader implements
 * sites). Everyone else only declares sites and layers.
 *
 * ONE BUDGET. All background building, sites and cells together, gets `STREAM.budget`
 * milliseconds a frame while the visitor drives, and `STREAM.curtainBudget` while a curtain,
 * the loading card or the start screen is up. No single step may take longer than
 * `STREAM.maxStep`: a step that cannot be cut that small belongs to an `eager` site, which is
 * built behind the curtain. The core measures every step and reports the worst (`stats()`).
 *
 * THE MIRROR FOCUS. A world that ends in its own curve is driven round: past its radius the
 * rover is carried to its image on the far side, unseen (contract/edge.ts). Both sides of that
 * must stand at once, so on such a world, WHENEVER THE ROVER OR ITS POINT AHEAD IS PAST THE
 * RADIUS, the stream builds round four points instead of two:
 *
 *   the rover                          its image (`edgeImage`)
 *   the rover moved ahead (`lead`)     its image moved ahead by the same velocity
 *
 * The carry puts the rover on its image and leaves its velocity alone, so it swaps the two
 * columns and changes nothing: the four points before a carry are the four points after it,
 * and no cell of any layer, exact or not, is released or asked for because of one. The carry
 * is not a teleport ('rover:shift', never 'rover:teleport'): the stream is not told of it,
 * builds nothing outside the budget for it, and stays on `STREAM.budget` throughout. Cells
 * wanted only by the image are ranked from the image the way the rover's own are ranked from
 * the rover, one cell further off, so what is in view is built before what is not yet. Once
 * the rover and its point ahead are back inside the radius, on either side, the image's two
 * points go and what only they held is released as it would be behind the rover.
 * For a layer nothing changes: a cell near the image is built like any other, by the same
 * `build`. It may stand a long way from the rover for as long as the rover is out there, as
 * a warmed cell does. `setFocus` and `warm` are as they were: a focus that is set has no image.
 * SITES have their share of it: a place that is still waiting where the rover would come in
 * is built before the ones it is leaving (src/core/worlds.ts, FAR_SIDE_SECONDS).
 *
 * `?stream=0` builds every site with its world and streams with radii that cover the whole
 * world: the comparison case, and the fallback if streaming misbehaves.
 */
import type { WorldId } from './ids';

/** The numbers of the stream (re-exported as CONFIG.stream). */
export const STREAM = {
  /** Edge of a cell, metres. The grid is aligned to each world's centre. */
  cell: 48,
  /** Milliseconds of background building per frame while the visitor drives. */
  budget: 3,
  /** The same while a curtain, the loading card or the start screen is up. */
  curtainBudget: 8,
  /** No single background step may take longer than this, milliseconds. */
  maxStep: 6,
  /** The focus runs ahead of the rover by this many seconds of its velocity. */
  lead: 1.5,
  /** Radius of the touch ring, metres: colliders and break registrations exist only within it. */
  touch: 60,
  /** What `near` and `far` are multiplied by on the low, medium and high quality tiers. */
  reach: [0.55, 0.75, 1],
  /**
   * The frame watchdog may shrink the reach to this share before it drops a quality tier.
   * When the reach is cut, everything beyond the new `near` is released at once.
   */
  minReach: 0.5,
  /** A site the rover comes within its radius plus this many metres of jumps the queue. */
  siteAhead: 160,
  /** A site's systems sleep once the rover is further than its radius plus this (default `wake`). */
  siteWake: 220,
} as const;

/** One square of a world's ground. */
export interface StreamCell {
  readonly world: WorldId;
  /** Cell indices counted from the world's centre: the cell covers [ix, ix + 1) x [iz, iz + 1) cells. */
  readonly ix: number;
  readonly iz: number;
  /** Its minimum corner in scene coordinates, and its edge (STREAM.cell). */
  readonly x: number;
  readonly z: number;
  readonly size: number;
  /**
   * A stable 32-bit seed from the world's seed, `ix` and `iz`. Mix it with the layer's own id:
   * a cell's content must be a pure function of (seed, layer), so that a cell released and
   * built again looks the same.
   */
  readonly seed: number;
}

/**
 * What a layer built in one cell. `dispose` gives EVERYTHING back: meshes, instance slots,
 * colliders, break registrations, interactables. It is called when the cell falls behind, when
 * its world is parked and when the layer is removed. There are never two chunks of one layer
 * in one cell: a chunk still waiting to be let go is disposed before its cell is built again.
 */
export interface StreamChunk {
  dispose(): void;
}

/**
 * A layer answers for one cell with what it built, with null (nothing stands there), or with
 * a generator that yields between pieces of work and returns the chunk: for a cell that takes
 * longer than a millisecond or two to fill. A generator the core abandons half way (its cell
 * fell behind, its world was parked) is closed with `.return(null)`: give back what was made
 * so far in a `finally` block. A yield is not a wait: the generator is called again in the
 * same frame. One that has not returned after 5000 steps, or after 500 ms of steps once it is
 * past 50, is closed the same way, its layer is switched off for the session and recorded
 * among the game's failures.
 */
export type StreamBuild = StreamChunk | null | Generator<void, StreamChunk | null, void>;

/** One kind of dressing on one world. */
export interface StreamLayer {
  /** Unique across worlds: prefix it with the world's id ('venus:ember-trees'). */
  readonly id: string;
  readonly world: WorldId;
  /**
   * Metres, before quality scaling. A cell is built once any part of it is within `near` of
   * the focus and released once all of it is beyond `far`. `far` >= `near` + STREAM.cell, so
   * a cell on the line does not flicker. Typical: visuals near 150 and far 200; the touch
   * ring near STREAM.touch and far STREAM.touch + STREAM.cell. A scaled `near` never falls
   * below min(near, STREAM.touch): however far the reach is cut, what is drawn covers the
   * ground the rover can touch.
   */
  readonly near: number;
  readonly far: number;
  /** True: `near` and `far` are never scaled by quality or by the watchdog (colliders). */
  readonly exact?: boolean;
  /**
   * Build one cell. Called for cells that reach inside the world's `radius` and hold some
   * ground (never for a cell that is all void, so whatever a layer stands over no ground,
   * kelp past a deck's edge, must be attached by the layer to a cell that holds ground). Keep
   * off fenced ground: see `WorldLifeDef`.
   * Must not throw; a throw is logged, recorded among the game's failures and the cell stays
   * empty.
   */
  build(cell: StreamCell): StreamBuild;
}

/** Where the stream builds round. */
export interface StreamFocus {
  readonly world: WorldId;
  readonly x: number;
  readonly z: number;
}

/** One reused object: read it, do not keep it. */
export interface StreamStats {
  /** Cells built now, over all layers, and cells waiting to be built. */
  cells: number;
  waiting: number;
  /** Sites built, and sites still waiting or building, on the current world. */
  sites: number;
  sitesWaiting: number;
  /**
   * Background milliseconds spent in the last frame, and the longest single step while the
   * visitor was driving (steps behind a curtain, and what is built on purpose outside the
   * budget after a teleport, are reported apart: `curtainWorst`, `unbudgeted`). `ms` includes
   * the stream's own scan, which appears as the step 'stream:scan'.
   */
  ms: number;
  worstStep: number;
  /** The reach in force: quality tier times what the watchdog took. Finite also under ?stream=0. */
  reach: number;
  /** Milliseconds a frame may give to the background right now. */
  budget: number;
  /** Of `ms`, what was built outside the budget on purpose (after a teleport, parking a world). */
  unbudgeted: number;
  /** The longest step of the last frame, and what took it. */
  frameWorst: number;
  frameWorstLabel: string;
  /** What took `worstStep`. */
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
}

export interface StreamApi {
  /** STREAM.cell. */
  readonly cell: number;
  /**
   * Register a layer; its cells round the focus start to build at once. Returns its removal
   * (which disposes its chunks). A layer whose id is already registered replaces the first (an
   * error is logged). `far` is raised to `near` + STREAM.cell if it is smaller.
   */
  add(layer: StreamLayer): () => void;
  /**
   * Build round somewhere other than the rover: the flight points it at the pad it is coming
   * down to, the UI at the place a quick trip goes to. Null: follow the rover again (its
   * position moved ahead by STREAM.lead seconds of its velocity). The cells round the old
   * focus are released as they fall behind. While following the rover the stream builds round
   * TWO points, the rover and the rover moved ahead: a cell is wanted when it is within `near`
   * of either, so ground under the wheels is never given up for ground ahead. (And round the
   * images of the two while the rover is past the radius of a world that ends in its own
   * curve: THE MIRROR FOCUS above.) While a focus is set the rover's own cells are released,
   * the touch ring included, and there is no image: set it only while the visitor cannot drive.
   */
  setFocus(focus: StreamFocus | null): void;
  /**
   * Resolves when every layer's cells within its `near` of the point (default: the focus) are
   * built. For whoever holds a curtain: it builds at the curtain's budget, never blocks a
   * frame for longer than twice STREAM.maxStep, and resolves at once where nothing is waiting,
   * and for a world whose ground is not built or that has no layer: load the world first.
   * What it built is kept for 3 s after it resolves: put the rover there within that time.
   * Never rejects.
   */
  warm(focus?: StreamFocus): Promise<void>;
  /** Every `exact` layer's cell under (x, z) is built: what stands there is solid. */
  solid(x: number, z: number): boolean;
  /** Every layer's cell under (x, z) is built. */
  ready(x: number, z: number): boolean;
  /**
   * How much of what the pooled meshes hold is drawn, 0 … 1 (default 1): a share of each
   * pool's slots, from the lowest. A trip thins the dressing out as the ground falls away
   * and fills it in on the way down (world/space); nothing is built or released by it.
   */
  setShare(share: number): void;
  /**
   * Run any piece of background work inside the shared budget: the generator is advanced while
   * there is time left in the frame and yields between pieces. `priority` is asked each frame
   * (lower runs first; default: the distance from the focus to nothing, i.e. after the cells).
   * Resolves when it has finished, also if it threw (which is logged). Jobs of a world that
   * is not current wait.
   */
  run(job: Generator<void, void, void>, opts?: { world?: WorldId; priority?: () => number; label?: string }): Promise<void>;
  /**
   * Resolves when the background has time: at once while there is budget left in this frame,
   * otherwise in a later one. The slice point for work written as an async function
   * (`await ctx.stream.breath()` between pieces): a site's build uses `host.breath`, which is
   * this. `label`: a name for the work that follows, shown where a step was too long.
   */
  breath(label?: string): Promise<void>;
  /** Release every cell of a world. The stream does it by itself when the rover leaves a world. */
  park(world: WorldId): void;
  stats(): StreamStats;
}

/** Where a place stands in its life. 'failed': its build threw; the world goes on without it. */
export type SiteState = 'waiting' | 'building' | 'ready' | 'failed';

/**
 * A place of a world, declared by its pack with `host.site` and built by the core when it is
 * needed. THE AGREEMENT between the core and every pack:
 *  - Before the curtain lifts the core builds the sites marked `eager`, and the site the rover
 *    arrives at (the port for a flight; the zone a quick trip or `?zone=` names). Everything
 *    else is built afterwards, nearest to the rover first, inside the frame budget; a site the
 *    rover comes within `radius` + STREAM.siteAhead of jumps the queue. On a world that ends
 *    in its own curve, a site near where the rover is about to come round to is built before
 *    the nearest to the rover (THE MIRROR FOCUS above).
 *  - `build` is an async function. Every `await host.install(...)` and every
 *    `await host.breath()` is a slice point: put one between pieces of work so that no piece
 *    takes longer than about 4 ms (STREAM.maxStep at the outside). A place that cannot be
 *    sliced (most of the moon's existing places) is `eager`.
 *  - A pack draws nothing for a place that is not built yet. What must show from afar from the
 *    first frame (a tower, a dome, the skyline of a settlement) is cheap and belongs to the
 *    world: install it with `host.install` in `WorldPack.build`, not inside the site.
 *  - Systems installed inside `build` belong to the site and SLEEP with it: they get neither
 *    `update` nor `fixedUpdate` while the rover is further than `radius` + `wake` from
 *    `center`, unless one of the site's own activities is running. So a site's system must not
 *    count on being stepped while nobody is near, and must take real time from `dt`, never
 *    from a frame count.
 *  - Once built a site stays built while its world is loaded.
 *  - PROGRAMS. A site that is not eager must draw with shader programs its world has already
 *    drawn: the kit's materials, or materials the pack parks on a hidden mesh in
 *    `WorldPack.build` (the loader's prewarm compiles hidden meshes too). The first draw of a
 *    new program is a stall of 100 ms and more that no slicing removes (measured).
 */
export interface SiteDef {
  /** A zone's id, or a name unique across worlds for a place that is no zone ('mars:settlement'). */
  readonly id: string;
  /** Centre and radius of what it builds, scene coordinates. Default: the disc of the zone `id` names. */
  readonly center?: readonly [number, number];
  readonly radius?: number;
  /** Built before the curtain lifts, wherever the rover arrives. Default false. */
  readonly eager?: boolean;
  /** Metres beyond `radius` at which its systems sleep. Default STREAM.siteWake. 0: never sleeps. */
  readonly wake?: number;
  /** Label for the loading card and the debug overlay. Default: the zone's name. */
  readonly label?: string;
}

/** A declared place, as others see it (`ctx.worlds.site`). */
export interface SiteHandle {
  readonly id: string;
  readonly world: WorldId;
  readonly center: readonly [number, number];
  readonly radius: number;
  readonly state: SiteState;
  /** Its systems are being stepped (the rover is near, or one of its activities runs). */
  readonly awake: boolean;
  /**
   * Resolves true once it is built (at once if it is), false if its build threw. Asking moves
   * it to the front of the queue. Whoever holds a curtain awaits this before lifting it.
   */
  ensure(): Promise<boolean>;
}
