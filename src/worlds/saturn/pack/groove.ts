/**
 * The groove of "Play the ring", as numbers: where the line runs, how the playhead moves down
 * it, and where each note lies. Pure: no engine code.
 *
 * THE LINE. It starts on the main band just west of the raft and runs clockwise round the
 * planet for about 480 m:
 *   1  along the main band, swinging across its lanes, then turning in towards the planet;
 *   2  over the inner gap in one hop, on to the dusky inner band, which it follows through
 *      the planet's shadow;
 *   3  back over the gap in a second hop and along the main band, out of the shadow, to its
 *      end across the outer gap from the Ringkeepers' camp.
 * On a band the line is a smooth curve through a few knots (a bearing, a distance from the
 * centre, and the angle it leaves the ring's own curve at). Over a gap it is the straight
 * line a hopping rover flies, exactly as long as the playhead takes two seconds over.
 *
 * THE PLAYHEAD. It spins up like a record (from rest to 12 m/s in three seconds, slower than
 * the rover can), then runs at 12 m/s rising evenly to 15. Every note is laid where the
 * playhead is on a beat, a second apart with a few half beats, and each hop lies between two
 * beats that are two seconds apart: the take-off and the landing, whose note is the bass.
 *
 * The knots' bearings at the two take-offs and at the end are solved here, so that the line
 * is as long as the beats need: change a radius or an angle and the notes still fall on the beat.
 */
import { BANDS } from '../ground';
import { CX, CZ, RAD, bearingOf, polar, radiusOf } from './layout';

/** Seconds a hop keeps the rover in the air on this world (a 3 m hop under gravity -6). */
export const AIR = 2;
/** The spin-up: seconds, and the acceleration that takes the playhead to its cruising speed in them. */
const SPIN = { seconds: 3, accel: 4 } as const;
/** Cruising speed at the start of the cruise and at its end, m/s, and how long the cruise lasts, seconds. */
const CRUISE = { from: 12, to: 15, seconds: 34.5 } as const;

/** Metres the playhead has run `time` seconds after the start. */
export function playheadAt(time: number): number {
  if (time <= 0) return 0;
  if (time <= SPIN.seconds) return 0.5 * SPIN.accel * time * time;
  const t = Math.min(time - SPIN.seconds, CRUISE.seconds);
  return 0.5 * SPIN.accel * SPIN.seconds * SPIN.seconds + CRUISE.from * t + (0.5 * (CRUISE.to - CRUISE.from) * t * t) / CRUISE.seconds;
}

/** Its speed then, m/s. */
export function playheadSpeed(time: number): number {
  if (time <= 0) return 0;
  if (time <= SPIN.seconds) return SPIN.accel * time;
  const t = Math.min(time - SPIN.seconds, CRUISE.seconds);
  return CRUISE.from + ((CRUISE.to - CRUISE.from) * t) / CRUISE.seconds;
}

/** When the song is over: the playhead has reached the end of the groove. */
export const SONG_SECONDS = SPIN.seconds + CRUISE.seconds;

/** A knot of the line on a band: bearing (degrees), distance from the centre, and the angle to the ring's own curve (degrees, outward positive). */
interface Knot {
  b: number;
  r: number;
  a: number;
}

export interface GroovePoint {
  x: number;
  z: number;
  /** Metres along the groove from the start line. */
  s: number;
  /** Over a gap: the line a hop flies. */
  air: boolean;
}

export type BeadKind = 'note' | 'bass';

export interface Bead {
  x: number;
  z: number;
  s: number;
  /** Seconds after the start at which the playhead is on it. */
  time: number;
  /** Degree of the outpost's scale (13 is A4, five to the octave). */
  degree: number;
  kind: BeadKind;
}

export interface Hop {
  /** The take-off bar and the landing mark, and the playhead's times there. */
  takeoff: { x: number; z: number; s: number; time: number };
  landing: { x: number; z: number; s: number; time: number };
  /** Unit direction of the flight. */
  dx: number;
  dz: number;
}

export interface Groove {
  /** The line, a point about every metre. */
  readonly points: readonly GroovePoint[];
  readonly length: number;
  readonly beads: readonly Bead[];
  readonly hops: readonly Hop[];
  /** Where the rover is set down for the countdown, and the way it faces. */
  readonly start: { x: number; z: number; heading: number };
  /** Bearing of the last point: where the song ends. */
  readonly endBearing: number;
}

/** The tangent of clockwise travel and the outward direction at a bearing. */
function frame(bearing: number): { tx: number; tz: number; ox: number; oz: number } {
  const a = bearing * RAD;
  return { tx: Math.cos(a), tz: Math.sin(a), ox: Math.sin(a), oz: -Math.cos(a) };
}

