/** Cold visits and returns through the game's own loader. */
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
const { values } = parseArgs({ options: { url: { type: 'string' } } });
assert.ok(values.url && new URL(values.url).port !== '5173', 'Give the isolated test server URL');
const url = new URL(values.url);
for (const [k, v] of Object.entries({ q: 'low', autostart: 1, mute: 1 })) url.searchParams.set(k, v);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--use-angle=metal', '--mute-audio'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || /INVALID_|Shader Error/.test(m.text())) errors.push(m.text());
  });
  await page.goto(url.href);
  await page.waitForFunction(() => window.__zemanister?.ready && window.__zemanister.ctx.rover.grounded);
  let checked = 0;
  for (const [id, zone, x, y, z, tx, tz] of [
    ['mars', 'canyon', 2925.66, -9, -115.45, 3040, -135],
    ['mercury', 'dawnline', 1956.52, 2.02, -14.77, 2000, 96],
    ['moon', 'landing'],
    ['mars', 'canyon'],
  ]) {
    const r = await page.evaluate(
      async ([id, zone, x, y, z, tx, tz]) => {
        const api = window.__zemanister;
        if (!(await api.ctx.worlds.load(id)) || !(await api.teleport(zone))) throw Error('Travel failed');
        if (x) api.look({ x, y, z }, { x: tx, y: 0, z: tz });
        await new Promise((resolve) => setTimeout(resolve, 1500));
        const { calls, triangles } = await api.renderStats();
        const { ridge, occluded } = api.systems.farcull.counts;
        const { residency } = api.assets();
        api.look();
        return { ridge, occluded, residency, calls, triangles, failures: api.failures };
      },
      [id, zone, x, y, z, tx, tz],
    );
    console.log(id, JSON.stringify(r));
    assert.deepEqual(r.failures, []);
    assert.ok(r.calls && r.triangles);
    if (x && r.ridge) checked++;
    if (!x) assert.ok(r.residency.restored >= 1 && r.residency.released >= r.residency.restored);
  }
  assert.ok(checked, 'exercise at least one real height profile');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
