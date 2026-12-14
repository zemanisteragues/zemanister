/**
 * DUNE SEA and its sample run.
 *
 * The camp stands on the level disc at the west edge of the dunes (see dunes/layout.ts for the
 * ground as built and where everything stands). The visitor arrives facing east: the gate that
 * names the place straight ahead, and through it the apron with the drop-off plate, open to
 * the dunes on its far side.
 *
 * THE SAMPLE RUN ('dunes.samples', a time, roaming). The pad on the plate puts the rover on its
 * mark and holds it for the countdown while nine canisters light up out in the dunes, each
 * under a tall beam. Driving through a canister's ring takes it, in any order. With all nine
 * aboard the plate lights up under a column of light: driving onto it stops the clock. The
 * reset key, a recall from the rim, or a minute without a pickup ends the run.
 *
 * The positions never change, so times compare, and the order matters: see SAMPLES in
 * dunes/layout.ts for the fast loop and for what the nearest beacon every time costs.
 */
import * as THREE from 'three';
import { formatResult } from '../../core/activities';
import { createPropSet } from '../props';
import type { ActivityDef, AudioSystem, CardData, GameContext, Interactable, RoverSystem, SfxName, System, Vec3Like } from '../../types';
import { CampBatch } from './dunes/batch';
import { buildCamp } from './dunes/camp';
import { buildField } from './dunes/field';
import { COLLECT_RADIUS, FIELD, PLATE, SAMPLES, SAMPLE_REACH, ZONE, reach } from './dunes/layout';
import { createSamples } from './dunes/samples';

const ACTIVITY = 'dunes.samples';
const STORE_KEY = 'zemanister.dunes.v1';
const COUNT = SAMPLES.length;

/**
 * Marks for gold, silver and bronze, seconds. Measured with scripted drivers on this layout,
 * the same at high and low quality. "Tight" drivers steer for the inside of each ring and
 * brake for the turn that follows, as a practised driver does; the "keyboard" driver uses full
 * lock or none, lifts off late, brakes only after a miss and never boosts.
 *   the loop, tight, boost held on the straights          19.0 … 19.4
 *   the loop, tight, no boost                              20.8 (9 … 1), 21.2 (1 … 9)
 *   the loop through the middle of every ring, no boost    21.5 … 22.0
 *   the loop, keyboard                                     23.9 … 25.0
 *   nearest beacon first (1 2 4 5 7 8 9 3 6): with boost 30.7, without 33.6, keyboard 37.0
 * So gold needs the loop and the boost, silver needs the loop (nearest first does not reach it
 * however it is driven), and bronze is for bringing all nine home.
 * Boost wants judgment at the east end: held from the deep trough up over crest B towards 7
 * and 6, a scripted driver left the ground on the crests, ran out to 189 m (the signal warning
 * starts at 187 m) and into the rim, and came home in 31 s.
 */
const MEDALS: readonly [number, number, number] = [20.4, 28, 70];

/** Seconds without a pickup (or, with all aboard, without reaching the plate) before the run is stopped. */
const IDLE_LIMIT = 60;
/** The status line counts the last seconds of that down. */
const WARN_FROM = 15;
/**
 * "Again", where a run ended: how long it is offered, how near the rover has to be to the prompt
 * that rides along with it, and how far from the plate it still holds outside the dune field.
 * A finish crosses the plate at speed and, measured with nobody on the controls, the rover is
 * at rest 10 to 25 m on in the camp, or 56 to 61 m on when it came in from the east with the
 * boost burning and rolled out through the gate. The nearest prompt of another place is 68 m
 * from the plate. Seconds, metres.
 */
const AGAIN = { seconds: 25, radius: 4.5, reach: 65 } as const;

type Mode = 'idle' | 'countdown' | 'collect' | 'return';

interface Stored {
  /** Clock at each pickup of the best run, in the order they were taken. */
  splits: number[];
}

function readStore(): number[] | null {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Stored> | null;
    const splits = parsed?.splits;
    if (!Array.isArray(splits) || splits.length !== COUNT || !splits.every((t) => typeof t === 'number' && Number.isFinite(t))) return null;
    return splits;
  } catch {
    // Storage blocked or damaged: splits simply have nothing to compare with.
    return null;
  }
}

