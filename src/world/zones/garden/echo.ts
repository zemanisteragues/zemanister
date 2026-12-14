/**
 * ECHO: a memory game on five pads round a start beacon. The garden plays a melody (the pads
 * light and sound in turn), the visitor repeats it by driving onto the pads in the same order,
 * and every success adds a note and plays the melody back a little faster. A wrong pad or a
 * long hesitation ends the run; the score is the longest melody repeated.
 *
 * The first melody is played inside the count-in, between its numerals: every count-in ends in
 * a big "GO", and that has to be the moment the visitor may drive, not the moment to sit still
 * and listen.
 *
 * Outside a run the pads are a toy: rolling onto one plays its note.
 *
 * The activity service is the source of truth for whether a run is on. This file looks at it
 * every step and follows, so a run cancelled or restarted by anyone (the visitor leaving, the
 * reset key, another place starting its own run) always leaves the pads back in free play.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { formatResult } from '../../../core/activities';
import type { ActivityDef, CardData, SfxName } from '../../../types';
import { KIT_COLORS as C, Sculpt, headingTo, makeBillboard } from '../../props';
import type { PropSet } from '../../props';
import { makeEchoBoard, type BoardState } from './board';
import { ECHO, VIOLET, ZONE } from './layout';
import type { Garden, Instrument } from './shared';

export const ECHO_ID = 'garden.echo';

export type EchoPhase = 'idle' | 'countdown' | 'listen' | 'turn' | 'between';

export interface EchoGame extends Instrument {
  readonly phase: EchoPhase;
  /** A run is being set up or played. */
  readonly busy: boolean;
  /** The melody of the current round (pad numbers), and how many of them have been repeated. */
  readonly melody: readonly number[];
  readonly progress: number;
  /** World positions of the pads and of the start beacon, for tests. */
  readonly spots: readonly { x: number; z: number }[];
  readonly start: { x: number; z: number };
}

const TAU = Math.PI * 2;
const PADS = ECHO.colors.length;

/** Nobody gets here; it only keeps the arrays finite. */
const MAX_LENGTH = 24;
/** Seconds of the count-in: "3", "2", "1" a second apart, then "GO". */
const COUNT_IN = 3;
/**
 * Seconds left on the count-in when each note of the first melody sounds: half way between
 * two numerals, so a note and the tick of the count never land together, and the last one
 * half a second before "GO".
 */
const FIRST_AT = [1.5, 0.5] as const;
const START_LENGTH = FIRST_AT.length;
/**
 * Seconds between two notes of a playback, and how it shrinks every round. (The first melody
 * is spread over the count-in instead: see FIRST_AT.)
 */
const FIRST_GAP = 0.5;
const SPEED_UP = 0.93;
/** Seconds of quiet before a playback starts, and after a round is won. */
const LEAD_IN = 0.5;
const APPLAUSE = 0.7;
/** Seconds the visitor has to reach the next pad. */
const PATIENCE = 12;
/** Seconds the outcome of a run stays on the board. */
const RESULT_TIME = 5;

/**
 * How close the rover's centre must come to a pad's centre. Generous for the right pad, which
 * counts as soon as the rover's nose is on it: that is two metres out from the beacon, and most
 * of a run is spent on those metres. A wrong one only counts when the rover drives over its
 * middle, because the rover turns in about four metres and clips the edges of the neighbours on
 * its way round.
 */
const REACH_RIGHT = ECHO.padRadius + 1;
const REACH_WRONG = 1.2;
const REACH_FREE = ECHO.padRadius - 0.2;
/** A pad counts as left, and can be played again, once the rover is this far from its centre. */
const LEAVE = REACH_RIGHT + 0.5;

const FACE_REST = 0.3;
const RIM_REST = 1.1;

/**
 * Medal marks from scripted runs with a driver that pushes out to a pad and comes back to the
 * beacon: four notes repeated after 30 to 32 s, five after 40 to 49 s, six after 53 to 73 s.
 * (Seven took 75 to 100 s, too long for a gold.)
 */
export const ECHO_DEF: ActivityDef = {
  id: ECHO_ID,
  zone: 'garden',
  title: 'Echo',
  kind: 'score',
  unit: 'notes',
  medals: [6, 5, 4],
};

