/**
 * Bodies of water: the drawn surface, splashes and ripples, and buoyancy for loose props.
 *
 * A place fills its basin with `add`; from then on `levelAt` answers for it, anything loose
 * that falls in floats, and `splash` throws rings and droplets. The rover's own floating and
 * paddling lives in the vehicle module, which reads `levelAt` and the swell from here.
 */
import type { GameContext, WaterBodyDef, WaterSystem } from '../types';
import { createFloaters } from './water/floaters';
import { createSpray } from './water/spray';
import { createWaterSurface, swellShare, type WaterSurface } from './water/surface';
import { swellAt, swellClock } from './water/swell';

export { swellAt };

/**
 * Quiet extras for things that move through the water (the rover's wake and spray). The ripple
 * is also on the WaterApi; the droplet is for this module's neighbours only.
 */
export interface WaterFx {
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

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export function createWater(ctx: GameContext): WaterSystem {
  const bodies: WaterBodyDef[] = [];
  const surfaces = new Map<WaterBodyDef, WaterSurface>();
  const spray = createSpray(ctx);

  function levelAt(x: number, z: number): number {
    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i];
      const dx = x - body.x;
      const dz = z - body.z;
      if (dx * dx + dz * dz <= body.radius * body.radius) return body.level;
    }
    return -Infinity;
  }

  /**
   * The swell as it is drawn at (x, z), which is what a buoy has to ride: the open-water swell
   * (the exported `swellAt`), dying away over the shallows, and nothing at all on dry land.
   */
  function drawnSwell(x: number, z: number): number {
    const level = levelAt(x, z);
    if (level === -Infinity) return 0;
    const share = ctx.terrain ? swellShare(level - ctx.terrain.heightAt(x, z)) : 1;
    return share > 0 ? swellAt(x, z) * share : 0;
  }

  function ripple(x: number, level: number, z: number, radius: number, strength: number): void {
    spray.ring(x, level, z, radius * 0.35, radius, 1.1 + radius * 0.25, strength);
  }

  function splash(x: number, z: number, strength: number): void {
    const level = levelAt(x, z);
    const s = clamp01(strength);
    if (level === -Infinity || s <= 0) return;

    spray.ring(x, level, z, 0.25, 1.4 + s * 4.2, 0.9 + s * 1.1, 0.5 + 0.4 * s);
    spray.ring(x, level, z, 0.2, 0.9 + s * 2.6, 1.1 + s * 1.3, 0.4 + 0.3 * s, 0.16);
    if (s > 0.45) spray.ring(x, level, z, 0.2, 2 + s * 6, 1.6 + s * 1.2, 0.36, 0.3);

    const count = Math.round((5 + 30 * s) * ctx.quality.settings.detail * (ctx.reducedMotion ? 0.4 : 1));
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const c = Math.cos(angle);
      const k = Math.sin(angle);
      const out = (0.6 + Math.random() * 2.2) * (0.5 + s);
      const up = (2 + Math.random() * 3.6) * (0.45 + 0.75 * s);
      const start = 0.2 + Math.random() * 0.5;
      spray.drop(x + c * start, level + 0.05, z + k * start, c * out, up, k * out, 0.045 + Math.random() * 0.06 + 0.03 * s, 1.8, level);
    }
    ctx.events.emit('water:splash', { x, z, strength: s });
  }

  const floaters = createFloaters(ctx, { levelAt, splash, ripple });

  const system: WaterSystem = {
    get bodies() {
      return bodies;
    },
    add(def) {
      const surface = createWaterSurface(ctx, def);
      ctx.scene.add(surface.mesh);
      bodies.push(def);
      surfaces.set(def, surface);
      return {
        remove() {
          const index = bodies.indexOf(def);
          if (index >= 0) bodies.splice(index, 1);
          surfaces.get(def)?.dispose();
          surfaces.delete(def);
        },
      };
    },
    levelAt,
    swellAt: drawnSwell,
    splash,
    ripple(x, z, radius, strength) {
      const level = levelAt(x, z);
      if (level !== -Infinity) ripple(x, level, z, radius, strength);
    },
    fixedUpdate() {
      if (bodies.length > 0) floaters.fixedUpdate();
    },
    update(dt, elapsed) {
      // With reduced motion the surface holds still; ripples from things that move still spread.
      if (!ctx.reducedMotion) swellClock.time = elapsed;
      for (const surface of surfaces.values()) surface.setTime(swellClock.time);
      spray.update(dt, elapsed);
    },
    dispose() {
      for (const surface of surfaces.values()) surface.dispose();
      surfaces.clear();
      bodies.length = 0;
      floaters.dispose();
      spray.dispose();
      extras.delete(system);
    },
  };

  extras.set(system, {
    ripple(x, z, radius, strength) {
      const level = levelAt(x, z);
      if (level !== -Infinity) ripple(x, level, z, radius, strength);
    },
    droplet: spray.drop,
  });
  return system;
}
