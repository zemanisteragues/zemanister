#!/usr/bin/env node
/**
 * The wormhole: the two mouths (Saturn's and the black hole's), the pull with its grains, the
 * played passage both ways, every way out of it, and what it costs. What is built and why is
 * written down in src/world/wormhole.ts and src/world/wormhole/plan.ts; the table of the two
 * ends is src/contract/wormhole.ts. This drives `window.__zemanister.systems['saturn:wormhole']
 * .debug` and `['blackhole:wormhole'].debug` and FAILS when an expectation is not met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/wormhole.mjs --url "http://localhost:5191/" --out /abs/wormhole
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q, zone
 *                       and the parameters a group needs are set by this script.
 *   --only <a,b>        Groups to run. Default: all of them, in this order:
 *                       cheap, found, pull, played, ways, gate, calm, mobile.
 *   --quality <tier>    high | medium | low. Default high. (The two bounds on draw calls are
 *                       the plan's for high: on another tier they are reported, not failed.)
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --out <dir>         Where to write wormhole.json (every check, and every frame of the cold
 *                       passage). Default: not written.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * THE GROUPS (each on a page of its own, with storage of its own; the numbers are those of
 * the build plan's checks):
 *   cheap    1   draw calls and triangles against ?wormhole=0, from each port's spawn looking
 *                at the mouth and standing at the lip's foot, on both worlds.
 *   found    11  the one notice on the first arrival at Ringside, not on the second, its key
 *                in storage, Ringside's blurb, the board on the raft's fingerpost.
 *   pull     2   parked on the lane, at r 221 and at r 224 on Saturn, and at r 224 across the
 *                bearing (taken within the same 4 s: past the amber line there is no stopping
 *                whichever way the rover faces); at r 187, 189.5 and 165 at the black hole
 *                (there against the push measured with ?wormhole=0); grains.
 *   played   3, 4, 5   a passage with the far world never loaded and slow to answer (every
 *                frame's JavaScript timed, the five longest listed with the step the stream
 *                names for them), the
 *                arrival, then with the far world built: untouched, hurried, steered, a drag
 *                of the view, a control held from the band; last, an arrival with eleven
 *                stamps held, and the stamp at the port.
 *   ways     6, 8, 9, 10   a far world that never answers, one that fails, the reset key, a
 *                quick trip from inside the throat, one program before and after the shell
 *                first shows (both ends), the way back with the tide standing down, a trip by
 *                ship begun from the lip, and both worlds unloaded with nothing left.
 *   gate     10  fresh storage at the black hole: the far mouth sleeps until Saturn has been
 *                visited, and, shut, it is solid glass to a rover driven at it.
 *   calm     7   reduced motion: the stills, at least 5.1 s, no shake, grains at a fifth.
 *   mobile   7   a phone: the buttons read Rise and Sink, the readout fits 390 px.
 *
 * WHAT IS REPORTED AND NOT FAILED ON. The long frames of a cold passage: they are the far
 * world's build (src/core/worlds.ts, src/core/stream.ts), which the wormhole does not own.
 * ACCEPTED is none over 100 ms and at most five over 34 ms; anything over is printed with its
 * label. What IS failed on there: the passage's clock keeping time across them.
 *
 * WHAT IS HELD BACK HERE. Two checks need a far world that is slow to answer: the cold passage
 * (its cruise must be seen to wait for the build, and the build's frames must fall in the
 * throat, where they are timed) and the passage whose far world never answers. On the machine
 * this was first run on a world is built in under half a second, before the rover is in the
 * throat. So for those two passages the script begins the far world's load late (`stall`, in
 * `pageEnter`): 8 s late for the cold one, which puts the build after the cruise's five
 * seconds, and only when the passage is over for the one that never answers. The load itself
 * is the game's own, and nothing else of the game is touched.
 *
 * WHAT A TRIP BY SHIP LEAVES. The rover is never put away for a trip and is not set down
 * beside the ship when it ends: it is still aboard, at the helm of the ship that now stands on
 * the destination's pad, and `ctx.flight.busy` is true for as long as it is aboard a ship
 * (src/world/flight/index.ts). So "the flight is over" is asked of the trip (`flight.way` is
 * null again), not of `busy`; and before the two worlds are unloaded the rover is put ashore,
 * because a world is not unloaded while `busy` holds (src/core/worlds.ts `unload`). A trip
 * also asks for every place of the world it leaves, and they are built one after another
 * behind the ship: an unload that is refused for no other cause is asked again until they are
 * done, and how long that took is reported.
 *
 * WHAT IS READ A STEP LATE. `debug.armed` and `debug.weight` are what the mouth's last fixed
 * step found. After a placement or a launch they are asked for only once a step has run
 * (`kit.stepped`, `state().steps`): asked at once they still answer for the step before.
 *
 * WHAT IT CANNOT SEE. Headless Chrome has no real GPU: draw calls, triangles and JavaScript
 * time are counted, GPU time is not. Whether the two pictures in the glass convince, whether
 * the pull is strong enough and whether the arrival reads as coming OUT of the ball behind is
 * for a person. The perf laps of Saturn and the black hole are scripts/perf.mjs's.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no wormhole system: the wiring is not in).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const GROUPS = ['cheap', 'found', 'pull', 'played', 'ways', 'gate', 'calm', 'mobile'];
/** The plan's bounds, on high: more draw calls and triangles than ?wormhole=0 from a port's spawn, and more draw calls at the lip's foot. */
const CHEAP = { spawnCalls: 3, spawnTriangles: 4000, footCalls: 10 };
/** A cold passage's frames: ACCEPTED is none over `long` ms and at most `few` over `slow` ms. Reported, not failed. */
const FRAMES = { long: 100, slow: 34, few: 5 };
/** The throat with the far side built, seconds; and hurried. */
const LENGTH = { whole: 9.2, slack: 0.6, hurried: 5 };
/**
 * A far world that is slow to answer (see the header). `due`: PASS of src/world/wormhole/plan.ts,
 * the exit is due 7 s into the throat (entry 2 + cruise 5) if the far world is built by then.
 * `stall`: the cold passage's load is begun this many seconds after the rover is taken, which
 * is some 7.6 s into the throat: the cruise has had its five seconds and must wait. `never`:
 * longer than any passage: the load is begun when the passage has been seen out.
 */
const SLOW = { due: 7, stall: 8, never: 600 };
/** GRAINS of src/world/wormhole/plan.ts: straight for the glass at `slow + perPull x pull` m/s, a fifth of that with reduced motion. */
const GRAINS = { slow: 2, perPull: 0.5, calmPace: 0.2 };
const FOUND_TEXT = 'New here: a wormhole, south-east along the outer band.';
const FOUND_KEY = 'zemanister.wormhole.v1';

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: time every animation frame, and leave a few helpers at `window.__wh`. */
function installKit() {
  const raf = window.requestAnimationFrame.bind(window);
  const kit = {
    raf,
    /** JavaScript milliseconds of the animation frame that has just run. */
    js: 0,
    /** While set: called at the end of every frame with that number. */
    record: null,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    frame: () => new Promise((resolve) => raf(() => resolve())),
    /** True as soon as `test` is, false after `ms`; asked once a frame. */
    async until(test, ms = 5000) {
      const started = performance.now();
      for (;;) {
        let ok = false;
        try {
          ok = Boolean(test());
        } catch {
          ok = false;
        }
        if (ok) return true;
        if (performance.now() - started > ms) return false;
        await kit.frame();
      }
    },
    /**
     * True once `n` fixed steps have run from now. What a system says of its last fixed step (a
     * mouth's `armed`, its `weight`) is, after this, of a step that came after whatever was
     * just done to the rover.
     */
    stepped(n = 1) {
      const from = window.__zemanister.state().steps;
      return kit.until(() => window.__zemanister.state().steps >= from + n, 3000);
    },
    /** The point `r` metres from its world's centre on an end's bearing, `aside` metres across it. */
    spot(debug, r, aside = 0) {
      const world = window.__zemanister.ctx.worlds.at(debug.mouth.x, debug.mouth.z);
      const a = (debug.end.bearing * Math.PI) / 180;
      return { x: world.center[0] + Math.sin(a) * r + Math.cos(a) * aside, z: world.center[1] - Math.cos(a) * r + Math.sin(a) * aside };
    },
    /** The heading that faces the mouth from the deck. */
    inward: (debug) => -(debug.end.bearing * Math.PI) / 180,
    /** Hands off every control. */
    idle() {
      window.__zemanister.drive({ throttle: 0, steer: 0, brake: false, boost: false, hop: false });
    },
    /** Put the rover down, hands off. */
    place(x, z, heading) {
      kit.idle();
      window.__zemanister.ctx.rover.teleport(x, z, heading);
    },
    /** Listen to events from now on: `log` grows, `stop()` ends it. Payloads are copied (some are reused by their sender). */
    tap(types) {
      const log = [];
      const events = window.__zemanister.ctx.events;
      const offs = types.map((type) => events.on(type, (payload) => log.push({ type, at: performance.now(), payload: payload && typeof payload === 'object' ? { ...payload } : payload })));
      return {
        log,
        stop() {
          for (const off of offs) off();
        },
      };
    },
    /** The smallest angle between two headings, radians. */
    turn(a, b) {
      let d = (a - b) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      return Math.abs(d);
    },
  };
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      const started = performance.now();
      try {
        callback(time);
      } finally {
        kit.js = performance.now() - started;
        if (kit.record) {
          try {
            kit.record(kit.js);
          } catch {
            kit.record = null;
          }
        }
      }
    });
  window.__wh = kit;
}

