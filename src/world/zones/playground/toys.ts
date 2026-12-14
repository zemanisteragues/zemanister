/**
 * The park's loose props. Each one is a kit prop spawned through the kit (so it sleeps until
 * touched, has the kit's mass and makes the kit's sounds), but they are DRAWN together.
 *
 * AT REST, ONE MESH. A toy lying where it was laid is part of one merged mesh
 * ('park-toys-at-rest'): its vertices are written there where it lies, once, as it falls
 * asleep. It lies there asleep, or woken without being moved, as a crater dug anywhere on this
 * world wakes every body that touches the ground for a step (world/terrain.ts) and the reset
 * pad wakes every toy: what counts is that it has MOVED from where it was laid (`lies`), not
 * that its body is awake. A toy on the move is an instance in the batch of its kind
 * ('park-toy-batch', one InstancedMesh per kit geometry) that follows its body until it falls
 * asleep; its place in the merged mesh is folded to a point meanwhile, and a batch with nothing
 * on the move is not drawn. So the toys of a park at rest are ONE draw call, and one more in
 * the shadow pass, wherever they were left lying; each kind with a toy on the move is one more
 * of each for as long as it moves; a dig elsewhere costs the toys nothing, and the reset pad
 * only the kinds it truly moves. Reckoned, not driven.
 *
 * WHY. A batch per kind, always drawn, was fifteen draw calls here and fifteen more in the
 * shadow pass (four crates, four dominoes, three balls, two canisters, two pylons), and they
 * were in the Moon's busiest view: the one from the Comms Array's spawn back across the map,
 * which stood at 355 to 357 of the 360 calls scripts/perf.mjs allows, 29 of them counted as
 * these toys'. There the toys are now two. Reckoned, not driven.
 *
 * THE RULES IT KEEPS
 *  - Nothing looks different. The merged mesh is drawn with the toys' own material, throws and
 *    takes shadows as their batches did, and holds every toy vertex for vertex where its
 *    instance would stand. Toys that throw no shadow (`shadow: false`) lie in a merged mesh of
 *    their own.
 *  - Every toy keeps its own body, and the kit prop it was made from is left as the kit made
 *    it (hidden, as before).
 *  - The far-cull (core/farcull.ts) leaves out a batch of instances by the size of its largest
 *    instance, and any other mesh by its own size, which for one as wide as the park would be
 *    never. So the merged mesh is an InstancedMesh of one instance, and its geometry is given
 *    the bounding sphere of the largest toy: the far-cull judges it as it judged each batch,
 *    and the toys go out with distance exactly as they did. (Every toy here is under a metre
 *    in radius; the far-cull begins to tell sizes apart at 1.9 m on the high tier, 2 m on
 *    medium and 2.25 m on low. Reckoned, not driven.) It is also why the merged mesh is drawn
 *    by the very programs the batches are. What the frustum culls by is the sphere round the
 *    park that every batch shares, as before. A batch the far-cull measures with nothing on the
 *    move is to it as wide as the park, so it never leaves that one out, and it is not drawn
 *    anyway. A batch has therefore no far-cull verdict of its own to go by when a toy stirs in
 *    it, and one measured later would begin a history of its own (the merged mesh, left out
 *    from afar, comes back a little nearer than it went: the far-cull's RETURN). So a batch
 *    with a toy on the move is shown only while the far-cull shows the merged mesh, read off
 *    that mesh's layer mask a frame late (the far-cull has the last turn of a frame), and not
 *    refreshed while the game stands still (photo mode, where only the far-cull keeps its
 *    turn).
 *  - The drawing makes nothing in a frame. A toy's place in the merged mesh and the room for
 *    it in its batch are made when the park is built, and what changes in the merged mesh is
 *    sent to the card as one span an attribute, kept from one frame to the next.
 *
 * DEBUG. `awake`, `moving` and `meshes` below, which the park shows as `debug.toys`
 * (`__zemanister.systems['zone:playground'].debug`). A toy woken where it lies is counted in
 * `awake` and not in `moving`.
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
  /**
   * Its instance in the batch while it is on the move; -1 while it lies in the merged mesh,
   * where it was laid: asleep, or woken without being moved (see `lies`).
   */
  index: number;
  /** Its first vertex in the merged mesh. */
  first: number;
  /** Transform of the drawn mesh inside the prop (the kit lifts and scales balls this way). */
  local: THREE.Matrix4 | null;
  /** Where its prop stood and how it was turned when it was last written into the merged mesh: what `lies` measures from. */
  laidAt: THREE.Vector3;
  laidTurn: THREE.Quaternion;
  /** The body is asleep and the merged mesh shows it where it lies (to within what `lies` allows). */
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

