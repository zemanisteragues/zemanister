/**
 * Paint on the ground: lines, bands, rings and arrows laid flat, a few centimetres over the
 * ice or the mat, each vertex at the height the ground really has there (the Rink is pressed
 * level, not exactly flat). Everything queued becomes ONE geometry with the kit's attributes
 * (position, normal, colour), for the kit's paint or its glow. No collider: it is paint.
 */
import * as THREE from 'three';

const TAU = Math.PI * 2;
const _color = new THREE.Color();

export class GroundPaint {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  /** `heightAt` is the terrain's; `lift` is how far over it the paint lies. */
  constructor(
    private readonly heightAt: (x: number, z: number) => number,
    private readonly lift = 0.03,
  ) {}

  get triangles(): number {
    return this.indices.length / 3;
  }

  private vertex(x: number, z: number, lift: number): number {
    this.positions.push(x, this.heightAt(x, z) + lift, z);
    this.colors.push(_color.r, _color.g, _color.b);
    return this.positions.length / 3 - 1;
  }

  /** A triangle that faces up whichever way its corners were given. */
  private face(a: number, b: number, c: number): void {
    const p = this.positions;
    const up = (p[b * 3 + 2] - p[a * 3 + 2]) * (p[c * 3] - p[a * 3]) - (p[b * 3] - p[a * 3]) * (p[c * 3 + 2] - p[a * 3 + 2]);
    if (up >= 0) this.indices.push(a, b, c);
    else this.indices.push(a, c, b);
  }

  /** A convex polygon from [x, z] corners. */
  poly(points: readonly (readonly [number, number])[], color: string, lift = this.lift): this {
    _color.set(color);
    const first = this.vertex(points[0][0], points[0][1], lift);
    let previous = this.vertex(points[1][0], points[1][1], lift);
    for (let i = 2; i < points.length; i++) {
      const next = this.vertex(points[i][0], points[i][1], lift);
      this.face(first, previous, next);
      previous = next;
    }
    return this;
  }

  /** A straight band `width` wide, cut into pieces of about 3 m so that it follows the ground. */
  line(x0: number, z0: number, x1: number, z1: number, width: number, color: string, lift = this.lift): this {
    const length = Math.hypot(x1 - x0, z1 - z0);
    if (length < 1e-4) return this;
    const nx = (-(z1 - z0) / length) * (width / 2);
    const nz = ((x1 - x0) / length) * (width / 2);
    const pieces = Math.max(1, Math.ceil(length / 3));
    for (let i = 0; i < pieces; i++) {
      const a = i / pieces;
      const b = (i + 1) / pieces;
      const ax = x0 + (x1 - x0) * a;
      const az = z0 + (z1 - z0) * a;
      const bx = x0 + (x1 - x0) * b;
      const bz = z0 + (z1 - z0) * b;
      this.poly(
        [
          [ax - nx, az - nz],
          [ax + nx, az + nz],
          [bx + nx, bz + nz],
          [bx - nx, bz - nz],
        ],
        color,
        lift,
      );
    }
    return this;
  }

  /** A flat ring (a disc when `inner` is 0) round (cx, cz), or the part of it between two bearings. */
  ring(cx: number, cz: number, inner: number, outer: number, color: string, segments = 48, from = 0, to = TAU, lift = this.lift): this {
    const count = Math.max(1, Math.round((segments * (to - from)) / TAU));
    for (let i = 0; i < count; i++) {
      const a = from + ((to - from) * i) / count;
      const b = from + ((to - from) * (i + 1)) / count;
      const corners: [number, number][] = [
        [cx + Math.sin(a) * outer, cz - Math.cos(a) * outer],
        [cx + Math.sin(b) * outer, cz - Math.cos(b) * outer],
      ];
      if (inner > 0) corners.push([cx + Math.sin(b) * inner, cz - Math.cos(b) * inner], [cx + Math.sin(a) * inner, cz - Math.cos(a) * inner]);
      else corners.push([cx, cz]);
      this.poly(corners, color, lift);
    }
    return this;
  }

  /** A row of chevrons pointing along `heading` (types.ts), the first with its tip near (x, z). */
  chevrons(x: number, z: number, heading: number, count: number, color: string, size = 1): this {
    const fx = -Math.sin(heading);
    const fz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = -Math.sin(heading);
    for (let i = 0; i < count; i++) {
      const tx = x + fx * (i * 1.5 + 0.7) * size;
      const tz = z + fz * (i * 1.5 + 0.7) * size;
      for (const side of [-1, 1]) {
        const wx = tx + (rx * side * 1.2 - fx) * size;
        const wz = tz + (rz * side * 1.2 - fz) * size;
        this.poly(
          [
            [tx, tz],
            [wx, wz],
            [wx - fx * 0.55 * size, wz - fz * 0.55 * size],
            [tx - fx * 0.55 * size, tz - fz * 0.55 * size],
          ],
          color,
        );
      }
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const count = this.positions.length / 3;
    const normals = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) normals[i * 3 + 1] = 1;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}
