/**
 * The horizon closing, seen from under it: all the light there is left of the disc and the sky,
 * as a ring overhead. It starts as wide as the gap the rover fell through and as broad as the
 * disc's burning edge; as the fall goes on it is squeezed thinner, wavers, and draws in to a
 * point. The stars' light goes with it, smeared into arcs round the ring, inside it and out,
 * that lengthen as they are drawn in.
 *
 * Geometry of its own, not the sky's or the disc's: one flat mesh, drawn additively with a
 * colour per vertex (plan.ts `lightMaterial`). The colours never change; `set` writes the
 * corners where they belong (some 1500 of them, into one buffer that is there from the start)
 * and the material's opacity is how bright it all is.
 *
 * WHERE IT HANGS. In the well, over the rover, and whoever shows it carries it away upward
 * (descent.ts, plan.ts `RING`): the rover hangs where it is, and it is the ring that goes. To
 * the eye that is the rover falling away from it.
 *
 * HOW IT CLOSES. Being carried off alone takes it from all round the view to a ring overhead
 * in the first half second; so its own radius holds at first and goes faster and faster
 * after, which to the eye is a steady drawing in to a point.
 */
import * as THREE from 'three';
import { DISC, HOLE_RADIUS } from '../layout';
import { GOLD, PALE_GOLD, RING, WELL, WHITE, clamp01, lightMaterial, rng, smooth, upNormals } from './plan';

const TAU = Math.PI * 2;
/** Corners round the ring, and its four rows: soft edge, bright, bright, soft edge. */
const AROUND = 96;
const ROWS = 4;
/** The stars' arcs, and the pieces of each. */
const ARCS = 68;
const PIECES = 6;
/** The middle of the ring's band at its widest, metres: the gap between the hole's sphere and the disc's edge, as the rover fell through it. */
const RADIUS = (HOLE_RADIUS + 1.3 + DISC.inner) / 2 - 1.2;

export interface Horizon {
  readonly mesh: THREE.Mesh;
  /**
   * Draw it `closed` (0: as wide as the gap … 1: a point, and gone), `gain` bright (0 … 1), as
   * it wavers at `time` seconds.
   */
  set(closed: number, gain: number, time: number): void;
  dispose(): void;
}

