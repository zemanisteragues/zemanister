/**
 * BEACH FIVE-A-SIDE ('earth.dribble', a score, roaming), on the sand pitch east of the port.
 *
 * Ninety seconds, end to end. The pad inside the arch on the pitch's west side starts a run:
 * the rover is put on its mark at the south end with the ball in front of it and held for the
 * countdown. Then it dribbles north. Three defenders stand down the middle, each with a gate
 * on one side of it (from the defender to a pole, a strip of amber light between them); the
 * ball taken through a gate turns it green. A goal past the keeper's sliding board scores 1,
 * plus 1 for every gate that was green: 4 for an attack played right. Then the gates go
 * amber again, the ball is put down in front of the goal just scored in, and the attack goes
 * the other way.
 *
 * THE RULES, exactly:
 *  - A gate counts when the ball crosses the line of its defender between the defender and
 *    the pole, going the way of the attack. In any order; once each per attack.
 *  - A goal counts when most of the ball is over the line of the goal under attack, between
 *    the posts and under the bar. The other goal scores nothing: the ball goes back to the
 *    spot the attack began on.
 *  - THE KEEPER'S AREA (the half circle in front of each goal) is the keeper's, as in any
 *    five-a-side: a ball the rover touches inside the area under attack is whistled and put
 *    back on the spot in front of it. Shots are taken from outside; following one in is
 *    allowed, playing it again in there is not.
 *  - A ball that comes to rest in that area is the keeper's: back on the same spot.
 *  - Out over a touchline: a kick-in, two metres inside where it went out. Out past the goal
 *    under attack: back on the spot in front of it. Out past the other: back where the attack
 *    began. The gates made stay made.
 *  - A defender flattened by the rover is a foul: two seconds off the clock. (Poles, flags
 *    and the keepers' boards may be driven over. A defender that takes the ball is no foul.)
 *  - At ninety seconds it is over; a ball already on its way gets two seconds more to arrive.
 *    The reset key, a quick trip, the rocket and driving 46 m from the pitch end the run
 *    without a score, and so does a run without a goal.
 *
 * WHAT IS SKILL HERE. The ball stays on the nose only through turns driven with care
 * (football-pitch.ts: close control), so the weave is quick for whoever holds a tight line
 * past the defenders without touching them; the shot has to go to the side the keeper is
 * leaving; and the turn onto the next ball is the rover's own handling.
 *
 * THE MARKS are in the world's data (places.ts), with the reasoning behind them. Nobody has
 * played this yet: not by hand, and not with a scripted driver either.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import { formatResult } from '../../../core/activities';
import type { AudioSystem, CardData, GameContext, Interactable, RoverSystem, SfxName, System, WorldHost } from '../../../types';
import { createPropSet, makeGateway } from '../../../world/props';
import { makeTextPanel } from '../../../world/text';
import { PITCH } from '../pitch';
import { AREA, DEFENDERS, GATE_WIDTH, GOAL, SPOT, createFootballPitch, type FootballPitch, type PitchBall } from './football-pitch';
import { NOTICE, createShapes, foldBack, makeNoticeBoard } from './things';

const ACTIVITY = 'earth.dribble';
const WORLD = 'earth';
/** Seconds a run lasts, and how much longer a ball that is on its way may take to arrive. */
const DURATION = 90;
const GRACE = 2;
/** The gates: those of the first three defenders. */
const GATES = 3;
/** Seconds a flattened defender costs, and the seconds before another foul is given (one clumsy pass is one foul). */
const FOUL = 2;
const FOUL_GAP = 1;
/** Seconds the ball lies in the net after a goal, and where it went dead, before it is put down again. */
const PAUSE = { goal: 1.1, dead: 0.7 } as const;
/** A ball slower than `STILL` m/s for this long in the keeper's area is the keeper's. */
const SAVED_AFTER = 0.8;
const STILL = 0.8;
/** Out of play: this far past a touchline or a goal line. */
const OUT = 0.6;
/** The ball is not put down nearer the rover than this: it goes to the side instead, by the first of these that is free. */
const KEEP_CLEAR = 3.2;
const SHIFTS = [0, -3.5, 3.5, -7, 7] as const;
/** The rover's mark: this far behind the ball, away from the goal it attacks, and clear of the keeper's board behind it. */
const MARK_BACK = 3.6;
/** A gate is made no nearer the middle of its defender than this (a defender that is down lets the ball over it). */
const GATE_NEAR = 0.3;
/** A run is abandoned this far from the middle of the pitch. */
const LEAVE = 46;
/** Outside a run: seconds a ball may lie in a net or off the sand before it comes home, and in the sea. */
const STRAY = { seconds: 2.5, wet: 1 } as const;
/** How long a word about what just happened holds the status line. */
const SHOUT = 1.8;
/** "Again", where a run ended: how long it is offered and how near its prompt rides. */
const AGAIN = { seconds: 25, radius: 4.5 } as const;
/** Reasons a run is cancelled with which the rover is leaving: no retry is offered then. */
const LEAVING: readonly string[] = ['Fast travel', 'Left for another world', 'Boarded the rocket'];

