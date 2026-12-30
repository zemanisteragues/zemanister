/** Shared Playwright setup. Each scenario gets an empty cache and isolated storage. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const origin = process.env.TEST_ORIGIN;
assert.match(origin ?? '', /^http:\/\/127\.0\.0\.1:\d+$/, 'Use npm run test:smoke or npm run test:bdd');
assert.notEqual(new URL(origin).port, '5173');

export function launchBrowser() {
  return chromium.launch({
    channel: process.env.TEST_BUNDLED === '1' ? undefined : 'chrome',
    headless: true,
    args: [process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=swiftshader',
      '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'],
  });
}

export async function visit(browser, { mobile = false, scripts = true } = {}) {
  const context = await browser.newContext({
    baseURL: origin, javaScriptEnabled: scripts, reducedMotion: 'reduce',
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    isMobile: mobile, hasTouch: mobile,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('crash', () => errors.push('Browser tab crashed'));
  const requests = [];
  context.on('request', req => requests.push(new URL(req.url()).pathname));

  async function checkErrors() {
    if (scripts && !page.isClosed()) {
      errors.push(...await page.evaluate(() => window.__zemanister?.failures ?? []));
    }
    assert.deepEqual(errors, [], 'Unexpected page errors or game system failures');
  }

  return {
    page, requests, checkErrors,
    async close() {
      try {
        await checkErrors();
      } finally {
        await context.close();
      }
    },
  };
}

export async function startDriving(page, path = '/?q=low&mute=1') {
  await page.goto(path, { waitUntil: 'commit' });
  const start = page.locator('#boot-start');
  await start.waitFor({ timeout: 90_000 });
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await start.tap();
  else await start.click();
  await page.waitForFunction(() => window.__zemanister.ctx.state.started);
  await page.locator('#boot').waitFor({ state: 'detached' });
}
