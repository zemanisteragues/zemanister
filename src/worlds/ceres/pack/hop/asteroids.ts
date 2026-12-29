/**
 * Tumbled stone in the belt. The large strays use one cratered mesh, with impact bowls
 * displaced along the radius before normals are built. Every corner is a function of the
 * direction alone, so all copies of a shared point meet even along the original seams.
 * Radii stay in [0.78, 1] around the 0.9 collision sphere in field.ts.
 *
 * Each batch keeps static instance matrices. The vertex shader spins the stone around its
 * own axis and, for the smaller moonlets, moves it in a circle under a crown. Neither group
 * casts a shadow. Their flat face normals follow the moved vertices in the fragment shader.
 */
import * as THREE from 'three';
import { SUNK } from '../../../../contract/space';
import type { QualityTier } from '../../../../types';
import { rockMaterial } from '../../../../world/rockSurface';
import { createNoise2D } from '../../../../world/terrain/noise';

/** Impact directions and opening radii, in units of the undisturbed rock. */
const PITS = [
  [0.8, 0.6, 0, 0.46],
  [-0.48, -0.64, 0.6, 0.39],
  [0, 0, -1, 0.33],
  [-0.6, 0.8, 0, 0.29],
] as const;

export function asteroidGeometry(tier: QualityTier, base: THREE.Color, dark: THREE.Color): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, { high: 4, medium: 2, low: 1 }[tier]);
  const position = geometry.getAttribute('position');
  const colors = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  const tint = new THREE.Color();
  const noise = createNoise2D(3781);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const bulk = noise(x + y, z - y * 0.6);
    const chips = noise(3 * y - x, 3.8 * z + 2 * x);
    let relief = 0.91 + bulk * 0.075 + chips * 0.038 - 0.044 * y * y;
    for (const [cx, cy, cz, size] of PITS) {
      const d = Math.hypot(x - cx, y - cy, z - cz) / size;
      if (d < 1.36) {
        const bowl = 1 - THREE.MathUtils.smoothstep(d, 0.23, 0.97);
        const lip = 1 - THREE.MathUtils.smoothstep(Math.abs(d - 1), 0, 0.36);
        relief += size * (0.135 * lip - 0.37 * bowl);
      }
    }
    const r = THREE.MathUtils.clamp(relief, 0.78, 1);
    position.setXYZ(i, x * r, y * r, z * r);
    tint.copy(dark).lerp(base, THREE.MathUtils.smoothstep(r, 0.79, 0.97)).multiplyScalar(1.12 + 0.22 * chips);
    colors.setXYZ(i, tint.r, tint.g, tint.b);
  }
  geometry.deleteAttribute('uv');
  geometry.setAttribute('color', colors);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function beltMaterial(time: THREE.IUniform<number>): THREE.MeshStandardMaterial {
  return rockMaterial({
    key: 'regolith-belt',
    time,
    declarations: /* glsl */ `
      uniform float stoneTime;
      attribute vec4 tumble; // local unit axis, spin in rad/s
      attribute vec2 orbit;  // radius in local units, initial angle
    `,
    transform: /* glsl */ `
      float angle = stoneTime * tumble.w;
      vec3 axis = tumble.xyz;
      transformed = transformed * cos(angle) + cross(axis, transformed) * sin(angle)
                  + axis * dot(axis, transformed) * (1.0 - cos(angle));
      if (orbit.x > 0.0) {
        float phase = orbit.y + 0.5 * angle;
        transformed += orbit.x * vec3(cos(phase), 0.0, sin(phase));
      }
    `,
  });
}

/** Geometry belongs to this batch, including its per-instance attributes. */
export function beltBatch(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial, count: number) {
  const tumble = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
  const orbit = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
  geometry.setAttribute('tumble', tumble);
  geometry.setAttribute('orbit', orbit);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  return { mesh, tumble, orbit };
}

/**
 * Distance LOD for the strays. Keep one draw and the same instance buffers. Only change
 * geometry when every stone is small in the picture. The two shapes use the same radii
 * function and spin, and the return threshold leaves room to drive back and forth.
 *
 * A perspective lens projects a radius r at distance d to about r * projection[5] / (2d)
 * of the picture's height. On high, simplify below 2.5% and restore above 3.125%.
 * Medium uses the coarsest shape only below 1.6%, restoring above 2%. Low stays as built.
 */
export function strayLod(mesh: THREE.InstancedMesh, tier: QualityTier, base: THREE.Color, dark: THREE.Color) {
  const full = mesh.geometry;
  const far = tier === 'low' ? null : asteroidGeometry(tier === 'high' ? 'medium' : 'low', base, dark);
  if (far) {
    far.setAttribute('tumble', full.getAttribute('tumble'));
    far.setAttribute('orbit', full.getAttribute('orbit'));
  }
  const eye = new THREE.Vector3();
  let lens = -1;
  return {
    update(camera: THREE.PerspectiveCamera) {
      if (!far) return;
      const x = camera.position.x - SUNK[0];
      const y = camera.position.y - SUNK[1];
      const z = camera.position.z - SUNK[2];
      const scale = camera.projectionMatrix.elements[5];
      if (scale === lens && (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 < 1) return;
      eye.set(x, y, z);
      lens = scale;
      const limit = (tier === 'high' ? 20 : 31.25) * scale * (mesh.geometry === far ? 0.8 : 1);
      const m = mesh.instanceMatrix.array;
      for (let i = 0; i < mesh.count * 16; i += 16) {
        const d2 = (x - m[i + 12]) ** 2 + (y - m[i + 13]) ** 2 + (z - m[i + 14]) ** 2;
        const r2 = m[i] ** 2 + m[i + 1] ** 2 + m[i + 2] ** 2;
        if (d2 < r2 * limit * limit) {
          mesh.geometry = full;
          return;
        }
      }
      mesh.geometry = far;
    },
    dispose() {
      full.dispose();
      far?.dispose();
    },
  };
}
