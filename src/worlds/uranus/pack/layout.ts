/**
 * Where the pack's own things stand, worked out from the world's data: the leaning lamps
 * (round the grip mat, down the walkway, out to the settlement), the two things worth a
 * detour, the watchers by the house. Fixed points, so the dressing, the plants and the
 * beings can be told to keep off them before anything is built.
 */
import type { FenceOptions } from '../../../world/life/fence';
import { DISHES, RINK_RADIUS } from '../ground';
import { LIFE } from '../life';
import { SHEET, ZONES } from '../places';
import { CX, CZ, TILT } from './tones';

const zone = ZONES[0];
export const MAT = { x: zone.center[0], z: zone.center[1], radius: zone.radius } as const;

const village = LIFE.settlement ?? { center: [CX - 100, CZ + 50] as const, radius: 16 };
export const VILLAGE = { x: village.center[0], z: village.center[1], radius: village.radius } as const;

/** From the mat towards the settlement, as a unit vector on the ground, and the distance between their centres. */
const awayX = VILLAGE.x - MAT.x;
const awayZ = VILLAGE.z - MAT.z;
export const VILLAGE_RANGE = Math.hypot(awayX, awayZ);
export const VILLAGE_DIR = { x: awayX / VILLAGE_RANGE, z: awayZ / VILLAGE_RANGE } as const;
/** The heading of that way (types.ts: 0 is north). */
export const VILLAGE_HEADING = Math.atan2(-VILLAGE_DIR.x, -VILLAGE_DIR.z);

/** The lane of lamps out to the settlement: from just off the mat to just short of the first house. */
export const TRAIL = {
  from: [MAT.x + VILLAGE_DIR.x * (MAT.radius + 5), MAT.z + VILLAGE_DIR.z * (MAT.radius + 5)] as const,
  to: [VILLAGE.x - VILLAGE_DIR.x * (VILLAGE.radius + 4), VILLAGE.z - VILLAGE_DIR.z * (VILLAGE.radius + 4)] as const,
  halfWidth: 3.2,
} as const;

export interface Spot {
  x: number;
  z: number;
  heading: number;
}

/** Every leaning lamp. They all lean the way the world does, whichever way they are passed. */
export const LAMPS: readonly Spot[] = (() => {
  const spots: Spot[] = [];
  // Round the mat, a step out on the ice: every thirty degrees, but not where the walkway or the lane to the settlement leaves.
  for (let i = 0; i < 12; i++) {
    const bearing = (i / 12) * Math.PI * 2;
    const x = MAT.x + Math.sin(bearing) * (MAT.radius + 1.6);
    const z = MAT.z - Math.cos(bearing) * (MAT.radius + 1.6);
    // None at the walkway (north), none behind the spawn (south): the first view is the pad's.
    if (i === 0 || i === 6) continue;
    const along = (x - MAT.x) * VILLAGE_DIR.x + (z - MAT.z) * VILLAGE_DIR.z;
    const across = Math.abs((x - MAT.x) * VILLAGE_DIR.z - (z - MAT.z) * VILLAGE_DIR.x);
    if (along > 0 && across < 5) continue;
    spots.push({ x, z, heading: TILT });
  }
  // Down the walkway, in pairs.
  for (const z of [CZ + 70, SHEET.south + 6]) for (const side of [-1, 1]) spots.push({ x: CX + side * 5.6, z, heading: TILT });
  // Out to the settlement, on alternate sides of the lane.
  const length = Math.hypot(TRAIL.to[0] - TRAIL.from[0], TRAIL.to[1] - TRAIL.from[1]);
  const count = Math.max(2, Math.round(length / 11));
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const side = i % 2 === 0 ? 1 : -1;
    spots.push({
      x: TRAIL.from[0] + (TRAIL.to[0] - TRAIL.from[0]) * t + VILLAGE_DIR.z * side * (TRAIL.halfWidth + 0.9),
      z: TRAIL.from[1] + (TRAIL.to[1] - TRAIL.from[1]) * t - VILLAGE_DIR.x * side * (TRAIL.halfWidth + 0.9),
      heading: TILT,
    });
  }
  return spots;
})();

/** The spin dial, out on the Rink east of the sheet: somewhere to turn donuts. */
export const DIAL = { x: CX + 37, z: CZ + 14, radius: 7 } as const;

/** The fallen pole, in the north-east dish. */
export const POLE = { x: DISHES.northEast.center[0], z: DISHES.northEast.center[1] + 1, radius: 8 } as const;

/** Where the Sidlers who watch the stones stand: beside the house, off the sheet. */
export const WATCHERS = { x: CX + 17, z: SHEET.pin - 2, radius: 5 } as const;

/** No rock on the Rink: it is glass. (Plants keep off it by their own rule.) */
export function rockShare(x: number, z: number): number {
  return Math.hypot(x - CX, z - CZ) < RINK_RADIUS + 3 ? 0 : 1;
}

/** Ground of the pack's own that rocks, plants and beings keep off. */
export const KEEP: FenceOptions = {
  discs: [
    ...LAMPS.map((lamp) => ({ center: [lamp.x, lamp.z] as const, radius: 1.7 })),
    { center: [DIAL.x, DIAL.z] as const, radius: DIAL.radius + 2 },
    { center: [POLE.x, POLE.z] as const, radius: POLE.radius + 1 },
  ],
  strips: [{ from: TRAIL.from, to: TRAIL.to, halfWidth: TRAIL.halfWidth }],
};
