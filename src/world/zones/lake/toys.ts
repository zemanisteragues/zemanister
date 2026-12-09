/**
 * The lake's loose toys: beach balls and marker floats. Each is a kit prop spawned through the
 * kit (so it sleeps until touched, has the kit's mass and sounds, and the water system floats
 * it), but all toys of one look share one InstancedMesh that follows the simulated bodies.
 */
import * as THREE from 'three';
import type { Placement, PropSet } from '../../props';
import type { DynamicHandle, DynamicOptions, WaterApi } from '../../../types';

interface Toy {
  handle: DynamicHandle;
  homeX: number;
  homeZ: number;
  batch: Batch | null;
  index: number;
  /** Transform of the drawn mesh inside the prop (the kit lifts and scales balls this way). */
  local: THREE.Matrix4 | null;
  /** The instance already shows the pose the body went to sleep in. */
  settled: boolean;
  /** Seconds it has been outside the place. */
  away: number;
  /** Seconds it has been awake but barely moving. */
  calm: number;
}

interface Batch {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  toys: Toy[];
  mesh: THREE.InstancedMesh | null;
}

const AWAY_SECONDS = 5;
/**
 * A toy slower than this (m/s and rad/s, squared) for CALM_SECONDS is put to sleep by hand: a
 * ball bobbing on the water, like a canister on its side, never quite qualifies by itself.
 */
const CALM_SPEED_SQ = 0.2 * 0.2;
const CALM_SPIN_SQ = 0.5 * 0.5;
const CALM_SECONDS = 1.5;
/** Each awake toy has its speed looked at once in this many frames (the look-up allocates). */
const CALM_EVERY = 8;
/** Radius around the rover that toys are not sent home into, metres. */
const KEEP_CLEAR = 3.2;
/** A sleeping toy this far under the surface has sunk (no buoyancy): it goes home. */
const SUNK = 1.3;

const _m = new THREE.Matrix4();

export class FloatToys {
  private readonly toys: Toy[] = [];
  private readonly batches = new Map<string, Batch>();
  private readonly root = new THREE.Group();
  private readonly bounds: THREE.Sphere;
  private readonly edgeSq: number;
  private frame = 0;

  constructor(
    private readonly props: PropSet,
    private readonly centerX: number,
    private readonly centerZ: number,
    edge: number,
  ) {
    this.edgeSq = edge * edge;
    this.bounds = new THREE.Sphere(new THREE.Vector3(centerX, 0, centerZ), edge + 8);
    this.root.name = 'lake-toys';
    props.group.add(this.root);
  }

  /** Spawn a kit prop as a loose body, asleep exactly where it is put. */
  add(prop: THREE.Group, at: Placement, opts: DynamicOptions = {}): void {
    const handle = this.props.spawn(prop, at, opts);
    const home = handle.body.translation();
    const toy: Toy = { handle, homeX: home.x, homeZ: home.z, batch: null, index: -1, local: null, settled: false, away: 0, calm: 0 };
    this.toys.push(toy);
    // A kit toy is one painted mesh in a group; anything else keeps drawing itself.
    const mesh = prop.children.length === 1 ? prop.children[0] : null;
    if (mesh instanceof THREE.Mesh && !Array.isArray(mesh.material)) {
      const key = `${mesh.geometry.uuid}|${mesh.material.uuid}`;
      let batch = this.batches.get(key);
      if (!batch) {
        batch = { geometry: mesh.geometry, material: mesh.material, toys: [], mesh: null };
        this.batches.set(key, batch);
      }
      mesh.updateMatrix();
      toy.local = mesh.matrix.clone();
      toy.batch = batch;
      toy.index = batch.toys.length;
      batch.toys.push(toy);
      prop.visible = false;
    }
  }

  /** Create the instanced meshes. Call once, after every toy was added. */
  build(): void {
    for (const batch of this.batches.values()) {
      const mesh = new THREE.InstancedMesh(batch.geometry, batch.material, batch.toys.length);
      mesh.name = 'lake-toy-batch';
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Instances drift about, so three's own per-instance bounds would go stale.
      mesh.boundingSphere = this.bounds;
      batch.mesh = mesh;
      for (const toy of batch.toys) this.write(toy);
      this.root.add(mesh);
    }
  }

  private write(toy: Toy): void {
    const mesh = toy.batch?.mesh;
    if (!mesh) return;
    const object = toy.handle.object;
    _m.compose(object.position, object.quaternion, object.scale);
    if (toy.local) _m.multiply(toy.local);
    mesh.setMatrixAt(toy.index, _m);
    mesh.instanceMatrix.needsUpdate = true;
  }

  private home(toy: Toy): void {
    toy.handle.reset({ asleep: true });
    toy.settled = false;
    toy.away = 0;
    toy.calm = 0;
  }

  /** Send home every toy for which `inside(x, z)` holds, e.g. to clear the lanes before a race. */
  clear(inside: (x: number, z: number) => boolean): void {
    for (const toy of this.toys) {
      const p = toy.handle.object.position;
      if (inside(p.x, p.z) && !inside(toy.homeX, toy.homeZ)) this.home(toy);
    }
  }

  /** @param rover Where the rover is, so nothing is sent home on top of it. */
  update(dt: number, water: WaterApi | undefined, rover?: { readonly x: number; readonly z: number }): void {
    this.frame++;
    for (let i = 0; i < this.toys.length; i++) {
      const toy = this.toys[i];
      const body = toy.handle.body;
      const sleeping = body.isSleeping();
      const p = toy.handle.object.position;
      if (sleeping) {
        if (toy.settled) continue;
        toy.calm = 0;
        const level = water ? water.levelAt(p.x, p.z) : -Infinity;
        if (level - p.y > SUNK && this.clearOfRover(toy, rover)) {
          this.home(toy);
          continue;
        }
      } else {
        const dx = p.x - this.centerX;
        const dz = p.z - this.centerZ;
        toy.away = dx * dx + dz * dz > this.edgeSq ? toy.away + dt : 0;
        if ((toy.away > AWAY_SECONDS || p.y < -8) && this.clearOfRover(toy, rover)) {
          this.home(toy);
          continue;
        }
        if ((this.frame + i) % CALM_EVERY === 0) {
          const v = body.linvel();
          const w = body.angvel();
          const calm = v.x * v.x + v.y * v.y + v.z * v.z < CALM_SPEED_SQ && w.x * w.x + w.y * w.y + w.z * w.z < CALM_SPIN_SQ;
          toy.calm = calm ? toy.calm + dt * CALM_EVERY : 0;
          if (toy.calm >= CALM_SECONDS) {
            toy.calm = 0;
            body.sleep();
          }
        }
      }
      this.write(toy);
      toy.settled = sleeping;
    }
  }

  private clearOfRover(toy: Toy, rover?: { readonly x: number; readonly z: number }): boolean {
    if (!rover) return true;
    const dx = toy.homeX - rover.x;
    const dz = toy.homeZ - rover.z;
    return dx * dx + dz * dz > KEEP_CLEAR * KEEP_CLEAR;
  }

  dispose(): void {
    for (const batch of this.batches.values()) {
      // Geometry and material belong to the kit's shared cache.
      batch.mesh?.dispose();
      batch.mesh?.removeFromParent();
    }
    this.batches.clear();
    this.toys.length = 0;
    this.root.removeFromParent();
  }
}
