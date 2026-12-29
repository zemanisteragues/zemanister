/** The asteroid belt shares one displaced surface per batch and a clock for all motion. */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { runnerImport } from 'vite';

const { module: { asteroidGeometry, beltBatch, beltMaterial, strayLod } } =
  await runnerImport('./src/worlds/ceres/pack/hop/asteroids.ts', { configFile: false });

const shape = (tier) => asteroidGeometry(tier, new THREE.Color('#8e939e'), new THREE.Color('#5a5f6b'));

test('displaced asteroid triangles meet along every edge and stay around the collision sphere', () => {
  let last = 0;
  for (const tier of ['low', 'medium', 'high']) {
    const geometry = shape(tier);
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    assert.ok(positions.count > last);
    last = positions.count;
    const corners = [];
    const radii = [];
    for (let i = 0; i < positions.count; i++) {
      const point = new THREE.Vector3().fromBufferAttribute(positions, i);
      assert.ok(point.dot(new THREE.Vector3().fromBufferAttribute(normals, i)) > 0);
      radii.push(point.length());
      corners.push(point.toArray().map(n => Math.round(n * 1e6)).join(','));
    }
    assert.ok(Math.min(...radii) >= 0.78 - 1e-6 && Math.max(...radii) <= 1 + 1e-6);
    assert.ok(Math.max(...radii) - Math.min(...radii) > 0.14);
    // Each directed edge has exactly one partner running in the opposite direction.
    const edges = new Set();
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i];
      const b = corners[i % 3 === 2 ? i - 2 : i + 1];
      edges.add(a + '/' + b);
    }
    assert.equal(edges.size, positions.count);
    for (const edge of edges) assert.ok(edges.has(edge.split('/').reverse().join('/')));
    geometry.dispose();
  }
});

test('the belt uses per-instance spin and orbit buffers and releases its grain texture', () => {
  const time = { value: 0 };
  const material = beltMaterial(time);
  const { mesh } = beltBatch(shape('medium'), material, 32);
  assert.ok(mesh.isInstancedMesh);
  for (const key of ['tumble', 'orbit']) {
    const channel = mesh.geometry.getAttribute(key);
    assert.ok(channel.isInstancedBufferAttribute);
    assert.equal(channel.count, mesh.count);
  }
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  time.value = 3;
  assert.equal(shader.uniforms.stoneTime.value, 3);
  const grain = shader.uniforms.stoneGrain.value;
  assert.ok(grain.isData3DTexture && grain.generateMipmaps);
  let releases = 0;
  grain.addEventListener('dispose', () => releases++);
  mesh.dispose();
  mesh.geometry.dispose();
  material.dispose();
  assert.equal(releases, 1);
});

test('the distant belt reuses the same instances and keeps its level through small camera movements', () => {
  const material = beltMaterial({ value: 0 });
  const full = shape('high');
  const { mesh, tumble } = beltBatch(full, material, 48);
  const lod = strayLod(mesh, 'high', new THREE.Color('#8e939e'), new THREE.Color('#5a5f6b'));
  const camera = new THREE.PerspectiveCamera(42, 1);
  const move = (distance) => {
    camera.position.z = distance;
    lod.update(camera);
    return mesh.geometry;
  };
  const far = move(65);
  assert.ok(far.getAttribute('position').count < full.getAttribute('position').count / 2);
  assert.equal(far.getAttribute('tumble'), tumble);
  assert.equal(move(48), far);
  assert.equal(move(36), full);
  assert.equal(move(48), full);
  assert.equal(move(65), far);
  camera.zoom = 2;
  camera.updateProjectionMatrix();
  assert.equal(move(65), full);
  lod.dispose();
  mesh.dispose();
  material.dispose();
});
