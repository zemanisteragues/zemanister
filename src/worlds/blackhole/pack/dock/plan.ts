/**
 * MATCH THE SPIN ('blackhole.dock'): where everything of the dock stands and every number it
 * is flown by. A leaf of the pack: dock.ts (what happens) and module.ts (what is built) read
 * it, and it reads layout.ts alone. The medals are the world's data (places.ts).
 *
 * WHERE. Off the station's south-west rim, on the side of the deck away from the hole, so
 * that the pull carries a rover that hesitates back over the station and not out into the
 * dark. Metres east and south of the station's middle (layout.ts `STATION`, a deck 34 m in
 * radius):
 *
 *   the sign    (-8.5, +24.5)    a fingerpost behind whoever arrives, pointing at the pad
 *   home        (-16.5, +17.2)   where the line sets a rover down: on the deck 6 m inboard of
 *                                the pad, 2.5 m clear of the rocket's apron
 *   the pad     (-20.6, +21.4)   "Cast off", 4.3 m inside the rim; its mast (-19.4, +23.4),
 *                                2.3 m off: 3.8 m aside of the straight way from the module
 *                                to `home` (on the other ways the line carries a rover over
 *                                it: `REEL`), and a rover driving from the spawn to the pad
 *                                passes it with 1.2 m to spare
 *   the mark    (-26.4, +27.3)   4 m beyond the rim, afloat with the tyres 1.2 m over the
 *                                deck's level, nose to the module 9.7 m off
 *   the module  (-36.0, +29.0)   its axis, 12.2 m beyond the rim and 246.6 m from the hole,
 *                                where the pull is 2.4 m/s² (tide.ts: the floor)
 *   the buoys   8.5 m from the axis on bearings 20, 140 and 260
 *   the bay     within 24 m of the axis, from 8 m under the deck's level to 16 m over it
 *
 * NOTHING OF THE MODULE LEANS. The picture of this world leans towards the hole whatever
 * stands above the deck's level (src/contract/lean.ts, the tide's floor of 0), and a thing
 * that spun while it leaned would be sheared a different way at every turn. So the collar's
 * top lies 1.2 m UNDER the deck's level (`PLATE_Y`) and the tallest thing on it, a rail, ends
 * at -0.5: the whole module is under the floor of the lean. What stands still round it (the
 * buoys' masts, the Still's curtain, the pad's mast, the sign) leans like every mast here.
 *
 * Reckoned, not driven: every number below. Nobody has flown this.
 *
 * No DEBUG of its own: dock.ts shows these numbers at work.
 */
import { CX, CZ, STATION } from '../layout';

/** The activity, as the world's data names it; and the one name of the system, of its place and of the pad's prompt. */
export const DOCK_ID = 'blackhole.dock';
export const SYSTEM_ID = 'blackhole:dock';

const DEG = Math.PI / 180;
const at = (east: number, south: number): { readonly x: number; readonly z: number } => ({ x: STATION.x + east, z: STATION.z + south });

/** The module's axis, and the height of the collar's top: under the deck's level, where nothing leans. */
export const AXIS = at(-36.0, 29.0);
export const PLATE_Y = -1.2;
/** The pad on the deck, and its mast: what the line is paid out from, `top` metres up. */
export const PAD = at(-20.6, 21.4);
export const MAST = { ...at(-19.4, 23.4), top: 2.75 } as const;
/** Where a run starts: afloat beyond the rim, the tyres this far over the deck's level, nose to the module (a heading of 100 degrees: west, a little south). */
const START = at(-26.4, 27.3);
export const MARK = { ...START, tyres: 1.2, heading: Math.atan2(-(AXIS.x - START.x), -(AXIS.z - START.z)) } as const;
/** Where the line sets a rover down, and the fingerpost. */
export const HOME = at(-16.5, 17.2);
export const SIGN = at(-8.5, 24.5);
/** The buoys: metres from the axis, and their bearings from it (degrees clockwise from north). */
export const BUOYS = { radius: 8.5, bearings: [20, 140, 260] } as const;

/** The bay: a rover that leaves it is reeled in. Metres from the axis; heights of the rover's middle. */
export const BAY = { radius: 24, low: -8, high: 16 } as const;
/** The net far outside, should the line ever fail: this far from the axis, or this low, the rover is recalled. */
export const NET = { radius: 80, under: -25 } as const;
/**
 * The station's deck, for a rover that flies home by itself: within `land` metres of its
 * middle and over its level, the rover is let down; no nearer the rim than `keep`, which is
 * inboard of the lamps (32.3 m) and the rail (33.6 m).
 */