/** A smooth leg between two knots (a cubic in the distance from the centre), sampled every tenth of a degree. */
function leg(from: Knot, to: Knot, out: { x: number; z: number; air: boolean }[]): void {
  const span = to.b - from.b;
  const m0 = Math.tan(from.a * RAD) * from.r * RAD * span;
  const m1 = Math.tan(to.a * RAD) * to.r * RAD * span;
  const steps = Math.max(2, Math.ceil(span / 0.1));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const t2 = t * t;
    const t3 = t2 * t;
    const r = (2 * t3 - 3 * t2 + 1) * from.r + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * to.r + (t3 - t2) * m1;
    const [x, z] = polar(from.b + span * t, r);
    out.push({ x, z, air: false });
  }
}

/**
 * The knot `metres` before a take-off bar, on the straight line through it: the line runs
 * straight up to a bar, so a hop pressed a little early still flies the same way.
 */
function runUp(bar: Knot, metres: number): Knot {
  const f = frame(bar.b);
  const cos = Math.cos(bar.a * RAD);
  const sin = Math.sin(bar.a * RAD);
  const [x0, z0] = polar(bar.b, bar.r);
  const x = x0 - (f.tx * cos + f.ox * sin) * metres;
  const z = z0 - (f.tz * cos + f.oz * sin) * metres;
  const b = bearingOf(x, z);
  // The same line, seen from further back round the ring: there it lies that much more inward of the ring's own curve.
  return { b, r: radiusOf(x, z), a: bar.a - (bar.b - b) };
}

/** The straight flight of a hop from a knot, `length` metres long. Returns the knot it lands on. */
function flight(from: Knot, length: number, out: { x: number; z: number; air: boolean }[]): Knot {
  const f = frame(from.b);
  const cos = Math.cos(from.a * RAD);
  const sin = Math.sin(from.a * RAD);
  const dx = f.tx * cos + f.ox * sin;
  const dz = f.tz * cos + f.oz * sin;
  const [x0, z0] = polar(from.b, from.r);
  const steps = Math.ceil(length);
  for (let i = 1; i <= steps; i++) out.push({ x: x0 + (dx * length * i) / steps, z: z0 + (dz * length * i) / steps, air: i < steps });
  const x = x0 + dx * length;
  const z = z0 + dz * length;
  const b = bearingOf(x, z);
  const g = frame(b);
  return { b: b < from.b ? b + 360 : b, r: radiusOf(x, z), a: Math.atan2(dx * g.ox + dz * g.oz, dx * g.tx + dz * g.tz) / RAD };
}

