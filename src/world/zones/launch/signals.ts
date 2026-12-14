/**
 * Every self-lit surface of the launch complex in ONE unlit mesh: the lamps that never change
 * (floodlight faces, strip lights, the mast's markers) and the lights that do (the plates, the
 * pad's studs, the lander painted in front of the spawn, the beacon on the crane). The colour
 * is carried per vertex, brighter than white where it should bloom; a changing light is a run
 * of vertices whose colours are rewritten, so all of them together cost one draw call and no
 * material is ever touched.
 */
import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _c = new THREE.Color();

const HALF_PI = Math.PI / 2;

export class Signals {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];
  /** Per light: first vertex and vertex count of each of its runs, flattened. */
  private readonly runs: number[][] = [];
  private attribute: THREE.BufferAttribute | null = null;
  private geometry: THREE.BufferGeometry | null = null;
  private material: THREE.MeshBasicMaterial | null = null;
  private dirty = false;

  /** A new light (dark until painted). Returns its handle. */
  light(): number {
    this.runs.push([]);
    return this.runs.length - 1;
  }

  /**
   * Add a geometry (consumed) under `matrix`. With a `light` it belongs to that light; without,
   * it is a lamp that keeps `color` times `gain` for ever.
   */
  add(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4 | null, light: number | null, color = '#000000', gain = 1): this {
    const position = geometry.getAttribute('position');
    const base = this.positions.length / 3;
    _c.set(color).multiplyScalar(gain);
    for (let i = 0; i < position.count; i++) {
      _v.fromBufferAttribute(position, i);
      if (matrix) _v.applyMatrix4(matrix);
      this.positions.push(_v.x, _v.y, _v.z);
      this.colors.push(_c.r, _c.g, _c.b);
    }
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i++) this.indices.push(base + (index ? index.getX(i) : i));
    if (light !== null) this.runs[light].push(base, position.count);
    geometry.dispose();
    return this;
  }

  /** A box centred on (x, y, z), turned `yaw` about Y. */
  box(light: number | null, w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0, color?: string, gain?: number): this {
    _m.makeRotationY(yaw).setPosition(x, y, z);
    return this.add(new THREE.BoxGeometry(w, h, d), _m, light, color, gain);
  }

  /** A flat ring sector facing up at height `y` round (x, z). Angle 0 is +X, a quarter turn is -Z. */
  arc(light: number | null, x: number, y: number, z: number, r0: number, r1: number, from: number, to: number, steps: number, color?: string, gain?: number): this {
    const geometry = new THREE.RingGeometry(r0, r1, Math.max(1, steps), 1, from, to - from);
    geometry.rotateX(-HALF_PI);
    _m.makeTranslation(x, y, z);
    return this.add(geometry, _m, light, color, gain);
  }

  /** A flat convex polygon facing up at height `y`: [x, z] corners in either order. */
  flat(light: number | null, points: readonly (readonly [number, number])[], y: number, color?: string, gain?: number): this {
    return this.add(flatPolygon(points, y), null, light, color, gain);
  }

  build(name: string): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    this.attribute = new THREE.Float32BufferAttribute(this.colors, 3);
    this.attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('color', this.attribute);
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    this.geometry = geometry;
    this.material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.name = name;
    this.positions.length = this.colors.length = this.indices.length = 0;
    return mesh;
  }

  /** Colour a light: `color` times `gain` (above 1 it blooms). Nothing is uploaded until `flush`. */
  paint(light: number, color: THREE.Color, gain: number): void {
    const attribute = this.attribute;
    if (!attribute) return;
    const runs = this.runs[light];
    const r = color.r * gain;
    const g = color.g * gain;
    const b = color.b * gain;
    const data = attribute.array as Float32Array;
    for (let n = 0; n < runs.length; n += 2) {
      const end = (runs[n] + runs[n + 1]) * 3;
      for (let i = runs[n] * 3; i < end; i += 3) {
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
      }
    }
    this.dirty = true;
  }

  /** Send the colours painted since the last call to the GPU. Call once a frame. */
  flush(): void {
    if (!this.dirty || !this.attribute) return;
    this.attribute.needsUpdate = true;
    this.dirty = false;
  }

  dispose(): void {
    this.geometry?.dispose();
    this.material?.dispose();
    this.geometry = null;
    this.material = null;
    this.attribute = null;
  }
}

/** A convex polygon lying flat at height `y`, facing up whichever way its corners run. */
export function flatPolygon(points: readonly (readonly [number, number])[], y: number): THREE.BufferGeometry {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, z0] = points[i];
    const [x1, z1] = points[(i + 1) % points.length];
    area += x0 * z1 - x1 * z0;
  }
  // Seen from above with +Z towards the viewer, a positive shoelace sum runs clockwise: turn it round.
  const order = area > 0 ? [...points].reverse() : points;
  const positions: number[] = [];
  const normals: number[] = [];
  for (const [x, z] of order) {
    positions.push(x, y, z);
    normals.push(0, 1, 0);
  }
  const indices: number[] = [];
  for (let i = 1; i + 1 < order.length; i++) indices.push(0, i, i + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}
