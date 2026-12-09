/**
 * Every light in the gym that changes colour (shuttle lines, sled distance lamps, the prize
 * light) lives in ONE self-lit mesh. A light is a named run of vertices; changing it rewrites
 * their colours, so a dozen independent lights cost a single draw call and no extra materials.
 */
import * as THREE from 'three';

interface Range {
  start: number;
  count: number;
}

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();

export class Signals {
  private readonly positions: number[] = [];
  private readonly indices: number[] = [];
  private readonly ranges = new Map<string, Range[]>();
  private colors: THREE.BufferAttribute | null = null;
  private geometry: THREE.BufferGeometry | null = null;
  private material: THREE.MeshBasicMaterial | null = null;

  /** Add a box (local to the mesh) to the light called `id`. */
  box(id: string, w: number, h: number, d: number, x: number, y: number, z: number): this {
    const box = new THREE.BoxGeometry(w, h, d);
    _m.makeTranslation(x, y, z);
    return this.add(id, box, _m);
  }

  /** Add any geometry to the light called `id`. The geometry is consumed. */
  add(id: string, geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): this {
    const position = geometry.getAttribute('position');
    const base = this.positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      _v.fromBufferAttribute(position, i).applyMatrix4(matrix);
      this.positions.push(_v.x, _v.y, _v.z);
    }
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i++) this.indices.push(base + (index ? index.getX(i) : i));
    const list = this.ranges.get(id) ?? [];
    list.push({ start: base, count: position.count });
    this.ranges.set(id, list);
    geometry.dispose();
    return this;
  }

  build(): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    this.colors = new THREE.Float32BufferAttribute(new Float32Array(this.positions.length), 3);
    this.colors.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('color', this.colors);
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    this.geometry = geometry;
    this.material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.name = 'gym-signals';
    return mesh;
  }

  /** Colour a light. Above 1 the colour is HDR and blooms. */
  set(id: string, color: string, intensity: number): void {
    const colors = this.colors;
    const list = this.ranges.get(id);
    if (!colors || !list) return;
    _c.set(color).multiplyScalar(intensity);
    for (const { start, count } of list) {
      for (let i = start; i < start + count; i++) colors.setXYZ(i, _c.r, _c.g, _c.b);
    }
    colors.needsUpdate = true;
  }

  dispose(): void {
    this.geometry?.dispose();
    this.material?.dispose();
  }
}
