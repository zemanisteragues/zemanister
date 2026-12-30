import assert from 'node:assert/strict';
import test from 'node:test';
import { Frustum, Matrix4, PerspectiveCamera, Vector3 } from 'three';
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

test('single-cell triangles keep the heightfield diagonal and vertex order', () => {
  // Alternating heights keep adjacent cells from merging into a larger plane.
  const grid = { cells: 48, verts: 49, size: 48, cellSize: 1, rimEnd: 48, edge: null };
  const heights = Float32Array.from({ length: grid.verts ** 2 }, (_, i) => i % 2);
  const cutter = createTileCutter(grid, heights);
  const build = cutter.all();
  let step = build.next();
  while (!step.done) step = build.next();
  const [tile] = step.value;
  const p = tile.getAttribute('position');
  const indices = tile.index.array;
  assert.equal(p.count, grid.verts ** 2);
  assert.equal(indices.length, grid.cells ** 2 * 6);
  for (let k = 0; k < indices.length; k += 3) {
    const [a, b, c] = indices.subarray(k, k + 3);
    const ab = [p.getX(b) - p.getX(a), p.getZ(b) - p.getZ(a)];
    const ac = [p.getX(c) - p.getX(a), p.getZ(c) - p.getZ(a)];
    assert.deepEqual([ab, ac], ab[0] === 0 ? [[0, 1], [1, 0]] : [[1, 0], [1, -1]]);
  }
  tile.dispose();
  cutter.release();
});

test('crater placement matches full distance checks along a road with a bend', async () => {
  const { module: { createCraters, keepClear } } = await runnerImport('./src/world/terrain/craters.ts', { configFile: false });
  const road = { width: 4, points: [[-50, 0], [0, 0], [0, 50]] };
  const layout = { roads: [road], roadMargin: 3, discs: [], discMargin: 0 };
  const field = { radius: 70, count: 50, minRadius: 1, maxRadius: 6 };
  // Independently measure the distance to each of the two axis-aligned segments.
  const blocked = (x, z, clear) => Math.min(
    Math.hypot(x - Math.max(-50, Math.min(0, x)), z),
    Math.hypot(x, z - Math.max(0, Math.min(50, z))),
  ) < 5 + clear;
  const direct = { ...layout, roads: [], blocked };
  assert.deepEqual(createCraters(121, field, layout), createCraters(121, field, direct));
  const bowls = createCraters(121, field, { ...layout, roads: [] });
  assert.deepEqual(keepClear(bowls, layout), keepClear(bowls, direct));
});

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

test('field tiles skip offscreen terrain without losing the curved rim or its shadow casters', async t => {
  const { module: { BEND, WORLDS, buildField, buildSurface, worldDrop, worldSpec } } =
    await runnerImport('./tests/game.mjs', { configFile: false });
  const world = WORLDS.mars;
  const spec = worldSpec(world);
  const surface = buildSurface(buildField(spec.field), spec.look, 1);
  t.after(() => {
    surface.dispose();
    BEND.fill(0);
  });

  // Include the slide and drop used in flight as well as the world's own offset.
  const offset = new Vector3(75, -10, 20);
  const origin = surface.object.position.set(world.center[0], 0, world.center[1]).add(offset);
  surface.object.updateMatrix();
  surface.object.updateMatrixWorld(true);
  BEND.set([origin.x, origin.z, world.radius, world.rim.fall], 4);
  const camera = new PerspectiveCamera(42, 16 / 9, 0.2, 1800);
  const view = new Frustum();
  const point = new Vector3();
  let saved = 0;
  for (const { spawn: { x, z, heading } } of world.zones) {
    camera.position.set(x + 12 * Math.sin(heading), 4, z + 12 * Math.cos(heading)).add(offset);
    camera.lookAt(x + offset.x, 1.2 + offset.y, z + offset.z);
    camera.updateMatrixWorld();
    view.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const tile of surface.object.children) {
      if (tile.intersectsFrustum(view)) continue;
      if (view.intersectsObject(tile)) {
        saved += tile.geometry.drawRange.count / 3;
        // These deformations still need the original sphere-based view test.
        for (const slot of [2, 11, 21]) {
          BEND[slot] = 1;
          assert.ok(tile.intersectsFrustum(view));
          BEND[slot] = 0;
        }
      }
      const positions = tile.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i);
        const drop = worldDrop(Math.hypot(point.x, point.z) - world.radius, world.rim.fall);
        point.add(origin);
        assert.ok(!view.containsPoint(point), 'flat vertex visible');
        point.y -= drop;
        assert.ok(!view.containsPoint(point), 'curved vertex visible');
      }
    }
  }
  assert.ok(saved > 0, 'the former sphere test kept additional tiles');
});
