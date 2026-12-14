/**
 * The Grand Tour's reckoning: where each world's ring of lights lies, how long a leg between
 * two worlds takes, the shortest way through whatever is still to tour, and what the tour
 * suggests next.
 *
 * WHY. Since the ships and the rover's own flight, distance is time: a step of the worlds'
 * lattice by the rover's own flight is about 14 s of crossing and every 140 m more a second,
 * so "outward in display order" cost a visitor who did what the tour said most of a minute,
 * and "the nearest untoured world" strands far worlds for last. So the suggestion is the
 * shortest way, reckoned: for every set of worlds done and every world to stand on, the
 * seconds of the shortest way through all the rest (Held-Karp), in one table made when a tour
 * is armed (2 to the power of the worlds, times the worlds, floats: 426 kB as the worlds
 * stand; about 1.4 million additions, 5 ms where it was run alone, once). Above `MOST` worlds
 * the table is not built and the suggestion is the nearest untoured world by its leg alone.
 *
 * A LEG'S SECONDS (`TOUR.leg`). Flown from a to b: `fixed + step` for one step of the lattice
 * and a second more for every `speed` metres beyond it (66 s a step, 69 a diagonal, 73 two
 * steps). Through the wormhole, where its mouth on that world is open: `passage`, ring to
 * ring. Whoever arms a tour says which passages are open.
 *
 * WHAT IS SUGGESTED (`suggest`), in this order:
 *   0. The world the rover is on, while its ring is still to drive onto.
 *   1. The best run's next world, if the best run's first stops are exactly the worlds done so
 *      far (in any order) and going on in its order from here is no more than `TOUR.leg.slack`
 *      slower than the shortest way: the visitor follows their own best route, and its ghost
 *      is then on their legs.
 *   2. The first world of the shortest way through everything not done (ties in display
 *      order), and whether that leg is flown or goes through the wormhole.
 * `flyNext` is rule 2 asked of a first leg that is flown: what a destination picker opens on.
 * Nothing here is ever enforced: the order is the visitor's.
 *
 * WHERE A RING LIES (`tourMark`). On the landing lane, `TOUR.dial.ahead` metres up it from the
 * port's spawn towards the pad; on the worlds whose lane has something of its own there,
 * `TOUR.dial.aheadAt` (the Moon: south of the spawn; Mars: on it; the black hole: further in).
 * Worked out once a world, on first asking.
 *
 * RULES. Pure: no three, no game, no storage; numbers in, numbers out. It reads the worlds'
 * data and the contract alone. No count of worlds is written: `WORLD_IDS.length`. `suggest`,
 * `flyNext` and `routeFrom` are for a stop or a change of world, never for a frame (they
 * return new objects); `ghostCount` may be asked every frame and allocates nothing. Reckoned,
 * not driven.
 *
 * DEBUG: none of its own. `window.__zemanister.systems.tour.debug` shows it: `marks()`,
 * `suggest(here?, done?)`, `route(here?, done?, passages?)`.
 */
import { LATTICE, WORLD_IDS, worldById, zoneById } from '../../config';
import { TOUR } from '../../contract/tour';
import type { WorldId } from '../../types';

/** Above this many worlds the table of shortest ways is not built (it doubles with every world). */
const MOST = 15;
const N = WORLD_IDS.length;
/** Every world done: one bit a world, in display order (a set of worlds is a 32-bit mask: good for thirty worlds). */
const FULL = (1 << N) - 1;
const INDEX = new Map<WorldId, number>(WORLD_IDS.map((id, index) => [id, index]));

const indexOf = (world: WorldId): number => INDEX.get(world) ?? 0;
const bit = (index: number): number => 1 << index;
const holds = (mask: number, index: number): boolean => (mask & (1 << index)) !== 0;

/** One way through the wormhole that is open: from the world its mouth hangs by to the world on its far side. */
export interface Passage {
  readonly from: WorldId;
  readonly to: WorldId;
}