export function makeHorizon(): Horizon {
  const random = rng(120071);
  const ringCorners = (AROUND + 1) * ROWS;
  const arcCorners = ARCS * (PIECES + 1) * 2;
  const positions = new Float32Array((ringCorners + arcCorners) * 3);
  const colors = new Float32Array((ringCorners + arcCorners) * 3);
  const index: number[] = [];

  /* ---------------------------------------------------------------- ring */
  const cos = new Float32Array(AROUND + 1);
  const sin = new Float32Array(AROUND + 1);
  const hot = new THREE.Color(PALE_GOLD);
  const white = new THREE.Color(WHITE);
  const tint = new THREE.Color();
  for (let i = 0; i <= AROUND; i++) {
    const a = (i / AROUND) * TAU;
    cos[i] = Math.cos(a);
    sin[i] = Math.sin(a);
    // One side of a disc that turns is the brighter: whiter and stronger there, gold on the far side.
    const side = 0.5 + 0.5 * Math.cos(a - 0.9);
    tint.copy(hot).lerp(white, 0.55 * side).multiplyScalar(1.15 + 1.25 * side);
    for (let row = 0; row < ROWS; row++) {
      const at = (i * ROWS + row) * 3;
      const lit = row === 1 || row === 2 ? 1 : 0;
      colors[at] = tint.r * lit;
      colors[at + 1] = tint.g * lit;
      colors[at + 2] = tint.b * lit;
    }
    if (i === AROUND) continue;
    for (let row = 0; row + 1 < ROWS; row++) {
      const a0 = i * ROWS + row;
      const b0 = (i + 1) * ROWS + row;
      index.push(a0, b0, b0 + 1, a0, b0 + 1, a0 + 1);
    }
  }

  /* ---------------------------------------------------------------- arcs */
  /** Per arc: where it is round the ring, how long (radians), how far from the ring (1: on it), how thick, how fast it creeps round. */
  const arcAngle = new Float32Array(ARCS);
  const arcSpan = new Float32Array(ARCS);
  const arcReach = new Float32Array(ARCS);
  const arcThick = new Float32Array(ARCS);
  const arcCreep = new Float32Array(ARCS);
  const starTints = [new THREE.Color(WHITE), new THREE.Color(PALE_GOLD), new THREE.Color(GOLD), new THREE.Color('#dfe8ff')];
  for (let n = 0; n < ARCS; n++) {
    arcAngle[n] = random() * TAU;
    arcSpan[n] = 0.035 + random() * 0.11;
    // Two in three outside the ring, the rest inside it: the sky is seen through the ring as well as round it.
    arcReach[n] = random() < 0.66 ? 1.14 + random() * 0.95 : 0.3 + random() * 0.58;
    arcThick[n] = 0.07 + random() * 0.16;
    arcCreep[n] = (random() - 0.5) * 0.5;
    const star = starTints[Math.floor(random() * starTints.length) % starTints.length];
    const bright = 0.55 + random() * 1.3;
    const first = ringCorners + n * (PIECES + 1) * 2;
    for (let p = 0; p <= PIECES; p++) {
      // Each arc comes up out of nothing at one end and goes at the other.
      const lit = Math.sin((p / PIECES) * Math.PI) * bright;
      for (let edge = 0; edge < 2; edge++) {
        const at = (first + p * 2 + edge) * 3;
        colors[at] = star.r * lit;
        colors[at + 1] = star.g * lit;
        colors[at + 2] = star.b * lit;
      }
      if (p === PIECES) continue;
      const k = first + p * 2;
      index.push(k, k + 2, k + 3, k, k + 3, k + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(positions, 3);
  position.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // Light has no facing. Without normals, though, this would be a program of its own, compiled at the cut to the ring.
  geometry.setAttribute('normal', new THREE.BufferAttribute(upNormals(ringCorners + arcCorners), 3));
  geometry.setIndex(index);
  const material = lightMaterial();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'fall-horizon';
  mesh.position.set(WELL.x, WELL.y + RING.near, WELL.z);
  // Its corners move every frame it is shown: no bounds are worth keeping.
  mesh.frustumCulled = false;
  mesh.visible = false;

  return {
    mesh,
    set(closed, gain, time) {
      const shown = gain > 0.004 && closed < 1;
      mesh.visible = shown;
      if (!shown) return;
      material.opacity = clamp01(gain);
      const c = clamp01(closed);
      // Drawn in slowly at first and faster after (see the header); thinner all the while.
      const radius = RADIUS * (1 - Math.pow(Math.min(1, c / 0.94), 1.85));
      const width = 0.22 + 6.4 * (1 - smooth(c / 0.8));
      const soft = 0.35 + 0.5 * width;
      // It wavers the more the tighter it is drawn.
      const waver = 0.012 + 0.2 * c * c;
      for (let i = 0; i <= AROUND; i++) {
        const a = (i / AROUND) * TAU;
        // (The same at both ends of the round: every term turns a whole number of times.)
        const w = 1 + waver * (0.55 * Math.sin(3 * a + 4.1 * time) + 0.3 * Math.sin(7 * a - 6.3 * time + 1.3) + 0.15 * Math.sin(13 * a + 9.7 * time + 4));
        const mid = radius * w;
        const inner = Math.max(0, mid - width / 2);
        const outer = mid + width / 2;
        const at = i * ROWS * 3;
        const x = cos[i];
        const z = sin[i];
        const r0 = Math.max(0, inner - soft);
        positions[at] = x * r0;
        positions[at + 2] = z * r0;
        positions[at + 3] = x * inner;
        positions[at + 5] = z * inner;
        positions[at + 6] = x * outer;
        positions[at + 8] = z * outer;
        positions[at + 9] = x * (outer + soft);
        positions[at + 11] = z * (outer + soft);
      }
      // The stars: drawn towards the ring, longer and finer, as it closes.
      const drawn = 1 - 0.82 * c;
      const stretch = 1 + 6 * c;
      for (let n = 0; n < ARCS; n++) {
        const r = Math.max(0.05, radius * (1 + (arcReach[n] - 1) * drawn));
        const half = (arcThick[n] * (1 - 0.55 * c) + 0.02) / 2;
        const from = arcAngle[n] + arcCreep[n] * time * (0.4 + c);
        const span = arcSpan[n] * stretch;
        const first = ringCorners + n * (PIECES + 1) * 2;
        for (let p = 0; p <= PIECES; p++) {
          const a = from + (p / PIECES) * span;
          const x = Math.cos(a);
          const z = Math.sin(a);
          const at = (first + p * 2) * 3;
          positions[at] = x * Math.max(0, r - half);
          positions[at + 2] = z * Math.max(0, r - half);
          positions[at + 3] = x * (r + half);
          positions[at + 5] = z * (r + half);
        }
      }
      position.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
