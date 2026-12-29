import { residency } from '../render/residency';
import * as THREE from 'three';
import { ALL_ACTIVITIES, ALL_ZONES, CONFIG, WORLD_IDS, checkWorlds, worldAt, zoneById } from '../config';
import { visitPortfolio } from './portfolio';
import { createActivities, type ActivitiesSystem } from './activities';
import { createBreakables, type BreakablesSystem } from './breakables';
import { checklistDebug, checklistState } from './checklist';
import { isCollegeVisit } from './college';
import { edge, type EdgeState } from './edge';
import { EventBus } from './events';
import { createFarCull } from './farcull';
import { installBend } from '../render/bend';
import { Interactions } from './interactions';
import { createPassport, passportDebug, passportState } from './passport';
import { Physics } from './physics';
import { Quality } from './quality';
import { createStream, type StreamSystem } from './stream';
import { createWorlds, nextPaint, type Engine, type Entry, type WorldsSystem } from './worlds';
import type { Companion } from '../world/companion';
import { bugSummary } from '../world/zones/bughunt/store';
import { radioProgress } from '../worlds/jupiter/pack/radio-store';
import { trailProgress } from '../worlds/mercury/pack/trail-store';
import { notesProgress } from '../worlds/saturn/pack/notes-store';
import { assetInventory } from '../render/assets';
import { FrameHistory, GpuTimer } from './performance';
import type {
  ControlState,
  GameContext,
  GameEvents,
  PhotoShot,
  RenderPipeline,
  System,
  SystemFactory,
  Vec3Like,
  WorldId,
  WorldPack,
  ZoneId,
} from '../types';

/** Context slots a system can be installed into. */
type Slot = 'input' | 'sky' | 'terrain' | 'water' | 'flight' | 'rover' | 'cameraRig' | 'audio';

interface InstallOptions {
  slot?: Slot;
  /**
   * The system belongs to one world (a review aid beside its places). It is built against that
   * world's context, so what it adds to "the scene" hangs under the world's group: drawn and
   * updated only while that world is shown, stepped only while the rover is on it.
   */
  world?: WorldId;
}

/** Frames per second below which the quality tier is lowered automatically. */
const SLOW_FPS = 27;
/**
 * The top tier is given up sooner. Its larger buffers and shadows can tax integrated GPUs
 * even after resolution and background work have been reduced.
 */
const SLOW_FPS_HIGH_TIER = 45;
const SLOW_SECONDS_BEFORE_STEP_DOWN = 4;
/**
 * Behind the loading card a step waits for a paint only if the last one is this old,
 * milliseconds: a slow machine still repaints the card after every step, a fast one does not
 * spend a whole frame on a step that took one millisecond.
 */
const PAINT_EVERY = 24;

/** What `census` counts: for checks that loading and unloading a world leaves nothing behind. */
export interface Census {
  colliders: number;
  bodies: number;
  geometries: number;
  textures: number;
  programs: number;
  systems: number;
  interactables: number;
  /** Direct children of each world's group, and everything under it. */
  worlds: Record<string, { children: number; objects: number }>;
}

export class Game {
  readonly failures: string[] = [];
  ready = false;
  fps = 60;

  private readonly entries: Entry[] = [];
  /**
   * The worlds' systems run in one block of `entries`, where the home pack was built: just
   * before the rover. -1: no block yet (start), still open at the end of the list (end).
   */
  private worldStart = -1;
  private worldEnd = -1;
  private pipeline: RenderPipeline | null = null;
  private totalSteps = 1;
  private doneSteps = 0;
  private lastPaint = 0;
  /** Names from ?skip=a,b: installs to leave out. */
  private skipped: ReadonlySet<string> = new Set();

  private running = false;
  private last = 0;
  private accumulator = 0;
  private elapsed = 0;
  private renderedFrames = 0;
  /** Fixed steps run since the page was opened: counted for the debug API, read by nothing else. */
  private fixedSteps = 0;
  /**
   * A test stepping the paused game by hand (`__zemanister.step`): how many fixed steps the next
   * frame is to run in place of standing still, and whom to tell when it has. Null for a
   * visitor, always.
   */
  private stepping: { count: number; done(ran: boolean): void } | null = null;
  private fpsFrames = 0;
  private fpsTime = 0;
  private slowSeconds = 0;
  private contextLost = false;
  private wasMeasured = false;
  private scaleDue = false;
  private lastDraw = -Infinity;
  /** Give the Start or menu controls one paint with the existing canvas underneath. */
  private paintUiFirst = false;
  /** Draw calls and triangles of the last frame drawn, all passes together. */
  private readonly drawn = { calls: 0, triangles: 0 };
  /** The controls have their own turn before physics, with the usual system fault handling. */
  private inputEntry: Entry | null = null;
  /** The far-cull's place in `entries`: the one system that keeps its turn in photo mode (see `frame`). */
  private farCull: Entry | null = null;

