/**
 * One body of water as the water system keeps it: the definition it was added with, plus what
 * the lookups and the buoyancy read every step, worked out once; and whatever lifts its
 * surface just now (a wave: `WaterApi.lift`), which is the one thing of it that changes.
 */
import type { WaterBodyDef, WaterLift, WorldId } from '../../types';
import type { WaterShade } from './look';
import type { WaterSurface } from './surface';

export interface Pool {
  readonly def: WaterBodyDef;
  /** The world it lies on: its sheet hangs under that world's group. */
  readonly world: WorldId;
  readonly x: number;
  readonly z: number;
  readonly level: number;
  readonly radiusSq: number;
  /** Square of the radius inside which there is no water (the island of a sea); 0 for a disc. */
  readonly innerSq: number;
  /** The rover floats here and loose props bob. */
  readonly swimmable: boolean;
  /** Gravity of its world, m/s², positive: what buoyancy has to balance. */
  readonly gravity: number;
  readonly shade: WaterShade;
  readonly surface: WaterSurface;
  /** What lifts the surface just now (`WaterApi.lift`), or null: the one field that is written after the body was added. */
  lift: WaterLift | null;
}

/** Whether (x, z) lies over the body: inside its radius and outside its island. */
export function poolCovers(pool: Pool, x: number, z: number): boolean {
  const dx = x - pool.x;
  const dz = z - pool.z;
  const distanceSq = dx * dx + dz * dz;
  return distanceSq <= pool.radiusSq && distanceSq >= pool.innerSq;
}

/**
 * Metres the surface of `pool` stands above its still level at (x, z) right now: what its lift
 * says, never less than nothing, and nothing without one. A lift that throws is taken off the
 * body (and logged, once): it is asked from inside the rover's step and the floaters', which
 * one broken wave must not stop.
 */
export function poolLift(pool: Pool, x: number, z: number): number {
  const lift = pool.lift;
  if (!lift) return 0;
  try {
    const height = lift.heightAt(x, z);
    return height > 0 ? height : 0;
  } catch (err) {
    pool.lift = null;
    console.error(`[zemanister] what lifted water body "${pool.def.id}" failed and was taken off it`, err);
    return 0;
  }
}

/** Height of the surface of `pool` at (x, z) as it stands: its still level and whatever lifts it. */
export function poolSurface(pool: Pool, x: number, z: number): number {
  return pool.level + poolLift(pool, x, z);
}
