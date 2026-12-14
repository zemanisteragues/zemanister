/**
 * THE PIER'S SITE and the GUST DASH ('neptune.dash', a time, roaming).
 *
 * The pad in the mouth of the Gale Gate puts the rover on its mark outside the gate and holds
 * it for the countdown. The gusts' clock is set with it, so every run meets the same gusts:
 * one sweeps past the held rover during the countdown, GO falls as it dies, and the Whistle
 * calls again a moment later. From there it is 230 m dead upwind, round eight fins, to the
 * chequered line before the Whistle's head, where the clock stops.
 *
 * A gust in the open blows the rover back about a fin's distance, and through a gap in the
 * rails if it is caught askew; behind a fin the air is still. A fall puts the rover back
 * where it last stood and the clock runs on. The run is stopped by the reset key, by driving
 * back behind the wall, by a recall to the Lee, by four minutes on the clock, and (the
 * service's own) by a quick trip or a flight.
 *
 * Coming home with the gale behind is no part of the run, but the fastest speed reached on
 * the way is kept on the second board at the gate.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import { formatResult } from '../../../core/activities';
import type { Band } from '../../../world/life/beings/band';
import type { Beings } from '../../../world/life/beings/beings';
import type { ActivityDef, AudioSystem, CardData, GameContext, Interactable, RoverSystem, System } from '../../../types';
import { DASH, FINS, GATE, GUST, HEAD, PIER, WHISTLE } from '../course';
import { sinceFront, wedgeAt } from './air';
import { KITE } from './folk';
import type { Gale } from './gale';
import { PIER_TETHERS, buildPier } from './pier';

const ACTIVITY = 'neptune.dash';
/**
 * THE MARKS (gold, silver, bronze: 46, 62, 110 s) are in the world's data (places.ts), measured
 * with scripted drivers on this course, the same at high and low quality. A gust comes every
 * 8.5 s and one fin is 28 m, so a run is counted in gusts: what a driver gains is a "double",
 * two fins between one gust and the next, which needs the boost fired as the gust dies and no
 * stop at the fin between.
 *   stops behind every fin, waits out every gust, no boost            69.1   (69.0 with late starts)
 *   the same with boost and two doubles (the first fins and the last)  54.3
 *   four doubles, each cut so fine that the gust is met in the wedge's tip   34.2
 *   ignores the gusts, full throttle up the middle                    140 … 148 (blown back 12 m by each)
 * So bronze is for reaching the Whistle with a few gusts taken in the open (each costs a
 * cycle and a little more), silver needs one double, and gold three of the four.
 */
const STORE_KEY = 'zemanister.neptune.v1';
const COUNT = FINS.length;
/** Seconds after GO at which the Whistle calls. */
const CALL_AFTER_GO = 2.3;
const COUNTDOWN = 3;
/** A run that takes longer than this is stopped, seconds. */
const LIMIT = 240;
/** "Again", where a run ended: how long it is offered, how near the rover has to be to the prompt that rides along with it. */
const AGAIN = { seconds: 25, radius: 4.5 } as const;
/** A ride home counts from this speed, m/s: faster than the gale carries a rover that only coasts. */
const RIDE_FROM = 14;

type Mode = 'idle' | 'countdown' | 'run';

interface Stored {
  /** Clock at each fin and at the line of the best run. */
  splits?: number[];
  /** Fastest speed reached downwind, m/s. */
  top?: number;
}

function readStore(): Stored {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Stored | null;
    const out: Stored = {};
    const splits = parsed?.splits;
    if (Array.isArray(splits) && splits.length === COUNT && splits.every((t) => typeof t === 'number' && Number.isFinite(t))) out.splits = splits;
    if (typeof parsed?.top === 'number' && Number.isFinite(parsed.top) && parsed.top > 0 && parsed.top < 80) out.top = parsed.top;
    return out;
  } catch {
    // Storage blocked or damaged: there is simply nothing to compare with.
    return {};
  }
}

