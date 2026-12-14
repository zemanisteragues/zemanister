/**
 * What stands on the five-a-side pitch, and how the ball behaves there. football.ts is the
 * game played with it; ../pitch.ts says where the pitch lies.
 *
 * THE FRAME. The pitch runs north-south on the level sand east of the port. `u` is metres
 * east of its middle and `v` metres south, so the north goal stands on v = -18, the south
 * goal on v = +18, and a rover heading 0 attacks the north goal.
 *
 * NOTHING HERE STOPS THE ROVER but the two goal frames. The four defenders, the gate poles,
 * the corner flags and the keepers' boards stand on spring bases: the rover pushes them flat
 * and they swing back up behind it. The ball is another matter: a standing defender and a
 * keeper's board turn it back. That is worked out here by hand each step (a circle and a
 * box), not with colliders: a board sliding along its line as a kinematic body would shove a
 * rover that stands in the goal mouth into a post, and nothing could stop it.
 *
 * THE BALL is the stadium's football, a little smaller, on sand: it loses its pace quickly
 * and does not wander off by itself over the facets of the ground. Three things let a rover
 * play it, all through the controls there already are:
 *   close control   while the ball is just ahead of the nose it is drawn towards the middle
 *                   of the nose and reined in when it runs away. Gently: the pull is capped,
 *                   so the ball follows a turn driven with care and is lost in one thrown
 *                   at speed.
 *   the drive       boost switched on with the ball at the nose strikes it low and hard, the
 *                   way the nose points.
 *   the chip        a hop with the ball at the nose lifts it forward, over a defender.
 * The rest is the physics: driving into a loose ball collects it.
 *
 * COST. Two merged meshes for all that stands still (the frames; the tape, the nets and the
 * feet), one instanced batch each for the defenders, the poles and the two boards, the ball,
 * two goal lamps and a lit strip per gate: about a dozen draw calls, all drawn with the kit's
 * paint and glow, which the island has compiled long before this place is built.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { WORLDS } from '../../../config';
import type { DynamicHandle, GameContext, RoverSystem, System } from '../../../types';
import { glow } from '../../../world/materials';
import { Sculpt, lit, paintMaterial, painted } from '../../../world/props';
import { footballGeometry } from '../../../world/zones/stadium/ball';
import { PITCH } from '../pitch';
import { BLUE, RED, WHITE, WOOD_PALE, YELLOW } from './things';

const WORLD = 'earth';
const X = PITCH.x;
const Z = PITCH.z;
const L = PITCH.halfLength;
const W = PITCH.halfWidth;
/** The two ends, as the sign of `v` there: the north goal, then the south. */
const ENDS = [-1, 1] as const;

export const BALL_RADIUS = 0.75;
/** A goal: clear half-width and height of its mouth, depth of the net at the bar and on the ground, thickness of the frame. */
export const GOAL = { half: 3.5, height: 2.6, depthTop: 0.9, depth: 2, post: 0.24 } as const;
/** The keeper's area: half a circle of this radius round the middle of each goal line. */
export const AREA = 5.5;
/**
 * The two spots a ball is put down on: this far north and south of the middle, a little east
 * of the centre line, where a straight first touch goes through the first gate.
 */
export const SPOT = { u: 2, v: 11.5 } as const;
/**
 * The defenders: where each stands, and the side its gate is on (1 east, -1 west, 0 none).
 * Three down the middle, to be passed on alternate sides, and a fourth in the east channel:
 * without it one long ball from a spot ran through both east gates and on into the goal.
 */
export const DEFENDERS = [
  { u: 0, v: 6.5, gate: 1 },
  { u: 0, v: 0, gate: -1 },
  { u: 0, v: -6.5, gate: 1 },
  { u: 3.2, v: 0, gate: 0 },
] as const;
/** From a defender to the pole that marks the far side of its gate. */
export const GATE_WIDTH = 5;
/** A defender: the radius and height the ball finds, and the share of its pace the ball keeps off one. */
const DEFENDER = { radius: 0.4, top: 2, foot: 0.1, bounce: 0.5 } as const;
/**
 * A keeper's board: half its width, its height, half its thickness, how far in front of the
 * goal line it slides, how far either side of the middle, and the seconds there and back
 * (2.8 m/s: a shot from the edge of the area arrives in half a second, in which the board
 * moves more than its own half-width).
 *
 * What that leaves of the mouth: the ball is 1.5 m across, so its middle has 5.5 m between
 * the posts, and the board stops it over 3.5 m of that. In the middle the board leaves a
 * metre either side; at the end of its line, 3.4 m on the far side. A shot at nothing in
 * particular goes in a little under half the time; one sent to the side the board is leaving
 * goes in.
 */
const KEEPER = { half: 1, top: 1.9, thick: 0.12, out: 0.9, reach: 2.4, period: 3.4, bounce: 0.45 } as const;

/**
 * How a thing on a spring base swings: stiffness and damping of the spring, 1/s² and 1/s (a
 * little over one swing a second, gone after three or four), and the damping where motion is
 * to stay calm (it comes back up without swinging to and fro).
 */
const SPRING = { stiffness: 70, damping: 3, calm: 13 } as const;
/** Under the rover: how firmly it is pushed over, how far (radians), and the furthest anything ever leans. */
const PRESS = { stiffness: 170, damping: 24, flat: 1.4, most: 1.48 } as const;
/** Leaning further than this a thing is down, and the ball passes over it. Radians. */
const DOWN = 0.6;

