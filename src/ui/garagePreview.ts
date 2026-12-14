/**
 * A still of the actual fitted rover, painted only when a part or the angle changes.
 * Project the rig's flat triangles onto a small canvas with a depth buffer. The running
 * game's scene, camera, lights and renderer stay untouched. Its four instanced wheels
 * keep their current steering angles and the passport's colours come along for free.
 */
import * as THREE from 'three';
import type { RoverSetup } from '../types';
import { EXHAUST, HEADLIGHTS } from '../vehicle/garage';

const WIDTH = 768;
const HEIGHT = 608;
// Leave room for the tip of a flying pennant above the mast.
const SCALE = 172;

export function garagePreview(canvas: HTMLCanvasElement, rig: THREE.Object3D) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(WIDTH, HEIGHT);
  const depth = new Float32Array(WIDTH * HEIGHT);
  const view = new THREE.Matrix4(), inverse = new THREE.Matrix4(), model = new THREE.Matrix4();
  const instance = new THREE.Matrix4(), matrix = new THREE.Matrix4();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const normal = new THREE.Vector3(), edge = new THREE.Vector3();
  const light = new THREE.Vector3(-0.48, 0.82, 0.6).normalize();
  const ink = new THREE.Color();

  function triangle() {
    // Only the outward faces point at the viewer (+Z).
    normal.subVectors(b, a).cross(edge.subVectors(c, a));
    if (normal.z <= 0) return;
    const strength = 0.56 + 0.6 * Math.max(0, normal.normalize().dot(light));
    ink.multiplyScalar(strength).convertLinearToSRGB().multiplyScalar(255);
    const x0 = WIDTH / 2 + a.x * SCALE, y0 = HEIGHT * 0.56 - a.y * SCALE;
    const bx = (b.x - a.x) * SCALE, by = (a.y - b.y) * SCALE;
    const cx = (c.x - a.x) * SCALE, cy = (a.y - c.y) * SCALE;
    const left = Math.max(0, Math.ceil(x0 + Math.min(0, bx, cx)));
    const right = Math.min(WIDTH - 1, Math.floor(x0 + Math.max(0, bx, cx)));
    const top = Math.max(0, Math.ceil(y0 + Math.min(0, by, cy)));
    const bottom = Math.min(HEIGHT - 1, Math.floor(y0 + Math.max(0, by, cy)));
    const det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-6) return;
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const u = ((x - x0) * cy - (y - y0) * cx) / det;
        const v = ((y - y0) * bx - (x - x0) * by) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = a.z + u * (b.z - a.z) + v * (c.z - a.z);
        const i = y * WIDTH + x;
        if (depth[i] >= z) continue;
        depth[i] = z;
        image.data[4 * i] = ink.r;
        image.data[4 * i + 1] = ink.g;
        image.data[4 * i + 2] = ink.b;
        image.data[4 * i + 3] = 255;
      }
    }
  }

  return (setup: RoverSetup, rear: boolean) => {
    image.data.fill(0);
    depth.fill(-Infinity);
    rig.updateWorldMatrix(true, true);
    view.makeRotationX(0.3).multiply(inverse.makeRotationY(rear ? 0.85 : 2.25));
    inverse.copy(rig.matrixWorld).invert();
    rig.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh) || mesh.material.transparent) return;
      const geo = mesh.geometry as THREE.BufferGeometry;
      const { position, color } = geo.attributes;
      if (!position) return;
      const end = Math.min(geo.index?.count ?? position.count, geo.drawRange.start + geo.drawRange.count);
      model.multiplyMatrices(view, inverse).multiply(mesh.matrixWorld);
      const parts = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
      for (let i = 0; i < parts; i++) {
        if (mesh instanceof THREE.InstancedMesh) {
          mesh.getMatrixAt(i, instance);
          matrix.multiplyMatrices(model, instance);
        } else matrix.copy(model);
        for (let j = geo.drawRange.start; j + 2 < end; j += 3) {
          const first = geo.index?.getX(j) ?? j;
          a.fromBufferAttribute(position, first).applyMatrix4(matrix);
          b.fromBufferAttribute(position, geo.index?.getX(j + 1) ?? j + 1).applyMatrix4(matrix);
          c.fromBufferAttribute(position, geo.index?.getX(j + 2) ?? j + 2).applyMatrix4(matrix);
          if (color) ink.setRGB(color.getX(first), color.getY(first), color.getZ(first));
          else ink.copy(mesh.material.color);
          triangle();
        }
      }
    });
    ctx.putImageData(image, 0, 0);
    // Show the selected jets at rest, or the lenses from the front.
    const jets = EXHAUST[setup.exhaust];
    const hue = rear ? jets.colour : HEADLIGHTS[setup.headlights];
    for (const side of [-1, 1]) {
      a.set(side * (rear ? 0.17 : 0.36), rear ? -0.12 : -0.02, rear ? 1.3 : -1.15).applyMatrix4(view);
      const x = WIDTH / 2 + a.x * SCALE, y = HEIGHT * 0.56 - a.y * SCALE;
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 60);
      glow.addColorStop(0, hue);
      glow.addColorStop(1, hue + '00');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 60, y - 60, 120, 120);
      if (rear) {
        const direction = b.set(0, 0, 1).applyMatrix4(view);
        const trail = ctx.createLinearGradient(x, y, x + direction.x * 260, y - direction.y * 260);
        trail.addColorStop(0, jets.core);
        trail.addColorStop(0.3, hue);
        trail.addColorStop(1, hue + '00');
        ctx.strokeStyle = trail;
        ctx.lineWidth = jets.radius * SCALE * 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + direction.x * 260, y - direction.y * 260);
        ctx.stroke();
      }
    }
  };
}
