/**
 * HANG TIME ('pluto.hang'): ride the geysers and stay off the ground.
 *
 * The start pad at the head of the track puts the rover on its mark, facing the vent by the
 * station, and counts down while every vent on the heart rises. The plume throws whatever
 * drives onto it about 18 m up; the clock runs from the moment the wheels leave the ice.
 * Steer for another plume and arrive while it is blowing to be thrown again. The run ends
 * when the wheels are back on the ground, and the score is the seconds aloft, capped at 60.
 *
 * THE RULES, exactly:
 *  - The clock starts when the rover is off its wheels after a plume has taken hold of it (a
 *    hop on the way to the vent does not start it).
 *  - It stops when two wheels have been on the ground for `TOUCH` seconds without a break
 *    (or the rover has lain on it that long, should it come down on its side, or has come
 *    to rest on top of something), and what counts is the time up to the first of them. A shorter touch is forgiven: a plume that
 *    catches the rover as its wheels brush the ice still counts as "thrown again".
 *  - At 60 s the run is over, in the air, with the full minute.
 *  - No throw within `REACH_LIMIT` seconds of the start, the reset key, a recall from the
 *    rim, a quick trip or boarding the rocket end the run without a score.
 *
 * WHEN THE VENTS BLOW is in vents.ts: all of them from the countdown to the first throw,
 * then each rests in its turn, the same way every run, so a route can be learned.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import { formatResult } from '../../../core/activities';
import { createPropSet, headingTo, makeBillboard } from '../../../world/props';
import type { ActivityDef, CardData, GameContext, Interactable, System } from '../../../types';
import type { Geysers } from './geysers';
import { HANG_BOARD, HANG_ID, START } from './layout';
import { WARM } from './tones';

const WORLD = 'pluto';
/** Seconds aloft at which the run is over. */
const CAP = 60;
/** Seconds of unbroken ground contact that end a run. */
const TOUCH = 0.3;
/** A rover whose centre is lower than this over the ground and no longer rising or falling is lying on it. Metres. */
const LYING = 1.4;
/**
 * A rover slower than this in every direction has come to rest, wherever that is. m/s. (At
 * the top of a throw straight up it is this slow for a tenth of a second, less than `TOUCH`.)
 */
const STILL = 0.2;
/** Seconds from the start by which a plume must have thrown the rover. */
const REACH_LIMIT = 30;
/**
 * How near the start mark its prompt is offered. Metres. A rover comes up the track from the
 * pad at 9 to 10 m/s and needs 11 m to stop: with this it is still in reach when it has
 * stopped (with 3 m, the prompt was gone half a second after it showed).
 */
const START_REACH = 8;
/** "Again", where a run ended: how long it is offered and how near the rover has to be. */
const AGAIN = { seconds: 45, radius: 4.5 } as const;
/** How long the board shows the run just made before it goes back to the record. Seconds. */
const NEWS_SECONDS = 10;

/** Reasons a run is cancelled with which the rover is leaving: no retry is offered then. */
const LEAVING: readonly string[] = ['Fast travel', 'Left for another world', 'Boarded the rocket'];

/** Status lines, made once: nothing is put together while the rover is in the air. */
const PLUME_TEXT: readonly string[] = Array.from({ length: 41 }, (_, n) => (n <= 1 ? 'Thrown: steer for the next plume' : `Plume ${n}: steer for the next one`));

type Phase = 'idle' | 'countdown' | 'approach' | 'air';

export interface Hang extends System {
  readonly debug: { start(): void; readonly phase: Phase; readonly aloft: number; readonly plumes: number; readonly again: boolean };
}

