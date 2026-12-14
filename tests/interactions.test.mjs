/** Exercise the production interaction loop and its synchronous events without rendering a scene. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

async function core(file) {
  const path = fileURLToPath(new URL('../src/core/' + file, import.meta.url));
  return (await runnerImport(path, { configFile: false })).module;
}
const { EventBus } = await core('events.ts');
const { Interactions } = await core('interactions.ts');

function setup() {
  const events = new EventBus();
  const interactions = new Interactions();
  const position = { x: 0, y: 1, z: 0 };
  const state = { started: true, cinematic: false, zone: null };
  const worlds = { current: { surface: 'field', zones: [] }, travelling: false };
  const activities = { current: null };
  const flight = { aboard: null, way: null };
  interactions.attach({ events, rover: { position }, state, worlds, activities, flight, terrain: { heightAt: () => 0 } });
  function move(x, z = 0, y = 1) {
    Object.assign(position, { x, y, z });
    interactions.update();
    return interactions.focused;
  }
  return { events, interactions, state, worlds, activities, flight, position, move };
}

function pad(id, overrides = {}) {
  return { id, position: { x: 0, y: 0, z: 0 }, radius: 5, prompt: 'Inspect', ...overrides };
}

test('approach, inspect and departure notify the pad and HUD once in order', () => {
  const { events, interactions, move } = setup();
  const calls = [];
  const exhibit = pad('camera', {
    onFocus: () => calls.push('light'),
    onActivate: () => calls.push('chapter'),
    onBlur: () => calls.push('dim'),
  });
  for (const event of ['interact:focus', 'interact:activate', 'interact:blur']) {
    events.on(event, ({ item }) => calls.push([event, item.id]));
  }
  interactions.add(exhibit);
  assert.equal(move(4, 4), null);
  assert.equal(move(3, 4, 9), exhibit); // Radius is measured in the ground plane.
  assert.equal(move(5.2), exhibit); // A small wobble on the edge keeps the prompt.
  events.emit('action:interact');
  assert.equal(move(6), null);
  assert.equal(move(5.2), null);
  events.emit('action:interact');
  assert.deepEqual(calls, [
    'light', ['interact:focus', 'camera'], ['interact:activate', 'camera'],
    'chapter', 'dim', ['interact:blur', 'camera'],
  ]);
});

test('activation is blocked before start and immediately when a cinematic begins', () => {
  const { events, interactions, state, move } = setup();
  const calls = [];
  events.on('interact:activate', () => calls.push('event'));
  interactions.add(pad('guitar', { onActivate: () => calls.push('strum') }));
  state.started = false;
  move(0);
  events.emit('action:interact');
  state.started = true;
  state.cinematic = true;
  interactions.activate(); // Between the start of the cinematic and the next update.
  assert.equal(move(0), null);
  assert.deepEqual(calls, []);
  state.cinematic = false;
  move(0);
  interactions.activate();
  assert.deepEqual(calls, ['event', 'strum']);
});

test('overlapping prompts switch by relative distance and removing the winner blurs it immediately', () => {
  const { events, interactions, move } = setup();
  const calls = [];
  events.on('interact:focus', ({ item }) => calls.push('focus ' + item.id));
  events.on('interact:blur', ({ item }) => calls.push('blur ' + item.id));
  const board = pad('board', { radius: 12 });
  const plant = pad('plant', { radius: 2, position: { x: 5, y: 0, z: 0 } });
  interactions.add(board);
  interactions.add(plant);
  assert.equal(move(0), board);
  assert.equal(move(4), board); // 4/12 beats 1/2 even though the plant is closer.
  assert.equal(move(5), plant);
  interactions.remove('plant');
  interactions.remove('plant');
  assert.equal(interactions.focused, null);
  assert.deepEqual(interactions.all, [board]);
  assert.equal(move(5), board);
  assert.deepEqual(calls, ['focus board', 'blur board', 'focus plant', 'blur plant', 'focus board']);
});

test('a countdown holds the start pad and suppresses the travelling retry offer until the rover leaves', () => {
  const { activities, events, interactions, move, position } = setup();
  const retry = pad('retry', { position, yields: true });
  const start = pad('start');
  interactions.add(start);
  const activated = [];
  events.on('interact:activate', ({ item }) => activated.push(item.id));
  assert.equal(move(2), start);
  activities.current = { phase: 'countdown' };
  assert.equal(move(2), null);
  activities.current.phase = 'running';
  // A new offer must yield even to the held pad whose own prompt is hidden.
  interactions.add(retry);
  assert.equal(move(2), null);
  events.emit('action:interact');
  assert.deepEqual(activated, []);
  assert.equal(move(10), retry);
  assert.equal(move(2), start);
});

test('only ship controls are offered aboard and solo flight suppresses all prompts', () => {
  const { flight, interactions, move } = setup();
  const ramp = pad('ramp');
  const helm = pad('helm', { aboard: true });
  interactions.add(ramp);
  interactions.add(helm);
  assert.equal(move(0), ramp);
  flight.aboard = 'lander';
  assert.equal(move(0, 0, 40), helm);
  flight.aboard = null;
  flight.way = 'rover';
  assert.equal(move(0), null);
  flight.way = null;
  assert.equal(move(0), ramp);
});

test('zones wait for touchdown and a fall under a platform cannot trigger the deck', () => {
  const { worlds, events, interactions, state, move } = setup();
  worlds.current.surface = 'platforms';
  worlds.current.zones = [
    { id: 'landing', center: [0, 0], radius: 4 },
    { id: 'projects', center: [10, 0], radius: 4 },
  ];
  const changes = [];
  events.on('zone:enter', ({ id }) => changes.push('enter ' + id));
  events.on('zone:leave', ({ id }) => changes.push('leave ' + id));
  const deck = pad('deck', { position: { x: 10, y: 0, z: 0 } });
  interactions.add(deck);
  move(0);
  worlds.travelling = true;
  move(10);
  assert.equal(state.zone, 'landing');
  worlds.travelling = false;
  assert.equal(move(10, 0, -3), null);
  assert.equal(state.zone, 'landing');
  assert.equal(move(10), deck);
  assert.equal(state.zone, 'projects');
  move(10);
  move(20);
  assert.equal(state.zone, null);
  assert.deepEqual(changes, ['enter landing', 'leave landing', 'enter projects', 'leave projects']);
});

test('event subscriptions change on the next dispatch and can be cleaned up repeatedly', () => {
  const events = new EventBus();
  const calls = [];
  const late = () => calls.push('late');
  const first = events.on('action:interact', () => {
    calls.push('first');
    second();
    events.on('action:interact', late);
  });
  const second = events.on('action:interact', () => calls.push('second'));
  events.emit('action:interact');
  assert.deepEqual(calls, ['first', 'second']);
  events.emit('action:interact');
  first();
  events.off('action:interact', late);
  events.emit('action:interact');
  assert.deepEqual(calls, ['first', 'second', 'first', 'late']);
});

test('one-shot handlers unsubscribe before nested events and can be cancelled before firing', () => {
  const events = new EventBus();
  const calls = [];
  const cancel = events.once('zone:enter', () => calls.push('cancelled'));
  cancel();
  events.once('zone:enter', ({ id }) => {
    calls.push('once ' + id);
    if (id === 'landing') events.emit('zone:enter', { id: 'projects' });
  });
  events.on('zone:enter', ({ id }) => calls.push(id));
  events.emit('zone:enter', { id: 'landing' });
  assert.deepEqual(calls, ['once landing', 'projects', 'landing']);
});

test('a failing event listener is reported and cannot block later listeners or the chapter', (t) => {
  const { events, interactions, move } = setup();
  const reported = t.mock.method(console, 'error', () => {});
  const failure = new Error('listener failed');
  const calls = [];
  events.on('interact:activate', () => { throw failure; });
  events.on('interact:activate', () => calls.push('sound'));
  interactions.add(pad('globe', { onActivate: () => calls.push('chapter') }));
  move(0);
  events.emit('action:interact');
  assert.deepEqual(calls, ['sound', 'chapter']);
  assert.equal(reported.mock.callCount(), 1);
  assert.ok(reported.mock.calls[0].arguments.includes(failure));
});