/** A stretch of an attribute's array that waits to be sent to the card: the shape three keeps in `updateRanges`. */
interface Span {
  start: number;
  count: number;
}

/** The toys of one material that lie still, merged into one mesh. */
interface Rest {
  mesh: THREE.InstancedMesh;
  /** The mesh's own arrays, three numbers a vertex, and the attributes that carry them. */
  points: Float32Array;
  normals: Float32Array;
  position: THREE.BufferAttribute;
  normal: THREE.BufferAttribute;
  /** What has been written to each array since it was last sent. */
  positionSpan: Span;
  normalSpan: Span;
}

/** The toys of one kind: one kit geometry, one material, throwing a shadow or not. */
interface Batch {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  shadow: boolean;
  /** The geometry's own arrays (three numbers a vertex) and index, read whenever a toy is written into the merged mesh. */
  points: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  corners: ArrayLike<number>;
  /** Radius of the geometry's bounding sphere. */
  radius: number;
  entries: Entry[];
  /** The toys on the move by instance, in its first `mesh.count` places; as long as `entries`. */
  moving: Entry[];
  /** The instances that follow the toys on the move, and the merged mesh the others lie in. Made by `build`. */
  mesh: THREE.InstancedMesh | null;
  rest: Rest | null;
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
/**
 * A toy still lies where it was laid while its prop is within a millimetre of that place
 * (LAID_REACH_SQ, squared) and turned from it by an angle whose half has a cosine over
 * 1 - 1e-7 (LAID_TURN, that cosine squared): 0.05 degrees, under a millimetre at the rim of
 * any toy here. A body woken for a step without being pushed stays well inside both; a toy
 * that creeps out of them over several digs is laid again where it then lies, so nothing adds
 * up. Reckoned, not driven.
 */
const LAID_REACH_SQ = 0.001 * 0.001;
const LAID_TURN = (1 - 1e-7) ** 2;

const _m = new THREE.Matrix4();

/** The array of a plain attribute of three floats a vertex, which is what the kit's geometry is made of; null for any other. */
function floats(geometry: THREE.BufferGeometry, name: string): Float32Array | null {
  const attribute = geometry.getAttribute(name);
  return attribute instanceof THREE.BufferAttribute && attribute.itemSize === 3 && attribute.array instanceof Float32Array ? attribute.array : null;
}

/**
 * Have `count` numbers of an attribute's array sent to the card, from `start`. One span an
 * attribute, widened until three has sent it (three empties the list when it has) and then
 * used again, so that a frame in which many toys stir or settle makes no span of its own.
 */
function touch(attribute: THREE.BufferAttribute, span: Span, start: number, count: number): void {
  if (attribute.updateRanges.length === 0) {
    span.start = start;
    span.count = count;
    attribute.updateRanges.push(span);
  } else {
    const end = Math.max(span.start + span.count, start + count);
    span.start = Math.min(span.start, start);
    span.count = end - span.start;
  }
  attribute.needsUpdate = true;
}

export class ToyBox {
  /** Bodies currently awake, as of the last update. */
  awake = 0;
  /** Toys drawn as instances of their batch; all the others lie in a merged mesh. */
  moving = 0;