export const DECK = { land: 32, keep: 30 } as const;

/** The site: built in the background, awake while a rover is within 90 m of the axis (the net's 80 lies inside that). */
export const DOCK_SITE = { center: [AXIS.x, AXIS.z] as const, radius: 30, wake: 60 } as const;

/**
 * How fast the module turns, rad/s: a turn in 3.5 s (the pad's card in dock.ts says so in
 * words). Calm: a turn in 35 s, which is inside the rate tolerance (`MATCH.rate`) of a rover
 * that does not spin at all.
 */
export const SPIN = { rate: 1.8, calm: 0.18 } as const;

/**
 * The module, metres, in its own frame: the origin on the axis at the collar's top, the bar
 * along Z with its chevron at -Z. `rail.inner` is from the bar's middle to a rail's inner
 * face: a rover is 1.86 m wide and 2.6 m long, so between two faces 2.4 m apart it fits while
 * it is within 12 degrees of the bar, which is `MATCH.phase`. The drum and what hangs off it
 * are drawn tipped by `wobble` about the tanks' axis, so that the drum wobbles as the module
 * turns. The colliders turn true: the tanks are where they are drawn (they lie on the axis
 * of the tip), and the boom's end is drawn 0.33 m off where its collider has it, which is
 * what that collider is padded by (`boom.pad`).
 */
export const MODULE = {
  plate: 3.0,
  thick: 0.3,
  /** Under the plate, upright: what the drum hangs from. */
  neck: 0.2,
  rail: { length: 2.9, width: 0.3, height: 0.7, inner: 1.2, cap: 0.04 },
  bar: { width: 0.26, length: 4.4 },
  studs: 24,
  /** The studs' ring. */
  rim: 2.8,
  drum: { radius: 2.4, depth: 2.2 },
  /** Two tanks on outriggers along X: their middles from the axis, their radius (they reach 4.2 m), how far under the drum's top. */
  tank: { at: 3.45, radius: 0.75, drop: 1.0 },
  /** The boom along -Z and the dish at its end, reaching 4.8 m. */
  boom: { reach: 4.8, half: 0.3, drop: 0.6, pad: 0.35 },
  wobble: 4 * DEG,
  /** What the rover's hull meets it with: all but no grip, and a bounce. */
  friction: 0.05,
  restitution: 0.3,
} as const;
/** The highest thing of the module, in the scene: the rails' tops. */
export const MODULE_TOP = PLATE_Y + MODULE.rail.height;

/**
 * The Still: a column round the axis in which the dock's push takes back most of what the
 * hole pulls with. `share` of it within `radius - fade` metres of the axis, none from
 * `radius` out; the ring of light lies at `radius`, its curtain is `curtain` high, and
 * `motes` hang in it on medium and high graphics.
 */
export const STILL = { radius: 7, fade: 3, share: 0.9, curtain: 2.5, motes: 40 } as const;

/**
 * How the rover floats (`WeightlessSpec`). `spin`: steering is a torque there, 0.9 rad/s², so
 * two seconds of full steer reach the module's rate, and the rate is kept; `turn` is the
 * fastest it may be spun. Open: the way out and back. Fine: in the cone over the collar.
 * Docked: on the collar, where only rising is quick. Reel: on the line, with no spin, so
 * that the ordinary hold of the yaw is back and takes the spin off; its 1.5 m/s is all the
 * thrust there is against the tow.
 *
 * Thrown: the fine float with nothing to rise or sink by, for the moment after a failed
 * touch (`KNOCK.loft`). Without it a visitor who is still holding sink, as whoever has just
 * sunk onto the collar is, would never be thrown: over a floor the rover's thrusters answer
 * at 12 a second (vehicle/tuning.ts `settleResponse`), and have the 2.8 m/s back in four
 * steps.
 */
export const FLOATS = {
  open: { speed: 8, reverse: 5, climb: 6, turn: 2.6, response: 1.6, spin: 0.9 },
  fine: { speed: 2, reverse: 2, climb: 2.5, turn: 2.6, response: 1.6, spin: 0.9 },
  thrown: { speed: 2, reverse: 2, climb: 0, turn: 2.6, response: 1.6, spin: 0.9 },
  docked: { speed: 0.4, reverse: 0.4, climb: 3, turn: 2.6, response: 1.6, spin: 0.9 },
  reel: { speed: 1.5, reverse: 1.5, climb: 2, turn: 1.4, response: 1.6, spin: 0 },
} as const;
export type DockFloat = keyof typeof FLOATS;

