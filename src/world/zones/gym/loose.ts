/**
 * The gym's loose equipment. Every piece is a simulated body, but pieces of the same shape are
 * DRAWN as one InstancedMesh that follows the bodies, and the set looks after the things the
 * engine does not: round weights that would crawl along for ever are put to sleep once they are
 * nearly still, anything shoved out of the yard is carried back to where it belongs, and so is
 * a piece that has gone to sleep under the ground (see SUNK).
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { DynamicHandle, GameContext } from '../../../types';

export interface Loose {
  readonly handle: DynamicHandle;
  /** What it is, e.g. 'dumbbell'. */
  readonly kind: string;
}

interface Entry extends Loose {
  homeX: number;
  homeZ: number;
  batch: Batch;
  index: number;
  /** The instance already shows the pose the body went to sleep in. */
  settled: boolean;
  /** Seconds it has been awake but barely moving. */
  calm: number;
  lull: boolean;
  /** Seconds spent outside the yard. */
  away: number;
  distanceSq: number;
}

interface Batch {
  geometry: THREE.BufferGeometry;
  shadow: boolean;
  entries: Entry[];
  mesh: THREE.InstancedMesh | null;
}

/** Slower than this (m/s and rad/s, squared) for CALM_SECONDS and a `lull` piece is put to sleep. */
const CALM_SPEED_SQ = 0.22 * 0.22;
const CALM_SPIN_SQ = 0.5 * 0.5;
const CALM_SECONDS = 1.4;
/** Each awake piece has its speed looked at once in this many frames (the look-up allocates). */
const CALM_EVERY = 8;
const AWAY_SECONDS = 4;
/**
 * A piece ASLEEP with its origin (a point on its underside) this far under the ground is
 * fetched. The physics sends home a loose body that comes to rest that deep, but it stops
 * looking at one that is asleep, and a body put to sleep while something awake leans on it
 * goes on falling, through the ground, before it lies still. Metres; the physics' own depth.
 */
const SUNK = 0.15;
/** Nothing is carried home to within this distance of the rover, metres. */
const KEEP_CLEAR = 3.4;
const BOUNDS_MARGIN = 5;

const STILL = { x: 0, y: 0, z: 0 };
const _m = new THREE.Matrix4();

let _touched = false;
const noteAwake = (other: RAPIER.Collider): void => {
  const body = other.parent();
  if (body && body.isDynamic() && !body.isSleeping()) _touched = true;
};

export class LooseSet {
  private readonly entries: Entry[] = [];
  private readonly batches = new Map<string, Batch>();
  private readonly root = new THREE.Group();
  private readonly bounds: THREE.Sphere;
  private readonly edgeSq: number;
  private frame = 0;
  private roverX = Infinity;
  private roverZ = Infinity;

  /** Pieces further than `edge` metres from the centre are carried home. */
  constructor(
    private readonly ctx: GameContext,
    parent: THREE.Object3D,
    private readonly material: THREE.Material,
    private readonly centerX: number,
    private readonly centerZ: number,
    edge: number,
    /** Height of the yard's level ground. */
    private readonly floorY: number,
  ) {
    this.edgeSq = edge * edge;
    this.bounds = new THREE.Sphere(new THREE.Vector3(centerX, 2, centerZ), edge + BOUNDS_MARGIN);
    this.root.name = 'gym-loose';
    parent.add(this.root);
  }

  get all(): readonly Loose[] {
    return this.entries;
  }

  /**
   * Draw the body behind `handle` with `geometry` (modelled in the body's own frame).
   * `lull` is for round things that never quite stop; `shadow: false` for small ones.
   */
  add(kind: string, geometry: THREE.BufferGeometry, handle: DynamicHandle, opts: { lull?: boolean; shadow?: boolean } = {}): Loose {
    const shadow = opts.shadow ?? true;
    const key = `${geometry.uuid}|${shadow ? 1 : 0}`;
    let batch = this.batches.get(key);
    if (!batch) {
      batch = { geometry, shadow, entries: [], mesh: null };
      this.batches.set(key, batch);
    }
    const home = handle.body.translation();
    const entry: Entry = {
      handle,
      kind,
      homeX: home.x,
      homeZ: home.z,
      batch,
      index: batch.entries.length,
      settled: false,
      calm: 0,
      lull: opts.lull ?? false,
      away: 0,
      distanceSq: (home.x - this.centerX) ** 2 + (home.z - this.centerZ) ** 2,
    };
    batch.entries.push(entry);
    this.entries.push(entry);
    return entry;
  }

  /** Create the instanced meshes. Call once, after every piece was added. */
  build(): void {
    for (const batch of this.batches.values()) {
      const mesh = new THREE.InstancedMesh(batch.geometry, this.material, batch.entries.length);
      mesh.name = 'gym-loose-batch';
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = batch.shadow;
      mesh.receiveShadow = true;
      // Instances move about, so three's own bounds would go stale: `update` keeps this one right.
      mesh.boundingSphere = this.bounds;
      batch.mesh = mesh;
      for (const entry of batch.entries) this.write(entry);
      this.root.add(mesh);
    }
  }

