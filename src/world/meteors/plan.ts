/**
 * The numbers and the laws of a meteor shower (see ./index.ts for what a shower is): what an
 * impact does at a distance, the line a rover is driving and where it will be when a rock
 * lands, when the rocks of a shower land, the plane a ring of light is laid on, and every
 * string the readout shows.
 *
 * WHY IT STANDS APART. One law says how hard a landing is felt at a distance, and the push,
 * the camera, the sky, the sound and the scripted checks all read it here (`share`, `blow`,
 * `kick`, `shakeAt`): what the table says is what the rover gets. And the aim is arithmetic on
 * flat ground that a check, or a Monte Carlo outside the game, can run by itself.
 *
 * THE RULES IT KEEPS. Pure: no three, no engine, no context; nothing here allocates when it is
 * called (every result is written to an object the caller hands in). The two margins the
 * terrain's store shares are the contract's (FRESH.berth, FRESH.discs), not copies.
 *
 * Every number is reckoned from the rover's own (vehicle/tuning.ts: a push is clamped to
 * 40 m/s², a standing rover is held against 6 m/s² along the ground) and from a Monte Carlo of
 * the aim on flat ground. Reckoned, not driven.
 *
 * DEBUG: none of its own. `window.__zemanister.systems['moon:meteors'].debug.kick(distance,
 * big)` is `kick`, and `.ahead` is the lane's `ahead`.
 */
import type { ShowerDef } from '../../contract/meteors';
import type { Random } from '../terrain/noise';

/** Every common number of a shower. Seconds, metres, m/s, m/s². */
export const METEORS = {
  /** No shower begins within this long of the rover having been placed, nor until the time has been free this long without a break. */
  settle: 20,
  calm: 8,
  /** With the wait run out and no ground for a big rock, a shower begins anyway after this much free time: small rocks and far flashes. */
  patience: 60,
  /** `?meteors=now`: every wait, and the patience. */
  now: 5,
  /** With this much of the wait left the search for ground begins, round where the rover is heading. */
  arm: 10,
  /** A shower begins only this far outside every place's disc. */
  placeGap: 5,
  /** From the first streak to the first landing; from the last landing to the end. */
  warn: 6,
  tail: 6,
  /** A shower that gives way (a run, a card) is over this long after what was marked has landed. */
  subside: 6,
  /** Any two landings are this far apart, and two big ones this far: never more than one flash in two seconds. */
  gap: 2.2,
  bigGap: 7,
  /** The landings of the table are moved by up to this much either way. */
  jitter: 0.4,
  /** A rock falls for this long at this speed, from this many degrees up (from, to); the same with reduced motion. */
  fall: 1.6,
  speed: 90,
  fallCalm: 2.4,
  speedCalm: 60,
  elevation: [38, 52],
  /** A big rock is marked this long before its streak appears. */
  lead: 0.6,
  /** The ring of light: this many crater radii wide when it is lit, closing on the crater; the column over it, metres. */
  ring: 2.2,
  column: 10,
  /** The ring of dust runs out at this speed to this far: when it reaches the rover the rover is thrown. */
  shock: 60,
  shockReach: 70,
  /** Dust: puffs thrown at this speed (from, to) under this share of gravity, alive this long, growing between these radii. */
  dust: { speed: [2.5, 6], gravity: 0.3, life: [2.5, 4.5], size: [0.6, 1.7], big: 28, small: 8 },
  /** Chips: this fast, at full gravity. */
  chips: { speed: [8, 14], big: 16, small: 4 },
  /** The glow in the bowl lasts this long. */
  ember: 8,
  /** The streaks across the sky: one every `from` seconds quickening to one every `to`; with reduced motion one every `calm`. */
  streaks: { from: 0.9, to: 0.35, calm: 2 },
  /** A rock that finds no ground waits this long for some, then falls beyond the horizon; its thump comes this long after its flash. */
  wait: 4,
  farAfter: 0.8,
  /** A rover whose wheels have been off the ground this long is somebody else's. */
  air: 3,
  /** A notice says how far off a big rock landed inside this distance; a phone buzzes inside `buzz`, for this many milliseconds. */
  told: 16,
  buzz: 20,
  buzzMs: 30,
  /** A dig that takes longer than this, twice, switches digging off for the visit, milliseconds. */
  digSlow: 8,
} as const;

