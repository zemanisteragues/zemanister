/**
 * --url checks delivery of the production launcher, game and physics files.
 * Read the encoded bytes directly since fetch transparently inflates the response.
 * --dist measures local gzip sizes without making any requests.
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { brotliDecompressSync, gunzipSync, gzipSync } from 'node:zlib';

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
    const types = {
      html: ['text/html'], js: ['text/javascript', 'application/javascript'],
      css: ['text/css'], wasm: ['application/wasm'],
    };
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

  await walkGame(root, check);
  return files;
}

/** Follow Vite's hashed references relative to their importer, including subfolder deployments. */
async function walkGame(root, check) {
  const html = (await check(root, 'html')).toString();
  assert.match(html, /<canvas\b[^>]*\bid=["']scene["']/, 'Expected the game canvas');
  const js = html.match(/<script\b[^>]*\bsrc=["']((?:\.?\/)?assets\/index-[\w-]{6,}\.js)["']/)?.[1];
  const css = html.match(/<link\b[^>]*\bhref=["']((?:\.?\/)?assets\/index-[\w-]{6,}\.css)["']/)?.[1];
  assert.ok(js && css, 'Expected hashed production JS and CSS entry points');
  const entry = new URL(js, root);
  const launcher = (await check(entry, 'js')).toString();
  await check(new URL(css, root), 'css');
  // Earlier deployments keep the game in the entry script.
  const main = launcher.match(/import\(\s*["'`](\.\/main-[\w-]{6,}\.js)["'`]/)?.[1];
  const game = main ? new URL(main, entry) : entry;
  let source = launcher;
  if (main) {
    const styles = launcher.match(/["'`](\.\/main-[\w-]{6,}\.css)["'`]/)?.[1];
    assert.ok(styles, 'Expected a hashed game stylesheet in the launcher');
    source = (await check(game, 'js')).toString();
    await check(new URL(styles, entry), 'css');
  }
  // New launchers request the engine alongside main. Older builds started it inside main.
  const rapier = /import\(\s*["'`](\.\/rapier-[\w-]{6,}\.js)["'`]/;
  const parallel = launcher.match(rapier)?.[1];
  const physics = parallel ?? source.match(rapier)?.[1];
  assert.ok(physics, 'Expected a hashed Rapier import');
  const wrapper = new URL(physics, parallel ? entry : game);
  const code = (await check(wrapper, 'js')).toString();
  const wasm = code.match(/["'`]((?:\.\/)?rapier_wasm3d_bg-[\w-]{6,}\.wasm)["'`]/)?.[1];
  if (main && parallel) assert.ok(wasm, 'Expected a hashed Rapier WebAssembly file');
  if (wasm) {
    const bytes = await check(new URL(wasm, wrapper), 'wasm');
    assert.ok(WebAssembly.validate(bytes), 'Invalid physics WebAssembly');
  }
}

/** Keep the physics binary inside the core game budget and the written route independent. */
export async function checkBuild(directory, read = readFile) {
  const files = [];
  async function measure(url) {
    const name = url.pathname.slice(1);
    const data = await read(join(directory, name));
    assert.ok(data.length, `${name} was empty`);
    files.push({ name, gzip: gzipSync(data).length, decoded: data.length });
    return data;
  }
  const root = new URL('https://build.invalid/index.html');
  await walkGame(root, measure);
  const sum = (files) => files.reduce((total, file) => total + file.gzip, 0);
  const launcher = sum(files.filter(({ name }) => /^(assets\/)?index[-.]/.test(name)));
  const game = sum(files);
  await measure(new URL('portfolio/index.html', root));
  const portfolio = files.at(-1).gzip;
  assert.ok(launcher <= 64_000, `HTML and launcher exceed 64 kB gzip (${launcher} bytes)`);
  assert.ok(game <= 2_300_000, `Core game files exceed 2.3 MB gzip (${game} bytes)`);
  assert.ok(portfolio <= 32_000, `Written portfolio exceeds 32 kB gzip (${portfolio} bytes)`);
  return { files, launcher, game, portfolio };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    url: { type: 'string' }, dist: { type: 'string' }, 'allow-fallback': { type: 'boolean' },
  } });
  assert.ok(!!values.url !== !!values.dist, 'Pass either --url https://example.com/ or --dist dist');
  if (values.dist) {
    const { files, launcher, game, portfolio } = await checkBuild(values.dist);
    console.table(files);
    console.log('Local gzip bytes excluding fonts and other chunks', { launcher, gameIncludingLauncher: game, portfolio });
  } else {
    const files = await checkDelivery(values.url, { allowFallback: values['allow-fallback'] });
    console.table(files);
    console.log(`Verified ${files.length} core files. Encoded body bytes (excluding fonts and other chunks) ${files.reduce((sum, f) => sum + f.bytes, 0)}`);
  }
}
