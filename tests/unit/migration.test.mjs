import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

// Storage.key(i) indexes the current keys. Deleting a key while scanning would
// shift its neighbours, just as it does in the browser.
function storage(initial) {
  const items = new Map(Object.entries(initial));
  return {
    get length() { return items.size; },
    key: i => [...items.keys()][i] ?? null,
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: key => items.delete(key),
    snapshot: () => Object.fromEntries(items),
  };
}

function stores(t, local = {}, session = {}) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const page = { localStorage: storage(local), sessionStorage: storage(session) };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: page });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete globalThis.window;
  });
  return page;
}

// Migration runs on module evaluation. Each import represents another page load.
async function boot() {
  await runnerImport('./src/core/migrate.ts', { configFile: false });
}

test('only the leading legacy prefix moves, preserving adjacent keys, suffixes and raw values', async t => {
  const untouched = {
    outpost: 'no dot',
    'outpostXrecords': 'different prefix',
    'my.outpost.passport': 'embedded',
    'Outpost.camera': 'case sensitive',
    'zemanister.settings': 'current',
  };
  const page = stores(t, {
    'outpost.passport.v1': '  {"moon":1}  ',
    'outpost.outpost.ghost': '🌙\n旅',
    'outpost.audio': '',
    'outpost.broken': '{',
    ...untouched,
  });
  await boot();
  assert.deepEqual(page.localStorage.snapshot(), {
    'zemanister.passport.v1': '  {"moon":1}  ',
    'zemanister.outpost.ghost': '🌙\n旅',
    'zemanister.audio': '',
    'zemanister.broken': '{',
    ...untouched,
  });
  assert.deepEqual(page.sessionStorage.snapshot(), {});
});

test('collisions keep the current value even if empty and each storage area migrates independently', async t => {
  const page = stores(t, {
    'outpost.route': 'old local',
    'zemanister.route': '',
    'outpost.settings': 'local',
  }, {
    'outpost.route': 'session',
    'outpost.settings': 'old session',
    'zemanister.settings': 'current session',
  });
  await boot();
  assert.deepEqual(page.localStorage.snapshot(), { 'zemanister.route': '', 'zemanister.settings': 'local' });
  assert.deepEqual(page.sessionStorage.snapshot(), { 'zemanister.route': 'session', 'zemanister.settings': 'current session' });
});

test('a blocked localStorage getter leaves the session migration available', async t => {
  const page = stores(t, {}, { 'outpost.run': 'in progress' });
  Object.defineProperty(page, 'localStorage', {
    get() { throw new DOMException('denied', 'SecurityError'); },
  });
  await boot();
  assert.deepEqual(page.sessionStorage.snapshot(), { 'zemanister.run': 'in progress' });
});

test('failed key enumeration leaves all entries available for the next visit', async t => {
  const original = { 'outpost.first': '1', 'outpost.second': '2' };
  const { localStorage, sessionStorage } = stores(t, { 'outpost.local': 'kept' }, original);
  const key = sessionStorage.key;
  const blocked = t.mock.method(sessionStorage, 'key', i => {
    if (i === 1) throw new DOMException('denied', 'SecurityError');
    return key(i);
  });
  await boot();
  assert.deepEqual(sessionStorage.snapshot(), original);
  assert.deepEqual(localStorage.snapshot(), { 'zemanister.local': 'kept' });
  blocked.mock.restore();
  await boot();
  assert.deepEqual(sessionStorage.snapshot(), { 'zemanister.first': '1', 'zemanister.second': '2' });
});

test('unreadable source and destination keys preserve both copies while other entries move', async t => {
  const { localStorage } = stores(t, {
    'outpost.record': 'original',
    'outpost.rocket': 'old',
    'zemanister.rocket': 'latest',
    'outpost.tour': 'safe',
  });
  const get = localStorage.getItem;
  const blocked = t.mock.method(localStorage, 'getItem', key => {
    if (key === 'outpost.record' || key === 'zemanister.rocket') throw new Error('read denied');
    return get(key);
  });
  await boot();
  assert.deepEqual(localStorage.snapshot(), {
    'outpost.record': 'original', 'outpost.rocket': 'old',
    'zemanister.rocket': 'latest', 'zemanister.tour': 'safe',
  });
  blocked.mock.restore();
  await boot();
  assert.deepEqual(localStorage.snapshot(), {
    'zemanister.record': 'original', 'zemanister.rocket': 'latest', 'zemanister.tour': 'safe',
  });
});

test('a quota failure keeps the failed source and a retry copies only the remaining entry', async t => {
  const { localStorage } = stores(t, {
    'outpost.before': '1', 'outpost.photo': 'large', 'outpost.after': '2',
  });
  const set = localStorage.setItem;
  const full = t.mock.method(localStorage, 'setItem', (key, value) => {
    if (key === 'zemanister.photo') throw new DOMException('full', 'QuotaExceededError');
    set(key, value);
  });
  await boot();
  assert.deepEqual(localStorage.snapshot(), {
    'zemanister.before': '1', 'outpost.photo': 'large', 'zemanister.after': '2',
  });
  full.mock.restore();
  const writes = t.mock.method(localStorage, 'setItem');
  await boot();
  assert.deepEqual(writes.mock.calls.map(call => call.arguments), [['zemanister.photo', 'large']]);
  assert.deepEqual(localStorage.snapshot(), {
    'zemanister.before': '1', 'zemanister.photo': 'large', 'zemanister.after': '2',
  });
});

test('retry after failed cleanup preserves newer progress and subsequent boots do no writes', async t => {
  const { sessionStorage } = stores(t, {}, { 'outpost.run': 'lap 1' });
  const blocked = t.mock.method(sessionStorage, 'removeItem', () => { throw new Error('remove denied'); });
  await boot();
  assert.deepEqual(sessionStorage.snapshot(), { 'outpost.run': 'lap 1', 'zemanister.run': 'lap 1' });
  sessionStorage.setItem('zemanister.run', 'lap 2');
  blocked.mock.restore();
  const writes = t.mock.method(sessionStorage, 'setItem');
  const deletes = t.mock.method(sessionStorage, 'removeItem');
  await boot();
  await boot();
  assert.deepEqual(sessionStorage.snapshot(), { 'zemanister.run': 'lap 2' });
  assert.equal(writes.mock.callCount(), 0);
  assert.deepEqual(deletes.mock.calls.map(call => call.arguments), [['outpost.run']]);
});