  private readonly entries: Entry[] = [];
  private readonly batches = new Map<string, Batch>();
  private readonly rests: Rest[] = [];
  private readonly root = new THREE.Group();
  private readonly edgeSq: number;
  private readonly limitSq: number;
  private frame = 0;
  /** Shared by every batch and merged mesh: a sphere round the park that grows when something is knocked out of it. */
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

  /** Meshes with something to draw as the toys stand: the merged ones, and each batch with a toy on the move. Counted when read. */
  get meshes(): number {
    let count = this.rests.length;
    for (const batch of this.batches.values()) if (batch.mesh && batch.mesh.count > 0) count++;
    return count;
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
    const entry: Entry = { handle, group, homeX: home.x, homeZ: home.z, batch: null, index: -1, first: 0, local: null, laidAt: new THREE.Vector3(), laidTurn: new THREE.Quaternion(), settled: false, distanceSq, away: 0, calm: 0, lull };
    this.entries.push(entry);

    // A kit toy is one painted mesh in a group; anything else keeps drawing itself.
    const mesh = prop.children.length === 1 ? prop.children[0] : null;
    const batch = mesh instanceof THREE.Mesh && !Array.isArray(mesh.material) ? this.batchOf(mesh.geometry, mesh.material, shadow) : null;
    if (mesh && batch) {
      mesh.updateMatrix();
      const identity = mesh.position.lengthSq() === 0 && mesh.scale.x === 1 && mesh.scale.y === 1 && mesh.scale.z === 1 && mesh.quaternion.w === 1;
      entry.local = identity ? null : mesh.matrix.clone();
      entry.batch = batch;
      batch.entries.push(entry);
      prop.visible = false;
    }
    return entry;
  }

  /**
   * The batch of one kind of toy, opened with the first of its kind. Null for a geometry that
   * is not made the kit's way (three floats a vertex for place, normal and colour, and an
   * index): such a toy keeps drawing itself.
   */
  private batchOf(geometry: THREE.BufferGeometry, material: THREE.Material, shadow: boolean): Batch | null {
    const key = `${geometry.uuid}|${material.uuid}|${shadow ? 1 : 0}`;
    let batch = this.batches.get(key);
    if (!batch) {
      const points = floats(geometry, 'position');
      const normals = floats(geometry, 'normal');
      const colors = floats(geometry, 'color');
      const index = geometry.getIndex();
      if (!points || !normals || !colors || !index) return null;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      batch = { geometry, material, shadow, points, normals, colors, corners: index.array, radius: geometry.boundingSphere?.radius ?? 0, entries: [], moving: [], mesh: null, rest: null };
      this.batches.set(key, batch);
    }
    return batch;
  }

  /** Create the meshes: the merged ones with every toy in them, and the batches, empty. Call once, after every toy was added. */
  build(): void {
    // Kinds of one material that throw a shadow alike lie still in one mesh.
    const together = new Map<string, Batch[]>();
    for (const batch of this.batches.values()) {
      const key = `${batch.material.uuid}|${batch.shadow ? 1 : 0}`;
      const kinds = together.get(key);
      if (kinds) kinds.push(batch);
      else together.set(key, [batch]);
    }
    for (const kinds of together.values()) {
      const rest = this.restOf(kinds);
      for (const batch of kinds) {
        const mesh = new THREE.InstancedMesh(batch.geometry, batch.material, batch.entries.length);
        mesh.name = 'park-toy-batch';
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.castShadow = batch.shadow;
        mesh.receiveShadow = true;
        // Instances fly about, so three's own per-instance bounds would be stale: `update` keeps this one right.
        mesh.boundingSphere = this.bounds;
        // Room for every toy of the kind, and none of them on the move yet.
        mesh.count = 0;
        mesh.visible = false;
        batch.mesh = mesh;
        batch.rest = rest;
        batch.moving = batch.entries.slice();
        for (const entry of batch.entries) {
          this.write(entry, true);
          // Made asleep where it stands: what was just laid is its resting pose.
          entry.settled = entry.handle.body.isSleeping();
        }
        this.root.add(mesh);
      }
    }
    // The first send makes each buffer from the whole array and leaves this list as it is:
    // emptied here, or the first toy to stir would send everything again.
    for (const rest of this.rests) {
      rest.position.clearUpdateRanges();
      rest.normal.clearUpdateRanges();
    }
  }

