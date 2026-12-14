#!/usr/bin/env node
/**
 * The ghosts: record a run, keep it, race it, spoil what is stored, fill the store, throw the
 * switch, and FAIL when the ghost system (src/core/ghosts.ts and src/core/ghosts/) does not
 * do what it says. The system's own hooks are `window.__zemanister.systems.ghosts.debug`; the
 * game is stepped by hand (`__zemanister.step`, src/core/game.ts) wherever a number has to be
 * exact, so a run of 360 steps is a run of six seconds whatever the machine is doing.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/ghost.mjs --url "http://localhost:5191/" --out /abs/ghost
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused). It starts from an empty
 * localStorage (a new browser context) and writes only to that.
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute and q are
 *                       set by this script, and ghost, skip and one of its own (ghosttest-block)
 *                       where a check needs them.
 *   --only <a,b>        Checks to run, by number (1 … 11). Default: all, in order. Each check
 *                       opens the page afresh and sets up what it needs, so any can run alone.
 *   --quality <tier>    high | medium | low. Default high. (Check 11 always runs on high.)
 *   --bearing <deg>     The compass bearing the rover leaves Mars on in check 10 (0 north, 90
 *                       east). Default 51. Turned on by 7 degrees at a time until the way out is
 *                       clear of places, water and steps in the ground.
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --out <dir>         Where to write ghost.json: every fact each check read, not rounded.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * HOW A RUN IS STARTED. From the place's own start pad where it has one in reach (the pad's
 * `onActivate`, exactly what the interact key does: the place puts the rover on its mark and
 * holds it through the countdown), else by `debug.start(id)`, which starts the run where the
 * rover stands. The table says which ("pad" or "spot").
 *
 * THE CHECKS (section 6 of the plan, "Ghost"), and what a failure of each means:
 *    1 boot       The system is installed and knows every activity that has a ghost; nothing is built and
 *                 nothing is written for a visitor who has no ghost; storage was read once.
 *    2 record     A run from the lake's pad, six seconds of throttle, finished: 91 samples at
 *                 15 a second, under 2,500 characters stored, and the kept ghost within 5 cm of
 *                 where the body was at every step. Off: the recorder is not keyed to the clock.
 *    3 replay     A second run: on its mark and hidden through the countdown (it coincides with
 *                 the rover), ahead and whole three seconds in, and exactly two draw calls on
 *                 every tier (one on a world in MASKLESS).
 *    4 never solid, never in the way, never gone
 *                 A ghost driven through costs no speed and no impact; abreast at 1.5 m it is a
 *                 third of itself and drawn; on the rover's own place it is hidden; 2 m from
 *                 the lens it is gone.
 *    5 ends       A 3 s ghost in a longer run is gone by 3.8 s; a cancel drops the recording
 *                 and keeps what is kept.
 *    6 clock      Four seconds added to the clock are 60 samples, and the ghost stands there
 *                 for them; a clock set back to nothing leaves one sample.
 *    7 stale and corrupt
 *                 Another course, another epoch, garbage, 50,000 characters, a short `d`, a zero
 *                 quaternion: each is refused, its key removed, nothing thrown. A ghost that
 *                 starts 40 m from the rover is dropped at GO.
 *    8 storage    A full store: 'full', the old key gone, one notice, the ghost still replays.
 *                 A forbidden store: 'blocked', silent, the ghost still replays.
 *    9 switch     'ghost:show' false hides it at once, the pause menu's row says so, the choice
 *                 and the ghost outlive a reload; ?ghost=0 is for one visit; the circuit's and
 *                 the canyon's own ghosts obey the switch; storage is still read once after 600
 *                 frames of a lap with the circuit's ghost showing.
 *   10 clearing, Mars, skip, building
 *                 clearRecords removes every run; on Mars a run that leaves the radius ends and
 *                 nothing shows through the carry; ?skip=ghosts offers no row and runs as
 *                 before; the ghost object is built at boot only for a ghost of the world shown.
 *   11 the Moon's budget
 *                 A lake replay and a gym replay with the ghost in view stay at or under 360
 *                 draw calls on every frame (high). Over: put 'moon' into MASKLESS in
 *                 src/core/ghosts/replay.ts and run this again; the ghost on the Moon then has
 *                 no depth pass, and the owner is told.
 * After all of them: no localStorage key begins with "outpost.".
 *
 * WHAT IT CANNOT TELL. Headless Chrome has no real GPU: what is judged is where things are, what
 * is drawn and counted, never GPU time. Nobody hears the two notes of a pass here, and whether
 * a ghost a third of itself beside the rover reads well is for a person.
 *
 * Exit code 1: an expectation failed. Exit code 2: the script itself failed (no page, no step
 * hook, a check that could not be run).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

/** The activities that have a ghost: section 4.9 of the plan, `ghost: { course: 1 }` in the worlds' data. */
const IDS = ['lake.sprint', 'gym.shuttle', 'dunes.samples', 'venus.crust', 'neptune.dash', 'mercury.dawn', 'ceres.hop', 'blackhole.orbit'];
/** GHOST_KEYS of src/contract/ghost.ts. */
const KEYS = { index: 'zemanister.ghosts.v1', run: 'zemanister.ghost.v1.' };
/** The system's words (src/core/ghosts.ts). */
const SAID = {
  kept: 'Your run is kept as a ghost. Race it next time.',
  full: "This browser's storage is full: the ghost lasts for this visit only.",
  course: 'Ghost on the course: your run of ',
};
/** What the in-page half is handed with every check. */
const ENV = { keys: KEYS, said: SAID, dt: 1 / 60 };
/** The lake's sprint and the gym's shuttle run: the activity, its place, its start pad. */
const LAKE = { id: 'lake.sprint', zone: 'lake', pad: 'lake-sprint' };
const GYM = { id: 'gym.shuttle', zone: 'gym', pad: 'gym-shuttle' };
/** The Moon's budget of draw calls (scripts/perf.mjs). */
const MOON_CALLS = 360;

/* ------------------------------------------------------------ in the page */

/**
 * Left on every page as `window.__kit` before the game's own code runs: the few things every
 * check does (reach a place, start a run, step, read). With `ghosttest-block` in the address
 * the browser's storage refuses the ghosts' own keys, as a browser that forbids storage does.
 */
