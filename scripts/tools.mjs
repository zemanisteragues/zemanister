#!/usr/bin/env node
/**
 * One real browser. Run with --url http://localhost:5191/ and optionally --out /tmp/tools
 * --only route,studio,weather,hunt --reduced --quality medium --full --recruiter. Without --full the
 * visit advances with Next once its clock has been checked. With it all 90 seconds run.
 * The hunt is earned through the five exhibits, with the room checked before and after
 * returning to the Moon. Browser audio is silent. These assertions cannot hear it.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values: opt } = parseArgs({
  options: {
    url: { type: 'string' },
    out: { type: 'string' },
    only: { type: 'string' },
    quality: { type: 'string', default: 'medium' },
    reduced: { type: 'boolean' },
    full: { type: 'boolean' },
    recruiter: { type: 'boolean' },
  },
});
if (!opt.url || new URL(opt.url).port === '5173') throw new Error('Use --url on a test port other than 5173');
const url = new URL(opt.url);
url.searchParams.set('q', opt.quality);
if (opt.reduced) url.searchParams.set('motion', 'reduced');
if (opt.recruiter) url.searchParams.set('for', 'recruiter');
if (opt.out) mkdirSync(opt.out, { recursive: true });
const chosen = (opt.only ?? 'route,studio,weather,hunt').split(',');
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.text().includes('world data:')) errors.push(m.text().slice(0, 240));
  });
  page.setDefaultTimeout(9000);
  const wait = (fn, arg, timeout = 20000) => page.waitForFunction(fn, arg, { timeout });
  async function snap(name) {
    if (!opt.out) return;
    await page.waitForTimeout(380);
    await page.screenshot({ path: opt.out + '/' + name + '.png' });
  }
  async function jump(zone) {
    assert.ok(await page.evaluate((id) => window.__zemanister.teleport(id), zone));
    await wait(() => {
      const z = window.__zemanister;
      return !z.state().loading && !z.ctx.state.cinematic && !z.ctx.state.transit;
    });
  }
  async function focus(sound) {
    await page.evaluate((sound) => {
      const z = window.__zemanister;
      const spot = z.systems[z.ctx.worlds.current.id + ':exhibit'].debug.spots.find((s) => s.sound === sound);
      z.ctx.rover.teleport(spot.x - 2.8 * Math.sin(spot.heading), spot.z - 2.8 * Math.cos(spot.heading), spot.heading + Math.PI);
      z.drive({ brake: true });
    }, sound);
    await wait((sound) => window.__zemanister.ctx.interactions.focused?.inspectSound === sound, sound);
  }
  const click = (name, scope = '#tools') => page.locator(scope).getByRole('button', { name, exact: true }).click();
  async function tools(id) {
    await page.keyboard.press('t');
    await page.locator('[data-tool="' + id + '"]').click();
    await page.locator('#tools[data-active="' + id + '"]').waitFor();
  }
  async function close() {
    await click('Close tools');
    await wait(() => !window.__zemanister.ctx.state.paused);
  }
  const failures = () => page.evaluate(() => window.__zemanister.failures);
  await page.goto(url.href);
  await wait(() => window.__zemanister?.ready, null, 60000);
  if (chosen.includes('route')) {
    await snap(opt.recruiter ? 'recruiter' : 'start');
    if (opt.recruiter) await page.getByRole('button', { name: /Start 90-second tour/ }).click();
    else {
      await page.locator('#boot-tour').click();
      await click('Start tour');
    }
    const visited = [];
    for (let i = 0; i < 5; i++) {
      await wait(
        (i) => {
          const z = window.__zemanister;
          const d = z.systems.route.debug;
          return d.active && d.index === i && d.seconds > 0.75;
        },
        i,
        35000,
      );
      const zone = await page.evaluate(() => window.__zemanister.ctx.state.zone);
      visited.push(zone);
      if (i === 0) {
        await snap('route');
        await click('Try demo', '.route-strip');
        await page.locator('.pd-scene').waitFor();
        const read = () => page.evaluate(() => window.__zemanister.systems.route.debug.seconds);
        const held = await read();
        await page.waitForTimeout(420);
        assert.equal(await read(), held);
        await close();
      }
      if (i === 4) await snap('contact');
      if (!opt.full) await click(i === 4 ? 'Finish' : 'Next', '.route-strip');
    }
    assert.deepEqual(visited, ['projects', 'projects', 'skills', 'about', 'contact']);
    await wait(() => !window.__zemanister.systems.route.debug.active, null, 24000);
    if (opt.full) assert.equal(await page.evaluate(() => window.__zemanister.systems.route.debug.finished), 1);
    console.log('[route] Five stops, driving clock, paused demo, contact and exit passed.');
  } else await page.keyboard.press('Enter');
  await wait(() => window.__zemanister.ctx.state.started);
  await page.keyboard.press('Escape');
  await page.locator('#open-tools').tap();
  const actual = await page.locator('[data-tool]').evaluateAll((els) => els.map((e) => e.dataset.tool).sort());
  assert.deepEqual(actual, ['album', 'demos', 'garage', 'hunt', 'music', 'route', 'weather']);
  await snap('tools');
  await close();
  if (chosen.includes('studio')) {
    await jump('base');
    await focus('guitar');
    await page.locator('.card-secondary').tap();
    await click('Write notes');
    await click('Strum');
    await page.locator('.studio-string').last().click();
    await click('Reverse');
    await click('Increase tempo by 5 BPM');
    await click('Play loop');
    await page.waitForTimeout(360);
    await click('Stop');
    await snap('music');
    const studio = () =>
      page.evaluate(() => {
        const a = window.__zemanister.systems.studio.debug;
        return { notes: [...a.notes], tempo: a.tempo, playing: a.playing, scratch: a.scratches, plays: a.plays };
      });
    const first = await studio();
    assert.deepEqual(first.notes.slice(0, 6), [50, 57, 62, 66, 66, -1]);
    assert.equal(first.tempo, 105);
    assert.ok(first.plays >= 7 && !first.playing);
    await click('Play loop');
    await click('Strum');
    assert.equal((await studio()).playing, false);
    await close();
    await jump('stormwatch');
    await focus('turntable');
    await page.locator('.card-secondary').click();
    const disc = page.locator('.studio-disc');
    const box = await disc.boundingBox();
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.12, { steps: 8 });
    await page.mouse.up();
    assert.ok((await studio()).scratch > first.scratch);
    await click('Play loop');
    await wait(() => window.__zemanister.ctx.audio.debugInfo().lastSfx.startsWith('instrument:'));
    await page.keyboard.press('Escape');
    await page.locator('[data-tool="music"]').waitFor();
    assert.equal((await studio()).playing, false);
    await close();
    console.log('[studio] Played D major, recorded notes, dragged the vinyl, changed tempo, played and stopped.');
  }
  if (chosen.includes('weather')) {
    for (const [world, zone] of [
      ['mars', 'base'],
      ['earth', 'shore'],
      ['pluto', 'farpost'],
    ]) {
      await jump(zone);
      const before = await page.evaluate(() => {
        const z = window.__zemanister;
        window.testFlashes = 0;
        window.testStopFlash = z.ctx.events.on('sky:flash', () => window.testFlashes++);
        return z.ctx.sky.light.sunIntensity;
      });
      await tools('weather');
      await page.locator('[data-weather="' + world + '-on"]').click();
      if (world === 'mars') await snap('forecast');
      await close();
      await wait(() => window.__zemanister.systems.weather.debug.strength >= 0.999);
      const d = await page.evaluate(async () => {
        const z = window.__zemanister;
        return {
          wind: z.systems.weather.debug.wind,
          push: z.ctx.rover.push.x,
          visible: z.ctx.scene.getObjectByName('passing-weather').visible,
          stats: await z.renderStats(),
        };
      });
      assert.ok(Math.abs(d.push) > 1 && d.wind * d.push > 0 && d.visible, JSON.stringify(d));
      assert.ok((await page.evaluate(() => window.__zemanister.ctx.sky.light.sunIntensity)) < before);
      assert.ok(
        d.stats.calls <= { low: 130, medium: 180, high: 260 }[opt.quality] &&
          d.stats.triangles <= { low: 220000, medium: 400000, high: 700000 }[opt.quality],
        JSON.stringify(d.stats),
      );
      await snap('weather-' + world);
      if (world === 'earth') {
        await wait(() => window.__zemanister.systems.weather.debug.thunder > 0);
        assert.equal(await page.evaluate(() => window.testFlashes > 0), !opt.reduced);
      }
      await page.evaluate(() => window.testStopFlash());
      await tools('weather');
      await page.locator('[data-weather="' + world + '-off"]').click();
      await close();
      await wait(() => window.__zemanister.systems.weather.debug.strength === 0);
      assert.equal(await page.evaluate(() => window.__zemanister.ctx.sky.light.sunIntensity), before);
      assert.ok(await page.evaluate(() => !window.__zemanister.ctx.scene.getObjectByName('passing-weather').visible));
      console.log('[weather]', world, 'push', d.push.toFixed(2), 'calls', d.stats.calls, 'triangles', d.stats.triangles);
    }
  }
  if (chosen.includes('hunt')) {
    await tools('hunt');
    await snap('hunt');
    await click('Reveal destination');
    if (await page.locator('.hunt-hint').count()) {
      assert.match(await page.locator('.hunt-hint').innerText(), /Mercury/);
      await click('Back to the rover');
      await jump('dawnline');
      await tools('hunt');
      await click('Reveal destination');
    }
    await click('Visit Mercury');
    await wait(() => {
      const z = window.__zemanister;
      return z.ctx.worlds.current.id === 'mercury' && !z.ctx.state.inputLocked;
    });
    let count = 0;
    for (const [zone, subject] of [
      ['dawnline', 'camera'],
      ['roundhouse', 'loop'],
      ['base', 'guitar'],
      ['stormwatch', 'turntable'],
      ['farpost', 'lantern'],
    ]) {
      if (count) await jump(zone);
      await focus(subject);
      await page.keyboard.press('Enter');
      await wait(() => !!history.state?.zemanisterChapter);
      await page.keyboard.press('Escape');
      await wait(() => !window.__zemanister.ctx.state.paused && !history.state?.zemanisterChapter);
      assert.equal(await page.evaluate(() => window.__zemanister.systems.hunt.debug.found), ++count);
    }
    await tools('hunt');
    await snap('unlocked');
    await click('Enter developer room');
    await wait(() => window.__zemanister.systems['moon:lab'].debug.active);
    await page.waitForTimeout(4200);
    await snap('lab');
    const room = () =>
      page.evaluate(async () => {
        const z = window.__zemanister;
        const lab = z.systems['moon:lab'].debug;
        return {
          active: lab.active,
          y: z.ctx.rover.position.y,
          grounded: z.ctx.rover.grounded,
          gravity: lab.gravity,
          exploded: lab.exploded,
          chimes: lab.chimes,
          stats: await z.renderStats(),
        };
      });
    const initial = await room();
    console.log('[lab]', JSON.stringify(initial));
    assert.ok(initial.grounded && initial.y > 45 && initial.y < 47);
    assert.ok(
      await page.evaluate(() => {
        const { camera, rover } = window.__zemanister.ctx;
        return Math.abs(camera.position.z - rover.position.z) < 10.5;
      }),
      'Camera must start inside the room',
    );
    const solids = await page.evaluate(() => {
      const z = window.__zemanister;
      const p = z.systems['moon:lab'].debug.pads[1];
      window.testDeck = [];
      z.ctx.physics.world.forEachCollider((col) => {
        const c = col.translation();
        if (!col.parent() && Math.abs(c.x - p.x) < 19 && Math.abs(c.z - p.z) < 24 && c.y > 43 && c.y < 53)
          window.testDeck.push(col.handle);
      });
      return window.testDeck.length;
    });
    assert.ok(solids >= 20, 'Missing deck or bench colliders: ' + solids);
    assert.ok(
      initial.stats.calls <= { low: 235, medium: 345, high: 360 }[opt.quality] &&
        initial.stats.triangles <= { low: 265000, medium: 400000, high: 700000 }[opt.quality],
    );
    for (const [i, id] of ['gravity', 'model', 'chime', 'return'].entries()) {
      await page.evaluate((i) => {
        const z = window.__zemanister;
        const { x, y, z: pos } = z.systems['moon:lab'].debug.pads[i];
        z.ctx.rover.teleport(x, pos, i === 3 ? Math.PI : 0, y);
      }, i);
      await wait((id) => window.__zemanister.ctx.interactions.focused?.id === 'lab:' + id, id);
      await page.keyboard.press('Enter');
      if (i === 0) {
        assert.ok((await room()).gravity);
        await page.keyboard.press('Space');
        await wait(() => window.__zemanister.ctx.rover.push.y > 1);
      }
      if (i === 1) {
        assert.ok((await room()).exploded);
        await snap('prototype');
      }
      if (i === 2) assert.equal((await room()).chimes, 1);
    }
    await wait(() => !window.__zemanister.systems['moon:lab'].debug.active);
    await wait(() => window.__zemanister.ctx.rover.push.y === 0);
    assert.ok(await page.evaluate(() => window.testDeck.every((h) => !window.__zemanister.ctx.physics.world.getCollider(h))));
    assert.ok(
      await page.evaluate(() => {
        const z = window.__zemanister;
        return !z.ctx.scene.getObjectByName('moon:prototype-bay') && !z.ctx.interactions.all.some((x) => x.id.startsWith('lab:'));
      }),
    );
    assert.equal(await page.evaluate(() => localStorage.getItem('zemanister.orbit.v1')), 'ORBIT');
    console.log('[hunt] Five actual inspections, reward, bench controls, exit and cleanup passed.');
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await tools('music');
  await snap('studio-mobile');
  assert.ok(await page.locator('#tools .modal-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await close();
  assert.deepEqual(errors.concat(await failures()), []);
  console.log('[tools] Passed.');
} finally {
  await browser.close();
}
