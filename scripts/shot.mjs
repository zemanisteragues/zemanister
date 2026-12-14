#!/usr/bin/env node
/**
 * Headless-Chrome harness: load the running dev server, optionally drive the rover,
 * take screenshots and report console errors.
 *
 *   node scripts/shot.mjs --url "http://localhost:5173/?autostart=1&mute=1&q=high" --out /abs/path/shot.png
 *
 * Options
 *   --url <url>        Page to open. Useful query params: autostart=1, mute=1, q=low|medium|high,
 *                      zone=<id>, cam=<yawDeg>,<pitchDeg>,<distance>, debug=1, physdebug=1, motion=reduced,
 *                      gallery=1 (lay out the prop kit), view=page, nofx=1 (no post chain), aa=msaa|fxaa
 *   --out <png>        Screenshot taken after all actions.
 *   --size <WxH>       Viewport, default 1280x720.
 *   --mobile           Emulate a touch phone (390x844 unless --size is given).
 *   --wait <ms>        Settle time after the world reports ready, default 1200.
 *   --timeout <ms>     How long to wait for ready, default 60000.
 *   --no-ready         Do not wait for window.__zemanister.ready (e.g. to capture the loading screen).
 *   --actions <json>   Array of steps, run in order:
 *       {"wait": 500}
 *       {"keys": ["KeyW","KeyA"], "ms": 1500}      hold keys for a duration
 *       {"press": "Enter"}                         tap a key
 *       {"eval": "window.__zemanister.teleport('projects')"}   run JS; a returned value is printed
 *       {"state": true}                            print window.__zemanister.state()
 *       {"shot": "/abs/path/step.png"}             screenshot now
 *       {"click": "#selector"} | {"click": [x, y]}
 *       {"drag": [x1, y1, x2, y2], "ms": 400}      pointer drag (mouse, or touch with --mobile)
 *       {"wheel": 300}                             mouse wheel deltaY
 *
 * Exit code 1 if the page threw an uncaught error.
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';

const argv = process.argv.slice(2);
const has = (name) => argv.includes(`--${name}`);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const mobile = has('mobile');
const url = arg('url', 'http://localhost:5173/?autostart=1&mute=1&q=high');
const out = arg('out', null);
const [width, height] = arg('size', mobile ? '390x844' : '1280x720').split('x').map(Number);
const wait = Number(arg('wait', '1200'));
const timeout = Number(arg('timeout', '60000'));
const actions = JSON.parse(arg('actions', '[]'));

const ensureDir = (file) => mkdirSync(dirname(file), { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--use-angle=metal',
    '--ignore-gpu-blocklist',
    '--enable-gpu',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
});

const messages = [];
let pageErrors = 0;
let exitCode = 0;

try {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: mobile ? 2 : 1,
    hasTouch: mobile,
    isMobile: mobile,
  });
  const page = await context.newPage();
  page.on('console', (message) => {
    const type = message.type();
    if (type === 'error' || type === 'warning') messages.push(`[console.${type}] ${message.text()}`);
  });
  page.on('pageerror', (error) => {
    pageErrors++;
    messages.push(`[pageerror] ${error.stack || error.message}`);
  });
  page.on('requestfailed', (request) => {
    messages.push(`[requestfailed] ${request.url()} — ${request.failure()?.errorText ?? 'unknown'}`);
  });

  await page.goto(url, { waitUntil: 'load', timeout });
  if (!has('no-ready')) {
    await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  }
  await page.waitForTimeout(wait);

  for (const step of actions) {
    if (step.wait !== undefined) {
      await page.waitForTimeout(step.wait);
    } else if (step.keys) {
      for (const key of step.keys) await page.keyboard.down(key);
      await page.waitForTimeout(step.ms ?? 500);
      for (const key of step.keys) await page.keyboard.up(key);
    } else if (step.press) {
      await page.keyboard.press(step.press);
    } else if (step.eval) {
      const value = await page.evaluate(step.eval);
      if (value !== undefined) console.log('[eval]', JSON.stringify(value));
    } else if (step.state) {
      console.log('[state]', JSON.stringify(await page.evaluate(() => window.__zemanister.state())));
    } else if (step.shot) {
      ensureDir(step.shot);
      await page.screenshot({ path: step.shot });
      console.log('[shot]', step.shot);
    } else if (step.click) {
      if (Array.isArray(step.click)) {
        if (mobile) await page.touchscreen.tap(step.click[0], step.click[1]);
        else await page.mouse.click(step.click[0], step.click[1]);
      } else {
        await page.click(step.click);
      }
    } else if (step.drag) {
      const [x1, y1, x2, y2] = step.drag;
      const ms = step.ms ?? 400;
      const steps = Math.max(2, Math.round(ms / 16));
      if (mobile) {
        const client = await context.newCDPSession(page);
        const point = (x, y) => [{ x, y, id: 1 }];
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(x1, y1) });
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          await client.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: point(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t),
          });
          await page.waitForTimeout(16);
        }
        if (!step.hold) await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await page.mouse.move(x1, y1);
        await page.mouse.down();
        await page.mouse.move(x2, y2, { steps });
        await page.mouse.up();
      }
    } else if (step.wheel !== undefined) {
      await page.mouse.wheel(0, step.wheel);
    } else {
      console.log('[warn] unknown action', JSON.stringify(step));
    }
  }

  if (out) {
    ensureDir(out);
    await page.screenshot({ path: out });
    console.log('[shot]', out);
  }

  const summary = await page
    .evaluate(() => (window.__zemanister ? window.__zemanister.state() : null))
    .catch(() => null);
  if (summary) console.log('[final state]', JSON.stringify(summary));
} catch (error) {
  exitCode = 1;
  console.log('[harness error]', error.message);
} finally {
  await browser.close();
}

if (messages.length) {
  console.log(`--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 60)) console.log(message);
} else {
  console.log('--- no console errors or warnings ---');
}
process.exit(exitCode || (pageErrors > 0 ? 1 : 0));
