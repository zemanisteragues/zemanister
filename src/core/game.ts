import * as THREE from 'three';
import { ALL_ZONES, CONFIG, zoneById } from '../config';
import { CONTENT } from '../content';
import { createActivities, type ActivitiesSystem } from './activities';
import { createBreakables, type BreakablesSystem } from './breakables';
import { EventBus } from './events';
import { createFarCull } from './farcull';
import { Interactions } from './interactions';
import { Physics } from './physics';
import { Quality } from './quality';
import { createWorlds } from './worlds';
import type {
  ControlState,
  GameContext,
  GameEvents,
  RenderPipeline,
  System,
  SystemFactory,
  Vec3Like,
  WorldId,
  ZoneId,
} from '../types';

/** Context slots a system can be installed into. */
type Slot = 'input' | 'sky' | 'terrain' | 'water' | 'flight' | 'rover' | 'cameraRig' | 'audio';

interface InstallOptions {
  slot?: Slot;
  /**
   * The system belongs to one world (its places, its dressing). What it adds to the scene
   * while it is built is moved under that world's group (`ctx.worlds.root`), so it is only
   * drawn while that world is shown, and it is not updated while the rover is on another.
   */
  world?: WorldId;
}

interface Entry {
  name: string;
  system: System;
  world?: WorldId;
}

