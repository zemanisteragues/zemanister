/**
 * The workshop's lines: the one line material the collider outlines draw with, a hidden
 * two-vertex object for the warm-up to compile it on, and the growing buffer a set of line
 * segments is kept in.
 *
 * WHY ITS OWN MATERIAL. The outlines must read over a world that may itself be drawn in
 * lines: opaque colours of their own in the vertices, no depth test, no fog, drawn last. No
 * other place draws line segments, so this is the one program the workshop brings that the
 * world has not drawn before. It is therefore not made with the place: the warm-up makes it
 * (or the lever's first throw), acquires its program on the hidden object, waits for the link
 * and uses it once, before anything is shown with it (wire.ts).
 *
 * RULES IT KEEPS. A buffer only ever grows (doubling: the old geometry is disposed), and
 * writing to it allocates nothing. Nothing here is culled by its bounds, which are never
 * taken: the lines change every frame and lie round the rover.
 */
import * as THREE from 'three';

/** Drawn after everything else, the pads' light included. */
const LAST = 40;

export interface Lines {
  readonly material: THREE.LineBasicMaterial;
  /** Never shown: what the warm-up compiles the material on. */
  readonly probe: THREE.LineSegments;
  dispose(): void;
}

export function createLines(parent: THREE.Object3D): Lines {
  const material = new THREE.LineBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, depthTest: false, depthWrite: false, fog: false });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(6), 3));
  const probe = new THREE.LineSegments(geometry, material);
  probe.name = 'ceres-workshop-line-probe';
  probe.visible = false;
  parent.add(probe);
  return {
    material,
    probe,
    dispose() {
      probe.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

/** A set of line segments that is rewritten in place: `clear`, `push` two vertices a segment, `commit`. */
export class LineBuffer {
  readonly object: THREE.LineSegments;
  private positions: Float32Array;
  private colors: Float32Array;
  /** Vertices written since the last `clear`. */
  count = 0;

  constructor(material: THREE.LineBasicMaterial, name: string, vertices: number) {
    this.positions = new Float32Array(vertices * 3);
    this.colors = new Float32Array(vertices * 3);
    this.object = new THREE.LineSegments(this.fresh(), material);
    this.object.name = name;
    this.object.frustumCulled = false;
    this.object.renderOrder = LAST;
    this.object.visible = false;
  }

  private fresh(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setDrawRange(0, 0);
    return geometry;
  }

  clear(): void {
    this.count = 0;
  }

  /** Room for `vertices` in all. What is written stays. */
  reserve(vertices: number): void {
    if (vertices * 3 <= this.positions.length) return;
    let room = this.positions.length / 3;
    while (room < vertices) room *= 2;
    const positions = new Float32Array(room * 3);
    const colors = new Float32Array(room * 3);
    positions.set(this.positions.subarray(0, this.count * 3));
    colors.set(this.colors.subarray(0, this.count * 3));
    this.positions = positions;
    this.colors = colors;
    this.object.geometry.dispose();
    this.object.geometry = this.fresh();
  }

  /** One vertex. Call `reserve` first: a vertex past the room there is, is dropped. */
  push(x: number, y: number, z: number, color: THREE.Color): void {
    const at = this.count * 3;
    if (at + 3 > this.positions.length) return;
    this.positions[at] = x;
    this.positions[at + 1] = y;
    this.positions[at + 2] = z;
    this.colors[at] = color.r;
    this.colors[at + 1] = color.g;
    this.colors[at + 2] = color.b;
    this.count++;
  }

  /** Move vertex `index` (written before) without touching its colour. */
  move(index: number, x: number, y: number, z: number): void {
    const at = index * 3;
    this.positions[at] = x;
    this.positions[at + 1] = y;
    this.positions[at + 2] = z;
  }

  /** Hand what was written to the GPU. `colors` false: only the places moved. */
  commit(colors = true): void {
    const geometry = this.object.geometry;
    geometry.setDrawRange(0, this.count);
    geometry.getAttribute('position').needsUpdate = true;
    if (colors) geometry.getAttribute('color').needsUpdate = true;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
  }
}