/** The aim: where a rock may come down relative to the rover (meteors.md 2.3). */
export const AIM = {
  /** A rover slower than this has no lane. */
  slow: 1,
  /** The lane runs to T times the greater of this share of the rover's speed and the world's boost speed. */
  lane: 1.6,
  /** The bend it is driving is followed up to this turn, rad/s. */
  turn: 0.8,
  /** No big rock within this of the rover as it stands, nor of where it will be; none within `off` of its lane. */
  rover: 12,
  off: 10,
  /** The first big rock of a shower is aimed this far from where the rover will be; the others between these. */
  first: 14,
  others: [12, 22],
  /** Beyond `others[1]` a site is taken only when none nearer passes, out to this. */
  reach: 45,
  /** A site the chase view will have in frame counts as this much nearer its target: the first rock, the others. */
  frame: [2, 6],
  /** A small rock lands between these distances of where the rover will be, and of the rover. */
  small: [8, 40],
  /**
   * A search every `every` seconds, and one this long `before` a big rock is marked. A search
   * tries EVERY spot of a lattice of `grid` metres within `reach` of where the rover will be
   * (some 700 of them), and the lattice lies elsewhere each time. (It was first 48 spots drawn
   * at random, 96 before a mark. Reckoned on the worlds' data with their plants laid out as
   * the game grows them, one spot in seventy can take a bowl beside the Moon's roads and one
   * in five hundred beside Mercury's Rim Run, before a boulder or a lamp is asked: a draw
   * seldom finds the little ground there is; a lattice finds it at nine stops in ten on the
   * Moon's roads, and at one in five out in Mercury's wedges.)
   */
  every: 2,
  before: 1.2,
  grid: 3,
  /** The plants are read out to this far from the search's centre, and a site this far from `ahead` is let go. */
  snapshot: 60,
  /** A ring's ground: every sample within `level` of a plane no steeper than `slope`. */
  level: 0.3,
  slope: 0.25,
  /**
   * A fresh crater keeps from every other crater's centre what the world's own craters keep
   * from one another (terrain/craters.ts, CLEARANCE): this many radii, its own and the other's
   * together, and `apartMore` metres. The bowls and their lips never meet; the thin blankets
   * round them may, as they do all over both worlds. (It was first 2.6 radii and no more.
   * The seeded craters stand on exactly the open ground the roads and the places leave:
   * reckoned on the Moon's data, 95 % of that ground lay within 2.6 radii of one.)
   */
  apart: 1.6,
  apartMore: 1,
  /** No plant within this many radii and `clutterMore` metres; no trunk within the reach and `trunkMore`; nothing solid within the reach and `solidMore`. */
  clutter: 1.5,
  clutterMore: 0.5,
  trunkMore: 2,
  solidMore: 1,
  /** A small rock: this much of the fence, this far outside every disc. */
  smallFence: 2,
  smallDiscs: 6,
  /** The pool: big sites and small ones kept. */
  big: 24,
  smalls: 16,
} as const;

/** What a landing does (meteors.md 2.4). `out`, `up`: m/s² at a share of 1. */
export const BLAST = {
  big: { core: 6, reach: 26, out: 25, up: 28, seconds: 0.3, shake: 0.85, shakeReach: 70, loose: 12, looseSpeed: 6, flash: 0.45 },
  small: { core: 2, reach: 9, out: 16, up: 20, seconds: 0.15, shake: 0.45, shakeReach: 30, loose: 5, looseSpeed: 2.5, flash: 0.15 },
  /** The camera shows trauma squared: the shake falls off by this power, so a landing at the far end of its range still shows. */
  shakePower: 0.75,
  /** The ground shakes out to `reach`: upward only, `most` at the landing, for `seconds` as the ring passes. A big landing's alone. */
  tremor: { most: 12, reach: 70, seconds: 0.1 },
  /** A rover inside the lip and this much when it lands: the blow turned upward. */
  direct: { lip: 1.5, out: 16, up: 29 },
  /** Loose bodies: at most this many, of at most this mass; they go up at this share of their outward speed. */
  bodies: 24,
  mass: 400,
  lift: 0.6,
  /**
   * Furniture within this of a big landing goes over as the ring reaches it, struck at this
   * speed (the highest any kind stands): the nearest `toppled` pieces, no more. What lies
   * fallen is drawn by itself until it is put back (a lamp post one mesh and its shadow, a
   * sign two), and the Moon's busiest view has thirty draw calls to spare: three landings of
   * two pieces are twelve to twenty-four.
   */
  furniture: 16,
  toppled: 2,
  strike: 9,
  /** Reduced motion: this share of every acceleration. */
  calm: 0.5,
  /** How the one push is felt: in full on the wheels, with a lever that turns the nose a little away. */
  grounded: 1,
  lever: 0.2,
} as const;

