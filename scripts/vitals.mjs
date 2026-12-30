/**
 * Cold visits in a single Chrome process. Run after npm run build, with
 * other test servers stopped. Event Timing measures only the scripted inputs.
 * --drive activates Start as soon as it appears, holds W and checks actual movement.
 * --warm also repeats the visit using the same browser cache.
 * --desktop uses a 40 Mbps connection and native CPU speed instead of the mobile profile.
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { brotliCompressSync, constants } from 'node:zlib';
import { chromium } from 'playwright-core';

const { values: { dist, runs, drive, warm, desktop } } = parseArgs({ options: {
  dist: { type: 'string', default: 'dist' },
  runs: { type: 'string', default: '3' },
  drive: { type: 'boolean' }, warm: { type: 'boolean' }, desktop: { type: 'boolean' },
} });
assert.ok(Number.isInteger(+runs) && +runs > 0, 'Use --runs with a positive integer');

// Compress before the browser starts, so a cold visit pays only for transfer and decoding.
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png',
  '.wasm': 'application/wasm' };
const files = new Map();
for (const file of readdirSync(dist, { recursive: true })) {
  const mime = types[extname(file)];
  if (!mime) continue;
  const source = readFileSync(join(dist, file));
  const compress = mime.startsWith('text/') || mime === 'application/wasm';
  const data = compress ? brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : source;
  files.set('/' + file.split(sep).join('/'), { data, mime, encoding: compress ? 'br' : 'identity' });
}
assert.ok(files.has('/index.html'), 'Run npm run build first');
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const item = files.get(path.endsWith('/') ? path + 'index.html' : path);
  if (!item) return res.writeHead(404).end();
  const cache = path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store';
  res.writeHead(200, { 'Content-Type': item.mime, 'Content-Encoding': item.encoding, 'Cache-Control': cache });
  res.end(item.data);
});

async function measure(context, url) {
  const page = await context.newPage();
  try {
    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions', {
      offline: false, downloadThroughput: desktop ? 5_000_000 : 500_000,
      uploadThroughput: desktop ? 1_250_000 : 250_000, latency: desktop ? 20 : 80,
    });
    await session.send('Emulation.setCPUThrottlingRate', { rate: desktop ? 1 : 3 });
    await page.addInitScript(() => {
      const timing = window.measurements = { lcpMs: 0, readyMs: 0, startTapMs: 0, slowestInputMs: 0 };
      // Locator polling can add almost half a second. Timestamp the actual reveal.
      const watch = new MutationObserver(() => {
        const button = document.getElementById('boot-start');
        if (button && !button.hidden && window.__zemanister?.ready) {
          timing.readyMs = Math.round(performance.now());
          watch.disconnect();
        }
      });
      watch.observe(document, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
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
    await page.waitForFunction(() => window.measurements.readyMs, null, { timeout: 90000 });
    if (drive) {
      // A locator tap waits for the whole entrance animation. A visitor can tap
      // sooner. Hit-test the visible button before sending the input.
      const point = await page.waitForFunction(() => {
        const button = document.getElementById('boot-start');
        if (!button || Number(getComputedStyle(button).opacity) < 0.5) return;
        const rect = button.getBoundingClientRect();
        const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
        if (button.contains(document.elementFromPoint(x, y))) return { x, y };
      });
      const { x, y } = await point.jsonValue();
      if (desktop) await page.mouse.click(x, y);
      else await page.touchscreen.tap(x, y);
      const origin = await page.evaluate(() => {
        window.measurements.throttleAtMs = Math.round(performance.now());
        const { x, z } = window.__zemanister.ctx.rover.position;
        return { x, z };
      });
      await page.keyboard.down('w');
      await page.waitForFunction(({ x, z }) => {
        const { rover, input, state } = window.__zemanister.ctx;
        if (!state.started || input.state.throttle <= 0 ||
          Math.hypot(rover.position.x - x, rover.position.z - z) < 0.1) return false;
        window.measurements.driveMs = Math.round(performance.now());
        return true;
      }, origin, { timeout: 5000 });
      await page.keyboard.up('w');
    } else {
      await page.waitForTimeout(700);
      if (desktop) await start.click();
      else await start.tap();
    }
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    const activate = locator => desktop ? locator.click() : locator.tap();
    await activate(page.locator('#open-tools'));
    await page.waitForTimeout(200);
    await activate(page.locator('#tools [data-tool=route]'));
    await page.waitForTimeout(480);
    const { result, errors, binaries } = await page.evaluate(() => ({
      result: window.measurements, errors: window.__zemanister.failures,
      binaries: performance.getEntriesByType('resource').filter(r => r.name.endsWith('.wasm')).length,
    }));
    assert.deepEqual(errors, [], 'A game system failed during startup');
    assert.ok(binaries <= 1, 'Physics binary fetched more than once');
    assert.ok(result.lcpMs > 0, 'Chrome reported no largest contentful paint');
    return result;
  } finally {
    await page.close();
  }
}

function report(label, rows) {
  const middle = (rows.length - 1) / 2;
  const median = Object.fromEntries(Object.keys(rows[0]).map(key => {
    const values = rows.map(r => r[key]).sort((a, b) => a - b);
    return [key, (values[Math.floor(middle)] + values[Math.ceil(middle)]) / 2];
  }));
  console.log(label);
  console.table({ ...rows, median });
}

let browser;
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: [process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=swiftshader',
      '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'] });
  const cold = [], repeat = [];
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  for (let i = 0; i < +runs; i++) {
    const context = await browser.newContext(desktop ? { viewport: { width: 1440, height: 900 } } : { viewport: { width: 390, height: 844 },
      hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    try {
      cold.push(await measure(context, url));
      if (warm) repeat.push(await measure(context, url));
    } finally {
      await context.close();
    }
  }
  console.log(desktop ? 'Desktop, 40 Mbps, 20 ms latency, native CPU' : 'Mobile, 4 Mbps, 80 ms latency, 3x CPU slowdown');
  report('Cold visits', cold);
  if (warm) report('Repeat visits', repeat);
  console.log('Local lab measurements. Zero indicates no matching input of at least 16 ms. Use field reports for INP.');
} finally {
  await browser?.close();
  server.close();
}
