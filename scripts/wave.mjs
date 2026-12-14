#!/usr/bin/env node
/**
 * The big wave: Earth's south beach, checked the way a visitor meets it, and FAILED when the
 * water that is drawn, the water that is felt and what is said about it do not agree. What
 * the wave is and why is written down in src/worlds/earth/pack/wave.ts; its numbers are in
 * src/worlds/earth/pack/wave/form.ts. The hooks this leans on are `__zemanister` (src/core/game.ts)
 * and `__zemanister.systems['earth:wave'].debug` and `['earth:beach'].debug`.
 *
 *   OUTPOST_PORT=5181 npm run dev:test
 *   node scripts/wave.mjs --url "http://localhost:5181/" --out /abs/wave
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused). It opens its pages one after
 * the other, each with storage of its own, and takes ten minutes or so: `caffeinate -s`.
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept, except `wave` (this is a
 *                       test of the wave: `?wave=0` is taken off); autostart, mute, q,
 *                       zone=shore and rocket=3 are set by this script.
 *   --quality <tier>    high | medium | low: the tier of every page but the cost check's,
 *                       which is run on all three. Default high.
 *   --only <a,b>        Checks to run, by number (1 … 11, as below). Default: all.
 *   --size <WxH>        Viewport of the desktop pages. Default 1280x720.
 *   --out <dir>         Where to write wave.json: every number measured, not rounded.
 *   --timeout <ms>      How long to wait for a page and for Earth to load. Default 90000.
 *
 * WHAT IT CHECKS (the numbers of the build plan's list), and what a failure means:
 *    1  free when calm     From the shore spawn looking south the frame costs what it costs
 *                          with `?skip=earth:wave` (a calm wave draws nothing: nothing named
 *                          'earth-wave' is drawn), and the sea is not lifted. The two views
 *                          are read on two pages opened for nothing else and treated alike:
 *                          fresh, the companion sent home (`companion=0`), looked at when the
 *                          island has finished building behind the picture. An island that
 *                          has had ninety seconds is not drawn as one that has had three.
 *                          Where the two differ, the objects one frame of each drew are
 *                          listed by name. NEVER ON ARRIVAL: 90 stepped seconds at the spawn
 *                          stay calm, and the wait has run down by those 90 s (60 … 150
 *                          left): if not, something holds the wait at the spawn (`held` says
 *                          what).
 *                          Driven to the sand, `sand` is set and the wait is 30 s or less
 *                          within a second, and a wave starts within 60 s of free time.
 *    2  picture = physics  While it rolls: `debug.heightAt` is `ctx.water.liftAt` at five
 *                          points; the drawn crest is within 0.25 m of the physics' own; the
 *                          southern buoy rides the still level plus the lift, to 0.25 m; and
 *                          with the rover afloat at the line-up the lens is 0.1 m or more over
 *                          the water it stands above on every frame (src/core/camera.ts).
 *    3  caught             The wall keeps its height to the sand: 5.5 m or more over the
 *                          deck chairs (127 m out) as the crest passes, 1 m or less at 112 m.
 *                          A rover left on the beach is caught: lifted 2.5 m or more, carried
 *                          13 m or more, at 5 m/s or more, and set down on its wheels between
 *                          108 and 120 m out. Less: the wave is a picture that does nothing.
 *    4  outrun             From the same spot at full throttle the rover is inside 109 m at
 *                          landfall, never wet, and is told it outran the wave.
 *    5  ride               From the line-up under throttle: 3 s or more of riding at 0.8 of
 *                          the crest's speed or more, 35 m or more, an end on the sand, and
 *                          the record is that ride. (The throttle is let go and the brake
 *                          held once the ride has put the rover on dry sand, as whoever rode
 *                          it in would: held down, the rover drives on up the walk and off
 *                          the beach.) Broadside with no throttle: under 15 m.
 *    6  left alone         With a run on, `start()` is false and the wait stands still; a
 *                          wave 25 s out subsides within 3.5 s of a run starting; a card in
 *                          focus holds the wait, and the horn's own does not.
 *    7  leaving            A trip to the Moon while it rolls: calm at once, nothing lifted,
 *                          the mesh hidden. A launch: the same.
 *    8  bathers, chairs    The horn's timeline (nothing rises for 8 s; landfall at about
 *                          41 s). 14 s after the horn every Holiday-maker is within 108 m and
 *                          `sheltered`; six or more chairs and parasols go over, uncounted
 *                          (`ctx.breakables.total` unchanged, no 'prop:break', no notice of it).
 *                          The beach is put back in order first (`ctx.breakables.restoreAll`):
 *                          the waves of the checks before have sent the furniture over, and
 *                          it only comes back by itself out of the visitor's sight.
 *    9  reduced motion     3.5 m at 7 m/s; caught: lifted 1.2 m or more, carried 7 m or
 *                          more; a ride of 25 m or more.
 *   10  cost               While it breaks: one draw call and 1,728 / 1,152 / 576 triangles
 *                          over calm, on high / medium / low; the fixed step within 0.3 ms of
 *                          calm. The SPRAY it throws is drawn by the water system's two pooled
 *                          meshes ('water-droplets', 'water-ripples': one draw call each while
 *                          anything is alive in them): they are counted apart, and reported.
 *                          So are the CHAIRS AND PARASOLS it sends over: each lies loose as a
 *                          prop of its own from then on, as when the rover knocks one over
 *                          (world/props.ts, `row`), one draw call where it is in the picture
 *                          and one in the shadow pass. The sea is looked at a third time,
 *                          calm again with the furniture still lying: the breaking wave may
 *                          cost one call and its strip over THAT, and what lies there may
 *                          cost no more than its own meshes in two passes (one without
 *                          shadows). What one breaking frame drew and a calm one did not is
 *                          listed by name.
 *   11  the horn           On its pad the prompt reads "Sound the horn" and the readout
 *                          "Next wave" with a time that falls. The interact control calls a
 *                          wave: 'warning' at once, the wall from 8 s. By keyboard, by a
 *                          phone's use button and by a pad's X. During a run: 'run', no wave,
 *                          "Not during a run."; while one rolls: 'already'.
 * After the checks: no `localStorage` key of any page began with "outpost.".
 *
 * WHAT IT CANNOT TELL. Headless Chrome has no real GPU: draw calls, triangles and JavaScript
 * time are counted, GPU time is not. Whether a 6 m wall convinces, and how the horn and the
 * roar sound, only a person can judge. Timings are noisy on a busy machine: repeat a failing
 * cost check before believing it.
 *
 * Exit code 1: an expectation failed. Exit code 2: the script itself failed (no page, no
 * Earth, no wave installed, a check that never came back).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

/** WAVE of src/worlds/earth/pack/wave/form.ts, as far as this script judges by it. */
const WAVE = { runup: 109, lead: 8, normal: { height: 6, speed: 11 }, calm: { height: 3.5, speed: 7 }, every: [150, 240] };
/** Triangles of the wave's strip by tier (GRID of src/worlds/earth/pack/wave/look.ts: quads x 2). */
const STRIP = { high: 1728, medium: 1152, low: 576 };
/** The horn's pad (HORN.id of src/worlds/earth/pack/layout.ts), and the run the plan starts to see the wave give way. */
const HORN_ID = 'earth:wave-horn';
const RUN = 'earth.roundup';
const TIERS = ['high', 'medium', 'low'];
const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

/* ------------------------------------------------------------ in the page */

/**
 * Before the game's own code: time every animation-frame callback (`perf.max` is the longest
 * since it was last set to 0), and leave `window.__waveKit` behind for the checks: short
 * waits, the wave's and the beach's debug, taps on what the game says, and a pad to press.
 */
