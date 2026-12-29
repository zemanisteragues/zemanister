/**
 * A tile of connected rills. Each row receives material from the one above and a little
 * new material everywhere. A slope across the stream steers it into the lower neighbour.
 * Concentrated flow scours a dark groove, leaving the higher ridges pale. The result is a
 * height for shading, small enough that the field and the rover keep their shared surface.
 *
 * The three scales of the bed repeat on both axes. The first pass around the tile feeds
 * the top row from the bottom. With 90% carried down each step, the initial condition's
 * influence after 128 rows is less than two millionths.
 */
import { clamp01 } from './noise';

export const GRAIN_SIDE = 128;

/** Write the relief into the existing grain tile's alpha channel, yielding during the build. */
export function* erode(random: Float32Array, pixels: Uint8Array): Generator<void, void, void> {
  const n = GRAIN_SIDE;
  const bed = new Float32Array(n * n);
  const sample = (x: number, y: number, cols: number, rows: number, offset: number): number => {
    const u = x * cols / n;
    const v = y * rows / n;
    const left = Math.floor(u);
    const right = (left + 1) % cols;
    const back = Math.floor(v);
    const a = offset + back * cols;
    const b = offset + ((back + 1) % rows) * cols;
    const tx = u - left;
    const ty = v - back;
    const top = random[a + left] * (1 - tx) + random[a + right] * tx;
    const bottom = random[b + left] * (1 - tx) + random[b + right] * tx;
    return top + (bottom - top) * ty * ty * (3 - 2 * ty);
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      bed[y * n + x] = 0.56 * sample(x, y, 8, 5, 0)
        + 0.31 * sample(x, y, 19, 11, 8 * 5)
        + 0.13 * sample(x, y, 43, 16, 8 * 5 + 19 * 11);
    }
    if (y % 8 === 7) yield;
  }

  let flow = new Float32Array(n).fill(1);
  let next = new Float32Array(n);
  for (let y = 0; y < n * 2; y++) {
    const row = (y % n) * n;
    next.fill(0.1);
    for (let x = 0; x < n; x++) {
      const left = (x + n - 1) % n;
      const right = (x + 1) % n;
      const drift = Math.max(-0.9, Math.min(0.9, (bed[row + left] - bed[row + right]) * 7.5));
      const carried = flow[x] * 0.9;
      next[left] += carried * (0.05 + Math.max(-drift, 0));
      next[x] += carried * (0.9 - Math.abs(drift));
      next[right] += carried * (0.05 + Math.max(drift, 0));
      if (y >= n) {
        const ridge = 0.69 + 0.52 * (bed[row + x] - 0.5);
        const cut = 0.34 * Math.log1p(flow[x]);
        pixels[4 * (row + x) + 3] = 255 * clamp01(ridge - cut);
      }
    }
    const previous = flow;
    flow = next;
    next = previous;
    if (y % 16 === 15) yield;
  }
}
