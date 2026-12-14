/**
 * Everything of the camp and the field that never moves, merged into three meshes: lit paint
 * that casts shadows, lit paint that lies flat on the ground and casts none, and ONE self-lit
 * mesh for every lamp, strip and window, whatever its colour.
 *
 * The kit's StaticBatch makes one mesh per glow material; a camp built from a gateway, a
 * habitat, a billboard, a solar array and a pod would spend five draw calls on small lights.
 * Here a lamp's colour (HDR, as its material holds it) is written into its vertices and all of
 * them share one white material.
 */
import * as THREE from 'three';
import { glow } from '../../materials';
import { Sculpt, paintMaterial, type PropLike } from '../../props';

const _matrix = new THREE.Matrix4();

function objectOf(prop: PropLike): THREE.Object3D {
  return prop instanceof THREE.Object3D ? prop : prop.object;
}

type Plain = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

/** The kit's lit paint and plain glow, which never change; anything with a texture, with transparency or seen from both sides stays as it is. */
function plain(node: THREE.Object3D): node is Plain {
  if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh || !node.visible) return false;
  const material = node.material as THREE.Material | THREE.Material[];
  if (Array.isArray(material) || material.transparent || material.polygonOffset || material.side !== THREE.FrontSide) return false;
  if (material instanceof THREE.MeshStandardMaterial) return material.vertexColors && !material.map;
  return material instanceof THREE.MeshBasicMaterial && !material.map && !material.vertexColors;
}

export class CampBatch {
  /** Lit, shadow-casting parts, in the parent's space. */
  readonly solid = new Sculpt();
  /** Lit paint on the ground: no shadow of its own. */
  readonly flat = new Sculpt();
  /** Self-lit parts. Add geometry whose vertex colours are the light's colour (see `lamp`). */
  readonly light = new Sculpt();
  private readonly meshes: THREE.Mesh[] = [];
  private lightMaterial: THREE.MeshBasicMaterial | null = null;

  constructor(
    private readonly parent: THREE.Object3D,
    private readonly name: string,
  ) {}

  /**
   * Add a self-lit part in one colour. `intensity` above 1 is HDR and blooms, as with `glow()`.
   * The geometry is consumed.
   */
  lamp(geometry: THREE.BufferGeometry, color: string, intensity: number, matrix?: THREE.Matrix4): void {
    const tint = new THREE.Color(color).multiplyScalar(intensity);
    this.tinted(geometry, tint, matrix);
  }

  private tinted(geometry: THREE.BufferGeometry, tint: THREE.Color, matrix?: THREE.Matrix4): void {
    const count = geometry.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([tint.r, tint.g, tint.b], i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.light.add(geometry, null, matrix);
  }

  /**
   * Move the plain meshes of a prop that already stands where it belongs into the batch. Its
   * colliders, labels, screens and moving parts stay where they are. Never take a prop that
   * should break: the kit finds nothing left to topple and keeps it whole.
   */
  take(prop: PropLike): void {
    const object = objectOf(prop);
    this.parent.updateWorldMatrix(true, false);
    object.updateWorldMatrix(true, true);
    const taken: Plain[] = [];
    const visit = (node: THREE.Object3D): void => {
      if (node.userData.live) return;
      if (plain(node)) taken.push(node);
      for (const child of node.children) visit(child);
    };
    visit(object);
    for (const mesh of taken) {
      _matrix.copy(this.parent.matrixWorld).invert().multiply(mesh.matrixWorld);
      if (mesh.material instanceof THREE.MeshStandardMaterial) {
        // The geometry belongs to the kit's shared cache: it is copied, never consumed.
        (mesh.castShadow ? this.solid : this.flat).merge(mesh.geometry, _matrix);
      } else {
        this.tinted(mesh.geometry.clone(), (mesh.material as THREE.MeshBasicMaterial).color, _matrix);
      }
      mesh.removeFromParent();
    }
  }

  /** Create the merged meshes. Call once, when everything is in. */
  build(): void {
    const add = (sculpt: Sculpt, material: THREE.Material, cast: boolean, lit: boolean): void => {
      if (sculpt.triangles === 0) return;
      const mesh = new THREE.Mesh(sculpt.build(), material);
      mesh.name = this.name;
      mesh.castShadow = cast;
      mesh.receiveShadow = lit;
      this.parent.add(mesh);
      this.meshes.push(mesh);
    };
    add(this.solid, paintMaterial(), true, true);
    add(this.flat, paintMaterial(), false, true);
    if (this.light.triangles > 0) {
      // White, so the vertices alone say how bright each lamp is.
      this.lightMaterial = glow('#ffffff', 1).clone();
      this.lightMaterial.vertexColors = true;
      add(this.light, this.lightMaterial, false, false);
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    this.meshes.length = 0;
    this.lightMaterial?.dispose();
    this.lightMaterial = null;
  }
}
