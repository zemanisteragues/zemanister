/**
 * A ship's trip between two worlds, as one table: which legs it has, in which order, how long
 * each lasts on a first trip, on a repeat and with reduced motion, how high the world has sunk
 * a given time into a climb or a landing, and how hard each burn presses the rover down.
 *
 * WHY. The trip (trip.ts), what it hangs in the windows (stage.ts), the helm (helm.ts), the
 * change of ships (dock.ts), what the rover feels (aboard.ts) and the readout (readout.ts)
 * must agree on the same legs and the same seconds. The owner's question "how long is a trip"
 * has one answer, and it is this file.
 *
 * THE THREE ROUTES. 'out': from the home world, in the Moon lander, to the Mars ship above it
 * and on in that. 'home': to the home world, in the Mars ship, to the lander above it and down
 * in that. 'across': between two other worlds, in the Mars ship all the way.
 *
 * RULES. Pure: numbers and functions of their arguments, nothing of the game is touched and
 * nothing is allocated by a call but `landingOf`, which is made once a trip. A trip moves by
 * its clock (seconds), never by frames. A wait (a door that waits for the rover, the places of
 * the world left, the rooms of the Mars ship, the visitor's own crossing, the load, a hold) is
 * not in the table: it holds the clock where the table says the leg is. Reckoned, not driven:
 * every number here is from the build plan, none has been seen in a browser.
 *
 * DEBUG: none of its own. The plan in force and the leg that is on show as `state.plan` and
 * `state.leg` of the flight's (`window.__zemanister.systems.flight.debug`).
 */
import { HOME_WORLD } from '../../config';
import type { FlightPhase, WeightlessSpec, WorldId } from '../../types';

export type Route = 'out' | 'home' | 'across';

/**
 * 'away': past the swap height, engines still burning, to cut-off. 'rendezvous': the other
 * ship comes in. 'dock', 'transfer' (the visitor's own crossing), 'undock'. 'burn': the Mars
 * ship leaves the home world. 'cruise': open space, the worlds passing. 'trim', 'swing': the
 * short burn that brings the home world in, and the home world swinging in. 'turn': the
 * destination swings from ahead to below. 'arrive': the retro burn, weight back, and the
 * landing's press building on a rover that stands again.
 */
export type Leg =
  | 'board'
  | 'countdown'
  | 'ascent'
  | 'away'
  | 'rendezvous'
  | 'dock'
  | 'transfer'
  | 'undock'
  | 'burn'
  | 'cruise'
  | 'trim'
  | 'swing'
  | 'turn'
  | 'arrive'
  | 'descent'
  | 'touchdown';

/** The legs of each route, in order. */
export const LEGS: Readonly<Record<Route, readonly Leg[]>> = {
  out: ['board', 'countdown', 'ascent', 'away', 'rendezvous', 'dock', 'transfer', 'undock', 'burn', 'cruise', 'turn', 'arrive', 'descent', 'touchdown'],
  home: ['board', 'countdown', 'ascent', 'away', 'cruise', 'trim', 'swing', 'rendezvous', 'dock', 'transfer', 'undock', 'arrive', 'descent', 'touchdown'],
  across: ['board', 'countdown', 'ascent', 'away', 'cruise', 'turn', 'arrive', 'descent', 'touchdown'],
};

/** Seconds of each leg, and the few counts that go with them. */
export interface Plan {
  readonly name: 'full' | 'brief' | 'calm';
  /** Reduced motion: no shake, no sweep, a slower top pace. */
  readonly calm: boolean;
  /** The doors closing. Not ended while a door waits for the rover. */
  readonly board: number;
  /** Seconds between the three counts. */
  readonly tick: number;
  readonly ascent: number;
  readonly away: number;
  /** The other ship coming in; and until the Mars ship's rooms are built. */
  readonly rendezvous: number;
  readonly dock: number;
  /** Seconds untouched after the dock before the ship draws the rover across. */
  readonly draught: number;
  readonly undock: number;
  readonly burn: number;
  /** One world passing the windows, and how many pass at most (all of them on the long way round). */
  readonly passer: number;
  readonly passers: number;
  /** The cruise at its shortest: it lasts until the destination is built and for as long as it is held. */
  readonly cruise: number;
  /** The destination swinging from ahead to below; the home world swinging in after the trim. */
  readonly turn: number;
  readonly trim: number;
  readonly arrive: number;
  readonly descent: number;
  readonly touchdown: number;
  /** The fastest the helm may run the clock. */
  readonly pace: number;
}

