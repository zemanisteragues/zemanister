/**
 * The worlds: which one the rover is on, which is drawn, and how each comes into being.
 *
 * Every world shares the scene and the physics world, each around its own centre, so being on
 * a world is a fact about where the rover stands. Changing worlds is `enter`: it flips
 * `current`, shows that world's group and announces 'world:change'; the systems that care (the
 * rover's handling, the sky, the map, the audio) follow the event. A rover that rides there in
 * a ship or flies there itself was not placed: that `enter` is `carried`, it shows nothing
 * (world/space shows the world when the picture is ready for it) and the event says so, on
 * which nothing cuts.
 *
 * A world's DATA is always there. Its CODE is a pack, built by `load` the first time the
 * visitor goes there: ground, sky and the pack's import start together, then the pack builds
 * what belongs to the whole world and DECLARES its places (sites). A place is built when it is
 * needed: with its world if it is `eager` or the world's port, otherwise afterwards, one at a
 * time, nearest to the rover first, inside the stream's frame budget (and, on a world that
 * ends in its own curve, the place the rover is about to come round to before the ones it is
 * leaving: see FAR_SIDE_SECONDS). Once built, a place's systems are stepped only while the
 * rover is near it (see contract/stream.ts).
 */
import { WorldTextures } from '../render/residency';
import * as THREE from 'three';
import { HOME_WORLD, STREAM, WORLDS, WORLD_LIST, WORLD_PACKS, isZoneId, worldAt, zoneById, type WorldDef } from '../config';
import { EDGE, edgeFall, edgeImage } from '../contract/edge';
import type { EventBus } from './events';
import type {
  ActivitiesApi,
  GameContext,
  GameEvents,
  RenderPipeline,
  SiteDef,
  SiteHandle,
  SiteState,
  System,
  SystemFactory,
  TerrainSystem,
  WorldHost,
  WorldId,
  WorldLoadState,
  WorldPack,
  WorldsApi,
} from '../types';

/** Worlds the visitor has landed on, kept between visits. Not cleared with the records. */
const STORE_KEY = 'zemanister.progress.v1';
/** The frame-time watchdogs stay down this long after a load, milliseconds. */
const QUIET_MS = 2000;
/** A place that woke stays awake until the rover is this much further than where it wakes, metres. */
const WAKE_SLACK = 8;
/**
 * On a world that ends in its own curve the rover drives out over the edge and comes round to
 * the far side (contract/edge.ts). A place still waiting where it comes in would be built in
 * front of it, so that place is built next once the rover will be past the radius within this
 * many seconds at the speed it is making outward, or is past it. (The stream starts on the far
 * side's cells later, when the rover is STREAM.lead seconds from the radius: a cell is a few
 * milliseconds, a place can be a second and more, and only one place is built at a time.)
 */
const FAR_SIDE_SECONDS = 5;
/** Such a place is one whose ground comes within this many metres of the point the rover would come in at. */
const FAR_SIDE_NEAR = 80;
/**
 * Frames a build may go without reaching a slice point (`host.install`, `host.breath`) before
 * it is given up: it waits for something that will not come, and one place and one world are
 * built at a time, so every other place and every other world would wait with it.
 */
const STUCK_FRAMES = 1200;
/** The layer the upload camera sees: nothing else is ever on it. */
const UPLOAD_LAYER = 31;
const UPLOAD_MASK = (1 << UPLOAD_LAYER) >>> 0;
/** How long one upload draw should take, milliseconds: the slice grows or shrinks towards it. */
const UPLOAD_MS = 3;

const TRUE = Promise.resolve(true);
const FALSE = Promise.resolve(false);
const DONE = Promise.resolve();
const NO_SITES: readonly SiteHandle[] = Object.freeze([]);
/** Test aid (?bare=1): what a world nobody has written yet loads as. */
const BARE: WorldPack = { steps: 0, build: () => DONE };

/** Temporary map access for local testing. Only the interactive dev preview
 * gets it by default. Isolated test servers run on other ports, and Vite can
 * still inject import.meta.hot there even with hot reload disabled.
 */
function previewTrips(params: URLSearchParams): boolean {
  const { hostname, port } = window.location;
  if (hostname !== 'localhost' && hostname !== '127.0.0.1' && hostname !== '[::1]') return false;
  const unlock = params.get('unlock');
  if (unlock !== null) return unlock === 'all';
  return import.meta.env.DEV && port === '5173';
}

function readUnlocked(): Set<WorldId> {
  const unlocked = new Set<WorldId>([HOME_WORLD]);
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { worlds?: unknown }) : null;
    if (stored && Array.isArray(stored.worlds)) {
      for (const id of stored.worlds) if (typeof id === 'string' && id in WORLDS) unlocked.add(id as WorldId);
    }
  } catch {
    // Private mode or a damaged entry: start with the home world alone.
  }
  return unlocked;
}

function writeUnlocked(unlocked: Set<WorldId>): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ worlds: [...unlocked] }));
  } catch {
    // Nothing to do: the unlock simply lasts for this visit.
  }
}

/** Resolve on the next paint, or shortly after if the tab is in the background. */
export function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      resolve();
    };
    requestAnimationFrame(finish);
    setTimeout(finish, 60);
  });
}

/** A build under watch: frames drawn since it last reached a slice point, and how to give it up. */
interface Watch {
  frames: number;
  giveUp: (() => void) | null;
}

/** One system in the update order. */
export interface Entry {
  name: string;
  system: System;
  /** The world it belongs to: updated while that is shown, stepped while it is current. Absent: always. */
  world?: WorldId;
  /** The place it belongs to: it rests while the place sleeps. */
  site?: Site;
  /** Where it sorts among the worlds' systems: its world's turn, then the pack's own order. */
  turn: number;
  slot: number;
  /** Times its update or fixedUpdate threw, and whether the loop has given it up (see Game.fault). */
  faults?: number;
  dead?: boolean;
}

/** What the worlds need from the game that builds and steps them. */
export interface Engine {
  readonly failures: string[];
  /** The frame loop runs (before that nothing ticks the stream). */
  readonly running: boolean;
  /** The game has said 'ready'. */
  readonly ready: boolean;
  /** ?skip=name leaves this system out. */
  skips(name: string): boolean;
  pipeline(): RenderPipeline | null;
  /** Put a world's system into the update order, and take some out again. */
  place(entry: Entry): void;
  drop(entries: readonly Entry[]): void;
  /** The home pack at boot speaks through the loading card: what is being built, a paint, a step done. */
  bootSay(label: string): void;
  bootPaint(): Promise<void>;
  bootDone(): void;
  /** More steps will follow than the pack declared (places built with their world after all). */
  bootMore(count: number): void;
}

