/**
 * The park's loose props. Each one is a kit prop spawned through the kit (so it sleeps until
 * touched, has the kit's mass and makes the kit's sounds), but they are DRAWN in batches: every
 * prop of the same kind shares one InstancedMesh that follows the simulated bodies. Eighty
 * loose toys then cost about a dozen draw calls instead of eighty.
 */
import * as THREE from 'three';
import type { PropSet, Placement } from '../../props';
import type { DynamicHandle, DynamicOptions } from '../../../types';

export interface Toy {
  readonly handle: DynamicHandle;
  /** Which attraction it belongs to, e.g. 'domino'. */
  readonly group: string;
}

interface Entry extends Toy {
  /** Where it was spawned, on the ground plane. */
  homeX: number;
  homeZ: number;
  batch: Batch | null;
  index: number;
  /** Transform of the drawn mesh inside the prop (the kit lifts and scales balls this way). */
  local: THREE.Matrix4 | null;
  /** The instance already shows the pose the body went to sleep in. */
  settled: boolean;
  /** Squared distance from the park centre when it last moved. */
  distanceSq: number;
  /** Seconds it has been on the move outside the park. */
  away: number;
  /** Seconds it has been awake but barely moving. */
  calm: number;
  /** Put to sleep by hand once it has been calm for long enough (see CALM_SECONDS). */
  lull: boolean;
}

interface Batch {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  shadow: boolean;
  entries: Entry[];
  mesh: THREE.InstancedMesh | null;
}

/** How long a toy may keep moving outside the park before it is fetched back. */
const AWAY_SECONDS = 5;
/**
 * A round toy slower than this (m/s and rad/s, squared) for CALM_SECONDS is put to sleep by hand.
 * The engine should do that itself, but a canister lying on its side keeps rolling at a crawl
 * for ever and never qualifies. Only for toys added with `lull`: a domino that has just been
 * nudged is every bit as slow for a moment, and freezing it there would stop the whole run.
 */
const CALM_SPEED_SQ = 0.2 * 0.2;
const CALM_SPIN_SQ = 0.5 * 0.5;
const CALM_SECONDS = 1.5;
/** Each awake toy has its speed looked at once in this many frames (the look-up allocates). */
const CALM_EVERY = 8;
/** Radius around the rover that toys are not sent home into, metres. */
const KEEP_CLEAR = 3.2;
/** Slack round the furthest toy for the culling sphere: the size of a toy and a frame of flight. */
const BOUNDS_MARGIN = 4;

const _m = new THREE.Matrix4();

export class ToyBox {
  /** Bodies currently awake, as of the last update. */
  awake = 0;

  private readonly entries: Entry[] = [];
  private readonly batches = new Map<string, Batch>();
  private readonly root = new THREE.Group();
  private readonly edgeSq: number;
  private readonly limitSq: number;
  private frame = 0;
  /** Shared by every batch: a sphere round the park that grows when something is knocked out of it. */
  private readonly bounds: THREE.Sphere;
  /** Where the rover is: nothing is sent home on top of it. */
  private roverX = Infinity;
  private roverZ = Infinity;

  /**
   * Toys that keep moving beyond `edge` metres from the centre (the open ground slopes, so a ball
   * out there can roll for minutes), or get further than `limit`, go home by themselves.
   */
  constructor(
    private readonly props: PropSet,
    private readonly centerX: number,
    private readonly centerZ: number,
    edge: number,
    limit: number,
  ) {
    this.edgeSq = edge * edge;
    this.limitSq = limit * limit;
    this.bounds = new THREE.Sphere(new THREE.Vector3(centerX, 2, centerZ), edge + BOUNDS_MARGIN);
    this.root.name = 'park-toys';
    props.group.add(this.root);
  }

  get all(): readonly Toy[] {
    return this.entries;
  }

  /**
   * Spawn a kit prop as a loose body. `shadow: false` for small things whose shadow nobody misses,
   * `lull: true` for round things that would otherwise never come to rest.
   */
  add(group: string, prop: THREE.Group, at: Placement, opts: DynamicOptions & { shadow?: boolean; lull?: boolean } = {}): Toy {
    const { shadow = true, lull = false, ...body } = opts;
    const handle = this.props.spawn(prop, at, body);
    const home = handle.body.translation();
    const distanceSq = (home.x - this.centerX) ** 2 + (home.z - this.centerZ) ** 2;
    const entry: Entry = { handle, group, homeX: home.x, homeZ: home.z, batch: null, index: -1, local: null, settled: false, distanceSq, away: 0, calm: 0, lull };
    this.entries.push(entry);

    // A kit toy is one painted mesh in a group; anything else keeps drawing itself.
    const mesh = prop.children.length === 1 ? prop.children[0] : null;
    if (mesh instanceof THREE.Mesh && !Array.isArray(mesh.material)) {
      const key = `${mesh.geometry.uuid}|${mesh.material.uuid}|${shadow ? 1 : 0}`;
      let batch = this.batches.get(key);
      if (!batch) {
        batch = { geometry: mesh.geometry, material: mesh.material, shadow, entries: [], mesh: null };
        this.batches.set(key, batch);
      }
      mesh.updateMatrix();
      const identity = mesh.position.lengthSq() === 0 && mesh.scale.x === 1 && mesh.scale.y === 1 && mesh.scale.z === 1 && mesh.quaternion.w === 1;
      entry.local = identity ? null : mesh.matrix.clone();
      entry.batch = batch;
      entry.index = batch.entries.length;
      batch.entries.push(entry);
      prop.visible = false;
    }
    return entry;
  }

