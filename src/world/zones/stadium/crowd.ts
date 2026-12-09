/**
 * The main stand along the far touchline and the crowd in it: small spectator bots, drawn as two
 * instanced meshes (painted bodies, glowing visors) that share one set of instance transforms.
 * They bob while the visitor is about and jump in a wave when a goal goes in.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { glow } from '../../materials';
import { Sculpt, paintMaterial } from '../../props';
import type { Builder } from './build';
import { BOARD, PITCH } from './frame';

export const STAND = {
  half: 17,
  /** Front of the lowest tier: flush behind the far boards. */
  front: -(PITCH.boardZ + BOARD.thick / 2),
  tiers: 5,
  tread: 1.15,
  rise: 0.75,
  first: 0.95,
  /** Half width and depth of the presentation podium set into the two front tiers. */
  podiumHalf: 2.3,
  podiumHeight: 2.1,
} as const;

/** Height of the seating surface of tier `i` (0 is the front row). */
export function tierHeight(i: number): number {
  return STAND.first + STAND.rise * i;
}

export interface Seat {
  x: number;
  y: number;
  z: number;
  /** Local heading the bot faces; the stand faces +Z (π). */
  heading: number;
}

export interface Crowd {
  /** Bots drawn. */
  readonly count: number;
  /** A goal: the wave runs along the stand and everyone hops for a while. `strength` 0 … 1. */
  celebrate(strength: number): void;
  /** Call while the visitor is close enough to see the crowd move. */
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** Small deterministic generator, so the crowd is the same on every visit. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildStand(b: Builder): void {
  const { half, front, tiers, tread, rise, podiumHalf, podiumHeight } = STAND;
  const s = b.body;
  for (let i = 0; i < tiers; i++) {
    const top = tierHeight(i);
    const z = front - tread * (i + 0.5);
    // Only the part that shows above the tier in front needs drawing.
    const from = i === 0 ? 0 : top - rise;
    s.box(2 * half, top - from, tread, i % 2 === 0 ? PALETTE.hull : PALETTE.hullShade, { p: [0, (top + from) / 2, z] });
    s.box(2 * half, 0.16, 0.05, i === 0 ? PALETTE.trim : PALETTE.turf, { p: [0, top - 0.08, z + tread / 2 + 0.02] });
    for (const e of [-1, 1]) s.box(0.34, top + 0.5, tread, PALETTE.trim, { p: [e * (half + 0.17), (top + 0.5) / 2, z] });
  }
  const back = front - tread * tiers;
  const wall = tierHeight(tiers - 1) + 1.5;
  s.box(2 * half + 0.68, wall, 0.36, PALETTE.hull, { p: [0, wall / 2, back - 0.18] });
  s.box(2 * half + 0.76, 0.2, 0.46, PALETTE.trim, { p: [0, wall + 0.1, back - 0.18] });
  s.box(2 * half + 0.7, 0.5, 0.04, PALETTE.turf, { p: [0, wall - 0.55, back + 0.02] });
  b.lamps.box(2 * half, 0.07, 0.05, '#ffffff', { p: [0, wall - 0.12, back + 0.03] });

  // Presentation podium: where the trophy stands, in the middle of the front rows.
  const pz = front - podiumHalf;
  s.box(2 * podiumHalf, podiumHeight, 2 * podiumHalf, PALETTE.hull, { p: [0, podiumHeight / 2, pz] });
  s.box(2 * podiumHalf + 0.1, 0.3, 2 * podiumHalf + 0.1, PALETTE.trim, { p: [0, 0.15, pz] });
  s.box(2 * podiumHalf + 0.06, 0.3, 2 * podiumHalf + 0.06, PALETTE.turf, { p: [0, podiumHeight - 0.45, pz] });
  s.box(2 * podiumHalf + 0.16, 0.14, 2 * podiumHalf + 0.16, PALETTE.trim, { p: [0, podiumHeight + 0.07, pz] });
  b.lamps.box(2 * podiumHalf - 0.6, 0.08, 0.05, '#ffffff', { p: [0, podiumHeight - 0.9, front + 0.03] });

  // Colliders: three steps are close enough for a ball that lands in the seats.
  const step = (rows: number, from: number, height: number): void => {
    b.solid(0, height / 2, front - tread * (from + rows / 2), half + 0.34, height / 2, (tread * rows) / 2);
  };
  step(2, 0, tierHeight(1));
  step(2, 2, tierHeight(3));
  step(1, 4, tierHeight(4));
  b.solid(0, wall / 2, back - 0.18, half + 0.34, wall / 2, 0.18);
  b.solid(0, podiumHeight / 2, pz, podiumHalf, podiumHeight / 2, podiumHalf);
}

/** Seats in the stand, front row first, leaving out the podium. */
export function standSeats(): Seat[] {
  const { half, front, tiers, tread, podiumHalf } = STAND;
  const seats: Seat[] = [];
  const pitch = 0.84;
  const perRow = Math.floor((2 * half - 1) / pitch);
  for (let i = 0; i < tiers; i++) {
    for (let k = 0; k <= perRow; k++) {
      const x = (k - perRow / 2) * pitch;
      if (i < 2 && Math.abs(x) < podiumHalf + 0.5) continue;
      seats.push({ x, y: tierHeight(i), z: front - tread * (i + 0.55), heading: Math.PI });
    }
  }
  return seats;
}

function botGeometry(): { body: THREE.BufferGeometry; visor: THREE.BufferGeometry } {
  const body = new Sculpt();
  // White parts take the bot's own colour; the dark ones stay dark. The front is -Z.
  body.box(0.46, 0.44, 0.34, '#ffffff', { p: [0, 0.24, 0] });
  body.box(0.38, 0.28, 0.32, '#ffffff', { p: [0, 0.62, 0] });
  body.box(0.3, 0.13, 0.03, PALETTE.trim, { p: [0, 0.63, -0.16] });
  for (const e of [-1, 1]) body.box(0.1, 0.34, 0.1, '#ffffff', { p: [e * 0.31, 0.5, 0], r: [0, 0, -e * 0.45] });
  body.box(0.035, 0.2, 0.035, PALETTE.trim, { p: [0.1, 0.86, 0.04] });
  const visor = new Sculpt().box(0.23, 0.07, 0.03, '#ffffff', { p: [0, 0.63, -0.172] });
  return { body: body.build(), visor: visor.build() };
}

const COLOURS = [PALETTE.turf, PALETTE.turf, PALETTE.hull, PALETTE.hull, PALETTE.accent3, PALETTE.accent2, PALETTE.accent, PALETTE.accent4] as const;

/** Speed of the wave along the stand, m/s, and how wide the crest is. */
const WAVE_SPEED = 26;
const WAVE_WIDTH = 3.2;
const CHEER_SECONDS = 3.2;

export function makeCrowd(b: Builder, seats: readonly Seat[], reducedMotion: boolean): Crowd {
  const random = rng(20241);
  // Thin the crowd on slower devices, and leave a few seats empty everywhere.
  const fill = 0.9 * Math.min(1, 0.25 + 0.75 * b.detail);
  const taken = seats.filter(() => random() < fill);
  const count = taken.length;

  const geo = botGeometry();
  const bodies = new THREE.InstancedMesh(geo.body, paintMaterial(), count);
  const visors = new THREE.InstancedMesh(geo.visor, glow(PALETTE.glass, 1.5), count);
  bodies.name = 'stadium-crowd';
  visors.name = 'stadium-crowd-visors';
  bodies.receiveShadow = true;
  bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  visors.instanceMatrix = bodies.instanceMatrix;

  const baseY = new Float32Array(count);
  const along = new Float32Array(count);
  const phase = new Float32Array(count);
  const tempo = new Float32Array(count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const tint = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  taken.forEach((seat, i) => {
    const size = 1 + random() * 0.22;
    p.set(seat.x + (random() - 0.5) * 0.12, seat.y, seat.z);
    q.setFromAxisAngle(up, seat.heading + (random() - 0.5) * 0.5);
    m.compose(p, q, scale.setScalar(size));
    bodies.setMatrixAt(i, m);
    bodies.setColorAt(i, tint.set(COLOURS[Math.floor(random() * COLOURS.length)]));
    baseY[i] = seat.y;
    along[i] = seat.x;
    phase[i] = random() * Math.PI * 2;
    tempo[i] = 1.6 + random() * 1.4;
  });
  bodies.instanceMatrix.needsUpdate = true;
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  bodies.computeBoundingSphere();
  if (bodies.boundingSphere) bodies.boundingSphere.radius += 1.5;
  visors.boundingSphere = bodies.boundingSphere;
  b.root.add(bodies, visors);

  const matrices = bodies.instanceMatrix.array as Float32Array;
  /** Seconds since the last celebration; large when there is none. */
  let cheer = Infinity;
  let strength = 0;
  let settled = false;

  return {
    count,
    celebrate(amount) {
      cheer = 0;
      strength = Math.max(0.2, Math.min(1, amount));
    },
    update(dt, elapsed) {
      const cheering = cheer < CHEER_SECONDS;
      if (cheering) cheer += dt;
      // Reduced motion and nothing to cheer: everyone sits still, and the buffers are left alone.
      if (!cheering && reducedMotion) {
        if (settled) return;
        for (let i = 0; i < count; i++) matrices[i * 16 + 13] = baseY[i];
        bodies.instanceMatrix.needsUpdate = true;
        settled = true;
        return;
      }
      settled = false;
      const fade = cheering ? 1 - cheer / CHEER_SECONDS : 0;
      const crest = -STAND.half - WAVE_WIDTH + cheer * WAVE_SPEED;
      for (let i = 0; i < count; i++) {
        let lift: number;
        if (reducedMotion) {
          // One slow rise and fall, together.
          lift = 0.1 * strength * Math.sin(Math.PI * Math.min(1, cheer / CHEER_SECONDS));
        } else {
          lift = Math.abs(Math.sin(elapsed * tempo[i] + phase[i])) * 0.045;
          if (cheering) {
            const d = (along[i] - crest) / WAVE_WIDTH;
            if (d > -1 && d < 1) lift += (1 - d * d) * 0.75 * strength;
            lift += Math.max(0, Math.sin(elapsed * 7.5 + phase[i])) * 0.3 * strength * fade;
          }
        }
        matrices[i * 16 + 13] = baseY[i] + lift;
      }
      bodies.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      bodies.removeFromParent();
      visors.removeFromParent();
      bodies.dispose();
      visors.dispose();
      geo.body.dispose();
      geo.visor.dispose();
    },
  };
}
