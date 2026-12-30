import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';
import { browserStore } from '../storage.mjs';

async function reload() {
  return (await runnerImport('./tests/unit/progress-game.mjs', { configFile: false })).module;
}

const planted = 1_700_000_000; // Seconds, unlike the millisecond clock passed to visit().
const seed = { world: 'moon', species: 'moonshroom', east: 12, south: -14, planted, heading: 0, full: 2 };

test('invalid times and ID overflow leave existing plants and remaining seeds intact', async t => {
  const store = browserStore(t);
  const { marks, MARK_KEY } = await reload();
  const valid = marks.add(seed);
  const before = store.getItem(MARK_KEY);
  for (const time of [Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, 0]) {
    assert.equal(marks.add({ ...seed, planted: time }), null);
    marks.amend(valid.id, { planted: time });
    assert.equal(valid.planted, planted);
    assert.equal(store.getItem(MARK_KEY), before);
  }
  const last = { ...seed, planted: Number.MAX_SAFE_INTEGER };
  assert.equal(marks.add(last).planted, last.planted);
  assert.equal(marks.add(last), null);
  assert.equal(marks.left('moon'), marks.perWorld - 2);
});

test('same-second plantings have distinct IDs, and digging up a plant refunds only its world', async t => {
  browserStore(t);
  const { marks } = await reload();
  for (let i = 0; i < marks.perWorld; i++) assert.ok(marks.add({ ...seed, east: i * 5 }));
  assert.equal(marks.left('moon'), 0);
  assert.equal(marks.add(seed), null);
  assert.equal(new Set(marks.all.map(mark => mark.id)).size, marks.perWorld);
  assert.ok(marks.add({ ...seed, world: 'mars', species: 'bottle-tree' }));
  const removed = marks.remove(marks.on('moon')[2].id);
  assert.equal(marks.left('moon'), 1);
  assert.equal(marks.left('mars'), marks.perWorld - 1);
  assert.equal(marks.remove(removed.id), null);
  assert.deepEqual(marks.add(removed), removed);
  assert.equal(marks.left('moon'), 0);
});

test('changing a planting date keeps live references valid and reserves the original ID', async t => {
  browserStore(t);
  const { marks } = await reload();
  const first = marks.add(seed);
  const second = marks.add({ ...seed, planted: planted + 20, east: 40 });
  const original = first.id;
  assert.deepEqual(marks.on('moon'), [first, second]);
  marks.amend(original, { planted: second.planted });
  assert.equal(first.id, original);
  assert.equal(first.planted, second.planted + 1);
  assert.deepEqual(marks.on('moon'), [second, first]);
  const third = marks.add({ ...seed, east: 60 });
  assert.notEqual(third.id, original);
  assert.equal(marks.remove(original), first);
});

test('the garden saves centimetres and whole degrees but wakes sleeping plants on reload', async t => {
  const store = browserStore(t);
  const { marks, MARK_KEY } = await reload();
  const plant = marks.add({ ...seed, east: 15.248, south: -20.012, heading: -Math.PI / 2, full: 1.417 });
  marks.amend(plant.id, { east: 10.236, asleep: true });
  assert.equal(plant.asleep, true);
  assert.deepEqual(JSON.parse(store.getItem(MARK_KEY)).p, [['moon', 'moonshroom', 1024, -2001, planted, 270, 142]]);
  const next = await reload();
  const [restored] = next.marks.all;
  assert.deepEqual(restored, { ...plant, east: 10.24, south: -20.01, heading: Math.PI * 1.5, full: 1.42, asleep: false });
});

test('recovery keeps the oldest valid plants, drops bad records, and repairs future planting dates', async t => {
  const store = browserStore(t);
  const { MARK_KEY, marks } = await reload();
  const now = planted + 1000;
  t.mock.method(Date, 'now', () => now * 1000);
  const rows = [8, 2, 4, 6, 5, 3, 7].map(age => ['moon', 'moonshroom', 0, 0, planted + age, 0, 200]);
  rows.push(
    ['moon', 'bad name', 0, 0, planted, 0, 200],
    ['moon', 'moonshroom', 999999, 0, planted, 0, 200],
    ['mars', 'bottle-tree', 0, 0, now + 86401, 0, 200],
    ['mars', 'bottle-tree', 0, 0, planted, 0, -1],
    ['unknown', 'tree', 0, 0, planted, 0, 200],
    null,
  );
  store.setItem(MARK_KEY, JSON.stringify({ v: 1, p: rows }));
  assert.deepEqual(marks.on('moon').map(m => m.planted - planted), [2, 3, 4, 5, 6]);
  assert.deepEqual(marks.on('mars').map(m => m.planted), [now]);
  assert.equal(marks.total, 6);
});

test('the welcome clock remembers the previous visit without writing for an empty garden', async t => {
  const store = browserStore(t);
  const { MARK_KEY, marks } = await reload();
  marks.visit(planted * 1000);
  assert.equal(store.getItem(MARK_KEY), null);
  marks.add(seed);
  assert.equal(marks.seen, null);
  const next = await reload();
  next.marks.visit((planted + 3600) * 1000);
  assert.equal(next.marks.seen, planted);
  assert.equal(JSON.parse(store.getItem(MARK_KEY)).seen, planted + 3600);
});

test('blocked storage and quota errors keep the garden live until saving succeeds again', async t => {
  const store = browserStore(t);
  const { marks } = await reload();
  const read = t.mock.method(store, 'getItem', () => { throw new DOMException('denied', 'SecurityError'); });
  assert.equal(marks.storage, 'blocked');
  read.mock.restore();
  const write = t.mock.method(store, 'setItem', () => { throw new DOMException('full', 'QuotaExceededError'); });
  const plant = marks.add(seed);
  assert.equal(marks.storage, 'full');
  assert.equal(marks.total, 1);
  write.mock.restore();
  marks.amend(plant.id, { east: 33 });
  assert.equal(marks.storage, 'ok');
  assert.deepEqual((await reload()).marks.all, [plant]);
});

test('growth handles clock rollback, a visible first visit, small plants and maturity after two weeks', async () => {
  const { markDays, markHeight, markStage } = await reload();
  const days = elapsed => markDays(planted, (planted + elapsed) * 1000);
  assert.equal(days(-60), 0);
  assert.equal(days(43_200), 0.5);
  assert.equal(markHeight(0.15, 0), 0.15);
  const heights = [0, 60, 600, 86_400, 604_800, 1_209_600].map(s => markHeight(2, days(s)));
  assert.equal(heights[0], 0.32);
  assert.ok(heights.slice(1).every((height, index) => height > heights[index]));
  assert.equal(heights.at(-1), 2);
  assert.equal(markHeight(2, 365), 2);
  assert.deepEqual([0, 1, 4, 9.5, 14].map(markStage), [0, 1, 2, 3, 4]);
});
