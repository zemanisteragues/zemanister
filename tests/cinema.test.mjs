import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { runnerImport } from 'vite';

const { module: { CinemaPass } } = await runnerImport('./src/render/cinema.ts', { configFile: false });
const { module: { createEclipse, obscuration } } = await runnerImport('./src/world/sky/eclipse.ts', { configFile: false });

test('the crossing darkens by disc overlap and leaves eclipses out of space and sunless skies', () => {
  const sun = new THREE.Vector3(0.7, 0.5, 0.3).normalize();
  const transit = createEclipse(sun, false);
  assert.equal(transit.apply(2, 0), 0);
  assert.equal(transit.disc.w, 0);
  transit.start({ seconds: 20 });
  transit.update(5, true);
  const partial = transit.apply(2, 0);
  assert.ok(partial > 0 && partial < 1);
  assert.ok(Math.abs(transit.apply(2, 0.5) - partial / 2) < 1e-10);
  transit.update(5, true);
  assert.equal(transit.apply(2, 0), 1);
  assert.ok(sun.distanceTo(new THREE.Vector3().copy(transit.disc)) < 1e-8);
  assert.equal(transit.apply(2, 1), 0);
  assert.equal(transit.apply(0, 0), 0);
  transit.update(5, true);
  assert.ok(Math.abs(transit.apply(2, 0) - partial) < 1e-10);
  transit.update(5, true);
  assert.equal(transit.apply(2, 0), 0);
  assert.equal(transit.debug.moving, false);
  for (let i = 1; i <= 300; i++) assert.ok(obscuration(i / 100) <= obscuration((i - 1) / 100));
});

test('fixed phases stay put and reduced motion never starts a periodic crossing', () => {
  const sun = new THREE.Vector3(1, 0, 0);
  const normal = createEclipse(sun, false);
  normal.update(600, true);
  assert.ok(normal.debug.moving);
  normal.start({ phase: 0.4 });
  normal.update(900, true);
  assert.equal(normal.debug.phase, 0.4);
  const reduced = createEclipse(sun, true);
  reduced.update(900, true);
  assert.equal(reduced.debug.phase, 0);
  reduced.start({});
  assert.equal(reduced.apply(2, 0), 1);
  assert.equal(reduced.debug.moving, false);
  reduced.start({ phase: 0 });
  assert.equal(reduced.apply(2, 0), 0);
});

function setup() {
  const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.2, 1800);
  const ctx = {
    camera, canvas: new EventTarget(),
    quality: { adaptive: true, scale: 1, sharpness: 2, settings: { tier: 'high' } },
    state: {}, worlds: { shown: 'earth' }, reducedMotion: false,
  };
  const fx = new CinemaPass(ctx);
  const buffer = new THREE.WebGLRenderTarget(1280, 720);
  buffer.depthTexture = new THREE.DepthTexture(1280, 720);
  fx.configure(1280, 720, true);
  const frame = () => {
    fx.begin(1 / 60, buffer);
    if (fx.output) fx.present({ render() {}, setRenderTarget() {} }, null);
    fx.finish();
  };
  return { ctx, fx, buffer, frame };
}

