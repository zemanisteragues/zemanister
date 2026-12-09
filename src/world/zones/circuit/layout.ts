/**
 * The shape of the Dust Circuit: one closed centre-line made of straights and arcs, and where
 * everything else stands in relation to it.
 *
 * Coordinates are metres from the middle of the zone disc: `u` to the east, `v` to the south
 * (so world x = CX + u, z = CZ + v). The lap runs clockwise seen from above with north up:
 *
 *   start straight   south down the west side of the pit lane (the bay the visitor drives into)
 *   pit hairpin      a tight left round the end of the pit lane               (radius 11)
 *   return leg       north up the east side of the pit lane
 *   north-east loop  a tight right in front of the paddock                    (radius 11)
 *   east esses       a quick left and right past the east road
 *   south-east bend  the fast sweeper, flat at ordinary speed                 (radius 22)
 *   back straight    west along the south rim, over the jump
 *   south-west bend  the second sweeper                                       (radius 22)
 *   west esses       right and left past the west road
 *   north-west loop  a tight right round the timing tower, onto the start straight (radius 11)
 *
 * The three roads all arrive OUTSIDE the loop: the north road at the mouth of the pit lane, the
 * east and west ring roads on open ground with the wall round the track ahead of them, which is
 * open where each of them meets it (circuit/arrivals.ts).
 */
import { zoneById } from '../../../config';

export const ZONE = zoneById('circuit');
export const CX = ZONE.center[0];
export const CZ = ZONE.center[1];

/** Half the width of the packed surface, white lines included. */
export const TRACK_HALF = 5;
/** Painted kerbs lie this far beyond the white line on the bends. */
export const KERB_WIDTH = 0.9;

export const HAIRPIN_RADIUS = 11;
export const SWEEPER_RADIUS = 22;
const ESS_RADIUS = 18;

const STRAIGHT = 37;
const LEG = 14;
const HALF_PI = Math.PI / 2;

interface Segment {
  /** Distance along the lap where the segment begins. */
  s0: number;
  length: number;
  x0: number;
  z0: number;
  /** Direction of travel at the start, as an angle in the (u, v) plane: 0 east, +90° south. */
  phi0: number;
  /** Signed curvature, 1 / radius: positive turns right. Zero on a straight. */
  k: number;
}

/** What the builder walks through: a straight of `length`, or an arc of `degrees` (positive right). */
type Step = { length: number } | { radius: number; degrees: number };

const ESS_ADVANCE = 2 * ESS_RADIUS * Math.sin(Math.PI / 4);
const ESS_SHIFT = 2 * ESS_RADIUS * (1 - Math.cos(Math.PI / 4));
/** Where the outer legs run before and after the esses carry them out towards the rim. */
const INNER_U = 3 * HAIRPIN_RADIUS;
const OUTER_U = INNER_U + ESS_SHIFT;
/** The loops in front of the paddock are centred this far north of the middle. */
const TOP_V = -22;
/** The sweepers end on the back straight, this far south of the middle. */
const SWEEP_V = 20.5;
const LINK = SWEEP_V - (TOP_V + LEG + ESS_ADVANCE);

const STEPS: readonly Step[] = [
  { length: STRAIGHT },
  { radius: HAIRPIN_RADIUS, degrees: -180 },
  { length: STRAIGHT },
  { radius: HAIRPIN_RADIUS, degrees: 180 },
  { length: LEG },
  { radius: ESS_RADIUS, degrees: -45 },
  { radius: ESS_RADIUS, degrees: 45 },
  { length: LINK },
  { radius: SWEEPER_RADIUS, degrees: 90 },
  { length: 2 * (OUTER_U - SWEEPER_RADIUS) },
  { radius: SWEEPER_RADIUS, degrees: 90 },
  { length: LINK },
  { radius: ESS_RADIUS, degrees: 45 },
  { radius: ESS_RADIUS, degrees: -45 },
  { length: LEG },
  { radius: HAIRPIN_RADIUS, degrees: 180 },
];

function build(): Segment[] {
  const out: Segment[] = [];
  let x = -HAIRPIN_RADIUS;
  let z = TOP_V;
  let phi = HALF_PI;
  let s = 0;
  for (const step of STEPS) {
    if ('length' in step) {
      out.push({ s0: s, length: step.length, x0: x, z0: z, phi0: phi, k: 0 });
      x += Math.cos(phi) * step.length;
      z += Math.sin(phi) * step.length;
      s += step.length;
    } else {
      const sweep = (step.degrees * Math.PI) / 180;
      const k = Math.sign(sweep) / step.radius;
      const length = Math.abs(sweep) * step.radius;
      out.push({ s0: s, length, x0: x, z0: z, phi0: phi, k });
      x += (Math.sin(phi + sweep) - Math.sin(phi)) / k;
      z -= (Math.cos(phi + sweep) - Math.cos(phi)) / k;
      phi += sweep;
      s += length;
    }
  }
  return out;
}

