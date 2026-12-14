/**
 * The line of the canyon run: the centre-line of the 'canyon-run' road, measured in metres from
 * the road's first control point (which lies just inside the trailhead disc), and what stands
 * where along it.
 *
 * `s` is distance along that line; it runs on, straight, before its start (the start mark is at
 * a negative `s`) and past its end. `side` is metres to the driver's right. Everything the place
 * builds is placed in these two numbers, so the course follows the road wherever config puts it.
 */
import { zoneById } from '../../../config';
import { roadPaths } from '../../roads';

export const ZONE = zoneById('canyon');

export interface Pose {
  x: number;
  z: number;
  /** Unit direction of travel. The driver's right is (-tz, tx). */
  tx: number;
  tz: number;
}

/** Where a point is on the course. */
export interface Fix {
  /** Metres along the line; negative before its start. */
  s: number;
  /** Metres to the driver's right of it. */
  side: number;
  /** Index of the sample the point lies after: pass it back as the hint of the next search. */
  index: number;
}

/** A line across the course: a gate, the start, the finish. */
export interface Line {
  x: number;
  z: number;
  tx: number;
  tz: number;
}

const path = roadPaths('mars').find((road) => road.id === 'canyon-run');
/** False when config has no 'canyon-run' road: the place then builds nothing. */
export const HAS_COURSE = path !== undefined && path.points.length > 8;

const count = path ? path.points.length : 2;
const px = new Float64Array(count);
const pz = new Float64Array(count);
const cum = new Float64Array(count);
/** Direction of travel at each sample (central differences), unit length. */
const nx = new Float64Array(count);
const nz = new Float64Array(count);
if (path) {
  for (let i = 0; i < count; i++) {
    px[i] = path.points[i][0];
    pz[i] = path.points[i][1];
    if (i > 0) cum[i] = cum[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]);
  }
} else {
  px[1] = -1;
  cum[1] = 1;
}
for (let i = 0; i < count; i++) {
  const a = Math.max(0, i - 1);
  const b = Math.min(count - 1, i + 1);
  const dx = px[b] - px[a];
  const dz = pz[b] - pz[a];
  const length = Math.hypot(dx, dz) || 1;
  nx[i] = dx / length;
  nz[i] = dz / length;
}

/** Length of the road, start to the edge of the base disc. */
export const ROAD_LENGTH = cum[count - 1];
export const SAMPLES = count;

/** Distance along the line of sample `index`. */
export function sampleS(index: number): number {
  return cum[Math.min(count - 1, Math.max(0, index))];
}

/** Sample `index` of the line: its position and the direction of travel there. */
export function samplePoint(index: number, out: Pose): Pose {
  const i = Math.min(count - 1, Math.max(0, index));
  out.x = px[i];
  out.z = pz[i];
  out.tx = nx[i];
  out.tz = nz[i];
  return out;
}

/** Heading (types.ts convention) of something travelling along (tx, tz). */
export function headingOf(tx: number, tz: number): number {
  return Math.atan2(-tx, -tz);
}

/** The point `s` metres along the line and `side` metres to the right of it. */
export function poseAt(s: number, side: number, out: Pose): Pose {
  let tx: number;
  let tz: number;
  let x: number;
  let z: number;
  if (s <= 0) {
    tx = nx[0];
    tz = nz[0];
    x = px[0] + tx * s;
    z = pz[0] + tz * s;
  } else if (s >= ROAD_LENGTH) {
    tx = nx[count - 1];
    tz = nz[count - 1];
    x = px[count - 1] + tx * (s - ROAD_LENGTH);
    z = pz[count - 1] + tz * (s - ROAD_LENGTH);
  } else {
    let lo = 0;
    let hi = count - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid;
      else hi = mid;
    }
    const f = (s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
    x = px[lo] + (px[hi] - px[lo]) * f;
    z = pz[lo] + (pz[hi] - pz[lo]) * f;
    tx = nx[lo] + (nx[hi] - nx[lo]) * f;
    tz = nz[lo] + (nz[hi] - nz[lo]) * f;
    const length = Math.hypot(tx, tz) || 1;
    tx /= length;
    tz /= length;
  }
  out.x = x - tz * side;
  out.z = z + tx * side;
  out.tx = tx;
  out.tz = tz;
  return out;
}

export function lineAt(s: number): Line {
  const pose = poseAt(s, 0, { x: 0, z: 0, tx: 0, tz: 1 });
  return { x: pose.x, z: pose.z, tx: pose.tx, tz: pose.tz };
}

