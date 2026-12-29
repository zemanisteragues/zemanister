/**
 * A repeating volume shared by every cloudy sky. Red holds broad weather fronts
 * broken into billows, green the smaller cellular noise used to erode their edges.
 * Height, wind and the lighting are applied when the volume is sampled so the same
 * field can become a bank, an overcast ceiling or a long streak of cirrus.
 */
import * as THREE from 'three';
import { createRandom } from './shared';

const SIDE = 64;
const DEPTH = 16;

// Stamp distances around one random centre per cell. Wrap on all three axes for
// seamless detail samples. Keep this tight loop separate so it optimises during
// the first field build, even though the field itself is only ever built once.
function stamp(field: Float32Array, cx: number, cy: number, cz: number, size: number): void {
  for (let k = Math.ceil(cz - size); k < cz + size; k++) {
    const dz = (k - cz) / size;
    const plane = (k & (DEPTH - 1)) * SIDE;
    for (let j = Math.ceil(cy - size); j < cy + size; j++) {
      const dy = (j - cy) / size;
      const row = (plane + (j & (SIDE - 1))) * SIDE;
      const r = 1 - dy * dy - dz * dz;
      if (r <= 0) continue;
      for (let i = Math.ceil(cx - size); i < cx + size; i++) {
        const dx = (i - cx) / size;
        const index = row + (i & (SIDE - 1));
        field[index] = Math.max(field[index], r - dx * dx);
      }
    }
  }
}

function billows(random: () => number, size: number): Float32Array {
  const field = new Float32Array(SIDE * SIDE * DEPTH);
  for (let z = 0; z < DEPTH; z += size) {
    for (let y = 0; y < SIDE; y += size) {
      for (let x = 0; x < SIDE; x += size) {
        const cx = x + random() * size;
        const cy = y + random() * size;
        const cz = z + random() * size;
        stamp(field, cx, cy, cz, size);
      }
    }
  }
  return field;
}

function fronts(random: () => number, count: number) {
  const values = Float32Array.from({ length: count * count }, random);
  const at = (x: number, y: number) => values[(y % count) * count + x % count];
  const { lerp, smoothstep } = THREE.MathUtils;
  return (x: number, y: number): number => {
    const u = (x * count) / SIDE;
    const v = (y * count) / SIDE;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const tx = smoothstep(u - i, 0, 1);
    const ty = smoothstep(v - j, 0, 1);
    return lerp(lerp(at(i, j), at(i + 1, j), tx), lerp(at(i, j + 1), at(i + 1, j + 1), tx), ty);
  };
}

function writeColumn(data: Uint8Array, cell: Float32Array, fine: Float32Array, base: number, weather: number): void {
  for (let i = base; i < cell.length; i += SIDE * SIDE) {
    const density = weather + 0.47 * (cell[i] - 0.72) + 0.22 * (fine[i] - 0.72);
    data[i * 2] = 255 * THREE.MathUtils.clamp(density, 0, 1);
    data[i * 2 + 1] = 255 * fine[i];
  }
}

export function cloudField(): THREE.Data3DTexture {
  const random = createRandom(34789);
  const large = fronts(random, 8);
  const small = fronts(random, 17);
  const cell = billows(random, 8);
  const fine = billows(random, 4);
  const data = new Uint8Array(cell.length * 2);
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const weather = 0.65 * large(x, y) + 0.35 * small(x, y);
      writeColumn(data, cell, fine, y * SIDE + x, weather);
    }
  }
  const texture = new THREE.Data3DTexture(data, SIDE, SIDE, DEPTH);
  texture.name = 'Cloud density';
  texture.format = THREE.RGFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
