import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { createTileCutter },
} = await runnerImport('./src/world/terrain/tiles.ts', { configFile: false });

// Check the actual triangulation. Every interior edge must occur twice and the
// tile outline must match the full range even beside an unmerged neighbour.
function footprint(geometry, start, end) {
  const p = geometry.getAttribute('position');
  const i = geometry.index.array;
  const edges = new Map();
  function edge(a, b) {
    const key = Math.min(a, b) * p.count + Math.max(a, b);
    const n = (edges.get(key) ?? 0) + 1;
    assert.ok(n <= 2);
    edges.set(key, n);
  }
  let area = 0;
  for (let k = start; k < end; k += 3) {
    const [a, b, c] = [i[k], i[k + 1], i[k + 2]];
    const twice = (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getZ(c) - p.getZ(a)) * (p.getX(b) - p.getX(a));
    assert.ok(twice > 0, 'every triangle faces up');
    area += twice;
    edge(a, b);
    edge(b, c);
    edge(c, a);
  }
  return { area, outline: new Set([...edges].filter(([, n]) => n === 1).map(([key]) => key)) };
}

function compare(geometry) {
  const full = geometry.drawRange.count;
  const end = geometry.index.count;
  assert.equal(geometry.drawRange.start, 0);
  if (end === full) return 0;
  assert.equal(geometry.userData.fullCount, full);
  assert.ok(end < full * 2);
  assert.deepEqual(footprint(geometry, full, end), footprint(geometry, 0, full));
  return (2 * full - end) / 3;
}

test('distant lunar terrain saves triangles with identical tile boundaries before and after a dig', () => {
  const grid = { cells: 384, verts: 385, size: 660, cellSize: 660 / 384, rimEnd: 308, edge: { radius: 252, fall: 4 } };
  const heights = new Float32Array(grid.verts ** 2);
  const cutter = createTileCutter(grid, heights);
  const build = cutter.all();
  let step = build.next();
  while (!step.done) step = build.next();
  const tiles = step.value;
  let saved = 0;
  for (const g of tiles) if (g) saved += compare(g);
  assert.ok(saved > 45000);
  const recut = [];
  heights[192 * 385 + 336] = -1.4;
  cutter.again(336, 192, 336, 192, recut);
  assert.equal(recut.length, 4);
  for (const { geometry } of recut) {
    assert.ok(compare(geometry) > 0);
    assert.equal(geometry.boundingBox.max.y, 0);
    assert.ok(geometry.attributes.position.array.includes(heights[192 * 385 + 336]));
    geometry.dispose();
  }
  for (const g of tiles) g?.dispose();
  cutter.release();
});
