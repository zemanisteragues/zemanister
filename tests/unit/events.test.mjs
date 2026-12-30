import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const { module: { EventBus } } = await runnerImport('./src/core/events.ts', { configFile: false });

test('listeners run synchronously in subscription order and receive the original payload', () => {
  const events = new EventBus();
  const calls = [];
  const arrival = { from: 'moon', to: 'mars' };
  events.on('world:change', data => calls.push(['first', data]));
  events.on('world:change', data => calls.push(['second', data]));
  events.emit('world:change', arrival);
  assert.deepEqual(calls.map(([name]) => name), ['first', 'second']);
  assert.equal(calls[0][1], arrival);
  assert.equal(calls[1][1], arrival);
});

test('removing and adding listeners affects the next emission, preserving the current snapshot', () => {
  const events = new EventBus();
  const calls = [];
  const late = () => calls.push('late');
  events.on('pause', () => {
    calls.push('first');
    removeSecond();
    events.on('pause', late);
  });
  const removeSecond = events.on('pause', () => calls.push('second'));
  events.emit('pause', { paused: true });
  events.emit('pause', { paused: false });
  assert.deepEqual(calls, ['first', 'second', 'first', 'late']);
});

test('cleanup targets one event, tolerates repeated removal and cancels pending one-shot listeners', () => {
  const events = new EventBus();
  let calls = 0;
  const tick = () => calls++;
  const stop = events.on('ready', tick);
  events.on('start', tick);
  const cancel = events.once('start', tick);
  cancel();
  stop();
  stop();
  events.emit('ready');
  assert.equal(calls, 0);
  events.emit('start');
  assert.equal(calls, 1);
  events.off('start', tick);
  events.emit('start');
  assert.equal(calls, 1);
});

test('a one-shot listener is removed before it recursively emits its own event', () => {
  const events = new EventBus();
  const calls = [];
  events.once('notice', text => {
    calls.push('once ' + text);
    if (text === 'outer') events.emit('notice', 'nested');
  });
  events.on('notice', text => calls.push(text));
  events.emit('notice', 'outer');
  events.emit('notice', 'later');
  assert.deepEqual(calls, ['once outer', 'nested', 'outer', 'later']);
});

test('a nested emission can consume a later one-shot listener only once across both snapshots', () => {
  const events = new EventBus();
  const calls = [];
  events.on('notice', text => {
    if (text === 'outer') events.emit('notice', 'nested');
  });
  events.once('notice', text => calls.push(text));
  events.emit('notice', 'outer');
  events.emit('notice', 'later');
  assert.deepEqual(calls, ['nested']);
});

test('a failing one-shot handler is reported once and later handlers keep receiving events', t => {
  const events = new EventBus();
  const errors = [];
  const failure = new Error('broken subscriber');
  t.mock.method(console, 'error', (...args) => errors.push(args));
  const calls = [];
  events.once('notice', () => { throw failure; });
  events.on('notice', text => calls.push(text));
  events.emit('notice', 'first');
  events.emit('notice', 'second');
  assert.deepEqual(calls, ['first', 'second']);
  assert.equal(errors.length, 1);
  assert.match(errors[0][0], /notice/);
  assert.equal(errors[0][1], failure);
});
