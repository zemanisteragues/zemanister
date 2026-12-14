/**
 * Pooled instancing: ONE instanced mesh for everything of one shape on a world, however much
 * ground is planted with it.
 *
 * A streamed cell does not make a mesh of its own (a mesh per cell is a draw call per cell).
 * It takes a run of slots from the pool when it is built, writes its instances into them and
 * hands the run back when it is released. So the draw calls of a species stay at one per pool
 * whatever the size of the world, and the pool only ever holds the cells round the rover.
 *
 *   const pool = createInstancePool(geometry, material, { colors: true });
 *   ctx.worlds.root(world).add(pool.mesh);          // once, when the layer is created
 *   const run = pool.take(count);                   // in the layer's build(cell)
 *   run.set(i, matrix, color);
 *   return { dispose: () => run.free() };           // the cell's chunk
 *
 * Make the pool (and add its mesh) when the layer is created, never inside the first cell:
 * the program is then compiled with the world, not in front of the visitor. A pool with no
 * instances costs no draw call.
 *
 * Slots are not compacted. A freed run is hidden (its matrices are zeroed) and reused by the
 * next cell that fits, lowest slot first, and the mesh draws up to the highest slot in use.
 *
 * THE SHARE. A trip between worlds thins the dressing out as the ground falls away and fills
 * it in on the way down (`ctx.stream.setShare`, set by world/space from the height). Every
 * pool is on one list, and `setPoolShare` has each draw only that share of its slots, from the
 * lowest: `count = ceil(top x share)`, `top` being the highest slot in use plus one. Nothing
 * else of a pool changes for it: slots, runs and buffers are as they were, and at a share of 1
 * the count is what it always was. A pool fills from its lowest slot, so on an arrival the
 * highest slots are the cells built last, furthest from the focus, and the dressing opens out
 * from the pad on the way down; after a drive the slots are in no order of place and it thins
 * cell by cell all over. Either way a share at a time, never a whole dressed disc at once.
 * (Only what is planted through `createInstancePool` is on that list by itself: the rock
 * fields of world/dress. The plants keep instanced meshes of their own, in world/life, and
 * follow the share by `followPoolShare`: the same call at once and at each change, to thin
 * their own counts by. The beings are batches the far-cull judges, and go out by distance.)
 */
import * as THREE from 'three';

/** A cell's share of a pool: `count` slots, numbered from 0. */
export interface PoolRun {
  readonly count: number;
  /** Place instance `i`. A slot that was never set, or was hidden, is not drawn. */
  set(i: number, matrix: THREE.Matrix4, color?: THREE.Color): void;
  /** Take instance `i` out of the picture (a plant that was snapped). `set` brings it back. */
  hide(i: number): void;
  /** Hand every slot back. The run must not be used afterwards. */
  free(): void;
}

export interface InstancePool {
  /** The one mesh. Its owner parents it, and may set `castShadow`, `receiveShadow` and `name`. */
  readonly mesh: THREE.InstancedMesh;
  /** Slots taken now, and slots there are (the pool grows by half when it runs out). */
  readonly used: number;
  readonly capacity: number;
  take(count: number): PoolRun;
  /** Removes the mesh and frees its buffers. The geometry and the material stay the caller's. */
  dispose(): void;
}

export interface InstancePoolOptions {
  /** Slots to start with: about what the cells within reach hold. Default 256. */
  capacity?: number;
  /** Instances carry a colour each (multiplied with the material's). Default false. */
  colors?: boolean;
}

interface Span {
  start: number;
  length: number;
}

/** No more separate upload ranges than this are kept for a buffer that is not being drawn. */
const MAX_RANGES = 32;

/** Every pool there is, by what sets its draw count, and whoever follows the share (`followPoolShare`); a pool takes itself off in its `dispose`, a follower by what it was handed. */
const fits: (() => void)[] = [];
/** How much of what each pool holds is drawn, 0 … 1 (see THE SHARE in the header). */
let drawn = 1;

/**
 * Draw this share of every pool's slots, from the lowest (0 … 1; anything else is held to
 * that, and what is no number counts as 1). Kept for the pools made afterwards. `StreamApi.
 * setShare` is its one caller.
 */
export function setPoolShare(share: number): void {
  const next = Number.isFinite(share) ? Math.min(1, Math.max(0, share)) : 1;
  if (next === drawn) return;
  drawn = next;
  for (let i = 0; i < fits.length; i++) fits[i]();
}

/**
 * For what is planted in instanced meshes of its own and must thin with the pools (the plants
 * of world/life): `apply` is called at once with the share in force, and again at each change.
 * Call what it returns to stop following (in the follower's `dispose`).
 */
export function followPoolShare(apply: (share: number) => void): () => void {
  const fit = (): void => apply(drawn);
  fits.push(fit);
  fit();
  return () => {
    const listed = fits.indexOf(fit);
    if (listed >= 0) fits.splice(listed, 1);
  };
}

