/**
 * The rover's own flight between two worlds, as one table of numbers and the few pure functions
 * that read it: how fast its thrusters take it at each height, how much of that the world under
 * it takes back, the funnel that keeps it over a world it is climbing off or coming down on,
 * the band of open space, what its destination and the worlds it passes pull on it by, and
 * when it is down.
 *
 * WHY. A rover that flies itself is the weightless rover (`RoverApi.setWeightless`) with
 * numbers that go by where it is, plus pushes. The flight (../solo.ts) hands the rover both on
 * every fixed step; the check (scripts/solo.mjs) and whoever turns a number find all of them
 * here, each said once.
 *
 * HOW THE NUMBERS MEET THE ROVER. The float brings its velocity to what the controls ask at
 * `response` 1/s, so a steady push of a m/s² shows as a speed of a / response: every pull
 * below is "what it should sink or drift by" times the response in force. The rover sums every
 * push and caps the sum at TUNING.push.max (40 m/s²). The flight keeps its own unlevered
 * pushes under `most` (38), the funnel and the walls first, so that neither is thinned out by
 * the world's pull or a latch (the levered pulls, 6 m/s² for the most part, ride on top). Two
 * things follow, and both are less than the rule asks for:
 *  - The pull is `response x share x thrust`. Where that is over 38 it is 38: on the Moon
 *    between 200 and 250 m up (44 asked at 240 m), at the black hole between 190 and 295 m (48
 *    at 243 m), over Earth between 165 and 285 m and over Jupiter between 140 and 300 m. There
 *    the rover falls back up to a fifth slower than its share says.
 *  - A latch (two presses of Rise or Sink) is a push, so it has what is left of the 38: below
 *    the floor a latched rover climbs or sinks at 24 m/s at most (38 / 1.6), a held key at up
 *    to 90. Stepped through: latched, the Moon's climb is 22 s where held it is 17, Mars's
 *    17.6 where held it is 16.2.
 *
 * WHAT IS NOT THE PLAN'S, and why (each is one number here):
 *  - `land.sink`: the pull's own law is nothing at 1.5 m (on the plate the rover floats), so a
 *    rover let go would hang there for good. Once it has lifted, the pull never sinks it
 *    slower than 2 m/s, eased off over the last 0.3 m above its tyres: untouched it comes down
 *    the last 18 m in 9 s and settles (stepped through from the floor over Mars: 28 s, the
 *    plan's; 8 s with Sink held, where the plan says 12), and a rover let go a metre over the
 *    plate is back on it in a second.
 *  - `funnel.lead`, `funnel.hold` and `funnel.clear`: the funnel's wall comes in at up to
 *    45 m/s under a rover climbing at its full rate, and its draw (30 m/s² at most) is
 *    18.75 m/s. So the draw is measured against where the wall will be `lead` seconds on at
 *    the rover's rate of climb, and the float's rise is held back as the wall it will meet
 *    once it has stopped rising comes within 9 m. From the Moon's plate that early draw
 *    begins some 45 m up, not at 96. On every other world the pad lies between the plate and
 *    the axis, and the same draw would take a rover that holds only Rise into the side of
 *    the Mars ship that stands there: on those it waits until the rover is `clear` metres
 *    up, and below that only the wall as it stands draws (it reaches no plate under 95 m).
 *    Stepped through with only Rise held, from all twelve plates: the rover is never outside
 *    the funnel, crosses the line of the ship's side no lower than 87 m up, is inside a
 *    quarter of the radius at 0.9 of the swap height, and is at the swap height in 16.8 s
 *    from the Moon's plate (209 m from the middle), 17.9 from Saturn's, 19.6 from the black
 *    hole's and 14.0 to 17.7 from the others'. (With a lead of 4 s: 19 s from the Moon's;
 *    with the rise held back by the wall as it stands, 14 m out.)
 *  - `land.near`, `.still` and `.lain` (down on a slope), `wall.ease` (a Sink under a shut
 *    floor), `home.settle` (the wait above a globe is at the floor), `ground.over` and
 *    `.brake` (the floor over a planet), `ground.rim` (a deck's rim is no ground to be set
 *    down on), and `net.outside`, which is 160 where the plan says 60: each is said where
 *    it stands in the table.
 *
 * RULES. Pure: numbers, tables of strings made once and functions of their arguments; nothing
 * of the game is touched and nothing is allocated by a call. Reckoned, not driven: every number
 * here is the build plan's or follows from it, and none has been flown. ("Stepped through"
 * means reckoned one fixed step at a time from the float's law and these pushes, along the
 * rover's own axis and outside the game: closer than a formula, and still not driven.)
 *
 * DEBUG: none of its own. What the flight makes of these shows as
 * `window.__zemanister.systems.flight.debug.solo`.
 */