  /** Create the instanced meshes. Call once, after every toy was added. */
  build(): void {
    for (const batch of this.batches.values()) {
      const mesh = new THREE.InstancedMesh(batch.geometry, batch.material, batch.entries.length);
      mesh.name = 'park-toy-batch';
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = batch.shadow;
      mesh.receiveShadow = true;
      // Instances fly about, so three's own per-instance bounds would be stale: `update` keeps this one right.
      mesh.boundingSphere = this.bounds;
      batch.mesh = mesh;
      for (const entry of batch.entries) this.write(entry);
      this.root.add(mesh);
    }
  }

  private write(entry: Entry): void {
    const batch = entry.batch;
    if (!batch?.mesh) return;
    const object = entry.handle.object;
    _m.compose(object.position, object.quaternion, object.scale);
    if (entry.local) _m.multiply(entry.local);
    batch.mesh.setMatrixAt(entry.index, _m);
    batch.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Put one toy back where it started. It lands on whatever is under it and falls asleep again. */
  home(toy: Toy): void {
    const entry = toy as Entry;
    entry.handle.reset();
    entry.settled = false;
    entry.distanceSq = (entry.homeX - this.centerX) ** 2 + (entry.homeZ - this.centerZ) ** 2;
    entry.away = 0;
    entry.calm = 0;
  }

  /**
   * Like `home`, but not while the rover stands on the toy's spot: a body appearing inside the
   * rover would throw both. Returns false when it has to wait.
   */
  tryHome(toy: Toy): boolean {
    const entry = toy as Entry;
    const dx = entry.homeX - this.roverX;
    const dz = entry.homeZ - this.roverZ;
    if (dx * dx + dz * dz < KEEP_CLEAR * KEEP_CLEAR) return false;
    this.home(entry);
    return true;
  }

  /** Put every toy back where it started. */
  reset(): void {
    for (const entry of this.entries) this.home(entry);
  }

  /** @param rover Where the rover is, so nothing is sent home underneath it. */
  update(dt: number, rover?: { readonly x: number; readonly z: number }): void {
    let awake = 0;
    let furthestSq = 0;
    this.frame++;
    this.roverX = rover ? rover.x : Infinity;
    this.roverZ = rover ? rover.z : Infinity;
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      if (entry.distanceSq > furthestSq) furthestSq = entry.distanceSq;
      const sleeping = entry.handle.body.isSleeping();
      if (sleeping) {
        if (entry.settled) continue;
        // Start counting afresh next time it wakes: it must not be put to sleep the moment it is touched.
        entry.calm = 0;
      } else {
        awake++;
        const p = entry.handle.object.position;
        const dx = p.x - this.centerX;
        const dz = p.z - this.centerZ;
        const distanceSq = dx * dx + dz * dz;
        entry.distanceSq = distanceSq;
        if (distanceSq > furthestSq) furthestSq = distanceSq;
        entry.away = distanceSq > this.edgeSq ? entry.away + dt : 0;
        // (If the rover is in the way the toy simply stays out a little longer.)
        if ((entry.away > AWAY_SECONDS || distanceSq > this.limitSq || p.y < -6) && this.tryHome(entry)) continue;
        if (entry.lull && (this.frame + i) % CALM_EVERY === 0) {
          const body = entry.handle.body;
          const v = body.linvel();
          const w = body.angvel();
          const calm = v.x * v.x + v.y * v.y + v.z * v.z < CALM_SPEED_SQ && w.x * w.x + w.y * w.y + w.z * w.z < CALM_SPIN_SQ;
          entry.calm = calm ? entry.calm + dt * CALM_EVERY : 0;
          if (entry.calm >= CALM_SECONDS) {
            entry.calm = 0;
            body.sleep();
          }
        }
      }
      this.write(entry);
      entry.settled = sleeping;
    }
    this.awake = awake;
    this.bounds.radius = Math.max(Math.sqrt(this.edgeSq), Math.sqrt(furthestSq)) + BOUNDS_MARGIN;
  }

  dispose(): void {
    for (const batch of this.batches.values()) {
      // Geometry and material belong to the kit's shared cache.
      batch.mesh?.dispose();
      batch.mesh?.removeFromParent();
    }
    this.batches.clear();
    this.entries.length = 0;
    this.root.removeFromParent();
  }
}