/** A first trip to a world: the Moon to Mars about 96 s untouched. */
export const FULL: Plan = {
  name: 'full',
  calm: false,
  board: 2.4,
  tick: 1,
  ascent: 10,
  away: 6,
  rendezvous: 10,
  dock: 2,
  draught: 6,
  undock: 3,
  burn: 4,
  passer: 7,
  passers: 3,
  cruise: 6,
  turn: 4,
  trim: 0.8,
  arrive: 6,
  descent: 12,
  touchdown: 2.5,
  pace: 2.2,
};

/** A trip to a world a played ship's trip has landed on before: about 72 s. */
export const BRIEF: Plan = {
  name: 'brief',
  calm: false,
  board: 1.8,
  tick: 0.7,
  ascent: 7.5,
  away: 4.5,
  rendezvous: 7,
  dock: 2,
  draught: 4,
  undock: 2,
  burn: 3,
  passer: 5,
  passers: 2,
  cruise: 4,
  turn: 3,
  trim: 0.8,
  arrive: 4.5,
  descent: 9,
  touchdown: 2,
  pace: 2.2,
};

/** Reduced motion: the same trip and the same control, nothing swept, nothing shaken. */
export const CALM: Plan = {
  name: 'calm',
  calm: true,
  board: 1.8,
  tick: 0.7,
  ascent: 10,
  away: 6,
  rendezvous: 10,
  dock: 2,
  draught: 6,
  undock: 3,
  burn: 4,
  passer: 8,
  passers: 2,
  cruise: 6,
  turn: 1.5,
  trim: 0.8,
  arrive: 6,
  descent: 12,
  touchdown: 2,
  pace: 1.6,
};

/** The waits, seconds. */
export const WAITS = {
  /** A load that is not done this long after the trip was ready for it ends the trip on the pad it left. */
  patience: 45,
  /** The first world passes when the rover is on a deck with glass, or this long into the cruise. */
  audience: 10,
  /** The count's last beat is held this long at most for the places of the world left. */
  places: 6,
  /** The landing waits this long at most for the ground under the pad to be solid. */
  solid: 8,
  /** A hold lets go by itself this long after it was taken, or after the last control was touched if that is later. */
  hold: 60,
  /** A rover that touches nothing for this long in the cruise is carried up to the crew deck's glass. */
  idle: 6,
} as const;

/** What the burns do to the rover. Accelerations in m/s². */
export const WEIGHT = {
  /** A burn while the rover floats: it sinks to the deck at this over the float's response (2.4 m/s). */
  afloat: 6,
  /** Afloat, the push is whole this far above the rover's ride height and gone at it, metres. */
  easeFrom: 0.3,
  /** Weight back: the push ramps up over `ramp` seconds; the springs take over once the deck is within `near` of the ride height, or after `limit` seconds. */
  back: { ramp: 1.2, near: 0.15, limit: 5 },
  /**
   * The share of the picture's sideways acceleration the rover feels, and the most. `whip`: how
   * far its antenna hangs with that push, radians per m/s² (0.36 at the most): a rover that
   * stands still is held against a push this small, and this is how it shows on one. Reckoned,
   * not driven.
   */
  surge: { share: 0.15, max: 3, whip: 0.12 },
  /** At a pace over `above` the burn presses by `gain` times as much, under the same cap. */
  hurry: { above: 1.8, gain: 1.25 },
  /** A landing's burn eases to this share of itself at the ground. */
  landed: 0.2,
  /**
   * The retro burn presses a rover that has its weight back: between these shares of the leg the
   * push builds to what the landing begins with, and is whole for the leg's last tenth (a push
   * follows what is asked at `response` a second: that tenth is the time it has to get there).
   */
  builds: { from: 0.5, to: 0.9 },
  /** How quickly the push comes to what is asked, 1/s. */
  response: 4,
} as const;

/** The float aboard: slow, it is a place to look round in. Let go at full speed it drifts 1.6 m. */
export const FLOAT: WeightlessSpec = { speed: 4, reverse: 3, climb: 3, turn: 1.4, response: 2.5 };

/**
 * The view's shake: a second of full thrust adds `thrust`, thinning to `thin` of that by the
 * swap height; a second of the arc's sideways push adds `surge` for each m/s² of it (0.15 at
 * the most: reckoned, not driven); and the knocks.
 */
