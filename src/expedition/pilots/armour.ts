/**
 * Six sacrificial alloy plates share the rover's paint shader and one instance
 * buffer. Fitted plates never need a matrix update. Torn plates tumble in
 * world space, expressed back in the moving hull's frame in that same draw.
 * A short bounce and fade avoid adding dynamic bodies to a crowded landing pad.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameContext } from '../../types';
import { PART, finishOf } from '../../vehicle/finish';

// Left and right bumper halves and the two cheeks. Farthest down the list
// comes loose first, so the remaining plates can still draw as one prefix.
const SOCKETS = [
  [-0.205, -0.418, -1.335, Math.PI], [0.205, -0.418, -1.335, Math.PI],
  [-0.554, -0.076, 0.012, -Math.PI / 2], [0.554, -0.076, 0.012, Math.PI / 2],
  [-0.194, -0.37, 1.328, 0], [0.194, -0.37, 1.328, 0],
] as const;
const LIFE = 2.2;

export function createArmour(ctx: GameContext, hull: THREE.Mesh) {
  const pieces: THREE.BufferGeometry[] = [];
  const tint = new THREE.Color();
  function plate(geometry: THREE.BufferGeometry, paint: string) {
    const n = geometry.getAttribute('position').count;
    const color = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    const coating = new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true);
    const [rough, metal] = finishOf(paint);
    tint.set(paint);
    for (let i = 0; i < n; i++) {
      color.setXYZ(i, tint.r, tint.g, tint.b);
      coating.setXYZW(i, rough, metal, 0, 0);
    }
    geometry.setAttribute('color', color);
    geometry.setAttribute('aFinish', coating);
    pieces.push(geometry);
  }
  plate(new THREE.BoxGeometry(0.373, 0.165, 0.066), PART.graphite);
  plate(new THREE.BoxGeometry(0.354, 0.102, 0.035).translate(0, 0, 0.046), PART.steel);
  plate(new THREE.BoxGeometry(0.19, 0.047, 0.012).translate(0, 0, 0.068), PART.graphite);
  for (const side of [-1, 1]) {
    plate(new THREE.CylinderGeometry(0.023, 0.023, 0.02, 6).rotateX(Math.PI / 2).translate(side * 0.144, 0, 0.066), PART.contact);
  }
  const mesh = new THREE.InstancedMesh(mergeGeometries(pieces), hull.material, SOCKETS.length);
  for (const piece of pieces) piece.dispose();
  mesh.name = 'rover-armour';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  hull.add(mesh);

  const sockets = SOCKETS.map(([x, y, z, yaw]) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z));
  const fragments = sockets.map(() => ({
    position: new THREE.Vector3(), rotation: new THREE.Quaternion(), velocity: new THREE.Vector3(),
    axis: new THREE.Vector3(), rate: 0, age: LIFE,
  }));
  const matrix = new THREE.Matrix4();
  const inverse = new THREE.Matrix4();
  const spin = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  let fitted = sockets.length;
  let flying = 0;

  function fit() {
    flying = 0;
    for (let i = 0; i < fragments.length; i++) {
      fragments[i].age = LIFE;
      if (i < fitted) mesh.setMatrixAt(i, sockets[i]);
    }
    mesh.count = fitted;
    mesh.instanceMatrix.needsUpdate = true;
  }
  fit();

  function damage(integrity: number) {
    const left = Math.ceil(integrity / 20);
    if (integrity >= 100) {
      if (fitted === sockets.length) return;
      fitted = sockets.length;
      fit();
      return;
    }
    if (left >= fitted) return;
    hull.updateWorldMatrix(true, false);
    while (fitted > left) {
      const i = --fitted;
      const f = fragments[i];
      matrix.multiplyMatrices(hull.matrixWorld, sockets[i]).decompose(f.position, f.rotation, scale);
      const sign = i % 2 ? 1 : -1;
      f.velocity.set(sign * 2.7, 2.7 + Math.random(), 2.2).applyQuaternion(f.rotation).addScaledVector(ctx.rover.velocity, 0.57);
      f.axis.set(sign, -0.4, Math.random() - 0.5).normalize();
      f.rate = 7 + Math.random() * 6;
      f.age = 0;
      flying++;
    }
  }

  return {
    get fitted() { return fitted; },
    get flying() { return flying; },
    damage,
    clear() { if (flying) fit(); },
    shift(dx: number, dy: number, dz: number) {
      if (!flying) return;
      for (let i = fitted; i < fragments.length; i++) {
        const p = fragments[i].position;
        p.x += dx;
        p.y += dy;
        p.z += dz;
      }
    },
    step(dt: number) {
      if (!flying) return;
      hull.updateWorldMatrix(true, false);
      inverse.copy(hull.matrixWorld).invert();
      let slot = fitted;
      for (let i = fitted; i < fragments.length; i++) {
        const f = fragments[i];
        if (f.age >= LIFE) continue;
        f.age += dt;
        if (f.age >= LIFE) {
          flying--;
          continue;
        }
        const p = f.position;
        const v = f.velocity;
        v.y += ctx.worlds.current.gravity * dt;
        p.addScaledVector(v, dt);
        const floor = Math.max(ctx.terrain.heightAt(p.x, p.z), ctx.water?.levelAt(p.x, p.z) ?? -Infinity) + 0.08;
        if (p.y < floor && v.y < 0) {
          p.y = floor;
          v.y *= -0.31;
          v.x *= 0.68;
          v.z *= 0.68;
          f.rate *= 0.5;
        }
        f.rotation.multiply(spin.setFromAxisAngle(f.axis, f.rate * dt));
        scale.setScalar(Math.min(1, (LIFE - f.age) * 3));
        matrix.compose(p, f.rotation, scale).premultiply(inverse);
        mesh.setMatrixAt(slot++, matrix);
      }
      mesh.count = slot;
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
    },
  };
}