/** Wait until the rover stands on `world` with nothing else in charge and that world's end of the wormhole is installed. */
async function pageSettle({ world, system, ms }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const ok = await kit.until(() => {
    const s = Z.state();
    return s.started && s.world === world && !s.transit && !s.cinematic && !s.loading && Boolean(Z.systems[system]);
  }, ms);
  if (!ok) {
    const s = Z.state();
    return { error: `the rover never stood on ${world} with "${system}" installed (world ${s.world}, started ${s.started}, transit ${s.transit}, loading ${s.loading}, system ${Boolean(Z.systems[system])})` };
  }
  await kit.sleep(500);
  return { ok: true };
}

/** Go to a place of another world as the debug API does (the world is loaded first), and wait for its end of the wormhole. */
async function pageGo({ zone, world, system, ms }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  kit.idle();
  const went = await Promise.race([Z.teleport(zone), kit.sleep(ms).then(() => 'timeout')]);
  if (went !== true) return { error: `"${zone}" could not be reached (${went})` };
  const ok = await kit.until(() => Z.state().world === world && Boolean(Z.systems[system]) && !Z.state().loading, ms);
  if (!ok) return { error: `no "${system}" on ${world}` };
  await kit.sleep(500);
  return { ok: true };
}

/** Check 1: draw calls and triangles from each port's spawn looking at the mouth, and standing at the lip's foot, on both worlds. */
async function pageViews({ ms }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const out = {};
  const sample = async () => {
    let calls = 0;
    let triangles = 0;
    for (let i = 0; i < 20; i++) {
      const s = await Z.renderStats();
      calls = Math.max(calls, s.calls);
      triangles = Math.max(triangles, s.triangles);
    }
    return { calls, triangles };
  };
  // From 13 m behind the rover and 4.5 m up, at the middle of the glass. (A free view: the same on both pages.)
  const view = async (from, debug) => {
    const m = debug.mouth;
    const d = Math.hypot(m.x - from.x, m.z - from.z) || 1;
    Z.look({ x: from.x - ((m.x - from.x) / d) * 13, y: 4.5, z: from.z - ((m.z - from.z) / d) * 13 }, { x: m.x, y: m.y, z: m.z });
    // The far-cull looks the scene over once a second.
    await kit.sleep(1800);
    const got = await sample();
    Z.look();
    return got;
  };
  for (const [world, zone, system] of [
    ['saturn', 'ringside', 'saturn:wormhole'],
    ['blackhole', 'horizon', 'blackhole:wormhole'],
  ]) {
    if (Z.state().world !== world) {
      const went = await Promise.race([Z.teleport(zone), kit.sleep(ms).then(() => 'timeout')]);
      if (went !== true) return { error: `${world} could not be reached (${went})` };
    }
    if (!(await kit.until(() => Boolean(Z.systems[system]) && !Z.state().loading, ms))) return { error: `no "${system}"` };
    const debug = Z.systems[system].debug;
    const spawn = Z.ctx.worlds.current.zones[0].spawn;
    kit.place(spawn.x, spawn.z, spawn.heading);
    await kit.sleep(600);
    const fromSpawn = await view(spawn, debug);
    const foot = kit.spot(debug, debug.end.amber - 1);
    kit.place(foot.x, foot.z, kit.inward(debug));
    await kit.sleep(600);
    const fromFoot = await view(foot, debug);
    out[world] = { spawn: fromSpawn, foot: fromFoot, why: debug.why, off: Math.round(Math.hypot(spawn.x - debug.mouth.x, spawn.z - debug.mouth.z)) };
  }
  return out;
}

/** Check 11: the notice on arrival at Ringside, its key, the blurb and the raft's fingerpost. */
async function pageFound({ text, key, wait }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const tap = kit.tap(['ui:notice']);
  await kit.sleep(wait);
  tap.stop();
  const said = tap.log.filter((entry) => entry.payload && entry.payload.text === text).length;
  const zone = Z.ctx.worlds.current.zones[0];
  const blurb = typeof zone.blurb === 'function' ? zone.blurb(Z.ctx.content) : zone.blurb;
  // The raft's fingerpost: the signpost that stands where the raft says its sign is; one arm a board.
  let boards = -1;
  const raft = Z.systems['saturn:raft'];
  const sign = raft && raft.debug && raft.debug.signs[0];
  if (sign) {
    let best = Infinity;
    Z.ctx.worlds.root('saturn').traverse((node) => {
      if (!node.userData || !node.userData.prop || node.userData.prop.kind !== 'signpost') return;
      const d = Math.hypot(node.position.x - sign.x, node.position.z - sign.z);
      if (d < best) {
        best = d;
        boards = node.children.filter((child) => child.isGroup).length;
      }
    });
    if (best > 1) boards = -1;
  }
  return { said, kept: window.localStorage.getItem(key), blurb, boards, others: tap.log.map((entry) => entry.payload && entry.payload.text) };
}

/** Check 2: the pull, parked: on Saturn's lane, at r 221 and r 224; at the black hole at r 187, r 189.5 and r 165. */
async function pagePull({ ms }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const rover = Z.ctx.rover;
  const out = {};
  /** Park at `r` on the bearing, wait for the mouth to pull again, then watch for `seconds`. */
  const park = async (debug, r, heading, seconds) => {
    const p = kit.spot(debug, r);
    kit.place(p.x, p.z, heading);
    // The placement rests the mouth for four seconds, and `armed` is what its last fixed step
    // found: asked at once it is still true from where the rover stood before, and the watch
    // below would be spent inside the rest, with nothing pulling. One step first, then the wait.
    await kit.stepped();
    const armed = await kit.until(() => debug.armed, 7000);
    const from = { x: rover.position.x, z: rover.position.z };
    const started = performance.now();
    let weight = 0;
    let live = 0;
    let takenAt = -1;
    /** The least share of their grip the mouth left the tyres during the watch (`debug.tyres`: 1 inside the amber line). */
    let tyres = 1;
    while (performance.now() - started < seconds * 1000) {
      await kit.frame();
      weight = Math.max(weight, debug.weight);
      live = Math.max(live, debug.grains.live);
      if (typeof debug.tyres === 'number') tyres = Math.min(tyres, debug.tyres);
      if (debug.pass.playing) {
        takenAt = (performance.now() - started) / 1000;
        break;
      }
    }
    const moved = Math.hypot(rover.position.x - from.x, rover.position.z - from.z);
    const push = Math.hypot(rover.push.x, rover.push.y, rover.push.z);
    if (debug.pass.playing) {
      // Not this check's passage: home by the reset key, which ends it.
      Z.ctx.events.emit('action:reset');
      await kit.until(() => !debug.pass.playing, 3000);
    }
    return { armed, moved, weight, live, takenAt, push, tyres, why: debug.why };
  };
  const w = Z.systems['saturn:wormhole'].debug;
  out.lane = await park(w, 216, w.out.heading, 3);
  out.r221 = await park(w, 221, kit.inward(w), 5);
  out.r224 = await park(w, 224, kit.inward(w), 4);
  // The same spot parked ACROSS the bearing, where it is the tyres' hold sideways (7.2 m/s² on
  // Saturn) and not the parking brake that the pull has to beat: past the amber line the mouth
  // eases the tyres (`PULL.tyres`), and the rover is taken whichever way it faces. Judged as
  // the line above is.
  out.across = await park(w, 224, kit.inward(w) + Math.PI / 2, 4);

  kit.idle();
  const went = await Promise.race([Z.teleport('horizon'), kit.sleep(ms).then(() => 'timeout')]);
  if (went !== true) return { ...out, error: `the black hole could not be reached (${went})` };
  if (!(await kit.until(() => Boolean(Z.systems['blackhole:wormhole']) && !Z.state().loading, ms))) return { ...out, error: 'no "blackhole:wormhole"' };
  const b = Z.systems['blackhole:wormhole'].debug;
  out.r187 = await park(b, 187, kit.inward(b), 5);
  out.r189 = await park(b, 189.5, kit.inward(b), 4);
  out.r165 = await park(b, 165, kit.inward(b), 1);
  return out;
}

/**
 * Begin a passage at one end and wait for the throat. What is true as the rover hangs there
 * comes back; the taps stay at `window.__whRun` for `pageLeave`. `stall`: the far world is slow
 * to answer: the load this passage asks for is begun that many seconds late, or when the
 * passage has been seen out, whichever comes first (see the header).
 */