  /** The merged mesh in which the toys of these kinds lie still, with a place in it for each of them. */
  private restOf(kinds: readonly Batch[]): Rest {
    let vertices = 0;
    let corners = 0;
    for (const batch of kinds) {
      vertices += (batch.points.length / 3) * batch.entries.length;
      corners += batch.corners.length * batch.entries.length;
    }
    const points = new Float32Array(vertices * 3);
    const normals = new Float32Array(vertices * 3);
    const colors = new Float32Array(vertices * 3);
    const index = vertices > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
    let first = 0;
    let corner = 0;
    let largest = 0;
    for (const batch of kinds) {
      for (const entry of batch.entries) {
        entry.first = first;
        // Its colours and its triangles never change; its vertices and normals are written by `lay`.
        colors.set(batch.colors, first * 3);
        for (let i = 0; i < batch.corners.length; i++) index[corner++] = first + batch.corners[i];
        first += batch.points.length / 3;
        largest = Math.max(largest, batch.radius * this.pose(entry).getMaxScaleOnAxis());
      }
    }
    const position = new THREE.BufferAttribute(points, 3).setUsage(THREE.DynamicDrawUsage);
    const normal = new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    // Not the geometry's extent: what the far-cull takes for the size of this batch's one
    // instance, which is to be that of the largest toy in it (see the header).
    geometry.boundingSphere = new THREE.Sphere(this.bounds.center.clone(), largest);
    const mesh = new THREE.InstancedMesh(geometry, kinds[0].material, 1);
    mesh.name = 'park-toys-at-rest';
    mesh.castShadow = kinds[0].shadow;
    mesh.receiveShadow = true;
    // What the frustum culls by: a toy may come to rest anywhere the batches' sphere reaches.
    mesh.boundingSphere = this.bounds;
    const rest: Rest = { mesh, points, normals, position, normal, positionSpan: { start: 0, count: 0 }, normalSpan: { start: 0, count: 0 } };
    this.rests.push(rest);
    this.root.add(mesh);
    return rest;
  }

  /** Where a toy's mesh is drawn, from where its body stands. The matrix is `_m`: used before the next call. */
  private pose(entry: Entry): THREE.Matrix4 {
    const object = entry.handle.object;
    _m.compose(object.position, object.quaternion, object.scale);
    return entry.local ? _m.multiply(entry.local) : _m;
  }

  /** Draw a toy where its body is: `still`, as part of the merged mesh, else as an instance of its batch. */
  private write(entry: Entry, still: boolean): void {
    const batch = entry.batch;
    const mesh = batch?.mesh;
    const rest = batch?.rest;
    if (!batch || !mesh || !rest) return;
    if (still) {
      if (entry.index >= 0) this.leave(entry, batch, mesh);
      this.lay(entry, batch, rest);
    } else {
      if (entry.index < 0) this.join(entry, batch, mesh, rest);
      mesh.setMatrixAt(entry.index, this.pose(entry));
      mesh.instanceMatrix.needsUpdate = true;
      // The far-cull has no verdict of its own for a batch it measured with nothing on the move
      // (see the header), so the batch is shown only while the merged mesh is: the far-cull
      // hides by emptying the layer mask, and this reads its verdict of the frame before.
      mesh.visible = rest.mesh.layers.mask !== 0;
    }
  }

