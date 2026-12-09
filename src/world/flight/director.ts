/**
 * The flight between the worlds, as one cinematic: board, countdown, ascent, space, descent,
 * touchdown. The same director flies both ways.
 *
 * How the worlds are kept apart. The ground of a world is a disc in a void, so no shot ever
 * looks down on it from a height: while a world's group is drawn the camera stands on the
 * ground and looks level or up. At the cut to space the group is hidden and the world left
 * behind becomes a body in the sky (`ctx.sky.addBody`); half way, behind a short curtain, the
 * stowed rover is carried to the other pad (which changes world) and the destination's ground
 * is drawn to the black screen for two frames, so whatever it has to compile is compiled
 * there; the destination's group comes back at the cut to the camera on its ground.
 *
 * Whatever happens (a skip in any phase, an exception, a teleport by someone else, disposal)
 * the flight ends through `conclude`, which puts everything into its exact final state.
 */
import * as THREE from 'three';
import { CONFIG, ROCKET, WORLDS, zoneById } from '../../config';
import type { CameraShot, FlightPhase, GameContext, SkyBody, WorldId } from '../../types';
import { BAY, ROCKET_ANCHORS, STACK_HEIGHT, type PadEffects, type Rocket, type RocketColliders } from '../rocket';
import { makePadSpots, pickPadSpots } from './shots';

export interface FlightHost {
  readonly rocket: Rocket;
  readonly colliders: RocketColliders;
  readonly effects: PadEffects;
  /** Stand the rocket on a world's pad exactly: upright, engines out, legs down, ramp down, door open, solid. */
  settle(world: WorldId): void;
  /** The rocket has come to stand on `world`'s pad; `flown` when it got there by flying. */
  arrived(world: WorldId, flown: boolean): void;
}

export interface Director {
  /** Boarding or a flight is in progress. */
  readonly active: boolean;
  /** The director itself is moving the rover just now (its teleport is not somebody's quick trip). */
  readonly carrying: boolean;
  begin(from: WorldId, to: WorldId, opts: { skip: boolean; brief: boolean }): void;
  /** Fade out, finish at the destination, fade in. Asked twice, it is done once. */
  skip(): void;
  update(dt: number): void;
  /** End at once on whichever world the rover is on (a failure, a foreign teleport, disposal). */
  abort(): void;
  dispose(): void;
}

/** The beats of one flight, seconds. Times inside a phase count from its start. */
interface Plan {
  /** Cuts instead of sweeps, a still camera, no shake. */
  calm: boolean;
  board: number;
  closeAt: number;
  closeFor: number;
  stowAt: number;
  /** When the camera leaves the doorway for the view up the stack. */
  glideAt: number;
  countdown: number;
  ascent: number;
  liftAt: number;
  /** The cut from the engines to the wide view. */
  wideAt: number;
  space: number;
  cutoffAt: number;
  /** The curtain between leaving one world and nearing the other. */
  dipAt: number;
  flipAt: number;
  flipFor: number;
  burnAt: number;
  descent: number;
  /** The cut from the upper air to the camera on the ground (0: there is no upper-air shot). */
  groundAt: number;
  /** Height the rocket is at when the ground camera first sees it. */
  fallFrom: number;
  touchdown: number;
  /** The cut to the doorway. */
  viewAt: number;
  openAt: number;
  openFor: number;
}

/** A first flight to a world: about 34 s. */
const FULL: Plan = {
  calm: false,
  board: 3.9,
  closeAt: 0.4,
  closeFor: 1.6,
  stowAt: 2.15,
  glideAt: 1.9,
  countdown: 3,
  ascent: 8.4,
  liftAt: 1.4,
  wideAt: 3.5,
  space: 9.2,
  cutoffAt: 2.5,
  dipAt: 4.3,
  flipAt: 5.3,
  flipFor: 2.5,
  burnAt: 8.1,
  descent: 6.4,
  groundAt: 2.3,
  fallFrom: 140,
  touchdown: 3.3,
  viewAt: 1,
  openAt: 1.25,
  openFor: 1.6,
};