/** Mark `count` numbers from `start` of an instance buffer for upload, without growing its list of ranges for ever. */
function touch(attribute: THREE.InstancedBufferAttribute, start: number, count: number): void {
  const ranges = attribute.updateRanges;
  const last = ranges.length > 0 ? ranges[ranges.length - 1] : null;
  if (last && start >= last.start && start <= last.start + last.count) {
    last.count = Math.max(last.count, start + count - last.start);
  } else if (ranges.length >= MAX_RANGES) {
    let low = start;
    let high = start + count;
    for (const range of ranges) {
      low = Math.min(low, range.start);
      high = Math.max(high, range.start + range.count);
    }
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(low, high - low);
  } else {
    attribute.addUpdateRange(start, count);
  }
  attribute.needsUpdate = true;
}

export function createInstancePool(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  options: InstancePoolOptions = {},
): InstancePool {
  let capacity = Math.max(16, Math.ceil(options.capacity ?? 256));
  const colored = options.colors === true;
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.count = 0;
  // The engine fills a new mesh with identity matrices: a slot that was taken and not yet set
  // would be drawn at its parent's origin. Start hidden, as a freed slot is.
  mesh.instanceMatrix.array.fill(0);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (colored) {
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }
  // Its instances lie all round the rover and come and go, so it has no bounding sphere worth
  // testing; the stream is what keeps it small.
  mesh.frustumCulled = false;
  mesh.userData.selfCulled = true;

  /** Free slots, in order, never two touching. */
  const free: Span[] = [{ start: 0, length: capacity }];
  let used = 0;
  let disposed = false;

  /** Draw up to the highest slot in use, or the share of that a trip has thinned the dressing to. */
  const fit = (): void => {
    const last = free.length > 0 ? free[free.length - 1] : null;
    const top = last && last.start + last.length === capacity ? last.start : capacity;
    mesh.count = Math.ceil(top * drawn);
  };
  fits.push(fit);

  const grow = (needed: number): void => {
    const next = Math.max(capacity + needed, Math.ceil(capacity * 1.5));
    const matrices = new Float32Array(next * 16);
    matrices.set(mesh.instanceMatrix.array);
    const colors = colored ? new Float32Array(next * 3).fill(1) : null;
    if (colors && mesh.instanceColor) colors.set(mesh.instanceColor.array);
    // A buffer on the GPU cannot be resized: let go of the old ones, the renderer makes new
    // ones for the new attributes (same program, so nothing is compiled).
    mesh.dispose();
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(matrices, 16);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (colors) {
      mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    const last = free.length > 0 ? free[free.length - 1] : null;
    if (last && last.start + last.length === capacity) last.length += next - capacity;
    else free.push({ start: capacity, length: next - capacity });
    capacity = next;
  };

  const hideSlots = (start: number, count: number): void => {
    mesh.instanceMatrix.array.fill(0, start * 16, (start + count) * 16);
    touch(mesh.instanceMatrix, start * 16, count * 16);
  };

  const release = (start: number, count: number): void => {
    if (disposed) return;
    hideSlots(start, count);
    let i = 0;
    while (i < free.length && free[i].start < start) i++;
    const before = i > 0 ? free[i - 1] : null;
    const after = i < free.length ? free[i] : null;
    if (before && before.start + before.length === start) {
      before.length += count;
      if (after && after.start === start + count) {
        before.length += after.length;
        free.splice(i, 1);
      }
    } else if (after && after.start === start + count) {
      after.start = start;
      after.length += count;
    } else {
      free.splice(i, 0, { start, length: count });
    }
    used -= count;
    fit();
  };

  class Run implements PoolRun {
    private live = true;
    constructor(
      private readonly start: number,
      readonly count: number,
    ) {}

    set(i: number, matrix: THREE.Matrix4, color?: THREE.Color): void {
      if (!this.live || i < 0 || i >= this.count) return;
      const slot = this.start + i;
      matrix.toArray(mesh.instanceMatrix.array, slot * 16);
      touch(mesh.instanceMatrix, slot * 16, 16);
      if (color && mesh.instanceColor) {
        color.toArray(mesh.instanceColor.array, slot * 3);
        touch(mesh.instanceColor, slot * 3, 3);
      }
    }

    hide(i: number): void {
      if (!this.live || i < 0 || i >= this.count) return;
      hideSlots(this.start + i, 1);
    }

    free(): void {
      if (!this.live) return;
      this.live = false;
      if (this.count > 0) release(this.start, this.count);
    }
  }

  return {
    mesh,
    get used() {
      return used;
    },
    get capacity() {
      return capacity;
    },
    take(count) {
      const wanted = Math.max(0, Math.floor(count));
      if (wanted === 0 || disposed) return new Run(0, 0);
      let i = 0;
      while (i < free.length && free[i].length < wanted) i++;
      if (i === free.length) {
        grow(wanted);
        i = free.length - 1;
      }
      const span = free[i];
      const start = span.start;
      if (span.length === wanted) free.splice(i, 1);
      else {
        span.start += wanted;
        span.length -= wanted;
      }
      used += wanted;
      fit();
      return new Run(start, wanted);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const listed = fits.indexOf(fit);
      if (listed >= 0) fits.splice(listed, 1);
      mesh.removeFromParent();
      mesh.dispose();
    },
  };
}
