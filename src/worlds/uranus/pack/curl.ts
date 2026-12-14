/**
 * THE LONG SLIDE ('uranus.curl', a score, roaming): you are the curling stone.
 *
 * The pad on the push-off (the rubber end of the walkway) puts the rover on its mark and
 * holds it for the countdown. Then it drives down the lane. At the hack line, 31 m on, the
 * engine is cut and the steering goes dead: from there the rover is a stone, and slides on
 * in the line and at the speed it crossed with, slowed only by the ice. The handbrake is all
 * that is left, and all it does is scrub speed. Where the stone comes to rest is measured
 * from the pin, 66 m past the hack line: 50 points within 1.5 m, 30 within 4 m, 20 within
 * 7 m, 10 within 10 m. A marker stays there, the rover is put back on the push-off, and the
 * next stone goes. Three stones a run, 150 points at most. The lane is marked for it: every
 * ten metres a rung with the speed a stone should still have there (rink.ts).
 *
 * HOW THE STONE SLIDES. The rover's tyres are given the least grip there is (pack/ice.ts)
 * and its controls are pinned to neutral but for the handbrake. What then decides the slide
 * is one push (`RoverApi.addPush`): it holds the rover to the stone, a point that loses `MU`
 * of its speed every second (and `SCRUB` more while the handbrake is held) and never turns.
 * So the outcome is the same for every visitor: it depends on the speed and the line at the
 * hack line and on the handbrake, not on what the tyres made of a patch of ice. And should
 * the controls come back to life behind the pack's back (a test that pins them itself), the
 * push still holds the stone to its line: with the throttle and full lock held all the way
 * down, a stone came to rest within 0.15 m of where it stops left alone.
 *
 * WAYS IT ENDS. Three stones at rest: the run is finished and recorded. A stone that leaves
 * the lane sideways or goes through the back of the house scores nothing and the run goes
 * on. Passing the hack line outside the lane is a foul stone: nothing, and on. The run is
 * called off when no stone crosses the hack line within 25 s of being let go, when the rover
 * leaves the sheet before throwing, on the reset key, on a recall, a quick trip or a flight.
 * However it ended, "Slide again" rides with the rover for a while; after a reset it stands
 * on the spawn the rover was put back on instead.
 *
 * MEDALS (CURL_MEDALS in places.ts: gold 110, silver 80, bronze 40). From scripted throws on
 * this sheet, real runs through the pad, three stones each. What a stone does after the hack
 * line is the model's, so the numbers are the same on every quality tier:
 *   flat out (48 km/h at the line), then 47, then 39, hands off             0 +  0 +  0 =   0
 *   by the dial, two km/h out: 45, 41, 44.5, hands off                     20 + 20 + 20 =  60
 *   by the dial, one km/h out: 44, 42, 43.5, hands off                     30 + 30 + 30 =  90
 *   by the dial, to the half: 43.0, 42.6, 43.3, hands off                  50 + 50 + 30 = 130
 *     (the third rests 1.4 to 1.6 m out: on another go it was a 50, and the run 150)
 *   thrown hot (46 to 48) and the brake held while the dial is over the
 *     rung, let go a quarter of a second late                              30 + 30 + 30 =  90
 *   thrown hot, the brake tapped for a quarter of a second at a time       30 + 30 + 30 =  90
 *   thrown hot, tapped for an eighth of a second at a time                 30 + 30 + 50 = 110
 * One km/h at the line is 3.1 m at the pin, and the house is 10 m deep either way: a first
 * stone thrown flat out sails through, which is the lesson of the first run. Bronze is the
 * second run of someone who then throws by the dial and lands two stones in the house.
 * Silver is three stones within a km/h or so, or a hot stone brought back with the brake.
 * Gold wants one on the button and the other two inside the 4 m ring: the brake in short
 * taps against the rungs, or a throttle held to half a km/h, which a keyboard cannot do.
 */