/**
 * The cone over the collar: from the plate up to `height` metres (the tyres over it), within
 * `base + flare x height` metres of the axis. In it the rover is guided to the axis by
 * `pull` m/s² for every metre it is off, less `damp` for every m/s it moves across, `most`
 * at the most; and the view rests at `pitch` over the rover, looking down on the collar.
 *
 * IT HOLDS WHAT FLIES INTO IT. The fine float has 3.2 m/s² of thrust at the most (2 m/s at
 * 1.6 a second), and the guide is stronger than that from 1.3 m off the axis: a rover that
 * comes in from the mark at full thrust (7 m/s at the cone's side) is stopped short of the
 * axis and kept over the collar, thrust held or not. The ways out of the cone are up, over
 * its top, and the end of the run.
 */
export const CONE = { height: 4.5, base: 1.4, flare: 0.45, pull: 2.5, damp: 2.2, most: 6, pitch: 55 * DEG } as const;

/**
 * Matched: the yaw rates within `rate` rad/s, the nose within `phase` of the bar (either
 * way round: a bar has two ends), the rover's middle within `place` metres of the axis. With
 * all three, and the tyres within `height` of the plate, for `hold` seconds, the clamps close.
 */
export const MATCH = { rate: 0.2, phase: 12 * DEG, place: 0.35, height: 0.15, hold: 0.35 } as const;

/**
 * The clamps, once closed: a push of `pull` m/s² for every metre the rover is off its seat,
 * less `damp` for every m/s (`most` at the most); and its yaw rate brought, at `grip` a
 * second, to the module's less `turn` rad/s for every radian the nose is off the bar. Rise
 * held for `rise` seconds lets go.
 */
export const CLAMP = { pull: 20, damp: 9, most: 30, turn: 3, grip: 8, rise: 0.4 } as const;

/**
 * A failed touch: the tyres within `height` of the plate, over the cradle (`cradle` metres
 * of the axis), with the rate or the nose out. The rover is thrown `up` m/s (calm: `calmUp`)
 * and given `share` of the difference of the two rates. No second one until the tyres have
 * been `rearm` metres over the plate again. Until then, and for `loft` seconds at the most,
 * the rover is on the thrown float, which cannot sink: thrown at 2.8 m/s its tyres are that
 * high after 0.3 s, at the calm 1.6 after 0.7 s, with sink held or not. The rails flash for
 * `flash` seconds and the run panel says so for `say`.
 */
export const KNOCK = { height: 0.65, cradle: 1.9, up: 2.8, calmUp: 1.6, share: 0.5, rearm: 1.3, loft: 1.2, flash: 0.25, say: 1.6 } as const;

