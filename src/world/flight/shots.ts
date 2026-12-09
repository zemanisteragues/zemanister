/**
 * Where the flight's ground cameras stand round a pad.
 *
 * A scripted shot avoids nothing by itself, and the flight does not know what the launch
 * complex or the base have built round their pads. So every ground view has a short list of
 * places, best first, and the first one that stands in the open and sees the rocket whole is
 * taken. The last of each list lies in the lane the rover drives to the ramp along, which
 * both places keep clear.
 */
import * as THREE from 'three';
import type { GameContext } from '../../types';
import { STACK_HEIGHT } from '../rocket';

/** A place for a camera in the rocket's own space: x, height above the ground there, z. */
type Spot = readonly [number, number, number];

export type SpotName = 'boarding' | 'hero' | 'ignition' | 'wide';

const CANDIDATES: Readonly<Record<SpotName, readonly Spot[]>> = {
  // Three-quarter view of the bay's doorway and the ramp.
  boarding: [
    [9.5, 3.4, 15.5],
    [-9.5, 3.4, 15.5],
    [4.2, 3, 17.5],
  ],
  // Low and close, looking up the whole stack.
  hero: [
    [13, 1.7, 23],
    [-13, 1.7, 23],
    [4.4, 1.5, 25],
  ],
  // Beside the pad at engine height, far enough out to stay clear of the smoke.
  ignition: [
    [-17, 1.5, 21],
    [17, 1.5, 21],
    [-3.8, 1.3, 27],
  ],
  // Well back, the whole lift-off and the whole landing in frame.
  wide: [
    [40, 3.5, 68],
    [-40, 3.5, 68],
    [24, 3, 60],
    [-24, 3, 60],
    [3.5, 2.4, 31],
  ],
};

/** The ground cameras of one pad, in scene coordinates. */
export type PadSpots = Record<SpotName, THREE.Vector3>;

export function makePadSpots(): PadSpots {
  return { boarding: new THREE.Vector3(), hero: new THREE.Vector3(), ignition: new THREE.Vector3(), wide: new THREE.Vector3() };
}

const NAMES: readonly SpotName[] = ['boarding', 'hero', 'ignition', 'wide'];
/** Nothing of the rocket reaches further from its axis than its feet: sight lines stop short of them. */
const ROCKET_REACH = 9;
/** A camera on ground this far above or below the pad would frame the rocket badly. */
const MAX_RISE = 5;

const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _dir = new THREE.Vector3();
const DOWN = { x: 0, y: -1, z: 0 };

/**
 * Choose the cameras for the pad at (padX, padZ). Casts a few dozen rays, so it is for the
 * moment a flight starts, not for every frame.
 */
export function pickPadSpots(ctx: GameContext, padX: number, padZ: number, out: PadSpots): void {
  const physics = ctx.physics;
  const terrain = ctx.terrain;

  /** Nothing solid between the camera and a point on the rocket's axis `height` above the pad. */
  const sees = (height: number, reach: number): boolean => {
    _to.set(padX, height, padZ);
    _dir.subVectors(_to, _from);
    const distance = _dir.length() - reach;
    if (distance <= 0.5) return true;
    _dir.normalize();
    return physics.castRay(_from, _dir, distance) === null;
  };

  for (const name of NAMES) {
    const list = CANDIDATES[name];
    let chosen = false;
    for (let i = 0; i < list.length && !chosen; i++) {
      const [x, lift, z] = list[i];
      const ground = terrain ? terrain.heightAt(padX + x, padZ + z) : 0;
      _from.set(padX + x, ground + lift, padZ + z);
      const last = i === list.length - 1;
      let ok = Math.abs(ground) <= MAX_RISE;
      try {
        // Not under a roof or inside a frame: nothing solid within a few metres overhead.
        if (ok) {
          _to.set(_from.x, _from.y + 7, _from.z);
          ok = physics.castRay(_to, DOWN, 6.7) === null;
        }
        // The foot of the rocket, its middle, and the sky it climbs into.
        ok = ok && sees(2.5, ROCKET_REACH) && sees(STACK_HEIGHT / 2, 5) && sees(STACK_HEIGHT * 2, 5);
      } catch {
        ok = false;
      }
      if (ok || last) {
        out[name].copy(_from);
        chosen = true;
      }
    }
  }
}