function installWaveKit() {
  const raf = window.requestAnimationFrame.bind(window);
  const perf = { max: 0 };
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      const started = performance.now();
      try {
        callback(time);
      } finally {
        perf.max = Math.max(perf.max, performance.now() - started);
      }
    });
  const kit = {
    perf,
    notices: [],
    readout: null,
    breaks: 0,
    taps: null,
    pad: null,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    frame: () => new Promise((resolve) => raf(() => resolve())),
    wave: () => window.__zemanister.systems['earth:wave'].debug,
    beach: () => {
      const system = window.__zemanister.systems['earth:beach'];
      return system && system.debug ? system.debug : null;
    },
    /** Hear what the game says from here on: notices, the readout as last fed, props broken. */
    tap() {
      if (kit.taps) return;
      const events = window.__zemanister.ctx.events;
      kit.taps = [
        events.on('ui:notice', ({ text }) => kit.notices.push(text)),
        events.on('ui:readout', (fed) => {
          kit.readout = { id: fed.id, title: fed.title, cells: fed.cells.map((cell) => ({ label: cell.label, value: cell.value })), note: fed.note ?? '', say: fed.say ?? '' };
        }),
        events.on('prop:break', () => {
          kit.breaks++;
        }),
      ];
    },
    /**
     * What is drawn while `during` waits for a frame (give it something that resolves when one
     * frame has been drawn), by the name of the object: draw calls of every pass, the shadows'
     * and the post-processing's too. A mesh without a name goes by its parent's. For saying
     * WHAT two counts differ by; the counts themselves are `renderStats()`'s.
     */
    async drawn(during) {
      const renderer = window.__zemanister.ctx.renderer;
      const direct = renderer.renderBufferDirect;
      const tally = {};
      if (typeof direct !== 'function') {
        await during();
        return tally;
      }
      renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
        // (A batch with no instance in it is handed over and draws nothing.)
        if (!(object.isInstancedMesh && object.count === 0)) {
          const name = object.name || `${object.parent && object.parent.name ? object.parent.name : '(no name)'}/${object.type}`;
          tally[name] = (tally[name] ?? 0) + 1;
        }
        return direct.call(this, camera, scene, geometry, material, object, group);
      };
      try {
        await during();
      } finally {
        renderer.renderBufferDirect = direct;
      }
      return tally;
    },
    /** Every frame until `test` answers something, or `ms` have gone: what it answered, or null. */
    async until(test, ms) {
      const end = performance.now() + ms;
      for (;;) {
        const got = test();
        if (got) return got;
        if (performance.now() > end) return null;
        await kit.frame();
      }
    },
    /** Put the rover on a mark ([x, z, heading]; `heading` overrides the mark's) and give it `settle` ms to stand or float. */
    async place(mark, settle = 1000, heading = mark[2]) {
      window.__zemanister.drive(null);
      await window.__zemanister.teleport({ x: mark[0], z: mark[1], heading });
      await kit.sleep(settle);
    },
    /** The rover, as the checks read it: metres south of the island's centre, height, speed, on its wheels, upright. */
    rover(centreZ) {
      const rover = window.__zemanister.ctx.rover;
      const q = rover.quaternion;
      return {
        x: rover.position.x,
        along: rover.position.z - centreZ,
        y: rover.position.y,
        speed: Math.hypot(rover.velocity.x, rover.velocity.y, rover.velocity.z),
        grounded: rover.grounded,
        swimming: rover.swimming,
        up: 1 - 2 * (q.x * q.x + q.z * q.z),
      };
    },
    /** A standard pad with nothing pressed, as the browser would report one that has just been woken. */
    padOn() {
      const pad = {
        id: 'wave.mjs test pad',
        index: 0,
        connected: true,
        mapping: 'standard',
        timestamp: performance.now(),
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
      };
      kit.pad = pad;
      Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true });
      window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: pad }));
    },
    /** Hold one of its buttons down for a few frames. */
    async padPress(index, frames = 6) {
      const button = kit.pad.buttons[index];
      button.pressed = button.touched = true;
      button.value = 1;
      kit.pad.timestamp = performance.now();
      for (let i = 0; i < frames; i++) await kit.frame();
      button.pressed = button.touched = false;
      button.value = 0;
      kit.pad.timestamp = performance.now();
      for (let i = 0; i < 3; i++) await kit.frame();
    },
  };
  window.__waveKit = kit;
}

/** Wait until the rover stands on Earth, the game is the visitor's to drive, and the wave and the beach are installed. */
async function waitForEarth({ timeout, wave }) {
  const kit = window.__waveKit;
  const game = window.__zemanister;
  const ctx = game.ctx;
  const ready = await kit.until(() => {
    if (!ctx.state.started || ctx.state.paused || ctx.state.cinematic || ctx.state.transit) return false;
    if (ctx.worlds.current.id !== 'earth' || !ctx.rover || (ctx.cameraRig && ctx.cameraRig.away)) return false;
    if (!game.systems['earth:beach']) return false;
    return wave ? Boolean(game.systems['earth:wave']) : true;
  }, timeout);
  if (!ready) {
    return {
      error: `Earth never became the visitor's to drive with the wave installed (world ${ctx.worlds.current.id}, started ${ctx.state.started}, paused ${ctx.state.paused}, cinematic ${ctx.state.cinematic}, wave ${Boolean(game.systems['earth:wave'])}, beach ${Boolean(game.systems['earth:beach'])}): is the wave wired into src/worlds/earth/pack.ts?`,
    };
  }
  const world = ctx.worlds.current;
  const sea = ctx.water.bodies.find((body) => body.id === 'earth:sea');
  const home = world.zones.find((zone) => zone.id === world.home);
  const base = { centre: [world.center[0], world.center[1]], level: sea ? sea.level : null, spawn: [home.spawn.x, home.spawn.z], tier: ctx.quality.settings.tier, reduced: ctx.reducedMotion, failures: game.failures.length };
  if (!wave) return base;
  const v = kit.wave();
  if (typeof v.heightAt !== 'function' || typeof v.start !== 'function' || !v.marks) return { error: "the wave's debug object is not the one this script was written for" };
  return { ...base, missing: v.missing, marks: v.marks, still: v.still, activity: ctx.activities.defs.some((def) => def.id === 'earth.wave') };
}

/**
 * Draw calls and triangles from a fixed view: what most of `frames` frames cost. (The most
 * frequent, not the middle: something on the island blinks, the lamp on the day moon for one,
 * and two pages are never caught on the same beat of it.) The island is given up to `built`
 * ms to finish building behind the picture first (its places go up one after the other once
 * the visitor is driving, and each is more to draw): `whole` says whether it had, `waited`
 * how long that took. `drawn`: what one more frame drew, by name.
 */