/** A place of a world: declared by its pack, built when needed, asleep while the rover is far. */
export class Site implements SiteHandle {
  state: SiteState = 'waiting';
  awake = false;
  /** Somebody is building it or about to: nobody else may start it. */
  claimed = false;
  /** What it draws hangs here, hidden until it is whole. */
  readonly group = new THREE.Group();
  readonly entries: Entry[] = [];
  /** Milliseconds its build took, and its longest stretch between two pauses. */
  buildMs = 0;
  blockMs = 0;
  /** When its build last came back from a pause. */
  mark = 0;
  /**
   * Built behind a world that was already on show: milliseconds the calls that link its
   * programs blocked for, milliseconds its upload draws took and the longest of them.
   */
  compileMs = 0;
  uploadMs = 0;
  uploadWorst = 0;
  readonly done: Promise<boolean>;
  settle: (ok: boolean) => void = () => undefined;

  constructor(
    readonly id: string,
    readonly world: WorldId,
    readonly center: readonly [number, number],
    readonly radius: number,
    readonly wake: number,
    readonly eager: boolean,
    readonly label: string,
    readonly slot: number,
    readonly build: (host: WorldHost) => void | Promise<void>,
    private readonly ask: (site: Site) => Promise<boolean>,
  ) {
    this.done = new Promise<boolean>((resolve) => {
      this.settle = resolve;
    });
    this.group.name = `site:${id}`;
    // Nothing under it moves it, like its world's group.
    this.group.matrixAutoUpdate = false;
    this.group.visible = false;
  }

  ensure(): Promise<boolean> {
    return this.ask(this);
  }
}

interface WorldRecord {
  readonly def: WorldDef;
  readonly root: THREE.Group;
  state: WorldLoadState;
  /** The load in flight, shared by everyone who asks meanwhile. */
  loading: Promise<boolean> | null;
  pack: WorldPack | null;
  fetching: Promise<WorldPack | null> | null;
  /** The game's context with this world's group for a scene. */
  ctx: GameContext | null;
  sites: Site[];
  /** Every system of the world, the places' included, in the order they were built. */
  entries: Entry[];
  /** `pack.build` has returned: no more places may be declared. */
  sealed: boolean;
  slots: number;
  turn: number;
  /** 'boot': the home pack behind the loading card. 'load': a lazy load. 'idle': neither. */
  phase: 'boot' | 'load' | 'idle';
  done: number;
  total: number;
  watchers: ((progress: number, label: string) => void)[];
}

/** A declared place and what building it cost, milliseconds (`compile`, `upload`, `uploadWorst`: see `Site`). */
export interface SiteReport {
  id: string;
  state: SiteState;
  awake: boolean;
  eager: boolean;
  /** Its whole build, and its longest stretch between two pauses. */
  ms: number;
  block: number;
  compile: number;
  upload: number;
  uploadWorst: number;
}

/** What `unload` found: the counts before and after, and what the world left under its group. */
export interface UnloadReport {
  world: WorldId;
  systems: number;
  left: string[];
}

export interface WorldsSystem extends WorldsApi {
  attach(ctx: GameContext, engine: Engine): void;
  /** Build the home world's pack behind the loading card: what it installs, its eager places and its port. */
  home(pack: WorldPack): Promise<void>;
  /** Once per rendered frame, before the systems: who is awake, and what to build next. */
  frame(): void;
  /** An upload draw is due: the game makes it (`beforeDraw`) just before it draws the frame. */
  readonly drawDue: boolean;
  beforeDraw(): void;
  /** The context a system of `world` is built against (its scene is the world's group). */
  contextOf(world: WorldId): GameContext;
  /**
   * Where the object of a loose body on `world` hangs: the world's group, or, for a thing a
   * place adds while it is built behind a world already on show, that place's group (so that
   * it appears with its place, not before it).
   */
  parentOf(world: WorldId, object: THREE.Object3D): THREE.Object3D;
  /** The frame-time watchdog stands down: a world is loading, or has only just finished. */
  readonly settling: boolean;
  /** Debug: false keeps every built place awake (to measure what sleep saves). */
  sleep: boolean;
  /** Debug: every declared place of a world, with what its build cost. */
  describe(world: WorldId): SiteReport[];
  /** What the last `unload` found. */
  readonly lastUnload: UnloadReport | null;
}

function isDrawable(object: THREE.Object3D): boolean {
  const o = object as THREE.Mesh & THREE.Line & THREE.Points & THREE.Sprite;
  return o.isMesh === true || o.isLine === true || o.isPoints === true || o.isSprite === true;
}

