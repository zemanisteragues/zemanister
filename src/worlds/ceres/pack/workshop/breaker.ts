/**
 * The breaker: the six levers' state, the two leashes they are held on, and the one way
 * everything is put back.
 *
 * TWO LEASHES.
 *   the yard   WIREFRAME, SHAPES, BEND, GLOW   hold while `inPlace()`
 *              They change the picture itself, or state every world shares: a visitor must
 *              never be left far from the benches in a world of lines with nothing solid to
 *              read.
 *   the world  METERS, CELLS                   hold while `atLarge()`
 *              A HUD readout and one mesh of ribbons: no program, no flag on anything shared;
 *              and what they show is change over distance.
 *
 * `atLarge()` is the batch's rule of the free visitor, on Ceres: Ceres is the rover's world
 * and the one in the picture; the rover is not put away and not weightless; no ship has it
 * and it is not flying itself (`ctx.flight?.busy`); no trip between worlds, no cinematic, no
 * quick trip behind its curtain. `inPlace()` is that and arithmetic on where the rover is:
 * within YARD.leave of the yard's middle and less than YARD.height over its ground. The two
 * effects the core holds (the flat world, the glow stood aside) are claims whose answer is
 * "the lever is thrown AND the rover is in place": they are off outside the yard by construction,
 * even if the workshop's own update never ran again.
 *
 * `trip(reason, which)` puts back everything, or the yard's four, in the order the flags, the
 * lines, the ribbons, the readout (the bend and the glow need nothing put back): for each
 * lever that was on, `undo` is called and its state is normal again. It is synchronous, so
 * called from an event the flags are back before another world is drawn. Whoever calls it
 * says what is said about it.
 *
 * A lever is REFUSED during a run, a flight, a trip, a cinematic or a quick trip.
 *
 * What was tried (the six levers and the seed dial) and whether the visitor was told where
 * the place is are kept between visits (store.ts).
 */
import type { LeverId } from '../../../../contract/workshop';
import type { GameContext } from '../../../../types';
import type { Ground } from '../layout';
import { LEVERS, LEVER_ORDER, TRIP_ORDER, YARD } from './plan';
import { readKept, writeKept, type Tried } from './store';
import { REFUSED } from './words';

const WORLD = 'ceres';

export type LeverState = 'normal' | 'warming' | 'thrown' | 'unavailable';

export interface Lever {
  readonly id: LeverId;
  readonly leash: 'yard' | 'world';
  /** The visitor has thrown it (it may still be waiting for its part of the warm-up). */
  on: boolean;
  state: LeverState;
  /** Why it is as it is, where that needs saying: what it waits for, why it cannot be thrown. */
  why: string;
  /** Where its arm is drawn, -1 normal … 1 thrown, and how lit its lamp is, 0 … 1: both follow the state over SWITCH's seconds. */
  swing: number;
  lamp: number;
}

export interface Breaker {
  readonly levers: Readonly<Record<LeverId, Lever>>;
  /** Free on Ceres's ground: the leash of the two that are carried. */
  atLarge(): boolean;
  /** That, and in the yard: the leash of the four that change the picture. */
  inPlace(): boolean;
  /** Why no lever may be thrown now, in words; '' where one may. */
  refusal(): string;
  /** Put back everything that is on, or the yard's four. Returns those that fell (one list, reused: read it, do not keep it). */
  trip(reason: string, which?: 'all' | 'yard'): readonly LeverId[];
  /** Trips that put something back, and why the last one did. */
  readonly trips: number;
  readonly lastTrip: string;
  /** What the visitor has tried, kept between visits. `note` says whether it was new. */
  readonly tried: ReadonlySet<Tried>;
  note(id: Tried): boolean;
  /** The visitor has been told where the place is. */
  readonly told: boolean;
  tell(): void;
  /** What was tried is forgotten (the records were cleared). */
  clear(): void;
}

/** `groundY`: the height of the yard's ground. `undo`: take back what a lever that was on had done. */
export function createBreaker(ctx: GameContext, place: Ground, groundY: number, undo: (id: LeverId) => void): Breaker {
  const levers = {} as Record<LeverId, Lever>;
  for (const id of LEVER_ORDER) levers[id] = { id, leash: LEVERS[id].leash, on: false, state: 'normal', why: '', swing: -1, lamp: 0 };
  const kept = readKept();
  const fell: LeverId[] = [];
  let trips = 0;
  let lastTrip = '';

  const atLarge = (): boolean => {
    const rover = ctx.rover;
    if (!rover || ctx.worlds.current.id !== WORLD || ctx.worlds.shown !== WORLD) return false;
    if (rover.stowed || rover.weightless || ctx.flight?.busy) return false;
    return !ctx.worlds.travelling && !ctx.state.cinematic && !ctx.state.transit;
  };

  return {
    levers,
    atLarge,
    inPlace() {
      if (!atLarge()) return false;
      const p = ctx.rover.position;
      const dx = p.x - place.x;
      const dz = p.z - place.z;
      return dx * dx + dz * dz <= YARD.leave * YARD.leave && p.y - groundY < YARD.height;
    },
    refusal() {
      if (ctx.activities.current !== null) return REFUSED.run;
      if (ctx.flight?.busy || ctx.worlds.travelling || ctx.state.cinematic || ctx.state.transit) return REFUSED.busy;
      return '';
    },
    trip(reason, which = 'all') {
      fell.length = 0;
      for (const id of TRIP_ORDER) {
        const lever = levers[id];
        if (!lever.on || (which === 'yard' && lever.leash !== 'yard')) continue;
        lever.on = false;
        lever.state = 'normal';
        lever.why = '';
        undo(id);
        fell.push(id);
      }
      if (fell.length > 0) {
        trips++;
        lastTrip = reason;
      }
      return fell;
    },
    get trips() {
      return trips;
    },
    get lastTrip() {
      return lastTrip;
    },
    tried: kept.tried,
    note(id) {
      if (kept.tried.has(id)) return false;
      kept.tried.add(id);
      writeKept(kept);
      return true;
    },
    get told() {
      return kept.told;
    },
    tell() {
      if (kept.told) return;
      kept.told = true;
      writeKept(kept);
    },
    clear() {
      if (kept.tried.size === 0) return;
      kept.tried.clear();
      writeKept(kept);
    },
  };
}
