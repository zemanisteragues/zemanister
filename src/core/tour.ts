/**
 * The Grand Tour: one clock from the first landing place's ring of lights the rover drives
 * onto until it has driven onto the ring of every world.
 *
 * WHAT. A game-level system, like the passport and the flight: it belongs to no world. A tour
 * is ARMED from the passport's panel ('tour:order'): the ring of lights (in the code: the dial,
 * tour/dial.ts) appears at the end of the landing lane of the world the rover is on, its hub a
 * column to aim at. The first ring the rover drives onto starts the clock; every other world's
 * ring is a stop; the last one stops the clock and the time is kept (tour/store.ts). The order
 * is the visitor's: the tour only suggests the shortest way through what is left
 * (tour/route.ts). The best run is kept and races the next one as a row of splits, as a ghost
 * rover on the lanes and, where it flew itself, in the air (tour/ghost.ts).
 *
 * WHY NOT AN ACTIVITY. The activities service ends a run on a change of world, on leaving its
 * place and on a carry, and some hundred and fifty lines elsewhere read `activities.current`
 * to decide whether the rover is free. A run held there across every world would be ended by
 * the first trip and would switch off start pads, readouts and the finale everywhere. So the
 * tour keeps its own clock and its own list of stops, and an activity may be played during
 * one: the clock runs on.
 *
 * THE RULES.
 *  - TOUCHING A WORLD: the rover on its wheels (grounded, not put away, not weightless), free
 *    (`!flight.busy`, no curtain, no cinematic, no trip in the air, its world the one on show),
 *    its centre within `TOUR.dial.touch` of the ring's middle, on a ring that is awake.
 *    Tested every fixed step, with no dwell: a rover crossing at full boost still counts, and
 *    one that lands itself there has made its stop as its wheels come down.
 *  - PLACED IS NOT PLAYED. The ring of the rover's world is ASLEEP after every 'rover:teleport'
 *    and 'rover:respawn' and after a 'world:change' that is not `carried`, and when a tour is
 *    armed with the rover standing on it; it wakes once the rover has been `TOUR.dial.wake`
 *    from its middle. Only a carried change of world (a ship's arrival, the rover's own
 *    flight) finds it awake. One rule, no latch: reset puts the rover on the port's spawn,
 *    inside the ring, and without this "land, press reset" would be the tour.
 *  - TRAVEL: whatever is played counts (a ship, the rover's own flight, the wormhole, whose
 *    far mouth is well outside `wake`). The map's quick trip is refused by the interface while
 *    the clock runs; under that, as a net, a 'rover:travel' or a 'ui:transit' ends the tour.
 *    While only armed, quick trips work, and arriving by one leaves the ring asleep.
 *  - RESET works as ever and adds `TOUR.reset` seconds; inside a trip, where it lands the rover
 *    on the destination's spawn, `TOUR.resetAloft` (it must cost what it can cut). Whether a
 *    trip is in the air is noted in the fixed step: the flight has ended the trip by the time
 *    the respawn is heard here. A fall or a recall adds nothing.
 *  - THE CLOCK is game time, added in `update` with the frame's own time: the time the trips
 *    it measures run on (counted in fixed steps, a slow machine would gain on every trip). It
 *    stands behind any dialog, in photo mode and in a hidden tab, and WHILE A TRIP IS HELD
 *    ONLY BY ITS DESTINATION'S BUILD (`FlightApi.waiting`): a best time kept on a warm page is
 *    otherwise raced on a cold one. The touch test and the recorders stay in the fixed step.
 *  - NO LIMIT on a running clock. Armed and unused for `TOUR.armedFor` seconds it is called
 *    off. A value that is not finite ends the tour.
 *  - THE PAGE. A tour lives in the tab: nothing of an unfinished run is stored. From the second
 *    stop until the clock stops the page asks before it is left ('beforeunload').
 *  - THE STAMPS are not touched: the passport is never written here. Once every stamp is held
 *    one line says the tour is open, once per browser, `TOUR.tell` seconds of free game time
 *    after the passport last changed (so after the stamp's own line and the finale's show),
 *    and never on the finale's world with the finale unplayed.
 *  - NOTHING IS STRANDED. The tour holds, moves and hides nothing, takes no camera, draws no
 *    curtain and pauses nothing. Every way out of a tour goes through `settle`.
 *
 * ONE TOUR, READ FROM SEVERAL SIDES: the interface (the strip, the passport's panel, the
 * records' card, the destination picker), the black hole's finale (which waits while a tour is
 * on) and the system below. The `tour` object needs no game: it reads its store on first use.
 *
 * RULES IT KEEPS. No cut-scene: the HUD is up and the view and the controls are the visitor's
 * throughout. Nothing is built until a tour is first armed (the ring, the table of routes, the
 * ghost and the recorders are all made then or later). Idle and told, `update` and
 * `fixedUpdate` return on their first line. Nothing is allocated per frame or per fixed step
 * (a stop allocates its event and two short arrays). Listeners act only while a tour is armed
 * or running, but the passport's (one count set back) and the records' (the best forgotten).
 * No count of worlds is written. No word here is about the owner. Reckoned, not driven.
 *
 * DEBUG (`window.__zemanister.systems.tour.debug`):
 *   state()                  { phase, clock, count, stops, splits, next, via, fly, asleep,
 *                            penalties, here, marks, told, sinceChange, guard, waiting, aloft,
 *                            armedFor, dial: { world, x, z, visible, instances, column,
 *                            changes, heights }, best, last, runs, storage }
 *   marks()                  every world's ring centre: { mercury: [x, z], … }
 *   arm(), disarm(), end(reason?)   the three orders; whether they applied
 *   touch()                  make the stop the rover's world would make if it drove onto the
 *                            ring (starts an armed tour); false if that world is toured or no
 *                            tour is on
 *   set({ clock?, armedFor?, sinceChange? })   put the clocks somewhere
 *   plant(order, splits) / forget()   keep this as the best run / keep nothing
 *   suggest(here?, done?)    { world, via }: what the route suggests
 *   route(here?, done?, passages?)   the whole suggested order from there, its reckoned
 *                            seconds and flown metres ('none', 'saturn', 'both'; default as
 *                            the system has them)
 *   ghost                    { kept, legs, flights, chars, built, visible, light, kind, world,
 *                            clock, range, position, recording: { kind, world, samples } | null }
 *   plantLeg(world, t0, points) / plantFlight(t0, points)   give the kept ghost a lane leg
 *                            (a point every tenth of a second) / a flight leg (every half
 *                            second); points are [x, z] or [x, y, z]
 *   counts                   { armed, started, stops, finished, ended, refused, penalties,
 *                            told, writes, failedWrites } (`refused`: every 'ui:travel' heard
 *                            while the clock ran, also one the interface dropped before it
 *                            asked the tour: to a world not open to the visitor, in photo mode)
 *   draws                    { dial: { calls, triangles }, ghost: { calls, triangles } } as built
 *                            (as DRAWN they are counted by scripts/tour.mjs, which finds
 *                            'tour-dial', 'tour-ghost' and 'tour-ghost-light' in the scene)
 */
