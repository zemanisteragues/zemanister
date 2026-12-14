/**
 * The Grand Tour crosses every world. A changed route or an unreadable replay must
 * never cost the visitor an otherwise valid record, even when storage is nearly full.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';
import { browserStore } from './storage.mjs';

const { module: { WORLD_IDS, TOUR, TOUR_KEYS, tourStore, planRoutes, routeFrom, suggest, legSeconds, encodeGhost } } =
  await runnerImport('./tests/game.mjs', { configFile: false });

function run() {
  const order = [...WORLD_IDS];
  const splits = order.map((_, i) => i * 70);
  return { time: splits.at(-1), at: 12345, order, splits };
}

function bestTour() {
  return { v: 1, e: TOUR.epoch, told: true, runs: 2, best: run(), last: run() };
}

function replay(time) {
  const data = new Float32Array([0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1]);
  const d = encodeGhost({ course: 1, count: 2, data, value: time, rate: 2 }, 0, 0);
  return {
    v: 1, e: TOUR.epoch, t: time, legs: [{ w: 'moon', d }],
    flights: [{ t0: 2, n: 2, d: JSON.parse(d).d }],
  };
}

test('suggestions start at the current ring and stop after visiting every world exactly once', () => {
  const routes = planRoutes([], TOUR.leg.speed);
  for (const from of WORLD_IDS) {
    assert.equal(suggest(routes, from, [], null).world, from);
    const { order } = routeFrom(routes, from, []);
    assert.equal(order[0], from);
    assert.deepEqual([...order].sort(), [...WORLD_IDS].sort());
    assert.equal(suggest(routes, from, order, null).world, null);
  }
});

test('the saved tour can break a close call but cannot override a much faster route', () => {
  const routes = planRoutes([], TOUR.leg.speed);
  // From the Moon, going to Venus first adds about 3 seconds and Mars adds 14.
  for (const [first, expected] of [['venus', 'venus'], ['mars', 'earth']]) {
    const done = WORLD_IDS.filter(id => id !== first && id !== 'earth');
    assert.equal(suggest(routes, 'moon', done, null).world, 'earth');
    assert.equal(suggest(routes, 'moon', done, [...done, first, 'earth']).world, expected);
    // A best run with a different set of visited worlds is no longer our route.
    assert.equal(suggest(routes, 'moon', done, ['earth', ...done.slice(1), first, done[0]]).world, 'earth');
  }
});

test('the remaining itinerary is as fast as the best of all 24 ways through four stops', () => {
  const speed = TOUR.leg.speed;
  const remaining = ['earth', 'venus', 'neptune', 'mars'];
  const done = WORLD_IDS.filter(id => !remaining.includes(id));
  const view = routeFrom(planRoutes([], speed), 'moon', done);
  // Exhaust this small case independently of the planner's table and tie-breaking.
  function quickest(from, left) {
    if (!left.length) return 0;
    return Math.min(...left.map(to => legSeconds(from, to, speed) + quickest(to, left.filter(id => id !== to))));
  }
  assert.deepEqual([...view.order].sort(), [...remaining].sort());
  assert.ok(Math.abs(view.seconds - quickest('moon', remaining)) < 0.001);
});

test('opening and closing one wormhole changes only the allowed direction when reusing a route table', () => {
  const open = { from: 'saturn', to: 'blackhole' };
  const routes = planRoutes([open], TOUR.leg.speed);
  const allBut = last => WORLD_IDS.filter(id => id !== last);
  const leg = (from, to) => suggest(routes, from, allBut(to), null);
  assert.deepEqual(leg(open.from, open.to), { world: open.to, via: 'wormhole' });
  assert.equal(routeFrom(routes, open.from, allBut(open.to)).metres, 0);
  assert.equal(leg(open.to, open.from).via, 'flight');
  planRoutes([], TOUR.leg.speed, routes);
  assert.equal(leg(open.from, open.to).via, 'flight');
  assert.ok(routeFrom(routes, open.from, allBut(open.to)).metres > 0);
});

test('invalid stops, backwards splits and mismatched finish times cannot become best runs', t => {
  const store = browserStore(t);
  const valid = bestTour();
  assert.ok(tourStore.writeTour(valid));
  assert.deepEqual(tourStore.readTour(), valid);
  for (const damage of [
    result => { result.order[1] = result.order[0]; },
    result => { result.order[1] = 'unknown'; },
    result => { result.splits[0] = 1; },
    result => { result.splits[2] = result.splits[1] - 1; },
    result => { result.splits.pop(); },
    result => { result.time += 5; },
  ]) {
    const broken = bestTour();
    damage(broken.best);
    store.setItem(TOUR_KEYS.run, JSON.stringify(broken));
    assert.deepEqual(tourStore.readTour(), { ...valid, best: null });
  }
});

test('a course revision retires old times while preserving the run count and introduction', t => {
  const store = browserStore(t);
  const previous = bestTour();
  store.setItem(TOUR_KEYS.run, JSON.stringify({ ...previous, e: TOUR.epoch - 1 }));
  assert.deepEqual(tourStore.readTour(), { ...previous, best: null, last: null });
});

test('a stale replay is deleted without touching the current best', t => {
  const store = browserStore(t);
  const valid = bestTour();
  tourStore.writeTour(valid);
  const ghost = replay(valid.best.time);
  assert.equal(tourStore.writeTourGhost(ghost), 'whole');
  assert.deepEqual(tourStore.readTourGhost(ghost.t), ghost);
  assert.equal(tourStore.readTourGhost(ghost.t - 1), null);
  assert.equal(store.getItem(TOUR_KEYS.ghost), null);
  assert.deepEqual(tourStore.readTour(), valid);
});

test('a full disk drops flight samples first, then the ghost, and always preserves the time', t => {
  const store = browserStore(t);
  const valid = bestTour(), ghost = replay(valid.best.time);
  const original = store.setItem;
  let limit = JSON.stringify({ ...ghost, flights: [] }).length;
  store.setItem = (key, value) => {
    if (key === TOUR_KEYS.ghost && value.length > limit) throw new DOMException('Quota', 'QuotaExceededError');
    original(key, value);
  };
  assert.ok(tourStore.writeTour(valid));
  assert.equal(tourStore.writeTourGhost(ghost), 'lanes');
  assert.deepEqual(tourStore.readTourGhost(ghost.t), { ...ghost, flights: [] });
  limit = 0;
  assert.equal(tourStore.writeTourGhost(ghost), 'none');
  assert.equal(tourStore.tourStorage(), 'full');
  assert.equal(store.getItem(TOUR_KEYS.ghost), null);
  assert.deepEqual(tourStore.readTour(), valid);
  tourStore.clearTour(true);
  assert.equal(tourStore.tourStorage(), 'ok');
  assert.deepEqual(tourStore.readTour(), { ...valid, runs: 0, best: null, last: null });
});
