/** Bundle only Rapier in memory. No application build, output files, browser or network. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { build, runnerImport } from 'vite';

const { module: { physicsBuild } } = await runnerImport('./scripts/physics-build.ts', { configFile: false });
const entry = import.meta.resolve('@dimforge/rapier3d-compat');

test('the production physics module streams one unchanged binary and runs the same simulation', async t => {
  const base = 'https://game.example.test/subfolder/';
  const { output } = await build({
    plugins: [physicsBuild()], configFile: false, publicDir: false, logLevel: 'silent', base,
    build: {
      write: false, target: 'es2022',
      rolldownOptions: { input: fileURLToPath(entry), preserveEntrySignatures: 'strict' },
    },
  });
  const assets = output.filter(item => item.type === 'asset');
  const chunks = output.filter(item => item.type === 'chunk');
  assert.equal(assets.length, 1);
  assert.equal(chunks.length, 1);
  const [wasm] = assets;
  assert.match(wasm.fileName, /^assets\/rapier_wasm3d_bg-[\w-]+\.wasm$/);
  const original = await readFile(new URL('rapier_wasm3d_bg.wasm', entry));
  assert.ok(original.equals(wasm.source));
  assert.ok(!chunks[0].code.includes(original.toString('base64')), 'JS still contains the binary');

  const stream = t.mock.method(WebAssembly, 'instantiateStreaming');
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(String(url), base + wasm.fileName);
    return new Response(wasm.source, { headers: { 'Content-Type': 'application/wasm' } });
  });
  const { default: game } = await import('data:text/javascript;base64,' + Buffer.from(chunks[0].code).toString('base64'));
  const { default: reference } = await import('@dimforge/rapier3d-compat');
  await game.init();
  await game.init();
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(stream.mock.callCount(), 1);
  await reference.init();
  assert.equal(game.version(), reference.version());
  function sample(engine) {
    const world = new engine.World({ x: 0, y: -9.81, z: 0 });
    try {
      const object = world.createRigidBody(engine.RigidBodyDesc.dynamic().setTranslation(0, 2, 0));
      world.createCollider(engine.ColliderDesc.ball(0.5), object);
      for (let i = 0; i < 30; i++) world.step();
      return object.translation().y;
    } finally {
      world.free();
    }
  }
  const y = sample(game);
  assert.ok(y > 0 && y < 2);
  assert.equal(y, sample(reference));
});
