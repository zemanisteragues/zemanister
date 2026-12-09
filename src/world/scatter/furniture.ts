/**
 * Roadside furniture that gives way when the rover rams it (see BreakablesApi): the record the
 * scatter keeps of each item, the stump a snapped post leaves and the part of it that falls.
 * How an item is taken out of its sector batch and put back is in sectors.ts (`piece`).
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import type { BreakKind, BreakableHandle } from '../../types';
import { Mold, splitAt } from './shared';

/** One breakable item of the scatter, kept so that tests and tools can reach its handle. */
export interface Furniture {
  kind: BreakKind;
  /** Its foot on the ground. */
  x: number;
  y: number;
  z: number;
  handle: BreakableHandle;
}

/** Paint of a lamp that has gone out. */
export const DEAD_LAMP = PALETTE.trim;

/** A post snaps this far above its foot, give or take the tear. */
const SNAP = 0.6;
const TEAR = 0.08;

/**
 * A post cut where it snaps. `foot` and `upper` together are the post as it stands; broken,
 * `upper` goes and `stub` shows. The geometries are shared by every post of the kind.
 */
export interface SnappedPost {
  /** What never moves, in the post's own space (foot at the origin). */
  foot: THREE.BufferGeometry;
  /** The rest of the standing post. */
  upper: THREE.BufferGeometry;
  /** The torn end left on the foot. */
  stub: THREE.BufferGeometry;
  /** What falls, its lamp gone dark. Its origin is at its own mid-height, `origin` above the foot. */
  fallen: THREE.BufferGeometry;
  origin: number;
  /** Height above the foot where the fallen part begins. */
  snap: number;
  dispose(): void;
}

/**
 * Cut a post (its foot at the origin, standing along +Y) where it snaps when rammed. `lamp`
 * is its self-lit part: it goes with the fall, painted dark.
 */
export function snapPost(body: THREE.BufferGeometry, lamp?: THREE.BufferGeometry): SnappedPost {
  const { foot, upper, stub, top } = splitAt(body, (x, z) => SNAP + TEAR * Math.sin(Math.atan2(z, x) * 2 + 0.7));
  if (!body.boundingBox) body.computeBoundingBox();
  const height = Math.max(body.boundingBox?.max.y ?? SNAP, SNAP + 0.5);
  // A body whose origin is at its foot can come to rest "under the ground" lying on a slope.
  const origin = (SNAP + height) / 2;
  const mold = new Mold().push({ p: [0, -origin, 0] }).add(top, null);
  if (lamp) mold.add(lamp, DEAD_LAMP, undefined, 1, true);
  const fallen = mold.build();
  return {
    foot,
    upper,
    stub,
    fallen,
    origin,
    snap: SNAP,
    dispose() {
      for (const geometry of [foot, upper, stub, fallen]) geometry.dispose();
    },
  };
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * A fallen part as a mesh of its own, standing where it stood in the batch: the piece handed
 * to the breakables service. `y` is the height of its origin.
 */
export function standDebris(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, heading: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'scatter-debris';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.set(x, y, z);
  mesh.quaternion.setFromAxisAngle(UP, heading);
  return mesh;
}