export function buildEcho(g: Garden, props: PropSet, play: (name: SfxName) => void): EchoGame {
  const { ctx } = g;
  const { center, ring, padRadius, ahead } = ECHO;
  // Angle of "ahead" in the convention of the discs below: 0 is +X, a quarter turn is -Z.
  const front = Math.atan2(-ahead.z, ahead.x);
  const sides = g.rich ? 20 : 12;
  // A plain MeshBasic field has no lod of its own: discs are built as fans of `sides` wedges.
  const disc = (sculpt: Sculpt, r0: number, r1: number, color: string, y: number): void => {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * TAU;
      const b = ((i + 1) / sides) * TAU;
      const pa = [Math.cos(a), Math.sin(a)];
      const pb = [Math.cos(b), Math.sin(b)];
      // Wound counter-clockwise seen from above, so the faces look up.
      if (r0 <= 0) sculpt.tri([0, y, 0], [pa[0] * r1, y, -pa[1] * r1], [pb[0] * r1, y, -pb[1] * r1], color);
      else sculpt.quad([pa[0] * r0, y, -pa[1] * r0], [pa[0] * r1, y, -pa[1] * r1], [pb[0] * r1, y, -pb[1] * r1], [pb[0] * r0, y, -pb[1] * r0], color);
    }
  };

  ctx.activities.register(ECHO_DEF);

  /* ------------------------------------------------------------ the pads */

  const spots: { x: number; z: number }[] = [];
  const faces: number[] = [];
  const rims: number[] = [];
  const columns: number[] = [];
  for (let k = 0; k < PADS; k++) {
    // Pad 0 ahead of the beacon; the rest clockwise seen from above.
    const a = front - (k / PADS) * TAU;
    const spot = { x: center.x + Math.cos(a) * ring, z: center.z - Math.sin(a) * ring };
    spots.push(spot);
    const at = { p: [spot.x, g.y, spot.z] as const };
    const color = ECHO.colors[k];
    disc(g.statics.flat.push(at), 0, padRadius + 0.18, C.trim, 0.03);
    g.statics.flat.pop();

    const rim = new Sculpt().push(at);
    disc(rim, padRadius - 0.2, padRadius, color, 0.06);
    rims.push(g.glow.add(rim.build(), RIM_REST, 4));
    const face = new Sculpt().push(at);
    disc(face, 0, padRadius - 0.44, color, 0.06);
    faces.push(g.glow.add(face.build(), FACE_REST, 3));

    // A column of light over the pad while it sounds: readable from across the garden.
    const height = 3.4;
    const column = new Sculpt()
      .push(at)
      .cyl(padRadius - 0.44, padRadius - 0.44, height, sides, color, { p: [0, 0.06 + height / 2, 0] }, true)
      .fade((_x, y) => 0.26 * (1 - (y - g.y - 0.06) / height) ** 2);
    columns.push(g.beams.add(column.build(), 0, 3));
  }

  // Round the beacon: a ring that is bright while it is the visitor's turn, and one that flares on a mistake.
  const centre = { p: [center.x, g.y, center.z] as const };
  disc(g.statics.flat.push(centre), 2.02, 2.86, C.trim, 0.03);
  g.statics.flat.pop();
  const turnRingSculpt = new Sculpt().push(centre);
  disc(turnRingSculpt, 2.14, 2.36, VIOLET, 0.06);
  const turnRing = g.glow.add(turnRingSculpt.build(), 0.6, 3);
  const missRingSculpt = new Sculpt().push(centre);
  disc(missRingSculpt, 2.5, 2.72, PALETTE.danger, 0.06);
  const missRing = g.glow.add(missRingSculpt.build(), 0.1, 1.6);

  /* ------------------------------------------------------- board and card */

  const board = makeEchoBoard(`${ZONE.name} · ${ECHO_DEF.title}`, VIOLET);
  // Low: the chase camera of a rover that has turned its back on the board looks over the top
  // of it, where a tall board would fill the frame with its back.
  const billboard = makeBillboard({ width: 4.4, height: 2.2, clearance: 0.35, color: VIOLET, texture: board.texture });
  props.place(billboard, { x: ECHO.board.x, z: ECHO.board.z, heading: headingTo(ECHO.board.x, ECHO.board.z, center.x, center.z) });
  g.statics.bake(billboard.object);

  const marks = ECHO_DEF.medals ?? [0, 0, 0];
  const card: CardData = {
    kicker: `${ZONE.name} · Challenge`,
    title: ECHO_DEF.title,
    body: 'The garden plays a melody on the five pads round you. Drive onto the pads in the same order: every round adds a note.',
    facts: [
      { label: 'Best', value: '–' },
      { label: 'Gold', value: formatResult(ECHO_DEF, marks[0]) },
      { label: 'Bronze', value: formatResult(ECHO_DEF, marks[2]) },
    ],
    accent: VIOLET,
  };

  const shown: BoardState = { status: '', hint: '', length: 0, done: 0, best: '–', medal: null, tint: PALETTE.uiInk };
  const show = (status: string, hint: string, tint: string, length = 0, done = 0): void => {
    shown.status = status;
    shown.hint = hint;
    shown.tint = tint;
    shown.length = length;
    shown.done = done;
    board.show(shown);
  };
  const showIdle = (): void => show('ECHO', 'Park on the centre ring to play', VIOLET);

  const refreshRecord = (): void => {
    const record = ctx.activities.record(ECHO_ID);
    shown.best = record.best === null ? '–' : formatResult(ECHO_DEF, record.best);
    shown.medal = record.medal;
    if (card.facts) card.facts[0].value = shown.best;
    board.show(shown);
  };

  /* -------------------------------------------------------- start beacon */

  // The game is played from the beacon, where its card would hide the pad at the rover's front
  // left: the beacon is only something to drive up to between runs, and is unlisted during one.
  const beacon = props.beacon(
    {
      id: 'garden-echo',
      position: new THREE.Vector3(center.x, g.y, center.z),
      radius: 3,
      prompt: 'Start Echo',
      card,
      onFocus: refreshRecord,
      onActivate: () => ctx.activities.start(ECHO_ID, { countdown: COUNT_IN }),
    },
    { color: VIOLET, radius: 1.8 },
  );
  g.statics.bake(beacon.object, true);

  /* -------------------------------------------------------------- state */

  let phase: EchoPhase = 'idle';
  const melody: number[] = [];
  let progress = 0;
  let score = 0;
  let gap = FIRST_GAP;
  /** Clock of the current phase. */
  let timer = 0;
  /** Notes of the playback sounded so far. */
  let sounded = 0;
  /** Seconds the count-in had left at the last step: it only goes up when the count starts again. */
  let countLeft = 0;
  /** The count-in was interrupted after a note had sounded, and has to start again. */
  let recount = false;
  /** Seconds since the last right pad. */
  let waited = 0;
  /** Whole seconds left that the status line last showed. */
  let hurry = 0;
  /** Pad the rover is on (it must leave before that pad counts again), or -1. */
  let under = -1;
  /**
   * The pad repeated last. Rolling back over it is not a mistake, in the next round either: a
   * rover that overshot the last pad of a round comes home across it.
   */
  let justPlayed = -1;
  /** Seconds a result stays on the board; 0 when the board shows the idle text. */
  let resultFor = 0;

  const light = (pad: number, volume: number): void => {
    g.glow.flash(faces[pad], 1.6);
    g.glow.flash(rims[pad], 2.2);
    g.beams.flash(columns[pad], 1);
    g.note(ECHO.degrees[pad], 'chime', { volume, duration: 0.9 });
  };

  const setRims = (level: number): void => {
    for (let k = 0; k < PADS; k++) g.glow.setRest(rims[k], level);
  };

  /** Pad other than `under` whose centre the rover is within reach of, or -1. */
  const padAt = (x: number, z: number): number => {
    for (let k = 0; k < PADS; k++) {
      if (k === under) continue;
      let reach: number = REACH_FREE;
      if (phase === 'turn') {
        const right = k === melody[progress];
        if (k === justPlayed && !right) continue;
        reach = right ? REACH_RIGHT : REACH_WRONG;
      }
      const dx = x - spots[k].x;
      const dz = z - spots[k].z;
      if (dx * dx + dz * dz < reach * reach) return k;
    }
    return -1;
  };

  /** The pad the rover has just rolled onto this step, or -1. */
  const entered = (x: number, z: number): number => {
    if (under >= 0) {
      const dx = x - spots[under].x;
      const dz = z - spots[under].z;
      if (dx * dx + dz * dz >= LEAVE * LEAVE) under = -1;
    }
    const pad = padAt(x, z);
    if (pad >= 0) under = pad;
    return pad;
  };

  const toIdle = (): void => {
    phase = 'idle';
    recount = false;
    beacon.setListed(true);
    setRims(RIM_REST);
    g.glow.setRest(turnRing, 0.6);
    if (resultFor <= 0) showIdle();
  };

  const listen = (): void => {
    phase = 'listen';
    timer = -LEAD_IN;
    sounded = 0;
    setRims(0.45);
    g.glow.setRest(turnRing, 0.3);
    ctx.activities.setStatus('Listen');
    show('LISTEN', `A melody of ${melody.length} notes`, PALETTE.accent3, melody.length, 0);
  };

  const sayTurn = (): void => {
    ctx.activities.setStatus(hurry > 0 ? `Your turn: ${progress} of ${melody.length} · ${hurry} s left` : `Your turn: ${progress} of ${melody.length}`);
  };

  const extend = (): void => {
    // Never the same pad twice running: a pad has to be left before it counts again.
    let next = Math.floor(Math.random() * (PADS - 1));
    if (melody.length > 0 && next >= melody[melody.length - 1]) next++;
    melody.push(next);
  };

  const newMelody = (): void => {
    melody.length = 0;
    for (let i = 0; i < START_LENGTH; i++) extend();
    score = 0;
    progress = 0;
    sounded = 0;
    justPlayed = -1;
    gap = FIRST_GAP;
    ctx.activities.setScore(0);
  };

  const yourTurn = (): void => {
    phase = 'turn';
    recount = false;
    progress = 0;
    waited = 0;
    hurry = 0;
    setRims(1.7);
    g.glow.setRest(turnRing, 1.9);
    sayTurn();
    show('YOUR TURN', 'Drive onto the pads in the same order', PALETTE.accent2, melody.length, 0);
  };

  const end = (word: string, reason: string): void => {
    g.glow.flash(missRing, 3);
    resultFor = RESULT_TIME;
    show(word, score > 0 ? `You repeated ${formatResult(ECHO_DEF, score)}` : 'Listen, then drive the same order', PALETTE.danger, melody.length, progress);
    // A run that never got a melody right is not a result worth recording.
    if (score > 0) ctx.activities.finish(score);
    else ctx.activities.cancel(reason);
    toIdle();
  };

  // A melody cut short by a pause, or by the tab going away, was not heard: play it again from
  // the top, so the visitor is never asked to repeat half of one. The first melody is part of
  // the count-in, which then starts again (on the next step, with the rest of the game).
  const replay = (): void => {
    if (phase === 'listen') listen();
    else if (phase === 'countdown' && sounded > 0) recount = true;
  };
  const onVisible = (): void => {
    if (!document.hidden) replay();
  };
  document.addEventListener('visibilitychange', onVisible);

  const offs = [
    // However a run ends, and whoever ends it, the pads go back to free play and the beacon is
    // listed again at once: the next physics step may be a long pause away.
    ctx.events.on('activity:finish', ({ id }) => {
      if (id !== ECHO_ID) return;
      refreshRecord();
      if (phase !== 'idle') toIdle();
    }),
    ctx.events.on('activity:cancel', ({ id, restart }) => {
      if (id === ECHO_ID && !restart && phase !== 'idle') toIdle();
    }),
    ctx.events.on('activity:records', refreshRecord),
    ctx.events.on('rover:respawn', ({ cause }) => {
      if (phase !== 'idle') ctx.activities.cancel(cause === 'reset' ? 'Rover reset' : cause === 'range' ? 'Rover recalled from the rim' : 'Rover recalled');
    }),
    ctx.events.on('pause', ({ paused }) => {
      if (!paused) replay();
    }),
  ];

  refreshRecord();
  showIdle();

  return {
    spots,
    start: center,
    get phase() {
      return phase;
    },
    get busy() {
      return phase !== 'idle';
    },
    get melody() {
      return melody;
    },
    get progress() {
      return progress;
    },

    fixedUpdate(dt, rover) {
      const p = rover.position;
      const run = ctx.activities.current;
      const mine = run !== null && run.def.id === ECHO_ID;

      if (resultFor > 0) {
        resultFor -= dt;
        if (resultFor <= 0 && phase === 'idle') showIdle();
      }

      if (!mine) {
        if (phase !== 'idle') toIdle();
        // Free play.
        const pad = entered(p.x, p.z);
        if (pad >= 0) light(pad, 0.8);
        return;
      }

      if (run.phase === 'countdown') {
        if (recount) {
          // Replaces the run in the service; the new count is picked up on the next step.
          recount = false;
          ctx.activities.start(ECHO_ID, { countdown: COUNT_IN });
          return;
        }
        // A count that has gone up was started again (by the visitor, or just above).
        if (phase !== 'countdown' || run.countdown > countLeft) {
          if (phase !== 'countdown') newMelody();
          phase = 'countdown';
          beacon.setListed(false);
          resultFor = 0;
          sounded = 0;
          setRims(0.45);
          g.glow.setRest(turnRing, 0.3);
          ctx.activities.setStatus('Watch the pads');
          show('READY', 'Watch the pads, then repeat them', VIOLET);
        }
        countLeft = run.countdown;
        // Input is ignored, but a pad the rover is sitting on must still be left first.
        entered(p.x, p.z);
        if (sounded < melody.length && countLeft <= FIRST_AT[sounded]) {
          light(melody[sounded], 0.9);
          sounded++;
          show('LISTEN', `A melody of ${melody.length} notes`, PALETTE.accent3, melody.length, sounded);
        }
        return;
      }

      if (phase === 'countdown' && sounded === melody.length) {
        // The melody was played during the count: "GO" is the visitor's turn.
        yourTurn();
        return;
      }
      if (phase === 'idle' || phase === 'countdown') {
        // A run that began without its count-in gets its first melody now.
        beacon.setListed(false);
        newMelody();
        listen();
        return;
      }

      timer += dt;
      if (phase === 'listen') {
        // As in the count-in: nothing counts, but `under` is kept up to date.
        entered(p.x, p.z);
        if (sounded < melody.length && timer >= sounded * gap) {
          light(melody[sounded], 0.9);
          sounded++;
          show('LISTEN', `A melody of ${melody.length} notes`, PALETTE.accent3, melody.length, sounded);
        }
        if (sounded === melody.length && timer >= (melody.length - 1) * gap + Math.max(0.5, gap)) yourTurn();
        return;
      }

      if (phase === 'turn') {
        waited += dt;
        const pad = entered(p.x, p.z);
        if (pad >= 0) {
          if (pad !== melody[progress]) {
            light(pad, 0.5);
            end('WRONG PAD', 'Wrong pad');
            return;
          }
          light(pad, 0.9);
          justPlayed = pad;
          progress++;
          waited = 0;
          hurry = 0;
          if (progress < melody.length) {
            sayTurn();
            show('YOUR TURN', 'Drive onto the pads in the same order', PALETTE.accent2, melody.length, progress);
            return;
          }
          score = melody.length;
          ctx.activities.setScore(score);
          ctx.activities.setStatus(`${formatResult(ECHO_DEF, score)} right`);
          play('score');
          for (let k = 0; k < PADS; k++) g.glow.flash(rims[k], 2.3);
          if (score >= MAX_LENGTH) {
            resultFor = RESULT_TIME;
            show('PERFECT', `You repeated ${formatResult(ECHO_DEF, score)}`, PALETTE.accent2, score, score);
            ctx.activities.finish(score);
            toIdle();
            return;
          }
          phase = 'between';
          timer = 0;
          show('YES', 'One more note coming', PALETTE.accent2, melody.length, progress);
          return;
        }
        if (waited > PATIENCE) {
          end('TOO SLOW', 'Too slow');
          return;
        }
        const left = Math.ceil(PATIENCE - waited);
        const warn = left <= 5 ? left : 0;
        if (warn !== hurry) {
          hurry = warn;
          sayTurn();
        }
        return;
      }

      // Between rounds: a breath, then the melody grows by one and comes back a little faster.
      if (timer >= APPLAUSE) {
        extend();
        gap = Math.max(g.still ? 0.42 : 0.36, gap * SPEED_UP);
        listen();
      }
    },

    dispose() {
      // Nobody would be left to end a run that is still on.
      if (ctx.activities.current?.def.id === ECHO_ID) ctx.activities.cancel('Closed');
      for (const off of offs) off();
      document.removeEventListener('visibilitychange', onVisible);
      board.dispose();
    },
  };
}
