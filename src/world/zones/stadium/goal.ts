/**
 * A goal: white frame, a net that slopes back from the bar and really catches the ball, and a
 * light strip round the mouth that flashes with the result of a shot.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { glow } from '../../materials';
import { Sculpt } from '../../props';
import type { Builder } from './build';
import { GOAL, PITCH } from './frame';

export interface Goal {
  /** -1: the goal on the visitor's left, +1: on the right. */
  readonly side: number;
  /** Flash the mouth in `color` for a moment. */
  flash(color: string): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** How far the centre of the ball must be over the line to count: most of the ball. */
const OVER_LINE = 0.45;

/** Is a ball centred at (x, y, z) in the stadium frame inside the net of the goal on `side`? */
export function insideGoal(side: number, x: number, y: number, z: number): boolean {
  const depth = side * x - PITCH.halfLength;
  return depth > OVER_LINE && depth < GOAL.depth && Math.abs(z) < GOAL.half && y < GOAL.height;
}

/** The mouth and the net together, a little generously: where a ball is not "out of play". */
export function aroundGoal(side: number, x: number, z: number): boolean {
  const depth = side * x - PITCH.halfLength;
  return depth > -1 && depth < GOAL.depth + 0.3 && Math.abs(z) < GOAL.half + 0.3;
}

export function buildGoal(b: Builder, side: number, reducedMotion: boolean): Goal {
  const { half, height: H, depthTop: dTop, depth: D, post } = GOAL;
  const L = PITCH.halfLength;
  const px = half + post / 2;
  const frame = PALETTE.trimLight;
  const strand = '#e6e9f4';

  // Goal space: X across the mouth, Z the depth behind the line.
  const xf = { p: [side * L, 0, 0] as const, r: [0, (side * Math.PI) / 2, 0] as const };
  const s = b.body;
  const net = b.trim;
  const lamps = new Sculpt();
  s.push(xf);
  net.push(xf);
  lamps.push(xf);

  for (const e of [-1, 1]) {
    s.box(post + 0.3, 0.2, post + 0.3, PALETTE.trim, { p: [e * px, 0.1, 0] });
    s.box(post, H + post, post, PALETTE.hull, { p: [e * px, (H + post) / 2, 0] });
    lamps.box(0.09, H - 0.5, 0.05, '#ffffff', { p: [e * px, 0.35 + (H - 0.5) / 2, -post / 2 - 0.02] });
    // Stays and ground rails of the net frame.
    s.beam([e * half, H + 0.08, 0], [e * half, H + 0.08, dTop], 0.12, 0.12, frame);
    s.beam([e * half, H + 0.08, dTop], [e * half, 0.06, D], 0.12, 0.12, frame);
    net.beam([e * half, 0.06, 0.2], [e * half, 0.06, D], 0.12, 0.12, frame);
  }
  s.box(2 * px + post, post, post, PALETTE.hull, { p: [0, H + post / 2, 0] });
  lamps.box(2 * half - 0.3, 0.09, 0.05, '#ffffff', { p: [0, H + post / 2, -post / 2 - 0.02] });
  s.box(2 * half + 0.12, 0.12, 0.12, frame, { p: [0, H + 0.08, dTop] });
  net.box(2 * half + 0.12, 0.12, 0.12, frame, { p: [0, 0.06, D] });

  // The net: strands across the back, the roof and both sides.
  const mesh = b.rich ? 0.66 : 1.1;
  const w = 0.04;
  const nx = Math.max(2, Math.round((2 * half) / mesh));
  const ny = Math.max(2, Math.round(H / mesh));
  const nt = Math.max(1, Math.round(dTop / mesh));
  const nd = Math.max(2, Math.round(D / mesh));
  /** Depth of the back of the net at height y. */
  const backAt = (y: number): number => dTop + (D - dTop) * (1 - y / H);
  for (let i = 1; i < nx; i++) {
    const x = -half + (i * 2 * half) / nx;
    net.beam([x, H, dTop], [x, 0, D], w, w, strand);
    net.beam([x, H + 0.02, 0], [x, H + 0.02, dTop], w, w, strand);
  }
  for (let j = 1; j < ny; j++) {
    const y = (j * H) / ny;
    net.beam([-half, y, backAt(y)], [half, y, backAt(y)], w, w, strand);
    for (const e of [-1, 1]) net.beam([e * half, y, 0.1], [e * half, y, backAt(y)], w, w, strand);
  }
  for (let k = 1; k < nt; k++) net.beam([-half, H + 0.02, (k * dTop) / nt], [half, H + 0.02, (k * dTop) / nt], w, w, strand);
  for (let k = 1; k < nd; k++) {
    const z = (k * D) / nd;
    const top = z <= dTop ? H : H * (1 - (z - dTop) / (D - dTop));
    for (const e of [-1, 1]) net.beam([e * half, 0, z], [e * half, top, z], w, w, strand);
  }
  s.pop();
  net.pop();
  lamps.pop();

  // Colliders, in the stadium frame: goal space (x', z') is (z, depth), mirrored by side.
  const at = (depth: number): number => side * (L + depth);
  for (const e of [-1, 1]) b.solid(at(0), (H + post) / 2, e * px, post / 2, (H + post) / 2, post / 2, { restitution: 0.5 });
  b.solid(at(0), H + post / 2, 0, post / 2, post / 2, px + post / 2, { restitution: 0.5 });
  b.solid(at(dTop / 2), H + 0.08, 0, dTop / 2, 0.06, half + 0.1, { net: true });
  const slope = Math.atan((D - dTop) / H);
  b.solid(at((dTop + D) / 2), H / 2, 0, 0.06, Math.hypot(H, D - dTop) / 2, half + 0.1, { roll: side * slope, net: true });
  for (const e of [-1, 1]) {
    const points: number[] = [];
    for (const t of [-0.06, 0.06]) {
      const z = e * (half + 0.02) + t;
      points.push(at(0.25), 0, z, at(D), 0, z, at(dTop), H, z, at(0.25), H, z);
    }
    b.hull(points, { net: true });
  }

  const tint = new THREE.Color(PALETTE.turf);
  const flashTint = new THREE.Color(PALETTE.turf);
  const material = b.own(glow(PALETTE.turf, 1).clone());
  const lampMesh = new THREE.Mesh(b.own(lamps.build()), material);
  lampMesh.name = 'stadium-goal-lamps';
  b.root.add(lampMesh);

  let level = 0;
  const apply = (blink: number): void => {
    material.color.copy(tint).lerp(flashTint, Math.min(1, level * 2)).multiplyScalar(1.7 + (reducedMotion ? 0.8 : 2.6) * level * blink);
  };
  apply(1);

  return {
    side,
    flash(color) {
      flashTint.set(color);
      level = 1;
    },
    update(dt, elapsed) {
      if (level === 0) return;
      level = Math.max(0, level - dt / 1.8);
      // Under three flashes a second, and steady with reduced motion.
      apply(reducedMotion ? 1 : 0.6 + 0.4 * Math.sin(elapsed * 16));
    },
    dispose() {
      lampMesh.removeFromParent();
    },
  };
}

/** Where the boards on a goal line must stop to leave room for the goal. */
export const GOAL_CLEARANCE = GOAL.half + GOAL.post + 0.05;