async function pageEnter({ system, deny, patience, held, stall }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const debug = Z.systems[system].debug;
  const rover = Z.ctx.rover;
  if (window.__whRun) window.__whRun.stop();
  const tap = kit.tap(['cine:fade', 'ui:notice', 'rover:teleport', 'rover:respawn', 'world:change']);
  const run = { tap, debug, system, from: Z.state().world, ready: null, changedAt: -1, to: null, throatAt: -1, shakes: 0, passes: debug.passes, turned: debug.turned };
  // On the frame the world changes: is the ground round the arrival built?
  const off = Z.ctx.events.on('world:change', ({ to }) => {
    run.changedAt = performance.now();
    run.to = to;
    run.ready = Z.ctx.stream.ready(debug.far.x, debug.far.z);
  });
  // Every shake asked of the rig while the passage plays.
  const rig = Z.ctx.cameraRig;
  const shake = rig.shake;
  rig.shake = function (amount) {
    if (debug.pass.playing) run.shakes++;
    return shake.call(this, amount);
  };
  // A far world that is slow to answer: `ctx.worlds.load` is the game's own, begun late.
  let release = null;
  if (stall) {
    const worlds = Z.ctx.worlds;
    const load = worlds.load;
    const waiting = [];
    const late = (id, opts) =>
      new Promise((resolve) => {
        let begun = false;
        const begin = () => {
          if (begun) return;
          begun = true;
          clearTimeout(timer);
          try {
            resolve(load.call(worlds, id, opts));
          } catch {
            resolve(false);
          }
        };
        const timer = setTimeout(begin, stall * 1000);
        waiting.push(begin);
      });
    worlds.load = late;
    release = () => {
      if (worlds.load === late) worlds.load = load;
      // What was still held is begun now: the passage that asked has been put away, and drops the answer.
      for (const begin of waiting.splice(0)) begin();
    };
  }
  run.stop = () => {
    tap.stop();
    off();
    rig.shake = shake;
    kit.record = null;
    if (release) release();
  };
  window.__whRun = run;

  if (deny) debug.deny = true;
  if (patience) debug.patience = patience;
  kit.idle();
  const startedAt = performance.now();
  if (!debug.play()) {
    run.stop();
    return { error: `play() was refused (open ${debug.open}, why ${debug.why}, world ${Z.state().world}, transit ${Z.state().transit}, weightless ${rover.weightless})` };
  }
  // A control that is down as the rover drives in: held from the band.
  if (held) Z.drive({ throttle: 1 });
  const playing = await kit.until(() => debug.pass.playing, 4000);
  const takenAt = performance.now();
  const inThroat = await kit.until(() => debug.pass.phase === 'throat' || !debug.pass.playing, 6000);
  run.throatAt = performance.now();
  const s = Z.state();
  const title = document.querySelector('.readout .run-title');
  const panel = document.querySelector('.readout');
  const skip = document.querySelector('.cine-skip');
  return {
    playing,
    inThroat: inThroat && debug.pass.phase === 'throat',
    toThroat: (run.throatAt - startedAt) / 1000,
    fromTaken: (run.throatAt - takenAt) / 1000,
    phase: debug.pass.phase,
    still: debug.pass.still,
    weightless: rover.weightless,
    world: s.world,
    cinematic: s.cinematic,
    transit: s.transit,
    scripted: s.scripted,
    readout: title ? title.textContent : null,
    readoutShown: Boolean(panel) && !panel.hidden && panel.getBoundingClientRect().width > 0,
    bars: document.querySelector('[data-cine]') !== null,
    skip: Boolean(skip) && !skip.hidden && skip.getBoundingClientRect().width > 0,
    fades: tap.log.filter((entry) => entry.type === 'cine:fade').map((entry) => entry.payload),
    yaw: rig.yaw,
  };
}

/**
 * See a passage out. `mode`: 'wait' hands off; 'hurry' thrust ahead from the throat on;
 * 'steer' one second of full steer, then hands off; 'thrust' three seconds of full thrust
 * from two frames in, then hands off; 'carried' the thrust that was down from the band is kept down for a second,
 * let go, and pressed again; 'reset' the reset key; 'travel' a quick trip to `zone`.
 * `record`: every frame of the throat is kept. `to`: the far world, for a cold passage.
 */
async function pageLeave({ mode, zone, record, to, ms }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const run = window.__whRun;
  const debug = run.debug;
  const rover = Z.ctx.rover;
  const out = { mode };
  const frames = [];
  if (record) {
    kit.record = (js) => {
      const pass = debug.pass;
      if (pass.phase !== 'throat') return;
      const stats = Z.ctx.stream.stats();
      frames.push({ js, wall: performance.now(), t: pass.t, rate: pass.rate, beat: pass.beat, label: stats.frameWorstLabel, worst: stats.frameWorst, far: to ? Z.ctx.worlds.state(to) : 'ready' });
    };
  }
  const inThroat = () => debug.pass.playing && debug.pass.phase === 'throat';

  if (mode === 'hurry') {
    // Asked for in the throat, two frames in: a control pressed there counts at once.
    await kit.frame();
    await kit.frame();
    Z.drive({ throttle: 1 });
  } else if (mode === 'steer') {
    const from = rover.heading;
    let turned = 0;
    let last = from;
    Z.drive({ steer: 1 });
    const started = performance.now();
    while (performance.now() - started < 1000 && inThroat()) {
      await kit.frame();
      turned += kit.turn(rover.heading, last);
      last = rover.heading;
    }
    kit.idle();
    out.steered = turned;
  } else if (mode === 'thrust') {
    const from = { x: rover.position.x, y: rover.position.y, z: rover.position.z };
    let far = 0;
    let rate = 1;
    // Pressed in the throat, two frames in, as 'hurry' is. (Pressed before the throat's first
    // frame has seen the control up, it is to the game a control still down from the band:
    // it moves the rover, and does not hurry the clock until it has been let go.)
    await kit.frame();
    await kit.frame();
    Z.drive({ throttle: 1 });
    const started = performance.now();
    while (performance.now() - started < 3000 && inThroat()) {
      await kit.frame();
      far = Math.max(far, Math.hypot(rover.position.x - from.x, rover.position.y - from.y, rover.position.z - from.z));
      rate = Math.max(rate, debug.pass.rate);
    }
    kit.idle();
    out.moved = far;
    out.rate = rate;
  } else if (mode === 'carried') {
    // Still down from the band: it moves the rover, and does not hurry the clock.
    let carried = 1;
    let started = performance.now();
    while (performance.now() - started < 1000 && inThroat()) {
      await kit.frame();
      carried = Math.max(carried, debug.pass.rate);
    }
    kit.idle();
    await kit.frame();
    await kit.frame();
    await kit.frame();
    Z.drive({ throttle: 1 });
    let pressed = 1;
    started = performance.now();
    while (performance.now() - started < 1500 && inThroat()) {
      await kit.frame();
      pressed = Math.max(pressed, debug.pass.rate);
    }
    kit.idle();
    out.carried = carried;
    out.pressed = pressed;
  } else if (mode === 'reset') {
    await kit.sleep(700);
    out.resetAt = performance.now();
    Z.ctx.events.emit('action:reset');
  } else if (mode === 'travel') {
    await kit.sleep(700);
    Z.ctx.events.emit('ui:travel', { id: zone });
  }

  /** The beats seen, in order, and the tide while the rover hangs (the black hole's end). */
  const beats = [];
  let strength = -1;
  let push = 0;
  const tide = Z.systems['blackhole:tide'];
  const over = await kit.until(() => {
    const pass = debug.pass;
    if (pass.phase === 'throat') {
      if (pass.beat && beats[beats.length - 1] !== pass.beat) beats.push(pass.beat);
      if (tide && run.from === 'blackhole') {
        strength = Math.max(strength, tide.debug.strength);
        if (mode === 'wait' && pass.t > 1.5) push = Math.max(push, Math.hypot(rover.push.x, rover.push.y, rover.push.z));
      }
    }
    return !pass.playing;
  }, ms);
  const endedAt = performance.now();
  kit.record = null;
  kit.idle();
  out.over = over;
  out.beats = beats;
  out.tide = strength;
  out.push = push;
  out.seconds = (endedAt - run.throatAt) / 1000;
  // A quick trip is still behind its curtain when the passage is put away: wait it out.
  await kit.until(() => !Z.state().transit, ms);
  out.world = Z.state().world;
  out.changed = run.to;
  out.ready = run.ready;
  out.passes = debug.passes - run.passes;
  out.turned = debug.turned - run.turned;
  out.shakes = run.shakes;
  // On its wheels within a second.
  const landed = await kit.until(() => rover.grounded, 1500);
  out.grounded = landed ? (performance.now() - endedAt) / 1000 : -1;
  out.weightless = rover.weightless;
  out.position = { x: rover.position.x, z: rover.position.z };
  out.heading = rover.heading;
  out.toFar = Math.hypot(rover.position.x - debug.far.x, rover.position.z - debug.far.z);
  out.toOut = Math.hypot(rover.position.x - debug.out.x, rover.position.z - debug.out.z);
  out.farHeading = kit.turn(rover.heading, debug.far.heading);
  out.armed = debug.armed;
  const spawn = Z.ctx.worlds.current.zones[0].spawn;
  out.toSpawn = Math.hypot(rover.position.x - spawn.x, rover.position.z - spawn.z);
  await kit.sleep(650);
  const panel = document.querySelector('.readout');
  out.readoutGone = !panel || panel.hidden || panel.getBoundingClientRect().width === 0;
  const curtain = document.querySelector('.cine-fade');
  out.curtain = curtain && !curtain.hidden ? Number(window.getComputedStyle(curtain).opacity) : 0;
  out.fades = run.tap.log.filter((entry) => entry.type === 'cine:fade').map((entry) => entry.payload);
  out.notices = run.tap.log.filter((entry) => entry.type === 'ui:notice').map((entry) => entry.payload && entry.payload.text);
  out.placements = run.tap.log.filter((entry) => entry.type === 'rover:teleport' || entry.type === 'rover:respawn').length;

  if (record) {
    // The clock against the wall: over every pair of frames, wall time x rate.
    let reckoned = 0;
    for (let i = 1; i < frames.length; i++) reckoned += ((frames[i].wall - frames[i - 1].wall) / 1000) * frames[i].rate;
    const span = frames.length > 1 ? frames[frames.length - 1].t - frames[0].t : 0;
    const longest = [...frames].sort((a, b) => b.js - a.js).slice(0, 5);
    out.frames = {
      count: frames.length,
      over100: frames.filter((frame) => frame.js > 100).length,
      over34: frames.filter((frame) => frame.js > 34).length,
      longest: longest.map((frame) => ({ js: Math.round(frame.js * 10) / 10, t: Math.round(frame.t * 100) / 100, beat: frame.beat, label: frame.label, step: Math.round(frame.worst * 10) / 10 })),
      // The exit may not begin before the far world is ready.
      early: frames.filter((frame) => frame.beat === 'exit' && frame.far !== 'ready').length,
      cruised: frames.filter((frame) => frame.far !== 'ready' && frame.beat === 'cruise').length,
      reckoned,
      span,
      log: frames.map((frame) => [Math.round(frame.js * 10) / 10, Math.round(frame.t * 1000) / 1000, frame.rate, frame.beat, frame.far, frame.label]),
    };
  }
  run.stop();
  return out;
}

