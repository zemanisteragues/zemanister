/** Exercise the real flight axes through all four sites and the unlocked space. */
import { chromium } from 'playwright-core';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const { values } = parseArgs({ options: { url: { type: 'string' }, out: { type: 'string' }, quick: { type: 'boolean' } } });
assert.ok(values.url && new URL(values.url).port !== '5173', 'Use --url with the test server');
const url = new URL(values.url);
for (const [k, v] of Object.entries({ autostart: 1, mute: 1, q: url.searchParams.get('q') || 'high' }))
  url.searchParams.set(k, v);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'],
});
if (values.out) mkdirSync(values.out, { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || /INVALID_|Shader Error|post-processing|launch failed/.test(m.text())) {
      errors.push(m.text());
      console.error(m.text().slice(0, 400));
    }
  });
  const snap = async (name) => {
    if (values.out) await page.screenshot({ path: values.out + '/' + name + '.png' });
  };
  await page.goto(url.href);
  await page.waitForFunction(
    () =>
      window.__zemanister?.ready && window.__zemanister.ctx.rover.grounded && window.__zemanister.performance().samples > 30,
  );
  await page.keyboard.press('f');
  await page.locator('[data-field="wreck"]').waitFor({ timeout: 5000 });
  await page.waitForTimeout(440);
  await snap('console');
  await page.locator('[data-field="wreck"]').click();
  await page.waitForFunction(() => window.__zemanister.systems.expedition.debug.mission === 'wreck', null, {
    timeout: 14000,
  });
  for (const id of ['wreck', 'cave', 'yard', 'ruins', 'fold']) {
    if (id !== 'wreck') {
      const launched = await page.evaluate((name) => window.__zemanister.systems.expedition.debug.launch(name), id);
      assert.ok(launched, id);
    }
    await page.waitForTimeout(450);
    await snap(id);
    const report = await page.evaluate(async (name) => {
      const z = window.__zemanister,
        d = z.systems.expedition.debug,
        r = d.room;
      let maxCalls = 0,
        maxTris = 0;
      const start = performance.now();
      let i = 0;
      while (performance.now() - start < 20000 && !r.finished) {
        const index = name === 'ruins' ? [1, 5, 6][r.cursor] : name === 'yard' ? i : r.cursor;
        const p = r.position,
          target = r.targets[index];
        if (!target) break;
        const dx = target.x - p.x,
          dy = target.y - p.y,
          dz = p.z - target.z;
        z.drive({
          throttle: Math.max(-1, Math.min(1, dz * 0.5)),
          steer: Math.max(-1, Math.min(1, -dx * 0.45)),
          hop: dy > 0.65,
          brake: dy < -0.65,
          boost: true,
        });
        const stats = await z.renderStats();
        maxCalls = Math.max(maxCalls, stats.calls);
        maxTris = Math.max(maxTris, stats.triangles);
        if (name === 'yard' && d.log.modules & (1 << i)) i++;
      }
      z.drive(null);
      return {
        done: r.finished,
        wrong: r.wrong,
        caught: r.caught,
        log: d.log,
        backend: d.backend,
        maxCalls,
        maxTris,
        position: r.position,
        cursor: r.cursor,
      };
    }, id);
    console.log(id, JSON.stringify(report));
    assert.ok(report.done, id);
    assert.ok(report.maxCalls > 0 && report.maxCalls <= 130 && report.maxTris <= 220000);
    assert.deepEqual(errors, []);
    if (id === 'yard') {
      assert.equal(report.log.modules, 7);
      assert.equal(report.log.ore + report.log.cores, 0);
      await snap('completed');
    }
    if (id === 'fold') assert.ok(report.log.open && report.log.escapes === 1);
    await page.keyboard.press('q');
    await page.waitForFunction(() => !window.__zemanister.ctx.expedition.inside && !window.__zemanister.ctx.rover.held);
    if (values.quick) break;
  }
  if (!values.quick) {
    await page.keyboard.press('f');
    await page.locator('[data-field="gallery"]').click();
    await page.waitForFunction(() => window.__zemanister.systems.expedition.debug.mission === 'gallery');
    await page.waitForTimeout(500);
    await snap('gallery');
    await page.locator('[data-field="inspect"]').click({ timeout: 5000 });
    await page.waitForFunction(() => window.__zemanister.systems.expedition.debug.archive.section === 'museum', null, {
      timeout: 5000,
    });
    await page.locator('#tools [aria-label="Close tools"]').click();
    await page.keyboard.press('q');
    await page.waitForFunction(() => !window.__zemanister.ctx.expedition.inside);
  }
  const flag = await page.evaluate(() => {
    const z = window.__zemanister;
    z.ctx.events.emit('sky:eclipse', { phase: 0.5 });
    return z.failures;
  });
  assert.deepEqual(flag, []);
  await page.waitForTimeout(450);
  const coverage = await page.evaluate(() => window.__zemanister.systems.sky.debug.eclipse.coverage);
  assert.ok(coverage > 0.85, String(coverage));
  await page.evaluate(() => window.__zemanister.look({ x: 0, y: 11, z: 18 }, { x: 77.7, y: 62.5, z: 54.2 }));
  await page.waitForTimeout(400);
  await snap('eclipse');
  assert.deepEqual(errors, []);
  console.log('[expedition] Passed');
} finally {
  await browser.close();
}
