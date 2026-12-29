/** One reusable burst of hot metal shards. The thin streaks follow ballistic arcs. */
import * as THREE from 'three';

const COUNT = 24;
const LIFE = 0.52;

export function createSparks(scene: THREE.Scene) {
  const geometry = new THREE.BufferGeometry();
  const points = new THREE.BufferAttribute(new Float32Array(COUNT * 6), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', points);
  const material = new THREE.LineBasicMaterial({
    color: new THREE.Color(5.4, 1.95, 0.32), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.LineSegments(geometry, material);
  mesh.name = material.name = 'Impact sparks';
  mesh.frustumCulled = false;
  // Leave the pool in the scene for the initial shader warm-up. The first
  // hard landing can happen during a high-speed drive.
  mesh.visible = false;
  scene.add(mesh);
  const velocity = new Float32Array(COUNT * 3);
  let age = LIFE;
  let gravity = 0;

  return {
    get active() { return age < LIFE; },
    shift(dx: number, dy: number, dz: number) {
      mesh.position.x += dx;
      mesh.position.y += dy;
      mesh.position.z += dz;
    },
    burst(origin: THREE.Vector3, g: number, calm: boolean) {
      age = 0;
      gravity = g;
      mesh.position.copy(origin);
      geometry.setDrawRange(0, (calm ? 6 : COUNT) * 2);
      for (let i = 0; i < COUNT; i++) {
        const phase = Math.random() * Math.PI * 2;
        const speed = (1.5 + Math.random() * 5) * (calm ? 0.4 : 1);
        velocity[i * 3] = Math.cos(phase) * speed;
        velocity[i * 3 + 1] = (0.14 + Math.random() * 0.8) * speed;
        velocity[i * 3 + 2] = Math.sin(phase) * speed;
      }
      mesh.visible = true;
    },
    step(dt: number) {
      age += dt;
      if (age >= LIFE) {
        mesh.visible = false;
        return;
      }
      material.opacity = 1 - age / LIFE;
      const tail = Math.max(0, age - 0.045);
      for (let i = 0; i < geometry.drawRange.count; i += 2) {
        const j = i * 1.5;
        const x = velocity[j], y = velocity[j + 1], z = velocity[j + 2];
        points.setXYZ(i, x * tail, y * tail + gravity * tail * tail * 0.5, z * tail);
        points.setXYZ(i + 1, x * age, y * age + gravity * age * age * 0.5, z * age);
      }
      points.needsUpdate = true;
    },
    clear() {
      age = LIFE;
      mesh.visible = false;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
