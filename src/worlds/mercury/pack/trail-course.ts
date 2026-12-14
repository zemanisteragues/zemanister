/**
 * The memory trail, as numbers: where its line runs and where its stones stand.
 *
 * THE GROUND. The trail keeps to the one stretch of free ground beside the station: a crescent
 * round the east side of its disc, on the day side, from the south-east (where the chapter
 * boards stand, just inside the disc) to the north-east, where the dial begins. It is hemmed
 * in on every side: by the station's disc, by the mirror field, by the berth of the last ray,
 * by the dial, by the inner verge of the Rim Run and by six craters. So the line is drawn
 * through knots, not worked out, and every knot was chosen against the crater field as built:
 * no bowl has its middle within 1.6 of its radius of the bare strip, which is what leaves the
 * whole field where it was (a strip that blocks one bowl moves every bowl placed after it).
 * Move a knot and look at the craters again.
 *
 * THE STONES. However many milestones the content holds, the trail is the same length: the
 * stones are spread evenly along it, the first a little way past the sign and the last a
 * little way short of the closing cairn. Twelve stand about five metres apart, which is as
 * close as the kit stands its card boards; three stand some thirty metres apart, with a file
 * of ground lights between them.
 *
 * Pure numbers: no engine code, so the world's data (places.ts) reads it too.
 */
import type { ClearStrip } from '../../../contract/ground';
import { CENTERS } from '../../layout';

const [CX, CZ] = CENTERS.mercury;

/** Metres either side of the line that stay bare: a rover's width and the stone beside each pad. */
export const TRAIL_HALF = 2.5;

/** The middle of the station's disc: the stones stand on its side of the line. */
const STATION: readonly [number, number] = [CX, CZ + 96];

/** The knots of the line, metres east and south of the Gnomon, from the sign to the closing cairn. */
const KNOTS: readonly (readonly [number, number])[] = [
  [30, 119.2],
  [35.5, 117],
  [39.6, 112.6],
  [38.6, 106.8],
  [36.9, 101],
  // The neck between the station's disc and the mirror field: eight metres wide.
  [36.3, 94],
  [36.4, 87.6],
  [38.6, 82.6],
  [41.8, 79.2],
  [42, 76.3],
  [38.4, 74.2],
  [32.6, 72.2],
  [27.2, 69],
  [22, 66.2],
];

/** Metres between two points of the sampled line. */
const SAMPLE = 0.25;

interface Sample {
  x: number;
  z: number;
  /** Metres along the line from its start. */
  s: number;
}

/** The line through the knots (a Catmull-Rom curve), a point every quarter of a metre, in scene coordinates. */
function sampleLine(): Sample[] {
  const knot = (i: number): readonly [number, number] => KNOTS[Math.min(KNOTS.length - 1, Math.max(0, i))];
  const out: Sample[] = [];
  let s = 0;
  const push = (x: number, z: number): void => {
    const last = out[out.length - 1];
    if (last) s += Math.hypot(x - last.x, z - last.z);
    out.push({ x, z, s });
  };
  push(CX + KNOTS[0][0], CZ + KNOTS[0][1]);
  for (let i = 0; i + 1 < KNOTS.length; i++) {
    const [p0, p1, p2, p3] = [knot(i - 1), knot(i), knot(i + 1), knot(i + 2)];
    const steps = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / SAMPLE));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const at = (axis: 0 | 1): number =>
        0.5 * (2 * p1[axis] + (p2[axis] - p0[axis]) * t + (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t2 + (3 * p1[axis] - p0[axis] - 3 * p2[axis] + p3[axis]) * t3);
      push(CX + at(0), CZ + at(1));
    }
  }
  return out;
}

const LINE = sampleLine();

/** Metres from the sign to the closing cairn, along the line. */
export const TRAIL_LENGTH = LINE[LINE.length - 1].s;

/** A point of the line and the way a rover following it faces there (heading of types.ts). */
export interface TrailPoint {
  x: number;
  z: number;
  heading: number;
}

/** The point `s` metres along the line (held at its ends). */
export function trailAt(s: number): TrailPoint {
  const along = Math.min(TRAIL_LENGTH, Math.max(0, s));
  let low = 0;
  let high = LINE.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (LINE[middle].s <= along) low = middle;
    else high = middle;
  }
  const a = LINE[low];
  const b = LINE[high];
  const span = b.s - a.s;
  const t = span > 0 ? (along - a.s) / span : 0;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: Math.atan2(-(b.x - a.x), -(b.z - a.z)) };
}

/** A strip is at most this long: the line is a curve, kept bare as a chain of short straight ones. */
const STRIP = 4;

/**
 * The trail as ground that stays bare: no crater, rock, plant or roaming Sunchaser on the
 * line, round the sign or round the closing cairn.
 */
export function trailStrips(): ClearStrip[] {
  const strips: ClearStrip[] = [];
  const pieces = Math.ceil(TRAIL_LENGTH / STRIP);
  for (let i = 0; i < pieces; i++) {
    const a = trailAt((i / pieces) * TRAIL_LENGTH);
    const b = trailAt(((i + 1) / pieces) * TRAIL_LENGTH);
    strips.push({ id: `memory-trail-${i}`, from: [a.x, a.z], to: [b.x, b.z], halfWidth: TRAIL_HALF });
  }
  strips.push({ id: 'memory-trail-sign', from: [SIGN.x, SIGN.z], to: [SIGN.x, SIGN.z], halfWidth: SIGN_BERTH });
  return strips;
}

/** Something standing beside the line: where, and the way its face looks. */
export interface TrailStand {
  x: number;
  z: number;
  heading: number;
}

