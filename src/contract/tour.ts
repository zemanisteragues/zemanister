/**
 * The Grand Tour, as numbers and shapes: one clock from the first landing place's ring of
 * lights the rover drives onto until it has driven onto the ring of every world. Where the
 * ring lies on a landing lane and how near counts as on it, what a reset costs, the reckoning
 * the suggested way and the medals are made from, what the best run's ghost keeps, and the
 * shape and the keys both are stored under.
 *
 * WHY. The tour's system (src/core/tour.ts and core/tour/), its strip and panels (src/ui/tour.ts),
 * the destination picker, the finale and the checks on the worlds' data (src/worlds/check.ts:
 * the ring clear of the launch plate and inside the funnel a flying rover is kept in) must
 * agree on these before any of them exists; types.ts re-exports `TourPhase` and `TourRun`.
 *
 * RULES. A leaf module: one type import. No count of worlds is written here: whoever needs one
 * reads `WORLD_IDS.length`. Every storage key begins with "zemanister.". In a word the visitor
 * reads, the thing on the ground is "the ring of lights" ("Tour ring" where a bare ring would
 * be Saturn's or the Wheel's); "dial" is the code's name only. The medals and the legs are
 * made from two legs driven in the game (see `medals`), not from a whole tour.
 *
 * DEBUG: none of its own. The system that reads it has one
 * (`window.__zemanister.systems.tour.debug`).
 */
import type { WorldId } from './ids';

/** 'idle': no tour. 'armed': the next ring driven onto starts the clock. 'running': the clock runs. 'done': a finished tour's result is still shown. */
export type TourPhase = 'idle' | 'armed' | 'running' | 'done';

/** One finished tour. */
export interface TourRun {
  /** Seconds on the clock at the last stop, penalties included. */
  time: number;
  /** When it was finished, as `Date.now()` gives it. */
  at: number;
  /** The worlds in the order they were toured: every world once. */
  order: readonly WorldId[];
  /** The clock at each stop of `order`, rising: 0 first, `time` last. */
  splits: readonly number[];
}

/** What is kept under `TOUR_KEYS.run`. `e`: TOUR.epoch as it was written. `runs`: tours finished, all visits. `told`: the line that the tour is open has been said, or a tour was armed. */
export interface StoredTour { v: 1; e: number; best: TourRun | null; last: TourRun | null; runs: number; told: boolean }

/**
 * The best run's ghost, kept under `TOUR_KEYS.ghost`. `e`: TOUR.epoch; `t`: the best time it
 * belongs to (it is dropped when that is not exactly the best kept). `legs`: one lane leg a
 * world, `d` the whole line the ghost codec answered for it. `flights`: the legs flown by the
 * rover itself, each with the clock at its first sample, its count of samples and their
 * base64 (seven int16 a sample: a place in eighths of a metre and an attitude).
 */
export interface StoredTourGhost {
  v: 1;
  e: number;
  t: number;
  legs: { w: WorldId; d: string }[];
  flights: { t0: number; n: number; d: string }[];
}

/** `run`: the best and the last tour, their count and `told`. `ghost`: the best run's ghost, apart from the times. */
export const TOUR_KEYS = { run: 'zemanister.tour.v1', ghost: 'zemanister.tour.ghost.v1' } as const;

export const TOUR = {
  /**
   * The ring of lights at a landing place. Its centre lies `ahead` metres up the lane from the
   * port's spawn, towards the pad; `aheadAt`: the same on the worlds whose lane has something
   * of its own there (the Moon: south of the spawn, off the launch complex's info ring and
   * painted glyph; Mars: on the spawn, where a painted compass ring is centred; the black
   * hole: further in, inside the funnel a flying rover is kept in). Its lights stand on a
   * circle of `radius`; a rover whose centre is within `touch` of the middle has toured the
   * world; a ring the rover was put on sleeps until the rover has been `wake` from it. `lift`:
   * metres over the port's paint and studs. It is drawn on the ground only within `sight`
   * metres of the rover, within `sightAir` for a rover in its own flight.
   */
  dial: { ahead: 0.4, aheadAt: { moon: -4.4, mars: 0, blackhole: 2.4 } as Partial<Record<WorldId, number>>, radius: 2.8, touch: 3.8, wake: 5.8, lift: 0.035, sight: 160, sightAir: 400 },
  /** Seconds a reset adds to the clock on the ground, and inside a trip (where it lands the rover on the destination's spawn: it costs what it can cut). */
  reset: 10,
  resetAloft: 45,
  /** An armed tour nobody starts is called off after this many seconds of game time. */
  armedFor: 600,
  /** Seconds a finished tour's result stays up. */
  result: 12,
  /** Beyond this many metres from an untoured world's ring the strip says how far it is. */
  far: 40,
  /** Free seconds since the passport last changed before the line that the tour is open is said: after the stamp's own line and the finale's show. */
  tell: 20,
  /** The medal marks are this much longer under reduced motion, where a flying rover is held to half the speed. */
  calm: 1.08,
  /**
   * The reckoning of the suggested way, seconds: a flown leg is `fixed` + `step` for one step
   * of the worlds' lattice and a second more for every `speed` metres beyond it; a leg through
   * the wormhole is `passage`, ring to ring. The best run's own order is suggested while it is
   * no more than `slack` slower than the shortest way.
   */
  leg: { fixed: 52, step: 14, speed: 140, passage: 26, slack: 10 },
  /**
   * The best run's ghost. On a lane: `rate` samples a second for at most `seconds`, within
   * `reach` metres of the ring. In the rover's own flight: `flight.rate` a second, at most
   * `flight.samples` in `flight.legs` legs, a place kept to `flight.quantum` metres. A stored
   * ghost longer than `maxChars` is not ours.
   */
  ghost: { rate: 10, seconds: 20, reach: 70, flight: { rate: 2, samples: 1600, legs: 40, quantum: 0.125 }, maxChars: 84_000 },
  /**
   * Marks for gold, silver and bronze, seconds: 14:00, 17:00, 22:00. FROM TWO DRIVEN LEGS
   * (scripts/tour.mjs, check 10): the rover's own flight, ring to ring over one step of the
   * lattice, took 66.1 s (16 up, 14 across, 35 down: `leg.fixed` + `leg.step`), a ship's trip
   * 79.3 s. Twelve such flights are 13:12, and 12:35 with one leg through the wormhole. Gold
   * is that flown almost without a slip, silver legs of about 85 s, bronze a tour by ship
   * with time to find the rings. A whole tour has not been driven by hand.
   */
  medals: [840, 1020, 1320],
  /** Add one when travel between worlds is retimed or a lane is moved: kept times and ghosts are then dropped, since they cannot be raced fairly. */
  epoch: 1,
} as const;