function installKit() {
  if (new URLSearchParams(window.location.search).has('ghosttest-block')) {
    const proto = Storage.prototype;
    const getItem = proto.getItem;
    const setItem = proto.setItem;
    const removeItem = proto.removeItem;
    const refuse = (key) => {
      if (typeof key === 'string' && key.startsWith('zemanister.ghost')) throw new DOMException('The operation is insecure.', 'SecurityError');
    };
    proto.getItem = function (key) {
      refuse(key);
      return getItem.call(this, key);
    };
    proto.setItem = function (key, value) {
      refuse(key);
      return setItem.call(this, key, value);
    };
    proto.removeItem = function (key) {
      refuse(key);
      return removeItem.call(this, key);
    };
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const still = { throttle: 0, steer: 0, brake: false, boost: false };
  const kit = {
    sleep,
    /** What the bus said since the list was last emptied. */
    heard: [],
    tapped: false,
    get z() {
      return window.__zemanister;
    },
    get ctx() {
      return window.__zemanister.ctx;
    },
    /** The ghost system's debug object, or null where the system is not installed. */
    get g() {
      const system = window.__zemanister.systems.ghosts;
      return system && system.debug ? system.debug : null;
    },
    tap() {
      if (kit.tapped) return;
      kit.tapped = true;
      const events = kit.ctx.events;
      for (const type of ['ui:notice', 'ghost:change', 'physics:impact', 'activity:finish', 'activity:cancel', 'rover:shift']) {
        // (The payload of 'rover:shift' is reused: only the fact is kept.)
        events.on(type, (payload) => {
          const p = payload || {};
          kit.heard.push({ type, text: p.text ?? null, shown: p.shown ?? null, reason: p.reason ?? null, kind: p.kind ?? null, other: p.other ?? null });
        });
      }
    },
    notices(text) {
      return kit.heard.filter((event) => event.type === 'ui:notice' && event.text === text).length;
    },
    async until(test, ms = 20000, every = 50) {
      const from = performance.now();
      while (!test()) {
        if (performance.now() - from > ms) return false;
        await sleep(every);
      }
      return true;
    },
    /** The game is the visitor's to drive: started, the opening sweep over, no curtain. */
    async calm(ms = 30000) {
      const ok = await kit.until(() => kit.ctx.state.started && !kit.ctx.state.cinematic && !kit.ctx.state.transit, ms, 100);
      const rig = kit.ctx.cameraRig;
      if (ok && rig && typeof rig.playIntro === 'function') await Promise.race([rig.playIntro(), sleep(15000)]);
      return ok;
    },
    pause(on) {
      if (kit.ctx.state.paused !== on) kit.ctx.events.emit('pause', { paused: on });
    },
    /** `n` fixed steps of the paused game, `chunk` of them to a drawn frame. */
    async step(n, chunk = 1) {
      let left = n;
      while (left > 0) {
        const now = Math.min(chunk, left);
        await kit.z.step(now);
        left -= now;
      }
    },
    /** Step one at a time until `test()`, at most `max` steps: the steps taken, or -1. */
    async stepUntil(test, max) {
      for (let done = 0; done < max; done++) {
        if (test()) return done;
        await kit.z.step(1);
      }
      return test() ? max : -1;
    },
    keys(prefix) {
      const out = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key !== null && key.startsWith(prefix)) out.push(key);
      }
      return out.sort();
    },
    /** To a place of any world: its world loaded, the place built, what stands round it built, the game running. */
    async go(zone) {
      kit.pause(false);
      kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
      const went = await kit.z.teleport(zone);
      if (!went) return false;
      const site = kit.ctx.worlds.site(zone);
      if (site) await site.ensure();
      if (typeof kit.ctx.stream.warm === 'function') await Promise.race([kit.ctx.stream.warm(), sleep(20000)]);
      await sleep(700);
      return true;
    },
    run() {
      return kit.ctx.activities.current;
    },
    /** End whatever run is on. */
    end() {
      if (kit.ctx.activities.current) kit.ctx.activities.cancel('ghost.mjs');
    },
    /**
     * Start a run of `activity`, paused, hands off: from the pad `padId` if it is in reach
     * ('pad'), else where the rover stands ('spot'). Null if no run of it began.
     */
    async begin(padId, activity) {
      kit.end();
      kit.pause(true);
      kit.z.drive(still);
      const pad = kit.ctx.interactions.all.find((item) => item.id === padId);
      const byPad = Boolean(pad && typeof pad.onActivate === 'function');
      if (byPad) pad.onActivate();
      else if (!kit.g || !kit.g.start(activity)) return null;
      const run = kit.run();
      return run && run.def.id === activity ? (byPad ? 'pad' : 'spot') : null;
    },
    /** Step through what is left of the countdown: true on the step the run is first running. */
    async toGo(max = 400) {
      return (await kit.stepUntil(() => kit.run() !== null && kit.run().phase === 'running', max)) >= 0;
    },
    /** Step until the run's clock reads `clock`. */
    async toClock(clock, max = 1200) {
      return (await kit.stepUntil(() => kit.run() === null || kit.run().time >= clock - 1e-6, max)) >= 0 && kit.run() !== null;
    },
    body() {
      const t = kit.ctx.rover.body.translation();
      return [t.x, t.y, t.z];
    },
    rover() {
      const rover = kit.ctx.rover;
      return { x: rover.position.x, y: rover.position.y, z: rover.position.z, heading: rover.heading };
    },
    cam() {
      const c = kit.ctx.camera.position;
      return [c.x, c.y, c.z];
    },
    /**
     * Where a run of `activity` begins: the rover as the start leaves it, with its axes on the
     * ground (`f` along its nose, `r` to its right). The run is ended again.
     */
    async mark(padId, activity) {
      const how = await kit.begin(padId, activity);
      if (!how) return null;
      await kit.step(6, 2);
      const at = kit.rover();
      kit.end();
      return { ...at, fx: -Math.sin(at.heading), fz: -Math.cos(at.heading), rx: Math.cos(at.heading), rz: -Math.sin(at.heading), how };
    },
    /** A point `ahead` metres along the mark's nose and `right` metres to its right, at its height. */
    off(mark, ahead, right) {
      return [mark.x + mark.fx * ahead + mark.rx * right, mark.y, mark.z + mark.fz * ahead + mark.rz * right];
    },
    /** A result behind the activity, so that a stored ghost of it is not refused for having none. */
    record(activity, value) {
      if (kit.ctx.activities.record(activity).best === null) kit.ctx.activities.report(activity, value);
    },
    /** The debug object a place hangs on its own group (the circuit, the canyon), found by a field only it has. */
    placeDebug(field) {
      let found = null;
      kit.ctx.scene.traverse((object) => {
        const debug = object.userData ? object.userData.debug : null;
        if (!found && debug && typeof debug === 'object' && field in debug) found = debug;
      });
      return found;
    },
    index(env) {
      try {
        return JSON.parse(window.localStorage.getItem(env.keys.index) || 'null');
      } catch {
        return 'unreadable';
      }
    },
    /** The pause menu's "Ghost runs" row as the page has it; null if there is no such switch. */
    row() {
      const button = document.querySelector('button[aria-labelledby="set-ghosts"]');
      if (!button) return null;
      const row = button.closest('.setting');
      const label = document.getElementById('set-ghosts');
      return { hidden: row ? row.hidden : null, checked: button.getAttribute('aria-checked'), role: button.getAttribute('role'), label: label ? label.textContent : null };
    },
    /** Open the pause menu as the pause key does, or close it. True if it stands as asked. */
    async menu(open) {
      const isOpen = () => {
        const el = document.querySelector('button[aria-labelledby="set-ghosts"]');
        return Boolean(el && el.getClientRects().length > 0) || (kit.ctx.state.paused && kit.ctx.state.inputLocked);
      };
      // The interface passes over a second pause press within 300 ms of the first.
      await sleep(400);
      if (isOpen() !== open) kit.ctx.events.emit('action:pause');
      await sleep(400);
      return isOpen() === open;
    },
  };
  window.__kit = kit;
}

/* ---------------------------------------------------------------- checks, in the page */

function pageBoot(env) {
  const kit = window.__kit;
  const g = kit.g;
  return {
    installed: g !== null,
    systems: Object.keys(kit.z.systems).filter((name) => !name.includes(':')),
    ids: g ? [...g.ids] : [],
    built: g ? g.built : null,
    reads: g ? g.reads : null,
    shown: g ? g.shown : null,
    storage: g ? g.storage : null,
    keys: kit.keys('zemanister.ghost'),
    index: kit.index(env),
    failures: [...kit.z.failures],
  };
}

async function pageRecord({ env, place, steps }) {
  const kit = window.__kit;
  const g = kit.g;
  if (!(await kit.go(place.zone))) return { error: `"${place.zone}" could not be reached` };
  g.clear();
  g.flush();
  // The once-per-browser word has been said already if an earlier check of this run kept a ghost.
  const metBefore = Boolean((kit.index(env) || {}).met);
  kit.heard.length = 0;
  const how = await kit.begin(place.pad, place.id);
  if (!how) return { error: `no run of ${place.id} could be started` };
  const builtAtCountdown = g.built;
  if (!(await kit.toGo())) return { error: 'GO never came' };
  const mark = kit.rover();
  kit.z.drive({ throttle: 1, steer: 0, brake: false, boost: false });
  // After a step the body stands where the recorder will read it on the next: at the clock one step on.
  const pairs = [];
  for (let i = 0; i < steps; i++) {
    await kit.z.step(1);
    const run = kit.run();
    if (!run) return { error: `the run ended by itself after ${i + 1} steps: ${JSON.stringify(kit.heard.filter((event) => event.type === 'activity:cancel'))}` };
    pairs.push([run.time + env.dt, ...kit.body()]);
  }
  const clock = kit.run().time;
  const recording = g.recording;
  const end = kit.rover();
  kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
  const outcome = kit.ctx.activities.finish();
  const kept = g.kept(place.id);
  let worst = 0;
  let worstAt = -1;
  let compared = 0;
  for (const [t, x, y, z] of pairs) {
    if (t > clock + 1e-9) continue;
    const pose = g.poseAt(place.id, t);
    if (!pose) break;
    const off = Math.hypot(pose.position[0] - x, pose.position[1] - y, pose.position[2] - z);
    compared++;
    if (off > worst) {
      worst = off;
      worstAt = t;
    }
  }
  g.flush();
  const text = window.localStorage.getItem(env.keys.run + place.id);
  return {
    how,
    builtAtCountdown,
    clock,
    recording,
    travelled: Math.hypot(end.x - mark.x, end.z - mark.z),
    outcome: outcome ? { id: outcome.id, value: outcome.value, improved: outcome.improved } : null,
    kept,
    worst,
    worstAt,
    compared,
    chars: text === null ? -1 : text.length,
    index: kit.index(env),
    metBefore,
    keptSaid: kit.notices(env.said.kept),
    storage: g.storage,
    counts: g.counts,
  };
}

/** A real ghost at a place: a run from its pad, `steps` of throttle, finished. Used by the checks that need one in hand. */
async function pageLay({ place, steps }) {
  const kit = window.__kit;
  const g = kit.g;
  g.clear(place.id);
  const how = await kit.begin(place.pad, place.id);
  if (!how) return { error: `no run of ${place.id} could be started` };
  if (!(await kit.toGo())) return { error: 'GO never came' };
  kit.z.drive({ throttle: 1, steer: 0, brake: false, boost: false });
  await kit.step(steps, 4);
  if (!kit.run()) return { error: `the run ended by itself: ${JSON.stringify(kit.heard.filter((event) => event.type === 'activity:cancel').slice(-1))}` };
  kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
  const outcome = kit.ctx.activities.finish();
  g.flush();
  return { how, value: outcome ? outcome.value : null, kept: g.kept(place.id) };
}

