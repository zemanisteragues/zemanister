/**
 * Every small light at High Table (runway studs, lip reflectors, gate bar, strip markers) in
 * ONE self-lit mesh. A light is a run of vertices; lighting it rewrites their colours, so a
 * hundred independent lights cost one draw call and no material of their own. No real lights.
 */
import * as THREE from 'three';

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);

export class Lights {
  private readonly positions: number[] = [];
  private readonly indices: number[] = [];
  /** Per light: first vertex and vertex count. */
  private readonly starts: number[] = [];
  private readonly counts: number[] = [];
  private colors: THREE.BufferAttribute | null = null;
  private geometry: THREE.BufferGeometry | null = null;
  private material: THREE.MeshBasicMaterial | null = null;
  private dirty = false;

  /** Add a geometry (consumed) as one light; returns its handle. */
  add(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): number {
    const position = geometry.getAttribute('position');
    const base = this.positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      _v.fromBufferAttribute(position, i).applyMatrix4(matrix);
      this.positions.push(_v.x, _v.y, _v.z);
    }
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i++) this.indices.push(base + (index ? index.getX(i) : i));
    geometry.dispose();
    this.starts.push(base);
    this.counts.push(position.count);
    return this.starts.length - 1;
  }

  /**
   * A low stud lying on the ground: `width` across, `length` along `heading`, `height` proud.
   * `rise` is how much higher its far end is than its near end (it lies on a slope).
   */
  stud(x: number, y: number, z: number, width: number, height: number, length: number, heading = 0, rise = 0): number {
    _q.setFromEuler(_e.set(Math.atan2(rise, length), heading, 0, 'YXZ'));
    _m.compose(_v.set(x, y + height / 2, z), _q, _s);
    return this.add(new THREE.BoxGeometry(width, height, length), _m);
  }

  build(name: string): THREE.Mesh {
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
    mesh.name = name;
    return mesh;
  }

  /** Colour a light: `color` times `intensity` (above 1 is HDR and blooms). Call `flush` when done. */
  set(handle: number, color: THREE.Color, intensity: number): void {
    const colors = this.colors;
    if (!colors || handle < 0 || handle >= this.starts.length) return;
    const array = colors.array as Float32Array;
    const r = color.r * intensity;
    const g = color.g * intensity;
    const b = color.b * intensity;
    const end = (this.starts[handle] + this.counts[handle]) * 3;
    for (let i = this.starts[handle] * 3; i < end; i += 3) {
      array[i] = r;
      array[i + 1] = g;
      array[i + 2] = b;
    }
    this.dirty = true;
  }

  /** Send what `set` changed to the GPU: once per frame at most. */
  flush(): void {
    if (!this.dirty || !this.colors) return;
    this.colors.needsUpdate = true;
    this.dirty = false;
  }

  dispose(): void {
    this.geometry?.dispose();
    this.material?.dispose();
  }
}
