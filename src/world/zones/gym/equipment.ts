/**
 * The shapes of the gym's loose equipment: giant dumbbells, a barbell, kettlebells, a tractor
 * tyre, weight plates, punch bags and the sled. Each is one vertex-coloured geometry in the frame
 * of its body, with the collision shapes that match it.
 *
 * Origins sit at the ground-contact centre (the kit's convention), except the punch bag, whose
 * origin is the point it hangs from.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE } from '../../../config';
import { Sculpt } from '../../props';

type V3 = readonly [number, number, number];

const Y = PALETTE.accent3;
const T = PALETTE.trim;
const TL = PALETTE.trimLight;
const H = PALETTE.hull;
const SH = PALETTE.hullShade;

/** A cylinder turned to lie along X. */
const LIE: V3 = [0, 0, Math.PI / 2];
const LIE_Q = { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 };

export interface Equipment {
  geometry: THREE.BufferGeometry;
  /** Fresh collider descriptions (a description is used up by the body it is given to). */
  colliders(R: typeof RAPIER, scale?: number): RAPIER.ColliderDesc[];
}

/** Dumbbell lying along X: 2.4 m long, discs 1.2 m across. */
export function makeDumbbell(sides: number): Equipment {
  const R = 0.6;
  const s = new Sculpt();
  s.cyl(0.1, 0.1, 1.5, 8, H, { p: [0, R, 0], r: LIE });
  s.cyl(0.13, 0.13, 0.56, 8, T, { p: [0, R, 0], r: LIE });
  for (const side of [-1, 1]) {
    s.cyl(R * 0.42, R * 0.42, 0.06, sides, T, { p: [side * 0.65, R, 0], r: LIE });
    s.cyl(R, R, 0.2, sides, Y, { p: [side * 0.78, R, 0], r: LIE });
    s.cyl(R * 0.8, R * 0.8, 0.16, sides, T, { p: [side * 0.96, R, 0], r: LIE });
    s.cyl(R * 0.55, R * 0.55, 0.12, sides, H, { p: [side * 1.1, R, 0], r: LIE });
  }
  return {
    geometry: s.build(),
    colliders: (Rp) => [
      Rp.ColliderDesc.cylinder(0.25, R).setTranslation(-0.91, R, 0).setRotation(LIE_Q),
      Rp.ColliderDesc.cylinder(0.25, R).setTranslation(0.91, R, 0).setRotation(LIE_Q),
      Rp.ColliderDesc.cuboid(0.66, 0.1, 0.1).setTranslation(0, R, 0),
    ],
  };
}

/** Barbell lying along X: 3.8 m long, discs 1.56 m across. */
export function makeBarbell(sides: number): Equipment {
  const R = 0.78;
  const s = new Sculpt();
  s.cyl(0.085, 0.085, 3.8, 8, H, { p: [0, R, 0], r: LIE });
  s.cyl(0.11, 0.11, 0.7, 8, T, { p: [0, R, 0], r: LIE });
  for (const side of [-1, 1]) {
    s.cyl(0.16, 0.16, 0.1, 8, T, { p: [side * 1.24, R, 0], r: LIE });
    s.cyl(R, R, 0.2, sides, Y, { p: [side * 1.4, R, 0], r: LIE });
    s.cyl(R * 0.86, R * 0.86, 0.18, sides, T, { p: [side * 1.59, R, 0], r: LIE });
    s.cyl(R * 0.4, R * 0.4, 0.07, sides, H, { p: [side * 1.7, R, 0], r: LIE });
  }
  return {
    geometry: s.build(),
    colliders: (Rp) => [
      Rp.ColliderDesc.cylinder(0.2, R).setTranslation(-1.48, R, 0).setRotation(LIE_Q),
      Rp.ColliderDesc.cylinder(0.2, R).setTranslation(1.48, R, 0).setRotation(LIE_Q),
      Rp.ColliderDesc.cuboid(1.28, 0.09, 0.09).setTranslation(0, R, 0),
    ],
  };
}