export function createWorlds(scene: THREE.Scene, events: EventBus<GameEvents>, params: URLSearchParams): WorldsSystem {
  const unlocked = readUnlocked();
  const preview = previewTrips(params);
  const records = new Map<WorldId, WorldRecord>();
  for (const world of WORLD_LIST) {
    const root = new THREE.Group();
    root.name = `world:${world.id}`;
    // Nothing under a world's group moves it, so its matrix never needs recomputing. One thing
    // moves the group itself: under a ship that climbs or lands the ship stays and the WORLD
    // leaves in the picture, so world/space sinks and slides this group (it writes `position`,
    // then `updateMatrix()` and `matrixWorldNeedsUpdate = true`) and puts it back at its own
    // place when it hides it. Nobody else moves it, and the world's physics never moves.
    root.matrixAutoUpdate = false;
    // three walks every object each frame, drawn or not: a world that is not shown has
    // nothing to place. What moved meanwhile is placed in the first walk after it is shown.
    root.updateMatrixWorld = function (this: THREE.Group, force?: boolean): void {
      if (this.visible) THREE.Group.prototype.updateMatrixWorld.call(this, force);
    };
    root.visible = world.id === HOME_WORLD;
    scene.add(root);
    records.set(world.id, {
      def: world,
      root,
      state: world.id === HOME_WORLD ? 'ready' : 'unloaded',
      loading: null,
      pack: null,
      fetching: null,
      ctx: null,
      sites: [],
      entries: [],
      sealed: false,
      slots: 0,
      turn: 0,
      phase: 'idle',
      done: 0,
      total: 1,
      watchers: [],
    });
  }
  const record = (id: WorldId): WorldRecord => {
    const rec = records.get(id);
    if (!rec) throw new Error(`Unknown world: ${id}`);
    return rec;
  };
  const all = [...records.values()];

  /** ?stream=0: every place is built with its world (the comparison case, and the fallback). */
  const streaming = params.get('stream') !== '0';
  /** ?bare=1 (test aid): a world without a pack loads as bare ground and sky. */
  const bare = params.has('bare') && params.get('bare') !== '0';
  /** ?lazy=1 (test aid): no place is built with its world but its port, to see what building in the background costs. */
  const lazy = params.has('lazy') && params.get('lazy') !== '0';

  let ctx: GameContext | null = null;
  let engine: Engine | null = null;
  let current: WorldDef = WORLDS[HOME_WORLD];
  let textures: WorldTextures | undefined;
  let shown: WorldId | null = HOME_WORLD;
  let lastUnload: UnloadReport | null = null;

  /** Loads in flight, and when the last one ended. */
  let loads = 0;
  let quietUntil = 0;
  let turns = 0;
  /** One world builds at a time; one place builds at a time. */
  let worldTurn: Promise<void> = DONE;
  let siteTurn: Promise<void> = DONE;
  /** Places claimed and not finished; places declared and not claimed. */
  let building = 0;
  let waiting = 0;
  /** Places somebody is waiting for, the latest asked first. */
  const asked: Site[] = [];
  /** The place being built behind a world that is on show: what it adds stays out of sight with it. */
  let hiding: Site | null = null;
  /** The build of a place and the build of a pack that are under way (see `watched`). */
  const siteWatch: Watch = { frames: 0, giveUp: null };
  const packWatch: Watch = { frames: 0, giveUp: null };
  /** The place whose context started the run in progress. */
  let runSite: Site | null = null;
  let runId = '';
  let sleep = true;

  const loadEvent: GameEvents['world:load'] = { id: HOME_WORLD, state: 'loading', progress: 0, label: '' };

  /**
   * Which world is drawn; null: none (open space). During a trip between worlds only
   * world/space calls it, from `sink` and `above`: the game updates a world's systems, the
   * far-cull searches, the stream budgets and the places wake by `shown`, so it has one caller
   * then, and nobody writes a root's `visible` but this.
   */
  const show = (id: WorldId | null): void => {
    shown = id;
    if(id) textures?.shown(id);
    for (const rec of all) rec.root.visible = rec.def.id === id;
  };

  /* -------------------------------------------------------------- progress */

  /** Say where a load stands: on the loading card for the home pack, as 'world:load' otherwise. */
  function say(rec: WorldRecord, label: string): void {
    if (rec.phase === 'boot') {
      engine?.bootSay(label);
      return;
    }
    if (rec.phase !== 'load') return;
    announce(rec, 'loading', Math.min(0.99, rec.done / Math.max(1, rec.total)), label);
  }

  function announce(rec: WorldRecord, state: WorldLoadState, progress: number, label: string): void {
    loadEvent.id = rec.def.id;
    loadEvent.state = state;
    loadEvent.progress = progress;
    loadEvent.label = label;
    events.emit('world:load', loadEvent);
    for (const watch of rec.watchers) {
      try {
        watch(progress, label);
      } catch (err) {
        console.error('[zemanister] a load progress callback threw', err);
      }
    }
  }

  function stepDone(rec: WorldRecord): void {
    if (rec.phase === 'boot') engine?.bootDone();
    else if (rec.phase === 'load') rec.done++;
  }

  /* ---------------------------------------------------------------- pauses */

  /**
   * Resolves when the background has time (the stream's `breath`). Before the first frame,
   * when the game ticks no stream yet, a paint will do as well.
   */
  function wait(site: Site | null): Promise<void> {
    // (The stream takes a name for the work that follows, for its accounts.)
    const breath = ctx ? (ctx.stream.breath as (label?: string) => Promise<void>)(site ? `site:${site.id}` : 'world') : DONE;
    return engine?.running ? breath : Promise.race([breath, nextPaint()]);
  }

  /** The slice point of a place's build: the stretch of work before it ends here, the next begins when it resolves. */
  async function pause(site: Site | null): Promise<void> {
    (site ? siteWatch : packWatch).frames = 0;
    if (!site) return wait(null);
    site.blockMs = Math.max(site.blockMs, performance.now() - site.mark);
    await wait(site);
    site.mark = performance.now();
  }

  /**
   * Run a build and wait for it, but not for ever. False: it went STUCK_FRAMES drawn frames
   * without reaching a slice point and was given up (it may still finish later; nobody waits).
   * A build that throws rejects, as it would unwatched.
   */
  async function watched(watch: Watch, what: string, build: () => void | Promise<void>): Promise<boolean> {
    let left = false;
    let built: Promise<boolean>;
    try {
      built = Promise.resolve(build()).then(() => true);
    } catch (err) {
      built = Promise.reject(err);
    }
    built.catch((err) => {
      if (left) console.error(`[zemanister] ${what} failed after it had been given up`, err);
    });
    watch.frames = 0;
    const stuck = new Promise<boolean>((resolve) => {
      watch.giveUp = () => resolve(false);
    });
    try {
      const done = await Promise.race([built, stuck]);
      if (!done) {
        left = true;
        console.error(
          `[zemanister] ${what} went ${STUCK_FRAMES} frames without reaching host.install or host.breath and was given up, so that what waits behind it is built. Its build awaits something that does not settle: another place's ensure(), another world's load, an event`,
        );
      }
      return done;
    } finally {
      watch.giveUp = null;
    }
  }

  /* ----------------------------------------------------------------- hosts */

  function contextOf(rec: WorldRecord): GameContext {
    if (!ctx) throw new Error('The worlds are not attached to a game yet');
    rec.ctx ??= Object.create(ctx, { scene: { value: rec.root, enumerable: true } }) as GameContext;
    return rec.ctx;
  }

  /** The activities as a place sees them: a run it starts keeps it awake wherever the rover goes. */
  function activitiesOf(site: Site, base: ActivitiesApi): ActivitiesApi {
    return Object.create(base, {
      start: {
        value(id: string, opts?: { countdown?: number }): void {
          base.start(id, opts);
          runSite = site;
          runId = id;
        },
      },
    }) as ActivitiesApi;
  }

  async function install<T extends System>(
    rec: WorldRecord,
    site: Site | null,
    slot: number,
    context: GameContext,
    name: string,
    label: string,
    factory: SystemFactory<T>,
  ): Promise<T | null> {
    say(rec, label);
    (site ? siteWatch : packWatch).frames = 0;
    if (site) site.blockMs = Math.max(site.blockMs, performance.now() - site.mark);
    // Behind the loading card: a paint. A place: its turn in the background's time. A world
    // being loaded: a frame, so that whatever is on screen meanwhile keeps moving.
    if (rec.phase === 'boot') await engine?.bootPaint();
    else if (site) await wait(site);
    else await nextPaint();
    if (site) site.mark = performance.now();
    let system: T | null = null;
    // (A build that was given up may come back after its world was taken down: it builds nothing more.)
    const gone = site !== null && !rec.sites.includes(site);
    // Review aid: ?skip=zone:gym,mars:canyon leaves places out.
    if (!gone && !engine?.skips(name)) {
      try {
        system = await factory(context);
        const entry: Entry = { name, system, world: rec.def.id, turn: rec.turn, slot };
        if (site) {
          entry.site = site;
          site.entries.push(entry);
        }
        rec.entries.push(entry);
        engine?.place(entry);
      } catch (err) {
        console.error(`[zemanister] "${name}" failed to initialise`, err);
        engine?.failures.push(name);
      }
    }
    stepDone(rec);
    return system;
  }

  function worldHost(rec: WorldRecord): WorldHost {
    const context = contextOf(rec);
    const host: WorldHost = {
      ctx: context,
      world: rec.def,
      install: (name, label, factory) => install(rec, null, rec.slots++, context, name, label, factory),
      site(def, build) {
        if (rec.sealed) throw new Error(`host.site("${def.id}") came too late: declare places before WorldPack.build returns`);
        const site = declare(rec, def, build);
        return site;
      },
      breath: () => pause(null),
    };
    return host;
  }

  function siteHost(rec: WorldRecord, site: Site): WorldHost {
    const base = contextOf(rec);
    const context = Object.create(base, {
      scene: { value: site.group, enumerable: true },
      activities: { value: activitiesOf(site, base.activities), enumerable: true },
    }) as GameContext;
    return {
      ctx: context,
      world: rec.def,
      install: (name, label, factory) => install(rec, site, site.slot, context, name, label, factory),
      site(def) {
        throw new Error(`host.site("${def.id}") was called from inside the place "${site.id}": declare places in WorldPack.build`);
      },
      breath: () => pause(site),
    };
  }

  /* ----------------------------------------------------------------- sites */

  function declare(rec: WorldRecord, def: SiteDef, build: (host: WorldHost) => void | Promise<void>): Site {
    const zone = isZoneId(def.id) ? zoneById(def.id) : null;
    const here = rec.def;
    if (zone && zone.world !== here.id) throw new Error(`The place "${def.id}" is a zone of "${zone.world}", not of "${here.id}"`);
    const center = def.center ?? zone?.center;
    const radius = def.radius ?? zone?.radius;
    if (!center || radius === undefined) throw new Error(`The place "${def.id}" names no zone: give it a center and a radius`);
    // Sleep and the order of building are measured from the centre: one counted from the world's
    // own middle would lie on another world, and the place would never wake.
    if (worldAt(center[0], center[1]).id !== here.id) {
      throw new Error(
        `The place "${def.id}" has its center at (${center[0]}, ${center[1]}), which is not on "${here.id}": give scene coordinates (the world's centre is at ${here.center[0]}, ${here.center[1]})`,
      );
    }
    if (find(def.id)) throw new Error(`The place "${def.id}" is declared twice`);
    const site = new Site(def.id, rec.def.id, center, radius, def.wake ?? STREAM.siteWake, def.eager === true, def.label ?? zone?.name ?? def.id, rec.slots++, build, ensure);
    rec.root.add(site.group);
    rec.sites.push(site);
    waiting++;
    return site;
  }

  function find(id: string): Site | null {
    for (const rec of all) {
      for (const site of rec.sites) if (site.id === id) return site;
    }
    return null;
  }

  function sayState(site: Site, state: SiteState): void {
    site.state = state;
    events.emit('site:state', { world: site.world, id: site.id, state });
  }

  /** Take a place for building. `background`: its world is already drawn, so what it adds is warmed before it shows. */
  function start(site: Site, background: boolean): Promise<boolean> {
    if (site.claimed || site.state !== 'waiting') return site.done;
    claim(site);
    siteTurn = siteTurn.then(() => construct(site, background)).then(release, release);
    return site.done;
  }

  function claim(site: Site): void {
    site.claimed = true;
    waiting--;
    building++;
    const at = asked.indexOf(site);
    if (at >= 0) asked.splice(at, 1);
  }

  function release(): void {
    building--;
    if (building === 0) pump();
  }

  async function construct(site: Site, background: boolean): Promise<void> {
    const rec = record(site.world);
    // Its world was unloaded while it stood in line.
    if (!rec.sites.includes(site)) return;
    sayState(site, 'building');
    const before = background ? new Set(rec.root.children) : null;
    const started = performance.now();
    site.mark = started;
    let ok = true;
    if (before && engine?.ready) hiding = site;
    try {
      if (!(await watched(siteWatch, `the place "${site.id}"`, () => site.build(siteHost(rec, site))))) {
        ok = false;
        engine?.failures.push(`site:${site.id}`);
      }
    } catch (err) {
      ok = false;
      console.error(`[zemanister] the place "${site.id}" failed to build`, err);
      engine?.failures.push(`site:${site.id}`);
    }
    hiding = null;
    const ended = performance.now();
    site.buildMs = ended - started;
    site.blockMs = Math.max(site.blockMs, ended - site.mark);
    // Built while its world is on show: its programs and buffers must not arrive in a frame
    // the visitor drives through. (Behind the loading card and inside a load, the first frames
    // and the load's own warm-up do this for the whole world.)
    if (before && engine?.ready) {
      const fresh: THREE.Object3D[] = [site.group];
      for (const child of rec.root.children) if (!before.has(child) && child !== site.group) fresh.push(child);
      await compile(fresh, site);
      await upload(fresh, site.world, site);
    }
    site.group.visible = true;
    sayState(site, ok ? 'ready' : 'failed');
    site.settle(ok);
  }

  /** `SiteHandle.ensure`: to the front of the line. */
  function ensure(site: Site): Promise<boolean> {
    if (site.state === 'ready') return TRUE;
    if (site.state === 'failed') return FALSE;
    if (!site.claimed) {
      const at = asked.indexOf(site);
      if (at >= 0) asked.splice(at, 1);
      asked.unshift(site);
      if (building === 0) pump();
    }
    return site.done;
  }

  /** Where the rover would come in on the far side: written by `comesRound`. */
  const entry = { x: 0, z: 0 };

  /**
   * Is the rover about to drive round a world that ends in its own curve (see
   * FAR_SIDE_SECONDS)? If so, `entry` is where it would come in: the image (`edgeImage`) of
   * the point at which it reaches the circle it is carried at, going on as it is going; a
   * rover that is hardly moving is taken to drive straight out from where it stands.
   */
  function comesRound(here: WorldDef, rover: GameContext['rover']): boolean {
    if (rover.stowed || edgeFall(here) === null) return false;
    const p = rover.position;
    const v = rover.velocity;
    const dx = p.x - here.center[0];
    const dz = p.z - here.center[1];
    const r = Math.hypot(dx, dz);
    if (r < 1e-6) return false;
    const along = dx * v.x + dz * v.z;
    if (r + Math.max(0, along / r) * FAR_SIDE_SECONDS <= here.radius) return false;
    const carried = here.radius + EDGE.reach;
    const short = carried * carried - r * r;
    const speed2 = v.x * v.x + v.z * v.z;
    let x = here.center[0] + (dx / r) * carried;
    let z = here.center[1] + (dz / r) * carried;
    if (speed2 > 1 && short > 0) {
      // The way it is going meets that circle after `t` seconds (the root that lies ahead).
      const t = (Math.sqrt(along * along + speed2 * short) - along) / speed2;
      x = p.x + v.x * t;
      z = p.z + v.z * t;
    }
    return edgeImage(here, x, z, entry);
  }

  /**
   * Start the next place, if none is being built: one somebody asked for; else, while the
   * rover is about to come round a world that ends in its own curve, the one nearest to where
   * it would come in; else the nearest to the rover on its world.
   */
  function pump(): void {
    if (building > 0) return;
    while (asked.length > 0) {
      const site = asked.shift();
      if (site && !site.claimed && site.state === 'waiting') {
        void start(site, true);
        return;
      }
    }
    if (waiting === 0 || !engine?.ready || loads > 0) return;
    const rec = record(current.id);
    if (rec.state !== 'ready' || rec.phase !== 'idle') return;
    const rover = ctx?.rover;
    const x = rover ? rover.position.x : rec.def.pad.x;
    const z = rover ? rover.position.z : rec.def.pad.z;
    let best: Site | null = null;
    let bestDistance = FAR_SIDE_NEAR;
    if (rover && comesRound(rec.def, rover)) {
      // What the rover is leaving goes under its horizon; what it comes round to must be whole
      // before it rises over the one ahead, and is out of sight while it is built.
      for (const site of rec.sites) {
        if (site.claimed || site.state !== 'waiting') continue;
        const distance = Math.hypot(site.center[0] - entry.x, site.center[1] - entry.z) - site.radius;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = site;
        }
      }
    }
    if (!best) {
      bestDistance = Infinity;
      for (const site of rec.sites) {
        if (site.claimed || site.state !== 'waiting') continue;
        // To its edge: a place the rover is about to drive into comes before a nearer centre.
        const distance = Math.max(0, Math.hypot(site.center[0] - x, site.center[1] - z) - site.radius);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = site;
        }
      }
    }
    if (best) void start(best, true);
  }

  /* --------------------------------------------------------------- warm-up */

  /** Link every program the objects need, without drawing them. */
  async function compile(objects: readonly THREE.Object3D[], site: Site | null): Promise<void> {
    if (!ctx) return;
    const pipeline = engine?.pipeline() ?? null;
    for (const object of objects) {
      try {
        let linking: Promise<unknown>;
        const started = performance.now();
        if (pipeline?.prewarm) linking = pipeline.prewarm(object);
        else {
          // Against the canvas, whose output state the scene buffer of the post chain copies.
          const renderer = ctx.renderer;
          const target = renderer.getRenderTarget();
          renderer.setRenderTarget(null);
          linking = renderer.compileAsync(object, ctx.camera, ctx.scene);
          renderer.setRenderTarget(target);
        }
        if (site) site.compileMs += performance.now() - started;
        await linking;
      } catch (err) {
        // Not fatal: what was not linked here links on its first draw.
        console.warn('[zemanister] could not compile ahead of the first draw', err);
      }
      // (The wait for the link was not work: it must not show as a long stretch of the place's build.)
      if (site) site.mark = performance.now();
    }
  }

  /**
   * Where the game's own camera last drew the scene: the post chain's buffer, or null for the
   * canvas. The upload draws go there too: what a first draw costs depends on the target it
   * goes into, and one into a buffer of another format left the real first frame to pay again.
   */
  let sceneTarget: THREE.WebGLRenderTarget | null = null;
  const uploadCamera = new THREE.PerspectiveCamera(60, 1, 10, 6000);
  uploadCamera.up.set(0, 0, -1);
  uploadCamera.layers.set(UPLOAD_LAYER);
  const savedMasks: number[] = [];
  const savedCulled: boolean[] = [];
  const savedHidden: THREE.Object3D[] = [];
  const savedLights: THREE.Object3D[] = [];
  const savedRoots: boolean[] = [];
  const savedViewport = new THREE.Vector4();
  const savedScissor = new THREE.Vector4();
  /** The upload draws waiting for a frame: each frame makes one before it draws itself. */
  const due: { list: readonly THREE.Object3D[]; from: number; to: number; world: WorldId; done: (ms: number) => void }[] = [];

  /**
   * Draw `list[from … to)` into one pixel of the scene's own target, where the frame that
   * follows draws over it: their vertex buffers and textures are then on the GPU, and their
   * programs have drawn once, before the visitor looks at them. The scene is the real one, lit
   * by its own lights, so the programs are the ones it will use.
   */
  function draw(list: readonly THREE.Object3D[], from: number, to: number, world: WorldId): void {
    if (!ctx) return;
    const renderer = ctx.renderer;
    const center = WORLDS[world].center;
    uploadCamera.position.set(center[0], 1500, center[1]);
    uploadCamera.lookAt(center[0], 0, center[1]);

    for (let i = 0; i < all.length; i++) {
      savedRoots[i] = all[i].root.visible;
      all[i].root.visible = all[i].def.id === world;
    }
    for (const child of ctx.scene.children) {
      if ((child as THREE.Light).isLight && !child.layers.isEnabled(UPLOAD_LAYER)) {
        child.layers.enable(UPLOAD_LAYER);
        savedLights.push(child);
      }
    }
    const root = record(world).root;
    for (let i = from; i < to; i++) {
      const object = list[i];
      savedMasks.push(object.layers.mask);
      object.layers.mask = UPLOAD_MASK;
      // Wherever it stands: a material parked on a mesh left at the origin, a pool not yet
      // placed. Culled here, its program would first draw in a frame the visitor drives through.
      savedCulled.push(object.frustumCulled);
      object.frustumCulled = false;
      // Hidden things too (a far sector, a place not yet shown): they are seen sooner or later.
      for (let node: THREE.Object3D | null = object; node && node !== root; node = node.parent) {
        if (!node.visible) {
          node.visible = true;
          savedHidden.push(node);
        }
      }
    }
    const shadows = renderer.shadowMap;
    const shadowAuto = shadows.autoUpdate;
    const shadowDue = shadows.needsUpdate;
    // The shadow map is the main view's: this draw must not redo it for a handful of objects.
    shadows.autoUpdate = false;
    shadows.needsUpdate = false;
    const before = renderer.getRenderTarget();
    const target = sceneTarget;
    // One pixel is enough, in a corner the frame's own draw covers.
    const box = target ? target.viewport : renderer.getViewport(savedViewport);
    const cut = target ? target.scissor : renderer.getScissor(savedScissor);
    const cutOn = target ? target.scissorTest : renderer.getScissorTest();
    if (target) {
      savedViewport.copy(box);
      savedScissor.copy(cut);
      target.viewport.set(0, 0, 1, 1);
      target.scissor.set(0, 0, 1, 1);
      target.scissorTest = true;
    }
    try {
      renderer.setRenderTarget(target);
      if (!target) {
        const pixel = 1 / renderer.getPixelRatio();
        renderer.setViewport(0, 0, pixel, pixel);
        renderer.setScissor(0, 0, pixel, pixel);
        renderer.setScissorTest(true);
      }
      renderer.render(ctx.scene, uploadCamera);
    } catch (err) {
      console.warn('[zemanister] an upload draw failed', err);
    } finally {
      if (target) {
        target.viewport.copy(savedViewport);
        target.scissor.copy(savedScissor);
        target.scissorTest = cutOn;
      } else {
        renderer.setViewport(savedViewport);
        renderer.setScissor(savedScissor);
        renderer.setScissorTest(cutOn);
      }
      renderer.setRenderTarget(before);
      shadows.autoUpdate = shadowAuto;
      shadows.needsUpdate = shadowDue;
      for (let i = from; i < to; i++) {
        list[i].layers.mask = savedMasks[i - from];
        list[i].frustumCulled = savedCulled[i - from];
      }
      for (const node of savedHidden) node.visible = false;
      for (const light of savedLights) light.layers.disable(UPLOAD_LAYER);
      for (let i = 0; i < all.length; i++) all[i].root.visible = savedRoots[i];
      savedMasks.length = 0;
      savedCulled.length = 0;
      savedHidden.length = 0;
      savedLights.length = 0;
    }
  }

  /** The upload draw that is due, if any: called by the game just before it draws a frame. */
  function drawDue(): void {
    const job = due.shift();
    if (!job) return;
    const started = performance.now();
    draw(job.list, job.from, job.to, job.world);
    job.done(performance.now() - started);
  }

  /** Have one slice drawn by the next frame; where no frames are drawn (boot, a hidden tab), draw it now. */
  function drawSoon(list: readonly THREE.Object3D[], from: number, to: number, world: WorldId): Promise<number> {
    return new Promise<number>((resolve) => {
      const job = { list, from, to, world, done: resolve };
      due.push(job);
      const overdue = (): void => {
        const at = due.indexOf(job);
        if (at < 0) return;
        due.splice(at, 1);
        const started = performance.now();
        draw(list, from, to, world);
        resolve(performance.now() - started);
      };
      if (engine?.running) setTimeout(overdue, 250);
      else overdue();
    });
  }

  /** Upload what hangs under `objects`, a few drawables per frame. */
  async function upload(objects: readonly THREE.Object3D[], world: WorldId, site: Site | null): Promise<void> {
    const list: THREE.Object3D[] = [];
    for (const object of objects) {
      object.traverse((node) => {
        if (isDrawable(node)) list.push(node);
      });
    }
    let at = 0;
    let count = 12;
    while (at < list.length) {
      await pause(site);
      const to = Math.min(list.length, at + count);
      const ms = await drawSoon(list, at, to, world);
      if (site) {
        site.uploadMs += ms;
        site.uploadWorst = Math.max(site.uploadWorst, ms);
        // (The wait for the frame was not work.)
        site.mark = performance.now();
      }
      at = to;
      if (ms < UPLOAD_MS * 0.6) count = Math.min(128, count * 2);
      else if (ms > UPLOAD_MS * 1.5) count = Math.max(4, count >> 1);
    }
  }

  /* ----------------------------------------------------------------- loads */

  function fetchPack(rec: WorldRecord): Promise<WorldPack | null> {
    if (rec.pack) return Promise.resolve(rec.pack);
    if (rec.fetching) return rec.fetching;
    const importer = WORLD_PACKS[rec.def.id];
    if (!importer) {
      if (bare) {
        rec.pack = BARE;
        return Promise.resolve(BARE);
      }
      return Promise.resolve(null);
    }
    let importing: Promise<{ default: WorldPack }>;
    try {
      importing = importer();
    } catch (err) {
      importing = Promise.reject(err);
    }
    rec.fetching = importing.then(
      (module) => {
        rec.fetching = null;
        const pack = module.default as WorldPack | undefined;
        if (!pack || typeof pack.build !== 'function') {
          console.error(`[zemanister] the code of "${rec.def.id}" has no pack for a default export (export default { steps, build })`);
          return null;
        }
        rec.pack = pack;
        return pack;
      },
      (err) => {
        rec.fetching = null;
        console.error(`[zemanister] the code of "${rec.def.id}" could not be fetched`, err);
        return null;
      },
    );
    return rec.fetching;
  }

  /** The world's ground, raised if it is not there. False: it could not be. */
  function raise(rec: WorldRecord): Promise<boolean> {
    const id = rec.def.id;
    // A 'custom' world's pack provides its ground in `build`.
    if (rec.def.surface === 'custom') return TRUE;
    const terrain = ctx?.terrain as (Partial<TerrainSystem> & Pick<TerrainSystem, 'of'>) | undefined;
    if (!terrain) return FALSE;
    if (typeof terrain.ensure === 'function') {
      try {
        return terrain.ensure(id).then(
          () => true,
          (err) => {
            console.error(`[zemanister] the ground of "${id}" could not be raised`, err);
            return false;
          },
        );
      } catch (err) {
        console.error(`[zemanister] the ground of "${id}" could not be raised`, err);
        return FALSE;
      }
    }
    // A terrain that cannot raise a world on demand: only what it built at boot is there.
    try {
      return terrain.of(id).world === id ? TRUE : FALSE;
    } catch {
      return FALSE;
    }
  }

  function prepareSky(id: WorldId): Promise<void> {
    const sky = ctx?.sky as Partial<GameContext['sky']> | undefined;
    if (!sky || typeof sky.prepare !== 'function') return DONE;
    try {
      return sky.prepare(id).catch((err: unknown) => {
        console.warn(`[zemanister] the sky of "${id}" could not be prepared`, err);
      });
    } catch (err) {
      console.warn(`[zemanister] the sky of "${id}" could not be prepared`, err);
      return DONE;
    }
  }

  /** Build what the pack says, the places that cannot wait, and warm it all up. Does not throw. */
  async function raiseWorld(rec: WorldRecord, pack: WorldPack, sky: Promise<void>): Promise<void> {
    const id = rec.def.id;
    rec.turn = ++turns;
    rec.total = pack.steps + 3;
    rec.done = 1;
    try {
      if (!(await watched(packWatch, `the pack of "${id}"`, () => pack.build(worldHost(rec))))) engine?.failures.push(`${id}:pack`);
    } catch (err) {
      console.error(`[zemanister] the pack of "${id}" failed to build`, err);
      engine?.failures.push(`${id}:pack`);
    }
    rec.sealed = true;
    for (const site of rec.sites) {
      const due = site.id === rec.def.port || (site.eager && !lazy);
      if (!due && streaming) continue;
      if (!due) rec.total++;
      await start(site, false);
    }
    await sky;
    say(rec, 'Compiling shaders');
    await compile([rec.root], null);
    rec.done++;
    say(rec, 'Warming up');
    await upload([rec.root], id, null);
    rec.done++;
  }

  async function run(rec: WorldRecord): Promise<boolean> {
    const id = rec.def.id;
    rec.state = 'loading';
    rec.phase = 'load';
    rec.done = 0;
    rec.total = 4;
    loads++;
    announce(rec, 'loading', 0, 'Raising the ground');
    let ok = false;
    try {
      // All three at once: the ground and the sky need no code, and the code is the slow part of a cold start.
      const fetching = fetchPack(rec);
      const raising = raise(rec);
      const sky = prepareSky(id);
      const pack = await fetching;
      const raised = await raising;
      if (pack && raised) {
        const turn = worldTurn.then(() => raiseWorld(rec, pack, sky));
        worldTurn = turn.catch(() => undefined);
        await turn;
        ok = true;
      } else if (!pack && !WORLD_PACKS[id]) {
        console.warn(`[zemanister] "${id}" has no pack yet (WORLD_PACKS); ?bare=1 loads it as bare ground and sky`);
      }
    } catch (err) {
      // Nothing above is meant to throw; a load never rejects all the same.
      console.error(`[zemanister] loading "${id}" fell over`, err);
      teardown(rec);
    }
    rec.phase = 'idle';
    rec.loading = null;
    rec.state = ok ? 'ready' : 'failed';
    loads--;
    quietUntil = performance.now() + QUIET_MS;
    announce(rec, rec.state, ok ? 1 : rec.done / Math.max(1, rec.total), ok ? 'Ready' : 'Could not be reached');
    rec.watchers.length = 0;
    return ok;
  }

  /* ---------------------------------------------------------------- unload */

  /** Take down everything a world's pack built. Its ground is the caller's to release. */
  function teardown(rec: WorldRecord): number {
    const count = rec.entries.length;
    for (let i = rec.entries.length - 1; i >= 0; i--) {
      const entry = rec.entries[i];
      try {
        entry.system.dispose?.();
      } catch (err) {
        console.error(`[zemanister] "${entry.name}" failed to dispose`, err);
      }
    }
    engine?.drop(rec.entries);
    rec.entries = [];
    for (const site of rec.sites) {
      if (!site.claimed && site.state === 'waiting') waiting--;
      const at = asked.indexOf(site);
      if (at >= 0) asked.splice(at, 1);
      if (site.state === 'waiting' || site.state === 'building') site.settle(false);
      // Gone for good: a handle somebody kept answers false and is never taken into the line again.
      site.claimed = true;
      site.awake = false;
      site.group.removeFromParent();
    }
    rec.sites = [];
    rec.sealed = false;
    rec.slots = 0;
    return count;
  }

  /* ------------------------------------------------------------------- api */

  const api: WorldsSystem = {
    attach(context, host) {
      ctx = context;
      engine = host;
      textures = new WorldTextures(context);
      textures.shown(HOME_WORLD);
      // The post chain is rebuilt on a change of quality: its old buffer is no place to draw into.
      context.events.on('quality:change', () => {
        sceneTarget = null;
      });
      // (three hands every render its target: the one the game's own camera draws into is the scene's.)
      const scene = context.scene;
      const before = scene.onBeforeRender;
      scene.onBeforeRender = function (renderer, drawn, camera, target, ...rest: unknown[]): void {
        if (camera === context.camera) sceneTarget = (target as unknown as THREE.WebGLRenderTarget | null) ?? null;
        (before as (...args: unknown[]) => void).call(this, renderer, drawn, camera, target, ...rest);
      };
    },

    get current() {
      return current;
    },
    at: worldAt,
    unlocked: (id) => unlocked.has(id) || (WORLDS[id] as WorldDef).open === true,
    canQuickTravel: (id) => preview || api.unlocked(id),

    enter(id, opts) {
      // Carried there in a ship, or flown there (RoverApi.shift): the rover was not placed. The
      // world is then NOT shown from here: world/space shows it when the picture is ready for
      // it (`sink`, `above`), and it alone chooses the world on show during a trip.
      const carried = opts?.carried === true;
      const from = current.id;
      if (id === from) {
        // A flight may have hidden everything on the way; arriving where we left shows it again.
        if (!carried && shown !== id) show(id);
        return;
      }
      if (record(id).state !== 'ready') {
        console.error(`[zemanister] cannot enter "${id}": it is not loaded (await ctx.worlds.load("${id}") first)`);
        return;
      }
      current = WORLDS[id];
      if (!carried) show(id);
      const first = !unlocked.has(id);
      if (first) {
        unlocked.add(id);
        writeUnlocked(unlocked);
      }
      // `carried` is said only where it is true: on it nothing cuts and the float is kept.
      events.emit('world:change', carried ? { from, to: id, carried: true } : { from, to: id });
      if (first) events.emit('world:unlock', { id });
    },

    state: (id) => record(id).state,
    loaded: (id) => record(id).state === 'ready',
    get loading() {
      return loads > 0;
    },
    get settling() {
      return loads > 0 || performance.now() < quietUntil;
    },

    load(id, opts) {
      const rec = record(id);
      if (rec.state === 'ready') return textures?.restore(id) ?? TRUE;
      if (!ctx || !engine) return FALSE;
      if (opts?.onProgress) rec.watchers.push(opts.onProgress);
      rec.loading ??= run(rec);
      return rec.loading;
    },

    prefetch(id) {
      const rec = record(id);
      if (id === HOME_WORLD || rec.state === 'ready') return TRUE;
      return fetchPack(rec).then((pack) => pack !== null);
    },

    site: (id) => {
      const site = find(id);
      return site && record(site.world).state === 'ready' ? site : null;
    },
    sites: (world) => {
      const rec = record(world);
      return rec.state === 'ready' ? rec.sites : NO_SITES;
    },

    unload(id) {
      const rec = record(id);
      const flight = ctx?.flight;
      if (id === HOME_WORLD || rec.state !== 'ready' || id === current.id || id === shown) return false;
      if (api.travelling || loads > 0 || (flight && (flight.at === id || flight.busy))) return false;
      // A place of it is half built: its build would go on into nothing.
      if (rec.sites.some((site) => site.claimed && site.state !== 'ready' && site.state !== 'failed')) return false;

      // First: putting a broken prop back writes into its owner's batches, which must still exist.
      try {
        (ctx?.breakables as Partial<GameContext['breakables']> | undefined)?.forget?.(id);
      } catch (err) {
        console.error(`[zemanister] the breakables of "${id}" could not be forgotten`, err);
      }
      try {
        ctx?.stream.park(id);
      } catch (err) {
        console.error(`[zemanister] the cells of "${id}" could not be released`, err);
      }
      textures?.forget(id);
      const systems = teardown(rec);
      let released = false;
      const terrain = ctx?.terrain as Partial<TerrainSystem> | undefined;
      if (terrain && typeof terrain.release === 'function') {
        try {
          terrain.release(id);
          released = true;
        } catch (err) {
          console.error(`[zemanister] the ground of "${id}" could not be released`, err);
        }
      }
      // Whatever still hangs under its group was left behind by something that did not clean
      // up: named in the report, and taken out so that the next load starts on an empty group.
      const left: string[] = [];
      for (const child of [...rec.root.children]) {
        if (!released && child.name === 'terrain') continue;
        left.push(child.name || child.type);
        rec.root.remove(child);
      }
      rec.state = 'unloaded';
      lastUnload = { world: id, systems, left };
      return true;
    },

    root: (id) => record(id).root,
    get shown() {
      return shown;
    },
    show,
    travelling: false,

    async home(pack) {
      const rec = record(HOME_WORLD);
      rec.pack = pack;
      rec.phase = 'boot';
      rec.turn = 0;
      try {
        await pack.build(worldHost(rec));
      } catch (err) {
        console.error(`[zemanister] the pack of "${HOME_WORLD}" failed to build`, err);
        engine?.failures.push(`${HOME_WORLD}:pack`);
      }
      rec.sealed = true;
      const now: Site[] = [];
      let more = 0;
      for (const site of rec.sites) {
        const due = site.id === rec.def.port || (site.eager && !lazy);
        if (!due && streaming) continue;
        now.push(site);
        if (!due) more++;
      }
      engine?.bootMore(more);
      for (const site of now) await start(site, false);
      rec.phase = 'idle';
    },

    frame() {
      const rover = ctx?.rover;
      const run = ctx ? ctx.activities.current : null;
      if (!run || run.def.id !== runId) runSite = null;
      const on = current.id;
      for (let w = 0; w < all.length; w++) {
        const rec = all[w];
        const sites = rec.sites;
        if (sites.length === 0) continue;
        const id = rec.def.id;
        const live = id === on || id === shown;
        // Measured from the rover while it is here; from the pad while the world is only on show (a descent).
        const x = id === on && rover ? rover.position.x : rec.def.pad.x;
        const z = id === on && rover ? rover.position.z : rec.def.pad.z;
        for (let s = 0; s < sites.length; s++) {
          const site = sites[s];
          if (!live || (site.state !== 'ready' && site.state !== 'failed')) {
            site.awake = false;
            continue;
          }
          if (!sleep || site.wake === 0 || site === runSite || (run !== null && run.def.zone === site.id)) {
            site.awake = true;
            continue;
          }
          const reach = site.radius + site.wake + (site.awake ? WAKE_SLACK : 0);
          const dx = site.center[0] - x;
          const dz = site.center[1] - z;
          site.awake = dx * dx + dz * dz < reach * reach;
        }
      }
      if (building === 0 && (waiting > 0 || asked.length > 0)) pump();
      if (siteWatch.giveUp && ++siteWatch.frames >= STUCK_FRAMES) siteWatch.giveUp();
      if (packWatch.giveUp && ++packWatch.frames >= STUCK_FRAMES) packWatch.giveUp();
    },

    get drawDue() {
      return due.length > 0;
    },
    beforeDraw: drawDue,

    contextOf: (world) => contextOf(record(world)),

    parentOf(world, object) {
      if (hiding && hiding.world === world) {
        for (let node = object.parent; node; node = node.parent) if (node === hiding.group) return node;
      }
      return record(world).root;
    },

    get sleep() {
      return sleep;
    },
    set sleep(on: boolean) {
      sleep = on;
    },

    describe: (world) =>
      record(world).sites.map((site) => ({
        id: site.id,
        state: site.state,
        awake: site.awake,
        eager: site.eager,
        ms: Math.round(site.buildMs * 10) / 10,
        block: Math.round(site.blockMs * 10) / 10,
        compile: Math.round(site.compileMs * 10) / 10,
        upload: Math.round(site.uploadMs * 10) / 10,
        uploadWorst: Math.round(site.uploadWorst * 10) / 10,
      })),

    get lastUnload() {
      return lastUnload;
    },
  };
  return api;
}