async function pageReplay({ env, place }) {
  const kit = window.__kit;
  const g = kit.g;
  kit.heard.length = 0;
  const how = await kit.begin(place.pad, place.id);
  if (!how) return { error: `no run of ${place.id} could be started` };
  // A second into the countdown, thirty drawn frames: past the eight it is drawn tiny, and risen.
  await kit.step(60, 2);
  const waiting = g.replay;
  const first = g.poseAt(place.id, 0);
  const object = g.object;
  const wait =
    waiting && first && object
      ? {
          state: waiting.state,
          visible: waiting.visible,
          gap: waiting.gap,
          scale: object.scale.x,
          off: Math.hypot(object.position.x - first.position[0], object.position.y - first.position[1], object.position.z - first.position[2]),
        }
      : null;
  const said = kit.heard.filter((event) => event.type === 'ui:notice' && typeof event.text === 'string' && event.text.startsWith(env.said.course)).map((event) => event.text);
  if (!(await kit.toGo())) return { error: 'GO never came' };
  // The ghost drives off; the rover waits a second and a half and follows. Three seconds in, the ghost is ahead and in view.
  await kit.step(90, 1);
  kit.z.drive({ throttle: 1, steer: 0, brake: false, boost: false });
  await kit.step(90, 1);
  kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
  const on = g.replay;
  const clock = kit.run() ? kit.run().time : null;
  const started = kit.ctx.quality.settings.tier;
  const tiers = {};
  for (const tier of [started, ...['high', 'medium', 'low'].filter((name) => name !== started)]) {
    if (tier !== started) kit.ctx.quality.set(tier, true);
    g.show(true);
    await kit.z.step(1);
    await kit.z.renderStats();
    const visible = g.replay ? g.replay.visible : false;
    const withGhost = await kit.z.renderStats();
    g.show(false);
    const without = await kit.z.renderStats();
    // (Its depth pass is the first of its two meshes: left out on a world in MASKLESS.)
    tiers[tier] = { visible, with: withGhost.calls, without: without.calls, hiddenAtOnce: g.object ? !g.object.visible : null, masked: g.object ? g.object.children[0].visible : null };
  }
  kit.ctx.quality.set(started, true);
  g.show(true);
  kit.end();
  return { how, wait, said, on, clock, tiers, value: g.kept(place.id) ? g.kept(place.id).value : null };
}

async function pageSolid({ place, steps }) {
  const kit = window.__kit;
  const g = kit.g;
  kit.record(place.id, 9);
  g.clear(place.id);
  const mark = await kit.mark(place.pad, place.id);
  if (!mark) return { error: `no run of ${place.id} could be started` };
  const drive = async () => {
    if (!(await kit.begin(place.pad, place.id)) || !(await kit.toGo())) return null;
    kit.heard.length = 0;
    kit.z.drive({ throttle: 1, steer: 0, brake: false, boost: false });
    const track = [];
    for (let i = 0; i < steps; i++) {
      await kit.z.step(1);
      track.push(kit.body());
    }
    const facts = {
      track,
      speed: kit.ctx.rover.speed,
      impacts: kit.heard.filter((event) => event.type === 'physics:impact' && (event.kind === 'rover' || event.other === 'rover')).length,
      replay: g.replay ? { id: g.replay.id, state: g.replay.state } : null,
    };
    kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
    kit.end();
    return facts;
  };
  // The same drive twice: with nothing on the course, and with a ghost standing where the rover drives.
  const alone = await drive();
  const planted = g.plant(place.id, [kit.off(mark, 1.2, 0)], 20);
  const through = await drive();
  if (!alone || !through) return { error: 'the two drives could not both be made' };
  let apart = 0;
  for (let i = 0; i < steps; i++) apart = Math.max(apart, Math.hypot(alone.track[i][0] - through.track[i][0], alone.track[i][1] - through.track[i][1], alone.track[i][2] - through.track[i][2]));
  const last = through.track[steps - 1];
  const went = Math.hypot(last[0] - mark.x, last[2] - mark.z);

  const stand = async (point) => {
    if (!g.plant(place.id, [point], 20)) return null;
    if (!(await kit.begin(place.pad, place.id))) return null;
    await kit.step(60, 2);
    const r = g.replay;
    return r ? { state: r.state, visible: r.visible, near: r.near, lens: r.lens, fade: r.fade, gap: r.gap, eye: Math.hypot(r.position[0] - kit.cam()[0], r.position[1] - kit.cam()[1], r.position[2] - kit.cam()[2]) } : null;
  };
  const abreast = await stand(kit.off(mark, 0, 1.5));
  const same = await stand([mark.x, mark.y, mark.z]);
  // Two metres from the lens, on the line from it to the rover.
  const cam = kit.cam();
  const reach = Math.hypot(mark.x - cam[0], mark.y - cam[1], mark.z - cam[2]) || 1;
  const lens = await stand([cam[0] + ((mark.x - cam[0]) / reach) * 2, cam[1] + ((mark.y - cam[1]) / reach) * 2, cam[2] + ((mark.z - cam[2]) / reach) * 2]);
  kit.end();
  g.clear(place.id);
  return { how: mark.how, planted, apart, went, aloneSpeed: alone.speed, throughSpeed: through.speed, aloneImpacts: alone.impacts, throughImpacts: through.impacts, through: through.replay, abreast, same, lens, lensReach: reach };
}

async function pageEnds({ place }) {
  const kit = window.__kit;
  const g = kit.g;
  kit.record(place.id, 9);
  g.clear(place.id);
  const mark = await kit.mark(place.pad, place.id);
  if (!mark) return { error: `no run of ${place.id} could be started` };
  // A ghost of three seconds, three metres to the right of the mark and driving five metres on.
  const planted = g.plant(place.id, [kit.off(mark, 0, 3), kit.off(mark, 5, 3)], 3);
  const before = g.kept(place.id);
  if (!(await kit.begin(place.pad, place.id)) || !(await kit.toGo())) return { error: 'the run could not be started' };
  const at = async (clock) => {
    if (!(await kit.toClock(clock))) return null;
    const r = g.replay;
    return r ? { state: r.state, visible: r.visible, clock: r.clock, fade: r.fade } : { state: 'none', visible: false, clock: null, fade: 0 };
  };
  const mid = await at(2.5);
  const linger = await at(3.2);
  const gone = await at(3.8);
  const recording = g.recording;
  const keptCount = g.counts.kept;
  kit.end();
  const facts = { how: mark.how, planted, before, mid, linger, gone, recording, recordingAfter: g.recording, after: g.kept(place.id), keptBy: g.counts.kept - keptCount };
  g.clear(place.id);
  return facts;
}

async function pageClock({ place }) {
  const kit = window.__kit;
  const g = kit.g;
  g.clear(place.id);
  if (!(await kit.begin(place.pad, place.id)) || !(await kit.toGo())) return { error: 'the run could not be started' };
  kit.z.drive({ throttle: 1, steer: 0, brake: false, boost: false });
  await kit.step(45, 1);
  const before = g.recording ? g.recording.samples : -1;
  const jumpedFrom = kit.run().time;
  // The pose the recorder reads on the step that sees the jump: where the body stands now.
  const held = kit.body();
  kit.ctx.activities.addTime(4);
  await kit.z.step(1);
  const after = g.recording ? g.recording.samples : -1;
  await kit.step(30, 1);
  const clock = kit.run() ? kit.run().time : null;
  kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
  const outcome = kit.ctx.activities.finish();
  const kept = g.kept(place.id);
  const from = (t) => {
    const pose = g.poseAt(place.id, t);
    return pose ? Math.hypot(pose.position[0] - held[0], pose.position[1] - held[1], pose.position[2] - held[2]) : null;
  };
  const jump = {
    before,
    after,
    jumpedFrom,
    clock,
    finished: outcome !== null,
    kept,
    // Inside the four seconds: where it stood. Before and after them: somewhere else.
    standing: [from(jumpedFrom + 0.3), from(jumpedFrom + 2), from(jumpedFrom + 3.8)],
    moving: [from(jumpedFrom - 0.4), clock === null ? null : from(clock - 0.05)],
  };

  if (!(await kit.begin(place.pad, place.id)) || !(await kit.toGo())) return { error: 'the second run could not be started', jump };
  kit.z.drive({ throttle: 1, steer: 0, brake: false, boost: false });
  await kit.step(60, 1);
  const full = g.recording ? g.recording.samples : -1;
  kit.ctx.activities.addTime(-kit.run().time);
  await kit.z.step(1);
  const left = g.recording ? g.recording.samples : -1;
  kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
  kit.end();
  g.clear(place.id);
  return { jump, back: { full, left } };
}

async function pageCorrupt({ env, place }) {
  const kit = window.__kit;
  const g = kit.g;
  kit.record(place.id, 9);
  g.clear(place.id);
  const mark = await kit.mark(place.pad, place.id);
  if (!mark) return { error: `no run of ${place.id} could be started` };
  if (!g.plant(place.id, [kit.off(mark, 0, 3)], 5)) return { error: 'a ghost could not be planted' };
  g.flush();
  const key = env.keys.run + place.id;
  const good = window.localStorage.getItem(key);
  if (good === null) return { error: `nothing was written under ${key}` };
  const stored = JSON.parse(good);
  const bytes = Uint8Array.from(atob(stored.d), (c) => c.charCodeAt(0));
  // The first sample's quaternion: bytes 6 … 13.
  for (let i = 6; i < 14; i++) bytes[i] = 0;
  let zeroed = '';
  for (const byte of bytes) zeroed += String.fromCharCode(byte);
  const texts = {
    'as it was written': good,
    'another course (c: 99)': JSON.stringify({ ...stored, c: 99 }),
    'another epoch (e: 99)': JSON.stringify({ ...stored, e: 99 }),
    garbage: '{"v":1,"e":1,"c":',
    '50,000 characters': JSON.stringify({ ...stored, pad: 'x'.repeat(50000) }),
    'a short d': JSON.stringify({ ...stored, d: stored.d.slice(0, -4) }),
    'a zero quaternion': JSON.stringify({ ...stored, d: btoa(zeroed) }),
  };
  const cases = {};
  for (const [name, text] of Object.entries(texts)) {
    g.clear(place.id);
    window.localStorage.setItem(key, text);
    let kept = null;
    let threw = null;
    try {
      kept = g.kept(place.id);
    } catch (err) {
      threw = String(err);
    }
    cases[name] = { kept: kept !== null, key: window.localStorage.getItem(key) !== null, threw };
  }

  // A ghost that begins 40 m from where this run does: of another course.
  g.clear(place.id);
  const far = g.plant(place.id, [kit.off(mark, 40, 0)], 20);
  const dropped = g.counts.dropped;
  if (!(await kit.begin(place.pad, place.id))) return { error: 'the run could not be started', cases };
  await kit.step(60, 2);
  const waiting = g.replay ? g.replay.state : null;
  if (!(await kit.toGo())) return { error: 'GO never came', cases };
  await kit.step(3, 1);
  const afar = { planted: far, waiting, kept: g.kept(place.id) !== null, key: window.localStorage.getItem(key) !== null, replay: g.replay !== null, droppedBy: g.counts.dropped - dropped };
  kit.end();
  return { how: mark.how, chars: good.length, cases, afar };
}

