/**
 * Every light in the garden that can change brightness lives in one of two meshes: one opaque
 * (plates, strings, lamps) and one additive (light columns). A "cell" is a run of vertices that
 * brightens and fades together; its colour is its painted colour times its level, so levels above
 * 1 are HDR and bloom. Hundreds of independent lights cost one draw call each mesh.
 */
import * as THREE from 'three';

const SETTLED = 0.004;

export class LightField {
  readonly mesh: THREE.Mesh;
  private readonly positions: number[] = [];
  private readonly paint: number[] = [];
  private readonly indices: number[] = [];
  private readonly starts: number[] = [];
  private readonly rests: number[] = [];
  private readonly rates: number[] = [];
  private level = new Float32Array(0);
  private rest = new Float32Array(0);
  private rate = new Float32Array(0);
  private base = new Float32Array(0);
  private colors: THREE.BufferAttribute | null = null;

  /**
   * @param slow Reduced motion: every change eases in and out instead of snapping on.
   */
  constructor(
    private readonly material: THREE.Material,
    private readonly slow: boolean,
  ) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.name = 'garden-lights';
  }

  /**
   * Add a cell from a vertex-coloured geometry (consumed). `rest` is the level it settles at,
   * `rate` how fast it gets there, per second. Returns the cell's id.
   */
  add(geometry: THREE.BufferGeometry, rest = 1, rate = 5): number {
    const position = geometry.getAttribute('position');
    const color = geometry.getAttribute('color');
    const index = geometry.getIndex();
    const first = this.positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      this.positions.push(position.getX(i), position.getY(i), position.getZ(i));
      if (color) this.paint.push(color.getX(i), color.getY(i), color.getZ(i));
      else this.paint.push(1, 1, 1);
    }
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i++) this.indices.push(first + (index ? index.getX(i) : i));
    geometry.dispose();
    this.starts.push(first);
    this.rests.push(rest);
    this.rates.push(rate);
    return this.starts.length - 1;
  }

  /** Create the mesh. Call once, after every cell was added. */
  build(parent: THREE.Object3D): void {
    const cells = this.starts.length;
    this.starts.push(this.positions.length / 3);
    this.level = Float32Array.from(this.rests);
    this.rest = Float32Array.from(this.rests);
    this.rate = Float32Array.from(this.rates);
    this.base = Float32Array.from(this.paint);
    const geometry = this.mesh.geometry;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    this.colors = new THREE.BufferAttribute(new Float32Array(this.base.length), 3);
    this.colors.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('color', this.colors);
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    for (let id = 0; id < cells; id++) this.write(id);
    this.positions.length = this.paint.length = this.indices.length = 0;
    parent.add(this.mesh);
  }

  /** Jump to at least `peak`, then fade back to the resting level. */
  flash(id: number, peak: number): void {
    if (this.slow) {
      // No snap: lift the cell a little and let `update` ease it both ways.
      this.level[id] = Math.max(this.level[id], this.rest[id] + (peak - this.rest[id]) * 0.45);
    } else if (peak > this.level[id]) {
      this.level[id] = peak;
    }
    this.write(id);
  }

  /** Change the level the cell settles at; it eases there. */
  setRest(id: number, value: number): void {
    this.rest[id] = value;
  }

  update(dt: number): void {
    const level = this.level;
    const rest = this.rest;
    const slow = this.slow ? 0.5 : 1;
    for (let id = 0; id < level.length; id++) {
      const gap = rest[id] - level[id];
      if (gap === 0) continue;
      if (Math.abs(gap) < SETTLED) level[id] = rest[id];
      else level[id] += gap * (1 - Math.exp(-dt * this.rate[id] * slow));
      this.write(id);
    }
  }

  private write(id: number): void {
    const colors = this.colors;
    if (!colors) return;
    const out = colors.array as Float32Array;
    const k = this.level[id];
    const end = this.starts[id + 1] * 3;
    for (let i = this.starts[id] * 3; i < end; i++) out[i] = this.base[i] * k;
    colors.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

/** Opaque self-lit surface with per-vertex colour. */
export function glowMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
}

/** Additive light with per-vertex colour, for columns and sweeping beams. */
export function beamMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  });
}
