#!/usr/bin/env node
/**
 * Exercise the Archive through Tools on a running test server. Captures use the
 * browser's real canvas encoder and temporary downloads, never the share sheet.
 *   node scripts/archive.mjs --url http://localhost:5191/ [--out /tmp/archive]
 */
import assert from 'node:assert/strict';
import { mkdirSync, statSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values } = parseArgs({ options: { url: { type: 'string' }, out: { type: 'string' } } });
if (!values.url || new URL(values.url).port === '5173') throw new Error('Use --url with a test port other than 5173');
const url = new URL(values.url);
url.searchParams.set('autostart', '1');
url.searchParams.set('mute', '1');
if (!url.searchParams.has('q')) url.searchParams.set('q', 'medium');
if (values.out) mkdirSync(values.out, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(15000);
  const panel = page.locator('#tools .arc');
  const section = (name) => panel.locator('[data-archive="' + name + '"]').click();
  const action = (name) => panel.locator('[data-archive-action="' + name + '"]');
  const snap = async (name) => {
    if (values.out) await page.screenshot({ path: values.out + '/' + name + '.png' });
  };
  async function open() {
    await page.keyboard.press('t');
    await page.locator('[data-tool="archive"]').click();
    await panel.locator('canvas').waitFor();
  }
  async function download(actionName, pattern) {
    const [file] = await Promise.all([page.waitForEvent('download'), action(actionName).click()]);
    assert.match(file.suggestedFilename(), pattern);
    const bytes = statSync(await file.path()).size;
    assert.ok(bytes > 1000, 'Expected encoded media data');
    return bytes;
  }
  await page.goto(url.href, { timeout: 90000 });
  await page.waitForFunction(() => {
    const z = window.__zemanister;
    return z?.ready && z.ctx.state.started && z.systems.expedition?.debug.archive;
  }, null, { timeout: 90000 });
  await page.evaluate(() => window.__zemanister.drive({ throttle: 1, boost: true }));
  await page.waitForFunction(() => window.__zemanister.systems.expedition.debug.archive.samples >= 24);
  await page.evaluate(() => window.__zemanister.drive(null));
  await open();
  await page.waitForFunction(() => document.querySelector('#tools .arc-view')?.width > 960);
  const pixels = await panel.locator('canvas').evaluate(c => ({
    width: c.width,
    height: c.height,
    visible: Math.min(c.clientWidth, c.clientHeight * 960 / 500) * devicePixelRatio,
  }));
  assert.ok(Math.abs(pixels.width - pixels.visible) <= 1 && pixels.width <= 1920);
  assert.ok(pixels.width % 2 === 0 && pixels.height % 2 === 0);
  assert.equal(await page.evaluate(() => window.__zemanister.systems.expedition.debug.archive.highlights), 1);
  await action('play').click();
  await page.waitForFunction(() => document.querySelector('.arc input[type=range]').valueAsNumber > 0.3);
  await action('rotate').click();
  await action('lens').click();
  await snap('replay');
  await action('latest').click();
  const frame = await download('frame', /\.png$/);
  let trailer = 0, live = 0;
  if (await page.evaluate(() => typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream)) {
    await action('trailer').click();
    await action('save').waitFor();
    trailer = await download('save', /trailer\.(webm|mp4)$/);
    await action('clear').click();
    await action('record').click();
    await page.waitForFunction(() => {
      const z = window.__zemanister;
      return !z.ctx.state.paused && z.systems.expedition.debug.archive.recording;
    });
    await page.evaluate(() => window.__zemanister.drive({ throttle: 1, steer: 0.2 }));
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__zemanister.drive(null));
    await open(); // Pause ends the live recording early.
    live = await download('save', /drive\.(webm|mp4)$/);
    await action('clear').click();
    assert.equal(await page.evaluate(() => window.__zemanister.systems.expedition.debug.archive.videoBytes), 0);
  }
  await section('projects');
  const projects = await page.evaluate(() => window.__zemanister.ctx.content.projects);
  assert.equal(await panel.locator('[data-project]').count(), projects.length);
  await panel.locator('[data-project="zippo"]').click();
  await snap('lab');
  await panel.getByRole('button', { name: 'Rust engine', exact: true }).click();
  assert.equal(await page.evaluate(() => window.__zemanister.systems.expedition.debug.archive.connected), 1);
  assert.ok((await panel.innerText()).includes(projects.find((p) => p.id === 'zippo').summary));
  await section('museum');
  await panel.locator('.arc-timeline button').last().click();
  await snap('museum');
  await section('guide');
  await panel.getByRole('searchbox').fill('What is Cheeta?');
  await action('ask').click();
  assert.ok((await panel.innerText()).includes(projects.find((p) => p.id === 'cheeta').summary));
  await snap('guide');
  await panel.getByRole('button', { name: 'Next mission' }).click();
  await action('expedition').click();
  await page.locator('#tools[data-active="expedition"]').waitFor();
  assert.equal(await page.evaluate(() => window.__zemanister.systems.expedition.debug.archive.section), '');
  assert.deepEqual(await page.evaluate(() => window.__zemanister.failures), []);
  assert.deepEqual(errors, []);
  console.log('[archive] passed', { frame, trailer, live, projects: projects.length });
} finally {
  await browser.close();
}