/** Kettlebell: 0.9 m across, 1.1 m to the top of its handle. */
export function makeKettlebell(sides: number): Equipment {
  const s = new Sculpt();
  s.cyl(0.3, 0.34, 0.1, sides, T, { p: [0, 0.05, 0] });
  s.ball(0.45, sides, 5, Y, { p: [0, 0.44, 0], s: [1, 0.86, 1] });
  s.cyl(0.455, 0.455, 0.14, sides, T, { p: [0, 0.44, 0] });
  s.box(0.3, 0.2, 0.03, H, { p: [0, 0.44, -0.45] });
  s.torus(0.2, 0.055, 5, sides, T, { p: [0, 0.84, 0] });
  return {
    geometry: s.build(),
    colliders: (Rp) => [
      Rp.ColliderDesc.cylinder(0.38, 0.42).setTranslation(0, 0.4, 0),
      Rp.ColliderDesc.cuboid(0.25, 0.13, 0.07).setTranslation(0, 0.94, 0),
    ],
  };
}

export const TYRE = { radius: 1.2, height: 0.68 } as const;

/** Tractor tyre lying flat: 2.4 m across. One sidewall is ringed yellow, the other teal, so a flip shows. */
export function makeTyre(sides: number): Equipment {
  const { radius: R, height: h } = TYRE;
  const s = new Sculpt();
  s.lathe(
    [
      [0.62, 0],
      [R - 0.14, 0],
      [R, 0.14],
      [R, h - 0.14],
      [R - 0.14, h],
      [0.62, h],
      [0.62, 0],
    ],
    sides,
    T,
  );
  const lugs = sides;
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * Math.PI * 2;
    s.box(0.26, h - 0.2, 0.12, TL, { p: [Math.sin(a) * (R + 0.03), h / 2, Math.cos(a) * (R + 0.03)], r: [0, a + (i % 2 === 0 ? 0.35 : -0.35), 0] });
  }
  s.torus(0.84, 0.04, 4, sides, Y, { p: [0, h, 0], r: [Math.PI / 2, 0, 0] });
  s.torus(0.84, 0.04, 4, sides, PALETTE.accent2, { p: [0, 0, 0], r: [Math.PI / 2, 0, 0] });
  return {
    geometry: s.build(),
    colliders: (Rp) => [Rp.ColliderDesc.cylinder(h / 2, R).setTranslation(0, h / 2, 0)],
  };
}

export const PLATE = { radius: 0.62, height: 0.16 } as const;

/** Weight plate lying flat. Scaled per plate, so a stack tapers. */
export function makePlate(sides: number): Equipment {
  const { radius: R, height: h } = PLATE;
  const s = new Sculpt();
  s.cyl(R, R, h, sides, Y, { p: [0, h / 2, 0] });
  s.cyl(R * 0.8, R * 0.8, h + 0.012, sides, T, { p: [0, h / 2, 0] });
  s.cyl(R * 0.3, R * 0.3, h + 0.024, sides, H, { p: [0, h / 2, 0] });
  return {
    geometry: s.build(),
    colliders: (Rp, scale = 1) => [Rp.ColliderDesc.cylinder((h / 2) * scale, R * scale).setTranslation(0, (h / 2) * scale, 0)],
  };
}

export const BAG = { radius: 0.48, length: 1.9, drop: 3.55 } as const;

/**
 * Punch bag with a face, hanging from its origin on a strap: the middle of the bag is `drop`
 * below the pivot. The face looks along -Z.
 */