/** A flight the visitor has made before: about 28 s. */
const BRIEF: Plan = {
  calm: false,
  board: 3,
  closeAt: 0.3,
  closeFor: 1.4,
  stowAt: 1.8,
  glideAt: 1.5,
  countdown: 3,
  ascent: 7,
  liftAt: 1.2,
  wideAt: 3,
  space: 6.6,
  cutoffAt: 1.8,
  dipAt: 3,
  flipAt: 3.7,
  flipFor: 2,
  burnAt: 5.8,
  descent: 5.4,
  groundAt: 1.8,
  fallFrom: 120,
  touchdown: 3,
  viewAt: 0.9,
  openAt: 1.1,
  openFor: 1.5,
};

/** Reduced motion: every view stands still, and there are fewer of them. About 24 s. */
const CALM: Plan = {
  calm: true,
  board: 2.4,
  closeAt: 0.3,
  closeFor: 1.4,
  stowAt: 1.8,
  glideAt: 99,
  countdown: 3,
  ascent: 5.6,
  liftAt: 1.2,
  wideAt: 2.4,
  space: 6.4,
  cutoffAt: 1.6,
  dipAt: 3,
  flipAt: 3.6,
  flipFor: 2.2,
  burnAt: 5.8,
  descent: 4.2,
  groundAt: 0,
  fallFrom: 75,
  touchdown: 2.8,
  viewAt: 0.8,
  openAt: 1,
  openFor: 1.4,
};

const HALF = STACK_HEIGHT / 2;
/** Scene height the rocket rides at while no ground is drawn: further than the camera sees from anything on it. */
const SPACE_Y = 3000;
/** The same for the upper air over the destination. */
const HIGH_Y = 2400;
/** Seconds to black for a skip, and how long the director then waits before it trusts the curtain. */
const SKIP_FADE = 0.3;
const SKIP_WAIT = 0.36;
/** Frames the finished scene is drawn to the black screen before the curtain lifts. */
const SETTLE_FRAMES = 3;
/** The engines' rumble at full strength: how far the view is turned and rolled, radians. */
const RUMBLE_TURN = THREE.MathUtils.degToRad(0.5);
const RUMBLE_ROLL = THREE.MathUtils.degToRad(0.9);
/** A ground camera never tilts further up than this. */
const MAX_TILT = Math.tan(THREE.MathUtils.degToRad(64));

const UP = new THREE.Vector3(0, 1, 0);
/**
 * Space has no up, so the picture chooses. The sun stands in the east-south-east, a third of
 * the way up; a world seen with the sun behind the camera is a lit disc, one seen against it a
 * dark one. So the world left behind hangs below and a little north-west (lit from above),
 * and the one ahead hangs north-west and half way up the sky (three quarters lit).
 */
const BEHIND = new THREE.Vector3(-0.25, -0.92, -0.3).normalize();
const AHEAD = new THREE.Vector3(-0.72, 0.5, -0.48).normalize();
/** Screen right and screen up for a camera that looks along AHEAD. */
const SIDE = new THREE.Vector3().crossVectors(AHEAD, UP).normalize();
const OVER = new THREE.Vector3().crossVectors(SIDE, AHEAD).normalize();
/** Where the destination's disc sits while the rocket points at it: a little right of the nose, a little above. */
const AHEAD_BODY = AHEAD.clone().addScaledVector(SIDE, 0.16).addScaledVector(OVER, 0.1).normalize();
/** The destination under the descending rocket. */
const UNDER = new THREE.Vector3(0.2, -0.93, -0.3).normalize();
/** The attitude that points the nose along AHEAD. */
const NOSE_AHEAD = new THREE.Quaternion().setFromUnitVectors(UP, AHEAD);

const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** "the Moon", "Mars": a world's name inside a sentence. */
const inSentence = (world: WorldId): string => {
  const name = WORLDS[world].name;
  return name.startsWith('The ') ? `the ${name.slice(4)}` : name;
};
/** The same at the head of one. */
const atStart = (world: WorldId): string => WORLDS[world].name;

