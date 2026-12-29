/** Scene inventory without a renderer or browser. */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { runnerImport } from 'vite';

const { module: { assetInventory } } = await runnerImport('./src/render/assets.ts', { configFile: false });

function fixture(world = 'moon', tier = 'high') {
  const scene = new THREE.Scene();
  const properties = new Map();
  const renderer = {
    properties,
    info: { memory: { geometries: 4, textures: 3 }, programs: [{}] },
    capabilities: { maxTextureSize: 4096, maxCubemapSize: 2048 },
  };
  const ctx = { scene, renderer, worlds: { current: { id: world } }, quality: { settings: { tier, detail: 1 } } };
  return { scene, properties, inspect: (calls = 1, triangles = 1) => assetInventory(ctx, { calls, triangles }) };
}

test('inventory shares interleaved and indexed buffers and counts allocated instance capacity, even when hidden', () => {
  const { scene, properties, inspect } = fixture();
  const data = new THREE.InterleavedBuffer(new Float32Array(6 * 6), 6);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(data, 3, 0));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(data, 3, 3));
  g.setIndex([0, 1, 2, 3, 4, 5]);
  g.setDrawRange(3, Infinity);
  const shared = new THREE.BufferGeometry().setIndex(g.index).setAttribute('position', g.attributes.position);
  const material = new THREE.MeshStandardMaterial();
  const batch = new THREE.InstancedMesh(g, material, 10);
  batch.name = 'plants:test:near';
  batch.count = 4;
  batch.setColorAt(0, new THREE.Color());
  const hidden = new THREE.Group();
  hidden.visible = false;
  hidden.add(batch);
  scene.add(hidden, new THREE.Mesh(g, material), new THREE.Mesh(shared, material));
  const report = inspect();
  assert.equal(report.bytes.instanceBuffers, 10 * (16 + 3) * 4);
  assert.equal(report.bytes.geometry, data.array.byteLength + g.index.array.byteLength + report.bytes.instanceBuffers);
  assert.equal(report.counts.buffers, 4);
  assert.equal(report.counts.geometries, 2);
  assert.equal(report.largest.instances[0].capacity, 10);
  assert.equal(report.largest.instances[0].triangles, 4);
  assert.equal(report.largest.instances[0].visible, false);
  assert.equal(report.lod.nearInstances, 4);
  assert.equal(report.largest.materials[0].uses, 3);
  assert.equal(report.largest.materials[0].triangles, 7);
  assert.equal(properties.size, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(report)), report);
});

test('custom instanced geometry and explicit LODs remain distinct from frame budgets', () => {
  const { scene, inspect } = fixture('earth', 'low');
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6 * 3), 3));
  g.setAttribute('offset', new THREE.InstancedBufferAttribute(new Float32Array(200000 * 3), 3));
  const lod = new THREE.LOD();
  lod.addLevel(new THREE.Mesh(g), 0);
  lod.addLevel(new THREE.Mesh(new THREE.BoxGeometry()), 10);
  scene.add(lod);
  const report = inspect(130, 220000);
  assert.equal(report.lod.groups, 1);
  assert.equal(report.lod.levels, 2);
  assert.equal(report.counts.instances, 200000);
  assert.equal(report.largest.meshes[0].triangles, 400000);
  assert.deepEqual(report.errors, []);
  assert.equal(inspect(131, 220001).errors.length, 2);
  assert.deepEqual(fixture('moon', 'low').inspect(235, 265000).errors, []);
});

test('a far-culled draw counts once and assigns only its active range to material groups', () => {
  const { scene, inspect } = fixture();
  const g = new THREE.BoxGeometry();
  g.setDrawRange(3, 9);
  const mats = g.groups.map(() => new THREE.MeshStandardMaterial());
  const mesh = new THREE.Mesh(g, mats);
  mesh.layers.mask = 0;
  scene.add(mesh);
  const report = inspect();
  assert.equal(report.lod.masked, 1);
  assert.equal(report.largest.meshes[0].visible, false);
  assert.equal(report.largest.meshes[0].triangles, 3);
  assert.deepEqual(report.largest.materials.map((row) => row.triangles), [2, 1, 0, 0, 0, 0]);
});

test('texture estimates include each mip, cube face, array layer and volume slice, with shared uploads counted once', () => {
  const { scene, inspect, properties } = fixture();
  const albedo = new THREE.Texture({ width: 7, height: 3 });
  const clone = albedo.clone();
  const upload = {};
  properties.set(albedo, { __webglTexture: upload });
  properties.set(clone, { __webglTexture: upload });
  const cube = new THREE.CubeTexture(Array.from({ length: 6 }, () => ({ width: 4, height: 4 })));
  const array = new THREE.DataArrayTexture(null, 4, 4, 4);
  const volume = new THREE.Data3DTexture(null, 4, 4, 4);
  volume.format = THREE.RedFormat;
  volume.type = THREE.HalfFloatType;
  volume.generateMipmaps = array.generateMipmaps = true;
  scene.environment = cube;
  const material = new THREE.MeshStandardMaterial({ map: albedo });
  properties.set(material, { uniforms: { uGrain: { value: array } } });
  const shader = new THREE.ShaderMaterial({ uniforms: { maps: { value: [albedo, clone, volume, cube] } } });
  scene.add(new THREE.Mesh(undefined, material), new THREE.Mesh(undefined, shader));
  const report = inspect();
  const pixels = 4 * ((21 + 3 + 1) + (16 + 4 + 1) * (4 + 6)) + 2 * (64 + 8 + 1);
  assert.equal(report.bytes.textures, pixels);
  assert.equal(report.bytes.mipmaps, pixels - (4 * (21 + 16 * 10) + 2 * 64));
  assert.equal(report.counts.textures, 4);
  assert.equal(report.counts.mipmapped, 4);
  assert.equal(report.bytes.total, report.bytes.textures + report.bytes.geometry);
  assert.deepEqual(report.warnings, []);
});

test('large image and mipmap advice is separate from GPU limits and intentional shadow targets', () => {
  const { scene, inspect } = fixture();
  const light = new THREE.DirectionalLight();
  const target = new THREE.WebGLRenderTarget(4096, 4096);
  target.depthTexture = new THREE.DepthTexture(4096, 4096);
  light.shadow.map = target;
  scene.add(light);
  const shadow = inspect();
  assert.equal(shadow.bytes.renderTargets, 4096 * 4096 * 8);
  assert.deepEqual(shadow.warnings, []);
  assert.deepEqual(shadow.errors, []);
  const image = new THREE.Texture({ width: 2048, height: 2048 });
  image.generateMipmaps = false;
  scene.background = image;
  assert.equal(inspect().warnings.length, 2);
  image.minFilter = THREE.LinearFilter;
  assert.equal(inspect().warnings.length, 1);
  image.image.width = 4097;
  assert.match(inspect().errors[0], /GPU limit/);
});
