/**
 * Gravity as spin: what the Wheel's turning does to the rover, and what the rover is told of it.
 *
 * THE LAW. The Wheel turns once in 31 s, and in the frame that turns with it, unrolled into
 * the level strip the physics has, a rover that drives along the ring at `v` m/s with the
 * spin (north), `h` metres over the floor, rising at `u` m/s, goes round at
 * `turn = RING.spin + v / RING.radius` radians a second and feels
 *
 *   down       (radius - h) x turn²           (at rest on the floor: the world's own gravity)
 *   spinward   2 x u x turn x radius / (radius - h)   (rising throws it north, falling south)
 *
 * The world's gravity supplies the first at rest; this adds the DIFFERENCE, as one push. So
 * driving north the rover is heavy (two and a half weights at 14 m/s) and its engine labours
 * (the push is weight: `laden`), driving south it is light (a sixth), a hop against the spin
 * is a float of fifty metres and more, and a hop on the spot lands a little north of where it
 * left. A second push is the air, which turns with the Wheel: a drag on a rover in the air
 * towards the floor's own speed. It is what ends a float (with it off, the spin still gives
 * the weight back as the speed changes).
 *
 * THE GRIP'S FLOOR. A tyre holds its load times the world's `slip`, and the load is the felt
 * weight: against the spin at 14 m/s the tyres would hold 1.26 m/s² sideways, less than the
 * loop road's own bends ask. So on every fixed step the grip is scaled up until the tyres
 * hold GRIP_FLOOR m/s², as far as `setGrip` goes (three times). It changes no weight.
 *
 * WHAT IS TOLD. One standing readout ('wheel:spin'), only while it has something to tell: the
 * weight and the way of driving above 3 m/s along the ring, on the Weigh pad and more than 2 m
 * up; the seconds and metres of a float after 0.4 s in the air. With no more to tell, the
 * panel stands as it was for 1.5 s and then goes: a speed that hovers at 3 m/s does not flick
 * it on and off. A float of 20 m or more is kept as the record 'wheel.float' and announced
 * when the rover lands. A rover that goes over on its side or roof on the way is sliding, not
 * floating: nothing of the slide is shown or kept. The first time ever on the Wheel, after 4 s
 * of free time there, one notice says what the place does and how to look up at the land
 * overhead; that it was said is kept in the visitor's browser (`zemanister.wheel.v1`, not
 * cleared with the records).
 *
 * WHAT IS SPOKEN. The HUD speaks a readout's `say` at every first showing, and this panel
 * comes and goes with the driving. So a line for a screen reader is in ONE feed, the one on
 * which it is to be spoken, and every other feed carries none (an empty `say` is never
 * spoken: ui/readout.ts). The way of driving is spoken when it is not the one last spoken on
 * this visit, no oftener than every 20 s and never during a float; "Floated 64 metres." once,
 * on the landing of a kept float. A hop that is not kept says nothing.
 *
 * RULES IT KEEPS. Both pushes carry `world: 'wheel'`: they are sampled on the Wheel alone,
 * and not for a rover a ship has or one that flies itself (it is sheltered). Nothing while the
 * rover is weightless. No view is hinted or taken: the rest of the view is the world's data.
 * The readout is not fed over a run's panel, nor while the flight has the rover. It takes the
 * panel away (`cells: []`) only while the panel is its own: not on the frame the flight takes
 * the rover (the flight feeds a readout of its own from that frame; unfed, the HUD lets this
 * one go by itself), and never for a showing left from an earlier visit ('world:change' ends
 * a showing without a word). Every string of the readout is made once; nothing is allocated
 * per step or per frame (a landing builds its one line). `?spin=0` stills both pushes and the
 * grip's floor. `dispose` removes the pushes, puts the grip back and takes the readout away.
 * Reckoned from the law at the fixed step, not driven.
 *
 * DEBUG: `window.__zemanister.systems['wheel:spin'].debug`: `omega`, `g0`, `rim`; `weight`
 * (m/s² felt now) and `factor`; `heading`; `airborne`; `float` (the one under way), `tumbled`
 * (it went over on its side or roof: a slide, not kept) and `last` (the last float landed);
 * `best`; `push` and `drag` (what the rover sampled of the two pushes on the last step: zero
 * while it is sheltered), `laden` (what that leaves of the engine); `worlds` (the world of
 * each push); `grip` (the scale last set); `still` and `air` (settable);
 * `probe(speedNorth, height)` (the weight the law gives); `told`; `skyTurn` and `skyRate` (the
 * sky's turn as it stands: world/sky/shared.ts).
 */
