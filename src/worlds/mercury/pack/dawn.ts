/**
 * OUTRUN THE DAWN ('mercury.dawn', a score in seconds, roaming).
 *
 * The pad on the spur puts the rover on its mark on the Rim Run, a little way into the night,
 * and holds it for the countdown while a curtain of light rises on the dawn line behind it.
 * Then the day turns about the Gnomon like the hand of a clock, in the direction the Rim Run
 * is lapped, slowly at first and ever faster. The world is cut in two by the line through the
 * Gnomon: the half behind the curtain is day, the half ahead of it is night, and the night
 * ends at the dusk line opposite. The rover must stay in the night. Every moment in the light
 * counts against it (behind the dawn, past the dusk, or on the Gnomon's own rock, which is lit
 * whichever way the hand points), and LIGHT_LIMIT seconds of it in all end the run. The score
 * is the seconds survived.
 *
 * Out on the Rim Run the line moves at 140 m for every radian the hand turns, so it is soon
 * faster than the rover; nearer the Gnomon it sweeps slower, but the ground between is rough
 * (the rays are the ways through it), and the tightest circle, the bare dial at the
 * foot of the massif, ends at the lit rock.
 *
 * It ends cleanly however it ends: caught by the light (the result is recorded), the reset
 * key, a recall from the rim, a quick trip, the rocket. Wherever it ended on this world, the
 * next run is one key away for a while.
 *
 * This is a system of the WORLD, not of the station: the hand is seen, and the rover judged,
 * wherever it is. The station only stands the pad and the board (`attach`).
 *
 * THE MARKS (gold, silver, bronze: 82, 60 and 30 s, in the world's data). Measured with
 * scripted drivers, at low and at high quality:
 *   nobody at the wheel                                                  4.9
 *   the Rim Run, weaving 135 to 156 m out, a late start, no boost       31.6 … 33.7
 *   the Rim Run held well, a late start, no boost                       37.3
 *   the Rim Run all the way, no boost                                   39.5
 *   the Rim Run, weaving, a late start, boost held                      39.5
 *   the Rim Run all the way, boost held                                 47.8
 *   Rim Run on boost, a ray at 27 s, the dial at 16 m/s on 57 m         73.6
 *   no boost anywhere: Rim Run, the ray at 27 s, the dial flat out      89.3
 *   Rim Run on boost, a ray at 24 s or at 33 s, boost on the dial       93.6 … 94.3
 * So bronze is for the Rim Run driven all the way, with or without boost, by a hand that
 * still weaves: the second try of a first visit. Silver cannot be had on the Rim Run alone:
 * it wants a ray, and the dial lapped for half a minute. Gold wants the dial lapped within a
 * tenth of the rover's top speed until the hand has gone round faster than that for some
 * twenty seconds, or the boost used on it. Nobody keeps ahead much past 97 s.
 */
import * as THREE from 'three';
import { formatResult } from '../../../core/activities';
import { edge } from '../../../core/edge';
import type { ActivityDef, AudioSystem, CameraSystem, CardData, GameContext, Interactable, Medal, RoverSystem, SkySystem, System } from '../../../types';
import type { PlacedBeacon } from '../../../world/props';
import { FEEL } from '../feel';
import { createDawnLight, type DawnLight } from './dawnlight';
import { AMBER, CX, CZ, HEAD_START, MASSIF_LIT, RIM_RUN_RADIUS, START, STATION, clockOf, wrapAngle } from './layout';

const WORLD = 'mercury';
const ACTIVITY = 'mercury.dawn';

/** The two warning notes: the light is on the rover; the light is close behind. Made once: they are played from the fixed step. */
const NOTE_LIT = { voice: 'pluck', volume: 0.7, duration: 0.3 } as const;
const NOTE_NEAR = { voice: 'pluck', volume: 0.4, duration: 0.25 } as const;

/** Seconds in the light, in all, that end a run. */
export const LIGHT_LIMIT = 3;
/** The dusk ahead is called this many seconds before the rover, at the rate it is gaining on it, would reach it. */
const DUSK_WARNING = 6;

