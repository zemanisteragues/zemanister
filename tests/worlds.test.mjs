/** The boot validator belongs in both local tests and GitLab. Exercise the procedural
 * ground separately so a rebuilt cell cannot change with the order of a drive.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene } from 'three';
import { runnerImport } from 'vite';
import { browserStore } from './storage.mjs';

const { module: { checkWorlds, createWorlds, EventBus, WORLD_IDS, makeCell, cellIndex, cellRandom, cellKey } } =
  await runnerImport('./tests/game.mjs', { configFile: false });

test('the game reports no world data warnings at boot', () => {
  assert.deepEqual(checkWorlds(), []);
});

function travelAt(url) {
  window.location = new URL(url);
  return createWorlds(new Scene(), new EventBus(), window.location.searchParams);
}

test('only the local interactive dev preview offers every quick trip by default', t => {
  browserStore(t);
  const dev = process.env.NODE_ENV !== 'production';
  for (const [url, all] of [
    ['http://localhost:5173/', dev],
    ['http://127.0.0.1:5173/', dev],
    ['http://localhost:5173/?unlock=0', false],
    ['http://127.0.0.1:5181/', false],
    ['http://localhost:5181/?unlock=all', true],
    ['http://localhost:4173/?unlock=all', true],
    ['https://example.org:5173/?unlock=all', false],
    ['https://localhost.example.org:5173/', false],
  ]) {
    const worlds = travelAt(url);
    assert.deepEqual(WORLD_IDS.filter(worlds.canQuickTravel), all ? WORLD_IDS : WORLD_IDS.filter(worlds.unlocked), url);
    assert.equal(worlds.unlocked('mars'), false);
  }
});

test('previewing all destinations preserves saved visits and leaves their packs unloaded', t => {
  const storage = browserStore(t);
  const key = 'zemanister.progress.v1';
  const prior = JSON.stringify({ worlds: ['moon', 'mars'] });
  storage.setItem(key, prior);
  const preview = travelAt('http://127.0.0.1:5181/?unlock=all');
  assert.equal(WORLD_IDS.filter(preview.canQuickTravel).length, 13);
  assert.deepEqual(WORLD_IDS.filter(preview.loaded), ['moon']);
  assert.equal(preview.unlocked('mars'), true);
  assert.equal(preview.unlocked('venus'), false);
  assert.equal(storage.getItem(key), prior);
  const normal = travelAt('http://127.0.0.1:5181/');
  assert.equal(normal.canQuickTravel('mars'), true);
  assert.equal(normal.canQuickTravel('venus'), false);
});

test('adjacent streamed cells own their near boundary on either side of a world centre', () => {
  const keys = new Set();
  for (let ix = -8; ix <= 8; ix++) {
    for (let iz = -8; iz <= 8; iz++) {
      const cell = makeCell('moon', 140, -250, 19, ix, iz);
      for (const [offset, index] of [[cell.x - 140, ix], [cell.z + 250, iz]]) {
        assert.equal(cellIndex(offset - 0.001), index - 1);
        assert.equal(cellIndex(offset), index);
        assert.equal(cellIndex(offset + cell.size - 0.001), index);
      }
      const key = cellKey(ix, iz);
      assert.ok(!keys.has(key), 'cell address reused at ' + ix + ',' + iz);
      keys.add(key);
    }
  }
});

test('rebuilding a cell reproduces its scatter regardless of other layers or neighbouring visits', () => {
  function samples(seed, x, layer) {
    const rand = cellRandom(makeCell('moon', 0, 0, seed, x, -3), layer);
    return Array.from({ length: 32 }, () => rand());
  }
  const rocks = samples(14, 5, 'rocks');
  assert.ok(rocks.every(n => n >= 0 && n < 1));
  assert.notDeepEqual(samples(14, 5, 'plants'), rocks);
  assert.notDeepEqual(samples(14, 6, 'rocks'), rocks);
  assert.notDeepEqual(samples(15, 5, 'rocks'), rocks);
  assert.deepEqual(samples(14, 5, 'rocks'), rocks);
});
