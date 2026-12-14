/**
 * The tesseract's dust: small motes adrift in the corridors round the rover, lit warm, as
 * dust is in a room where the light comes in through slits.
 *
 * The lattice is far too large to fill, so the dust is a tile of it: a box 44 m along the
 * lane, 44 m across it and 28 m high, laid end to end in all three directions, of which only
 * the one copy round the rover is drawn. A mote stays where it is as the rover goes by; the
 * one that falls out of the box behind it is the one that comes in ahead. Each drifts along
 * one direction, very slowly, most of them east (the way time runs here), wavering a little.
 * A mote shrinks to nothing towards the faces of the box, so none is seen to come or go, and
 * one that is in a wall is not drawn (grid.ts `inCorridor`). They are far too small to hide
 * anything, and nothing about them is solid.
 *
 * One instanced mesh of the kit's glow with a colour each; `place` allocates nothing. With
 * reduced motion the caller's clock stands still: the motes hang where they are, and are only
 * placed again to keep the box round the rover.
 */
import * as THREE from 'three';
import { glow } from '../../../../world/materials';
import type { Vec3Like } from '../../../../types';
import { inCorridor } from './grid';
import { LANE, rng } from './place';

/** The box of dust round the rover: metres along the lane, up, and across it. */
const BOX = { s: 44, h: 28, u: 44 } as const;
/** A mote is whole this far inside a face of the box, and nothing at the face. */
const EDGE = 5;
/** And it keeps this far from every wall. */
const CLEAR = 0.5;

export interface Dust {
  readonly mesh: THREE.InstancedMesh;
  /** Put every mote where it is `time` seconds on, in the box round `at` (scene coordinates). */
  place(time: number, at: Readonly<Vec3Like>): void;
  dispose(): void;
}

export function makeDust(count: number): Dust {
  const random = rng(120059);
  /** Per mote: where it is in the tile at time 0 (scene coordinates), which way it drifts (0 x, 1 y, 2 z), how fast. */
  const origin = new Float32Array(count * 3);
  const axis = new Uint8Array(count);
  const speed = new Float32Array(count);
  const size = new Float32Array(count);
  /** How far it wavers off its line, how fast, and from where in the wave. */
  const sway = new Float32Array(count);
  const rate = new Float32Array(count);
  const turn = new Float32Array(count);
  // Lamp light on dust: amber, gold and a pale straw, a little over white so that each has a faint glow.
  const tints = [new THREE.Color('#ffc27a').multiplyScalar(1.5), new THREE.Color('#ffa64a').multiplyScalar(1.4), new THREE.Color('#ffe0b0').multiplyScalar(1.3)];

  const geometry = new THREE.OctahedronGeometry(1, 0);
  const mesh = new THREE.InstancedMesh(geometry, glow('#ffffff', 1), count);
  mesh.name = 'tesseract-dust';
  // They move every frame and are wherever the rover is: no culling test is worth making.
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Nothing of them until they are first placed.
  (mesh.instanceMatrix.array as Float32Array).fill(0);

  for (let i = 0; i < count; i++) {
    origin[i * 3] = random() * BOX.s;
    origin[i * 3 + 1] = random() * BOX.h;
    origin[i * 3 + 2] = random() * BOX.u;
    // Most along the lane; the rest up a shaft or across.
    const kind = random();
    axis[i] = kind < 0.6 ? 0 : kind < 0.8 ? 1 : 2;
    speed[i] = axis[i] === 0 ? 0.08 + random() * 0.22 : 0.06 + random() * 0.15;
    size[i] = 0.03 + random() * 0.035;
    sway[i] = 0.12 + random() * 0.3;
    rate[i] = 0.25 + random() * 0.5;
    turn[i] = random() * Math.PI * 2;
    mesh.setColorAt(i, tints[Math.floor(random() * tints.length) % tints.length]);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const matrix = new THREE.Matrix4();
  const place = (time: number, at: Readonly<Vec3Like>): void => {
    for (let i = 0; i < count; i++) {
      const a = axis[i];
      const along = speed[i] * time;
      // Off its line by a slow wave in each of the two directions across it.
      const p = sway[i] * Math.sin(time * rate[i] + turn[i]);
      const q = sway[i] * Math.cos(time * rate[i] * 0.7 + turn[i]);
      // Where it is from the rover, in the copy of the tile that has the rover in its middle.
      let dx = origin[i * 3] + (a === 0 ? along : p) - at.x;
      let dy = origin[i * 3 + 1] + (a === 1 ? along : a === 0 ? p : q) - at.y;
      let dz = origin[i * 3 + 2] + (a === 2 ? along : q) - at.z;
      dx -= Math.round(dx / BOX.s) * BOX.s;
      dy -= Math.round(dy / BOX.h) * BOX.h;
      dz -= Math.round(dz / BOX.u) * BOX.u;
      const x = at.x + dx;
      const y = at.y + dy;
      const z = at.z + dz;
      let k = 0;
      if (inCorridor(x - LANE.x, z - LANE.z, y - LANE.y, CLEAR)) {
        k = size[i] * Math.max(0, Math.min(1, (BOX.s / 2 - Math.abs(dx)) / EDGE, (BOX.h / 2 - Math.abs(dy)) / EDGE, (BOX.u / 2 - Math.abs(dz)) / EDGE));
      }
      matrix.makeScale(k, k, k).setPosition(x, y, z);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    mesh,
    place,
    dispose() {
      mesh.dispose();
      geometry.dispose();
    },
  };
}