const SEGMENTS = build();
const LAST = SEGMENTS[SEGMENTS.length - 1];

/** Length of one lap along the centre-line, metres. */
export const LAP_LENGTH = LAST.s0 + LAST.length;

/** Distances along the lap where each part begins, for placing things by name. */
export const AT = {
  startStraight: SEGMENTS[0].s0,
  pitHairpin: SEGMENTS[1].s0,
  returnLeg: SEGMENTS[2].s0,
  eastLoop: SEGMENTS[3].s0,
  eastLeg: SEGMENTS[4].s0,
  eastEsses: SEGMENTS[5].s0,
  eastSweeper: SEGMENTS[8].s0,
  backStraight: SEGMENTS[9].s0,
  westSweeper: SEGMENTS[10].s0,
  westEsses: SEGMENTS[12].s0,
  westLeg: SEGMENTS[14].s0,
  westLoop: SEGMENTS[15].s0,
} as const;

/** The start and finish line, measured from the top of the start straight. */
export const LINE_S = 12;

export interface TrackPose {
  /** World position. */
  x: number;
  z: number;
  /** Unit direction of travel in world X / Z. */
  tx: number;
  tz: number;
  /** Signed curvature here: positive turns right, zero on a straight. */
  k: number;
}

function wrap(s: number): number {
  const m = s % LAP_LENGTH;
  return m < 0 ? m + LAP_LENGTH : m;
}

/**
 * The centre-line `s` metres round the lap (wraps), moved `side` metres to the driver's right.
 * Writes into and returns `out`.
 */
export function poseAt(s: number, side: number, out: TrackPose): TrackPose {
  const d = wrap(s);
  let seg = SEGMENTS[0];
  for (let i = SEGMENTS.length - 1; i >= 0; i--) {
    if (d >= SEGMENTS[i].s0) {
      seg = SEGMENTS[i];
      break;
    }
  }
  const t = d - seg.s0;
  const phi = seg.phi0 + seg.k * t;
  let u = seg.x0;
  let v = seg.z0;
  if (seg.k === 0) {
    u += Math.cos(phi) * t;
    v += Math.sin(phi) * t;
  } else {
    u += (Math.sin(phi) - Math.sin(seg.phi0)) / seg.k;
    v -= (Math.cos(phi) - Math.cos(seg.phi0)) / seg.k;
  }
  const tx = Math.cos(phi);
  const tz = Math.sin(phi);
  out.x = CX + u - tz * side;
  out.z = CZ + v + tx * side;
  out.tx = tx;
  out.tz = tz;
  out.k = seg.k;
  return out;
}

/** Heading (types.ts convention) of something travelling along a unit direction. */
export function headingOf(tx: number, tz: number): number {
  return Math.atan2(-tx, -tz);
}

/**
 * Distances at which to cut the stretch [from, to] into pieces: every segment boundary, and
 * steps no longer than `straight` metres on the straights or `arc` metres round the bends.
 */
export function stations(from: number, to: number, straight: number, arc: number): number[] {
  const out: number[] = [from];
  let s = from;
  while (s < to - 1e-6) {
    const d = wrap(s + 1e-6);
    let seg = SEGMENTS[0];
    for (let i = SEGMENTS.length - 1; i >= 0; i--) {
      if (d >= SEGMENTS[i].s0) {
        seg = SEGMENTS[i];
        break;
      }
    }
    const left = seg.s0 + seg.length - d;
    const pieces = Math.max(1, Math.ceil(left / (seg.k === 0 ? straight : arc) - 1e-6));
    s = Math.min(to, s + left / pieces + 1e-6);
    out.push(s);
  }
  return out;
}

/** World position of a point given in metres east and south of the middle of the disc. */
export function worldX(u: number): number {
  return CX + u;
}

export function worldZ(v: number): number {
  return CZ + v;
}

/** Fixed points of the place, in metres east (`u`) and south (`v`) of the middle. */
export const SPOT = {
  /** The gateway arch, between the spawn point and the pit lane. */
  arch: { u: 1, v: -43 },
  /** The start beacon, at the mouth of the pit lane. */
  beacon: { u: 1, v: -33.5 },
  /** Middle of the hairpin at the far end of the pit lane. */
  pitEnd: { u: 0, v: TOP_V + STRAIGHT },
  /** Middles of the two loops in front of the paddock; the timing tower stands in the west one. */
  eastLoop: { u: 2 * HAIRPIN_RADIUS, v: TOP_V },
  westLoop: { u: -2 * HAIRPIN_RADIUS, v: TOP_V },
  /** Where the ring roads meet the disc. */
  eastRoad: { u: 57, v: -11 },
  westRoad: { u: -57, v: -11 },
} as const;
