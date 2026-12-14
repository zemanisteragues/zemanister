/**
 * Drive into every chapter exhibit, read the HUD, inspect it and leave its world.
 * Run with node scripts/exhibits.mjs --url http://localhost:5191/ [--only mars,earth]
 * [--quality low] [--reduced] [--out /tmp/exhibits]. One Chrome, one game at a time.
 *
 * The approach starts outside the trigger. The rover must make real Rapier contact,
 * and the ordinary input path must play the right one-shot and focus the right page.
 * Chrome's output is silent but its Web Audio graph runs. This cannot judge timbre.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values } = parseArgs({ options: {
  url: { type: 'string' }, only: { type: 'string' }, quality: { type: 'string', default: 'high' },
  reduced: { type: 'boolean' }, out: { type: 'string' },
} });
if (!values.url || new URL(values.url).port === '5173') {
  console.error('Pass --url with a test server on a port other than 5173.');
  process.exit(2);
}
const targets = {
  mercury: ['dawnline', 'camera'],
  venus: ['cinder', 'buoys'],
  earth: ['shore', 'football', 'dumbbell'],
  wheel: ['roundhouse', 'loop'],
  mars: ['base', 'guitar'],
  jupiter: ['stormwatch', 'turntable', 'easel'],
  uranus: ['tiltyard', 'lens'],
  neptune: ['gale', 'globe'],
  pluto: ['farpost', 'plant', 'lantern'],
};
const worlds = values.only?.split(',') ?? Object.keys(targets);
for (const id of worlds) assert.ok(Object.hasOwn(targets, id), `Unknown world ${id}`);
if (values.out) mkdirSync(values.out, { recursive: true });

const url = new URL(values.url);
url.searchParams.set('autostart', '1');
url.searchParams.set('q', values.quality);
url.searchParams.delete('mute');
if (values.reduced) url.searchParams.set('motion', 'reduced');
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
});

/** Inside the page, using the same fixed steps and interaction manager as a live drive. */
async function approach({ id, sound }) {
  const z = window.__zemanister;
  const { rover, terrain, physics, interactions, events } = z.ctx;
  const debug = z.systems[id].debug;
  const spot = debug.spots.find((s) => s.sound === sound);
  const key = id + ':' + sound;
  const item = interactions.all.find((entry) => entry.id === key);
  const chapter = id.split(':')[0] + ':chapter:';
  const boards = interactions.all.filter((entry) => entry.id.startsWith(chapter));
  const match = boards.some(({ card }) => card.title === item.card.title && card.body === item.card.body);
  const distance = (p) => Math.hypot(p.x - spot.x, p.z - spot.z);
  const gap = Math.min(...boards.map((b) => distance(b.position) - b.radius - item.radius));
  const height = item.position.y;
  let slope = 0;
  for (let i = 0; i < 12; i++) {
    const x = spot.x + 1.59 * Math.sin(i * Math.PI / 6);
    const z = spot.z + 1.59 * Math.cos(i * Math.PI / 6);
    slope = Math.max(slope, Math.abs(terrain.heightAt(x, z) - height));
  }

  // Convex hulls are anchored at the base, while box centres are usually higher.
  // Compare handles for contact, but keep each collider for the unload check.
  // Rapier can reuse a removed collider's slot while the Moon streams in.
  const solids = new Map();
  physics.world.forEachCollider((col) => {
    const centre = col.translation();
    if (!col.parent() && centre.y > height + 0.005 && distance(centre) < 1.55) solids.set(col.handle, col);
  });
  window.testSolids.push(...solids.values());
  events.emit('pause', { paused: true });
  const dx = -Math.sin(spot.heading), dz = -Math.cos(spot.heading);
  let contact = false, nearest = Infinity;
  try {
    rover.teleport(spot.x + dx * 5, spot.z + dz * 5, spot.heading + Math.PI);
    z.drive({ brake: true });
    await z.step(36);
    if (debug.focused) throw new Error('Already focused before the drive');
    z.drive({ throttle: 1 });
    for (let i = 0; i < 24; i++) {
      await z.step(4);
      const p = rover.body.translation();
      nearest = Math.min(nearest, (p.x - spot.x) * dx + (p.z - spot.z) * dz);
      for (let j = 0; j < rover.body.numColliders(); j++) {
        physics.world.contactPairsWith(rover.body.collider(j), (other) => {
          if (solids.has(other.handle)) contact = true;
        });
      }
    }
    z.drive({ brake: true });
    await z.step(5);
  } finally {
    z.drive(null);
    events.emit('pause', { paused: false });
  }
  return {
    nearest, contact, gap, match, slope, focused: interactions.focused?.id, debug: debug.focused,
    prompt: document.querySelector('.card-go-label')?.textContent,
    title: document.querySelector('.card-title')?.textContent,
    text: document.querySelector('.card-text')?.textContent,
    card: item.card, announced: [...document.querySelectorAll('[aria-live]')].some((el) => el.textContent.includes(item.card.title + '. Inspect.')),
  };
}

