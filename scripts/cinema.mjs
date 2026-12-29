/**
 * Check the live WebGL passes, including their actual render targets. Run on
 * an isolated server with node scripts/cinema.mjs --url http://localhost:5191/ --out /tmp/cinema
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values } = parseArgs({ options: { url: { type: 'string' }, out: { type: 'string' } } });
assert.ok(values.url && new URL(values.url).port !== '5173', 'Use --url with an isolated test server');
const url = new URL(values.url);
for (const key of ['aa', 'nofx', 'motion', 'zone']) url.searchParams.delete(key);
for (const [key, value] of Object.entries({ autostart: 1, mute: 1, q: 'high', adaptive: 1 })) url.searchParams.set(key, value);
if (values.out) mkdirSync(values.out, { recursive: true });

// Observe the textures actually bound by the game, independent of the debug
// module graph. This works with both a source server and a production build.
function watch() {
  const { ctx } = window.__zemanister;
  const { renderer, quality } = ctx;
  const probe = window.cinemaProbe = { frame: {}, pressure: false };
  // Drive budget transitions explicitly. Headless frame timing must not
  // change the requested test resolutions in the middle of a capture.
  quality.resolution.observe = () => false;
  quality.resolution.reset();
  Object.defineProperty(quality, 'pressure', { get: () => probe.pressure, configurable: true });
  window.dispatchEvent(new Event('resize'));
  const render = renderer.render;
  renderer.render = function (object, camera) {
    const target = this.getRenderTarget();
    const material = object.material;
    if (object === ctx.scene && camera === ctx.camera) {
      const sea = ctx.scene.getObjectByName('water:earth:sea');
      if (sea && probe.skipSSR) sea.material.uniforms.uTrace.value = false;
      const p = camera.projectionMatrix.elements;
      probe.frame = {
        width: target?.width, height: target?.height, samples: target?.samples,
        depth: target?.depthTexture?.isDepthTexture && target.resolveDepthBuffer,
        jitter: [p[8], p[9]], ambient: false, resolve: false,
        ssr: !!sea?.material.uniforms.uTrace.value,
      };
    } else if (material?.name === 'CinematicDepth') {
      probe.frame.ambient = true;
      probe.frame.sun = material.uniforms.uSun.value.toArray();
      probe.frame.rays = material.uniforms.uRays.value;
    } else if (material?.name?.startsWith('BloomComposite')) {
      const u = material.uniforms;
      probe.frame.fxaa = material.name.endsWith('Smoothed');
      probe.frame.blur = u.uShutter.value;
      probe.frame.useHistory = u.uAccumulate.value;
      probe.frame.inlineDetail = u.uInlineDetail.value;
      probe.frame.record = u.uRecord.value;
      probe.frame.output = target && [target.width, target.height];
      probe.frame.feedback = target !== null && u.tHistory.value === target.texture;
    } else if (material?.name === 'CinematicResolve') {
      probe.frame.resolve = target === null;
      probe.frame.detail = material.uniforms.uDetail.value;
    }
    const result = render.call(this, object, camera);
    if (probe.readSun && material?.name === 'CinematicResolve' && probe.frame.sun) {
      const gl = this.getContext();
      const [u, v] = probe.frame.sun;
      const pixel = new Uint8Array(4);
      gl.readPixels(Math.floor(u * gl.drawingBufferWidth), Math.floor(v * gl.drawingBufferHeight), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      probe.pixel = Array.from(pixel);
      probe.readSun = false;
    }
    return result;
  };
}

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1, reducedMotion: 'no-preference',
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || /GL_INVALID|Shader Error|post-processing|incomplete framebuffer/i.test(m.text())) errors.push(m.text());
  });
  const frames = async (n = 4) => {
    const result = await page.evaluate(async count => {
      const z = window.__zemanister;
      for (let i = 0; i < count; i++) await z.renderStats();
      const gl = z.ctx.renderer.getContext();
      return { ...window.cinemaProbe.frame, gl: gl.getError(), failures: z.failures };
    }, n);
    assert.deepEqual(errors, []);
    assert.deepEqual(result.failures, []);
    assert.equal(result.gl, 0);
    assert.ok(!result.feedback, 'history must never sample the active target');
    return result;
  };
  const shot = async name => {
    if (values.out) await page.screenshot({ path: join(values.out, name + '.png') });
  };
  const load = async () => {
    await page.goto(url.href);
    await page.waitForFunction(() => {
      const z = window.__zemanister;
      return z?.ready && z.ctx.state.started && z.state().rover.grounded;
    }, null, { timeout: 90000 });
    await page.evaluate(watch);
    return frames(6);
  };
  const first = await load();
  assert.deepEqual([first.width, first.height], [1600, 1000], 'render the scene at the full adaptive canvas size');
  assert.deepEqual(first.output, [1600, 1000]);
  assert.ok(first.depth && first.ambient && first.resolve && first.fxaa && !first.samples);
  assert.ok(first.jitter.some(v => v !== 0) && first.useHistory > 0, JSON.stringify(first));
  assert.ok(first.detail > 0 && first.detail < 1 && first.inlineDetail === 0);
  const second = await frames(1);
  assert.ok(second.jitter.some(v => v !== 0));
  await page.waitForTimeout(800);
  await shot('temporal');
  console.log('[cinema] Adaptive 1600×1000 at 1:1', first);

  // Hold the close rover view through all four camera offsets. Text strokes
  // should stay on the same pixels even as adjacent world geometry moves.
  await page.evaluate(() => window.__zemanister.look({ x: 0, y: 2.85, z: 13.25 }, { x: 0, y: 2.85, z: -19 }));
  await frames(6);
  const signs = await page.evaluate(async () => {
    const z = window.__zemanister;
    const { camera, scene, renderer } = z.ctx;
    const gl = renderer.getContext();
    const screens = ['marquee', 'welcome-screen', 'how-to-screen'].map(name => {
      const obj = scene.getObjectByName(name);
      const mesh = name === 'marquee' ? obj.children[0] : obj;
      const centre = mesh.getWorldPosition(camera.position.clone()).project(camera);
      const x = Math.round((centre.x + 1) * gl.drawingBufferWidth / 2) - 64;
      const y = Math.round((centre.y + 1) * gl.drawingBufferHeight / 2) - 32;
      return { name, x, y, previous: null, strokes: 0, shifted: 0 };
    });
    for (let frame = 0; frame < 4; frame++) {
      await z.renderStats();
      for (const s of screens) {
        const pixels = new Uint8Array(128 * 64 * 4);
        gl.readPixels(s.x, s.y, 128, 64, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        for (let i = 0; i < pixels.length; i += 4) {
          if (!s.previous && pixels[i] > 145) s.strokes++;
          if (s.previous && Math.abs(pixels[i] - s.previous[i]) > 30) s.shifted++;
        }
        s.previous = pixels;
      }
    }
    return screens.map(({ name, strokes, shifted }) => ({ name, strokes, shifted }));
  });
  console.log('[cinema] Landing screens over four samples', signs);
  for (const s of signs) {
    assert.ok(s.strokes > 100, s.name + ' should have bright lettering');
    assert.ok(s.shifted < 0.1 * s.strokes, s.name + ' text moved under temporal sampling');
  }
  await shot('landing-screens');
  // The gate is a hologram. A close camera must see through it, even though
  // an opaque panel writes depth to keep lights behind it off the lettering.
  const gateAt = async distance => page.evaluate(async d => {
    const z = window.__zemanister;
    const gate = z.ctx.scene.getObjectByName('marquee');
    const target = gate.getWorldPosition(z.ctx.camera.position.clone());
    z.look(target.clone().setZ(target.z + d), target);
    for (let i = 0; i < 4; i++) await z.renderStats();
    const face = gate.children[0];
    return { visible: face.visible, fade: face.material.blendAlpha, depth: face.material.depthWrite };
  }, distance);
  assert.deepEqual(await gateAt(10), { visible: true, fade: 1, depth: true });
  const midway = await gateAt(6);
  assert.ok(midway.visible && midway.fade > 0 && midway.fade < 1 && !midway.depth);
  assert.equal((await gateAt(2)).visible, false);

  // Offset the sun from the optical axis to reveal both the flare and ghosts.
  await page.evaluate(() => window.__zemanister.look({ x: 0, y: 14, z: 24 }, { x: 92, y: 53, z: 22 }));
  const phase = async (value, name) => {
    await page.evaluate(p => window.__zemanister.ctx.events.emit('sky:eclipse', { phase: p }), value);
    await frames(7);
    await page.evaluate(() => { window.cinemaProbe.readSun = true; });
    const state = await frames(2);
    const data = await page.evaluate(() => {
      const z = window.__zemanister;
      return { ...z.systems.sky.debug.eclipse, intensity: z.ctx.sky.light.sunIntensity, pixel: window.cinemaProbe.pixel };
    });
    await shot(name);
    console.log('[cinema]', name, data);
    return { ...data, sun: state.sun };
  };
  const clear = await phase(0, 'sun');
  const partial = await phase(0.39, 'partial');
  const total = await phase(0.5, 'eclipse');
  assert.ok(clear.sun[2] > 0.99 && total.sun[2] === 0);
  assert.equal(clear.coverage, 0);
  assert.ok(partial.coverage > 0 && partial.coverage < 1);
  assert.equal(total.coverage, 1);
  assert.ok(clear.intensity > partial.intensity && total.intensity < 0.1 * clear.intensity);
  assert.ok(clear.pixel[0] > 190 && total.pixel[0] < 100, 'the eclipse must hide the rendered disc');
  await page.evaluate(() => {
    const z = window.__zemanister;
    z.ctx.events.emit('sky:eclipse', { seconds: 15 });
    z.look();
  });
  await frames(5);
  assert.ok(await page.evaluate(() => window.__zemanister.systems.sky.debug.eclipse.phase > 0));
  await page.evaluate(() => window.__zemanister.ctx.events.emit('sky:eclipse', { phase: 0 }));

  // Exercise pressure without resizing, then several rapid reallocations.
  for (const [width, height, pressure] of [[1600, 1000, true], [960, 540, false], [1280, 720, true], [1280, 800, false]]) {
    await page.evaluate(on => { window.cinemaProbe.pressure = on; }, pressure);
    await page.setViewportSize({ width, height });
    const frame = await frames(3);
    assert.deepEqual([frame.width, frame.height], [width, height]);
    assert.equal(frame.ambient, !pressure);
    assert.equal(frame.record, !pressure);
    assert.equal(frame.resolve, !pressure);
    if (pressure) {
      assert.ok(frame.inlineDetail > 0);
      assert.equal(frame.blur, 0);
      assert.equal(frame.useHistory, 0);
      assert.deepEqual(frame.jitter, [0, 0]);
    } else assert.deepEqual(frame.output, [width, height]);
  }
  console.log('[cinema] Pressure and resize recovery passed');

  // The fishing village streams in around the rover. View the pier from the
  // water, with the pilings and boats available to reflected rays.
  assert.ok(await page.evaluate(() => window.__zemanister.teleport('shore')));
  await page.waitForFunction(() => {
    const s = window.__zemanister.state();
    return s.zone === 'shore' && !s.loading && !s.travelling;
  });
  assert.ok(await page.evaluate(() => window.__zemanister.teleport({ x: -116, z: -1004 })));
  await page.waitForFunction(() => !!window.__zemanister.ctx.scene.getObjectByName('earth-jetty'));
  await page.evaluate(() => window.__zemanister.look({ x: -156, y: 1.6, z: -992 }, { x: -142, y: 0.45, z: -1005 }));
  await frames(12);
  await shot('shore');
  const change = await page.evaluate(async () => {
    const z = window.__zemanister;
    const probe = window.cinemaProbe;
    const gl = z.ctx.renderer.getContext();
    const width = gl.drawingBufferWidth;
    const height = Math.floor(gl.drawingBufferHeight / 2);
    const captures = [];
    function read(skip) {
      probe.skipSSR = skip;
      // The photo API draws synchronously at dt=0 and then encodes asynchronously.
      // Both images are taken before the next simulation tick with jitter disabled.
      captures.push(z.photo.capture());
      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return { trace: probe.frame.ssr, pixels };
    }
    const on = read(false);
    const off = read(true);
    probe.skipSSR = false;
    await Promise.all(captures);
    let changed = 0;
    for (let i = 0; i < on.pixels.length; i += 4) {
      if (Math.abs(on.pixels[i] - off.pixels[i]) + Math.abs(on.pixels[i + 1] - off.pixels[i + 1])
        + Math.abs(on.pixels[i + 2] - off.pixels[i + 2]) > 8) changed++;
    }
    return { changed, on: on.trace, off: off.trace, error: gl.getError() };
  });
  console.log('[cinema] Shore SSR comparison', change);
  assert.ok(change.on && !change.off && change.error === 0 && change.changed > 20, JSON.stringify(change));
  await frames();

  url.searchParams.set('adaptive', '0');
  url.searchParams.set('motion', 'reduced');
  const manual = await load();
  assert.ok(manual.samples === 4 && manual.depth && !manual.fxaa && manual.ambient, JSON.stringify(manual));
  assert.deepEqual(manual.jitter, [0, 0]);
  assert.ok(manual.blur === 0 && manual.rays === 0 && manual.useHistory === 0);
  assert.ok(manual.detail > 0 && manual.inlineDetail === 0);
  await shot('msaa');
  await frames();
  assert.deepEqual(errors, []);
  console.log('[cinema] High nonadaptive MSAA and reduced motion passed');
} finally {
  await browser.close();
}
