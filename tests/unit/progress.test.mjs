import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';
import { browserStore } from '../storage.mjs';

// A fresh module graph models reloading the page. Keep the same storage within
// a test, so a reload exercises the actual serialization and recovery code.
async function reload() {
  return (await runnerImport('./tests/unit/progress-game.mjs', { configFile: false })).module;
}

const STAMPS = 'zemanister.passport.v1';
const OUTFIT = 'zemanister.outfit.v1';

async function visit(t, { stamps = {}, choice, world = 'moon', query = '' } = {}) {
  const store = browserStore(t);
  if (Object.keys(stamps).length) store.setItem(STAMPS, JSON.stringify({ stamps }));
  if (choice) store.setItem(OUTFIT, JSON.stringify(choice));
  const game = await reload();
  const notices = [];
  const tones = [];
  const changes = [];
  const ctx = {
    events: new game.EventBus(),
    params: new URLSearchParams(query),
    worlds: { current: game.WORLDS[world], travelling: false },
    state: { started: true, zone: game.WORLDS[world].port, cinematic: false, transit: false },
    audio: { tone: (degree, options) => tones.push({ degree, options }) },
    rover: {
      outfit: { blend: 1 },
      wear: (parts, options) => changes.push({ parts, cut: options?.cut === true }),
    },
  };
  ctx.events.on('ui:notice', ({ text }) => notices.push(text));
  const watch = game.createPassport(ctx);
  t.after(() => watch.dispose());
  function dress() {
    const wardrobe = game.createOutfit(ctx);
    t.after(() => wardrobe.dispose());
    return wardrobe;
  }
  return { ...game, ctx, store, notices, tones, changes, watch, dress };
}

test('the Moon stamp lands away from the port on Start and its notice waits for open play', async t => {
  const { ctx, passport, watch, notices, tones } = await visit(t);
  ctx.state.zone = 'landing';
  ctx.state.started = false;
  watch.update(10);
  assert.equal(passport.count, 0);
  ctx.state.started = true;
  watch.update(0.01);
  assert.deepEqual(passport.stamps, ['moon']);
  ctx.state.cinematic = true;
  watch.update(10);
  ctx.state.cinematic = false;
  watch.update(2);
  assert.deepEqual(notices, []);
  watch.update(0.5);
  watch.update(5);
  assert.equal(notices.length, 1);
  assert.match(notices[0], /Moon/);
  assert.equal(tones.length, 3);
});

test('driving out of a landing zone resets the one-second stay required for a stamp', async t => {
  const { ctx, passport, watch, notices } = await visit(t, { world: 'mars' });
  watch.update(0.75);
  ctx.state.zone = null;
  watch.update(1);
  ctx.state.zone = ctx.worlds.current.port;
  watch.update(0.75);
  assert.equal(passport.count, 0);
  watch.update(0.25);
  watch.update(3);
  assert.deepEqual(passport.stamps, ['mars']);
  assert.equal(notices.length, 1);
});

test('a transfer between worlds cannot credit an interrupted arrival or carry time to another port', async t => {
  const { ctx, passport, watch, WORLDS } = await visit(t, { world: 'mars' });
  watch.update(0.8);
  ctx.state.transit = true;
  watch.update(2);
  ctx.state.transit = false;
  watch.update(0.75);
  assert.equal(passport.count, 0);
  ctx.worlds.current = WORLDS.ceres;
  ctx.state.zone = WORLDS.ceres.port;
  watch.update(0.5);
  assert.equal(passport.count, 0);
  ctx.worlds.travelling = true;
  watch.update(5);
  ctx.worlds.travelling = false;
  watch.update(0.5);
  assert.equal(passport.count, 0);
  watch.update(0.5);
  assert.deepEqual(passport.stamps, ['ceres']);
});

test('duplicate visits keep the original timestamp and do not repeat rewards or change events', async t => {
  const { passport, notices } = await visit(t);
  const counts = [];
  const off = passport.onChange(() => counts.push(passport.count));
  let time = 1_700_000_000_000;
  t.mock.method(Date, 'now', () => time);
  assert.ok(passport.grant('earth'));
  time += 1000;
  assert.equal(passport.grant('earth'), false);
  assert.equal(passport.earned('earth'), 1_700_000_000_000);
  assert.equal(notices.length, 1);
  off();
  passport.grant('mars');
  assert.deepEqual(counts, [1]);
});

