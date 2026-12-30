/** Production HTTP, loading boundaries and recovery, with a new context per test. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { launchBrowser, startDriving, visit } from '../browser.mjs';

let browser;
before(async () => { browser = await launchBrowser(); });
after(async () => { await browser?.close(); });

async function open(t, options) {
  const session = await visit(browser, options);
  t.after(() => session.close());
  return session;
}

const binary = /\/rapier_wasm3d_bg-[\w-]+\.wasm$/;
const main = /\/main-[\w-]+\.js$/;
const deferred = /\/(garagePanel|studioPanel|albumPanel|props-gallery)-[\w-]+\.(js|css)$/;

test('the written portfolio and its case studies stay usable without WebGL, physics or game downloads', async t => {
  const { page, requests } = await open(t);
  for (const path of ['/portfolio/', '/projects/', '/projects/hive/', '/about/', '/experience/', '/resume/']) {
    const response = await page.goto(path);
    assert.equal(response.status(), 200, path);
    assert.equal(await page.locator('main h1').count(), 1, path);
    assert.ok(await page.locator('main h1').isVisible(), path);
    assert.equal(await page.locator('canvas').count(), 0, path);
  }
  assert.deepEqual(requests.filter(path => main.test(path) || binary.test(path) || deferred.test(path)), []);
});

test('the old written-page link preserves the fragment and campaign without starting physics', async t => {
  const { page, requests } = await open(t);
  await page.goto('/?view=page&utm_source=profile#pg-projects', { waitUntil: 'commit' });
  await page.waitForURL('**/portfolio/?utm_source=profile#projects');
  await page.locator('#projects:target').waitFor();
  assert.deepEqual(requests.filter(path => main.test(path) || binary.test(path)), []);
});

test('unknown projects return a real unindexed 404 and an escape route', async t => {
  const { page } = await open(t);
  const response = await page.goto('/projects/absent-case-study/');
  assert.equal(response.status(), 404);
  assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex');
  await page.getByRole('link', { name: 'Read the portfolio' }).click();
  assert.equal(new URL(page.url()).pathname, '/portfolio/');
  assert.ok(await page.locator('#projects article').count() > 0);
});

test('mobile first paint and links remain available while the physics stream is stalled', async t => {
  const { page, requests } = await open(t, { mobile: true });
  // Hold both responses to prove the engine starts independently of the game bundle.
  const gate = Promise.withResolvers();
  const hold = async route => {
    await gate.promise;
    await route.continue();
  };
  await page.route(main, hold);
  await page.route(binary, hold);
  try {
    await Promise.all([
      page.waitForRequest(main), page.waitForRequest(binary),
      page.goto('/?q=low&mute=1', { waitUntil: 'commit' }),
    ]);
    await page.locator('.boot-nav').getByRole('link', { name: 'Projects' }).waitFor();
    assert.ok(await page.locator('#boot-title, .boot-title').first().isVisible());
    assert.equal(await page.locator('#boot-page-link').getAttribute('href'), './portfolio/');
    assert.equal(await page.locator('#boot-start').isVisible(), false);
    assert.equal(await page.evaluate(() => !!window.__zemanister?.ready), false);
  } finally {
    gate.resolve();
  }
  await page.locator('#boot-start').waitFor({ timeout: 90_000 });
  const loaded = await page.evaluate(() => {
    const game = window.__zemanister;
    const perf = game.performance();
    const resources = performance.getEntriesByType('resource');
    const binary = resources.find(r => r.name.endsWith('.wasm'));
    return {
      ready: game.ready, triangles: perf.triangles, bodies: game.census().bodies,
      transferred: binary.encodedBodySize,
    };
  });
  assert.ok(loaded.ready && loaded.triangles > 0 && loaded.bodies > 0);
  assert.ok(loaded.transferred > 0);
  assert.equal(requests.filter(path => binary.test(path)).length, 1);
  assert.deepEqual(requests.filter(path => deferred.test(path)), []);
});

test('a missing game script leaves a visible alert and a working written portfolio', async t => {
  const { page } = await open(t);
  await page.route(main, route => route.abort());
  await page.goto('/');
  const alert = page.getByRole('alert');
  await alert.waitFor();
  assert.match(await alert.textContent(), /could not load/i);
  await page.locator('#boot-page-link').click();
  await page.locator('#projects article').first().waitFor();
});

test('an unavailable WebGL context falls back to a keyboard-readable page', async t => {
  const { page } = await open(t);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind.startsWith('webgl') ? null : original.call(this, kind, ...args);
    };
  });
  await page.goto('/');
  await page.locator('#page-main').waitFor();
  assert.equal(await page.locator('#scene').isVisible(), false);
  assert.ok(await page.locator('#pg-contact a[href^="mailto:"]').isVisible());
  await page.locator('.pg-nav a[href="#pg-projects"]').press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'pg-projects-title');
});

test('a delayed garage import cannot replace the journal after switching tools', async t => {
  const { page } = await open(t);
  const panel = /\/garagePanel-[\w-]+\.js$/;
  const gate = Promise.withResolvers();
  await page.route(panel, async route => {
    await gate.promise;
    await route.continue();
  });
  try {
    await startDriving(page);
    await page.keyboard.press('t');
    const request = page.waitForRequest(panel);
    await page.locator('[data-tool="garage"]').click();
    await request;
    await page.locator('#tools [role="status"]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('[data-tool="album"]').click();
    await page.locator('.album-missions').waitFor();
    const response = page.waitForResponse(panel);
    gate.resolve();
    const module = await response;
    // Wait for this exact import to finish evaluating before checking the race.
    await page.evaluate(async url => {
      await import(url);
      await new Promise(resolve => requestAnimationFrame(resolve));
    }, module.url());
    assert.equal(await page.locator('#tools-title').textContent(), 'Travel journal');
    assert.ok(await page.locator('.album-missions').isVisible());
    assert.equal(await page.locator('.garage').count(), 0);
    assert.equal(await page.evaluate(() => window.__zemanister.systems.garage.debug.open), false);
  } finally {
    gate.resolve();
  }
});

test('a failed tool download can be dismissed without losing access to other tools or driving', async t => {
  const { page } = await open(t);
  await page.route(/\/studioPanel-[\w-]+\.js$/, route => route.abort());
  await startDriving(page);
  await page.keyboard.press('t');
  await page.locator('[data-tool="music"]').click();
  await page.getByText(/Could not open this tool/).waitFor();
  await page.getByRole('button', { name: 'All tools' }).click();
  await page.locator('[data-tool="garage"]').click();
  await page.locator('[data-garage-done]').click();
  await page.waitForFunction(() => !window.__zemanister.ctx.state.paused);
  assert.equal(await page.locator('#tools.is-on').count(), 0);
});
