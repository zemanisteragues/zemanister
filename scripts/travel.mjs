#!/usr/bin/env node
/**
 * Photography missions and the travel journal. Start at Mercury's tripod using its
 * second action. The photo button, the user's shutter, thumbnail picker and both PNG
 * exports are exercised in one browser. Misses near and far leave a mission open.
 * Refuse one replacement write, retry it, then reload alongside damaged entries.
 * Removing a photo must keep the mission and the other worlds' shots.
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
const store = 'zemanister.album.v1';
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
  const at = async (subject, overhead = false) => {
    const distance = overhead ? 3 : subject === 'guitar' ? 9.5 : 7.5;
    await page.evaluate(({ subject, overhead, distance }) => {
      const z = window.__zemanister;
      const spot = z.systems[z.ctx.worlds.current.id + ':exhibit'].debug.spots.find((s) => s.sound === subject);
      const yaw = spot.heading + Math.PI;
      z.ctx.rover.teleport(spot.x + Math.sin(yaw) * 2.8, spot.z + Math.cos(yaw) * 2.8, yaw);
      z.drive({ brake: true });
      // Swing clear of the nearest board and keep the rover off the centre of the subject.
      const swing = subject === 'camera' ? -38 : subject === 'guitar' ? 29 : -36;
      z.cam(yaw * 180 / Math.PI + (overhead ? 0 : swing), overhead ? 80 : 20, distance);
    }, { subject, overhead, distance });
    // On a retake the subject can still have focus before the new camera angle is drawn.
    await page.waitForFunction(({ subject, distance }) => {
      const { camera, rover, interactions } = window.__zemanister.ctx;
      return interactions.focused?.inspectSound === subject && Math.abs(camera.position.distanceTo(rover.position) - distance) < 0.05;
    }, { subject, distance });
  };
  const close = async () => {
    await page.getByRole('button', { name: 'Close tools', exact: true }).click();
    await page.waitForFunction(() => !window.__zemanister.ctx.state.paused);
  };
  const reopen = async () => {
    await page.keyboard.press('t');
    await page.locator('[data-tool="album"]').click();
    await page.locator('.album-postcard').waitFor();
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
  const marsShot = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).src, store + '.mars');
  const thumbnail = () => page.getByRole('button', { name: 'Postcard from Mars' }).locator('img').getAttribute('src');
  const original = await marsShot();
  assert.ok(original === await thumbnail());
  await close();

  // Stand by the guitar but point down at the roof. Only the Mars photo write fails.
  await at('guitar', true);
  await page.keyboard.press('c');
  await page.locator('.photo-mission', { hasText: 'Frame the guitar' }).waitFor();
  assert.equal(await page.locator('.photo-keep').textContent(), 'Replace album photo');
  await page.evaluate((key) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (this !== localStorage || name !== key) return write.call(this, name, value);
      Storage.prototype.setItem = write;
      throw new DOMException('Album quota reached', 'QuotaExceededError');
    };
  }, store + '.mars');
  await keep(1);
  assert.ok(await page.evaluate(() => window.__zemanister.systems.album.debug.temporary));
  await page.locator('.album-note', { hasText: 'only last for this visit' }).waitFor();
  const temporary = await thumbnail();
  assert.ok(temporary.startsWith('data:image/jpeg;') && temporary !== original);
  assert.ok(await marsShot() === original, 'A failed replacement must leave the saved photo intact');
  await close();
  await reopen();
  assert.ok(await thumbnail() === temporary, 'The new shot must remain available for this visit');
  await close();

  await at('guitar');
  await page.keyboard.press('c');
  await page.locator('.photo-mission.is-framed').waitFor();
  await keep(2);
  const replacement = await marsShot();
  assert.ok(replacement !== original && replacement !== temporary && replacement === await thumbnail());
  assert.equal(await page.locator('.album-stop button').count(), 2);
  assert.equal(await page.evaluate(() => window.__zemanister.systems.album.debug.temporary), false);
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

  // A malformed entry, an impossible date and a zone on another world are all ignored.
  await page.evaluate((store) => {
    const shot = JSON.parse(localStorage.getItem(store + '.mars'));
    localStorage.setItem(store + '.venus', '{');
    localStorage.setItem(store + '.earth', JSON.stringify({ ...shot, zone: null, taken: 1e30 }));
    localStorage.setItem(store + '.saturn', JSON.stringify({ ...shot, zone: 'base' }));
  }, store);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await ready();
  await reopen();
  assert.equal(await page.locator('.album-done').count(), 3);
  assert.equal(await page.locator('.album-stop button').count(), 3);
  assert.deepEqual(await page.evaluate(() => window.__zemanister.systems.album.debug.photos.sort()), ['mars', 'mercury', 'pluto']);
  assert.ok(await thumbnail() === replacement, 'The replacement must survive a reload');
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
  console.log('[travel] All missions, range and framing misses, quota fallback, replacement, damaged saves, removal, mobile layout, postcard and journal downloads passed.');
} finally {
  await browser.close();
}
