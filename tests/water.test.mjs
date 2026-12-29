/** Numerical checks of the generated short waves and the lake/sea shader inputs. */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { runnerImport } from 'vite';

const { module: { makeRippleMap } } = await runnerImport('./src/world/water/ripples.ts', { configFile: false });
const { module: { createWaterSurface, rimShare, swellShare } } = await runnerImport('./src/world/water/surface.ts', { configFile: false });

test('the ripple normals follow the height field across both wrap seams', () => {
  const map = makeRippleMap();
  assert.ok(map.generateMipmaps);
  assert.equal(map.wrapS, THREE.RepeatWrapping);
  assert.equal(map.wrapT, THREE.RepeatWrapping);
  const { data, width, height } = map.image;
  const at = (x, z) => 4 * (((z + height) % height) * width + (x + width) % width);
  // Compare the stored slopes with centred differences of the separately encoded
  // height. Normalise both to account for the different scales of the channels.
  for (const [dx, dz] of [[1, 0], [0, 1]]) {
    let dot = 0, measured = 0, stored = 0;
    for (let z = 0; z < height; z++) {
      for (let x = 0; x < width; x++) {
        const gradient = data[at(x + dx, z + dz) + 2] - data[at(x - dx, z - dz) + 2];
        const slope = data[at(x, z) + dz] - 127.5;
        dot += gradient * slope;
        measured += gradient * gradient;
        stored += slope * slope;
      }
    }
    assert.ok(dot / Math.sqrt(measured * stored) > 0.98);
  }
  map.dispose();
});

test('water follows its simulation clock, shares the ripple map and settles at the rim', () => {
  const scene = new THREE.Group();
  const ctx = {
    terrain: { heightAt: () => -1 },
    worlds: { at: () => ({ center: [0, -1000] }) },
    state: { started: false },
    quality: { settings: { detail: 1 } },
  };
  const def = { id: 'test', x: 0, z: -1000, radius: 16, level: 0, horizon: 80 };
  const shade = { alpha: new THREE.Vector4(0.3, 0.9, 0.96, 0.92), surf: 1, maxSpacing: 2, pace: 0.75, swell: 1.8 };
  const map = makeRippleMap();
  let disposed = false;
  map.addEventListener('dispose', () => { disposed = true; });
  const surface = createWaterSurface(ctx, def, shade, scene, map);
  const mesh = scene.getObjectByName('water:test');
  const { uniforms } = mesh.material;
  assert.equal(uniforms.uRipples.value, map);
  assert.ok(mesh.material.forceSinglePass);
  ctx.quality.settings.detail = 0.35;
  surface.setTime(8);
  assert.equal(uniforms.uTime.value, 6);
  assert.equal(uniforms.uDetail.value, 0.35);
  const { position, aCalm, aSeed } = mesh.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const distance = Math.hypot(position.getX(i), position.getZ(i));
    // The flat skirt starts just inside the rim. Its overlap is clipped by the shader.
    const expected = aSeed.getX(i) < 0 ? 0 : swellShare(1) * rimShare(def, distance);
    assert.ok(Math.abs(aCalm.getX(i) - expected) < 1e-6);
  }
  surface.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(disposed, false, 'the same texture is still in use by the breaking wave');
  map.dispose();
});
