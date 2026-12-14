/**
 * Everything in the gym that never moves, merged into a handful of meshes: one for lit paint
 * that casts shadows, one for floor paint that does not, one per glow colour, and the signal
 * lights. Kit props that stand still (the gateway, the board's frame, the water tank) are baked
 * into the same meshes after the kit has given them their colliders.
 *
 * All positions are in the gym frame (frame.ts): `at(f, r, y)`.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { glow } from '../../materials';
import { Sculpt, paintMaterial } from '../../props';
import { BOT, BOXES, COURT, LANE, RACK, RIG, at } from './frame';
import type { GroundText } from './groundtext';
import { Signals } from './signals';

const Y = PALETTE.accent3;
const T = PALETTE.trim;
const TL = PALETTE.trimLight;
const H = PALETTE.hull;
const SH = PALETTE.hullShade;
const FLOOR = PALETTE.groundDark;
const WHITE = '#ffffff';

/** Adds a solid box to the physics world: centre (f, r), from y0 to y1, half-sizes along f and r. */
export type Solid = (f: number, r: number, y0: number, y1: number, halfF: number, halfR: number, friction?: number) => void;
/** Adds a solid upright post. */
export type Pole = (f: number, r: number, radius: number, height: number) => void;

const _m = new THREE.Matrix4();

export class Scenery {
  /** Lit, shadow-casting parts. */
  readonly paint = new Sculpt();
  /** Lit floor markings: no shadows of their own. */
  readonly ground = new Sculpt();
  readonly signals = new Signals();
  private readonly glows = new Map<THREE.Material, Sculpt>();
  private readonly meshes: THREE.Mesh[] = [];
  private readonly built = new Map<THREE.Material, THREE.Mesh>();
  private solid: THREE.Mesh | null = null;

  /** The merged mesh of lit, shadow-casting paint, once built. */
  get structures(): THREE.Mesh | null {
    return this.solid;
  }

  /** The merged mesh of one glow colour, once built (see `glow`). */
  glowMesh(color: string, intensity = 1.7): THREE.Mesh | null {
    return this.built.get(glow(color, intensity)) ?? null;
  }

  /** The merged self-lit geometry of one glow colour. Parts added to it should be white. */
  glow(color: string, intensity = 1.7): Sculpt {
    return this.forMaterial(glow(color, intensity));
  }

  private forMaterial(material: THREE.Material): Sculpt {
    let sculpt = this.glows.get(material);
    if (!sculpt) {
      sculpt = new Sculpt();
      this.glows.set(material, sculpt);
    }
    return sculpt;
  }

  /**
   * Move the plain meshes of a kit prop that already stands where it belongs into the merged
   * geometry. Its colliders, labels and screens are untouched.
   */
  bake(object: THREE.Object3D, frame: THREE.Object3D): void {
    object.updateWorldMatrix(true, true);
    const paint = paintMaterial();
    const taken: THREE.Mesh[] = [];
    object.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh) return;
      const material = node.material as THREE.Material | THREE.Material[];
      if (Array.isArray(material)) return;
      const plainGlow = material instanceof THREE.MeshBasicMaterial && !material.map && !material.transparent && !material.polygonOffset;
      if (material === paint || plainGlow) taken.push(node);
    });
    for (const mesh of taken) {
      _m.copy(frame.matrixWorld).invert().multiply(mesh.matrixWorld);
      // The geometry belongs to the kit's shared cache: merge a copy.
      const copy = mesh.geometry.clone().applyMatrix4(_m);
      const material = mesh.material as THREE.Material;
      (material === paint ? this.paint : this.forMaterial(material)).add(copy, null);
      mesh.removeFromParent();
    }
  }

  /** Create the merged meshes inside `frame`. Call once, after everything was added. */
  build(frame: THREE.Object3D): void {
    const paint = paintMaterial();
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, cast: boolean): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'gym-static';
      mesh.castShadow = cast;
      mesh.receiveShadow = material === paint;
      frame.add(mesh);
      this.meshes.push(mesh);
      return mesh;
    };
    this.solid = add(this.paint.build(), paint, true);
    add(this.ground.build(), paint, false);
    for (const [material, sculpt] of this.glows) this.built.set(material, add(sculpt.build(), material, false));
    frame.add(this.signals.build());
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    this.meshes.length = 0;
    this.glows.clear();
    this.built.clear();
    this.solid = null;
    this.signals.dispose();
  }
}

