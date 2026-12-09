/**
 * Distance culling for everything the places put into the scene.
 *
 * From any place the view runs right across the map, and without this every bench, pad, crate
 * and lamp of every other place is drawn as a speck: several hundred draw calls for a few
 * pixels each. Here a thing is left out once it is both far away and small for that distance.
 * A place's arch, landmark, beacon and merged batches are large, so they stay and the skyline
 * keeps its shape; its small furniture comes back well before the rover gets there.
 *
 * It works on whatever is in the scene, so the places need not know about it. A thing is
 * hidden through its layer mask, never through `visible`: that flag belongs to its owner.
 */
import * as THREE from 'three';
import type { GameContext, System } from '../types';

/**
 * Subtrees that cull themselves (sector batches, terrain tiles) or must always draw. A subtree
 * can also opt out by setting `userData.selfCulled = true` on its root.
 */
const SELF_MANAGED = new Set(['terrain', 'sky', 'scatter', 'rover']);
/** Nothing nearer than this is ever hidden, whatever its size: [low tier, medium, high]. */
const KEEP_WITHIN = [90, 110, 120] as const;
/** Beyond that, a thing is drawn out to this many times its own radius. */
const REACH_PER_RADIUS = [40, 55, 64] as const;
/** Anything this large is part of a place's outline (arch, dome, stand, tower): never hidden. */
const LANDMARK_RADIUS = 4.5;
/** A hidden thing comes back a little before the distance at which it went: no flicker on the line. */
const RETURN = 0.94;
/** A camera above this height is looking at the whole map (the opening sweep): it sees everything. */
const HIGH_VIEW = 70;
/** The scene is searched again for new and removed things this often, seconds. */
const RESCAN = 1;

interface Item {
  object: THREE.Object3D;
  /** Its bounding sphere in its own space: the owner's own object, looked up again at every search. */
  sphere: THREE.Sphere;
  /**
   * For a batch of instances, the radius of the largest single instance: a hundred small toys
   * spread over a place are still small. Zero for anything else (its sphere says how large it is).
   */
  unit: number;
  /** Version of the instance matrices `unit` was measured from. */
  version: number;
  /** The layer mask its owner gave it, put back whenever it is drawn. */
  mask: number;
  hidden: boolean;
  /** The searches that first and last found it. */
  born: number;
  seen: number;
}

export interface FarCull extends System {
  /** How many things are in its care, and how many of them are left out of the current view. */
  readonly counts: { tracked: number; hidden: number };
}

function tierIndex(detail: number): number {
  return detail >= 0.9 ? 2 : detail >= 0.6 ? 1 : 0;
}

export function createFarCull(ctx: GameContext): FarCull {
  const items: Item[] = [];
  const known = new Map<THREE.Object3D, Item>();
  const counts = { tracked: 0, hidden: 0 };
  let scan = 0;
  let sinceScan = RESCAN;

  const sphereOf = (object: THREE.Object3D): THREE.Sphere | null => {
    if (object instanceof THREE.InstancedMesh) {
      if (!object.boundingSphere) object.computeBoundingSphere();
      return object.boundingSphere;
    }
    const geometry = (object as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!geometry) return null;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    return geometry.boundingSphere;
  };

  /** Radius of the largest instance of a batch, in the batch's own space; 0 for anything that is not a batch. */
  const unitOf = (object: THREE.Object3D): number => {
    if (!(object instanceof THREE.InstancedMesh)) return 0;
    if (!object.geometry.boundingSphere) object.geometry.computeBoundingSphere();
    const m = object.instanceMatrix.array;
    let scale = 0;
    for (let i = 0; i < object.count; i++) {
      const o = i * 16;
      scale = Math.max(scale, m[o] * m[o] + m[o + 1] * m[o + 1] + m[o + 2] * m[o + 2], m[o + 4] * m[o + 4] + m[o + 5] * m[o + 5] + m[o + 6] * m[o + 6], m[o + 8] * m[o + 8] + m[o + 9] * m[o + 9] + m[o + 10] * m[o + 10]);
    }
    return (object.geometry.boundingSphere?.radius ?? 0) * Math.sqrt(scale);
  };

  const visit = (object: THREE.Object3D): void => {
    if (SELF_MANAGED.has(object.name) || object.userData.selfCulled === true) return;
    const drawable = object as THREE.Mesh;
    if ((drawable.isMesh || (object as THREE.Points).isPoints || (object as THREE.Line).isLine) && object.frustumCulled) {
      const sphere = sphereOf(object);
      const version = object instanceof THREE.InstancedMesh ? object.instanceMatrix.version : 0;
      const item = known.get(object);
      if (item) {
        item.seen = scan;
        // The owner may have swapped the geometry, or moved or resized the instances of a batch.
        if (sphere) item.sphere = sphere;
        if (version !== item.version) {
          item.unit = unitOf(object);
          item.version = version;
        }
      } else if (sphere && Number.isFinite(sphere.radius) && sphere.radius > 0) {
        known.set(object, { object, sphere, unit: unitOf(object), version, mask: object.layers.mask, hidden: false, born: scan, seen: scan });
      }
    }
    const children = object.children;
    for (let i = 0; i < children.length; i++) visit(children[i]);
  };

  const show = (item: Item): void => {
    if (!item.hidden) return;
    item.hidden = false;
    item.object.layers.mask = item.mask;
  };

  /** Pick up what was added to the scene and let go of what has left it. */
  const rescan = (): void => {
    scan++;
    visit(ctx.scene);
    items.length = 0;
    for (const item of known.values()) {
      if (item.seen === scan) {
        // Judged from its second search on: a thing added this frame has no world matrix yet.
        if (item.born < scan) items.push(item);
      } else {
        show(item);
        known.delete(item.object);
      }
    }
    counts.tracked = items.length;
  };

  return {
    counts,
    update(dt) {
      sinceScan += dt;
      if (sinceScan >= RESCAN) {
        sinceScan = 0;
        rescan();
      }
      const tier = tierIndex(ctx.quality.settings.detail);
      const keep = KEEP_WITHIN[tier];
      const reach = REACH_PER_RADIUS[tier];
      const eye = ctx.camera.position;
      const all = eye.y > HIGH_VIEW;
      let hidden = 0;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (all) {
          show(item);
          continue;
        }
        const e = item.object.matrixWorld.elements;
        const c = item.sphere.center;
        const dx = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12] - eye.x;
        const dy = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13] - eye.y;
        const dz = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14] - eye.z;
        // Largest of the three axis scales: enough for a radius.
        const scale = Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10]));
        const radius = item.sphere.radius * scale;
        // A batch is judged by its largest instance, as if that stood at the batch's near edge.
        const size = item.unit > 0 ? item.unit * scale : radius;
        const limit = Math.max(keep, size * reach) * (item.hidden ? RETURN : 1) + (item.unit > 0 ? radius : 0);
        const far = size < LANDMARK_RADIUS && dx * dx + dy * dy + dz * dz > limit * limit;
        if (far) {
          hidden++;
          if (!item.hidden) {
            // The owner may have changed the mask since it was last read.
            item.mask = item.object.layers.mask;
            item.hidden = true;
            item.object.layers.mask = 0;
          }
        } else show(item);
      }
      counts.hidden = hidden;
    },
    dispose() {
      for (const item of known.values()) show(item);
      items.length = 0;
      known.clear();
    },
  };
}
