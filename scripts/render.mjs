/**
 * Drive the live renderer through all three tiers, a jump, a boost, a day sky
 * and the asteroid belt. Use the isolated server, e.g.
 * node scripts/render.mjs --url http://localhost:5191/ --out /tmp/frames --all
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values } = parseArgs({ options: { url: { type: 'string' }, out: { type: 'string' }, all: { type: 'boolean' } } });
assert.ok(values.url && new URL(values.url).port !== '5173', 'Use --url and a separate test server');
const url = new URL(values.url);
url.searchParams.set('autostart', '1');
url.searchParams.set('mute', '1');
url.searchParams.set('q', 'high');
if (values.out) mkdirSync(values.out, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || /GL_INVALID|Shader Error|post-processing|reflection probe/.test(m.text())) errors.push(m.text());
  });
  const shot = async (name) => {
    if (values.out) await page.screenshot({ path: join(values.out, name + '.png') });
  };
  const frames = (count = 3) => page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) await window.__zemanister.renderStats();
  }, count);
  await page.goto(url.href);
  await page.waitForFunction(() => window.__zemanister?.ready && window.__zemanister.state().rover.grounded);
  await frames();
  const initial = await page.evaluate(() => {
    const z = window.__zemanister;
    const { renderer, scene } = z.ctx;
    const hull = scene.getObjectByName('rover-hull');
    const coating = hull.geometry.getAttribute('aFinish');
    const roughness = new Set(), metals = new Set();
    for (let i = 0; i < coating.count; i++) {
      roughness.add(coating.getX(i));
      metals.add(coating.getY(i));
    }
    const target = scene.getObjectByName('sky-dome').material.uniforms.uNebula.value.renderTarget;
    const pixels = new Uint8Array(48 * 48 * 4);
    renderer.readRenderTargetPixels(target, Math.floor(target.width * 0.052), Math.floor(target.height * 0.34), 48, 48, pixels);
    const peak = Math.max(...pixels.filter((_, i) => i % 4 !== 3));
    return {
      finishes: [roughness.size, metals.size],
      hull: hull.castShadow && hull.receiveShadow && hull.material.isMeshStandardMaterial,
      peak, bakes: z.systems.sky.debug.nebula.bakes,
      composite: renderer.info.programs.some(p => p.name.startsWith('BloomComposite')),
    };
  });
  assert.deepEqual(errors, []);
  assert.ok(initial.hull && initial.finishes.every(n => n >= 4), JSON.stringify(initial));
  assert.ok(initial.peak > 50 && initial.bakes === 1 && initial.composite, JSON.stringify(initial));
  if (values.out) {
    await page.waitForTimeout(850); // let the start overlay fade
    await shot('landing');
    await page.evaluate(() => window.__zemanister.look({ x: 0, y: 11, z: 18 }, { x: 0, y: 18, z: -15 }));
    await frames();
    await shot('sky');
    await page.evaluate(() => window.__zemanister.look());
  }

  // Read the actual allocated shadow target after each tier change.
  for (const tier of ['medium', 'low', 'high']) {
    await page.evaluate(t => window.__zemanister.ctx.quality.set(t, false), tier);
    await frames();
    const s = await page.evaluate(() => {
      const z = window.__zemanister;
      const { lighting, nebula, clouds, atmosphere } = z.systems.sky.debug;
      return { adaptive: z.ctx.quality.adaptive, ...lighting, ...nebula, clouds, atmosphere, pmrem: !!z.ctx.scene.environment?.isPMREMTexture };
    });
    const sizes = s.adaptive ? { high: 2048, medium: 1536, low: 0 } : { high: 4096, medium: 2048, low: 0 };
    assert.equal(s.shadowResolution, sizes[tier]);
    assert.equal(s.pmrem, tier !== 'low');
    assert.equal(s.environment, s.pmrem);
    assert.equal(s.width, { high: 2048, medium: 1536, low: 1024 }[tier]);
    assert.ok(s.strength > 0.9);
    assert.equal(s.clouds.visible, false);
    assert.equal(s.atmosphere.strength, 0);
    assert.equal(s.clouds.steps, { high: 12, medium: 8, low: 5 }[tier]);
    if (tier === 'low') await shot('low');
  }
  await page.evaluate(() => window.__zemanister.cam(12, 4, 8));
  await frames();
  await page.evaluate(() => window.__zemanister.drive({ throttle: 1, boost: true }));
  await page.waitForFunction(() => {
    const jet = window.__zemanister.ctx.scene.getObjectByName('rover-boost-flare');
    return jet.visible && jet.isInstancedMesh && jet.count === 2 && jet.material.uniforms.uPower.value > 0.65;
  });
  await frames(7);
  await shot('boost');
  await page.evaluate(() => {
    window.__zemanister.drive(null);
    window.__zemanister.ctx.events.emit('action:hop');
  });
  await page.waitForFunction(() => {
    const jet = window.__zemanister.ctx.scene.getObjectByName('rover-hop-flare');
    return jet.visible && jet.isInstancedMesh && jet.count === 4 && jet.material.uniforms.uPower.value > 0;
  });
  await shot('lift');
  const visit = async (zone) => {
    assert.ok(await page.evaluate(id => {
      const z = window.__zemanister;
      z.cam();
      z.look();
      return z.teleport(id);
    }, zone));
    await page.waitForFunction(id => {
      const s = window.__zemanister.state();
      return s.zone === id && !s.loading && !s.travelling;
    }, zone);
    await frames(12);
  };
  await visit('shore');
  assert.equal(await page.evaluate(() => window.__zemanister.systems.sky.debug.nebula.strength), 0);
  await shot('day');
  const coast = () => page.evaluate(() => {
    const z = window.__zemanister;
    const { clouds, atmosphere, grade } = z.systems.sky.debug;
    const uniforms = name => z.ctx.scene.getObjectByName(name).material.uniforms;
    const sea = uniforms('water:earth:sea');
    const volume = uniforms('sky-clouds').uCloud.value;
    return {
      clouds, atmosphere, grade, reduced: z.ctx.reducedMotion,
      depth: volume.isData3DTexture && volume.image.depth,
      ripple: sea.uRipples.value?.generateMipmaps && sea.uRipples.value === uniforms('earth-wave').uRipples.value,
      time: sea.uTime.value,
    };
  });
  const water = await coast();
  assert.ok(water.clouds.visible && water.depth > 1 && water.atmosphere.strength > 0);
  assert.ok(water.ripple && water.grade.temperature < 0);
  const look = async (eye, target, name) => {
    await page.evaluate(([position, aim]) => window.__zemanister.look(position, aim), [eye, target]);
    await frames();
    await shot(name);
  };
  await look({ x: 0, y: 7, z: -870 }, { x: 0, y: 22, z: -915 }, 'clouds');
  await look({ x: 6, y: 5, z: -860 }, { x: 36, y: 0, z: -846 }, 'sea');
  const later = await coast();
  assert.equal(later.time === water.time, water.reduced);
  assert.ok(water.clouds.bakes > 0 && water.clouds.width > 0);
  assert.equal(later.clouds.bakes, water.clouds.bakes, 'steady clouds must reuse optical depth');
  assert.equal(later.clouds.offsetX === water.clouds.offsetX, water.reduced);
  assert.equal(later.atmosphere.profiles, water.atmosphere.profiles);
  if (values.out) {
    await page.evaluate(() => {
      const z = window.__zemanister;
      z.look({ x: -12, y: 4, z: -867 }, { x: 5, y: 3, z: -835 });
      z.systems['earth:wave'].debug.start({ lands: 8, force: true });
    });
    await page.waitForFunction(() => {
      const z = window.__zemanister;
      const w = z.systems['earth:wave'].debug;
      return w.crest <= 168 && w.height > 1 && z.ctx.scene.getObjectByName('earth-wave').visible;
    });
    await shot('breaker');
    await page.evaluate(() => window.__zemanister.systems['earth:wave'].debug.settle());
  }
  await visit('commons');
  assert.equal(await page.evaluate(() => window.__zemanister.systems.sky.debug.clouds.visible), false);
  const before = await page.evaluate(() => {
    const z = window.__zemanister;
    const debug = z.systems['ceres:hop-rocks'].debug;
    const belt = z.ctx.scene.getObjectByName('ceres-hop-strays');
    const [a] = debug.strays().at.sort((a, b) => b.radius - a.radius);
    z.look({ x: a.x - 1.2 * a.radius, y: a.y - 1.1 * a.radius, z: a.z + 4.4 * a.radius }, a);
    return {
      batch: belt.isInstancedMesh && belt.count === debug.strays().count && belt.geometry.getAttribute('tumble').isInstancedBufferAttribute,
      version: belt.instanceMatrix.version,
      bakes: z.systems.sky.debug.nebula.bakes,
    };
  });
  assert.ok(before.batch);
  assert.equal(before.bakes, 4);
  await frames(16);
  await shot('belt');
  assert.equal(await page.evaluate(() => window.__zemanister.ctx.scene.getObjectByName('ceres-hop-strays').instanceMatrix.version), before.version);
  if (values.all) {
    for (const zone of ['base', 'dawnline', 'cinder', 'stormwatch', 'ringside', 'tiltyard', 'gale', 'farpost', 'roundhouse', 'horizon']) {
      await visit(zone);
      await shot(zone);
      const sky = await page.evaluate(() => {
        const { atmosphere, grade, clouds } = window.__zemanister.systems.sky.debug;
        return { atmosphere, grade, clouds };
      });
      const cloudy = ['base', 'cinder', 'stormwatch', 'tiltyard', 'gale'].includes(zone);
      assert.equal(sky.clouds.visible, cloudy, zone);
      assert.equal(sky.atmosphere.strength > 0, cloudy || zone === 'farpost', zone);
      if (zone === 'base') {
        assert.ok(sky.grade.temperature > 0);
        await look({ x: 2982, y: -4, z: -136 }, { x: 2978, y: -3, z: -150 }, 'erosion');
      }
      assert.deepEqual(errors, []);
      console.log('[render]', zone, 'ok');
    }
  }
  assert.deepEqual(await page.evaluate(() => window.__zemanister.failures), []);
  assert.deepEqual(errors, []);
  console.log('[render] Passed HDR pipeline, atmosphere, clouds, grading, waves, lighting, all tiers, rover and asteroid instancing');
} finally {
  await browser.close();
}