/* -------------------------------------------------------------------- lane */

export function buildLane(k: Scenery, text: GroundText, solid: Solid): void {
  const { r: R, half, home, nose, length, buffer, mark } = LANE;
  const f0 = home + nose;
  const from = mark - 2.6;
  k.ground.box(half * 2, 0.02, buffer - from, FLOOR, { p: at((from + buffer) / 2, R, 0.012) });

  // Low light rails: like the kit's light strips they are only a few centimetres high and have no collider.
  const railFrom = home - 2;
  for (const side of [-1, 1]) {
    const r = R + side * (half + 0.14);
    k.ground.box(0.28, 0.08, buffer - railFrom, T, { p: at((railFrom + buffer) / 2, r, 0.04) });
    k.glow(Y).box(0.1, 0.03, buffer - railFrom - 0.4, WHITE, { p: at((railFrom + buffer) / 2, r, 0.09) });
    for (let d = 5; d <= length; d += 5) k.signals.box(`sled${d}`, 0.46, 0.07, 0.46, r, 0.115, -(f0 + d));
  }

  k.ground.box(half * 2, 0.02, 0.3, H, { p: at(f0, R, 0.03) });
  for (let d = 5; d < length; d += 5) k.ground.box(half * 2, 0.02, 0.16, H, { p: at(f0 + d, R, 0.03) });
  const cells = 8;
  const cell = (half * 2) / cells;
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < cells; i++) {
      k.ground.box(cell, 0.02, 0.4, (i + row) % 2 === 0 ? Y : T, { p: at(f0 + length + 0.2 + row * 0.4, R - half + (i + 0.5) * cell, 0.03) });
    }
  }
  for (let d = 5; d <= length; d += 5) text.add(String(d), f0 + d, R - half - 1.25, 1.1, 0.62);
  text.add('SLED PUSH', (mark + 1.8 + home - nose) / 2, R, 1.45, 0.36);

  // Crash pad at the far end; the chalkboard stands right behind it.
  const depth = 1.8;
  const fc = buffer + depth / 2;
  k.paint.box(half * 2 - 0.4, 1.0, depth, H, { p: at(fc, R, 0.5) });
  k.paint.box(half * 2 - 0.3, 0.12, depth + 0.1, T, { p: at(fc, R, 1.06) });
  k.paint.box(half * 2 - 0.3, 0.16, depth + 0.1, T, { p: at(fc, R, 0.08) });
  const blocks = 6;
  const width = (half * 2 - 0.8) / blocks;
  for (let i = 0; i < blocks; i++) {
    k.paint.box(width - 0.08, 0.66, 0.1, i % 2 === 0 ? Y : T, { p: at(buffer - 0.03, R - half + 0.4 + (i + 0.5) * width, 0.56) });
  }
  solid(fc, R, 0, 1.12, depth / 2, half - 0.2);
}

/* ------------------------------------------------------------------- court */

export function buildCourt(k: Scenery, text: GroundText, solid: Solid): void {
  const { r: R, half, start, lines, overrun } = COURT;
  const from = start - 3.6;
  const to = start + lines[lines.length - 1] + overrun;
  k.ground.box(half * 2 + 0.5, 0.02, to - from, FLOOR, { p: at((from + to) / 2, R, 0.012) });
  for (const side of [-1, 1]) k.ground.box(0.14, 0.02, to - from - 0.4, H, { p: at((from + to) / 2, R + side * half, 0.03) });
  for (const d of [0, ...lines]) {
    k.ground.box(half * 2, 0.02, 0.56, H, { p: at(start + d, R, 0.03) });
    k.signals.box(`line${d}`, half * 2 - 0.4, 0.03, 0.26, R, 0.056, -(start + d));
    if (d > 0) text.add(String(d), start + d, R + half + 2, 1.1, 0.62);
  }
  text.add('SHUTTLE RUN', start - 5.2, R, 1.3, 0.36);

  // Crash pad: whoever arrives at the last line too fast stops here instead of out on the regolith.
  const depth = 1.2;
  const fc = to + depth / 2;
  k.paint.box(half * 2, 1.3, depth, H, { p: at(fc, R, 0.65) });
  k.paint.box(half * 2 + 0.1, 0.12, depth + 0.1, T, { p: at(fc, R, 1.36) });
  k.paint.box(half * 2 + 0.1, 0.16, depth + 0.1, T, { p: at(fc, R, 0.08) });
  const blocks = 8;
  const width = (half * 2 - 0.3) / blocks;
  for (let i = 0; i < blocks; i++) {
    k.paint.box(width - 0.08, 0.9, 0.1, i % 2 === 0 ? Y : T, { p: at(to - 0.03, R - half + 0.15 + (i + 0.5) * width, 0.7) });
  }
  solid(fc, R, 0, 1.42, depth / 2, half);
}

