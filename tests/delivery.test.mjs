/** Exercise the deployment checks with fixed responses and no outbound requests. */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { checkBuild, checkDelivery } from '../scripts/delivery.mjs';

const root = 'https://example.test/game/';
const html = '<canvas id="scene"></canvas><script type="module" src="./assets/index-AB_123.js"></script><link rel="stylesheet" href="./assets/index-Cd4567.css">';
const script = 'import(`./rapier-AbC123.js`)';
const launcher = 'const deps=["./main-CSS123.css"]; import("./main-GAME_1.js")';
const immutable = 'public, max-age=31536000, immutable';

function responses({ page = html, entry = script, game = script, htmlCache = 'no-cache', assetCache = immutable, encoding = 'br' } = {}) {
  return async url => {
    const name = url.pathname;
    const type = name.endsWith('/') ? 'html' : name.endsWith('.css') ? 'css' : 'javascript';
    const data = Buffer.from(type === 'html' ? page : name.endsWith('AB_123.js') ? entry :
      name.endsWith('GAME_1.js') ? game : '/* file */');
    return {
      headers: {
        'cache-control': type === 'html' ? htmlCache : assetCache,
        'content-type': `text/${type};charset=utf-8`,
        'content-encoding': encoding,
      },
      body: encoding === 'br' ? brotliCompressSync(data) : encoding === 'gzip' ? gzipSync(data) : data,
    };
  };
}

test('legacy delivery verifies four core paths and reports actual encoded sizes', async () => {
  const files = await checkDelivery(root, { read: responses() });
  assert.deepEqual(files.map(f => f.name), [
    '/game/', '/game/assets/index-AB_123.js', '/game/assets/index-Cd4567.css', '/game/assets/rapier-AbC123.js',
  ]);
  assert.equal(files[1].bytes, brotliCompressSync(script).length);
  assert.equal(files[1].decoded, Buffer.byteLength(script));
});

test('the split launcher resolves game JS, CSS and physics under the same asset folder', async () => {
  const files = await checkDelivery(root, { read: responses({ entry: launcher }) });
  assert.deepEqual(files.map(f => f.name), [
    '/game/', '/game/assets/index-AB_123.js', '/game/assets/index-Cd4567.css',
    '/game/assets/main-GAME_1.js', '/game/assets/main-CSS123.css', '/game/assets/rapier-AbC123.js',
  ]);
  const noStyles = launcher.replace('./main-CSS123.css', 'https://elsewhere.test/main-CSS123.css');
  await assert.rejects(checkDelivery(root, { read: responses({ entry: noStyles }) }), /game stylesheet/);
  const noPhysics = responses({ entry: launcher, game: "import('./unknown.js')" });
  await assert.rejects(checkDelivery(root, { read: noPhysics }), /Rapier/);
});

test('parallel physics delivery requires a local, valid streaming binary with the correct MIME type', async () => {
  const entry = launcher + ';' + script;
  const wrapper = "new URL('rapier_wasm3d_bg-ABC123.wasm',import.meta.url).href";
  const wasm = Buffer.from('0061736d01000000', 'hex');
  const standard = responses({ entry });
  function fixture(code, binary, mime = 'application/wasm') {
    return async url => {
      const result = await standard(url);
      if (url.pathname.endsWith('rapier-AbC123.js')) result.body = brotliCompressSync(code);
      if (url.pathname.endsWith('.wasm')) {
        result.headers['content-type'] = mime;
        result.body = brotliCompressSync(binary);
      }
      return result;
    };
  }
  const files = await checkDelivery(root, { read: fixture(wrapper, wasm) });
  assert.equal(files.at(-1).name, '/game/assets/rapier_wasm3d_bg-ABC123.wasm');
  assert.equal(files.at(-1).decoded, wasm.length);
  await assert.rejects(checkDelivery(root, { read: fixture(wrapper, wasm, 'text/html') }), /Content-Type/);
  await assert.rejects(checkDelivery(root, { read: fixture(wrapper, 'corrupt') }), /Invalid physics/);
  const external = wrapper.replace('rapier_', 'https://other.test/rapier_');
  await assert.rejects(checkDelivery(root, { read: fixture(external, wasm) }), /hashed Rapier WebAssembly/);
});

test('local budgets cover the launcher, complete game and standalone portfolio separately', async () => {
  const files = {
    'dist/index.html': html,
    'dist/assets/index-AB_123.js': launcher,
    'dist/assets/index-Cd4567.css': 'body{}',
    'dist/assets/main-GAME_1.js': script,
    'dist/assets/main-CSS123.css': 'canvas{}',
    'dist/assets/rapier-AbC123.js': '/* physics */',
    'dist/portfolio/index.html': '<main>Projects</main>',
  };
  const read = (path) => Buffer.from(files[path]);
  const result = await checkBuild('dist', read);
  const sum = (n) => Object.values(files).slice(0, n).reduce((total, value) => total + gzipSync(value).length, 0);
  assert.equal(result.launcher, sum(3));
  assert.equal(result.game, sum(6));
  assert.equal(result.portfolio, gzipSync(files['dist/portfolio/index.html']).length);
  for (const [path, size, expected] of [
    ['dist/assets/index-Cd4567.css', 80_000, /launcher exceed/],
    ['dist/assets/rapier-AbC123.js', 3_000_000, /game files exceed/],
    ['dist/portfolio/index.html', 50_000, /portfolio exceeds/],
  ]) {
    await assert.rejects(checkBuild('dist', (name) => name === path ? randomBytes(size) : read(name)), expected);
  }
});

test('delivery rejects stale HTML, uncacheable assets, and foreign entry scripts', async () => {
  await assert.rejects(checkDelivery(root, { read: responses({ htmlCache: immutable }) }), /HTML/);
  await assert.rejects(checkDelivery(root, { read: responses({ assetCache: 'no-cache, ' + immutable }) }), /immutable/);
  const page = html.replace('./assets/', 'https://elsewhere.test/assets/');
  await assert.rejects(checkDelivery(root, { read: responses({ page }) }), /entry points/);
});

test('delivery requires an explicit flag for fallback encoding and an isolated local or HTTPS URL', async () => {
  for (const encoding of ['gzip', 'identity']) {
    const read = responses({ encoding });
    await assert.rejects(checkDelivery(root, { read }), /Brotli/);
    const files = await checkDelivery('http://127.0.0.1:5191/', { read, allowFallback: true });
    assert.equal(files[1].encoding, encoding);
  }
  await assert.rejects(checkDelivery('http://localhost:5173/', { read: responses() }), /5173/);
  await assert.rejects(checkDelivery('http://example.test/', { read: responses() }), /HTTPS/);
});