/** The way in: the middle of the west side. The arch stands clear of the sand, the pad just inside it, the rules beside the arch. */
const SIDE = PITCH.halfWidth + PITCH.beside;
const ARCH = { x: PITCH.x - SIDE - 2.6, z: PITCH.z } as const;
const PAD = { x: PITCH.x - SIDE + 1.4, z: PITCH.z } as const;
const RULES = { x: PITCH.x - SIDE - 2.6, z: PITCH.z - 8 } as const;

// The lines for the HUD, made once: nothing is put together while the ball is in play.
const STATUS_READY = 'Dribble round the defenders, then boost to shoot';
const LEFT: readonly (readonly string[])[] = Array.from({ length: DURATION + 1 }, (_, second) =>
  Array.from({ length: GATES + 1 }, (_unused, gates) => `${second} s left · gates ${gates} / ${GATES}`),
);
const GOAL_TEXT: readonly string[] = Array.from({ length: GATES + 2 }, (_, points) => `GOAL! ${points} ${points === 1 ? 'point' : 'points'}. Now the other way`);
const TEXT = {
  saved: 'Saved! Take the rebound',
  kept: 'The keeper has it: back on the spot',
  wide: 'Wide: back on the spot',
  out: 'Out of play: kick-in',
  behind: 'Out of play: start again',
  area: "Keeper's area: shoot from outside it",
  foul: `Foul on a defender: ${FOUL} s off the clock`,
  wrong: 'Wrong goal: the lit one is yours',
} as const;
/** The pitch of the chime for each gate made in an attack: a step up the scale each. */
const GATE_RATE = [0.75, 0.94, 1.19] as const;

type Mode = 'idle' | 'countdown' | 'run';
/** The ball during a run: in play, in the net after a goal, or dead and waiting to be put down. */
type Play = 'live' | 'goal' | 'dead';

export interface FootballDebug {
  readonly mode: Mode;
  readonly play: Play;
  /** The way the attack goes: -1 north, 1 south. */
  readonly dir: number;
  readonly score: number;
  readonly goals: number;
  /** Gates made in the attack in progress. */
  readonly gates: number;
  /** The ball in the pitch's frame: u east and v south of the middle (football-pitch.ts). */
  readonly ball: Readonly<PitchBall>;
  /** Seconds the offer to go again still stands. */
  readonly again: number;
  readonly medals: readonly [number, number, number] | undefined;
  /** Scene coordinates of the start pad, of the rover's first mark and of the ball's first spot. */
  readonly marks: {
    readonly pad: { readonly x: number; readonly z: number };
    readonly mark: { readonly x: number; readonly z: number; readonly heading: number };
    readonly spot: { readonly x: number; readonly z: number };
  };
  begin(): void;
  /** Put the ball down at rest at a point of the pitch's frame. */
  place(u: number, v: number): void;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export function createFootball(ctx: GameContext, pitch: FootballPitch): System & { debug: FootballDebug } {
  const zone = WORLDS.earth.zones[0];
  const color = zone.color;
  const W = PITCH.halfWidth;
  const L = PITCH.halfLength;
  const ball = pitch.ball;
  const report = pitch.report;
  const props = createPropSet(ctx, 'earth-football');

  // The arch on the west side, where the way from the port arrives: it names the place to whoever comes.
  // (Set a little into the sand: the ground's facets differ by a few centimetres from pylon to pylon.)
  props.place(makeGateway({ label: 'FIVE-A-SIDE', sublabel: 'Ninety seconds, end to end', color, span: 7, height: 4.6 }), { x: ARCH.x, z: ARCH.z, heading: Math.PI / 2, y: -0.06 });

  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  const sfx = { volume: 1, rate: 1 };
  const sound = (name: SfxName, volume: number, rate = 1): void => {
    sfx.volume = volume;
    sfx.rate = rate;
    // The audio system is installed after the worlds' places, and may have failed to start.
    (ctx.audio as AudioSystem | undefined)?.play(name, sfx);
  };

  /* ------------------------------------------------------------ the record */

  const def = ctx.activities.defs.find((candidate) => candidate.id === ACTIVITY);
  const marks = def?.medals ? (def.medals.map((mark) => formatResult(def, mark)) as [string, string, string]) : null;
  const factsFor = (): { label: string; value: string }[] => {
    if (!def) return [];
    const record = ctx.activities.record(ACTIVITY);
    const facts = [{ label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) }];
    if (marks) facts.push({ label: 'Gold', value: marks[0] }, { label: 'Silver', value: marks[1] }, { label: 'Bronze', value: marks[2] });
    return facts;
  };
  const card: CardData = {
    kicker: `${zone.name} · Five-a-side`,
    title: def?.title ?? 'Beach five-a-side',
    body: `${DURATION} seconds, end to end. Drive into the ball to dribble it, take it round the three defenders in the middle on their lit sides, then score past the keeper: 1 for the goal and 1 for each gate made. Tap boost with the ball at the nose to shoot; hop to chip it. Do not play the ball inside the keeper's half circle, and keep off the defenders: flattening one costs ${FOUL} seconds.`,
    facts: factsFor(),
    tags: ['Score', `${DURATION} s`, 'Boost to shoot', 'Hop to chip'],
    accent: color,
  };

