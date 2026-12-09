/**
 * Line-of-sight probe for the chase camera: how far can the camera sit from the rover before a
 * static structure gets in the way? (The terrain is not its business: the rig keeps clear of
 * that with height lookups, which is cheaper and lets it tilt over a hill instead of zooming in.)
 */
import type * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { GameContext } from '../../types';

/** Sideways spread of the two outer rays at the camera end, metres. */
const FAN = 0.55;
/** Posts, masts and railings thinner than this (half-width, metres) never block the view. */
const THIN = 0.4;

export interface OcclusionProbe {
  /** Free distance along the current line of sight alone (no look-ahead), from the last `clearance` call. */
  readonly direct: number;
  /**
   * Distance from `origin` towards `camera` that is free of static geometry, or Infinity when
   * nothing is in the way. `right` is the unit vector pointing to the camera's right; `lead`
   * is where the camera is about to be, so it can start moving before the view is blocked.
   */
  clearance(
    origin: THREE.Vector3,
    camera: THREE.Vector3,
    right: THREE.Vector3,
    lead: THREE.Vector3,
    exclude?: RAPIER.RigidBody,
  ): number;
  /**
   * Would a camera at `camera` see the rover whole? True when nothing static stands between
   * `low` (the rover at axle height: its wheels count too) and the camera, nor beside the line
   * of sight from `origin`. For trying out a place for the camera before it is moved there.
   */
  sees(
    low: THREE.Vector3,
    origin: THREE.Vector3,
    camera: THREE.Vector3,
    right: THREE.Vector3,
    exclude?: RAPIER.RigidBody,
  ): boolean;
  /**
   * Distance from `from` to the first static thing along the unit direction (dx, dy, dz), or
   * Infinity if there is none within `length`.
   */
  reach(
    from: THREE.Vector3,
    dx: number,
    dy: number,
    dz: number,
    length: number,
    exclude?: RAPIER.RigidBody,
  ): number;
}

export function createOcclusionProbe(ctx: GameContext): OcclusionProbe {
  const { world, rapier } = ctx.physics;
  const { ShapeType, QueryFilterFlags } = rapier;
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
  const half = { x: 0, y: 0, z: 0 };
  // Only immovable things pull the camera in: loose props and trigger volumes would make it twitch.
  const flags = QueryFilterFlags.ONLY_FIXED | QueryFilterFlags.EXCLUDE_SENSORS;

  /**
   * Rod-like colliders are skipped: a mast crossing the line of sight hides the rover for a
   * frame or two, which reads far better than the camera lunging forward and back again.
   */
  const blocksView = (collider: RAPIER.Collider): boolean => {
    switch (collider.shapeType()) {
      case ShapeType.Ball:
      case ShapeType.Capsule:
      case ShapeType.Cylinder:
      case ShapeType.RoundCylinder:
      case ShapeType.Cone:
      case ShapeType.RoundCone:
        return collider.radius() >= THIN;
      case ShapeType.Cuboid:
      case ShapeType.RoundCuboid: {
        if (!collider.halfExtents(half)) return true;
        const middle = half.x + half.y + half.z - Math.min(half.x, half.y, half.z) - Math.max(half.x, half.y, half.z);
        return middle >= THIN;
      }
      case ShapeType.HeightField:
        return false;
      default:
        return true;
    }
  };

  function cast(origin: THREE.Vector3, tx: number, ty: number, tz: number, exclude?: RAPIER.RigidBody): number {
    const dx = tx - origin.x;
    const dy = ty - origin.y;
    const dz = tz - origin.z;
    const length = Math.hypot(dx, dy, dz);
    if (length < 1e-3) return Infinity;
    ray.origin.x = origin.x;
    ray.origin.y = origin.y;
    ray.origin.z = origin.z;
    ray.dir.x = dx / length;
    ray.dir.y = dy / length;
    ray.dir.z = dz / length;
    const hit = world.castRay(ray, length, true, flags, undefined, undefined, exclude, blocksView);
    return hit ? hit.timeOfImpact : Infinity;
  }

  const probe = {
    direct: Infinity,
    clearance(
      origin: THREE.Vector3,
      camera: THREE.Vector3,
      right: THREE.Vector3,
      lead: THREE.Vector3,
      exclude?: RAPIER.RigidBody,
    ): number {
      // The outer rays fan out from the rover, so a wall running alongside the line of sight is
      // noticed before the lens itself reaches it.
      const centre = cast(origin, camera.x, camera.y, camera.z, exclude);
      const a = cast(origin, camera.x + right.x * FAN, camera.y, camera.z + right.z * FAN, exclude);
      const b = cast(origin, camera.x - right.x * FAN, camera.y, camera.z - right.z * FAN, exclude);
      const ahead = cast(origin, lead.x, lead.y, lead.z, exclude);
      probe.direct = Math.min(centre, a, b);
      return Math.min(probe.direct, ahead);
    },
    sees(
      low: THREE.Vector3,
      origin: THREE.Vector3,
      camera: THREE.Vector3,
      right: THREE.Vector3,
      exclude?: RAPIER.RigidBody,
    ): boolean {
      return (
        cast(low, camera.x, camera.y, camera.z, exclude) === Infinity &&
        cast(origin, camera.x + right.x * FAN, camera.y, camera.z + right.z * FAN, exclude) === Infinity &&
        cast(origin, camera.x - right.x * FAN, camera.y, camera.z - right.z * FAN, exclude) === Infinity
      );
    },
    reach(
      from: THREE.Vector3,
      dx: number,
      dy: number,
      dz: number,
      length: number,
      exclude?: RAPIER.RigidBody,
    ): number {
      return cast(from, from.x + dx * length, from.y + dy * length, from.z + dz * length, exclude);
    },
  };
  return probe;
}
