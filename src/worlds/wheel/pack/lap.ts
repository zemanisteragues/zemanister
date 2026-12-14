/**
 * ONCE ROUND ('wheel.lap', a time, roaming): a lap of the ring through its eight gates.
 *
 * The start pad lies where the loop road enters the Roundhouse from the north. It puts the
 * rover on the first gate's line, facing north along the road, and holds it for the count.
 * From GO the lap may be driven EITHER WAY: the first gate taken, the next one north or the
 * next one south, sets the direction, and from there the gates are taken in turn, an eighth
 * of the ring apart, the lit one ahead. The eighth is the first again: the clock stops on its
 * line. North is with the spin, heavy and sure; south is against it, light, fast in the air,
 * and the gates are low: a gate is taken by crossing its line UNDER its bar and between its
 * uprights, in the lap's direction. A rover that floats over one has not taken it, and goes
 * back for it.
 *
 * The lap crosses the Meridian, where the rover is carried one length round ('rover:shift'
 * by 'ring': nothing ends). A gate is found by its place along the ring, the nearest way
 * round, and the gates are counted, so the carry changes nothing here.
 *
 * WHAT ENDS IT without a time: the reset key, a recall, three minutes on the clock, going
 * aboard a ship or lifting off, and (the service's own) a quick trip or another world.
 * Wherever it ends, "Lap again" rides with the rover for a short while.
 *
 * RULES IT KEEPS. Not offered, and not started, while the flight has the rover or it floats
 * free. The gates are the world's (pack/land.ts): this only lights them, and they are back at
 * their resting glow whenever no lap is on. The lit gate pulses; with reduced motion it is
 * steady. Every status line is made once; nothing is allocated per step or per frame.
 * `dispose` ends a lap under way, releases the rover and takes the pad and the offer away.
 * The marks are reasoned, not driven (../places.ts).
 *
 * DEBUG: `window.__zemanister.systems['wheel:lap'].debug`: `gates` (where they stand),
 * `next` (the gate ahead, -1 before the first is taken or with no lap on), `direction`
 * ('north', 'south' or null), `phase`, `taken`, `marks` (gold, silver, bronze), `again`
 * (seconds the offer still stands), `start()` (true if a lap began).
 */
import * as THREE from 'three';
import { formatResult } from '../../../core/activities';
import { TUNING } from '../../../vehicle/tuning';
import { createPropSet, headingTo } from '../../../world/props';
import type { ActivityDef, AudioSystem, CardData, GameContext, Interactable, System } from '../../../types';
import { RING } from '../../../contract/ring';
import { floorHeight } from '../ground';
import { GATES } from '../places';
import type { WheelLand } from './land';
import { CX, CZ, GATE, LIGHT, START, WORLD } from './layout';

const ACTIVITY = 'wheel.lap';
const COUNT = GATES.count;
const COUNTDOWN = 3;
/** A lap that takes longer than this is stopped, seconds. */
const LIMIT = 180;
/** A gate's line is looked for only this near it along the ring, metres: the far side of the ring is the same line by arithmetic. */
const NEAR = 30;
/** How far either side of a gate's middle its line reaches: half its span, and the rover's own half width. */
const REACH = GATE.span / 2 + 0.6;
/** "Again", where a lap ended: how long it is offered, how near the rover has to be to the prompt that rides along with it. */
const AGAIN = { seconds: 25, radius: 4.5 } as const;
/** How brightly a gate glows: at rest, behind the rover in a lap, and ahead (it pulses between the two; steady with reduced motion). */
const GLOW = { rest: 1, passed: 0.3, ahead: [1.3, 2.4], steady: 2 } as const;
/** Reasons a lap is cancelled with which the rover is leaving: no retry is offered then (nor to a rover the flight has, whatever the reason reads). */
const LEAVING: readonly string[] = ['Fast travel', 'Left for another world', 'Went aboard'];

type Mode = 'idle' | 'countdown' | 'run';

/* The lines for the HUD, made once: [gates taken], by the way round. */
const READY = 'Ready. North with the spin, or south against it';
const OPEN = `Gate 1 of ${COUNT} · north or south`;
const STATUS = {
  north: Array.from({ length: COUNT }, (_unused, taken) => `Gate ${taken + 1} of ${COUNT} · with the spin`),
  south: Array.from({ length: COUNT }, (_unused, taken) => `Gate ${taken + 1} of ${COUNT} · against the spin`),
} as const;
const SPLITS: readonly string[] = Array.from({ length: COUNT }, (_unused, taken) => `Gate ${taken + 1} of ${COUNT}`);

export interface WheelLap extends System {
  readonly debug: {
    readonly gates: readonly { x: number; z: number }[];
    readonly next: number;
    readonly direction: 'north' | 'south' | null;
    readonly phase: Mode;
    readonly taken: number;
    readonly marks: readonly [number, number, number] | undefined;
    readonly again: number;
    start(): boolean;
  };
}

