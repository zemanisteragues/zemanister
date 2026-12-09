/**
 * Everything in the garden that never moves is merged into a few meshes: one for lit paint
 * that casts shadows, one for flat ground work that does not, and one per self-lit kit material.
 * The garden's own structures are sculpted straight into `paint` and `flat`; kit props are
 * placed as usual (for their colliders) and then baked in.
 */
import * as THREE from 'three';
import { Sculpt, paintMaterial } from '../../props';
import type { Xf } from '../../props';

const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

function xfOf(matrix: THREE.Matrix4): Xf {
  const q = new THREE.Quaternion();
  matrix.decompose(_p, q, _s);
  return { p: [_p.x, _p.y, _p.z], q, s: [_s.x, _s.y, _s.z] };
}

export class Statics {
  /** Lit, casts shadows: structures. */
  readonly paint = new Sculpt();
  /** Lit, no shadow: plate casings and other ground work. */
  readonly flat = new Sculpt();
  private readonly lit = new Map<string, { material: THREE.Material; sculpt: Sculpt }>();
  private readonly meshes: THREE.Mesh[] = [];

  constructor(private readonly parent: THREE.Object3D) {}

  /**
   * Merge the static meshes of a kit prop that already stands where it belongs. Labels,
   * screens, halos and anything translucent stay as they are. `paintOnly` leaves self-lit
   * parts alone too, for props that animate them.
   */
  bake(object: THREE.Object3D, paintOnly = false): void {
    object.updateWorldMatrix(true, true);
    const paint = paintMaterial();
    const taken: THREE.Mesh[] = [];
    object.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh || !node.visible) return;
      const material = node.material as THREE.Material | THREE.Material[];
      if (material === paint) taken.push(node);
      else if (
        !paintOnly &&
        material instanceof THREE.MeshBasicMaterial &&
        !material.map &&
        !material.transparent &&
        !material.vertexColors
      ) {
        taken.push(node);
      }
    });
    for (const mesh of taken) {
      const material = mesh.material as THREE.Material;
      let target: Sculpt;
      if (material === paint) {
        target = mesh.castShadow ? this.paint : this.flat;
      } else {
        let bucket = this.lit.get(material.uuid);
        if (!bucket) {
          bucket = { material, sculpt: new Sculpt() };
          this.lit.set(material.uuid, bucket);
        }
        target = bucket.sculpt;
      }
      // Kit geometry is shared between instances: merge a copy.
      target.add(mesh.geometry.clone(), null, xfOf(mesh.matrixWorld));
      mesh.removeFromParent();
    }
  }

  /** Create the merged meshes. Call once, after everything was added. */
  build(): void {
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, cast: boolean): void => {
      if (!geometry.getIndex()?.count) {
        geometry.dispose();
        return;
      }
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'garden-static';
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      this.parent.add(mesh);
      this.meshes.push(mesh);
    };
    add(this.paint.build(), paintMaterial(), true);
    add(this.flat.build(), paintMaterial(), false);
    for (const { material, sculpt } of this.lit.values()) add(sculpt.build(), material, false);
    this.lit.clear();
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    this.meshes.length = 0;
  }
}