const clamp01 = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value);

/** How much of a landing is felt `d` metres from it, 1 … 0: all of it inside the core, none beyond the reach. */
export function share(d: number, big: boolean): number {
  const law = big ? BLAST.big : BLAST.small;
  const t = clamp01((d - law.core) / (law.reach - law.core));
  return 1 - t * t * (3 - 2 * t);
}

/** The tremor of a big landing `d` metres off, m/s² upward. */
export function tremorAt(d: number): number {
  return d < BLAST.tremor.reach ? BLAST.tremor.most * (1 - d / BLAST.tremor.reach) : 0;
}

/** The trauma a landing `d` metres off gives the camera, 0 … 1. */
export function shakeAt(d: number, big: boolean): number {
  const law = big ? BLAST.big : BLAST.small;
  return d < law.shakeReach ? law.shake * Math.pow(1 - d / law.shakeReach, BLAST.shakePower) : 0;
}

/**
 * The acceleration a landing gives something `d` metres from it, `since` seconds after its ring
 * of dust reached that thing (m/s²: `out` away from the landing, `up`). The blast for its own
 * length; the tremor of a big one for its own, as the GREATER of the two upward figures, never
 * their sum (the sum would be over what the rover takes). `direct`: the thing was inside the
 * lip when it landed, and the blow is turned upward. `calm`: reduced motion, half of it.
 */
export function blow(d: number, big: boolean, since: number, calm: boolean, direct: boolean, out: { out: number; up: number }): { out: number; up: number } {
  const law = big ? BLAST.big : BLAST.small;
  const k = calm ? BLAST.calm : 1;
  out.out = 0;
  out.up = 0;
  if (!(since >= 0)) return out;
  if (since < law.seconds) {
    const felt = direct ? 1 : share(d, big);
    out.out = (direct ? BLAST.direct.out : law.out * felt) * k;
    out.up = (direct ? BLAST.direct.up : law.up * felt) * k;
  }
  if (big && since < BLAST.tremor.seconds) out.up = Math.max(out.up, tremorAt(d) * k);
  return out;
}

/** The law at a distance, for a check to hold the rover's motion against: what `blow` gives as the ring arrives, and how long the blast lasts. */
export function kick(d: number, big: boolean, calm: boolean, out: { out: number; up: number; seconds: number }): { out: number; up: number; seconds: number } {
  blow(d, big, 0, calm, false, out);
  out.seconds = (big ? BLAST.big : BLAST.small).seconds;
  return out;
}

/** Seconds from a big rock's mark to its landing: the lead and the fall. */
export function markTime(calm: boolean): number {
  return METEORS.lead + fallTime(calm);
}

/** Seconds a rock falls, and how fast. */
export function fallTime(calm: boolean): number {
  return calm ? METEORS.fallCalm : METEORS.fall;
}
export function fallSpeed(calm: boolean): number {
  return calm ? METEORS.speedCalm : METEORS.speed;
}

/* -------------------------------------------------------------------- the lane */

/** The line a rover is driving (see `lane`). */
export interface Lane {
  /** Nine points, x then z, from where the rover is to as far as it could get by the landing. */
  readonly points: Float32Array;
  /** 9, or 0 for a rover that stands: it has no lane. */
  count: number;
  /** Where a rover that holds its line and its speed is when the rock lands (the rover itself, standing). */
  aheadX: number;
  aheadZ: number;
  /** The way it is going there, a unit vector (0, 0 standing). */
  dirX: number;
  dirZ: number;
}

export const LANE_POINTS = 9;

export function createLane(): Lane {
  return { points: new Float32Array(LANE_POINTS * 2), count: 0, aheadX: 0, aheadZ: 0, dirX: 0, dirZ: 0 };
}