import { SPACE } from '../../../contract/space';
import type { WorldId } from '../../../types';
import { TUNING } from '../../../vehicle/tuning';
import { LINER } from '../../../worlds/liner';

/** Height of the rover's centre over its wheel bottoms, metres; and how far over that a weightless rover settles on a floor. */
export const RIDE = TUNING.rideHeight;
export const HOVER = TUNING.weightless.clear;

export const SOLO = {
  /**
   * Below the floor (SPACE.floor): the climb and the descent. Rise and sink
   * `min(most, base + perMetre x height)` m/s; along the nose the same law with its own
   * numbers, `astern` of that backwards. At 10 m it has 9 m/s sideways: it can never meet the
   * ground fast.
   */
  low: {
    response: 1.6,
    turn: 1.4,
    rise: { base: 6, perMetre: 0.27, most: 90 },
    along: { base: 6, perMetre: 0.3, most: 40 },
    astern: 0.6,
  },
  /**
   * The pull of the world under it, as a share of the thrust at that height:
   * `least + span x (gravity - from) / over` (Pluto 0.35, Ceres 0.36, Saturn 0.38, the Moon
   * 0.39, Mercury and Uranus 0.41, Neptune and the black hole 0.42, Mars and Venus 0.44, Earth
   * 0.47, Jupiter 0.55). Held, the rover rises at 1 - share of its thrust; let go, it falls
   * back at the share. `grip`: the heights between which the pull comes on, metres (none at
   * 1.5 m, whole from 30). `release`: the shares of the swap height between which a world that
   * is being left lets go; one that is being come down on holds to the top.
   */
  pull: { least: 0.35, span: 0.2, from: 3.5, over: 18.5, grip: [1.5, 30], release: [0.75, 1] },
  /**
   * Coming down. `sink`: once it has lifted, the pull never sinks it slower than this, m/s
   * (see the header). `ease`: the pull is whole this far above the height it rides at and gone
   * at it, metres, so the float's own floor rule sets it on its tyres and not 2 cm into the
   * ground. It is DOWN when what is under it is within `settled` metres of that height and it
   * moves up or down by less than `calm` m/s; it is then held for `hold` seconds and given its
   * weight back. `wet`: over water the float ends when the tyres are this near the surface.
   * It is down as well once it has LAIN for `lain` seconds: let go, slower than `still` m/s
   * whichever way, with something within `near` metres over that height under its middle.
   * (Afloat the hull is kept level, 0.5 m deep under its centre and 1.28 m long each way: on
   * a slope from 22°, or with one end on a rock or a deck's edge, the hull rests while the
   * one ray under its middle still reads over a metre, and the pull would press it there
   * for good. Its weight comes back where it lies, and the world's own rules take it on.)
   */
  land: { sink: 2, ease: 0.3, settled: 0.15, calm: 0.5, hold: 0.4, wet: 0.1, near: 1.5, still: 0.3, lain: 1 },
  /**
   * Within `below` metres of what the low law brings it down to (the ground, a deck, the sea)
   * its sink is brought to `sink` m/s: an upward push of `gain` m/s² for every m/s over
   * takes off the rest (at 30 it holds 6.3 with Sink held; stepped through with Sink held all
   * the way down, it is at 6 by the time the float's own rule has it). 6 m/s is what the
   * float's floor rule lets through 1.5 m over its ride height; from there down the limit is
   * that rule's own, `rate` a second times the metres left to where the float settles. (The
   * float's rule holds back a sink the CONTROLS ask for. A sink that pushes give it does not
   * see: left to it, a rover that the pull brings down at 2 m/s goes 3 cm into the ground
   * before it is caught. Stepped through, with this it settles 3 mm under the float's own
   * height.)
   * Over something TALL the rule is kept only for a rover that is let go. The limit is a
   * push, capped with the rest at `most` below (38 m/s²), and a held Sink is worth 1.6 x the
   * rise at that height: 46 m/s² at 84 m, more than a push can take off. Stepped through
   * with Sink held over the nose of the Mars ship, 68 m up: still sinking at 30 to 36 m/s
   * 2.4 m above it, where the float's own floor rule takes most of the rest, and the belly
   * meets the tip at 3 to 13 m/s. Reckoned, not driven.
   */
  soft: { below: 16, sink: 6, rate: TUNING.weightless.settleRate, gain: 30 },
  /**
   * The funnel (its shape is SPACE.funnel). Outside its free radius a pull of `pull` m/s² for
   * every metre draws the rover to the axis, `most` at most; the wall it is measured against is
   * where the funnel will be `lead` seconds on at the rover's rate of climb. The float's rise
   * is taken off between `hold[0]` and `hold[1]` metres outside the wall as it will stand when
   * the float has stopped rising (its speed over its response, further up). `clear`: on a
   * world whose pad lies between its plate and its axis (all but the Moon) the wall of `lead`
   * seconds on draws only from this height up, metres: the Mars ship that stands on the pad
   * (LINER.height, 68 m) and 8 m over it. See the header.
   */
  funnel: { pull: 3, most: 30, lead: 8, hold: [6, 9], clear: LINER.height + 8 },
  /**
   * Open space. Thrust is `speed` m/s at once and builds to `hurry` over `build` seconds of
   * held thrust (it falls back over `coast` seconds let go); with reduced motion `calm`, and no
   * building up. The response eases from the low one to this between `easeFrom` of the swap
   * height and the floor.
   */
  space: { speed: 40, hurry: 140, build: 6, coast: 2, astern: 30, rise: 30, turn: 1, response: 0.6, easeFrom: 0.75, calm: 70 },
  /**
   * The floor, the ceiling and the sides of open space (SPACE.floor, .ceiling, .box): springs
   * of `spring` m/s² a metre, `most` at most. The funnel's draw has the same ceiling, and with
   * the walls comes first. A spring of 30 m/s² is worth 50 m/s at the response of open space
   * and 19 to 25 lower down, against a float that asks 140 along and 30 down: so the float's
   * own thrust is taken off where a spring should hold it. Outside a side: gone within
   * SPACE.funnel.soft metres, as outside the funnel (stepped through: in at 140 m/s with
   * thrust held the rover is 125 m outside at the most and comes back to rest 5 m out; at
   * 70 m/s, 47 m; at 40 m/s, 22 m). Under the floor where it is shut: a held or latched Sink
   * is gone `ease` metres under it (stepped through from a metre over a swap height of 200
   * to 260 m with Sink held: back within 8 m of the floor in 3 to 6 s; left whole, that Sink
   * beats the spring there and has the rover on the ground in 20 to 29 s with no world
   * shown). Rise is never touched. Reckoned, not driven.
   */
  wall: { spring: 3, most: 30, ease: 10 },
  /**
   * The destination's pull in open space, towards its axis: `pull` m/s², acting `lever` metres
   * ahead of the centre of mass (it swings the nose to it); `strong` after `idle` seconds with
   * no control touched (40 m/s at the response of open space). It fades inside the mouth, so
   * the rover comes to rest over the middle. It turns the nose and bends the way, and never
   * adds to a speed the thrust has given: what of it (and of a passed world's tug) lies along
   * the way the rover is going is taken off between `spare` of the float's speed and all of
   * it. So the top speed stays the float's (140, not 150), and a rover drawn in comes to the
   * approach's speed with the range. The lever is the visitor's to overrule: a quarter turn
   * off, the pull's torque (6 x 1.2 x the rover's 260 kg) is half as much again as the float's
   * own steering has in open space, so it is taken off as far as the steering is held, and it
   * is no longer for the strong pull. `settle`: inside the mouth of a destination that is not
   * ready its own pull (its share of the thrust, as on the way down) has the rover all the
   * same, eased off over the last `settle` metres above the floor: a rover that came over
   * the swap height at 45 to 66 m/s levels off 400 to 566 m up, and this sets it on the
   * floor to wait (stepped through over Mars: within 5 m of it 6 to 17 s after it is let
   * go, and on it, not under it). Reckoned, not driven.
   */
  home: { pull: 6, lever: 1.2, idle: 15, strong: 24, spare: 0.85, settle: 20 },
  /** Within `within` metres of the destination's axis the speed is `share` of the range a second at most, never under `least` m/s. */
  approach: { within: 500, share: 0.4, least: 12 },
  /** The floor opens over the destination within SPACE.funnel.narrow of its radius of the axis; a rover is on its way down once it is this far under the floor there, metres. */
  dive: 2,
  /** The world left or reached is staged at its hand-over size over its middle and at its size in the field this far from the mouth, metres (`Space.field`). */
  swell: 500,
  /**
   * A world passed: within its radius of its axis a tug of `pull` m/s² towards the axis
   * (`giant` for the two largest), fading inside `ease` metres of it, on the same lever as the
   * destination's. Sink held there for `reaim` seconds makes it the destination, and the
   * readout's note is its line ("Now for Saturn · 12%") for `told` seconds whatever else there
   * is to say. `told` serves a flight that turns back as well: the note is "Turned back to
   * the Moon" for as long.
   */
  tug: { pull: 3, giant: 5, giants: ['jupiter', 'saturn'] as readonly WorldId[], ease: 20, reaim: 1.5, told: 4 },
  /**
   * The ground it comes down on. Once it has been above `high` metres, a floor at `floor`
   * stays until what is under it is built and solid (watched from `watch` metres down). On a
   * world with a planet in its middle (Saturn's globe: a solid ball 110 m in radius, its top
   * under the whole mouth) the floor stands `over` metres above that body's top and is
   * watched from `brake` metres above the floor: 140 and 200 m there. While the floor
   * stays, the flight's own pushes down (the pull, a latched Sink) are off from `slack`
   * metres above it, its spring may use all of `most`, and a held Sink, which is the float's
   * own and worth more than any push (1.6 x the rise at that height: 35 m/s² at 60 m, 70 at
   * 140), is eased off from where the floor is watched and gone at it. Stepped through with
   * Sink held all the way down: over a void it dips 10 to 12 m under the floor and comes
   * back to rest on it; down Saturn's axis its lowest point is 124 m, 14 m over the globe
   * (with `brake` 30 it is 119, with `over` 20, 116), and untouched it rests at 140. A
   * rover that holds or has latched Rise is climbing and waits for nothing: no floor, no
   * lead (off Saturn's plate the funnel takes a climb over the gap between two bands 112 m
   * up and over the gap round the globe from 133 m). Over a void a pull of `lead` m/s² leads
   * the rover to the port's spawn, fading inside `ease` metres of it: 2.5 m/s untouched, so
   * it wants thrust (at 140 m Saturn's funnel is 178 m wide: the inner and the main band are
   * inside it). `rim`: on a world of decks the ground counts as void where it ends within
   * this many metres on any side. A rover led in at 2.5 m/s comes to rest 1.6 m past where
   * the lead lets go; without this that is 1.6 m inside a deck's rim, on its kerbs (0.45 m
   * in on Jupiter) and planters (0.8 to 1.8 m in), and the hull is 1.28 m long each way from
   * its middle. With it the middle comes down 5 m in and the tail 3.7. A deck narrower than
   * 7 m is no ground at all by this (Jupiter's bridges are 8 m wide: a strip of 1 m is left);
   * Saturn's inner band, 12 m wide, keeps 5 m, and every plate and every port's spawn lies
   * 8 m or more inside a rim. Reckoned, not driven.
   */
  ground: { floor: 60, watch: 90, high: 65, slack: 10, lead: 4, ease: 10, over: 30, brake: 60, rim: 3.5 },
  /** Two presses of Rise, or of Sink, within this many seconds keep it as if held. */
  latch: 0.35,
  /**
   * On the plate. It is a trip once it is `commit` metres up; before that, let go or sunk back
   * onto its tyres, or `leash` metres from where it began, it is called off without a word.
   */
  pad: { commit: 3, leash: 4 },
  /**
   * From `from` metres up the chase view rests above and behind (`pitch`, radians), back to its
   * own below `back`. It rests so through the swap and up to `under[1]` metres under the floor
   * (left to itself the rig tips its view UNDER a rising weightless rover, and the globe that
   * has just taken over from the ground would be out of the picture); level in open space the
   * view is the rig's own; and it rests so again from `under[0]` metres under the floor, on
   * the way down.
   */
  view: { pitch: 0.66, from: 25, back: 20, under: [10, 2] },
  /**
   * A rover lower than `below` or `outside` metres past the box is set on the nearest port's
   * spawn. The sides hold a rover at any speed within 125 m (see `wall`), so this is for one
   * that something else threw: 160 m, where the build plan says 60 (at 60 a rover that meets
   * a side at 140 m/s would be netted half a second on: a cut where the plan wants a
   * motion). The scene stays inside 3480 m of the 4096 it may reach.
   */
  net: { below: -20, outside: 160 },
  /** What is under it is looked for with one ray a step, `reach` metres long, at every height of a climb and of a descent: what stands highest over a world's ground is Saturn's globe (110 m), and a ray costs nothing to speak of. */
  ray: { reach: 19 },
  /** Seconds it holds above a destination that is not ready before it turns back. */
  patience: 45,
  /** Seconds between two lines to a screen reader about which side the destination is on. */
  sayEvery: 8,
  /** The flight's own unlevered pushes together, m/s²: under what the rover caps the sum of all pushes at. */
  most: TUNING.push.max - 2,
} as const;