/* ------------------------------------------------------------------- boxes */

export function buildBoxes(k: Scenery, text: GroundText, solid: Solid): void {
  const { r: R, half, from, length, heights } = BOXES;
  heights.forEach((h, i) => {
    const fa = from + i * length;
    const fc = fa + length / 2;
    const below = i === 0 ? 0 : heights[i - 1];
    k.paint.box(half * 2, h, length, H, { p: at(fc, R, h / 2) });
    k.paint.box(half * 2 + 0.08, 0.2, length + 0.08, T, { p: at(fc, R, 0.1) });
    k.paint.box(half * 2 + 0.06, 0.1, length + 0.06, T, { p: at(fc, R, h - 0.05) });
    k.paint.box(half * 2 - 0.3, 0.03, length - 0.3, SH, { p: at(fc, R, h + 0.006) });
    // Yellow lip on the edge you hop up to, and one chevron more on every riser.
    k.paint.box(half * 2 + 0.1, 0.16, 0.22, Y, { p: at(fa + 0.05, R, h - 0.08) });
    const middle = (below + h - 0.16) / 2;
    for (let c = 0; c <= i; c++) {
      const x = R + (c - i / 2) * 1.0;
      for (const side of [-1, 1]) {
        k.paint.box(0.44, 0.11, 0.05, Y, { p: at(fa - 0.03, x + side * 0.15, middle), r: [0, 0, -side * 0.78] });
      }
    }
    for (const side of [-1, 1]) k.paint.box(0.05, 0.14, length - 0.5, Y, { p: at(fc, R + side * (half + 0.01), h - 0.32) });
    solid(fc, R, 0, h, length / 2, half, 0.95);
  });
  text.add('HOP', from - 2.3, R, 1.3, 0.5);
}

/* --------------------------------------------------------------------- rig */

/** Height of the upper arm, which the banner hangs under. */
const RIG_UPPER_Y = RIG.bannerY + 1.15;