export function createHang(ctx: GameContext, geysers: Geysers): Hang {
  const def: ActivityDef = ctx.activities.defs.find((candidate) => candidate.id === HANG_ID) ?? { id: HANG_ID, zone: 'farpost', title: 'Hang time', kind: 'score', unit: 's', decimals: 1, roaming: true };
  const medals = def.medals ?? null;
  const props = createPropSet(ctx, 'pluto-hang');

  /* -------------------------------------------------------------- cards */
  const facts = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(HANG_ID);
    const list = [{ label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) }];
    if (medals) {
      list.push({ label: 'Gold', value: formatResult(def, medals[0]) }, { label: 'Silver', value: formatResult(def, medals[1]) }, { label: 'Bronze', value: formatResult(def, medals[2]) });
    }
    return list;
  };
  const card: CardData = {
    kicker: 'Far Post · The heart',
    title: def.title,
    body: 'Drive onto the plume ahead: it throws the rover 18 metres up. Steer in the air for another plume and reach it while it blows to be thrown again; the ring on the ground shows where the rover is coming down. The score is the seconds before the wheels touch, up to a full minute.',
    facts: facts(),
    tags: ['Scored', 'Seconds aloft'],
    accent: WARM,
  };

  /* -------------------------------------------------------------- board */
  const board = makeBillboard({ width: 4.4, height: 2.5, clearance: 1.25, color: WARM });
  props.place(board, { x: HANG_BOARD.x, z: HANG_BOARD.z, heading: headingTo(HANG_BOARD.x, HANG_BOARD.z, START.x, START.z + 6) });
  let news: { headline: string; value: string; detail: string } | null = null;
  let newsFor = 0;
  let boardDirty = true;
  const showBoard = (): void => {
    const record = ctx.activities.record(HANG_ID);
    if (news) {
      board.setCard({ kicker: `${def.title} · ${news.headline}`, title: news.value, body: news.detail, accent: WARM });
      return;
    }
    const rows = [{ label: 'Best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) }];
    if (record.last !== null) rows.push({ label: 'Last', value: formatResult(def, record.last) });
    if (medals) rows.push({ label: 'Gold · Silver · Bronze', value: `${medals[0]} · ${medals[1]} · ${medals[2]} s` });
    board.setCard({ kicker: 'Far Post · The heart', title: def.title, body: 'Seconds off the ground, plume to plume.', facts: rows, accent: WARM });
  };

  /* ------------------------------------------------------------- the run */
  let phase: Phase = 'idle';
  let holding = false;
  /** Seconds since the start signal, seconds aloft, and the length of the ground contact in progress. */
  let clock = 0;
  let aloft = 0;
  let touch = 0;
  /** Plumes that have thrown the rover this run, and tenths of a second last shown. */
  let plumes = 0;
  let shown = -1;
  /** The rover was beyond the drivable ground on the last step: a respawn that follows is a recall, not the reset key. */
  let beyond = false;
  const [centerX, centerZ] = WORLDS[WORLD].center;
  const edge = WORLDS[WORLD].radius;

  const hold = (on: boolean): void => {
    if (on) {
      ctx.rover.setHeld(true);
      holding = true;
    } else if (holding) {
      ctx.rover.setHeld(false);
      holding = false;
    }
  };

  /** A run of ours is over, however it ended. */
  const endRun = (): void => {
    if (phase === 'idle') return;
    phase = 'idle';
    hold(false);
    geysers.release();
  };

  const counting = (): boolean => {
    const current = ctx.activities.current;
    return current !== null && current.def.id === HANG_ID && current.phase === 'countdown';
  };

  const start = (): void => {
    if (counting() || ctx.worlds.current.id !== WORLD) return;
    // Cancels whatever was running, a run of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(HANG_ID);
    again.withdraw();
    ctx.rover.teleport(START.x, START.z, START.heading);
    ctx.rover.refillBoost();
    hold(true);
    geysers.arm();
    phase = 'countdown';
    clock = aloft = touch = 0;
    plumes = 0;
    shown = -1;
    news = null;
    newsFor = 0;
    boardDirty = true;
    ctx.activities.setStatus('Straight on, onto the plume');
  };

  const finish = (seconds: number): void => {
    const value = Math.min(CAP, Math.max(0, Math.round(seconds * 10) / 10));
    ctx.activities.setScore(value);
    ctx.activities.finish(value);
  };

  /* --------------------------------------------------------------- again */
  /**
   * "Again", one key away from wherever a run ended: a prompt without a pad that rides along
   * with the rover. It goes when its time is up, and before that when the rover leaves the
   * world or is put away. Riding with the rover it would always be the nearest prompt, so it
   * steps aside wherever another one is in reach (the start pad, a chapter board).
   */
  const againItem: Interactable = { id: 'pluto-hang-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Hang again', yields: true, onActivate: () => start() };
  let againLeft = 0;
  let againListed = false;
  const crowded = (x: number, z: number): boolean => {
    const all = ctx.interactions.all;
    for (let i = 0; i < all.length; i++) {
      const item = all[i];
      if (item.id === againItem.id) continue;
      const reach = item.radius + 1.5;
      if ((item.position.x - x) ** 2 + (item.position.z - z) ** 2 < reach * reach) return true;
    }
    return false;
  };
  const list = (on: boolean): void => {
    if (on === againListed) return;
    againListed = on;
    if (on) ctx.interactions.add(againItem);
    else ctx.interactions.remove(againItem.id);
  };
  const again = {
    offer(): void {
      if (ctx.worlds.current.id !== WORLD || ctx.rover.stowed || ctx.state.cinematic) return;
      againLeft = AGAIN.seconds;
    },
    withdraw(): void {
      againLeft = 0;
      list(false);
    },
    update(dt: number): void {
      if (againLeft <= 0) return;
      againLeft -= dt;
      const p = ctx.rover.position;
      if (againLeft <= 0 || ctx.rover.stowed) {
        again.withdraw();
        return;
      }
      againItem.position.set(p.x, p.y, p.z);
      list(!crowded(p.x, p.z));
    },
  };

  /* ---------------------------------------------------------------- pad */
  // The prompt reaches well beyond the pad: nothing stops quickly here, and whoever rolls over
  // the mark can still take it.
  props.beacons([{ id: 'pluto-hang', position: new THREE.Vector3(START.x, 0, START.z), radius: START_REACH, prompt: 'Start hang time', card, onActivate: start }], { color: WARM, radius: 1.8 });

  /* -------------------------------------------------------------- events */
  const offs = [
    geysers.onThrow(() => {
      if (phase !== 'approach' && phase !== 'air') return;
      plumes += 1;
      if (plumes === 1) geysers.launch();
      // Each plume a step higher up the scale, so a chain is heard climbing.
      ctx.audio?.tone(8 + Math.min(plumes, 12), { voice: 'chime', volume: 0.7, duration: 1.6 });
      ctx.activities.setStatus(PLUME_TEXT[Math.min(plumes, PLUME_TEXT.length - 1)]);
    }),
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== HANG_ID) return;
      hold(false);
      if (phase !== 'countdown') return;
      phase = 'approach';
      clock = 0;
    }),
    ctx.events.on('activity:finish', (result) => {
      if (result.id !== HANG_ID) return;
      const made = plumes;
      endRun();
      const gap = result.previous === null ? 0 : Math.abs(result.value - result.previous);
      news = {
        headline: result.value >= CAP ? 'The full minute' : result.previous === null ? 'First flight' : result.improved ? 'New best' : 'Last flight',
        value: formatResult(def, result.value),
        detail:
          result.previous === null || gap === 0
            ? `${made} ${made === 1 ? 'plume' : 'plumes'} ridden`
            : result.improved
              ? `${formatResult(def, gap)} longer than before, on ${made} ${made === 1 ? 'plume' : 'plumes'}`
              : `${formatResult(def, gap)} short of your best`,
      };
      newsFor = NEWS_SECONDS;
      card.facts = facts();
      boardDirty = true;
      again.offer();
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== HANG_ID) return;
      endRun();
      // Not when a fresh start replaced it, nor when the rover is on its way elsewhere.
      if (!restart && !LEAVING.includes(reason)) again.offer();
    }),
    ctx.events.on('activity:records', () => {
      card.facts = facts();
      boardDirty = true;
    }),
    // The reset key or a recall from the rim puts the rover back at the station: that run is over.
    ctx.events.on('rover:respawn', ({ cause }) => {
      if (phase !== 'idle' && ctx.activities.current?.def.id === HANG_ID) ctx.activities.cancel(beyond ? 'Carried past the rim' : cause === 'reset' ? 'Rover reset' : 'Rover recalled');
    }),
    ctx.events.on('world:change', () => again.withdraw()),
    ctx.events.on('rover:travel', () => again.withdraw()),
  ];

  const system: Hang = {
    fixedUpdate(dt) {
      if (phase === 'idle') return;
      beyond = Math.hypot(ctx.rover.position.x - centerX, ctx.rover.position.z - centerZ) > edge;
      const current = ctx.activities.current;
      if (!current || current.def.id !== HANG_ID) {
        // Ended without telling us (should not happen: the events above cover it).
        endRun();
        return;
      }
      if (current.phase !== 'running') return;
      hold(false);
      const rover = ctx.rover;
      clock += dt;

      if (phase === 'approach') {
        if (plumes > 0 && !rover.grounded) {
          phase = 'air';
          aloft = touch = 0;
          return;
        }
        if (clock > REACH_LIMIT) ctx.activities.cancel('No plume reached in time');
        return;
      }

      aloft += dt;
      // Down: on its wheels, lying on the ground on its side or its roof (it lands on slopes
      // too), or come to rest on top of something with its wheels in the air (a hut, a boulder).
      const p = rover.position;
      const v = rover.velocity;
      const lying = p.y - ctx.terrain.heightAt(p.x, p.z) < LYING && Math.abs(v.y) < 0.6;
      const atRest = v.x * v.x + v.y * v.y + v.z * v.z < STILL * STILL;
      touch = rover.grounded || lying || atRest ? touch + dt : 0;
      if (touch >= TOUCH) {
        finish(aloft - touch);
        return;
      }
      if (aloft - touch >= CAP) {
        finish(CAP);
        return;
      }
      const tenths = Math.floor((aloft - touch) * 10);
      if (tenths !== shown) {
        shown = tenths;
        ctx.activities.setScore(tenths / 10);
      }
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      again.update(dt);
      if (newsFor > 0) {
        newsFor -= dt;
        if (newsFor <= 0) {
          news = null;
          boardDirty = true;
        }
      }
      if (boardDirty) {
        boardDirty = false;
        showBoard();
      }
    },

    dispose() {
      if (phase !== 'idle' && ctx.activities.current?.def.id === HANG_ID) ctx.activities.cancel('Far Post closed');
      endRun();
      again.withdraw();
      for (const off of offs) off();
      props.dispose();
    },

    debug: {
      start,
      get phase(): Phase {
        return phase;
      },
      get aloft(): number {
        return aloft - touch;
      },
      get plumes(): number {
        return plumes;
      },
      get again(): boolean {
        return againLeft > 0 && againListed;
      },
    },
  };
  return system;
}
