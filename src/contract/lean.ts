/**
 * The lean of a world's picture towards one axis, as if everything that stands were pulled
 * that way: the numbers and the pure functions everything agrees on. A leaf module: the
 * shaders, the system that drives them and the checks all read it, and it reads nothing.
 *
 * WHAT THE VISITOR SEES. Round the black hole the masts, the lamps, the boards, the gate and
 * the rocket all tip towards the hole: a little at the station, more with every metre nearer.
 * They sway as slow gusts run inward through them, like wind through a field. Their feet and
 * the paint on the decks stay where they are, and the rover itself stands straight.
 *
 * HOW. THE PICTURE LEANS, not the world. In the vertex stage, in the same place and from the
 * same uniform as the bend of src/contract/edge.ts, every vertex is drawn nearer the axis
 * than it stands, along the ground, by
 *
 *     d     = min( slope x h² / (h + foot),  share x (r - inner) )
 *     slope = min( max, gain / r^1.5 )
 *
 * with `h` its height above the floor and `r` its distance from the axis. That is bowed at
 * the foot and straight above it: feet and paint stay put, tall things tip as a whole. (The
 * power is 1.5 and not the inverse square of the pull itself: the square that leans a mast
 * well at the Safe Line leaves next to nothing at the station, which is where the visitor
 * arrives and the rocket stands.) Only the projected position moves. Colliders, shadows, fog
 * and light are those of the world as it stands.
 *
 * HOW FAR. The slope comes to `max` 102 m from the axis, and from there in everything leans
 * alike (0.6: 31 degrees for something tall). Round the black hole, reckoned, not driven:
 *
 *     the rocket's nose, 31 m up on the pad 209 m out     6.1 m aside, 11 degrees
 *     a mooring line where it meets the hull, 18.6 m up   3.5 m
 *     a deck lamp on the station, 3.6 m tall              6 degrees at the far rim, 8 in the
 *                                                         middle, 10 at the near one
 *     the gate's header, 6.2 to 8 m up and 175 m out      12 degrees, 1.8 m at its top
 *     the pier's three panels, 4.1 m tall                 13, 15 and 18 degrees
 *     the gnomon, 11 m tall and 122 m out                 4.5 m at its tip, 22 degrees
 *     the two clocks at the Safe Line, 7.15 m tall        3.4 m at the top, 25 degrees
 *     a pastime adrift on the disc, 4.6 m up              1 m where it sets out, 2.1 m from 102 m in
 *
 * and a fifth more as a crest of the surge passes, as far as `max` allows: 7.4 m for the nose.
 *
 * THE GATE is a height, an inner radius and the rover's own sphere. There is no outer radius.
 *
 *  - Only what is above the floor leans, and a height counts as no more than `top`. A deck,
 *    the light of a disc and whatever is staged under them are left alone by that alone.
 *  - Nothing nearer the axis than the inner radius leans, and nothing is drawn further aside
 *    than `share` of its distance to that radius: the lean comes to nothing smoothly there.
 *  - What is drawn within `near` metres of the rover's centre does not lean, and from `far`
 *    on it leans in full: the rover, its wheels, its dust and whatever it touches are drawn
 *    where the physics has them. The price is that a lamp straightens as the rover comes up
 *    to it.
 *
 * A board is not exempt: a quad becomes a parallelogram. Facing the axis it tips back; side
 * on, its text slants.
 *
 * THE SURGE. The slope swells and ebbs in a wave, `period` seconds a cycle and 180 m from
 * crest to crest, so the crests run inward at about 26 m/s. It is what makes the lean read
 * as pulled and not as built crooked. Its depth breathes slowly too. With reduced motion
 * there is no surge: the lean is steady.
 *
 * WHO SETS IT. One system (src/core/lean.ts) owns the state below and gives it to the shaders
 * every frame: all zero unless the world on show has claimed a lean. With the gain 0 nothing
 * leans, on any world. (The shader's copy of `leanAt` is `zemanisterLean` in src/render/bend.ts,
 * and the plants strain by the same uniform in src/world/life/plants/material.ts; they are
 * kept the same by hand.)
 *
 * WHAT IS IN VIEW. A thing that leans is drawn metres aside of where it stands, and where it
 * stands is all its bounding sphere knows. `leanReach` is the most that anything inside a
 * sphere is drawn outside it; the same system adds it to every sphere that is tested against
 * a view, so a thing is left out of the picture by where it is DRAWN. Nothing grows a
 * bounding sphere of its own for the lean.
 */

