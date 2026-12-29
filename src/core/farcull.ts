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
 * On a field with relief, a hierarchy of terrain heights can also rule out a mesh
 * entirely behind a ridge (occlusion.ts). This decision expires each frame and is
 * independent of distance hysteresis. Use ?occlusion=0 for a comparison.
 *
 * Only the world that is shown is searched and judged: the others are not drawn, and a
 * search of every world would grow with every world visited. What the stream
 * builds by cell comes and goes all the time; a chunk whose root carries
 * `userData.selfCulled = true` (the stream already keeps it near the rover) is passed over
 * whole, and so is a pooled instanced mesh, which is not frustum-culled.
 *
 * Nothing is remembered from one frame to the next but what is hidden: every thing is judged
 * again each frame from where the camera is. So a rover carried round a world that ends in its
 * own curve (contract/edge.ts) needs nothing here: this system runs last, after the rig has
 * put the camera on the far side, and what stands there is shown in that same frame. The
 * search only finds what is new, and a thing not yet found is drawn, never hidden.
 *
 * FROM THE AIR. A camera above HIGH_VIEW sees everything: that is the opening sweep. A trip
 * between worlds (`ctx.worlds.travelling`: a ship's climb and landing, a rover that flies
 * itself) and a view that turns round a camera subject (`CameraApi.setSubject`: a ship from
 * outside while the visitor has its helm) take the camera as high and are no sweep: the cull
 * never opens for them. Small things go out by distance as they do on a drive, by the true
 * distance to where they are DRAWN (a world that a ship's climb has sunk is judged where it is
 * sunk to: its group's matrix carries the sink): a thing under 4.5 m is drawn out to 40, 55
 * or 64 times its own radius by tier and no further, so from high up what is left is the
 * ground, the water and each place's landmarks. Should that still be over a world's budget,
 * AIR lets the landmarks go by distance too.
 *
 * ON A RING (contract/ring.ts) the land across an end is the other end, drawn beside the
 * rover while it stands one length away. A thing is judged there by its image nearest the
 * eye: the distance along the ring is wrapped by the ring's length, so nothing small comes
 * or goes in the frame of a carry. (It is the distance along the strip as it lies unrolled:
 * the far side overhead, 240 m off in the picture, is half a length away and its small
 * things are out, as they should be.)
 *
 * FROM THE SEAT (`CameraApi.seated`) the lens stands some 13 m forward of where the chase
 * view's does, and so does what is judged. SEAT_SETBACK takes the eye that is judged by back
 * along the camera's level forward: built, and switched off at 0.
 */
import * as THREE from 'three';
import { RING, ROLL } from '../contract/ring';
import { SUNK } from '../contract/space';
import { WORLD_IDS } from '../config';
import type { GameContext, System, WorldId } from '../types';
import { Ridge } from './occlusion';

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
/**
 * A camera above this height is looking at the whole map (the opening sweep): it sees
 * everything. Not on a trip between worlds and not round a camera subject (see the header):
 * there the height is no sweep.
 */
const HIGH_VIEW = 70;
/**
 * On a trip between worlds, how fast the size that is never hidden grows with the height over
 * the ground, per metre: `LANDMARK_RADIUS x (1 + AIR x height)`. 0: it does not grow, and a
 * world seen from the air keeps every landmark, as on a drive. This is the remedy for a climb
 * or a descent that is over the world's draw-call budget, built and switched off: at 1/60
 * only a thing of 9 m and more is never hidden at 60 m up, of 22.5 m and more at 240 m, and
 * the smaller landmarks go out by distance like everything else, the larger ones later.
 * Reckoned, not driven.
 */
const AIR = 0;
/**
 * From the rover's seat (`CameraApi.seated`), how far back along the camera's level forward
 * the eye that is judged by is taken, metres. 0: the lens itself. At 13 the seat judges
 * exactly what the chase view judges from its resting distance: the remedy for a view from
 * the seat that is over a world's draw-call budget where the chase view is not, built and
 * switched off. Reckoned, not driven.
 */
const SEAT_SETBACK: number = 0;
/** The scene is searched again for new and removed things this often, seconds. */
const RESCAN = 1;
/**
 * The rig's own lens, degrees (CONFIG.camera.fov), and the least a wider one may shorten the
 * distances to. A place may rest the view on a wider lens (`CameraApi.rest.fov`: a port's, to
 * look up at a ship that stands on its pad, up to 60 degrees). A wider lens draws everything
 * smaller: a thing is as many pixels across at `tan(own / 2) / tan(wide / 2)` of the distance
 * as it is through the rig's own lens, so the reach and the keep are shortened by that and a
 * thing goes out at the size in the picture at which it always went out. MEASURED, the
 * reason it is here: with a ship standing, the view from a port's spawn towards it read 10 to
 * 39 draw calls more than the same view with no ship, of which the ship is 5 or 6; the rest
 * was the far furniture that a lens half as wide again brought into the frame. Only the
 * RESTING lens counts: the boost's kick comes and goes, and things at the line would come and
 * go with it.
 */
const OWN_LENS = 42;
const LENS_LEAST = 0.6;
const DEG = Math.PI / 180;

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
  occluded: boolean;
  /** The searches that first and last found it. */
  born: number;
  seen: number;
}