export const SHAKE = { thrust: 0.12, thin: 1 / 3, surge: 0.05, ignite: 0.25, latch: 0.2, land: 0.3, hard: 0.45 } as const;

/** A trip that is cut short: seconds to the curtain, how long it is then trusted to be drawn, frames and seconds the finished scene is drawn behind it, and its lift. */
export const CUT = { fade: 0.3, wait: 0.36, frames: 3, limit: 4, lift: 0.45 } as const;

/** A landing is never slower than this at the ground, metres a second (times the pace). */
export const GROUND_SPEED = 1.4;

export function routeOf(from: WorldId, to: WorldId): Route {
  return from === HOME_WORLD ? 'out' : to === HOME_WORLD ? 'home' : 'across';
}

export function planOf(calm: boolean, brief: boolean): Plan {
  return calm ? CALM : brief ? BRIEF : FULL;
}

/** The part of the trip 'flight:phase' names for a leg: everything between the climb and the landing is 'space'. */
export function phaseOf(leg: Leg): FlightPhase {
  return leg === 'board' || leg === 'countdown' || leg === 'ascent' || leg === 'descent' || leg === 'touchdown' ? leg : 'space';
}

/** What the helm's controls do on a leg ('flight:helm'): burn and ease going up, drop and brake coming down, faster and slower between. */
export function helmLeg(leg: Leg): 'up' | 'down' | 'space' {
  return leg === 'board' || leg === 'countdown' || leg === 'ascent' || leg === 'away' ? 'up' : leg === 'descent' ? 'down' : 'space';
}

/** The helm may run this leg's clock faster or slower: from the count to the end of the landing, but for the dock and the crossing. */
export function paced(leg: Leg): boolean {
  return leg !== 'board' && leg !== 'dock' && leg !== 'transfer' && leg !== 'touchdown';
}

/** The helm may be taken on this leg: not while the ships are docked (the rover crosses by itself) and not once it is down. */
export function helmable(leg: Leg): boolean {
  return leg !== 'dock' && leg !== 'transfer' && leg !== 'touchdown';
}

/** How hard a climb's or a landing's burn presses the rover down on a world of gravity `g` (positive), m/s². The Moon 9.0, Mars 13.8. */
export function burnOf(g: number): number {
  return Math.min(1.5 * g, Math.min(16, Math.max(6, 1.2 * g)));
}

/** The same at a hurried pace: a quarter more, under the same cap. */
export function burnHurried(g: number): number {
  return Math.min(1.5 * g, 16, burnOf(g) * WEIGHT.hurry.gain);
}

/** Metres the world has sunk `u` (0 … 1) of the way through a climb to the swap height `hs`: slowly, then faster. */
export function climbAt(u: number, hs: number): number {
  return hs * (0.45 * u * u + 0.55 * u * u * u);
}

/** The climb's speed there, m/s, for a climb of `seconds`. */
export function climbRate(u: number, hs: number, seconds: number): number {
  return (hs * (0.9 * u + 1.65 * u * u)) / seconds;
}

/** A landing from `hs` in `seconds`: where its curve hands over to the steady last metres, and when it is down. */
export interface LandingCurve {
  readonly hs: number;
  readonly seconds: number;
  /** Seconds in at which the curve has slowed to GROUND_SPEED, and the height there. */
  readonly knee: number;
  readonly kneeHeight: number;
  /** Seconds in at which the ground is met. */
  readonly end: number;
}

/** `h(u) = hs (1 - u)^2.2`, and from where that would be slower than GROUND_SPEED, straight down at it. */
export function landingOf(hs: number, seconds: number): LandingCurve {
  const left = Math.min(1, Math.pow((GROUND_SPEED * seconds) / (2.2 * hs), 1 / 1.2));
  const knee = (1 - left) * seconds;
  const kneeHeight = hs * Math.pow(left, 2.2);
  return { hs, seconds, knee, kneeHeight, end: knee + kneeHeight / GROUND_SPEED };
}

/** Metres above the ground `t` seconds into a landing. */
export function landAt(t: number, curve: LandingCurve): number {
  if (t <= curve.knee) return curve.hs * Math.pow(Math.max(0, 1 - t / curve.seconds), 2.2);
  return Math.max(0, curve.kneeHeight - GROUND_SPEED * (t - curve.knee));
}

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function smooth(x: number): number {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** `smooth` between two edges. */
export function smoothstep(x: number, from: number, to: number): number {
  return smooth((x - from) / (to - from));
}