/**
 * The line that brings a rover back to `HOME`.
 *
 * WHAT IT ASKS. Across, `gain` m/s for every metre still to go along the ground, `speed` at
 * the most; up or down, `gain` m/s for every metre the rover is off the height it is carried
 * at, `speed` at the most. It gives `response` m/s² for every m/s the rover is short of that,
 * and what the float's own thrusters would take of the speed asked for (below), less the
 * whole of what pulls it otherwise, `most` at the most.
 *
 * UP BEFORE ACROSS, AND OVER EVERYTHING. The height it carries a rover at (its tyres over the
 * deck's level) is `over` within `near` metres of home and `slope` more for every metre
 * beyond, `glide` more at the most: 4.8 m from 7.7 m out. That is over whatever stands in the
 * bay and on the deck's rim, whichever way home lies: the deck's lamps (3.6 m, the nearest
 * 8.5 m from home), the buoys' masts (3.25 m, and the lamps of light on them to 3.7), the
 * rail, and the pad's own mast (2.75 m, 6.8 m from home, where the height is still 4.1). And
 * a rover is drawn across only when it is up there: in full once it is within `under` of that
 * height, not at all twice as far under it, where its belly (0.36 m over its tyres) is still
 * 0.16 m over the lamps and 0.27 over the mast. `under` is no less than it is because the
 * float still has its sink (`FLOATS.reel.climb`): held, it keeps the rover 0.58 m under the
 * height asked (1.6 x 2 of thrust against 4.6 x 1.2 of line), and the line has to draw that
 * rover too.
 *
 * OUT FROM UNDER FIRST. Lifted where something flat is overhead, a rover (which floats level)
 * would be held against it from below with nothing asking it aside. So a rover whose tyres
 * are under the deck's level, with deck over it or within `reach` metres outboard of the rim
 * (the hull's corner: 0.93 by 1.30), is first taken straight out from the station's middle at
 * `clear` m/s, level, until the whole hull is clear of the rim; and one whose middle is under
 * the collar's top within `MODULE.boom.reach + reach` metres of the axis (under the module,
 * or in the sweep of its tanks and boom), straight out from the axis likewise. The two rings
 * are 4.2 m apart where they are nearest. It looks for nothing else overhead: a rover lifted
 * with its hull under a buoy's drum (7.9 to 9.1 m from the axis on three bearings) or under
 * the stay is still held there, until `patience`.
 *
 * DOWN. Within `near` metres of `HOME` it lets the rover down, and the float ends with the
 * tyres `land` over the deck, or when the rover has stood on something for `stall` seconds
 * (slower than `slow` m/s). A reel that has not ended after `patience` seconds is given up to
 * the net. `say`: how long a reel has to have lasted before it is announced (one that a quick
 * trip cuts short never is).
 *
 * How fast it comes in: on the line the float's own thrusters still hold the rover to what
 * the stick asks, at 1.6 a second (`FLOATS.reel.response`): hands off, that is to rest, and
 * by itself the tow would reach 3.9 m/s of the 6 it asks for (3.4 against full thrust, and
 * the farthest way there is, 46.8 m from the far edge of the bay, would take 14 s). So the
 * tow gives that much more: 1.6 m/s² for every m/s it asks for. With hands off the rover
 * then does what is asked, 6 m/s, and 5.5 with full thrust held against the line: that way
 * takes 8 s, and the whole reel 10 (a second of lift before the rover moves and nearly two of
 * let-down come on top; 12.5 from the bay's floor with thrust and sink both held against it).
 */
export const REEL = { speed: 6, gain: 1.2, response: 3, most: 30, over: 0.8, glide: 4, slope: 0.85, under: 0.7, clear: 4, reach: 1.6, near: 3, land: 0.5, slow: 0.08, stall: 0.8, patience: 20, say: 0.25 } as const;

/** A run is over after this many seconds, wherever the rover is. */
export const LIMIT = 90;

/**
 * The two tuning tones ('carrier' and 'dial', types.ts): the carrier on scale degree
 * `degree` (D4), the dial over it by the beat, which is `rest` Hz with the rates matched and
 * `gain` Hz more for every rad/s they are apart, `most` at the most. `far` and `near`: how
 * loud, outside the Still and in the middle of it.
 */
export const TONES = { degree: 10, rest: 0.35, gain: 10, most: 14, far: 0.3, near: 0.6 } as const;

/** The hole, from the axis: a unit vector along the ground. What the buoys' streamers point along. */
const TO_HOLE = Math.hypot(CX - AXIS.x, CZ - AXIS.z);
export const HOLEWARD = { x: (CX - AXIS.x) / TO_HOLE, z: (CZ - AXIS.z) / TO_HOLE } as const;

const smooth = (t: number): number => {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
};

/** An angle brought into -pi … pi. */
export function wrapPi(angle: number): number {
  const turned = (angle + Math.PI) % (2 * Math.PI);
  return (turned < 0 ? turned + 2 * Math.PI : turned) - Math.PI;
}

/** An angle brought into -pi/2 … pi/2: how far a nose is off a bar, which has two ends. */
export function wrapHalf(angle: number): number {
  const turned = (angle + Math.PI / 2) % Math.PI;
  return (turned < 0 ? turned + Math.PI : turned) - Math.PI / 2;
}

/** How much of the foreign push the Still takes back, `rho` metres from the axis. */
export function stillShare(rho: number): number {
  return STILL.share * smooth((STILL.radius - rho) / STILL.fade);
}

/** In the cone: the tyres `height` metres over the plate, the rover's middle `rho` metres from the axis. */
export function inCone(height: number, rho: number): boolean {
  return height >= 0 && height <= CONE.height && rho <= CONE.base + CONE.flare * height;
}

/** Outside the bay: `rho` metres from the axis, the rover's middle at height `y`. */
export function outOfBay(rho: number, y: number): boolean {
  return rho > BAY.radius || y < BAY.low || y > BAY.high;
}
