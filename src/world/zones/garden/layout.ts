/**
 * Where everything in the Echo Garden stands. Offsets are metres east (+x) and south (+z) of the
 * zone centre; the visitor arrives from the west.
 *
 *   west entrance   the name sign and the "about" beacon on the right, then THE AVENUE: ten tone
 *                   pads in a line that play a rising run, ending at THE GONG
 *   left of it      the control hut, then the ECHO ring (five pads round a start beacon) and its board
 *   right of it     THE SPIRE (the landmark) standing in the middle of the LOOP ring
 *   every entrance  a chime gate to drive through
 */
import { PALETTE, zoneById } from '../../../config';

export const ZONE = zoneById('garden');
export const CX = ZONE.center[0];
export const CZ = ZONE.center[1];
export const VIOLET = ZONE.color;

export interface Point {
  x: number;
  z: number;
}

export const at = (east: number, south: number): Point => ({ x: CX + east, z: CZ + south });

/** Heading (types.ts convention) of something travelling along (dx, dz). */
export const headingOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz);

/** A straight run: `point(s, side)` is `s` metres along it and `side` metres to the right. */
export interface Run {
  readonly origin: Point;
  /** Unit direction of travel. */
  readonly ux: number;
  readonly uz: number;
  readonly heading: number;
  point(s: number, side?: number): Point;
  /** Distance along and to the right of the run for a world position. */
  along(x: number, z: number): number;
  across(x: number, z: number): number;
}

export function makeRun(origin: Point, dx: number, dz: number): Run {
  const length = Math.hypot(dx, dz);
  const ux = dx / length;
  const uz = dz / length;
  return {
    origin,
    ux,
    uz,
    heading: headingOf(ux, uz),
    // The right-hand side of a traveller heading along (ux, uz) is (-uz, ux).
    point: (s, side = 0) => ({ x: origin.x + ux * s - uz * side, z: origin.z + uz * s + ux * side }),
    along: (x, z) => (x - origin.x) * ux + (z - origin.z) * uz,
    across: (x, z) => (x - origin.x) * -uz + (z - origin.z) * ux,
  };
}

/** The avenue of tone pads, from just inside the west entrance to the gong. */
export const AVENUE = makeRun(at(-15, -2.3), 32.5, 5.7);
export const TONE_PADS = { count: 10, spacing: 3.4, across: 2.8, along: 2.3, firstDegree: 10 } as const;

/** Distance along the avenue of the gong's face. */
export const GONG_AT = 36.2;

export const SPIRE = at(5.5, 13.5);
/** The loop ring round the spire: four rows of eight plates. Inner row first. */
export const LOOP = {
  steps: 8,
  radii: [3.7, 5.5, 7.3, 9.1],
  halfDepth: 0.7,
  /** Gap between neighbouring plates of a row, metres of arc. */
  gap: 1,
  /** Seconds per step: the light goes round in eight of them. */
  stepTime: 0.42,
  clear: at(16.2, 9.6),
} as const;

/**
 * The Echo ring. The pads are big and close in round a rover parked on the beacon: one ahead,
 * two at its front corners and two at its rear corners, each one short push of the stick away
 * (ahead, ahead-left, ahead-right, back-left, back-right), which is what makes the game
 * playable in a vehicle that needs four metres to turn.
 *
 * It stands east of the line a rover keeps when it comes in by the north road and does not
 * steer, with "ahead" square to that line: the two pads nearest the line are both a rover's
 * half width clear of it.
 */
const ECHO_CENTER = at(16.4, -9.5);
const ECHO_AHEAD = { x: 0.9811, z: -0.1936 };
/**
 * The board stands beyond the gap between the pad ahead and the one to its right, well back
 * from both: a rover on either of them with its back to the board is still seen whole by the
 * chase camera, which by then is looking over the board's top.
 */
const ECHO_BOARD = { x: 0.9075, z: 0.4201, away: 11.5 };
export const ECHO = {
  center: ECHO_CENTER,
  /** Unit vector from the beacon towards the pad in front of the board. */
  ahead: ECHO_AHEAD,
  ring: 5.6,
  padRadius: 2.6,
  board: { x: ECHO_CENTER.x + ECHO_BOARD.x * ECHO_BOARD.away, z: ECHO_CENTER.z + ECHO_BOARD.z * ECHO_BOARD.away },
  colors: [VIOLET, PALETTE.water, PALETTE.turf, PALETTE.accent3, PALETTE.race],
  /** One octave of the scale, from F sharp up. */
  degrees: [12, 13, 14, 15, 16],
} as const;

/**
 * Chime gates: where the middle stands and the direction of travel through it. No post stands
 * on the straight line of any road in. The west road ends along the avenue, so its line runs
 * through the avenue gate to the gong. The other two lines cross the whole garden: the north
 * road's passes inside the north gate's east post and the south-west road's, on its way out,
 * outside the same post, which stands between the two with about a metre to spare on each side.
 */
export const GATES: readonly { center: Point; dx: number; dz: number }[] = [
  { center: AVENUE.point(21.4), dx: AVENUE.ux, dz: AVENUE.uz },
  { center: at(-14.7, 13.5), dx: 0.61, dz: -0.79 },
  { center: at(4.3, -19.9), dx: 0.19, dz: 0.98 },
];

export const SIGN = at(-18.5, 4.5);
export const ABOUT = at(-13.6, 3.3);
export const HUT = at(-10, -13);

/** Tufts of light reeds round the rim and in the quiet corners: [east, south]. */
export const REEDS: readonly (readonly [number, number])[] = [
  [-21, -13], [-17, -19], [-12, -22.5], [-4.5, -25],
  [12, -23], [18.4, -19.6], [23.2, -15],
  [24.4, 0.4], [24.3, 8.5],
  [19.5, 17], [14, 21.3], [6, 24.8], [-3, 25],
  [-10, 23.5], [-23.5, 9.5],
  [-4.5, -9.5], [-14.5, -8.5], [-5, 7.5],
];

/** Small deterministic generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
