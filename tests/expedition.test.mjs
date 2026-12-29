import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

async function load(path) {
  return (await runnerImport('./src/' + path + '.ts', { configFile: false })).module;
}
const { readLedger, recover, build } = await load('expedition/log');
const { shell } = await load('expedition/tunnel');
const { selectEntry } = await load('expedition/studio/guide');
const { WorldTextures, retainMap, residency } = await load('render/residency');

test('corrupt and obsolete expedition saves cannot inject samples, invalid balances or unlock flags', () => {
  const empty = readLedger();
  assert.deepEqual(readLedger('{'), empty);
  assert.deepEqual(readLedger('null'), empty);
  const data = readLedger(
    JSON.stringify({
      cores: 1.5,
      ore: -10,
      modules: 8,
      escapes: 1001,
      open: 'yes',
      samples: ['moon', 'moon', 'mars', 'constructor', '__proto__', 'unknown', 1],
    }),
  );
  assert.deepEqual(data, { ...empty, samples: ['moon', 'mars'], escapes: 999 });
});

test('each station berth spends exactly one drive core and mineral and survives a reload', () => {
  const log = readLedger();
  recover(log, 'wreck', 'moon');
  assert.equal(build(log, 1), false);
  recover(log, 'cave', 'moon');
  assert.equal(build(log, -1), false);
  assert.equal(build(log, 3), false);
  assert.ok(build(log, 1));
  assert.equal(log.cores + log.ore, 0);
  for (const i of [2, 0]) {
    recover(log, 'cave', 'moon');
    recover(log, 'wreck', 'moon');
    assert.equal(build(log, 1), false);
    assert.ok(build(log, i));
  }
  assert.deepEqual(readLedger(JSON.stringify(log)), { ...readLedger(), samples: ['moon'], modules: 7 });
});

test('cave worker produces deterministic transferable geometry with bounded detail', () => {
  const reduced = shell(21, false);
  const detailed = shell(21, true);
  assert.deepEqual(shell(21, false), reduced);
  assert.notDeepEqual(shell(22, false).xyz.subarray(0, 3), reduced.xyz.subarray(0, 3));
  assert.ok(reduced.xyz.length < detailed.xyz.length);
  for (const mesh of [reduced, detailed]) {
    assert.equal(mesh.xyz.length % 9, 0);
    assert.ok(mesh.xyz.length / 9 < 6500);
    assert.equal(mesh.xyz.length, mesh.color.length);
    assert.ok(mesh.xyz.every(Number.isFinite));
    assert.ok(mesh.color.every((n) => n >= 0 && n <= 1));
    const copy = structuredClone(mesh, { transfer: [mesh.xyz.buffer, mesh.color.buffer] });
    assert.ok(copy.xyz.length > 0);
    assert.equal(mesh.xyz.byteLength + mesh.color.byteLength, 0);
  }
});

test('guide accepts only an installed model selecting an existing entry, with cancellation and teardown', async (t) => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'LanguageModel');
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'LanguageModel', old);
    else delete globalThis.LanguageModel;
  });
  let answer = '2',
    state = 'downloadable',
    created = 0,
    closed = 0;
  const entries = [
    { source: 'A', text: 'Alpha' },
    { source: 'B', text: 'Beta' },
  ];
  const controller = new AbortController();
  Object.defineProperty(globalThis, 'LanguageModel', {
    configurable: true,
    value: {
      availability: async () => state,
      async create() {
        created++;
        return { prompt: async () => answer, destroy: () => closed++ };
      },
    },
  });
  const pick = () => selectEntry(entries, 'Beta', controller.signal);
  assert.equal(await pick(), undefined);
  assert.equal(created, 0);
  state = 'available';
  assert.equal(await pick(), entries[1]);
  for (answer of ['3', '0', '2.3', 'some generated answer']) assert.equal(await pick(), undefined);
  controller.abort();
  assert.equal(await pick(), undefined);
  assert.equal(created, 5);
  assert.equal(closed, created);
});

test('world texture eviction preserves recent and small textures, shares paced uploads and cancels forgotten worlds', async (t) => {
  const old = globalThis.requestAnimationFrame;
  t.after(() => {
    if (old) globalThis.requestAnimationFrame = old;
    else delete globalThis.requestAnimationFrame;
  });
  const frames = [];
  globalThis.requestAnimationFrame = (fn) => frames.push(fn);
  const live = new Set();
  const ctx = {
    quality: { settings: { tier: 'low' } },
    renderer: { properties: live, initTexture: (tex) => live.add(tex) },
  };
  const store = new WorldTextures(ctx);
  function map(id, width = 256) {
    const tex = {
      width,
      dispose() {
        live.delete(tex);
      },
    };
    live.add(tex);
    retainMap(ctx, id, tex);
    return tex;
  }
  const moon = map('moon');
  const small = map('mars', 64);
  const maps = [map('mars'), map('mars')];
  for (const id of ['moon', 'mars', 'moon', 'earth']) store.shown(id);
  assert.deepEqual(residency(ctx), { released: 2, restored: 0, cold: ['mars'] });
  assert.ok(live.has(moon) && live.has(small));
  const work = store.restore('mars');
  assert.equal(work, store.restore('mars'));
  assert.ok(live.has(maps[0]) && !live.has(maps[1]));
  frames.shift()();
  await Promise.resolve();
  assert.ok(live.has(maps[1]));
  frames.shift()();
  assert.equal(await work, true);
  assert.equal(store.restore('mars'), undefined);
  store.shown('mars');
  store.shown('earth');
  store.shown('pluto');
  const cancelled = store.restore('mars');
  store.forget('mars');
  frames.shift()();
  assert.equal(await cancelled, false);
  assert.equal(frames.length, 0);
  assert.equal(live.has(maps[1]), false);
});
