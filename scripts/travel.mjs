#!/usr/bin/env node
/**
 * Photography missions and the travel journal. Start at Mercury's tripod using its
 * second action. The photo button, the user's shutter, thumbnail picker and both PNG
 * exports are exercised in one browser. A miss must leave a mission open. Reload and
 * make sure an explicit removal keeps the mission and the other worlds' shots.
 *
 * node scripts/travel.mjs --url http://localhost:5191/ [--out /tmp/travel]
 */
import { strict as assert } from 'node:assert';
import { mkdirSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values } = parseArgs({ options: { url: { type: 'string' }, out: { type: 'string' } } });
if (!values.url || new URL(values.url).port === '5173') {
  console.error('Pass a test server via --url on a port other than 5173.');
  process.exit(2);
}
const url = new URL(values.url);
for (const [key, value] of Object.entries({ autostart: 1, mute: 1, zone: 'dawnline', q: 'medium', motion: 'reduced' })) url.searchParams.set(key, value);
if (values.out) mkdirSync(values.out, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.setDefaultTimeout(9000);
  const ready = () => page.waitForFunction(() => {
    const z = window.__zemanister;
    return z?.ready && z.ctx.state.started && !z.ctx.state.cinematic && z.systems.album?.debug;
  }, null, { timeout: 45000 });
  const snap = async (name) => {
    if (values.out) await page.screenshot({ path: `${values.out}/${name}.png` });
  };
  const travel = async (port) => {
    assert.ok(await page.evaluate((port) => window.__zemanister.teleport(port), port));
    await page.waitForFunction(() => {
      const z = window.__zemanister;
      return z.systems[z.ctx.worlds.current.id + ':exhibit']?.debug && !z.state().loading && !z.ctx.state.cinematic;
    }, null, { timeout: 40000 });
  };
  const at = async (subject) => {
    await page.evaluate((subject) => {
      const z = window.__zemanister;
      const spot = z.systems[z.ctx.worlds.current.id + ':exhibit'].debug.spots.find((s) => s.sound === subject);
      const yaw = spot.heading + Math.PI;
      z.ctx.rover.teleport(spot.x + Math.sin(yaw) * 2.8, spot.z + Math.cos(yaw) * 2.8, yaw);
      z.drive({ brake: true });
      // Swing clear of the nearest board and keep the rover off the centre of the subject.
      const swing = subject === 'camera' ? -38 : subject === 'guitar' ? 29 : -36;
      z.cam(yaw * 180 / Math.PI + swing, 20, subject === 'guitar' ? 9.5 : 7.5);
    }, subject);
    await page.waitForFunction((subject) => window.__zemanister.ctx.interactions.focused?.inspectSound === subject, subject);
  };
  const close = async () => {
    await page.getByRole('button', { name: 'Close tools', exact: true }).click();
    await page.waitForFunction(() => !window.__zemanister.ctx.state.paused);
  };
  const keep = async (missionCount) => {
    await page.locator('.photo-keep').tap();
    await page.locator('.album-postcard').waitFor();
    assert.equal(await page.evaluate(() => window.__zemanister.systems.album.debug.completed.length), missionCount);
  };
  const file = async (selector, name) => {
    const pending = page.waitForEvent('download');
    await page.locator(selector).click();
    const result = await pending;
    assert.equal(result.suggestedFilename(), name);
    const png = readFileSync(await result.path());
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.ok(png.readUInt32BE(16) >= 768 && png.readUInt32BE(20) > 320);
    if (values.out) await result.saveAs(`${values.out}/${name}`);
  };
  await page.goto(url.href);
  await ready();
  await travel('dawnline');
  await at('camera');
  await page.locator('.card-secondary', { hasText: 'Photo missions' }).tap();
  await page.locator('.album-camera').click();
  await page.locator('.photo-mission.is-framed').waitFor();
  await page.waitForTimeout(320);
  await snap('viewfinder');
  await keep(1);
  await close();
  await travel('base');
  await page.keyboard.press('c');
  await page.locator('.photo-mission').waitFor();
  assert.equal(await page.locator('.photo-mission.is-framed').count(), 0);
  await keep(1);
  await close();
  await at('guitar');
  await page.keyboard.press('c');
  await page.locator('.photo-mission.is-framed').waitFor();
  await keep(2);
  await close();
  await travel('farpost');
  await at('lantern');
  await page.keyboard.press('c');
  await page.locator('.photo-mission.is-framed').waitFor();
  await keep(3);
  await snap('album');
  await file('.album-postcard', 'zemanister-pluto-postcard.png');
  await file('.album-download', 'zemanister-journal.png');
  assert.deepEqual(await page.evaluate(() => window.__zemanister.failures), []);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await ready();
  await page.keyboard.press('t');
  await page.locator('[data-tool="album"]').click();
  await page.locator('.album-postcard').waitFor();
  assert.equal(await page.locator('.album-done').count(), 3);
  assert.equal(await page.locator('.album-stop button').count(), 3);
  assert.ok(await page.locator('#tools .modal-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await snap('mobile');
  await page.getByRole('button', { name: 'Postcard from Mars' }).tap();
  await file('.album-postcard', 'zemanister-mars-postcard.png');
  await page.locator('.album-remove').tap();
  await page.locator('.album-remove').tap();
  assert.equal(await page.locator('.album-stop button').count(), 2);
  assert.equal(await page.locator('.album-done').count(), 3);
  assert.deepEqual(await page.evaluate(() => window.__zemanister.failures), []);
  assert.deepEqual(errors, []);
  console.log('[travel] All three missions, out-of-range miss, persistence, removal, mobile layout, postcard and journal downloads passed.');
} finally {
  await browser.close();
}
