/** Small geometry helpers shared by the pack's places. */
import * as THREE from 'three';

/**
 * A flat ribbon `width` metres wide along a line of points on the ground plane, at height
 * `y`, facing up. Position and normal only: for a self-lit material.
 */
export function ribbon(points: readonly { x: number; z: number }[], width: number, y: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  const half = width / 2;
  for (let i = 0; i < points.length; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    // To the left of the direction of travel.
    const lx = (b.z - a.z) / length;
    const lz = -(b.x - a.x) / length;
    const p = points[i];
    positions.push(p.x + lx * half, y, p.z + lz * half, p.x - lx * half, y, p.z - lz * half);
    normals.push(0, 1, 0, 0, 1, 0);
    if (i > 0) {
      const k = i * 2;
      index.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}