function writeStore(stored: Stored): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(stored));
  } catch {
    /* see readStore */
  }
}

const kmh = (speed: number): string => `${Math.round(speed * 3.6)} km/h`;

export interface DashDebug {
  readonly mode: Mode;
  readonly medals: readonly [number, number, number] | undefined;
  /** Fins passed in the run under way. */
  readonly passed: number;
  /** Seconds the offer to go again still stands; 0 when it is not up. */
  readonly again: number;
  /** Fastest speed downwind this visit and ever, m/s. */
  readonly top: { visit: number; best: number };
  /** The Kitefolk of the pier: how many, how many were stepped last frame, and how often one had to be moved off the hull. */
  readonly folk: { members: number; stepped: number; dodging: number; pushes: number; lifts: number } | null;
  start(): void;
}

export async function createPier(
  ctx: GameContext,
  opts: { paint: THREE.Material; gale: Gale; beings: Beings | null; breath: (label?: string) => Promise<void> },
): Promise<System & { debug: DashDebug }> {
  const zone = WORLDS.neptune.zones[0];
  const color = WORLDS.neptune.words.accent;
  const gale = opts.gale;
  const found = ctx.activities.defs.find((candidate) => candidate.id === ACTIVITY);
  if (!found) throw new Error(`[zemanister] the activity "${ACTIVITY}" is not in Neptune's data`);
  const def: ActivityDef = found;
  const stored = readStore();

  /* ---------------------------------------------------------- the boards */
  const marks = def.medals ? (def.medals.map((mark) => formatResult(def, mark)) as [string, string, string]) : null;
  /** Fins passed in the last run of this visit that did not finish; null before one. */
  let reached: number | null = null;
  let visitTop = 0;

  const recordCard = (): CardData => {
    const record = ctx.activities.record(ACTIVITY);
    const next = !marks
      ? ''
      : record.medal === 'gold'
        ? 'Gold standard'
        : record.medal === 'silver'
          ? `Gold at ${marks[0]}`
          : record.medal === 'bronze'
            ? `Silver at ${marks[1]}`
            : `Bronze at ${marks[2]}`;
    const last = reached !== null ? `stopped at fin ${reached} of ${COUNT}` : record.last !== null ? formatResult(def, record.last) : null;
    return {
      kicker: `${def.title} · 230 m upwind`,
      title: record.best === null ? 'No time yet' : formatResult(def, record.best),
      body:
        (record.best === null ? 'From this gate to the Whistle, between the gusts.' : `${record.medal ? `${record.medal[0].toUpperCase()}${record.medal.slice(1)} medal. ` : ''}${next}.`) +
        (last === null ? '' : ` Last run: ${last}.`),
      facts: marks ? [{ label: 'Gold', value: marks[0] }, { label: 'Silver', value: marks[1] }, { label: 'Bronze', value: marks[2] }] : [],
      accent: color,
    };
  };
  const speedCard = (): CardData => ({
    kicker: 'The ride home',
    title: stored.top ? kmh(stored.top) : 'Not ridden yet',
    // Kept in this browser: it is the visitor's own best, not everyone's.
    body: 'Your fastest ride down the pier with the gale behind you.',
    facts: [{ label: 'This visit', value: visitTop > 0 ? kmh(visitTop) : 'Not yet' }],
    accent: color,
  });

  const pier = await buildPier(ctx, opts.paint, gale.clock, { records: recordCard(), speed: speedCard() }, opts.breath);
  const props = pier.props;
  let recordsDirty = false;
  let speedDirty = false;

  /* ----------------------------------------------- the Kitefolk of the pier */
  let band: Band | null = null;
  if (opts.beings) {
    try {
      const detail = ctx.quality.settings.detail;
      const count = detail >= 0.9 ? PIER_TETHERS.length : detail >= 0.6 ? 4 : 3;
      band = opts.beings.band({
        members: [{ species: KITE, count }],
        center: [PIER.from[0], (PIER.from[1] + PIER.to[1]) / 2],
        radius: 134,
        // Each at its own rail, looking up the pier into the wind.
        spots: PIER_TETHERS.slice(0, count).map((at) => ({ x: at.x, z: at.z, kind: 'gaze' as const, faceAt: [WHISTLE.x, WHISTLE.z] as const })),
        seed: 5226,
        rooted: true,
        faceAt: [WHISTLE.x, WHISTLE.z],
      });
    } catch (err) {
      console.error('[zemanister] neptune: the Kitefolk of the pier could not be mustered', err);
    }
  }

  /* -------------------------------------------------------------- the card */
  const factsFor = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(ACTIVITY);
    return [
      { label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) },
      ...(marks ? [{ label: 'Gold', value: marks[0] }, { label: 'Silver', value: marks[1] }, { label: 'Bronze', value: marks[2] }] : []),
    ];
  };
  const card: CardData = {
    kicker: `${zone.name} · ${zone.subtitle}`,
    title: def.title,
    body: `230 m dead upwind to the Whistle. When the Whistle calls, a gust is on its way down the pier: be in the calm wedge behind a fin when the white front arrives, or be blown back. Boost as a gust dies. The clock stops at the chequered line.`,
    facts: factsFor(),
    tags: ['Timed', `${COUNT} fins`, `A gust every ${GUST.period} s`],
    accent: color,
  };
  const refreshRecords = (): void => {
    card.facts = factsFor();
    recordsDirty = true;
  };

  /* --------------------------------------------------------------- the run */
  let mode: Mode = 'idle';
  let holding = false;
  /** Fins passed, and the clock at each. */
  let passed = 0;
  const splits = FINS.map(() => 0);
  let cue = -1;
  /**
   * The reset key and a respawn in one step are the visitor's own doing; a respawn alone is a
   * fall. (The rover answers the key at once, so its respawn is announced before or after the
   * key reaches this place, depending on who listened first: both orders are taken.)
   */
  let resetPressed = false;
  let respawned = false;

  // The lines for the HUD, made once: [fins passed][what the air is doing].
  const CUES = ['clear: go', 'the Whistle called: find a wedge', 'GUST', 'sheltered', 'in a wedge: wait for the gust'] as const;
  const status: string[][] = [];
  for (let k = 0; k <= COUNT; k++) status.push(CUES.map((text) => (k < COUNT ? `Fin ${k + 1} of ${COUNT} · ${text}` : `To the Whistle · ${text}`)));
  const splitAt = FINS.map((_, k) => `Fin ${k + 1} of ${COUNT}`);

  const hold = (on: boolean): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover) return;
    if (on) {
      rover.setHeld(true);
      holding = true;
    } else if (holding) {
      rover.setHeld(false);
      holding = false;
    }
  };

  /** A run of ours is over, however it ended. */
  const endRun = (): void => {
    if (mode === 'idle') return;
    mode = 'idle';
    hold(false);
    pad.setListed(true);
  };

  const counting = (): boolean => {
    const run = ctx.activities.current;
    return run !== null && run.def.id === ACTIVITY && run.phase === 'countdown';
  };

  /** "Again", one key away from wherever a run ended: a prompt that rides along with the rover for a short while. */
  const again: Interactable = { id: 'neptune-dash-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Run again', yields: true, onActivate: () => startRun() };
  let againFor = 0;
  const dropAgain = (): void => {
    if (againFor <= 0) return;
    againFor = 0;
    ctx.interactions.remove(again.id);
  };
  const offerAgain = (prompt: string): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || ctx.worlds.current.id !== 'neptune') return;
    again.prompt = prompt;
    again.position.copy(rover.position);
    if (againFor <= 0) ctx.interactions.add(again);
    againFor = AGAIN.seconds;
  };
  const followAgain = (dt: number): void => {
    if (againFor <= 0) return;
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || againFor <= dt || rover.stowed) {
      dropAgain();
      return;
    }
    againFor -= dt;
    // Whatever else the rover has driven up to keeps its own key (a chapter board, the rocket,
    // the start pad): the offer stands aside, out of reach, for as long as the rover is on it.
    const p = rover.position;
    const all = ctx.interactions.all;
    let aside = 0;
    for (let i = 0; i < all.length; i++) {
      const item = all[i];
      if (item === again) continue;
      const dx = item.position.x - p.x;
      const dz = item.position.z - p.z;
      if (dx * dx + dz * dz <= item.radius * item.radius) {
        aside = AGAIN.radius * 4;
        break;
      }
    }
    again.position.set(p.x, p.y, p.z + aside);
  };

  const startRun = (): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || counting() || rover.stowed || ctx.state.cinematic || ctx.flight?.busy) return;
    dropAgain();
    // Cancels whatever was running, a run of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(ACTIVITY, { countdown: COUNTDOWN });
    rover.teleport(DASH.start.x, DASH.start.z, DASH.start.heading);
    rover.refillBoost();
    hold(true);
    // The same gusts every run.
    gale.callIn(COUNTDOWN + CALL_AFTER_GO);
    mode = 'countdown';
    passed = 0;
    cue = -1;
    reached = null;
    pad.setListed(false);
    ctx.activities.setStatus(`Ready. A gust is passing: go as it dies`);
  };

  const pad = props.beacon(
    {
      id: 'neptune-dash-start',
      position: new THREE.Vector3(DASH.pad.x, 0, DASH.pad.z),
      radius: 3.4,
      prompt: 'Start the gust dash',
      card,
      onActivate: startRun,
    },
    { color, radius: 1.8 },
  );

  /* -------------------------------------------------------- the ride home */
  let ride = 0;
  const commitRide = (): void => {
    if (ride < RIDE_FROM) {
      ride = 0;
      return;
    }
    if (ride > visitTop) {
      visitTop = ride;
      speedDirty = true;
    }
    if (ride > (stored.top ?? 0)) {
      // Said once per whole km/h gained: a ride broken by a bump is committed in pieces.
      const said = stored.top ? kmh(stored.top) : '';
      stored.top = ride;
      writeStore(stored);
      speedDirty = true;
      if (kmh(ride) !== said) ctx.events.emit('ui:notice', { text: `Fastest ride home: ${kmh(ride)}` });
    }
    ride = 0;
  };

  /* --------------------------------------------------------------- events */
  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== ACTIVITY) return;
      hold(false);
      if (mode === 'countdown') mode = 'run';
    }),
    ctx.events.on('activity:finish', ({ id, improved }) => {
      if (id !== ACTIVITY) return;
      if (improved) {
        stored.splits = splits.slice();
        writeStore(stored);
      }
      endRun();
      refreshRecords();
      offerAgain('Run again');
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== ACTIVITY) return;
      if (mode === 'run') reached = Math.min(COUNT, passed + 1);
      endRun();
      refreshRecords();
      // Wherever the run was stopped, the next one is a key press away (unless the rover has left).
      if (!restart && reason !== 'Fast travel' && reason !== 'Left for another world' && reason !== 'Boarded the rocket') offerAgain('Try again');
    }),
    ctx.events.on('activity:records', () => {
      if (ctx.activities.record(ACTIVITY).best === null) {
        stored.splits = undefined;
        writeStore(stored);
        reached = null;
      }
      refreshRecords();
    }),
    ctx.events.on('action:reset', () => {
      resetPressed = true;
      if (respawned && mode !== 'idle') ctx.activities.cancel('Rover reset');
    }),
    ctx.events.on('rover:respawn', () => {
      if (ctx.worlds.current.id !== 'neptune') return;
      // The reset key ends the run. A fall does not: the rover is back where it last stood and the clock runs on.
      respawned = true;
      if (resetPressed && mode !== 'idle') ctx.activities.cancel('Rover reset');
      ride = 0;
    }),
    ctx.events.on('rover:travel', dropAgain),
    ctx.events.on('world:change', dropAgain),
  ];

  const play = (rate: number): void => {
    (ctx.audio as AudioSystem | undefined)?.play('checkpoint', { rate, volume: 0.6 });
  };

  const debug: DashDebug = {
    get mode() {
      return mode;
    },
    medals: def.medals,
    get passed() {
      return passed;
    },
    get again() {
      return againFor;
    },
    get top() {
      return { visit: visitTop, best: stored.top ?? 0 };
    },
    get folk() {
      return band ? band.stats : null;
    },
    start: startRun,
  };

  return {
    debug,

    fixedUpdate() {
      const rover = ctx.rover as RoverSystem | undefined;
      resetPressed = respawned = false;
      if (!rover) return;
      const p = rover.position;
      const onPier = p.z < GATE.z && p.z > HEAD.z - HEAD.radius && Math.abs(p.x - PIER.from[0]) < PIER.width / 2 + 4;

      // The ride home: the fastest the rover DRIVES downwind out here (nose to the Lee: being
      // blown back up the pier tail first is no ride), outside a run, noted when the ride is over.
      // Only on the deck itself: a rover that went over the side is carried faster by the gale as it falls. And never
      // a rover the flight has: one that flies itself down the pier, at up to 40 m/s, is not driving it.
      const onDeck = onPier && p.y > 0.3 && Math.abs(p.x - PIER.from[0]) < PIER.width / 2 - 0.4;
      if (onDeck && mode === 'idle' && !rover.stowed && !ctx.flight?.busy && rover.forward.z > 0.5 && rover.velocity.z > ride) ride = rover.velocity.z;
      if (ride > 0 && (!onPier || rover.velocity.z < 2)) commitRide();

      if (mode === 'idle') return;
      const run = ctx.activities.current;
      if (!run || run.def.id !== ACTIVITY) {
        // Ended without telling us (should not happen: the events above cover it).
        endRun();
        return;
      }
      if (run.phase !== 'running') return;
      if (mode === 'countdown') {
        mode = 'run';
        hold(false);
      }

      while (passed < COUNT && p.z < FINS[passed].z - 1.2) {
        splits[passed] = run.time;
        ctx.activities.split(splitAt[passed], stored.splits ? run.time - stored.splits[passed] : undefined);
        play(0.6 * 2 ** (passed / 8));
        passed++;
        cue = -1;
      }
      if (p.z < DASH.finishZ && onPier) {
        ctx.activities.finish();
        return;
      }
      if (p.z > GATE.z + 4) {
        ctx.activities.cancel('Back behind the wall');
        return;
      }
      if (run.time > LIMIT) {
        ctx.activities.cancel('Out of time');
        return;
      }

      // What the air is doing where the rover is: the line changes only when that does.
      const t = sinceFront(gale.clock, p.z);
      const now = t >= GUST.length ? 0 : wedgeAt(p.x, p.z) >= 0 ? (t < 0 ? 4 : 3) : t < 0 ? 1 : 2;
      if (now !== cue) {
        cue = now;
        ctx.activities.setStatus(status[passed][now]);
      }
    },

    update(dt, elapsed) {
      pier.update(dt, elapsed);
      band?.update(dt, elapsed);
      followAgain(dt);
      if (recordsDirty) {
        recordsDirty = false;
        pier.records.setCard(recordCard());
      }
      if (speedDirty) {
        speedDirty = false;
        pier.speed.setCard(speedCard());
      }
    },

    dispose() {
      if (mode !== 'idle') ctx.activities.cancel('The pier closed');
      hold(false);
      dropAgain();
      for (const off of offs) off();
      band?.dispose();
      band = null;
      pier.dispose();
    },
  };
}
