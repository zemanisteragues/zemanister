/**
 * Record, store and replay real poses. The recorder follows the race clock, which
 * can pause at the starting line, jump forward on a penalty or rewind for a bonus.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { runnerImport } from 'vite';

const { module: { GHOST, GhostRecorder, STRIDE, encodeGhost, decodeGhost, poseRun } } =
  await runnerImport('./tests/game.mjs', { configFile: false });

const course = 7;
const interval = 1 / GHOST.rate;
function sample(recorder, clock, x) {
  recorder.step(clock, interval, x, 0, 0, 0, 0, 0, 1);
}
function shortRun() {
  return {
    value: 12.3454, course, rate: GHOST.rate, count: 2,
    data: new Float32Array([1200.123, 1.251, -701.238, 0, 0, 0, 1, 1201.123, 1.251, -701.238, 0, 0, 0, -1]),
  };
}

test('an ordinary step across two recording intervals interpolates the intermediate pose', () => {
  const rec = new GhostRecorder();
  rec.begin();
  sample(rec, 0, 0);
  sample(rec, 2 * interval, 10);
  const { data } = rec.toRun(2 * interval, course);
  assert.deepEqual([data[0], data[STRIDE], data[2 * STRIDE]], [0, 5, 10]);
});

test('a held start follows the rover, penalties hold the new pose and bonuses discard future samples', () => {
  const rec = new GhostRecorder();
  rec.begin();
  sample(rec, 0, 2);
  sample(rec, 0, 4);
  assert.equal(rec.samples, 1);
  assert.equal(rec.startTo(4, 0, 0), 0);
  assert.equal(rec.toRun(0, course), null);
  sample(rec, interval, 5);
  sample(rec, 5 * interval, 20);
  const xs = () => Array.from(rec.toRun(8, course).data).filter((_, i) => i % STRIDE === 0);
  assert.deepEqual(xs(), [4, 5, 20, 20, 20, 20]);
  sample(rec, interval, 5);
  sample(rec, 2 * interval, 6);
  assert.deepEqual(xs(), [4, 5, 6]);
});

test('a full-length run fits the storage budget, overflow rejects it and a restart is clean', () => {
  const rec = new GhostRecorder();
  rec.begin();
  sample(rec, 0, 0);
  sample(rec, GHOST.seconds, 20);
  const run = rec.toRun(GHOST.seconds, course);
  assert.ok(run.count <= GHOST.stored);
  const raw = encodeGhost(run, 0, 0);
  assert.ok(raw && raw.length <= GHOST.maxChars);
  const saved = decodeGhost(raw, course, 0, 0);
  assert.equal(saved.count, run.count);
  assert.ok(Math.abs((saved.count - 1) / saved.rate - GHOST.seconds) < 1 / saved.rate);
  sample(rec, GHOST.seconds + 1, 25);
  assert.ok(rec.overflow);
  assert.equal(rec.toRun(301, course), null);
  rec.begin();
  assert.equal(rec.samples, 0);
  assert.equal(rec.overflow, false);
  assert.equal(rec.startTo(0, 0, 0), Infinity);
});

test('the codec uses world-relative centimetres and preserves a unit rotation through a sign change', () => {
  const run = shortRun();
  assert.equal(encodeGhost(run, 0, 0), null, 'positions outside the signed 16-bit range must not wrap');
  const decoded = decodeGhost(encodeGhost(run, 1200, -700), course, 1200, -700);
  assert.equal(decoded.value, 12.345);
  for (let i = 0; i < run.data.length; i++) {
    assert.ok(Math.abs(decoded.data[i] - run.data[i]) <= GHOST.quantum / 2, 'pose component ' + i);
  }
  const position = new Vector3(), attitude = new Quaternion(), heading = new Vector3();
  assert.equal(poseRun(decoded, interval / 2, position, attitude, heading), 1);
  assert.ok(Math.abs(position.x - 1200.62) < 0.001);
  assert.equal(attitude.angleTo(new Quaternion()), 0);
  assert.deepEqual(heading.toArray(), [1, 0, 0]);
});

test('a teleport fades through the midpoint without driving across the intervening ground', () => {
  const run = shortRun();
  run.data[STRIDE] += 90;
  const pos = new Vector3(), q = new Quaternion();
  for (const [fraction, alpha, index] of [[-1, 1, 0], [0.25, 0.5, 0], [0.5, 0, 1], [0.75, 0.5, 1], [2, 1, 1]]) {
    assert.equal(poseRun(run, interval * fraction, pos, q), alpha);
    assert.equal(pos.x, run.data[STRIDE * index]);
  }
});

test('stale, damaged and oversized ghost entries are rejected before replay', () => {
  const raw = encodeGhost(shortRun(), 1200, -700);
  const saved = JSON.parse(raw);
  const decode = text => decodeGhost(text, course, 1200, -700);
  assert.ok(decode(raw));
  assert.equal(decode(raw.padEnd(GHOST.maxChars + 1)), null);
  assert.equal(decode('{'), null);
  for (const change of [
    { v: 99 }, { e: GHOST.epoch + 1 }, { c: course + 1 }, { n: 2.5 }, { n: GHOST.stored + 1 },
    { r: 0 }, { r: GHOST.rate + 1 }, { r: 1 / (GHOST.seconds + 2) }, { t: null },
    { d: saved.d.slice(4) }, { d: '!'.repeat(saved.d.length) },
    { d: Buffer.alloc(2 * STRIDE * 2).toString('base64') }, // Right length, impossible zero quaternions.
  ]) {
    assert.equal(decode(JSON.stringify({ ...saved, ...change })), null, JSON.stringify(change));
  }
});
