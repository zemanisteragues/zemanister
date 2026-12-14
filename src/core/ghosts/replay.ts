/**
 * The replay: one translucent rover for the whole game, driven by a kept run.
 *
 * WHAT IS SEEN. Through the countdown the ghost stands on its first sample (on the visitor's
 * own mark it coincides with the rover and is hidden; it comes into sight as the two part).
 * From GO it is where the kept run was at the reading of the visitor's clock:
 * `play = clamp(play + dt, run.time, run.time + fixedDt)`, the very span the drawn rover is
 * interpolated over, with the position lerped and the attitude nlerped the short way between
 * the two samples either side. Where two samples are further apart than 45 m/s allows (the
 * rover was put somewhere: a fall into Venus's lava) it holds the first, fades out by the
 * middle and comes up at the second.
 *
 * NEVER THIN TO NOTHING BESIDE THE ROVER. Three fades are multiplied into the ghost's own
 * `userData.fade.value` (src/vehicle/mesh.ts):
 *  1. by the rover: `smoothstep(0.4, 0.8, d) × (0.33 + 0.67 × smoothstep(1.5, 5, d))`. A third
 *     of itself abreast, whole from 5 m, hidden only where it coincides with the rover (its
 *     shader draws a depth pass and then the tint: on top of the rover it would only stain it).
 *     Hiding it within a couple of metres, as was first planned, took it away exactly when a
 *     visitor was level with their best run.
 *  2. by the lens: nothing within 2.5 m of the camera, whole from 6 m. This is what keeps the
 *     view clear when the ghost drives through it.
 *  3. by distance: whole to 160 m from the camera, nothing from 200 m.
 * Under a product of 0.01 it is `visible = false`: no draw call. Shown, it is two (its depth
 * pass and its tint). On a world named in `MASKLESS` the depth pass is left out and it is one:
 * the Moon's busiest view stands three calls under its budget, and this list is where the
 * Moon goes if a lake or a gym replay breaks it (it then shows its far side through itself).
 *
 * ENDS. The run outlasts the ghost: it stands on its last pose for 0.4 s and goes out over
 * 0.3 s. The ghost outlasts the run (a finish ahead of it, a cancel): out over 0.3 s, still
 * driving. A run called off in its countdown: out over 0.3 s where it stands. `stop()` hides
 * it at once, for whoever moved the rover or changed the world.
 *
 * THE PASS. Which side of the ghost the rover is on is read only while the rover goes the
 * ghost's way, and only where it is ahead (or behind) along BOTH ways, the ghost's and its
 * own: `(rover − ghost) · ghostDirection` over 0.5 m (or under −0.5 m) and
 * `(rover − ghost) · roverVelocity` of the same sign. Within 10 m, a change of that side is
 * two soft plucked notes: rising when the visitor passes it, falling when it passes them. At
 * most one cue in 1.5 s. The side is kept through a turn, not forgotten: two races double back
 * (the lake's sprint, the gym's shuttle run), the ghost's way turns round with it, and the
 * turn is where the lead changes there. Reckoned, not heard.
 *
 * RULES. It has no body: it touches nothing. It is built when a kept ghost can first be
 * wanted, never at start for a world that is not shown (the system decides when: `build`),
 * and then drawn at scale 0.001 beside the rover for eight frames so that its program is
 * linked before its first run (the canyon's trick). It stands at the scene root and culls
 * itself (`userData.selfCulled`): the far-cull leaves it alone. Nothing is allocated in
 * `update`. REDUCED MOTION: 0.7 of its strength, every fade 0.5 s, and where it is put
 * somewhere it fades out, moves and fades in again instead of blinking between two samples.
 *
 * DEBUG: `window.__zemanister.systems.ghosts.debug.replay` is `describe()` below; `.object`
 * the ghost itself; `.poseAt(id, t)` is `poseRun`.
 */
import * as THREE from 'three';
import { CONFIG } from '../../config';
import { GHOST } from '../../contract/ghost';
import type { AudioSystem, GameContext, RoverSystem, WorldId } from '../../types';
import { STRIDE, type GhostRun } from './codec';

/**
 * Worlds on which the ghost is drawn without its depth pass (one draw call instead of two).
 * Empty as built. `'moon'` goes in if a replay at the lake or the gym takes the Moon's busiest
 * view over its 360 draw calls (scripts/ghost.mjs, check 11).
 */
export const MASKLESS: WorldId[] = [];

/** 'wait': on its first sample, through the countdown. 'on': driving. 'done': its run is over, the visitor's is not. 'out': the visitor's run has ended. */
export type ReplayPhase = 'wait' | 'on' | 'done' | 'out';

