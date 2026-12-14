/**
 * The bug itself: a small six-legged thing made of code. Its feelers are a pair of angle
 * brackets, and on its back it carries the semicolon somebody forgot. At large its lights are
 * red and it glitches: every second or so it tears sideways for a few frames and goes dark.
 * Filed, it turns teal and sits still.
 *
 * It is drawn UNLIT, body and all, and on purpose twice over. It is what a glitch looks like:
 * the one thing on the moon the sun does not shade, as if the renderer had forgotten it. And
 * it makes a bug ONE draw call, which matters here: the moon stood at its limit of draw calls
 * before anything lived on it. So there is one mesh, no shadow pass (a dark disc under it
 * stands in for the shadow) and no program of its own: the material is the kind the moon's
 * lamps are drawn with, colours in the vertices, brighter than white where they should bloom.
 * Every bug shares the four geometries of the kit below (at large and filed, each in the two
 * halves of a step). The far-cull hides a bug like any other small thing, and its place sleeps
 * while the rover is far.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { Mold, hdrGain } from '../../scatter/shared';
import { FIXED, WILD } from './bugs';

/** Scale of the whole bug: about 1.3 m from nose to tail, feelers 1.2 m up. Small beside the rover, large enough to pick out from a road. */
const SIZE = 1.4;
/** Where the three pairs of legs leave the body, front to back. */
const LEGS = [-0.2, 0.03, 0.26] as const;
/** Seconds a filed bug takes to swell and settle, and a poked one to hop. */
const POP = 0.45;
const HOP = 0.4;

type Step = readonly [THREE.BufferGeometry, THREE.BufferGeometry];

export interface CritterKit {
  /** The bug at large and filed, each with its legs in the two halves of a step. */
  readonly wild: Step;
  readonly fixed: Step;
  /** The self-lit material of the hunt: colours are the vertices' own. The board's lamps use it too. */
  readonly light: THREE.MeshBasicMaterial;
  dispose(): void;
}

function mold(filed: boolean, pose: 0 | 1): THREE.BufferGeometry {
  const m = new Mold();
  m.push({ s: SIZE });
  const dark = PALETTE.trim;
  const mid = PALETTE.trimLight;
  // What stands in for its shadow: it casts none. (A hand above the ground: the loop runner
  // crosses the plates of the beacon pads on its line.)
  m.cyl(0.46, 0.46, 0.012, 8, dark, { p: [0, 0.05, 0.03] }, 0.55);
  // Carapace, head and tail.
  m.box(0.46, 0.24, 0.6, dark, { p: [0, 0.36, 0.04] });
  m.box(0.38, 0.05, 0.5, mid, { p: [0, 0.5, 0.04] });
  m.box(0.3, 0.2, 0.22, dark, { p: [0, 0.35, -0.37] });
  m.box(0.26, 0.16, 0.18, mid, { p: [0, 0.31, 0.42] });
  // Six legs, hip to knee and knee to foot. They step as two tripods: in each half of a step
  // the feet of one are forward and the feet of the other back.
  LEGS.forEach((z, i) => {
    for (const side of [-1, 1]) {
      const lead = (i + (side > 0 ? 1 : 0) + pose) % 2 === 0 ? 0.08 : -0.08;
      m.beam([side * 0.2, 0.32, z], [side * 0.43, 0.46, z + lead * 0.4], 0.05, 0.05, mid);
      m.beam([side * 0.43, 0.46, z + lead * 0.4], [side * 0.52, 0.02, z + lead], 0.04, 0.04, dark, 1.3);
    }
  });

  // Its lights.
  const tint = filed ? FIXED : WILD;
  const gain = hdrGain(tint, filed ? 1.45 : 1.7);
  for (const side of [-1, 1]) {
    // Eyes.
    m.box(0.07, 0.07, 0.04, filed ? PALETTE.hull : PALETTE.accent3, { p: [side * 0.08, 0.38, -0.49] }, filed ? 1.05 : hdrGain(PALETTE.accent3, 1.7));
    // Feelers: an angle bracket either side, as code is written.
    m.beam([side * 0.1, 0.5, -0.36], [side * 0.3, 0.68, -0.36], 0.05, 0.05, tint, gain);
    m.beam([side * 0.3, 0.68, -0.36], [side * 0.1, 0.86, -0.36], 0.05, 0.05, tint, gain);
    // A line of light down each flank, which is what shows of it from the side.
    m.box(0.03, 0.05, 0.5, tint, { p: [side * 0.236, 0.4, 0.04] }, gain);
  }
  // On its back, a semicolon: the one that was missing. It reads from behind, where the camera rides.
  m.box(0.12, 0.02, 0.12, tint, { p: [0, 0.535, -0.1] }, gain);
  m.box(0.12, 0.02, 0.12, tint, { p: [0, 0.535, 0.1] }, gain);
  m.box(0.06, 0.02, 0.13, tint, { p: [-0.04, 0.535, 0.21], r: [0, 0.5, 0] }, gain);
  return m.build();
}

