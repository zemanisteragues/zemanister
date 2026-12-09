/**
 * The arena's goal: a chunky frame with a bar net that really stops what flies into it.
 * The mouth is in the local XY plane facing -Z and big enough for the rover to drive in.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { glow } from '../../materials';
import type { ColliderSpec, PropMeta } from '../../props';
import { disposable, keepLive } from './batch';
import { Sculpt } from './sculpt';

export interface Goal {
  object: THREE.Group;
  /** Half the clear width of the mouth, its clear height and how deep the net is, metres. */
  readonly halfWidth: number;
  readonly height: number;
  readonly depth: number;
  celebrate(): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export interface GoalOptions {
  paint: THREE.Material;
  color: string;
  width?: number;
  height?: number;
  depth?: number;
  detail: number;
  reducedMotion: boolean;
}

export function makeGoal(opts: GoalOptions): Goal {
  const hw = (opts.width ?? 6.4) / 2;
  const H = opts.height ?? 3.4;
  const D = opts.depth ?? 2.6;
  const post = 0.42;
  const px = hw + post / 2;
  const color = opts.color;

  const s = new Sculpt();
  const lamps = new Sculpt();

  // Front frame.
  for (const side of [-1, 1]) {
    const x = side * px;
    s.box(post + 0.3, 0.24, post + 0.5, PALETTE.trim, { p: [x, 0.12, 0] });
    s.box(post, H + post, post, PALETTE.hull, { p: [x, (H + post) / 2, 0] });
    s.box(post + 0.04, 0.5, post + 0.04, color, { p: [x, H * 0.36, 0] });
    s.box(post + 0.04, 0.5, post + 0.04, color, { p: [x, H * 0.72, 0] });
    lamps.box(0.1, H - 0.9, 0.05, '#ffffff', { p: [x, 0.5 + (H - 0.9) / 2, -post / 2 - 0.02] });
  }
  s.box(2 * px + post, post, post, PALETTE.hull, { p: [0, H + post / 2, 0] });
  s.box(1.3, post + 0.04, post + 0.04, color, { p: [0, H + post / 2, 0] });
  lamps.box(2 * hw - 0.4, 0.09, 0.05, '#ffffff', { p: [0, H + 0.06, -post / 2 - 0.02] });

  // Back frame and the bars of the net.
  const rail = 0.16;
  const bar = 0.045;
  for (const side of [-1, 1]) {
    const x = side * (hw + rail / 2);
    s.box(rail, H, rail, PALETTE.trim, { p: [x, H / 2, D] });
    s.box(rail, rail, D, PALETTE.trim, { p: [x, H + rail / 2, D / 2] });
    s.box(rail + 0.2, 0.14, D, PALETTE.trim, { p: [x, 0.07, D / 2] });
  }
  s.box(2 * hw + 2 * rail, rail, rail, PALETTE.trim, { p: [0, H + rail / 2, D] });
  s.box(2 * hw + 2 * rail, 0.14, rail + 0.2, PALETTE.trim, { p: [0, 0.07, D] });
  const pitch = opts.detail >= 0.6 ? 0.56 : 0.9;
  const across = Math.max(2, Math.round((2 * hw) / pitch));
  const up = Math.max(2, Math.round(H / pitch));
  const deep = Math.max(2, Math.round(D / pitch));
  for (let i = 1; i < across; i++) {
    const x = -hw + (i * 2 * hw) / across;
    s.box(bar, H, bar, PALETTE.trimLight, { p: [x, H / 2, D] });
    s.box(bar, bar, D, PALETTE.trimLight, { p: [x, H + rail / 2, D / 2] });
  }
  for (let j = 1; j < up; j++) {
    const y = (j * H) / up;
    s.box(2 * hw, bar, bar, PALETTE.trimLight, { p: [0, y, D] });
    for (const side of [-1, 1]) s.box(bar, bar, D, PALETTE.trimLight, { p: [side * (hw + rail / 2), y, D / 2] });
  }
  for (let k = 1; k < deep; k++) {
    const z = (k * D) / deep;
    s.box(2 * hw, bar, bar, PALETTE.trimLight, { p: [0, H + rail / 2, z] });
    for (const side of [-1, 1]) s.box(bar, H, bar, PALETTE.trimLight, { p: [side * (hw + rail / 2), H / 2, z] });
  }

  const colliders: ColliderSpec[] = [
    { shape: 'box', half: [post / 2, (H + post) / 2, post / 2], at: [-px, (H + post) / 2, 0] },
    { shape: 'box', half: [post / 2, (H + post) / 2, post / 2], at: [px, (H + post) / 2, 0] },
    { shape: 'box', half: [px + post / 2, post / 2, post / 2], at: [0, H + post / 2, 0] },
    // The net: a little give, so a ball drops in the goal instead of bouncing back out.
    { shape: 'box', half: [hw + rail, H / 2 + rail, 0.08], at: [0, H / 2, D + 0.02], restitution: 0.05 },
    { shape: 'box', half: [0.08, H / 2 + rail, D / 2], at: [-(hw + rail / 2), H / 2, D / 2], restitution: 0.05 },
    { shape: 'box', half: [0.08, H / 2 + rail, D / 2], at: [hw + rail / 2, H / 2, D / 2], restitution: 0.05 },
    { shape: 'box', half: [hw + rail, 0.08, D / 2], at: [0, H + rail / 2, D / 2], restitution: 0.05 },
  ];

  const group = new THREE.Group();
  group.name = 'goal';
  group.userData.prop = { kind: 'goal', colliders, owned: [] } satisfies PropMeta;
  const body = disposable(new THREE.Mesh(s.build(), opts.paint));
  body.castShadow = true;
  body.receiveShadow = true;
  const tint = new THREE.Color(color);
  const lampMaterial = glow(color, 1).clone();
  const lampMesh = keepLive(new THREE.Mesh(lamps.build(), lampMaterial));
  group.add(body, lampMesh);

  let flash = 0;
  const gain = opts.reducedMotion ? 1 : 3;
  const apply = (blink: number): void => {
    lampMaterial.color.copy(tint).multiplyScalar(1.6 + gain * flash * blink);
  };
  apply(1);

  return {
    object: group,
    halfWidth: hw,
    height: H,
    depth: D,
    celebrate() {
      flash = 1;
    },
    update(dt, elapsed) {
      if (flash === 0) return;
      flash = Math.max(0, flash - dt / 1.6);
      apply(opts.reducedMotion ? 1 : 0.55 + 0.45 * Math.sin(elapsed * 26));
    },
    dispose() {
      lampMesh.geometry.dispose();
      lampMaterial.dispose();
    },
  };
}
