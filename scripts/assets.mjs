#!/usr/bin/env node
/**
 * Snapshot the selected view on an existing test server. Examples:
 *   node scripts/assets.mjs --url http://localhost:5191/
 *   node scripts/assets.mjs --url http://localhost:5191/ --quality medium --worlds moon,earth --out /tmp/assets.json
 *
 * A list of worlds visits each home spawn in one session. Estimated memory includes all
 * visited worlds still in the scene. Draw calls and triangles cover only the sampled frame.
 * Exit 1 for a failed check, 2 for a harness failure. Texture advice alone does not fail.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const mib = (bytes) => `${(bytes / 1048576).toFixed(1)} MiB`;

function print(report) {
  const { world, tier, frame, budget, bytes, counts, largest, warnings, errors } = report;
  console.log(`[${world} ${tier}] ${frame.calls}/${budget.calls} calls, ${frame.triangles}/${budget.triangles} triangles`);
  console.log(`  scene ~${mib(bytes.total)}  geometry ${mib(bytes.geometry)}  textures ${mib(bytes.textures)} (${mib(bytes.mipmaps)} mips)`);
  console.log(`  ${counts.meshes} objects, ${counts.instancedMeshes} batches, ${counts.instances} instances, ${counts.materials} materials, ${counts.textures} textures`);
  for (const category of ['geometries', 'textures']) {
    const top = largest[category].slice(0, 3).map((row) => `${row.name} ${mib(row.bytes)}`);
    if (top.length) console.log(`  ${category}  ${top.join(', ')}`);
  }
  for (const warning of warnings.slice(0, 4)) console.log(`  WARN  ${warning}`);
  if (warnings.length > 4) console.log(`  +${warnings.length - 4} more warnings (use --out for details)`);
  for (const error of errors) console.error(`  FAIL  ${error}`);
}

async function snapshot({ world, timeout }) {
  const z = window.__zemanister;
  const { worlds, terrain, stream } = z.ctx;
  if (world) {
    if (!(await worlds.load(world))) throw new Error(`Could not load ${world}`);
    const { center } = terrain.of(world);
    const def = worlds.at(center.x, center.z);
    if (def.id !== world || !(await z.teleport(def.home))) throw new Error(`Could not enter ${world}`);
  }
  // Allow the camera to settle and the stream to build around the spawn, as in perf.mjs.
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const start = performance.now();
  for (let i = 0; i < 20; i++) await frame();
  for (;;) {
    const { waiting, sitesWaiting } = stream.stats();
    if (!worlds.settling && !waiting && !sitesWaiting) break;
    if (performance.now() - start > Math.min(8000, timeout)) break;
    await frame();
  }
  await z.renderStats();
  const report = z.assets();
  if (world && report.world !== world) report.errors.push(`Expected ${world}, arrived on ${report.world}`);
  if (report.frame.calls === 0) report.errors.push('No frame drawn');
  return report;
}

async function run() {
  const { values } = parseArgs({ options: {
    url: { type: 'string' }, quality: { type: 'string' }, worlds: { type: 'string' },
    out: { type: 'string' }, timeout: { type: 'string', default: '90000' },
  } });
  if (!values.url) throw new Error('Give the test server with --url');
  const url = new URL(values.url);
  if (url.port === '5173') throw new Error('Port 5173 is the live preview. Give a test server with --url');
  const tier = values.quality ?? url.searchParams.get('q') ?? 'high';
  if (!['high', 'medium', 'low'].includes(tier)) throw new Error('Expected --quality high, medium or low');
  const timeout = Number(values.timeout);
  if (!Number.isFinite(timeout) || timeout <= 0) throw new Error('Expected a positive --timeout in milliseconds');
  const worlds = values.worlds?.split(',').map((id) => id.trim()).filter(Boolean) ?? [null];
  if (!worlds.length) throw new Error('Expected one or more worlds');
  url.searchParams.set('q', tier);
  url.searchParams.set('mute', '1');
  url.searchParams.set('autostart', '1');
  const browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const errors = new Set();
    const reports = [];
    page.on('pageerror', (error) => errors.add(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' && /webgl|shader/i.test(message.text())) errors.add(message.text());
    });
    await page.goto(url.href, { timeout });
    await page.waitForFunction(() => {
      const z = window.__zemanister;
      return z?.ready && z.ctx.state.started && !z.ctx.worlds.loading && !z.ctx.state.transit;
    }, null, { timeout });
    let previous = 0;
    for (const world of worlds) {
      let timer;
      try {
        const report = await Promise.race([
          page.evaluate(snapshot, { world, timeout }),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Snapshot timed out')), timeout); }),
        ]);
        const failures = await page.evaluate((from) => window.__zemanister.failures.slice(from), previous);
        previous += failures.length;
        report.errors.push(...failures, ...errors);
        errors.clear();
        if (report.tier !== tier) report.errors.push(`Expected quality ${tier}, got ${report.tier}`);
        print(report);
        reports.push(report);
        if (report.errors.length) process.exitCode = 1;
      } finally {
        clearTimeout(timer);
      }
    }
    if (values.out) {
      mkdirSync(dirname(values.out), { recursive: true });
      writeFileSync(values.out, JSON.stringify(reports, null, 2) + '\n');
    }
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(`assets.mjs: ${error.message}`);
  process.exitCode = 2;
});
