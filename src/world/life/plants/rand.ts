/**
 * Seeded numbers for the plants: a small generator, an integer hash and a smooth noise for
 * patches. All of it is deterministic, so a cell that is released and built again grows the
 * same plants in the same places.
 */

export type Random = () => number;

/** mulberry32: values in [0, 1). */
export function mulberry(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A well-mixed 32-bit hash of three integers. */
export function hash3(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ Math.imul(c | 0, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}

/** A 32-bit number from a name: the salt that keeps two species' streams apart. */
export function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Smooth value noise in [0, 1) on a unit lattice: the shape of a species' patches. */
export function patchNoise(x: number, z: number, salt: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash3(ix, iz, salt) / 4294967296;
  const b = hash3(ix + 1, iz, salt) / 4294967296;
  const c = hash3(ix, iz + 1, salt) / 4294967296;
  const d = hash3(ix + 1, iz + 1, salt) / 4294967296;
  const top = a + (b - a) * u;
  return top + (c + (d - c) * u - top) * v;
}