import * as THREE from 'three';
import { formatResult } from '../../../core/activities';
import type { ActivityDef, AudioSystem, CardData, GameContext, Interactable, RoverPush, System } from '../../../types';
import type { Beings } from '../../../world/life';
import type { Band } from '../../../world/life';
import { createPropSet } from '../../../world/props';
import { SHEET } from '../places';
import type { Ice } from './ice';
import { WATCHERS } from './layout';
import { SIDLERS } from './people';
import { buildRink, kmh } from './rink';
import { SIGNAL, WORLD, type Breath } from './tones';

const ACTIVITY = 'uranus.curl';
/** Why a run was called off when the rover was put back on a spawn. */
const RESET = 'Rover reset';
const RECALLED = 'Rover recalled';

/** Metres from the hack line to the pin. */
const RANGE = SHEET.hack - SHEET.pin;
/**
 * The speed at the hack line from which a stone left alone stops on the pin: a whole number
 * on the rover's dial, so that the line can be crossed by it.
 */
const HACK_KMH = 43;
export const HACK_SPEED = HACK_KMH / 3.6;
/** What the ice takes from a stone, m/s²: such that that stone stops on the pin. */
export const MU = (HACK_SPEED * HACK_SPEED) / (2 * RANGE);
/**
 * What the handbrake takes on top, m/s². Gentle on purpose: a stone cannot be sped up again,
 * so every tenth of a second the brake is held too long costs (at this rate) half a km/h and
 * about a metre at the pin, which a visitor can still judge. At twice the rate a driver who
 * let go a quarter of a second late was seven metres short every time.
 */
const SCRUB = 1.6;
/** How firmly the push holds the rover to the stone: to its velocity (1/s) and to where it is (1/s²). */
const SERVO = 18;
const SERVO_PLACE = 24;

/** Seconds a stone may take to cross the hack line once it is let go. */
const THROW_LIMIT = 25;
/** Seconds the rover is held where a stone stopped, and on the push-off before the next. */
const REST = 2.2;
const READY = 1.2;
/** Before throwing, this far from the lane's middle or behind the push-off is leaving the sheet. */
const STRAY = { side: 22, behind: 16 } as const;
/** A stone is off the sheet this far from the lane's middle, or this far past the back line. */
const OFF = { side: SHEET.off, back: 2.5 } as const;
/**
 * "Again", where a run ended: how long it is offered (less after a reset, which puts the rover
 * on the port among other prompts), how near the rover has to be to the prompt, and how far
 * from the middle of the Rink it still holds while it rides with the rover.
 */
const AGAIN = { seconds: 25, afterReset: 12, radius: 4.5, reach: 78 } as const;

/** The controls of a stone: no engine, no steering. The handbrake is left to the visitor. */
const CUT = { throttle: 0, steer: 0, boost: false } as const;
/** What the handbrake is called on each kind of control (ui/controls.ts). */
const HANDBRAKE = { keyboard: 'X', gamepad: 'B', touch: 'BRAKE' } as const;

type Mode = 'idle' | 'countdown' | 'ready' | 'runup' | 'slide' | 'rest';

export interface CurlDebug {
  readonly mode: Mode;
  /** Stones thrown so far in this run, and what each scored. */
  readonly thrown: number;
  readonly scores: readonly number[];
  /** Metres from the pin at which each stone of this run came to rest (-1: off the sheet). */
  readonly rests: readonly number[];
  readonly total: number;
  readonly hackSpeed: number;
  /** The stone's friction and the handbrake's, m/s². */
  readonly mu: number;
  readonly scrub: number;
  readonly again: number;
  start(): void;
}

function pointsFor(distance: number): number {
  for (let i = 0; i < SHEET.rings.length; i++) if (distance <= SHEET.rings[i]) return SHEET.points[i];
  return 0;
}