function lengthOf(points: readonly { x: number; z: number }[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  return total;
}

/** The bearing in [low, high] at which `build(bearing)` is `target` metres long (it grows with the bearing). */
function solve(low: number, high: number, target: number, build: (bearing: number) => number): number {
  let a = low;
  let b = high;
  for (let i = 0; i < 40; i++) {
    const middle = (a + b) / 2;
    if (build(middle) < target) a = middle;
    else b = middle;
  }
  return (a + b) / 2;
}

/* ---------------------------------------------------------------- the song */

/** The beats, in seconds of cruise (after the spin-up). */
const BEAT = {
  first: [1, 2, 3, 4, 5, 5.5, 6, 7, 8, 9, 10, 11, 12],
  takeoff1: 13,
  inner: [16, 17, 18, 19, 20, 21],
  takeoff2: 22,
  last: [25, 26, 27, 28, 29, 30, 31, 32, 32.5, 33, 34],
} as const;

/**
 * The tune, in the outpost's scale over Saturn's A: up the main band, low and slow through
 * the shadow, and climbing out of it to the octave. One degree per beat above.
 */
const TUNE = {
  first: [13, 14, 15, 16, 15, 14, 13, 12, 13, 14, 15, 16, 17],
  bass1: 8,
  inner: [11, 12, 13, 12, 11, 10],
  bass2: 11,
  last: [13, 15, 16, 18, 17, 16, 15, 16, 17, 18, 20],
} as const;

const START_BEARING = 194.5;
/** The rover waits this far behind the line, so the playhead starts in front of its nose. */
const START_BACK = 5;

function build(): Groove {
  const cruise = (beat: number): number => playheadAt(SPIN.seconds + beat);
  const raw: { x: number; z: number; air: boolean }[] = [];
  const main = (BANDS.main[0] + BANDS.main[1]) / 2;

  // 1: the main band. The last knot is the take-off bar, a metre and a half short of the edge.
  const first: Knot[] = [
    { b: START_BEARING, r: main, a: 0 },
    { b: 207.5, r: 189.5, a: 0 },
    { b: 222, r: 177, a: 0 },
    { b: 234.5, r: 185.5, a: 0 },
  ];
  const [x0, z0] = polar(first[0].b, first[0].r);
  const head = (takeoff: Knot): { x: number; z: number; air: boolean }[] => {
    const out = [{ x: x0, z: z0, air: false }];
    for (let i = 1; i < first.length; i++) leg(first[i - 1], first[i], out);
    leg(first[first.length - 1], runUp(takeoff, 10), out);
    leg(runUp(takeoff, 10), takeoff, out);
    return out;
  };
  const bar1 = (b: number): Knot => ({ b, r: BANDS.main[0] + 1.4, a: -31 });
  const b1 = solve(242, 262, cruise(BEAT.takeoff1), (b) => lengthOf(head(bar1(b))));
  const takeoff1 = bar1(b1);
  raw.push(...head(takeoff1));
  const mark1 = raw.length - 1;
  const landing1 = flight(takeoff1, cruise(BEAT.takeoff1 + AIR) - cruise(BEAT.takeoff1), raw);
  const land1 = raw.length - 1;

  // 2: the inner band, through the planet's shadow.
  const inner = (takeoff: Knot): { x: number; z: number; air: boolean }[] => {
    const span = takeoff.b - landing1.b;
    const out: { x: number; z: number; air: boolean }[] = [];
    const knots: Knot[] = [landing1, { b: landing1.b + span * 0.3, r: 155.2, a: 0 }, { b: landing1.b + span * 0.54, r: 155.4, a: 0 }, runUp(takeoff, 8), takeoff];
    for (let i = 1; i < knots.length; i++) leg(knots[i - 1], knots[i], out);
    return out;
  };
  const bar2 = (b: number): Knot => ({ b, r: BANDS.inner[1] - 1.2, a: 24 });
  const before2 = lengthOf(raw);
  const b2 = solve(landing1.b + 20, landing1.b + 50, cruise(BEAT.takeoff2) - before2, (b) => {
    const out = inner(bar2(b));
    return lengthOf(out) + Math.hypot(out[0].x - raw[land1].x, out[0].z - raw[land1].z);
  });
  const takeoff2 = bar2(b2);
  raw.push(...inner(takeoff2));
  const mark2 = raw.length - 1;
  const landing2 = flight(takeoff2, cruise(BEAT.takeoff2 + AIR) - cruise(BEAT.takeoff2), raw);
  const land2 = raw.length - 1;

  // 3: the main band again, out into the sun, to the end.
  const tail = (end: number): { x: number; z: number; air: boolean }[] => {
    const span = end - landing2.b;
    const out: { x: number; z: number; air: boolean }[] = [];
    const knots: Knot[] = [
      landing2,
      { b: landing2.b + span * 0.34, r: 187.5, a: 0 },
      { b: landing2.b + span * 0.64, r: 180.5, a: 0 },
      { b: landing2.b + span * 0.9, r: 186, a: 0 },
      { b: end, r: 186, a: 0 },
    ];
    for (let i = 1; i < knots.length; i++) leg(knots[i - 1], knots[i], out);
    return out;
  };
  const before3 = lengthOf(raw);
  const total = playheadAt(SONG_SECONDS);
  const b3 = solve(landing2.b + 30, landing2.b + 70, total - before3, (b) => {
    const out = tail(b);
    return lengthOf(out) + Math.hypot(out[0].x - raw[land2].x, out[0].z - raw[land2].z);
  });
  raw.push(...tail(b3));

  // Measure it, then lay a point every metre.
  const along: number[] = [0];
  for (let i = 1; i < raw.length; i++) along.push(along[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z));
  const length = along[along.length - 1];
  const at = (s: number): { x: number; z: number; air: boolean } => {
    let low = 0;
    let high = along.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (along[middle] <= s) low = middle;
      else high = middle;
    }
    const span = along[high] - along[low];
    const t = span > 0 ? Math.min(1, Math.max(0, (s - along[low]) / span)) : 0;
    return { x: raw[low].x + (raw[high].x - raw[low].x) * t, z: raw[low].z + (raw[high].z - raw[low].z) * t, air: raw[high].air };
  };
  const points: GroovePoint[] = [];
  const count = Math.round(length);
  for (let i = 0; i <= count; i++) {
    const s = (length * i) / count;
    points.push({ ...at(s), s });
  }

  const beads: Bead[] = [];
  const note = (beat: number, degree: number, kind: BeadKind): void => {
    const s = cruise(beat);
    const p = at(s);
    beads.push({ x: p.x, z: p.z, s, time: SPIN.seconds + beat, degree, kind });
  };
  BEAT.first.forEach((beat, i) => note(beat, TUNE.first[i], 'note'));
  note(BEAT.takeoff1 + AIR, TUNE.bass1, 'bass');
  BEAT.inner.forEach((beat, i) => note(beat, TUNE.inner[i], 'note'));
  note(BEAT.takeoff2 + AIR, TUNE.bass2, 'bass');
  BEAT.last.forEach((beat, i) => note(beat, TUNE.last[i], 'note'));

  const hop = (mark: number, land: number, beat: number): Hop => {
    const a = raw[mark];
    const b = raw[land];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    return {
      takeoff: { x: a.x, z: a.z, s: along[mark], time: SPIN.seconds + beat },
      landing: { x: b.x, z: b.z, s: along[land], time: SPIN.seconds + beat + AIR },
      dx: (b.x - a.x) / d,
      dz: (b.z - a.z) / d,
    };
  };

  const f = frame(START_BEARING);
  return {
    points,
    length,
    beads,
    hops: [hop(mark1, land1, BEAT.takeoff1), hop(mark2, land2, BEAT.takeoff2)],
    start: { x: x0 - f.tx * START_BACK, z: z0 - f.tz * START_BACK, heading: Math.atan2(-f.tx, -f.tz) },
    endBearing: bearingOf(raw[raw.length - 1].x, raw[raw.length - 1].z),
  };
}

