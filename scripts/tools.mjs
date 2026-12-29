#!/usr/bin/env node
/**
 * One real browser. Run with --url http://localhost:5191/ and optionally --out /tmp/tools
 * --only route,studio,weather,hunt,saves --reduced --quality medium --full --recruiter. Without --full the
 * visit advances with Next once its clock has been checked. With it all 90 seconds run.
 * The hunt is earned through the five exhibits, with the room checked before and after
 * returning to the Moon. Browser audio is silent. These assertions cannot hear it.
 * The saves group seeds damaged tool settings in this isolated browser, makes new
 * choices with the real controls and reloads to check the repairs.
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
const groups = ['route', 'studio', 'weather', 'hunt', 'saves'];
const chosen = opt.only === undefined ? groups : opt.only.split(',');
for (const group of chosen) assert.ok(groups.includes(group), 'Unknown tools check: ' + group);
assert.ok(['low', 'medium', 'high'].includes(opt.quality), 'Unknown quality: ' + opt.quality);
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
  async function inspect(sound, expectedLetters) {
    await focus(sound);
    await page.keyboard.press('Enter');
    await wait(() => !!history.state?.zemanisterChapter);
    await page.keyboard.press('Escape');
    await wait(() => !window.__zemanister.ctx.state.paused && !history.state?.zemanisterChapter);
    const progress = await page.evaluate(() => ({
      count: window.__zemanister.systems.hunt.debug.found,
      code: localStorage.getItem('zemanister.orbit.v1') ?? '',
    }));
    assert.deepEqual(progress, { count: expectedLetters.length, code: expectedLetters }, 'Hunt after inspecting ' + sound);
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
      if (!opt.full) {
        // Next rebuilds the strip. A keyboard user must be able to advance again
        // without tabbing through the HUD, including after a travel curtain.
        if (i === 0) {
          await page.locator('.route-strip').getByRole('button', { name: 'Try demo' }).focus();
          await page.keyboard.press('Tab');
        }
        const action = page.locator('.route-strip').getByRole('button', { name: i === 4 ? 'Finish' : 'Next', exact: true });
        assert.ok(await action.evaluate(el => el === document.activeElement), 'Lost focus on stop ' + (i + 1));
        await page.keyboard.press('Enter');
        // Each manual advance must land before the automatic timer can do it for us.
        await wait(i => {
          const { active, index } = window.__zemanister.systems.route.debug;
          return i === 4 ? !active : index === i + 1;
        }, i, 4000);
      }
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
  assert.deepEqual(actual, ['album', 'archive', 'demos', 'expedition', 'garage', 'hunt', 'music', 'route', 'weather']);
  await snap('tools');
  // The first visible button in the menu is Close. Both tab directions must wrap
  // inside the dialog instead of reaching the paused driving controls underneath.
  const dismiss = page.locator('#tools').getByRole('button', { name: 'Close tools' });
  await dismiss.focus();
  await page.keyboard.press('Shift+Tab');
  assert.ok(await page.locator('[data-tool]').last().evaluate(el => el === document.activeElement));
  await page.keyboard.press('Tab');
  assert.ok(await dismiss.evaluate(el => el === document.activeElement));
  await close();
  if (chosen.includes('studio')) {
    await jump('base');
    await focus('guitar');
    await page.locator('.card-secondary').tap();
    await click('Play loop');
    assert.equal(await page.evaluate(() => window.__zemanister.systems.studio.debug.playing), false);
    assert.match(await page.locator('.studio-status').innerText(), /Write notes/);
    await click('Write notes');
    await click('Strum');
    await page.locator('.studio-string').last().click();
    await click('Reverse');
    await click('Increase tempo by 5 BPM');
    await click('Play loop');
    await wait(() => window.__zemanister.systems.studio.debug.cursor > 0);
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
    const stopped = await studio();
    assert.equal(stopped.playing, false);
    assert.ok(await page.locator('[data-tool="music"]').evaluate(el => el === document.activeElement));
    // Wait longer than a beat and check that a scheduled tick did not outlive the panel.
    await page.waitForTimeout(650);
    assert.deepEqual(await studio(), stopped);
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
      if (world === 'mars') {
        // A live front must let go of the chassis immediately for a timed run.
        await page.evaluate(() => window.__zemanister.ctx.activities.start('canyon.run'));
        await wait(() => {
          const z = window.__zemanister;
          return z.ctx.activities.current?.def.id === 'canyon.run' && !z.systems.weather.debug.strength &&
            !z.ctx.scene.getObjectByName('passing-weather').visible && Math.abs(z.ctx.rover.push.x) < 0.001;
        });
        assert.equal(await page.evaluate(() => window.__zemanister.ctx.sky.light.sunIntensity), before);
        await page.evaluate(() => window.__zemanister.ctx.activities.cancel());
        await wait(() => window.__zemanister.systems.weather.debug.strength >= 0.999);
        await jump('landing');
        assert.ok(await page.evaluate(() => {
          const z = window.__zemanister;
          return !z.systems.weather.debug.wind && !z.ctx.scene.getObjectByName('passing-weather').visible;
        }), 'A storm followed the rover to the Moon');
        await jump(zone);
        await wait(() => window.__zemanister.systems.weather.debug.strength >= 0.999);
        assert.equal(await page.evaluate(() => window.__zemanister.ctx.scene.children.filter(o => o.name === 'passing-weather').length), 1);
      }
      await tools('weather');
      const age = () => page.evaluate(() => window.__zemanister.systems.weather.debug.age);
      const pausedAt = await age();
      await page.locator('[data-weather="' + world + '-off"]').click();
      assert.equal(await age(), pausedAt, 'Opening Weather should freeze the front');
      await close();
      await wait(() => window.__zemanister.systems.weather.debug.strength === 0);
      assert.equal(await page.evaluate(() => window.__zemanister.ctx.sky.light.sunIntensity), before);
      assert.ok(await page.evaluate(() => !window.__zemanister.ctx.scene.getObjectByName('passing-weather').visible));
      console.log('[weather]', world, 'push', d.push.toFixed(2), 'calls', d.stats.calls, 'triangles', d.stats.triangles);
    }
  }
  if (chosen.includes('hunt')) {
    await jump('base');
    await inspect('guitar', ''); // The right prop at the wrong time cannot skip a clue.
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
      await inspect(subject, 'ORBIT'.slice(0, ++count));
      if (count === 1) await inspect(subject, 'O'); // A repeat still opens the chapter.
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
      const deckSolids = () => {
        const solids = [];
        z.ctx.physics.world.forEachCollider(col => {
          const c = col.translation();
          if (!col.parent() && Math.abs(c.x - p.x) < 19 && Math.abs(c.z - p.z) < 24 && c.y > 43 && c.y < 53)
            solids.push(col);
        });
        return solids;
      };
      const original = deckSolids();
      // World.getCollider can return a different object after Rapier recycles a slot.
      // Check the original handles with their generations, then search the room again.
      window.checkDeck = () => ({
        stillValid: original.filter(col => col.isValid()).length,
        stillInRoom: deckSolids().length,
      });
      return original.length;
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
    assert.deepEqual(await page.evaluate(() => window.checkDeck()), { stillValid: 0, stillInRoom: 0 });
    assert.ok(
      await page.evaluate(() => {
        const z = window.__zemanister;
        return !z.ctx.scene.getObjectByName('moon:prototype-bay') && !z.ctx.interactions.all.some((x) => x.id.startsWith('lab:'));
      }),
    );
    assert.equal(await page.evaluate(() => localStorage.getItem('zemanister.orbit.v1')), 'ORBIT');
    console.log('[hunt] Clue order, duplicate inspections, reward, bench controls, exit and cleanup passed.');
  }
  if (chosen.includes('saves')) {
    // Keep the same isolated browser store for each load. The recruiter URL starts
    // its tour on boot, so use a plain driving visit while testing the saved choices.
    const savedVisit = new URL(url);
    savedVisit.searchParams.delete('for');
    savedVisit.searchParams.set('autostart', '1');
    const loadVisit = async () => {
      assert.deepEqual(await failures(), []);
      await page.goto(savedVisit.href);
      await wait(() => {
        const z = window.__zemanister;
        return z?.ready && z.ctx.state.started && !z.ctx.state.inputLocked && !z.state().loading;
      }, null, 60000);
    };
    const choices = () => page.evaluate(() => {
      const { garage, hunt, studio, weather } = window.__zemanister.systems;
      return {
        setup: garage.debug.setup, hunt: hunt.debug.found, notes: [...studio.debug.notes],
        playing: studio.debug.playing, modes: weather.debug.modes,
      };
    });
    const original = await choices();
    await loadVisit();
    assert.deepEqual(await choices(), original, 'A normal reload must restore the previous choices');

    await page.evaluate(() => {
      localStorage.setItem('zemanister.orbit.v1', 'ORX');
      localStorage.setItem('zemanister.garage.v1', JSON.stringify({ wheels: 'constructor', cabin: 'night', suspension: -1 }));
      localStorage.setItem('zemanister.weather.v1', JSON.stringify({ earth: 'off', mars: 'unknown', pluto: 1 }));
      localStorage.setItem('zemanister.loop.v1', JSON.stringify([40, 999, ...Array(14).fill(0)]));
    });
    await loadVisit();
    const defaults = {
      setup: { wheels: 'classic', suspension: 'balanced', cabin: 'night', headlights: 'warm', exhaust: 'ion' },
      hunt: 0, notes: Array(16).fill(0), playing: false, modes: { mars: 'auto', earth: 'off', pluto: 'auto' },
    };
    assert.deepEqual(await choices(), defaults, 'Keep valid choices but reject unknown parts, invalid notes and a forged code');
    await tools('hunt');
    assert.equal(await page.locator('#hunt-go').textContent(), 'Reveal destination');
    await close();
    await tools('garage');
    await page.locator('[data-choice="rally"]').click();
    await close();
    await tools('weather');
    await page.locator('[data-weather="mars-on"]').click();
    await close();
    await tools('music');
    await click('Write notes');
    await page.locator('.studio-slot').last().click();
    await click('Reverse');
    await click('Forward');
    assert.equal(await page.locator('.studio-slot').first().getAttribute('aria-label'), 'Step 1, forward scratch');
    assert.equal(await page.locator('.studio-slot').last().getAttribute('aria-label'), 'Step 16, reverse scratch');
    await close();
    await loadVisit();
    const repaired = await choices();
    assert.deepEqual(repaired.setup, { ...defaults.setup, wheels: 'rally' });
    assert.deepEqual(repaired.modes, { ...defaults.modes, mars: 'on' });
    assert.deepEqual(repaired.notes, [-2, ...Array(14).fill(0), -1]);
    assert.equal(repaired.playing, false);
    console.log('[saves] Reload, damaged entries, repaired settings, step wrap and accessible scratch directions passed.');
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