/** Resolve on the next paint, or shortly after if the tab is in the background. */
function nextPaint(): Promise<void> {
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

/** Frames per second below which the quality tier is lowered automatically. */
const SLOW_FPS = 27;
/**
 * The top tier is given up sooner. Its extras (pixel ratio 2, a 4096 shadow map) are the first
 * thing an integrated GPU cannot afford, and medium at 60 fps beats high at 40.
 */
const SLOW_FPS_HIGH_TIER = 45;
const SLOW_SECONDS_BEFORE_STEP_DOWN = 4;

export class Game {
  readonly failures: string[] = [];
  ready = false;
  fps = 60;

  private readonly entries: Entry[] = [];
  private pipeline: RenderPipeline | null = null;
  private totalSteps = 1;
  private doneSteps = 0;
  /** Names from ?skip=a,b: installs to leave out. */
  private skipped: ReadonlySet<string> = new Set();

  private running = false;
  private last = 0;
  private accumulator = 0;
  private elapsed = 0;
  private renderedFrames = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  private slowSeconds = 0;

  private constructor(
    readonly ctx: GameContext,
    private readonly physics: Physics,
    private readonly quality: Quality,
    private readonly interactions: Interactions,
    private readonly activities: ActivitiesSystem,
    private readonly breakables: BreakablesSystem,
  ) {}

  /** Creates the renderer, scene, camera and physics world. Throws if WebGL is unavailable. */
  static async create(canvas: HTMLCanvasElement, params: URLSearchParams): Promise<Game> {
    const events = new EventBus<GameEvents>();
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    const reducedMotion =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches || params.get('motion') === 'reduced';
    const debug = params.has('debug');
    const quality = new Quality(events, params, isTouch);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = quality.settings.shadows;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, CONFIG.camera.near, CONFIG.camera.far);
    camera.position.set(0, 12, 24);
    camera.lookAt(0, 0, 0);

    const physics = await Physics.create(scene, events);
    if (params.has('physdebug')) physics.enableDebugDraw();
    const interactions = new Interactions();
    const activities = createActivities(events);
    const worlds = createWorlds(scene, events);
    const breakables = createBreakables(scene, physics, events);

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
      activities,
      worlds,
      breakables,
      content: CONTENT,
      state: { started: false, paused: false, inputLocked: false, zone: null, cinematic: false },
      params,
      debug,
      isTouch,
      reducedMotion,
    } as unknown as GameContext;

    const game = new Game(ctx, physics, quality, interactions, activities, breakables);
    game.skipped = new Set((params.get('skip') ?? '').split(',').filter(Boolean));
    interactions.attach(ctx);
    breakables.attach(ctx);
    // First in the list, so a run's clock has ticked before the places read it in their own step.
    game.add('activities', activities);
    game.bind();
    game.resize();
    game.exposeDebugApi();
    return game;
  }

  /** Number of `install` calls that will follow — used for the loading progress. */
  setTotalSteps(count: number): void {
    this.totalSteps = Math.max(1, count);
  }

  /** Register a system that needs no loading step (e.g. the UI, created before the world). */
  add<T extends System>(name: string, system: T): T {
    this.entries.push({ name, system });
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
    await nextPaint();
    // Review aid: ?skip=zone:gym,mars:canyon leaves places out (never a slot: others lean on those).
    if (!slot && this.skipped.has(name)) {
      this.doneSteps++;
      return null;
    }
    const scene = this.ctx.scene;
    const before = world ? new Set(scene.children) : null;
    let system: T | null = null;
    try {
      system = await factory(this.ctx);
      if (slot) (this.ctx as unknown as Record<Slot, System>)[slot] = system;
      if (slot === 'terrain') {
        const terrain = this.ctx.terrain;
        this.physics.setGround((x, z) => terrain.heightAt(x, z));
      }
      this.entries.push({ name, system, world });
    } catch (err) {
      console.error(`[outpost] "${name}" failed to initialise`, err);
      this.failures.push(name);
    }
    if (world && before) {
      // Whatever it put straight into the scene now hangs under its world's group instead (an
      // identity transform, so nothing moves). Also after a failure: what was built stays tidy.
      const root = this.ctx.worlds.root(world);
      for (const child of [...scene.children]) {
        if (!before.has(child) && child !== root) root.add(child);
      }
    }
    this.doneSteps++;
    return system;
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
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  /* ----------------------------------------------------------------- loop */

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);

    const ctx = this.ctx;
    const dt = Math.min(Math.max((now - this.last) / 1000, 0), 0.1);
    this.last = now;

    if (!ctx.state.paused) {
      const fixed = CONFIG.physics.fixedDt;
      this.accumulator += dt;
      let steps = 0;
      // A system that belongs to one world rests while the rover is on another.
      const here = ctx.worlds.current.id;
      while (this.accumulator >= fixed && steps < CONFIG.physics.maxSubSteps) {
        for (const entry of this.entries) {
          if (entry.world === undefined || entry.world === here) entry.system.fixedUpdate?.(fixed);
        }
        this.physics.step(fixed);
        this.accumulator -= fixed;
        steps++;
      }
      if (this.accumulator >= fixed) this.accumulator = 0; // too slow to keep up: drop time, never spiral
      this.physics.sync(this.accumulator / fixed);

      this.elapsed += dt;
      const now = ctx.worlds.current.id;
      for (const entry of this.entries) {
        if (entry.world === undefined || entry.world === now) entry.system.update?.(dt, this.elapsed);
      }
    }

    // The UI hides the canvas while the page view is open; drawing the world behind it would
    // only burn battery. The first frames are drawn regardless: they compile the shaders, and
    // `ready` waits for them.
    if (!this.ready || ctx.canvas.style.visibility !== 'hidden') {
      if (this.pipeline) this.pipeline.render(dt);
      else ctx.renderer.render(ctx.scene, ctx.camera);
    }

    this.renderedFrames++;
    if (!this.ready && this.renderedFrames >= 3) {
      this.ready = true;
      ctx.events.emit('load:progress', { progress: 1, label: 'Ready' });
      ctx.events.emit('ready');
      if (ctx.params.has('autostart')) ctx.events.emit('start');
    }

    this.measure(dt);
  };

  private measure(dt: number): void {
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime < 1) return;
    this.fps = this.fpsFrames / this.fpsTime;
    this.fpsFrames = 0;
    this.fpsTime = 0;

    const ctx = this.ctx;
    if (this.quality.pinned || ctx.debug || !ctx.state.started || ctx.state.paused) {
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
      state.started = true;
    });
    events.on('pause', ({ paused }) => {
      state.paused = paused;
    });
    events.on('quality:change', ({ settings }) => {
      renderer.shadowMap.enabled = settings.shadows;
      this.resize();
    });

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      // Avoid a huge first step when the tab comes back, and do not hold the frames a hidden
      // tab was throttled to against the quality tier.
      this.last = performance.now();
      this.fpsFrames = 0;
      this.fpsTime = 0;
      this.slowSeconds = 0;
    });
    this.ctx.canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  }

  private resize(): void {
    const { renderer, camera, events, quality } = this.ctx;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const pixelRatio = quality.settings.pixelRatio;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    this.pipeline?.setSize(width, height, pixelRatio);
    events.emit('resize', { width, height });
  }

  /** `window.__outpost` — used by the screenshot/test script and handy in the console. */
  private exposeDebugApi(): void {
    const game = this;
    const ctx = this.ctx;
    const api = {
      get ready(): boolean {
        return game.ready;
      },
      ctx,
      failures: this.failures,
      /** Every installed system by the name it was installed under (e.g. 'zone:lake'). */
      get systems(): Record<string, System> {
        return Object.fromEntries(game.entries.map((entry) => [entry.name, entry.system]));
      },
      /**
       * Draw calls and triangles of one whole frame, all passes included (renderer.info alone
       * only shows the last post-processing pass). Resolves once a frame has been drawn.
       */
      renderStats(): Promise<{ calls: number; triangles: number }> {
        const info = ctx.renderer.info;
        info.autoReset = false;
        info.reset();
        return new Promise((resolve) => {
          const read = (): void => {
            if (info.render.calls === 0) {
              requestAnimationFrame(read);
              return;
            }
            const stats = { calls: info.render.calls, triangles: info.render.triangles };
            info.autoReset = true;
            resolve(stats);
          };
          requestAnimationFrame(read);
        });
      },
      /** Move the rover to a zone's spawn, or to explicit coordinates. */
      teleport(target: ZoneId | { x: number; z: number; heading?: number; surfaceY?: number }): void {
        if (typeof target === 'string') {
          const { spawn } = zoneById(target);
          ctx.rover.teleport(spawn.x, spawn.z, spawn.heading);
        } else {
          ctx.rover.teleport(target.x, target.z, target.heading, target.surfaceY);
        }
      },
      /** Force driving axes, e.g. drive({ throttle: 1 }); drive(null) hands control back. */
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
      state(): Record<string, unknown> {
        const rover = ctx.rover;
        const round = (n: number): number => Math.round(n * 100) / 100;
        return {
          ready: game.ready,
          started: ctx.state.started,
          paused: ctx.state.paused,
          failures: game.failures,
          fps: Math.round(game.fps),
          quality: ctx.quality.settings.tier,
          zone: ctx.state.zone,
          world: ctx.worlds.current.id,
          shown: ctx.worlds.shown,
          travelling: ctx.worlds.travelling,
          cinematic: ctx.state.cinematic,
          rocket: ctx.flight
            ? { at: ctx.flight.at, stages: ctx.flight.stages, built: ctx.flight.built, busy: ctx.flight.busy }
            : null,
          breakables: { broken: ctx.breakables.broken, total: ctx.breakables.total },
          focused: ctx.interactions.focused?.id ?? null,
          interactables: ctx.interactions.all.length,
          rover: rover
            ? {
                position: [round(rover.position.x), round(rover.position.y), round(rover.position.z)],
                heading: round(rover.heading),
                speed: round(rover.speed),
                grounded: rover.grounded,
                boost: round(rover.boostEnergy),
                swimming: rover.swimming,
                stowed: rover.stowed === true,
              }
            : null,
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
    (window as unknown as { __outpost: typeof api }).__outpost = api;
  }
}