async function activate(page, method) {
  if (method === 'keyboard') await page.keyboard.press('Enter');
  else if (method === 'touch') await page.locator('.card-go').tap({ timeout: 3000 });
  else {
    await page.evaluate(() => { window.testPad.buttons[2] = { pressed: true, value: 1 }; });
    await page.waitForTimeout(110);
    await page.evaluate(() => { window.testPad.buttons[2] = { pressed: false, value: 0 }; });
  }
}

const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, hasTouch: true });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' || /cannot stand|registered twice|no ground for the board/.test(msg.text())) errors.push(msg.text());
  });
  await page.addInitScript(() => {
    window.testPad = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [window.testPad] });
  });
  await page.goto(url.href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__zemanister?.ready && window.__zemanister.ctx.state.started);
  await page.keyboard.press('Shift');
  await page.evaluate(() => {
    const { ctx } = window.__zemanister;
    window.inspections = [];
    ctx.events.on('interact:activate', ({ item }) => {
      if (item.inspectSound) window.inspections.push(ctx.audio.debugInfo().lastSfx);
    });
  });
  let count = 0;
  for (const world of worlds) {
    const [zone, ...sounds] = targets[world];
    const id = world + ':exhibit';
    assert.ok(await page.evaluate((zone) => window.__zemanister.teleport(zone), zone));
    await page.waitForFunction((id) => {
      const z = window.__zemanister;
      return z.systems[id]?.debug && z.ctx.worlds.current.id === id.split(':')[0] && !z.ctx.state.cinematic && !z.state().loading;
    }, id);
    const built = await page.evaluate((id) => {
      const z = window.__zemanister, d = z.systems[id].debug;
      window.testSolids = [];
      let meshes = 0;
      z.ctx.scene.getObjectByName(id).traverse((node) => { if (node.isMesh) meshes++; });
      return { meshes, sounds: d.spots.map((s) => s.sound), reduced: z.ctx.reducedMotion };
    }, id);
    assert.deepEqual(built.sounds, sounds, world);
    assert.ok(built.meshes > 0 && built.meshes <= 8, `${id} has ${built.meshes} meshes`);
    if (values.reduced) assert.ok(built.reduced, 'Reduced motion was not set');

    for (const sound of sounds) {
      const r = await page.evaluate(approach, { id, sound });
      const method = ['keyboard', 'touch', 'gamepad'][count % 3];
      const why = () => `${world} ${sound} ${JSON.stringify(r)}`;
      assert.ok(r.slope < 0.04 && r.gap > 0, why());
      assert.ok(r.contact && r.nearest > 0.65 && r.nearest < 3, why());
      assert.ok(r.match && r.focused === id + ':' + sound && r.debug === sound, why());
      assert.ok(r.prompt === 'Inspect' && r.title === r.card.title && r.text === r.card.body && r.announced, why());
      if (values.out) await page.screenshot({ path: `${values.out}/${sound}-inspect.png` });
      await activate(page, method);
      await page.waitForFunction((world) => history.state?.zemanisterChapter === world && document.activeElement?.id === 'pg-world-' + world, world, { timeout: 3000 });
      const played = await page.evaluate((id) => [window.inspections.at(-1), window.inspections.length, window.__zemanister.systems[id].debug.inspected], id);
      assert.deepEqual(played, ['inspect:' + sound, ++count, sounds.indexOf(sound) + 1], sound);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !window.__zemanister.ctx.state.paused && !history.state?.zemanisterChapter);
      await page.evaluate((zone) => window.__zemanister.teleport(zone), zone);
      await page.waitForFunction((id) => window.__zemanister.systems[id].debug.focused === null, id);
      console.log(`ok ${world} ${sound} (${method}), ${built.meshes} meshes in the set, nearest ${r.nearest.toFixed(2)} m`);
    }
    await page.evaluate(() => window.__zemanister.teleport('landing'));
    await page.waitForFunction(() => window.__zemanister.state().world === 'moon');
    await page.waitForFunction((world) => {
      const report = window.__zemanister.unload(world);
      if (report.left.length) throw new Error('Left after unload: ' + report.left.join(', '));
      return report.ok;
    }, world, { timeout: 15000 });
    const clean = await page.evaluate((id) => {
      const z = window.__zemanister;
      const empty = window.testSolids.every(col => !col.isValid());
      return empty && !z.systems[id] && !z.ctx.scene.getObjectByName(id) && !z.ctx.interactions.all.some((item) => item.id.startsWith(id + ':'));
    }, id);
    assert.ok(clean, `${id} was left behind`);
  }
  errors.push(...await page.evaluate(() => window.__zemanister.failures));
  assert.deepEqual(errors, []);
  console.log(`[exhibits] ${count} inspections and ${worlds.length} unloads passed`);
} finally {
  await browser.close();
}