export function createDirector(ctx: GameContext, host: FlightHost): Director {
  const { rocket, colliders, effects } = host;
  const events = ctx.events;

  type Mode = 'idle' | 'run' | 'skip' | 'settle';
  let mode: Mode = 'idle';
  let phase: FlightPhase = 'board';
  let plan: Plan = FULL;
  let from: WorldId = 'moon';
  let to: WorldId = 'mars';
  /** Seconds into the phase, and where that stood a frame ago (for beats that fire once). */
  let t = 0;
  let prev = -1;
  /** The phase has just begun: its first frame sees every beat at or before its clock. */
  let fresh = true;
  /** Lift-off has happened: `ctx.worlds.travelling` is ours to clear. */
  let lifted = false;
  /** The rover has been carried to the destination's bay. */
  let moved = false;
  let carrying = false;
  /** 'flight:phase' touchdown has been said for this flight. */
  let landed = false;
  /** Frames left of drawing the destination's ground to the black screen. */
  let warm = 0;
  let skipClock = 0;
  let settleFrames = 0;
  /** How far the sky had turned to space when the ground camera let go. */
  let skyAtCut = 0;
  let altitude = 0;
  /** Where the wide camera is looking (it trails the rocket a little). */
  let aimY = 0;
  let fovScale = 1;
  let kicker = '';
  /** This frame's rumble, and the clock its wobble runs on. */
  let shudder = 0;
  let shudderClock = 0;

  const padFrom = new THREE.Vector3();
  const padTo = new THREE.Vector3();
  const spotsFrom = makePadSpots();
  const spotsTo = makePadSpots();
  /** The rocket's middle, and the way it is turned. */
  const centre = new THREE.Vector3();
  const attitude = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const offset = new THREE.Vector3();
  const nozzle = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const groundPoint = new THREE.Vector3();
  const hatchPoint = new THREE.Vector3();
  // Rewritten every frame, so that streaming smoke and the engine's roar allocate nothing.
  const rolling = { color: '', strength: 0 };
  const trailing = { strength: 0, velocity, ground: 0 };
  const roar = { tone: 0 };

  const position = new THREE.Vector3();
  const target = new THREE.Vector3();
  const shot: CameraShot = { position, target, fov: CONFIG.camera.fov, roll: 0 };

  let bodyFrom: SkyBody | null = null;
  let bodyTo: SkyBody | null = null;

  /* ------------------------------------------------------------- helpers */

  /** True on the one frame the phase clock crosses `at`. */
  const hit = (at: number): boolean => prev < at && t >= at;

  const caption = (text: string): void => {
    events.emit('cine:caption', { text, kicker });
  };
  const fade = (opacity: number, seconds: number): void => {
    events.emit('cine:fade', { opacity, seconds });
  };

  const enter = (next: FlightPhase): void => {
    phase = next;
    t = 0;
    prev = -1;
    fresh = true;
    if (next === 'touchdown') landed = true;
    events.emit('flight:phase', { phase: next, from, to });
  };

  /** Stand the rocket upright with its foot `height` above a pad. */
  const hover = (pad: THREE.Vector3, height: number): void => {
    altitude = Math.max(0, height);
    centre.set(pad.x, altitude + HALF, pad.z);
    attitude.identity();
  };

  /** Put the model where `centre` and `attitude` say. */
  const pose = (): void => {
    offset.set(0, -HALF, 0).applyQuaternion(attitude);
    rocket.object.position.copy(centre).add(offset);
    rocket.object.quaternion.copy(attitude);
  };

  /**
   * The engines' rumble in the picture, `level` 0 … 1, for the frame it is called in. (The
   * rig's own shake is a hit that dies away; this is held for as long as the engines are near.)
   */
  const rumble = (level: number): void => {
    if (!plan.calm && level > shudder) shudder = level;
  };

  /** Lay this frame's rumble over the view the phase has just written. */
  const applyRumble = (dt: number): void => {
    if (shudder <= 0.002) {
      shot.roll = 0;
      return;
    }
    shudderClock += dt;
    const c = shudderClock;
    const reach = position.distanceTo(target) * RUMBLE_TURN * shudder;
    target.x += reach * (0.62 * Math.sin(c * 47.3 + 1.7) + 0.38 * Math.sin(c * 71.9 + 0.3));
    target.y += reach * (0.62 * Math.sin(c * 53.1 + 4.2) + 0.38 * Math.sin(c * 83.7 + 2.9));
    shot.roll = RUMBLE_ROLL * shudder * (0.62 * Math.sin(c * 41.7 + 5.5) + 0.38 * Math.sin(c * 67.3 + 1.1));
  };

  const engines = (level: number, vacuum: number): void => {
    rocket.setThrust(level, vacuum);
    if (level > 0.01) {
      roar.tone = 0.35 + 0.65 * level;
      ctx.audio?.loop('thrust', 0.25 + 0.75 * level, roar);
    }
  };

  /** Smoke for a rocket `altitude` above `pad`, moving at `speed` (up is positive). */
  const smoke = (pad: THREE.Vector3, dust: string, level: number, speed: number, dt: number): void => {
    const near = 1 - smooth(altitude / 45);
    if (near > 0.01) {
      groundPoint.set(pad.x, 0, pad.z);
      rolling.color = dust;
      rolling.strength = level * near;
      effects.stream(groundPoint, dt, rolling);
    }
    // A rocket coming down fast would sink into what it lays: the trail waits for the braking.
    if (altitude > 4 && speed > -30) {
      velocity.set(0, speed, 0);
      trailing.strength = level;
      effects.trail(rocket.anchor('nozzles', nozzle), dt, trailing);
    }
  };

  /** A still or trailing view of the rocket from a camera on the ground. */
  const groundView = (spot: THREE.Vector3, pad: THREE.Vector3, wantY: number, fov: number, dt: number, cut: boolean): void => {
    position.copy(spot);
    // Never steeper than a tilt the look-at is happy with.
    const reach = Math.hypot(spot.x - pad.x, spot.z - pad.z);
    const y = Math.min(wantY, spot.y + reach * MAX_TILT);
    aimY = cut ? y : aimY + (y - aimY) * (1 - Math.exp(-5 * dt));
    target.set(pad.x, aimY, pad.z);
    shot.fov = fov * fovScale;
  };

  /** Carry the stowed rover to the destination's bay. This is the change of world. */
  const carry = (): void => {
    if (moved) return;
    moved = true;
    carrying = true;
    try {
      ctx.rover.teleport(padTo.x, padTo.z + ROCKET_ANCHORS.bay.z, Math.PI, BAY.floor);
    } finally {
      carrying = false;
    }
  };

  const releaseBodies = (): void => {
    bodyFrom?.dispose();
    bodyTo?.dispose();
    bodyFrom = null;
    bodyTo = null;
  };

  /** One step of `conclude`: whatever goes wrong in it, the steps after it still run. */
  const attempt = (what: string, step: () => void): void => {
    try {
      step();
    } catch (err) {
      console.error(`[outpost] flight: could not ${what}`, err);
    }
  };

  // The steps of `conclude`, made once: they read `endWorld` and `endHow`.
  let endWorld: WorldId = 'moon';
  let endHow: 'done' | 'skipped' | 'failed' = 'done';
  const endSteps: readonly (readonly [string, () => void])[] = [
    [
      'clear the travelling flag',
      () => {
        ctx.worlds.travelling = false;
        lifted = false;
      },
    ],
    [
      'release the sky',
      () => {
        releaseBodies();
        ctx.sky?.setFocus(null);
      },
    ],
    [
      'stand the rocket on its pad',
      () => {
        if (endHow !== 'done') effects.clear();
        host.settle(endWorld);
      },
    ],
    [
      'bring the rover out',
      () => {
        const rover = ctx.rover;
        if (!rover) return;
        // After a whole flight it already stands in the bay. Otherwise it is put there now,
        // which is also what changes world when the flight had not got that far.
        if (endHow !== 'done' || !moved) {
          const pad = ROCKET.pads[endWorld];
          moved = true;
          carrying = true;
          try {
            rover.teleport(pad.x, pad.z + ROCKET_ANCHORS.bay.z, Math.PI, BAY.floor);
          } finally {
            carrying = false;
          }
        }
        rover.setStowed(false);
        rover.setHeld(false);
      },
    ],
    [
      'show the world',
      () => {
        if (ctx.worlds.shown !== endWorld) ctx.worlds.show(endWorld);
        ctx.sky?.setLook(endWorld);
      },
    ],
    [
      'release the camera',
      () => {
        ctx.cameraRig?.setScripted(null, { blend: endHow === 'done' ? 1.4 : 0 });
      },
    ],
    [
      'say where the rocket stands',
      () => {
        if (!landed) {
          landed = true;
          events.emit('flight:phase', { phase: 'touchdown', from, to: endWorld });
        }
        host.arrived(endWorld, endWorld === to);
      },
    ],
  ];

  /**
   * Everything in its exact final state, with the rocket and the rover on `world`. The
   * cinematic itself (the flag, the bars, the curtain) is ended by `close`.
   */
  const conclude = (world: WorldId, how: 'done' | 'skipped' | 'failed'): void => {
    endWorld = world;
    endHow = how;
    for (const [what, step] of endSteps) attempt(what, step);
  };

  /** Hand the screen back. */
  const close = (skipped: boolean): void => {
    mode = 'idle';
    ctx.state.cinematic = false;
    if (skipped) fade(0, 0.45);
    events.emit('cine:end', { id: 'flight', skipped });
  };

  /* -------------------------------------------------------------- phases */

  const board = (dt: number): void => {
    const p = plan;
    if (hit(0)) caption('Rover aboard. Closing the hatch.');
    if (hit(p.closeAt)) ctx.audio?.play('hatch', { at: rocket.anchor('threshold', hatchPoint) });
    // The shutter leads, the ramp folds up behind it.
    rocket.setDoor(1 - smooth((t - p.closeAt) / (p.closeFor * 0.8)));
    rocket.setRamp(1 - smooth((t - p.closeAt - 0.2) / (p.closeFor - 0.2)));
    if (hit(p.stowAt)) ctx.rover.setStowed(true);

    // From the doorway, back and down to the foot of the stack, looking up it.
    const u = p.calm ? 0 : smooth((t - p.glideAt) / (p.board - p.glideAt));
    position.lerpVectors(spotsFrom.boarding, spotsFrom.hero, u);
    target.set(padFrom.x, lerp(2.3, 14.5, u), padFrom.z + lerp(4.2, 0, u));
    shot.fov = lerp(CONFIG.camera.fov, 50, u) * fovScale;

    if (t >= p.board) enter('countdown');
  };

  const countdown = (_dt: number): void => {
    const p = plan;
    for (let second = 0; second < 3; second++) {
      if (hit(second)) {
        caption(`Lift-off in ${3 - second}`);
        ctx.audio?.play('countdown');
      }
    }
    // A slow push in towards the engines.
    const u = p.calm ? 0 : t / p.countdown;
    position.copy(spotsFrom.hero).lerp(padFrom, 0.07 * u);
    position.y = spotsFrom.hero.y;
    target.set(padFrom.x, 14.5, padFrom.z);
    shot.fov = 50 * fovScale;

    if (t >= p.countdown) enter('ascent');
  };

  const ascent = (dt: number): void => {
    const p = plan;
    const dust = WORLDS[from].dust;
    if (hit(0)) {
      ctx.audio?.play('go');
      ctx.audio?.play('ignite');
      caption('Lift-off.');
      groundPoint.set(padFrom.x, 0, padFrom.z);
      effects.burst(groundPoint, { color: dust, strength: 0.8 });
      if (!p.calm) ctx.cameraRig?.shake(0.35);
    }
    if (hit(p.liftAt)) {
      // Off the pad: nothing is solid there any more, and the worlds are between owners.
      colliders.setEnabled(false);
      ctx.worlds.travelling = true;
      lifted = true;
      ctx.sky?.setFocus(rocket.object.position);
    }
    if (hit(p.liftAt + 2.4)) caption('');

    // Slowly, then faster.
    const tau = Math.max(0, t - p.liftAt);
    const before = altitude;
    hover(padFrom, 2.2 * tau * tau + 0.35 * tau * tau * tau);
    pose();
    const level = smooth(t / 1.5) * (1 - 0.2 * smooth((tau - 3) / 4));
    engines(level, smooth((altitude - 110) / 170));
    rocket.setLegs(1 - smooth((altitude - 18) / 50));
    smoke(padFrom, dust, level, dt > 0 ? (altitude - before) / dt : 0, dt);

    // The sky begins to let go of the world as the rocket climbs out of it.
    skyAtCut = 0.5 * smooth((altitude - 30) / 220);
    if (lifted) ctx.sky?.setLook(from, 'space', skyAtCut);

    if (t < p.wideAt) {
      // Beside the pad, at the engines.
      groundView(spotsFrom.ignition, padFrom, p.calm ? 6 : 5.5 + altitude * 0.8, 50, dt, p.calm || hit(0));
      rumble(0.42 * level);
    } else {
      // Well back: the whole climb, the camera tilting after it and closing in as it shrinks.
      const cut = hit(p.wideAt);
      if (p.calm) groundView(spotsFrom.wide, padFrom, 22, CONFIG.camera.fov, dt, true);
      else groundView(spotsFrom.wide, padFrom, altitude + HALF, lerp(CONFIG.camera.fov, 30, smooth((altitude - 20) / 200)), dt, cut);
      rumble(0.22 * (1 - smooth(altitude / 120)));
    }

    if (t >= p.ascent) enter('space');
  };

  const space = (dt: number): void => {
    const p = plan;
    if (hit(0)) {
      // The cut that leaves the ground: from here the world is a disc in the sky.
      ctx.worlds.show(null);
      effects.clear();
      rocket.setLegs(0);
      caption(`${atStart(from)} falls away behind.`);
    }

    if (hit(p.dipAt - 0.34)) fade(1, 0.26);
    if (hit(p.dipAt)) {
      carry();
      warm = 3;
    }
    if (warm > 0) {
      warm--;
      if (warm > 0) {
        // Behind the curtain: the destination's ground, seen from where the landing will be
        // watched, drawn so that it is ready when the curtain is not there to hide a stall.
        position.copy(spotsTo.wide);
        target.set(padTo.x, 12, padTo.z);
        shot.fov = CONFIG.camera.fov * fovScale;
        return;
      }
      ctx.worlds.show(null);
      fade(0, 0.4);
      caption(`${atStart(to)} ahead. Turning for the landing burn.`);
    }

    // The sky finishes turning to space in the first second.
    ctx.sky?.setLook(moved ? to : from, 'space', lerp(skyAtCut, 1, smooth(t / 1.2)));

    if (t < p.dipAt) {
      // Climbing away: the camera rides at the shoulder and looks down the flank at the
      // engines and the world falling behind them.
      const u = t / p.dipAt;
      centre.set(padFrom.x, SPACE_Y, padFrom.z);
      attitude.identity();
      pose();
      if (hit(p.cutoffAt)) ctx.audio?.play('cutoff');
      engines(0.8 * (1 - smooth((t - p.cutoffAt) / 0.45)), 1);

      bodyFrom?.set(BEHIND, 22 + 40 * Math.exp(-2.2 * u));
      bodyTo?.set(AHEAD_BODY, 2.4);

      const swing = p.calm ? 0 : 0.3 * u;
      position.set(9 * Math.cos(swing) + 12 * Math.sin(swing), 8.5 + (p.calm ? 0 : 2.5 * u), 12 * Math.cos(swing) - 9 * Math.sin(swing)).add(centre);
      target.set(centre.x, centre.y - 11, centre.z);
      shot.fov = 55 * fovScale;
    } else {
      // Nearing the other world: nose on it, then end over end to put the engines first.
      const u = (t - p.dipAt) / (p.space - p.dipAt);
      centre.set(padTo.x, SPACE_Y, padTo.z);
      turn.setFromAxisAngle(SIDE, Math.PI * smooth((t - p.flipAt) / p.flipFor));
      attitude.copy(turn).multiply(NOSE_AHEAD);
      pose();
      if (hit(p.burnAt)) ctx.audio?.play('ignite', { volume: 0.7 });
      engines(0.7 * smooth((t - p.burnAt) / 0.7), 1);

      if (bodyFrom && bodyFrom.visible) bodyFrom.visible = false;
      bodyTo?.set(AHEAD_BODY, lerp(6, 17, 0.4 * u + 0.6 * u * u));

      // Behind and to one side of it, drawing back a little as it turns.
      const back = p.calm ? 36 : lerp(34, 39, u);
      const over = p.calm ? 8 : lerp(6, 10, u);
      position.copy(centre).addScaledVector(AHEAD, -back).addScaledVector(SIDE, -12).addScaledVector(OVER, over);
      target.copy(centre).addScaledVector(AHEAD, 8).addScaledVector(SIDE, 3);
      shot.fov = 50 * fovScale;
    }

    if (t >= p.space) enter('descent');
  };

  const descent = (dt: number): void => {
    const p = plan;
    const dust = WORLDS[to].dust;
    if (hit(0)) {
      // (Done behind the curtain in space; this only makes sure of it.)
      carry();
      caption(`Coming down at ${zoneById(WORLDS[to].port).name}.`);
      if (bodyFrom && bodyFrom.visible) bodyFrom.visible = false;
    }

    if (t < p.groundAt) {
      // High in the destination's sky, no ground drawn yet: the globe below dissolves into
      // its own haze as the sky turns from space to day.
      const u = t / p.groundAt;
      ctx.sky?.setLook('space', to, smooth(u));
      centre.set(padTo.x, HIGH_Y - 60 * t, padTo.z);
      attitude.identity();
      pose();
      engines(lerp(0.6, 0.85, u), 1 - smooth(u));
      bodyTo?.set(UNDER, 38 + 42 * u * u);

      const swing = -0.25 * u;
      position.set(-9 * Math.cos(swing) + 12 * Math.sin(swing), 8.5 - 2 * u, 12 * Math.cos(swing) + 9 * Math.sin(swing)).add(centre);
      target.set(centre.x, centre.y - 11, centre.z);
      shot.fov = 55 * fovScale;
      rumble(0.3);
    } else {
      const cut = hit(p.groundAt);
      if (cut) {
        // The cut to the ground: the camera stands on it and looks up, so the disc has no edge to show.
        ctx.worlds.show(to);
        effects.clear();
        if (bodyTo) bodyTo.visible = false;
      }
      ctx.sky?.setLook('space', to, 1);
      const v = (t - p.groundAt) / (p.descent - p.groundAt);
      const before = altitude;
      // Fast out of the sky, then the burn takes the speed off.
      hover(padTo, p.fallFrom * Math.pow(Math.max(0, 1 - v), 2.4));
      pose();
      const level = 0.55 + 0.45 * smooth((v - 0.2) / 0.5);
      engines(level, 0);
      rocket.setLegs(smooth(v / 0.5));
      smoke(padTo, dust, level, cut || dt <= 0 ? -60 : (altitude - before) / dt, dt);

      if (p.calm) groundView(spotsTo.wide, padTo, 22, CONFIG.camera.fov, dt, true);
      else groundView(spotsTo.wide, padTo, altitude + HALF, lerp(CONFIG.camera.fov, 32, smooth((altitude - 15) / 110)), dt, cut);
      rumble(0.3 * smooth((v - 0.55) / 0.4));
    }

    if (t >= p.descent) enter('touchdown');
  };

  const touchdown = (dt: number): void => {
    const p = plan;
    if (hit(0)) {
      hover(padTo, 0);
      pose();
      colliders.attach({ x: padTo.x, y: 0, z: padTo.z });
      colliders.setEnabled(true);
      rocket.setLegs(1);
      groundPoint.set(padTo.x, 0, padTo.z);
      effects.burst(groundPoint, { color: WORLDS[to].dust, strength: 1 });
      ctx.audio?.play('cutoff');
      ctx.audio?.play('land', { volume: 1, rate: 0.6 });
      if (!p.calm) ctx.cameraRig?.shake(0.5);
      // Down: the world is the visitor's again (the sky, the sounds and the map follow this).
      ctx.worlds.travelling = false;
      lifted = false;
      ctx.sky?.setLook(to);
      ctx.sky?.setFocus(null);
      host.arrived(to, true);
      caption(`Touchdown. Welcome to ${inSentence(to)}.`);
    }
    engines(0.55 * (1 - smooth(t / 0.6)), 0);

    if (hit(p.openAt - 0.2)) ctx.rover.setStowed(false);
    if (hit(p.openAt)) ctx.audio?.play('hatch', { at: rocket.anchor('threshold', hatchPoint) });
    rocket.setRamp(smooth((t - p.openAt) / p.openFor));
    rocket.setDoor(smooth((t - p.openAt - 0.15) / (p.openFor * 0.8)));

    if (t < p.viewAt) {
      // The dust rolls out under the wide view.
      if (p.calm) groundView(spotsTo.wide, padTo, 22, CONFIG.camera.fov, dt, true);
      else groundView(spotsTo.wide, padTo, HALF, CONFIG.camera.fov, dt, false);
    } else {
      // The doorway: the ramp comes down and the rover is there, facing out.
      position.copy(spotsTo.boarding);
      target.set(padTo.x, 2.3, padTo.z + 4.2);
      shot.fov = CONFIG.camera.fov * fovScale;
    }

    if (t >= p.touchdown) {
      conclude(to, 'done');
      close(false);
    }
  };

  /* ----------------------------------------------------------------- api */

  const unsubscribe = [
    events.on('cine:skip', () => {
      if (mode === 'run') director.skip();
    }),
  ];

  const director: Director = {
    get active() {
      return mode !== 'idle';
    },
    get carrying() {
      return carrying;
    },

    begin(origin, destination, opts) {
      if (mode !== 'idle') return;
      from = origin;
      to = destination;
      plan = ctx.reducedMotion ? CALM : opts.brief ? BRIEF : FULL;
      mode = 'run';
      lifted = false;
      moved = false;
      landed = false;
      warm = 0;
      skyAtCut = 0;
      altitude = 0;
      kicker = to === 'mars' ? 'Outpost to Mars' : 'Mars to Outpost';

      const a = ROCKET.pads[from];
      const b = ROCKET.pads[to];
      padFrom.set(a.x, 0, a.z);
      padTo.set(b.x, 0, b.z);
      pickPadSpots(ctx, a.x, a.z, spotsFrom);
      pickPadSpots(ctx, b.x, b.z, spotsTo);
      aimY = HALF;
      // A tall screen is given a wider game view; the flight's own views widen with it.
      fovScale = THREE.MathUtils.clamp(ctx.camera.fov / CONFIG.camera.fov, 1, 1.5);

      // Fresh from the pool each flight, so each starts with its face upright.
      releaseBodies();
      if (ctx.sky) {
        bodyFrom = ctx.sky.addBody(from);
        bodyTo = ctx.sky.addBody(to);
      }

      ctx.rover.setHeld(true);
      ctx.state.cinematic = true;
      events.emit('cine:begin', { id: 'flight', skippable: true });
      enter('board');
      // The first view, in place before the rig is handed the shot.
      position.copy(spotsFrom.boarding);
      target.set(padFrom.x, 2.3, padFrom.z + 4.2);
      shot.fov = CONFIG.camera.fov * fovScale;
      shot.roll = 0;
      ctx.cameraRig?.setScripted(shot, { blend: 1.3 });

      if (opts.skip) director.skip();
    },

    skip() {
      if (mode !== 'run') return;
      mode = 'skip';
      skipClock = 0;
      caption('');
      fade(1, SKIP_FADE);
    },

    update(dt) {
      if (mode === 'idle') return;
      if (mode === 'skip') {
        // Hold the picture as it is while the curtain comes down, then finish behind it.
        skipClock += dt;
        if (skipClock >= SKIP_WAIT) {
          conclude(to, 'skipped');
          mode = 'settle';
          settleFrames = 0;
        }
        return;
      }
      if (mode === 'settle') {
        // The finished scene is drawn to the black screen first: what it must compile, it compiles there.
        if (++settleFrames >= SETTLE_FRAMES) close(true);
        return;
      }
      prev = fresh ? -1 : t;
      fresh = false;
      t += dt;
      shudder = 0;
      switch (phase) {
        case 'board':
          board(dt);
          break;
        case 'countdown':
          countdown(dt);
          break;
        case 'ascent':
          ascent(dt);
          break;
        case 'space':
          space(dt);
          break;
        case 'descent':
          descent(dt);
          break;
        case 'touchdown':
          touchdown(dt);
          break;
      }
      if (mode === 'run') applyRumble(dt);
    },

    abort() {
      if (mode === 'idle') return;
      // Where the rover is: the destination once it has been carried there, else the origin.
      conclude(ctx.worlds.current.id, 'failed');
      close(true);
    },

    dispose() {
      director.abort();
      for (const off of unsubscribe) off();
      releaseBodies();
    },
  };
  return director;
}
