/**
 * Bodies of water, on every world: the drawn surface, splashes and ripples, and buoyancy for
 * loose props.
 *
 * Whoever owns a hollow fills it with `add` and empties it with the handle's `remove`: the
 * place that owns a basin, or a world's pack for its sea or its lake of lava. From then on
 * `bodyAt` and `levelAt` answer for it, anything loose that falls in floats (or, in a body
 * that is not `swimmable`, only sinks), and `splash` throws rings and droplets in its colour.
 * The rover's own floating and paddling lives in the vehicle module, which reads `levelAt`,
 * the swell and the lift from here.
 *
 * A body may be LIFTED for a while (`lift`: a wave). Its sheet is not redrawn (whoever lifts
 * the water draws what rises); everything else here follows the lifted surface: `swellAt`,
 * what floats, and where rings and droplets are thrown. `levelAt` stays the still level.
 *
 * A body belongs to the world it lies on: its sheet hangs under that world's group, so it is
 * drawn only while that world is shown, and only then is it given the time.
 */
import { CONFIG } from '../config';
import type { GameContext, WaterBodyDef, WaterSystem } from '../types';
import { createFloaters } from './water/floaters';
import { waterShade } from './water/look';
import { poolCovers, poolLift, poolSurface, type Pool } from './water/pool';
import { makeRippleMap } from './water/ripples';
import { createSpray } from './water/spray';
import { createWaterSurface, rimShare, swellShare } from './water/surface';
import { swellClock, swellHeight } from './water/swell';

/**
 * Quiet extras for things that move through the water (the rover's wake and spray). The ripple
 * is also on the WaterApi; the droplet is for this module's neighbours only.
 */
export interface WaterFx {
  /** One shared short-wave field, created when the first sheet needs it. */
  readonly ripples: ReturnType<typeof makeRippleMap>;
  /** One ripple ring on the surface under (x, z), without the sound a `splash` makes. No-op away from water. */
  ripple(x: number, z: number, radius: number, strength: number): void;
  /** One droplet thrown from (x, y, z); it is gone after `life` seconds or when it falls to `floor`. */
  droplet(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    floor: number,
  ): void;
}

const extras = new WeakMap<object, WaterFx>();

/** The extras of `ctx.water`, or null if the water system did not come up. */
export function waterFx(water: WaterSystem | undefined): WaterFx | null {
  return (water && extras.get(water)) ?? null;
}

const builds = new WeakMap<object, Promise<void>>();

/**
 * Resolves when the sheet of a body is built and hangs in the scene: pass what `ctx.water.add`
 * returned. Once the visit has started a sheet is baked over a few frames, in the background's
 * share of each (a lake in one or two, a sea in about a tenth of a second); the body answers
 * `levelAt` and floats things from the moment it is added either way. A pack awaits this
 * before it reports itself built, so that its water is there when the curtain lifts.
 */
export function waterReady(handle: { remove(): void }): Promise<void> {
  return builds.get(handle) ?? Promise.resolve();
}

/** The bodies of the water system that is up, for the swell the rover imports. */
let live: readonly Pool[] = [];

/** The swell of `pool` over open water at (x, z): at its own height and pace, settling flat towards the rim of a sea with a skirt. */
function openSwell(pool: Pool, x: number, z: number): number {
  const height = swellHeight(x, z, swellClock.time * pool.shade.pace) * pool.shade.swell;
  return pool.def.horizon === undefined ? height : height * rimShare(pool.def, Math.hypot(x - pool.x, z - pool.z));
}

/**
 * Height of the open-water swell above the still level at (x, z), right now: the swell of the
 * body that lies there, and the plain swell anywhere else. It does not die away over the
 * shallows: `ctx.water.swellAt` is the swell as it is drawn. Without what lifts the body:
 * that is `liftAt`.
 */
export function swellAt(x: number, z: number): number {
  for (let i = 0; i < live.length; i++) {
    if (poolCovers(live[i], x, z)) return openSwell(live[i], x, z);
  }
  return swellHeight(x, z, swellClock.time);
}

/**
 * Metres the body that lies over (x, z) is lifted above its still level right now (a wave:
 * `WaterApi.lift`); 0 where nothing is lifted and on dry land. For the rover, which floats on
 * the still level plus this. `ctx.water.liftAt` is the same number.
 */