  /* --------------------------------------------------------------- the run */

  let mode: Mode = 'idle';
  let play: Play = 'live';
  let holding = false;
  /** The way the attack goes along v: -1 north, 1 south. */
  let dir: -1 | 1 = -1;
  let score = 0;
  let goals = 0;
  const made = [false, false, false];
  let gatesMade = 0;
  /** Seconds until a ball that is not in play is put down again; where; and whether the attack turns round with it. */
  let pause = 0;
  let nextU = 0;
  let nextV = 0;
  let turn = false;
  /** Where the ball was on the last step: a gate is a line crossed between two steps. */
  let prevU: number = SPOT.u;
  let prevV: number = SPOT.v;
  /** Seconds the ball has lain in the keeper's area. */
  let still = 0;
  /** Seconds until the next foul can be given. */
  let foulWait = 0;
  /** Seconds a word about what just happened still holds the status line; what the line last showed. */
  let shout = 0;
  let shownSecond = -1;
  let shownGates = -1;
  /** Outside a run: seconds the ball has been off the pitch, and whether the goal it lies in was cheered. */
  let stray = 0;
  let cheered = false;

  const hold = (on: boolean): void => {
    const rover = roverOf();
    if (!rover) return;
    if (on) {
      rover.setHeld(true);
      holding = true;
    } else if (holding) {
      rover.setHeld(false);
      holding = false;
    }
  };

  const say = (text: string): void => {
    ctx.activities.setStatus(text);
    shout = SHOUT;
  };

  const clearGates = (): void => {
    for (let g = 0; g < GATES; g++) {
      made[g] = false;
      pitch.gate(g, false);
    }
    gatesMade = 0;
  };

  /** Put the ball down at (u, v), or beside it where the rover stands there. False: no room yet. */
  const putDown = (u: number, v: number): boolean => {
    const rover = roverOf();
    for (let i = 0; i < SHIFTS.length; i++) {
      const to = clamp(u + SHIFTS[i], -(W - 1.5), W - 1.5);
      if (rover && !rover.stowed && (PITCH.x + to - rover.position.x) ** 2 + (PITCH.z + v - rover.position.z) ** 2 < KEEP_CLEAR * KEEP_CLEAR) continue;
      pitch.place(to, v);
      prevU = to;
      prevV = v;
      still = 0;
      return true;
    }
    return false;
  };

  const endRun = (): void => {
    if (mode === 'idle') return;
    mode = 'idle';
    hold(false);
    pad.setListed(true);
    clearGates();
    pitch.attack(0);
    play = 'live';
    stray = 0;
    // A ball that lies in a net as the run ends has had its cheer, or deserves none.
    cheered = ball.net !== 0;
  };

  const counting = (): boolean => {
    const run = ctx.activities.current;
    return run !== null && run.def.id === ACTIVITY && run.phase === 'countdown';
  };

