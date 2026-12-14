/**
 * LOW-G STADIUM: match day on the moon.
 *
 * The visitor arrives through the gate at the halfway line and looks across the pitch at the main
 * stand: the ball on the centre spot, a goal at either end, the scoreboard over the crowd and a
 * floodlight mast at each corner. Laid out in the frame of stadium/frame.ts (x to the right on
 * arrival, z back towards the road in).
 *
 *   free play       drive into the ball; a hit at speed is a strike with lift. Either net counts
 *                   on the scoreboard, the crowd does a wave and the ball goes back to the centre.
 *                   A ball that leaves the boards, perches somewhere or leaves the disc comes home.
 *   shoot-out       "stadium.penalties": five shots at the goal on the left, past the keeper drone,
 *                   which shows before each shot whether it will dive and where. Started from
 *                   the orange pad just inside the gate.
 *   trophy          the pad in front of the stand: the owner's football, from the portfolio content.
 *
 * Ways in: the gate (main road), and an opening in each goal line on the near side of the goal,
 * where the two ring roads arrive. A sheet of light across each opening lets the rover through
 * and turns the ball back, unless the rover is driving out right behind it: then the ball goes
 * out too and comes home like any other stray.
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import { formatResult } from '../../core/activities';
import type { ActivityDef, AudioSystem, CardData, GameContext, Interactable, RoverSystem, SfxName, System } from '../../types';
import { createPropSet, makeBillboard, makeGateway } from '../props';
import type { Placement } from '../props';
import { makeFootball } from './stadium/ball';
import { Builder } from './stadium/build';
import { buildStand, makeCrowd, standSeats } from './stadium/crowd';
import { buildDugouts, buildFloodlights, buildTrophy, makeCornerFlags } from './stadium/dressing';
import { BALL_RADIUS, GAPS, GATE_TOP, GOAL, PITCH, ZONE, insideBoards, localX, localZ, turnX, turnZ, worldHeading, worldX, worldZ } from './stadium/frame';
import { makeGatePosts } from './stadium/gatepost';
import { GOAL_CLEARANCE, aroundGoal, buildGoal, insideGoal } from './stadium/goal';
import { makeKeeper } from './stadium/keeper';
import { buildLightGates, buildPitch } from './stadium/pitch';
import { RESULT_COLOUR, makeScoreboard, type BoardState, type ShotResult } from './stadium/scoreboard';

/* ------------------------------------------------------------------ layout */

const GATE_Z = 27;
/** The scoreboard's legs stand against the back wall of the stand. */
const BOARD_Z = -23.25;
/** In view through the gate on arrival, and off the line a rover takes to the ball. */
const START_PAD = { x: -4.4, z: 9.4 } as const;
const TROPHY_PAD = { x: 0, z: -14.2 } as const;

/* --------------------------------------------------------------- free play */

/** Seconds a scored ball lies in the net before it goes back to the centre spot. */
const RETURN_AFTER_GOAL = 2.6;
/** Seconds the ball may be outside the boards, or perched on something, before it comes home. */
const STRAY_SECONDS = 4;
const PERCHED_SECONDS = 2.5;
/** The ball is not put down on top of the rover. */
const KEEP_CLEAR = 3.4;
/** Furthest any part of the rover is from its centre, seen from above. */
const ROVER_REACH = 1.6;
/**
 * The rover is following the ball out through an opening when the ball is this far ahead of it
 * at most and the rover is heading out at least this fast, m/s.
 */
const FOLLOW_REACH = 6;
const FOLLOW_SPEED = 0.5;
/** Where a returning ball is put down: the first of these the rover is not standing on. */
const HOME_SPOTS = [0, PITCH.halfLength - PITCH.spot, -(PITCH.halfLength - PITCH.spot)] as const;
/** Beyond this distance from the centre spot nothing here needs simulating. */
const ACTIVE_RANGE = ZONE.radius + 30;