export function createLap(ctx: GameContext, land: WheelLand): WheelLap {
  const found = ctx.activities.defs.find((candidate) => candidate.id === ACTIVITY);
  if (!found) throw new Error(`[zemanister] the activity "${ACTIVITY}" is not in the Wheel's data`);
  const def: ActivityDef = found;
  const gates = land.gates.spots;
  const props = createPropSet(ctx, 'wheel-lap');
  const still = ctx.reducedMotion;

  /* -------------------------------------------------------------- the card */
  const marks = def.medals ? (def.medals.map((mark) => formatResult(def, mark)) as [string, string, string]) : null;
  const factsFor = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(ACTIVITY);
    return [
      { label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) },
      ...(marks ? [{ label: 'Gold', value: marks[0] }, { label: 'Silver', value: marks[1] }, { label: 'Bronze', value: marks[2] }] : []),
    ];
  };
  const card: CardData = {
    kicker: 'The Roundhouse · The loop road',
    title: def.title,
    body: `Once round the ring through its ${COUNT} gates, either way: the first gate you take sets the direction. North, with the spin, the rover is heavy and holds the road. South, against it, the rover is light and floats: come down for each gate, they are low. The clock stops back on this line.`,
    facts: factsFor(),
    tags: ['Timed', `${COUNT} gates`, 'Either way round'],
    accent: LIGHT,
  };

  /* --------------------------------------------------------------- the lap */
  let mode: Mode = 'idle';
  let holding = false;
  /** +1 northward (the gates' own order), -1 southward, 0 until the first gate is taken. */
  let direction = 0;
  /** The gate ahead once the direction is set; and how many are taken. */
  let next = -1;
  let taken = 0;
  /** Where the rover was along the road from each gate on the last step, metres north of its line; NaN when it was not near. */
  const before = new Float32Array(COUNT).fill(Number.NaN);
  let lit = false;

  const hold = (on: boolean): void => {
    if (on) {
      ctx.rover.setHeld(true);
      holding = true;
    } else if (holding) {
      ctx.rover.setHeld(false);
      holding = false;
    }
  };

  /** Is gate `index` one the rover may take now? */
  const ahead = (index: number): boolean => (direction === 0 ? index === 1 || index === COUNT - 1 : index === next);

  /** Every gate at its resting glow. */
  const rest = (): void => {
    if (!lit) return;
    lit = false;
    for (let index = 0; index < COUNT; index++) land.gates.light(index, GLOW.rest);
  };
  /** The gates as a lap has them: the one ahead (both, before the first is taken) bright, the others low. */
  const light = (elapsed: number): void => {
    lit = true;
    const pulse = still ? GLOW.steady : GLOW.ahead[0] + (GLOW.ahead[1] - GLOW.ahead[0]) * (0.5 + 0.5 * Math.sin(elapsed * 5));
    for (let index = 0; index < COUNT; index++) land.gates.light(index, ahead(index) ? pulse : GLOW.passed);
  };

  /** A lap of ours is over, however it ended. */
  const endRun = (): void => {
    if (mode === 'idle') return;
    mode = 'idle';
    next = -1;
    hold(false);
    pad.setListed(true);
  };

  const counting = (): boolean => {
    const run = ctx.activities.current;
    return run !== null && run.def.id === ACTIVITY && run.phase === 'countdown';
  };

  /* -------------------------------------------------------------- "again" */
  const again: Interactable = { id: 'wheel-lap-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Lap again', yields: true, onActivate: () => void startRun() };
  let againFor = 0;
  const dropAgain = (): void => {
    if (againFor <= 0) return;
    againFor = 0;
    ctx.interactions.remove(again.id);
  };
  const offerAgain = (prompt: string): void => {
    if (ctx.worlds.current.id !== WORLD) return;
    again.prompt = prompt;
    again.position.copy(ctx.rover.position);
    if (againFor <= 0) ctx.interactions.add(again);
    againFor = AGAIN.seconds;
  };
  const followAgain = (dt: number): void => {
    if (againFor <= 0) return;
    const rover = ctx.rover;
    // Not for a rover the flight has, or one put away: the offer goes.
    if (againFor <= dt || rover.stowed || ctx.flight?.busy) {
      dropAgain();
      return;
    }
    againFor -= dt;
    again.position.copy(rover.position);
  };

  const startRun = (): boolean => {
    const rover = ctx.rover;
    if (!rover || counting() || rover.stowed || rover.weightless || ctx.state.cinematic || ctx.flight?.busy) return false;
    dropAgain();
    // Cancels whatever was running, a lap of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(ACTIVITY, { countdown: COUNTDOWN });
    const mark = gates[0];
    rover.teleport(mark.x, mark.z, headingTo(mark.x, mark.z, mark.x + mark.tx, mark.z + mark.tz));
    rover.refillBoost();
    hold(true);
    mode = 'countdown';
    direction = 0;
    next = -1;
    taken = 0;
    before.fill(Number.NaN);
    pad.setListed(false);
    ctx.activities.setStatus(READY);
    return true;
  };

  const pad = props.beacon(
    {
      id: 'wheel-lap-start',
      position: new THREE.Vector3(CX + START.east, 0, CZ + START.south),
      radius: 3.4,
      prompt: 'Start the lap',
      card,
      onActivate: () => void startRun(),
    },
    { color: LIGHT, radius: 1.8 },
  );

  const play = (rate: number): void => {
    (ctx.audio as AudioSystem | undefined)?.play('checkpoint', { rate, volume: 0.6 });
  };

  /* --------------------------------------------------------------- events */
  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== ACTIVITY) return;
      hold(false);
      if (mode === 'countdown') {
        mode = 'run';
        ctx.activities.setStatus(OPEN);
      }
    }),
    ctx.events.on('activity:finish', ({ id }) => {
      if (id !== ACTIVITY) return;
      endRun();
      card.facts = factsFor();
      offerAgain('Lap again');
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== ACTIVITY) return;
      endRun();
      // Wherever the lap was stopped, the next one is a key press away (unless the rover has left).
      if (!restart && !LEAVING.includes(reason) && !ctx.flight?.busy) offerAgain('Try again');
    }),
    ctx.events.on('activity:records', () => {
      card.facts = factsFor();
    }),
    ctx.events.on('rover:respawn', ({ cause }) => {
      if (mode === 'idle' || ctx.worlds.current.id !== WORLD) return;
      // Put back at the Roundhouse, by the visitor's own key or by a recall: either way the lap is broken.
      ctx.activities.cancel(cause === 'reset' ? 'Rover reset' : 'Rover recalled');
    }),
    ctx.events.on('rover:travel', dropAgain),
    ctx.events.on('world:change', dropAgain),
  ];

  const debug: WheelLap['debug'] = {
    gates: gates.map((gate) => ({ x: gate.x, z: gate.z })),
    get next() {
      return next;
    },
    get direction() {
      return direction > 0 ? 'north' : direction < 0 ? 'south' : null;
    },
    get phase() {
      return mode;
    },
    get taken() {
      return taken;
    },
    marks: def.medals,
    get again() {
      return againFor;
    },
    start: startRun,
  };

  return {
    debug,

    fixedUpdate() {
      if (mode === 'idle') return;
      const run = ctx.activities.current;
      if (!run || run.def.id !== ACTIVITY) {
        // Ended without telling us (should not happen: the events above cover it).
        endRun();
        return;
      }
      const rover = ctx.rover;
      // Gone aboard a ship, or lifted off: the flight ends the run itself the step it takes the rover; this is the net under that.
      if (ctx.flight?.busy || rover.stowed) {
        ctx.activities.cancel('Went aboard');
        return;
      }
      if (run.phase !== 'running') return;
      if (mode === 'countdown') {
        mode = 'run';
        hold(false);
        ctx.activities.setStatus(OPEN);
      }
      if (run.time > LIMIT) {
        ctx.activities.cancel('Out of time');
        return;
      }

      const p = rover.position;
      // Under a gate's bar: the wheels no higher over the land there than the bar.
      const low = p.y - TUNING.rideHeight - floorHeight(p.x, p.z) <= GATE.height;
      for (let index = 0; index < COUNT; index++) {
        const gate = gates[index];
        const dx = p.x - gate.x;
        // The nearest way round the ring: a rover just across the Meridian from a gate is still beside it.
        let dz = p.z - gate.z;
        dz -= RING.length * Math.round(dz / RING.length);
        const along = dx * gate.tx + dz * gate.tz;
        const was = before[index];
        before[index] = Math.abs(along) < NEAR ? along : Number.NaN;
        if (!ahead(index) || !low || !(Math.abs(was) < NEAR) || !(Math.abs(along) < NEAR)) continue;
        // Which way this gate must be crossed: the way of the lap, or, before the first, the way that leads away from the start.
        const way = direction !== 0 ? direction : index === 1 ? 1 : -1;
        if (!(way > 0 ? was < 0 && along >= 0 : was > 0 && along <= 0)) continue;
        if (Math.abs(dx * -gate.tz + dz * gate.tx) > REACH) continue;

        if (direction === 0) direction = way;
        taken++;
        if (taken >= COUNT) {
          ctx.activities.finish();
          return;
        }
        next = (index + direction + COUNT) % COUNT;
        ctx.activities.split(SPLITS[taken - 1]);
        ctx.activities.setStatus((direction > 0 ? STATUS.north : STATUS.south)[taken]);
        play(0.6 * 2 ** (taken / COUNT));
        // One gate a step is all a rover can take.
        break;
      }
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      followAgain(dt);
      if (mode === 'idle') rest();
      else light(elapsed);
    },

    dispose() {
      if (mode !== 'idle') ctx.activities.cancel('The Wheel closed');
      hold(false);
      dropAgain();
      rest();
      for (const off of offs) off();
      props.dispose();
    },
  };
}
