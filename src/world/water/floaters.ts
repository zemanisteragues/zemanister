/**
 * Buoyancy for loose things: any awake dynamic body that is in a body of water is pushed up
 * towards a float line and slowed by the water, so balls and crates bob at the surface. One made
 * with `buoyant: false` is only slowed, and settles on the bed; so is everything in a body
 * that is not swimmable (lava), where nothing floats.
 *
 * Only bodies the physics engine has awake are visited, so resting props cost nothing, and a
 * floating body that has settled falls asleep where it floats like anything else at rest.
 *
 * The surface a thing floats on is the body's still level and whatever lifts it just now (a
 * wave: `WaterApi.lift`), so what is afloat rides a wave up and over. A thing asleep on the
 * bed or the beach is not woken by the water rising over it: whoever lifts the water wakes
 * what it wants carried.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../../config';
import type { GameContext } from '../../types';
import { poolSurface, type Pool } from './pool';

/** Share of a floating body that sits under water. */
const DRAUGHT = 0.6;
/** Water drag, 1/s, on a fully submerged body: along the surface, vertically and on its spin. */
const DRAG = 1.6;
const DRAG_VERTICAL = 4.2;
const DRAG_SPIN = 2.4;
/** Vertical speed (m/s) at the surface above which a body makes a splash, and the speed of a full one. */
const SPLASH_FROM = 1.6;
const SPLASH_FULL = 9;
/** Metres a floating body travels between two ripples of its wake. */
const WAKE_STEP = 0.9;
/** Size assumed for shapes without a simple measure (hulls, meshes). */
const FALLBACK_HALF = 0.4;
/** Remembered bodies before the table is cleared (handles of removed bodies are never reused). */
const TABLE_LIMIT = 256;
/** Splashes kept back per step until the engine has finished handing out bodies. */
const SPLASH_QUEUE = 8;
/** From the rover's centre down to the underside of its hull, roughly: below that it is in. */
const ROVER_HALF = 0.3;

interface Floater {
  /** Half the body's height in the water, roughly: its colliders' mean half extent. */
  half: number;
  wet: boolean;
  wakeX: number;
  wakeZ: number;
}

export interface FloaterHooks {
  /** The body of water over (x, z), swimmable or not. */
  poolAt(x: number, z: number): Pool | null;
  splash(x: number, z: number, strength: number): void;
  /** A quiet ripple on the surface of `pool`. */
  ripple(pool: Pool, x: number, z: number, radius: number, strength: number): void;
}

export interface Floaters {
  fixedUpdate(): void;
  dispose(): void;
}

