/** Paint on a deck: flat shapes a hair above it, sculpted into one mesh that draws with the pack's deck paint. */
import * as THREE from 'three';
import type { Sculpt } from '../../../world/props';

/** A flat polygon facing up at height `y`, from [x, z] corners in either order (convex, or a fan from the first corner). */
export function flat(s: Sculpt, points: readonly (readonly [number, number])[], color: string, y: number): void {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[(i + 1) % points.length];
    area += ax * bz - bx * az;
  }
  // Seen from above with +Z towards the viewer a positive area runs clockwise: turn it round.
  const order = area > 0 ? [...points].reverse() : points;
  const positions: number[] = [];
  const normals: number[] = [];
  for (const [x, z] of order) {
    positions.push(x, y, z);
    normals.push(0, 1, 0);
  }
  const index: number[] = [];
  for (let i = 1; i + 1 < order.length; i++) index.push(0, i, i + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);
  s.add(geometry, color);
}

/** A straight band `width` wide from (x0, z0) to (x1, z1). */
export function stripe(s: Sculpt, x0: number, z0: number, x1: number, z1: number, width: number, color: string, y: number): void {
  const length = Math.hypot(x1 - x0, z1 - z0);
  if (length < 1e-6) return;
  const nx = (-(z1 - z0) / length) * (width / 2);
  const nz = ((x1 - x0) / length) * (width / 2);
  flat(
    s,
    [
      [x0 + nx, z0 + nz],
      [x1 + nx, z1 + nz],
      [x1 - nx, z1 - nz],
      [x0 - nx, z0 - nz],
    ],
    color,
    y,
  );
}
