/**
 * Weather, cheaply: dust devils. Two or three pale columns of dust wander the open plain, each
 * round its own patch of ground, well away from every road and from every place.
 *
 * All of them are ONE mesh and one draw call: a soft ribbon per devil, turned to the camera
 * and rewritten in place every frame (a few hundred corners), drawn with the same additive
 * hologram material the beacon pads use, so Mars needs no shader of its own for them and far
 * columns fade into the haze. They touch nothing: the rover drives straight through.
 *
 * Three on the top tier, two on medium, none on low. With reduced motion they drift at a third
 * of the pace and neither sway nor swirl.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import { holo } from '../../materials';
import type { GameContext } from '../../../types';
import type { Site } from '../../scatter/shared';
import type { Fence } from './fence';

const DEVILS = 3;
/** Corners up a column and across it. */
const ROWS = 15;
const COLS = 7;
/** A devil's patch: no nearer than this to another's, and its centre this far from any road's edge at the least. */
const APART = 85;
const ROAD_AWAY = 24;
/** It wanders at most this far from the middle of its patch, and needs at least this much room to exist. */
const WANDER = 30;
const ROOM = 14;
/** Colour of sunlit dust, and how much of it one layer adds: kept low, a column must never bloom. */
const DUST = '#f0c090';
const OPACITY = 0.22;

interface Devil {
  /** Middle of its patch and how far it strays from it. */
  x: number;
  z: number;
  reach: number;
  height: number;
  /** Radius at the foot and at the top. */
  foot: number;
  top: number;
  phase: number;
  /** Radians per second round its patch. */
  turn: number;
  /** Where it is now. */
  px: number;
  pz: number;
}

