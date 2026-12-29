/** Simulate the lifecycle and the network without a running game or a real endpoint. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const { module: { sampleVitals } } = await runnerImport('./src/core/vitals.ts', { configFile: false });
const { module: { EventBus } } = await runnerImport('./src/core/events.ts', { configFile: false });

function visit(t) {
  const calls = [];
  const timers = new Map();
  const snapshot = { samples: 300, fps: 59.936, low1: 47.18, p95Ms: 17.21, gpuMs: 11.3, device: 'omit' };
  let reads = 0;
  const ctx = {
    events: new EventBus(), quality: { settings: { tier: 'high' } },
    performance: { read: () => { reads++; return snapshot; } },
  };
  const win = Object.assign(new EventTarget(), {
    navigator: {}, performance: { now: () => 1543.71 },
    setTimeout(fn, delay) { timers.set(fn, delay); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    async fetch(...args) { calls.push(args); throw new Error('offline'); },
  });
  const doc = Object.assign(new EventTarget(), { hidden: false });
  for (const [name, value] of Object.entries({ window: win, document: doc })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
  return { ctx, snapshot, calls, timers, reads: () => reads };
}

test('a sampled load reports one bounded summary and nothing from the browser or game state', async t => {
  const { ctx, calls, timers, reads } = visit(t);
  sampleVitals(ctx, 1);
  assert.equal(timers.size, 0);
  ctx.events.emit('ready');
  assert.deepEqual([...timers.values()], [20_000]);
  assert.equal(reads(), 0);
  const [deadline] = timers.keys();
  await deadline();
  await deadline();
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(reads(), 1);
  assert.equal(calls.length, 1);
  const [path, { body, ...options }] = calls[0];
  assert.equal(path, '/api/vitals');
  assert.deepEqual(options, {
    method: 'POST', mode: 'same-origin', credentials: 'omit', referrer: '', referrerPolicy: 'strict-origin',
    keepalive: true, redirect: 'error', headers: { 'Content-Type': 'application/json' },
  });
  assert.deepEqual(JSON.parse(body), { readyMs: 1544, samples: 300, tier: 'high', fps: 59.9, low1: 47.2, p95Ms: 17.2 });
});

test('pad activations record only their category and respect changes to opt-out', t => {
  const { ctx, calls } = visit(t);
  sampleVitals(ctx, 1);
  const activate = id => ctx.events.emit('interact:activate', { item: { id, href: 'mailto:private@example.com' } });
  activate('projects-dwll');
  activate('other');
  activate('contact-email');
  window.navigator.globalPrivacyControl = true;
  activate('contact-email');
  assert.deepEqual(calls.map(([, options]) => JSON.parse(options.body)), [
    { section: 'world', name: 'project', value: 1 },
    { section: 'world', name: 'contact', value: 1 },
  ]);
});

test('a short visit flushes once on hide when there are enough active frames', async t => {
  const { ctx, calls, timers, snapshot } = visit(t);
  sampleVitals(ctx, 1);
  ctx.events.emit('ready');
  snapshot.samples = 29;
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(calls.length, 0);
  snapshot.samples = 30;
  Object.assign(snapshot, { fps: 1200, low1: NaN, p95Ms: 80_000 });
  ctx.quality.settings.tier = 'medium';
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(timers.size, 0);
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0][1].body), { readyMs: 1544, samples: 30, tier: 'medium', fps: 1000, low1: 0, p95Ms: 60_000 });
});

test('a visitor staying on the start screen reports load time without frame measurements', async t => {
  const { ctx, calls, timers, snapshot } = visit(t);
  sampleVitals(ctx, 1);
  ctx.events.emit('ready');
  snapshot.samples = 0;
  const [deadline] = timers.keys();
  await deadline();
  assert.deepEqual(JSON.parse(calls[0][1].body), { readyMs: 1544, samples: 0, tier: 'high', fps: 0, low1: 0, p95Ms: 0 });
});

test('disabled, invalid, unsampled and privacy-protected visits register no reports', t => {
  const { ctx, calls, timers, reads } = visit(t);
  t.mock.method(Math, 'random', () => 0.25);
  for (const rate of [undefined, 0, -1, 2, NaN, 0.25]) sampleVitals(ctx, rate);
  window.navigator.doNotTrack = '1';
  sampleVitals(ctx, 1);
  window.navigator.doNotTrack = '0';
  window.navigator.globalPrivacyControl = true;
  sampleVitals(ctx, 1);
  ctx.events.emit('ready');
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(timers.size, 0);
  assert.equal(calls.length + reads(), 0);
});