export const LEAN = {
  /** The slope of the lean, metres aside per metre up, is `gain / r^1.5` at r metres from the axis, at most `max` (which it is from 102 m in). */
  gain: 620,
  max: 0.6,
  /** d = slope * h² / (h + foot): bowed below about `foot` metres, straight above. */
  foot: 1.5,
  /** Heights are reckoned as no more than this, metres. */
  top: 60,
  /** Nothing is drawn further aside than this share of its distance to the inner radius. */
  share: 0.5,
  /** What is drawn within `near` metres of the rover's centre does not lean; from `far` on it leans in full. */
  near: 2.4,
  far: 5,
  /** The surge: seconds a cycle, radians per metre of radius (crests run inward at 180 / 7 m/s), depth as a share of the slope (a fifth more at a crest, a fifth less in a trough). */
  period: 7,
  wave: (2 * Math.PI) / 180,
  surge: 0.22,
  /** The depth itself swells and ebbs: seconds per radian. */
  breath: 3.7,
  /** Seconds the strength takes from 0 to 1, and from 1 to 0. */
  rise: 2.5,
  fall: 1.5,
  /**
   * Plants (world/life/plants/material.ts): tip travel per metre of height, steady and with the
   * swell; how much the tip dips; radians of lag per unit of `aFlex.y`. A reed 1.5 m tall
   * strains 0.27 m towards the axis and bows to 0.57 m as a full crest passes; in the trough
   * it stands all but straight.
   */
  plants: { strain: 0.18, swell: 0.2, droop: 0.3, lag: 0.6 },
} as const;

/** What the shaders are given (render/bend.ts, slots 2 to 4), as fields. */
export interface LeanState {
  /** The axis, scene x and z. */
  x: number;
  z: number;
  /** Nothing nearer the axis than this leans, metres. */
  inner: number;
  /** LEAN.gain times the strength, 0 … LEAN.gain. 0: nothing leans. */
  gain: number;
  /** The rover's centre (y = 1e6 when it is put away or elsewhere). */
  roverX: number;
  roverY: number;
  roverZ: number;
  /** Only what is above this height leans, metres. */
  floor: number;
  /** The surge: radians, 0 … 2pi; depth for things; depth for plants (0 … 1). Both depths 0 with reduced motion. */
  phase: number;
  depth: number;
  swell: number;
}

function smooth(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

/** The slope at `r` metres from the axis, surge included. */
export function leanSlope(s: LeanState, r: number): number {
  if (s.gain <= 0) return 0;
  // On the axis itself the law has no end: the cap is all there is.
  if (r <= 0) return LEAN.max;
  return Math.min(LEAN.max, (s.gain / (r * Math.sqrt(r))) * (1 + s.depth * Math.sin(s.phase + r * LEAN.wave)));
}

/** Metres the point (x, y, z) is drawn towards the axis, along x and z, written to `out`. The shader's twin. */
export function leanAt(s: LeanState, x: number, y: number, z: number, out: { x: number; z: number }): void {
  out.x = 0;
  out.z = 0;
  if (s.gain <= 0) return;
  const h = Math.min(y - s.floor, LEAN.top);
  const tx = s.x - x;
  const tz = s.z - z;
  const r = Math.hypot(tx, tz);
  const reach = r - s.inner;
  if (h <= 0 || reach <= 0) return;
  const slope = leanSlope(s, r);
  const near = smooth((Math.hypot(x - s.roverX, y - s.roverY, z - s.roverZ) - LEAN.near) / (LEAN.far - LEAN.near));
  const d = Math.min((slope * h * h) / (h + LEAN.foot), LEAN.share * reach) * near;
  out.x = (tx / r) * d;
  out.z = (tz / r) * d;
}

/**
 * The most that anything inside the sphere of `radius` round (x, y, z) is drawn outside it,
 * metres: the lean of its top, by the slope at its side nearest the axis with the surge at a
 * crest. No point of the sphere leans further (`leanAt` grows with the height and the slope,
 * and only shrinks near the rover), so a sphere this much larger holds everything the sphere
 * itself holds, as it is drawn. 0 where nothing leans. Allocates nothing: it is asked for
 * every thing in the picture, every frame.
 */
export function leanReach(s: LeanState, x: number, y: number, z: number, radius: number): number {
  if (s.gain <= 0) return 0;
  const h = Math.min(y + radius - s.floor, LEAN.top);
  const r = Math.hypot(s.x - x, s.z - z);
  const reach = r + radius - s.inner;
  if (h <= 0 || reach <= 0) return 0;
  const near = r - radius;
  // A sphere that holds the axis: the cap is all there is.
  const slope = near <= 0 ? LEAN.max : Math.min(LEAN.max, (s.gain / (near * Math.sqrt(near))) * (1 + s.depth));
  return Math.min((slope * h * h) / (h + LEAN.foot), LEAN.share * reach);
}
