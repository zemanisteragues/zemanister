/**
 * A dust devil as the look and the force both see it: where it is, how it is shaped and how
 * strong it is. `weather.ts` owns the list and moves each one round its patch; `twister-look.ts`
 * draws them; `twister-force.ts` lets them take hold of the rover and of loose things.
 */

export interface Twister {
  readonly index: number;
  /** The landmark: one of them is far larger than the others. */
  readonly big: boolean;
  /** Middle of its patch and how far it strays from it. */
  readonly x: number;
  readonly z: number;
  readonly reach: number;
  readonly phase: number;
  /** Radians per second round its patch. */
  readonly turn: number;
  /** Which way it spins: +1 runs from east to south (clockwise seen from above), -1 the other way. */
  readonly dir: 1 | -1;
  /** Seconds of its own clock per second of real time: 1, or less under reduced motion. */
  readonly pace: number;

  /* ---- shape, metres */
  readonly height: number;
  /** Radius of the funnel where it is narrowest, just above the ground, and at its top. */
  readonly foot: number;
  readonly top: number;
  /** How much wider the funnel flares where it meets the ground. */
  readonly skirt: number;
  /** How far its top snakes from side to side. */
  readonly sway: number;
  /** Radians per second the funnel turns at. */
  readonly spin: number;

  /* ---- strength */
  /** Inside this radius the rover is taken. */
  readonly core: number;
  /** From this far out the rover is tugged. */
  readonly pull: number;
  /** How high above the ground it carries the rover, how long for, and how fast round (rad/s). */
  readonly lift: number;
  readonly ride: number;
  readonly rate: number;
  /** How far from where it lets go the rover comes down. */
  readonly fling: number;

  /* ---- live */
  /** Where its foot is now, the ground there, and how fast the foot travels (smoothed), m/s. */
  px: number;
  pz: number;
  ground: number;
  vx: number;
  vz: number;
  /** Its own clock (slow under reduced motion) and the angle the funnel has turned through. */
  clock: number;
  spun: number;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/**
 * Where its foot stands when its own clock reads `clock`: round its patch, now nearer the
 * middle, now nearer the edge, never outside it. The one rule both for moving it (weather.ts)
 * and for knowing where it is going to be (twister-force.ts throws the rover clear of that).
 */
export function wanderAt(tw: Twister, clock: number, out: { x: number; z: number }): void {
  const s = clock + tw.phase * 17;
  const angle = tw.turn * s + 0.7 * Math.sin(s * 0.043 + tw.phase);
  const far = tw.reach * (0.55 + 0.4 * Math.sin(s * 0.061 + tw.phase * 2));
  out.x = tw.x + Math.cos(angle) * far;
  out.z = tw.z + Math.sin(angle) * far;
}

/** Radius of the funnel `h` metres above its foot: a flared skirt, a narrow waist, then opening all the way up. */
export function funnelRadius(tw: Twister, h: number): number {
  const t = clamp01(h / tw.height);
  return tw.foot + (tw.top - tw.foot) * t ** 1.7 + tw.skirt * Math.exp(-Math.max(0, h) / (0.035 * tw.height));
}

/**
 * Where the funnel's axis is `h` metres up, as an offset from its foot: the top trails behind
 * the foot's travel, and the whole column snakes.
 */
export function funnelAxis(tw: Twister, h: number, out: { x: number; z: number }): void {
  const t = clamp01(h / tw.height);
  const trail = 0.9 * t ** 1.5;
  const snake = tw.sway * (0.08 + 0.92 * t);
  out.x = -tw.vx * trail + snake * Math.sin(tw.clock * 0.9 + t * 3.4 + tw.phase);
  out.z = -tw.vz * trail + snake * Math.cos(tw.clock * 0.7 + t * 2.9 + tw.phase * 1.7);
}