export interface FarCull extends System {
  /**
   * How many things are in its care, and how many of them are left out of the current view;
   * how many it remembers in all (those found by the last search included), how many objects
   * the last search walked, and what that search cost in milliseconds.
   */
  /** `lens`: what a wider resting lens shortens the distances by in this frame (1: the rig's own lens). */
  readonly counts: { tracked: number; hidden: number; known: number; walked: number; searchMs: number; lens: number; ridge: boolean; occluded: number };
}

function tierIndex(detail: number): number {
  return detail >= 0.9 ? 2 : detail >= 0.6 ? 1 : 0;
}

export function createFarCull(ctx: GameContext): FarCull {
  const items: Item[] = [];
  const pending: Item[] = [];
  const known = new Map<THREE.Object3D, Item>();
  const counts = { tracked: 0, hidden: 0, known: 0, walked: 0, searchMs: 0, lens: 1, ridge: false, occluded: 0 };
  const ridge = ctx.params.get('occlusion') === '0' ? null : new Ridge();
  let scan = 0;
  let sinceScan = RESCAN;
  /** The worlds' groups: one that is not shown is not searched. */
  const worldRoots = new Set<THREE.Object3D>(WORLD_IDS.map((id) => ctx.worlds.root(id)));
  let shown: WorldId | null = ctx.worlds.shown;
  /** The search under way follows a change of world: what it finds has stood there all along. */
  let arrival = false;
  let walked = 0;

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
    walked++;
    if (SELF_MANAGED.has(object.name) || object.userData.selfCulled === true) return;
    if (!object.visible && worldRoots.has(object)) return;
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
        // A new thing gets one draw to establish its world matrix. Do not wait
        // an entire search period to cull it, especially on the first drive.
        // What a world held before it was shown has one, and is judged at once.
        known.set(object, { object, sphere, unit: unitOf(object), version, mask: object.layers.mask, hidden: false, occluded: false, born: arrival ? scan - 1 : scan, seen: scan });
      }
    }
    const children = object.children;
    for (let i = 0; i < children.length; i++) visit(children[i]);
  };

  const show = (item: Item): void => {
    if (!item.hidden) return;
    item.hidden = false;
    item.occluded = false;
    item.object.layers.mask = item.mask;
  };

  /** Pick up what was added to the scene and let go of what has left it. */
  const rescan = (): void => {
    const started = performance.now();
    scan++;
    walked = 0;
    visit(ctx.scene);
    items.length = pending.length = 0;
    for (const item of known.values()) {
      if (item.seen === scan) {
        if (item.born < scan) items.push(item);
        else pending.push(item);
      } else {
        // Gone from the scene (a released cell, a place taken down) or in a world no longer
        // shown: its own mask goes back and nothing of it is kept.
        show(item);
        known.delete(item.object);
      }
    }
    arrival = false;
    counts.tracked = items.length;
    counts.known = known.size;
    counts.walked = walked;
    counts.searchMs = performance.now() - started;
  };

  return {
    counts,
    update(dt) {
      sinceScan += dt;
      if (ctx.worlds.shown !== shown) {
        // Another world came into view: search it now, not up to a second into the visit.
        shown = ctx.worlds.shown;
        arrival = true;
        sinceScan = RESCAN;
      }
      if (sinceScan >= RESCAN) {
        sinceScan = 0;
        rescan();
      } else if (pending.length) {
        for (const item of pending) items.push(item);
        pending.length = 0;
        counts.tracked = items.length;
      }
      const tier = tierIndex(ctx.quality.settings.detail);
      // A wider resting lens shortens both distances (see OWN_LENS).
      const wide = ctx.cameraRig?.rest.fov ?? 0;
      const lens = wide > OWN_LENS ? Math.max(LENS_LEAST, Math.tan((OWN_LENS / 2) * DEG) / Math.tan((wide / 2) * DEG)) : 1;
      counts.lens = lens;
      const keep = KEEP_WITHIN[tier] * lens;
      const reach = REACH_PER_RADIUS[tier] * lens;
      const eye = ctx.camera.position;
      // A trip between worlds takes the camera high too, and so does a view that turns round a
      // ship: neither is the opening sweep, and the cull stays shut (see the header).
      const travelling = ctx.worlds.travelling;
      const all = eye.y > HIGH_VIEW && !travelling && ctx.cameraRig?.subject == null;
      // The size that is never hidden: on a trip it may grow with the height over the ground
      // (see AIR). A ship's world is sunk under it (SUNK[1] is how far, below zero); a rover
      // that flies itself is truly that high.
      const landmark = travelling ? LANDMARK_RADIUS * (1 + AIR * Math.max(0, eye.y - SUNK[1])) : LANDMARK_RADIUS;
      // Where distances are taken from: the lens, or from the seat that far behind it on the level (see SEAT_SETBACK).
      let eyeX = eye.x;
      let eyeZ = eye.z;
      const back = ctx.cameraRig?.seated === true ? SEAT_SETBACK : 0;
      if (back > 0) {
        // The camera's own +z axis, which points back out of the lens, laid level.
        const q = ctx.camera.quaternion;
        const bx = 2 * (q.x * q.z + q.w * q.y);
        const bz = 1 - 2 * (q.x * q.x + q.y * q.y);
        const level = Math.hypot(bx, bz);
        if (level > 1e-6) {
          eyeX += (bx / level) * back;
          eyeZ += (bz / level) * back;
        }
      }
      let hidden = 0;
      let occluded = 0;
      const test = ridge && !all && !back && !ROLL.active && ridge.prepare(ctx) ? ridge : null;
      counts.ridge = !!test;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (all) {
          show(item);
          continue;
        }
        const e = item.object.matrixWorld.elements;
        const c = item.sphere.center;
        const dx = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12] - eyeX;
        const dy = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13] - eye.y;
        let dz = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14] - eyeZ;
        // On a ring the thing is drawn at its image nearest the eye (see ON A RING).
        if (ROLL.active) dz -= RING.length * Math.round(dz / RING.length);
        // Largest of the three axis scales: enough for a radius.
        const scale = Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10]));
        const radius = item.sphere.radius * scale;
        // A batch is judged by its largest instance, as if that stood at the batch's near edge.
        const size = item.unit > 0 ? item.unit * scale : radius;
        const limit = Math.max(keep, size * reach) * (item.hidden && !item.occluded ? RETURN : 1) + (item.unit > 0 ? radius : 0);
        const far = size < landmark && dx * dx + dy * dy + dz * dz > limit * limit;
        item.occluded = !far && test !== null && test.hidden(ctx, item.object, dx, dy, dz, radius);
        if (far || item.occluded) {
          if (item.occluded) occluded++;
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
      counts.occluded = occluded;
    },
    dispose() {
      for (const item of known.values()) show(item);
      items.length = pending.length = 0;
      known.clear();
    },
  };
}