export function liftAt(x: number, z: number): number {
  for (let i = 0; i < live.length; i++) {
    if (poolCovers(live[i], x, z)) return poolLift(live[i], x, z);
  }
  return 0;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** What the lives of droplets are tuned to: the home world's gravity, m/s², positive. */
const HOME_GRAVITY = Math.abs(CONFIG.physics.gravity);

/**
 * How much longer a droplet lives on the world of `pool`: under a weaker gravity it flies a
 * longer arc, and would otherwise fade out in mid-air before it came down.
 */
const arc = (pool: Pool): number => Math.max(1, HOME_GRAVITY / pool.gravity);

export function createWater(ctx: GameContext): WaterSystem {
  const pools: Pool[] = [];
  let rippleMap: ReturnType<typeof makeRippleMap> | null = null;
  const ripples = () => rippleMap ??= makeRippleMap();
  /** The same bodies as `pools`, as they were given: what `bodies` hands out. */
  const defs: WaterBodyDef[] = [];
  const spray = createSpray(ctx);
  /** The body spray was last thrown from: what drips off the rover on the bank is still that water. */
  let lastPool: Pool | null = null;
  live = pools;

  /** The body over (x, z), swimmable or not. */
  function poolAt(x: number, z: number): Pool | null {
    for (let i = 0; i < pools.length; i++) {
      if (poolCovers(pools[i], x, z)) return pools[i];
    }
    return null;
  }

  /**
   * Water is what can be swum in: a body that is not swimmable (lava) has no level here, so
   * the rover, which floats wherever this is above its hull, does not float there. `bodyAt`
   * answers for every body.
   */
  function levelAt(x: number, z: number): number {
    for (let i = 0; i < pools.length; i++) {
      const pool = pools[i];
      if (pool.swimmable && poolCovers(pool, x, z)) return pool.level;
    }
    return -Infinity;
  }

  function bodyAt(x: number, z: number): WaterBodyDef | null {
    for (let i = 0; i < pools.length; i++) {
      if (poolCovers(pools[i], x, z)) return pools[i].def;
    }
    return null;
  }

  /**
   * The swell as it is drawn at (x, z), which is what a buoy has to ride: the body's swell,
   * dying away over the shallows (and towards the rim of a sea that runs to the horizon), and
   * nothing at all on dry land. On top of it, all of what lifts the body (a wave), which the
   * shallows do not calm.
   */
  function drawnSwell(x: number, z: number): number {
    const pool = poolAt(x, z);
    if (!pool) return 0;
    const share = ctx.terrain ? swellShare(pool.level - ctx.terrain.heightAt(x, z)) : 1;
    return (share > 0 ? openSwell(pool, x, z) * share : 0) + poolLift(pool, x, z);
  }

  /**
   * Rings and droplets are drawn at the scene's root, whichever world is on show: only a body
   * of that world may throw any. Something that falls into the lake while the rover is on
   * another world still floats and is still announced; it is only not drawn.
   */
  const onShow = (pool: Pool): boolean => pool.world === ctx.worlds.shown;

  function ripple(pool: Pool, x: number, z: number, radius: number, strength: number): void {
    if (!onShow(pool)) return;
    lastPool = pool;
    // On the surface as it stands: a ring thrown where a wave has lifted the water lies on the wave.
    spray.ring(x, poolSurface(pool, x, z), z, radius * 0.35, radius, 1.1 + radius * 0.25, strength, 0, pool.shade.spray);
  }

  function splash(x: number, z: number, strength: number): void {
    const pool = poolAt(x, z);
    const s = clamp01(strength);
    if (!pool || s <= 0) return;
    if (onShow(pool)) throwSpray(pool, x, z, s);
    ctx.events.emit('water:splash', { x, z, strength: s });
  }

  /** What a splash of strength `s` looks like: two or three rings and a burst of droplets, thrown at the surface as it stands (lifted, where a wave lifts it). */
  function throwSpray(pool: Pool, x: number, z: number, s: number): void {
    lastPool = pool;
    const level = poolSurface(pool, x, z);
    const tint = pool.shade.spray;

    spray.ring(x, level, z, 0.25, 1.4 + s * 4.2, 0.9 + s * 1.1, 0.5 + 0.4 * s, 0, tint);
    spray.ring(x, level, z, 0.2, 0.9 + s * 2.6, 1.1 + s * 1.3, 0.4 + 0.3 * s, 0.16, tint);
    if (s > 0.45) spray.ring(x, level, z, 0.2, 2 + s * 6, 1.6 + s * 1.2, 0.36, 0.3, tint);

    const count = Math.round((5 + 30 * s) * ctx.quality.settings.detail * (ctx.reducedMotion ? 0.4 : 1));
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const c = Math.cos(angle);
      const k = Math.sin(angle);
      const out = (0.6 + Math.random() * 2.2) * (0.5 + s);
      const up = (2 + Math.random() * 3.6) * (0.45 + 0.75 * s);
      const start = 0.2 + Math.random() * 0.5;
      spray.drop(
        x + c * start,
        level + 0.05,
        z + k * start,
        c * out,
        up,
        k * out,
        0.045 + Math.random() * 0.06 + 0.03 * s,
        1.8 * arc(pool),
        level,
        tint,
        pool.gravity,
      );
    }
  }

  const floaters = createFloaters(ctx, { poolAt, splash, ripple });

  function quietRipple(x: number, z: number, radius: number, strength: number): void {
    const pool = poolAt(x, z);
    if (pool) ripple(pool, x, z, radius, strength);
  }

  const system: WaterSystem = {
    get bodies() {
      return defs;
    },
    add(def) {
      const world = ctx.worlds.at(def.x, def.z);
      const inner = def.innerRadius ?? 0;
      const shade = waterShade(def, world);
      const pool: Pool = {
        def,
        world: world.id,
        x: def.x,
        z: def.z,
        level: def.level,
        radiusSq: def.radius * def.radius,
        innerSq: inner * inner,
        swimmable: def.swimmable !== false,
        gravity: Math.abs(world.gravity),
        shade,
        // Under its world's group: drawn only while that world is shown.
        surface: createWaterSurface(ctx, def, shade, ctx.worlds.root(world.id), def.look?.glow ? null : ripples()),
        lift: null,
      };
      pool.surface.setTime(swellClock.time);
      pools.push(pool);
      defs.push(def);
      const handle = {
        remove(): void {
          const index = pools.indexOf(pool);
          if (index < 0) return;
          pools.splice(index, 1);
          defs.splice(index, 1);
          if (lastPool === pool) lastPool = null;
          // What lifted it goes with it: whoever set it has nothing left to clear.
          pool.lift = null;
          pool.surface.dispose();
        },
      };
      builds.set(handle, pool.surface.ready);
      return handle;
    },
    levelAt,
    bodyAt,
    swellAt: drawnSwell,
    lift(id, lift) {
      for (let i = 0; i < pools.length; i++) {
        if (pools[i].def.id === id) pools[i].lift = lift;
      }
    },
    liftAt(x, z) {
      const pool = poolAt(x, z);
      return pool ? poolLift(pool, x, z) : 0;
    },
    splash,
    ripple: quietRipple,
    fixedUpdate() {
      if (pools.length > 0) floaters.fixedUpdate();
    },
    update(dt, elapsed) {
      // With reduced motion the surface holds still; ripples from things that move still spread.
      if (!ctx.reducedMotion) swellClock.time = elapsed;
      // Only what is drawn is given the time.
      const shown = ctx.worlds.shown;
      for (let i = 0; i < pools.length; i++) {
        if (pools[i].world === shown) pools[i].surface.setTime(swellClock.time);
      }
      spray.update(dt, elapsed);
    },
    dispose() {
      for (const pool of pools) {
        pool.lift = null;
        pool.surface.dispose();
      }
      pools.length = 0;
      defs.length = 0;
      lastPool = null;
      if (live === pools) live = [];
      floaters.dispose();
      spray.dispose();
      rippleMap?.dispose();
      rippleMap = null;
      extras.delete(system);
    },
  };

  extras.set(system, {
    get ripples() { return ripples(); },
    ripple: quietRipple,
    droplet(x, y, z, vx, vy, vz, size, life, floor) {
      // In the colour of the water it comes from, falling as things fall on that water's world.
      const pool = poolAt(x, z) ?? lastPool;
      if (pool) spray.drop(x, y, z, vx, vy, vz, size, life * arc(pool), floor, pool.shade.spray, pool.gravity);
      else spray.drop(x, y, z, vx, vy, vz, size, life, floor);
    },
  });
  return system;
}