function writeStore(splits: readonly number[] | null): void {
  try {
    if (splits) window.localStorage.setItem(STORE_KEY, JSON.stringify({ splits: [...splits] } satisfies Stored));
    else window.localStorage.removeItem(STORE_KEY);
  } catch {
    /* see readStore */
  }
}

export interface DunesDebug {
  readonly samples: typeof SAMPLES;
  readonly plate: typeof PLATE;
  readonly medals: readonly [number, number, number];
  readonly poles: readonly { x: number; z: number }[];
  readonly mode: Mode;
  /** Seconds the offer to go again still stands; 0 when it is not up. */
  readonly again: number;
  /** Indices of the samples still out there. */
  remaining(): number[];
  start(): void;
}

export function createDunes(ctx: GameContext): System {
  const color = ZONE.color;
  const props = createPropSet(ctx, 'dunes');
  const batch = new CampBatch(props.group, 'dunes-static');

  for (const [i, spot] of SAMPLES.entries()) {
    // Never expected: the layout is fixed. But a sample out of reach would make the run impossible.
    if (reach(spot.x, spot.z) > SAMPLE_REACH || Math.hypot(spot.x - FIELD.x, spot.z - FIELD.z) > FIELD.radius) {
      console.warn(`[zemanister] dunes: sample ${i + 1} lies outside the dune field or the drivable ground`);
    }
  }

  const camp = buildCamp(ctx, props, batch);
  const field = buildField(ctx, props, batch);
  const samples = createSamples(ctx, props.group, SAMPLES, color);

  const play = (name: SfxName, opts?: { volume?: number; rate?: number; at?: Vec3Like }): void => {
    // The audio system is installed after the places, and may have failed to start.
    (ctx.audio as AudioSystem | undefined)?.play(name, opts);
  };

  /* ------------------------------------------------------------ the record */

  const def: ActivityDef = { id: ACTIVITY, zone: 'dunes', title: 'Sample run', kind: 'time', medals: MEDALS, roaming: true };
  ctx.activities.register(def);

  let bestSplits = readStore();
  /** Canisters the last run of this visit brought in; null before the first. */
  let brought: number | null = null;
  let boardDirty = true;

  const marks = MEDALS.map((mark) => formatResult(def, mark)) as [string, string, string];
  const showBoard = (): void => {
    const record = ctx.activities.record(ACTIVITY);
    const target =
      record.medal === 'gold'
        ? 'Gold standard'
        : record.medal === 'silver'
          ? `Gold at ${marks[0]}`
          : record.medal === 'bronze'
            ? `Silver at ${marks[1]}`
            : `Bronze at ${marks[2]}`;
    camp.log.show({
      best: record.best === null ? null : formatResult(def, record.best),
      last: record.last === null ? null : formatResult(def, record.last),
      medal: record.medal,
      target,
      marks,
      samples: COUNT,
      brought,
      runs: record.plays,
    });
  };

  const factsFor = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(ACTIVITY);
    return [
      { label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) },
      { label: 'Gold', value: marks[0] },
      { label: 'Silver', value: marks[1] },
      { label: 'Bronze', value: marks[2] },
    ];
  };
  const card: CardData = {
    kicker: `${ZONE.name} · ${ZONE.subtitle}`,
    title: def.title,
    body: `${COUNT} sample canisters stand out in the dunes, each under a beam of light. Collect them in any order, then bring them back to this plate. The clock stops when you are on it.`,
    facts: factsFor(),
    tags: ['Timed', 'Any order', `${COUNT} samples`],
    accent: color,
  };
  const refreshRecords = (): void => {
    card.facts = factsFor();
    boardDirty = true;
  };

  /* --------------------------------------------------------------- the run */

  let mode: Mode = 'idle';
  let holding = false;
  const left = SAMPLES.map(() => false);
  let taken = 0;
  /** Seconds since the last pickup (or the start). */
  let idle = 0;
  /** The second last shown in the count-down of the idle limit. */
  let warned = -1;
  const splits = SAMPLES.map(() => 0);

  // The lines for the HUD, made once.
  const statusAt = SAMPLES.map((_, k) => `Samples ${k} / ${COUNT}`);
  const splitAt = SAMPLES.map((_, k) => `Sample ${k + 1} of ${COUNT}`);
  const STATUS_READY = `${COUNT} samples, any order. Bring them back to this plate`;
  const STATUS_HOME = `All ${COUNT} aboard. Back to the drop-off plate at the camp`;
  /** One step up the scale per pickup, starting an octave under the checkpoint chime. */
  const rateAt = SAMPLES.map((_, k) => 0.5 * 2 ** (k / 5));
  const _at = { x: 0, y: 0, z: 0 };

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
    samples.setAllShown(false);
    for (let i = 0; i < COUNT; i++) left[i] = false;
    camp.setPlate('idle');
    pad.setListed(true);
  };

  /** Is the run counting down already? Then pressing the pad again changes nothing. */
  const counting = (): boolean => {
    const run = ctx.activities.current;
    return run !== null && run.def.id === ACTIVITY && run.phase === 'countdown';
  };

  /**
   * "Again", one key away from wherever a run ended: a prompt without a pad that rides along
   * with the rover for a short while, so it is still there when a rover that crossed the plate
   * at speed has rolled to a stop. It goes when the rover leaves the place.
   */
  const again: Interactable = { id: 'dunes-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Run again', yields: true, onActivate: () => startRun() };
  let againFor = 0;
  const dropAgain = (): void => {
    if (againFor <= 0) return;
    againFor = 0;
    ctx.interactions.remove(again.id);
  };
  const offerAgain = (prompt: string): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || ctx.worlds.current.id !== 'mars') return;
    again.prompt = prompt;
    again.position.copy(rover.position);
    if (againFor <= 0) ctx.interactions.add(again);
    againFor = AGAIN.seconds;
  };
  const followAgain = (dt: number): void => {
    if (againFor <= 0) return;
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover) return;
    const p = rover.position;
    const near = (p.x - PLATE.x) ** 2 + (p.z - PLATE.z) ** 2 < AGAIN.reach * AGAIN.reach;
    if (againFor <= dt || !(near || (p.x - FIELD.x) ** 2 + (p.z - FIELD.z) ** 2 < FIELD.radius * FIELD.radius)) {
      dropAgain();
      return;
    }
    againFor -= dt;
    again.position.copy(p);
  };

  const startRun = (): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || counting()) return;
    dropAgain();
    // Cancels whatever was running, a run of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(ACTIVITY);
    rover.teleport(PLATE.x, PLATE.z, PLATE.heading);
    rover.refillBoost();
    hold(true);
    field.restore();
    mode = 'countdown';
    taken = 0;
    idle = 0;
    warned = -1;
    for (let i = 0; i < COUNT; i++) left[i] = true;
    samples.setAllShown(true);
    camp.setPlate('out');
    pad.setListed(false);
    ctx.activities.setStatus(STATUS_READY);
  };

  const collect = (i: number, time: number): void => {
    left[i] = false;
    samples.setShown(i, false);
    samples.pop(i);
    splits[taken] = time;
    const delta = bestSplits ? time - bestSplits[taken] : undefined;
    _at.x = SAMPLES[i].x;
    _at.y = samples.ground(i) + 1;
    _at.z = SAMPLES[i].z;
    play('collect', { rate: rateAt[taken], volume: 0.7, at: _at });
    taken++;
    idle = 0;
    warned = -1;
    if (taken < COUNT) {
      ctx.activities.setStatus(statusAt[taken]);
      ctx.activities.split(splitAt[taken - 1], delta);
    } else {
      mode = 'return';
      camp.setPlate('open');
      ctx.activities.setStatus(STATUS_HOME);
      ctx.activities.split(`All ${COUNT} aboard`, delta);
    }
  };

  /* -------------------------------------------------------------- the pad */

  const pad = props.beacon(
    {
      id: 'dunes-start',
      position: new THREE.Vector3(PLATE.x, ctx.terrain.heightAt(PLATE.x, PLATE.z), PLATE.z),
      radius: 3.4,
      prompt: 'Start the sample run',
      card,
      onActivate: startRun,
    },
    { color, radius: 1.8 },
  );
  // The pad's dark plate joins the camp's paint (it then stays while the pad is out of play, as part of the drop-off plate).
  batch.take(pad);
  batch.build();

  /* --------------------------------------------------------------- events */

  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== ACTIVITY) return;
      hold(false);
      if (mode === 'countdown') mode = 'collect';
      idle = 0;
      // The service puts back what broke at the camp; the poles in the field are too far out for it.
      field.restore();
      ctx.activities.setStatus(statusAt[0]);
    }),
    ctx.events.on('activity:finish', ({ id, improved }) => {
      if (id !== ACTIVITY) return;
      brought = COUNT;
      if (improved) {
        bestSplits = splits.slice();
        writeStore(bestSplits);
      }
      endRun();
      refreshRecords();
      offerAgain('Run again');
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== ACTIVITY) return;
      if (mode === 'collect' || mode === 'return') brought = taken;
      endRun();
      refreshRecords();
      // Wherever the run was stopped, the next one is a key press away (unless the rover has left).
      if (!restart && reason !== 'Fast travel') offerAgain('Try again');
    }),
    ctx.events.on('activity:records', () => {
      if (ctx.activities.record(ACTIVITY).best === null) {
        bestSplits = null;
        writeStore(null);
        brought = null;
      }
      refreshRecords();
    }),
    // Back at the camp's spawn by the reset key, or fetched from beyond the rim: that run is over.
    ctx.events.on('rover:respawn', ({ cause }) => {
      if (mode !== 'idle') ctx.activities.cancel(cause === 'reset' ? 'Rover reset' : cause === 'range' ? 'Rover recalled from the rim' : 'Rover recalled');
    }),
    ctx.events.on('rover:travel', dropAgain),
    ctx.events.on('world:change', dropAgain),
  ];

  const debug: DunesDebug = {
    samples: SAMPLES,
    plate: PLATE,
    medals: MEDALS,
    poles: field.poles,
    get mode() {
      return mode;
    },
    get again() {
      return againFor;
    },
    remaining() {
      const out: number[] = [];
      for (let i = 0; i < COUNT; i++) if (left[i]) out.push(i);
      return out;
    },
    start: startRun,
  };

  const R2 = COLLECT_RADIUS * COLLECT_RADIUS;
  const PLATE2 = PLATE.radius * PLATE.radius;

  const system: System & { debug: DunesDebug } = {
    debug,

    fixedUpdate(dt) {
      if (mode === 'idle') return;
      const run = ctx.activities.current;
      if (!run || run.def.id !== ACTIVITY) {
        // Ended without telling us (should not happen: the events above cover it).
        endRun();
        return;
      }
      if (run.phase !== 'running') return;
      const rover = ctx.rover as RoverSystem | undefined;
      if (!rover) return;
      if (mode === 'countdown') {
        mode = 'collect';
        hold(false);
      }
      const p = rover.position;
      if (mode === 'collect') {
        for (let i = 0; i < COUNT; i++) {
          if (!left[i]) continue;
          const dx = p.x - SAMPLES[i].x;
          const dz = p.z - SAMPLES[i].z;
          if (dx * dx + dz * dz < R2) collect(i, run.time);
        }
      } else {
        const dx = p.x - PLATE.x;
        const dz = p.z - PLATE.z;
        if (dx * dx + dz * dz < PLATE2) {
          ctx.activities.finish();
          return;
        }
      }

      idle += dt;
      if (idle > IDLE_LIMIT) {
        ctx.activities.cancel(mode === 'return' ? 'The samples were not brought back in time' : `No sample for ${IDLE_LIMIT} seconds`);
        return;
      }
      const seconds = Math.ceil(IDLE_LIMIT - idle);
      if (seconds <= WARN_FROM && seconds !== warned) {
        // Once a second, and only in the last quarter of a minute.
        warned = seconds;
        ctx.activities.setStatus(mode === 'return' ? `All ${COUNT} aboard. ${seconds} s to reach the plate` : `Samples ${taken} / ${COUNT}. ${seconds} s to find the next`);
      }
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      camp.update(dt, elapsed);
      samples.update(dt, elapsed);
      followAgain(dt);
      if (boardDirty) {
        boardDirty = false;
        showBoard();
      }
    },

    dispose() {
      if (mode !== 'idle') ctx.activities.cancel('The camp closed');
      hold(false);
      dropAgain();
      for (const off of offs) off();
      samples.dispose();
      camp.dispose();
      field.dispose();
      batch.dispose();
      props.dispose();
    },
  };
  return system;
}
