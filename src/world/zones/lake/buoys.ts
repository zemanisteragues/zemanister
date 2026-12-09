/**
 * The floating lane ropes, the turn boom and the dive marks: strings of small floats, drawn as
 * ONE instanced mesh. They ride the swell the water system draws, so each rises and falls with
 * the surface under it, and they duck under the rover as it swims over them. They are not
 * solid: the ropes guide, they never trap.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { paintMaterial } from '../../props';
import type { WaterApi } from '../../../types';
import { COURSE, DIVE, LANES, LANE_HALF, LANE_WIDTH, PIER, TURN_REACH, TURN_Z, WATER_LEVEL, worldX, worldZ } from './frame';

/** Distances from the diving ramp's lip at which a row of floats lies across the flight line, metres. */
const DIVE_MARKS = [10, 20, 30, 40] as const;

export interface Buoys {
  object: THREE.InstancedMesh;
  /** Recolour the turn boom, e.g. once it has been touched. */
  setBoom(color: string): void;
  /** Light up the dive marks that a dive of `reached` metres passed (0 puts them all back). */
  setMarks(reached: number): void;
  /** @param rover World position of the rover, or null when it is nowhere near. */
  update(water: WaterApi | undefined, rover: { x: number; y: number; z: number } | null): void;
  dispose(): void;
}

/** How far round the rover the floats are pushed under, metres. */
const DIP_RADIUS = 2.1;
const DIP_DEPTH = 0.42;

export function makeBuoys(detail: number): Buoys {
  const pitch = detail >= 0.9 ? 0.64 : detail >= 0.6 ? 0.8 : 1.1;
  const xs: number[] = [];
  const zs: number[] = [];
  const scales: number[] = [];
  const across: boolean[] = [];
  const tints: string[] = [];

  // Lane ropes: red for the five metres at each end, as in a pool, so a swimmer sees the wall coming.
  const from = PIER.front - 1;
  const count = Math.floor((COURSE - 1.4) / pitch);
  for (let lane = 0; lane <= LANES; lane++) {
    const x = -LANE_HALF + lane * LANE_WIDTH;
    for (let i = 0; i <= count; i++) {
      const along = 1 + i * pitch;
      xs.push(x);
      zs.push(from + 1 - along);
      scales.push(1);
      across.push(false);
      tints.push(along < 5 || along > COURSE - 5 ? PALETTE.danger : i % 2 === 0 ? PALETTE.water : PALETTE.hull);
    }
  }
  const ropeCount = xs.length;
  // The turn boom: fatter floats along the whole turn line, from one marker spar to the other.
  const boomPitch = pitch * 1.5;
  const boomCount = Math.floor((TURN_REACH * 2 - 1.6) / boomPitch);
  for (let i = 0; i <= boomCount; i++) {
    xs.push((i - boomCount / 2) * boomPitch);
    zs.push(TURN_Z - 0.6);
    scales.push(1.8);
    across.push(true);
    tints.push(PALETTE.accent);
  }

  // Dive marks: a short row across the diving ramp's flight line every ten metres.
  const markFrom = xs.length;
  const markRow = 5;
  for (const mark of DIVE_MARKS) {
    for (let i = 0; i < markRow; i++) {
      xs.push(DIVE.x + (i - (markRow - 1) / 2) * pitch * 1.25);
      zs.push(DIVE.lip - mark);
      scales.push(1.5);
      across.push(true);
      tints.push(PALETTE.accent3);
    }
  }

  const total = xs.length;
  const geometry = new THREE.CylinderGeometry(0.17, 0.17, pitch * 0.74, detail >= 0.6 ? 8 : 6, 1);
  geometry.rotateX(Math.PI / 2);
  // The kit's paint multiplies by vertex colour: white here, the hue comes per instance.
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3).fill(1), 3));
  const mesh = new THREE.InstancedMesh(geometry, paintMaterial(), total);
  mesh.name = 'lake-buoys';
  mesh.receiveShadow = true;

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();
  const worldXs = new Float32Array(total);
  const worldZs = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    worldXs[i] = worldX(xs[i], zs[i]);
    worldZs[i] = worldZ(xs[i], zs[i]);
    position.set(xs[i], WATER_LEVEL, zs[i]);
    quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, across[i] ? Math.PI / 2 : 0);
    scale.setScalar(scales[i]);
    mesh.setMatrixAt(i, matrix.compose(position, quaternion, scale));
    mesh.setColorAt(i, color.set(tints[i]));
  }
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // The floats only move up and down a little: one fixed sphere round the whole lake will do.
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, WATER_LEVEL, 0), 30);

  const heights = mesh.instanceMatrix.array;

  return {
    object: mesh,
    setBoom(tint) {
      color.set(tint);
      for (let i = ropeCount; i < markFrom; i++) mesh.setColorAt(i, color);
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    setMarks(reached) {
      DIVE_MARKS.forEach((mark, row) => {
        color.set(reached >= mark ? PALETTE.turf : PALETTE.accent3);
        for (let i = 0; i < markRow; i++) mesh.setColorAt(markFrom + row * markRow + i, color);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    update(water, rover) {
      const near = rover !== null && rover.y < 2.5;
      for (let i = 0; i < total; i++) {
        const wx = worldXs[i];
        const wz = worldZs[i];
        // Every float lies in the lake, whose still level is the place's own.
        let y = WATER_LEVEL + (water ? water.swellAt(wx, wz) : 0);
        if (near) {
          const dx = wx - rover.x;
          const dz = wz - rover.z;
          const distanceSq = dx * dx + dz * dz;
          if (distanceSq < DIP_RADIUS * DIP_RADIUS) y -= DIP_DEPTH * (1 - Math.sqrt(distanceSq) / DIP_RADIUS);
        }
        // Element 13 of each instance matrix is its height.
        heights[i * 16 + 13] = y + 0.02 * scales[i];
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      mesh.dispose();
      mesh.removeFromParent();
    },
  };
}
