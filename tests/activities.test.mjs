/**
 * Exercise the same clock, scoring service and event bus as the HUD. Advance the clock
 * by hand so the countdown, split and finish boundaries are independent of frame rate.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';
import { browserStore } from './storage.mjs';

const { module: { createActivities, EventBus, formatResult, medalFor } } = await runnerImport('./tests/game.mjs', { configFile: false });
const lap = { id: 'test.lap', kind: 'time', zone: 'circuit', medals: [30, 35, 45] };
const goals = { id: 'test.goals', kind: 'score', zone: 'stadium', medals: [8, 5, 3], unit: 'goals', unitOne: 'goal' };

function race() {
  const events = new EventBus();
  const game = createActivities(events);
  game.register(lap);
  game.register(goals);
  const log = [];
  for (const type of ['countdown', 'start', 'split', 'finish', 'cancel', 'records']) {
    events.on('activity:' + type, payload => log.push([type, payload]));
  }
  return { events, game, log };
}

test('race results carry rounded seconds into the next minute', () => {
  for (const [time, display] of [
    [0, '0.00'], [59.994, '59.99'], [59.995, '1:00.00'], [59.999, '1:00.00'],
    [60, '1:00.00'], [67.42, '1:07.42'], [119.995, '2:00.00'], [119.999, '2:00.00'],
  ]) {
    assert.equal(formatResult(lap, time), display, 'clock at ' + time);
  }
});

test('medal boundaries include ties and respect whether a smaller or larger result wins', () => {
  for (const game of [goals, lap]) {
    assert.deepEqual(game.medals.map(value => medalFor(game, value)), ['gold', 'silver', 'bronze']);
    assert.equal(medalFor(game, null), null);
  }
  assert.equal(medalFor(goals, 2), null);
  assert.equal(medalFor(lap, 45.01), null);
  assert.equal(formatResult(goals, 1), '1 goal');
  assert.equal(formatResult(goals, 2), '2 goals');
});

test('no result, split or penalty before GO, and a finish is recorded only once', t => {
  browserStore(t);
  const { game, log } = race();
  game.start(lap.id, { countdown: 2 });
  game.addTime(5);
  game.split('early');
  assert.equal(game.finish(), null);
  for (let i = 0; i < 8; i++) game.fixedUpdate(0.25);
  assert.deepEqual(log.map(([event, data]) => [event, data.count]), [
    ['countdown', 2], ['countdown', 1], ['countdown', 0], ['start', undefined],
  ]);
  game.fixedUpdate(0.5);
  game.addTime(4);
  game.split('bridge', -0.25);
  assert.deepEqual(log.at(-1), ['split', { id: lap.id, label: 'bridge', time: 4.5, delta: -0.25 }]);
  assert.equal(game.finish().value, 4.5);
  assert.equal(game.finish(), null);
  assert.equal(log.filter(([event]) => event === 'finish').length, 1);
  assert.equal(game.record(lap.id).plays, 1);
  assert.equal(game.current, null);
});

test('tied results leave the best unchanged, silent reports persist and clearing records survives a reload', t => {
  browserStore(t);
  const { game, log } = race();
  game.start(goals.id, { countdown: 0 });
  game.setScore(5);
  assert.equal(game.finish().improved, true);
  log.length = 0;
  assert.equal(game.report(goals.id, 5).improved, false);
  assert.equal(game.report(goals.id, 8).improved, true);
  assert.equal(game.report(goals.id, 4).previous, 8);
  assert.deepEqual(log, []);
  const again = race();
  assert.deepEqual(again.game.record(goals.id), { best: 8, last: 4, plays: 4, medal: 'gold' });
  again.game.clearRecords();
  assert.deepEqual(again.log, [['records', undefined]]);
  assert.equal(race().game.record(goals.id).plays, 0);
});

test('restarting cancels the old activity before the new one starts, without writing a result', t => {
  browserStore(t);
  const { game, log } = race();
  game.start(lap.id, { countdown: 0 });
  log.length = 0;
  game.start(goals.id);
  assert.deepEqual(log.map(([name]) => name), ['cancel', 'countdown']);
  assert.equal(log[0][1].restart, true);
  assert.equal(log[0][1].id, lap.id);
  assert.equal(game.current.def.id, goals.id);
  assert.equal(game.record(lap.id).plays, 0);
});

test('a roaming run survives a lift or zone crossing, but a wrap, world change or quick trip cancels it', t => {
  browserStore(t);
  const { game, events } = race();
  game.start(lap.id);
  events.emit('zone:leave', { id: lap.zone });
  assert.equal(game.current, null);
  game.register({ ...lap, roaming: true });
  for (const [event, payload] of [['rover:shift', { by: 'edge' }], ['rover:travel', { id: lap.zone }], ['world:change', { to: 'mars' }]]) {
    game.start(lap.id, { countdown: 0 });
    events.emit('zone:leave', { id: lap.zone });
    events.emit('rover:shift', { by: 'carry' });
    assert.ok(game.current);
    events.emit(event, payload);
    assert.equal(game.current, null, event);
    assert.equal(game.record(lap.id).plays, 0);
  }
});

test('damaged records and blocked writes do not prevent a new personal best during the visit', t => {
  const store = browserStore(t);
  store.setItem('zemanister.records.v1', '{invalid json');
  const { game } = race();
  assert.equal(game.record(lap.id).best, null);
  store.setItem = () => { throw new DOMException('denied', 'SecurityError'); };
  game.report(lap.id, 40);
  game.report(lap.id, 35);
  assert.equal(game.record(lap.id).best, 35);
  assert.equal(race().game.record(lap.id).plays, 0);
});
