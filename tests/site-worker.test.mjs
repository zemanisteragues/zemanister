/** Exercise the actual Pages worker with local Fetch objects and in-memory bindings. */
import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../public/_worker.js';

const origin = 'https://vimanyusharma.com';
const endpoint = origin + '/api/vitals';

test('canonical host redirects preserve deep paths and campaign parameters', async () => {
  const path = '/projects/hive/?utm_source=demo&view=page';
  for (const base of ['http://vimanyusharma.com', 'https://www.vimanyusharma.com', 'http://www.vimanyusharma.com']) {
    const response = await worker.fetch(new Request(base + path), {});
    assert.equal(response.status, 308);
    assert.equal(response.headers.get('location'), origin + path);
  }
});

test('legacy game and portfolio links redirect on the current deployment', async () => {
  const preview = 'https://preview.example.test';
  for (const [from, to] of [['/play', '/'], ['/play/', '/'], ['/portfolio.html', '/portfolio/']]) {
    const response = await worker.fetch(new Request(preview + from + '?for=recruiter'), {});
    assert.equal(response.status, 301);
    assert.equal(response.headers.get('location'), preview + to + '?for=recruiter');
  }
});

test('hashed scripts, WebAssembly, styles and fonts have immutable caching', async () => {
  for (const file of ['main-Ab_cd123.js', 'rapier_wasm3d_bg-C6GCbKVJ.wasm', 'index-aZ12_3.css', 'space-grotesk-latin-wght-normal-BhU9QXUp.woff2']) {
    const request = new Request(origin + '/assets/' + file);
    const asset = new Response('asset', { headers: { ETag: '"version"', 'Cache-Control': 'no-cache' } });
    const response = await worker.fetch(request, { ASSETS: { fetch(req) {
      assert.equal(req, request);
      return asset;
    } } });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'asset');
    assert.equal(response.headers.get('etag'), '"version"');
    if (file.endsWith('.wasm')) assert.equal(response.headers.get('content-type'), 'application/wasm');
    assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.equal(asset.headers.get('cache-control'), 'no-cache');
  }
});

test('the résumé PDF is downloadable while the HTML page is the search destination', async () => {
  const env = { ASSETS: { fetch: () => new Response('file', { headers: { 'Cache-Control': 'no-cache' } }) } };
  const pdf = await worker.fetch(new Request(origin + '/Vimanyu-Sharma-Resume.pdf'), env);
  assert.equal(pdf.headers.get('X-Robots-Tag'), 'noindex');
  assert.equal(pdf.headers.get('Cache-Control'), 'no-cache');
  assert.equal(await pdf.text(), 'file');
  const html = await worker.fetch(new Request(origin + '/resume/'), env);
  assert.equal(html.headers.get('X-Robots-Tag'), null);
});

test('HTML, unversioned files and missing assets retain the static host response', async () => {
  for (const [path, status] of [
    ['/', 200], ['/portfolio/', 200], ['/projects/zippo/', 200], ['/robots.txt', 200],
    ['/assets/app.js', 200], ['/assets/main-XYZ123.js', 404], ['/missing/', 404],
  ]) {
    const asset = new Response('page', { status, headers: { 'Cache-Control': 'no-cache' } });
    const response = await worker.fetch(new Request(origin + path), { ASSETS: { fetch: () => asset } });
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-cache');
    assert.equal(await response.text(), 'page');
  }
});

function report(value, headers = {}) {
  const body = typeof value === 'string' ? value : JSON.stringify(value);
  return new Request(endpoint, {
    method: 'POST', body,
    headers: {
      Origin: origin, 'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': String(Buffer.byteLength(body)), ...headers,
    },
  });
}

test('sampled field measurements and interactions write only the allowed dimensions and value', async () => {
  const points = [];
  const env = { VITALS: { writeDataPoint: point => points.push(point) } };
  for (const [name, section, value] of [
    ['LCP', 'projects', 1250.1], ['INP', 'world', 144], ['CLS', 'portfolio', 0],
    ['error', 'world', 1], ['rejection', 'world', 1], ['visit', 'about', 1],
    ['resume', 'resume', 1], ['contact', 'experience', 1], ['project', 'portfolio', 1],
  ]) {
    const request = report({ name, section, value, message: 'discarded', url: '/unused/path' });
    const response = await worker.fetch(request, env);
    assert.equal(response.status, 204);
    assert.deepEqual(points.splice(0), [{ indexes: [section], blobs: [name, section], doubles: [value] }]);
  }
});

test('sampled game reports use a fixed numeric order and omit unrelated data', async () => {
  const points = [];
  const request = report({ readyMs: 850, samples: 300, fps: 58.9, low1: 39, p95Ms: 21.2, tier: 'high', extra: 42 });
  const response = await worker.fetch(request, { VITALS: { writeDataPoint: point => points.push(point) } });
  assert.equal(response.status, 204);
  assert.deepEqual(points, [{ indexes: ['world'], blobs: ['game', 'world'], doubles: [850, 300, 58.9, 39, 21.2] }]);
});

test('invalid reports never write analytics or fall through to static hosting', async () => {
  const sample = { name: 'visit', section: 'about', value: 1 };
  const env = { VITALS: { writeDataPoint: () => assert.fail('Unexpected write') } };
  for (const [request, status] of [
    [new Request(endpoint), 405],
    [report(sample, { Origin: 'https://elsewhere.example.test' }), 403],
    [report(sample, { 'Content-Type': 'text/plain' }), 415],
    [report(''), 413], [report('x'.repeat(513)), 413],
    [report('{'), 400], [report(null), 400],
    [report({ ...sample, section: 'other' }), 400], [report({ ...sample, name: 'other' }), 400],
    [report({ ...sample, value: -1 }), 400], [report({ ...sample, value: 3_600_001 }), 400],
    [report({ ...sample, value: '1' }), 400], [report({ readyMs: 500, samples: 0 }), 400],
  ]) {
    const response = await worker.fetch(request, env);
    assert.equal(response.status, status);
  }
  assert.equal((await worker.fetch(report(sample), {})).status, 503);
});