/** Check 4: what is true on the far deck in the seconds after an arrival. `changedAt` is `window.__whRun.changedAt`. */
async function pageArrival({ to, system }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const run = window.__whRun;
  const rover = Z.ctx.rover;
  const out = {};
  const far = Z.systems[system] ? Z.systems[system].debug : null;
  out.far = Boolean(far);
  // The mouth it came out of: behind it, and near.
  if (far) {
    const dx = far.mouth.x - rover.position.x;
    const dz = far.mouth.z - rover.position.z;
    out.mouthAway = Math.hypot(dx, dz);
    out.mouthOff = (kit.turn(Math.atan2(-dx, -dz), rover.heading) * 180) / Math.PI;
  }
  // The rocket came too, and its pad is not in the middle of the view.
  const s = Z.state();
  out.rocket = s.rocket;
  const pad = Z.ctx.worlds.current.pad;
  out.padOff = (kit.turn(Math.atan2(-(pad.x - rover.position.x), -(pad.z - rover.position.z)), rover.heading) * 180) / Math.PI;
  out.stamps = s.passport ? s.passport.stamps : [];
  // The far mouth rests for four seconds after the placement, then pulls again.
  let armedEarly = false;
  const since = () => (performance.now() - run.changedAt) / 1000;
  while (since() < 3.7) {
    await kit.frame();
    if (far && far.armed) armedEarly = true;
  }
  out.armedEarly = armedEarly;
  out.armedLater = far ? await kit.until(() => far.armed, 2500) : false;
  out.open = far ? far.open : false;
  // The finale has not begun.
  const finale = Z.systems['blackhole:finale'];
  out.finale = Boolean(finale && finale.debug && finale.debug.playing);
  out.world = Z.state().world === to;
  return out;
}

/** With eleven stamps held (every world but `to`), the finale must not begin on an arrival; then the stamp lands at the port. */
async function pageStamp({ to, zone, watch }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const finale = () => {
    const system = Z.systems['blackhole:finale'];
    return Boolean(system && system.debug && system.debug.playing);
  };
  let began = false;
  const started = performance.now();
  while (performance.now() - started < watch) {
    await kit.frame();
    if (finale()) began = true;
  }
  const before = Z.state().passport.stamps.includes(to);
  kit.idle();
  await Z.teleport(zone);
  const stamped = await kit.until(() => Z.state().passport.stamps.includes(to), 3000);
  return { began, before, stamped, held: Z.state().passport.stamps.length };
}

/** Grant every stamp but one. */
function pageEleven({ but }) {
  const Z = window.__zemanister;
  for (const world of Object.keys(Z.state().worlds)) if (world !== but) Z.passport.grant(world);
  return Z.state().passport.stamps.length;
}

/** Check 9: the programs before and after the shell first shows (a passage that is denied, so no world loads meanwhile). */
async function pagePrograms({ system }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const debug = Z.systems[system].debug;
  const before = Z.census().programs;
  debug.deny = true;
  kit.idle();
  if (!debug.play()) return { error: `play() was refused (open ${debug.open}, why ${debug.why})` };
  const shown = await kit.until(() => debug.pass.phase === 'throat', 6000);
  await kit.sleep(400);
  const after = Z.census().programs;
  const back = await kit.until(() => !debug.pass.playing, 8000);
  await kit.sleep(300);
  return { before, after, shown, back, turned: debug.turned };
}

/**
 * Check 8: a trip by ship begun from the lip's foot. The rover stands just inside the amber
 * line, in the mouth's pull, when the ship on the pad is boarded by script. `arrived`: the trip
 * was over, on Mars, inside `ms` (`flight.way` null again: `busy` goes on being true, the
 * rover is still aboard); `at` and `aboard`: where the ship stands then and which ship the
 * rover is in.
 */
async function pageFlight({ ms }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const w = Z.systems['saturn:wormhole'].debug;
  const flight = Z.ctx.flight;
  if (!flight || !flight.built) return { skipped: 'the lander is not built on this page (?rocket=3)' };
  const p = kit.spot(w, 221);
  kit.place(p.x, p.z, kit.inward(w));
  // (One step first: it is this placement's rest that is waited out, so the mouth pulls when the ship is boarded.)
  await kit.stepped();
  await kit.until(() => w.armed, 7000);
  const passes = w.passes;
  let armedWhileBusy = false;
  let taken = false;
  const began = performance.now();
  flight.launch('mars', { skip: true });
  const busy = flight.busy;
  // `armed` is what the mouth's last fixed step found, and the mouth is stepped only while the
  // rover is on Saturn: it is judged from the first step after the launch, and for as long as
  // the rover is still on this world. (Read in the instant of the launch it is the step before's.)
  const launched = Z.state().steps;
  const arrived = await kit.until(() => {
    const s = Z.state();
    if (flight.busy && w.armed && s.world === 'saturn' && s.steps > launched) armedWhileBusy = true;
    if (w.pass.playing) taken = true;
    return s.world === 'mars' && flight.way === null;
  }, ms);
  return { busy, arrived, seconds: (performance.now() - began) / 1000, armedWhileBusy, taken, passes: w.passes - passes, world: Z.state().world, at: flight.at, aboard: flight.aboard };
}

/**
 * Check 9: unload both worlds from elsewhere, and what they left. The rover is put ashore
 * first if it is aboard a ship (on the spawn of the port it has come to, on the lane, clear of
 * the ship's lift), and the page is given time to come to rest. Then each world is asked to
 * unload; one that refuses for a cause this page can see is not asked again, and one that
 * refuses for none (a place of it is being built: see the header) is asked again every quarter
 * of a second, `ms` at the most. `why`: what stood in the way at the last asking, in the words
 * of the game's own rule; `waited`: seconds from the first asking to the last.
 */
async function pageUnload({ ms }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const worlds = Z.ctx.worlds;
  const flight = Z.ctx.flight;
  const out = {};
  if (flight && flight.aboard !== null) {
    const here = worlds.current;
    const port = here.zones.find((zone) => zone.id === here.port) ?? here.zones[0];
    kit.place(port.spawn.x, port.spawn.z, port.spawn.heading);
  }
  out.ashore = await kit.until(() => (!flight || !flight.busy) && !worlds.loading && !worlds.travelling, 10000);
  /** What stands in the way of unloading `id`, as src/core/worlds.ts asks it; null: nothing this page can see. */
  const held = (id) => {
    if (worlds.state(id) !== 'ready') return 'it is not loaded';
    if (worlds.current.id === id) return 'the rover is on it';
    if (worlds.shown === id) return 'it is the world on show';
    if (worlds.travelling) return 'a trip is under way';
    if (worlds.loading) return 'a load is under way';
    if (flight && flight.at === id) return 'the ship on the pad stands on it';
    if (flight && flight.busy) return 'the rover is aboard a ship, choosing where to go or in a trip';
    return null;
  };
  for (const world of ['saturn', 'blackhole']) {
    const started = performance.now();
    let report = Z.unload(world);
    let why = report.ok ? null : held(world);
    while (!report.ok && why === null && performance.now() - started < ms) {
      await kit.sleep(250);
      report = Z.unload(world);
      why = report.ok ? null : held(world);
    }
    out[world] = {
      ok: report.ok,
      left: report.left,
      programs: [report.before.programs, report.after.programs],
      why: report.ok ? null : (why ?? 'a place of it was still being built'),
      waited: (performance.now() - started) / 1000,
    };
  }
  return out;
}

/** Check 10: the gate. Fresh storage, the rover at the black hole. */
async function pageGate({ ms }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const rover = Z.ctx.rover;
  const b = Z.systems['blackhole:wormhole'].debug;
  const out = { open: b.open, why: b.why };
  // Parked on the lip, well past the amber line and its nose a metre short of the glass (which is solid now): a mouth that sleeps takes nobody.
  const p = kit.spot(b, 192);
  kit.place(p.x, p.z, kit.inward(b));
  let taken = false;
  let live = 0;
  const started = performance.now();
  while (performance.now() - started < 6000) {
    await kit.frame();
    if (b.pass.playing) taken = true;
    live = Math.max(live, b.grains.live);
  }
  out.taken = taken;
  out.live = live;
  out.moved = Math.hypot(rover.position.x - p.x, rover.position.z - p.z);
  const item = Z.ctx.interactions.all.find((entry) => entry.id === 'blackhole:wormhole');
  out.card = item && item.card ? item.card.body : null;
  // Shut, the glass is solid: driven at it for three seconds, the rover's middle nears the ball and never comes inside it.
  const away = () => Math.hypot(rover.position.x - b.mouth.x, rover.position.y - b.mouth.y, rover.position.z - b.mouth.z);
  out.radius = b.mouth.radius;
  out.from = away();
  out.nearest = out.from;
  Z.drive({ throttle: 1 });
  const pushed = performance.now();
  while (performance.now() - pushed < 3000) {
    await kit.frame();
    out.nearest = Math.min(out.nearest, away());
  }
  // Saturn entered once: it opens.
  kit.idle();
  const went = await Promise.race([Z.teleport('ringside'), kit.sleep(ms).then(() => 'timeout')]);
  if (went !== true) return { ...out, error: `Saturn could not be reached (${went})` };
  await kit.sleep(500);
  await Z.teleport('horizon');
  out.opened = await kit.until(() => b.open && b.why === 'open', 5000);
  out.cardAfter = item && item.card ? item.card.body : null;
  return out;
}

