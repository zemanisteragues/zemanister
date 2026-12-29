/** Deterministic frame intervals and a query stub keep these checks independent of the host GPU. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const { module: { FrameHistory, GpuTimer } } = await runnerImport('./src/core/performance.ts', { configFile: false });
const { module: { cappedRatio, Resolution } } = await runnerImport('./src/core/resolution.ts', { configFile: false });

test('frame percentiles and 1% lows use only the latest 300 valid samples', () => {
  const history = new FrameHistory();
  history.add(1000, 0, 0, 0, 90); // Evicted by the last valid sample.
  for (const [count, ms, cpu] of [[1, 100, 5], [2, 40, 5], [1, 30, 5], [12, 24, 5], [284, 16, 9]]) {
    for (let i = 0; i < count; i++) history.add(ms, 0, 0, 0, cpu);
  }
  for (const ms of [0, -1, Infinity, NaN]) history.add(ms, 0, 0, 0, 80);
  const s = history.read(null);
  const total = 100 + 2 * 40 + 30 + 12 * 24 + 284 * 16;
  assert.equal(s.samples, 300);
  assert.equal(s.frameMs, total / 300);
  assert.equal(s.fps, 300000 / total);
  assert.equal(s.p95Ms, 24);
  assert.equal(s.p99Ms, 30);
  assert.equal(s.worstMs, 100);
  assert.equal(s.missed, 16);
  assert.equal(s.low1, 3000 / (100 + 40 + 40));
  assert.equal(s.cpuMs, (16 * 5 + 284 * 9) / 300);
  assert.equal(s.cpuP95Ms, 9);
  history.reset();
  const empty = history.read(null);
  assert.deepEqual([empty.samples, empty.fps, empty.p95Ms, empty.low1, empty.worstMs], [0, 0, 0, 0, 0]);
  history.add(20, 1, 2, 3, 4);
  const first = history.read(null);
  assert.equal(first.low1, 50);
  assert.equal(first.limiter, 'warming up');
  assert.deepEqual(first.phases, { stream: 1, physics: 2, update: 3, submit: 4 });
});

test('the limiter distinguishes simulation cost from submission stalls and measured GPU time', () => {
  function limiter(ms, update, submit, gpu = null) {
    const history = new FrameHistory();
    for (let i = 0; i < 30; i++) history.add(ms, 1, 1, update, submit);
    return history.read(gpu).limiter;
  }
  assert.equal(limiter(16, 3, 2), 'on target');
  assert.equal(limiter(25, 3, 2), 'undetermined');
  assert.equal(limiter(25, 3, 2, 21), 'GPU');
  assert.equal(limiter(25, 16, 2, 5), 'CPU');
  assert.equal(limiter(25, 2, 16), 'CPU or driver');
});

test('the pixel cap respects native resolution and the area budget of each quality tier', () => {
  assert.equal(cappedRatio(640, 480, 1, 'high'), 1);
  for (const [tier, area] of [['high', 2300000], ['medium', 1500000], ['low', 900000]]) {
    const ratio = cappedRatio(3840, 2160, 2, tier);
    assert.ok(Math.abs(3840 * 2160 * ratio ** 2 - area) < 1);
  }
});

/** Feed complete decision windows, counting only changes that would cause a resize. */
function windows(resolution, count, ms, cpu = 4, gpu = null, logic = cpu) {
  let changes = 0;
  for (let i = 0; i < count * Math.ceil(1000 / ms); i++) {
    if (resolution.observe(ms, cpu, gpu, logic)) changes++;
  }
  return changes;
}

test('a busy driver can trigger a resolution probe without mistaking it for simulation cost', () => {
  for (const gpu of [null, 18]) {
    const r = new Resolution();
    // Most of the 20 ms is spent submitting the draw.
    assert.equal(windows(r, 2, 25, 20, gpu, 3), 1);
    assert.equal(r.scale, 0.88);
  }
  const r = new Resolution();
  // An inexpensive measured GPU frame points to CPU-side submission work.
  assert.equal(windows(r, 3, 25, 20, 6, 3), 0);
  assert.equal(windows(r, 3, 25, 20, null, 19), 0);
});

test('one easier second does not bring expensive effects straight back or cause a resize', () => {
  const r = new Resolution();
  for (let i = 0; i < 4; i++) {
    assert.equal(windows(r, 1, 25), 0);
    assert.equal(windows(r, 1, 16), 0);
    assert.ok(r.pressure);
  }
  assert.equal(windows(r, 2, 16), 0);
  assert.ok(!r.pressure);
  assert.equal(r.scale, 1);
});