/** Where a point `d` metres along a lane lies, and the way the lane runs there (see `lane`). */
const at = { x: 0, z: 0, h: 0 };
function along(px: number, pz: number, heading: number, curve: number, sweep: number, d: number): void {
  // The bend is followed while it turns the lane by no more than `sweep`; from there it runs straight on.
  const bent = Math.abs(curve) > 1e-6 ? Math.min(d, sweep / Math.abs(curve)) : 0;
  let x = px;
  let z = pz;
  let h = heading;
  if (bent > 0) {
    h = heading + curve * bent;
    x += (Math.cos(heading) - Math.cos(h)) / curve;
    z += (Math.sin(h) - Math.sin(heading)) / curve;
  }
  const straight = d - bent;
  at.x = x + Math.sin(h) * straight;
  at.z = z + Math.cos(h) * straight;
  at.h = h;
}

/**
 * The line a rover at (px, pz) is driving, written to `out`: its flat velocity (vx, vz),
 * turning as its bearing has been turning (`turn`, rad/s, held to AIM.turn), as nine points
 * out to `T` times the greater of AIM.lane times its speed and `boost` (the world's boost
 * speed): a rover that speeds up or goes onto boost never runs off the end of its lane, and
 * the bend of a road is followed, not cut. `ahead` is its point at `T` seconds at the speed it
 * has. The bend is kept as a CURVATURE (the same road at any speed) and followed for as far as
 * the rover turns in `T` at AIM.lane times its speed; beyond that the lane runs straight on.
 */
export function lane(px: number, pz: number, vx: number, vz: number, turn: number, T: number, boost: number, out: Lane): Lane {
  const speed = Math.hypot(vx, vz);
  if (!(speed >= AIM.slow)) {
    out.count = 0;
    out.aheadX = px;
    out.aheadZ = pz;
    out.dirX = 0;
    out.dirZ = 0;
    return out;
  }
  const length = T * Math.max(AIM.lane * speed, boost);
  const rate = Math.min(AIM.turn, Math.max(-AIM.turn, Number.isFinite(turn) ? turn : 0));
  const curve = rate / speed;
  const sweep = AIM.turn * T * AIM.lane;
  // A bearing as the rover's heading is one: x is its sine, z its cosine.
  const heading = Math.atan2(vx, vz);
  for (let i = 0; i < LANE_POINTS; i++) {
    along(px, pz, heading, curve, sweep, (length * i) / (LANE_POINTS - 1));
    out.points[i * 2] = at.x;
    out.points[i * 2 + 1] = at.z;
  }
  out.count = LANE_POINTS;
  along(px, pz, heading, curve, sweep, speed * T);
  out.aheadX = at.x;
  out.aheadZ = at.z;
  out.dirX = Math.sin(at.h);
  out.dirZ = Math.cos(at.h);
  return out;
}