  private write(entry: Entry): void {
    const mesh = entry.batch.mesh;
    if (!mesh) return;
    const object = entry.handle.object;
    _m.compose(object.position, object.quaternion, object.scale);
    mesh.setMatrixAt(entry.index, _m);
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** Is something that is awake (the rover, another piece) touching this body, or about to? */
  private leanedOn(body: RAPIER.RigidBody): boolean {
    _touched = false;
    const world = this.ctx.physics.world;
    for (let c = body.numColliders() - 1; c >= 0 && !_touched; c--) world.contactPairsWith(body.collider(c), noteAwake);
    return _touched;
  }

  /** Put one piece back exactly where it started, asleep. */
  home(toy: Loose): void {
    const entry = toy as Entry;
    entry.handle.reset({ asleep: true });
    entry.settled = false;
    entry.calm = 0;
    entry.away = 0;
    entry.distanceSq = (entry.homeX - this.centerX) ** 2 + (entry.homeZ - this.centerZ) ** 2;
  }

  /** Like `home`, but not on top of the rover. Returns false when it has to wait. */
  tryHome(toy: Loose): boolean {
    const entry = toy as Entry;
    const dx = entry.homeX - this.roverX;
    const dz = entry.homeZ - this.roverZ;
    if (dx * dx + dz * dz < KEEP_CLEAR * KEEP_CLEAR) return false;
    this.home(entry);
    return true;
  }

  /** Send home every piece that `test` picks by where it is now. */
  homeWhere(test: (x: number, z: number, toy: Loose) => boolean): void {
    for (const entry of this.entries) {
      const p = entry.handle.object.position;
      if (test(p.x, p.z, entry)) this.home(entry);
    }
  }

  reset(): void {
    for (const entry of this.entries) this.tryHome(entry);
  }

  update(dt: number, rover?: { readonly x: number; readonly z: number }): void {
    this.frame++;
    this.roverX = rover ? rover.x : Infinity;
    this.roverZ = rover ? rover.z : Infinity;
    let furthestSq = 0;
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      if (entry.distanceSq > furthestSq) furthestSq = entry.distanceSq;
      const body = entry.handle.body;
      const sleeping = body.isSleeping();
      if (sleeping && entry.settled) continue;

      const p = entry.handle.object.position;
      const dx = p.x - this.centerX;
      const dz = p.z - this.centerZ;
      entry.distanceSq = dx * dx + dz * dz;
      if (entry.distanceSq > furthestSq) furthestSq = entry.distanceSq;
      // (The terrain is only asked where the yard's own level says so: it is level almost everywhere.)
      const sunk = sleeping && p.y < this.floorY - SUNK && p.y < this.ctx.terrain.heightAt(p.x, p.z) - SUNK;
      if (entry.distanceSq > this.edgeSq || sunk) {
        entry.away += dt;
        // At rest out there, or still rolling after a few seconds: fetch it (unless the rover is on its spot).
        if ((sleeping || entry.away > AWAY_SECONDS) && this.tryHome(entry)) {
          this.write(entry);
          continue;
        }
      } else {
        entry.away = 0;
      }

      if (sleeping) {
        entry.calm = 0;
      } else if (entry.lull && (this.frame + i) % CALM_EVERY === 0) {
        const v = body.linvel();
        const w = body.angvel();
        const calm = v.x * v.x + v.y * v.y + v.z * v.z < CALM_SPEED_SQ && w.x * w.x + w.y * w.y + w.z * w.z < CALM_SPIN_SQ;
        entry.calm = calm ? entry.calm + dt * CALM_EVERY : 0;
        if (entry.calm >= CALM_SECONDS) {
          entry.calm = 0;
          // Forced asleep under a rover or a neighbour that is still awake, it would sink through
          // the ground (see SUNK): there it is only stopped, and the engine puts it to sleep
          // itself once everything it touches is still as well.
          if (this.leanedOn(body)) {
            body.setLinvel(STILL, false);
            body.setAngvel(STILL, false);
          } else {
            body.sleep();
          }
        }
      }
      this.write(entry);
      // A piece asleep outside the yard, or under it, is looked at again next frame, until it can go home.
      entry.settled = sleeping && entry.distanceSq <= this.edgeSq && !sunk;
    }
    this.bounds.radius = Math.max(Math.sqrt(this.edgeSq), Math.sqrt(furthestSq)) + BOUNDS_MARGIN;
  }

  dispose(): void {
    for (const batch of this.batches.values()) {
      batch.mesh?.dispose();
      batch.mesh?.removeFromParent();
    }
    for (const entry of this.entries) {
      this.ctx.physics.remove(entry.handle);
      entry.handle.object.removeFromParent();
    }
    this.batches.clear();
    this.entries.length = 0;
    this.root.removeFromParent();
  }
}
