/** A meteor updates the full matrix buffer even for a pebble outside the draw range. */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { runnerImport } from 'vite';

const { module: { createRubble } } =
  await runnerImport('./src/world/scatter/rubble.ts', { configFile: false });

test('a single batch preserves hidden pebbles, meteor edits and shuffled quality order through a drive', () => {
  const batch = createRubble('scatter-rubble', new THREE.IcosahedronGeometry(), 100);
  const { mesh } = batch;
  const eye = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  // Interleaved clusters that exercise both ends of the partition.
  for (let i = 0; i < 100; i++) {
    const size = i % 3 === 0 ? 0.3 : 0.08;
    batch.add(matrix.makeScale(size, size, size).setPosition((i % 2) * 200, 0, i / 10), color.setScalar(i));
  }
  const shown = (x, detail = 1) => {
    batch.update(eye.set(x, 0, 0), detail);
    return Array.from({ length: mesh.count }, (_, i) => mesh.instanceColor.getX(i)).sort((a, b) => a - b);
  };
  const west = shown(0);
  assert.equal(west.length, 50);
  const version = mesh.instanceMatrix.version;
  assert.deepEqual(shown(3), west);
  assert.deepEqual(shown(9), west);
  assert.equal(mesh.instanceMatrix.version, version, 'no uploads when the visible set holds');

  // Lower one hidden stone and queue the edit as a meteor would.
  const slot = 76;
  const id = mesh.instanceColor.getX(slot);
  const matrices = mesh.instanceMatrix;
  matrices.array[slot * 16 + 13] -= 1;
  matrices.addUpdateRange(slot * 16, 16);
  matrices.needsUpdate = true;
  const east = shown(200);
  assert.ok(east.includes(id));
  assert.equal(matrices.updateRanges.length, 0, 'a swap supersedes a pending partial upload');
  for (let i = 0; i < matrices.count; i++) {
    const tag = mesh.instanceColor.getX(i);
    mesh.getMatrixAt(i, matrix);
    assert.equal(matrix.elements[13], tag === id ? -1 : 0);
    assert.equal(matrix.elements[12], (tag % 2) * 200);
  }
  assert.deepEqual(shown(0, 0.35), west.filter(n => n < 55));
  assert.deepEqual(shown(100), Array.from({ length: 34 }, (_, i) => i * 3), 'only larger stones remain at 100 m');
  assert.deepEqual(shown(0), west);
  assert.equal(mesh.instanceMatrix.count, 100);
  batch.dispose();
});