export interface Weather {
  /** Where each devil is right now (the object is live), and how many are drawn. */
  readonly devils: readonly { readonly px: number; readonly pz: number; readonly x: number; readonly z: number; readonly reach: number }[];
  readonly active: number;
  applyDetail(detail: number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/**
 * `site` is the fenced site. `avoid` are spots a devil should not sit on top of (the finds).
 * The patches are found, not written down: the roomiest open ground there is, biggest first.
 */
export function createWeather(ctx: GameContext, site: Site, fence: Fence, parent: THREE.Object3D, avoid: readonly { x: number; z: number }[] = []): Weather {
  const terrain = ctx.terrain;
  const world = WORLDS.mars;
  const [cx, cz] = world.center;
  const calm = ctx.reducedMotion;

  /** Metres of free ground round (x, z): to the fence, the roads, the rim and the finds. */
  const room = (x: number, z: number): number => {
    let free = Math.min(fence.gap(x, z), site.roadGap(x, z, ROAD_AWAY + WANDER + 8) - ROAD_AWAY, world.radius - 10 - Math.hypot(x - cx, z - cz));
    for (const spot of avoid) free = Math.min(free, Math.hypot(x - spot.x, z - spot.z) - 16);
    return free;
  };
  const devils: Devil[] = [];
  for (let n = 0; n < DEVILS; n++) {
    let best: { x: number; z: number; free: number } | null = null;
    for (let dz = -world.radius; dz <= world.radius; dz += 6) {
      for (let dx = -world.radius; dx <= world.radius; dx += 6) {
        const x = cx + dx;
        const z = cz + dz;
        if (devils.some((other) => Math.hypot(x - other.x, z - other.z) < APART)) continue;
        const free = Math.min(room(x, z), WANDER + 4);
        if (free >= ROOM && (!best || free > best.free)) best = { x, z, free };
      }
    }
    if (!best) break;
    devils.push({
      x: best.x,
      z: best.z,
      reach: Math.min(WANDER, best.free - 4),
      height: 15 + 3.5 * ((n * 2) % 3),
      foot: 0.55 + 0.1 * n,
      top: 2.5 + 0.45 * ((n + 1) % 3),
      phase: n * 2.4 + 0.7,
      turn: (n % 2 === 0 ? 1 : -1) * (0.15 + 0.03 * n),
      px: best.x,
      pz: best.z,
    });
  }

  const count = devils.length;
  const corners = count * ROWS * COLS;
  const positions = new THREE.BufferAttribute(new Float32Array(Math.max(1, corners) * 3), 3);
  const colors = new THREE.BufferAttribute(new Float32Array(Math.max(1, corners) * 3), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  colors.setUsage(THREE.DynamicDrawUsage);
  const index: number[] = [];
  for (let d = 0; d < count; d++) {
    for (let row = 0; row < ROWS - 1; row++) {
      for (let col = 0; col < COLS - 1; col++) {
        const a = (d * ROWS + row) * COLS + col;
        const b = a + COLS;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  const PER_DEVIL = (ROWS - 1) * (COLS - 1) * 6;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', colors);
  geometry.setIndex(index);
  // The beacon pads' light columns are drawn with exactly this: an additive hologram with
  // per-corner brightness. Sharing its program is what keeps Mars from compiling one.
  const material = holo('#ffffff', OPACITY).clone();
  material.vertexColors = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'mars-dust-devils';
  // They roam the whole map and their corners are in world space: no bound would be right.
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  parent.add(mesh);

  // What never changes: where each row and column sits in a column of unit height and width.
  const rowT = new Float32Array(ROWS);
  for (let row = 0; row < ROWS; row++) rowT[row] = (row / (ROWS - 1)) ** 1.4;
  const colU = new Float32Array(COLS);
  const colEdge = new Float32Array(COLS);
  for (let col = 0; col < COLS; col++) {
    colU[col] = (col / (COLS - 1)) * 2 - 1;
    // Soft sides: a column is thickest through its middle.
    colEdge[col] = (1 - colU[col] * colU[col]) ** 1.5;
  }
  const dust = new THREE.Color(DUST);

  let active = 0;
  const applyDetail = (detail: number): void => {
    active = Math.min(count, detail >= 0.9 ? 3 : detail >= 0.6 ? 2 : 0);
    geometry.setDrawRange(0, active * PER_DEVIL);
    mesh.visible = active > 0;
  };
  applyDetail(ctx.quality.settings.detail);

  let clock = 0;
  const P = positions.array as Float32Array;
  const C = colors.array as Float32Array;

  const pose = (d: number, dt: number): void => {
    const devil = devils[d];
    // Round its patch, now nearer the middle, now nearer the edge: never outside it.
    const s = clock + devil.phase * 17;
    const angle = devil.turn * s + 0.7 * Math.sin(s * 0.043 + devil.phase);
    const out = devil.reach * (0.55 + 0.4 * Math.sin(s * 0.061 + devil.phase * 2));
    const nx = devil.x + Math.cos(angle) * out;
    const nz = devil.z + Math.sin(angle) * out;
    // The top trails behind the foot.
    const vx = dt > 0 ? THREE.MathUtils.clamp((nx - devil.px) / dt, -4, 4) : 0;
    const vz = dt > 0 ? THREE.MathUtils.clamp((nz - devil.pz) / dt, -4, 4) : 0;
    devil.px = nx;
    devil.pz = nz;
    const ground = terrain.heightAt(nx, nz);

    // Turned to the camera about the vertical; faint when the camera is inside it.
    const eye = ctx.camera.position;
    const ex = eye.x - nx;
    const ez = eye.z - nz;
    const distance = Math.hypot(ex, ez) || 1;
    const rx = ez / distance;
    const rz = -ex / distance;
    const near = THREE.MathUtils.smoothstep(distance, 4, 14);

    const sway = calm ? 0 : 1;
    const spin = calm ? 0 : clock * 4.4;
    for (let row = 0; row < ROWS; row++) {
      const t = rowT[row];
      const y = t * devil.height;
      // Narrow at the foot, opening upwards, with a skirt of kicked-up dust on the ground.
      const radius = devil.foot + (devil.top - devil.foot) * t ** 0.8 + 1.1 * Math.exp(-y / 0.7);
      const lean = t ** 1.5 * 0.42;
      const wobble = sway * (0.12 + 0.07 * y);
      const ox = nx - vx * lean + wobble * Math.sin(clock * 0.9 + y * 0.34 + devil.phase);
      const oz = nz - vz * lean + wobble * Math.cos(clock * 0.7 + y * 0.29 + devil.phase * 1.7);
      // Thick near the ground, gone at the top.
      const body = (1 - THREE.MathUtils.smoothstep(t, 0.5, 1)) * (0.8 + 0.4 * Math.exp(-y / 1.6)) * THREE.MathUtils.smoothstep(y, -0.2, 0.5) * near;
      for (let col = 0; col < COLS; col++) {
        const o = ((d * ROWS + row) * COLS + col) * 3;
        const u = colU[col];
        P[o] = ox + rx * u * radius;
        P[o + 1] = ground + y;
        P[o + 2] = oz + rz * u * radius;
        // Bands that climb aslant across the column: it reads as turning.
        const band = 0.62 + 0.38 * Math.sin(y * 1.25 - spin + u * 2.9 + devil.phase);
        const level = body * colEdge[col] * band;
        C[o] = dust.r * level;
        C[o + 1] = dust.g * level;
        C[o + 2] = dust.b * level;
      }
    }
  };

  return {
    devils,
    get active() {
      return active;
    },
    applyDetail,
    update(dt) {
      if (active === 0) return;
      clock += dt * (calm ? 0.33 : 1);
      // Every devil is posed, drawn or not, so one that a higher tier switches on is where it should be.
      for (let d = 0; d < count; d++) pose(d, dt);
      positions.needsUpdate = true;
      colors.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      devils.length = 0;
    },
  };
}