async function pageFull({ env, place }) {
  const kit = window.__kit;
  const g = kit.g;
  kit.record(place.id, 9);
  g.clear(place.id);
  const mark = await kit.mark(place.pad, place.id);
  if (!mark) return { error: `no run of ${place.id} could be started` };
  const key = env.keys.run + place.id;
  const there = () => window.localStorage.getItem(key) !== null;
  g.plant(place.id, [kit.off(mark, 0, 3)], 5);
  g.flush();
  const first = { key: there(), storage: g.storage };
  kit.heard.length = 0;
  g.failWrites(1);
  const planted = g.plant(place.id, [kit.off(mark, 0, 3)], 6);
  g.flush();
  const full = { planted, storage: g.storage, key: there(), said: kit.notices(env.said.full), inHand: g.kept(place.id), listed: (kit.index(env) || {}).kept, failed: g.counts.failedWrites };
  let replay = null;
  if (await kit.begin(place.pad, place.id)) {
    await kit.step(60, 2);
    replay = g.replay ? { id: g.replay.id, state: g.replay.state, value: g.replay.value } : null;
    kit.end();
  }
  // A second run that finds no room: the visitor has been told.
  g.failWrites(1);
  g.plant(place.id, [kit.off(mark, 0, 3)], 5);
  g.flush();
  const again = { said: kit.notices(env.said.full), storage: g.storage };
  // And one that goes in.
  g.plant(place.id, [kit.off(mark, 0, 3)], 5);
  g.flush();
  const mended = { storage: g.storage, key: there() };
  g.clear(place.id);
  return { how: mark.how, first, full, replay, again, mended };
}

async function pageBlocked({ env, place }) {
  const kit = window.__kit;
  const g = kit.g;
  const atBoot = { storage: g.storage, shown: g.shown, reads: g.reads };
  if (!(await kit.go(place.zone))) return { error: `"${place.zone}" could not be reached` };
  kit.heard.length = 0;
  const mark = await kit.mark(place.pad, place.id);
  if (!mark) return { error: `no run of ${place.id} could be started` };
  const planted = g.plant(place.id, [kit.off(mark, 0, 3)], 5);
  let threw = null;
  try {
    g.flush();
  } catch (err) {
    threw = String(err);
  }
  let replay = null;
  if (await kit.begin(place.pad, place.id)) {
    await kit.step(60, 2);
    replay = g.replay ? { id: g.replay.id, state: g.replay.state } : null;
    kit.end();
  }
  return { atBoot, planted, threw, storage: g.storage, replay, said: kit.heard.filter((event) => event.type === 'ui:notice' && event.text === env.said.full).length, failures: [...kit.z.failures] };
}

async function pageSwitch({ env, place }) {
  const kit = window.__kit;
  const g = kit.g;
  if (!(await kit.go(place.zone))) return { error: `"${place.zone}" could not be reached` };
  kit.record(place.id, 9);
  g.clear(place.id);
  g.show(true);
  const mark = await kit.mark(place.pad, place.id);
  if (!mark) return { error: `no run of ${place.id} could be started` };
  g.plant(place.id, [kit.off(mark, 0, 3)], 20);
  if (!(await kit.begin(place.pad, place.id))) return { error: 'the run could not be started' };
  await kit.step(60, 2);
  const before = g.replay ? g.replay.visible : null;
  kit.heard.length = 0;
  kit.ctx.events.emit('ghost:show', { shown: false });
  // No frame has been stepped since.
  const off = { visible: g.replay ? g.replay.visible : null, object: g.object ? g.object.visible : null, shown: g.shown, said: kit.heard.filter((event) => event.type === 'ghost:change').map((event) => event.shown) };
  kit.end();

  // The pause menu, as the pause key opens it.
  kit.pause(false);
  const opened = await kit.menu(true);
  const rowOff = kit.row();
  const button = document.querySelector('button[aria-labelledby="set-ghosts"]');
  let rowOn = null;
  let rowBack = null;
  if (button) {
    button.click();
    await kit.sleep(150);
    rowOn = { ...kit.row(), shown: g.shown };
    button.click();
    await kit.sleep(150);
    rowBack = { ...kit.row(), shown: g.shown };
  }
  const closed = await kit.menu(false);
  g.flush();
  return { how: mark.how, before, off, opened, rowOff, rowOn, rowBack, closed, index: kit.index(env) };
}

/** After a reload with the switch left off and a real ghost stored. */
async function pageReloaded({ env, place }) {
  const kit = window.__kit;
  const g = kit.g;
  const atBoot = { shown: g.shown, built: g.built, reads: g.reads, index: kit.index(env) };
  if (!(await kit.go(place.zone))) return { error: `"${place.zone}" could not be reached` };
  const kept = g.kept(place.id);
  let replay = null;
  if (await kit.begin(place.pad, place.id)) {
    await kit.step(60, 2);
    replay = g.replay ? { id: g.replay.id, state: g.replay.state, visible: g.replay.visible } : null;
    kit.end();
  }
  g.show(true);
  g.flush();
  return { atBoot, kept, replay, shownAfter: g.shown, indexAfter: kit.index(env) };
}

/** Stand a ghost of the circuit's own in its own store, for the next load of the page to find. */
async function pageCircuitGhost() {
  const kit = window.__kit;
  if (!(await kit.go('circuit'))) return { error: 'the circuit could not be reached' };
  const debug = kit.placeDebug('lineS');
  const zone = kit.ctx.worlds.current.zones.find((each) => each.id === 'circuit');
  if (!debug || !zone) return { error: 'the circuit has no debug object on its group' };
  // On the centre-line, 14 m past the line, for 40 s: the lap the record below is of.
  const pose = debug.poseAt(debug.lineS + 14, 0);
  const seconds = 40;
  const d = [];
  for (let i = 0; i <= seconds * 15; i++) d.push(Math.round((pose.x - zone.center[0]) * 100), 86, Math.round((pose.z - zone.center[1]) * 100), 0);
  window.localStorage.setItem('zemanister.circuit.ghost.v1', JSON.stringify({ v: 1, t: seconds, r: 15, s: [], d }));
  return { at: [pose.x, pose.z] };
}

async function pageOwnGhosts({ frames }) {
  const kit = window.__kit;
  const g = kit.g;
  g.show(true);
  /* The circuit: a standing start, over the line, then stand on the brakes with its ghost on the track. */
  if (!(await kit.go('circuit'))) return { error: 'the circuit could not be reached' };
  const circuit = kit.placeDebug('lineS');
  if (!circuit) return { error: 'the circuit has no debug object on its group' };
  const lap = async () => {
    if (!(await kit.begin('circuit-start', 'circuit.lap')) || !(await kit.toGo())) return false;
    kit.z.drive({ throttle: 1, steer: 0, brake: false, boost: false });
    const shown = await kit.stepUntil(() => Boolean(circuit.ghost && circuit.ghost.visible), 400);
    kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
    return shown >= 0;
  };
  const loaded = circuit.ghost ? { time: circuit.ghost.time, samples: circuit.ghost.samples } : null;
  const showed = await lap();
  let seen = 0;
  for (let i = 0; i < frames; i++) {
    await kit.z.step(1);
    if (circuit.ghost && circuit.ghost.visible) seen++;
  }
  const reads = g.reads;
  g.show(false);
  await kit.z.step(1);
  const hidden = circuit.ghost ? !circuit.ghost.visible : null;
  g.show(true);
  const again = await lap();
  kit.end();

  /* The canyon: its ghost is read when Mars is built, so it is stored first. */
  const seconds = 60;
  const d = [];
  for (let i = 0; i <= seconds * 15; i++) d.push(300, 86, 300, 0, 0);
  window.localStorage.setItem('zemanister.canyon.v1', JSON.stringify({ v: 1, l: [], t: seconds, r: 15, d }));
  const marsWasLoaded = kit.ctx.worlds.loaded('mars');
  kit.ctx.activities.report('canyon.run', seconds);
  if (!(await kit.go('canyon'))) return { error: 'the canyon could not be reached', circuit: { loaded, showed, seen, reads, hidden, again } };
  const canyon = kit.placeDebug('retry');
  if (!canyon) return { error: 'the canyon has no debug object on its group', circuit: { loaded, showed, seen, reads, hidden, again } };
  const run = async () => {
    if (!(await kit.begin('canyon-start', 'canyon.run')) || !(await kit.toGo())) return null;
    await kit.step(5, 1);
    return canyon.ghost ? canyon.ghost.visible : null;
  };
  const canyonLoaded = canyon.ghost ? { time: canyon.ghost.time, samples: canyon.ghost.samples } : null;
  const canyonOn = await run();
  g.show(false);
  await kit.z.step(1);
  const canyonOff = canyon.ghost ? canyon.ghost.visible : null;
  const canyonStaysOff = await run();
  g.show(true);
  const canyonAgain = await run();
  kit.end();
  g.flush();
  return {
    circuit: { loaded, showed, seen, reads, hidden, again },
    canyon: { marsWasLoaded, loaded: canyonLoaded, on: canyonOn, off: canyonOff, staysOff: canyonStaysOff, again: canyonAgain },
    readsAtEnd: g.reads,
  };
}

