/**
 * Where everything of Jupiter's pack stands, and the colours it is painted in.
 *
 * Positions are written as metres east and south of the world's centre and turned into scene
 * coordinates by `at`. North (-Z) is towards the Red Storm.
 */
import { CENTERS } from '../../layout';
import { PAD, STOMP_FLOOR } from '../places';

const [CX, CZ] = CENTERS.jupiter;

export const WORLD = 'jupiter';

/** Scene coordinates of a point `east` and `south` of the world's centre. */
export function at(east: number, south: number): { x: number; z: number } {
  return { x: CX + east, z: CZ + south };
}

/** The same as a pair, for the data's shapes. */
export function pair(east: number, south: number): readonly [number, number] {
  return [CX + east, CZ + south];
}

export const CENTER = { x: CX, z: CZ } as const;

/* ------------------------------------------------------------------ colours */

export const TONE = {
  /** The world's warm light: lamps, lit strips, windows. */
  lamp: '#ffc27a',
  /** Charge: the nodes of the stomp, the storm's lightning. */
  spark: '#9fe8ff',
  sparkHot: '#f4fbff',
  /** Painted marks on the plating. */
  mark: '#e0b070',
  markPale: '#f1e2c4',
  /** Gasfarer things: suit orange, brass, canvas, the dark of a porthole. */
  suit: '#d98a3a',
  brass: '#c9973f',
  canvas: '#ead9b4',
  canvasShade: '#b99a6c',
  hullDark: '#4a3a2e',
  glass: '#24405a',
  /** The cloud bands, palest to deepest, and the storm. */
  cream: '#f3e3c0',
  ochre: '#d8a55c',
  rust: '#b56a3c',
  umber: '#8a5234',
  storm: '#a4402a',
  stormDeep: '#5c1d18',
} as const;

/* ------------------------------------------------------------------- places */

/** The floor the stomp is played on (a disc of the main deck) and where the rover is put for the count. */
export const FLOOR = { x: STOMP_FLOOR.center[0], z: STOMP_FLOOR.center[1], radius: STOMP_FLOOR.radius } as const;
export const MARK = { x: STOMP_FLOOR.center[0], z: STOMP_FLOOR.center[1], heading: 0 } as const;
/** No node comes up nearer the pad than this: the rocket stands there. */
export const PAD_KEEP = { x: PAD.x, z: PAD.z, radius: 31 } as const;

/** The Red Storm: where its eye lies, how wide it is, and the height of the cloud sea it turns in. */
export const STORM = { ...at(14, -388), radius: 180 } as const;
export const SEA_Y = -76;

/** The far end of the Eye Balcony, and the west deck. */
export const EYE = { ...at(0, -116), radius: 12 } as const;
export const WEST = { ...at(-100, -35), radius: 18 } as const;
export const EAST = { ...at(105, -20), radius: 20 } as const;
export const MAIN = { ...at(0, 0), radius: 44 } as const;

/**
 * The two airships that ride at a line off a kerb: the bitt each is made fast to, just inside
 * the kerb, where its nose is held, out over nothing, and how far it has swung round from
 * pointing at its bitt (it lies along the kerb, so the deck sees it side on). The port's lies
 * a little east of due south, so it is in the picture when the ramp comes down. The kelp
 * keeps clear of both.
 */
export const TENDERS = [
  { post: at(10.8, 75.7), nose: { ...at(13.85, 84.05), y: 6.4 }, scale: 0.9, swung: -1.2 },
  { post: at(-114.6, -27.8), nose: { ...at(-121.5, -24.5), y: 5.6 }, scale: 0.8, swung: 1.2 },
] as const;

/** The heading a tender's nose points along (0 north, turning towards west). */
export function tenderHeading(tender: (typeof TENDERS)[number]): number {
  return Math.atan2(-(tender.post.x - tender.nose.x), -(tender.post.z - tender.nose.z)) + tender.swung;
}

/** The middle of a tender's hull, which trails behind its nose. */
export function tenderMiddle(tender: (typeof TENDERS)[number]): { x: number; z: number } {
  const heading = tenderHeading(tender);
  return { x: tender.nose.x + Math.sin(heading) * 4.2 * tender.scale, z: tender.nose.z + Math.cos(heading) * 4.2 * tender.scale };
}
