/**
 * Run against an isolated test server with --url http://localhost:5191/
 * The animation clock can be slowed independently of the machine running the test.
 * This checks buffer changes, pause controls and sampling, not hardware performance.
 */
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values } = parseArgs({ options: { url: { type: 'string' }, shot: { type: 'string' } } });
assert.ok(values.url && new URL(values.url).port !== '5173', 'Give the isolated server with --url');
const url = new URL(values.url);
for (const [key, value] of Object.entries({ q: 'high', mute: 1, autostart: 1, adaptive: 1, stats: 1 })) {
  url.searchParams.set(key, String(value));
}
const browser = await chromium.launch({
  channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || /INVALID_|Shader Error|post-processing/.test(m.text())) errors.push(m.text());
  });
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    // Start at a known cadence even on browsers that pace headless tabs at 30 Hz.
    window.testInterval = 1000 / 60;
    let last, synthetic;
    window.requestAnimationFrame = fn => raf(t => {
      if (t !== last) {
        synthetic = synthetic === undefined ? t : synthetic + window.testInterval;
        last = t;
      }
      fn(synthetic);
    });
  });
  await page.goto(url.href);
  await page.waitForFunction(() => window.__zemanister?.performance().samples > 40);
  const profile = () => page.evaluate(() => window.__zemanister.performance());
  const first = await profile();
  const checkMap = async () => {
    const map = await page.locator('.hud-map-canvas').evaluate(c => ({
      pixels: [c.width, c.height],
      desired: [c.clientWidth, c.clientHeight].map(n => Math.round(n * devicePixelRatio)),
    }));
    assert.deepEqual(map.pixels, map.desired, 'minimap should use device pixels at any 3D scale');
  };
  await checkMap();
  console.log('Capped', first.width, first.height, first.calls, 'draws');
  assert.ok(first.adaptive && first.width * first.height <= 2300000 && first.width > 1440);
  assert.ok(first.cpuMs > 0 && first.low1 > 0 && first.triangles > 0);
  await page.locator('.dbg').filter({ hasText: '1% low' }).waitFor({ state: 'visible' });
  const verifyLayout = () => page.evaluate(() => {
    const panel = document.querySelector('.dbg').getBoundingClientRect();
    const overlap = Array.from(document.querySelectorAll('.hud-map, .hud-tel, .hud-hints, .hud-actions')).some(el => {
      const r = el.getBoundingClientRect();
      return r.width && r.height && r.left < panel.right && r.right > panel.left && r.top < panel.bottom && r.bottom > panel.top;
    });
    return !overlap && panel.width > 0 && panel.left >= 0 && panel.right <= innerWidth && panel.bottom <= innerHeight;
  });
  assert.ok(await verifyLayout(), 'desktop panel should clear the controls');
  if (values.shot) {
    await page.waitForFunction(() => window.__zemanister.performance().samples > 150);
    await page.screenshot({ path: values.shot, scale: 'css' });
  }

  await page.keyboard.press('Escape');
  const adaptive = page.getByRole('switch', { name: 'Adaptive graphics' });
  const stats = page.getByRole('switch', { name: 'Performance stats' });
  await adaptive.waitFor();
  const paused = await profile();
  const sharpness = page.getByRole('radiogroup', { name: 'Sharpness' });
  const sharpnessChoice = name => sharpness.getByRole('radio', { name, exact: true });
  assert.ok(await sharpnessChoice('High').isChecked());
  for (const [label, value] of [['Off', 0], ['Mid', 1], ['High', 2]]) {
    await sharpnessChoice(label).check();
    const changed = await profile();
    assert.equal(changed.sharpness, value);
    assert.equal(changed.width, paused.width);
    assert.equal(changed.height, paused.height);
    assert.equal(await page.evaluate(() => localStorage.getItem('zemanister.sharpness')), String(value));
  }
  const idle = await page.evaluate(async () => {
    const z = window.__zemanister;
    const { renderer } = z.ctx;
    let draws = 0;
    const render = renderer.render;
    renderer.render = function (...args) {
      if (args[0] === z.ctx.scene) draws++;
      return render.apply(this, args);
    };
    const samples = z.performance().samples;
    const start = performance.now();
    try {
      for (let i = 0; i < 24; i++) await new Promise(requestAnimationFrame);
      return { draws, elapsed: performance.now() - start, samples: z.performance().samples - samples };
    } finally {
      renderer.render = render;
    }
  });
  assert.equal(idle.samples, 0);
  assert.ok(idle.draws <= Math.ceil(idle.elapsed / 250) + 1, JSON.stringify(idle));
  await adaptive.click();
  const native = await profile();
  assert.equal(native.adaptive, false);
  assert.equal(native.width, 2880);
  assert.equal(native.height, 1800);
  const shadowSize = () => page.evaluate(async () => {
    const z = window.__zemanister;
    await z.renderStats();
    return z.systems.sky.debug.lighting.shadowResolution;
  });
  assert.equal(await shadowSize(), 4096);
  await adaptive.click();
  assert.ok((await profile()).adaptive);
  assert.equal(await shadowSize(), 2048);
  await stats.click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__zemanister.performance().samples > 5);
  assert.ok(await page.locator('.dbg').isHidden());
  await page.evaluate(() => { window.testInterval = 34; });
  await page.waitForFunction(() => {
    const s = window.__zemanister.performance();
    return s.scale < 1 && s.width < 1850;
  });
  const reduced = await profile();
  await checkMap();
  assert.equal(reduced.tier, 'high');
  assert.ok(reduced.width < first.width && reduced.height < first.height);
  assert.ok(reduced.pressure && reduced.low1 < 31);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('Escape');
  await sharpness.waitFor();
  assert.ok(await sharpness.evaluate(el => el.scrollWidth <= el.clientWidth), 'sharpness fits compact settings');
  await stats.click();
  await page.keyboard.press('Escape');
  await page.locator('.dbg').waitFor({ state: 'visible' });
  assert.ok(await verifyLayout(), 'compact panel should clear the controls');
  assert.deepEqual(await page.evaluate(() => window.__zemanister.failures), []);
  assert.deepEqual(errors, []);
  console.log('Pass. Native', native.width, native.height, 'under simulated load', reduced.width, reduced.height);
} finally {
  await browser.close();
}