export function makeBag(sides: number, color: string): Equipment {
  const { radius: r, length: L, drop } = BAG;
  const top = -drop + L / 2;
  const s = new Sculpt();
  s.box(0.07, -top - 0.36, 0.07, T, { p: [0, (top + 0.36) / 2, 0] });
  s.cyl(0.1, 0.1, 0.1, 6, TL, { p: [0, top + 0.36, 0] });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    s.beam([0, top + 0.36, 0], [Math.sin(a) * r * 0.8, top, Math.cos(a) * r * 0.8], 0.04, 0.04, T);
  }
  s.cyl(r * 0.86, r, 0.16, sides, T, { p: [0, top - 0.08, 0] });
  s.cyl(r, r, L - 0.32, sides, color, { p: [0, -drop, 0] });
  s.cyl(r, r * 0.86, 0.16, sides, T, { p: [0, -drop - L / 2 + 0.08, 0] });
  s.cyl(r + 0.012, r + 0.012, 0.2, sides, H, { p: [0, -drop - 0.52, 0] });
  // A face front and back, so it can look surprised when it is hit and still smile after it has twisted round.
  const face = r * Math.cos(Math.PI / sides) + 0.012;
  for (const way of [-1, 1]) {
    for (const side of [-1, 1]) s.box(0.11, 0.2, 0.03, T, { p: [side * 0.17, -drop + 0.36, way * face] });
    s.box(0.3, 0.07, 0.03, T, { p: [0, -drop + 0.02, way * face] });
    for (const side of [-1, 1]) s.box(0.07, 0.12, 0.03, T, { p: [side * 0.17, -drop + 0.06, way * face], r: [0, 0, side * way * -0.5] });
  }
  return {
    geometry: s.build(),
    colliders: (Rp) => [Rp.ColliderDesc.cylinder(L / 2, r).setTranslation(0, -drop, 0)],
  };
}

const SLED = { halfWidth: 1.2, halfLength: 1.1, height: 1.32 } as const;

/**
 * The sled: skids, a deck stacked with plates and a padded push board at each end, so it can be
 * shoved back up the lane as well. Its collision shape is one plain box with upright faces from
 * the ground up: nothing for the rover's nose to ride up on.
 */
export function makeSled(sides: number): Equipment {
  const { halfWidth: hw, halfLength: hl, height } = SLED;
  const s = new Sculpt();
  for (const side of [-1, 1]) {
    s.box(0.24, 0.14, hl * 2 + 0.1, H, { p: [side * 0.92, 0.07, 0] });
    s.box(0.24, 0.1, 0.34, SH, { p: [side * 0.92, 0.2, hl - 0.12] });
    s.box(0.24, 0.1, 0.34, SH, { p: [side * 0.92, 0.2, -hl + 0.12] });
  }
  s.box(hw * 2 - 0.1, 0.2, hl * 2 - 0.5, T, { p: [0, 0.24, 0] });
  for (const end of [-1, 1]) {
    const z = end * (hl - 0.13);
    s.box(hw * 2, height - 0.3, 0.16, T, { p: [0, 0.3 + (height - 0.3) / 2, z] });
    s.box(hw * 2 - 0.24, height - 0.56, 0.1, Y, { p: [0, 0.3 + (height - 0.3) / 2, z + end * 0.08] });
    for (const side of [-1, 1]) s.box(0.16, height - 0.56, 0.112, T, { p: [side * 0.5, 0.3 + (height - 0.3) / 2, z + end * 0.08] });
    s.box(hw * 2 + 0.06, 0.1, 0.24, H, { p: [0, height - 0.05, z] });
  }
  for (const side of [-1, 1]) {
    s.cyl(0.06, 0.06, 0.9, 6, TL, { p: [side * 0.55, 0.75, 0] });
    const tints = [Y, T, H, Y, T];
    tints.forEach((tint, i) => s.cyl(0.44 - i * 0.03, 0.44 - i * 0.03, 0.13, sides, tint, { p: [side * 0.55, 0.41 + i * 0.14, 0] }));
  }
  return {
    geometry: s.build(),
    colliders: (Rp) => [Rp.ColliderDesc.cuboid(hw, height / 2 - 0.01, hl).setTranslation(0, height / 2 + 0.01, 0)],
  };
}