async function pageClear({ env, place }) {
  const kit = window.__kit;
  const g = kit.g;
  if (!(await kit.go(place.zone))) return { error: `"${place.zone}" could not be reached` };
  kit.record(place.id, 9);
  const mark = await kit.mark(place.pad, place.id);
  if (!mark) return { error: `no run of ${place.id} could be started` };
  g.plant(place.id, [kit.off(mark, 0, 3)], 5);
  g.flush();
  const before = kit.keys(env.keys.run);
  kit.ctx.activities.clearRecords();
  g.flush();
  return { before, after: kit.keys(env.keys.run), kept: g.ids.filter((id) => g.kept(id) !== null), index: kit.index(env) };
}

/** Mars: a run that drives out over the horizon, with a ghost beside it. */
async function pageCarry({ bearing, attempt }) {
  const kit = window.__kit;
  const g = kit.g;
  const id = 'dunes.samples';
  const sleep = kit.sleep;
  if (!(await kit.go('dunes'))) return { error: 'Mars could not be reached' };
  const def = kit.ctx.worlds.current;
  if (def.id !== 'mars') return { error: `the rover is on ${def.id}, not on Mars` };
  if (def.surface !== 'field' || !def.rim || def.rim.kind !== 'curve') return { skipped: 'Mars does not end in its own curve: there is no carry to drive through' };
  const ctx = kit.ctx;
  const [cx, cz] = def.center;
  const R = def.radius;
  const inside = 25;
  const at = (degrees, r) => {
    const a = (degrees * Math.PI) / 180;
    return { x: cx + Math.sin(a) * r, z: cz - Math.cos(a) * r };
  };
  // The way out, as scripts/seam.mjs finds it: clear of every place, dry, with no step in the ground.
  const discs = def.zones.map((zone) => ({ x: zone.center[0], z: zone.center[1], r: zone.radius }));
  const home = def.life && def.life.settlement;
  if (home) discs.push({ x: home.center[0], z: home.center[1], r: home.radius });
  const toSegment = (px, pz, a, b) => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(px - a.x - dx * t, pz - a.z - dz * t);
  };
  const blocked = (degrees) => {
    const a = at(degrees, R - inside - 6);
    const b = at(degrees, R);
    for (const disc of discs) if (toSegment(disc.x, disc.z, a, b) <= disc.r + 8) return true;
    let last = null;
    for (let r = R - inside - 6; r <= R; r += 1) {
      const p = at(degrees, r);
      const body = ctx.water && ctx.water.bodyAt ? ctx.water.bodyAt(p.x, p.z) : null;
      const height = ctx.terrain.heightAt(p.x, p.z);
      if (ctx.terrain.surfaceAt(p.x, p.z) === 'void' || (body && body.level > height + 0.3)) return true;
      if (last !== null && Math.abs(height - last) > 0.5) return true;
      last = height;
    }
    return false;
  };
  let used = (((bearing + attempt * 13) % 360) + 360) % 360;
  for (let tries = 0; blocked(used); tries++) {
    if (tries >= 50) return { error: `no clear way out of Mars was found from bearing ${bearing} on` };
    used = (used + 7) % 360;
  }
  const start = at(used, R - inside);
  const far = at(used, R + 60);
  const heading = Math.atan2(-(far.x - start.x), -(far.z - start.z));
  ctx.rover.teleport(start.x, start.z, heading);
  if (typeof ctx.stream.warm === 'function') await Promise.race([ctx.stream.warm(), sleep(20000)]);
  await sleep(1200);

  // Its ghost: the same way out, three metres to the right, over five seconds.
  g.clear(id);
  const here = kit.rover();
  const rx = Math.cos(heading);
  const rz = -Math.sin(heading);
  const end = at(used, R + 20);
  const planted = g.plant(id, [[here.x + rx * 3, here.y, here.z + rz * 3], [end.x + rx * 3, here.y, end.z + rz * 3]], 5);
  kit.pause(true);
  kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
  kit.heard.length = 0;
  if (!g.start(id)) return { error: 'debug.start("dunes.samples") refused', planted };
  if (!(await kit.toGo())) return { error: 'GO never came', planted };
  kit.z.drive({ throttle: 1, steer: 0, brake: false, boost: true });
  const edge = kit.z.edge;
  const wraps = edge.wraps;
  let endedAt = -1;
  let carriedAt = -1;
  let shownInRun = 0;
  let shownAtCarry = null;
  let shownAfterCarry = 0;
  let steps = 0;
  for (; steps < 1800; steps++) {
    await kit.z.step(1);
    const visible = Boolean(g.replay && g.replay.visible);
    if (endedAt < 0 && kit.run() === null) endedAt = steps;
    if (endedAt < 0 && visible) shownInRun++;
    if (carriedAt < 0 && edge.wraps > wraps) {
      carriedAt = steps;
      shownAtCarry = visible;
    } else if (carriedAt >= 0 && visible) shownAfterCarry++;
    if (carriedAt >= 0 && steps > carriedAt + 30) break;
  }
  kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
  const cancels = kit.heard.filter((event) => event.type === 'activity:cancel').map((event) => event.reason);
  const facts = { bearing: used, planted, steps, endedAt, carriedAt, shownInRun, shownAtCarry, shownAfterCarry, cancels, recording: g.recording, replay: g.replay !== null, past: edge.past };
  g.clear(id);
  return facts;
}

async function pageSkipped({ env, place }) {
  const kit = window.__kit;
  const installed = kit.g !== null;
  const opened = await kit.menu(true);
  const row = kit.row();
  await kit.menu(false);
  if (!(await kit.go(place.zone))) return { error: `"${place.zone}" could not be reached`, installed, row };
  const how = await (async () => {
    kit.end();
    kit.pause(true);
    kit.z.drive({ throttle: 0, steer: 0, brake: false, boost: false });
    const pad = kit.ctx.interactions.all.find((item) => item.id === place.pad);
    if (!pad || typeof pad.onActivate !== 'function') return null;
    pad.onActivate();
    return kit.run() && kit.run().def.id === place.id ? 'pad' : null;
  })();
  let outcome = null;
  if (how && (await kit.toGo())) {
    kit.z.drive({ throttle: 1, steer: 0, brake: false, boost: false });
    await kit.step(120, 4);
    kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
    outcome = kit.ctx.activities.finish();
  }
  return { installed, opened, row, how, finished: outcome !== null, keys: kit.keys(env.keys.run), failures: [...kit.z.failures] };
}

/** Leave exactly one stored ghost behind, of `keep`, with a result behind it. */
async function pageOnly({ env, keep, zone }) {
  const kit = window.__kit;
  const g = kit.g;
  if (!(await kit.go(zone))) return { error: `"${zone}" could not be reached` };
  g.clear();
  kit.record(keep, 30);
  const here = kit.rover();
  const planted = g.plant(keep, [[here.x + 3, here.y, here.z]], 5);
  g.flush();
  return { planted, keys: kit.keys(env.keys.run), index: kit.index(env) };
}

/** What stands at boot, before anything is driven; then, with `trip`, a quick trip to that place. */
async function pageBuilt({ env, trip }) {
  const kit = window.__kit;
  const g = kit.g;
  const atBoot = { built: g.built, world: kit.ctx.worlds.current.id, listed: Object.keys((kit.index(env) || {}).kept || {}) };
  if (!trip) return { atBoot };
  const went = await kit.z.teleport(trip);
  await kit.sleep(500);
  return { atBoot, went, world: kit.ctx.worlds.current.id, built: g.built };
}

async function pageBudget({ place, steps, wait }) {
  const kit = window.__kit;
  const g = kit.g;
  if (!(await kit.go(place.zone))) return { error: `"${place.zone}" could not be reached` };
  g.show(true);
  g.clear(place.id);
  // The ghost: a run from the pad with the throttle down.
  if (!(await kit.begin(place.pad, place.id)) || !(await kit.toGo())) return { error: `no run of ${place.id} could be started` };
  kit.z.drive({ throttle: 1, steer: 0, brake: false, boost: false });
  await kit.step(steps, 4);
  if (!kit.run()) return { error: 'the run that was to be the ghost ended by itself' };
  kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
  const laid = kit.ctx.activities.finish();
  if (!laid || !g.kept(place.id)) return { error: 'no ghost was kept of the first run' };
  // The replay: the same again, `wait` steps behind, so that the ghost is ahead and in the picture.
  if (!(await kit.begin(place.pad, place.id)) || !(await kit.toGo())) return { error: 'the second run could not be started' };
  let most = 0;
  let mostWith = 0;
  let withGhost = 0;
  let frames = 0;
  for (let i = 0; i < steps && kit.run() !== null; i++) {
    if (i === wait) kit.z.drive({ throttle: 1, steer: 0, brake: false, boost: false });
    await kit.z.step(1);
    const calls = kit.z.renderStats().calls;
    const visible = Boolean(g.replay && g.replay.visible);
    frames++;
    most = Math.max(most, calls);
    if (visible) {
      withGhost++;
      mostWith = Math.max(mostWith, calls);
    }
  }
  kit.z.drive({ throttle: 0, steer: 0, brake: true, boost: false });
  // And the same view without it.
  g.show(false);
  const without = (await kit.z.renderStats()).calls;
  g.show(true);
  kit.end();
  g.clear(place.id);
  return { frames, withGhost, most, mostWith, without, tier: kit.ctx.quality.settings.tier };
}