  private constructor(
    readonly ctx: GameContext,
    private readonly physics: Physics,
    private readonly quality: Quality,
    private readonly interactions: Interactions,
    private readonly activities: ActivitiesSystem,
    private readonly breakables: BreakablesSystem,
    private readonly stream: StreamSystem,
    private readonly worlds: WorldsSystem,
    private readonly history: FrameHistory,
    private readonly timer: GpuTimer,
  ) {}

  /** Creates the renderer, scene, camera and physics world. Throws if WebGL is unavailable. */
  static async create(canvas: HTMLCanvasElement, params: URLSearchParams): Promise<Game> {
    const events = new EventBus<GameEvents>();
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    const reducedMotion =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches || params.get('motion') === 'reduced';
    const debug = params.has('debug');
    const quality = new Quality(events, params, isTouch);

    // Before the first program is compiled: every material of the world is bent by one uniform (render/bend).
    installBend();
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = quality.settings.shadows;
    // A frame is several passes: the game resets the counts once a frame, so they add up.
    renderer.info.autoReset = false;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, CONFIG.camera.near, CONFIG.camera.far);
    camera.position.set(0, 12, 24);
    camera.lookAt(0, 0, 0);

    // Load the engine's embedded WebAssembly separately, once the renderer
    // exists. The page view can still start on a browser without WebGL.
    const { default: engine } = await import('@dimforge/rapier3d-compat');
    const physics = await Physics.create(scene, events, engine);
    if (params.has('physdebug')) physics.enableDebugDraw();
    const interactions = new Interactions();
    const activities = createActivities(events);
    // Every world's challenges, so records and medals show for worlds whose code is not loaded.
    for (const def of ALL_ACTIVITIES) activities.register(def);
    const worlds = createWorlds(scene, events, params);
    physics.setRoots((id, object) => worlds.parentOf(id, object));
    const breakables = createBreakables(scene, physics, events);
    const stream = createStream();
    const history = new FrameHistory();
    const timer = new GpuTimer(renderer.getContext() as WebGL2RenderingContext);

    const ctx = {
      canvas,
      renderer,
      scene,
      camera,
      events,
      physics,
      rapier: physics.rapier,
      interactions,
      quality,
      performance: {
        visible: debug || params.get('stats') === '1',
        read: () => history.read(timer.ms),
      },
      activities,
      worlds,
      breakables,
      stream,
      content: visitPortfolio(params),
      state: { started: false, paused: false, inputLocked: false, zone: null, cinematic: false, transit: false, photo: false, inspecting: false },
      params,
      debug,
      isTouch,
      reducedMotion,
    } as unknown as GameContext;

