/**
 * Pooled instancing: ONE instanced mesh per species per level of detail for the whole world.
 *
 * A cell's plants of one species are a run of instances. The runs of the cells in view are
 * packed end to end, so the meshes hold exactly what is drawn: a species costs two draw calls
 * (its full shape near, its simple shape far) however much of the world is planted, and what
 * is behind the camera costs nothing at all. Packing is a few block copies, done only when
 * the set of cells in view changes. On a trip between worlds a mesh draws only a share of what
 * it holds (`Level.thin`, fed by the stream's share through layers.ts).
 */
import * as THREE from 'three';

/** One species' plants in one cell: what the meshes are packed from. Blocks are reused. */
export interface Block {
  /** Plants in it. */
  n: number;
  readonly capacity: number;
  /** Instance matrices (16 each), colours (3) and touch values (lean x, lean z, lift or fold). */
  readonly mat: Float32Array;
  readonly col: Float32Array;
  readonly touch: Float32Array;
  /** How near the rover must come to touch each, its height, and the pose it rests in. */
  readonly rad: Float32Array;
  readonly top: Float32Array;
  readonly rest: Float32Array;
  /** Which lattice point of the cell each grew from: what a snapped plant is remembered by. */
  readonly tag: Uint16Array;
  /** 1: snapped. */
  readonly dead: Uint8Array;
  /** Index of its spring while it is bent, else -1. */
  readonly slot: Int16Array;
  /** The filled part of `mat`, `col` and `touch`, for copying. */
  matView: Float32Array;
  colView: Float32Array;
  touchView: Float32Array;
}

export function makeBlock(capacity: number): Block {
  const mat = new Float32Array(capacity * 16);
  const col = new Float32Array(capacity * 3);
  const touch = new Float32Array(capacity * 3);
  return {
    n: 0,
    capacity,
    mat,
    col,
    touch,
    rad: new Float32Array(capacity),
    top: new Float32Array(capacity),
    rest: new Float32Array(capacity),
    tag: new Uint16Array(capacity),
    dead: new Uint8Array(capacity),
    slot: new Int16Array(capacity),
    matView: mat.subarray(0, 0),
    colView: col.subarray(0, 0),
    touchView: touch.subarray(0, 0),
  };
}

/** Call when a block's `n` is final. */
export function sealBlock(block: Block): void {
  block.matView = block.mat.subarray(0, block.n * 16);
  block.colView = block.col.subarray(0, block.n * 3);
  block.touchView = block.touch.subarray(0, block.n * 3);
}

const LARGEST = 60000;

/** The instanced mesh of one level of detail. */
class Level {
  mesh: THREE.InstancedMesh;
  touch!: THREE.InstancedBufferAttribute;
  capacity: number;
  count = 0;
  private touched = false;
  /** How much of what it holds is drawn, 0 … 1 (`thin`): 1 but on a trip between worlds. */
  private share = 1;

  constructor(
    private readonly parent: THREE.Object3D,
    private readonly source: THREE.BufferGeometry,
    private readonly material: THREE.Material,
    private readonly name: string,
    capacity: number,
    private cast: boolean,
  ) {
    this.capacity = capacity;
    this.mesh = this.make();
  }

  private make(): THREE.InstancedMesh {
    // The shape's own buffers are shared with `source`; only what is per plant is new.
    const geometry = new THREE.BufferGeometry();
    for (const name of Object.keys(this.source.attributes)) geometry.setAttribute(name, this.source.getAttribute(name));
    geometry.setIndex(this.source.getIndex());
    this.touch = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);
    this.touch.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aTouch', this.touch);
    const mesh = new THREE.InstancedMesh(geometry, this.material, this.capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.name = this.name;
    mesh.count = 0;
    mesh.visible = false;
    // Its plants stand all round the camera: there is no box worth testing.
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = this.cast;
    mesh.receiveShadow = true;
    this.parent.add(mesh);
    return mesh;
  }