  // "Again", a key press away from wherever a run ended: a prompt that rides with the rover for
  // a while. It stands back for whatever else the rover is at (`yields`), and goes when the
  // rover has left both the pitch and the port (where the reset key puts it).
  const again: Interactable = { id: 'earth-football-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Play again', yields: true, onActivate: () => startRun() };
  let againFor = 0;
  const dropAgain = (): void => {
    if (againFor <= 0) return;
    againFor = 0;
    ctx.interactions.remove(again.id);
  };
  const offerAgain = (prompt: string): void => {
    const rover = roverOf();
    if (!rover || rover.stowed || ctx.worlds.current.id !== WORLD) return;
    again.prompt = prompt;
    again.position.copy(rover.position);
    if (againFor <= 0) ctx.interactions.add(again);
    againFor = AGAIN.seconds;
  };
  const followAgain = (dt: number): void => {
    if (againFor <= 0) return;
    const rover = roverOf();
    const gone =
      !rover ||
      rover.stowed ||
      againFor <= dt ||
      (Math.hypot(rover.position.x - PITCH.x, rover.position.z - PITCH.z) > LEAVE && Math.hypot(rover.position.x - zone.center[0], rover.position.z - zone.center[1]) > zone.radius);
    if (!rover || gone) {
      dropAgain();
      return;
    }
    againFor -= dt;
    again.position.copy(rover.position);
  };

  function startRun(): void {
    const rover = roverOf();
    if (!rover || !def || counting() || ctx.worlds.current.id !== WORLD) return;
    dropAgain();
    // Cancels whatever was running, a run of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(ACTIVITY);
    dir = -1;
    score = 0;
    goals = 0;
    clearGates();
    pitch.restore();
    pitch.attack(dir);
    pitch.place(SPOT.u, SPOT.v);
    prevU = SPOT.u;
    prevV = SPOT.v;
    rover.teleport(PITCH.x + SPOT.u, PITCH.z + SPOT.v + MARK_BACK, 0);
    rover.refillBoost();
    hold(true);
    mode = 'countdown';
    play = 'live';
    pause = 0;
    turn = false;
    still = 0;
    foulWait = 0;
    shout = 0;
    shownSecond = -1;
    shownGates = -1;
    pad.setListed(false);
    ctx.activities.setStatus(STATUS_READY);
  }

