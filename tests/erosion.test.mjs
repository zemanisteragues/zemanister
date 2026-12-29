import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';
import { RepeatWrapping } from 'three';

const { module: { makeGrain } } = await runnerImport('./src/world/terrain/grain.ts', { configFile: false });

/** Build the same packed, mip-filtered relief texture a field uploads. */
function channels(seed) {
  const builder = makeGrain(seed, 4);
  let step = builder.next();
  while (!step.done) step = builder.next();
  const texture = step.value;
  assert.equal(texture.wrapS, RepeatWrapping);
  assert.equal(texture.wrapT, RepeatWrapping);
  assert.ok(texture.generateMipmaps);
  const { data, width, height } = texture.image;
  texture.dispose();
  return { width, height, cuts: data.filter((_value, i) => i % 4 === 3) };
}

test('rebuilding a terrain reproduces its erosion even after a different world', () => {
  const moon = channels(911);
  const mars = channels(5309);
  assert.notDeepEqual(moon.cuts, mars.cuts);
  assert.deepEqual(channels(911).cuts, moon.cuts);
});

test('channels run downhill and cross the tile boundary without an abrupt restart', () => {
  for (const seed of [911, 5309, 3301]) {
    const { width, height, cuts } = channels(seed);
    let across = 0;
    let along = 0;
    let join = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const value = cuts[y * width + x];
        across += Math.abs(cuts[y * width + (x + 1) % width] - value);
        const change = Math.abs(cuts[((y + 1) % height) * width + x] - value);
        along += change;
        if (y === height - 1) join += change;
      }
    }
    assert.ok(along > 0 && across > 2 * along, 'continuous channels vary more across the slope');
    assert.ok(join < 2 * along / height, 'the join resembles other rows');
  }
});
