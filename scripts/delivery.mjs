/**
 * Four same-origin GETs against an explicit deployment. Read the encoded bytes
 * directly since fetch transparently inflates the response. No redirects,
 * cache busting, retries or loading of the other worlds.
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

const maxBytes = 16 * 1024 * 1024;

async function download(url, allowFallback) {
  const get = url.protocol === 'https:' ? httpsGet : httpGet;
  const request = get(url, {
    headers: { 'Accept-Encoding': allowFallback ? 'br, gzip' : 'br' },
    signal: AbortSignal.timeout(20_000),
  });
  const [response] = await once(request, 'response');
  request.on('error', err => response.destroy(err));
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response) {
    bytes += chunk.length;
    assert.ok(bytes <= maxBytes, `${url.pathname} exceeds 16 MiB`);
    chunks.push(chunk);
  }
  assert.equal(response.statusCode, 200, `${url.pathname} returned HTTP ${response.statusCode}. Supply the final URL.`);
  return { headers: response.headers, body: Buffer.concat(chunks) };
}

export async function checkDelivery(address, { allowFallback = false, read = download } = {}) {
  assert.ok(address, 'Usage: node scripts/delivery.mjs --url https://example.com/ [--allow-fallback]');
  const root = new URL(address);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(root.hostname);
  assert.ok(root.protocol === 'https:' || (local && root.protocol === 'http:'), 'Use HTTPS or local HTTP');
  assert.ok(!root.username && !root.password && root.port !== '5173', 'Use a public URL or an isolated preview outside port 5173');
  const files = [];

  async function check(url, type) {
    const name = url.pathname;
    assert.equal(url.origin, root.origin);
    const { headers, body } = await read(url, allowFallback);
    const mime = headers['content-type']?.split(';')[0].trim().toLowerCase();
    const encoding = headers['content-encoding']?.toLowerCase() ?? 'identity';
    const cache = (headers['cache-control'] ?? '').toLowerCase().split(',').map(s => s.trim());
    const types = { html: ['text/html'], js: ['text/javascript', 'application/javascript'], css: ['text/css'] };
    assert.ok(types[type].includes(mime), `${name} has unexpected Content-Type ${mime}`);
    if (type === 'html') {
      assert.ok(!cache.includes('immutable'), 'HTML must never be immutable');
      assert.ok(cache.includes('no-cache') || cache.includes('no-store') ||
        (cache.includes('max-age=0') && cache.includes('must-revalidate')), 'HTML must be refreshed on each visit');
    } else {
      assert.ok(cache.includes('immutable') && cache.includes('max-age=31536000') &&
        !cache.some(s => ['no-store', 'private', 'no-cache'].includes(s)), `${name} needs one year of public immutable caching`);
      if (!allowFallback) assert.equal(encoding, 'br', `${name} expected Brotli, received ${encoding}`);
    }
    assert.ok(['br', 'gzip', 'identity'].includes(encoding), `${name} has unsupported Content-Encoding ${encoding}`);
    const options = { maxOutputLength: maxBytes };
    const decoded = encoding === 'br' ? brotliDecompressSync(body, options)
      : encoding === 'gzip' ? gunzipSync(body, options) : body;
    assert.ok(decoded.length, `${name} was empty`);
    files.push({ name, encoding, bytes: body.length, decoded: decoded.length });
    return decoded;
  }

  const html = (await check(root, 'html')).toString();
  assert.match(html, /<canvas\b[^>]*\bid=["']scene["']/, 'Expected the game canvas');
  const js = html.match(/<script\b[^>]*\bsrc=["']((?:\.?\/)?assets\/index-[\w-]{6,}\.js)["']/)?.[1];
  const css = html.match(/<link\b[^>]*\bhref=["']((?:\.?\/)?assets\/index-[\w-]{6,}\.css)["']/)?.[1];
  assert.ok(js && css, 'Expected hashed production JS and CSS entry points');
  const entry = new URL(js, root);
  const source = (await check(entry, 'js')).toString();
  const physics = source.match(/import\(\s*["'`](\.\/rapier-[\w-]{6,}\.js)["'`]/)?.[1];
  assert.ok(physics, 'Expected the hashed Rapier import in the entry script');
  await check(new URL(css, root), 'css');
  await check(new URL(physics, entry), 'js');
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { url: { type: 'string' }, 'allow-fallback': { type: 'boolean' } } });
  const files = await checkDelivery(values.url, { allowFallback: values['allow-fallback'] });
  console.table(files);
  console.log(`Verified the four core files. Encoded body bytes (excluding fonts and other chunks) ${files.reduce((sum, f) => sum + f.bytes, 0)}`);
}