export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
/** Smoothstep on 0 … 1. */
export const smooth = (t: number): number => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};

/** Rise and sink below the floor at height `y`, m/s. */
export function riseAt(y: number): number {
  const law = SOLO.low.rise;
  return Math.min(law.most, law.base + law.perMetre * Math.max(0, y));
}

/** Speed along the nose below the floor at height `y`, m/s. */
export function alongAt(y: number): number {
  const law = SOLO.low.along;
  return Math.min(law.most, law.base + law.perMetre * Math.max(0, y));
}

/** The float's response at height `y` over a world whose ground gives way at `swap`: the low one up to `easeFrom` of that, the one of open space from the floor. */
export function responseAt(y: number, swap: number): number {
  const from = SOLO.space.easeFrom * swap;
  return SOLO.low.response + (SOLO.space.response - SOLO.low.response) * clamp01((y - from) / (SPACE.floor - from));
}

/** The share of its thrust a world of this gravity (m/s², either sign) takes back. */
export function pullShare(gravity: number): number {
  const law = SOLO.pull;
  return law.least + law.span * clamp01((Math.abs(gravity) - law.from) / law.over);
}

/** How much of the pull is on at height `y`, by the height alone: 0 … 1. */
export function gripAt(y: number): number {
  const [from, to] = SOLO.pull.grip;
  return clamp01((y - from) / (to - from));
}

