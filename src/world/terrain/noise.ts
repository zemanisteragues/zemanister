/**
 * Seeded noise for the terrain. Everything here is deterministic: the same seed always
 * produces the same world, on every device, so physics and visuals can never disagree.
 */

export type Random = () => number;
export type Noise2D = (x: number, y: number) => number;

/** Small, fast, well-distributed PRNG (mulberry32). Returns values in [0, 1). */
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GRAD_X = new Float32Array([1, -1, 1, -1, 1, -1, 0, 0, 0.7071, -0.7071, 0.7071, -0.7071]);
const GRAD_Y = new Float32Array([1, 1, -1, -1, 0, 0, 1, -1, 0.7071, 0.7071, -0.7071, -0.7071]);

/** 2D simplex noise in roughly [-1, 1] with a permutation table shuffled from `seed`. */
export function createNoise2D(seed: number): Noise2D {
  const random = createRandom(seed);
  const perm = new Uint8Array(512);
  const grad = new Uint8Array(512);
  const source = new Uint8Array(256);
  for (let i = 0; i < 256; i++) source[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const swap = source[i];
    source[i] = source[j];
    source[j] = swap;
  }
  for (let i = 0; i < 512; i++) {
    perm[i] = source[i & 255];
    grad[i] = perm[i] % 12;
  }

  return (x, y) => {
    const skew = (x + y) * F2;
    const i = Math.floor(x + skew);
    const j = Math.floor(y + skew);
    const unskew = (i + j) * G2;
    const x0 = x - (i - unskew);
    const y0 = y - (j - unskew);
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = 1 - i1;
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;
    const ii = i & 255;
    const jj = j & 255;

    let total = 0;
    let t = 0.5 - x0 * x0 - y0 * y0;
    if (t > 0) {
      const g = grad[ii + perm[jj]];
      t *= t;
      total += t * t * (GRAD_X[g] * x0 + GRAD_Y[g] * y0);
    }
    t = 0.5 - x1 * x1 - y1 * y1;
    if (t > 0) {
      const g = grad[ii + i1 + perm[jj + j1]];
      t *= t;
      total += t * t * (GRAD_X[g] * x1 + GRAD_Y[g] * y1);
    }
    t = 0.5 - x2 * x2 - y2 * y2;
    if (t > 0) {
      const g = grad[ii + 1 + perm[jj + 1]];
      t *= t;
      total += t * t * (GRAD_X[g] * x2 + GRAD_Y[g] * y2);
    }
    return 70 * total;
  };
}

/** Fractal sum of `octaves` layers, normalised back to roughly [-1, 1]. */
export function fbm(noise: Noise2D, x: number, y: number, octaves: number, lacunarity = 2, gain = 0.5): number {
  let sum = 0;
  let amplitude = 1;
  let norm = 0;
  let frequency = 1;
  for (let o = 0; o < octaves; o++) {
    // Offsetting each octave hides the lattice alignment that would otherwise show at the origin.
    sum += amplitude * noise(x * frequency + o * 17.3, y * frequency - o * 9.1);
    norm += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return sum / norm;
}

/**
 * Ridged multifractal in [0, 1]: sharp crests where the noise crosses zero, each octave
 * weighted by the one before so detail gathers on the ridges and valleys stay smooth.
 */
export function ridged(noise: Noise2D, x: number, y: number, octaves: number, lacunarity = 2.1, gain = 0.5): number {
  let sum = 0;
  let amplitude = 1;
  let norm = 0;
  let frequency = 1;
  let weight = 1;
  for (let o = 0; o < octaves; o++) {
    let n = 1 - Math.abs(noise(x * frequency + o * 31.7, y * frequency + o * 12.9));
    n *= n;
    sum += n * amplitude * weight;
    norm += amplitude;
    weight = Math.min(1, n * 1.6);
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return sum / norm;
}

/**
 * A random zigzag whose slopes are exactly ±1 and whose corners sit on multiples of `unit`,
 * within one unit of `lowest` or of `highest` (both in units). Added to "distance up the
 * wall" as a function of position along the main diagonal, a slope of ±1 turns a wall
 * that faces the split diagonal into faces that look straight along x or along z.
 */
export function createZigzag(
  random: Random,
  unit: number,
  reach: number,
  lowest: number,
  highest: number,
): (position: number) => number {
  const count = Math.ceil(reach / unit) * 2 + 1;
  const origin = (count - 1) / 2;
  const values = new Float32Array(count);
  let level = lowest;
  let target = highest;
  for (let i = 0; i < count; i++) {
    values[i] = level * unit;
    if (level === target) {
      target = level > (lowest + highest) / 2 ? lowest + Math.floor(random() * 2) : highest - Math.floor(random() * 2);
    }
    level += Math.sign(target - level);
  }
  return (position) => {
    const at = Math.min(Math.max(position / unit + origin, 0), count - 1.001);
    const index = at | 0;
    return values[index] + (values[index + 1] - values[index]) * (at - index);
  };
}

export function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