import { WORLDS } from '../../../config';
import { RING } from '../../../contract/ring';
import { TUNING } from '../../../vehicle/tuning';
import { SKY_TURN } from '../../../world/sky/shared';
import type { AudioSystem, GameContext, GameEvents, InputDevice, Medal, RoverPush, System } from '../../../types';
import { CX, CZ, GRIP_FLOOR, WEIGH, WORLD } from './layout';

const ACTIVITY = 'wheel.float';
const STORE_KEY = 'zemanister.wheel.v1';
const READOUT_ID = 'wheel:spin';
const TITLE = 'Spin';
/** Radians a second, and the ring's radius. */
const OMEGA = RING.spin;
const R = RING.radius;
/** What the world's own gravity supplies, m/s²: the weight at rest on the floor. */
const G0 = -WORLDS[WORLD].gravity;
/** The rover's centre rides this far over the ground its wheels stand on. */
const RIDE = TUNING.rideHeight;
/** Chassis-up y below which the rover lies on its side or roof: the rover's own mark. */
const TILTED = TUNING.recover.tiltedUp;
/** The law is asked no higher than this over the floor, metres. */
const CEILING = 60;
/** The air's drag on a rover off its wheels, 1/s. */
const AIR = 0.1;
/** A way of driving has a name above this speed along the ring, m/s; the readout shows from it. */
const ALONG = 3;
/** The readout shows a float once it has lasted this long, seconds; a rover this far over the floor is told its weight. */
const FLOAT_FROM = 0.4;
const HIGH = 2;
/** A float this long is kept and announced, metres. */
const KEPT = 20;
/** "Hop to float" is offered from this speed against the spin, m/s. */
const HOP_FROM = 8;
/** Seconds of free time on the Wheel before the first-visit notice. */
const NOTICE_AFTER = 4;
/** The line for a screen reader changes no oftener than this, seconds. */
const SAY_EVERY = 20;
/** The panel stands this long after it last had something to tell, seconds. */
const LINGER = 1.5;

const RANK: Readonly<Record<Medal, number>> = { bronze: 1, silver: 2, gold: 3 };

/* Every string the readout can show, made once. */
/** "0%" … "400%". */
const PERCENT: readonly string[] = Array.from({ length: 401 }, (_unused, n) => `${n}%`);
/** "0.0 s" … "30.0 s". */
const SECONDS: readonly string[] = Array.from({ length: 301 }, (_unused, n) => `${(n / 10).toFixed(1)} s`);
/** "0 m" … "400 m". */
const METRES: readonly string[] = Array.from({ length: 401 }, (_unused, n) => `${n} m`);
const WAYS = { with: 'With the spin', against: 'Against the spin', across: 'Across', rest: 'At rest' } as const;
const NOTES = { hop: 'Hop to float', heavy: 'Heavier this way', none: '' } as const;
const NOTICE = 'The Wheel turns to make weight. Drive north and you are heavier, south and you float.';
/** How the look is raised to the land overhead, in each device's own words. */
const LOOK_UP: Readonly<Record<InputDevice, string>> = {
  keyboard: 'Drag the view up, or hold I, to look up.',
  gamepad: 'Right stick up to look up.',
  touch: 'Drag up to look up.',
};
const SAY = {
  against: 'Driving against the spin. The rover weighs less: hop to float.',
  with: 'Driving with the spin. The rover weighs more.',
  across: NOTICE,
} as const;

type Heading = 'with' | 'against' | 'across';

interface Float {
  seconds: number;
  metres: number;
  apex: number;
}

export interface WheelSpin extends System {
  readonly debug: {
    readonly omega: number;
    readonly g0: number;
    readonly rim: number;
    readonly weight: number;
    readonly factor: number;
    readonly heading: Heading;
    readonly airborne: boolean;
    readonly float: Readonly<Float> | null;
    readonly tumbled: boolean;
    readonly last: Readonly<Float> | null;
    readonly best: number | null;
    readonly push: Readonly<{ x: number; y: number; z: number }>;
    readonly drag: Readonly<{ x: number; y: number; z: number }>;
    readonly laden: number;
    readonly worlds: readonly string[];
    readonly grip: number;
    still: boolean;
    air: boolean;
    probe(speedNorth: number, height: number): number;
    readonly told: boolean;
    readonly skyTurn: number;
    readonly skyRate: number;
  };
}