test('temporal history alternates, leaves camera projection alone after drawing, and rejects cuts', () => {
  const { ctx, fx, buffer, frame } = setup();
  const projection = ctx.camera.projectionMatrix.clone();
  const inverse = ctx.camera.projectionMatrixInverse.clone();
  fx.begin(1 / 60, buffer);
  assert.ok(!projection.equals(ctx.camera.projectionMatrix));
  assert.equal(fx.uniforms.uAccumulate.value, 0);
  assert.equal(fx.uniforms.tDepth.value, buffer.depthTexture);
  const first = fx.output;
  fx.present({ render() {}, setRenderTarget() {} }, null);
  fx.finish();
  assert.ok(projection.equals(ctx.camera.projectionMatrix));
  assert.ok(inverse.equals(ctx.camera.projectionMatrixInverse));
  frame();
  assert.ok(fx.debug.temporal && fx.debug.reflections && fx.debug.blur);
  assert.ok(fx.uniforms.uAccumulate.value > 0);
  assert.equal(fx.uniforms.tHistory.value, first.texture);
  assert.ok(fx.uniforms.uToPrevious.value.elements.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-8));
  ctx.camera.position.x += 10;
  frame();
  assert.equal(fx.uniforms.uAccumulate.value, 0);
  assert.equal(fx.debug.reflections, false);
  ctx.worlds.shown = 'mars';
  frame();
  assert.equal(fx.uniforms.uAccumulate.value, 0);
  ctx.canvas.dispatchEvent(new Event('webglcontextrestored'));
  frame();
  assert.equal(fx.uniforms.uAccumulate.value, 0);
  fx.dispose();
  buffer.dispose();
});

test('temporal samples stay within a quarter pixel and history matches the drawing buffer', () => {
  const { ctx, fx, buffer } = setup();
  for (const [w,h] of [[1600, 1000], [1918, 1198], [1280, 720]]) {
    buffer.setSize(w, h);
    fx.configure(w, h, true);
    for (let i = 0; i < 4; i++) {
      fx.begin(1/60, buffer);
      const p = ctx.camera.projectionMatrix.elements;
      assert.ok(Math.max(Math.abs(p[8] * w), Math.abs(p[9] * h)) / 2 <= 0.25);
      assert.deepEqual([fx.output.width, fx.output.height], [w,h]);
      assert.ok(fx.uniforms.uAccumulate.value < 0.6);
      fx.present({ render() {}, setRenderTarget() {} }, null);
      fx.finish();
    }
  }
  fx.dispose();
  buffer.dispose();
});

test('budget pressure cuts extra draws and motion controls leave a stable camera', () => {
  const { ctx, fx, buffer, frame } = setup();
  frame();
  ctx.quality.pressure = true;
  frame();
  assert.ok(!fx.enabled && !fx.output && !fx.debug.reflections);
  ctx.quality.pressure = false;
  ctx.quality.scale = 0.65;
  frame();
  assert.equal(fx.enabled, false);
  ctx.quality.scale = 1;
  ctx.reducedMotion = true;
  frame();
  frame();
  assert.ok(fx.enabled && !fx.debug.temporal && !fx.debug.blur);
  ctx.reducedMotion = false;
  ctx.state.photo = true;
  frame();
  assert.ok(!fx.debug.temporal && !fx.debug.blur);
  fx.begin(0, buffer);
  assert.ok(fx.debug.reflections && !fx.debug.temporal && !fx.debug.blur);
  fx.finish();
  ctx.state.photo = false;
  ctx.quality.settings.tier = 'medium';
  frame();
  assert.ok(fx.enabled && !fx.output && !fx.debug.temporal);
  ctx.quality.settings.tier = 'low';
  frame();
  assert.ok(!fx.enabled && !fx.output);
  fx.dispose();
  buffer.dispose();
});

test('extra pixels keep temporal history and exactly one sharpness filter runs on either path', () => {
  const { ctx, fx, buffer } = setup();
  buffer.setSize(2224, 1390);
  fx.configure(buffer.width, buffer.height, true);
  for (const tier of ['high', 'medium']) {
    ctx.quality.settings.tier = tier;
    for (const level of [0, 1, 2]) {
      ctx.quality.sharpness = level;
      fx.begin(1 / 60, buffer);
      assert.equal(!!fx.output, tier === 'high');
      assert.equal(fx.uniforms.uInlineDetail.value > 0, tier === 'medium' && level > 0);
      if (fx.output) fx.present({ setRenderTarget() {}, render(quad) {
        assert.equal(quad.material.uniforms.uDetail.value > 0, level > 0);
      } }, null);
      fx.finish();
    }
  }
  fx.dispose();
  buffer.dispose();
});