  // The sand's facets differ by a few centimetres: the pad lies on the highest of those under it.
  let padTop = ctx.terrain.heightAt(PAD.x, PAD.z);
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    padTop = Math.max(padTop, ctx.terrain.heightAt(PAD.x + Math.cos(angle) * 1.6, PAD.z + Math.sin(angle) * 1.6));
  }
  const pad = props.beacon(
    {
      id: 'earth-football-start',
      position: new THREE.Vector3(PAD.x, padTop, PAD.z),
      radius: 3.4,
      prompt: 'Kick off',
      card,
      onActivate: startRun,
    },
    { color, radius: 1.8, focusGlow: 0.5 },
  );
  pad.object.position.y = padTop + 0.02;

  /** A goal: one for itself and one for each gate made on the way. Then the other way. */
  const goal = (): void => {
    const points = 1 + gatesMade;
    score += points;
    goals++;
    ctx.activities.setScore(score);
    sound('score', 1);
    pitch.celebrate();
    play = 'goal';
    pause = PAUSE.goal;
    turn = true;
    say(GOAL_TEXT[points]);
  };

  /** The ball is out of the game: it is put down again at (u, v) in a moment. */
  const dead = (u: number, v: number, text: string, name: SfxName): void => {
    play = 'dead';
    pause = PAUSE.dead;
    turn = false;
    nextU = u;
    nextV = v;
    still = 0;
    sound(name, 0.7);
    say(text);
  };

  /** Put the ball down again; after a goal, in front of the goal just scored in, for the attack the other way. */
  const restart = (): void => {
    const way: -1 | 1 = turn ? (dir === -1 ? 1 : -1) : dir;
    if (!putDown(turn ? SPOT.u : nextU, turn ? -way * SPOT.v : nextV)) {
      // The rover stands on every place it could go: try again in a moment.
      pause = 0.1;
      return;
    }
    if (turn) {
      dir = way;
      clearGates();
      pitch.attack(dir);
    }
    play = 'live';
  };

  /** One step of a ball in play: fouls, gates, goals, and every way it can go dead. */
  const referee = (dt: number, time: number): void => {
    if (foulWait > 0) foulWait -= dt;
    if (report.flattened >= 0 && foulWait <= 0 && time < DURATION) {
      foulWait = FOUL_GAP;
      ctx.activities.addTime(FOUL);
      sound('whistle', 0.7);
      say(TEXT.foul);
    }
    if (report.saved === dir) {
      sound('save', 0.8);
      say(TEXT.saved);
    }

    for (let g = 0; g < GATES; g++) {
      if (made[g]) continue;
      const spot = DEFENDERS[g];
      // From before its line to on or past it, the way the attack goes.
      if ((prevV - spot.v) * dir >= 0 || (ball.v - spot.v) * dir < 0) continue;
      const cross = prevU + ((ball.u - prevU) * (spot.v - prevV)) / (ball.v - prevV);
      const off = (cross - spot.u) * spot.gate;
      if (off < GATE_NEAR || off > GATE_WIDTH) continue;
      made[g] = true;
      gatesMade++;
      pitch.gate(g, true);
      sound('collect', 0.7, GATE_RATE[Math.min(gatesMade, GATE_RATE.length) - 1]);
    }
    prevU = ball.u;
    prevV = ball.v;

    if (ball.net === dir) {
      goal();
      return;
    }
    if (ball.net !== 0) {
      dead(SPOT.u, -dir * SPOT.v, TEXT.wrong, 'miss');
      return;
    }
    /** Metres from the middle towards the goal under attack. */
    const forward = ball.v * dir;
    // Between the posts and no deeper than the net, the ball is in a goal mouth, not out of play.
    const mouth = Math.abs(ball.u) < GOAL.half + 0.3 && Math.abs(ball.v) < L + GOAL.depth + 0.5;
    if (Math.abs(ball.u) > W + OUT) {
      dead(Math.sign(ball.u) * (W - 2), clamp(ball.v, -SPOT.v, SPOT.v), TEXT.out, 'miss');
    } else if (forward > L + OUT && !mouth) {
      dead(SPOT.u, dir * SPOT.v, TEXT.wide, 'miss');
    } else if (forward < -(L + OUT) && !mouth) {
      dead(SPOT.u, -dir * SPOT.v, TEXT.behind, 'miss');
    } else {
      const inArea = forward < L + 0.4 && Math.hypot(ball.u, ball.v - dir * L) < AREA;
      if (inArea && report.touch) {
        dead(SPOT.u, dir * SPOT.v, TEXT.area, 'whistle');
        return;
      }
      // Lying in the area, or behind the line (against a post, on the roof of the net): the keeper's.
      still = ball.speed < STILL && (inArea || forward > L) ? still + dt : 0;
      if (still > SAVED_AFTER) dead(SPOT.u, dir * SPOT.v, TEXT.kept, 'save');
    }
  };

  /** Outside a run the pitch is there to play on: a goal is cheered, and a ball that strays comes home. */
  const freePlay = (dt: number): void => {
    if (ball.net === 0) {
      cheered = false;
    } else if (!cheered) {
      cheered = true;
      sound('score', 0.5);
      pitch.celebrate();
    }
    const off = ball.net !== 0 || ball.wet || Math.abs(ball.u) > W + PITCH.beside || Math.abs(ball.v) > L + PITCH.behind;
    stray = off ? stray + dt : 0;
    if (stray > (ball.wet ? STRAY.wet : STRAY.seconds) && putDown(SPOT.u, SPOT.v)) stray = 0;
  };

  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== ACTIVITY) return;
      hold(false);
      if (mode === 'countdown') mode = 'run';
    }),
    ctx.events.on('activity:finish', ({ id }) => {
      if (id !== ACTIVITY) return;
      endRun();
      card.facts = factsFor();
      offerAgain('Play again');
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart: replaced }) => {
      if (id !== ACTIVITY) return;
      endRun();
      card.facts = factsFor();
      // Not when a fresh start replaced it, nor when the rover is on its way elsewhere.
      if (!replaced && !LEAVING.includes(reason)) offerAgain('Try five-a-side again');
    }),
    ctx.events.on('activity:records', () => {
      card.facts = factsFor();
    }),
    // The reset key puts the rover back at the port: that run is over.
    ctx.events.on('rover:respawn', ({ cause }) => {
      if (mode !== 'idle' && ctx.activities.current?.def.id === ACTIVITY) ctx.activities.cancel(cause === 'reset' ? 'Rover reset' : 'Rover recalled');
    }),
    ctx.events.on('rover:travel', dropAgain),
    ctx.events.on('world:change', dropAgain),
  ];

  const debug: FootballDebug = {
    get mode() {
      return mode;
    },
    get play() {
      return play;
    },
    get dir() {
      return dir;
    },
    get score() {
      return score;
    },
    get goals() {
      return goals;
    },
    get gates() {
      return gatesMade;
    },
    ball,
    get again() {
      return againFor;
    },
    medals: def?.medals,
    marks: {
      pad: PAD,
      mark: { x: PITCH.x + SPOT.u, z: PITCH.z + SPOT.v + MARK_BACK, heading: 0 },
      spot: { x: PITCH.x + SPOT.u, z: PITCH.z + SPOT.v },
    },
    begin: startRun,
    place(u, v) {
      pitch.place(u, v);
      prevU = u;
      prevV = v;
      still = 0;
    },
  };

  const system: System & { debug: FootballDebug } = {
    debug,

    // After the pitch's own step (it was installed first): `ball` and `report` are this step's.
    fixedUpdate(dt) {
      if (mode === 'idle') {
        freePlay(dt);
        return;
      }
      const run = ctx.activities.current;
      if (run === null || run.def.id !== ACTIVITY) {
        // Ended without telling us (should not happen: the events above cover it).
        endRun();
        return;
      }
      if (run.phase !== 'running') return;
      if (mode === 'countdown') {
        mode = 'run';
        hold(false);
      }
      const rover = roverOf();
      if (rover && Math.hypot(rover.position.x - PITCH.x, rover.position.z - PITCH.z) > LEAVE) {
        ctx.activities.cancel('Left the pitch');
        return;
      }
      // Full time: at once, unless a ball in play is still on its way somewhere.
      if (run.time >= DURATION && (play !== 'live' || ball.speed < 3 || run.time >= DURATION + GRACE)) {
        if (score > 0) ctx.activities.finish(score);
        else ctx.activities.cancel('No goal scored');
        return;
      }

      if (play === 'live') {
        referee(dt, run.time);
      } else {
        pause -= dt;
        if (pause <= 0) restart();
      }

      if (shout > 0) {
        shout -= dt;
        if (shout <= 0) shownSecond = -1;
        return;
      }
      const second = clamp(Math.ceil(DURATION - run.time), 0, DURATION);
      if (second !== shownSecond || gatesMade !== shownGates) {
        shownSecond = second;
        shownGates = gatesMade;
        ctx.activities.setStatus(LEFT[second][gatesMade]);
      }
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      followAgain(dt);
    },

    dispose() {
      if (mode !== 'idle') ctx.activities.cancel('The pitch closed');
      hold(false);
      dropAgain();
      for (const off of offs) off();
      props.dispose();
    },
  };
  return system;
}

