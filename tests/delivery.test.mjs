/** Exercise the deployment checks with fixed responses and no outbound requests. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { checkDelivery } from '../scripts/delivery.mjs';

const root = 'https://example.test/game/';
const html = '<canvas id="scene"></canvas><script type="module" src="./assets/index-AB_123.js"></script><link rel="stylesheet" href="./assets/index-Cd4567.css">';
const script = 'import(`./rapier-AbC123.js`)';
const immutable = 'public, max-age=31536000, immutable';

function responses({ page = html, htmlCache = 'no-cache', assetCache = immutable, encoding = 'br' } = {}) {
  return async url => {
    const name = url.pathname;
    const type = name.endsWith('/') ? 'html' : name.endsWith('.css') ? 'css' : 'javascript';
    const data = Buffer.from(type === 'html' ? page : name.endsWith('AB_123.js') ? script : '/* file */');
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

test('delivery verifies only the four core paths and reports actual encoded sizes', async () => {
  const files = await checkDelivery(root, { read: responses() });
  assert.deepEqual(files.map(f => f.name), [
    '/game/', '/game/assets/index-AB_123.js', '/game/assets/index-Cd4567.css', '/game/assets/rapier-AbC123.js',
  ]);
  assert.equal(files[1].bytes, brotliCompressSync(script).length);
  assert.equal(files[1].decoded, Buffer.byteLength(script));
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
