import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { runnerImport } from 'vite';

const { module: {
  makeTextMaterial, signMaterial, paintTextMaterial, fadeAsSheet, InkTexture, PROJECTION_JITTER, SCREEN_INK_ALPHA,
} } = await runnerImport('./tests/game.mjs', { configFile: false });

function compile(material) {
  const base = material.isMeshStandardMaterial ? THREE.ShaderLib.standard : THREE.ShaderLib.basic;
  const shader = { ...base, uniforms: {} };
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uScreenJitter, PROJECTION_JITTER);
  assert.equal(shader.vertexShader.match(/gl_Position\.xy \+= uScreenJitter/g)?.length, 1);
  assert.match(shader.fragmentShader, /textureGrad\(/);
  return shader.fragmentShader;
}

const marker = `gl_FragColor.a = ${SCREEN_INK_ALPHA.toFixed(1)};`;

test('late-bound and cloned boards decode display-space ink once and retain the focus marker', () => {
  const panel = makeTextMaterial(null, { transparent: false, decal: true });
  const originalKey = panel.customProgramCacheKey();
  panel.map = new InkTexture({});
  assert.notEqual(panel.customProgramCacheKey(), originalKey);
  assert.equal(panel.map.colorSpace, THREE.NoColorSpace);
  assert.equal(panel.map.minFilter, THREE.LinearMipmapLinearFilter);
  assert.equal(panel.map.generateMipmaps, true);
  assert.equal(panel.map.anisotropy, 8);
  const copy = panel.clone();
  copy.map = panel.map.clone();
  assert.equal(copy.customProgramCacheKey(), panel.customProgramCacheKey());
  for (const board of [panel, copy]) {
    const shader = compile(board);
    assert.equal(shader.match(/sRGBTransferEOTF\(ink\)/g)?.length, 1);
    assert.ok(shader.includes(marker));
    assert.ok(board.depthWrite && board.polygonOffset);
  }
});

test('shared sRGB maps, premultiplied labels and lit coverage keep their texture and alpha contracts', () => {
  const texture = new THREE.CanvasTexture({});
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.premultiplyAlpha = true;
  const label = makeTextMaterial(texture);
  const sign = makeTextMaterial(texture, { transparent: false });
  assert.notEqual(label.customProgramCacheKey(), sign.customProgramCacheKey());
  assert.ok(compile(sign).includes(marker));
  assert.doesNotMatch(compile(sign), /sRGBTransferEOTF\(ink\)/);
  const faded = sign.clone();
  faded.transparent = true;
  faded.opacity = 0.4;
  for (const material of [label, label.clone(), faded]) {
    assert.equal(material.map, texture);
    assert.ok(!compile(material).includes(marker));
  }
  assert.equal(texture.colorSpace, THREE.SRGBColorSpace);
  assert.ok(texture.premultiplyAlpha);
  assert.equal(label.blendSrc, THREE.OneFactor);
  assert.equal(label.blendDst, THREE.OneMinusSrcAlphaFactor);
  assert.equal(label.depthWrite, false);
  const coverage = new THREE.Texture();
  for (const material of [signMaterial(coverage), paintTextMaterial(coverage)]) {
    const shader = compile(material.clone());
    assert.match(shader, /diffuseColor\.a \*= sampleInk\(alphaMap, vAlphaMapUv\)\.g/);
    assert.ok(!shader.includes(marker));
    assert.equal(material.depthWrite, false);
    assert.equal(material.blending, THREE.NormalBlending);
  }
});

test('the gate fades by constant coverage without changing its shader or other transparent screens', () => {
  const gate = makeTextMaterial(new InkTexture({}), { decal: false });
  const ordinary = gate.clone();
  fadeAsSheet(gate);
  assert.ok(gate.depthWrite && gate.transparent);
  assert.equal(gate.blendSrc, THREE.ConstantAlphaFactor);
  assert.equal(gate.blendDst, THREE.OneMinusConstantAlphaFactor);
  const key = gate.customProgramCacheKey();
  gate.blendAlpha = 0.37;
  gate.depthWrite = false;
  assert.equal(gate.customProgramCacheKey(), key);
  assert.ok(compile(gate.clone()).includes(marker));
  assert.ok(!compile(ordinary).includes(marker));
});