test('isolated hitches and slow CPU frames do not trigger a resize', () => {
  const r = new Resolution();
  for (const ms of [NaN, 0, -1, 1000]) assert.equal(r.observe(ms, 1, null), false);
  for (let i = 0; i < 50; i++) r.observe(16, 4, null);
  assert.equal(r.observe(200, 4, null), false);
  assert.equal(r.pressure, false);
  assert.equal(windows(r, 3, 25, 20), 0);
  assert.equal(r.pressure, true);
  assert.equal(windows(r, 2, 25, 20, 7), 0);
  assert.equal(r.scale, 1);
  // Direct GPU evidence can warrant a resize even when CPU time is high.
  assert.equal(windows(r, 2, 25, 20, 23), 1);
  assert.equal(r.scale, 0.88);
});

test('extra detail needs measured headroom, respects display density and backs off when expensive', () => {
  const r = new Resolution();
  r.viewport(1, 1);
  assert.equal(windows(r, 10, 16, 4, 6), 0);
  r.viewport(2, 1.25);
  assert.equal(windows(r, 10, 16, 4, null), 0);
  assert.equal(windows(r, 10, 16, 4, 14), 0);
  assert.equal(windows(r, 4, 16, 4, 8), 0);
  r.interrupt();
  assert.equal(windows(r, 4, 16, 4, 8), 0);
  assert.equal(windows(r, 1, 16, 4, 8), 1);
  assert.equal(r.scale, 1.16);
  r.viewport(1.1, 1);
  assert.equal(r.scale, 1.1);
  assert.equal(windows(r, 3, 16, 4, 16), 1);
  assert.equal(r.scale, 1);
  assert.equal(windows(r, 42, 16, 4, 7), 0);
  assert.equal(windows(r, 9, 16, 4, 7), 1);
  r.viewport(1, 1);
  assert.equal(r.scale, 1);
});

test('a paced 30 Hz browser can recover extra detail but drops it on GPU pressure', () => {
  const r = new Resolution();
  r.viewport(2, 1.3);
  windows(r, 18, 1000 / 30, 6, 10);
  assert.ok(r.limitedByClock && r.scale > 1);
  windows(r, 5, 1000 / 30, 8, 18);
  assert.equal(r.scale, 1.16);
  windows(r, 1, 1000 / 30, 8, 24);
  assert.equal(r.scale, 1);
});

test('interruptions discard partial pressure, sustained late frames step down, and cooldown bounds resizes', () => {
  const r = new Resolution();
  assert.equal(windows(r, 1, 25), 0);
  assert.equal(r.pressure, true);
  for (let i = 0; i < 39; i++) r.observe(25, 4, null);
  r.interrupt();
  assert.equal(r.pressure, false);
  assert.equal(windows(r, 1, 25), 0);
  assert.equal(windows(r, 1, 25), 1);
  assert.equal(windows(r, 1, 40), 0);
  assert.equal(windows(r, 1, 40), 1);
  assert.equal(r.scale, 0.76);
  assert.equal(windows(r, 6, 40), 1);
  assert.equal(r.scale, 0.65);
  r.reset();
  assert.equal(r.scale, 1);
  assert.equal(r.pressure, false);
});

test('recovery waits for headroom and backs off when a higher resolution immediately struggles', () => {
  const r = new Resolution();
  assert.equal(windows(r, 1, 40), 1);
  assert.equal(windows(r, 10, 16, 4, 15), 0);
  assert.equal(windows(r, 8, 16), 0);
  assert.equal(windows(r, 1, 16), 1);
  assert.equal(r.scale, 1);
  assert.equal(windows(r, 2, 40), 1);
  assert.equal(windows(r, 18, 16), 0); // One cooldown window and seventeen easy windows.
  assert.equal(windows(r, 1, 16), 1);
  assert.equal(r.scale, 1);
});

test('a steady 30 Hz presentation clock restores detail when fewer pixels do not improve pacing', () => {
  for (const gpu of [null, 8]) {
    const r = new Resolution();
    assert.equal(windows(r, 1, 1000 / 30, 5, gpu), 1);
    assert.equal(r.scale, 0.88);
    windows(r, 13, 1000 / 30, 5, gpu);
    assert.ok(r.limitedByClock);
    assert.equal(r.scale, 1);
    assert.equal(r.pressure, false);
    windows(r, 3, 40, 6, 32);
    assert.equal(r.limitedByClock, false);
    assert.ok(r.pressure && r.scale < 1);
    r.interrupt();
    assert.equal(r.limitedByClock, false);
  }
});

test('one missed presentation does not shrink the picture on a confirmed 30 Hz clock', () => {
  const r = new Resolution();
  windows(r, 10, 1000 / 30, 7, 12);
  assert.ok(r.limitedByClock && r.scale === 1);
  for (let i = 0; i < 30; i++) {
    assert.equal(r.observe(i === 10 ? 83.3 : 1000 / 30, 7, 12), false);
  }
  assert.ok(r.limitedByClock && !r.pressure);
});