export function buildRig(k: Scenery, solid: Solid): void {
  const { f: F, r: R, height: Ht, armY, bagReach } = RIG;
  const top = Ht - 1.4;

  // No plinth: a swinging bag must find nothing at its own height to come to rest on.
  k.ground.box(1.5, 0.06, 1.5, T, { p: at(F, R, 0.03) });
  k.paint.box(0.86, 0.5, 0.86, T, { p: at(F, R, 0.25) });
  k.paint.box(0.66, top - 0.5, 0.66, Y, { p: at(F, R, (top + 0.5) / 2) });
  for (let y = 2.9; y < top - 0.5; y += 2.5) k.paint.box(0.8, 0.2, 0.8, T, { p: at(F, R, y) });
  // Kept slim so the chase camera treats the mast as a pole and does not lunge past it.
  solid(F, R, 0, top, 0.36, 0.36);
  for (let y = 1.3; y < armY - 0.4; y += 0.42) k.paint.box(0.46, 0.06, 0.1, H, { p: at(F - 0.37, R, y) });

  const arm = (y: number, reach: number, thick: number): void => {
    k.paint.box(reach * 2, thick, thick + 0.06, Y, { p: at(F, R, y) });
    for (const side of [-1, 1]) {
      k.paint.box(0.16, thick + 0.12, thick + 0.16, T, { p: at(F, R + side * reach, y) });
      k.paint.beam(at(F, R + side * 0.33, y - 1.6), at(F, R + side * 1.8, y - thick / 2), 0.14, 0.14, T);
    }
  };
  arm(armY, bagReach + 0.55, 0.34);
  for (const side of [-1, 1]) k.paint.box(0.22, 0.24, 0.22, T, { p: at(F, R + side * bagReach, armY - 0.28) });
  arm(RIG_UPPER_Y, 4.1, 0.3);

  // Gym rings and a climbing rope from the ends of the upper arm, well above the rover.
  for (const dr of [3.2, 3.9]) {
    k.paint.box(0.05, 1.5, 0.05, T, { p: at(F, R + dr, RIG_UPPER_Y - 0.9) });
    k.paint.torus(0.24, 0.045, 5, 10, H, { p: at(F, R + dr, RIG_UPPER_Y - 1.86), r: [0, Math.PI / 2, 0] });
  }
  k.paint.cyl(0.07, 0.07, 3.4, 6, H, { p: at(F, R - 3.6, RIG_UPPER_Y - 1.85) });
  for (let i = 0; i < 3; i++) k.paint.cyl(0.11, 0.11, 0.12, 6, T, { p: at(F, R - 3.6, RIG_UPPER_Y - 1.2 - i * 0.95) });

  // Crow's nest, lamp and pennant: the part that shows above everything else.
  k.paint.box(1.5, 0.12, 1.5, T, { p: at(F, R, top) });
  for (const [df, dr] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    k.paint.box(0.08, 0.6, 0.08, H, { p: at(F + df * 0.68, R + dr * 0.68, top + 0.36) });
  }
  for (const d of [-1, 1]) {
    k.paint.box(1.44, 0.07, 0.07, Y, { p: at(F + d * 0.68, R, top + 0.66) });
    k.paint.box(0.07, 0.07, 1.44, Y, { p: at(F, R + d * 0.68, top + 0.66) });
  }
  k.paint.cyl(0.07, 0.11, 1.1, 6, TL, { p: at(F, R, top + 0.6) });
  const lamp = new THREE.OctahedronGeometry(0.46, 0);
  lamp.scale(1, 1.3, 1);
  k.glow(Y, 2).add(lamp, WHITE, { p: at(F, R, Ht - 0.4) });
  const a = at(F, R + 0.1, top + 1.05);
  const b = at(F, R + 0.1, top + 0.45);
  const c = at(F, R + 1.5, top + 0.75);
  k.paint.tri(a, b, c, Y).tri(a, c, b, Y);
}

/* -------------------------------------------------------------------- rack */

export function buildRack(k: Scenery, solid: Solid): void {
  const { f: F, r: R, length: L } = RACK;
  k.paint.box(0.4, 1.5, L, H, { p: at(F, R, 0.75) });
  k.paint.box(0.52, 0.2, L + 0.12, T, { p: at(F, R, 0.1) });
  k.paint.box(0.52, 0.1, L + 0.12, T, { p: at(F, R, 1.5) });
  const bays = 4;
  for (let i = 0; i < bays; i++) {
    const f = F - L / 2 + ((i + 0.5) * L) / bays;
    k.paint.box(0.05, 0.86, L / bays - 0.5, i % 2 === 0 ? Y : SH, { p: at(f, R - 0.21, 0.82) });
    // Foil towels drying over the top.
    if (i > 0) {
      k.paint.box(0.5, 0.05, 0.8, PALETTE.foil, { p: at(f - L / bays / 2, R, 1.58) });
      k.paint.box(0.04, 0.5 + (i % 2) * 0.14, 0.8, PALETTE.foil, { p: at(f - L / bays / 2, R - 0.25, 1.33 - (i % 2) * 0.07) });
    }
  }
  solid(F, R, 0, 1.55, L / 2, 0.2);

  const mat = 4.2;
  k.ground.box(mat, 0.02, L, FLOOR, { p: at(F, R - 0.3 - mat / 2, 0.012) });
  for (const d of [-1, 1]) k.ground.box(mat, 0.02, 0.14, Y, { p: at(F + (d * L) / 2, R - 0.3 - mat / 2, 0.03) });
  k.ground.box(0.14, 0.02, L, Y, { p: at(F, R - 0.3 - mat, 0.03) });
}

/* --------------------------------------------------------------------- bot */

