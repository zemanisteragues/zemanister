#!/usr/bin/env node
/**
 * One browser on an isolated game server. Exercise the real equipment buttons,
 * movement axes and camera, then use an elevated placement to land hard on
 * the Moon's circuit road. The landing and the winch both run in physics.
 *   node scripts/pilots.mjs --url http://localhost:5191/ --out /tmp/pilots
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values: opt } = parseArgs({ options: { url: { type: 'string' }, out: { type: 'string' } } });
if (!opt.url || new URL(opt.url).port === '5173') throw new Error('Use --url on a test port other than 5173');
const url = new URL(opt.url);
url.searchParams.set('autostart', '1');
url.searchParams.set('mute', '1');
if (!url.searchParams.has('q')) url.searchParams.set('q', 'medium');
if (opt.out) mkdirSync(opt.out, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 260)); });
  page.setDefaultTimeout(15000);
  const snap = name => opt.out && page.screenshot({ path: opt.out + '/' + name + '.png' });
  const menu = async action => {
    await page.keyboard.press('f');
    await page.locator('#tools [data-field="' + action + '"]').click();
    await page.waitForFunction(() => !window.__zemanister.ctx.state.paused);
  };
  const mode = expected => page.waitForFunction(expected => {
    const { ctx, systems } = window.__zemanister;
    return systems.expedition.debug.pilots.mode === expected && ctx.rover.held === (expected !== 'rover') &&
      !!ctx.cameraRig.subject === (expected !== 'rover') && ctx.expedition.active === (expected !== 'rover');
  }, expected);
  const read = () => page.evaluate(() => {
    const { ctx, systems } = window.__zemanister;
    const p = systems.expedition.debug.pilots;
    return {
      mode: p.mode, level: p.level, earned: p.earned, health: p.health, range: p.range,
      plates: p.plates, debris: p.debris,
      speed: p.speed, grappling: p.grappling, sparks: p.sparks, position: p.position.toArray(),
      rover: ctx.rover.position.toArray(), eye: ctx.camera.position.toArray(),
      target: ctx.cameraRig.subject?.position.toArray() ?? null,
    };
  });
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const park = async () => {
    await page.evaluate(async () => {
      const game = window.__zemanister;
      game.drive(null);
      await game.teleport({ x: -3, z: 76, heading: 0 });
      await game.ctx.stream.warm();
    });
    await page.waitForFunction(() => {
      const { rover, state } = window.__zemanister.ctx;
      return rover.grounded && Math.abs(rover.speed) < 0.25 && !state.inputLocked && !state.paused;
    });
  };
  await page.goto(url.href, { timeout: 60000 });
  await page.waitForFunction(() => {
    const z = window.__zemanister;
    return z?.ready && z.ctx.state.started && !z.state().loading && !z.ctx.state.inputLocked;
  }, null, { timeout: 60000 });
  await park();
  const parked = await read();
  assert.equal(parked.level, 0);
  await menu('upgrade');
  assert.equal((await read()).level, 1);
  await menu('suit');
  await mode('suit');
  await page.keyboard.down('w');
  await page.waitForFunction(() => window.__zemanister.systems.expedition.debug.pilots.range > 5);
  await page.keyboard.up('w');
  const walking = await read();
  assert.ok(distance(parked.rover, walking.rover) < 0.5, 'Walking moved the parked rover');
  assert.ok(distance(walking.position, walking.target) < 1.5, 'Orbit must follow the suit');
  await snap('walk');
  await page.keyboard.down('Space');
  await page.waitForFunction(y => window.__zemanister.systems.expedition.debug.pilots.position.y > y + 2, walking.position[1]);
  await page.keyboard.up('Space');
  assert.ok(distance((await read()).eye, walking.eye) > 1, 'Lens did not rise with the jets');
  await snap('jets');
  await page.keyboard.press('q');
  await mode('rover');
  console.log('[pilots] Walking, jets, camera follow and keyboard return passed.');

  await menu('drone');
  await mode('drone');
  await page.keyboard.down('Space');
  await page.waitForFunction(() => {
    const { ctx, systems } = window.__zemanister;
    return systems.expedition.debug.pilots.position.y > ctx.rover.position.y + 9;
  });
  await page.keyboard.up('Space');
  await page.keyboard.down('w');
  await page.keyboard.down('Shift');
  await page.waitForFunction(() => window.__zemanister.systems.expedition.debug.pilots.range >= 50);
  await page.keyboard.up('Shift');
  await page.keyboard.up('w');
  const flight = await read();
  assert.equal(flight.earned, 2, '50 m of exploration earns a token');
  assert.ok(distance(flight.rover, parked.rover) < 0.5 && distance(flight.eye, flight.position) < 10);
  await snap('drone');
  await page.keyboard.down('x');
  await page.waitForFunction(y => window.__zemanister.systems.expedition.debug.pilots.position.y < y - 3, flight.position[1]);
  await page.keyboard.up('x');
  await page.locator('[data-field="exit"]').click();
  await mode('rover');
  await menu('upgrade');
  assert.equal((await read()).level, 2);
  await menu('drone');
  await mode('drone');
  await park();
  await mode('rover');
  console.log('[pilots] Drone altitude, survey, tyre unlock, button return and teleport cleanup passed.');

  const start = await read();
  await page.keyboard.press('g');
  await page.waitForFunction(() => {
    const { ctx, systems } = window.__zemanister;
    return systems.expedition.debug.pilots.grappling && ctx.rover.push.z < -8 && ctx.rover.speed > 4;
  });
  await snap('grapple');
  await page.waitForFunction(z => window.__zemanister.ctx.rover.position.z < z - 3, start.rover[2]);
  await page.keyboard.down('x');
  await page.waitForFunction(() => !window.__zemanister.systems.expedition.debug.pilots.grappling);
  await page.keyboard.up('x');
  console.log('[pilots] Winch pulled the rover without throttle and released on Brake.');

  await park();
  const before = await read();
  await page.evaluate(() => {
    const { ctx } = window.__zemanister;
    const { x, z } = ctx.rover.position;
    ctx.rover.teleport(x, z, 0, ctx.terrain.heightAt(x, z) + 13);
  });
  await page.waitForFunction(() => window.__zemanister.systems.expedition.debug.pilots.sparks);
  const dented = await read();
  assert.ok(dented.health < before.health, 'A hard landing should dent the hull');
  assert.ok(dented.plates < before.plates && dented.debris > 0, 'Armour should tumble clear of a hard landing');
  await snap('impact');
  await page.waitForFunction(() => !window.__zemanister.systems.expedition.debug.pilots.sparks);
  await menu('repair');
  const repaired = await read();
  assert.equal(repaired.health, 100);
  assert.equal(repaired.plates, before.plates);
  assert.equal(repaired.debris, 0);
  console.log('[pilots] Landing damage, debris, sparks and repair passed.');
  await park();
  await menu('scanner');
  await page.waitForFunction(() => window.__zemanister.systems.expedition.debug.scan?.includes('Moon glass'));
  await snap('scanner');
  await page.keyboard.press('q');
  await menu('hover');
  await page.waitForFunction(() => window.__zemanister.ctx.expedition.hovering && window.__zemanister.ctx.rover.weightless);
  const base = (await read()).rover[1];
  await page.keyboard.down('Space');
  await page.waitForFunction(y => window.__zemanister.ctx.rover.position.y > y + 10, base);
  await page.waitForTimeout(1250);
  await page.keyboard.up('Space');
  assert.ok((await read()).rover[1] < base + 12.5, 'Holding rise must stop at the hover ceiling');
  await page.keyboard.press('g');
  assert.ok(await page.evaluate(() => window.__zemanister.ctx.expedition.hovering), 'Changing equipment cannot drop the rover');
  await snap('hover');
  await page.keyboard.press('q');
  await page.waitForFunction(() => window.__zemanister.ctx.expedition.landing);
  await page.waitForFunction(() => !window.__zemanister.ctx.rover.weightless && !window.__zemanister.ctx.expedition.active);
  await page.waitForFunction(() => window.__zemanister.ctx.rover.grounded);
  assert.equal((await read()).health, repaired.health, 'Controlled landing must preserve the hull');
  console.log('[pilots] Surface scanner, hover jets and return to gravity passed.');
  assert.deepEqual(errors.concat(await page.evaluate(() => window.__zemanister.failures)), []);
} finally {
  await browser.close();
}
