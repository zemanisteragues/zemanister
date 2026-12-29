/** Check temporary map access and normal progression on the same browser profile. */
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const { values } = parseArgs({ options: { url: { type: 'string' }, out: { type: 'string' } } });
assert.ok(values.url && new URL(values.url).port !== '5173', 'Use --url with an isolated test server');
const url = new URL(values.url);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
if (values.out) mkdirSync(values.out, { recursive: true });
for (const [key, value] of Object.entries({ autostart: 1, mute: 1, unlock: 'all', motion: 'reduced' })) {
  url.searchParams.set(key, String(value));
}
const browser = await chromium.launch({
  channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || /GL_INVALID|Shader Error|post-processing/i.test(m.text())) errors.push(m.text());
  });
  const load = async () => {
    await page.goto(url.href);
    await page.waitForFunction(() => window.__zemanister?.ready && window.__zemanister.ctx.state.started &&
      window.__zemanister.state().rover.grounded, null, { timeout: 90000 });
  };
  const shot = async name => {
    if (values.out) await page.screenshot({ path: join(values.out, name + '.png'), scale: 'css' });
  };
  const progress = () => page.evaluate(() => [
    localStorage.getItem('zemanister.progress.v1'), localStorage.getItem('zemanister.passport.v1'),
  ]);
  const worlds = page.locator('.map-worlds .wp-bead');
  const open = async () => {
    await page.keyboard.press('m');
    await page.getByRole('button', { name: 'All worlds' }).click();
    await worlds.first().waitFor();
    return worlds.evaluateAll(list => Object.fromEntries(list.map(item => [item.dataset.world, item.dataset.state])));
  };
  await load();
  await shot('landing');
  const initial = await progress();
  const preview = await open();
  assert.equal(Object.keys(preview).length, 13);
  assert.ok(Object.values(preview).every(s => s === 'new' || s === 'here' || s === 'visited'));
  assert.equal(preview.mars, 'new');
  assert.deepEqual(await progress(), initial);
  await page.locator('.map-worlds [data-world="mars"]').click();
  const go = page.getByRole('button', { name: 'Go to Mars', exact: true });
  await go.waitFor();
  await shot('worlds');
  await go.click();
  await page.waitForFunction(() => {
    const s = window.__zemanister.state();
    return s.world === 'mars' && !s.loading && !s.travelling && !s.paused && !window.__zemanister.ctx.state.transit;
  }, null, { timeout: 90000 });
  await shot('mars');
  assert.deepEqual(await page.evaluate(() => window.__zemanister.failures), []);
  url.searchParams.set('unlock', '0');
  await load();
  await page.setViewportSize({ width: 390, height: 844 });
  const normal = await open();
  assert.equal(normal.mars, 'visited');
  assert.equal(normal.venus, 'locked');
  await shot('progress');
  assert.deepEqual(errors, []);
  console.log('All 13 worlds available. No progress granted on preview. Mars visited by map. Normal locks restored.');
} finally {
  await browser.close();
}