/* --------------------------------------------------------------- shoot-out */

const ACTIVITY = 'stadium.penalties';
const SHOTS = 5;
const SHOT_SECONDS = 8;
const SPOT_X = -(PITCH.halfLength - PITCH.spot);
/**
 * Where the rover is set down for its run-up: far enough to be at a good pace when it gets there,
 * near enough that a touch of steering on the way still finds the ball.
 */
const MARK_X = SPOT_X + 7.6;
const SETUP_SECONDS = 1.1;
const RESULT_SECONDS = 1.9;
/** How long after the last shot another go stays one key away, and how far from where the run ended. */
const AGAIN_SECONDS = 12;
const AGAIN_RANGE = 12;

/**
 * What the keeper does about a shot. It makes up its mind before the whistle and shows it: to
 * one side (-1 or 1 in z), where it dives as the ball is struck whatever the shot, or 0, where
 * it stays in the middle. A straight shot beats a dive; a steered one beats a keeper that stays,
 * and a dive to the other side.
 */
type Commit = -1 | 0 | 1;
const DIVES = 2;
const KEEPER = {
  /** How fast it ambles after the ball off duty, and goes back to its mark between shots. */
  idle: 1.5,
  shuffle: 3.6,
  /** How far towards its side it stands while it shows where it is going: clear of the ball, seen from the run-up. */
  shade: 1,
  /** Fast enough to be out of the middle before a boosted shot gets there. */
  dive: 9,
  /** How far it rocks from side to side while it waits for the shot. */
  sway: 0.15,
} as const;
/**
 * The assist for a penalty: a steered strike goes into the corner. `near` is clear of a keeper
 * that stayed (it reaches 2.1 m, ball included); `far` is inside the post.
 */
const AIM = { x: -PITCH.halfLength, straight: 0.8, near: 2.9, far: 3.8 } as const;

/**
 * Measured with scripted takers over the keeper's two dives and three stays in five shots:
 * straight at the ball every time scores 2, steering the same way every time without looking
 * at the keeper scores 3 to 5, and steering away from the side it shows scores 5. Bronze is one
 * better than never steering.
 */
const MEDALS = [5, 4, 3] as const;

const RESULT_TEXT: Record<ShotResult, string> = { goal: 'goal!', saved: 'saved', missed: 'missed', time: 'out of time' };

type Phase = 'idle' | 'countdown' | 'setup' | 'live' | 'struck' | 'result';