/** How much of its pull a world that is being left still has at height `y`: 1 … 0 at its swap height. */
export function releaseAt(y: number, swap: number): number {
  const [from, to] = SOLO.pull.release;
  return 1 - clamp01((y / swap - from) / (to - from));
}

/** The funnel's free radius at height `y` over a world of this radius and swap height, metres (SPACE.funnel). */
export function funnelFree(radius: number, swap: number, y: number): number {
  const f = SPACE.funnel;
  return radius * (f.wide - (f.wide - f.narrow) * smooth((y / swap - f.from) / (f.to - f.from)));
}

/* ---------------------------------------------------------------- the words of numbers */

const table = (length: number, text: (n: number) => string): readonly string[] => Array.from({ length }, (_unused, n) => text(n));

/** Whole metres, 0 … 1000: a height (the ceiling is 560), and a range under a kilometre. */
const METRES = table(1001, (n) => `${n} m`);
/** Whole metres a second, 0 … 200. */
const SPEEDS = table(201, (n) => `${n} m/s`);
const PERCENTS = table(101, (n) => `${n}%`);
/** Tenths of a kilometre, 0 … 6 km (the box is 5.3 km corner to corner). */
const KILOMETRES = table(61, (n) => `${(n / 10).toFixed(1)} km`);
/** The funnel's note, for every ten metres to its middle. */
const MIDDLE = table(46, (n) => `Over the middle in ${n * 10} m`);
/** A range as it is said, for every whole kilometre. */
const KILOMETRES_SAID = table(8, (n) => (n === 0 ? 'under a kilometre' : n === 1 ? '1 kilometre' : `${n} kilometres`));

const at = (list: readonly string[], n: number): string => list[Math.min(list.length - 1, Math.max(0, Math.round(n)))];

export const metresText = (m: number): string => at(METRES, m);
export const speedText = (v: number): string => at(SPEEDS, v);
export const percentText = (share: number): string => at(PERCENTS, share * 100);
/** A range for the readout: tens of metres under a kilometre, tenths of a kilometre from there. */
export const rangeText = (m: number): string => (m < 995 ? METRES[Math.max(0, Math.round(m / 10)) * 10] : at(KILOMETRES, m / 100));
export const middleText = (m: number): string => at(MIDDLE, m / 10);
export const kilometresSaid = (m: number): string => at(KILOMETRES_SAID, m / 1000);