    const game = new Game(ctx, physics, quality, interactions, activities, breakables, stream, worlds, history, timer);
    game.skipped = new Set((params.get('skip') ?? '').split(',').filter(Boolean));
    interactions.attach(ctx);
    breakables.attach(ctx);
    stream.attach(ctx, game.failures);
    worlds.attach(ctx, game.engine());
    // First in the list, so a run's clock has ticked before the places read it in their own step.
    game.add('activities', activities);
    // The passport: it reads where the rover stood at the end of the last frame, and stamps.
    game.add('passport', createPassport(ctx));
    game.bind();
    game.resize();
    game.exposeDebugApi();
    // The world data is checked where somebody is looking: a dev server, or ?debug=1.
    if (import.meta.env.DEV || debug) {
      for (const line of checkWorlds()) console.warn(`[zemanister] world data: ${line}`);
    }
    return game;
  }

  /** Number of `install` calls that will follow — used for the loading progress. */
  setTotalSteps(count: number): void {
    this.totalSteps = Math.max(1, count);
  }

  /** Register a system that needs no loading step (e.g. the UI, created before the world). */
  add<T extends System>(name: string, system: T): T {
    this.entries.push({ name, system, turn: 0, slot: 0 });
    return system;
  }

  /**
   * Build one system, reporting progress first so the loading screen can repaint.
   * A factory that throws is logged and skipped so one broken module cannot blank the page.
   */
  async install<T extends System>(
    name: string,
    label: string,
    factory: SystemFactory<T>,
    options: Slot | InstallOptions = {},
  ): Promise<T | null> {
    const { slot, world } = typeof options === 'string' ? ({ slot: options } as InstallOptions) : options;
    this.ctx.events.emit('load:progress', { progress: this.doneSteps / this.totalSteps, label });
    await this.paint();
    // Review aid: ?skip=zone:gym,mars:canyon leaves places out (never a slot: others lean on those).
    if (!slot && this.skipped.has(name)) {
      this.doneSteps++;
      return null;
    }
    let system: T | null = null;
    try {
      system = await factory(world ? this.worlds.contextOf(world) : this.ctx);
      if (slot) (this.ctx as unknown as Record<Slot, System>)[slot] = system;
      if (slot === 'terrain') {
        const terrain = this.ctx.terrain;
        this.physics.setGround((x, z) => terrain.heightAt(x, z));
      }
      const entry = { name, system, world, turn: 0, slot: 0 };
      this.entries.push(entry);
      if (slot === 'input') this.inputEntry = entry;
    } catch (err) {
      console.error(`[zemanister] "${name}" failed to initialise`, err);
      this.failures.push(name);
    }
    this.doneSteps++;
    return system;
  }

  /**
   * Build the home world's pack behind the loading card: what it installs for the whole world,
   * its eager places and its port. Call it where the worlds' systems belong in the update
   * order: after the flight, before the rover.
   */
  async home(pack: WorldPack): Promise<void> {
    this.worldStart = this.entries.length;
    await this.worlds.home(pack);
    this.worldEnd = this.entries.length;
  }

  setPipeline(pipeline: RenderPipeline | null): void {
    this.pipeline = pipeline;
    this.resize();
  }

  start(): void {
    if (this.running) return;
    this.add('interactions', this.interactions);
    // After the rover and the places: it looks ahead of the rover for the step about to run.
    this.add('breakables', this.breakables);
    // Last: it reads the camera where the rig has just put it.
    this.add('farcull', createFarCull(this.ctx));
    this.farCull = this.entries[this.entries.length - 1];
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  /* ---------------------------------------------------------------- worlds */

  /** A paint, unless the last one is fresh (see PAINT_EVERY). */
  private async paint(): Promise<void> {
    if (performance.now() - this.lastPaint < PAINT_EVERY) return;
    await nextPaint();
    this.lastPaint = performance.now();
  }

  /** What the worlds ask of the game: see `Engine` in core/worlds. */
  private engine(): Engine {
    const game = this;
    return {
      failures: this.failures,
      get running() {
        return game.running;
      },
      get ready() {
        return game.ready;
      },
      skips: (name) => this.skipped.has(name),
      pipeline: () => this.pipeline,
      place: (entry) => this.place(entry),
      drop: (entries) => this.drop(entries),
      bootSay: (label) => this.ctx.events.emit('load:progress', { progress: Math.min(1, this.doneSteps / this.totalSteps), label }),
      bootPaint: () => this.paint(),
      bootDone: () => {
        this.doneSteps++;
      },
      bootMore: (count) => {
        this.totalSteps += count;
      },
    };
  }

  /**
   * Put a world's system into the update order: inside the worlds' block, after the systems
   * of worlds built earlier, and among its own world's in the order its pack named them
   * (whenever each place happens to be built). So a place's `update` still comes before the
   * rover's, the camera's, the interactions' and the far-cull's.
   */
  private place(entry: Entry): void {
    const entries = this.entries;
    if (this.worldStart < 0) {
      entries.push(entry);
      return;
    }
    let at = this.worldEnd < 0 ? entries.length : this.worldEnd;
    while (at > this.worldStart) {
      const before = entries[at - 1];
      if (before.turn < entry.turn || (before.turn === entry.turn && before.slot <= entry.slot)) break;
      at--;
    }
    entries.splice(at, 0, entry);
    if (this.worldEnd >= 0) this.worldEnd++;
  }

  private drop(gone: readonly Entry[]): void {
    for (const entry of gone) {
      const at = this.entries.indexOf(entry);
      if (at < 0) continue;
      this.entries.splice(at, 1);
      if (this.worldEnd >= 0 && at < this.worldEnd) this.worldEnd--;
    }
  }

  /* ----------------------------------------------------------------- loop */

  private readonly beforeDraw = (): void => this.worlds.beforeDraw();

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);

    const ctx = this.ctx;
    const interval = now - this.last;
    const dt = Math.min(Math.max(interval / 1000, 0), 0.1);
    this.last = now;
    const begin = performance.now();
    // Resize before drawing. Resizing after the composite clears the presented frame.
    if (this.scaleDue) {
      this.scaleDue = false;
      this.resize();
    }
    // Background building has its turn every frame, also behind a pause: a world loads there too.
    this.stream.tick(now);
    // Which places are awake, and which is built next.
    this.worlds.frame();
    const streamed = performance.now();
    let physicsEnd = streamed;

    // A test's steps for this frame, if it asked for any (`__zemanister.step`): they are this frame's or nobody's.
    const stepping = this.stepping;
    this.stepping = null;
    let stepped = false;

    // Sample once even when no fixed step is due. A pad action can pause the game
    // synchronously, so check again before advancing the simulation.
    if (!ctx.state.paused && this.inputEntry) {
      try {
        ctx.input.sample(dt);
      } catch (err) {
        this.fault(this.inputEntry, 'sample', err);
      }
    }

    if (!ctx.state.paused) {
      const fixed = CONFIG.physics.fixedDt;
      this.accumulator += dt;
      let steps = 0;
      // A world's systems are stepped while the rover is on it; a place's, while it is awake.
      const here = ctx.worlds.current.id;
      while (this.accumulator >= fixed && steps < CONFIG.physics.maxSubSteps) {
        this.fixedStep(fixed, here);
        this.accumulator -= fixed;
        steps++;
      }
      if (this.accumulator >= fixed) this.accumulator = 0; // too slow to keep up: drop time, never spiral
      this.physics.sync(this.accumulator / fixed);
      physicsEnd = performance.now();
      this.updateAll(dt);
    } else if (stepping) {
      // Paused, and stepped by hand: the steps and the update of a running frame, by the count
      // instead of by the clock. Nothing of a step is left over, so the bodies are drawn as a
      // running frame draws them then: where they stood before the last step. The clock's own
      // left-over is not touched: the game resumes from it.
      const fixed = CONFIG.physics.fixedDt;
      const here = ctx.worlds.current.id;
      for (let i = 0; i < stepping.count; i++) this.fixedStep(fixed, here);
      this.physics.sync(0);
      this.updateAll(stepping.count * fixed);
      stepped = true;
    } else if (ctx.state.photo && this.farCull) {
      // Photo mode: the world stands still, but the camera is the visitor's to move. What is
      // left out far off goes by where the camera is, so the far-cull alone keeps its turn.
      const entry = this.farCull;
      try {
        entry.system.update?.(dt, this.elapsed);
      } catch (err) {
        this.fault(entry, 'update', err);
      }
    }

    const updated = performance.now();
    // The UI hides the canvas while the page view is open; drawing the world behind it would
    // only burn battery. The first frames are drawn regardless: they compile the shaders, and
    // `ready` waits for them.
    // What a world or a place being built wants on the GPU before it shows: a few objects a frame.
    const upload = this.worlds.drawDue;
    if (upload) this.stream.step('upload', this.beforeDraw);
    // Let the new HUD or dialog paint without a full WebGL pass on the same refresh.
    // Controls, simulation and streaming above still run on time. A resize, scene
    // change or explicit redraw invalidates the previous picture (lastDraw = -Infinity).
    const reuse = this.paintUiFirst && this.lastDraw !== -Infinity;
    this.paintUiFirst = false;
    const idle = (reuse || (ctx.state.paused && now - this.lastDraw < 250)) &&
      !ctx.state.photo && !ctx.state.transit && !stepping && !upload && !this.worlds.loading;
    const measured = this.ready && !idle && !this.contextLost && ctx.state.started && !ctx.state.paused && !ctx.state.inspecting &&
      !this.worlds.settling && !document.hidden && ctx.canvas.style.visibility !== 'hidden';
    if (!this.ready || (!idle && ctx.canvas.style.visibility !== 'hidden')) {
      this.lastDraw = now;
      const info = ctx.renderer.info;
      info.reset();
      const gpuTiming = measured && !ctx.expedition?.webgpu;
      if (gpuTiming) this.timer.begin();
      try {
        if (ctx.expedition?.inside) ctx.expedition.render();
        else if (this.pipeline) this.pipeline.render(dt);
        else ctx.renderer.render(ctx.scene, ctx.camera);
      } finally {
        if (gpuTiming) this.timer.end();
      }
      this.drawn.calls = info.render.calls;
      this.drawn.triangles = info.render.triangles;
    }

    if (measured && this.wasMeasured) {
      const end = performance.now();
      this.history.add(interval, streamed - begin, physicsEnd - streamed, updated - physicsEnd, end - updated);
      if (this.quality.adaptive && this.quality.resolution.observe(interval, end - begin, this.timer.ms, updated - begin)) {
        this.scaleDue = true;
        this.slowSeconds = 0;
      }
    } else if (!measured && this.wasMeasured) this.interruptMeasurements();
    this.wasMeasured = measured;

    this.renderedFrames++;
    if (!this.ready && this.renderedFrames >= 3) {
      this.ready = true;
      ctx.events.emit('load:progress', { progress: 1, label: 'Ready' });
      ctx.events.emit('ready');
      if (ctx.params.has('autostart')) ctx.events.emit('start');
    }

    this.measure(dt);
    // The frame a test's steps were for has been drawn (or the game was resumed under it).
    if (stepping) stepping.done(stepped);
  };

  /**
   * One fixed step: every system's whose turn it is, then the physics. `here` is the world the
   * rover was on when the frame began: a world's systems are stepped while the rover is on
   * it; a place's, while it is awake.
   */
  private fixedStep(fixed: number, here: WorldId): void {
    const entries = this.entries;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry.dead || (entry.world !== undefined && (entry.world !== here || (entry.site !== undefined && !entry.site.awake)))) continue;
      try {
        entry.system.fixedUpdate?.(fixed);
      } catch (err) {
        this.fault(entry, 'fixedUpdate', err);
      }
    }
    this.physics.step(fixed);
    this.fixedSteps++;
  }

  /** One update of `dt` seconds: every system's whose turn it is. */
  private updateAll(dt: number): void {
    const entries = this.entries;
    this.elapsed += dt;
    // And updated while their world is drawn: an arriving world moves during the descent,
    // before the rover stands on it.
    const shown = this.ctx.worlds.shown;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry.dead || (entry.world !== undefined && (entry.world !== shown || (entry.site !== undefined && !entry.site.awake)))) continue;
      try {
        entry.system.update?.(dt, this.elapsed);
      } catch (err) {
        this.fault(entry, 'update', err);
      }
    }
  }

  /**
   * A system threw while it was stepped. Without this the rest of the frame, the draw
   * included, was skipped and the picture froze for good. The first throw is logged and
   * recorded; a world's or a place's system that throws three times is left out from then
   * on, so the rest of its world goes on. The game's own systems are kept: giving up the
   * rover or the camera would end the visit anyway.
   */
  private fault(entry: Entry, phase: 'sample' | 'update' | 'fixedUpdate', err: unknown): void {
    entry.faults = (entry.faults ?? 0) + 1;
    if (entry.faults === 1) {
      console.error(`[zemanister] "${entry.name}" threw in ${phase}`, err);
      this.failures.push(`${entry.name}:${phase}`);
    }
    if (entry.world !== undefined && entry.faults >= 3) entry.dead = true;
  }

  private interruptMeasurements(): void {
    this.wasMeasured = false;
    this.quality.resolution.interrupt();
    this.timer.reset();
    this.slowSeconds = 0;
  }

  private measure(dt: number): void {
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime < 1) return;
    this.fps = this.fpsFrames / this.fpsTime;
    this.fpsFrames = 0;
    this.fpsTime = 0;

    const ctx = this.ctx;
    // A world being built is not a slow machine: no verdict while one loads, nor just after.
    // Nor is a picture drawn as lines by the workshop's lever (`state.inspecting`): it is slower by design.
    if (this.quality.pinned || this.quality.resolution.limitedByClock || ctx.debug || !this.wasMeasured) {
      this.slowSeconds = 0;
      return;
    }
    const slow = this.quality.settings.tier === 'high' ? SLOW_FPS_HIGH_TIER : SLOW_FPS;
    this.slowSeconds = this.fps < slow ? this.slowSeconds + 1 : 0;
    if (this.slowSeconds >= SLOW_SECONDS_BEFORE_STEP_DOWN) {
      this.slowSeconds = 0;
      this.quality.stepDown();
    }
  }

  /* --------------------------------------------------------------- wiring */

  private bind(): void {
    const { events, state, renderer } = this.ctx;

    events.on('start', () => {
      if (this.ready && !state.started && !this.ctx.params.has('autostart')) this.paintUiFirst = true;
      state.started = true;
    });
    events.on('pause', ({ paused }) => {
      if (this.ready && paused !== state.paused) this.paintUiFirst = paused && state.inputLocked;
      state.paused = paused;
    });
    events.on('expedition:scene', () => {
      this.lastDraw = -Infinity;
      this.interruptMeasurements();
      this.history.reset();
    });
    events.on('quality:change', ({ settings }) => {
      this.interruptMeasurements();
      this.history.reset();
      renderer.shadowMap.enabled = settings.shadows;
      this.resize();
    });
    // An inspection belongs to the world it was thrown on (Ceres's workshop): it never outlives a change of world.
    events.on('world:change', () => {
      state.inspecting = false;
      this.interruptMeasurements();
      this.history.reset();
    });

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      // Avoid a huge first step when the tab comes back, and do not hold the frames a hidden
      // tab was throttled to against the quality tier.
      this.last = performance.now();
      this.interruptMeasurements();
      this.fpsFrames = 0;
      this.fpsTime = 0;
      this.slowSeconds = 0;
    });
    this.ctx.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.contextLost = true;
      this.interruptMeasurements();
      this.history.reset();
    });
    this.ctx.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.lastDraw = -Infinity;
      this.timer.restore();
      this.interruptMeasurements();
    });
  }

  private resize(): void {
    this.lastDraw = -Infinity;
    const { renderer, camera, events } = this.ctx;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const pixelRatio = this.quality.viewport(width, height);
    renderer.setDrawingBufferSize(width, height, pixelRatio);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    this.pipeline?.setSize(width, height, pixelRatio);
    events.emit('resize', { width, height });
  }

  /** Colliders, bodies, GPU memory and what hangs under each world's group. */
  private census(): Census {
    const ctx = this.ctx;
    const info = ctx.renderer.info;
    const worlds: Census['worlds'] = {};
    for (const id of WORLD_IDS) {
      const root = ctx.worlds.root(id);
      let objects = -1;
      root.traverse(() => objects++);
      worlds[id] = { children: root.children.length, objects };
    }
    return {
      colliders: ctx.physics.world.colliders.len(),
      bodies: ctx.physics.world.bodies.len(),
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      systems: this.entries.length,
      interactables: ctx.interactions.all.length,
      worlds,
    };
  }

  /** `window.__zemanister` — used by the screenshot/test script and handy in the console. */
  private exposeDebugApi(): void {
    const game = this;
    const ctx = this.ctx;
    const worlds = this.worlds;
    const api = {
      get ready(): boolean {
        return game.ready;
      },
      ctx,
      failures: this.failures,
      assets: () => ({ ...assetInventory(ctx, game.drawn), residency: residency(ctx) }),
      performance: () => ({
        ...ctx.performance.read(), ...game.drawn, ...ctx.renderer.info.memory,
        tier: ctx.quality.settings.tier, adaptive: ctx.quality.adaptive, scale: ctx.quality.scale,
        sharpness: ctx.quality.sharpness,
        pressure: ctx.quality.pressure, limitedByClock: game.quality.resolution.limitedByClock,
        width: ctx.canvas.width, height: ctx.canvas.height,
      }),
      /** Every installed system by the name it was installed under (e.g. 'zone:lake'). */
      get systems(): Record<string, System> {
        return Object.fromEntries(game.entries.map((entry) => [entry.name, entry.system]));
      },
      /** The update order: every system's name, its world, its place and whether that is awake. */
      get order(): { name: string; world: string | null; site: string | null; awake: boolean }[] {
        return game.entries.map((entry) => ({
          name: entry.name,
          world: entry.world ?? null,
          site: entry.site?.id ?? null,
          awake: entry.site ? entry.site.awake : true,
        }));
      },
      /**
       * Draw calls and triangles of one whole frame, all passes included (renderer.info alone
       * only shows the last post-processing pass). The object holds the last frame drawn, so
       * it can be read or printed at once; awaited, it resolves with the next frame's.
       */
      renderStats(): { calls: number; triangles: number } & PromiseLike<{ calls: number; triangles: number }> {
        const next = (): Promise<{ calls: number; triangles: number }> =>
          new Promise((resolve) => {
            game.lastDraw = -Infinity;
            const frames = game.renderedFrames;
            const read = (): void => {
              if (game.renderedFrames === frames) {
                requestAnimationFrame(read);
                return;
              }
              resolve({ calls: game.drawn.calls, triangles: game.drawn.triangles });
            };
            requestAnimationFrame(read);
          });
        const stats = { calls: game.drawn.calls, triangles: game.drawn.triangles };
        // Not enumerable: JSON.stringify and a console table show the two numbers alone.
        Object.defineProperty(stats, 'then', {
          value: (resolve: (value: { calls: number; triangles: number }) => unknown, reject?: (reason: unknown) => unknown) =>
            next().then(resolve, reject),
        });
        return stats as { calls: number; triangles: number } & PromiseLike<{ calls: number; triangles: number }>;
      },
      /**
       * Move the rover to a zone's spawn, or to explicit coordinates. A place on a world that is
       * not built yet has that world loaded first; the promise says whether the rover went.
       * It does not wait for the place itself: that is built round the rover, as on any arrival.
       */
      teleport(target: ZoneId | { x: number; z: number; heading?: number; surfaceY?: number }): Promise<boolean> {
        const spot = typeof target === 'string' ? zoneById(target).spawn : target;
        const world = worldAt(spot.x, spot.z).id;
        const go = (): boolean => {
          ctx.rover.teleport(spot.x, spot.z, spot.heading, 'surfaceY' in spot ? spot.surfaceY : undefined);
          return true;
        };
        if (ctx.worlds.loaded(world)) return Promise.resolve(go());
        return ctx.worlds.load(world).then((ok) => ok && go());
      },
      /** Load a world (`ctx.worlds.load`), and take one down again (`ctx.worlds.unload`) with what it left behind. */
      load: (id: WorldId): Promise<boolean> => ctx.worlds.load(id),
      unload(id: WorldId): { ok: boolean; before: Census; after: Census; left: string[]; systems: number } {
        const before = game.census();
        const ok = ctx.worlds.unload(id);
        const report = ok ? worlds.lastUnload : null;
        return { ok, before, after: game.census(), left: report?.left ?? [], systems: report?.systems ?? 0 };
      },
      census: (): Census => game.census(),
      /** false keeps every built place awake (to measure what sleep saves); true lets the far ones sleep again. */
      sleep(on: boolean): void {
        worlds.sleep = on;
      },
      /** Force driving axes, e.g. drive({ throttle: 1 }), or drive({ hop: true }) to hold the hop control down (a weightless rover rises on it); drive(null) hands control back. */
      drive(override: Partial<ControlState> | null): void {
        ctx.input.setOverride(override);
      },
      /** Pin the orbit camera: degrees, degrees, metres. Call with no arguments to release. */
      cam(yaw?: number, pitch?: number, distance?: number): void {
        if (yaw === undefined || pitch === undefined || distance === undefined) ctx.cameraRig.setDebugView(null);
        else ctx.cameraRig.setDebugView({ yaw, pitch, distance });
      },
      /** Free camera: look from `position` at `target`. Call with no arguments to release. */
      look(position?: Vec3Like, target?: Vec3Like): void {
        if (!position || !target) ctx.cameraRig.setFreeView(null);
        else ctx.cameraRig.setFreeView({ position, target });
      },
      /**
       * Photo mode (ui/photo.ts). `open()` says whether it opened (false over a dialog, during a
       * cinematic or a quick trip, before the start); `capture()` renders the frame and encodes
       * it as a save would, without downloading it: its size in pixels and in bytes.
       */
      photo: {
        open: (): boolean => ctx.photo?.open() ?? false,
        close: (): void => ctx.photo?.close(),
        capture: (): Promise<PhotoShot> => ctx.photo?.capture() ?? Promise.reject(new Error('Photo mode is not built')),
      },
      /** DEBUG ONLY: `passport.grant(id | 'all')` stamps a world (or every world); `passport.reset()` empties it. */
      passport: passportDebug,
      /** DEBUG ONLY: the reader's checklist (core/checklist): `checklist.mark(key)`, `.forget(key)`, `.reset()`, `.state()`. */
      checklist: checklistDebug,
      /**
       * The edge of the world as the game holds it (core/edge): the one live object, for a test
       * that reads it on every step. Read it, never write it. `state().edge` is a copy.
       */
      get edge(): Readonly<EdgeState> {
        return edge;
      },
      /**
       * Step the paused game by hand, for a test that must see every step: `n` fixed steps
       * (1 … 600, default 1), then one update as long as those steps and one draw, all in the
       * loop's next frame and by the code a running frame runs. Resolves when that frame has
       * been drawn, with the counts `state()` shows as `steps` and `frames`.
       *
       * Rejected unless the game is paused (`ctx.events.emit('pause', { paused: true })`: a
       * running game steps itself), while another step is still waiting for its frame, and if
       * the game is resumed before that frame comes.
       *
       * To everything that asks, the game is still paused (`ctx.state.paused`): the input passes
       * nothing but what `drive` pins, the stream builds at the allowance of a curtain. A stepped
       * frame has nothing of a step left over, so the bodies are drawn where they stood before
       * the last step, as a running frame draws them then: `rover.position` trails the body by
       * one step, by exactly that step's velocity.
       */
      step(n = 1): Promise<{ steps: number; frames: number }> {
        if (!game.running) return Promise.reject(new Error('step: the game has not started its loop'));
        if (!ctx.state.paused) return Promise.reject(new Error('step: the game is not paused'));
        if (game.stepping) return Promise.reject(new Error('step: another step is waiting for its frame'));
        const count = Math.min(Math.max(Math.floor(n) || 1, 1), 600);
        return new Promise((resolve, reject) => {
          game.stepping = {
            count,
            done: (ran) => {
              if (ran) resolve({ steps: game.fixedSteps, frames: game.renderedFrames });
              else reject(new Error('step: the game was resumed before the step ran'));
            },
          };
        });
      },
      state(): Record<string, unknown> {
        const rover = ctx.rover;
        const camera = ctx.camera;
        const round = (n: number): number => Math.round(n * 100) / 100;
        const sites: Record<string, unknown> = {};
        for (const id of WORLD_IDS) {
          const list = worlds.describe(id);
          if (list.length > 0) sites[id] = list;
        }
        return {
          ready: game.ready,
          started: ctx.state.started,
          paused: ctx.state.paused,
          failures: game.failures,
          fps: Math.round(game.fps),
          /** Fixed steps run, and frames the loop has run to their end (each one drawn, unless the page view hid the canvas), since the page was opened. */
          steps: game.fixedSteps,
          frames: game.renderedFrames,
          quality: ctx.quality.settings.tier,
          /** The visit came by the college link (core/college). */
          college: isCollegeVisit(ctx.params),
          zone: ctx.state.zone,
          world: ctx.worlds.current.id,
          shown: ctx.worlds.shown,
          travelling: ctx.worlds.travelling,
          loading: ctx.worlds.loading,
          /** Every world and where its code stands; the declared places of those that are built. */
          worlds: Object.fromEntries(WORLD_IDS.map((id) => [id, ctx.worlds.state(id)])),
          sites,
          stream: ctx.stream.stats(),
          cinematic: ctx.state.cinematic,
          transit: ctx.state.transit,
          /** Photo mode is on (ui/photo.ts): paused, the HUD away, the camera a free orbit. */
          photo: ctx.state.photo,
          /** A place is showing the engine's own workings (Ceres's workshop: wireframe, collider lines): the frames are not judged meanwhile. */
          inspecting: ctx.state.inspecting,
          scripted: ctx.cameraRig?.scripted === true,
          /** The view of the rover the visitor has chosen (core/camera/seat.ts), and whether the last frame was drawn from the seat (false wherever the seat stands down). */
          view: ctx.cameraRig?.view ?? 'chase',
          seated: ctx.cameraRig?.seated === true,
          /** The chase view turns round something other than the rover (`CameraApi.setSubject`): a ship while the visitor has its helm, the lander's stack while a section is set down. */
          subject: ctx.cameraRig?.subject != null,
          /**
           * The ships and the trip in hand (world/flight; the name is kept, the checks are cut
           * to it): whose pad a ship stands on for the rover and which ship that is, lander
           * sections stacked, whether the rover is aboard one and which, the leg of a ship's
           * trip, how the trip is made ('ship' or 'rover'), whether the visitor has the helm,
           * whether the ship is held in open space.
           */
          rocket: ctx.flight
            ? {
                at: ctx.flight.at,
                ship: ctx.flight.ship,
                stages: ctx.flight.stages,
                built: ctx.flight.built,
                aboard: ctx.flight.aboard,
                busy: ctx.flight.busy,
                choosing: ctx.flight.choosing,
                phase: ctx.flight.phase,
                way: ctx.flight.way,
                helm: ctx.flight.helm,
                holding: ctx.flight.holding,
              }
            : null,
          breakables: { broken: ctx.breakables.broken, total: ctx.breakables.total },
          /** The moon's bug hunt (world/zones/bughunt): the bugs filed, by id in the board's order, and how many there are. */
          bugs: bugSummary(),
          /** Stamps held (world ids, display order), whether every world's is, and whether the finale has been shown. */
          passport: passportState(),
          /** The reader's checklist of the college link (core/checklist): seen, total, groups waiting as placeholders, by group. Right whether Ceres is loaded or not. */
          checklist: checklistState(),
          /** Mercury's memory trail and the notes on Saturn's rings, from what each keeps between visits: right whether its world is loaded or not. */
          trail: trailProgress(ctx.content),
          notes: notesProgress(ctx.content),
          /** Jupiter's storm radio: stations tuned in, of how many, from what it keeps between visits (loaded or not). */
          radio: radioProgress(ctx.content),
          focused: ctx.interactions.focused?.id ?? null,
          interactables: ctx.interactions.all.length,
          /** The creature that travels with the rover (world/companion.ts): drawn or not, what it is doing, where; null if it was not built. */
          companion: (game.entries.find((entry) => entry.name === 'companion')?.system as Companion | undefined)?.describe() ?? null,
          rover: rover
            ? {
                position: [round(rover.position.x), round(rover.position.y), round(rover.position.z)],
                heading: round(rover.heading),
                speed: round(rover.speed),
                grounded: rover.grounded,
                boost: round(rover.boostEnergy),
                swimming: rover.swimming,
                stowed: rover.stowed === true,
                /** Adrift with no gravity and no wheels (`RoverApi.setWeightless`): inside the black hole's tesseract. */
                weightless: rover.weightless === true,
              }
            : null,
          /**
           * The edge of the world on show (core/edge, src/contract/edge.ts), not rounded: whether
           * it ends in its own curve, how much of the bend is the rover's dome, metres the rover
           * is past the radius (null where that says nothing), times it has been carried round,
           * and the vector of the last carry ([0, 0] before the first), and how far the world's
           * own curve is laid flat (0 … 1: the workshop's lever, `claimFlat`). As of the edge
           * system's last turn; `wraps` and `shift` as of the last fixed step.
           */
          edge: {
            active: edge.active,
            weight: edge.weight,
            flat: edge.flat,
            past: Number.isFinite(edge.past) ? edge.past : null,
            wraps: edge.wraps,
            shift: [edge.shiftX, edge.shiftZ],
          },
          /** The camera as the last frame was drawn through it, not rounded: position, quaternion (x, y, z, w), vertical field of view in degrees. */
          camera: {
            position: [camera.position.x, camera.position.y, camera.position.z],
            quaternion: [camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w],
            fov: camera.fov,
          },
          activity: ctx.activities.current
            ? {
                id: ctx.activities.current.def.id,
                phase: ctx.activities.current.phase,
                time: round(ctx.activities.current.time),
                score: ctx.activities.current.score,
                status: ctx.activities.current.status,
              }
            : null,
          records: Object.fromEntries(ctx.activities.defs.map((def) => [def.id, ctx.activities.record(def.id).best])),
          zones: ALL_ZONES.map((z) => z.id),
        };
      },
    };
    (window as unknown as { __zemanister: typeof api }).__zemanister = api;
  }
}
