/** Drive the real frame loop with synthetic keyboard and pad input and no WebGL context. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const { module: { Game, EventBus, createInput } } = await runnerImport('./tests/input-game.mjs', {
  configFile: false,
  resolve: { alias: { './touch.css': './touch.css?raw' } },
});

async function setup(t) {
  const pad = { connected: true, mapping: 'standard', axes: [], buttons: [] };
  const read = t.mock.fn(() => [pad]);
  const globals = {
    window: new EventTarget(), document: new EventTarget(), navigator: { getGamepads: read },
    HTMLElement: class {},
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
  };
  for (const [key, value] of Object.entries(globals)) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (saved) Object.defineProperty(globalThis, key, saved);
      else delete globalThis[key];
    });
  }
  const state = { started: true, paused: false };
  const events = new EventBus();
  events.on('action:pause', () => events.emit('pause', { paused: true }));
  const worlds = { current: { id: 'moon' }, frame() {} };
  const canvas = Object.assign(new EventTarget(), { style: { visibility: 'hidden' } });
  const renderer = { render: t.mock.fn(), info: { reset() {}, render: { calls: 1, triangles: 1 } } };
  const ctx = { events, state, worlds, canvas, renderer, params: new URLSearchParams() };
  const steps = [];
  const physics = { step() { steps.push(ctx.input.state.throttle); }, sync() {} };
  const timer = { begin() {}, end() {}, reset() {} };
  const quality = { resolution: { interrupt() {} } };
  const game = new Game(ctx, physics, quality, null, null, null, { tick() {} }, worlds, null, timer);
  game.bind();
  game.ready = game.running = true;
  game.paint = async () => {};
  const input = await game.install('input', 'Controls', createInput, 'input');
  assert.ok(input);
  // One initial pad discovery during installation.
  read.mock.resetCalls();
  return { pad, read, steps, game, input, state, ctx };
}

test('manual Start reuses one canvas frame while controls and physics keep running', async t => {
  const { game, ctx, state, pad, steps } = await setup(t);
  state.started = false;
  ctx.canvas.style.visibility = '';
  game.frame(20);
  ctx.events.emit('start');
  pad.buttons[7] = { pressed: true, value: 1 };
  game.frame(40);
  assert.deepEqual(steps, [0, 1]);
  assert.equal(ctx.renderer.render.mock.callCount(), 1);
  game.frame(60);
  assert.equal(ctx.renderer.render.mock.callCount(), 2);
});

test('a newly opened menu can paint before a due background redraw', async t => {
  const { game, ctx, state } = await setup(t);
  ctx.canvas.style.visibility = '';
  game.lastDraw = 0;
  state.inputLocked = true;
  ctx.events.emit('pause', { paused: true });
  game.frame(260);
  assert.equal(ctx.renderer.render.mock.callCount(), 0);
  game.frame(280);
  assert.equal(ctx.renderer.render.mock.callCount(), 1);
});

test('autostart and an invalidated canvas still draw immediately', async t => {
  const { game, ctx, state } = await setup(t);
  ctx.canvas.style.visibility = '';
  game.lastDraw = 0;
  state.started = false;
  ctx.params.set('autostart', '1');
  ctx.events.emit('start');
  game.frame(20);
  assert.equal(ctx.renderer.render.mock.callCount(), 1);
  state.inputLocked = true;
  ctx.events.emit('pause', { paused: true });
  game.lastDraw = -Infinity;
  game.frame(40);
  assert.equal(ctx.renderer.render.mock.callCount(), 2);
});

test('all physics steps use the current frame’s controls, sampled once even on a short frame', async t => {
  const { pad, read, steps, game, input } = await setup(t);
  pad.buttons[7] = { pressed: true, value: 1 };
  game.frame(35);
  assert.deepEqual(steps, [1, 1]);
  assert.equal(read.mock.callCount(), 1);
  pad.buttons[7] = undefined;
  game.frame(39);
  assert.equal(input.state.throttle, 0);
  assert.equal(read.mock.callCount(), 2);
  assert.equal(steps.length, 2);
  game.frame(55);
  assert.deepEqual(steps, [1, 1, 0]);
  assert.deepEqual(game.failures, []);
});

test('a pad pause takes effect before physics and manual steps still honour scripted controls', async t => {
  const { pad, read, steps, game, input, state } = await setup(t);
  pad.buttons[7] = pad.buttons[9] = { pressed: true, value: 1 };
  game.frame(20);
  assert.ok(state.paused);
  assert.deepEqual(steps, []);
  assert.equal(input.state.throttle, 0);
  input.setOverride({ throttle: -0.5 });
  game.stepping = { count: 2, done: ran => assert.ok(ran) };
  game.frame(40);
  assert.deepEqual(steps, [-0.5, -0.5]);
  assert.equal(read.mock.callCount(), 1);
  assert.deepEqual(game.failures, []);
});

test('a held key ramps once per frame and locking input immediately clears the throttle', async t => {
  const { game, input, steps, state } = await setup(t);
  window.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW' }));
  game.frame(35);
  assert.ok(steps[0] > 0 && steps[0] < 1);
  assert.deepEqual(steps, [input.state.throttle, input.state.throttle]);
  state.inputLocked = true;
  game.frame(55);
  assert.equal(steps[2], 0);
  assert.deepEqual(game.failures, []);
});

test('input faults are reported once and the frame loop continues', async t => {
  const { game, input, steps } = await setup(t);
  const report = t.mock.method(console, 'error', () => {});
  input.sample = () => { throw new Error('device failure'); };
  game.frame(20);
  game.frame(40);
  assert.equal(report.mock.callCount(), 1);
  assert.deepEqual(game.failures, ['input:sample']);
  assert.equal(steps.length, 2);
});
