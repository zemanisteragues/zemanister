/**
 * Field gear in metres, facing -Z. The suit pivots at the soles and the scout at
 * its centre. Weld the coloured shells by moving joint. The visor has its own
 * polished finish, and the thruster ports share one luminous material.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type PilotKind = 'suit' | 'drone';

const CERAMIC = 0xe5ecea;
const SEAL = 0x192839;
const STEEL = 0x617681;
const RESCUE = 0xff6731;

export function createPilotModel(kind: PilotKind) {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  group.name = kind === 'suit' ? 'EVA suit' : 'Survey drone';
  const shell = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.57, metalness: 0.24 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xe39037, metalness: 0.82, roughness: 0.17, envMapIntensity: 1.5 });
  const light = new THREE.MeshBasicMaterial();
  const meshes: THREE.Mesh[] = [];
  const parts: THREE.BufferGeometry[] = [];
  const jets: THREE.BufferGeometry[] = [];

  function add(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = material === shell;
    meshes.push(mesh);
    group.add(mesh);
    return mesh;
  }

  function coat(geometry: THREE.BufferGeometry, colour: number): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    const tint = new THREE.Color(colour);
    const colourData = new Float32Array(g.getAttribute('position').count * 3);
    for (let i = 0; i < colourData.length; i += 3) tint.toArray(colourData, i);
    g.setAttribute('color', new THREE.BufferAttribute(colourData, 3));
    parts.push(g);
  }

  function block(x: number, y: number, z: number, w: number, h: number, d: number, colour: number, r = 0): void {
    const g = r ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d);
    coat(g.translate(x, y, z), colour);
  }

  function tube(x: number, y: number, z: number, top: number, base: number, h: number, colour: number): void {
    coat(new THREE.CylinderGeometry(top, base, h, 12).translate(x, y, z), colour);
  }

  function weld(list = parts, material: THREE.Material = shell): THREE.Mesh {
    const mesh = add(mergeGeometries(list), material);
    for (const part of list) part.dispose();
    list.length = 0;
    return mesh;
  }

  const legs: THREE.Mesh[] = [];
  const arms: THREE.Mesh[] = [];
  if (kind === 'suit') {
    // Pressure shell, waist seals, collar, gold faceplate and radio backpack.
    block(0, 1.02, 0, 0.53, 0.62, 0.38, CERAMIC, 0.11);
    block(0, 0.775, 0, 0.535, 0.13, 0.39, SEAL, 0.04);
    block(0, 1.11, -0.204, 0.32, 0.22, 0.08, STEEL, 0.02);
    block(0, 1.13, -0.25, 0.23, 0.07, 0.02, SEAL);
    tube(0, 1.335, 0, 0.245, 0.25, 0.075, SEAL);
    tube(0, 1.38, 0, 0.23, 0.245, 0.045, RESCUE);
    coat(new THREE.SphereGeometry(0.255, 20, 14).translate(0, 1.568, 0), CERAMIC);
    coat(new THREE.SphereGeometry(1, 18, 12).scale(0.243, 0.199, 0.173).translate(0, 1.572, -0.106), SEAL);
    add(new THREE.SphereGeometry(1, 22, 14).scale(0.224, 0.179, 0.157).translate(0, 1.574, -0.132), glass);
    block(0, 1.066, 0.253, 0.45, 0.625, 0.26, SEAL, 0.06);
    block(0, 1.115, 0.345, 0.358, 0.482, 0.124, CERAMIC, 0.04);
    block(0, 1.23, 0.41, 0.31, 0.09, 0.018, RESCUE);
    for (let i = 0; i < 4; i++) block(0, 0.943 + i * 0.036, 0.41, 0.211, 0.02, 0.02, STEEL);
    tube(0.21, 1.455, 0.286, 0.008, 0.017, 0.4, STEEL);
    jets.push(new THREE.BoxGeometry(0.14, 0.035, 0.02).translate(0, 1.136, 0.41));
    for (const side of [-1, 1]) {
      block(side * 0.24, 1.554, 0.008, 0.072, 0.16, 0.14, STEEL, 0.026);
      tube(side * 0.2, 1.02, 0.29, 0.064, 0.064, 0.39, STEEL);
      tube(side * 0.2, 0.93, 0.29, 0.067, 0.067, 0.054, RESCUE);
      tube(side * 0.2, 0.78, 0.29, 0.052, 0.077, 0.107, SEAL);
      jets.push(new THREE.CylinderGeometry(0.06, 0.042, 0.046, 10).translate(side * 0.2, 0.71, 0.29));
    }
    weld();
    for (const side of [-1, 1]) {
      block(0, -0.326, 0, 0.19, 0.65, 0.2, SEAL, 0.057);
      block(0, -0.133, 0, 0.219, 0.30, 0.257, CERAMIC, 0.047);
      block(0, -0.376, -0.059, 0.18, 0.129, 0.143, STEEL, 0.032);
      block(0, -0.515, 0, 0.21, 0.254, 0.23, CERAMIC, 0.038);
      block(0, -0.568, 0, 0.217, 0.06, 0.235, RESCUE);
      block(0, -0.697, -0.055, 0.225, 0.156, 0.342, SEAL, 0.035);
      const leg = weld();
      leg.position.set(side * 0.135, 0.775, 0);
      legs.push(leg);
      block(0, -0.23, 0, 0.14, 0.552, 0.16, SEAL, 0.04);
      block(0, -0.08, 0, 0.179, 0.276, 0.219, CERAMIC, 0.065);
      block(0, -0.118, 0, 0.181, 0.061, 0.22, RESCUE);
      block(0, -0.372, -0.027, 0.156, 0.22, 0.187, CERAMIC, 0.034);
      block(0, -0.535, -0.051, 0.136, 0.16, 0.166, SEAL, 0.043);
      const arm = weld();
      arm.position.set(side * 0.32, 1.246, 0);
      arm.rotation.z = side * 0.13;
      arms.push(arm);
    }
  } else {
    // Wide ducted lift pods, landing skids and a suspended survey lens.
    block(0, 0, 0, 0.47, 0.21, 0.62, SEAL, 0.085);
    block(0, 0.09, 0, 0.425, 0.121, 0.52, CERAMIC, 0.052);
    block(0, 0.155, -0.025, 0.104, 0.02, 0.42, RESCUE);
    block(0, -0.076, -0.271, 0.24, 0.238, 0.206, STEEL, 0.05);
    add(new THREE.SphereGeometry(1, 16, 12).scale(0.085, 0.085, 0.068).translate(0, -0.07, -0.352), glass);
    jets.push(new THREE.BoxGeometry(0.255, 0.043, 0.025).translate(0, 0.01, 0.31));
    for (const side of [-1, 1]) {
      block(side * 0.158, -0.185, 0.054, 0.042, 0.204, 0.055, STEEL);
      block(side * 0.158, -0.277, 0.035, 0.061, 0.04, 0.359, SEAL);
      for (const end of [-1, 1]) {
        const x = side * 0.405;
        const z = end * 0.265;
        block(side * 0.29, 0, z, 0.235, 0.072, 0.099, STEEL);
        tube(x, 0.007, z, 0.159, 0.122, 0.18, CERAMIC);
        tube(x, 0.012, z, 0.159, 0.15, 0.041, RESCUE);
        tube(x, 0.1, z, 0.129, 0.135, 0.027, SEAL);
        tube(x, 0.119, z, 0.047, 0.071, 0.038, STEEL);
        tube(x, -0.089, z, 0.111, 0.123, 0.067, SEAL);
        jets.push(new THREE.CylinderGeometry(0.108, 0.081, 0.068, 12).translate(x, -0.15, z));
      }
    }
    weld();
  }
  weld(jets, light);

  let phase = 0;
  let walk = 0;
  return {
    group,
    animate(dt: number, speed: number, lift: number, calm: boolean) {
      light.color.setRGB(0.28, 1.4, 2.1).multiplyScalar(1 + Math.min(lift, 1) * 1.9);
      if (kind === 'drone') {
        group.rotation.x = calm ? 0 : -Math.min(0.18, speed * 0.015);
        return;
      }
      const pace = Math.abs(speed);
      phase += Math.min(12, pace * 3.3) * dt;
      walk += (Math.min(1, pace * 0.42) * (1 - lift) - walk) * (1 - Math.exp(-12 * dt));
      const stride = Math.sin(phase) * walk * (calm ? 0.28 : 0.59);
      for (let i = 0; i < 2; i++) {
        const step = i ? stride : -stride;
        legs[i].rotation.x = step - lift * 0.21;
        arms[i].rotation.x = 0.13 - step * 0.7;
        arms[i].rotation.z = (i ? 1 : -1) * (0.13 + lift * 0.6);
      }
    },
    dispose() {
      group.removeFromParent();
      for (const mesh of meshes) mesh.geometry.dispose();
      shell.dispose();
      glass.dispose();
      light.dispose();
    },
  };
}