/** A place to stop on the trail: the pad on the line, and what stands beside it. */
export interface TrailStop {
  /** Metres along the line. */
  s: number;
  pad: { x: number; z: number };
  stone: TrailStand;
}

/** The stone stands this far from the middle of its pad, metres: the pad, a hand's breadth, and the stone's own foot. */
const STONE_OUT = 2.1;
/** The first stone is this far along the line and the last this far short of its end, metres. */
const FIRST = 7.5;
const LAST = 6.5;
/** The pad of the trailhead, and of the closing cairn: metres from their ends of the line. */
const HEAD_PAD = 2.2;
const END_PAD = 1.3;
/** Metres between two ground lights, and how near a pad's middle one may lie. */
const LIGHT_PITCH = 1.6;
const LIGHT_BERTH = 1.5;

/** Unit vector to the left of travel at a point of the line, turned to the station's side of it. */
function stationSide(point: TrailPoint): [number, number] {
  // forward(heading) is (-sin, -cos); its left is (-cos, sin).
  let lx = -Math.cos(point.heading);
  let lz = Math.sin(point.heading);
  if (lx * (STATION[0] - point.x) + lz * (STATION[1] - point.z) < 0) {
    lx = -lx;
    lz = -lz;
  }
  return [lx, lz];
}

/** A stop `s` metres along the line, its stone on the station's side, facing the pad. */
function stopAt(s: number): TrailStop {
  const point = trailAt(s);
  const [lx, lz] = stationSide(point);
  // A front faces forward(heading): the stone looks back across the pad.
  return { s, pad: { x: point.x, z: point.z }, stone: { x: point.x + lx * STONE_OUT, z: point.z + lz * STONE_OUT, heading: Math.atan2(lx, lz) } };
}

/** The sign's ground: this much round its middle stays bare. */
const SIGN_BERTH = 2.6;

/**
 * The sign at the start: north of the first metres of the line, on the station's side, its
 * face turned to whoever comes over from the chapter boards. The trailhead's pad lies just
 * past its southern end, so the way to it from the station is open.
 */
const SIGN: TrailStand = ((): TrailStand => {
  const x = CX + 30.3;
  const z = CZ + 114.3;
  return { x, z, heading: Math.atan2(-(CX + 6 - x), -(CZ + 112 - z)) };
})();

export interface TrailLayout {
  sign: TrailStand;
  /** The trailhead: the pad beside the sign. */
  head: { x: number; z: number };
  /** One per milestone, in order. */
  stops: TrailStop[];
  /** The closing cairn: its pad on the last metres of the line, the cairn at the very end of it. */
  end: TrailStop;
  /**
   * The ground lights, in runs: run 0 leads from the trailhead to the first stone, run i from
   * stone i - 1 to stone i, and the last from the last stone to the closing cairn.
   */
  runs: { x: number; z: number }[][];
  /** Metres between two stones along the line (the whole line, for fewer than two). */
  spacing: number;
}

/** Where everything of the trail stands for `count` milestones. */
export function trailLayout(count: number): TrailLayout {
  const n = Math.max(0, Math.floor(count));
  const from = FIRST;
  const to = TRAIL_LENGTH - LAST;
  const stops: TrailStop[] = [];
  // One stone stands half-way; more are spread from end to end.
  for (let i = 0; i < n; i++) stops.push(stopAt(n === 1 ? (from + to) / 2 : from + ((to - from) * i) / (n - 1)));

  const last = trailAt(TRAIL_LENGTH);
  const endPad = trailAt(TRAIL_LENGTH - END_PAD);
  // The cairn closes the line: it stands across its end, facing back down it.
  const end: TrailStop = {
    s: TRAIL_LENGTH - END_PAD,
    pad: { x: endPad.x, z: endPad.z },
    stone: { x: last.x - Math.sin(last.heading) * 1.0, z: last.z - Math.cos(last.heading) * 1.0, heading: last.heading + Math.PI },
  };

  const marks = [HEAD_PAD, ...stops.map((stop) => stop.s), end.s];
  const runs: { x: number; z: number }[][] = [];
  for (let i = 0; i + 1 < marks.length; i++) {
    const a = marks[i] + LIGHT_BERTH;
    const b = marks[i + 1] - LIGHT_BERTH;
    const run: { x: number; z: number }[] = [];
    const lights = Math.floor((b - a) / LIGHT_PITCH) + 1;
    // Centred between the two pads, so that the file reads the same from either end.
    const lead = b - a >= 0 ? (b - a - (lights - 1) * LIGHT_PITCH) / 2 : 0;
    for (let k = 0; k < lights && b - a >= 0; k++) {
      const point = trailAt(a + lead + k * LIGHT_PITCH);
      run.push({ x: point.x, z: point.z });
    }
    runs.push(run);
  }

  const head = trailAt(HEAD_PAD);
  return { sign: SIGN, head: { x: head.x, z: head.z }, stops, end, runs, spacing: n > 1 ? (to - from) / (n - 1) : to - from };
}

/** The disc the trail's site covers: everything it builds lies inside. */
export const TRAIL_SITE = ((): { center: readonly [number, number]; radius: number } => {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const point of LINE) {
    x0 = Math.min(x0, point.x);
    x1 = Math.max(x1, point.x);
    z0 = Math.min(z0, point.z);
    z1 = Math.max(z1, point.z);
  }
  const center: readonly [number, number] = [(x0 + x1) / 2, (z0 + z1) / 2];
  let radius = 0;
  for (const point of LINE) radius = Math.max(radius, Math.hypot(point.x - center[0], point.z - center[1]));
  return { center, radius: Math.ceil(radius + 5) };
})();
