/**
 * Where things stand on Saturn's rings, in the terms the ring itself suggests: a bearing round
 * the planet (degrees clockwise from north, which is -Z) and a distance from its centre.
 *
 * Round the ring, clockwise from the station:
 *   180  the raft (Ringside), on the south side: the pad, the chapter boards, the signs
 *   194  the start of the groove; it runs west and then north, on the main band and, between
 *        two hops, on the inner one
 *   261 … 329  the planet's shadow lies across the bands here (the sun stands at bearing 115)
 *   346  the groove's double bar
 *   354  the Ringkeepers' fishing camp, on the outer band, across the gap from the groove's end
 *    97  the ice works: cut blocks stacked on the main band, to punt
 * So one lap of the main band passes everything, and the run of the groove is its first half.
 *
 * Pure numbers: no engine code, so the data files may read it too.
 */
import { CENTERS, SUN } from '../../layout';
import { BANDS, GLOBE_RADIUS } from '../ground';

export const [CX, CZ] = CENTERS.saturn;
export const RAD = Math.PI / 180;
export const TAU = Math.PI * 2;

/** Mid-line of each band, metres from the centre. */
export const MID = {
  inner: (BANDS.inner[0] + BANDS.inner[1]) / 2,
  main: (BANDS.main[0] + BANDS.main[1]) / 2,
  outer: (BANDS.outer[0] + BANDS.outer[1]) / 2,
} as const;

/** The point at `bearing` degrees and `radius` metres from the planet's centre: [x, z]. */
export function polar(bearing: number, radius: number): [number, number] {
  const a = bearing * RAD;
  return [CX + Math.sin(a) * radius, CZ - Math.cos(a) * radius];
}

/** Bearing of a point from the planet's centre, degrees clockwise from north, 0 … 360. */
export function bearingOf(x: number, z: number): number {
  const b = Math.atan2(x - CX, -(z - CZ)) / RAD;
  return b < 0 ? b + 360 : b;
}

export function radiusOf(x: number, z: number): number {
  return Math.hypot(x - CX, z - CZ);
}

/** Heading (types.ts: 0 faces -Z, turning left is positive) of travel clockwise round the planet at `bearing`. */
export function clockwise(bearing: number): number {
  // At bearing 180 (south of the planet) clockwise travel runs west: heading +90 degrees.
  return -(bearing + 90) * RAD;
}

/** Which band a distance from the centre lies on, or null over a gap or the void. */
export function bandAt(radius: number): keyof typeof BANDS | null {
  if (radius >= BANDS.main[0] && radius <= BANDS.main[1]) return 'main';
  if (radius >= BANDS.outer[0] && radius <= BANDS.outer[1]) return 'outer';
  if (radius >= BANDS.inner[0] && radius <= BANDS.inner[1]) return 'inner';
  return null;
}

/* ---------------------------------------------------------------- the light */

/** From the ring plane towards the sun, a unit vector [x, y, z]. */
export const SUNWARD: readonly [number, number, number] = [
  Math.sin(SUN.bearing * RAD) * Math.cos(SUN.elevation * RAD),
  Math.sin(SUN.elevation * RAD),
  -Math.cos(SUN.bearing * RAD) * Math.cos(SUN.elevation * RAD),
];

function smooth(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * How deep a point of the ring plane lies in the planet's shadow, 0 (sunlit) … 1. The globe
 * stands between it and the sun where the line to the sun passes within the globe's radius of
 * the centre; `soft` metres of half-shade either side of that edge.
 */
export function eclipse(x: number, z: number, soft = 5): number {
  const dx = x - CX;
  const dz = z - CZ;
  // Along the line to the sun, where it passes nearest the centre.
  const along = -(dx * SUNWARD[0] + dz * SUNWARD[2]);
  if (along <= 0) return 0;
  const miss = Math.sqrt(Math.max(0, dx * dx + dz * dz - along * along));
  return 1 - smooth(GLOBE_RADIUS - soft, GLOBE_RADIUS + soft, miss);
}

/**
 * How much of the sun the rings take from a point of the globe, 0 … 1. Only the half below
 * the ring plane can lie in their shadow (the sun stands above it): the line from the point
 * to the sun crosses the plane at some distance from the centre, and a band there is in the way.
 */
export function ringShade(x: number, y: number, z: number, soft = 1.5): number {
  if (y >= 0) return 0;
  const t = -y / SUNWARD[1];
  const d = Math.hypot(x + SUNWARD[0] * t - CX, z + SUNWARD[2] * t - CZ);
  let shade = 0;
  for (const [inner, outer] of [BANDS.inner, BANDS.main, BANDS.outer]) {
    shade = Math.max(shade, smooth(inner - soft, inner + soft, d) * (1 - smooth(outer - soft, outer + soft, d)));
  }
  return shade;
}

/* -------------------------------------------------------------- the station */

/** The raft: the port zone's disc, which bridges both gaps on the south side. */
export const RAFT = { x: CX, z: CZ + MID.main, radius: 32 } as const;

/* ------------------------------------------------------- round the planet */

/**
 * The Ringkeepers' camp: on the outer band a little short of due north, across the gap from
 * where the groove ends. `signBearing`: the way the raft's sign points (clockwise, as the
 * groove runs; it is half a lap either way).
 */
export const CAMP = {
  bearing: 354,
  radius: MID.outer - 0.5,
  signBearing: 214,
  /** The camp's lantern, metres east and south of its centre: at the end the groove comes from. */
  lantern: [-6.6, 0.4] as readonly [number, number],
  /** The lane past the camp: nearer the planet than this the outer band stays bare, so a rover lapping the band is not led through the yard. */
  lane: 213,
  /** How far round the ring that lane is kept bare, degrees either side of the camp: room to swing over to it and back. */
  approach: 10,
} as const;

/**
 * The lane past the camp as ground to keep bare, for a fence: metres to its edge, 0 or less
 * on it, 16 where it is nowhere near. The camp's own things, the trees of that margin and
 * whoever roams keep off it.
 */
export function campLaneGap(x: number, z: number): number {
  const r = radiusOf(x, z);
  if (r < BANDS.outer[0] - 16 || r > CAMP.lane + 16) return 16;
  let off = bearingOf(x, z) - CAMP.bearing;
  if (off > 180) off -= 360;
  else if (off < -180) off += 360;
  // Past the end of the stretch along the band, outward of the lane, or short of the band (the
  // main band, across the gap, is no part of it): whichever is furthest.
  return Math.min(16, Math.max((Math.abs(off) - CAMP.approach) * RAD * r, r - CAMP.lane, BANDS.outer[0] - r));
}

/** The ice works: cut blocks stacked on the main band east of the planet, to punt. */
export const ICE_WORKS = { bearing: 97, radius: 189 } as const;