test('the finale unlocks before the last stamp and the first showing survives a reload', async t => {
  const { WORLD_IDS, passport, notices } = await visit(t);
  for (const world of WORLD_IDS) if (world !== 'blackhole') passport.grant(world);
  assert.equal(passport.missing, 0);
  assert.equal(passport.complete, false);
  assert.match(notices.at(-1), /finale/i);
  passport.grant('blackhole');
  assert.equal(passport.complete, true);
  passport.markFinale();
  const next = await reload();
  assert.equal(next.passport.finalePlayed, true);
  assert.deepEqual(next.passport.stamps, WORLD_IDS);
});

test('a damaged passport discards bad times and unknown worlds without losing valid stamps', async t => {
  const store = browserStore(t);
  store.setItem(STAMPS, '{"stamps":{"mars":12,"moon":8,"ceres":"soon","venus":null,"earth":1e500,"constructor":42},"finale":1}');
  const { passport } = await reload();
  assert.deepEqual(passport.stamps, ['moon', 'mars']);
  assert.equal(passport.earned('ceres'), null);
  assert.equal(passport.finalePlayed, false);
  assert.equal(passport.missing, passport.total - 3);
});

test('a full store keeps rewards usable this visit and the next successful write catches up', async t => {
  const { store, passport, outfit, notices } = await visit(t);
  const write = t.mock.method(store, 'setItem', () => { throw new Error('full'); });
  passport.grant('mars');
  assert.equal(outfit.held('mars'), true);
  assert.equal(notices.length, 1);
  assert.equal(store.getItem(STAMPS), null);
  write.mock.restore();
  passport.grant('moon');
  assert.deepEqual((await reload()).passport.stamps, ['moon', 'mars']);
});

test('reset cancels a queued Moon notice and removes finale progress without clearing paint choices', async t => {
  const { ctx, passport, passportDebug, watch, notices, outfit, WORLDS } = await visit(t);
  watch.update(0.1);
  outfit.setPaint('mars');
  passport.markFinale();
  passportDebug.reset();
  ctx.worlds.current = WORLDS.mars;
  ctx.state.zone = null;
  watch.update(3);
  assert.deepEqual(notices, []);
  const next = await reload();
  assert.equal(next.passport.finalePlayed, false);
  assert.equal(next.passport.count, 0);
  assert.equal(next.outfit.choice.paint, 'mars');
});

test('starting away from home earns a first paint but automatic repainting begins at stamp two', async t => {
  const { passport, outfit } = await visit(t, { world: 'mars' });
  passport.grant('mars');
  assert.equal(outfit.held('mars'), true);
  assert.equal(outfit.worn.paint, 'moon');
  passport.grant('ceres');
  assert.equal(outfit.worn.paint, 'ceres');
});

test('a pinned paint survives a reset and returns only once the matching stamp is earned again', async t => {
  const { passport, passportDebug, outfit } = await visit(t, { stamps: { moon: 1, mars: 2 } });
  outfit.setPaint('mars');
  passport.grant('venus');
  assert.equal(outfit.worn.paint, 'mars');
  passportDebug.reset();
  assert.equal(outfit.worn.paint, 'moon');
  const next = await reload();
  assert.equal(next.outfit.choice.paint, 'mars');
  assert.equal(next.outfit.worn.paint, 'moon');
  next.passport.grant('mars');
  assert.equal(next.outfit.worn.paint, 'mars');
});

test('pennant bands follow acquisition order, breaking timestamp ties in world display order', async t => {
  const { outfitFor, outfit, WORLDS } = await visit(t, { stamps: { ceres: 3, mars: 3, moon: 1, venus: 2 } });
  assert.deepEqual(outfitFor().pennant, ['moon', 'venus', 'mars', 'ceres'].map(id => WORLDS[id].words.accent));
  assert.equal(outfit.worn.paint, 'ceres');
});