/**
 * How fast the hand turns, radians a second, `t` seconds into the run. Out on the Rim Run the
 * line moves 140 m for every radian: 9 m/s at the start (half the rover's top speed), the
 * rover's top speed after 20 s and its boost speed after 37 s. On the dial, 50 m from the
 * Gnomon, it passes the rover's top speed after about a minute, and nothing keeps ahead of it
 * for long after that.
 */
export function dawnSpeed(t: number): number {
  return 0.065 + 0.003 * t + 0.00003 * t * t;
}

/**
 * "Again", where a run ended: how long it is offered and how near the rover has to be to the
 * prompt that rides along with it.
 */
const AGAIN = { seconds: 25, radius: 4.5 } as const;

type Mode = 'idle' | 'countdown' | 'running' | 'fading';

/** What the station's board shows. */
export interface DawnRecord {
  best: string | null;
  last: string | null;
  medal: Medal | null;
  /** The next mark to beat, in words. */
  target: string;
  /** Gold, silver, bronze. */
  marks: readonly [string, string, string];
  runs: number;
}

export interface DawnDebug {
  readonly mode: Mode;
  /** Clock angle of the dawn line. */
  readonly dawn: number;
  /** Seconds spent in the light in this run. */
  readonly exposure: number;
  /** The rover's lead over the dawn line, radians: positive in the night. */
  readonly lead: number;
  readonly again: number;
  start(): void;
  /** For checks: stand the dawn line on a clock angle. */
  setDawn(angle: number): void;
}

export interface DawnRun extends System {
  /** Put the rover on its mark and wake the dawn: the start pad's action. */
  start(): void;
  /** The start pad's card; its facts follow the record. */
  readonly card: CardData;
  /** The station hands over its pad and its board when it is built, and null when it goes. */
  attach(place: { pad: PlacedBeacon; show(record: DawnRecord): void } | null): void;
  readonly debug: DawnDebug;
}