  /** Write a toy into its place in the merged mesh, as it stands, and note where that is. */
  private lay(entry: Entry, batch: Batch, rest: Rest): void {
    entry.laidAt.copy(entry.handle.object.position);
    entry.laidTurn.copy(entry.handle.object.quaternion);
    const e = this.pose(entry).elements;
    // A normal is turned the way three's instancing turns it: each axis by the inverse of its squared length.
    const ix = 1 / (e[0] * e[0] + e[1] * e[1] + e[2] * e[2]);
    const iy = 1 / (e[4] * e[4] + e[5] * e[5] + e[6] * e[6]);
    const iz = 1 / (e[8] * e[8] + e[9] * e[9] + e[10] * e[10]);
    const { points, normals } = batch;
    const start = entry.first * 3;
    for (let i = 0, o = start; i < points.length; i += 3, o += 3) {
      const x = points[i];
      const y = points[i + 1];
      const z = points[i + 2];
      rest.points[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
      rest.points[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      rest.points[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const nx = normals[i] * ix;
      const ny = normals[i + 1] * iy;
      const nz = normals[i + 2] * iz;
      const tx = e[0] * nx + e[4] * ny + e[8] * nz;
      const ty = e[1] * nx + e[5] * ny + e[9] * nz;
      const tz = e[2] * nx + e[6] * ny + e[10] * nz;
      const length = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      rest.normals[o] = tx / length;
      rest.normals[o + 1] = ty / length;
      rest.normals[o + 2] = tz / length;
    }
    touch(rest.position, rest.positionSpan, start, points.length);
    touch(rest.normal, rest.normalSpan, start, points.length);
  }

  /**
   * Does a toy's prop still stand as the merged mesh shows it (within LAID_REACH_SQ and
   * LAID_TURN of where `lay` last wrote it)? The turn is measured against the lengths of the
   * two quaternions, not against 1: one copied from a sleeping body carries the engine's
   * single precision and may be a ten-millionth off unit length, which is the whole of the
   * tolerance.
   */
  private lies(entry: Entry): boolean {
    const { position, quaternion } = entry.handle.object;
    if (position.distanceToSquared(entry.laidAt) > LAID_REACH_SQ) return false;
    const dot = quaternion.dot(entry.laidTurn);
    return dot * dot > LAID_TURN * quaternion.lengthSq() * entry.laidTurn.lengthSq();
  }

  /** A toy stirs: its place in the merged mesh is folded to a point, and it becomes the batch's next instance. `write` then says whether the batch is shown. */
  private join(entry: Entry, batch: Batch, mesh: THREE.InstancedMesh, rest: Rest): void {
    const start = entry.first * 3;
    rest.points.fill(0, start, start + batch.points.length);
    touch(rest.position, rest.positionSpan, start, batch.points.length);
    entry.index = mesh.count;
    batch.moving[entry.index] = entry;
    mesh.count++;
    this.moving++;
  }

  /** A toy has come to rest: the batch's last instance takes its place, and an empty batch is not drawn. */
  private leave(entry: Entry, batch: Batch, mesh: THREE.InstancedMesh): void {
    const last = mesh.count - 1;
    if (entry.index !== last) {
      const other = batch.moving[last];
      mesh.instanceMatrix.array.copyWithin(entry.index * 16, last * 16, last * 16 + 16);
      mesh.instanceMatrix.needsUpdate = true;
      other.index = entry.index;
      batch.moving[other.index] = other;
    }
    entry.index = -1;
    mesh.count = last;
    // Only ever hidden here: whether a batch with toys still on the move is shown is `write`'s to say.
    if (last === 0) mesh.visible = false;
    this.moving--;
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
      // Woken, or woken and asleep again, without having moved from where the merged mesh shows
      // it (a dig's one step, the reset pad on a toy at home): it stays there, untouched.
      if (entry.batch && entry.index < 0 && this.lies(entry)) {
        entry.settled = sleeping;
        continue;
      }
      this.write(entry, sleeping);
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
    for (const rest of this.rests) {
      // The merged geometry is the box's own; the material is the kit's.
      rest.mesh.geometry.dispose();
      rest.mesh.dispose();
      rest.mesh.removeFromParent();
    }
    this.rests.length = 0;
    this.batches.clear();
    this.entries.length = 0;
    this.root.removeFromParent();
  }
}