test('fittings unlock at three, six and every stamp, respecting an opted-out accessory', async t => {
  const { WORLD_IDS, WORLDS, passport, outfit, outfitFor } = await visit(t);
  outfit.setFitting('lamps', false);
  for (const [i, world] of WORLD_IDS.entries()) {
    passport.grant(world);
    assert.equal(outfit.worn.pennant, i + 1 >= 3);
    assert.equal(outfit.needs('lamps'), Math.max(0, 6 - (i + 1)));
    assert.equal(outfit.held('lamps'), i + 1 >= 6);
    assert.equal(outfit.worn.lamps, false);
    assert.equal(outfit.worn.lights, i + 1 === WORLD_IDS.length);
  }
  assert.deepEqual(outfitFor().lights, WORLD_IDS.map(id => WORLDS[id].words.accent));
  assert.equal((await reload()).outfit.worn.lamps, false);
});

test('a saved outfit restores valid switches independently of retired paints and invalid flags', async t => {
  const { outfit } = await visit(t, {
    stamps: { moon: 1, mars: 2 },
    choice: { paint: 'retired', pennant: false, lamps: 'false', lights: 0, told: true },
  });
  assert.deepEqual(outfit.choice, { paint: 'newest', pennant: false, lamps: true, lights: true, told: true });
  assert.equal(outfit.worn.paint, 'mars');
});

test('an arrival combines the stamp and new paint in one notice and explains the controls only once', async t => {
  const { passport, dress, notices } = await visit(t, { stamps: { moon: 1 } });
  const wardrobe = dress();
  passport.grant('mars');
  assert.equal(notices.length, 1);
  assert.match(notices[0], /Passport stamp.*new paint.*Change it in the passport/);
  passport.grant('venus');
  wardrobe.update(10);
  assert.equal(notices.length, 2);
  assert.match(notices[1], /pennant/);
  assert.doesNotMatch(notices[1], /Change it in the passport/);
});

test('a first finale holds back the lights notice until four seconds of uninterrupted play', async t => {
  const { ctx, WORLD_IDS, dress, passport, notices } = await visit(t, { world: 'blackhole' });
  for (const id of WORLD_IDS) if (id !== 'blackhole') passport.grant(id);
  notices.length = 0;
  const wardrobe = dress();
  passport.grant('blackhole');
  assert.equal(notices.length, 1);
  assert.doesNotMatch(notices[0], /light for every world/);
  wardrobe.update(2);
  ctx.state.cinematic = true;
  wardrobe.update(20);
  ctx.state.cinematic = false;
  wardrobe.update(3);
  assert.equal(notices.length, 1);
  wardrobe.update(1);
  wardrobe.update(10);
  assert.equal(notices.length, 2);
  assert.match(notices[1], /light for every world/);
});

test('pausing during a repaint immediately finishes that paint and leaves completed blends alone', async t => {
  const { ctx, dress, passport, changes, LIVERIES } = await visit(t, { stamps: { moon: 1 } });
  dress();
  passport.grant('mars');
  assert.equal(changes.at(-1).cut, false);
  ctx.rover.outfit.blend = 0.4;
  ctx.events.emit('pause', { paused: true });
  assert.equal(changes.at(-1).cut, true);
  assert.deepEqual(changes.at(-1).parts.livery, LIVERIES.mars);
  ctx.rover.outfit.blend = 1;
  const count = changes.length;
  ctx.events.emit('pause', { paused: true });
  assert.equal(changes.length, count);
});

test('previewing all outfits follows world changes and grants no permanent rewards', async t => {
  const { ctx, dress, store, passport, changes, LIVERIES, WORLDS, WORLD_IDS } = await visit(t, { query: 'outfit=all' });
  dress();
  assert.equal(changes.at(-1).parts.pennant.length, WORLD_IDS.length);
  ctx.worlds.current = WORLDS.mars;
  ctx.events.emit('world:change', { from: 'moon', to: 'mars' });
  assert.deepEqual(changes.at(-1).parts.livery, LIVERIES.mars);
  assert.equal(passport.count, 0);
  assert.equal(store.getItem(OUTFIT), null);
  assert.equal(store.getItem(STAMPS), null);
});