/** What `debug.replay` shows. */
export interface ReplayView {
  id: string;
  /** The result the ghost stands for. */
  value: number;
  /** The ghost's own clock, seconds into its run. */
  clock: number;
  state: ReplayPhase;
  /** It is drawn. */
  visible: boolean;
  /** What its shader is given: the product of everything below. */
  fade: number;
  /** The three fades: by the rover, by the lens, by distance. */
  near: number;
  lens: number;
  far: number;
  /** Coming and going, the dip where it is put somewhere, and the calmer strength. */
  strength: number;
  position: [number, number, number];
  /** Metres between it and the rover. */
  gap: number;
}

/** Frames it is drawn, tiny, when it is built: long enough for its program to be linked. */
const WARM_FRAMES = 8;
const WARM_SCALE = 0.001;
/** Under this much of itself it is not drawn at all. */
const UNSEEN = 0.01;
/** Two samples closer together than this give no direction of travel: the nose says which way it goes. Metres. */
const STANDING = 0.03;
/** The two notes of a pass, as degrees of the outpost's scale (13 is A4, five to the octave), and how they are played. Reckoned, not heard. */
const PASS_NOTES: readonly [number, number] = [18, 20];
const PASS_VOLUME = 0.2;
const PASS_LENGTH = 0.5;
const PASS_APART = 0.1;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
/** 0 below `from`, 1 above `to`, smooth between. */
function smooth(from: number, to: number, value: number): number {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

/**
 * Where a run stands `time` seconds in: its position and attitude, and optionally the way it
 * is going (unit: from one sample to the next, or the way its nose points where it stands
 * still or was put somewhere). Returns how much of it shows there: 1, or less inside a pair
 * of samples too far apart to have been driven (it holds the first, is nothing at the middle
 * and whole again at the second).
 */
export function poseRun(run: GhostRun, time: number, position: THREE.Vector3, quaternion: THREE.Quaternion, heading?: THREE.Vector3): number {
  const data = run.data;
  const f = Math.min(Math.max(time, 0) * run.rate, run.count - 1);
  const i = Math.min(run.count - 2, Math.floor(f));
  const t = Math.min(1, f - i);
  const a = i * STRIDE;
  const b = a + STRIDE;
  const dx = data[b] - data[a];
  const dy = data[b + 1] - data[a + 1];
  const dz = data[b + 2] - data[a + 2];
  const apart = Math.hypot(dx, dy, dz);
  if (apart > GHOST.cut / run.rate) {
    const k = t < 0.5 ? a : b;
    position.set(data[k], data[k + 1], data[k + 2]);
    quaternion.set(data[k + 3], data[k + 4], data[k + 5], data[k + 6]);
    heading?.set(0, 0, -1).applyQuaternion(quaternion);
    return Math.abs(t - 0.5) * 2;
  }
  position.set(data[a] + dx * t, data[a + 1] + dy * t, data[a + 2] + dz * t);
  const sign = data[a + 3] * data[b + 3] + data[a + 4] * data[b + 4] + data[a + 5] * data[b + 5] + data[a + 6] * data[b + 6] < 0 ? -1 : 1;
  quaternion
    .set(
      data[a + 3] + (data[b + 3] * sign - data[a + 3]) * t,
      data[a + 4] + (data[b + 4] * sign - data[a + 4]) * t,
      data[a + 5] + (data[b + 5] * sign - data[a + 5]) * t,
      data[a + 6] + (data[b + 6] * sign - data[a + 6]) * t,
    )
    .normalize();
  if (heading) {
    if (apart > STANDING) heading.set(dx / apart, dy / apart, dz / apart);
    else heading.set(0, 0, -1).applyQuaternion(quaternion);
  }
  return 1;
}

export class GhostReplay {
  private ghost: THREE.Object3D | null = null;
  /** How much of it shows, as its shader reads it. A stand-in until the ghost is built. */
  private fade: { value: number } = { value: 1 };
  private warming = 0;

  private id = '';
  private run: GhostRun | null = null;
  private world: WorldId | null = null;
  private state: ReplayPhase = 'out';
  /** The ghost's clock, seconds into its run. */
  private play = 0;
  /** Seconds it has stood on its last pose. */
  private stood = 0;
  /** Coming and going, 0 … 1. */
  private level = 0;
  /** The dip where it is put somewhere, 0 … 1. Reduced motion only: otherwise it is read straight from the samples. */
  private cross = 1;
  private placing = false;
  /** Which side of the ghost the rover is on, as last read while both went the same way: 1 ahead, -1 behind, 0 not yet known. */
  private side = 0;
  private sinceCue: number = GHOST.passGap;
  /** Passes cued since the game began. */
  passes = 0;

  /** As of the last frame, for `describe`: the three fades, the dip where it is put somewhere, metres to the rover. */
  private near = 0;
  private lens = 0;
  private far = 0;
  private dip = 1;
  private gap = 0;

  private readonly at = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly way = new THREE.Vector3(0, 0, -1);
  private readonly calm: boolean;
  private readonly fadeSeconds: number;

  constructor(private readonly ctx: GameContext) {
    this.calm = ctx.reducedMotion;
    this.fadeSeconds = this.calm ? GHOST.calmFade : GHOST.fade;
  }

  get built(): boolean {
    return this.ghost !== null;
  }

  get object(): THREE.Object3D | null {
    return this.ghost;
  }

  /** The activity whose ghost is on the course, or '' when none is. */
  get showing(): string {
    return this.run ? this.id : '';
  }

  /**
   * Make the ghost, hidden but for the eight frames it is drawn tiny beside the rover. False
   * where there is no rover to copy.
   */
  build(): boolean {
    if (this.ghost) return true;
    const rover = this.ctx.rover as RoverSystem | undefined;
    if (!rover) return false;
    const ghost = rover.makeGhost();
    // Its place is the rover's course, wherever that runs: nothing may leave it out for being far from a place.
    ghost.userData.selfCulled = true;
    this.fade = (ghost.userData.fade as { value: number } | undefined) ?? this.fade;
    this.fade.value = 1;
    ghost.scale.setScalar(WARM_SCALE);
    ghost.position.copy(rover.position);
    ghost.visible = true;
    this.warming = WARM_FRAMES;
    this.ctx.scene.add(ghost);
    this.ghost = ghost;
    return true;
  }

  /**
   * The frames after `build`: still tiny, still beside the rover. True while they last (the
   * replay waits its turn).
   */
  warm(): boolean {
    const ghost = this.ghost;
    if (!ghost || this.warming === 0) return false;
    if (--this.warming === 0) {
      ghost.visible = false;
      ghost.scale.setScalar(1);
      return false;
    }
    const rover = this.ctx.rover as RoverSystem | undefined;
    if (rover) ghost.position.copy(rover.position);
    return true;
  }

  /** A run of `id` is counting down on `world`: its ghost goes onto its first sample, in the colour of its place. */
  place(id: string, run: GhostRun, color: string, world: WorldId): void {
    const ghost = this.ghost;
    if (!ghost) return;
    this.id = id;
    this.run = run;
    this.world = world;
    this.state = 'wait';
    this.play = 0;
    this.stood = 0;
    this.level = 0;
    this.cross = 1;
    this.dip = 1;
    this.placing = false;
    this.side = 0;
    (ghost.userData.tint as ((color: string) => void) | undefined)?.(color);
    ghost.children[0].visible = !MASKLESS.includes(world);
    poseRun(run, 0, ghost.position, ghost.quaternion, this.way);
    if (this.warming === 0) ghost.visible = false;
  }

  /** GO. */
  go(): void {
    if (this.run && this.state === 'wait') {
      this.state = 'on';
      this.play = 0;
    }
  }

  /** The visitor's run is over (finished or abandoned): what is left of the ghost goes out. */
  leave(): void {
    if (!this.run) return;
    this.state = 'out';
    if (this.level <= 0) this.stop();
  }

  /** Not drawn from this instant; the replay goes on unseen (the switch, thrown in the pause menu where no frame is stepped). */
  hide(): void {
    if (this.ghost && this.warming === 0) this.ghost.visible = false;
  }

  /** Gone at once: nothing is on the course. */
  stop(): void {
    this.run = null;
    this.world = null;
    this.state = 'out';
    this.level = 0;
    if (this.ghost && this.warming === 0) this.ghost.visible = false;
  }

  /**
   * One frame. `clock` is the visitor's run clock while their run of this ghost's activity is
   * running, else null. `allowed`: the ghosts' switch is on and nothing has the picture (a
   * cinematic, a stowed rover).
   */
  update(dt: number, clock: number | null, allowed: boolean): void {
    const ghost = this.ghost;
    const run = this.run;
    const rover = this.ctx.rover as RoverSystem | undefined;
    if (!ghost || !run || !rover) return;
    const length = (run.count - 1) / run.rate;
    let want = 1;
    if (this.state === 'on') {
      // The span the drawn rover is interpolated over: the last step's clock and one step on.
      this.play = clock === null ? this.play + dt : Math.min(Math.max(this.play + dt, clock), clock + CONFIG.physics.fixedDt);
      if (this.play >= length) {
        this.play = length;
        this.state = 'done';
        this.stood = 0;
      }
    } else if (this.state === 'done') {
      this.stood += dt;
      if (this.stood >= GHOST.linger) want = 0;
    } else if (this.state === 'out') {
      // Still driving, if it had gone: a ghost called off on its mark goes out where it stands.
      if (this.play > 0) this.play = Math.min(length, this.play + dt);
      want = 0;
    }
    const by = dt / this.fadeSeconds;
    this.level = want > this.level ? Math.min(want, this.level + by) : Math.max(want, this.level - by);
    if (this.state === 'out' && this.level <= 0) {
      this.stop();
      return;
    }

    const whole = poseRun(run, this.play, this.at, this.turn, this.way);
    let dip = whole;
    if (this.calm) {
      // Put somewhere: out where it stood, then in where it is by then, half a fade each.
      if (whole < 1 && !this.placing) this.placing = true;
      const turnBy = (dt * 2) / this.fadeSeconds;
      if (this.placing) {
        this.cross = Math.max(0, this.cross - turnBy);
        if (this.cross <= 0) this.placing = false;
      } else {
        this.cross = Math.min(1, this.cross + turnBy);
      }
      dip = this.cross;
    }
    if (!this.placing) {
      ghost.position.copy(this.at);
      ghost.quaternion.copy(this.turn);
    }

    const gap = ghost.position.distanceTo(rover.position);
    const eye = ghost.position.distanceTo(this.ctx.camera.position);
    this.gap = gap;
    this.near = smooth(GHOST.same[0], GHOST.same[1], gap) * (GHOST.nearFloor + (1 - GHOST.nearFloor) * smooth(GHOST.nearFrom, GHOST.nearTo, gap));
    this.lens = smooth(GHOST.lensFrom, GHOST.lensTo, eye);
    this.far = 1 - smooth(GHOST.farFrom, GHOST.farTo, eye);
    this.dip = dip;
    const fade = this.near * this.lens * this.far * this.level * dip * (this.calm ? GHOST.calmStrength : 1);
    this.fade.value = fade;
    const shown = allowed && this.ctx.worlds.shown === this.world;
    ghost.visible = shown && fade >= UNSEEN;

    this.sinceCue += dt;
    if (this.state !== 'on' || !shown) return;
    // A side is read only while the rover goes the ghost's way, and only where the rover is ahead
    // (or behind) along BOTH ways, the ghost's and its own. On a course that doubles back the
    // ghost's way turns round with it: read along that alone, a rover that led all the way was
    // "passed" head-on after its own turn and "passed it" when the ghost turned. The side is
    // kept through a turn, not forgotten: that is where the lead changes on such a course.
    const velocity = rover.velocity;
    if (velocity.dot(this.way) <= 0) return;
    const dx = rover.position.x - ghost.position.x;
    const dy = rover.position.y - ghost.position.y;
    const dz = rover.position.z - ghost.position.z;
    const along = dx * this.way.x + dy * this.way.y + dz * this.way.z;
    const own = dx * velocity.x + dy * velocity.y + dz * velocity.z;
    const side = along > GHOST.passSlack && own > 0 ? 1 : along < -GHOST.passSlack && own < 0 ? -1 : this.side;
    if (side === this.side) return;
    const crossed = this.side !== 0;
    this.side = side;
    if (!crossed || gap > GHOST.passRange || this.sinceCue < GHOST.passGap) return;
    this.sinceCue = 0;
    this.passes++;
    const audio = this.ctx.audio as AudioSystem | undefined;
    if (!audio) return;
    // Up as the visitor goes by it, down as it goes by them.
    const first = side > 0 ? PASS_NOTES[0] : PASS_NOTES[1];
    const second = side > 0 ? PASS_NOTES[1] : PASS_NOTES[0];
    audio.tone(first, { voice: 'pluck', volume: PASS_VOLUME, duration: PASS_LENGTH });
    audio.tone(second, { voice: 'pluck', volume: PASS_VOLUME, duration: PASS_LENGTH, delay: PASS_APART });
  }

  /** What is on the course right now, or null. */
  describe(): ReplayView | null {
    const ghost = this.ghost;
    const run = this.run;
    if (!ghost || !run) return null;
    return {
      id: this.id,
      value: run.value,
      clock: this.play,
      state: this.state,
      visible: ghost.visible && this.warming === 0,
      fade: this.fade.value,
      near: this.near,
      lens: this.lens,
      far: this.far,
      strength: this.level * this.dip * (this.calm ? GHOST.calmStrength : 1),
      position: [ghost.position.x, ghost.position.y, ghost.position.z],
      gap: this.gap,
    };
  }

  dispose(): void {
    this.stop();
    const ghost = this.ghost;
    this.ghost = null;
    this.warming = 0;
    if (ghost) (ghost.userData.dispose as (() => void) | undefined)?.();
  }
}
