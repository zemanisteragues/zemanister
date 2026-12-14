/**
 * The big wave of Earth's south beach, as arithmetic: its numbers, its shape, how fast its
 * crest runs and how long it has to go. Pure: no three, no game, no state of its own. The
 * wave itself (when one comes, what it does and says) is ../wave.ts; what it does to the rover
 * and to what lies loose is ./force.ts; how it is drawn is ./look.ts.
 *
 * ONE SHAPE FOR EVERYTHING. `waveShare` is read by the water's lift (what the rover and loose
 * things float on), by the force, and, as GLSL generated from the same numbers (`WAVE_GLSL`),
 * by the picture: what is drawn is what is felt.
 *
 * THE SHAPE. The wave comes from due south (`FROM`) and travels north. For a scene point,
 * `a` is its metres south of the island's centre, `v` its metres east, `r` its distance from
 * the centre, and `u = crest - a` how far it is AHEAD of the crest (the face is ahead, the
 * back behind). The lift there is `height x profile(u) x taper(v) x spent(r)`:
 *   profile  1 on the crest, falling to nothing `face` metres ahead (9 m: a wall) and `back`
 *            metres behind (30 m: a long back to paddle on);
 *   taper    whole within `half - taper` metres of the middle line, nothing from `half` (72 m);
 *   spent    whole from `spend` (124 m from the centre, the head of the beach) outward, nothing
 *            at `runup` (109 m) and inside. So the wall keeps its 6 m all the way up the sand
 *            (the waterline due south lies beyond 133 m, the deck chairs at 127 m) and is
 *            spent over the last 15 m: 4.9 m at 120 m, 2.7 at 116, 0.6 at 112, nothing at 109.
 * `runup` is 3 m outside the sea's own inner edge (106 m): the lift is nothing before the body
 * of water ends, and the refuge, the port, the pad, the pitch, the meadow and the village all
 * lie inside it.
 *
 * ITS RUN. The crest starts `riseFrom` metres out with no height, is whole by `riseTo`, runs
 * in at `speed`, slows inside `shoal` (150 m) to `slow` by 112 m and whitens as it does
 * (`brokenAt`), and stops at `runup`. From the horn: 8 s of warning, the shoal at about 36 s,
 * the stop at about 41 s, then 4.5 s of wash. With reduced motion (`WAVE.calm`) it is lower
 * and slower and starts nearer, so that it still lands about forty seconds after the horn.
 *
 * RULES IT KEEPS. Nothing here allocates (the lift is asked several times a fixed step and a
 * frame), and nothing here reads anything but its arguments. DEBUG: none of its own; the wave's
 * state and `heightAt` are on `__zemanister.systems['earth:wave'].debug` (../wave.ts).
 *
 * Reckoned, not driven: every number here is the plan's; none has been seen or ridden.
 */
import { CX, CZ } from '../layout';

/** Where it comes from, as the unit vector from the island's centre towards it: due south. It travels the other way. */
export const FROM = { x: 0, z: 1 } as const;

/** The numbers of one sea state: how tall the wall is, how fast its crest runs at sea and at the sand, and where it rises. */
export interface WaveSea {
  /** Metres the crest stands over the still sea. */
  height: number;
  /** Its crest's speed at sea, and where it stops, m/s. */
  speed: number;
  slow: number;
  /** Metres from the centre: where it starts with no height, and where it is whole. */
  riseFrom: number;
  riseTo: number;
}

export const WAVE = {
  /** Metres ahead of the crest and behind it over which the water falls to the still level. */
  face: 9,
  back: 30,
  /** Half its width, and the metres at each end over which it tapers to nothing. */
  half: 72,
  taper: 28,
  /** Metres from the centre: where it starts to slow and whiten, where it starts to be spent, and where it stops with nothing left. */
  shoal: 150,
  spend: 124,
  runup: 109,
  /** Seconds from the horn to the wall beginning to rise, and seconds the water takes to run back once the crest has stopped. */
  lead: 8,
  wash: 4.5,
  /** Seconds of free time to the first wave after the rover first reaches the sand on a visit, and between waves: [least, most]. */
  first: [20, 30],
  every: [150, 240],
  /** The wave as it is, and as it is with reduced motion. */
  normal: { height: 6, speed: 11, slow: 6.5, riseFrom: 460, riseTo: 380 },
  calm: { height: 3.5, speed: 7, slow: 5, riseFrom: 330, riseTo: 270 },
} as const;

/** The crest keeps its sea speed down to the shoal and has its slowest from this far outside the run-up, metres. */
const SLOWEST = 3;

/** The wave as it stands, stepped with the physics (../wave.ts): what the lift, the force and the picture all read. */
export interface WaveState {
  /** Metres from the island's centre to the crest, along the way it comes from. */
  crest: number;
  /** Metres the crest stands over the still sea right now: its height, as far as it has risen and has not run back. 0: no wave. */
  amp: number;
  /** The crest's speed towards the island, m/s; 0 once it has stopped. */
  speed: number;
  /** 0 a swell at sea … 1 a broken bore. */
  broken: number;
  /** The crest has stopped and the water is running back. */
  washing: boolean;
  /** While it washes: the share that has not run back yet, 1 … 0. 1 before. */
  left: number;
}