let made: Groove | null = null;

/** The groove, worked out on first use. */
export function groove(): Groove {
  made ??= build();
  return made;
}

/** Where the rover waits for the countdown: what the raft's signs and its lead-in point at. */
export const GROOVE_START = ((): { x: number; z: number } => {
  const f = frame(START_BEARING);
  const [x, z] = polar(START_BEARING, (BANDS.main[0] + BANDS.main[1]) / 2);
  return { x: x - f.tx * START_BACK, z: z - f.tz * START_BACK };
})();

/**
 * The lead-in: the lit line across the raft's deck from beside the lane, where a rover that
 * has just arrived stands, to the start. A curve of points a metre or so apart.
 */
export function leadIn(): { x: number; z: number }[] {
  const f = frame(START_BEARING);
  const ax = CX - 6.4;
  const az = CZ + 205.2;
  const c1x = ax - 15;
  const c1z = az;
  const c2x = GROOVE_START.x - f.tx * 17;
  const c2z = GROOVE_START.z - f.tz * 17;
  const out: { x: number; z: number }[] = [];
  const steps = 44;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({
      x: u * u * u * ax + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * GROOVE_START.x,
      z: u * u * u * az + 3 * u * u * t * c1z + 3 * u * t * t * c2z + t * t * t * GROOVE_START.z,
    });
  }
  return out;
}

/**
 * The course as ground to keep bare, as a distance: metres from (x, z) to the edge of a strip
 * `halfWidth` either side of the line (where it runs on a band, and its start with room to
 * line up on), 0 or less on it, 16 where the line is nowhere near. A fence asks this hundreds
 * of times a cell, so it does not measure against the whole line: the groove runs steadily
 * clockwise, so the stretch nearest a point is the one at the point's own bearing.
 */
export function courseGap(halfWidth: number): (x: number, z: number) => number {
  const g = groove();
  const points = g.points;
  const FAR = 16;
  /** Table step, degrees, and how far either side of the nearest-in-bearing point the line is searched, points (metres). */
  const STEP = 0.25;
  const SEARCH = 14;
  const first = bearingOf(points[0].x, points[0].z) - 3;
  const last = g.endBearing + 3;
  const slots = Math.ceil((last - first) / STEP) + 1;
  const table = new Int16Array(slots);
  let at = 0;
  for (let slot = 0; slot < slots; slot++) {
    const bearing = first + slot * STEP;
    while (at + 1 < points.length && bearingOf(points[at + 1].x, points[at + 1].z) <= bearing) at++;
    table[slot] = at;
  }
  const sx = GROOVE_START.x;
  const sz = GROOVE_START.z;
  const ex = points[0].x - sx;
  const ez = points[0].z - sz;
  const startLength = ex * ex + ez * ez;
  return (x, z) => {
    const bearing = bearingOf(x, z);
    if (bearing < first || bearing > last) return FAR;
    const middle = table[Math.min(slots - 1, Math.max(0, Math.round((bearing - first) / STEP)))];
    let best = FAR + halfWidth;
    const to = Math.min(points.length - 1, middle + SEARCH);
    for (let i = Math.max(0, middle - SEARCH); i <= to; i++) {
      const point = points[i];
      if (point.air) continue;
      const d = Math.hypot(x - point.x, z - point.z);
      if (d < best) best = d;
    }
    let gap = best - halfWidth;
    if (middle < SEARCH) {
      // The start: from where the rover waits to the line, a little wider.
      const t = Math.min(1, Math.max(0, ((x - sx) * ex + (z - sz) * ez) / startLength));
      gap = Math.min(gap, Math.hypot(x - (sx + ex * t), z - (sz + ez * t)) - halfWidth - 1.5);
    }
    return Math.min(FAR, gap);
  };
}