test('returning from the map keeps a proven clock while the next full window checks it', () => {
  const r = new Resolution();
  r.viewport(2, 1.3);
  windows(r, 18, 1000 / 30, 6, 10);
  assert.equal(r.scale, 1.16);
  r.interrupt();
  assert.equal(windows(r, 4, 1000 / 30, 7, 17), 0);
  assert.equal(r.scale, 1.16);
  r.interrupt();
  assert.equal(windows(r, 1, 1000 / 30, 7, 28), 1);
  assert.equal(r.scale, 1);
  assert.ok(!r.limitedByClock && r.pressure);
  r.reset();
  assert.equal(r.limitedByClock, false);
});

test('expensive or uneven 30 FPS frames still trigger real load shedding', () => {
  const busy = new Resolution();
  windows(busy, 9, 1000 / 30, 6, 25);
  assert.ok(!busy.limitedByClock && busy.pressure && busy.scale === 0.65);
  const uneven = new Resolution();
  for (let i = 0; i < 180; i++) {
    uneven.observe(1000 / 60, 6, 9);
    uneven.observe(50, 6, 9);
  }
  assert.ok(!uneven.limitedByClock && uneven.pressure && uneven.scale < 1);
});

test('cold GPU samples can settle after the first 30 Hz probe without a cascade of resizes', () => {
  const r = new Resolution();
  for (const gpu of [72, 42, 24, 16, 14.6, 9]) {
    windows(r, 1, 1000 / 30, 6, gpu);
    assert.equal(r.scale, 0.88);
  }
  assert.ok(r.limitedByClock);
  windows(r, 3, 1000 / 30, 6, 10);
  assert.equal(r.scale, 1);
  windows(r, 2, 1000 / 60, 6, 10);
  assert.ok(!r.limitedByClock);
});

test('GPU timing is optional when the extension or query is unavailable', () => {
  for (const ext of [null, {}]) {
    const timer = new GpuTimer({ getExtension: () => ext, createQuery: () => null });
    timer.begin();
    timer.end();
    assert.equal(timer.ms, null);
  }
});

function gpu() {
  const state = { available: false, disjoint: false, lost: false, ns: 12e6, starts: 0, ends: 0, polls: 0, reads: 0 };
  const query = {};
  const gl = {
    QUERY_RESULT_AVAILABLE: 1,
    QUERY_RESULT: 2,
    getExtension: () => ({ TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4 }),
    createQuery: () => query,
    isContextLost: () => state.lost,
    beginQuery(target, q) {
      assert.equal(target, 3);
      assert.equal(q, query);
      state.starts++;
    },
    endQuery(target) {
      assert.equal(target, 3);
      state.ends++;
    },
    getParameter(key) {
      assert.equal(key, 4);
      return state.disjoint;
    },
    getQueryParameter(q, key) {
      assert.equal(q, query);
      if (key === this.QUERY_RESULT_AVAILABLE) {
        state.polls++;
        return state.available;
      }
      assert.equal(key, this.QUERY_RESULT);
      assert.ok(state.available && !state.disjoint, 'never read a pending or invalid result');
      state.reads++;
      return state.ns;
    },
  };
  const timer = new GpuTimer(gl);
  function frames(count) {
    for (let i = 0; i < count; i++) {
      timer.begin();
      timer.end();
    }
  }
  return { state, timer, frames };
}

test('an outstanding query never blocks or overlaps and valid nanoseconds are smoothed in milliseconds', () => {
  const { state, timer, frames } = gpu();
  frames(20);
  assert.deepEqual([state.starts, state.ends, state.polls, state.reads], [1, 1, 2, 0]);
  assert.equal(timer.ms, null);
  state.available = true;
  frames(4);
  assert.equal(timer.ms, 12);
  state.ns = 22e6;
  frames(15);
  assert.equal(timer.ms, 15);
  assert.deepEqual([state.starts, state.ends, state.reads], [3, 3, 2]);
});

test('disjoint intervals and resets discard stale queries and a restored context starts fresh', () => {
  const { state, timer, frames } = gpu();
  state.available = true;
  frames(16);
  assert.equal(timer.ms, 12);
  state.disjoint = true;
  frames(15);
  assert.equal(timer.ms, null);
  state.disjoint = false;
  timer.reset();
  frames(15);
  assert.equal(state.reads, 1);
  state.lost = true;
  frames(20);
  assert.equal(state.reads, 1);
  state.lost = false;
  timer.restore();
  frames(16);
  assert.equal(timer.ms, 12);
  assert.equal(state.reads, 2);
});