import { HOME_WORLD, WORLD_IDS, chimeHome, worldById } from '../config';
import { RING, ROLL } from '../contract/ring';
import { TOUR, type StoredTour, type TourPhase, type TourRun } from '../contract/tour';
import { WORMHOLE } from '../contract/wormhole';
import type { ActivityDef, AudioSystem, GameContext, RoverSystem, System, WorldId } from '../types';
import { medalFor } from './activities';
import { FINALE_WORLD, passport } from './passport';
import { createDial, type Dial, type DialView } from './tour/dial';
import { TourRecorder, createTourGhost, flightFrom, laneFrom, packGhost, unpackGhost, type KeptGhost } from './tour/ghost';
import { flyNext, ghostCount, planRoutes, routeFrom, suggest, tourMark, type Passage, type RouteView, type Routes, type Suggestion } from './tour/route';
import { checkRun, clearTour, readTour, readTourGhost, tourStorage, tourWrites, writeTour, writeTourGhost, type TourStorage } from './tour/store';

/** The line that says the tour is open, once per browser. */
const TOLD_TEXT = 'Every stamp held. The Grand Tour is open in the passport: every world on one clock.';
const FULL_TEXT = "This browser's storage is full: the tour's best lasts for this visit only.";
/** An order to arm where nothing can fly (the flight failed to build): the tour is flown. */
const GROUNDED_TEXT = 'The Grand Tour is flown, and nothing here can fly right now.';
/** Why a tour ended without a result, in words for the visitor. */
const WHY = {
  disarmed: 'Called off',
  abandoned: 'Ended in the passport',
  unused: 'The ring went unused',
  quick: 'A quick trip was taken',
  broken: 'The clock failed',
} as const;
/** A toured world's note: its own chime's home, over the checkpoint's sound. */
const NOTE = { voice: 'chime', volume: 0.4, duration: 1.6 } as const;

const TOUCH2 = TOUR.dial.touch * TOUR.dial.touch;
const WAKE2 = TOUR.dial.wake * TOUR.dial.wake;
const REACH2 = TOUR.ghost.reach * TOUR.ghost.reach;
const INDEX = new Map<WorldId, number>(WORLD_IDS.map((id, index) => [id, index]));
const bitOf = (world: WorldId): number => 1 << (INDEX.get(world) ?? 0);