/* ------------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('ghost.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`ghost.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('ghost.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const tier = arg('quality', 'high');
if (!['high', 'medium', 'low'].includes(tier)) {
  console.error(`ghost.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const only = arg('only', '1,2,3,4,5,6,7,8,9,10,11').split(',').map((value) => Number(value.trim()));
if (only.length === 0 || only.some((n) => !Number.isInteger(n) || n < 1 || n > 11)) {
  console.error('ghost.mjs: --only takes check numbers, 1 to 11, e.g. 2,3,9');
  process.exit(2);
}
const bearing = Number(arg('bearing', '51'));
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));
if (!Number.isFinite(bearing) || !Number.isFinite(viewWidth) || !Number.isFinite(viewHeight) || !Number.isFinite(timeout)) {
  console.error('ghost.mjs: --bearing takes degrees, --size takes WxH, --timeout milliseconds');
  process.exit(2);
}

/** A promise that must settle in `ms`, or the check could not be run. */
const within = (promise, ms, what) =>
  Promise.race([
    promise,
    new Promise((_, reject) => {
      const timer = setTimeout(() => reject(new Error(`${what} did not finish in ${Math.round(ms / 1000)} s`)), ms);
      promise.then(
        () => clearTimeout(timer),
        () => clearTimeout(timer),
      );
    }),
  ]);

const num = (value, digits = 2) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : String(value));
const show = (value) => JSON.stringify(value);

console.log('[ghost] The ghost system, check by check. Headless Chrome has no real GPU: what is judged is where things are and what is drawn, not GPU time.');

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--use-angle=metal',
    '--ignore-gpu-blocklist',
    '--enable-gpu',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ],
});

/** Every expectation: which check, what, whether it held (null: not judged), and the numbers. */
const lines = [];
const facts = {};
const messages = [];
const broken = [];
let current = 0;
const expect = (name, ok, text) => {
  lines.push({ check: current, name, ok, text });
  const mark = ok === true ? 'ok  ' : ok === false ? 'FAIL' : '--  ';
  console.log(`  ${mark}  ${name}${text ? `: ${text}` : ''}`);
};

let page = null;

/** The page, loaded afresh with these extra query parameters, the game started and the visitor's to drive. */
async function open(extra = {}) {
  const url = new URL(baseUrl);
  url.searchParams.set('autostart', '1');
  url.searchParams.set('mute', '1');
  url.searchParams.set('q', tier);
  for (const [key, value] of Object.entries(extra)) {
    if (key === 'skip' && url.searchParams.get('skip')) url.searchParams.set('skip', `${url.searchParams.get('skip')},${value}`);
    else url.searchParams.set(key, String(value));
  }
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  const calm = await within(
    page.evaluate(async () => {
      window.__kit.tap();
      return window.__kit.calm();
    }),
    60000,
    'the start of the visit',
  );
  if (!calm) throw new Error("the game never became the visitor's to drive");
  await page.waitForTimeout(400);
}

/** One call into the page, with the facts it returns kept under the check's number. */
async function ask(label, fn, args, ms = 240000) {
  const result = await within(page.evaluate(fn, args), ms, label);
  (facts[current] ??= {})[label] = result;
  if (result && result.error) throw new Error(`${label}: ${result.error}`);
  return result;
}

/** The ghost system is there: every check but the one for ?skip=ghosts needs it. */
async function installed() {
  return page.evaluate(() => window.__kit.g !== null);
}