/** The trainer: a barrel-chested bot with a sweatband, a clipboard and a whistle. About 2.2 m tall. */
export function buildBot(k: Scenery, pole: Pole, facing: number): void {
  const xf = { p: at(BOT.f, BOT.r), r: [0, facing, 0] as const };
  const s = k.paint.push(xf);
  s.box(1.0, 0.36, 1.2, T, { p: [0, 0.18, 0] });
  for (const side of [-1, 1]) s.box(0.12, 0.26, 0.9, TL, { p: [side * 0.52, 0.18, 0] });
  s.cyl(0.6, 0.6, 0.14, 8, Y, { p: [0, 0.45, 0] });
  s.cyl(0.5, 0.58, 1.0, 8, H, { p: [0, 0.98, 0] });
  s.box(0.46, 0.3, 0.05, Y, { p: [0, 1.08, -0.5] });
  s.cyl(0.14, 0.14, 0.14, 6, T, { p: [0, 1.53, 0] });
  s.box(0.86, 0.56, 0.66, H, { p: [0, 1.86, 0] });
  s.box(0.7, 0.26, 0.05, T, { p: [0, 1.88, -0.33] });
  s.box(0.9, 0.12, 0.7, Y, { p: [0, 2.07, 0] });
  s.cyl(0.02, 0.03, 0.4, 4, T, { p: [0.28, 2.34, 0.1] });
  // One arm up with the whistle, the other holding the clipboard.
  s.beam([-0.56, 1.3, 0], [-0.92, 1.72, -0.32], 0.14, 0.14, T);
  s.ball(0.13, 6, 4, H, { p: [-0.94, 1.76, -0.34] });
  s.box(0.2, 0.1, 0.1, Y, { p: [-0.84, 1.82, -0.46] });
  s.beam([0.56, 1.3, 0], [0.62, 1.0, -0.46], 0.14, 0.14, T);
  s.box(0.5, 0.62, 0.05, H, { p: [0.5, 1.08, -0.6], r: [0.5, 0, 0] });
  s.box(0.2, 0.08, 0.07, Y, { p: [0.5, 1.33, -0.47], r: [0.5, 0, 0] });
  s.pop();
  const eyes = k.glow(PALETTE.accent2, 1.6).push(xf);
  for (const side of [-1, 1]) eyes.box(0.15, 0.12, 0.04, WHITE, { p: [side * 0.17, 1.89, -0.36] });
  eyes.pop();
  pole(BOT.f, BOT.r, 0.62, 2.1);
}

/* ------------------------------------------------------------------- plaza */

/** The gym's mark on the floor where the three ways in meet: a dumbbell in a ring of dashes. */
export function buildPlaza(k: Scenery, f: number, r: number): void {
  const dashes = 16;
  for (let i = 0; i < dashes; i++) {
    const a = (i / dashes) * Math.PI * 2;
    k.ground.box(1.05, 0.02, 0.24, Y, { p: at(f + Math.cos(a) * 4.3, r + Math.sin(a) * 4.3, 0.03), r: [0, -a + Math.PI / 2, 0] });
  }
  k.ground.box(3.3, 0.02, 0.32, T, { p: at(f, r, 0.03) });
  for (const side of [-1, 1]) {
    k.ground.box(0.5, 0.02, 2, T, { p: at(f, r + side * 1.75, 0.03) });
    k.ground.box(0.4, 0.02, 1.36, T, { p: at(f, r + side * 2.3, 0.03) });
  }
}

/* ------------------------------------------------------------------- lamps */

/** Height of a yard lamp, the top of the foot block it stands on, and how its lantern glows. */
export const LAMP = { height: 4.4, foot: 0.24, radius: 0.12, color: Y, glow: 1.9 } as const;

/**
 * A yard lamp at (f, r): drawn into the merged paint and the LAMP glow. It gets no collider
 * here: the zone gives each lamp its own, so that it can be knocked over (see gym.ts).
 */
export function buildLamp(k: Scenery, f: number, r: number): void {
  const Hl = LAMP.height;
  k.paint.box(0.46, LAMP.foot, 0.46, T, { p: at(f, r, LAMP.foot / 2) });
  k.paint.cyl(0.06, 0.085, Hl - 0.6, 6, TL, { p: at(f, r, LAMP.foot + (Hl - 0.6) / 2) });
  k.paint.cyl(0.14, 0.4, 0.17, 8, H, { p: at(f, r, Hl - 0.02) });
  k.paint.cyl(0.43, 0.43, 0.045, 8, T, { p: at(f, r, Hl - 0.115) });
  k.glow(LAMP.color, LAMP.glow).cyl(0.21, 0.16, 0.25, 8, WHITE, { p: at(f, r, Hl - 0.26) });
}