export interface Tour {
  readonly phase: TourPhase;
  /** A system is attached (false in the page view, and with ?skip=tour): the panel offers no button without one. */
  readonly live: boolean;
  /** The clock runs: what the quick trip and the picker ask. */
  readonly running: boolean;
  /** Armed or running: the ring is out; what the finale asks. */
  readonly on: boolean;
  /** Seconds on the clock; the result while `done`; 0 otherwise. */
  readonly time: number;
  /** Worlds toured in this run, in the order they were, and the clock at each. The same arrays until the next change. */
  readonly stops: readonly WorldId[];
  readonly splits: readonly number[];
  has(world: WorldId): boolean;
  /** The world the tour suggests next (the rover's own while its ring is still to drive onto); null when none is left or the clock is not running. */
  readonly next: WorldId | null;
  /** How the reckoning reaches `next`: flown, or through the wormhole from this world. */
  readonly via: 'flight' | 'wormhole';
  /** The world the tour suggests FLYING to from here: what a destination picker opens on. Null as `next`. */
  readonly fly: WorldId | null;
  /** The three medal marks in force, seconds: TOUR.medals, each times TOUR.calm and rounded under reduced motion. */
  readonly marks: readonly [number, number, number];
  readonly best: Readonly<TourRun> | null;
  readonly last: Readonly<TourRun> | null;
  /** Tours finished, all visits. */
  readonly runs: number;
  /** How many stops the best run had made by `time` seconds; 0 without one. */
  ghostAt(time: number): number;
  /** Called after a phase change, a stop, and a change of what is kept. Never per frame. Returns its removal. */
  onChange(listener: () => void): () => void;
  /** The world whose ring is out; null while no tour is on or shown. */
  readonly at: WorldId | null;
  /** That ring does not count until the rover has rolled off it (it was put there). */
  readonly asleep: boolean;
  /** The clock stands while this world builds under a trip that has nothing else left to do; null otherwise. */
  readonly waiting: WorldId | null;
  /** Metres to the ring of an untoured world the rover is on the ground of, where that is over `TOUR.far`; -1 otherwise. */
  readonly ringRange: number;
  /** Metres to the best run while both fly; -1 otherwise. */
  readonly ghostRange: number;
}

/** What is kept of the times, read on first use, so that importing this module touches nothing. */
let kept: StoredTour | null = null;
const held = (): StoredTour => (kept ??= readTour());

/** The visit asked for reduced motion: the game's own rule, for where there is no game to say so. */
let calm: boolean | null = null;
function isCalm(): boolean {
  if (calm === null) {
    try {
      calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(window.location.search).get('motion') === 'reduced';
    } catch {
      calm = false;
    }
  }
  return calm;
}

let marks: readonly [number, number, number] | null = null;
function marksNow(): readonly [number, number, number] {
  if (!marks) {
    const [gold, silver, bronze] = TOUR.medals;
    marks = isCalm() ? [Math.round(gold * TOUR.calm), Math.round(silver * TOUR.calm), Math.round(bronze * TOUR.calm)] : [gold, silver, bronze];
  }
  return marks;
}

let def: ActivityDef | null = null;
/**
 * The tour as an activity's definition: never registered (see the header), only handed to
 * `formatResult`, `medalFor` and `isBetter`. Its medals are the marks of this visit.
 */
export function tourDef(): ActivityDef {
  return (def ??= { id: 'tour.grand', zone: worldById(HOME_WORLD).port, title: 'Grand Tour', kind: 'time', medals: marksNow() });
}

/** The tour as it stands. One object, written in place by the system below. */
const run = {
  phase: 'idle' as TourPhase,
  live: false,
  clock: 0,
  stops: [] as readonly WorldId[],
  splits: [] as readonly number[],
  /** The worlds toured, one bit each in display order. */
  toured: 0,
  next: null as WorldId | null,
  via: 'flight' as 'flight' | 'wormhole',
  fly: null as WorldId | null,
  at: null as WorldId | null,
  asleep: false,
  waiting: null as WorldId | null,
  ringRange: -1,
  ghostRange: -1,
};

const listeners = new Set<() => void>();
function changed(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (err) {
      console.error('[zemanister] a tour listener threw', err);
    }
  }
}

