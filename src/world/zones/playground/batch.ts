/**
 * Everything in the park that never moves is merged here into one mesh per material, so a
 * whole stunt park of ramps, rails and signs costs a handful of draw calls.
 */
import * as THREE from 'three';
import { Sculpt } from './sculpt';

interface Bucket {
  material: THREE.Material;
  cast: boolean;
  sculpt: Sculpt;
}

/** Mark a mesh so `bake` leaves it alone (its material or geometry is animated). */
export function keepLive<T extends THREE.Object3D>(object: T): T {
  object.userData.live = true;
  return object;
}

/** Mark a mesh whose geometry belongs to nobody else, so `bake` may dispose it after merging. */
export function disposable<T extends THREE.Mesh>(mesh: T): T {
  mesh.userData.disposable = true;
  return mesh;
}

/**
 * Lit paint and plain glow are shared, never-changing materials. Anything with a texture, with
 * transparency or with a decal offset is per-instance (labels, screens, light pools) and stays.
 */
function bakeable(node: THREE.Object3D): node is THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh) return false;
  if (!node.visible || node.userData.live) return false;
  const material = node.material as THREE.Material | THREE.Material[];
  if (Array.isArray(material) || material.transparent || material.polygonOffset || material.side !== THREE.FrontSide) return false;
  if (material instanceof THREE.MeshStandardMaterial) return material.vertexColors && !material.map;
  return material instanceof THREE.MeshBasicMaterial && !material.map;
}

export class StaticBatch {
  private readonly buckets = new Map<string, Bucket>();
  private readonly meshes: THREE.Mesh[] = [];

  constructor(private readonly parent: THREE.Object3D) {}

  /** The merged geometry under construction for a material, in world space. */
  sculpt(material: THREE.Material, cast = true): Sculpt {
    const key = `${material.uuid}|${cast ? 1 : 0}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { material, cast, sculpt: new Sculpt() };
      this.buckets.set(key, bucket);
    }
    return bucket.sculpt;
  }

  /**
   * Move the static meshes of an object that already stands where it belongs into the batch.
   * Its colliders, labels and animated parts are untouched.
   */
  bake(object: THREE.Object3D): void {
    object.updateWorldMatrix(true, true);
    const taken: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = [];
    object.traverse((node) => {
      if (bakeable(node)) taken.push(node);
    });
    for (const mesh of taken) {
      this.sculpt(mesh.material, mesh.castShadow).add(mesh.geometry, null, mesh.matrixWorld, !mesh.userData.disposable);
      mesh.removeFromParent();
    }
  }

  /** Create the merged meshes. Call once, after everything was added. */
  build(): void {
    for (const { material, cast, sculpt } of this.buckets.values()) {
      if (sculpt.triangles === 0) continue;
      const mesh = new THREE.Mesh(sculpt.build(), material);
      mesh.name = 'park-static';
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      this.parent.add(mesh);
      this.meshes.push(mesh);
    }
    this.buckets.clear();
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    this.meshes.length = 0;
    this.buckets.clear();
  }
}
