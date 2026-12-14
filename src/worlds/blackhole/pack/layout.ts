/**
 * Where everything of the black hole's pack stands, in scene coordinates, and the one law of
 * the place: the pull towards the centre. The ground itself (the disc, the station's
 * platform, the pier) is the world's data; this file only names the spots the pack builds on.
 *
 *   north (-Z), beyond the rim         the tesseract a fall arrives in: a lattice of corridors that begins below the
 *                                      disc's level and runs on north and up (tesseract/place.ts names its own spots)
 *                                      the hole, 30 m in radius, in a 34 m gap in the disc
 *                                      the Safe Line, a circle 100 m out: the dive's start and finish
 *                                      the pier's head, 112 m out: the two clocks and the start pad
 *                                      the pier, with the three panels of the Now page
 *                                      the gate over the pier's mouth
 *   south (+Z)                         the station: the pad, the chapter boards, the spawn
 */
import { CENTERS } from '../../layout';
import { DISC, HOLE_RADIUS } from '../ground';
import { SAFE_LINE, STATION_DISTANCE, ZONES } from '../places';

export const WORLD = 'blackhole' as const;
export const [CX, CZ] = CENTERS.blackhole;
export const CENTER: readonly [number, number] = CENTERS.blackhole;
export { DISC, HOLE_RADIUS, SAFE_LINE };

const ZONE = ZONES[0];
export const ACCENT = ZONE.color;
/** The warm white of everything here that is made of light. */
export const LIGHT = '#ffe2b0';
/** The cool colour of what is painted or planted against the glow. */
export const COOL = '#8fe9ff';

/** The station's platform: the port zone's disc. */
export const STATION = { x: ZONE.center[0], z: ZONE.center[1], radius: ZONE.radius } as const;
export const SPAWN = ZONE.spawn;
/** The pier (the road 'now-pier'): along x = CX from the station to its head, 14 m wide. */
export const PIER = { x: CX, from: CZ + STATION_DISTANCE - 29, to: CZ + 112, half: 7 } as const;
/** The gate stands over the pier's mouth, just clear of the station's rim. */
export const GATE = { x: CX, z: CZ + 175 } as const;
/** The three panels of the Now page, down the pier: [metres east of its middle, z]. */
export const PANELS: readonly (readonly [number, number])[] = [
  [-5.6, CZ + 158],
  [5.6, CZ + 142],
  [-5.6, CZ + 126],
];
/** The two clocks flank the head of the pier, just outside the Safe Line. */
export const CLOCKS = { east: 12.5, z: CZ + SAFE_LINE + 5 } as const;
/** The dive: its pad at the pier's head, and the mark a run starts from, nose to the hole. */
export const DIVE = {
  pad: { x: CX, z: CZ + SAFE_LINE + 9 },
  mark: { x: CX, z: CZ + SAFE_LINE + 6, heading: 0 },
  /** Bare ground round the centre: the whole of the course, and a little beyond the line. */
  course: SAFE_LINE + 4,
} as const;

/** Planters for glass reeds along the station's east and west rim, between its lamps. */
export const PLANTERS: readonly { x: number; z: number }[] = [62, 97, 125, 235, 263, 298].map((bearing) => {
  const a = (bearing * Math.PI) / 180;
  return { x: STATION.x + Math.sin(a) * 30.2, z: STATION.z - Math.cos(a) * 30.2 };
});
/** Where the Watchers keep their posts along the Safe Line: bearings from the hole, clear of the pier and of their settlement. */
export const WATCH_POSTS: readonly number[] = [30, 95, 222, 268, 325];

/** The far side: a lookout near the rim, straight across the hole from the station. */
export const FAR_SIDE = { x: CX, z: CZ - 176, radius: 9 } as const;

/** Distance of a point from the hole's axis. */
export function radiusAt(x: number, z: number): number {
  return Math.hypot(x - CX, z - CZ);
}

/** The point `radius` metres from the centre on `bearing` (degrees clockwise from north). */
export function onBearing(bearing: number, radius: number): { x: number; z: number } {
  const a = (bearing * Math.PI) / 180;
  return { x: CX + Math.sin(a) * radius, z: CZ - Math.cos(a) * radius };
}

/**
 * The pull, m/s² towards the centre: inverse square. 0.5 at the station (a parked rover does
 * not notice), 2.2 at the Safe Line, 6.1 at 60 m, 10.9 at 45 m (more than full boost), 19 at
 * the edge of the disc.
 */
export const PULL = 22000;
export function pullAt(radius: number): number {
  const r = Math.max(8, radius);
  return PULL / (r * r);
}

/**
 * How much faster the clock outside runs than the rover's own, by where the rover is: 1 on
 * the station and the rim, more the deeper it goes.
 */
export function outsideRate(radius: number): number {
  const depth = Math.min(1, Math.max(0, (DISC.outer - radius) / (DISC.outer - DISC.inner)));
  return 1 + 59 * depth * depth * depth;
}

/**
 * Inside the hole's horizon the ladder of `outsideRate` (1 on the rim, a minute a second at
 * the disc's inner edge) has one more rung, and it is constant: a year a second, the year
 * one of 365 days of 86 400 seconds (time.ts counts it the same). Seconds outside per second
 * inside.
 */
export const INSIDE_RATE = 31_536_000;