const checks = {
  1: {
    name: 'boot',
    async run() {
      await open();
      const f = await ask('boot', pageBoot, ENV);
      expect('the system is installed', f.installed, f.installed ? 'window.__zemanister.systems.ghosts.debug' : `no system named "ghosts" (installed: ${f.systems.join(', ')}): is src/main.ts wired (section 4.1 of the plan)?`);
      if (!f.installed) return;
      const same = f.ids.length === IDS.length && IDS.every((id) => f.ids.includes(id));
      expect('ids are the activities with a ghost', same, same ? f.ids.join(', ') : `${show(f.ids)}; expected ${show(IDS)} (section 4.9 of the plan: ghost: { course: 1 } in the worlds' data)`);
      expect('nothing is built', f.built === false, `built ${f.built}`);
      expect('no key of the ghosts', f.keys.length === 0, f.keys.length === 0 ? 'none begins with zemanister.ghost' : show(f.keys));
      expect('storage was read once', f.reads === 1, `reads ${f.reads}, storage "${f.storage}", shown ${f.shown}`);
      expect('nothing failed to build', f.failures.length === 0, f.failures.length === 0 ? '__zemanister.failures is empty' : show(f.failures));
    },
  },
  2: {
    name: 'record at the lake',
    async run() {
      await open();
      if (!(await installed())) throw new Error('the ghost system is not installed');
      const steps = 360;
      const f = await ask('record', pageRecord, { env: ENV, place: LAKE, steps });
      expect('a run was started', true, `from the ${f.how}; ${num(f.travelled, 1)} m driven in ${num(f.clock, 3)} s of clock`);
      expect('built at the first countdown', f.builtAtCountdown === true, `built ${f.builtAtCountdown}`);
      expect('the run finished', f.outcome !== null && f.outcome.id === LAKE.id, show(f.outcome));
      expect('a ghost is kept at 15 a second', f.kept !== null && f.kept.rate === 15, show(f.kept));
      const samples = f.kept ? f.kept.samples : NaN;
      expect('91 samples of six seconds', Math.abs(samples - 91) <= 2, `${samples} (while recording: ${show(f.recording)})`);
      expect('stored under 2,500 characters', f.chars > 0 && f.chars < 2500, `${f.chars} characters under ${KEYS.run}${LAKE.id}`);
      expect('the kept ghost is where the body was', f.compared >= steps - 2 && f.worst <= 0.05, `${num(f.worst * 100, 2)} cm off at worst (clock ${num(f.worstAt, 3)} s), ${f.compared} steps compared; limit 5 cm`);
      const listed = f.index && typeof f.index === 'object' && f.index.kept ? f.index.kept[LAKE.id] : undefined;
      expect('the index lists it', typeof listed === 'number' && f.index.met === true && f.index.on === true, show(f.index));
      if (f.metBefore) expect('not said again that a run is kept', f.keptSaid === 0, `"${SAID.kept}" heard ${f.keptSaid} time(s); it had been said in this browser before`);
      else expect('said once that a run is kept', f.keptSaid === 1, `"${SAID.kept}" heard ${f.keptSaid} time(s)`);
      expect('storage is ok', f.storage === 'ok', `storage "${f.storage}", counts ${show(f.counts)}`);
    },
  },
  3: {
    name: 'replay',
    async run() {
      await open();
      if (!(await installed())) throw new Error('the ghost system is not installed');
      await ask('to the lake', async (zone) => ((await window.__kit.go(zone)) ? {} : { error: 'the lake could not be reached' }), LAKE.zone);
      const laid = await ask('the ghost', pageLay, { place: LAKE, steps: 360 });
      const f = await ask('replay', pageReplay, { env: ENV, place: LAKE });
      const w = f.wait;
      expect('through the countdown it waits on its first sample', w !== null && w.state === 'wait' && w.off <= 0.01 && w.scale === 1, w ? `state "${w.state}", ${num(w.off * 100, 2)} cm from sample 0, scale ${w.scale}` : 'nothing was on the course');
      expect('hidden while it coincides with the rover', w !== null && w.visible === false && w.gap < 0.4, w ? `visible ${w.visible}, ${num(w.gap, 2)} m from the rover` : '');
      const text = laid.value === null ? null : `${SAID.course}${laid.value.toFixed(2)}`;
      expect('its place on the course is said once', f.said.length === 1 && (text === null || f.said[0] === text), `${show(f.said)}${text ? `; expected "${text}"` : ''}`);
      const on = f.on;
      expect('three seconds in it is on and whole', on !== null && on.state === 'on' && on.fade > 0.9 && on.visible === true, on ? `state "${on.state}", fade ${num(on.fade, 3)} (near ${num(on.near, 2)}, lens ${num(on.lens, 2)}, far ${num(on.far, 2)}, strength ${num(on.strength, 2)}), visible ${on.visible}, run clock ${num(f.clock, 2)} s` : 'nothing was on the course');
      expect('and ahead of the rover', on !== null && on.gap > 5, on ? `${num(on.gap, 2)} m away (over 5)` : '');
      for (const [name, t] of Object.entries(f.tiers)) {
        const want = t.masked === false ? 1 : 2;
        expect(
          `${want === 2 ? 'two draw calls' : 'one draw call (no depth pass: this world is in MASKLESS)'} on ${name}`,
          t.visible === true && t.with - t.without === want && t.hiddenAtOnce === true,
          `${t.with} with it, ${t.without} with debug.show(false) (${t.with - t.without} more); drawn ${t.visible}; hidden at once ${t.hiddenAtOnce}`,
        );
      }
    },
  },
  4: {
    name: 'never solid, never in the way, never gone beside the rover',
    async run() {
      await open();
      if (!(await installed())) throw new Error('the ghost system is not installed');
      await ask('to the lake', async (zone) => ((await window.__kit.go(zone)) ? {} : { error: 'the lake could not be reached' }), LAKE.zone);
      const steps = 75;
      const f = await ask('solid', pageSolid, { place: LAKE, steps });
      expect("a ghost was planted on the rover's way", f.planted === true && f.through !== null && f.through.id === LAKE.id, `planted ${f.planted}, on the course ${show(f.through)}; the rover drove ${num(f.went, 2)} m, through where it stood (1.2 m on)`);
      expect('driven through, it costs no speed', f.apart <= 0.02 && f.went > 1.2, `the two drives are ${num(f.apart * 1000, 2)} mm apart at most over ${steps} steps (limit 20); speed ${num(f.aloneSpeed, 3)} alone, ${num(f.throughSpeed, 3)} through it`);
      expect('and no impact', f.throughImpacts === f.aloneImpacts, `'physics:impact' on the rover: ${f.aloneImpacts} alone, ${f.throughImpacts} through it`);
      const a = f.abreast;
      expect('abreast at 1.5 m it is a third of itself, and drawn', a !== null && a.near >= 0.3 && a.visible === true, a ? `near ${num(a.near, 3)}, visible ${a.visible}, ${num(a.gap, 2)} m from the rover, ${num(a.eye, 2)} m from the lens (lens ${num(a.lens, 2)}), fade ${num(a.fade, 3)}` : 'nothing was on the course');
      const s = f.same;
      expect("on the rover's own place it is hidden", s !== null && s.gap < 0.4 && s.visible === false && s.near <= 0.001, s ? `${num(s.gap, 3)} m from the rover, near ${num(s.near, 3)}, visible ${s.visible}` : 'nothing was on the course');
      const l = f.lens;
      expect('2 m from the lens it is gone', l !== null && l.visible === false && l.lens <= 0.001, l ? `${num(l.eye, 2)} m from the lens, lens ${num(l.lens, 3)}, visible ${l.visible} (the lens stood ${num(f.lensReach, 2)} m from the rover)` : 'nothing was on the course');
    },
  },
  5: {
    name: 'ends',
    async run() {
      await open();
      if (!(await installed())) throw new Error('the ghost system is not installed');
      await ask('to the lake', async (zone) => ((await window.__kit.go(zone)) ? {} : { error: 'the lake could not be reached' }), LAKE.zone);
      const f = await ask('ends', pageEnds, { place: LAKE });
      expect('a ghost of 3 s is on the course', f.planted === true && f.mid !== null && f.mid.state === 'on' && f.mid.visible === true, `planted ${f.planted} (${show(f.before)}); at 2.5 s ${show(f.mid)}`);
      expect('its run over, it stands on its last pose', f.linger !== null && f.linger.state === 'done' && f.linger.visible === true, `at 3.2 s ${show(f.linger)}`);
      expect('gone by 3.8 s', f.gone !== null && f.gone.visible === false, `at 3.8 s ${show(f.gone)}`);
      expect('the run was being recorded', f.recording !== null && f.recording.samples >= 55, show(f.recording));
      expect('a cancel drops the recording', f.recordingAfter === null && f.keptBy === 0, `recording ${show(f.recordingAfter)}, ${f.keptBy} kept by the cancel`);
      expect('and keeps what is kept', f.after !== null && f.before !== null && f.after.samples === f.before.samples && f.after.value === f.before.value, `${show(f.after)}`);
    },
  },
  6: {
    name: 'clock',
    async run() {
      await open();
      if (!(await installed())) throw new Error('the ghost system is not installed');
      await ask('to the lake', async (zone) => ((await window.__kit.go(zone)) ? {} : { error: 'the lake could not be reached' }), LAKE.zone);
      const f = await ask('clock', pageClock, { place: LAKE });
      const j = f.jump;
      expect('addTime(4) adds 60 samples', j.after - j.before === 60, `${j.before} before, ${j.after} one step after (clock ${num(j.jumpedFrom, 3)} s when it jumped)`);
      const stood = j.standing.every((d) => d !== null && d <= 0.005);
      const moved = j.moving.every((d) => d !== null && d >= 0.2);
      expect('the ghost stands those 4 s', j.finished && j.kept !== null && stood, `metres from where the rover was at the jump, at 0.3, 2 and 3.8 s into them: ${j.standing.map((d) => num(d, 4)).join(', ')} (limit 0.005); kept ${show(j.kept)}`);
      expect('and drives before and after them', moved, `0.4 s before and at the end: ${j.moving.map((d) => num(d, 2)).join(', ')} m from there (over 0.2)`);
      expect('addTime(-run.time) leaves 1 sample', f.back.left === 1, `${f.back.full} samples before, ${f.back.left} one step after`);
    },
  },
  7: {
    name: 'stale and corrupt',
    async run() {
      await open();
      if (!(await installed())) throw new Error('the ghost system is not installed');
      await ask('to the lake', async (zone) => ((await window.__kit.go(zone)) ? {} : { error: 'the lake could not be reached' }), LAKE.zone);
      const f = await ask('corrupt', pageCorrupt, { env: ENV, place: LAKE });
      for (const [name, c] of Object.entries(f.cases)) {
        if (name === 'as it was written') expect('what was written is read back', c.kept === true && c.key === true && c.threw === null, `${f.chars} characters: kept ${c.kept}, key there ${c.key}${c.threw ? `, threw ${c.threw}` : ''}`);
        else expect(`refused: ${name}`, c.kept === false && c.key === false && c.threw === null, `kept ${c.kept}, key there ${c.key}${c.threw ? `, threw ${c.threw}` : ''}`);
      }
      const a = f.afar;
      expect('a ghost that starts 40 m off waits there', a.planted === true && a.waiting === 'wait', `planted ${a.planted}, state "${a.waiting}" in the countdown`);
      expect('and is dropped at GO', a.kept === false && a.key === false && a.replay === false && a.droppedBy === 1, `kept ${a.kept}, key there ${a.key}, on the course ${a.replay}, ${a.droppedBy} dropped`);
    },
  },
  8: {
    name: 'storage',
    async run() {
      await open();
      if (!(await installed())) throw new Error('the ghost system is not installed');
      await ask('to the lake', async (zone) => ((await window.__kit.go(zone)) ? {} : { error: 'the lake could not be reached' }), LAKE.zone);
      const f = await ask('full', pageFull, { env: ENV, place: LAKE });
      expect('a ghost is stored first', f.first.key === true && f.first.storage === 'ok', show(f.first));
      const full = f.full;
      expect('a write refused for want of room reads "full"', full.storage === 'full' && full.failed >= 1, `storage "${full.storage}", ${full.failed} failed write(s)`);
      expect('the old key is gone, and the index does not list it', full.key === false && !(full.listed && LAKE.id in full.listed), `key there ${full.key}, index kept ${show(full.listed)}`);
      expect('the visitor is told once', full.said === 1 && f.again.said === 1, `"${SAID.full}" heard ${full.said} time(s) after the first, ${f.again.said} after a second`);
      expect('the ghost replays this visit', full.inHand !== null && f.replay !== null && f.replay.id === LAKE.id, `in hand ${show(full.inHand)}; on the course ${show(f.replay)}`);
      expect('a write that goes in reads "ok" again', f.mended.storage === 'ok' && f.mended.key === true, show(f.mended));

      await open({ 'ghosttest-block': 1 });
      const b = await ask('blocked', pageBlocked, { env: ENV, place: LAKE });
      expect('forbidden storage reads "blocked"', b.atBoot.storage === 'blocked' && b.storage === 'blocked', `at boot "${b.atBoot.storage}" (shown ${b.atBoot.shown}), after a ghost was kept "${b.storage}"`);
      expect('nothing is thrown', b.threw === null && b.failures.length === 0, b.threw ?? (b.failures.length ? show(b.failures) : 'flush() returned, nothing failed'));
      expect('the ghost plays within the visit', b.planted === true && b.replay !== null && b.replay.id === LAKE.id, `planted ${b.planted}; on the course ${show(b.replay)}`);
      expect('and nothing is said', b.said === 0, `the notice about a full store was heard ${b.said} time(s)`);
    },
  },
  9: {
    name: 'switch',
    async run() {
      await open();
      if (!(await installed())) throw new Error('the ghost system is not installed');
      await ask('to the lake', async (zone) => ((await window.__kit.go(zone)) ? {} : { error: 'the lake could not be reached' }), LAKE.zone);
      const f = await ask('switch', pageSwitch, { env: ENV, place: LAKE });
      expect("'ghost:show' false is answered with 'ghost:change'", f.off.said.length === 1 && f.off.said[0] === false && f.off.shown === false, `heard ${show(f.off.said)}, shown ${f.off.shown}`);
      expect('hidden that frame', f.before === true && f.off.visible === false && f.off.object === false, `drawn before ${f.before}; after, with no step: replay.visible ${f.off.visible}, object.visible ${f.off.object}`);
      const r = f.rowOff;
      expect('the pause menu offers the row', f.opened && r !== null && r.hidden === false && r.role === 'switch' && r.label === 'Ghost runs', r ? show(r) : 'no button with aria-labelledby="set-ghosts": is src/ui/index.ts wired (section 4.4 of the plan)?');
      expect('aria-checked="false"', r !== null && r.checked === 'false', r ? `aria-checked="${r.checked}"` : '');
      expect('the row throws the switch', f.rowOn !== null && f.rowOn.checked === 'true' && f.rowOn.shown === true && f.rowBack !== null && f.rowBack.checked === 'false' && f.rowBack.shown === false, `after one press ${show(f.rowOn)}, after a second ${show(f.rowBack)}`);
      expect('the choice is in the index', f.index && f.index.on === false, show(f.index));

      // A real ghost, then a reload with the switch still off.
      const laid = await ask('the ghost', pageLay, { place: LAKE, steps: 120 });
      await open();
      const k = await ask('reloaded', pageReloaded, { env: ENV, place: LAKE });
      expect('off is kept over a reload', k.atBoot.shown === false && k.atBoot.index && k.atBoot.index.on === false, `shown ${k.atBoot.shown}; ${KEYS.index} ${show(k.atBoot.index)}`);
      expect('a ghost of the world shown is built at boot', k.atBoot.built === true, `built ${k.atBoot.built}`);
      expect('the ghost is kept over the reload', k.kept !== null && laid.kept !== null && k.kept.samples === laid.kept.samples, `${show(k.kept)} (before: ${show(laid.kept)})`);
      expect('and takes its mark again', k.replay !== null && k.replay.id === LAKE.id && k.replay.state === 'wait', show(k.replay));
      expect('on again is kept', k.shownAfter === true && k.indexAfter && k.indexAfter.on === true, `shown ${k.shownAfter}; ${show(k.indexAfter)}`);

      await open({ ghost: 0 });
      const hid = await ask('?ghost=0', (env) => ({ shown: window.__kit.g.shown, index: window.__kit.index(env) }), ENV);
      expect('?ghost=0 hides them', hid.shown === false, `shown ${hid.shown}`);
      expect('and touches nothing kept', hid.index && hid.index.on === true, show(hid.index));
      await open();
      const back = await ask('without it', () => ({ shown: window.__kit.g.shown }), null);
      expect('for that visit only', back.shown === true, `shown ${back.shown} on the next visit`);

      // The two older ghosts: the circuit's is stood in its own store and read when the page loads.
      await ask('the circuit\'s ghost', pageCircuitGhost, null);
      await ask('its record', () => {
        window.__kit.ctx.activities.report('circuit.lap', 40);
        return { best: window.__kit.ctx.activities.record('circuit.lap').best };
      }, null);
      await open();
      const frames = 600;
      const o = await ask('own ghosts', pageOwnGhosts, { frames }, 600000);
      const c = o.circuit;
      expect("the circuit's own ghost shows with the switch on", c.loaded !== null && c.showed === true && c.seen === frames, `loaded ${show(c.loaded)}; shown on the lap ${c.showed}; visible on ${c.seen} of ${frames} frames`);
      expect('storage is read once however long it shows', c.reads === 1 && o.readsAtEnd === 1, `reads ${c.reads} after ${frames} frames, ${o.readsAtEnd} at the end`);
      expect('off hides it', c.hidden === true, `hidden ${c.hidden}`);
      expect('on shows it again on the next lap', c.again === true, `visible ${c.again}`);
      const y = o.canyon;
      if (y.marsWasLoaded) expect("the canyon's own ghost", null, 'not judged: Mars was built before its ghost could be stored');
      else {
        expect("the canyon's own ghost shows with the switch on", y.loaded !== null && y.on === true, `loaded ${show(y.loaded)}; visible ${y.on}`);
        expect('off hides it', y.off === false && y.staysOff === false, `visible ${y.off} at once, ${y.staysOff} on the next run`);
        expect('on shows it again on the next run', y.again === true, `visible ${y.again}`);
      }
    },
  },
  10: {
    name: 'clearing, Mars, skip, building',
    async run() {
      await open();
      if (!(await installed())) throw new Error('the ghost system is not installed');
      const c = await ask('clear', pageClear, { env: ENV, place: LAKE });
      expect('a run was stored', c.before.includes(`${KEYS.run}${LAKE.id}`), show(c.before));
      expect('clearRecords removes every run', c.after.length === 0 && c.kept.length === 0, `keys ${show(c.after)}; still kept ${show(c.kept)}`);
      expect('and the index lists none', c.index && c.index.kept && Object.keys(c.index.kept).length === 0, show(c.index));

      let m = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        m = await ask(`the carry (try ${attempt + 1})`, pageCarry, { bearing, attempt }, 600000);
        if (m.skipped || m.carriedAt >= 0) break;
        console.log(`  --    bearing ${m.bearing}: not carried in ${m.steps} steps (something in the way): another way out is tried`);
      }
      if (m.skipped) expect('on Mars, through the carry', null, `not judged: ${m.skipped}`);
      else {
        expect('on Mars the ghost drives beside the run', m.planted === true && m.shownInRun > 0, `bearing ${m.bearing}; drawn on ${m.shownInRun} steps of the run`);
        expect('the run ends past the radius', m.endedAt >= 0 && m.cancels.includes('Left the area'), `ended at step ${m.endedAt}: ${show(m.cancels)}`);
        expect('the rover is carried round after that', m.carriedAt > m.endedAt && m.endedAt >= 0, m.carriedAt >= 0 ? `carried at step ${m.carriedAt}` : `not carried in ${m.steps} steps (${num(m.past, 1)} m past the radius)`);
        expect('nothing shows through the carry', m.carriedAt >= 0 && m.shownAtCarry === false && m.shownAfterCarry === 0 && m.replay === false && m.recording === null, `drawn at the carry ${m.shownAtCarry}, on ${m.shownAfterCarry} steps after it; on the course ${m.replay}; recording ${show(m.recording)}`);
      }

      await open({ skip: 'ghosts' });
      const s = await ask('?skip=ghosts', pageSkipped, { env: ENV, place: LAKE });
      expect('?skip=ghosts: no system', s.installed === false, `installed ${s.installed}`);
      expect('no row is offered', s.opened && (s.row === null || s.row.hidden === true), s.row ? show(s.row) : 'no such button');
      expect('a run is driven as before', s.how === 'pad' && s.finished === true && s.failures.length === 0, `started from the ${s.how}, finished ${s.finished}${s.failures.length ? `, failures ${show(s.failures)}` : ''}`);
      expect('and nothing of a ghost is stored', s.keys.length === 0, show(s.keys));

      // Building: only a Mars ghost kept, then only a Moon one.
      await open();
      const onMars = await ask('only dunes.samples', pageOnly, { env: ENV, keep: 'dunes.samples', zone: 'dunes' });
      await open();
      const b = await ask('boot, then Mars', pageBuilt, { env: ENV, trip: 'dunes' });
      expect('with only a dunes.samples ghost kept, a boot on the Moon builds nothing', onMars.planted === true && b.atBoot.world === 'moon' && b.atBoot.built === false, `listed ${show(b.atBoot.listed)}; on ${b.atBoot.world}; built ${b.atBoot.built}`);
      expect('and a trip to Mars builds it', b.went === true && b.world === 'mars' && b.built === true, `on ${b.world}; built ${b.built}`);
      await open();
      const onMoon = await ask('only lake.sprint', pageOnly, { env: ENV, keep: LAKE.id, zone: LAKE.zone });
      await open();
      const b2 = await ask('boot', pageBuilt, { env: ENV, trip: null });
      expect('with a lake.sprint ghost kept it is built at boot', onMoon.planted === true && b2.atBoot.built === true, `listed ${show(b2.atBoot.listed)}; built ${b2.atBoot.built}`);
    },
  },
  11: {
    name: "the Moon's budget",
    async run() {
      await open({ q: 'high' });
      if (!(await installed())) throw new Error('the ghost system is not installed');
      // Three seconds down the pier and into the water; two along the court, short of its crash pad.
      for (const place of [LAKE, GYM]) {
        const f = await ask(`budget at ${place.zone}`, pageBudget, { place, steps: place === LAKE ? 180 : 120, wait: 60 });
        const where = place === LAKE ? 'a lake replay' : 'a gym replay';
        expect(`${where} has the ghost in the picture`, f.withGhost > 0, `drawn on ${f.withGhost} of ${f.frames} frames (${f.tier})`);
        expect(
          `${where} stays within ${MOON_CALLS} draw calls`,
          f.most <= MOON_CALLS,
          `${f.most} at most (${f.mostWith} with the ghost drawn; ${f.without} in the last view without it); limit ${MOON_CALLS}${
            f.most > MOON_CALLS ? ": put 'moon' into MASKLESS in src/core/ghosts/replay.ts, run this again, and tell the owner the Moon's ghost has no depth pass" : ''
          }`,
        );
      }
    },
  },
};

