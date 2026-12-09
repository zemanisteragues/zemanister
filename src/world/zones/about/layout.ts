/**
 * Where everything in the Observatory stands.
 *
 * The place is laid out around the observatory mound like an orrery: the dome in the middle,
 * one orbit around it that the career timeline rides on, and everything else outside that
 * orbit. Angles are degrees CLOCKWISE FROM EAST seen from above (0 east, 90 south, 180 west,
 * 270 north), which is the way the timeline runs: in by the east road, round by the south and
 * west, out to the viewing deck in the north-west where the home planet hangs.
 */
import { CONFIG, PALETTE, zoneById } from '../../../config';
import type { GameContext } from '../../../types';
import type { StaticBatch } from './sculpt';

export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;
export const HALF_PI = Math.PI / 2;

export const ZONE = zoneById('about');
export const VIOLET = ZONE.color;

/** Colour roles, by the names the prop kit uses for them. */
export const C = {
  hull: PALETTE.hull,
  shade: PALETTE.hullShade,
  trim: PALETTE.trim,
  trimLight: PALETTE.trimLight,
  glass: PALETTE.glass,
  foil: PALETTE.foil,
  orange: PALETTE.accent,
  teal: PALETTE.accent2,
  yellow: PALETTE.accent3,
  violet: VIOLET,
  ground: PALETTE.ground,
  groundDark: PALETTE.groundDark,
  groundLight: PALETTE.groundLight,
  floor: PALETTE.groundDark,
} as const;

/** The mound sits a little south of the disc centre, which leaves room for the deck in the north. */
export const HILL = { x: ZONE.center[0], z: ZONE.center[1] + 1.5 } as const;

/** Radius of the orbit the visitor drives: beacon pads sit on it. */
export const ORBIT = 11.8;

export const MOUND = {
  /** Retaining wall. */
  wall: 8.6,
  wallHeight: 1,
  /** Top of the regolith slope above the wall. */
  top: 6.3,
  height: 1.9,
} as const;

export const DRUM = { radius: 5, height: 3.4, sides: 16 } as const;

/** Heading (types.ts convention) that faces the home planet, and its elevation. */
export const PLANET_HEADING = -CONFIG.sky.planetBearing * DEG;
export const PLANET_ELEVATION = CONFIG.sky.planetElevation * DEG;

/**
 * The viewing deck: out in the north-west, turned to face the planet. It stands a little west
 * of the planet's own bearing from the mound, which keeps it clear of the corridor in from the
 * north road and gives the chase camera room behind a parked rover before the dome.
 */
export const DECK = { radius: 19.2, deg: 250, width: 7.2, depth: 5.2, height: 0.18, bevel: 0.5 } as const;

/** World [x, z] of a point `radius` metres from the mound centre at `deg`. */
export function polar(radius: number, deg: number): [number, number] {
  return [HILL.x + Math.cos(deg * DEG) * radius, HILL.z + Math.sin(deg * DEG) * radius];
}

/** Heading that faces along the ground vector (dx, dz). */
export function headingOf(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

/** What the builders share. */
export interface Site {
  ctx: GameContext;
  batch: StaticBatch;
  /** Ground level of the disc. */
  y: number;
  /** Medium quality and up: the optional dressing is built. */
  rich: boolean;
  /** High quality: full segment counts. */
  full: boolean;
}
