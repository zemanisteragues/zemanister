/**
 * Small, non-colliding stones on the Moon and Mars. A single draw per world, with the
 * stones within reach packed at the start of the instance buffers. Keep every matrix,
 * including the ones beyond mesh.count. A meteor moves all pebbles on the ground it digs
 * and reads and writes those very matrices (meteors/sites.ts).
 *
 * Distance thinning is continuous on the GPU. A stone shrinks over the last third of its
 * visible range, roughly 50 m for the smallest and 120 m for the largest. The CPU checks
 * again every 6 m, with at least 10 m beyond the fade to spare. Turning the camera, idling
 * and driving within that margin cost no scan and no uploads. A change of membership only
 * swaps stones that are on the wrong side of the cut, keeping the original quality rank.
 */
import * as THREE from 'three';
import { SUNK } from '../../contract/space';
import { rockMaterial } from '../rockSurface';

const STEP = 6;

function swap(array: THREE.TypedArray, a: number, b: number, width: number): void {
  for (let k = 0; k < width; k++) {
    const value = array[a * width + k];
    array[a * width + k] = array[b * width + k];
    array[b * width + k] = value;
  }
}

/** Owns its geometry. Add the returned mesh to the world's scatter group. */
export function createRubble(name: string, geometry: THREE.BufferGeometry, count: number) {
  const material = rockMaterial({
    key: 'regolith-rubble',
    declarations: 'attribute float reachSq;',
    transform: /* glsl */ `
      vec3 toStone = (modelMatrix * instanceMatrix[3]).xyz - cameraPosition;
      transformed *= 1.0 - smoothstep(0.30 * reachSq, 0.69 * reachSq, dot(toStone, toStone));
    `,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  const matrices = mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const colors = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const reach = new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = colors;
  geometry.setAttribute('reachSq', reach);
  const rank = new Uint16Array(count);
  const eye = new THREE.Vector3();
  let allowed = -1;
  let placed = 0;

  function within(i: number): boolean {
    if (rank[i] >= allowed) return false;
    const at = i * 16 + 12;
    const dx = matrices.array[at] - eye.x;
    const dy = matrices.array[at + 1] - eye.y;
    const dz = matrices.array[at + 2] - eye.z;
    return dx * dx + dy * dy + dz * dz <= reach.array[i];
  }

  return {
    mesh,
    add(matrix: THREE.Matrix4, tint: THREE.Color) {
      const i = placed++;
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint);
      rank[i] = i;
      reach.array[i] = THREE.MathUtils.clamp(matrix.getMaxScaleOnAxis() * 540, 60, 145) ** 2;
    },
    update(camera: THREE.Vector3, detail: number) {
      const x = camera.x - SUNK[0];
      const y = camera.y - SUNK[1];
      const z = camera.z - SUNK[2];
      const limit = Math.ceil(count * Math.min(1, 0.3 + 0.7 * detail));
      if (limit === allowed && (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 < STEP * STEP) return;
      eye.set(x, y, z);
      allowed = limit;

      let a = 0;
      let b = count - 1;
      let changed = false;
      while (a <= b) {
        while (a <= b && within(a)) a++;
        while (a <= b && !within(b)) b--;
        if (a > b) break;
        swap(matrices.array, a, b, 16);
        swap(colors.array, a, b, 3);
        swap(reach.array, a, b, 1);
        swap(rank, a, b, 1);
        changed = true;
        a++;
        b--;
      }
      mesh.count = a;
      if (!changed) return;
      // A meteor may have requested a partial upload. After a swap the entire mesh needs it.
      matrices.clearUpdateRanges();
      matrices.needsUpdate = true;
      colors.needsUpdate = true;
      reach.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