  /** Room for `needed` plants: a larger mesh replaces this one (rare; the buffers are sent again). */
  reserve(needed: number): void {
    if (needed <= this.capacity) return;
    const old = this.mesh;
    this.capacity = Math.min(LARGEST, Math.max(needed, Math.ceil(this.capacity * 1.5)));
    old.removeFromParent();
    old.geometry.dispose();
    old.dispose();
    this.mesh = this.make();
  }

  begin(): void {
    this.count = 0;
    this.touched = false;
  }

  /** Append a block's plants; returns where its run starts, or -1 if the mesh is full. */
  put(block: Block): number {
    const at = this.count;
    if (at + block.n > this.capacity) return -1;
    this.mesh.instanceMatrix.array.set(block.matView, at * 16);
    (this.mesh.instanceColor as THREE.InstancedBufferAttribute).array.set(block.colView, at * 3);
    this.touch.array.set(block.touchView, at * 3);
    this.count = at + block.n;
    return at;
  }

  /**
   * Draw this share of the plants it holds, from the first run (the stream's share: a trip
   * between worlds thins the dressing out as the ground falls away, core/stream/pool.ts).
   * Nothing else changes: `count` is what is packed, the buffers hold all of it, and at a
   * share of 1 the mesh draws what it always did.
   */
  thin(share: number): void {
    this.share = share;
    this.mesh.count = Math.ceil(this.count * share);
    this.mesh.visible = this.mesh.count > 0;
  }

  end(): void {
    const mesh = this.mesh;
    mesh.count = Math.ceil(this.count * this.share);
    mesh.visible = mesh.count > 0;
    if (this.count === 0) return;
    const color = mesh.instanceColor as THREE.InstancedBufferAttribute;
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, this.count * 16);
    mesh.instanceMatrix.needsUpdate = true;
    color.clearUpdateRanges();
    color.addUpdateRange(0, this.count * 3);
    color.needsUpdate = true;
    this.sendTouch();
  }

  /** One plant's touch values changed. */
  writeTouch(index: number, x: number, z: number, lift: number): void {
    const array = this.touch.array;
    array[index * 3] = x;
    array[index * 3 + 1] = z;
    array[index * 3 + 2] = lift;
    this.touched = true;
  }

  /** Send the touch values if any changed since the last frame. */
  flushTouch(): void {
    if (this.touched) this.sendTouch();
  }

  private sendTouch(): void {
    this.touched = false;
    if (this.count === 0) return;
    this.touch.clearUpdateRanges();
    this.touch.addUpdateRange(0, this.count * 3);
    this.touch.needsUpdate = true;
  }

  setCast(cast: boolean): void {
    this.cast = cast;
    this.mesh.castShadow = cast;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

/** The two meshes of one species, and the blocks its cells are filled into. */
export class Pool {
  readonly near: Level;
  readonly far: Level | null;
  readonly nearTriangles: number;
  readonly farTriangles: number;
  private readonly free: Block[] = [];
  /** Blocks made so far. */
  made = 0;

  constructor(
    parent: THREE.Object3D,
    name: string,
    private readonly material: THREE.Material,
    private readonly nearShape: THREE.BufferGeometry,
    private readonly farShape: THREE.BufferGeometry | null,
    /** Most plants of this species one cell can hold. */
    readonly perCell: number,
    cast: boolean,
  ) {
    this.near = new Level(parent, nearShape, material, `${name}:near`, Math.min(LARGEST, Math.max(16, perCell * 6)), cast);
    this.far = farShape ? new Level(parent, farShape, material, `${name}:far`, Math.min(LARGEST, Math.max(16, perCell * 14)), false) : null;
    this.nearTriangles = (nearShape.getIndex()?.count ?? 0) / 3;
    this.farTriangles = farShape ? (farShape.getIndex()?.count ?? 0) / 3 : 0;
  }

  takeBlock(): Block {
    let block = this.free.pop();
    if (!block) {
      block = makeBlock(this.perCell);
      this.made++;
    }
    block.n = 0;
    return block;
  }

  giveBlock(block: Block): void {
    this.free.push(block);
  }

  dispose(): void {
    this.near.dispose();
    this.far?.dispose();
    this.nearShape.dispose();
    this.farShape?.dispose();
    this.material.dispose();
    this.free.length = 0;
  }
}