async function viewStats({ eye, target, frames, built }) {
  const kit = window.__waveKit;
  const game = window.__zemanister;
  game.look(eye, target);
  const stream = game.ctx.stream;
  const from = performance.now();
  const whole =
    !stream ||
    Boolean(
      await kit.until(() => {
        const now = stream.stats();
        return now.waiting === 0 && now.sitesWaiting === 0;
      }, built),
    );
  const waited = performance.now() - from;
  await kit.sleep(1500);
  const calls = [];
  const triangles = [];
  for (let i = 0; i < frames; i++) {
    const stats = await game.renderStats();
    calls.push(stats.calls);
    triangles.push(stats.triangles);
  }
  const drawn = await kit.drawn(() => game.renderStats());
  game.look();
  const usual = (list) => {
    const seen = new Map();
    for (const value of list) seen.set(value, (seen.get(value) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  };
  return { calls: usual(calls), triangles: usual(triangles), least: Math.min(...calls), most: Math.max(...calls), drawn, whole, waited };
}

/** Check 1: a fresh arrival. `seconds` of stepped game time at the spawn, hands off. */
async function arrival({ seconds, probe }) {
  const kit = window.__waveKit;
  const game = window.__zemanister;
  const ctx = game.ctx;
  const v = kit.wave();
  kit.tap();
  const before = { next: v.next, phase: v.phase, held: v.held, waves: v.waves, lift: ctx.water.liftAt(probe[0], probe[1]) };
  ctx.events.emit('pause', { paused: true });
  if (!ctx.state.paused) return { error: 'the game would not pause' };
  const phases = new Set([v.phase]);
  const helds = new Set();
  try {
    for (let stepped = 0; stepped < seconds; stepped += 5) {
      await game.step(300);
      phases.add(v.phase);
      helds.add(v.held);
    }
  } finally {
    ctx.events.emit('pause', { paused: false });
  }
  return { before, after: { next: v.next, phase: v.phase, held: v.held, waves: v.waves }, phases: [...phases], helds: [...helds], focused: ctx.interactions.focused ? ctx.interactions.focused.id : null };
}

/** Check 1, the rest: drive down the walk to the sand, then let free time run until a wave starts. */
async function toTheSand({ centreZ }) {
  const kit = window.__waveKit;
  const game = window.__zemanister;
  const ctx = game.ctx;
  const v = kit.wave();
  await kit.place(v.marks.dry, 800);
  const nextBefore = v.next;
  game.drive({ throttle: 1 });
  const reached = await kit.until(() => ctx.rover.position.z - centreZ > 119.5, 10000);
  game.drive({ throttle: 0, brake: true });
  const crossed = performance.now();
  const set = await kit.until(() => v.sand && v.next <= 30, 1000);
  const ms = performance.now() - crossed;
  await kit.sleep(1500);
  game.drive(null);
  const cut = { reached: Boolean(reached), sand: v.sand, next: v.next, nextBefore, within: set ? ms : null, held: v.held };
  // Free time, stepped: how long until the horn.
  ctx.events.emit('pause', { paused: true });
  let waited = 0;
  const helds = new Set();
  try {
    while (v.phase === 'calm' && waited < 70) {
      await game.step(60);
      waited += 1;
      helds.add(v.held);
    }
  } finally {
    ctx.events.emit('pause', { paused: false });
  }
  const started = v.phase !== 'calm';
  v.settle();
  return { ...cut, started, waited, helds: [...helds] };
}

/** Check 2: the rover afloat at the line-up, a wave from far out, and every frame of it compared. */
async function agreement({ lands, centre, level, timeoutMs }) {
  const kit = window.__waveKit;
  const game = window.__zemanister;
  const ctx = game.ctx;
  const v = kit.wave();
  const [cx, cz] = centre;
  await kit.place(v.marks.lineup, 2000);
  // The buoy nearest due south, as it is drawn: instance matrices of 'earth-buoys' (pack/shoreline.ts).
  const buoys = ctx.worlds.root('earth').getObjectByName('earth-buoys');
  let buoy = -1;
  if (buoys && buoys.instanceMatrix) {
    const m = buoys.instanceMatrix.array;
    for (let i = 0; i < buoys.count; i++) if (buoy < 0 || m[i * 16 + 14] > m[buoy * 16 + 14]) buoy = i;
  }
  if (!v.start({ lands })) return { error: `start({ lands: ${lands} }) was refused (held "${v.held}", phase ${v.phase})` };
  const out = { frames: 0, crestGap: 0, liftGap: 0, liftSeen: 0, buoy: buoy >= 0, buoyOff: 0, buoyLift: 0, lensFrames: 0, lensLeast: Infinity, lensAt: null, phases: [] };
  const end = performance.now() + timeoutMs;
  const camera = ctx.camera.position;
  while (v.phase !== 'calm' && performance.now() < end) {
    const phase = v.phase;
    if (!out.phases.includes(phase)) out.phases.push(phase);
    if (phase === 'rolling' || phase === 'breaking') {
      out.frames++;
      const crest = v.crest;
      out.crestGap = Math.max(out.crestGap, Math.abs(v.look.drawnCrest - crest));
      // Five points on and about the crest, where it is over the sea the rover can be in.
      for (const [east, ahead] of [[0, 0], [20, 3], [-35, -6], [50, 6], [0, -15]]) {
        const x = cx + east;
        const z = cz + crest - ahead;
        const felt = ctx.water.liftAt(x, z);
        if (!ctx.water.bodyAt(x, z)) continue;
        out.liftGap = Math.max(out.liftGap, Math.abs(v.heightAt(x, z) - felt));
        out.liftSeen = Math.max(out.liftSeen, felt);
      }
      // The lens over the water it stands above.
      if (ctx.water.bodyAt(camera.x, camera.z)) {
        out.lensFrames++;
        const over = camera.y - (level + ctx.water.liftAt(camera.x, camera.z));
        if (over < out.lensLeast) {
          out.lensLeast = over;
          out.lensAt = { phase, crest, camera: [camera.x, camera.y, camera.z] };
        }
      }
    }
    if (buoy >= 0) {
      const m = buoys.instanceMatrix.array;
      const lift = v.heightAt(m[buoy * 16 + 12], m[buoy * 16 + 14]);
      out.buoyLift = Math.max(out.buoyLift, lift);
      if (lift > 0.3) out.buoyOff = Math.max(out.buoyOff, Math.abs(m[buoy * 16 + 13] - (level + lift)));
    }
    await kit.frame();
  }
  out.ended = v.phase === 'calm';
  if (!out.ended) v.settle();
  if (out.lensLeast === Infinity) out.lensLeast = null;
  return out;
}

/** Checks 3 and 9: a rover left on the beach, hands off, and a wave close in. Also how tall the wall stands over the chairs and at 112 m. */
async function caught({ lands, centre, timeoutMs }) {
  const kit = window.__waveKit;
  const v = kit.wave();
  const [cx, cz] = centre;
  kit.tap();
  await kit.place(v.marks.beach, 1500);
  const said = kit.notices.length;
  if (!v.start({ lands })) return { error: `start({ lands: ${lands} }) was refused (held "${v.held}", phase ${v.phase})` };
  const out = { chairs: 0, at112: 0, wet: 0, push: 0 };
  const end = performance.now() + timeoutMs;
  while (v.phase !== 'calm' && performance.now() < end) {
    out.chairs = Math.max(out.chairs, v.heightAt(cx, cz + 127));
    out.at112 = Math.max(out.at112, v.heightAt(cx, cz + 112));
    out.wet = Math.max(out.wet, v.rover.wet);
    out.push = Math.max(out.push, v.rover.push);
    await kit.frame();
  }
  out.ended = v.phase === 'calm';
  if (!out.ended) v.settle();
  // What the wave made of it, read before anything moves the rover again; then where it came to rest.
  Object.assign(out, { caught: v.rover.caught, rose: v.rover.rose, carried: v.rover.carried, fastest: v.rover.fastest, result: v.result });
  await kit.until(() => {
    const rover = kit.rover(cz);
    return rover.speed < 0.4 && rover.grounded;
  }, 6000);
  out.rest = kit.rover(cz);
  out.notices = kit.notices.slice(said);
  return out;
}

/** Check 4: the same spot and the same wave, at full throttle up the beach, until the rover is `stopAt` metres out. */
async function outrun({ lands, stopAt, centre, timeoutMs }) {
  const kit = window.__waveKit;
  const game = window.__zemanister;
  const v = kit.wave();
  const cz = centre[1];
  kit.tap();
  await kit.place(v.marks.beach, 1500);
  const said = kit.notices.length;
  if (!v.start({ lands })) return { error: `start({ lands: ${lands} }) was refused (held "${v.held}", phase ${v.phase})` };
  game.drive({ throttle: 1 });
  const out = { wet: 0, everCaught: false, landfall: null, stoppedAt: null };
  const end = performance.now() + timeoutMs;
  while (v.phase !== 'calm' && performance.now() < end) {
    out.wet = Math.max(out.wet, v.rover.wet);
    out.everCaught = out.everCaught || v.rover.caught;
    // Well out of its reach is far enough: the rocket's ramp is not much further up the walk.
    if (out.stoppedAt === null && kit.rover(cz).along < stopAt) {
      out.stoppedAt = v.t;
      game.drive({ throttle: 0, brake: true });
    }
    if (out.landfall === null && v.phase === 'wash') out.landfall = kit.rover(cz).along;
    await kit.frame();
  }
  out.ended = v.phase === 'calm';
  if (!out.ended) v.settle();
  await kit.sleep(1500);
  game.drive(null);
  out.result = v.result;
  out.notices = kit.notices.slice(said);
  return out;
}

/**
 * Checks 5 and 9: from the line-up. `heading`: the nose (the mark's own points at the shore).
 * `throttle`: paddle. `gap`: paddle only once the crest is this close behind (as a surfer
 * does; null: from the start).
 */
async function ride({ lands, heading, throttle, gap, centre, timeoutMs }) {
  const kit = window.__waveKit;
  const game = window.__zemanister;
  const ctx = game.ctx;
  const v = kit.wave();
  const cz = centre[1];
  kit.tap();
  await kit.place(v.marks.lineup, 2000, heading ?? v.marks.lineup[2]);
  const said = kit.notices.length;
  if (!v.start({ lands })) return { error: `start({ lands: ${lands} }) was refused (held "${v.held}", phase ${v.phase})` };
  let paddling = false;
  const paddle = () => {
    if (paddling || !throttle) return;
    if (gap !== null && v.crest - kit.rover(cz).along > gap) return;
    paddling = true;
    game.drive({ throttle: 1 });
  };
  const out = { riding: 0, fast: 0, sayRiding: false, startedAt: null, landedAt: null };
  /** The paddler has let go and holds the brake: the ride is over. */
  let landed = false;
  let last = performance.now();
  const end = last + timeoutMs;
  while (v.phase !== 'calm' && performance.now() < end) {
    paddle();
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (v.rover.riding) {
      if (out.startedAt === null) out.startedAt = kit.rover(cz).along;
      out.riding += dt;
      // Shoreward is north: -Z.
      if (v.speed > 0 && -ctx.rover.velocity.z >= 0.8 * v.speed) out.fast += dt;
      if (kit.readout && kit.readout.say === 'Riding the wave.') out.sayRiding = true;
    }
    // Whoever rides a wave in lets go where it puts them down: on their wheels on dry sand,
    // out of the water and not riding any more (or, still afloat, when it has landed). Held
    // down to the wave's end, the throttle drove the rover on up the walk and over the port's
    // apron, 30 m beyond the beach: that was the driver's doing, not the wave's.
    if (paddling && !landed) {
      const rover = kit.rover(cz);
      const ashore = out.startedAt !== null && !v.rover.riding && v.rover.wet === 0 && rover.grounded && !rover.swimming;
      if (ashore || v.phase === 'wash') {
        landed = true;
        out.landedAt = rover.along;
        game.drive({ throttle: 0, brake: true });
      }
    }
    await kit.frame();
  }
  out.ended = v.phase === 'calm';
  if (!out.ended) v.settle();
  // (A rover that was braked stays braked until it has been read where it stands.)
  if (!landed) game.drive(null);
  out.result = v.result;
  out.rideDebug = v.rover.ride;
  await kit.until(() => kit.rover(cz).speed < 0.4, 5000);
  out.rest = kit.rover(cz);
  out.surface = ctx.terrain.surfaceAt(ctx.rover.position.x, ctx.rover.position.z);
  game.drive(null);
  out.record = game.state().records['earth.wave'] ?? null;
  out.notices = kit.notices.slice(said);
  return out;
}

/** Check 6: a run, a wave that gives way to one, and a card in focus. */
async function leftAlone({ run, hornId }) {
  const kit = window.__waveKit;
  const game = window.__zemanister;
  const ctx = game.ctx;
  const v = kit.wave();
  kit.tap();
  await kit.place(v.marks.dry, 800);
  // The plan's run; if its place will not have a run it did not start, one of this script's own.
  let used = run;
  const begin = async () => {
    ctx.activities.start(used, { countdown: 0 });
    for (let i = 0; i < 4; i++) await kit.frame();
    return ctx.activities.current !== null && ctx.activities.current.def.id === used;
  };
  if (!(await begin())) {
    used = 'check.wave';
    ctx.activities.register({ id: used, zone: ctx.worlds.current.home, title: 'Wave check', kind: 'time', roaming: true });
    if (!(await begin())) return { error: 'no run could be kept going on Earth' };
  }
  const out = { run: used };

  // With a run on: no wave, and the wait stands.
  const refused = v.start() === false;
  const next0 = v.next;
  await kit.sleep(2000);
  out.withRun = { refused, held: v.held, moved: next0 - v.next, phase: v.phase, still: ctx.activities.current !== null };
  ctx.activities.cancel('wave check');
  await kit.sleep(300);

  // A wave 25 s out, and then a run.
  if (!v.start({ lands: 25 })) return { ...out, error: `start({ lands: 25 }) was refused (held "${v.held}")` };
  const risen = await kit.until(() => v.height > 1, 6000);
  const landsAt = v.lands;
  ctx.activities.start(used, { countdown: 0 });
  const from = performance.now();
  const gone = await kit.until(() => v.phase === 'calm', 6000);
  out.subside = { risen: Boolean(risen), lands: landsAt, ms: gone ? performance.now() - from : null, result: v.result };
  ctx.activities.cancel('wave check');
  if (!gone) v.settle();
  await kit.sleep(300);

  // A card in focus: any pad on Earth but the horn's.
  const here = ctx.rover.position;
  const cards = ctx.interactions.all
    .filter((item) => item.id !== hornId && !item.yields && ctx.worlds.at(item.position.x, item.position.z).id === 'earth')
    .sort((a, b) => Math.hypot(a.position.x - here.x, a.position.z - here.z) - Math.hypot(b.position.x - here.x, b.position.z - here.z));
  out.card = { tried: [], id: null };
  for (const item of cards.slice(0, 6)) {
    out.card.tried.push(item.id);
    await game.teleport({ x: item.position.x, z: item.position.z, heading: 0 });
    const focused = await kit.until(() => ctx.interactions.focused && ctx.interactions.focused.id === item.id, 2500);
    if (!focused) continue;
    out.card.id = item.id;
    await kit.sleep(400);
    const before = v.next;
    await kit.sleep(2000);
    out.card.held = v.held;
    out.card.moved = before - v.next;
    break;
  }
  // The horn's own card does not hold it.
  await kit.place(v.marks.horn, 300);
  const onHorn = await kit.until(() => ctx.interactions.focused && ctx.interactions.focused.id === hornId, 3000);
  await kit.sleep(400);
  const before = v.next;
  await kit.sleep(2000);
  out.horn = { focused: Boolean(onHorn), held: v.held, moved: before - v.next, phase: v.phase };
  if (v.phase !== 'calm') v.settle();
  return out;
}

/** Check 7: away to the Moon while it rolls, back, and then a launch. The page is in a flight when this returns. */
async function leaving({ centre }) {
  const kit = window.__waveKit;
  const game = window.__zemanister;
  const ctx = game.ctx;
  const v = kit.wave();
  const [cx, cz] = centre;
  const earth = ctx.worlds.current;
  const moon = ctx.worlds.at(0, 0);
  const rolling = async () => {
    await kit.place(v.marks.dry, 800);
    // 12 s out the crest starts 227 m from the centre, inside the sea's 240 m: further out there
    // is no body of water for `liftAt` to answer for, and the lift read at the crest below is 0.
    if (!v.start({ lands: 12 })) return false;
    return Boolean(await kit.until(() => v.phase === 'rolling' && v.height > 1, 8000));
  };
  const read = () => ({ phase: v.phase, lift: ctx.water.liftAt(cx, cz + 150), visible: v.look.visible, result: v.result ? v.result.kind : null, why: v.lastSettle, world: ctx.worlds.current.id });
  const out = { moon: null, flight: null };
  if (!(await rolling())) return { error: `no wave could be set rolling (held "${v.held}", phase ${v.phase})` };
  const lifted = ctx.water.liftAt(cx, cz + v.crest);
  await game.teleport(moon.home);
  out.moon = { ...read(), lifted };
  await kit.sleep(500);
  await game.teleport(earth.home);
  await kit.sleep(1500);
  out.back = { world: ctx.worlds.current.id, phase: v.phase, next: v.next, sand: v.sand };

  const flight = ctx.flight;
  if (!flight || !flight.built) return { ...out, flight: { skipped: 'the rocket is not built (rocket=3 did not take)' } };
  const to = ['moon', 'mars', 'venus'].find((id) => flight.canFly(id));
  if (!to) return { ...out, flight: { skipped: `the rocket can fly nowhere from ${flight.at}` } };
  if (!(await rolling())) return { ...out, flight: { skipped: 'no second wave could be set rolling' } };
  flight.launch(to);
  const from = performance.now();
  const settled = await kit.until(() => v.phase === 'calm', 3000);
  out.flight = { ...read(), to, busy: flight.busy, ms: settled ? performance.now() - from : null };
  return out;
}

/** Check 8: a wave by the horn's own timeline, watched from up the walk: the bathers and the furniture. */
async function shelter({ centre, timeoutMs }) {
  const kit = window.__waveKit;
  const game = window.__zemanister;
  const ctx = game.ctx;
  const v = kit.wave();
  const beach = kit.beach();
  const cz = centre[1];
  if (!beach) return { error: "the beach has no debug object ('earth:beach')" };
  kit.tap();
  await kit.place(v.marks.dry, 1200);
  // The beach in order, as the first wave of a visit finds it. The waves of the checks before
  // this one have sent the chairs and parasols over, and a prop that lies broken is only put
  // back out of the visitor's sight (45 m from the rover and off the screen: `mayReturn` in
  // src/core/breakables.ts), which this page's rover has hardly been: a wave has nothing to
  // send over that already lies. What a change of world does at once is done here by hand.
  const lying = beach.furniture.filter((item) => item.broken).length;
  ctx.breakables.restoreAll();
  await kit.sleep(400);
  const standing = beach.furniture.filter((item) => !item.broken).length;
  const total = ctx.breakables.total;
  const breaks = kit.breaks;
  const said = kit.notices.length;
  const members = beach.census().length;
  // What the readout says is what it is fed from here on: as an earlier check left it (taken down: no cells, no line) it says nothing of this wave.
  kit.readout = null;
  if (!v.start()) return { error: `start() was refused (held "${v.held}", phase ${v.phase})` };
  const out = { members, lying, standing, early: 0, rollingAt: null, breakingAt: null, washAt: null, at14: null, lands0: v.lands, say: null };
  let t = 0;
  const end = performance.now() + timeoutMs;
  while (v.phase !== 'calm' && performance.now() < end) {
    t = v.t;
    if (t < 7.5) out.early = Math.max(out.early, v.height);
    if (out.say === null && kit.readout && kit.readout.id === 'earth:wave' && kit.readout.cells.length > 0) out.say = kit.readout.say;
    if (out.rollingAt === null && v.phase === 'rolling') out.rollingAt = t;
    if (out.breakingAt === null && v.phase === 'breaking') out.breakingAt = t;
    if (out.washAt === null && v.phase === 'wash') out.washAt = t;
    if (out.at14 === null && t >= 14) {
      const census = beach.census();
      out.at14 = { sheltered: beach.sheltered, furthest: Math.max(...census.map((member) => member.z - cz), -Infinity), states: census.map((member) => member.state) };
    }
    await kit.frame();
  }
  out.ended = v.phase === 'calm';
  if (!out.ended) v.settle();
  out.lastT = t;
  out.flattened = v.flattened;
  out.broken = beach.furniture.filter((item) => item.broken).length;
  out.furniture = beach.furniture.length;
  out.total = [total, ctx.breakables.total];
  out.propBreaks = kit.breaks - breaks;
  out.notices = kit.notices.slice(said);
  out.result = v.result;
  out.swept = v.swept;
  await kit.sleep(3000);
  out.released = !beach.sheltered;
  out.failures = game.failures.length;
  return out;
}

/** Check 9, first part: the sea a visitor with reduced motion gets. */
async function calmSea() {
  const kit = window.__waveKit;
  const v = kit.wave();
  await kit.place(v.marks.dry, 800);
  if (!v.start({ lands: 20 })) return { error: `start({ lands: 20 }) was refused (held "${v.held}", phase ${v.phase})` };
  // Whole (it takes a second and a half to stand up) and still out at sea.
  await kit.until(() => v.phase === 'rolling' && v.t > 2.5, 8000);
  const out = { height: v.height, speed: v.speed, crest: v.crest, phase: v.phase };
  v.settle();
  await kit.sleep(300);
  return out;
}

/** Check 10: what a breaking wave costs over a calm sea, from a view out to sea, one fixed step at a time. */
async function cost({ centre, steps }) {
  const kit = window.__waveKit;
  const game = window.__zemanister;
  const ctx = game.ctx;
  const v = kit.wave();
  const [cx, cz] = centre;
  await kit.place(v.marks.dry, 1000);
  // From just off the waterline, looking out: the beach and what stands on it are behind the lens.
  game.look({ x: cx, y: 9, z: cz + 137 }, { x: cx, y: 2, z: cz + 210 });
  await kit.sleep(2000);
  const spray = ['water-droplets', 'water-ripples'].map((name) => ctx.scene.getObjectByName(name)).filter(Boolean);
  const sprayNow = () => {
    let calls = 0;
    let triangles = 0;
    for (const mesh of spray) {
      if (!mesh.visible) continue;
      calls++;
      const geometry = mesh.geometry;
      const count = geometry.index ? geometry.index.count : geometry.attributes.position.count;
      triangles += (count / 3) * (Number.isFinite(geometry.instanceCount) ? geometry.instanceCount : 1);
    }
    return { calls, triangles };
  };
  // The chairs and parasols that lie loose: each is a prop of its own while it does (a holder
  // named '…-falling' under its world: `livePieces` in src/world/breakage.ts), with its meshes.
  const fallenNow = () => {
    const fallen = { props: 0, meshes: 0, triangles: 0 };
    ctx.worlds.root('earth').traverse((node) => {
      if (!node.name.endsWith('-falling')) return;
      fallen.props++;
      node.traverse((part) => {
        if (!part.isMesh || !part.visible) return;
        fallen.meshes++;
        const geometry = part.geometry;
        fallen.triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
      });
    });
    return fallen;
  };
  const beach = kit.beach();
  ctx.events.emit('pause', { paused: true });
  if (!ctx.state.paused) return { error: 'the game would not pause' };
  const out = { calm: [], breaking: [], after: [], phases: [], drawn: { calm: null, breaking: null, after: null }, shadows: ctx.quality.settings.shadows === true, fallenBefore: fallenNow(), fallen: null, flattened: 0, broken: null };
  /** One frame of `steps` steps. `named`: what it drew, by name, as well (a tally a draw call: the first frames, which are never the quickest, are the ones named). */
  const stepped = async (named = false) => {
    kit.perf.max = 0;
    const drawn = named ? await kit.drawn(() => game.step(steps)) : null;
    if (!named) await game.step(steps);
    const stats = game.renderStats();
    return { ms: kit.perf.max / steps, calls: stats.calls, triangles: stats.triangles, spray: sprayNow(), drawn };
  };
  /** Five frames of a calm sea into `list`; what the first of them drew is kept under `as`. */
  const calmInto = async (list, as) => {
    for (let i = 0; i < 5; i++) {
      const { drawn, ...one } = await stepped(i === 0);
      list.push(one);
      if (drawn) out.drawn[as] = drawn;
    }
  };
  try {
    await calmInto(out.calm, 'calm');
    // A wave that is breaking from its first step: its crest starts inside the shoal, some 270 steps from its stop.
    if (!v.start({ lands: 4.6, force: true })) return { error: 'start({ lands: 4.6, force: true }) was refused' };
    for (let i = 0; i < 6; i++) {
      // Named: the third frame, with the bore over the chairs (it reaches them in the second).
      const { drawn, ...one } = await stepped(i === 2);
      out.phases.push(v.phase);
      if (v.phase === 'breaking') out.breaking.push({ ...one, visible: v.look.visible, strip: v.look.triangles });
      if (drawn) out.drawn.breaking = drawn;
    }
    // The sea calm again, with what the wave sent over still lying where it left it (nothing
    // is put back while the rover is this near: src/core/breakables.ts): the wave's own cost
    // is what it draws over THIS, and what lies there is counted apart.
    out.flattened = v.flattened;
    v.settle();
    await calmInto(out.after, 'after');
    out.fallen = fallenNow();
    out.broken = beach ? beach.furniture.filter((item) => item.broken).length : null;
  } finally {
    ctx.events.emit('pause', { paused: false });
    v.settle();
    game.look();
  }
  return out;
}

/** Check 11, before the press: on the horn's pad, what is offered and what the readout says. */
async function hornReady({ hornId }) {
  const kit = window.__waveKit;
  const ctx = window.__zemanister.ctx;
  const v = kit.wave();
  kit.tap();
  if (v.phase !== 'calm') v.settle();
  await kit.place(v.marks.horn, 600);
  const focused = await kit.until(() => ctx.interactions.focused && ctx.interactions.focused.id === hornId, 4000);
  const out = { focused: Boolean(focused), prompt: focused ? ctx.interactions.focused.prompt : null, card: focused && ctx.interactions.focused.card ? ctx.interactions.focused.card.title : null };
  await kit.until(() => kit.readout && kit.readout.id === 'earth:wave' && kit.readout.cells.length > 0, 2000);
  out.first = kit.readout;
  const next = v.next;
  await kit.sleep(3000);
  out.second = kit.readout;
  out.moved = next - v.next;
  out.waves = v.waves;
  out.phase = v.phase;
  return out;
}

/** Check 11, after the press: a wave at once, and nothing risen before the eighth second. */
async function hornAfter({ waves }) {
  const kit = window.__waveKit;
  const v = kit.wave();
  const called = await kit.until(() => v.waves > waves && v.phase === 'warning', 1500);
  const out = { called: Boolean(called), phase: v.phase, t: v.t, early: 0, at: null };
  if (!called) return out;
  const end = performance.now() + 12000;
  while (v.phase !== 'calm' && v.t < 8.8 && performance.now() < end) {
    if (v.t < 7.8) out.early = Math.max(out.early, v.height);
    await kit.frame();
  }
  out.at = { t: v.t, phase: v.phase, height: v.height };
  return out;
}

/** Check 11, the rest: the horn again while it rolls, and during a run. */
async function hornRefusals({ run }) {
  const kit = window.__waveKit;
  const ctx = window.__zemanister.ctx;
  const v = kit.wave();
  kit.tap();
  const out = {};
  let said = kit.notices.length;
  const waves = v.waves;
  out.already = { answer: v.horn(), waves: v.waves - waves, notices: kit.notices.slice(said) };
  v.settle();
  await kit.sleep(300);
  let used = run;
  ctx.activities.start(used, { countdown: 0 });
  for (let i = 0; i < 4; i++) await kit.frame();
  if (!ctx.activities.current || ctx.activities.current.def.id !== used) {
    used = 'check.wave';
    ctx.activities.register({ id: used, zone: ctx.worlds.current.home, title: 'Wave check', kind: 'time', roaming: true });
    ctx.activities.start(used, { countdown: 0 });
    for (let i = 0; i < 4; i++) await kit.frame();
  }
  said = kit.notices.length;
  out.run = { used, on: ctx.activities.current !== null, answer: v.horn(), phase: v.phase, notices: kit.notices.slice(said) };
  ctx.activities.cancel('wave check');
  return out;
}

/** Keys this page has left in storage under the old name. */
function oldKeys() {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith('outpost.'));
  } catch {
    return [];
  }
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('wave.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`wave.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('wave.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5181 npm run dev:test) and give that');
  process.exit(2);
}
const tier = arg('quality', 'high');
if (!TIERS.includes(tier)) {
  console.error(`wave.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const only = arg('only', ALL.join(','))
  .split(',')
  .map((value) => Number(value.trim()));
if (only.length === 0 || only.some((n) => !ALL.includes(n))) {
  console.error('wave.mjs: --only takes check numbers, 1 to 11, e.g. 3,5');
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('wave.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));
const wants = (n) => only.includes(n);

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

const num = (value, digits = 2) => (value === null || value === undefined || !Number.isFinite(value) ? 'n/a' : value.toFixed(digits));
/** Where two tallies of a frame (`kit.drawn`: draw calls by object name) differ: "name a/b", the first dozen names. '' when they agree. */
const drawnApart = (a, b) => {
  const names = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((name) => (a[name] ?? 0) !== (b[name] ?? 0)).sort();
  return names.slice(0, 12).map((name) => `${name} ${a[name] ?? 0}/${b[name] ?? 0}`).join(', ') + (names.length > 12 ? `, and ${names.length - 12} more` : '');
};
/** Every expectation, in the order judged. */
const verdicts = [];
const measured = {};
const messages = [];
const leftovers = [];
let exitCode = 0;

function expect(check, name, ok, text) {
  verdicts.push({ check, name, ok: Boolean(ok), text });
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${String(check).padStart(2)}  ${name.padEnd(30)} ${text}`);
  if (!ok) exitCode = Math.max(exitCode, 1);
}