export function createStadiumZone(ctx: GameContext): System {
  const still = ctx.reducedMotion;
  const color = ZONE.color;
  const { events, activities } = ctx;

  // The prop set comes first: it tells the kit which detail level to build at.
  const props = createPropSet(ctx, 'stadium');
  const b = new Builder(ctx, 'stadium-pitch');
  const at = (x: number, z: number, heading = 0): Placement => ({ x: worldX(x, z), z: worldZ(x, z), heading: worldHeading(heading) });
  const play = (name: SfxName, opts?: { volume?: number; rate?: number }): void => {
    // The audio system is installed after the zones, and may have failed to start.
    (ctx.audio as AudioSystem | undefined)?.play(name, opts);
  };

  /* ------------------------------------------------------------- the place */

  const postSpots = buildPitch(b, GOAL_CLEARANCE);
  const gates = buildLightGates(b);
  const goals = [buildGoal(b, -1, still), buildGoal(b, 1, still)];
  buildStand(b);
  buildFloodlights(b);
  const benches = buildDugouts(b);
  buildTrophy(b);
  const flags = makeCornerFlags(b);
  const crowd = makeCrowd(b, [...standSeats(), ...benches], still);
  b.finish();

  // The posts at the openings in the boards: one row of six, each of which a rover can knock over.
  const gatePosts = makeGatePosts();
  const postRow = props.row(
    () => gatePosts.make(),
    postSpots.map(([x, z]) => at(x, z)),
  );
  /**
   * Stand up whatever of the stadium's furniture lies broken: the gate posts and the corner
   * flags. Done before every shot of a shoot-out, so nothing lies in the goal mouth or under
   * the rover's mark (the service does the same, once, as a run starts).
   */
  const standFurniture = (): void => {
    for (const handle of postRow.handles) handle.restore();
    for (const handle of flags.handles) handle.restore();
  };

  // Tall enough that the scoreboard over the stand shows under its header on the way in.
  props.place(makeGateway({ label: ZONE.name, sublabel: ZONE.subtitle, color, span: 12, height: 7.6 }), at(0, GATE_Z, Math.PI));
  const board = makeScoreboard(ZONE.name);
  props.place(makeBillboard({ width: 13, height: 6.5, clearance: 5.4, color, texture: board.texture }), at(0, BOARD_Z, Math.PI));

  const ball = makeFootball(ctx, 0, 0);
  const ballCollider = ball.handle.body.collider(0);
  const keeper = makeKeeper(ctx, -1, still);

  /* ------------------------------------------------------------ scoreboard */

  const def: ActivityDef = { id: ACTIVITY, zone: 'stadium', title: 'Penalty shoot-out', kind: 'score', unit: 'goals', unitOne: 'goal', medals: MEDALS };
  activities.register(def);
  const bestText = (): string => {
    const best = activities.record(ACTIVITY).best;
    return best === null ? '' : formatResult(def, best);
  };

  const run = {
    phase: 'idle' as Phase,
    results: [] as ShotResult[],
    scored: 0,
    /** Counts down the pause before a shot and after its result. */
    timer: 0,
    /** Seconds left to take the shot. */
    clock: 0,
    /** Seconds since the whistle, and since the ball was struck. */
    live: 0,
    struck: 0,
    slow: 0,
    /** The keeper's box has pushed the ball; and the ball was going in before it did. */
    touched: false,
    onTarget: false,
    /** What the keeper does about this shot, and about each shot of this run. */
    commit: 0 as Commit,
    plan: [] as Commit[],
    /** The visitor has been told how to steer a shot (once a run is enough). */
    coached: false,
    /** This place is the one holding the rover still. */
    holding: false,
  };

  const state: BoardState = { mode: 'free', goals: 0, best: bestText(), shots: run.results, total: SHOTS, shot: 1, scored: 0, note: '', clock: -1 };
  const showBoard = (): void => {
    state.mode = run.phase === 'idle' ? 'free' : 'shootout';
    state.best = bestText();
    state.shot = run.results.length + (run.phase === 'result' ? 0 : 1);
    state.scored = run.scored;
    state.clock = run.phase === 'live' || run.phase === 'struck' ? Math.max(0, Math.ceil(run.clock)) : -1;
    board.show(state);
  };
  showBoard();

  /* ------------------------------------------------------------ interactions */

  const startCard: CardData = {
    kicker: `${ZONE.name} · ${ZONE.subtitle}`,
    title: def.title,
    body: 'Five shots: drive into the ball to shoot. Steer as you hit it to aim, away from the side the keeper leans to.',
    facts: [
      { label: 'Your best', value: '' },
      { label: 'Gold', value: formatResult(def, def.medals?.[0] ?? SHOTS) },
      { label: 'Bronze', value: formatResult(def, def.medals?.[2] ?? 1) },
    ],
    accent: color,
  };
  const refreshRecord = (): void => {
    const record = activities.record(ACTIVITY);
    const fact = startCard.facts?.[0];
    if (fact) fact.value = record.best === null ? 'No run yet' : `${formatResult(def, record.best)}${record.medal ? ` · ${record.medal}` : ''}`;
    showBoard();
  };
  refreshRecord();

  const football = ctx.content.experience.find((item) => /football|soccer/i.test(`${item.title} ${item.org} ${item.note}`));
  const trophyCard: CardData = football
    ? { kicker: `${football.period} · ${football.org}`, title: football.title, body: football.note, accent: PALETTE.accent3 }
    : { kicker: ZONE.name, title: 'Trophy cabinet: empty for now', body: 'Nothing on the shelf yet. The pitch is open: go and score a few.', accent: PALETTE.accent3 };

  /** The pads lie on the grass, which is drawn a little proud of the ground: lift them clear of it. */
  const PAD_LIFT = 0.04;
  const startPad = props.beacon(
    {
      id: 'stadium-penalties',
      position: new THREE.Vector3(worldX(START_PAD.x, START_PAD.z), 0, worldZ(START_PAD.x, START_PAD.z)),
      radius: 3,
      prompt: 'Start the shoot-out',
      card: startCard,
      onFocus: refreshRecord,
      onActivate: () => beginRun(),
    },
    // Orange, because a pad in the zone's own green would vanish on the grass.
    { color: PALETTE.accent, radius: 1.6 },
  );
  const trophyPad = props.beacon(
    {
      id: 'stadium-trophy',
      position: new THREE.Vector3(worldX(TROPHY_PAD.x, TROPHY_PAD.z), 0, worldZ(TROPHY_PAD.x, TROPHY_PAD.z)),
      radius: 3,
      prompt: 'Lift the trophy',
      card: trophyCard,
      onActivate: () => {
        crowd.celebrate(1);
        play('score', { volume: 0.7 });
      },
    },
    { color: PALETTE.accent3, radius: 1.3 },
  );
  startPad.object.position.y += PAD_LIFT;
  trophyPad.object.position.y += PAD_LIFT;

  /**
   * A run ends in front of the goal, with the start pad twenty metres behind the rover and out
   * of view. For a while afterwards another go is one key away: a trigger with no pad and no
   * place of its own, which rides with the rover. It stands back for whatever else the rover
   * is at (`yields`), and is withdrawn once the rover has left the goal mouth.
   */
  const againItem: Interactable = {
    id: 'stadium-penalties-again',
    position: new THREE.Vector3(),
    radius: 4,
    prompt: 'Shoot again',
    card: startCard,
    yields: true,
    onFocus: refreshRecord,
    onActivate: () => beginRun(),
  };
  const againFrom = new THREE.Vector3();
  let againLeft = 0;
  const offerAgain = (seconds: number): void => {
    const on = seconds > 0;
    if (on !== againLeft > 0) {
      if (on) ctx.interactions.add(againItem);
      else ctx.interactions.remove(againItem.id);
    }
    againLeft = Math.max(0, seconds);
  };

  /* -------------------------------------------------------------- free play */

  const rover = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  /** Rover position in the stadium frame, refreshed every fixed step. */
  let roverX = 0;
  let roverZ = 0;
  let near = false;
  /** Seconds until a scored ball is put back; 0 when none is waiting. */
  let returnIn = 0;
  let stray = 0;
  let perched = 0;

  /** Put the ball back on the centre spot; if the rover is standing there, on a penalty spot instead. */
  const centreBall = (): boolean => {
    for (const x of HOME_SPOTS) {
      if ((roverX - x) ** 2 + roverZ * roverZ < KEEP_CLEAR * KEEP_CLEAR) continue;
      ball.place(x, 0);
      returnIn = stray = perched = 0;
      return true;
    }
    return false;
  };

  /**
   * Send the keeper along its line. Nothing can stop a kinematic body, so it must stop itself:
   * it never slides into a rover that is standing in its goal mouth.
   */
  const steerKeeper = (to: number, speed: number): void => {
    const inLane = Math.abs(roverX - keeper.x) < 2.6;
    const gap = Math.abs(roverZ - keeper.offset) - keeper.halfWidth - ROVER_REACH;
    const towards = (to - keeper.offset) * (roverZ - keeper.offset) > 0;
    keeper.moveTo(inLane && towards && gap < 0.4 ? keeper.offset : to, speed);
  };

  /** The light gates across the openings turn a ball back that would roll or fly low through them. */
  const holdBall = (): void => {
    if (ball.handle.body.isSleeping() || ball.y > GATE_TOP + BALL_RADIUS * 0.5) return;
    const x = ball.x;
    const z = ball.z;
    const reach = BALL_RADIUS + 0.1;
    let outX = 0;
    let outZ = 0;
    if (Math.abs(x) < GAPS.entrance[1] && z > PITCH.boardZ - reach && z < PITCH.boardZ + 0.5 && ball.vz > 0.3) outZ = 1;
    else if (z > GAPS.end[0] && z < GAPS.end[1] && Math.abs(x) > PITCH.boardX - reach && Math.abs(x) < PITCH.boardX + 0.5 && ball.vx * Math.sign(x) > 0.3) outX = Math.sign(x);
    else return;
    // A ball the rover is driving out behind goes out with it, and comes home as a stray. Turned
    // back into the oncoming rover it used to ride up its nose and over it.
    const r = rover();
    const lead = (x - roverX) * outX + (z - roverZ) * outZ;
    if (r && lead > 0 && lead < FOLLOW_REACH && turnX(r.velocity.x, r.velocity.z) * outX + turnZ(r.velocity.x, r.velocity.z) * outZ > FOLLOW_SPEED) return;
    ball.bounce(outX, outZ);
    gates.flash();
  };

  const celebrate = (side: number): void => {
    goals[side === -1 ? 0 : 1].flash(color);
    crowd.celebrate(1);
    if (side === -1) keeper.flash(PALETTE.danger);
    play('score');
  };

  const freePlay = (dt: number): void => {
    const x = ball.x;
    const y = ball.y;
    const z = ball.z;
    if (returnIn > 0) {
      returnIn -= dt;
      if (returnIn <= 0 && !centreBall()) returnIn = 0.1;
      return;
    }
    const scoredIn = insideGoal(-1, x, y, z) ? -1 : insideGoal(1, x, y, z) ? 1 : 0;
    if (scoredIn !== 0) {
      state.goals++;
      returnIn = RETURN_AFTER_GOAL;
      celebrate(scoredIn);
      events.emit('ui:notice', { text: state.goals === 1 ? 'Goal! The first of the day.' : `Goal! That makes ${state.goals}.` });
      showBoard();
      return;
    }
    // Out of the disc or under the ground: straight home. Outside the boards or perched: after a while.
    if (x * x + z * z > (ZONE.radius - 1.5) ** 2 || y < -1.5) {
      if (!centreBall()) returnIn = 0.1;
      return;
    }
    const inPlay = insideBoards(x, z, 0.4) || aroundGoal(-1, x, z) || aroundGoal(1, x, z);
    stray = inPlay ? 0 : stray + dt;
    perched = y > BALL_RADIUS + 0.7 && ball.speed < 0.4 ? perched + dt : 0;
    if ((stray > STRAY_SECONDS || perched > PERCHED_SECONDS) && !centreBall()) stray = perched = STRAY_SECONDS;
  };

  /* --------------------------------------------------------------- shoot-out */

  const hold = (on: boolean): void => {
    const r = rover();
    if (on) {
      r?.setHeld(true);
      run.holding = true;
    } else if (run.holding) {
      r?.setHeld(false);
      run.holding = false;
    }
  };

  const shotNumber = (): number => Math.min(SHOTS, run.results.length + 1);

  /** Ball on the spot, rover on its mark facing the goal, keeper showing what it will do about this one. */
  const setShot = (): void => {
    standFurniture();
    ball.place(SPOT_X, 0);
    rover()?.teleport(worldX(MARK_X, 0), worldZ(MARK_X, 0), worldHeading(Math.PI / 2));
    hold(true);
    run.touched = run.onTarget = false;
    run.live = run.struck = run.slow = 0;
    run.commit = run.plan[run.results.length] ?? 0;
    steerKeeper(run.commit * KEEPER.shade, KEEPER.shuffle);
    keeper.look(run.commit);
    keeper.tell(run.commit);
    state.note = `SHOT ${shotNumber()} OF ${SHOTS}`;
    activities.setStatus(`Shot ${shotNumber()} of ${SHOTS}: ${run.results.length === 0 ? 'aim past the keeper' : 'get ready'}`);
    showBoard();
  };

  const whistle = (): void => {
    run.phase = 'live';
    run.clock = SHOT_SECONDS;
    hold(false);
    play('whistle');
    activities.setStatus(`Shot ${shotNumber()} of ${SHOTS}`);
    showBoard();
  };

  function beginRun(): void {
    if (!rover()) return;
    // Starting again mid-run cancels the old run first; its cancel handler has tidied up by the time this returns.
    activities.start(ACTIVITY, { countdown: 3 });
    run.results.length = 0;
    run.scored = 0;
    run.phase = 'countdown';
    run.coached = false;
    // Dives to a side of its own choosing and stays, in a random order.
    run.plan.length = 0;
    for (let i = 0; i < SHOTS; i++) run.plan.push(i < DIVES ? (Math.random() < 0.5 ? -1 : 1) : 0);
    for (let i = run.plan.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [run.plan[i], run.plan[j]] = [run.plan[j], run.plan[i]];
    }
    ball.aimAt(AIM);
    returnIn = stray = perched = 0;
    setShot();
  }

  /** Back to free play, whatever state the run was in. */
  const endRun = (): void => {
    if (run.phase === 'idle') return;
    run.phase = 'idle';
    hold(false);
    run.results.length = 0;
    run.scored = 0;
    state.note = '';
    run.commit = 0;
    keeper.look(0);
    keeper.tell(0);
    ball.aimAt(null);
    if (!centreBall()) returnIn = 0.1;
    refreshRecord();
  };

  const settle = (result: ShotResult): void => {
    const n = shotNumber();
    run.results.push(result);
    run.phase = 'result';
    run.timer = RESULT_SECONDS;
    if (result === 'goal') {
      run.scored++;
      activities.setScore(run.scored);
      celebrate(-1);
    } else {
      goals[0].flash(RESULT_COLOUR[result]);
      if (result === 'saved') {
        keeper.flash(color);
        crowd.celebrate(0.25);
        play('save');
      } else {
        play('miss');
      }
    }
    steerKeeper(0, KEEPER.idle);
    keeper.look(0);
    keeper.tell(0);
    state.note = RESULT_TEXT[result].toUpperCase();
    // Say what would have beaten it: a keeper that stayed, or one that showed where it was going.
    const hint = result !== 'saved' ? '' : run.commit === 0 ? '. Steer to aim' : '. Watch it lean';
    activities.setStatus(`Shot ${n} of ${SHOTS}: ${RESULT_TEXT[result]}${hint}`);
    showBoard();
  };

  const shootOut = (dt: number): void => {
    // The service is the authority on whether a run is on; never outlive it.
    if (activities.current?.def.id !== ACTIVITY) {
      endRun();
      return;
    }
    const x = ball.x;
    const y = ball.y;
    const z = ball.z;
    switch (run.phase) {
      case 'setup':
        run.timer -= dt;
        if (run.timer <= 0) whistle();
        break;

      case 'live':
      case 'struck': {
        const before = Math.ceil(run.clock);
        run.clock -= dt;
        run.live += dt;
        if (Math.ceil(run.clock) !== before) {
          if (run.phase === 'live') activities.setStatus(`Shot ${shotNumber()} of ${SHOTS}: ${Math.max(0, Math.ceil(run.clock))} s left`);
          showBoard();
        }
        if (run.phase === 'live') {
          if (ball.sinceStrike < 0.2 || ball.speed > 1.2) {
            run.phase = 'struck';
            run.struck = run.slow = 0;
            activities.setStatus(`Shot ${shotNumber()} of ${SHOTS}`);
          } else if (run.clock <= 0) {
            settle('time');
            break;
          } else {
            // On its toes, a little towards the side it has given away.
            steerKeeper(run.commit * KEEPER.shade + (still ? 0 : Math.sin(run.live * 2.4) * KEEPER.sway), KEEPER.shuffle);
            // Past the ball, or turned away from it, without a touch: that was too much steering.
            if (!run.coached && (roverX < SPOT_X - 0.5 || turnX(rover()?.forward.x ?? 0, rover()?.forward.z ?? -1) > -0.5)) {
              run.coached = true;
              events.emit('ui:notice', { text: 'Missed the ball. A light tap of steering is enough, just before you hit it.' });
            }
            break;
          }
        }

        run.struck += dt;
        // The ball is away: it dives where it said it would, or stands its ground.
        if (run.commit === 0) steerKeeper(keeper.offset, 0);
        else steerKeeper(run.commit * PITCH.halfWidth, KEEPER.dive);
        // A save is a ball that was going in until the keeper's box pushed it.
        if (!run.touched) {
          if (keeper.stopped(ballCollider)) run.touched = true;
          else if (ball.vx < -1) run.onTarget = Math.abs(z + ball.vz * ((-PITCH.halfLength - x) / ball.vx)) < GOAL.half - BALL_RADIUS * 0.5;
        }
        run.slow = ball.speed < 0.8 ? run.slow + dt : 0;
        const kept = run.touched && run.onTarget ? 'saved' : 'missed';
        if (insideGoal(-1, x, y, z)) settle('goal');
        else if (x < -PITCH.halfLength - 0.1 && Math.abs(z) > GOAL.half + GOAL.post) settle(kept);
        else if (!insideBoards(x, z, 0.4) && !aroundGoal(-1, x, z)) settle(kept);
        else if (run.struck > 0.35 && ball.vx > 1.2) settle(kept);
        else if (run.struck > 0.5 && run.slow > 0.6) settle(kept);
        else if (run.struck > 3.5 || run.clock <= 0) settle(kept);
        break;
      }

      case 'result':
        run.timer -= dt;
        if (run.timer > 0) break;
        if (run.results.length >= SHOTS) {
          // Ends the run: the finish handler below puts the place back into free play.
          activities.finish(run.scored);
        } else {
          setShot();
          run.phase = 'setup';
          run.timer = SETUP_SECONDS;
        }
        break;

      default:
        break;
    }
  };

  const off = [
    // Any run being set up, here or elsewhere, takes the offer of another go away.
    events.on('activity:countdown', () => offerAgain(0)),
    events.on('activity:start', ({ id }) => {
      offerAgain(0);
      if (id === ACTIVITY && run.phase === 'countdown') whistle();
      // Someone else's run: whatever was set up here is over.
      else if (id !== ACTIVITY) endRun();
    }),
    events.on('activity:cancel', ({ id }) => {
      if (id === ACTIVITY) endRun();
    }),
    events.on('activity:finish', ({ id }) => {
      if (id !== ACTIVITY) return;
      endRun();
      const r = rover();
      if (!r) return;
      againFrom.copy(r.position);
      againItem.position.copy(againFrom);
      offerAgain(AGAIN_SECONDS);
    }),
    events.on('activity:records', refreshRecord),
    // The reset key takes the rover back to the gate, and so does a recall: that ends the shoot-out rather than leaving it to time out.
    events.on('rover:respawn', ({ cause }) => {
      if (run.phase !== 'idle') activities.cancel(cause === 'reset' ? 'Rover reset' : cause === 'range' ? 'Rover recalled from the rim' : 'Rover recalled');
      offerAgain(0);
    }),
    // The offer rides with the rover: it must not ride out of the stadium with it.
    events.on('rover:travel', () => offerAgain(0)),
    events.on('zone:leave', ({ id }) => {
      if (id === 'stadium') offerAgain(0);
    }),
    // Gone to another world: the stadium is not updated until the rover is back, so nothing may
    // be left half done. (The activity service has cancelled a shoot-out by now; this is for
    // whatever that cancel does not reach.)
    events.on('world:change', () => {
      endRun();
      hold(false);
      offerAgain(0);
    }),
  ];

  /* ------------------------------------------------------------------ debug */

  props.group.userData.debug = {
    ball,
    keeper,
    run,
    state,
    crowd,
    spot: { x: worldX(SPOT_X, 0), z: worldZ(SPOT_X, 0) },
    /** What can be knocked over: the gate posts and the corner flags, where each stands and its break handle. */
    posts: postSpots.map(([x, z], i) => ({ x: worldX(x, z), z: worldZ(x, z), handle: postRow.handles[i] })),
    flags: [-1, 1].flatMap((sx) => [-1, 1].map((sz) => ({ x: worldX(sx * PITCH.halfLength, sz * PITCH.halfWidth), z: worldZ(sx * PITCH.halfLength, sz * PITCH.halfWidth) }))).map((spot, i) => ({ ...spot, handle: flags.handles[i] })),
    /** World position of a point of the stadium frame. */
    world: (x: number, z: number) => ({ x: worldX(x, z), z: worldZ(x, z) }),
    heading: worldHeading,
  };

  return {
    fixedUpdate(dt) {
      const r = rover();
      if (!r) return;
      roverX = localX(r.position.x, r.position.z);
      roverZ = localZ(r.position.x, r.position.z);
      near = roverX * roverX + roverZ * roverZ < ACTIVE_RANGE * ACTIVE_RANGE;
      if (!near && run.phase === 'idle' && ball.handle.body.isSleeping() && returnIn <= 0) return;

      ball.fixedUpdate(dt, r);
      holdBall();
      // A net takes the pace off the ball, so it drops where it went in.
      if (insideGoal(-1, ball.x, ball.y, ball.z) || insideGoal(1, ball.x, ball.y, ball.z)) ball.drag(0.03, dt);

      if (run.phase === 'idle') {
        freePlay(dt);
        // Off duty the keeper ambles after the ball while it is in its half.
        const watching = ball.x < 0 && returnIn <= 0;
        steerKeeper(watching ? THREE.MathUtils.clamp(ball.z * 0.7, -2.4, 2.4) : 0, KEEPER.idle);
        keeper.look(watching ? THREE.MathUtils.clamp(ball.z - keeper.offset, -1, 1) : 0);
      } else {
        shootOut(dt);
      }
      keeper.fixedUpdate(dt);
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      ball.update(dt);
      if (againLeft > 0) {
        const r = rover();
        if (r) againItem.position.copy(r.position);
        offerAgain(againItem.position.distanceToSquared(againFrom) > AGAIN_RANGE * AGAIN_RANGE ? 0 : againLeft - dt);
      }
      if (!near) return;
      keeper.update(dt, elapsed);
      gates.update(dt);
      for (const goal of goals) goal.update(dt, elapsed);
      flags.update(dt, roverX, roverZ);
      crowd.update(dt, elapsed);
    },

    dispose() {
      for (const stop of off) stop();
      if (activities.current?.def.id === ACTIVITY) activities.cancel('Closed');
      endRun();
      hold(false);
      offerAgain(0);
      delete props.group.userData.debug;
      for (const goal of goals) goal.dispose();
      keeper.dispose();
      ball.dispose();
      crowd.dispose();
      flags.dispose();
      board.dispose();
      b.dispose();
      // The prop set takes the gate posts' break handles and colliders with it; then their shapes.
      props.dispose();
      gatePosts.dispose();
    },
  };
}