/** What `planRoutes` reckons. Every table is indexed `from × worlds + to`, worlds in display order. */
export interface Routes {
  /** Seconds of the leg as the tour would make it: flown, or through the wormhole where that is open and quicker. */
  readonly legs: Float32Array;
  /** Seconds of the leg flown, whatever passage is open. */
  readonly flown: Float32Array;
  /** Metres between the two centres. */
  readonly metres: Float32Array;
  /** 1 where `legs` goes through the wormhole. */
  readonly through: Uint8Array;
  /**
   * `rest[done × worlds + at]`: seconds of the shortest way from `at` through every world not
   * in `done` (one bit a world, `at` among them). Null above `MOST` worlds.
   */
  readonly rest: Float32Array | null;
  /** What it was reckoned for: the speed and the open passages. */
  key: string;
}

/** What the tour suggests: a world (null: none is left) and how the reckoning reaches it. */
export interface Suggestion {
  world: WorldId | null;
  via: 'flight' | 'wormhole';
}

/** The whole suggested order from somewhere, for the debug. */
export interface RouteView {
  order: WorldId[];
  /** Reckoned seconds of all its legs. */
  seconds: number;
  /** Metres flown, centre to centre, and the longest flown leg. */
  metres: number;
  longest: number;
  /** Legs that go through the wormhole. */
  passages: number;
}

const marks = new Map<WorldId, { readonly x: number; readonly z: number }>();

/** The middle of a world's ring of lights, scene coordinates. The same object every time: read it, do not write it. */
export function tourMark(world: WorldId): { readonly x: number; readonly z: number } {
  let mark = marks.get(world);
  if (!mark) {
    const def = worldById(world);
    const spawn = zoneById(def.port).spawn;
    const lead = TOUR.dial.aheadAt[world] ?? TOUR.dial.ahead;
    const dx = def.pad.x - spawn.x;
    const dz = def.pad.z - spawn.z;
    const lane = Math.hypot(dx, dz) || 1;
    mark = { x: spawn.x + (dx / lane) * lead, z: spawn.z + (dz / lane) * lead };
    marks.set(world, mark);
  }
  return mark;
}

/** Metres between two worlds' centres. */
function apart(a: WorldId, b: WorldId): number {
  const from = worldById(a).center;
  const to = worldById(b).center;
  return Math.hypot(to[0] - from[0], to[1] - from[1]);
}

/** Reckoned seconds of a leg flown from `a`'s ring to `b`'s, at `speed` metres a second in open space. */
export function legSeconds(a: WorldId, b: WorldId, speed: number): number {
  return TOUR.leg.fixed + TOUR.leg.step + Math.max(0, apart(a, b) - LATTICE) / speed;
}

/**
 * The legs and the shortest ways, for these open passages and this speed. `into`: a table
 * reckoned earlier; it is returned as it is when it was made for the same passages and speed,
 * and filled again otherwise (nothing is allocated a second time).
 */
export function planRoutes(passages: readonly Passage[], speed: number, into?: Routes | null): Routes {
  const key = `${speed}|${passages.map((passage) => `${passage.from}>${passage.to}`).join(',')}`;
  if (into && into.key === key) return into;
  const routes: Routes = into ?? {
    legs: new Float32Array(N * N),
    flown: new Float32Array(N * N),
    metres: new Float32Array(N * N),
    through: new Uint8Array(N * N),
    rest: N <= MOST ? new Float32Array((FULL + 1) * N) : null,
    key: '',
  };
  const { legs, flown, metres, through, rest } = routes;
  through.fill(0);
  for (let a = 0; a < N; a++) {
    for (let b = 0; b < N; b++) {
      const k = a * N + b;
      metres[k] = a === b ? 0 : apart(WORLD_IDS[a], WORLD_IDS[b]);
      flown[k] = a === b ? 0 : legSeconds(WORLD_IDS[a], WORLD_IDS[b], speed);
      legs[k] = flown[k];
    }
  }
  for (const passage of passages) {
    const k = indexOf(passage.from) * N + indexOf(passage.to);
    if (passage.from === passage.to || TOUR.leg.passage >= legs[k]) continue;
    legs[k] = TOUR.leg.passage;
    through[k] = 1;
  }
  if (rest) {
    // From the full set down: a set's answer leans only on sets with one world more.
    for (let done = FULL; done >= 1; done--) {
      for (let at = 0; at < N; at++) {
        if (!holds(done, at)) continue;
        let least = done === FULL ? 0 : Infinity;
        for (let to = 0; to < N && done !== FULL; to++) {
          if (holds(done, to)) continue;
          const seconds = legs[at * N + to] + rest[(done | bit(to)) * N + to];
          if (seconds < least) least = seconds;
        }
        rest[done * N + at] = least;
      }
    }
  }
  routes.key = key;
  return routes;
}

