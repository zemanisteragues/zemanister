/**
 * The lake's own coordinate frame, so the layout reads the way a visitor sees it on arrival.
 * The origin is the middle of the basin. `z` runs from there TOWARDS the arrival beach (so the
 * visitor looks down -z, along the swim lanes) and `x` to the visitor's right. Everything the
 * place builds itself hangs off one group with this transform, so those parts are simply
 * written in (x, y, z); kit props are placed through `spot`.
 */
import { basinById, zoneById } from '../../../config';
import type { Placement } from '../../props';

export const ZONE = zoneById('lake');
export const BASIN = basinById('lake');

export const ORIGIN_X = BASIN.center[0];
export const ORIGIN_Z = BASIN.center[1];

const toSpawnX = ZONE.spawn.x - ORIGIN_X;
const toSpawnZ = ZONE.spawn.z - ORIGIN_Z;
const reach = Math.hypot(toSpawnX, toSpawnZ);
/** World direction of local +z (from the basin towards the spawn). */
const ZX = toSpawnX / reach;
const ZZ = toSpawnZ / reach;

/** World heading of something travelling along local -z: out along the lanes. */
export const HEADING = Math.atan2(ZX, ZZ);
/** Where the visitor arrives, on the local z axis. */
const SPAWN_Z = reach;

export const WATER_LEVEL = BASIN.waterLevel;

export function worldX(x: number, z: number): number {
  return ORIGIN_X + x * ZZ + z * ZX;
}

export function worldZ(x: number, z: number): number {
  return ORIGIN_Z - x * ZX + z * ZZ;
}

export function localX(wx: number, wz: number): number {
  return (wx - ORIGIN_X) * ZZ - (wz - ORIGIN_Z) * ZX;
}

export function localZ(wx: number, wz: number): number {
  return (wx - ORIGIN_X) * ZX + (wz - ORIGIN_Z) * ZZ;
}

/** Local heading that makes something at (x, z) face the point (tx, tz). */
export function facing(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(-(tx - x), -(tz - z));
}

/** Kit placement at local (x, z); `heading` 0 faces out along the lanes, positive turns left. */
export function spot(x: number, z: number, heading = 0, extra: Partial<Placement> = {}): Placement {
  return { x: worldX(x, z), z: worldZ(x, z), heading: HEADING + heading, ...extra };
}

/* ------------------------------------------------------------------ layout */

/** Swim lanes: three of them, side by side along local z. */
export const LANES = 3;
export const LANE_WIDTH = 4;
export const LANE_HALF = (LANES * LANE_WIDTH) / 2;

/** The start pier: a walled deck from the beach out over the water, ending in the start wall. */
export const PIER = {
  /** The start wall, where the sprint begins and ends. */
  front: 22,
  back: 30.2,
  /** Half the clear width between the side walls. */
  half: LANE_HALF + 1,
  wall: 0.6,
  /** Top of the deck. A step this small is nothing to the rover's wheels. */
  deck: 0.06,
  /** The launch lip along the front edge. */
  lipFoot: 24.6,
  lipHeight: 0.44,
  /** Where the start pad sits. */
  pad: 27.6,
} as const;

/** Length of the course, and where its far end is. */
export const COURSE = 25;
export const TURN_Z = PIER.front - COURSE;
/**
 * Half the length of the turn line. Two marker spars stand this far either side of the middle
 * with the boom floating between them, and a turn anywhere along it counts.
 */
export const TURN_REACH = LANE_HALF + 6.4;

/** The landmark, on the far shore to the right, where the planet hangs behind it. */
export const TOWER = { x: 31.5, z: -5 } as const;
/**
 * The float out in the lake, beyond the turn: a deck of radius `deck` just above the water with
 * a skirt sloping down to radius `rim` under it. The deck leaves a rover's length of level
 * ground all round the duck in its middle, so a swimmer is up and level before reaching it.
 * The water is more than a rover's height deep all round the rim.
 */
export const ISLAND = { x: 0, z: -13.5, deck: 4, rim: 6.4, top: WATER_LEVEL + 0.3, bottom: WATER_LEVEL - 0.65 } as const;
/** The diving ramp, left of the pier (5 m clear of its wall), launching parallel to the lanes. */
export const DIVE = { x: -15.2, foot: 34.5, lip: 26.5, width: 5, height: 2, pad: 41.4 } as const;
/** The entrance arch. */
export const ARCH_Z = SPAWN_Z - 5.6;