/** The geometries and the material every bug of the hunt shares. Made once, with the hunt. */
export function makeCritterKit(): CritterKit {
  const wild: Step = [mold(false, 0), mold(false, 1)];
  const fixed: Step = [mold(true, 0), mold(true, 1)];
  const light = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  return {
    wild,
    fixed,
    light,
    dispose() {
      for (const geometry of [...wild, ...fixed]) geometry.dispose();
      light.dispose();
    },
  };
}

export class Critter {
  /** Stands on the ground where the bug is: whoever owns the bug sets its position and facing (front is -Z). */
  readonly object = new THREE.Group();
  /** The bug as it is drawn; the glitch, the bob and the hop move it inside the bug's own place. */
  private readonly mesh: THREE.Mesh;
  private filed = false;
  private moving = false;
  private hung = false;
  private pose = 0;
  private seed: number;
  private readonly phase: number;
  /** Seconds to the next glitch, seconds left of the one in progress, and how it tears. */
  private glitchIn: number;
  private glitchFor = 0;
  private kick = 0;
  private stretch = 1;
  private pop = 0;
  private hop = 0;

  /** `still`: the visitor asked for reduced motion, so nothing flickers, tears or bobs. */
  constructor(
    private readonly kit: CritterKit,
    seed: number,
    private readonly still: boolean,
  ) {
    this.seed = seed >>> 0;
    this.phase = this.random() * Math.PI * 2;
    this.glitchIn = 0.4 + this.random() * 1.6;
    this.object.name = 'bug';
    this.mesh = new THREE.Mesh(kit.wild[0], kit.light);
    this.object.add(this.mesh);
  }

  /** The bug's own run of numbers, so that no two glitch in step. */
  private random(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** At large or filed. `celebrate`: it was caught this moment, and swells as it settles. */
  setFiled(filed: boolean, celebrate = false): void {
    this.filed = filed;
    if (filed) this.moving = false;
    this.pose = 0;
    this.mesh.geometry = (filed ? this.kit.fixed : this.kit.wild)[0];
    this.mesh.visible = true;
    this.pop = celebrate && !this.still ? POP : 0;
  }

  /** It is running: its legs step and it bounces. */
  setMoving(moving: boolean): void {
    this.moving = moving;
  }

  /** It has frozen where it stands, as a program does: it glitches several times a second. */
  setHung(hung: boolean): void {
    this.hung = hung;
  }

  /** A filed bug's answer to the interact key: one small hop. */
  poke(): void {
    if (!this.still) this.hop = HOP;
  }

  update(dt: number, elapsed: number): void {
    const mesh = this.mesh;
    let lift = 0;
    if (this.hop > 0) {
      this.hop = Math.max(0, this.hop - dt);
      lift = Math.sin((1 - this.hop / HOP) * Math.PI) * 0.35;
    }
    let swell = 1;
    if (this.pop > 0) {
      this.pop = Math.max(0, this.pop - dt);
      swell = 1 + 0.4 * Math.sin((1 - this.pop / POP) * Math.PI);
    }

    // The legs step whenever it runs: that is where it is, not decoration.
    const pose = this.moving ? Math.floor(elapsed * 11 + this.phase) & 1 : 0;
    if (pose !== this.pose) {
      this.pose = pose;
      mesh.geometry = (this.filed ? this.kit.fixed : this.kit.wild)[pose];
    }

    if (this.filed || this.still) {
      mesh.position.set(0, lift, 0);
      mesh.rotation.y = 0;
      mesh.scale.setScalar(swell);
      mesh.visible = true;
      return;
    }

    this.glitchIn -= dt;
    if (this.glitchIn <= 0) {
      this.glitchIn = this.hung ? 0.14 + this.random() * 0.22 : 0.7 + this.random() * 1.7;
      this.glitchFor = 0.07 + this.random() * 0.09;
      this.kick = (this.random() - 0.5) * 0.34;
      this.stretch = 0.72 + this.random() * 0.6;
    }
    let tear = 0;
    let wide = 1;
    let shown = true;
    if (this.glitchFor > 0) {
      this.glitchFor -= dt;
      tear = this.kick;
      wide = this.stretch;
      // It drops out of the picture for a frame or two, as a tearing image does.
      shown = Math.floor(elapsed * 30) % 3 !== 0;
    }
    const bob = this.moving ? Math.abs(Math.sin(elapsed * 17 + this.phase)) * 0.07 : 0.015 + Math.sin(elapsed * 2.3 + this.phase) * 0.015;
    mesh.position.set(tear, lift + bob, 0);
    // Standing, it looks about itself.
    mesh.rotation.y = this.moving ? 0 : Math.sin(elapsed * 1.4 + this.phase) * 0.14;
    mesh.scale.set(wide * swell, swell, swell / wide);
    mesh.visible = shown;
  }
}
