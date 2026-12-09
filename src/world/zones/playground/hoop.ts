/**
 * The hoop: a giant ring standing half-sunk in the regolith across a lane. The opening at
 * ground level is wide enough to drive through, so nobody who misses the jump gets stuck;
 * only a rover that comes through IN THE AIR counts (the park's update tests that).
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { glow } from '../../materials';
import type { ColliderSpec, PropMeta } from '../../props';
import { disposable, keepLive } from './batch';
import { Sculpt } from './sculpt';

export interface Hoop {
  /** Ring in the local XY plane; the lane passes through it along -Z. */
  object: THREE.Group;
  /** Clear radius inside the ring and the height of its centre, metres. */
  readonly inner: number;
  readonly centerY: number;
  /** Flash the light bands. */
  celebrate(): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export interface HoopOptions {
  paint: THREE.Material;
  /** Colour of the light bands. */
  color: string;
  /** Colour of the trim on the sockets. */
  accent: string;
  inner?: number;
  centerY?: number;
  detail: number;
  reducedMotion: boolean;
}

/** What the light bands flash towards. */
const WHITE_HOT = new THREE.Color(4, 4, 4);

export function makeHoop(opts: HoopOptions): Hoop {
  const inner = opts.inner ?? 3.8;
  const cy = opts.centerY ?? 2.6;
  const tube = 0.34;
  const R = inner + tube;
  const rich = opts.detail >= 0.6;

  // The ring leaves the ground where its centre-line crosses y = 0; build a little below that.
  const dip = Math.asin(cy / R);
  const from = -dip - 0.12;
  const arc = Math.PI + 2 * (dip + 0.12);

  const s = new Sculpt();
  const lamps = new Sculpt();
  const lift: [number, number, number] = [0, cy, 0];

  const pieces = rich ? 30 : 20;
  const step = arc / pieces;
  for (let i = 0; i < pieces; i++) {
    const tint = i % 5 === 2 ? PALETTE.trim : i % 2 === 0 ? PALETTE.hull : PALETTE.hullShade;
    s.torus(R, tube, 6, 1, from + i * step, step, tint, { p: lift });
  }
  // Light bands: one round the inside, one on each face.
  const around = rich ? 48 : 28;
  lamps.torus(inner - 0.02, 0.06, 4, around, from, arc, '#ffffff', { p: lift });
  for (const face of [-1, 1]) lamps.torus(R, 0.07, 4, around, from, arc, '#ffffff', { p: [0, cy, face * (tube * 0.87 + 0.03)] });

  // Sockets where the ring enters the ground.
  const footX = Math.sqrt(R * R - cy * cy) + 0.34;
  const colliders: ColliderSpec[] = [];
  for (const side of [-1, 1]) {
    const x = side * footX;
    s.box(1.5, 0.6, 2.0, PALETTE.trim, { p: [x, 0.3, 0] });
    s.box(1.24, 0.24, 1.7, PALETTE.hull, { p: [x, 0.72, 0] });
    s.box(1.28, 0.1, 1.74, opts.accent, { p: [x, 0.56, 0] });
    for (const face of [-1, 1]) lamps.box(0.5, 0.12, 0.05, '#ffffff', { p: [x, 0.3, face * 1.01] });
    colliders.push({ shape: 'box', half: [0.75, 0.42, 1.0], at: [x, 0.42, 0] });
  }

  // The ring as a chain of boxes, thin enough that the chase camera looks straight past it.
  const links = 14;
  const span = Math.PI + 2 * dip;
  for (let i = 0; i < links; i++) {
    const a = -dip + ((i + 0.5) / links) * span;
    const chord = R * (span / links);
    colliders.push({
      shape: 'box',
      half: [tube, chord / 2 + 0.04, tube],
      at: [Math.cos(a) * R, cy + Math.sin(a) * R, 0],
      rot: [0, 0, a],
      friction: 0.4,
    });
  }

  const group = new THREE.Group();
  group.name = 'hoop';
  group.userData.prop = { kind: 'hoop', colliders, owned: [] } satisfies PropMeta;

  const body = disposable(new THREE.Mesh(s.build(), opts.paint));
  body.castShadow = true;
  body.receiveShadow = true;
  const tint = new THREE.Color(opts.color);
  const lampMaterial = glow(opts.color, 1).clone();
  const lampMesh = keepLive(new THREE.Mesh(lamps.build(), lampMaterial));
  group.add(body, lampMesh);

  let flash = 0;
  // With reduced motion the bands only brighten a little and fade slowly: no hard flash.
  const gain = opts.reducedMotion ? 1 : 3.2;
  const apply = (pulse: number): void => {
    lampMaterial.color.copy(tint).multiplyScalar(1.75 + 0.35 * pulse + gain * flash);
    // Towards white at the peak of the flash.
    if (flash > 0 && !opts.reducedMotion) lampMaterial.color.lerp(WHITE_HOT, flash * 0.55);
  };
  apply(0.5);

  return {
    object: group,
    inner,
    centerY: cy,
    celebrate() {
      flash = 1;
    },
    update(dt, elapsed) {
      flash = Math.max(0, flash - dt / (opts.reducedMotion ? 2.4 : 1.1));
      apply(opts.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(elapsed * 2.4));
    },
    dispose() {
      lampMesh.geometry.dispose();
      lampMaterial.dispose();
    },
  };
}
