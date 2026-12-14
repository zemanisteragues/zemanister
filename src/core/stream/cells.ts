/**
 * The arithmetic of the stream's grid: which cell a point lies in, the seed of a cell, and a
 * small seeded generator for whatever a layer scatters in it.
 *
 * A cell's content must be a pure function of (cell, layer): released and built again it has
 * to look the same. So a layer draws every random number it needs from `cellRandom(cell, id)`
 * and from nothing else (never Math.random, never a counter that outlives the build).
 */
import { STREAM } from '../../contract/stream';
import type { StreamCell, WorldId } from '../../types';

/** Index along one axis of the cell that holds `offset` metres from the world's centre. */
export function cellIndex(offset: number): number {
  return Math.floor(offset / STREAM.cell);
}

/** One number for a pair of indices. Indices stay within a few dozen of zero: a ground is at most 900 m wide. */
export function cellKey(ix: number, iz: number): number {
  return (iz + 512) * 1024 + (ix + 512);
}

function scramble(value: number): number {
  let h = value >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** The stable 32-bit seed of a cell: from its world's seed and its two indices. */
export function cellSeed(worldSeed: number, ix: number, iz: number): number {
  return scramble(scramble(scramble(worldSeed) ^ Math.imul(ix, 0x9e3779b1)) ^ Math.imul(iz, 0x632be5ab));
}

export function makeCell(world: WorldId, centerX: number, centerZ: number, worldSeed: number, ix: number, iz: number): StreamCell {
  return {
    world,
    ix,
    iz,
    x: centerX + ix * STREAM.cell,
    z: centerZ + iz * STREAM.cell,
    size: STREAM.cell,
    seed: cellSeed(worldSeed, ix, iz),
  };
}

/**
 * A generator of numbers in [0, 1) for one layer in one cell (mulberry32). `salt` is the
 * layer's id, or the id plus a word where one layer needs two independent streams.
 */
export function cellRandom(cell: StreamCell, salt: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < salt.length; i++) h = Math.imul(h ^ salt.charCodeAt(i), 0x01000193);
  let a = scramble(cell.seed ^ h);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
