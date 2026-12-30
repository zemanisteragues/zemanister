/**
 * Check every published project pad, then the dwll.ai demo and the written portfolio.
 * Run alone with node scripts/demos.mjs --url http://localhost:5191/
 * [--out /tmp/demos] [--mobile] [--reduced] [--bundled]. Project links are intercepted.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values } = parseArgs({ options: {
  url: { type: 'string' }, out: { type: 'string' }, mobile: { type: 'boolean' },
  reduced: { type: 'boolean' }, bundled: { type: 'boolean' },
} });
if (!values.url || new URL(values.url).port === '5173') {
  console.error('Pass a test server URL with --url on a port other than 5173.');
  process.exit(2);
}
const url = new URL(values.url);
url.searchParams.set('zone', 'projects');
url.searchParams.set('mute', '1');
url.searchParams.delete('autostart');
if (values.reduced) url.searchParams.set('motion', 'reduced');
if (values.out) mkdirSync(values.out, { recursive: true });
const browser = await chromium.launch({
  channel: values.bundled ? undefined : 'chrome', headless: true,
  args: [process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=swiftshader',
    '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'],
});
try {
  const page = await browser.newPage({
    viewport: values.mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    hasTouch: !!values.mobile, isMobile: !!values.mobile,
  });
  const failures = [];
  page.on('pageerror', (e) => failures.push(e.message));
  // Exercise the real activate handler without opening a tab or contacting a project.
  await page.addInitScript(() => {
    window.openedProjects = [];
    window.open = (href, target, features) => {
      window.openedProjects.push({ href, target, features });
      return null;
    };
  });
  await page.goto(url.href);
  page.setDefaultTimeout(15000);
  const press = (button) => values.mobile ? button.tap() : button.click();
  await page.locator('#boot-start').waitFor({ timeout: 90000 });
  await press(page.locator('#boot-start'));
  await page.locator('#boot').waitFor({ state: 'detached' });
  await page.waitForFunction(() => {
    const z = window.__zemanister;
    return z?.ready && z.ctx.state.started && z.ctx.interactions.all.some((i) => i.id === 'projects-dwll');
  });
  const projects = await page.evaluate(() => window.__zemanister.ctx.content.projects);
  const hasBinary = await page.evaluate(() => performance.getEntriesByType('resource')
    .some(r => new URL(r.name).pathname.endsWith('.wasm')));
  assert.ok(projects.some((p) => p.id === 'dwll') && projects.length > 1);
  assert.equal(new Set(projects.map((p) => p.id)).size, projects.length, 'Duplicate project IDs');
  const tools = page.locator('#tools');
  const panel = tools.locator('.pd-scene[data-demo="dwll"]');
  const choose = (name) => press(panel.getByRole('button', { name, exact: true }));
  const message = () => panel.locator('.pd-readout').innerText();
  const destinations = (links) => links.evaluateAll((list) => list.map((a) => a.getAttribute('href')));
  const card = page.locator('.card.is-on');
  for (const { id, title, summary, links, year } of projects) {
    const key = 'projects-' + id;
    const moved = await page.evaluate((key) => {
      const z = window.__zemanister;
      const item = z.ctx.interactions.all.find((i) => i.id === key);
      return !!item && z.teleport({ x: item.position.x, z: item.position.z, heading: 0 });
    }, key);
    assert.ok(moved, 'Missing project pad: ' + id);
    await page.waitForFunction((id) => window.__zemanister.ctx.interactions.focused?.id === id, key);
    assert.equal(await card.locator('.card-title').textContent(), title);
    assert.equal(await card.locator('.card-text').textContent(), summary);
    assert.equal(await card.locator('.card-fact dd').first().textContent(), year);
    const urls = links.map((link) => link.href);
    assert.deepEqual(await destinations(card.locator('.card-link')), urls);
    assert.equal(await card.locator('.card-go-label').textContent(), id === 'dwll' ? 'Try demo' : 'Open project');
    assert.ok(await card.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), id + ' overflows the card');
    if (values.mobile) await card.locator('.card-go').tap();
    else await page.keyboard.press('Enter');

    if (id !== 'dwll') {
      assert.match(urls[0], /^https:\/\//);
      assert.deepEqual(await page.evaluate(() => window.openedProjects.splice(0)), [
        { href: urls[0], target: '_blank', features: 'noopener,noreferrer' },
      ], 'Incorrect project action: ' + id);
      continue;
    }
    await panel.waitFor();
    assert.equal(await page.evaluate(() => window.__zemanister.ctx.state.paused), true);
    assert.deepEqual(await destinations(tools.locator('.pd-foot a')), urls);
    assert.match(await message(), /Birch/);
    await choose('1000');
    assert.match(await message(), /Dune/);
    await choose('Low rent');
    assert.match(await message(), /Birch/);
    await choose('3');
    assert.match(await message(), /Cove/);
    await choose('500');
    assert.match(await message(), /No homes fit/);
    assert.equal(await panel.locator('[data-fit="best"]').count(), 0);
    await choose('1');
    assert.match(await message(), /Aster/);
    assert.ok(await tools.locator('.modal-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'dwll overflows the dialog');
    if (values.out) {
      await tools.locator('.modal-body').evaluate((el) => { el.scrollTop = 0; });
      await page.screenshot({ path: values.out + '/dwll.png' });
    }
    await press(tools.getByRole('button', { name: 'Close tools' }));
    assert.equal(await panel.count(), 0);
    assert.equal(await page.evaluate(() => window.__zemanister.ctx.state.paused), false);
  }
  await page.keyboard.press('t');
  await press(tools.locator('[data-tool="demos"]'));
  await panel.waitFor();
  assert.match(await message(), /Birch/, 'Reopening the demo starts a fresh session');
  await page.keyboard.press('Escape');
  await tools.locator('[data-tool="demos"]').waitFor();
  assert.equal(await panel.count(), 0);
  await page.keyboard.press('Escape');
  // The pause menu opens the in-game portfolio without ending the drive.
  await page.keyboard.press('Escape');
  await press(page.locator('#pause').getByRole('link', { name: 'View as a simple page' }));
  const written = page.locator('#page.is-on');
  await written.waitFor();
  assert.doesNotMatch(await written.innerText(), /placeholder|still to come|still to be written/i);
  assert.deepEqual(await written.locator('.pg-year').allTextContents(), projects.map(project => project.year));
  assert.deepEqual(await destinations(written.locator('.pg-project a[href^="./projects/"]')),
    projects.map(({ id }) => './projects/' + encodeURIComponent(id) + '/'));
  const links = await destinations(written.locator('.pg-shortcuts a'));
  assert.ok(links.includes('./resume/') && links.some(link => link.startsWith('mailto:')));
  for (const domain of ['github.com', 'www.linkedin.com']) assert.ok(links.some(link => link.startsWith('https://' + domain + '/')));
  for (const id of ['projects', 'contact']) {
    await press(written.locator(`.pg-nav a[href="#pg-${id}"]`));
    assert.equal(new URL(page.url()).hash, '#pg-' + id);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'pg-' + id + '-title');
  }
  await page.keyboard.press('Escape');
  await written.waitFor({ state: 'detached' });
  await page.waitForFunction(() => !new URL(location.href).searchParams.has('view'));
  failures.push(...await page.evaluate(() => window.__zemanister.failures));
  assert.deepEqual(failures, []);
  // Check the legacy reader link in a normal visit, without the game flags above.
  const root = new URL('./', url);
  await page.goto(new URL('?view=page&utm_source=smoke#pg-contact', root).href, { waitUntil: 'commit' });
  await page.waitForURL(new URL('portfolio/?utm_source=smoke#contact', root).href);
  assert.equal(await page.locator('#projects article').count(), projects.length);
  const gameAssets = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(r => /\/(?:rapier|main)-[\w-]+\.js|\.wasm(?:$|\?)/.test(r.name)).map(r => r.name));
  assert.deepEqual(gameAssets, []);
  await page.close();

  // Development uses the embedded engine. On a production build, losing the
  // separate binary must still leave the written portfolio usable.
  if (hasBinary && !values.mobile) {
    const offline = await browser.newPage();
    offline.on('pageerror', error => failures.push(error.message));
    await offline.route('**/*.wasm', route => route.abort());
    await offline.goto(root.href);
    await offline.getByText('The 3D world could not start', { exact: false }).waitFor();
    assert.equal(await offline.locator('#pg-projects .pg-project').count(), projects.length);
    assert.ok(await offline.locator('#pg-contact a[href^="mailto:"]').count());
    assert.deepEqual(failures, []);
    await offline.close();
  }

  const reader = await browser.newPage({ javaScriptEnabled: false, viewport: values.mobile
    ? { width: 390, height: 844 } : { width: 1280, height: 720 } });
  await reader.goto(root.href);
  await reader.locator('#boot-page-link').click();
  await reader.waitForURL(new URL('portfolio/', root).href);
  assert.equal(await reader.locator('#projects article').count(), projects.length);
  assert.ok(await reader.locator('#contact a[href^="mailto:"]').isVisible());
  assert.equal((await reader.goto(new URL('missing-project/', root).href)).status(), 404);
  console.log('[demos]', values.mobile ? 'mobile' : 'desktop', projects.length, 'project pads, dwll.ai, menu and portfolio access passed.');
} finally {
  await browser.close();
}