export function createFloaters(ctx: GameContext, hooks: FloaterHooks): Floaters {
  const { world, rapier } = ctx.physics;
  const { ShapeType } = rapier;
  const table = new Map<number, Floater>();
  const com = { x: 0, y: 0, z: 0 };
  const vel = { x: 0, y: 0, z: 0 };
  const spin = { x: 0, y: 0, z: 0 };
  const extents = { x: 0, y: 0, z: 0 };
  /** x, z, strength for each splash of this step. */
  const pending = new Float32Array(SPLASH_QUEUE * 3);
  let pendingCount = 0;
  /** The rover is down in a body it cannot swim in. */
  let roverIn = false;

  function queueSplash(x: number, z: number, strength: number): void {
    if (pendingCount >= SPLASH_QUEUE) return;
    pending[pendingCount * 3] = x;
    pending[pendingCount * 3 + 1] = z;
    pending[pendingCount * 3 + 2] = strength;
    pendingCount++;
  }

  /**
   * The rover floats, paddles and splashes by itself in water it can swim in. In a body it
   * cannot (lava) it feels nothing from here: what happens to it is the rule of whoever added
   * the body. Its plunge still splashes, once, so that rule (and the sound) hears of it.
   */
  function visitRover(body: RAPIER.RigidBody): void {
    const centre = body.worldCom(com);
    const pool = hooks.poolAt(centre.x, centre.z);
    const inside = pool !== null && !pool.swimmable && centre.y - ROVER_HALF < poolSurface(pool, centre.x, centre.z);
    if (inside && !roverIn) {
      const v = body.linvel(vel);
      queueSplash(centre.x, centre.z, Math.min(1, 0.3 + Math.hypot(v.x, v.y, v.z) / SPLASH_FULL));
    }
    roverIn = inside;
  }

  function measure(body: RAPIER.RigidBody): number {
    let half = 0;
    for (let i = 0; i < body.numColliders(); i++) {
      const collider = body.collider(i);
      if (collider.isSensor()) continue;
      let size = FALLBACK_HALF;
      switch (collider.shapeType()) {
        case ShapeType.Ball:
          size = collider.radius();
          break;
        case ShapeType.Cuboid:
        case ShapeType.RoundCuboid: {
          const h = collider.halfExtents(extents);
          if (h) size = (h.x + h.y + h.z) / 3;
          break;
        }
        case ShapeType.Capsule:
        case ShapeType.Cylinder:
        case ShapeType.RoundCylinder:
        case ShapeType.Cone:
        case ShapeType.RoundCone:
          size = (collider.radius() * 2 + collider.halfHeight()) / 3;
          break;
      }
      half = Math.max(half, size);
    }
    return half > 0 ? half : FALLBACK_HALF;
  }

  const visit = (body: RAPIER.RigidBody): void => {
    if (!body.isDynamic()) return;
    if (body === ctx.rover?.body) {
      visitRover(body);
      return;
    }
    const centre = body.worldCom(com);
    const pool = hooks.poolAt(centre.x, centre.z);
    const handle = body.handle;
    let floater = table.get(handle);
    if (!pool) {
      if (floater) floater.wet = false;
      return;
    }
    // The surface as it stands here: lifted, where a wave lifts it.
    const level = poolSurface(pool, centre.x, centre.z);
    // `buoyant: false` (see DynamicOptions; the physics leaves it on the body): no lift, so it
    // goes to the bottom, but through water, with a splash and slowly, like anything else.
    const buoyant = pool.swimmable && (body.userData as { buoyant?: boolean } | undefined)?.buoyant !== false;
    if (!floater) {
      if (table.size >= TABLE_LIMIT) table.clear();
      floater = { half: measure(body), wet: false, wakeX: centre.x, wakeZ: centre.z };
      table.set(handle, floater);
    }
    const half = floater.half;
    const sunk = Math.min(1, (level - (centre.y - half)) / (2 * half));
    if (sunk <= 0) {
      floater.wet = false;
      return;
    }

    const dt = CONFIG.physics.fixedDt;
    const v = body.linvel(vel);
    if (!floater.wet) {
      floater.wet = true;
      floater.wakeX = centre.x;
      floater.wakeZ = centre.z;
      if (v.y < -SPLASH_FROM) {
        // A pylon makes less of a splash than a crate.
        const weight = Math.min(1, Math.max(0.3, half * 1.7));
        queueSplash(centre.x, centre.z, Math.min(1, (-v.y / SPLASH_FULL) * weight));
      }
    }

    // Lift in proportion to how much is under water, level with its world's gravity at the float line.
    const along = Math.max(0, 1 - DRAG * sunk * dt);
    v.x *= along;
    v.z *= along;
    const lift = buoyant ? (pool.gravity * sunk * dt) / DRAUGHT : 0;
    v.y = (v.y + lift) * Math.max(0, 1 - DRAG_VERTICAL * sunk * dt);
    body.setLinvel(v, false);
    const w = body.angvel(spin);
    const turn = Math.max(0, 1 - DRAG_SPIN * sunk * dt);
    w.x *= turn;
    w.y *= turn;
    w.z *= turn;
    body.setAngvel(w, false);

    // A wake is drawn on the surface, so only by something that breaks it.
    if (centre.y + half < level) return;
    const dx = centre.x - floater.wakeX;
    const dz = centre.z - floater.wakeZ;
    if (dx * dx + dz * dz > WAKE_STEP * WAKE_STEP) {
      floater.wakeX = centre.x;
      floater.wakeZ = centre.z;
      hooks.ripple(pool, centre.x, centre.z, half * 1.4 + 0.5, 0.3);
    }
  };

  return {
    fixedUpdate() {
      world.forEachActiveRigidBody(visit);
      // A splash is announced to the whole game; whoever hears it may add or remove bodies, which
      // must not happen while the engine is still walking its list of them.
      for (let i = 0; i < pendingCount; i++) hooks.splash(pending[i * 3], pending[i * 3 + 1], pending[i * 3 + 2]);
      pendingCount = 0;
    },
    dispose() {
      table.clear();
    },
  };
}
