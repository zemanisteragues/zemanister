/** The boot validator belongs in both local tests and GitLab. Exercise the procedural
 * ground separately so a rebuilt cell cannot change with the order of a drive.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const { module: { checkWorlds, makeCell, cellIndex, cellRandom, cellKey } } =
  await runnerImport('./tests/game.mjs', { configFile: false });

test('the game reports no world data warnings at boot', () => {
  assert.deepEqual(checkWorlds(), []);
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
