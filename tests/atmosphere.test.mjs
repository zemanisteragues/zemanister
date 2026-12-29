import assert from 'node:assert/strict';
import test from 'node:test';
import { DataUtils } from 'three';
import { runnerImport } from 'vite';

const { module: { createAtmosphere, createClouds, cloneLook, lookOf, mixLook, spaceNear } } =
  await runnerImport('./tests/game.mjs', { configFile: false });

test('the sky integrates a profile once, accounts for slant depth, and fades to vacuum', () => {
  const air = createAtmosphere();
  const { uAirTable: { value: table }, uAirRows: { value: rows } } = air.uniforms;
  air.setLook('moon', 'moon', 0);
  assert.equal(air.debug.profiles, 0);
  assert.equal(air.debug.strength, 0);
  air.setLook('earth', 'space', 0);
  const strength = air.debug.strength;
  const version = table.version;
  assert.ok(strength > 0);
  const { width, height, data } = table.image;
  const base = Math.floor(rows.x * height) * width;
  const at = (x, component) => DataUtils.fromHalfFloat(data[4 * (base + x) + component]);
  assert.ok(at(0, 0) > at(width - 1, 0), 'more air on a grazing ray');
  assert.ok(at(width - 1, 2) > at(width - 1, 0), 'blue zenith on Earth');
  assert.ok(at(width, 0) > 0 && at(width * 2 - 1, 0) > 0, 'particle scattering in the second row');
  air.setLook('earth', 'space', 0.5);
  assert.equal(air.debug.strength, strength / 2);
  air.setWeather(1);
  assert.equal(air.debug.strength, 0);
  air.setLook('earth', 'space', 1);
  assert.equal(air.debug.strength, 0);
  air.setLook('space', 'earth', 1);
  assert.equal(air.debug.strength, strength);
  assert.equal(table.version, version);
  air.setLook('earth', 'mars', 0.5);
  assert.equal(air.debug.profiles, 2);
  assert.ok(rows.x !== rows.y && rows.z > 0 && rows.w > 0);
  air.dispose();
});

test('the grade blends with the sky and returns to the open-space look', () => {
  const from = lookOf('mars');
  const to = spaceNear('mars');
  const blend = cloneLook(from);
  mixLook(from, to, 0.4, blend);
  for (const key of ['temperature', 'contrast', 'exposure', 'saturation']) {
    assert.ok(Math.abs(blend[key] - (from[key] * 0.6 + to[key] * 0.4)) < 1e-7);
  }
  mixLook(from, to, 1, blend);
  assert.equal(blend.temperature, 0);
  assert.equal(blend.exposure, 0);
  assert.ok(lookOf('mars').temperature > 0 && lookOf('neptune').temperature < 0);
});

function cloudRenderer() {
  return {
    domElement: new EventTarget(),
    draws: 0,
    current: [null, 2, 1],
    getRenderTarget() { return this.current[0]; },
    getActiveCubeFace() { return this.current[1]; },
    getActiveMipmapLevel() { return this.current[2]; },
    setRenderTarget(...args) { this.current = args; },
    render() {
      assert.equal(this.current[0].textures.length, 3);
      this.draws++;
    },
  };
}

test('clouds share one volume, respect motion settings and clear for space', () => {
  const clouds = createClouds([], cloudRenderer());
  const field = clouds.mesh.material.uniforms.uCloud;
  clouds.apply(lookOf('moon'), true);
  assert.equal(field.value, null);
  assert.equal(clouds.mesh.visible, false);
  clouds.apply(lookOf('earth'), true);
  const volume = field.value;
  assert.ok(volume.isData3DTexture && volume.image.depth > 1);
  const x = clouds.debug.offsetX;
  clouds.setTime(1);
  assert.notEqual(clouds.debug.offsetX, x);
  const z = clouds.debug.offsetZ;
  clouds.apply(lookOf('neptune'), false);
  clouds.setTime(2);
  assert.equal(clouds.debug.offsetZ, z);
  assert.equal(clouds.debug.part, 1);
  assert.equal(field.value, volume);
  clouds.apply(spaceNear('earth'), false);
  assert.equal(clouds.mesh.visible, false);
  let disposed = 0;
  volume.addEventListener('dispose', () => disposed++);
  clouds.dispose();
  assert.equal(disposed, 1);
});

test('drift, storms and flight fades reuse the cloud slices, quality and context changes restore them', () => {
  const renderer = cloudRenderer();
  const clouds = createClouds([], renderer);
  const earth = lookOf('earth');
  const space = spaceNear('earth');
  const sky = cloneLook(earth);
  clouds.setDetail(0.7);
  clouds.prepare(lookOf('moon'));
  assert.equal(renderer.draws, 0);
  clouds.prepare(earth);
  clouds.prepare(lookOf('venus')); // A globe the flight passes, prepared in the same frame.
  assert.equal(renderer.draws, 1);
  assert.deepEqual(renderer.current, [null, 2, 1]);
  assert.equal(clouds.debug.width, 320);
  assert.equal(clouds.debug.layers, 3);
  clouds.apply(earth, true);
  clouds.prepare(lookOf('mars')); // A pending destination must not overwrite the active sky.
  for (let i = 0; i <= 60; i++) {
    clouds.setTime(i / 60);
    clouds.setFlash(i / 60);
    sky.cloudCover = earth.cloudCover + (0.88 - earth.cloudCover) * i / 60;
    clouds.apply(sky, true, earth.cloudCover);
  }
  assert.equal(clouds.mesh.material.uniforms.uWeather.value, 1);
  for (let i = 0; i <= 60; i++) clouds.apply(mixLook(earth, space, i / 60, sky), true);
  clouds.setDetail(0.35);
  assert.equal(renderer.draws, 1);
  clouds.apply(earth, false);
  assert.equal(clouds.debug.width, 192);
  clouds.setDetail(1);
  clouds.setDetail(1);
  assert.equal(clouds.debug.width, 512);
  assert.equal(renderer.draws, 3);
  renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(clouds.debug.bakes, 4);
  clouds.dispose();
  renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(renderer.draws, 4);
});
