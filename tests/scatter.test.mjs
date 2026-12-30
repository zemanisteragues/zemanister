import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Group } from 'three';
import { runnerImport } from 'vite';

const { module: { buildTracks, createRandom, createRocks, createSite, distanceToRoad, Mold, Sculpt } } =
  await runnerImport('./tests/scatter-game.mjs', { configFile: false });

test('reusing box corners gives both mesh builders the same transformed buffers as independent boxes', () => {
  for (const Builder of [Mold, Sculpt]) {
    const combined = new Builder(), independent = new Builder();
    for (const dims of [[2, 3, 1], [0.017, Math.PI, 8.27], [0.2, 0.03, 0.01], [3, 0, 5]]) {
      const transform = { p: [3, 4, -2], r: [1.1, 0.5, -0.4], s: [-1, 2, 3] };
      combined.box(...dims, '#ffa547', transform);
      independent.add(new BoxGeometry(...dims), '#ffa547', transform);
    }
    const actual = combined.build(true), expected = independent.build(true);
    for (const key of Object.keys(expected.attributes)) {
      assert.deepEqual(actual.attributes[key].array, expected.attributes[key].array);
    }
    assert.deepEqual(actual.index.array, expected.index.array);
  }
});

// Exhaustive distances serve as an independent reference for the broad-phase checks.
function exhaustive(site) {
  const { zones, craters, paths } = site.ground;
  return {
    ...site,
    zoneGap: (x, z) => Math.min(...zones.map(({ center, radius }) => Math.hypot(x - center[0], z - center[1]) - radius)),
    craterT: (x, z) => Math.min(...craters.map(c => Math.hypot(x - c.x, z - c.z) / c.radius)),
    claimGap: (x, z, radius, limit = Infinity) =>
      Math.min(limit, ...site.claims.map(c => Math.hypot(x - c.x, z - c.z) - c.radius - radius)),
    roadGap: (x, z, limit = 24) => Math.min(limit, ...paths.map(path => distanceToRoad(path, x, z) - path.width / 2)),
  };
}

function moon() {
  const random = createRandom(48182);
  const coord = () => random() * 600 - 300;
  const terrain = {
    radius: 300,
    craters: Array.from({ length: 72 }, () => ({ x: coord(), z: coord(), radius: 3 + random() * 9 })),
    heightAt: (x, z) => Math.sin(x / 16) + Math.cos(z / 12),
    normalAt: (x, z, out) => out.set(-Math.cos(x / 16) / 16, 1, Math.sin(z / 12) / 12).normalize(),
  };
  const site = createSite({ terrain });
  for (let i = 0; i < 250; i++) site.claim(coord(), coord(), random() * 3 + 1);
  return site;
}

test('scatter gaps match full scans at road joins, inside discs and near exact clearance thresholds', () => {
  const site = moon();
  const reference = exhaustive(site);
  const check = (x, z) => {
    assert.equal(site.zoneGap(x, z), reference.zoneGap(x, z));
    assert.equal(site.craterT(x, z), reference.craterT(x, z));
    assert.equal(site.claimGap(x, z, 0.2), reference.claimGap(x, z, 0.2));
    assert.equal(site.claimGap(x, z, 0.2, 0.3), reference.claimGap(x, z, 0.2, 0.3));
    for (const limit of [0, 1, 24, Infinity]) assert.equal(site.roadGap(x, z, limit), reference.roadGap(x, z, limit));
  };
  for (const path of site.ground.paths) {
    for (let i = 0; i < path.points.length; i += 24) check(...path.points[i]);
    check(...path.points.at(-1));
  }
  for (const zone of site.ground.zones) check(...zone.center);
  for (const c of site.ground.craters) check(c.x + c.radius, c.z);
  site.claim(0, 0, 1);
  for (const x of [0, 1.5 - Number.EPSILON, 1.5, 1.5 + Number.EPSILON]) check(x, 0);
});

test('the complete seeded rock layout and its instance buffers match exhaustive placement', () => {
  const site = moon();
  const { tracks, forks } = buildTracks();
  function layout(ground) {
    const root = new Group();
    const ctx = { terrain: site.terrain, quality: { settings: { detail: 1 } } };
    const placements = [];
    // Consume the same random values as the kit, without creating physics bodies.
    const stones = {
      shapes: 3,
      boulder(x, z, size, shape, random) {
        placements.push(['boulder', x, z, size, shape, random(), random(), random(), random(), random()]);
      },
      pile(x, z, size, shape, random) {
        placements.push(['pile', x, z, size, shape, random(), random()]);
      },
    };
    const props = {
      spawn(object, { x, z, heading }) {
        object.position.set(x, site.terrain.heightAt(x, z), z);
        object.rotation.y = heading;
        return { object };
      },
    };
    const rocks = createRocks(ctx, ground, stones, props, tracks, forks, root);
    const meshes = root.children.map(mesh => ({
      name: mesh.name,
      count: mesh.count,
      transforms: mesh.instanceMatrix.array,
      colors: mesh.instanceColor.array,
      normals: mesh.geometry.attributes.normal.array,
    }));
    rocks.dispose();
    return { placements, meshes };
  }
  const actual = layout(site);
  assert.equal(actual.meshes.find(m => m.name === 'scatter-rubble').count, 2600);
  assert.deepEqual(actual, layout(exhaustive(site)));
});
