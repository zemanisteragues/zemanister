/** Reusable construction jigs. A set of pieces of one kind becomes one instanced draw. */
import * as THREE from 'three';

type Shape = 'plate' | 'strip' | 'spar' | 'shard' | 'light' | 'round' | 'band';
const SHAPES = {
  plate: () => new THREE.BoxGeometry(),
  strip: () => new THREE.BoxGeometry(),
  spar: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  shard: () => new THREE.OctahedronGeometry(0.5),
  light: () => new THREE.OctahedronGeometry(0.5),
  round: () => new THREE.IcosahedronGeometry(0.5, 1),
  band: () => new THREE.TorusGeometry(1, 0.038, 5, 40),
};
export const STEEL = 0x405672,
  DARK = 0x192643,
  WHITE = 0xd2e2e2,
  BLUE = 0x49f4ec,
  GOLD = 0xffac54,
  RED = 0xff543a;

export function kit() {
  const buckets = new Map<Shape, { matrix: THREE.Matrix4; tint: number }[]>();
  const jig = new THREE.Object3D();
  function piece(
    kind: Shape,
    tint: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rz = 0,
    rx = 0,
    ry = 0,
  ) {
    jig.position.set(x, y, z);
    jig.scale.set(w, h, d);
    jig.rotation.set(rx, ry, rz);
    jig.updateMatrix();
    if (!buckets.has(kind)) buckets.set(kind, []);
    buckets.get(kind)!.push({ matrix: jig.matrix.clone(), tint });
  }
  function finish(name: string) {
    const root = new THREE.Group();
    root.name = name;
    const tint = new THREE.Color();
    for (const [kind, list] of buckets) {
      const luminous = kind === 'strip' || kind === 'light' || kind === 'band';
      const mesh = new THREE.InstancedMesh(
        SHAPES[kind](),
        luminous
          ? new THREE.MeshBasicMaterial({ toneMapped: false })
          : new THREE.MeshStandardMaterial({ metalness: 0.23, roughness: 0.68, flatShading: true }),
        list.length,
      );
      mesh.name = name + '-' + kind;
      for (let i = 0; i < list.length; i++) {
        const { matrix, tint: color } = list[i];
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, tint.setHex(color).multiplyScalar(luminous ? 1.28 : 1));
      }
      mesh.computeBoundingSphere();
      root.add(mesh);
    }
    buckets.clear();
    return root;
  }
  return { piece, finish };
}

/** A boxy long-haul tug and its magnetic service tender. */
export function tug(robot = false) {
  const { piece: p, finish } = kit();
  const box = (color: number, x: number, y: number, z: number, w: number, h: number, d: number) =>
    p('plate', color, x, y, z, w, h, d);
  if (robot) {
    box(WHITE, 0, 0, 0, 1.1, 0.82, 0.96);
    box(DARK, 0, 0.07, -0.45, 1.02, 0.48, 0.27);
    p('strip', BLUE, 0, 0.09, -0.59, 0.66, 0.13, 0.05);
    box(GOLD, 0, 0.48, 0, 0.62, 0.13, 0.6);
    for (const s of [-1, 1]) {
      box(STEEL, s * 0.65, 0, 0, 0.23, 0.4, 0.49);
      p('plate', GOLD, s * 0.77, -0.28, -0.24, 0.14, 0.72, 0.18, s * 0.45, 0.63);
      box(DARK, s * 0.93, -0.55, -0.5, 0.25, 0.2, 0.4);
      p('strip', BLUE, s * 0.35, -0.45, 0, 0.23, 0.13, 0.32);
    }
  } else {
    box(DARK, 0, 0, 0, 2, 1.7, 10);
    box(WHITE, 0, 0.2, -4, 3, 2.2, 3.8);
    box(0x163253, 0, 0.47, -5.87, 2.85, 0.8, 0.17);
    p('strip', BLUE, 0, 0.31, -5.98, 2, 0.09, 0.05);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        box(i === 1 ? STEEL : 0xc26236, s * 1.91, 0, -0.9 + i * 2.2, 1.72, 2.18, 2.04);
        for (const a of [-0.8, 0.8]) box(DARK, s * 1.91, 0, -0.9 + i * 2.2 + a, 1.78, 2.3, 0.16);
      }
      box(WHITE, s * 2.5, 0, 4.6, 1.85, 1.9, 2.1);
      p('strip', BLUE, s * 2.5, 0, 5.69, 1.47, 1.32, 0.1);
      p('strip', s > 0 ? RED : BLUE, s * 3.45, 0, 4.6, 0.1, 0.14, 1.28);
    }
  }
  return finish(robot ? 'Service tender' : 'Heavy cargo');
}

export function release(root: THREE.Object3D): void {
  root.removeFromParent();
  root.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const m of materials) m.dispose();
      if (object instanceof THREE.InstancedMesh) object.dispose();
    }
  });
}