export function createDawnRun(ctx: GameContext): DawnRun {
  const light: DawnLight = createDawnLight(ctx);
  const found = ctx.activities.defs.find((candidate) => candidate.id === ACTIVITY);
  if (!found) throw new Error(`Activity ${ACTIVITY} is not in the world's data`);
  const def: ActivityDef = found;
  const medals = def.medals ?? [82, 60, 30];
  const marks = [formatResult(def, medals[0]), formatResult(def, medals[1]), formatResult(def, medals[2])] as const;

  /* ------------------------------------------------------------ the record */

  let place: { pad: PlacedBeacon; show(record: DawnRecord): void } | null = null;
  let recordDirty = true;

  const view = (): DawnRecord => {
    const record = ctx.activities.record(ACTIVITY);
    const target =
      record.medal === 'gold' ? 'Gold standard' : record.medal === 'silver' ? `Gold at ${marks[0]}` : record.medal === 'bronze' ? `Silver at ${marks[1]}` : `Bronze at ${marks[2]}`;
    return {
      best: record.best === null ? null : formatResult(def, record.best),
      last: record.last === null ? null : formatResult(def, record.last),
      medal: record.medal,
      target,
      marks,
      runs: record.plays,
    };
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
    kicker: `${STATION.name} · the Rim Run`,
    title: def.title,
    // Short enough to stand whole on a phone, where the card shows six lines of it.
    body: `Starting wakes the dawn: a curtain of light turns about the Gnomon like a clock hand, ever faster. Stay ahead of it, in the night: ${LIGHT_LIMIT} seconds of light, in all, end the run. It soon outruns the Rim Run: boost, or turn in along a ray of amber studs, where it sweeps slower.`,
    facts: factsFor(),
    tags: ['Seconds survived', 'Boost', 'Roams the whole world'],
    accent: AMBER,
  };
  const refreshRecord = (): void => {
    card.facts = factsFor();
    recordDirty = true;
  };

  /* --------------------------------------------------------------- the run */

  let mode: Mode = 'idle';
  let holding = false;
  /** Clock angle of the dawn line, kept within a turn. */
  let dawn = 0;
  /** How strongly the light shows, 0 … 1, and how fast the hand still turns while it fades. */
  let level = 0;
  let coast = 0;
  /** How fast the hand turned on the last step of the run. */
  let turning = 0;
  let exposure = 0;
  let lead = HEAD_START;
  /** The rover was in the light on the last step. */
  let wasLit = false;
  /** Seconds until the HUD line is looked at again, and what it last said (as a number: see `say`). */
  let statusIn = 0;
  let statusKey = -1;
  /** The one-off word that the Rim Run is lost: not yet said, being said (seconds left), said. */
  let hint = -1;
  /** Seconds until the next warning note. */
  let noteIn = 0;
  /**
   * Whose doing a respawn was. The reset key and the respawn it causes arrive as two events,
   * in either order (whichever of the rover and this system heard the key first): so the key
   * is remembered for a few fixed steps, and a respawn with no key before it waits for the
   * next step before it is taken for a recall from the rim.
   */
  let sinceReset = 1000;
  let respawned = false;

  const STATUS_READY = 'The dawn wakes behind you. Stay ahead of its light';
  const STATUS_HINT = 'The dawn now outruns the Rim Run: boost, or turn in on the amber studs';
  /** The rover's own top speed here, for the moment the Rim Run is lost. */
  const topSpeed = FEEL.topSpeed ?? 14;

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
    if (mode === 'idle' || mode === 'fading') return;
    hold(false);
    place?.pad.setListed(true);
    if (ctx.worlds.current.id === WORLD) {
      // The hand runs on a little and the light dies away.
      mode = 'fading';
      coast = turning;
    } else {
      mode = 'idle';
      level = 0;
      light.set(0, 0);
    }
  };

  /** Is the run counting down already? Then pressing the pad again changes nothing. */
  const counting = (): boolean => {
    const run = ctx.activities.current;
    return run !== null && run.def.id === ACTIVITY && run.phase === 'countdown';
  };

  /*
   * "Again": a prompt without a pad that rides along with the rover for a short while. It is
   * always the nearest thing there is, so it would take the interact key from every pad, board
   * and the rocket's bay for as long as it lasts (a visitor recalled to the station who drove
   * on to a chapter board and used it was sent back to the mark instead). The contract's
   * `yields` says so, but the core does not act on it yet: the offer stands aside by itself,
   * taken off the list while the rover is at anything else and put back when it has left.
   */
  const again: Interactable = { id: 'mercury-dawn-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Run again', yields: true, onActivate: () => startRun() };
  let againFor = 0;
  /** The offer is on the list of interactables right now. */
  let againListed = false;
  const listAgain = (on: boolean): void => {
    if (on === againListed) return;
    againListed = on;
    if (on) ctx.interactions.add(again);
    else ctx.interactions.remove(again.id);
  };
  /** Is the rover at something else it could use? With a little slack once the offer has stood aside, so it does not flicker at a pad's edge. */
  const atSomethingElse = (x: number, z: number): boolean => {
    const slack = againListed ? 1 : 1.15;
    const all = ctx.interactions.all;
    for (let i = 0; i < all.length; i++) {
      const item = all[i];
      if (item === again) continue;
      const reach = item.radius * slack;
      const dx = item.position.x - x;
      const dz = item.position.z - z;
      if (dx * dx + dz * dz <= reach * reach) return true;
    }
    return false;
  };
  const dropAgain = (): void => {
    if (againFor <= 0) return;
    againFor = 0;
    listAgain(false);
  };
  const offerAgain = (prompt: string): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || ctx.worlds.current.id !== WORLD) return;
    again.prompt = prompt;
    again.position.copy(rover.position);
    againFor = AGAIN.seconds;
    listAgain(!atSomethingElse(rover.position.x, rover.position.z));
  };
  const followAgain = (dt: number): void => {
    if (againFor <= 0) return;
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || againFor <= dt || rover.stowed || ctx.worlds.current.id !== WORLD) {
      dropAgain();
      return;
    }
    againFor -= dt;
    again.position.copy(rover.position);
    listAgain(!atSomethingElse(rover.position.x, rover.position.z));
  };

  const startRun = (): void => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || counting() || rover.stowed || ctx.state.cinematic || ctx.worlds.current.id !== WORLD) return;
    dropAgain();
    // Cancels whatever was running, a run of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(ACTIVITY);
    rover.teleport(START.x, START.z, START.heading);
    rover.refillBoost();
    hold(true);
    // Every run is driven on a whole world: the banners at the mark, the stones of the dial
    // and the mirrors stand outside the station's disc, where nothing else puts them back.
    ctx.breakables.restoreAll();
    mode = 'countdown';
    dawn = 0;
    exposure = 0;
    lead = HEAD_START;
    turning = 0;
    wasLit = false;
    statusIn = 0;
    statusKey = -1;
    hint = -1;
    noteIn = 0;
    respawned = false;
    place?.pad.setListed(false);
    ctx.activities.setStatus(STATUS_READY);
  };

  /**
   * The HUD's line. What it says is a kind and one or two small numbers; the text is only
   * written again when those change, a few times a second at most.
   */
  const say = (lit: boolean, onRock: boolean, radius: number, closing: number): void => {
    const left = Math.max(0, Math.ceil((LIGHT_LIMIT - exposure) * 10));
    let kind: number;
    let metres = 0;
    if (lit) {
      // Lit three ways: on the rock, run down by the dawn, or run out of the night into the dusk.
      kind = onRock ? 1 : lead < -Math.PI / 2 ? 6 : 2;
    } else {
      const behind = lead * radius;
      const ahead = (Math.PI - lead) * radius;
      // The dusk is called while there is still time to slow for it: by how soon, not how far.
      if (ahead < behind && (ahead < 30 || ahead < closing * DUSK_WARNING)) {
        kind = 3;
        metres = Math.round(ahead);
      } else if (hint > 0) {
        kind = 4;
      } else {
        kind = 5;
        metres = behind < 30 ? Math.round(behind) : Math.round(behind / 5) * 5;
      }
    }
    const key = kind * 1e6 + metres * 100 + left;
    if (key === statusKey) return;
    statusKey = key;
    const light = (left / 10).toFixed(1);
    let text: string;
    if (kind === 1) text = `The Gnomon's rock is lit! ${light} s of light left`;
    else if (kind === 2) text = `In the light! ${light} s left: get ahead of the dawn`;
    else if (kind === 6) text = `Past the dusk! ${light} s left: slow down for the night`;
    else if (kind === 3) text = `Dusk ${metres} m ahead: ease off, the night ends there`;
    else if (kind === 4) text = STATUS_HINT;
    else text = exposure > 0 ? `Dawn ${metres} m behind · ${light} s of light left` : `Dawn ${metres} m behind`;
    ctx.activities.setStatus(text);
  };

  /* --------------------------------------------------------------- events */

  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== ACTIVITY) return;
      hold(false);
      if (mode === 'countdown') mode = 'running';
    }),
    ctx.events.on('activity:finish', ({ id }) => {
      if (id !== ACTIVITY) return;
      endRun();
      refreshRecord();
      offerAgain('Run again');
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== ACTIVITY) return;
      endRun();
      refreshRecord();
      // Wherever the run was stopped, the next one is a key press away (unless the rover has left).
      if (!restart && reason !== 'Fast travel' && reason !== 'Left for another world') offerAgain('Try again');
    }),
    ctx.events.on('activity:records', refreshRecord),
    ctx.events.on('action:reset', () => {
      sinceReset = 0;
      if (!respawned) return;
      respawned = false;
      if (mode === 'countdown' || mode === 'running') ctx.activities.cancel('Rover reset');
    }),
    // Back at the station by the reset key, or fetched from beyond the rim: that run is over.
    ctx.events.on('rover:respawn', () => {
      if (mode !== 'countdown' && mode !== 'running') return;
      if (sinceReset <= 3) ctx.activities.cancel('Rover reset');
      else respawned = true;
    }),
    ctx.events.on('rover:travel', dropAgain),
    ctx.events.on('world:change', () => {
      dropAgain();
      // Whatever was fading is gone by the time the rover is back.
      if (mode === 'fading') mode = 'idle';
      level = 0;
      light.set(0, 0);
    }),
  ];

  const debug: DawnDebug = {
    get mode() {
      return mode;
    },
    get dawn() {
      return dawn;
    },
    get exposure() {
      return exposure;
    },
    get lead() {
      return lead;
    },
    get again() {
      return againFor;
    },
    start: startRun,
    setDawn(angle) {
      dawn = wrapAngle(angle);
    },
  };

  return {
    start: startRun,
    card,
    debug,
    attach(next) {
      place = next;
      recordDirty = true;
      if (place && (mode === 'countdown' || mode === 'running')) place.pad.setListed(false);
    },

    fixedUpdate(dt) {
      if (sinceReset < 1000) sinceReset++;
      if (respawned) {
        respawned = false;
        if (mode === 'countdown' || mode === 'running') ctx.activities.cancel('Rover recalled from the rim');
      }
      if (mode !== 'countdown' && mode !== 'running') return;
      const run = ctx.activities.current;
      if (!run || run.def.id !== ACTIVITY) {
        // Ended without telling us (should not happen: the events above cover it).
        endRun();
        return;
      }
      const rover = ctx.rover as RoverSystem | undefined;
      if (!rover) return;
      if (rover.stowed || ctx.state.cinematic) {
        ctx.activities.cancel('Boarded the rocket');
        return;
      }
      if (run.phase !== 'running') return;
      if (mode === 'countdown') {
        mode = 'running';
        hold(false);
      }

      const time = run.time;
      const speed = dawnSpeed(time);
      turning = speed;
      dawn = wrapAngle(dawn + speed * dt);
      const p = rover.position;
      const radius = Math.hypot(p.x - CX, p.z - CZ);
      // Positive: ahead of the dawn, in the night. The night ends half a turn ahead, at the dusk.
      lead = wrapAngle(clockOf(p.x, p.z) - dawn);
      const onRock = radius < MASSIF_LIT;
      const lit = lead <= 0 || onRock;
      if (lit) {
        exposure += dt;
        if (!wasLit) (ctx.cameraRig as CameraSystem | undefined)?.shake(0.25);
        if (exposure >= LIGHT_LIMIT) {
          ctx.activities.setScore(time);
          (ctx.sky as SkySystem | undefined)?.flash(0.5, 0.7);
          ctx.activities.finish(time);
          return;
        }
      }
      wasLit = lit;
      ctx.activities.setScore(time);

      // Once, when the hand is faster out on the Rim Run than the rover's top speed.
      if (hint < 0 && speed * RIM_RUN_RADIUS > topSpeed) hint = radius > RIM_RUN_RADIUS - 30 ? 5 : 0;
      else if (hint > 0) hint = Math.max(0, hint - dt);

      // A note while the light is on the rover, and a softer one while it is close behind.
      noteIn -= dt;
      if (noteIn <= 0) {
        const audio = ctx.audio as AudioSystem | undefined;
        if (lit) {
          audio?.tone(6, NOTE_LIT);
          noteIn = 0.45;
        } else if (lead * radius < 16) {
          audio?.tone(16, NOTE_NEAR);
          noteIn = 0.8;
        } else {
          noteIn = 0.2;
        }
      }

      statusIn -= dt;
      if (statusIn <= 0) {
        statusIn = 0.2;
        say(lit, onRock, radius, Math.max(0, (rover.speed > 0 ? rover.speed : 0) - speed * radius));
      }
    },

    update(dt, elapsed) {
      const rover = ctx.rover as RoverSystem | undefined;
      followAgain(dt);
      if (recordDirty && place) {
        recordDirty = false;
        place.show(view());
      }
      if (mode === 'idle') return;
      if (mode === 'fading') {
        coast *= Math.exp(-dt * 1.4);
        dawn = wrapAngle(dawn + coast * dt);
        level = Math.max(0, level - dt / 2.2);
        if (level <= 0) mode = 'idle';
      } else {
        // The curtain rises during the countdown.
        level = Math.min(1, level + dt / 1.6);
      }
      // The light belongs to the plain. Out over the horizon (src/contract/edge.ts) it dims
      // with the rover's own dome and is out where the dome is whole: the curtain's far end
      // stands 18 m past the radius, 8 m from where the rover is carried round, and the glow
      // under the wheels is day on one side of the world where it is night on the other. With
      // none of it drawn there, the picture is the same before the carry and after it. (The
      // run itself has ended by then, where the dome is whole: core/activities.ts.)
      light.set(dawn, level * (1 - edge.weight));
      if (rover) light.update(elapsed, rover.position);
    },

    dispose() {
      if (mode === 'countdown' || mode === 'running') ctx.activities.cancel('Mercury closed');
      hold(false);
      dropAgain();
      for (const off of offs) off();
      place = null;
      light.dispose();
    },
  };
}