export async function createRink(ctx: GameContext, ice: Ice | null, beings: Beings | null, breath: Breath): Promise<System & { debug: CurlDebug }> {
  const props = createPropSet(ctx, 'uranus-rink-props');
  const art = await buildRink(ctx, props.group, (metres) => Math.sqrt(2 * MU * metres), breath);
  await breath('uranus:rink watchers');
  const audio = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;

  // Sidlers who watch the stones come in: beside the house, off the sheet.
  let watchers: Band | null = null;
  if (beings) {
    watchers = beings.band({
      members: [{ species: SIDLERS, count: 3 }],
      center: [WATCHERS.x, WATCHERS.z],
      radius: WATCHERS.radius,
      spots: [
        { x: WATCHERS.x - 2.5, z: WATCHERS.z - 3, kind: 'gaze', faceAt: [SHEET.x, SHEET.pin] },
        { x: WATCHERS.x - 1.5, z: WATCHERS.z + 1, kind: 'idle', faceAt: [SHEET.x, SHEET.pin] },
        { x: WATCHERS.x + 1, z: WATCHERS.z + 4, kind: 'rest', faceAt: [SHEET.x, SHEET.hack] },
        { x: WATCHERS.x + 2, z: WATCHERS.z - 1, kind: 'idle', faceAt: [SHEET.x, SHEET.pin] },
      ],
      seed: 4415,
    });
  }

  await breath('uranus:rink pad');

  /* ------------------------------------------------------------ the record */

  const found = ctx.activities.defs.find((candidate) => candidate.id === ACTIVITY);
  const def: ActivityDef = found ?? { id: ACTIVITY, zone: 'tiltyard', title: 'The long slide', kind: 'score', unit: 'points', unitOne: 'point', roaming: true };
  const medals = def.medals;
  const marks = medals ? (medals.map((mark) => formatResult(def, mark)) as [string, string, string]) : null;
  const factsFor = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(ACTIVITY);
    const facts = [{ label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) }];
    if (marks) facts.push({ label: 'Gold', value: marks[0] }, { label: 'Silver', value: marks[1] }, { label: 'Bronze', value: marks[2] });
    return facts;
  };
  const card: CardData = {
    kicker: 'The Rink · curling',
    title: def.title,
    // Short enough to be read whole in the six lines a phone gives a card.
    body: `You are the stone. At the hack line the engine cuts and the steering goes dead: only the handbrake is left (${HANDBRAKE.keyboard} on keys, ${HANDBRAKE.gamepad} on a pad, ${HANDBRAKE.touch} on touch). Cross the line at ${kmh(HACK_SPEED)} km/h and stop on the pin, ${RANGE} m on. The ice is marked with the speed to have.`,
    facts: factsFor(),
    tags: [`${SHEET.stones} stones`, `${SHEET.points[0]} on the button`, 'Handbrake only'],
    accent: SIGNAL,
  };

  /* --------------------------------------------------------------- the run */

  let mode: Mode = 'idle';
  let holding = false;
  let cut = false;
  /** Index of the stone in play, 0 … 2. */
  let stone = 0;
  let total = 0;
  const scores: number[] = [];
  const rests: number[] = [];
  /** Seconds in the current mode. */
  let clock = 0;
  /** Seconds the stone has been all but still. */
  let still = 0;
  /** The rover's z on the last step: the hack line is crossed between two steps. */
  let lastZ = 0;
  /** The stone's velocity and where it is: what the push holds the rover to. */
  let stoneX = 0;
  let stoneZ = 0;
  let stoneAtX = 0;
  let stoneAtZ = 0;
  /** Whole metres to the pin last shown, so the status changes once a metre. */
  let shown = -1;
  /** Seconds since the reset key, and whether the rover was put back on a spawn since the last step. */
  let sinceReset = 60;
  let fetched = false;

  // Lines for the HUD, made once: a stone's number, and its metres to go.
  const READY_LINE = Array.from({ length: SHEET.stones }, (_, k) => `Stone ${k + 1} of ${SHEET.stones}. Cross the hack line at about ${kmh(HACK_SPEED)} km/h`);
  // The handbrake by its name on whatever the visitor last touched: the HUD's own hint bar does not list it.
  const slideLines = (hold: string): string[][] =>
    Array.from({ length: SHEET.stones }, (_, k) => Array.from({ length: 131 }, (_unused, metres) => `Stone ${k + 1}: engine off. Hold ${hold} to slow. ${metres} m to the pin`));
  const SLIDE_LINE = { keyboard: slideLines(HANDBRAKE.keyboard), gamepad: slideLines(HANDBRAKE.gamepad), touch: slideLines(HANDBRAKE.touch) } as const;

  const hold = (on: boolean): void => {
    if (on) {
      ctx.rover.setHeld(true);
      holding = true;
    } else if (holding) {
      ctx.rover.setHeld(false);
      holding = false;
    }
  };

  /** Engine and steering off, or back. Only what this place pinned is ever let go. */
  const cutEngine = (on: boolean): void => {
    if (on === cut) return;
    cut = on;
    if (ice) ice.stone = on;
    ctx.input.setOverride(on ? CUT : null);
  };

  const toStart = (): void => {
    ctx.rover.teleport(SHEET.x, SHEET.start, 0);
    hold(true);
    lastZ = SHEET.start;
  };

  /** A run of ours is over, however it ended. */
  const endRun = (): void => {
    if (mode === 'idle') return;
    mode = 'idle';
    cutEngine(false);
    hold(false);
    pad.setListed(true);
  };

  const counting = (): boolean => {
    const run = ctx.activities.current;
    return run !== null && run.def.id === ACTIVITY && run.phase === 'countdown';
  };

  /* "Again", one key away from wherever a run ended: a prompt that rides with the rover. */
  const again: Interactable = { id: 'uranus-curl-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Slide again', yields: true, onActivate: () => startRun() };
  let againFor = 0;
  const dropAgain = (): void => {
    if (againFor <= 0) return;
    againFor = 0;
    ctx.interactions.remove(again.id);
  };
  /**
   * On and round the Rink the offer rides with the rover. After a reset it stands where the
   * rover was put, on the port: riding along there it would be the nearest prompt all the way
   * to a chapter board or up the ramp, and the key meant for those would start a run instead.
   */
  let againStands = false;
  const offerAgain = (prompt: string, seconds: number, stands: boolean): void => {
    if (ctx.worlds.current.id !== WORLD) return;
    again.prompt = prompt;
    again.position.copy(ctx.rover.position);
    if (againFor <= 0) ctx.interactions.add(again);
    againFor = seconds;
    againStands = stands;
  };

  const startRun = (): void => {
    // Not from inside the rocket, during a flight or its chooser, or from another world.
    if (counting() || ctx.rover.stowed || ctx.state.cinematic || ctx.flight?.busy || ctx.worlds.current.id !== WORLD) return;
    dropAgain();
    // Cancels whatever was running, a run of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(ACTIVITY);
    stone = 0;
    total = 0;
    scores.length = 0;
    rests.length = 0;
    art.clearMarkers();
    toStart();
    mode = 'countdown';
    clock = 0;
    pad.setListed(false);
    ctx.activities.setStatus(READY_LINE[0]);
  };

  /** The stone in play is done: `distance` from the pin, or -1 if it left the sheet. */
  const score = (distance: number, why: string): void => {
    const points = distance < 0 ? 0 : pointsFor(distance);
    cutEngine(false);
    scores.push(points);
    rests.push(distance);
    total += points;
    ctx.activities.setScore(total);
    const p = ctx.rover.position;
    if (distance >= 0) art.placeMarker(stone, p.x, p.z, ctx.rover.heading);
    ctx.activities.setStatus(distance < 0 ? `Stone ${stone + 1}: ${why}` : `Stone ${stone + 1}: ${formatResult(def, points)}, ${distance.toFixed(1)} m from the pin`);
    if (points >= SHEET.points[0]) audio()?.play('score', { volume: 0.9 });
    else if (points > 0) audio()?.play('collect', { rate: 0.6 + points / 60, volume: 0.7 });
    else audio()?.play('miss', { volume: 0.6 });
    // Held where it stopped, so that where it stopped is seen. (A stone that left the sheet is still moving: it is fetched.)
    if (distance >= 0) hold(true);
    mode = 'rest';
    clock = 0;
  };

  /* -------------------------------------------------------------- the push */

  const servo: RoverPush = {
    world: WORLD,
    sample(position, velocity, out) {
      if (mode !== 'slide' || fetched) return;
      out.x = SERVO * (stoneX - velocity.x) + SERVO_PLACE * (stoneAtX - position.x);
      out.z = SERVO * (stoneZ - velocity.z) + SERVO_PLACE * (stoneAtZ - position.z);
    },
  };
  const pushing = ctx.rover.addPush(servo);

  /* --------------------------------------------------------------- the pad */

  const pad = props.beacon(
    {
      id: 'uranus-curl-start',
      position: new THREE.Vector3(SHEET.x, ctx.terrain.heightAt(SHEET.x, SHEET.start), SHEET.start),
      radius: 4.6,
      prompt: 'Start the long slide',
      card,
      onActivate: startRun,
    },
    { color: SIGNAL, radius: 1.9, focusGlow: 0.5 },
  );

  /* ---------------------------------------------------------------- events */

  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== ACTIVITY || mode !== 'countdown') return;
      hold(false);
      mode = 'runup';
      clock = 0;
      audio()?.play('whistle', { volume: 0.5 });
    }),
    ctx.events.on('activity:finish', ({ id }) => {
      if (id !== ACTIVITY) return;
      endRun();
      card.facts = factsFor();
      offerAgain('Slide again', AGAIN.seconds, false);
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== ACTIVITY) return;
      endRun();
      card.facts = factsFor();
      if (restart || reason === 'Fast travel' || reason === 'Left for another world' || reason === 'Boarded the rocket') return;
      const reset = reason === RESET || reason === RECALLED;
      offerAgain('Try again', reset ? AGAIN.afterReset : AGAIN.seconds, reset);
    }),
    ctx.events.on('activity:records', () => {
      card.facts = factsFor();
    }),
    ctx.events.on('action:reset', () => {
      sinceReset = 0;
    }),
    // Back at the port's spawn by the reset key, or fetched from beyond the rim: that run is
    // over. Which of the two it was is only known once both events are in, so the run is
    // called off on the next step; the stone's push lets go at once.
    ctx.events.on('rover:respawn', () => {
      if (mode !== 'idle') fetched = true;
    }),
    ctx.events.on('rover:travel', dropAgain),
    ctx.events.on('world:change', () => {
      dropAgain();
      // The service has called the run off by now; this is for a stone whose run ended some other way.
      cutEngine(false);
    }),
  ];

  const debug: CurlDebug = {
    get mode() {
      return mode;
    },
    get thrown() {
      return scores.length;
    },
    scores,
    rests,
    get total() {
      return total;
    },
    hackSpeed: HACK_SPEED,
    mu: MU,
    scrub: SCRUB,
    get again() {
      return againFor;
    },
    start: startRun,
  };

  return {
    debug,

    fixedUpdate(dt) {
      sinceReset += dt;
      if (fetched) {
        fetched = false;
        if (mode !== 'idle') ctx.activities.cancel(sinceReset < 0.75 ? RESET : RECALLED);
        return;
      }
      if (mode === 'idle') return;
      const run = ctx.activities.current;
      if (!run || run.def.id !== ACTIVITY) {
        // Ended without telling us (should not happen: the events above cover it).
        endRun();
        return;
      }
      if (run.phase !== 'running') return;
      if (mode === 'countdown') {
        mode = 'runup';
        clock = 0;
        hold(false);
      }
      clock += dt;
      const p = ctx.rover.position;
      const across = Math.abs(p.x - SHEET.x);

      if (mode === 'ready') {
        if (clock >= READY) {
          hold(false);
          mode = 'runup';
          clock = 0;
        }
      } else if (mode === 'runup') {
        if (lastZ > SHEET.hack && p.z <= SHEET.hack) {
          if (across <= SHEET.half) {
            // Over the hack line, in the lane: from here it is a stone.
            const v = ctx.rover.velocity;
            stoneX = v.x;
            stoneZ = v.z;
            stoneAtX = p.x;
            stoneAtZ = p.z;
            still = 0;
            shown = -1;
            cutEngine(true);
            mode = 'slide';
            clock = 0;
            audio()?.play('cutoff', { volume: 0.6 });
          } else {
            score(-1, 'passed the hack line outside the lane. Foul');
          }
        } else if (across > STRAY.side || p.z > SHEET.south + STRAY.behind) {
          ctx.activities.cancel('Left the sheet');
          return;
        } else if (clock > THROW_LIMIT) {
          ctx.activities.cancel(`No stone thrown in ${THROW_LIMIT} seconds`);
          return;
        }
      } else if (mode === 'slide') {
        // The stone: slower by what the ice takes, and by what the handbrake scrubs; never turned.
        const speed = Math.hypot(stoneX, stoneZ);
        const loss = (MU + (ctx.input.state.brake ? SCRUB : 0)) * dt;
        if (speed <= loss) {
          stoneX = 0;
          stoneZ = 0;
        } else {
          const keep = (speed - loss) / speed;
          stoneX *= keep;
          stoneZ *= keep;
        }
        stoneAtX += stoneX * dt;
        stoneAtZ += stoneZ * dt;
        const distance = Math.hypot(p.x - SHEET.x, p.z - SHEET.pin);
        if (across > OFF.side) {
          score(-1, 'off the side of the sheet');
        } else if (p.z < SHEET.north - OFF.back) {
          score(-1, 'through the house and out the back');
        } else if (stoneX === 0 && stoneZ === 0) {
          const v = ctx.rover.velocity;
          still = v.x * v.x + v.z * v.z < 0.09 ? still + dt : 0;
          if (still > 0.3 || clock > 60) score(distance, '');
        } else {
          const metres = Math.min(130, Math.round(distance));
          if (metres !== shown) {
            shown = metres;
            ctx.activities.setStatus(SLIDE_LINE[ctx.input.lastDevice][stone][metres]);
          }
        }
      } else if (mode === 'rest') {
        if (clock >= REST) {
          stone++;
          if (stone >= SHEET.stones) {
            hold(false);
            ctx.activities.finish(total);
            return;
          }
          toStart();
          ctx.activities.setStatus(READY_LINE[stone]);
          mode = 'ready';
          clock = 0;
        }
      }
      lastZ = p.z;
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      watchers?.update(dt, elapsed);
      if (againFor > 0) {
        againFor -= dt;
        const p = ctx.rover.position;
        // It goes when the time is up, when the rover has left the Rink for the rest of the
        // world, or (standing on the port) when the rover has driven off it.
        const left = againStands
          ? Math.hypot(p.x - again.position.x, p.z - again.position.z) > AGAIN.radius
          : Math.hypot(p.x - SHEET.x, p.z - (SHEET.south + SHEET.north) / 2) > AGAIN.reach;
        if (againFor <= 0 || left) {
          againFor = 0;
          ctx.interactions.remove(again.id);
        } else if (!againStands) {
          again.position.copy(p);
        }
      }
    },

    dispose() {
      if (mode !== 'idle') ctx.activities.cancel('The Rink closed');
      cutEngine(false);
      hold(false);
      dropAgain();
      for (const off of offs) off();
      pushing.remove();
      watchers?.dispose();
      art.dispose();
      props.dispose();
    },
  };
}