function readTold(): boolean {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { told?: unknown } | null;
    return parsed?.told === true;
  } catch {
    // Storage blocked or damaged: the notice is simply said again.
    return false;
  }
}

function writeTold(): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ told: true }));
  } catch {
    /* see readTold */
  }
}

const clamp = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));

/** The weight the law gives, m/s²: `speedNorth` m/s along the ring with the spin, `height` metres over the floor. */
function weightAt(speedNorth: number, height: number): number {
  const turn = OMEGA + speedNorth / R;
  return (R - clamp(height, 0, CEILING)) * turn * turn;
}

export function createSpin(ctx: GameContext): WheelSpin {
  /** ?spin=0, or the debug's switch: no pushes and no floor under the grip. */
  let still = ctx.params.get('spin') === '0';
  /** The debug's switch for the drag alone. */
  let air = true;
  const slip = WORLDS[WORLD].feel.slip;

  /* ---------------------------------------------------------------- pushes */
  /** What the rover sampled of each push since this system's last step, and what it sampled on the step before that. */
  const sampledPush = { x: 0, y: 0, z: 0 };
  const sampledDrag = { x: 0, y: 0, z: 0 };
  const feltPush = { x: 0, y: 0, z: 0 };
  const feltDrag = { x: 0, y: 0, z: 0 };

  const spin: RoverPush = {
    world: WORLD,
    grounded: 1,
    lever: 0,
    whip: 0.02,
    // Weight: pressed down by it, the engine labours as under a ship's burn.
    laden: true,
    sample(p, v, out) {
      if (still || ctx.rover.weightless) return;
      const h = clamp(p.y - RIDE, 0, CEILING);
      const turn = OMEGA - v.z / R;
      out.y = G0 - (R - h) * turn * turn;
      out.z = (-2 * v.y * turn * R) / (R - h);
      sampledPush.y = out.y;
      sampledPush.z = out.z;
    },
  };
  const drag: RoverPush = {
    world: WORLD,
    // The air is felt off the wheels only: on them the tyres are what holds the rover to the floor's speed.
    grounded: 0,
    sample(_p, v, out) {
      if (still || !air || ctx.rover.weightless) return;
      out.x = -AIR * v.x;
      out.y = -AIR * v.y;
      out.z = -AIR * v.z;
      sampledDrag.x = out.x;
      sampledDrag.y = out.y;
      sampledDrag.z = out.z;
    },
  };
  const handles = [ctx.rover.addPush(spin), ctx.rover.addPush(drag)];

  /* ----------------------------------------------------------- bookkeeping */
  let weight = G0;
  let heading: Heading = 'across';
  /** Speed along the ring with the spin, over the ground in all, and the height over the floor, as last stepped. */
  let north = 0;
  let pace = 0;
  let height = 0;
  let grip = 1;
  /** The float under way, if the rover is in the air; and the last one landed. One object each, written in place. */
  const aloft: Float = { seconds: 0, metres: 0, apex: 0 };
  const landed: Float = { seconds: 0, metres: 0, apex: 0 };
  let floating = false;
  /** The float under way went over on its side or roof: it is a slide, and no record. */
  let tumbled = false;
  let hasLanded = false;
  const dropFloat = (): void => {
    floating = false;
  };

  /* ----------------------------------------------------------- the readout */
  const first = { label: '', value: '' };
  const second = { label: '', value: '' };
  // `say` is empty but on the one feed that carries a line to be spoken (the header's WHAT IS SPOKEN).
  const readout: GameEvents['ui:readout'] & { note: string; say: string } = { id: READOUT_ID, title: TITLE, cells: [first, second], note: '', say: '' };
  const none: GameEvents['ui:readout'] = { id: READOUT_ID, title: TITLE, cells: [] };
  let shown = false;
  /** Seconds since the panel last had something to tell. */
  let quiet = LINGER;
  /** Seconds since a line was last handed to the screen reader, and the way of driving last spoken on this visit. */
  let sinceSaid = SAY_EVERY;
  let spoken = '';
  /** "Floated 64 metres.": from a kept float's landing until the next feed, which carries it. */
  let landing = '';
  const unshow = (): void => {
    if (!shown) return;
    shown = false;
    ctx.events.emit('ui:readout', none);
  };

  /** A float is over, on the ground: kept and announced if it was long enough and nothing else has the screen. */
  const land = (): void => {
    landed.seconds = aloft.seconds;
    landed.metres = aloft.metres;
    landed.apex = aloft.apex;
    hasLanded = true;
    const metres = Math.round(aloft.metres);
    // A run in progress has the panel and the record of its own: the float is measured and not kept.
    if (metres < KEPT || ctx.activities.current !== null) return;
    const before = ctx.activities.record(ACTIVITY).medal;
    const outcome = ctx.activities.report(ACTIVITY, metres);
    const medal = outcome.medal;
    const earned = medal !== null && (before === null || RANK[medal] > RANK[before]);
    let line = `Floated ${metres} m.`;
    if (outcome.improved) line += earned ? ` A new best, and a ${medal} medal.` : ' A new best.';
    ctx.events.emit('ui:notice', { text: line });
    if (earned) (ctx.audio as AudioSystem | undefined)?.play('score');
    landing = `Floated ${metres} metres.`;
  };

  /* ------------------------------------------------------ the first notice */
  let told = readTold();
  let freeFor = 0;

  const offs = [
    // Put somewhere at once: whatever float was under way is no float.
    ctx.events.on('rover:teleport', dropFloat),
    ctx.events.on('rover:respawn', dropFloat),
    ctx.events.on('world:change', () => {
      dropFloat();
      freeFor = 0;
      // A showing ends with the visit, and without a word: whoever feeds the readout where the rover now is has the panel.
      shown = false;
      quiet = LINGER;
      landing = '';
      spoken = '';
    }),
  ];

  const debug: WheelSpin['debug'] = {
    omega: OMEGA,
    g0: G0,
    rim: OMEGA * R,
    get weight() {
      return weight;
    },
    get factor() {
      return weight / G0;
    },
    get heading() {
      return heading;
    },
    get airborne() {
      return floating;
    },
    get float() {
      return floating ? aloft : null;
    },
    get tumbled() {
      return floating && tumbled;
    },
    get last() {
      return hasLanded ? landed : null;
    },
    get best() {
      return ctx.activities.record(ACTIVITY).best;
    },
    push: feltPush,
    drag: feltDrag,
    get laden() {
      return feltPush.y < 0 ? G0 / (G0 - feltPush.y) : 1;
    },
    worlds: [spin.world ?? 'every world', drag.world ?? 'every world'],
    get grip() {
      return grip;
    },
    get still() {
      return still;
    },
    set still(value: boolean) {
      still = value === true;
    },
    get air() {
      return air;
    },
    set air(value: boolean) {
      air = value === true;
    },
    probe: (speedNorth, heightOver) => weightAt(speedNorth, heightOver),
    get told() {
      return told;
    },
    get skyTurn() {
      return SKY_TURN.angle;
    },
    get skyRate() {
      return SKY_TURN.rate;
    },
  };

  return {
    debug,

    fixedUpdate(dt) {
      const rover = ctx.rover;
      // What the rover sampled on its last step (nothing, if it was sheltered or held), for the debug.
      feltPush.y = sampledPush.y;
      feltPush.z = sampledPush.z;
      feltDrag.x = sampledDrag.x;
      feltDrag.y = sampledDrag.y;
      feltDrag.z = sampledDrag.z;
      sampledPush.y = sampledPush.z = 0;
      sampledDrag.x = sampledDrag.y = sampledDrag.z = 0;

      // A rover the flight has, one put away and one that floats free are not the spin's.
      const free = !rover.stowed && !rover.weightless && !ctx.flight?.busy;
      const velocity = rover.velocity;
      north = -velocity.z;
      pace = Math.hypot(velocity.x, velocity.z);
      height = clamp(rover.position.y - RIDE, 0, CEILING);
      weight = still || !free ? G0 : weightAt(north, height);
      heading = north > ALONG ? 'with' : north < -ALONG ? 'against' : 'across';

      // The grip's floor: the tyres hold at least GRIP_FLOOR m/s² sideways, as far as the scale goes.
      grip = still || !free ? 1 : clamp(GRIP_FLOOR / (slip * Math.max(weight, 1e-3)), 1, 3);
      rover.setGrip(grip);

      // The float: from the wheels leaving the ground to their touching it again.
      if (free && !rover.grounded && !rover.swimming) {
        if (!floating) {
          floating = true;
          tumbled = false;
          aloft.seconds = aloft.metres = aloft.apex = 0;
        }
        // No wheel touches a rover that slides on its side or roof either: once it has gone over, this is no float.
        const q = rover.quaternion;
        if (1 - 2 * (q.x * q.x + q.z * q.z) < TILTED) tumbled = true;
        aloft.seconds += dt;
        aloft.metres += pace * dt;
        if (height > aloft.apex) aloft.apex = height;
      } else if (floating) {
        floating = false;
        if (free && !tumbled) land();
      }
    },

    update(dt) {
      const rover = ctx.rover;
      // Not on the Wheel: a showing ended with the 'world:change', and the panel is not this one's to take away.
      if (!rover || ctx.worlds.current.id !== WORLD) return;
      sinceSaid += dt;
      const run = ctx.activities.current !== null;
      const busy = ctx.flight?.busy === true;

      // The first visit: said once, ever, when the visitor has had a few seconds to themselves here.
      if (!told && ctx.state.started && !run && !busy && !rover.stowed && !ctx.state.cinematic && !ctx.state.transit) {
        freeFor += dt;
        if (freeFor >= NOTICE_AFTER) {
          told = true;
          writeTold();
          ctx.events.emit('ui:notice', { text: `${NOTICE} ${LOOK_UP[ctx.input.lastDevice]}` });
        }
      }

      // Never over a run's panel, and not for a rover the flight has, one put away or one afloat in a room.
      const p = rover.position;
      const onWeigh = Math.hypot(p.x - (CX + WEIGH.east), p.z - (CZ + WEIGH.south)) <= WEIGH.radius;
      const inAir = floating && !tumbled && aloft.seconds > FLOAT_FROM;
      const barred = run || busy || rover.stowed || rover.weightless || ctx.state.cinematic;
      const telling = !barred && (inAir || onWeigh || height > HIGH || Math.abs(north) > ALONG);
      // With no more to tell the panel stands LINGER seconds as it was: a speed that hovers at ALONG does not flick it on and off.
      quiet = barred ? LINGER : telling ? 0 : quiet + dt;
      if (quiet >= LINGER) {
        landing = '';
        // The flight feeds a readout of its own from the frame it takes the rover: `cells: []` would take that one away.
        if (busy) shown = false;
        else unshow();
        return;
      }
      if (inAir) {
        first.label = 'Float';
        first.value = SECONDS[Math.min(SECONDS.length - 1, Math.round(aloft.seconds * 10))];
        second.label = 'Distance';
        second.value = METRES[Math.min(METRES.length - 1, Math.round(aloft.metres))];
        readout.note = NOTES.none;
      } else if (telling) {
        first.label = 'Weight';
        first.value = PERCENT[Math.min(PERCENT.length - 1, Math.max(0, Math.round((weight / G0) * 100)))];
        second.label = 'Driving';
        second.value = heading === 'across' ? (pace < 1 ? WAYS.rest : WAYS.across) : WAYS[heading];
        readout.note = heading === 'against' ? (north < -HOP_FROM && rover.grounded ? NOTES.hop : NOTES.none) : heading === 'with' ? NOTES.heavy : NOTES.none;
      }
      // One line for a screen reader, in this feed alone: a kept float's landing, or the way of driving when it is not the one last spoken.
      let line = landing;
      landing = '';
      if (line === '' && telling && !inAir && SAY[heading] !== spoken && sinceSaid >= SAY_EVERY) line = spoken = SAY[heading];
      if (line !== '') sinceSaid = 0;
      readout.say = line;
      shown = true;
      ctx.events.emit('ui:readout', readout);
    },

    dispose() {
      for (const off of offs) off();
      for (const handle of handles) handle.remove();
      if (ctx.rover && ctx.worlds.current.id === WORLD) ctx.rover.setGrip(1);
      unshow();
    },
  };
}