function maskOf(done: readonly WorldId[]): number {
  let mask = 0;
  for (const world of done) {
    mask |= bit(indexOf(world));
  }
  return mask;
}

/**
 * Rule 2: the world not in `done` (and not `at`) that the shortest way goes to first; -1 when
 * none is left. `flownOnly`: the first leg is taken as flown. Ties go to the earlier world in
 * display order.
 */
function pick(routes: Routes, at: number, done: number, flownOnly: boolean): number {
  const first = flownOnly ? routes.flown : routes.legs;
  const rest = routes.rest;
  let best = -1;
  let least = Infinity;
  for (let to = 0; to < N; to++) {
    if (to === at || holds(done, to)) continue;
    const seconds = first[at * N + to] + (rest ? rest[(done | bit(to)) * N + to] : 0);
    if (seconds < least) {
      least = seconds;
      best = to;
    }
  }
  return best;
}

/**
 * What the tour suggests from `here` with `done` toured (see the header for the three rules).
 * `bestOrder`: the best run's order of worlds, or null where none is kept.
 */
export function suggest(routes: Routes, here: WorldId, done: readonly WorldId[], bestOrder: readonly WorldId[] | null): Suggestion {
  const at = indexOf(here);
  const mask = maskOf(done);
  if (!holds(mask, at)) return { world: here, via: 'flight' };
  if (mask === FULL) return { world: null, via: 'flight' };
  const rest = routes.rest;
  if (bestOrder && bestOrder.length === N && rest) {
    let count = 0;
    let theirs = 0;
    for (let index = 0; index < N; index++) if (holds(mask, index)) count++;
    for (let stop = 0; stop < count; stop++) theirs |= bit(indexOf(bestOrder[stop]));
    if (theirs === mask) {
      // Going on in the best run's order from here, against the shortest way from here.
      const first = indexOf(bestOrder[count]);
      let seconds = routes.legs[at * N + first];
      for (let stop = count; stop < N - 1; stop++) seconds += routes.legs[indexOf(bestOrder[stop]) * N + indexOf(bestOrder[stop + 1])];
      if (seconds <= rest[mask * N + at] + TOUR.leg.slack) return { world: bestOrder[count], via: routes.through[at * N + first] === 1 ? 'wormhole' : 'flight' };
    }
  }
  const to = pick(routes, at, mask, false);
  return to < 0 ? { world: null, via: 'flight' } : { world: WORLD_IDS[to], via: routes.through[at * N + to] === 1 ? 'wormhole' : 'flight' };
}

/** The world the shortest way FLIES to first from `here` with `done` toured; null when none is left. */
export function flyNext(routes: Routes, here: WorldId, done: readonly WorldId[]): WorldId | null {
  const to = pick(routes, indexOf(here), maskOf(done), true);
  return to < 0 ? null : WORLD_IDS[to];
}

/** The whole suggested order from `here` with `done` toured (`here` first, if its ring is still to drive onto), by rule 2 alone. */
export function routeFrom(routes: Routes, here: WorldId, done: readonly WorldId[]): RouteView {
  const view: RouteView = { order: [], seconds: 0, metres: 0, longest: 0, passages: 0 };
  let at = indexOf(here);
  let mask = maskOf(done);
  if (!holds(mask, at)) {
    view.order.push(here);
    mask |= bit(at);
  }
  while (mask !== FULL) {
    const to = pick(routes, at, mask, false);
    if (to < 0) break;
    const k = at * N + to;
    view.seconds += routes.legs[k];
    if (routes.through[k] === 1) view.passages++;
    else {
      view.metres += routes.metres[k];
      view.longest = Math.max(view.longest, routes.metres[k]);
    }
    view.order.push(WORLD_IDS[to]);
    mask |= bit(to);
    at = to;
  }
  return view;
}

/** How many stops a run with these splits had made by `time` seconds on its clock. */
export function ghostCount(splits: readonly number[], time: number): number {
  let count = 0;
  while (count < splits.length && splits[count] <= time) count++;
  return count;
}