export const tour: Tour = {
  get phase() {
    return run.phase;
  },
  get live() {
    return run.live;
  },
  get running() {
    return run.phase === 'running';
  },
  get on() {
    return run.phase === 'armed' || run.phase === 'running';
  },
  get time() {
    return run.clock;
  },
  get stops() {
    return run.stops;
  },
  get splits() {
    return run.splits;
  },
  has: (world) => (run.toured & bitOf(world)) !== 0,
  get next() {
    return run.next;
  },
  get via() {
    return run.via;
  },
  get fly() {
    return run.fly;
  },
  get marks() {
    return marksNow();
  },
  get best() {
    return held().best;
  },
  get last() {
    return held().last;
  },
  get runs() {
    return held().runs;
  },
  ghostAt(time) {
    const best = held().best;
    return best ? ghostCount(best.splits, time) : 0;
  },
  onChange(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get at() {
    return run.at;
  },
  get asleep() {
    return run.asleep;
  },
  get waiting() {
    return run.waiting;
  },
  get ringRange() {
    return run.ringRange;
  },
  get ghostRange() {
    return run.ghostRange;
  },
};

export interface TourDebug {
  state(): {
    phase: TourPhase;
    clock: number;
    count: number;
    stops: WorldId[];
    splits: number[];
    next: WorldId | null;
    via: 'flight' | 'wormhole';
    fly: WorldId | null;
    asleep: boolean;
    penalties: number;
    here: WorldId;
    marks: number[];
    told: boolean;
    sinceChange: number;
    guard: boolean;
    waiting: WorldId | null;
    aloft: boolean;
    armedFor: number;
    dial: DialView;
    best: Readonly<TourRun> | null;
    last: Readonly<TourRun> | null;
    runs: number;
    storage: TourStorage;
  };
  marks(): Record<string, [number, number]>;
  arm(): boolean;
  disarm(): boolean;
  end(reason?: string): boolean;
  touch(): boolean;
  set(to: { clock?: number; armedFor?: number; sinceChange?: number }): void;
  plant(order: readonly WorldId[], splits: readonly number[]): boolean;
  forget(): void;
  suggest(here?: WorldId, done?: readonly WorldId[]): Suggestion;
  route(here?: WorldId, done?: readonly WorldId[], passages?: 'none' | 'saturn' | 'both'): RouteView;
  readonly ghost: {
    kept: boolean;
    legs: number;
    flights: number;
    chars: number;
    built: boolean;
    visible: boolean;
    light: boolean;
    kind: 'lane' | 'flight' | null;
    world: WorldId | null;
    clock: number;
    range: number;
    position: [number, number, number];
    recording: { kind: 'lane' | 'flight'; world: WorldId | null; samples: number } | null;
  };
  plantLeg(world: WorldId, t0: number, points: readonly (readonly number[])[]): boolean;
  plantFlight(t0: number, points: readonly (readonly number[])[]): boolean;
  readonly counts: {
    armed: number;
    started: number;
    stops: number;
    finished: number;
    ended: number;
    refused: number;
    penalties: number;
    told: number;
    writes: number;
    failedWrites: number;
  };
  readonly draws: { dial: { calls: number; triangles: number }; ghost: { calls: number; triangles: number } };
}

export function createTour(ctx: GameContext): System & { debug: TourDebug } {
  const { events } = ctx;
  // Installed before this system; but a factory that failed leaves its slot empty, and then no tour can be armed.
  const rover = ctx.rover as RoverSystem | undefined;
  calm = ctx.reducedMotion;
  marks = null;
  def = null;
  run.live = true;

  const recorder = new TourRecorder();
  const replay = createTourGhost(ctx);
  let dial: Dial | null = null;
  /** The table of shortest ways, made at the first arming; and one more for the debug's own questions. */
  let routes: Routes | null = null;
  let scratch: Routes | null = null;
  /** The best run's ghost in hand, and whether storage has been asked for it this visit. */
  let keptGhost: KeptGhost | null = null;
  let ghostRead = false;
  let ghostTimer: ReturnType<typeof setTimeout> | null = null;

  /** Seconds a tour has been armed, a result has been up, and since a tour finished (below 0: none did). */
  let armedFor = 0;
  let resultFor = 0;
  let finishFor = -1;
  /** Free seconds of game time since the passport last changed. */
  let sinceChange = 0;
  /** A trip was in the air as of the last fixed step, and where the trip under way is bound. */
  let aloft = false;
  let tripTo: WorldId | null = null;
  /** Seconds added to this run's clock. */
  let penalties = 0;
  /** The page asks before it is left. */
  let guard = false;
  let fullSaid = false;
  const counts = { armed: 0, started: 0, stops: 0, finished: 0, ended: 0, refused: 0, penalties: 0, told: 0 };
  /** The body's pose, read in place. */
  const at = { x: 0, y: 0, z: 0 };
  const turn = { x: 0, y: 0, z: 0, w: 1 };

  const audio = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const say = (text: string): void => events.emit('ui:notice', { text });

  /** Write the times; a browser with no room is said once a visit. */
  const save = (): void => {
    if (writeTour(held()) || tourStorage() !== 'full' || fullSaid) return;
    fullSaid = true;
    say(FULL_TEXT);
  };

  /** The best run's ghost goes to storage after the frame: packing it is a few milliseconds. */
  const flushGhost = (): void => {
    if (ghostTimer !== null) {
      clearTimeout(ghostTimer);
      ghostTimer = null;
    }
    const best = held().best;
    writeTourGhost(keptGhost && best && keptGhost.time === best.time ? packGhost(keptGhost) : null);
  };
  const queueGhost = (): void => {
    ghostTimer ??= setTimeout(flushGhost, 0);
  };

  /** The ghost of the best time kept, from storage if this visit has not asked yet. One that is not that run's goes. */
  const loadGhost = (): void => {
    const best = held().best;
    if (keptGhost && (!best || keptGhost.time !== best.time)) {
      keptGhost = null;
      replay.keep(null);
    }
    if (ghostRead || !best) return;
    ghostRead = true;
    if (keptGhost) return;
    const stored = readTourGhost(best.time);
    keptGhost = stored ? unpackGhost(stored) : null;
    replay.keep(keptGhost);
  };

  /** The passages through the wormhole that are open now: a mouth that is gated opens once its far world has been stood on. */
  const passagesNow = (): Passage[] => {
    const open: Passage[] = [];
    if (ctx.params.get('wormhole') === '0') return open;
    for (const end of Object.values(WORMHOLE.ends)) {
      if (!end.gated || ctx.worlds.unlocked(end.to)) open.push({ from: end.world, to: end.to });
    }
    return open;
  };
  /** Metres a second a flying rover makes in open space: half under reduced motion. */
  const speedNow = (): number => (ctx.reducedMotion ? TOUR.leg.speed / 2 : TOUR.leg.speed);

  /** What the tour suggests from where the rover is, worked out at a stop and at a change of world. */
  const refit = (): void => {
    if (run.phase !== 'running' || !routes) {
      run.next = null;
      run.via = 'flight';
      run.fly = null;
      return;
    }
    const here = ctx.worlds.current.id;
    const suggestion = suggest(routes, here, run.stops, held().best?.order ?? null);
    run.next = suggestion.world;
    run.via = suggestion.via;
    // The picker opens on what the strip names, where that is flown to; otherwise on the best flown leg.
    run.fly = suggestion.world !== null && suggestion.world !== here && suggestion.via === 'flight' ? suggestion.world : flyNext(routes, here, run.stops);
  };

  /** The ring lies on `world` from now. */
  const moveTo = (world: WorldId): void => {
    run.at = world;
    dial?.place(world);
  };

  const onLeave = (event: BeforeUnloadEvent): void => {
    event.preventDefault();
    event.returnValue = '';
  };
  const setGuard = (on: boolean): void => {
    if (on === guard) return;
    guard = on;
    if (on) window.addEventListener('beforeunload', onLeave);
    else window.removeEventListener('beforeunload', onLeave);
  };

  /** Not held by anything and on the world that is shown: where a lane leg is recorded. */
  const laneFree = (world: WorldId): boolean =>
    rover !== undefined &&
    !rover.stowed &&
    !rover.weightless &&
    !ctx.flight?.busy &&
    !ctx.state.transit &&
    !ctx.state.cinematic &&
    !ctx.worlds.travelling &&
    ctx.worlds.shown === world;

  /**
   * Every way out of a tour: back to idle with the ring and the ghost hidden, the recording
   * dropped and the page's guard gone. `reason`: why it ended without a result ('' where it
   * did not: a result that has been shown, a dispose).
   */
  const settle = (reason: string): void => {
    if (run.phase === 'idle') return;
    if (run.phase === 'running' && reason !== '') {
      counts.ended++;
      audio()?.play('buzzer');
    }
    run.phase = 'idle';
    run.clock = 0;
    run.stops = [];
    run.splits = [];
    run.toured = 0;
    run.next = null;
    run.via = 'flight';
    run.fly = null;
    run.at = null;
    run.asleep = false;
    run.waiting = null;
    run.ringRange = -1;
    run.ghostRange = -1;
    armedFor = 0;
    resultFor = 0;
    finishFor = -1;
    penalties = 0;
    dial?.show(false);
    replay.rest();
    recorder.drop();
    setGuard(false);
    events.emit('tour:phase', { phase: 'idle', reason });
    changed();
  };

  /** 'arm': the next ring the rover drives onto starts the clock. False where the order does not fit. */
  const arm = (): boolean => {
    if (run.phase === 'armed' || run.phase === 'running' || !rover || !ctx.state.started) return false;
    if (!ctx.flight) {
      say(GROUNDED_TEXT);
      return false;
    }
    // A finished tour's result is still up: it is put away, and the next is armed.
    if (run.phase === 'done') settle('');
    // Whoever has found the panel is not told that the tour is open.
    if (!held().told) {
      held().told = true;
      save();
    }
    routes = planRoutes(passagesNow(), speedNow(), routes);
    dial ??= createDial(ctx);
    loadGhost();
    if (keptGhost && keptGhost.lanes.length + keptGhost.flights.length > 0) replay.build();
    const here = ctx.worlds.current.id;
    moveTo(here);
    dial.warm();
    const mark = tourMark(here);
    const dx = rover.position.x - mark.x;
    const dz = rover.position.z - mark.z;
    // Standing on the ring already: it counts once the rover has rolled off it and back.
    run.asleep = dx * dx + dz * dz < TOUCH2;
    run.phase = 'armed';
    armedFor = 0;
    counts.armed++;
    events.emit('tour:phase', { phase: 'armed', reason: '' });
    changed();
    return true;
  };

  /** The last stop: the clock stops and the time is kept. */
  const finish = (): void => {
    const value = run.clock;
    // Another tab may have kept a better time since this page read: what is stored is read again before it is written over.
    const stored = readTour();
    const mine = held();
    let best = mine.best;
    if (stored.best && (!best || stored.best.time < best.time)) {
      best = stored.best;
      keptGhost = null;
      ghostRead = false;
      replay.keep(null);
    }
    const previous = best?.time ?? null;
    const improved = previous === null || value < previous;
    const medal = medalFor(tourDef(), value);
    const result: TourRun = { time: value, at: Date.now(), order: run.stops, splits: run.splits };
    kept = { v: 1, e: TOUR.epoch, best: improved ? result : best, last: result, runs: Math.max(mine.runs, stored.runs) + 1, told: true };
    save();
    if (improved) {
      keptGhost = recorder.toKept(value);
      ghostRead = true;
      replay.keep(keptGhost);
      queueGhost();
    }
    counts.finished++;
    setGuard(false);
    run.phase = 'done';
    run.next = null;
    run.via = 'flight';
    run.fly = null;
    run.waiting = null;
    run.ringRange = -1;
    run.ghostRange = -1;
    resultFor = 0;
    finishFor = 0;
    replay.hide();
    // As a run's: a first result is celebrated only when it earned a medal.
    audio()?.play(improved && (previous !== null || medal !== null) ? 'record' : 'finish');
    if (medal) audio()?.play('score');
    events.emit('tour:finish', { value, previous, improved, medal });
    events.emit('tour:phase', { phase: 'done', reason: '' });
    changed();
  };

  /** The rover is on `world`'s ring: the start of an armed tour, or a stop of a running one. */
  const stop = (world: WorldId): void => {
    const first = run.phase === 'armed';
    if (first) {
      run.phase = 'running';
      run.clock = 0;
      penalties = 0;
      counts.started++;
      recorder.begin();
    }
    const time = run.clock;
    run.stops = [...run.stops, world];
    run.splits = [...run.splits, time];
    run.toured |= bitOf(world);
    const count = run.stops.length;
    counts.stops++;
    const best = held().best;
    const delta = best ? time - best.splits[count - 1] : null;
    recorder.stopAt(INDEX.get(world) ?? 0, time, laneFree(world));
    const last = count === WORLD_IDS.length;
    if (first) {
      audio()?.play('go');
      events.emit('tour:phase', { phase: 'running', reason: '' });
    } else {
      // (The last stop has the finish's own sound.)
      if (!last) audio()?.play('checkpoint');
      audio()?.tone(chimeHome(worldById(world).sound), NOTE);
    }
    refit();
    events.emit('tour:stop', { world, count, time, delta });
    if (last) {
      finish();
      return;
    }
    // From here there is something to lose: the page asks before it is left.
    if (count === 2) setGuard(true);
    // So that a slow connection does not decide a record: the next world's code is fetched now.
    if (run.next !== null && run.next !== world) void ctx.worlds.prefetch(run.next);
    changed();
  };

  /** The records were cleared (or the debug forgets): no best, no last, no count, no ghost. `told` is not a record. */
  const forget = (): void => {
    const told = held().told;
    kept = { v: 1, e: TOUR.epoch, best: null, last: null, runs: 0, told };
    if (ghostTimer !== null) {
      clearTimeout(ghostTimer);
      ghostTimer = null;
    }
    clearTour(told);
    keptGhost = null;
    ghostRead = true;
    replay.keep(null);
    refit();
    changed();
  };

  /** The line that the tour is open, once per browser: see the header. */
  const tell = (dt: number): void => {
    if (!passport.complete) return;
    if (!ctx.state.started || ctx.flight?.busy || ctx.state.cinematic || ctx.state.transit || ctx.worlds.travelling || ctx.activities.current !== null) return;
    sinceChange += dt;
    if (sinceChange < TOUR.tell) return;
    if (ctx.worlds.current.id === FINALE_WORLD && !passport.finalePlayed) return;
    held().told = true;
    save();
    counts.told++;
    say(TOLD_TEXT);
    changed();
  };

  const offs = [
    events.on('tour:order', ({ order }) => {
      if (order === 'arm') arm();
      else if (order === 'disarm') {
        if (run.phase === 'armed') settle(WHY.disarmed);
      } else if (run.phase === 'running') settle(WHY.abandoned);
    }),
    events.on('world:change', ({ to, carried }) => {
      if (run.phase !== 'armed' && run.phase !== 'running') return;
      // Carried there by a ship or by its own flight, the rover has still to drive onto the ring; put there, it has to roll off it first.
      run.asleep = carried !== true;
      moveTo(to);
      refit();
      changed();
    }),
    events.on('rover:teleport', () => {
      if (run.phase !== 'armed' && run.phase !== 'running') return;
      run.asleep = true;
      recorder.cut();
    }),
    events.on('rover:respawn', ({ cause }) => {
      if (run.phase !== 'armed' && run.phase !== 'running') return;
      run.asleep = true;
      recorder.cut();
      if (run.phase !== 'running' || cause !== 'reset') return;
      const seconds = aloft ? TOUR.resetAloft : TOUR.reset;
      run.clock += seconds;
      penalties += seconds;
      counts.penalties++;
      events.emit('tour:penalty', { seconds, why: 'reset' });
    }),
    // The net under the interface's refusal: a tour is flown and driven, never tapped.
    events.on('rover:travel', () => {
      if (run.phase === 'running') settle(WHY.quick);
    }),
    events.on('ui:transit', ({ active }) => {
      if (active && run.phase === 'running') settle(WHY.quick);
    }),
    // (Counted for the debug: the interface refuses a quick trip asked for while the clock runs.)
    events.on('ui:travel', () => {
      if (run.phase === 'running') counts.refused++;
    }),
    events.on('flight:trip', ({ way, to, active }) => {
      tripTo = active ? to : null;
      if (run.phase !== 'running' || way !== 'rover') return;
      if (active) recorder.takeoff(run.clock);
      else recorder.land();
    }),
    events.on('activity:records', forget),
    passport.onChange(() => {
      sinceChange = 0;
    }),
  ];

  const debug: TourDebug = {
    state() {
      const stored = held();
      return {
        phase: run.phase,
        clock: run.clock,
        count: run.stops.length,
        stops: [...run.stops],
        splits: [...run.splits],
        next: run.next,
        via: run.via,
        fly: run.fly,
        asleep: run.asleep,
        penalties,
        here: ctx.worlds.current.id,
        marks: [...marksNow()],
        told: stored.told,
        sinceChange,
        guard,
        waiting: run.waiting,
        aloft,
        armedFor,
        dial: dial ? dial.view() : { world: null, x: 0, z: 0, visible: false, instances: 0, column: 0, changes: 0, heights: [] },
        best: stored.best,
        last: stored.last,
        runs: stored.runs,
        storage: tourStorage(),
      };
    },
    marks() {
      const out: Record<string, [number, number]> = {};
      for (const id of WORLD_IDS) {
        const mark = tourMark(id);
        out[id] = [mark.x, mark.z];
      }
      return out;
    },
    arm,
    disarm() {
      if (run.phase !== 'armed') return false;
      settle(WHY.disarmed);
      return true;
    },
    end(reason) {
      if (run.phase !== 'running') return false;
      settle(reason || WHY.abandoned);
      return true;
    },
    touch() {
      if (run.phase !== 'armed' && run.phase !== 'running') return false;
      const here = ctx.worlds.current.id;
      if ((run.toured & bitOf(here)) !== 0) return false;
      stop(here);
      return true;
    },
    set(to) {
      if (typeof to.clock === 'number' && run.phase === 'running') run.clock = Math.max(0, to.clock);
      if (typeof to.armedFor === 'number') armedFor = to.armedFor;
      if (typeof to.sinceChange === 'number') sinceChange = to.sinceChange;
    },
    plant(order, splits) {
      const made = checkRun({ time: splits[splits.length - 1], at: Date.now(), order: [...order], splits: [...splits] });
      if (!made) return false;
      kept = { ...held(), best: made };
      save();
      keptGhost = { time: made.time, lanes: [], flights: [] };
      ghostRead = true;
      replay.keep(keptGhost);
      flushGhost();
      refit();
      changed();
      return true;
    },
    forget,
    suggest(here, done) {
      routes = planRoutes(passagesNow(), speedNow(), routes);
      return suggest(routes, here ?? ctx.worlds.current.id, done ?? run.stops, held().best?.order ?? null);
    },
    route(here, done, passages) {
      const both = Object.values(WORMHOLE.ends).map((end) => ({ from: end.world, to: end.to }));
      const open = passages === 'none' ? [] : passages === 'saturn' ? both.filter((passage) => passage.from === WORMHOLE.ends.saturn.world) : passages === 'both' ? both : passagesNow();
      scratch = planRoutes(open, speedNow(), scratch);
      return routeFrom(scratch, here ?? ctx.worlds.current.id, done ?? run.stops);
    },
    get ghost() {
      const view = replay.view();
      const recording = recorder.recording;
      return {
        kept: keptGhost !== null,
        legs: keptGhost?.lanes.length ?? 0,
        flights: keptGhost?.flights.length ?? 0,
        chars: tourWrites().ghostChars,
        built: view.built,
        visible: view.visible,
        light: view.light,
        kind: view.kind,
        world: view.world,
        clock: run.clock,
        range: view.range,
        position: view.position,
        recording: recording ? { kind: recording.kind, world: recording.world >= 0 ? WORLD_IDS[recording.world] : null, samples: recording.samples } : null,
      };
    },
    plantLeg(world, t0, points) {
      const best = held().best;
      if (!best || !rover) return false;
      loadGhost();
      const leg = laneFrom(world, t0, points, rover.position.y);
      if (!leg) return false;
      const ghost: KeptGhost = keptGhost ?? { time: best.time, lanes: [], flights: [] };
      ghost.lanes = ghost.lanes.filter((lane) => lane.world !== world);
      ghost.lanes.push(leg);
      keptGhost = ghost;
      replay.keep(ghost);
      // (Idle, nothing is built: the next arming builds it, and warms it.)
      if (run.phase === 'armed' || run.phase === 'running') replay.build();
      flushGhost();
      return true;
    },
    plantFlight(t0, points) {
      const best = held().best;
      if (!best || !rover) return false;
      loadGhost();
      const leg = flightFrom(t0, points, rover.position.y);
      if (!leg) return false;
      const end = t0 + (leg.count - 1) / TOUR.ghost.flight.rate;
      const ghost: KeptGhost = keptGhost ?? { time: best.time, lanes: [], flights: [] };
      // A leg already kept over the same seconds makes way: two cannot both be where the best run was.
      ghost.flights = ghost.flights.filter((flight) => flight.t0 > end || flight.t0 + (flight.count - 1) / TOUR.ghost.flight.rate < t0);
      ghost.flights.push(leg);
      ghost.flights.sort((a, b) => a.t0 - b.t0);
      keptGhost = ghost;
      replay.keep(ghost);
      // (Idle, nothing is built: the next arming builds it, and warms it.)
      if (run.phase === 'armed' || run.phase === 'running') replay.build();
      flushGhost();
      return true;
    },
    get counts() {
      const { writes, failedWrites } = tourWrites();
      return { ...counts, writes, failedWrites };
    },
    get draws() {
      return { dial: dial ? dial.draws : { calls: 0, triangles: 0 }, ghost: replay.draws };
    },
  };

  return {
    debug,

    fixedUpdate() {
      if (run.phase !== 'armed' && run.phase !== 'running') return;
      if (!rover) return;
      aloft = ctx.worlds.travelling;
      const here = ctx.worlds.current.id;
      if (run.at !== here) moveTo(here);
      const mark = tourMark(here);
      const dx = rover.position.x - mark.x;
      const dz = rover.position.z - mark.z;
      const off2 = dx * dx + dz * dz;
      if (run.asleep && off2 >= WAKE2) run.asleep = false;
      if (!run.asleep && off2 <= TOUCH2 && (run.toured & bitOf(here)) === 0 && rover.grounded && laneFree(here)) stop(here);
      if (run.phase !== 'running') return;
      const p = rover.body.translation(at);
      const q = rover.body.rotation(turn);
      recorder.step(run.clock, off2 <= REACH2 && laneFree(here) ? (INDEX.get(here) ?? -1) : -1, p.x, p.y, p.z, q.x, q.y, q.z, q.w);
    },

    update(dt, elapsed) {
      if (run.phase === 'idle') {
        if (!held().told) tell(dt);
        return;
      }
      if (run.phase === 'armed') {
        armedFor += dt;
        if (armedFor >= TOUR.armedFor) {
          settle(WHY.unused);
          return;
        }
      } else if (run.phase === 'running') {
        // Held only by its destination's build, a trip costs the clock nothing: a cold page must not cost what a warm one does not.
        const waiting = ctx.flight?.waiting === true;
        if (!waiting) run.clock += dt;
        if (!Number.isFinite(run.clock)) {
          settle(WHY.broken);
          return;
        }
        run.waiting = waiting ? (tripTo ?? ctx.worlds.current.id) : null;
      } else {
        resultFor += dt;
        finishFor += dt;
        if (resultFor >= TOUR.result) {
          settle('');
          return;
        }
      }

      const warming = replay.warming();
      if (!dial || !rover || run.at === null) return;
      const flight = ctx.flight;
      const flying = flight?.way === 'rover';
      const mark = tourMark(run.at);
      const off = Math.hypot(rover.position.x - mark.x, rover.position.z - mark.z);
      const shown = ctx.worlds.shown === run.at;
      const untoured = (run.toured & bitOf(run.at)) === 0;
      if (!dial.warming()) {
        // Never in a ship's trip (the world is sunk and slid, the ring hangs at the scene root), nor from high over a ring, whose picture slides.
        const visible = shown && flight?.phase == null && off <= (flying ? TOUR.dial.sightAir : TOUR.dial.sight) && !(flying && ROLL.active && rover.position.y > RING.rise);
        dial.show(visible);
        if (visible) {
          const awaited = run.phase !== 'done' && untoured && !run.asleep;
          const finish = run.phase === 'done' ? finishFor : -1;
          dial.light(run.toured, awaited, finish, elapsed);
          dial.stand(awaited, finish, dt);
        }
      }
      if (run.phase !== 'running') return;
      run.ringRange = untoured && shown && !flight?.busy && !ctx.worlds.travelling && off > TOUR.far ? off : -1;
      if (!warming) replay.pose(run.clock, dt, elapsed);
      run.ghostRange = replay.range;
    },

    dispose() {
      settle('');
      for (const off of offs) off();
      if (ghostTimer !== null) flushGhost();
      dial?.dispose();
      dial = null;
      replay.dispose();
      run.live = false;
    },
  };
}