/** Check 7: the grains with reduced motion: no sliver faster than a fifth of what the pull gives it. */
async function pageGrains({ grains }) {
  const kit = window.__wh;
  const Z = window.__zemanister;
  const w = Z.systems['saturn:wormhole'].debug;
  const p = kit.spot(w, 218);
  kit.place(p.x, p.z, w.out.heading);
  await kit.until(() => w.grains.live > 0, 8000);
  let mesh = null;
  Z.ctx.worlds.root('saturn').traverse((node) => {
    if (node.name === 'wormhole-grains') mesh = node;
  });
  if (!mesh) return { error: 'no mesh named "wormhole-grains"' };
  const count = w.grains.count;
  const array = mesh.instanceMatrix.array;
  const away = (i) => Math.hypot(array[i * 16 + 12] - w.mouth.x, array[i * 16 + 14] - w.mouth.z);
  const last = new Float32Array(count * 3);
  /** A sliver had a place when the window began (its matrix is all zeros until it is first given one). */
  const placed = new Uint8Array(count);
  let worst = 0;
  let judged = 0;
  // Over windows of ten frames: one frame's time is too rough a measure of a speed.
  for (let n = 0; n < 12; n++) {
    for (let i = 0; i < count; i++) {
      last[i * 3] = array[i * 16 + 12];
      last[i * 3 + 1] = array[i * 16 + 14];
      last[i * 3 + 2] = away(i);
      placed[i] = array[i * 16 + 15] === 1 ? 1 : 0;
    }
    const from = performance.now();
    for (let k = 0; k < 10; k++) await kit.frame();
    const dt = (performance.now() - from) / 1000;
    for (let i = 0; i < count; i++) {
      const x = array[i * 16 + 12];
      const z = array[i * 16 + 14];
      const now = away(i);
      const step = Math.hypot(x - last[i * 3], z - last[i * 3 + 1]);
      // A sliver only ever nears the glass: one that is further off than it was has started again.
      // One that had no place when the window began has made no way in it: it was given its
      // first place meanwhile, and what looks like its step is the way there from the scene's
      // origin, where a matrix of zeros puts it (over a kilometre, in a sixth of a second).
      if (dt <= 0 || step === 0 || now >= last[i * 3 + 2] || !placed[i]) continue;
      // It speeds up as it nears: held to what the pull gives it where the window ends.
      const allowed = (grains.slow + grains.perPull * w.pull(now)) * grains.calmPace;
      worst = Math.max(worst, step / dt / allowed);
      judged++;
    }
  }
  return { count, live: w.grains.live, worst, judged };
}

/** Check 7 on a phone: the two buttons' words while the rover hangs in the throat, and the readout's box. */
function pagePhone() {
  const hop = document.querySelector('.touch-btn--hop');
  const boost = document.querySelector('.touch-btn--boost');
  const panel = document.querySelector('.readout');
  const box = panel ? panel.getBoundingClientRect() : null;
  return {
    hop: hop ? hop.textContent.trim() : null,
    boost: boost ? boost.textContent.trim() : null,
    box: box ? { left: box.left, right: box.right, width: box.width } : null,
    view: window.innerWidth,
  };
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('wormhole.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`wormhole.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('wormhole.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`wormhole.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!['high', 'medium', 'low'].includes(tier)) {
  console.error(`wormhole.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('wormhole.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));

const num = (value, digits = 2) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : String(value));
/** A promise that must settle in `ms`, or the script has failed. */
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

const checks = [];
const messages = [];
const record = {};
let exitCode = 0;
/** One expectation: `ok` null is "not judged". */
const add = (group, name, ok, text) => {
  checks.push({ group, name, ok, text });
  const mark = ok === true ? 'ok  ' : ok === false ? 'FAIL' : '--  ';
  console.log(`  ${mark}  ${name.padEnd(34)}${text}`);
  if (ok === false) exitCode = Math.max(exitCode, 1);
};

console.log('[wormhole] Headless Chrome has no real GPU: what is judged is where things are, what is drawn, what is said and the JavaScript time, not GPU time.');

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

/** A page of its own, with storage of its own (or `context`'s, for a second visit), on `zone`. */
async function open(params, opts = {}) {
  const context =
    opts.context ??
    (await browser.newContext(
      opts.mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 },
    ));
  if (!opts.context) await context.addInitScript(installKit);
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));
  const url = new URL(baseUrl);
  url.searchParams.set('autostart', '1');
  url.searchParams.set('mute', '1');
  url.searchParams.set('q', tier);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  return { context, page };
}

/** The rover on its world and the wormhole installed there, or the script has failed: nothing can be checked. */
async function settle(page, world) {
  const got = await within(page.evaluate(pageSettle, { world, system: `${world}:wormhole`, ms: timeout }), timeout + 20000, `arriving on ${world}`);
  if (got.error) throw new Error(got.error);
  return got;
}

/** No storage key may begin with "outpost." (src/core/migrate.ts takes such a key away on the next load). */
async function storage(page, group) {
  const keys = await page.evaluate(() => {
    const names = [];
    for (let i = 0; i < window.localStorage.length; i++) names.push(window.localStorage.key(i));
    return names;
  });
  const old = keys.filter((key) => key && key.startsWith('outpost.'));
  add(group, 'storage keys', old.length === 0, old.length === 0 ? `${keys.length} keys, none begins with "outpost."` : `keys that begin with "outpost.": ${old.join(', ')}`);
}

const go = (page, zone, world) => within(page.evaluate(pageGo, { zone, world, system: `${world}:wormhole`, ms: timeout }), timeout + 20000, `going to ${zone}`);
const enter = (page, args) => within(page.evaluate(pageEnter, args), 30000, 'entering the wormhole');
const leave = (page, args) => within(page.evaluate(pageLeave, { ms: 80000, ...args }), 120000, 'the passage');

/** What every passage must be as the rover hangs in the throat (check 3). `label` names the passage. */
function judgeThroat(group, label, got, opts = {}) {
  if (got.error) {
    add(group, `${label}: begun`, false, got.error);
    return false;
  }
  add(group, `${label}: taken`, got.playing && got.inThroat, got.inThroat ? `in the throat ${num(got.toThroat)} s after play() (${num(got.fromTaken)} s after it was taken)` : `phase "${got.phase}" after ${num(got.toThroat)} s`);
  if (!got.inThroat) return false;
  add(group, `${label}: within 1.5 s`, got.toThroat <= 1.5, `${num(got.toThroat)} s from play() to phase 'throat'`);
  add(
    group,
    `${label}: played, not shown`,
    got.weightless && got.world === opts.world && !got.cinematic && !got.transit && !got.scripted && !got.bars && !got.skip,
    `weightless ${got.weightless}, world ${got.world}, cinematic ${got.cinematic}, transit ${got.transit}, scripted ${got.scripted}, bars ${got.bars}, Skip ${got.skip}`,
  );
  add(group, `${label}: readout`, got.readout === 'Wormhole' && got.readoutShown, `titled "${got.readout}", shown ${got.readoutShown}`);
  const drawn = got.fades.filter((fade) => fade.opacity > 0);
  const tint = got.still ? 'black' : 'white';
  add(
    group,
    `${label}: the curtain`,
    drawn.length > 0 && drawn.every((fade) => fade.color === tint && fade.opacity < 0.99),
    `${drawn.length} drawn: ${drawn.map((fade) => `${fade.color ?? 'black'} to ${fade.opacity} over ${fade.seconds} s`).join('; ') || 'none'} (expected ${tint}, under 0.99)`,
  );
  return true;
}