/** Metres from (x, z) to a lane, every stretch of it; Infinity where there is none. */
export function laneGap(x: number, z: number, line: Readonly<Lane>): number {
  let best = Infinity;
  const p = line.points;
  for (let i = 0; i < line.count - 1; i++) {
    const ax = p[i * 2];
    const az = p[i * 2 + 1];
    const bx = p[i * 2 + 2] - ax;
    const bz = p[i * 2 + 3] - az;
    const lengthSq = bx * bx + bz * bz;
    const t = lengthSq > 0 ? clamp01(((x - ax) * bx + (z - az) * bz) / lengthSq) : 0;
    const dx = x - ax - bx * t;
    const dz = z - az - bz * t;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/* -------------------------------------------------------------------- the fall */

/**
 * Where a rock that lands at (x, y, z) is `distance` metres before it does: back up the
 * shower's `heading` (the bearing the rocks travel towards, radians) at `elevation` (radians
 * above the level). Written to `out`.
 */
export function fallFrom(x: number, y: number, z: number, heading: number, elevation: number, distance: number, out: { x: number; y: number; z: number }): void {
  const flat = Math.cos(elevation) * distance;
  out.x = x - Math.sin(heading) * flat;
  out.y = y + Math.sin(elevation) * distance;
  out.z = z - Math.cos(heading) * flat;
}

/* ---------------------------------------------------------------- the schedule */

/** One rock of a shower. A live object: the system writes to it, the debug shows it. */
export interface Rock {
  big: boolean;
  /** Where it lands (set when it is marked, a big one; when its streak appears, a small one). */
  x: number;
  y: number;
  z: number;
  /** Its crater's radius (a big one), and what the crater will be: its depth and lip. */
  radius: number;
  depth: number;
  rim: number;
  /** Seconds on the shower's clock at which it lands. */
  lands: number;
  /** Metres from `ahead` it is aimed at; metres from `ahead` it stood when it was marked. */
  target: number;
  aimed: number;
  /** What its ring stands on: the height at its centre and the two slopes; `lift`: how far the ring is raised off that plane. */
  plane: { y: number; sx: number; sz: number };
  lift: number;
  /** Seconds it has waited for ground. */
  waited: number;
  state: 'due' | 'marked' | 'falling' | 'landed' | 'far';
}

/** The most rocks a shower has (worlds/check.ts holds a world's table to 4 big and 8 small). */
export const ROCKS_MOST = 12;

export function createRock(): Rock {
  return { big: false, x: 0, y: 0, z: 0, radius: 0, depth: 0, rim: 0, lands: 0, target: 0, aimed: 0, plane: { y: 0, sx: 0, sz: 0 }, lift: 0, waited: 0, state: 'due' };
}

/** When the rocks of the two tables land, seconds on the shower's clock (meteors.md 2.11), by "big:small". */
const LANDINGS: Readonly<Record<string, { big: readonly number[]; small: readonly number[] }>> = {
  '3:6': { big: [11.5, 19.0, 26.5], small: [6.0, 8.3, 14.0, 16.3, 21.8, 24.0] },
  '2:5': { big: [11.0, 19.0], small: [6.0, 8.3, 13.6, 16.0, 22.0] },
};

/**
 * The same for any other pair of counts, by the rule the two tables were laid out with: rounds
 * of two small rocks and a big one, 7.5 s a round, and the small ones left over after the last
 * big one. Reckoned, not driven.
 */
function landingAt(index: number, bigs: number, big: boolean): number {
  const bigAt = (round: number): number => METEORS.warn + 5.5 + 7.5 * round;
  if (big) return bigAt(index);
  if (bigs === 0) return METEORS.warn + 2.3 * index;
  const round = Math.floor(index / 2);
  if (round >= bigs) return bigAt(bigs - 1) + 3 + 2.5 * (index - 2 * bigs);
  return (round === 0 ? METEORS.warn : bigAt(round - 1) + 2.5) + (index % 2) * 2.3;
}

/**
 * Lay out a shower: its rocks into `out` (from the first, in the order they land), each with
 * when it lands and, a big one, how far from `ahead` it is aimed. The table's times are moved
 * by up to METEORS.jitter either way, the gaps kept (METEORS.gap, bigGap), and none lands
 * before the warning is out. Returns how many rocks there are.
 */
export function schedule(def: Readonly<ShowerDef>, random: Random, out: Rock[]): number {
  const bigs = Math.max(0, Math.min(4, Math.floor(def.big)));
  const smalls = Math.max(0, Math.min(8, Math.floor(def.small)));
  const table = LANDINGS[`${bigs}:${smalls}`];
  let count = 0;
  for (let i = 0; i < bigs + smalls && count < out.length; i++) {
    const big = i < bigs;
    const index = big ? i : i - bigs;
    const rock = out[count++];
    rock.big = big;
    rock.lands = (table ? (big ? table.big[index] : table.small[index]) : landingAt(index, bigs, big)) + (random() - 0.5) * 2 * METEORS.jitter;
    // The first big rock of a shower: a hop and a shove, every time the ground allows. The others between the two.
    rock.target = big ? (index === 0 ? AIM.first : AIM.others[0] + random() * (AIM.others[1] - AIM.others[0])) : 0;
    rock.aimed = 0;
    rock.radius = big ? def.radius[0] + random() * (def.radius[1] - def.radius[0]) : 0;
    rock.depth = 0;
    rock.rim = 0;
    rock.x = rock.y = rock.z = 0;
    rock.plane.y = rock.plane.sx = rock.plane.sz = 0;
    rock.lift = 0;
    rock.waited = 0;
    rock.state = 'due';
  }
  // In the order they land (an insertion sort: a dozen at the most, and nothing is made).
  for (let i = 1; i < count; i++) {
    for (let j = i; j > 0 && out[j].lands < out[j - 1].lands; j--) {
      const swap = out[j];
      out[j] = out[j - 1];
      out[j - 1] = swap;
    }
  }
  let last = METEORS.warn - METEORS.gap;
  let lastBig = -Infinity;
  for (let i = 0; i < count; i++) {
    const rock = out[i];
    rock.lands = Math.max(rock.lands, last + METEORS.gap, rock.big ? lastBig + METEORS.bigGap : 0);
    last = rock.lands;
    if (rock.big) lastBig = rock.lands;
  }
  return count;
}

/* ------------------------------------------------------------------- the plane */

/** A plane through samples of the ground (see `fitPlane`). */
export interface Plane {
  /** The height at the centre and the two slopes: height(dx, dz) = y + sx dx + sz dz. */
  y: number;
  sx: number;
  sz: number;
  /** The most any sample stands above the plane, and the most any stands off it either way. */
  over: number;
  off: number;
}

/**
 * The plane of least squares through `count` samples of the ground, each three numbers of
 * `samples`: metres east and south of the centre, and the height there. Written to `out`.
 */
export function fitPlane(samples: Float32Array, count: number, out: Plane): Plane {
  let mx = 0;
  let mz = 0;
  let my = 0;
  for (let i = 0; i < count; i++) {
    mx += samples[i * 3];
    mz += samples[i * 3 + 1];
    my += samples[i * 3 + 2];
  }
  mx /= count;
  mz /= count;
  my /= count;
  let xx = 0;
  let zz = 0;
  let xz = 0;
  let xy = 0;
  let zy = 0;
  for (let i = 0; i < count; i++) {
    const dx = samples[i * 3] - mx;
    const dz = samples[i * 3 + 1] - mz;
    const dy = samples[i * 3 + 2] - my;
    xx += dx * dx;
    zz += dz * dz;
    xz += dx * dz;
    xy += dx * dy;
    zy += dz * dy;
  }
  const det = xx * zz - xz * xz;
  out.sx = det > 1e-9 ? (xy * zz - zy * xz) / det : 0;
  out.sz = det > 1e-9 ? (zy * xx - xy * xz) / det : 0;
  out.y = my - out.sx * mx - out.sz * mz;
  out.over = 0;
  out.off = 0;
  for (let i = 0; i < count; i++) {
    const gap = samples[i * 3 + 2] - (out.y + out.sx * samples[i * 3] + out.sz * samples[i * 3 + 1]);
    if (gap > out.over) out.over = gap;
    if (Math.abs(gap) > out.off) out.off = Math.abs(gap);
  }
  return out;
}

/* ----------------------------------------------------------------- the readout */

/** Every string the readout and the notices can show, made once. */
export const WORDS = {
  title: 'Meteor shower',
  first: 'First rocks',
  bigOnes: 'Big ones',
  nearest: 'Nearest ring',
  none: 'None',
  craters: 'Fresh craters',
  /** The line under the cells, by phase. */
  noteWarning: 'Rings of light mark where the big ones land',
  noteFalling: 'Keep clear of the rings',
  noteClose: 'Too close: drive clear',
  notePassing: 'Passing',
  say: 'Meteor shower. Rocks are coming down round the rover. A ring of light on the ground marks where each big one lands, about two seconds ahead. Keep clear of the rings.',
  passed: 'The shower has passed.',
  direct: 'Direct hit',
  stay: 'Fresh craters stay. They will be here next time.',
} as const;

/** "0 s" … "10 s". */
export const SECONDS: readonly string[] = Array.from({ length: 11 }, (_unused, seconds) => `${seconds} s`);
/** "0 m" … "70 m": no ring is told of further off than a landing is felt. */
export const METRES: readonly string[] = Array.from({ length: 71 }, (_unused, metres) => `${metres} m`);
/** "0" … "24": no ground keeps more fresh craters. */
export const COUNTS: readonly string[] = Array.from({ length: 25 }, (_unused, count) => String(count));
/** "1 of 3": the big rock in hand of those of a shower, by [of][index]. */
export const OF: readonly (readonly string[])[] = Array.from({ length: 5 }, (_unused, of) => Array.from({ length: of + 1 }, (_inner, index) => `${index} of ${of}`));
/** "The shower has passed. 3 fresh craters.", by how many were dug. */
export const PASSED: readonly string[] = Array.from({ length: 5 }, (_unused, dug) => (dug === 0 ? WORDS.passed : `${WORDS.passed} ${dug} fresh crater${dug === 1 ? '' : 's'}.`));
/** The same with "Fresh craters stay…" after it: the two in ONE notice, since a notice replaces the one on show (ui/toasts.ts). */
export const STAYED: readonly string[] = PASSED.map((line) => `${line} ${WORDS.stay}`);
/** "A rock landed 14 metres away", by the metres. */
export const LANDED: readonly string[] = Array.from({ length: METEORS.told + 1 }, (_unused, metres) => `A rock landed ${metres} metre${metres === 1 ? '' : 's'} away`);
