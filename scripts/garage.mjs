/**
 * Enter the Moon's pit, fit every part, check the real buffers and spring controller,
 * drive in the customised seat, reload and take the same setup to Earth and back.
 * Check that the springs follow gravity and that restoring the factory rig persists.
 *
 * node scripts/garage.mjs --url http://localhost:5191/ [--quality low] [--reduced] [--out /tmp/garage]
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values } = parseArgs({ options: {
  url: { type: 'string' }, quality: { type: 'string', default: 'high' },
  reduced: { type: 'boolean' }, out: { type: 'string' },
} });
if (!values.url || new URL(values.url).port === '5173') {
  console.error('Use --url with a test server on a port other than 5173.');
  process.exit(2);
}
if (values.out) mkdirSync(values.out, { recursive: true });
const url = new URL(values.url);
for (const [key, value] of Object.entries({ q: values.quality, autostart: '1', mute: '1', zone: 'circuit' })) url.searchParams.set(key, value);
if (values.reduced) url.searchParams.set('motion', 'reduced');

function readRig() {
  const z = window.__zemanister;
  const rig = z.ctx.rover.group;
  const wheel = rig.getObjectByName('rover-wheels').geometry;
  const lamp = rig.getObjectByName('rover-lamps').geometry;
  const trail = z.ctx.scene.getObjectByName('rover-boost-trail');
  const geometry = wheel.getAttribute('position').array;
  const colour = lamp.getAttribute('color');
  const index = Array.from({ length: colour.count }, (_, i) => i).find(i => lamp.getAttribute('position').getZ(i) < -1);
  let meshes = 0;
  rig.traverse((node) => { if (node.isMesh) meshes++; });
  return {
    settings: z.systems.garage.debug.setup,
    spring: z.ctx.rover.springRate, meshes,
    tread: geometry.reduce((sum, value, i) => sum + Math.abs(value) * (i % 101), 0),
    light: [colour.getX(index), colour.getY(index), colour.getZ(index)],
    exhaust: trail.material.uniforms.uColor.value.getHexString(),
    cabin: document.querySelector('.seat-marks').dataset.cabin,
  };
}

const browser = await chromium.launch({
  channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.testPad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [window.testPad] });
  });
  const shot = async (name) => {
    if (values.out) await page.screenshot({ path: values.out + '/' + name + '.png' });
  };
  const ready = () => page.waitForFunction(() => window.__zemanister?.ready && window.__zemanister.ctx.state.started && !window.__zemanister.state().loading);
  const part = (name) => page.locator('[data-choice="' + name + '"]');
  await page.goto(url.href);
  await ready();
  const stock = await page.evaluate(readRig);
  assert.ok(stock.spring > 0 && stock.settings.suspension === 'balanced');
  await page.evaluate(() => {
    const ctx = window.__zemanister.ctx;
    const { position } = ctx.interactions.all.find((item) => item.id === 'circuit-garage');
    ctx.rover.teleport(position.x, position.z - 2, Math.PI);
  });
  await page.waitForFunction(() => window.__zemanister.ctx.interactions.focused?.id === 'circuit-garage');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__zemanister.systems.garage.debug.open);
  await part('soft').tap();
  assert.ok(Math.abs((await page.evaluate(readRig)).spring / stock.spring - 0.7) < 0.001);
  await part('firm').press('Enter');
  await part('vanes').tap();
  await part('ember').tap();
  await shot('jets');
  await part('mint').focus();
  await page.evaluate(() => { window.testPad.buttons[0] = { pressed: true, value: 1 }; });
  await page.waitForFunction(() => window.__zemanister.systems.garage.debug.setup.headlights === 'mint', null, { timeout: 4000 });
  await page.evaluate(() => { window.testPad.buttons[0] = { pressed: false, value: 0 }; });
  await shot('garage');
  const pixels = await page.evaluate(() => {
    const canvas = document.querySelector('.garage-rover');
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 250) count++;
    return count;
  });
  assert.ok(pixels > 10000, 'Preview is empty');
  await part('night').tap();
  const custom = await page.evaluate(readRig);
  assert.ok(Math.abs(custom.spring / stock.spring - 1.6) < 0.001);
  assert.equal(custom.meshes, stock.meshes);
  assert.notEqual(custom.tread, stock.tread);
  assert.notDeepEqual(custom.light, stock.light);
  assert.notEqual(custom.exhaust, stock.exhaust);
  assert.equal(custom.cabin, 'night');
  await page.locator('[data-garage-seat]').click();
  await page.waitForSelector('.ui[data-seat] .seat-marks[data-cabin="night"]');
  await page.waitForFunction(() => {
    const seat = window.__zemanister.systems.camera.debug.seat;
    return seat.seated && seat.blend === 0 && seat.crest === 0;
  });
  await shot('cockpit');
  await page.reload();
  await ready();
  assert.deepEqual(await page.evaluate(readRig), custom);
  // Fitting new springs must scale the local rates, even after a reload, without
  // applying the multiplier to itself each time the visitor changes worlds.
  const gravity = () => page.evaluate(() => window.__zemanister.ctx.worlds.current.gravity);
  const moonGravity = await gravity();
  const travel = async (zone) => {
    assert.ok(await page.evaluate(id => window.__zemanister.teleport(id), zone));
    await page.waitForFunction(id => {
      const z = window.__zemanister;
      return z.ctx.state.zone === id && !z.state().loading && !z.ctx.state.transit;
    }, zone);
  };
  await travel('shore');
  const earth = await page.evaluate(readRig);
  assert.deepEqual(earth.settings, custom.settings);
  const gravityRatio = await gravity() / moonGravity;
  assert.ok(Math.abs(earth.spring / custom.spring - gravityRatio) < 0.001, 'Firm springs lost the local gravity scale');
  await travel('circuit');
  assert.deepEqual(await page.evaluate(readRig), custom, 'Repeat travel must not compound part adjustments');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('t');
  await page.locator('[data-tool="garage"]').tap();
  assert.ok(await page.evaluate(() => {
    const el = document.querySelector('#tools .modal-body');
    return el.scrollWidth <= el.clientWidth + 1;
  }), 'Garage overflows the dialog');
  await shot('mobile');
  await page.locator('[data-garage-reset]').tap();
  assert.deepEqual(await page.evaluate(readRig), stock);
  await page.locator('[data-garage-done]').tap();
  await page.waitForFunction(() => !window.__zemanister.systems.garage.debug.open && !window.__zemanister.ctx.state.paused);
  await page.reload();
  await ready();
  assert.deepEqual(await page.evaluate(readRig), stock, 'Factory settings must persist after reset');
  assert.deepEqual([...errors, ...await page.evaluate(() => window.__zemanister.failures)], []);
  console.log('[garage] passed pit, wheels, spring rates across worlds, lights, exhaust, cockpit, three inputs, persistence, mobile layout and reset');
} finally {
  await browser.close();
}