/** A check that could not be made: it counts as failed, and says why. */
function unmade(check, name, why) {
  expect(check, name, false, `not checked: ${why}`);
}

console.log('[wave] Headless Chrome has no real GPU: what is judged is where things are, what is drawn and the JavaScript time, not GPU time.');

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

/** One page at a time: a context of its own (fresh storage), the game on Earth, and the kit. `extra`: more query parameters. */
async function open(label, extra = {}, { mobile = false, quality = tier, wave = true } = {}) {
  const url = new URL(baseUrl);
  url.searchParams.delete('wave');
  url.searchParams.set('autostart', '1');
  url.searchParams.set('mute', '1');
  url.searchParams.set('q', quality);
  url.searchParams.set('zone', 'shore');
  url.searchParams.set('rocket', '3');
  for (const [key, value] of Object.entries(extra)) url.searchParams.set(key, value);
  const context = await browser.newContext(
    mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 },
  );
  await context.addInitScript(installWaveKit);
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[${label}] [console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[${label}] [pageerror] ${error.stack || error.message}`));
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  const info = await within(page.evaluate(waitForEarth, { timeout, wave }), timeout + 10000, `${label}: Earth`);
  if (info.error) throw new Error(`${label}: ${info.error}`);
  if (wave && info.missing) throw new Error(`${label}: the wave says its sea is missing (debug.missing)`);
  console.log(`[wave] ${label}: on Earth (${info.tier}${info.reduced ? ', reduced motion' : ''}${mobile ? ', phone' : ''})`);
  return { context, page, info, label };
}

/** Close a page, noting what it left in storage under the old name. */
async function close(session) {
  const keys = await session.page.evaluate(oldKeys).catch(() => []);
  for (const key of keys) leftovers.push(`${session.label}: ${key}`);
  await session.context.close();
}

const run = (session, fn, args, ms, what) => within(session.page.evaluate(fn, args), ms, `${session.label}: ${what}`);

try {
  /* ---- A calm wave draws nothing: check 1's view, on two pages opened for nothing else. */
  if (wants(1)) {
    console.log('\n[wave] 1  free when calm: the view from the spawn, with the wave and without');
    // Like for like: each page is fresh, is looked at once the island has finished building
    // behind the picture, and has sent the companion home (left alone for 20 s it flies off to
    // show the visitor something, into this view or out of it). The first time this was run the
    // view with the wave was read on the main page AFTER its ninety stepped seconds and the
    // one without straight after arriving: the island that had had its ninety seconds was
    // drawn with 3 calls and 2,060 triangles LESS, which is not the doing of a hidden mesh.
    const views = {};
    for (const [as, label, extra, wave] of [
      ['with', 'the view with the wave', {}, true],
      ['without', 'the view without the wave', { skip: 'earth:wave' }, false],
    ]) {
      const session = await open(label, { ...extra, companion: '0' }, { wave });
      try {
        const [x, z] = session.info.spawn;
        views[as] = await run(session, viewStats, { eye: { x, y: 4, z }, target: { x, y: 1, z: z + 60 }, frames: 120, built: 40000 }, 120000, 'the view from the spawn');
      } finally {
        await close(session);
      }
    }
    measured.calmView = views;
    const { with: here, without: there } = views;
    const same = here.calls === there.calls && here.triangles === there.triangles;
    const built = (view) => (view.whole ? `all built after ${num(view.waited / 1000, 1)} s` : `still building after ${num(view.waited / 1000, 0)} s`);
    expect(
      1,
      'a calm wave draws nothing',
      same && !here.drawn['earth-wave'],
      `${here.calls} calls / ${here.triangles} triangles with it (${built(here)}), ${there.calls} / ${there.triangles} with ?skip=earth:wave (${built(there)}); 'earth-wave' drawn ${here.drawn['earth-wave'] ?? 0} times${same ? '' : `; draw calls with it / without, by object, where the two differ: ${drawnApart(here.drawn, there.drawn) || 'nothing by name'}`}`,
    );
  }

  /* ---- The main page: checks 1 to 8, and the horn by keyboard. */
  if ([1, 2, 3, 4, 5, 6, 7, 8, 11].some(wants)) {
    const main = await open('main');
    const { centre, level } = main.info;
    if (!main.info.activity) console.log('[wave] main: the activity "earth.wave" is not in the world\'s data: the record of check 5 cannot be kept');

    if (wants(1)) {
      console.log('\n[wave] 1  free when calm, and never on arrival');
      // The arrival first: nothing has touched the rover yet.
      const stay = await run(main, arrival, { seconds: 90, probe: [centre[0], centre[1] + 150] }, 240000, 'ninety seconds at the spawn');
      measured.arrival = stay;
      if (stay.error) unmade(1, 'never on arrival', stay.error);
      else {
        expect(1, 'not lifted when calm', stay.before.lift === 0, `ctx.water.liftAt 150 m south is ${stay.before.lift}`);
        expect(1, 'calm for 90 s at the spawn', stay.phases.length === 1 && stay.phases[0] === 'calm' && stay.after.waves === stay.before.waves, `phases ${stay.phases.join(', ')}; waves begun ${stay.after.waves - stay.before.waves}`);
        const ran = stay.before.next - stay.after.next;
        expect(
          1,
          'the wait ran down',
          Math.abs(ran - 90) <= 1.5 && stay.after.next >= 60 - 12 && stay.after.next <= 150,
          `next ${num(stay.before.next, 1)} -> ${num(stay.after.next, 1)} s (${num(ran, 1)} of 90 s counted; 60 … 150 expected, less what ran before the first reading)${ran < 88 ? `; held: ${stay.helds.filter(Boolean).join(', ') || 'nothing named'}${stay.focused ? `, in focus: ${stay.focused}` : ''}` : ''}`,
        );
      }

      const sand = await run(main, toTheSand, { centreZ: centre[1] }, 240000, 'the drive to the sand');
      measured.sand = sand;
      expect(1, 'the sand cuts the wait', sand.reached && sand.sand && sand.within !== null, `reached ${sand.reached}; sand ${sand.sand}; next ${num(sand.nextBefore, 1)} -> ${num(sand.next, 1)} s ${sand.within === null ? 'not within a second' : `in ${num(sand.within, 0)} ms`}`);
      expect(1, 'a wave within 60 s', sand.started && sand.waited <= 60, sand.started ? `the horn after ${sand.waited} s of free time` : `none in ${sand.waited} s (held: ${sand.helds.filter(Boolean).join(', ') || 'nothing named'})`);
    }

    if (wants(2)) {
      console.log('\n[wave] 2  the picture and the physics agree');
      const same = await run(main, agreement, { lands: 22, centre, level, timeoutMs: 60000 }, 120000, 'a wave from the line-up');
      measured.agreement = same;
      if (same.error) unmade(2, 'picture = physics', same.error);
      else {
        expect(2, 'heightAt is liftAt', same.liftGap === 0 && same.liftSeen > 1, `largest difference ${same.liftGap} m over ${same.frames} frames; tallest lift read ${num(same.liftSeen)} m`);
        expect(2, 'the drawn crest', same.frames > 30 && same.crestGap <= 0.25, `at most ${num(same.crestGap, 3)} m from the physics' crest (0.25 allowed)`);
        expect(2, 'the southern buoy', same.buoy && same.buoyLift > 1 && same.buoyOff <= 0.25, same.buoy ? `rode up to ${num(same.buoyLift)} m of lift, at most ${num(same.buoyOff, 3)} m off level + heightAt` : 'no buoys were found (earth-buoys)');
        expect(
          2,
          'the lens over the water',
          same.lensFrames > 30 && same.lensLeast !== null && same.lensLeast >= 0.1,
          same.lensLeast === null ? 'the camera was never over the sea' : `least ${num(same.lensLeast, 3)} m over the lifted water in ${same.lensFrames} frames${same.lensLeast < 0.1 ? ` (${same.lensAt.phase}, crest ${num(same.lensAt.crest, 1)} m out): is the camera's ground wired (src/core/camera.ts)?` : ''}`,
        );
        expect(2, 'it ran to its end', same.ended && same.phases.includes('breaking') && same.phases.includes('wash'), `phases ${same.phases.join(', ')}`);
      }
    }

    if (wants(3)) {
      console.log('\n[wave] 3  caught');
      const got = await run(main, caught, { lands: 6, centre, timeoutMs: 40000 }, 90000, 'a rover left on the beach');
      measured.caught = got;
      if (got.error) unmade(3, 'caught', got.error);
      else {
        expect(3, 'the wall over the chairs', got.chairs >= 5.5, `${num(got.chairs)} m at 127 m as the crest passed (5.5 or more)`);
        expect(3, 'spent at 112 m', got.at112 <= 1, `${num(got.at112)} m at 112 m (1 or less)`);
        expect(3, 'the rover is caught', got.caught === true && got.result && got.result.kind === 'caught', `caught ${got.caught}; ended "${got.result ? got.result.kind : 'nothing'}"; said ${JSON.stringify(got.notices)}`);
        expect(3, 'lifted', got.rose >= 2.5, `${num(got.rose)} m (2.5 or more); the push reached ${num(got.push, 1)} m/s²${got.rose < 2.5 ? ': does the rover float on the lifted water (src/vehicle/rover.ts, surfaceLevel)?' : ''}`);
        expect(3, 'carried', got.carried >= 13, `${num(got.carried)} m up the beach (13 or more)`);
        expect(3, 'at the bore\'s pace', got.fastest >= 5, `${num(got.fastest)} m/s shoreward at its fastest (5 or more)`);
        expect(3, 'set down on its wheels', got.rest.grounded && got.rest.up > 0.8 && got.rest.along >= 108 && got.rest.along <= 120, `${num(got.rest.along, 1)} m out (108 … 120), grounded ${got.rest.grounded}, upright ${num(got.rest.up)}`);
      }
    }

    if (wants(4)) {
      console.log('\n[wave] 4  outrun');
      const ran = await run(main, outrun, { lands: 6, stopAt: 103, centre, timeoutMs: 40000 }, 90000, 'a rover driven up the beach');
      measured.outrun = ran;
      if (ran.error) unmade(4, 'outrun', ran.error);
      else {
        expect(4, 'inside 109 m at landfall', ran.landfall !== null && ran.landfall < WAVE.runup, ran.landfall === null ? 'the wave never landed' : `${num(ran.landfall, 1)} m out`);
        expect(4, 'never wet', !ran.everCaught && ran.wet === 0, `caught ${ran.everCaught}, wet ${num(ran.wet)}`);
        expect(4, 'told so', ran.result && ran.result.kind === 'outran' && ran.notices.includes('Outran the wave.'), `ended "${ran.result ? ran.result.kind : 'nothing'}"; said ${JSON.stringify(ran.notices)}`);
      }
    }

    if (wants(5)) {
      console.log('\n[wave] 5  the ride');
      const rode = await run(main, ride, { lands: 9, heading: null, throttle: true, gap: null, centre, timeoutMs: 40000 }, 90000, 'a ride from the line-up');
      measured.ride = rode;
      if (rode.error) unmade(5, 'the ride', rode.error);
      else {
        const metres = rode.result && rode.result.kind === 'rode' ? rode.result.metres : 0;
        expect(5, 'riding at the wave\'s pace', rode.fast >= 3, `${num(rode.fast, 1)} s at 0.8 of the crest's speed or more (3 or more), ${num(rode.riding, 1)} s riding in all, from ${num(rode.startedAt, 0)} m out`);
        expect(5, 'a ride of 35 m', metres >= 35, `ended "${rode.result ? rode.result.kind : 'nothing'}" with ${metres} m; said ${JSON.stringify(rode.notices)}`);
        // Ashore at the head of the beach: on the sand, or on the walk that ends in it (the middle line is the walk's).
        expect(5, 'it ends on the sand', !rode.rest.swimming && rode.rest.grounded && rode.rest.along >= 106 && rode.rest.along <= 134 && (rode.surface === 'sand' || rode.surface === 'road'), `on "${rode.surface}", ${num(rode.rest.along, 1)} m out, afloat ${rode.rest.swimming}, on its wheels ${rode.rest.grounded}; the throttle let go ${rode.landedAt === null ? 'never' : `${num(rode.landedAt, 1)} m out`}`);
        expect(5, 'the record is that ride', metres > 0 && rode.record === metres, `state().records['earth.wave'] is ${rode.record}${main.info.activity ? '' : ' (the activity is not in the world\'s data)'}`);
        expect(5, 'a screen reader hears it', rode.sayRiding, rode.sayRiding ? '"Riding the wave."' : 'the readout never said "Riding the wave."');
      }
      const side = await run(main, ride, { lands: 9, heading: Math.PI / 2, throttle: false, gap: null, centre, timeoutMs: 40000 }, 90000, 'broadside, hands off');
      measured.broadside = side;
      if (side.error) unmade(5, 'broadside', side.error);
      else expect(5, 'broadside: under 15 m', side.rideDebug < 15, `${num(side.rideDebug, 1)} m; ended "${side.result ? side.result.kind : 'nothing'}"`);
    }

    if (wants(6)) {
      console.log('\n[wave] 6  left alone');
      const alone = await run(main, leftAlone, { run: RUN, hornId: HORN_ID }, 120000, 'a run and a card');
      measured.leftAlone = alone;
      if (alone.error && !alone.withRun) unmade(6, 'left alone', alone.error);
      else {
        if (alone.run !== RUN) console.log(`  (the place of "${RUN}" would not keep a run it did not start: "${alone.run}" was used instead)`);
        expect(6, 'no wave during a run', alone.withRun.refused && alone.withRun.phase === 'calm', `start() ${alone.withRun.refused ? 'false' : 'true'}, phase ${alone.withRun.phase}, held "${alone.withRun.held}"`);
        expect(6, 'the wait stands during a run', alone.withRun.still && Math.abs(alone.withRun.moved) < 0.05, `next moved ${num(alone.withRun.moved, 2)} s in 2 s`);
        if (alone.error) unmade(6, 'a wave gives way to a run', alone.error);
        else {
          expect(6, 'a wave gives way to a run', alone.subside.risen && alone.subside.ms !== null && alone.subside.ms <= 3500 && alone.subside.result && alone.subside.result.kind === 'subsided', `${num(alone.subside.lands, 1)} s out; ${alone.subside.ms === null ? 'not calm in 6 s' : `calm after ${num(alone.subside.ms, 0)} ms`}; ended "${alone.subside.result ? alone.subside.result.kind : 'nothing'}"`);
          if (alone.card.id === null) unmade(6, 'a card holds the wait', `no card on Earth came into focus (tried ${alone.card.tried.join(', ') || 'none'})`);
          else expect(6, 'a card holds the wait', alone.card.held === 'card' && Math.abs(alone.card.moved) < 0.05, `on "${alone.card.id}": held "${alone.card.held}", next moved ${num(alone.card.moved, 2)} s in 2 s`);
          expect(6, 'the horn\'s own does not', alone.horn.focused && alone.horn.held !== 'card' && (alone.horn.moved > 1.5 || alone.horn.phase !== 'calm'), `in focus ${alone.horn.focused}, held "${alone.horn.held}", next moved ${num(alone.horn.moved, 2)} s in 2 s`);
        }
      }
    }

    if (wants(8)) {
      console.log('\n[wave] 8  the bathers and the furniture');
      const bay = await run(main, shelter, { centre, timeoutMs: 80000 }, 150000, 'a wave watched from the walk');
      measured.shelter = bay;
      if (bay.error) unmade(8, 'bathers and chairs', bay.error);
      else {
        expect(8, 'nothing rises for 8 s', bay.early === 0 && bay.rollingAt !== null && bay.rollingAt >= WAVE.lead - 0.1 && bay.rollingAt <= WAVE.lead + 0.5, `height before 7.5 s: ${num(bay.early)} m; rolling from ${num(bay.rollingAt, 1)} s`);
        expect(8, 'landfall at about 41 s', bay.washAt !== null && bay.washAt >= 37 && bay.washAt <= 45, `breaking from ${num(bay.breakingAt, 1)} s, stopped at ${num(bay.washAt, 1)} s; "Lands in" began at ${num(bay.lands0, 1)} s`);
        expect(8, 'said at the horn', typeof bay.say === 'string' && bay.say.startsWith('A big wave is coming from the south.'), JSON.stringify(bay.say));
        if (bay.members === 0) unmade(8, 'the bathers shelter', 'nobody is on the beach');
        else expect(8, 'the bathers shelter', bay.at14 !== null && bay.at14.sheltered && bay.at14.furthest <= 108, bay.at14 === null ? 'the wave was over before 14 s' : `${bay.members} of them, 14 s after the horn: sheltered ${bay.at14.sheltered}, the furthest ${num(bay.at14.furthest, 1)} m out (${bay.at14.states.join(', ')})`);
        expect(8, 'and are released', bay.released, bay.released ? 'their day goes on' : 'still sheltered 3 s after the sea was calm');
        expect(8, 'six pieces go over', bay.flattened >= 6, `${bay.flattened} of ${bay.furniture} (${bay.standing} stood when the horn sounded, ${bay.lying} having been stood up again from the waves before; ${bay.broken} lying broken after it); loose bodies shoved on the last look: ${bay.swept}`);
        expect(8, 'uncounted and unannounced', bay.total[0] === bay.total[1] && bay.propBreaks === 0 && !bay.notices.some((text) => /prop|knock/i.test(text)), `breakables.total ${bay.total[0]} -> ${bay.total[1]}; 'prop:break' ${bay.propBreaks} times; said ${JSON.stringify(bay.notices)}`);
        expect(8, 'nothing for a watcher', bay.result && bay.result.kind === 'watched' && bay.result.line === '', `ended "${bay.result ? bay.result.kind : 'nothing'}"`);
      }
    }

    if (wants(11)) {
      console.log('\n[wave] 11 the horn, by keyboard');
      const ready = await run(main, hornReady, { hornId: HORN_ID }, 60000, 'on the horn\'s pad');
      measured.horn = { ready };
      const first = ready.first && ready.first.cells[0];
      const second = ready.second && ready.second.cells[0];
      expect(11, 'the prompt', ready.focused && ready.prompt === 'Sound the horn', `in focus ${ready.focused}: "${ready.prompt}" (card "${ready.card}")`);
      expect(11, 'the readout counts down', Boolean(first) && first.label === 'Next wave' && Boolean(second) && ready.moved > 2 && ready.first.title === 'Big wave', first ? `"${ready.first.title}": ${first.label} ${first.value} -> ${second ? second.value : '?'} (${num(ready.moved, 1)} s in 3 s); note "${ready.first.note}"; say "${ready.first.say}"` : 'no readout was fed');
      if (ready.phase !== 'calm') unmade(11, 'the horn calls a wave', 'a wave began by itself while the readout was being read');
      else {
        await main.page.keyboard.press('KeyE');
        const after = await run(main, hornAfter, { waves: ready.waves }, 30000, 'after the key');
        measured.horn.keyboard = after;
        expect(11, 'the horn calls a wave', after.called, after.called ? `'warning' at once (t ${num(after.t)} s)` : `phase ${after.phase}`);
        if (after.called) expect(11, 'the wall from 8 s', after.early === 0 && after.at && after.at.phase === 'rolling', `height before 7.8 s: ${num(after.early)} m; at ${num(after.at.t, 1)} s: ${after.at.phase}`);
        const refused = await run(main, hornRefusals, { run: RUN }, 30000, 'the horn refused');
        measured.horn.refusals = refused;
        expect(11, 'again while it rolls', refused.already.answer === 'already' && refused.already.waves === 0 && refused.already.notices.includes('The wave is already on its way.'), `'${refused.already.answer}'; said ${JSON.stringify(refused.already.notices)}`);
        expect(11, 'during a run', refused.run.on && refused.run.answer === 'run' && refused.run.phase === 'calm' && refused.run.notices.includes('Not during a run.'), `'${refused.run.answer}' (run "${refused.run.used}"), phase ${refused.run.phase}; said ${JSON.stringify(refused.run.notices)}`);
      }
    }

    if (wants(7)) {
      console.log('\n[wave] 7  leaving');
      const left = await run(main, leaving, { centre }, 120000, 'to the Moon and back, and a launch');
      measured.leaving = left;
      if (left.error) unmade(7, 'leaving', left.error);
      else {
        expect(7, 'a trip to the Moon', left.moon.world === 'moon' && left.moon.phase === 'calm' && left.moon.lift === 0 && left.moon.visible === false && left.moon.lifted > 0, `on ${left.moon.world}: ${left.moon.phase}, liftAt ${left.moon.lift} (it was ${num(left.moon.lifted)} m at the crest), mesh ${left.moon.visible ? 'shown' : 'hidden'}, ended "${left.moon.result}" (${left.moon.why})`);
        expect(7, 'the wait starts over', left.back.world === 'earth' && left.back.phase === 'calm' && left.back.next >= WAVE.every[0] - 3 && left.back.sand === false, `back on ${left.back.world}: next ${num(left.back.next, 1)} s, sand ${left.back.sand}`);
        if (left.flight.skipped) unmade(7, 'a launch', left.flight.skipped);
        else expect(7, 'a launch', left.flight.busy && left.flight.phase === 'calm' && left.flight.lift === 0 && left.flight.visible === false && left.flight.ms !== null && left.flight.ms < 500, `to ${left.flight.to}: ${left.flight.phase} ${left.flight.ms === null ? 'not within 3 s' : `after ${num(left.flight.ms, 0)} ms`}, liftAt ${left.flight.lift}, mesh ${left.flight.visible ? 'shown' : 'hidden'} (${left.flight.why})`);
      }
    }
    expect(0, 'nothing failed to build', main.info.failures === 0, main.info.failures === 0 ? 'the game recorded no failure on arrival' : `${main.info.failures} in __zemanister.failures: the wave was checked on a world with a part missing`);
    await close(main);
  }

  /* ---- Reduced motion: check 9. */
  if (wants(9)) {
    console.log('\n[wave] 9  reduced motion');
    const calm = await open('reduced motion', { motion: 'reduced' });
    try {
      const { centre } = calm.info;
      if (!calm.info.reduced) unmade(9, 'reduced motion', '?motion=reduced did not take (ctx.reducedMotion is false)');
      const sea = await run(calm, calmSea, {}, 60000, 'the sea');
      measured.reduced = { sea };
      if (sea.error) unmade(9, 'the calmer wave', sea.error);
      else expect(9, 'the calmer wave', Math.abs(sea.height - WAVE.calm.height) <= 0.05 && Math.abs(sea.speed - WAVE.calm.speed) <= 0.05, `${num(sea.height)} m at ${num(sea.speed)} m/s, crest ${num(sea.crest, 0)} m out (3.5 m at 7 m/s)`);
      const got = await run(calm, caught, { lands: 6, centre, timeoutMs: 40000 }, 90000, 'a rover left on the beach');
      measured.reduced.caught = got;
      if (got.error) unmade(9, 'caught', got.error);
      else expect(9, 'caught, calmer', got.caught === true && got.rose >= 1.2 && got.carried >= 7, `caught ${got.caught}; lifted ${num(got.rose)} m (1.2 or more), carried ${num(got.carried)} m (7 or more)`);
      // A wave that is hardly faster than the rover paddles: wait for it, as a surfer does.
      const rode = await run(calm, ride, { lands: 16, heading: null, throttle: true, gap: 14, centre, timeoutMs: 50000 }, 100000, 'a ride');
      measured.reduced.ride = rode;
      if (rode.error) unmade(9, 'a ride', rode.error);
      else {
        const metres = rode.result && rode.result.kind === 'rode' ? rode.result.metres : 0;
        expect(9, 'a ride of 25 m', metres >= 25, `ended "${rode.result ? rode.result.kind : 'nothing'}" with ${metres} m (${num(rode.riding, 1)} s riding)`);
      }
    } finally {
      await close(calm);
    }
  }

  /* ---- The cost, on every tier: check 10. */
  if (wants(10)) {
    console.log('\n[wave] 10 cost');
    measured.cost = {};
    for (const quality of TIERS) {
      const priced = await open(`cost on ${quality}`, {}, { quality });
      try {
        const paid = await run(priced, cost, { centre: priced.info.centre, steps: 40 }, 120000, 'calm against breaking');
        measured.cost[quality] = paid;
        if (paid.error) {
          unmade(10, `${quality}`, paid.error);
          continue;
        }
        if (priced.info.tier !== quality) {
          unmade(10, `${quality}`, `the page came up on "${priced.info.tier}"`);
          continue;
        }
        if (paid.breaking.length === 0) {
          unmade(10, `${quality}`, `the wave was never breaking when it was looked at (${paid.phases.join(', ')})`);
          continue;
        }
        if (paid.after.length === 0 || !paid.fallen) {
          unmade(10, `${quality}`, 'the sea was not looked at again after the wave');
          continue;
        }
        // Calm: the least of its frames (something on the island blinks: the lamp on the day moon).
        // Breaking: the middle of its frames, each less the spray's two pooled meshes where they were drawn.
        // Calm again after it: the least of its frames, less the spray still in the air. It differs
        // from the calm before by the chairs and parasols the wave sent over, which lie loose as
        // props of their own (in the shadow pass when they are behind the lens, as here): counted
        // apart, and held to what they are, their own meshes in two passes at the most (one
        // where there are no shadows). The wave's strip is held to one call over THAT sea.
        const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
        const calls = Math.min(...paid.calm.map((one) => one.calls));
        const triangles = Math.min(...paid.calm.map((one) => one.triangles));
        const least = (list) => Math.min(...list.map((one) => one.ms));
        const left = { calls: Math.min(...paid.after.map((one) => one.calls - one.spray.calls)), triangles: Math.min(...paid.after.map((one) => one.triangles - one.spray.triangles)) };
        const lying = { calls: left.calls - calls, triangles: left.triangles - triangles };
        const passes = paid.shadows ? 2 : 1;
        const inPasses = `in ${passes} pass${passes === 1 ? '' : 'es'} at the most`;
        const waveCalls = middle(paid.breaking.map((one) => one.calls - one.spray.calls));
        const waveTriangles = middle(paid.breaking.map((one) => one.triangles - one.spray.triangles));
        const spray = Math.max(...paid.breaking.map((one) => one.spray.calls));
        const apart = drawnApart(paid.drawn.breaking ?? {}, paid.drawn.calm ?? {});
        expect(
          10,
          `${quality}: one draw call`,
          paid.breaking.every((one) => one.visible) && waveCalls <= Math.max(calls, left.calls) + 1 && lying.calls <= passes * paid.fallen.meshes,
          `calm ${calls}, breaking ${waveCalls} without the spray's ${spray} (its pooled meshes; ${Math.max(...paid.breaking.map((one) => one.calls))} at the most with them), over ${paid.breaking.length} frames; calm again after it ${left.calls}: ${lying.calls} more, for the ${paid.fallen.props} chairs and parasols it sent over and left lying (${paid.fallen.meshes} meshes of theirs, ${inPasses}); drawn while it broke / when calm, where the two differ: ${apart || 'nothing by name'}`,
        );
        expect(
          10,
          `${quality}: ${STRIP[quality]} triangles`,
          paid.breaking[0].strip === STRIP[quality] && waveTriangles <= Math.max(triangles, left.triangles) + STRIP[quality] && lying.triangles <= passes * paid.fallen.triangles,
          `calm ${triangles}, breaking ${waveTriangles} without the spray (strip ${paid.breaking[0].strip}); calm again after it ${left.triangles}: ${lying.triangles} more, for furniture of ${paid.fallen.triangles} triangles lying loose (${inPasses}); drawn after it / before it, where the two differ: ${drawnApart(paid.drawn.after ?? {}, paid.drawn.calm ?? {}) || 'nothing by name'}`,
        );
        const more = least(paid.breaking) - least(paid.calm);
        expect(10, `${quality}: the fixed step`, more <= 0.3, `${num(least(paid.calm), 3)} ms a step calm, ${num(least(paid.breaking), 3)} breaking (${num(more, 3)} more; 0.3 allowed; each is a frame of 40 steps, one update and one draw, divided by 40)`);
      } finally {
        await close(priced);
      }
    }
  }

  /* ---- The horn by a phone's use button and by a pad: check 11. */
  if (wants(11)) {
    console.log('\n[wave] 11 the horn, by touch and by pad');
    const phone = await open('phone', {}, { mobile: true });
    try {
      const ready = await run(phone, hornReady, { hornId: HORN_ID }, 60000, 'on the horn\'s pad');
      measured.hornPhone = { ready };
      if (!ready.focused || ready.phase !== 'calm') unmade(11, 'by the use button', ready.focused ? 'a wave began by itself first' : 'the pad never came into focus');
      else {
        let tapped = '';
        try {
          await phone.page.locator('.touch-btn--interact').first().tap({ timeout: 4000 });
        } catch (error) {
          tapped = `the use button could not be tapped (${String(error.message).split('\n')[0]})`;
        }
        const after = await run(phone, hornAfter, { waves: ready.waves }, 30000, 'after the tap');
        measured.hornPhone.after = after;
        expect(11, 'by the use button', after.called, after.called ? "'warning' at once" : tapped || `phase ${after.phase}`);
        const cells = ready.first ? ready.first.cells.map((cell) => `${cell.label} ${cell.value}`).join(' · ') : 'none';
        expect(11, 'the readout on a phone', Boolean(ready.first) && ready.first.cells.length === 2, cells);
      }
    } finally {
      await close(phone);
    }

    const padded = await open('pad');
    try {
      const ready = await run(padded, hornReady, { hornId: HORN_ID }, 60000, 'on the horn\'s pad');
      measured.hornPad = { ready };
      if (!ready.focused || ready.phase !== 'calm') unmade(11, 'by a pad', ready.focused ? 'a wave began by itself first' : 'the pad never came into focus');
      else {
        // Woken with nothing pressed, then X (button 2 of the standard layout: PAD_ACTIONS in src/input/gamepad.ts).
        await padded.page.evaluate(async () => {
          const kit = window.__waveKit;
          kit.padOn();
          for (let i = 0; i < 10; i++) await kit.frame();
          await kit.padPress(2);
        });
        const after = await run(padded, hornAfter, { waves: ready.waves }, 30000, 'after the button');
        measured.hornPad.after = after;
        expect(11, 'by a pad', after.called, after.called ? "'warning' at once" : `phase ${after.phase}`);
      }
    } finally {
      await close(padded);
    }
  }

  expect(0, 'no key under the old name', leftovers.length === 0, leftovers.length === 0 ? 'no localStorage key begins with "outpost."' : leftovers.join('; '));
} catch (error) {
  console.log('[wave] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'wave.json');
  writeFileSync(file, JSON.stringify({ note: 'Every number the checks measured, not rounded.', url: baseUrl, quality: tier, only, verdicts, measured, messages }));
  console.log(`[wave] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = verdicts.filter((verdict) => !verdict.ok);
console.log(
  `\n[wave] ${verdicts.length} expectation(s), ${failed.length} failed${failed.length ? `: ${failed.map((verdict) => `${verdict.check} ${verdict.name}`).join('; ')}` : ''}${exitCode === 2 ? ' (and the script itself failed)' : ''}`,
);
process.exit(exitCode);
