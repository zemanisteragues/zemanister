/**
 * The keeper drone: a hovering slab with two big gloves that slides along its goal line. It is
 * a kinematic body, so the ball bounces off it and nothing pushes it about. Before a penalty it
 * gives itself away: it leans towards the side it is about to dive to and the glove on that side
 * lights up. That is the tell a penalty taker reads.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE } from '../../../config';
import type { DynamicHandle, GameContext } from '../../../types';
import { glow } from '../../materials';
import { Sculpt, paintMaterial } from '../../props';
import { GOAL, PITCH, worldHeading, worldX, worldZ } from './frame';

export interface Keeper {
  /** Half the width it blocks, gloves included, and half its height. */
  readonly halfWidth: number;
  readonly halfHeight: number;
  /** Where its body centre hovers: distance in front of the goal line and height. */
  readonly x: number;
  readonly y: number;
  /** Position along the goal line (stadium z), metres from the middle of the goal. */
  readonly offset: number;
  /** Head for a point on the goal line at no more than `speed` m/s. */
  moveTo(offset: number, speed: number): void;
  /** Which side it shows it is watching, -1 … 1 in stadium z. */
  look(side: number): void;
  /**
   * Give away the side it is about to dive to, -1 or 1 in stadium z: it leans that way and the
   * glove on that side lights up. 0 clears it.
   */
  tell(side: number): void;
  /** Did its box push against this collider in the last physics step? */
  stopped(collider: RAPIER.Collider): boolean;
  flash(color: string): void;
  fixedUpdate(dt: number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

const HALF_WIDTH = 1.2;
const HALF_HEIGHT = 0.95;
const HOVER = 1.45;
/** How far in front of the goal line it hovers. */
const OFF_LINE = 0.8;
/** How far it leans towards the side it has given away, radians, and the most it ever leans. */
const TELL_LEAN = 0.3;
const MAX_LEAN = 0.62;

export function makeKeeper(ctx: GameContext, side: number, reducedMotion: boolean): Keeper {
  const s = new Sculpt();
  // Own space: the front is -Z, the goal line runs along X, the origin is the body centre.
  s.box(1.5, 1.25, 0.5, PALETTE.hull, { p: [0, 0, 0] });
  s.box(1.1, 0.62, 0.08, PALETTE.turf, { p: [0, -0.2, -0.27] });
  s.box(1.24, 0.38, 0.1, PALETTE.trim, { p: [0, 0.36, -0.28] });
  s.box(1.72, 0.2, 0.58, PALETTE.trim, { p: [0, 0.68, 0] });
  for (const e of [-1, 1]) {
    s.box(0.34, 1.05, 0.62, PALETTE.hull, { p: [e * 1.03, 0.02, -0.06] });
    s.box(0.3, 0.84, 0.06, PALETTE.turf, { p: [e * 1.03, 0.02, -0.39] });
    s.box(0.3, 0.14, 0.4, PALETTE.trim, { p: [e * 0.8, 0.1, 0] });
  }
  s.box(0.08, 0.42, 0.3, PALETTE.trim, { p: [0, 0.96, 0.08] });
  s.cyl(0.46, 0.3, 0.3, 8, PALETTE.trim, { p: [0, -0.77, 0] });
  const bodyGeometry = s.build();
  const jetGeometry = new Sculpt().cyl(0.27, 0.2, 0.09, 8, '#ffffff', { p: [0, -0.96, 0] }).build();
  const eyeGeometry = new Sculpt().box(0.3, 0.2, 0.05, '#ffffff').build();
  // What lights up on the side it gives away, built for its own +X side and mirrored for the
  // other: the glove (face and cap) and that shoulder, which stays in view over the ball.
  const signalGeometry = new Sculpt()
    .box(0.42, 1.12, 0.07, '#ffffff', { p: [1.03, 0.02, -0.42] })
    .box(0.42, 0.07, 0.7, '#ffffff', { p: [1.03, 0.58, -0.06] })
    .box(0.66, 0.26, 0.07, '#ffffff', { p: [0.55, 0.68, -0.31] })
    .box(0.66, 0.07, 0.62, '#ffffff', { p: [0.55, 0.82, 0] })
    .build();

  const tint = new THREE.Color(PALETTE.accent2);
  const flashTint = new THREE.Color(PALETTE.accent2);
  const light = glow(PALETTE.accent2, 1).clone();
  const body = new THREE.Mesh(bodyGeometry, paintMaterial());
  body.castShadow = true;
  body.receiveShadow = true;
  const eye = new THREE.Mesh(eyeGeometry, light);
  eye.position.set(0, 0.36, -0.34);
  const signalTint = new THREE.Color(PALETTE.accent);
  const signalLight = glow(PALETTE.accent, 1).clone();
  // Mirrored by a negative scale, which turns its faces inside out.
  signalLight.side = THREE.DoubleSide;
  const signal = new THREE.Mesh(signalGeometry, signalLight);
  signal.visible = false;
  const inner = new THREE.Group();
  inner.add(body, new THREE.Mesh(jetGeometry, light), eye, signal);
  const group = new THREE.Group();
  group.name = 'stadium-keeper';
  group.add(inner);
  ctx.scene.add(group);

  const lineX = side * (PITCH.halfLength - OFF_LINE);
  // Facing the pitch: the goal on the left looks along +X of the stadium frame.
  const heading = worldHeading((side * Math.PI) / 2);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
  const R = ctx.rapier;
  const rigid = ctx.physics.world.createRigidBody(
    R.RigidBodyDesc.kinematicPositionBased().setTranslation(worldX(lineX, 0), HOVER, worldZ(lineX, 0)).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
  );
  const box = ctx.physics.world.createCollider(R.ColliderDesc.cuboid(HALF_WIDTH, HALF_HEIGHT, 0.32).setFriction(0.4).setRestitution(0.35), rigid);
  const handle: DynamicHandle = ctx.physics.track(rigid, group);

  const limit = GOAL.half - HALF_WIDTH - 0.1;
  const next = { x: 0, y: HOVER, z: 0 };
  let offset = 0;
  let goal = 0;
  let pace = 0;
  let moved = 0;
  let gaze = 0;
  let gazeShown = 0;
  let level = 0;
  /** The side given away, in its own space: -1, 0 or 1 along its own X. */
  let told = 0;
  let pushed = false;
  const readManifold = (manifold: RAPIER.TempContactManifold): void => {
    for (let i = manifold.numContacts() - 1; i >= 0; i--) if (manifold.contactImpulse(i) > 0) pushed = true;
  };

  return {
    halfWidth: HALF_WIDTH,
    halfHeight: HALF_HEIGHT,
    x: lineX,
    y: HOVER,
    get offset() {
      return offset;
    },
    moveTo(to, speed) {
      goal = THREE.MathUtils.clamp(to, -limit, limit);
      pace = speed;
    },
    look(to) {
      gaze = THREE.MathUtils.clamp(to, -1, 1);
    },
    tell(to) {
      // Own +X is stadium +Z for the goal on the left and -Z for the one on the right.
      told = -side * Math.sign(to);
      signal.visible = told !== 0;
      if (told !== 0) signal.scale.x = told;
    },
    stopped(collider) {
      pushed = false;
      ctx.physics.world.contactPair(box, collider, readManifold);
      return pushed;
    },
    flash(color) {
      flashTint.set(color);
      level = 1;
    },
    fixedUpdate(dt) {
      const step = THREE.MathUtils.clamp(goal - offset, -pace * dt, pace * dt);
      moved = step / dt;
      if (step === 0) return;
      offset += step;
      next.x = worldX(lineX, offset);
      next.z = worldZ(lineX, offset);
      rigid.setNextKinematicTranslation(next);
    },
    update(dt, elapsed) {
      const k = 1 - Math.exp(-dt * 9);
      gazeShown += (gaze - gazeShown) * k;
      const own = -side * gazeShown;
      eye.position.x = own * 0.42;
      const lean = THREE.MathUtils.clamp(own * 0.16 + told * TELL_LEAN + THREE.MathUtils.clamp(-side * moved * 0.035, -0.22, 0.22), -MAX_LEAN, MAX_LEAN);
      inner.rotation.z += (-lean - inner.rotation.z) * k;
      // The lit glove beats, well under three times a second; steady with reduced motion.
      if (told !== 0) signalLight.color.copy(signalTint).multiplyScalar(reducedMotion ? 2.3 : 2.1 + 0.7 * Math.sin(elapsed * 11));
      inner.position.y = reducedMotion ? 0 : Math.sin(elapsed * 2.1) * 0.06;
      level = Math.max(0, level - dt / 1.4);
      light.color.copy(tint).lerp(flashTint, Math.min(1, level * 2)).multiplyScalar(1.7 + level * 1.6);
    },
    dispose() {
      ctx.physics.remove(handle);
      group.removeFromParent();
      bodyGeometry.dispose();
      jetGeometry.dispose();
      eyeGeometry.dispose();
      signalGeometry.dispose();
      light.dispose();
      signalLight.dispose();
    },
  };
}