const CONTROL = {
  /** The ball is under control within this gap ahead of the nose, and this far beyond the nose's corners. Metres. */
  reach: 0.9,
  side: 0.3,
  /** The pull towards the middle of the nose per metre off it, 1/s², and against its drift across the nose, 1/s. */
  centre: 20,
  steady: 6,
  /**
   * The most the pull may be, m/s²: what a turn may ask of the ball before it slips off the
   * nose. A turn asks for speed times turning rate, so at 5 m/s the ball follows the tightest
   * circle the rover drives (3 m) and at 7 m/s one of 6 m.
   */
  most: 8,
  /** How firmly a ball running away from the nose is reined in, 1/s, and the most of that, m/s². */
  rein: 2.5,
  reinMost: 6,
  /** A ball faster than this against the nose is not caught: it bounces off. m/s. */
  catch: 6,
} as const;
/** The two strikes: the pace added to the rover's own, and the upward speed, m/s. */
const DRIVE = { pace: 10.5, lift: 1.5 } as const;
/** (Up 8 m/s under this island's gravity is 2.1 m: over a defender from three to eight metres short of it.) */
const CHIP = { pace: 5.5, lift: 8 } as const;
const KICK = {
  /** The ball is at the nose, to be struck, within this gap and this far beyond the nose's corners. */
  feet: 0.7,
  side: 0.3,
  /** Seconds after a strike in which the ball is neither struck again nor drawn back. */
  wait: 0.45,
  /** Share of a strike's direction that comes from where on the nose the ball lay. */
  aim: 0.15,
} as const;
/** The rover and the ball touch within this gap. (The rover is read a frame late, so a true touch reads as a few centimetres.) */
const TOUCH = 0.2;
/**
 * A ball pushed into a defender would rattle between the nose and the defender until the
 * rover ran the defender down. Within this gap of the nose the defender takes it instead: off
 * to the side of the nose it already lies on, at this pace or more, m/s.
 */
const TACKLE = { reach: 0.45, pace: 3 } as const;
/**
 * What sand takes off a rolling ball, m/s². More than the steepest facet of the level ground
 * gives it (4 % of 15 m/s²), so a ball at rest stays where it is.
 */
const SAND_ROLL = 1.6;
/** Fastest the ball may travel, and climb, m/s: squeezed between the rover and a goal post it would leave like a pip. */
const MAX_SPEED = 26;
const MAX_RISE = 10;
/** Slower than this for this long, and the ball is put to sleep: a sphere never quite stops by itself. */
const REST = { speed: 0.15, seconds: 1 } as const;

const STEEL = '#3a3632';
const FRAME = '#c9ccd4';
const STRAND = '#e6e9f4';
const AMBER = '#ffb347';
const GREEN = '#63e08a';

/** The ball, in the pitch's frame, as of the last step. */
export interface PitchBall {
  /** Its centre: metres east and south of the middle, and above the ground under it. */
  u: number;
  v: number;
  height: number;
  /** Its velocity, m/s: east, south and up. */
  vu: number;
  vv: number;
  vy: number;
  speed: number;
  /** In a net: -1 the north goal's, 1 the south goal's, 0 neither. */
  net: -1 | 0 | 1;
  /** In the sea. */
  wet: boolean;
}

/** What happened in the last step. */
export interface StepReport {
  /** The rover struck the ball: 1 a chip, 2 a drive, 0 neither. */
  kick: 0 | 1 | 2;
  /** The rover and the ball touch. */
  touch: boolean;
  /** A defender turned the ball back: which one, or -1. */
  blocked: number;
  /** A keeper's board turned it back: -1 the north one, 1 the south one, 0 neither. */
  saved: -1 | 0 | 1;
  /** The rover flattened a defender that was standing: which one, or -1. */
  flattened: number;
}

export interface FootballPitch extends System {
  readonly ball: Readonly<PitchBall>;
  readonly report: Readonly<StepReport>;
  /** Put the ball down at rest at a point of the pitch's frame. */
  place(u: number, v: number): void;
  /** Show a gate as made (green) or as still to make (amber). */
  gate(index: number, made: boolean): void;
  /** Which goal is being attacked: its lamps are lit, the other's are dim. 0: both lit. */
  attack(end: -1 | 0 | 1): void;
  /** Flash the goals: one was scored in. */
  celebrate(): void;
  /** Stand everything up and send the keepers back to the middle: every run starts from the same picture. */
  restore(): void;
}

