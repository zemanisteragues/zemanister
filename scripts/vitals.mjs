/**
 * Cold mobile visits in a single Chrome process. Run after npm run build, with
 * other test servers stopped. Event Timing measures only the scripted inputs.
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { brotliCompressSync, constants } from 'node:zlib';
import { chromium } from 'playwright-core';

const { values: { dist, runs } } = parseArgs({ options: {
  dist: { type: 'string', default: 'dist' },
  runs: { type: 'string', default: '3' },
} });
assert.ok(Number.isInteger(+runs) && +runs > 0, 'Use --runs with a positive integer');

// Compress before the browser starts, so a cold visit pays only for transfer and decoding.
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png' };
const files = new Map();
for (const file of readdirSync(dist, { recursive: true })) {
  const mime = types[extname(file)];
  if (!mime) continue;
  const source = readFileSync(join(dist, file));
  const compress = mime.startsWith('text/');
  const data = compress ? brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : source;
  files.set('/' + file.split(sep).join('/'), { data, mime, encoding: compress ? 'br' : 'identity' });
}
assert.ok(files.has('/index.html'), 'Run npm run build first');
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const item = files.get(path.endsWith('/') ? path + 'index.html' : path);
  if (!item) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': item.mime, 'Content-Encoding': item.encoding, 'Cache-Control': 'no-store' });
  res.end(item.data);
});

async function measure(browser, url) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 },
    hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  try {
    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions', {
      offline: false, downloadThroughput: 500000, uploadThroughput: 250000, latency: 80,
    });
    await session.send('Emulation.setCPUThrottlingRate', { rate: 3 });
    await page.addInitScript(() => {
      const timing = window.measurements = { lcpMs: 0, startTapMs: 0, slowestInputMs: 0 };
      new PerformanceObserver(list => {
        timing.lcpMs = Math.round(list.getEntries().at(-1).startTime);
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver(list => {
        for (const e of list.getEntries()) {
          if (!e.interactionId) continue;
          if (e.target?.closest?.('#boot-start')) timing.startTapMs = Math.max(timing.startTapMs, e.duration);
          timing.slowestInputMs = Math.max(timing.slowestInputMs, e.duration);
        }
      }).observe({ type: 'event', buffered: true, durationThreshold: 16 });
    });
    await page.goto(url, { waitUntil: 'commit' });
    const start = page.locator('#boot-start');
    await start.waitFor({ timeout: 90000 });
    const readyMs = await page.evaluate(() => Math.round(performance.now()));
    await page.waitForTimeout(700);
    await start.tap();
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    await page.locator('#open-tools').tap();
    await page.waitForTimeout(200);
    await page.locator('#tools [data-tool=route]').tap();
    await page.waitForTimeout(480);
    const result = await page.evaluate(() => window.measurements);
    assert.ok(result.lcpMs > 0, 'Chrome reported no largest contentful paint');
    return { ...result, readyMs };
  } finally {
    await page.close();
  }
}

let browser;
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: [process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=swiftshader',
      '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] });
  const rows = [];
  for (let i = 0; i < +runs; i++) rows.push(await measure(browser, 'http://127.0.0.1:' + server.address().port + '/'));
  const middle = (rows.length - 1) / 2;
  const median = Object.fromEntries(Object.keys(rows[0]).map(key => {
    const values = rows.map(r => r[key]).sort((a, b) => a - b);
    return [key, (values[Math.floor(middle)] + values[Math.ceil(middle)]) / 2];
  }));
  console.table({ ...rows, median });
  console.log('Local lab measurements. Zero indicates no matching input of at least 16 ms. Use field reports for INP.');
} finally {
  await browser?.close();
  server.close();
}