/** The rules, on a notice board beside the arch: what the pad's card says, in three lines. */
export function createFootballRules(ctx: GameContext): System {
  const zone = WORLDS.earth.zones[0];
  const shapes = createShapes();
  const props = createPropSet(ctx, 'earth-football-rules');
  const board = makeNoticeBoard(shapes);
  const card: CardData = {
    kicker: `${zone.name} · Five-a-side`,
    title: 'Dribble, shoot, turn round',
    body: "Round each defender on its lit side, then score. Boost strikes the ball, a hop chips it. The half circle is the keeper's: shoot from outside it.",
    accent: zone.color,
  };
  const notice = makeTextPanel(card, { width: NOTICE.width, height: NOTICE.height, theme: 'light', accent: zone.color, doubleSided: true });
  // Both faces in one mesh: one draw call, not two (foldBack in things.ts).
  const faces = foldBack(notice.object);
  notice.object.position.set(0, NOTICE.centre, 0);
  board.add(notice.object);
  // Its face to the west, like the arch's: towards whoever comes from the port.
  props.place(board, { x: RULES.x, z: RULES.z, heading: Math.PI / 2, y: -0.05 });
  return {
    update(dt, elapsed) {
      props.update(dt, elapsed);
    },
    dispose() {
      notice.object.removeFromParent();
      notice.dispose();
      faces?.dispose();
      props.dispose();
      shapes.dispose();
    },
  };
}

/** The pitch and its game. Declared as a site: built when the rover comes near, in slices. */
export function declareFootball(host: WorldHost): void {
  host.site({ id: 'earth:football', center: [PITCH.x, PITCH.z], radius: 30, label: 'Raking the sand' }, async (site) => {
    const pitch = await site.install('earth:football-pitch', 'Raking the sand', (ctx) => createFootballPitch(ctx, () => site.breath()));
    if (pitch) await site.install('earth:football', 'Blowing up the ball', (ctx) => createFootball(ctx, pitch));
    await site.install('earth:football-rules', 'Pinning up the rules', createFootballRules);
  });
}