/** Things on spring bases, drawn as one instanced batch. Two numbers each for what leans: east, then south. */
interface Springs {
  readonly mesh: THREE.InstancedMesh;
  readonly count: number;
  /** Where each stands in the scene, and the height of its foot. */
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  /** How far its top has swung, radians, and how fast it is swinging. */
  readonly lean: Float32Array;
  readonly rate: Float32Array;
  /** The rover is on it in this step, and was in the last; and the way it is pushed over. */
  readonly pressed: Uint8Array;
  readonly was: Uint8Array;
  readonly push: Float32Array;
  /** Something moved since it was drawn; something is still moving. */
  dirty: boolean;
  busy: boolean;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** A defender: a slab with shoulders and a head, in a bib, on a spring. Its foot stays on the sand. */
function defenderShape(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.cyl(0.06, 0.06, 0.34, 6, STEEL, { p: [0, 0.17, 0] });
  s.cyl(0.13, 0.13, 0.05, 8, STEEL, { p: [0, 0.1, 0] });
  s.cyl(0.13, 0.13, 0.05, 8, STEEL, { p: [0, 0.22, 0] });
  s.box(0.62, 0.95, 0.2, RED, { p: [0, 0.815, 0] });
  s.box(0.64, 0.14, 0.22, WHITE, { p: [0, 1, 0] });
  s.box(0.78, 0.3, 0.22, RED, { p: [0, 1.44, 0] });
  s.box(0.2, 0.12, 0.16, WOOD_PALE, { p: [0, 1.65, 0] });
  s.ball(0.19, 8, 5, WOOD_PALE, { p: [0, 1.86, 0] });
  return s.build();
}

/** A pole with a pennant: the far side of a gate, and the four corners. */
function poleShape(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.cyl(0.035, 0.035, 1.7, 6, WHITE, { p: [0, 0.85, 0] });
  s.cyl(0.046, 0.046, 0.22, 6, RED, { p: [0, 0.75, 0] });
  s.cyl(0.046, 0.046, 0.22, 6, RED, { p: [0, 1.25, 0] });
  s.box(0.44, 0.28, 0.02, YELLOW, { p: [0.24, 1.52, 0] });
  return s.build();
}

/** A keeper: a board with two gloves on a sled. */
function keeperShape(): THREE.BufferGeometry {
  const s = new Sculpt();
  const half = KEEPER.half;
  s.box(2 * half - 0.2, 0.08, 0.34, STEEL, { p: [0, 0.04, 0] });
  for (const side of [-1, 1]) s.box(0.1, 0.34, 0.1, STEEL, { p: [side * (half - 0.3), 0.25, 0] });
  s.box(2 * half, 1.5, 0.1, YELLOW, { p: [0, 1.15, 0] });
  s.box(2 * half, 0.16, 0.12, STEEL, { p: [0, 1, 0] });
  s.box(0.46, 0.4, 0.12, BLUE, { p: [0, 1.42, 0] });
  for (const side of [-1, 1]) s.box(0.36, 0.36, 0.14, WHITE, { p: [side * (half - 0.24), 1.68, 0] });
  return s.build();
}

/**
 * Build the pitch. In pieces, with a breath between them: it is built while the visitor drives.
 * `breath` is the site's (`host.breath`).
 */
export async function createFootballPitch(ctx: GameContext, breath: () => Promise<void>): Promise<FootballPitch> {
  const R = ctx.rapier;
  const calm = ctx.reducedMotion;
  const rich = ctx.quality.settings.detail >= 0.6;
  const ground = (x: number, z: number): number => ctx.terrain.heightAt(x, z);
  const root = new THREE.Group();
  root.name = 'earth-football-pitch';
  ctx.scene.add(root);
  const colliders: RAPIER.Collider[] = [];
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(item: T): T => {
    owned.push(item);
    return item;
  };

  /* ------------------------------------------------------------ the goals */

  /** What throws a shadow: the two frames. */
  const frames = new Sculpt();
  /** Tape on the sand, the nets and the feet of whatever stands on a spring: nothing with a shadow worth drawing. */
  const flat = new Sculpt();
  const lampShapes = [new Sculpt(), new Sculpt()];
  /** The height each goal stands at. */
  const goalFoot = [0, 0];
  const lean = new THREE.Quaternion();
  const ACROSS = new THREE.Vector3(1, 0, 0);
  /** A box collider in the scene; `tip` leans it about the east-west axis, `net` takes the bounce out of whatever hits it. */
  const solid = (x: number, y: number, z: number, hx: number, hy: number, hz: number, o: { restitution?: number; net?: boolean; tip?: number } = {}): void => {
    const desc = R.ColliderDesc.cuboid(hx, hy, hz);
    if (o.net) desc.setRestitutionCombineRule(R.CoefficientCombineRule.Min);
    lean.setFromAxisAngle(ACROSS, o.tip ?? 0);
    colliders.push(
      ctx.physics.addStatic(desc, {
        position: { x, y, z },
        rotation: { x: lean.x, y: lean.y, z: lean.z, w: lean.w },
        friction: 0.8,
        restitution: o.net ? 0 : o.restitution,
      }),
    );
  };

  ENDS.forEach((end, e) => {
    const { half, height: H, depthTop: top, depth: D, post } = GOAL;
    /** Scene z of a point `depth` metres behind this goal's line. */
    const zAt = (depth: number): number => Z + end * (L + depth);
    const px = half + post / 2;
    // Set a hand's breadth into the sand: the ground's facets differ by a few centimetres from post to post.
    const foot = Math.min(ground(X - px, zAt(0)), ground(X + px, zAt(0)), ground(X, zAt(D))) - 0.04;
    goalFoot[e] = foot;
    const lamp = lampShapes[e];
    const face = zAt(0) - end * (post / 2 + 0.015);
    for (const side of [-1, 1]) {
      const x = X + side * half;
      frames.box(post, H + post, post, WHITE, { p: [X + side * px, foot + (H + post) / 2, zAt(0)] });
      frames.beam([x, foot + H + 0.06, zAt(0)], [x, foot + H + 0.06, zAt(top)], 0.09, 0.09, FRAME);
      frames.beam([x, foot + H + 0.06, zAt(top)], [x, foot + 0.06, zAt(D)], 0.09, 0.09, FRAME);
      flat.beam([x, foot + 0.07, zAt(0.2)], [x, foot + 0.07, zAt(D)], 0.09, 0.09, FRAME);
      lamp.box(0.07, H - 0.4, 0.03, '#ffffff', { p: [X + side * px, foot + 0.3 + (H - 0.4) / 2, face] });
    }
    frames.box(2 * px + post, post, post, WHITE, { p: [X, foot + H + post / 2, zAt(0)] });
    frames.box(2 * half + 0.09, 0.09, 0.09, FRAME, { p: [X, foot + H + 0.06, zAt(top)] });
    flat.box(2 * half + 0.09, 0.09, 0.09, FRAME, { p: [X, foot + 0.07, zAt(D)] });
    lamp.box(2 * half - 0.2, 0.07, 0.03, '#ffffff', { p: [X, foot + H + post / 2, face] });

    // The net: strands down the back, over the roof and along both sides.
    const mesh = rich ? 0.75 : 1.2;
    const thread = 0.035;
    const nx = Math.max(2, Math.round((2 * half) / mesh));
    const ny = Math.max(2, Math.round(H / mesh));
    /** Depth of the back of the net at height y. */
    const backAt = (y: number): number => top + (D - top) * (1 - y / H);
    for (let i = 1; i < nx; i++) {
      const x = X - half + (i * 2 * half) / nx;
      flat.beam([x, foot + H, zAt(top)], [x, foot, zAt(D)], thread, thread, STRAND);
      flat.beam([x, foot + H + 0.02, zAt(0)], [x, foot + H + 0.02, zAt(top)], thread, thread, STRAND);
    }
    for (let j = 1; j < ny; j++) {
      const y = (j * H) / ny;
      flat.beam([X - half, foot + y, zAt(backAt(y))], [X + half, foot + y, zAt(backAt(y))], thread, thread, STRAND);
      for (const side of [-1, 1]) flat.beam([X + side * half, foot + y, zAt(0.1)], [X + side * half, foot + y, zAt(backAt(y))], thread, thread, STRAND);
    }

    // The frame is solid, for the rover as for the ball; the net keeps a ball that goes in.
    for (const side of [-1, 1]) solid(X + side * px, foot + (H + post) / 2, zAt(0), post / 2, (H + post) / 2, post / 2, { restitution: 0.5 });
    solid(X, foot + H + post / 2, zAt(0), px + post / 2, post / 2, post / 2, { restitution: 0.5 });
    solid(X, foot + H + 0.06, zAt(top / 2), half + 0.06, 0.05, top / 2, { net: true });
    // The back slopes: its top stands nearer the line than its foot.
    solid(X, foot + H / 2, zAt((top + D) / 2), half + 0.06, Math.hypot(H, D - top) / 2, 0.05, { net: true, tip: -end * Math.atan((D - top) / H) });
    const sideDepth = (top + D) / 2 - 0.2;
    for (const side of [-1, 1]) solid(X + side * (half + 0.03), foot + H / 2, zAt(0.2 + sideDepth / 2), 0.05, H / 2, sideDepth / 2, { net: true });
  });
  await breath();

  /* ------------------------------------------------------------ the lines */

  /**
   * A strip lying on the sand between two points of the pitch's frame, following the ground
   * in steps of about a metre: the sand is level, but its facets are not all at one height.
   */
  const lay = (s: Sculpt, u0: number, v0: number, u1: number, v1: number, width: number, color: string, lift: number): void => {
    const length = Math.hypot(u1 - u0, v1 - v0);
    if (length < 1e-4) return;
    const steps = Math.max(1, Math.ceil(length / 1.2));
    // To the right of the way the strip runs, seen from above: the corners then go round anticlockwise and it faces up.
    const sideX = (-(v1 - v0) / length) * (width / 2);
    const sideZ = ((u1 - u0) / length) * (width / 2);
    const corner = (t: number, side: number): [number, number, number] => {
      const x = X + u0 + (u1 - u0) * t + sideX * side;
      const z = Z + v0 + (v1 - v0) * t + sideZ * side;
      return [x, ground(x, z) + lift, z];
    };
    for (let i = 0; i < steps; i++) {
      const from = i / steps;
      const to = (i + 1) / steps;
      s.quad(corner(from, 1), corner(to, 1), corner(to, -1), corner(from, -1), color);
    }
  };
  const TAPE = 0.04;
  const line = (u0: number, v0: number, u1: number, v1: number, width = 0.16, color: string = BLUE): void => lay(flat, u0, v0, u1, v1, width, color, TAPE);

  for (const side of [-1, 1]) {
    line(side * W, -L, side * W, L);
    line(-W, side * L, W, side * L);
  }
  line(-W, 0, W, 0);
  for (const end of ENDS) {
    // The keeper's area, the spot in front of it, and the rail the board slides on.
    const arc = 14;
    for (let i = 0; i < arc; i++) {
      const a = (i / arc) * Math.PI;
      const b = ((i + 1) / arc) * Math.PI;
      line(Math.cos(a) * AREA, end * (L - Math.sin(a) * AREA), Math.cos(b) * AREA, end * (L - Math.sin(b) * AREA));
    }
    line(SPOT.u - 0.22, end * SPOT.v, SPOT.u + 0.22, end * SPOT.v, 0.44);
    line(-GOAL.half + 0.2, end * (L - KEEPER.out), GOAL.half - 0.2, end * (L - KEEPER.out), 0.14, STEEL);
  }
  await breath();

  /* ------------------------------------------------- what stands on springs */

  const _matrix = new THREE.Matrix4();
  const _position = new THREE.Vector3();
  const _tilt = new THREE.Quaternion();
  const _axis = new THREE.Vector3();
  const _one = new THREE.Vector3(1, 1, 1);

  const draw = (set: Springs): void => {
    for (let i = 0; i < set.count; i++) {
      const east = set.lean[i * 2];
      const south = set.lean[i * 2 + 1];
      const angle = Math.hypot(east, south);
      // The top goes the way of the lean: a turn about the level axis square to it.
      if (angle > 1e-4) _tilt.setFromAxisAngle(_axis.set(south / angle, 0, -east / angle), angle);
      else _tilt.identity();
      set.mesh.setMatrixAt(i, _matrix.compose(_position.set(set.x[i], set.y[i], set.z[i]), _tilt, _one));
    }
    set.mesh.instanceMatrix.needsUpdate = true;
    set.dirty = false;
  };

  const stand = (shape: THREE.BufferGeometry, spots: readonly (readonly [number, number])[], foot: number, cast: boolean, name: string): Springs => {
    const count = spots.length;
    const mesh = new THREE.InstancedMesh(shape, paintMaterial(), count);
    mesh.name = name;
    mesh.castShadow = cast;
    mesh.receiveShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // They lean, and the boards slide: one sphere round the whole pitch, set by hand.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(X, 1, Z), 32);
    root.add(mesh);
    const set: Springs = {
      mesh,
      count,
      x: new Float32Array(count),
      y: new Float32Array(count),
      z: new Float32Array(count),
      lean: new Float32Array(count * 2),
      rate: new Float32Array(count * 2),
      pressed: new Uint8Array(count),
      was: new Uint8Array(count),
      push: new Float32Array(count * 2),
      dirty: false,
      busy: false,
    };
    spots.forEach(([u, v], i) => {
      set.x[i] = X + u;
      set.z[i] = Z + v;
      set.y[i] = ground(X + u, Z + v) + foot;
    });
    draw(set);
    return set;
  };

  /** How far thing `i` leans, radians. */
  const leanOf = (set: Springs, i: number): number => Math.hypot(set.lean[i * 2], set.lean[i * 2 + 1]);

  /** Set thing `i` swinging the way (east, south), at `strength` radians a second or more. */
  const knock = (set: Springs, i: number, east: number, south: number, strength: number): void => {
    const along = set.rate[i * 2] * east + set.rate[i * 2 + 1] * south;
    if (along >= strength) return;
    set.rate[i * 2] += east * (strength - along);
    set.rate[i * 2 + 1] += south * (strength - along);
  };

  /** The rover is on thing `i` in this step: it goes over the way (east, south). */
  const press = (set: Springs, i: number, east: number, south: number): void => {
    set.pressed[i] = 1;
    set.push[i * 2] = east;
    set.push[i * 2 + 1] = south;
  };

  const swing = (set: Springs, dt: number): void => {
    const damping = calm ? SPRING.calm : SPRING.damping;
    let busy = false;
    for (let i = 0; i < set.count; i++) {
      const held = set.pressed[i] === 1;
      for (let k = i * 2; k < i * 2 + 2; k++) {
        const pull = held ? (set.push[k] * PRESS.flat - set.lean[k]) * PRESS.stiffness - set.rate[k] * PRESS.damping : -set.lean[k] * SPRING.stiffness - set.rate[k] * damping;
        set.rate[k] += pull * dt;
        set.lean[k] += set.rate[k] * dt;
      }
      const angle = leanOf(set, i);
      if (angle > PRESS.most) {
        // Against its stop: no further, and most of the swing is gone.
        const k = PRESS.most / angle;
        set.lean[i * 2] *= k;
        set.lean[i * 2 + 1] *= k;
        set.rate[i * 2] *= 0.4;
        set.rate[i * 2 + 1] *= 0.4;
      }
      if (!held && angle < 0.002 && Math.abs(set.rate[i * 2]) + Math.abs(set.rate[i * 2 + 1]) < 0.02) {
        set.lean[i * 2] = set.lean[i * 2 + 1] = set.rate[i * 2] = set.rate[i * 2 + 1] = 0;
      } else {
        busy = true;
      }
      set.was[i] = set.pressed[i];
      set.pressed[i] = 0;
    }
    // Once more after the last of them has come to rest: upright is drawn too.
    if (busy || set.busy) set.dirty = true;
    set.busy = busy;
  };

  const upright = (set: Springs): void => {
    set.lean.fill(0);
    set.rate.fill(0);
    set.pressed.fill(0);
    set.was.fill(0);
    set.busy = false;
    set.dirty = true;
  };

  const defenderSpots = DEFENDERS.map((spot) => [spot.u, spot.v] as const);
  // The poles: the far side of each gate, then the four corners.
  const poleSpots: (readonly [number, number])[] = [];
  for (const spot of DEFENDERS) if (spot.gate !== 0) poleSpots.push([spot.u + spot.gate * GATE_WIDTH, spot.v]);
  for (const end of ENDS) for (const side of [-1, 1]) poleSpots.push([side * W, end * L]);
  const keeperSpots = ENDS.map((end) => [0, end * (L - KEEPER.out)] as const);
  // Their feet stay where they are: discs on the sand.
  for (const [u, v] of defenderSpots) flat.cyl(0.3, 0.36, DEFENDER.foot, 8, STEEL, { p: [X + u, ground(X + u, Z + v) + DEFENDER.foot / 2, Z + v] });
  for (const [u, v] of poleSpots) flat.cyl(0.12, 0.16, 0.06, 6, STEEL, { p: [X + u, ground(X + u, Z + v) + 0.03, Z + v] });

  const defenders = stand(own(defenderShape()), defenderSpots, DEFENDER.foot, true, 'football-defenders');
  const poles = stand(own(poleShape()), poleSpots, 0.06, false, 'football-poles');
  const keepers = stand(own(keeperShape()), keeperSpots, 0.02, true, 'football-keepers');
  await breath();

  /* ----------------------------------------------- meshes, lamps and gates */

  const frameMesh = painted(own(frames.build()));
  frameMesh.name = 'football-goals';
  // Lying on the sand: pulled a little towards the camera, so the tape never fights the ground under it.
  const flatPaint = own(paintMaterial().clone());
  flatPaint.polygonOffset = true;
  flatPaint.polygonOffsetFactor = -1;
  flatPaint.polygonOffsetUnits = -1;
  const flatMesh = new THREE.Mesh(own(flat.build()), flatPaint);
  flatMesh.name = 'football-lines';
  flatMesh.receiveShadow = true;
  root.add(frameMesh, flatMesh);

  // A lamp strip round each goal mouth: lit on the goal under attack, flashing when one goes in.
  const tint = WORLDS.earth.zones[0].color;
  const lampOn = new THREE.Color(tint).multiplyScalar(1.5);
  const lampOff = new THREE.Color('#2b3038');
  const lampGoal = new THREE.Color('#ffffff');
  const lamps = ENDS.map((_end, e) => {
    const material = own(glow(tint, 1).clone());
    material.color.copy(lampOn);
    const mesh = new THREE.Mesh(own(lampShapes[e].build()), material);
    mesh.name = 'football-goal-lamps';
    root.add(mesh);
    return material;
  });
  let attacked: -1 | 0 | 1 = 0;
  let flash = 0;
  let lampsStale = false;

  // A strip of light across each gate, from the defender to its pole: amber to make, green once made.
  const gateOpen: THREE.Mesh[] = [];
  const gateMade: THREE.Mesh[] = [];
  for (const spot of DEFENDERS) {
    if (spot.gate === 0) continue;
    const strip = new Sculpt();
    lay(strip, spot.u + spot.gate * (DEFENDER.radius + 0.25), spot.v, spot.u + spot.gate * (GATE_WIDTH - 0.15), spot.v, 0.34, '#ffffff', 0.06);
    const shape = own(strip.build());
    const open = lit(shape, AMBER, 1.5);
    const made = lit(shape, GREEN, 1.7);
    open.name = made.name = 'football-gate';
    made.visible = false;
    root.add(open, made);
    gateOpen.push(open);
    gateMade.push(made);
  }
  await breath();

  /* -------------------------------------------------------------- the ball */

  const ballShape = own(footballGeometry(BALL_RADIUS));
  const ballMesh = new THREE.Mesh(ballShape, paintMaterial());
  ballMesh.name = 'football-ball';
  ballMesh.castShadow = true;
  ballMesh.receiveShadow = true;
  ballMesh.position.set(X + SPOT.u, ground(X + SPOT.u, Z + SPOT.v) + BALL_RADIUS + 0.02, Z + SPOT.v);
  ctx.scene.add(ballMesh);
  const handle: DynamicHandle = ctx.physics.addDynamic(ballMesh, R.ColliderDesc.ball(BALL_RADIUS), {
    mass: 3,
    friction: 0.6,
    restitution: 0.45,
    // Sand: it loses a third of its pace in a second on top of what rolling costs it.
    linearDamping: 0.45,
    angularDamping: 1.5,
    ccd: true,
    impact: 'ball',
  });
  const body = handle.body;

  const ball: PitchBall = { u: SPOT.u, v: SPOT.v, height: BALL_RADIUS, vu: 0, vv: 0, vy: 0, speed: 0, net: 0, wet: false };
  const report: StepReport = { kick: 0, touch: false, blocked: -1, saved: 0, flattened: -1 };
  /** Scratch for what the body is asked and told: nothing is made while the game runs. */
  const at = { x: 0, y: 0, z: 0 };
  const going = { x: 0, y: 0, z: 0 };
  const vec = { x: 0, y: 0, z: 0 };
  const impactAt = new THREE.Vector3();

  /** Seconds the keepers have been sliding; where they are along their lines, and how fast. */
  let clock = 0;
  let keeperU = 0;
  let keeperRate = 0;
  /** The rover hopped, or switched its boost on, since the last step. */
  let hopped = false;
  let boosted = false;
  let kickWait = 0;
  let rest = 0;
  let lastHeading = 0;
  /** How fast the rover is turning, rad/s, smoothed. */
  let yawRate = 0;

  const offs = [
    ctx.events.on('rover:hop', () => {
      if (ctx.worlds.current.id === WORLD) hopped = true;
    }),
    ctx.events.on('rover:boost', ({ active }) => {
      if (active && ctx.worlds.current.id === WORLD) boosted = true;
    }),
  ];

  const place = (u: number, v: number): void => {
    vec.x = X + u;
    vec.z = Z + v;
    vec.y = ground(vec.x, vec.z) + BALL_RADIUS + 0.02;
    body.setTranslation(vec, false);
    // The mesh only follows the body at the next frame; whoever looks before then must see it here.
    ballMesh.position.set(vec.x, vec.y, vec.z);
    vec.x = vec.y = vec.z = 0;
    body.setLinvel(vec, false);
    body.setAngvel(vec, false);
    body.sleep();
    handle.snap();
    ball.u = u;
    ball.v = v;
    ball.height = BALL_RADIUS + 0.02;
    ball.vu = ball.vv = ball.vy = ball.speed = 0;
    ball.net = 0;
    ball.wet = false;
    rest = 0;
    kickWait = 0;
  };

  const system: FootballPitch = {
    ball,
    report,
    place,

    gate(index, made) {
      if (index < 0 || index >= gateOpen.length) return;
      gateOpen[index].visible = !made;
      gateMade[index].visible = made;
    },

    attack(end) {
      attacked = end;
      lampsStale = true;
    },

    celebrate() {
      flash = 1;
    },

    restore() {
      upright(defenders);
      upright(poles);
      upright(keepers);
      clock = 0;
    },

    fixedUpdate(dt) {
      clock += dt;
      report.kick = 0;
      report.touch = false;
      report.blocked = -1;
      report.saved = 0;
      report.flattened = -1;
      if (kickWait > 0) kickWait -= dt;
      const chip = hopped;
      const drive = boosted;
      hopped = boosted = false;

      // The keepers: from the middle to one side, to the other and back, both alike.
      const phase = (clock / KEEPER.period + 0.25) % 1;
      keeperU = KEEPER.reach * (4 * Math.abs(phase - 0.5) - 1);
      keeperRate = ((phase < 0.5 ? -4 : 4) * KEEPER.reach) / KEEPER.period;
      keepers.x[0] = keepers.x[1] = X + keeperU;
      keepers.dirty = true;

      body.translation(at);
      body.linvel(going);
      let bx = at.x;
      const by = at.y;
      let bz = at.z;
      let vx = going.x;
      let vy = going.y;
      let vz = going.z;
      /** The ball was moved, or its velocity changed, by hand in this step. */
      let moved = false;
      let turned = false;
      const asleep = body.isSleeping();
      const floor = ground(bx, bz);
      const low = by - floor < BALL_RADIUS + 0.12;

      const rover = ctx.rover as RoverSystem | undefined;
      const driving = rover !== undefined && !rover.stowed;
      // The rover's own axes on the ground: forward and to its right.
      let fx = 0;
      let fz = -1;
      let rx = 1;
      let rz = 0;
      /** The gap between the nose's footprint and the ball, and how far right of the rover's middle line the ball lies. */
      let gap = 99;
      let offside = 0;
      if (rover && driving) {
        const heading = rover.heading;
        fx = -Math.sin(heading);
        fz = -Math.cos(heading);
        rx = -fz;
        rz = fx;
        const swung = heading - lastHeading;
        lastHeading = heading;
        yawRate += (clamp(Math.atan2(Math.sin(swung), Math.cos(swung)) / dt, -2.5, 2.5) - yawRate) * 0.3;
        const dx = bx - rover.position.x;
        const dz = bz - rover.position.z;
        const ahead = dx * fx + dz * fz;
        const across = dx * rx + dz * rz;
        offside = across;
        const { halfWidth, halfLength } = rover.footprint;
        gap = Math.hypot(Math.max(0, Math.abs(across) - halfWidth), Math.max(0, Math.abs(ahead) - halfLength)) - BALL_RADIUS;
        const level = Math.abs(by - rover.position.y) < 1.1;
        report.touch = level && gap < TOUCH;

        if ((chip || drive) && kickWait <= 0 && level && ahead > 0 && gap < KICK.feet && Math.abs(across) < halfWidth + KICK.side) {
          // A strike: the way the nose points, a little towards the side of the nose the ball lay on.
          const kick = chip ? CHIP : DRIVE;
          const out = Math.min(MAX_SPEED - 2, Math.max(0, rover.speed) + kick.pace);
          const off = clamp(across, -0.6, 0.6) * KICK.aim;
          const ax = fx + rx * off;
          const az = fz + rz * off;
          const length = Math.hypot(ax, az);
          vx = (ax / length) * out;
          vy = kick.lift;
          vz = (az / length) * out;
          turned = true;
          // Rolling the way it goes.
          const spin = (out / BALL_RADIUS) * 0.5;
          vec.x = (az / length) * spin;
          vec.y = 0;
          vec.z = -(ax / length) * spin;
          body.setAngvel(vec, true);
          kickWait = KICK.wait;
          report.kick = chip ? 1 : 2;
          // Struck by hand, so the thump is announced by hand.
          ctx.events.emit('physics:impact', { kind: 'ball', other: 'rover', force: out * 60, position: impactAt.set(bx, by, bz) });
        } else if (!asleep && kickWait <= 0 && low && rover.grounded && rover.speed > -0.5 && ahead > halfLength - 0.3 && gap < CONTROL.reach && Math.abs(across) < halfWidth + CONTROL.side) {
          // Close control. Measured against the point of the nose the ball is at, which swings as the rover turns.
          const relX = vx - (rover.velocity.x + yawRate * dz);
          const relZ = vz - (rover.velocity.z - yawRate * dx);
          if (relX * relX + relZ * relZ < CONTROL.catch * CONTROL.catch) {
            const drift = relX * rx + relZ * rz;
            const away = relX * fx + relZ * fz;
            const pull = clamp(-CONTROL.centre * across - CONTROL.steady * drift, -CONTROL.most, CONTROL.most);
            const rein = away > 0 ? -Math.min(CONTROL.rein * away, CONTROL.reinMost) : 0;
            vx += (rx * pull + fx * rein) * dt;
            vz += (rz * pull + fz * rein) * dt;
            turned = true;
          }
        }
      }

      if (!asleep || turned) {
        // Sand.
        if (low && kickWait <= 0) {
          const pace = Math.hypot(vx, vz);
          if (pace > 0) {
            const keep = Math.max(0, pace - SAND_ROLL * dt) / pace;
            vx *= keep;
            vz *= keep;
            turned = true;
          }
        }

        // The defenders: a circle each, as tall as they stand. One that is down lets the ball over.
        const reach = DEFENDER.radius + BALL_RADIUS;
        for (let i = 0; i < defenders.count; i++) {
          if (by - defenders.y[i] > DEFENDER.top + BALL_RADIUS * 0.5 || leanOf(defenders, i) > DOWN) continue;
          const du = bx - defenders.x[i];
          const dv = bz - defenders.z[i];
          const d2 = du * du + dv * dv;
          if (d2 >= reach * reach) continue;
          const d = Math.sqrt(d2);
          const nx = d > 1e-3 ? du / d : 0;
          const nz = d > 1e-3 ? dv / d : 1;
          bx += nx * (reach - d);
          bz += nz * (reach - d);
          moved = true;
          const into = vx * nx + vz * nz;
          if (into < 0) {
            vx -= (1 + DEFENDER.bounce) * into * nx;
            vz -= (1 + DEFENDER.bounce) * into * nz;
            turned = true;
            knock(defenders, i, -nx, -nz, Math.min(4, 0.8 - into * 0.4));
            if (into < -1.5) {
              report.blocked = i;
              ctx.events.emit('physics:impact', { kind: 'ball', other: 'soft', force: -into * 40, position: impactAt.set(bx, by, bz) });
            }
          }
          if (gap < TACKLE.reach) {
            // The tackle: along the defender's flank, towards the side of the nose the ball is on.
            const flank = (-nz * rx + nx * rz) * (offside >= 0 ? 1 : -1);
            if (Math.abs(flank) > 0.2) {
              const tx = flank > 0 ? -nz : nz;
              const tz = flank > 0 ? nx : -nx;
              const along = vx * tx + vz * tz;
              if (along < TACKLE.pace) {
                vx += tx * (TACKLE.pace - along);
                vz += tz * (TACKLE.pace - along);
                turned = true;
              }
            }
          }
        }

        // The keepers: a box each, sliding. The ball leaves a board with the board's own pace across.
        for (let e = 0; e < 2; e++) {
          if (by - keepers.y[e] > KEEPER.top + BALL_RADIUS * 0.5 || leanOf(keepers, e) > DOWN) continue;
          const kx = keepers.x[e];
          const kz = keepers.z[e];
          const du = bx - clamp(bx, kx - KEEPER.half, kx + KEEPER.half);
          const dv = bz - clamp(bz, kz - KEEPER.thick, kz + KEEPER.thick);
          const d2 = du * du + dv * dv;
          if (d2 >= BALL_RADIUS * BALL_RADIUS) continue;
          const d = Math.sqrt(d2);
          // (A ball whose centre is in the board itself goes back out towards the pitch.)
          const nx = d > 1e-3 ? du / d : 0;
          const nz = d > 1e-3 ? dv / d : -ENDS[e];
          bx += nx * (BALL_RADIUS - d);
          bz += nz * (BALL_RADIUS - d);
          moved = true;
          const into = (vx - keeperRate) * nx + vz * nz;
          if (into < 0) {
            vx -= (1 + KEEPER.bounce) * into * nx;
            vz -= (1 + KEEPER.bounce) * into * nz;
            turned = true;
            knock(keepers, e, 0, nz > 0 ? -1 : 1, Math.min(3, 0.5 - into * 0.3));
            if (into < -1.5) report.saved = ENDS[e];
          }
        }

        // The poles and the corner flags let the ball by, and shake as it goes.
        for (let i = 0; i < poles.count; i++) {
          const du = bx - poles.x[i];
          const dv = bz - poles.z[i];
          if (du * du + dv * dv > (BALL_RADIUS + 0.1) * (BALL_RADIUS + 0.1) || by - poles.y[i] > 1.7 + BALL_RADIUS) continue;
          const pace = Math.hypot(vx, vz);
          if (pace > 1) knock(poles, i, vx / pace, vz / pace, Math.min(3, pace * 0.4));
        }

        // In a net the ball stays: what a net does.
        for (let e = 0; e < 2; e++) {
          const depth = ENDS[e] * (bz - Z) - L;
          if (depth > 0.4 && depth < GOAL.depth + 0.3 && Math.abs(bx - X) < GOAL.half && by - goalFoot[e] < GOAL.height) {
            const keep = Math.pow(0.04, dt);
            vx *= keep;
            vz *= keep;
            turned = true;
          }
        }

        const pace = Math.hypot(vx, vy, vz);
        if (pace > MAX_SPEED) {
          const k = MAX_SPEED / pace;
          vx *= k;
          vy *= k;
          vz *= k;
          turned = true;
        }
        if (vy > MAX_RISE) {
          vy = MAX_RISE;
          turned = true;
        }
        if (moved) {
          vec.x = bx;
          vec.y = by;
          vec.z = bz;
          body.setTranslation(vec, true);
        }
        if (turned) {
          vec.x = vx;
          vec.y = vy;
          vec.z = vz;
          body.setLinvel(vec, true);
        }
        // Calm, on the sand and with the rover off it: asleep, until something touches it.
        rest = low && gap > 0.3 && vx * vx + vy * vy + vz * vz < REST.speed * REST.speed ? rest + dt : 0;
        if (rest > REST.seconds) {
          rest = 0;
          body.sleep();
        }
      }

      // The rover goes over whatever stands on a spring: the way it is going, or away from it where it stands.
      if (rover && driving && rover.position.y - ground(rover.position.x, rover.position.z) < 2.4) {
        const { halfWidth, halfLength } = rover.footprint;
        const px = rover.position.x;
        const pz = rover.position.z;
        const pace = Math.hypot(rover.velocity.x, rover.velocity.z);
        const goingX = pace > 0.8 ? rover.velocity.x / pace : 0;
        const goingZ = pace > 0.8 ? rover.velocity.z / pace : 0;
        for (let i = 0; i < defenders.count; i++) {
          const dx = defenders.x[i] - px;
          const dz = defenders.z[i] - pz;
          if (Math.abs(dx * fx + dz * fz) > halfLength + DEFENDER.radius || Math.abs(dx * rx + dz * rz) > halfWidth + DEFENDER.radius) continue;
          const far = Math.hypot(dx, dz) || 1;
          if (defenders.was[i] === 0 && leanOf(defenders, i) < 0.5) report.flattened = i;
          press(defenders, i, pace > 0.8 ? goingX : dx / far, pace > 0.8 ? goingZ : dz / far);
        }
        for (let i = 0; i < poles.count; i++) {
          const dx = poles.x[i] - px;
          const dz = poles.z[i] - pz;
          if (Math.abs(dx * fx + dz * fz) > halfLength + 0.1 || Math.abs(dx * rx + dz * rz) > halfWidth + 0.1) continue;
          const far = Math.hypot(dx, dz) || 1;
          press(poles, i, pace > 0.8 ? goingX : dx / far, pace > 0.8 ? goingZ : dz / far);
        }
        for (let e = 0; e < 2; e++) {
          // The point of the board nearest the rover; a board falls on its face or on its back.
          const dx = clamp(px, keepers.x[e] - KEEPER.half, keepers.x[e] + KEEPER.half) - px;
          const dz = keepers.z[e] - pz;
          if (Math.abs(dx * fx + dz * fz) > halfLength + 0.15 || Math.abs(dx * rx + dz * rz) > halfWidth + 0.15) continue;
          press(keepers, e, 0, (pace > 0.8 ? goingZ : dz) >= 0 ? 1 : -1);
        }
      }
      swing(defenders, dt);
      swing(poles, dt);
      swing(keepers, dt);

      ball.u = bx - X;
      ball.v = bz - Z;
      ball.height = by - floor;
      ball.vu = vx;
      ball.vv = vz;
      ball.vy = vy;
      ball.speed = Math.hypot(vx, vy, vz);
      ball.net = 0;
      for (let e = 0; e < 2; e++) {
        const depth = ENDS[e] * ball.v - L;
        if (depth > 0.4 && depth < GOAL.depth + 0.3 && Math.abs(ball.u) < GOAL.half && by - goalFoot[e] < GOAL.height) ball.net = ENDS[e];
      }
      ball.wet = false;
      if (Math.abs(ball.u) > W + PITCH.beside || Math.abs(ball.v) > L + PITCH.behind) {
        const sea = ctx.water.levelAt(bx, bz);
        ball.wet = sea > floor && by - BALL_RADIUS < sea;
      }
    },

    update(dt, elapsed) {
      if (defenders.dirty) draw(defenders);
      if (poles.dirty) draw(poles);
      if (keepers.dirty) draw(keepers);
      if (flash > 0 || lampsStale) {
        flash = Math.max(0, flash - dt / 1.6);
        // Under three flashes a second, and steady where motion is to stay calm.
        const blink = calm ? 1 : 0.6 + 0.4 * Math.sin(elapsed * 14);
        for (let e = 0; e < 2; e++) {
          const color = lamps[e].color.copy(attacked === 0 || attacked === ENDS[e] ? lampOn : lampOff);
          if (flash > 0) color.lerp(lampGoal, Math.min(1, flash * 2)).multiplyScalar(1 + (calm ? 0.5 : 1.4) * flash * blink);
        }
        lampsStale = flash > 0;
      }
    },

    dispose() {
      for (const off of offs) off();
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      ctx.physics.remove(handle);
      ballMesh.removeFromParent();
      for (const set of [defenders, poles, keepers]) set.mesh.dispose();
      root.removeFromParent();
      for (const item of owned) item.dispose();
      owned.length = 0;
    },
  };
  return system;
}
