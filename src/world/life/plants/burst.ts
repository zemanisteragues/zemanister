/**
 * What flies off a plant that snaps: a handful of chips in the plant's own colour, thrown the
 * way the rover was going, falling at the world's gravity and gone within a second. One small
 * instanced mesh for the whole world, drawn with the plants' own material (no new program),
 * and not drawn at all while nothing is in the air.
 */
import * as THREE from 'three';
import type { GameContext } from '../../../types';
import { plantMaterial, type PlantSetUniforms } from './material';
import { Sprig } from './sprig';

const CAPACITY = 72;
const LIFE = 1.15;

export interface Bursts {
  /** Throw `count` chips from (x, y, z), `height` tall, carried along by (vx, vz). */
  spawn(x: number, y: number, z: number, height: number, color: THREE.Color, vx: number, vz: number, count: number): void;
  update(dt: number): void;
  readonly alive: number;
  dispose(): void;
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _axis = new THREE.Vector3();

export function createBursts(ctx: GameContext, parent: THREE.Object3D, shared: PlantSetUniforms, gravity: number): Bursts {
  const sprig = new Sprig();
  sprig.sway = 0;
  sprig.chip(0.17, '#ffffff', { s: [1, 1.7, 0.6] });
  const geometry = sprig.build();
  geometry.setAttribute('aTouch', new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3));
  const material = plantMaterial(shared, { height: 1, swayAmount: 0, swaySpeed: 0, swayBias: 0, swayMix: [0, 0, 0], fold: false, head: 0.7, glow: 1, roughness: 0.6, metalness: 0 }, true);
  const mesh = new THREE.InstancedMesh(geometry, material, CAPACITY);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.name = 'plants:burst';
  // Always in the picture, with nothing to draw: so the plants' one program is compiled with
  // the world, also where no plant stands near the place the visitor arrives at.
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  parent.add(mesh);

  // One chip: position, velocity, spin axis, turn, size, seconds left.
  const px = new Float32Array(CAPACITY);
  const py = new Float32Array(CAPACITY);
  const pz = new Float32Array(CAPACITY);
  const vx = new Float32Array(CAPACITY);
  const vy = new Float32Array(CAPACITY);
  const vz = new Float32Array(CAPACITY);
  const ax = new Float32Array(CAPACITY);
  const ay = new Float32Array(CAPACITY);
  const az = new Float32Array(CAPACITY);
  const turn = new Float32Array(CAPACITY);
  const size = new Float32Array(CAPACITY);
  const life = new Float32Array(CAPACITY);
  const color = new Float32Array(CAPACITY * 3);
  let alive = 0;

  return {
    get alive() {
      return alive;
    },
    spawn(x, y, z, height, tint, carryX, carryZ, count) {
      for (let n = 0; n < count; n++) {
        // Full: the oldest chip makes room.
        const i = alive < CAPACITY ? alive++ : Math.floor(Math.random() * CAPACITY);
        const angle = Math.random() * Math.PI * 2;
        const out = 0.6 + Math.random() * 1.6;
        px[i] = x + Math.cos(angle) * 0.15;
        py[i] = y + height * (0.2 + 0.7 * Math.random());
        pz[i] = z + Math.sin(angle) * 0.15;
        vx[i] = carryX * (0.25 + 0.3 * Math.random()) + Math.cos(angle) * out;
        vy[i] = 1.2 + Math.random() * 2.2;
        vz[i] = carryZ * (0.25 + 0.3 * Math.random()) + Math.sin(angle) * out;
        _axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
        ax[i] = _axis.x;
        ay[i] = _axis.y;
        az[i] = _axis.z;
        turn[i] = Math.random() * 6;
        size[i] = (0.6 + 0.8 * Math.random()) * Math.min(1.6, 0.5 + height * 0.35);
        life[i] = LIFE * (0.7 + 0.3 * Math.random());
        color[i * 3] = tint.r;
        color[i * 3 + 1] = tint.g;
        color[i * 3 + 2] = tint.b;
      }
    },
    update(dt) {
      if (alive === 0) {
        mesh.count = 0;
        return;
      }
      const matrices = mesh.instanceMatrix.array;
      const colors = (mesh.instanceColor as THREE.InstancedBufferAttribute).array;
      let i = 0;
      while (i < alive) {
        life[i] -= dt;
        if (life[i] <= 0) {
          // The last chip takes this one's place.
          const last = --alive;
          px[i] = px[last];
          py[i] = py[last];
          pz[i] = pz[last];
          vx[i] = vx[last];
          vy[i] = vy[last];
          vz[i] = vz[last];
          ax[i] = ax[last];
          ay[i] = ay[last];
          az[i] = az[last];
          turn[i] = turn[last];
          size[i] = size[last];
          life[i] = life[last];
          color[i * 3] = color[last * 3];
          color[i * 3 + 1] = color[last * 3 + 1];
          color[i * 3 + 2] = color[last * 3 + 2];
          continue;
        }
        vy[i] += gravity * dt;
        px[i] += vx[i] * dt;
        py[i] += vy[i] * dt;
        pz[i] += vz[i] * dt;
        const ground = ctx.terrain.heightAt(px[i], pz[i]) + 0.05;
        if (py[i] < ground && vy[i] < 0) {
          py[i] = ground;
          vy[i] *= -0.3;
          vx[i] *= 0.55;
          vz[i] *= 0.55;
        }
        turn[i] += dt * 9;
        _axis.set(ax[i], ay[i], az[i]);
        _q.setFromAxisAngle(_axis, turn[i]);
        _p.set(px[i], py[i], pz[i]);
        // Chips shrink away over their last third.
        _s.setScalar(size[i] * Math.min(1, life[i] / (LIFE * 0.33)));
        _m.compose(_p, _q, _s).toArray(matrices, i * 16);
        colors[i * 3] = color[i * 3];
        colors[i * 3 + 1] = color[i * 3 + 1];
        colors[i * 3 + 2] = color[i * 3 + 2];
        i++;
      }
      mesh.count = alive;
      mesh.instanceMatrix.needsUpdate = true;
      (mesh.instanceColor as THREE.InstancedBufferAttribute).needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