try {
  /* ------------------------------------------------------------------ cheap */
  if (only.includes('cheap')) {
    console.log('\ncheap (check 1)');
    const views = {};
    for (const [label, params] of [
      ['without', { zone: 'ringside', wormhole: '0' }],
      ['with', { zone: 'ringside' }],
    ]) {
      const { context, page } = await open(params);
      await settle(page, 'saturn');
      views[label] = await within(page.evaluate(pageViews, { ms: timeout }), timeout * 2 + 60000, `the views ${label} the wormhole`);
      if (label === 'with') await storage(page, 'cheap');
      await context.close();
      if (views[label].error) throw new Error(`cheap, ${label} the wormhole: ${views[label].error}`);
    }
    record.cheap = views;
    const high = tier === 'high';
    for (const world of ['saturn', 'blackhole']) {
      const a = views.with[world];
      const b = views.without[world];
      const calls = a.spawn.calls - b.spawn.calls;
      const triangles = a.spawn.triangles - b.spawn.triangles;
      const foot = a.foot.calls - b.foot.calls;
      add('cheap', `${world}: from the spawn`, high ? calls <= CHEAP.spawnCalls && triangles <= CHEAP.spawnTriangles : null, `${calls >= 0 ? '+' : ''}${calls} draw calls (${a.spawn.calls} against ${b.spawn.calls}; limit +${CHEAP.spawnCalls}), ${triangles >= 0 ? '+' : ''}${triangles} triangles (limit +${CHEAP.spawnTriangles}), ${a.off} m from the mouth; the mouth is "${a.why}"`);
      add('cheap', `${world}: at the lip's foot`, high ? foot <= CHEAP.footCalls : null, `${foot >= 0 ? '+' : ''}${foot} draw calls (${a.foot.calls} against ${b.foot.calls}; limit +${CHEAP.footCalls}), ${a.foot.triangles - b.foot.triangles} triangles`);
    }
    console.log("  --    the laps                          Saturn's and the black hole's laps against the budgets are scripts/perf.mjs's, with and without ?wormhole=0");
  }

  /* ------------------------------------------------------------ found, pull */
  if (only.includes('found') || only.includes('pull')) {
    // The push on a rover 165 m out at the black hole, with no wormhole there: what the hole's own pull is.
    let reference = null;
    if (only.includes('pull')) {
      const { context, page } = await open({ zone: 'horizon', wormhole: '0' });
      await settle(page, 'blackhole');
      reference = await page.evaluate(async () => {
        const kit = window.__wh;
        const Z = window.__zemanister;
        const b = Z.systems['blackhole:wormhole'].debug;
        const p = kit.spot(b, 165);
        kit.place(p.x, p.z, kit.inward(b));
        await kit.sleep(5000);
        const push = Z.ctx.rover.push;
        return Math.hypot(push.x, push.y, push.z);
      });
      await context.close();
    }
    const first = await open({ zone: 'ringside' });
    await settle(first.page, 'saturn');
    if (only.includes('found')) {
      console.log('\nfound (check 11)');
      const one = await first.page.evaluate(pageFound, { text: FOUND_TEXT, key: FOUND_KEY, wait: 9000 });
      add('found', 'said on the first arrival', one.said === 1, `the notice was sent ${one.said} time(s) in 9 s${one.said === 0 ? ` (heard: ${one.others.join(' | ') || 'nothing'})` : ''}`);
      add('found', 'kept', one.kept === '{"told":true}', `${FOUND_KEY} is ${one.kept}`);
      add('found', "Ringside's blurb", typeof one.blurb === 'string' && /wormhole[^.]*\.$/i.test(one.blurb.trim()), `"…${String(one.blurb).slice(-96)}"`);
      add('found', "the raft's fingerpost", one.boards === 5, one.boards < 0 ? 'the fingerpost was not found where the raft says its sign stands' : `${one.boards} boards (four before the wormhole's)`);
      // The second arrival, same storage.
      const second = await open({ zone: 'ringside' }, { context: first.context });
      await settle(second.page, 'saturn');
      const two = await second.page.evaluate(pageFound, { text: FOUND_TEXT, key: FOUND_KEY, wait: 9000 });
      add('found', 'not on the second', two.said === 0, `the notice was sent ${two.said} time(s) in 9 s`);
      await storage(second.page, 'found');
      await second.page.close();
    }
    if (only.includes('pull')) {
      console.log('\npull (check 2)');
      const pull = await within(first.page.evaluate(pagePull, { ms: timeout }), timeout + 120000, 'the pull');
      record.pull = { ...pull, reference };
      if (pull.error) add('pull', 'the black hole', false, pull.error);
      const lane = pull.lane;
      add('pull', 'on the lane (r 216)', lane.armed && lane.moved < 0.3 && Math.abs(lane.weight - 2.4) <= 0.3, `moved ${num(lane.moved)} m in 3 s (limit 0.3), weight ${num(lane.weight)} m/s² (2.4 ± 0.3), armed ${lane.armed}`);
      add('pull', 'grains stream', lane.live > 0, `${lane.live} slivers drawn by the mouth`);
      add('pull', 'parked at r 221', pull.r221.armed && pull.r221.takenAt < 0 && pull.r221.moved < 0.5, `moved ${num(pull.r221.moved)} m in 5 s, weight ${num(pull.r221.weight)} m/s², ${pull.r221.takenAt < 0 ? 'not taken' : `taken after ${num(pull.r221.takenAt)} s`}`);
      add('pull', 'parked at r 224', pull.r224.armed && pull.r224.takenAt >= 0, pull.r224.takenAt >= 0 ? `taken ${num(pull.r224.takenAt)} s after the mouth pulled again (limit 4; the mouth rests 4 s after a placement first)` : `not taken in 4 s (weight ${num(pull.r224.weight)} m/s², moved ${num(pull.r224.moved)} m)`);
      add('pull', 'parked across at r 224', pull.across.armed && pull.across.takenAt >= 0, pull.across.takenAt >= 0 ? `taken ${num(pull.across.takenAt)} s after the mouth pulled again (limit 4, as on the bearing; the tyres were left ×${num(pull.across.tyres)} of their grip)` : `not taken in 4 s (weight ${num(pull.across.weight)} m/s², moved ${num(pull.across.moved)} m, the tyres left ×${num(pull.across.tyres)} of their grip: past the amber line the mouth is to ease them to ×0.25)`);
      if (pull.r187) {
        add('pull', 'black hole, r 187', pull.r187.armed && pull.r187.takenAt < 0 && pull.r187.moved < 0.5, `moved ${num(pull.r187.moved)} m in 5 s, ${pull.r187.takenAt < 0 ? 'not taken' : 'taken'}; the mouth is "${pull.r187.why}", armed ${pull.r187.armed}`);
        add('pull', 'black hole, r 189.5', pull.r189.armed && pull.r189.takenAt >= 0, pull.r189.takenAt >= 0 ? `taken ${num(pull.r189.takenAt)} s after the mouth pulled again (limit 4)` : `not taken in 4 s (weight ${num(pull.r189.weight)} m/s²)`);
        const off = reference > 0 ? Math.abs(pull.r165.push - reference) / reference : 1;
        add('pull', "the hole's pull, r 165", pull.r165.armed && off <= 0.01, `the push is ${num(pull.r165.push, 4)} m/s² with the mouth armed and ${num(reference, 4)} with ?wormhole=0 (${num(off * 100, 2)}% apart; limit 1%)`);
      }
      await storage(first.page, 'pull');
    }
    await first.context.close();
  }

  /* ----------------------------------------------------------------- played */
  if (only.includes('played')) {
    console.log('\nplayed (checks 3, 4, 5)');
    const { context, page } = await open({ zone: 'ringside', rocket: '3' });
    await settle(page, 'saturn');

    // Cold: the far world has never been loaded on this page, and it is slow to answer: its load
    // is begun late (SLOW.stall), so that the build falls in the throat and the cruise must wait for it.
    const cold = await enter(page, { system: 'saturn:wormhole', stall: SLOW.stall });
    if (judgeThroat('played', 'cold', cold, { world: 'saturn' })) {
      const end = await leave(page, { mode: 'wait', record: true, to: 'blackhole' });
      record.cold = end;
      const f = end.frames;
      // Frames of 'cruise' after its five seconds were up, the far world not yet built: the exit was due, and waited.
      const waited = f.log.filter(([, t, , beat, far]) => beat === 'cruise' && far !== 'ready' && t >= SLOW.due).length;
      add(
        'played',
        'cold: cruise until ready',
        f.early === 0 && f.cruised > 0 && waited > 0,
        `${f.cruised} frames of 'cruise' with the far world still loading, ${waited} of them after the cruise's five seconds were up (its load was begun ${SLOW.stall} s late by this script); ${f.early} frames of 'exit' before it was ready`,
      );
      add('played', 'cold: the clock keeps time', Math.abs(f.reckoned - f.span) <= 0.05 * f.span + 0.15, `pass.t advanced ${num(f.span)} s over ${f.count} frames; wall time x rate is ${num(f.reckoned)} s`);
      add('played', 'cold: long frames', null, `${f.over100} over ${FRAMES.long} ms and ${f.over34} over ${FRAMES.slow} ms (ACCEPTED: none and at most ${FRAMES.few}; the far world's build, not failed on)`);
      for (const frame of f.longest) console.log(`          ${num(frame.js, 1)} ms of JavaScript at t ${frame.t} (${frame.beat}): ${frame.label || 'no step named'} ${num(frame.step, 1)} ms`);
      add('played', 'arrival: the far world', end.world === 'blackhole' && end.passes === 1, `on ${end.world} after ${num(end.seconds)} s in the throat; passes +${end.passes}`);
      add('played', 'arrival: where', end.toFar <= 1 && end.farHeading <= 0.05, `${num(end.toFar)} m from the far out point (limit 1), heading ${num(end.heading, 3)} (${num(end.farHeading, 3)} rad off; limit 0.05)`);
      add('played', 'arrival: on its wheels', end.grounded >= 0 && end.grounded <= 1 && !end.weightless, `grounded ${end.grounded < 0 ? 'never' : `${num(end.grounded)} s`} after the hand-over, weightless ${end.weightless}`);
      add('played', 'arrival: warm ground', end.ready === true, `ctx.stream.ready at the far out point on the frame the world changed: ${end.ready}`);
      add('played', 'arrival: the curtain', end.curtain <= 0.05, `opacity ${num(end.curtain)} within a second`);
      add('played', 'arrival: the notice', end.notices.includes('Through the wormhole to the black hole.'), `heard: ${end.notices.join(' | ') || 'nothing'}`);
      const there = await within(page.evaluate(pageArrival, { to: 'blackhole', system: 'blackhole:wormhole' }), 30000, 'the arrival');
      add('played', 'arrival: out of the mouth', there.far && there.mouthAway <= 40 && there.mouthOff >= 150, there.far ? `the far mouth is ${num(there.mouthAway, 1)} m away, ${num(there.mouthOff, 0)} degrees off the nose (behind: 150 to 180)` : 'no "blackhole:wormhole"');
      add('played', 'arrival: the rocket', there.rocket && there.rocket.built ? there.rocket.at === 'blackhole' && there.padOff > 15 : null, there.rocket && there.rocket.built ? `the rocket stands at ${there.rocket.at}; its pad is ${num(there.padOff, 0)} degrees off the nose (over 15)` : 'not judged: no rocket is built on this page');
      add('played', 'arrival: the mouth rests', !there.armedEarly && there.armedLater, `armed in the first 3.7 s: ${there.armedEarly}; armed after: ${there.armedLater} (open ${there.open})`);
      add('played', 'arrival: no stamp yet', !there.stamps.includes('blackhole'), `stamps held: ${there.stamps.join(', ') || 'none'}`);
    }

    // The far world is built now: untouched, then hurried.
    for (const [label, mode] of [
      ['untouched', 'wait'],
      ['hurried', 'hurry'],
    ]) {
      const back = await go(page, 'ringside', 'saturn');
      if (back.error) throw new Error(back.error);
      const got = await enter(page, { system: 'saturn:wormhole' });
      if (!judgeThroat('played', label, got, { world: 'saturn' })) continue;
      const end = await leave(page, { mode });
      if (mode === 'wait') add('played', 'untouched: length', end.world === 'blackhole' && Math.abs(end.seconds - LENGTH.whole) <= LENGTH.slack, `${num(end.seconds)} s in the throat (${LENGTH.whole} ± ${LENGTH.slack}); beats ${end.beats.join(', ')}`);
      else add('played', 'hurried: length', end.world === 'blackhole' && end.seconds < LENGTH.hurried, `${num(end.seconds)} s in the throat with thrust ahead (under ${LENGTH.hurried})`);
    }

    // The controls are the visitor's: steer, a drag of the view, thrust.
    {
      const back = await go(page, 'ringside', 'saturn');
      if (back.error) throw new Error(back.error);
      const got = await enter(page, { system: 'saturn:wormhole' });
      if (judgeThroat('played', 'steered', got, { world: 'saturn' })) {
        // A drag across the picture turns the view.
        await page.mouse.move(viewWidth * 0.5, viewHeight * 0.45);
        await page.mouse.down();
        await page.mouse.move(viewWidth * 0.5 + 300, viewHeight * 0.45, { steps: 12 });
        await page.mouse.up();
        const yaw = await page.evaluate(() => window.__zemanister.ctx.cameraRig.yaw);
        let swung = Math.abs(yaw - got.yaw) % (Math.PI * 2);
        if (swung > Math.PI) swung = Math.PI * 2 - swung;
        add('played', 'a drag turns the view', swung > 0.2, `the view's yaw moved ${num(swung)} rad on a 300 px drag`);
        const end = await leave(page, { mode: 'steer' });
        add('played', 'steer turns the rover', end.steered > 0.8, `${num(end.steered)} rad in a second of full steer (over 0.8)`);
      }
    }
    {
      const back = await go(page, 'ringside', 'saturn');
      if (back.error) throw new Error(back.error);
      const got = await enter(page, { system: 'saturn:wormhole' });
      if (judgeThroat('played', 'thrust', got, { world: 'saturn' })) {
        const end = await leave(page, { mode: 'thrust' });
        add('played', 'thrust gets nowhere', end.moved < 4.5 && end.rate > 2, `moved ${num(end.moved)} m in 3 s of full thrust (under 4.5); the clock ran at up to x${num(end.rate)} (over 2)`);
      }
    }
    {
      const back = await go(page, 'ringside', 'saturn');
      if (back.error) throw new Error(back.error);
      const got = await enter(page, { system: 'saturn:wormhole', held: true });
      if (judgeThroat('played', 'held from the band', got, { world: 'saturn' })) {
        const end = await leave(page, { mode: 'carried' });
        add('played', 'a held control waits', end.carried < 1.15 && end.pressed > 1.5, `x${num(end.carried)} at most while still held from the band (under 1.15); x${num(end.pressed)} once let go and pressed again (over 1.5)`);
      }
    }

    // Last: an arrival with eleven stamps held does not set the finale off, and the stamp lands at the port.
    {
      const back = await go(page, 'ringside', 'saturn');
      if (back.error) throw new Error(back.error);
      const held = await page.evaluate(pageEleven, { but: 'blackhole' });
      const got = await enter(page, { system: 'saturn:wormhole' });
      if (judgeThroat('played', 'eleven stamps', got, { world: 'saturn' })) {
        const end = await leave(page, { mode: 'hurry' });
        const stamp = await within(page.evaluate(pageStamp, { to: 'blackhole', zone: 'horizon', watch: 7000 }), 40000, 'the stamp');
        add('played', 'the finale waits', end.world === 'blackhole' && !stamp.began, `with ${held} stamps held, the finale ${stamp.began ? 'BEGAN' : 'did not begin'} in the 7 s after the arrival`);
        add('played', 'the stamp, at the port', !stamp.before && stamp.stamped, `held before the port: ${stamp.before}; within 3 s of standing on it: ${stamp.stamped}`);
      }
    }
    await storage(page, 'played');
    await context.close();
  }

  /* ------------------------------------------------------------------- ways */
  if (only.includes('ways')) {
    console.log('\nways (checks 6, 8, 9, 10)');
    const { context, page } = await open({ zone: 'ringside', rocket: '3' });
    await settle(page, 'saturn');

    // A far world that never answers in time. (It has never been loaded here; but a world is built
    // in under half a second on the machine this was first run on, well inside three seconds of
    // patience, so its load is held back by this script until the passage has been seen out.)
    {
      const got = await enter(page, { system: 'saturn:wormhole', patience: 3, stall: SLOW.never });
      if (judgeThroat('ways', 'no answer', got, { world: 'saturn' })) {
        const end = await leave(page, { mode: 'wait' });
        add('ways', 'no answer: turned back', end.world === 'saturn' && end.beats.includes('turn') && end.turned === 1 && end.toOut <= 1, `beats ${end.beats.join(', ')}; on ${end.world}, ${num(end.toOut)} m from this end's out point; turned +${end.turned}`);
        add('ways', 'no answer: said so', end.notices.includes('The Black Hole is taking too long. Try again in a moment.'), `heard: ${end.notices.join(' | ') || 'nothing'}`);
      }
      await page.evaluate(() => {
        window.__zemanister.systems['saturn:wormhole'].debug.patience = 45;
        // (Seen out or not, the load that was held is let go.)
        if (window.__whRun) window.__whRun.stop();
      });
      // The load that was held is begun now, and goes on: let it end before the next thing is timed.
      await page.evaluate((ms) => window.__wh.until(() => !window.__zemanister.state().loading, ms), timeout);
    }
    // A far world that fails.
    {
      await page.evaluate(() => window.__wh.until(() => window.__zemanister.systems['saturn:wormhole'].debug.armed, 7000));
      const got = await enter(page, { system: 'saturn:wormhole', deny: true });
      if (judgeThroat('ways', 'denied', got, { world: 'saturn' })) {
        const end = await leave(page, { mode: 'wait' });
        add('ways', 'denied: turned back', end.world === 'saturn' && end.beats.includes('turn') && end.turned === 1 && end.toOut <= 1, `beats ${end.beats.join(', ')}; ${num(end.toOut)} m from this end's out point; turned +${end.turned}`);
        const rested = await page.evaluate(async () => {
          const kit = window.__wh;
          const w = window.__zemanister.systems['saturn:wormhole'].debug;
          let armed = false;
          const started = performance.now();
          while (performance.now() - started < 3000) {
            await kit.frame();
            if (w.armed || w.pass.playing) armed = true;
          }
          return armed;
        });
        add('ways', 'denied: the mouth rests', !rested, `armed or taking a rover in the 3 s after: ${rested}`);
      }
    }
    // The reset key, in the throat.
    {
      await page.evaluate(() => window.__wh.until(() => window.__zemanister.systems['saturn:wormhole'].debug.armed, 7000));
      const got = await enter(page, { system: 'saturn:wormhole' });
      if (judgeThroat('ways', 'reset', got, { world: 'saturn' })) {
        const end = await leave(page, { mode: 'reset' });
        add('ways', 'reset: home', end.world === 'saturn' && end.toSpawn <= 1.5 && !end.weightless, `${num(end.toSpawn)} m from the raft's spawn, weightless ${end.weightless}`);
        add('ways', 'reset: put away', end.over && end.readoutGone && end.curtain <= 0.05, `passage over ${end.over}, readout gone ${end.readoutGone}, curtain ${num(end.curtain)}`);
      }
    }
    // One program: the shell's first draw links nothing (Saturn's end).
    {
      await page.evaluate(() => window.__wh.until(() => window.__zemanister.systems['saturn:wormhole'].debug.armed, 7000));
      const got = await within(page.evaluate(pagePrograms, { system: 'saturn:wormhole' }), 40000, 'the programs');
      add('ways', "one program (Saturn's end)", !got.error && got.shown && got.before === got.after, got.error ?? `${got.before} programs before the shell showed, ${got.after} after`);
    }
    // The black hole's end: one program, then the way back.
    {
      const there = await go(page, 'horizon', 'blackhole');
      if (there.error) throw new Error(there.error);
      await page.evaluate(() => window.__wh.until(() => window.__zemanister.systems['blackhole:wormhole'].debug.armed, 7000));
      const got = await within(page.evaluate(pagePrograms, { system: 'blackhole:wormhole' }), 40000, 'the programs');
      add('ways', "one program (the far end)", !got.error && got.shown && got.before === got.after, got.error ?? `${got.before} programs before the shell showed, ${got.after} after`);
      await page.evaluate(() => window.__wh.until(() => window.__zemanister.systems['blackhole:wormhole'].debug.armed, 7000));
      const back = await enter(page, { system: 'blackhole:wormhole' });
      if (judgeThroat('ways', 'the way back', back, { world: 'blackhole' })) {
        const end = await leave(page, { mode: 'wait' });
        add('ways', 'the way back: the tide', end.tide === 0 && end.push < 0.5, `the tide's strength was ${end.tide} in the throat (0), the push on the rover ${num(end.push)} m/s² at most (under 0.5)`);
        add('ways', 'the way back: arrival', end.world === 'saturn' && end.toFar <= 1 && end.farHeading <= 0.05, `on ${end.world}, ${num(end.toFar)} m from the far out point, heading ${num(end.heading, 4)} (${num(end.farHeading, 3)} rad off 0.5585)`);
        add('ways', 'the way back: the notice', end.notices.includes('Through the wormhole to Saturn.'), `heard: ${end.notices.join(' | ') || 'nothing'}`);
      }
      const again = await go(page, 'horizon', 'blackhole');
      if (again.error) throw new Error(again.error);
      const strength = await page.evaluate(async () => {
        await window.__wh.sleep(600);
        return window.__zemanister.systems['blackhole:tide'].debug.strength;
      });
      add('ways', 'the tide, back at the hole', strength === 1, `strength ${strength}`);
    }
    // A quick trip from inside the throat.
    {
      const back = await go(page, 'ringside', 'saturn');
      if (back.error) throw new Error(back.error);
      await page.evaluate(() => window.__wh.until(() => window.__zemanister.systems['saturn:wormhole'].debug.armed, 7000));
      const got = await enter(page, { system: 'saturn:wormhole' });
      if (judgeThroat('ways', 'quick trip', got, { world: 'saturn' })) {
        const end = await leave(page, { mode: 'travel', zone: 'landing' });
        add('ways', 'quick trip: arrives', end.world === 'moon' && !end.weightless && end.curtain <= 0.05 && end.readoutGone, `on ${end.world}, weightless ${end.weightless}, curtain ${num(end.curtain)}, readout gone ${end.readoutGone}`);
      }
    }
    // A trip by ship from the lip. (Cut short behind its curtain, as a script may: it ends on Mars's pad with the rover at the ship's helm.)
    {
      const back = await go(page, 'ringside', 'saturn');
      if (back.error) throw new Error(back.error);
      const flown = await within(page.evaluate(pageFlight, { ms: 120000 }), 150000, 'the flight');
      if (flown.skipped) add('ways', 'a flight from the lip', null, `not judged: ${flown.skipped}`);
      else
        add(
          'ways',
          'a flight from the lip',
          flown.busy && flown.arrived && !flown.taken && !flown.armedWhileBusy && flown.passes === 0,
          `busy at the launch: ${flown.busy}; ${flown.arrived ? `the trip was over on ${flown.world} after ${num(flown.seconds, 1)} s` : `the trip was not over on Mars in 120 s (the rover is on ${flown.world})`}, the ship on ${flown.at}'s pad, the rover aboard "${flown.aboard}"; the mouth armed while a flight was on: ${flown.armedWhileBusy}; a rover taken: ${flown.taken}; passages played: ${flown.passes}`,
        );
    }
    // Both worlds unloaded from elsewhere: nothing left behind. (The rover is put ashore first: see the header.)
    {
      const left = await within(page.evaluate(pageUnload, { ms: 60000 }), 150000, 'the unload');
      for (const world of ['saturn', 'blackhole']) {
        const got = left[world];
        add(
          'ways',
          `unload ${world}`,
          got.ok && got.left.length === 0,
          got.ok
            ? `left behind: ${got.left.join(', ') || 'nothing'}; programs ${got.programs[0]} to ${got.programs[1]}${got.waited > 0.5 ? `; asked for ${num(got.waited, 1)} s while its places were built` : ''}`
            : `it would not unload after ${num(got.waited, 1)} s: ${got.why}${left.ashore ? '' : ' (the page never came to rest with the rover ashore)'}`,
        );
      }
    }
    await storage(page, 'ways');
    await context.close();
  }

  /* ------------------------------------------------------------------- gate */
  if (only.includes('gate')) {
    console.log('\ngate (check 10)');
    const { context, page } = await open({ zone: 'horizon' });
    await settle(page, 'blackhole');
    const gate = await within(page.evaluate(pageGate, { ms: timeout }), timeout * 2 + 40000, 'the gate');
    add('gate', 'shut on a first visit', gate.open === false && gate.why === 'gated', `open ${gate.open}, why "${gate.why}"`);
    add('gate', 'takes nobody', !gate.taken && gate.moved < 0.5 && gate.live === 0, `a rover parked on the lip for 6 s: taken ${gate.taken}, moved ${num(gate.moved)} m; ${gate.live} grains drawn`);
    add('gate', 'the card says why', typeof gate.card === 'string' && gate.card.includes('It opens once you have been to Saturn.'), `"${gate.card}"`);
    // (Without the ball in the physics the rover drives on into the glass, to the lip's end. Reckoned, not driven: its nose meets the glass about 0.9 m on, so it nears by more than 0.3 m.)
    add('gate', 'shut, the glass is solid', gate.nearest >= gate.radius && gate.from - gate.nearest > 0.3, `driven at the glass for 3 s from ${num(gate.from)} m off its middle: no nearer than ${num(gate.nearest)} m (the ball is ${gate.radius} m)`);
    add('gate', 'opens after Saturn', gate.opened === true, gate.error ?? `open after Saturn was entered: ${gate.opened}; the card now: "${gate.cardAfter}"`);
    await storage(page, 'gate');
    await context.close();
  }

  /* ------------------------------------------------------------------- calm */
  if (only.includes('calm')) {
    console.log('\ncalm (check 7, reduced motion)');
    const { context, page } = await open({ zone: 'ringside', motion: 'reduced' });
    await settle(page, 'saturn');
    const grains = await within(page.evaluate(pageGrains, { grains: GRAINS }), 40000, 'the grains');
    add('calm', 'grains at a fifth', !grains.error && grains.judged > 0 && grains.worst <= 1.15, grains.error ?? `${grains.count} slivers (${grains.live} drawn); the fastest went at ${num(grains.worst)} of a fifth of its pace (limit 1.15; ${grains.judged} steps judged)`);
    await page.evaluate(() => window.__wh.until(() => window.__zemanister.systems['saturn:wormhole'].debug.armed, 7000));
    const got = await enter(page, { system: 'saturn:wormhole' });
    add('calm', 'the stills', got.still === true, `pass.still ${got.still}`);
    if (judgeThroat('calm', 'calm', got, { world: 'saturn' })) {
      const end = await leave(page, { mode: 'hurry' });
      add('calm', 'at least 5.1 s', end.world === 'blackhole' && end.seconds >= 5.1, `${num(end.seconds)} s in the throat, thrust held ahead (it does not hurry the stills)`);
      add('calm', 'no shake', end.shakes === 0, `${end.shakes} shakes asked of the rig`);
      add('calm', 'curtains cut', end.fades.length > 0 && end.fades.every((fade) => fade.seconds === 0 && (fade.opacity === 0 || fade.color === 'black')), end.fades.map((fade) => `${fade.color ?? 'black'} ${fade.opacity} over ${fade.seconds} s`).join('; '));
    }
    await storage(page, 'calm');
    await context.close();
  }

  /* ----------------------------------------------------------------- mobile */
  if (only.includes('mobile')) {
    console.log('\nmobile (check 7, a phone)');
    const { context, page } = await open({ zone: 'ringside' }, { mobile: true });
    await settle(page, 'saturn');
    const got = await enter(page, { system: 'saturn:wormhole' });
    if (judgeThroat('mobile', 'phone', got, { world: 'saturn' })) {
      const phone = await page.evaluate(pagePhone);
      add('mobile', 'the buttons', phone.hop === 'Rise' && phone.boost === 'Sink', `"${phone.hop}" and "${phone.boost}"`);
      add('mobile', 'the readout fits', Boolean(phone.box) && phone.box.left >= 0 && phone.box.right <= phone.view + 0.5, phone.box ? `from ${num(phone.box.left, 0)} to ${num(phone.box.right, 0)} px of ${phone.view}` : 'no readout');
      await leave(page, { mode: 'hurry' });
    }
    await storage(page, 'mobile');
    await context.close();
  }
} catch (error) {
  console.log('[wormhole] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0) {
  console.log('[wormhole] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'wormhole.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, limits: { cheap: CHEAP, frames: FRAMES, length: LENGTH }, checks, record, messages }));
  console.log(`[wormhole] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[wormhole] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