/** Metres past a line (negative before it), along the direction of travel. */
export function along(line: Line, x: number, z: number): number {
  return (x - line.x) * line.tx + (z - line.z) * line.tz;
}

/** Metres to the driver's right of the middle of a line. */
export function across(line: Line, x: number, z: number): number {
  return -(x - line.x) * line.tz + (z - line.z) * line.tx;
}

/** Samples searched either side of the hint: more than the rover covers in a second. */
const WINDOW = 28;
/** Further than this from the nearest sample in the window, the whole line is searched again. */
const LOST = 40;

function nearest(x: number, z: number, from: number, to: number): number {
  let best = from;
  let bestD = Infinity;
  for (let i = from; i <= to; i++) {
    const dx = x - px[i];
    const dz = z - pz[i];
    const d = dx * dx + dz * dz;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/**
 * Where (x, z) is on the course. `hint` is the index a previous call returned (-1: search the
 * whole line). No allocation.
 */
export function locate(x: number, z: number, hint: number, out: Fix): Fix {
  let i: number;
  if (hint < 0) {
    i = nearest(x, z, 0, count - 1);
  } else {
    i = nearest(x, z, Math.max(0, hint - WINDOW), Math.min(count - 1, hint + WINDOW));
    const dx = x - px[i];
    const dz = z - pz[i];
    if (dx * dx + dz * dz > LOST * LOST) i = nearest(x, z, 0, count - 1);
  }
  // The segment before or after the nearest sample, whichever the point projects onto.
  let a = i;
  if (i > 0) {
    const ax = px[i] - px[i - 1];
    const az = pz[i] - pz[i - 1];
    if ((x - px[i]) * ax + (z - pz[i]) * az < 0) a = i - 1;
  }
  if (a >= count - 1) a = count - 2;
  const sx = px[a + 1] - px[a];
  const sz = pz[a + 1] - pz[a];
  const length = Math.hypot(sx, sz) || 1;
  const ux = sx / length;
  const uz = sz / length;
  let t = (x - px[a]) * ux + (z - pz[a]) * uz;
  // Only the two ends run on; in between a point belongs to its own segment.
  if (a > 0 && t < 0) t = 0;
  if (a < count - 2 && t > length) t = length;
  out.s = cum[a] + t;
  out.side = -(x - px[a]) * uz + (z - pz[a]) * ux;
  out.index = a;
  return out;
}

/* ---------------------------------------------------------------- stations */

/**
 * What stands where, in metres along the line. The canyon is the terrain's: its east ramp runs
 * from about 12 to 73, its floor is level from there to about 199, and its west ramp climbs out
 * by 260 (measured on the built ground).
 */
export const AT = {
  /** Where the rover is held for the countdown, and the gantry just ahead of it. */
  mark: -10.6,
  gantry: -5.4,
  /** The floor of the canyon, between the feet of its two ramps. */
  floorIn: 73,
  floorOut: 199,
  /** Rock falls: the first comes off the left wall, the second off the right. */
  fallA: 85.5,
  fallB: 120,
  arch: 132,
  squeeze: 144.5,
  /** The foot of the jump; its lip is JUMP.length further on. */
  jump: 153.6,
  /** A boost refill on the outside of the last bend of the floor, before the climb out. */
  refillFloor: 180,
  /** Where the west ramp reaches the plain. */
  crest: 258,
  /** The second refill, off the track on the plain, where the first reserve runs out. */
  refillPlain: 272,
  /** The finish: the line, and the gate that stands just behind it. */
  finish: 400.5,
  finishGate: 403,
} as const;

/** The rock ledge across the floor: a rise of `height` over `length`, then `back` down again. */
export const JUMP = { length: 3.4, height: 0.36, back: 1.3 } as const;

/** Half the gap of the squeeze, and half the clear span under the arch. */
export const SQUEEZE_HALF = 3.25;
export const ARCH_HALF = 4.6;

export interface GateDef {
  s: number;
  /** Beams stand this far either side of the line, and the gate counts out to `reach`. */
  half: number;
  reach: number;
}

/** The checkpoints, in the order they must be passed. */
export const GATES: readonly GateDef[] = [
  { s: 44, half: 7.2, reach: 10 },
  { s: 105, half: 7.2, reach: 10 },
  { s: AT.arch, half: ARCH_HALF - 0.25, reach: ARCH_HALF + 0.6 },
  { s: 172, half: 7.2, reach: 10 },
  { s: 228, half: 7.2, reach: 10 },
  { s: 296, half: 6, reach: 10 },
  { s: 352, half: 6, reach: 10 },
];

/** The finish counts this far either side of the line. */
export const FINISH_REACH = 8;