/** 0 at 0 and below, 1 at 1 and above, eased between. */
export function smooth(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

/** 0 at `from`, 1 at `to`, eased between (GLSL's smoothstep). */
export function smoothstep(from: number, to: number, x: number): number {
  return smooth((x - from) / (to - from));
}

/** Metres of a scene point from the island's centre along the way the wave comes from (south is positive). */
export function alongOf(x: number, z: number): number {
  return (x - CX) * FROM.x + (z - CZ) * FROM.z;
}

/** Metres of a scene point from the wave's middle line (east is positive). */
export function acrossOf(x: number, z: number): number {
  return (x - CX) * FROM.z - (z - CZ) * FROM.x;
}

/**
 * The scene point `along` metres out on the way the wave comes from and `across` metres off
 * its middle line, written to `out`: the inverse of `alongOf` and `acrossOf`.
 */
export function pointAt(along: number, across: number, out: { x: number; z: number }): { x: number; z: number } {
  out.x = CX + along * FROM.x + across * FROM.z;
  out.z = CZ + along * FROM.z - across * FROM.x;
  return out;
}

/**
 * Share of its height (0 … 1) that a wave whose crest is `crest` metres out lifts the sea by
 * at the scene point (x, z): profile x taper x spent (see the header). Asked several times a
 * fixed step: nothing is allocated, and most points are answered by one of the first tests.
 */
export function waveShare(x: number, z: number, crest: number): number {
  const dx = x - CX;
  const dz = z - CZ;
  const across = Math.abs(dx * FROM.z - dz * FROM.x);
  if (across >= WAVE.half) return 0;
  const ahead = crest - (dx * FROM.x + dz * FROM.z);
  if (ahead >= WAVE.face || ahead <= -WAVE.back) return 0;
  const farSq = dx * dx + dz * dz;
  if (farSq <= WAVE.runup * WAVE.runup) return 0;
  const profile = 1 - smooth(ahead >= 0 ? ahead / WAVE.face : -ahead / WAVE.back);
  const taper = 1 - smoothstep(WAVE.half - WAVE.taper, WAVE.half, across);
  return profile * taper * smoothstep(WAVE.runup, WAVE.spend, Math.sqrt(farSq));
}

/** Metres the wave `state` lifts the sea by at (x, z); 0 where it does not reach and when there is none. */
export function waveHeight(state: Readonly<WaveState>, x: number, z: number): number {
  return state.amp > 0 ? state.amp * waveShare(x, z, state.crest) : 0;
}

/** The crest's speed towards the island when it is `crest` metres out, m/s: its sea speed down to the shoal, its slowest 3 m outside the run-up. */
export function crestSpeed(sea: Readonly<WaveSea>, crest: number): number {
  return sea.slow + (sea.speed - sea.slow) * smoothstep(WAVE.runup + SLOWEST, WAVE.shoal, crest);
}

/** How far a wave whose crest is `crest` metres out has broken: 0 at the shoal and beyond, 1 at the head of the beach and inside. */
export function brokenAt(crest: number): number {
  return 1 - smoothstep(WAVE.spend, WAVE.shoal, crest);
}

/** Share of its height a wave has when its crest is `crest` metres out: nothing where it starts, all of it from where it is whole. */
export function riseAt(sea: Readonly<WaveSea>, crest: number): number {
  return 1 - smoothstep(sea.riseTo, sea.riseFrom, crest);
}

/** No wave runs for longer than this, seconds: the bound of the two walks below. */
const LONGEST = 600;

/**
 * Seconds until a crest that is `crest` metres out stops at the end of its run, walked in
 * steps of `dt` exactly as the wave itself is stepped (so the wave lands on the step this
 * says). 0 for a crest that is there. Some 2,500 steps for a whole run: for the start of a
 * wave, not for every frame.
 */
export function landsIn(sea: Readonly<WaveSea>, crest: number, dt: number): number {
  let at = crest;
  let seconds = 0;
  while (at > WAVE.runup && seconds < LONGEST) {
    at -= crestSpeed(sea, at) * dt;
    seconds += dt;
  }
  return seconds;
}

/** How far out a crest has to be to stop at the end of its run `seconds` from now: `landsIn`, walked backwards (true to a step or two). */
export function crestLanding(sea: Readonly<WaveSea>, seconds: number, dt: number): number {
  let at: number = WAVE.runup;
  for (let walked = 0; walked < Math.min(seconds, LONGEST); walked += dt) at += crestSpeed(sea, at) * dt;
  return at;
}

const f = (value: number): string => value.toFixed(4);

/**
 * The same shape for a vertex shader, from the same numbers:
 *   `float zemanisterWaveShare(vec2 p, float crest)`      `waveShare` at the scene point p (x, z);
 *   `vec2 zemanisterWaveGround(float ahead, float across, float crest)`
 *                                                        the scene point (x, z) that lies `ahead`
 *                                                        metres ahead of the crest and `across`
 *                                                        metres off the middle line (`pointAt`).
 */
export const WAVE_GLSL = /* glsl */ `
float zemanisterWaveShare(vec2 p, float crest) {
  vec2 d = p - vec2(${f(CX)}, ${f(CZ)});
  float ahead = crest - dot(d, vec2(${f(FROM.x)}, ${f(FROM.z)}));
  float across = abs(d.x * ${f(FROM.z)} - d.y * ${f(FROM.x)});
  float profile = 1.0 - smoothstep(0.0, 1.0, ahead >= 0.0 ? ahead / ${f(WAVE.face)} : -ahead / ${f(WAVE.back)});
  float taper = 1.0 - smoothstep(${f(WAVE.half - WAVE.taper)}, ${f(WAVE.half)}, across);
  return profile * taper * smoothstep(${f(WAVE.runup)}, ${f(WAVE.spend)}, length(d));
}
vec2 zemanisterWaveGround(float ahead, float across, float crest) {
  float along = crest - ahead;
  return vec2(${f(CX)}, ${f(CZ)}) + along * vec2(${f(FROM.x)}, ${f(FROM.z)}) + across * vec2(${f(FROM.z)}, ${f(-FROM.x)});
}
`;