let exitCode = 0;
try {
  const context = await browser.newContext({ viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 });
  await context.addInitScript(installKit);
  page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));

  for (const n of only) {
    current = n;
    console.log(`\n${n}. ${checks[n].name}`);
    try {
      await checks[n].run();
    } catch (error) {
      // The check could not be run to its end: nothing is known of what it did not reach.
      broken.push(n);
      expect('the check ran', false, `it could not be run: ${error.message}`);
    }
  }

  current = 0;
  console.log('\nafter every check');
  const left = await page.evaluate(() => window.__kit.keys('outpost.')).catch(() => null);
  expect('no key begins with "outpost."', Array.isArray(left) && left.length === 0, left === null ? 'the page could not be asked' : left.length === 0 ? 'none' : show(left));
  const thrown = messages.filter((message) => message.startsWith('[pageerror]'));
  expect('the page threw nothing', thrown.length === 0, thrown.length === 0 ? 'no uncaught error' : `${thrown.length} uncaught error(s), listed below`);
  await context.close();
} catch (error) {
  console.log('[ghost] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

const failed = lines.filter((line) => line.ok === false);
if (failed.length > 0) exitCode = Math.max(exitCode, 1);
if (broken.length > 0) exitCode = 2;
if (lines.length === 0 && exitCode === 0) {
  console.log('[ghost] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'ghost.json');
  writeFileSync(file, JSON.stringify({ note: 'Every fact each check read from the page, not rounded, and every expectation.', url: baseUrl, quality: tier, checks: only, lines, facts, messages }));
  console.log(`\n[ghost] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
console.log(
  `\n[ghost] ${lines.length} expectation(s), ${failed.length} failed${broken.length ? `; check(s) ${broken.join(', ')} could not be run to the end` : ''}${
    failed.length ? `: ${failed.map((line) => `${line.check ? `${line.check} ` : ''}${line.name}`).join('; ')}` : ''
  }`,
);
process.exit(exitCode);
