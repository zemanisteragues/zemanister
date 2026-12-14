#!/usr/bin/env node
/**
 * The dock: every check of "Match the spin" ('blackhole.dock', the module that spins off the
 * station of the black hole), driven a fixed step at a time, and FAIL where one does not
 * hold. What the dock is and why is written down in src/worlds/blackhole/pack/dock.ts; its
 * numbers are in src/worlds/blackhole/pack/dock/plan.ts; the hooks this leans on are
 * `__zemanister.step`, `teleport`, `drive`, `look`, `renderStats` (src/core/game.ts) and
 * `__zemanister.systems['blackhole:dock'].debug`.
 *
 *   OUTPOST_PORT=5187 npm run dev:test
 *   node scripts/dock.mjs --url "http://localhost:5187/" --out /abs/dock
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>       The running game. Query parameters are kept; autostart, mute, zone, q,
 *                     motion and skip are set by this script.
 *   --only <a,b>      Only these checks, by number (1 … 10, below). Default: all of them.
 *   --size <WxH>      Viewport. Default 1280x720.
 *   --out <dir>       Where to write dock.json (every line of every table, and the numbers)
 *                     and two pictures for a person: dock-docked.png (the view over a rover
 *                     riding the module) and dock-reel.png (the line bringing a rover in).
 *   --timeout <ms>    How long to wait for the page and for the world to load. Default 90000.
 *
 * HOW. The page is opened at the black hole's station (`?zone=horizon`), the dock's place is
 * built, the game is paused, and from there it moves only when it is stepped
 * (`__zemanister.step`), with the controls pinned by `__zemanister.drive`: every run is the
 * same run. One part is not stepped: the quick trip of check 8 is the interface's own, which
 * pauses and resumes the game itself, so the game runs by the clock for it.
 *
 * THE CHECKS (section 6 of the plan, by its numbers), and what a failure means:
 *    1 idle        Nobody near it: phase 'idle'; `lean` 0 (or the module is sheared as it
 *                  turns); the bar turns by rate x time to 2%; the rate is 1.8 rad/s.
 *    2 cast off    The pad's prompt reads "Cast off" and casts off: a count, the rover afloat
 *                  within 5 cm of the mark and at rest; after 3 s the run is on with the bar
 *                  within a degree of square across the nose; a second start turns the
 *                  module the other way.
 *    3 the pull    Hands off for 1.5 s from GO the rover is carried over 0.5 m towards the
 *                  hole. Over the collar it is carried under a fifth of that, the Still takes
 *                  back 0.85 or more, and what it takes back is read right: `tide` is the
 *                  whole pull of the hole there to 10% (zero, or half of it, means the
 *                  foreign push is read from a half-made sum).
 *    4 the spin    Out of the Still: two seconds of full steer give 1.8 rad/s, two seconds
 *                  with the stick let go keep it to 0.03, a second of brake takes it under
 *                  0.1. (A spin that fades or will not come up: the pushes' lever is still
 *                  turning a rover whose yaw is a kept spin, or `WeightlessSpec.spin` is not
 *                  wired into the rover.) And nothing else has changed: in the tesseract the
 *                  nose still stops within half a second of the stick being let go, and a hop
 *                  on the station still swings the nose towards the hole.
 *    5 a bad touch Sinking onto the collar unmatched: one knock, the rover thrown up at
 *                  1.5 m/s or more, its rate moved 40% or more towards the module's, the
 *                  clock still running.
 *    6 a dock      By a closed loop on `debug.error`: 'docked', a time T on record, and a
 *                  second later the rates within 0.02 rad/s, the nose within 3 degrees, the
 *                  rover within 0.1 m of the axis. The same from `debug.match()` and a sink.
 *                  THE MEDALS are judged from T and never fail the run: if gold is under
 *                  1.25 T or over 2.5 T the line says what the three numbers in
 *                  src/worlds/blackhole/places.ts are to become ([1.6 T, 2.8 T, 6 T], rounded).
 *    7 riding      Five seconds on the collar turn the rover by rate x 5; rise held 0.6 s
 *                  casts it loose ('adrift', "Dock again" riding with it); flown home it is
 *                  let down on the deck and the dock is 'idle'.
 *    8 ways out    Thrust held away from the station, the reset key, a quick trip to the Moon
 *                  and back, the fall: each leaves no run, no float and no riding prompt. A
 *                  rover that thrusts away is on the line at the bay's edge and on the deck
 *                  within 15 s more. Hands off for 40 s from GO the rover ends on the deck on
 *                  its wheels with no recall, no curtain and no teleport but the cast-off's
 *                  own. A run left to its 90 s ends "Out of time" and is reeled in, not
 *                  dropped. The line brings a rover home from under the station's deck, from
 *                  under the module, and from south of the module, where a lamp of the rim
 *                  and the pad's own mast stand in its way (it is carried over them: its tyres
 *                  3.3 m or more over the deck's outer ring), each with no recall and nothing
 *                  broken. (What the line does with a rover it takes out from under the
 *                  module on a buoy's bearing is told, not judged: it looks for nothing
 *                  overhead but the deck and the module.) With every stamp held and a rover
 *                  adrift the finale does not start.
 *    9 calm        With reduced motion the module turns at 0.18 rad/s, and a rover that never
 *                  steers docks by waiting for the bar and sinking, with no knock.
 *   10 cost        Looking at the dock from the spawn: at most 12 draw calls more with it
 *                  than without on high graphics and 10 on low (the dock shown and hidden in
 *                  one page; the same view of a page opened with `?skip=blackhole:dock` is
 *                  told beside it), one more while it reels; and no shader program of the
 *                  dock's own: none linked by anything it does, and no more in the page with
 *                  it than in the page without.
 * After every page: no localStorage key begins with "outpost.".
 *
 * Exit code 1: a check failed. Exit code 2: the script itself failed (no page, no step hook,
 * no dock: is it wired into the black hole's pack and data?).
 *
 * WHAT IT CANNOT TELL. Headless Chrome has no real GPU: what is judged is where things are,
 * what is drawn and counted, never GPU time. Whether the wheeling view of a matched docking
 * is a pleasure or a sickness, whether 1.8 rad/s is the right rate, and how the line looks
 * are for a person: the two pictures are for them.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

/** Draw calls the dock may add to the view from the spawn (section 6, Dock 10), and one more while it reels. */
const BUDGET = { high: 12, low: 10 };
/** SPIN of src/worlds/blackhole/pack/dock/plan.ts: how fast the module turns, rad/s. */
const SPIN = { rate: 1.8, calm: 0.18 };
/** AXIS and PLATE_Y of the same file, from the middle of the zone 'horizon': where a page without the dock looks. */
const AXIS = { east: -36, south: 29, y: -1.2 };

/* ------------------------------------------------------------ in the page */

/**
 * Leaves `window.__dockProbe` in every page this script opens: the checks, each an async
 * function that steps the paused game and answers with the lines of its table
 * (`{ name, ok, text }`, ok true, false, or null for a line that is only told) and the
 * numbers it measured.
 */
function installProbe() {
  /** TUNING.rideHeight of src/vehicle/tuning.ts: the rover's middle over its tyres. */
  const RIDE = 0.86;
  const DEG = Math.PI / 180;
  const NEUTRAL = { throttle: 0, steer: 0, brake: false, boost: false, hop: false };
  const DOCK_ID = 'blackhole.dock';
  const AGAIN_ID = 'blackhole:dock-again';

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const game = () => window.__zemanister;
  const context = () => game().ctx;
  const dock = () => {
    const system = game().systems['blackhole:dock'];
    return system ? system.debug : null;
  };
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const num = (value, digits = 2) => (value === null || value === undefined || !Number.isFinite(value) ? 'n/a' : value.toFixed(digits));
  const wrapPi = (angle) => {
    const turned = (angle + Math.PI) % (2 * Math.PI);
    return (turned < 0 ? turned + 2 * Math.PI : turned) - Math.PI;
  };
  const wrapHalf = (angle) => {
    const turned = (angle + Math.PI / 2) % Math.PI;
    return (turned < 0 ? turned + Math.PI : turned) - Math.PI / 2;
  };

  /** The rover's body as the last step left it. */
  const rover = () => {
    const body = context().rover.body;
    const t = body.translation();
    const v = body.linvel();
    const w = body.angvel();
    const q = body.rotation();
    return {
      x: t.x,
      y: t.y,
      z: t.z,
      vx: v.x,
      vy: v.y,
      vz: v.z,
      spin: w.y,
      heading: Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)),
      tyres: t.y - RIDE,
    };
  };
  const drive = (controls) => game().drive({ ...NEUTRAL, ...controls });

  /** `n` fixed steps, then one update and one draw (600 at a time: the hook's limit). */
  async function step(n) {
    let left = Math.max(1, Math.round(n));
    while (left > 0) {
      if (!context().state.paused) throw new Error('the game was resumed under the test (a dialog, the page view?)');
      const count = Math.min(600, left);
      const gone = await Promise.race([game().step(count), sleep(20000).then(() => 'timeout')]);
      if (gone === 'timeout') throw new Error('a step did not come back in 20 s (is the page hidden, or did a frame throw?)');
      left -= count;
    }
  }
  /** Step `chunk` at a time until `test()` holds: the steps it took, or -1 if `seconds` of game went by first. */
  async function until(test, seconds, chunk = 1) {
    const most = Math.round(seconds * 60);
    for (let n = 0; n < most; n += chunk) {
      if (test()) return n;
      await step(chunk);
    }
    return test() ? most : -1;
  }
  const pause = () => {
    const ctx = context();
    if (!ctx.state.paused) ctx.events.emit('pause', { paused: true });
    return ctx.state.paused;
  };
  const resume = () => {
    const ctx = context();
    if (ctx.state.paused) ctx.events.emit('pause', { paused: false });
  };

  /** The lines of one check's table. */
  const report = () => {
    const rows = [];
    const numbers = {};
    return {
      numbers,
      expect(name, ok, text) {
        rows.push({ name, ok: ok === true, text });
        return ok === true;
      },
      tell(name, text) {
        rows.push({ name, ok: null, text });
      },
      done: () => ({ rows, numbers }),
    };
  };
  /** A check that threw is a line of its own table, not the end of the script. */
  const guarded = (check) => async (options) => {
    try {
      return await check(options ?? {});
    } catch (error) {
      game().drive(NEUTRAL);
      return { rows: [{ name: 'the check itself', ok: false, text: `threw: ${error && error.message ? error.message : String(error)}` }], numbers: {} };
    }
  };

  /** Hands off, the rover back on the station by the reset key, and everything of a run put away. */
  async function home() {
    drive({});
    context().events.emit('action:reset');
    await step(40);
  }
  /** Cast off and step through the count. False if the dock refused, or the run never began. */
  async function startRun(options) {
    await home();
    const d = dock();
    if (!d.start(options)) return false;
    return (await until(() => d.phase === 'run', 4)) >= 0;
  }
  /** Nothing of a run is left: no run of the dock's, no float, no riding prompt. Why not, or ''. */
  const leftOver = () => {
    const ctx = context();
    const d = dock();
    const left = [];
    const run = ctx.activities.current;
    if (run && run.def.id === DOCK_ID) left.push(`a run (${run.phase})`);
    if (d.phase !== 'idle') left.push(`phase ${d.phase}`);
    if (d.float !== null) left.push(`the ${d.float} float`);
    if (ctx.rover.weightless && ctx.worlds.current.id === 'blackhole' && !game().systems['blackhole:hole']?.falling) left.push('a weightless rover');
    if (ctx.interactions.all.some((item) => item.id === AGAIN_ID)) left.push('the prompt "Dock again"');
    return left.join(', ');
  };
  /** On the station's deck, on its wheels, with its own weight. Why not, or ''. */
  const notLanded = () => {
    const ctx = context();
    const r = rover();
    const wrong = [];
    if (ctx.rover.weightless) wrong.push('weightless');
    if (!ctx.rover.grounded) wrong.push('not on its wheels');
    if (ctx.terrain.surfaceAt(r.x, r.z) === 'void') wrong.push('over the void');
    if (Math.abs(r.tyres) > 0.3) wrong.push(`tyres ${num(r.tyres)} m off the deck`);
    return wrong.join(', ');
  };

  /**
   * Hold the rover's height by rise and sink: towards `target` metres of tyre over the plate,
   * braking as it comes. What to hold down this step.
   */
  const heightKeys = (target, height, vy) => {
    const want = clamp(2 * (target - height), -2.5, 2.5);
    return { hop: vy < want - 0.2, boost: vy > want + 0.2 };
  };
  /**
   * Dock by a closed loop on `debug.error`, a step at a time: out to the cone with the nose
   * on the module, then the rate and the nose together (the rate the nose is still allowed
   * falls with how far it is off the bar), hovering over the rails until all is lined up,
   * then down. True if the clamps closed within `seconds`.
   */
  async function flyDock(seconds) {
    const d = dock();
    drive({ throttle: 1 });
    if ((await until(() => d.cone || d.phase !== 'run', 8)) < 0) return false;
    for (let i = 0; i < seconds * 60 && d.phase === 'run'; i++) {
      const e = d.error;
      const ok = d.ok;
      const r = rover();
      // How fast the nose may still close on the bar: what half the spin's torque can stop in the angle left.
      const off = Math.abs(e.phase);
      const closing = -Math.sign(e.phase) * Math.min(1.2, Math.sqrt(0.9 * off), 5 * off);
      const steer = clamp((closing - e.rate) / 0.12, -1, 1);
      const lined = ok.rate && ok.phase && ok.place;
      drive({ steer, ...heightKeys(lined ? 0 : 1.1, e.height, r.vy) });
      await step(1);
    }
    drive({});
    return d.phase === 'docked';
  }
  /** How the rover sits on the collar a second after the clamps closed: what is out of tolerance, or ''. */
  async function seated() {
    await step(60);
    const e = dock().error;
    const wrong = [];
    if (Math.abs(e.rate) >= 0.02) wrong.push(`rate ${num(e.rate, 3)} rad/s off`);
    if (Math.abs(e.phase) >= 3 * DEG) wrong.push(`nose ${num(e.phase / DEG, 1)} degrees off the bar`);
    if (e.offset >= 0.1) wrong.push(`${num(e.offset)} m off the axis`);
    return { wrong: wrong.join(', '), text: `rate ${num(e.rate, 3)} rad/s, nose ${num(e.phase / DEG, 1)} degrees, ${num(e.offset)} m off the axis` };
  }
  /** Cast off, go over the collar, take the module's spin from `debug.match()` and sink. True if the clamps closed. */
  async function matchDock() {
    if (!(await startRun())) return false;
    const d = dock();
    await game().teleport(d.spots.hover);
    await step(10);
    if (!d.match()) return false;
    drive({ boost: true });
    const steps = await until(() => d.phase !== 'run', 8);
    drive({});
    return steps >= 0 && d.phase === 'docked';
  }

  const probe = {
    /** The page is the visitor's to drive, the dock's place is built, the game is paused. */
    async prepare({ timeout }) {
      const z = game();
      if (!z || typeof z.step !== 'function') return { error: 'this build has no __zemanister.step (src/core/game.ts)' };
      const ctx = z.ctx;
      const began = performance.now();
      while (!ctx.state.started || ctx.state.cinematic || ctx.state.transit || (ctx.cameraRig && ctx.cameraRig.away)) {
        if (performance.now() - began > 30000) return { error: `the game never became the visitor's to drive (started ${ctx.state.started}, cinematic ${ctx.state.cinematic}, transit ${ctx.state.transit})` };
        await sleep(100);
      }
      if (ctx.worlds.current.id !== 'blackhole' && !(await Promise.race([z.teleport('horizon'), sleep(timeout).then(() => false)]))) return { error: 'the black hole could not be reached' };
      const site = ctx.worlds.site('blackhole:dock');
      if (site) await Promise.race([site.ensure(), sleep(timeout)]);
      // Everything else of the world that is still being built in the background.
      const settling = performance.now();
      for (;;) {
        const stats = ctx.stream.stats();
        if ((stats.waiting === 0 && stats.sitesWaiting === 0) || performance.now() - settling > 60000) break;
        await sleep(100);
      }
      await sleep(600);
      if (!pause()) return { error: 'the game would not pause' };
      z.drive(NEUTRAL);
      const d = dock();
      const zone = ctx.worlds.current.zones[0];
      return {
        site: site ? site.state : null,
        installed: d !== null,
        wired: ctx.activities.defs.some((def) => def.id === DOCK_ID),
        tier: ctx.quality.settings.tier,
        calm: ctx.reducedMotion,
        failures: [...z.failures],
        center: zone.center,
        spawn: { x: zone.spawn.x, z: zone.spawn.z },
        medals: (ctx.activities.defs.find((def) => def.id === DOCK_ID) ?? {}).medals ?? null,
      };
    },

    /* 1 */
    idle: guarded(async ({ rate }) => {
      const out = report();
      await home();
      const d = dock();
      out.expect('idle', d.phase === 'idle', `phase '${d.phase}'`);
      out.expect('nothing of it leans', d.lean === 0, `the collar's highest point is drawn ${num(d.lean, 4)} m aside`);
      out.expect('the rate', Math.abs(Math.abs(d.module.rate) - rate) < 1e-9, `${num(d.module.rate, 3)} rad/s (${rate} either way wanted)`);
      const from = d.module.angle;
      await step(120);
      const turned = d.module.angle - from;
      const wanted = d.module.rate * 120 * context().physics.world.timestep;
      out.expect('it turns', Math.abs(turned - wanted) <= 0.02 * Math.abs(wanted), `${num(turned, 4)} rad in 120 steps (${num(wanted, 4)} by its rate)`);
      out.numbers.rate = d.module.rate;
      return out.done();
    }),

    /* 2 */
    castOff: guarded(async () => {
      const out = report();
      const z = game();
      const ctx = z.ctx;
      const d = dock();
      await home();
      // From the pad, by the interact key: what a keyboard, a touch button and a pad all send.
      await z.teleport(d.spots.pad);
      await step(30);
      const focus = ctx.interactions.focused;
      out.expect('the pad', focus !== null && focus.id === 'blackhole:dock' && focus.prompt === 'Cast off', focus ? `in focus: "${focus.prompt}" (${focus.id})` : 'nothing is in focus on the pad');
      const before = d.module.sense;
      ctx.events.emit('action:interact');
      if (d.phase !== 'countdown') d.start();
      out.expect('cast off', d.phase === 'countdown', `phase '${d.phase}'`);
      out.expect('afloat', ctx.rover.weightless === true && ctx.rover.held === true, `weightless ${ctx.rover.weightless}, held ${ctx.rover.held}`);
      await step(3);
      const r = rover();
      const mark = d.spots.mark;
      const off = Math.hypot(r.x - mark.x, r.z - mark.z, r.tyres - mark.surfaceY);
      const speed = Math.hypot(r.vx, r.vy, r.vz);
      out.expect('on the mark', off <= 0.05 && speed < 0.02 && Math.abs(r.spin) < 0.01, `${num(off, 3)} m off it, ${num(speed, 3)} m/s, turning ${num(r.spin, 3)} rad/s`);
      out.expect('nose to the module', Math.abs(wrapPi(r.heading - Math.atan2(-(d.module.x - r.x), -(d.module.z - r.z)))) < 1 * DEG, `heading ${num(r.heading / DEG, 1)} degrees`);
      const steps = 3 + (await until(() => d.phase === 'run', 4));
      out.expect('the count', d.phase === 'run' && steps >= 178 && steps <= 183, `'${d.phase}' after ${steps} steps (180 are three seconds)`);
      // Where the bar was at GO: where it is now, less what it has turned since by the run's own clock.
      const run = ctx.activities.current;
      const time = run ? run.time : NaN;
      const square = wrapHalf(d.module.angle - d.module.rate * time - (mark.heading + Math.PI / 2));
      out.expect('the bar at GO', Math.abs(square) <= 1 * DEG, `${num(Math.abs(square) / DEG, 3)} degrees off square across the nose (read ${num(time, 3)} s after GO)`);
      out.expect('free at GO', ctx.rover.held === false, `held ${ctx.rover.held}`);
      const first = d.module.sense;
      out.expect('the other way from before', first === -before, `sense ${first} after ${before}`);
      const again = d.start();
      out.expect('a second start', again === true && d.module.sense === -first && d.phase === 'countdown', `start ${again}, sense ${d.module.sense} after ${first}, phase '${d.phase}'`);
      await home();
      return out.done();
    }),

    /* 3 */
    pull: guarded(async () => {
      const out = report();
      const z = game();
      const ctx = z.ctx;
      const d = dock();
      if (!out.expect('a run', await startRun(), 'cast off and counted down')) return out.done();
      drive({});
      const [cx, cz] = ctx.worlds.current.center;
      const carried = async () => {
        const a = rover();
        await step(90);
        const b = rover();
        const to = Math.hypot(cx - a.x, cz - a.z);
        return { towards: ((b.x - a.x) * (cx - a.x) + (b.z - a.z) * (cz - a.z)) / to, moved: Math.hypot(b.x - a.x, b.z - a.z) };
      };
      const free = await carried();
      out.expect('carried off the mark', free.towards > 0.5, `${num(free.towards)} m towards the hole in 1.5 s with hands off`);
      await z.teleport(d.spots.hover);
      await step(30);
      out.expect('a teleport inside the bay', d.phase === 'run' && ctx.rover.weightless === true, `phase '${d.phase}', weightless ${ctx.rover.weightless}`);
      const still = await carried();
      out.expect('the Still', still.moved < free.towards / 5, `${num(still.moved, 3)} m in 1.5 s over the collar (a fifth of the other is ${num(free.towards / 5, 3)})`);
      out.expect('its share', d.tide.share >= 0.85, `${num(d.tide.share, 3)} of the foreign push taken back`);
      const r = rover();
      const tide = z.systems['blackhole:tide'];
      const total = tide ? tide.debug.pull(Math.hypot(cx - r.x, cz - r.z)).total : NaN;
      const read = Math.hypot(d.tide.x, d.tide.z);
      out.expect('the foreign push is whole', read > 0 && Math.abs(read - total) <= 0.1 * total, `${num(read, 3)} m/s² read, ${num(total, 3)} is the hole's pull there`);
      out.numbers.pull = { free: free.towards, still: still.moved, share: d.tide.share, read, total };
      await home();
      return out.done();
    }),

    /* 4 */
    spin: guarded(async ({ timeout }) => {
      const out = report();
      const z = game();
      const ctx = z.ctx;
      const d = dock();
      if (!out.expect('a run', await startRun(), 'cast off and counted down')) return out.done();
      drive({ steer: 1 });
      await step(120);
      const up = rover().spin;
      out.expect('two seconds of steer', Math.abs(up - 1.8) <= 0.1, `${num(up, 3)} rad/s (1.8 wanted), ${num(d.error.offset, 1)} m from the axis`);
      drive({});
      await step(120);
      const kept = rover().spin;
      out.expect('kept with the stick let go', Math.abs(kept - up) <= 0.03, `${num(kept, 3)} rad/s two seconds later (${num(up, 3)} before)`);
      drive({ brake: true });
      await step(60);
      const braked = rover().spin;
      out.expect('the brake takes it off', Math.abs(braked) < 0.1, `${num(braked, 3)} rad/s after a second of brake`);
      out.numbers.spin = { up, kept, braked };
      await home();

      // Where no spin is set, nothing has changed. The tesseract: the steering sets the rate, and the nose stops.
      const tesseract = z.systems['blackhole:tesseract'];
      if (!tesseract) {
        out.tell('in the tesseract', 'not checked: the tesseract is not installed');
      } else {
        const went = await Promise.race([tesseract.debug.enter(), sleep(timeout).then(() => 'timeout')]);
        if (went !== true) {
          out.expect('in the tesseract', false, `it could not be entered (${went})`);
        } else {
          await step(20);
          drive({ steer: 1 });
          await step(60);
          const turning = rover().spin;
          drive({});
          await step(30);
          const stopped = rover().spin;
          out.expect('in the tesseract', Math.abs(turning) > 0.8 && Math.abs(stopped) < 0.1, `${num(turning, 2)} rad/s on the stick, ${num(stopped, 3)} half a second after it was let go`);
          tesseract.debug.leave();
          await step(30);
        }
      }
      // The station: a hop, side on to the hole (nose west), still swings the nose towards it (north: the heading falls).
      const spawn = ctx.worlds.current.zones[0].spawn;
      await z.teleport({ x: spawn.x, z: spawn.z, heading: Math.PI / 2 });
      await step(90);
      const before = rover().heading;
      ctx.events.emit('action:hop');
      await step(150);
      const swing = wrapPi(rover().heading - before) / DEG;
      out.expect('a hop on the station', swing <= -4, `the nose swung ${num(-swing, 1)} degrees towards the hole`);
      await home();
      return out.done();
    }),

    /* 5 */
    knock: guarded(async () => {
      const out = report();
      const z = game();
      const ctx = z.ctx;
      const d = dock();
      if (!out.expect('a run', await startRun(), 'cast off and counted down')) return out.done();
      await z.teleport(d.spots.hover);
      await step(20);
      // Straight down, with none of the module's spin.
      drive({ boost: true });
      let before = rover();
      const steps = await until(() => {
        if (d.knocks > 0) return true;
        before = rover();
        return false;
      }, 8);
      drive({});
      const after = rover();
      out.expect('a knock', steps >= 0 && d.knocks === 1, `${d.knocks} after ${steps} steps of sinking`);
      out.expect('thrown up', after.vy >= 1.5, `${num(after.vy)} m/s upward on the step of the knock (${num(before.vy)} before it)`);
      const moved = (after.spin - before.spin) / (d.module.rate - before.spin);
      out.expect('takes some of the spin', moved >= 0.4, `its rate went ${num(moved * 100, 0)}% of the way to the module's (${num(before.spin, 3)} to ${num(after.spin, 3)} rad/s, the module at ${num(d.module.rate, 2)})`);
      const run = ctx.activities.current;
      const time = run ? run.time : NaN;
      await step(60);
      const later = ctx.activities.current;
      out.expect('the clock runs on', d.phase === 'run' && later !== null && later.def.id === DOCK_ID && later.time > time, `phase '${d.phase}', the clock at ${num(later ? later.time : NaN)} s after ${num(time)}`);
      out.expect('one knock a touch', d.knocks === 1, `${d.knocks} a second later`);
      out.tell('the run panel', later ? `"${later.status}"` : 'no run');
      await home();
      return out.done();
    }),

    /* 6 */
    goodDock: guarded(async () => {
      const out = report();
      const ctx = context();
      const d = dock();
      if (!out.expect('a run', await startRun(), 'cast off and counted down')) return out.done();
      const docked = await flyDock(60);
      const record = ctx.activities.record(DOCK_ID);
      const time = record.last;
      out.expect('docked by closed loop', docked && d.phase === 'docked', docked ? `in ${num(time)} s, ${d.knocks} knocks on the way` : `not in 60 s: phase '${d.phase}', ${d.knocks} knocks`);
      if (docked) {
        out.expect('a time on record', typeof time === 'number' && time > 0 && record.best !== null, `last ${num(time)} s, best ${num(record.best)} s`);
        const seat = await seated();
        out.expect('held to its seat', seat.wrong === '', seat.wrong || seat.text);
        out.numbers.time = time;
      }
      const matched = await matchDock();
      out.expect('docked from match()', matched, matched ? `in ${num(ctx.activities.record(DOCK_ID).last)} s from the mark by teleport` : `phase '${d.phase}', ${d.knocks} knocks`);
      if (matched) {
        const seat = await seated();
        out.expect('held to its seat again', seat.wrong === '', seat.wrong || seat.text);
      }
      await home();
      return out.done();
    }),

    /* 7 */
    ride: guarded(async () => {
      const out = report();
      const ctx = context();
      const d = dock();
      if (!out.expect('docked', await matchDock(), `phase '${d.phase}'`)) return out.done();
      await step(60);
      // Five seconds on the collar, the heading followed five steps at a time.
      let last = rover().heading;
      let turned = 0;
      for (let i = 0; i < 60; i++) {
        await step(5);
        const now = rover().heading;
        turned += wrapPi(now - last);
        last = now;
      }
      const wanted = d.module.rate * 5;
      out.expect('rides the module round', Math.abs(turned - wanted) <= 0.05 * Math.abs(wanted), `turned ${num(turned, 3)} rad in 5 s (${num(wanted, 3)} by the module's rate)`);
      drive({ hop: true });
      await step(36);
      drive({});
      out.expect('rise casts loose', d.phase === 'adrift', `phase '${d.phase}' after 0.6 s of rise`);
      await step(2);
      const focus = ctx.interactions.focused;
      out.expect('"Dock again" rides along', focus !== null && focus.id === AGAIN_ID && focus.prompt === 'Dock again', focus ? `in focus: "${focus.prompt}"` : 'nothing is in focus');
      // Home: up clear of the rail, the nose brought round (here that is a rate to steer to), then ahead.
      const target = d.spots.home;
      for (let i = 0; i < 40 * 60 && d.phase === 'adrift'; i++) {
        const r = rover();
        const off = wrapPi(Math.atan2(-(target.x - r.x), -(target.z - r.z)) - r.heading);
        const steer = clamp((clamp(2.5 * off, -1.2, 1.2) - r.spin) / 0.15, -1, 1);
        drive({ steer, hop: r.tyres < 2.4, throttle: r.tyres >= 2 && Math.abs(off) < 0.35 ? 1 : 0 });
        await step(1);
      }
      drive({});
      out.expect('let down over the deck', d.phase === 'reel' || d.phase === 'idle', `phase '${d.phase}' on the way home`);
      const steps = await until(() => d.phase === 'idle', 15);
      await step(90);
      const wrong = notLanded();
      out.expect('on the deck', steps >= 0 && wrong === '' && leftOver() === '', steps < 0 ? `still '${d.phase}' after 15 s` : wrong || leftOver() || `on its wheels ${num(Math.hypot(rover().x - target.x, rover().z - target.z), 1)} m from home`);
      out.expect('no recall', d.recalls === 0, `${d.recalls}`);
      await home();
      return out.done();
    }),

    /* 8, all but the quick trip */
    waysOut: guarded(async () => {
      const out = report();
      const z = game();
      const ctx = z.ctx;
      const d = dock();
      const recalls = d.recalls;

      // Thrust held away from the station: straight out from its middle through the mark, which passes the collar 5.7 m off, clear of the cone.
      if (out.expect('a run (thrust away)', await startRun(), 'cast off and counted down')) {
        const mark = d.spots.mark;
        const [sx, sz] = ctx.worlds.current.zones[0].center;
        await z.teleport({ ...mark, heading: Math.atan2(-(mark.x - sx), -(mark.z - sz)) });
        drive({ throttle: 1 });
        const out1 = await until(() => d.phase !== 'run', 30);
        const edge = d.error.offset;
        out.expect('on the line at the bay\'s edge', out1 >= 0 && d.phase === 'reel' && edge > 23 && edge < 27, `phase '${d.phase}' ${num(out1 / 60, 1)} s after the turn, ${num(edge, 1)} m from the axis (the bay is 24)`);
        const in1 = await until(() => d.phase === 'idle', 20);
        drive({});
        await step(90);
        const wrong = notLanded();
        out.expect('on the deck within 15 s', in1 >= 0 && in1 <= 15 * 60 && wrong === '', in1 < 0 ? `still '${d.phase}' after 20 s` : `${num(in1 / 60, 1)} s on the line${wrong ? `, but ${wrong}` : ''}`);
        out.expect('nothing left (thrust away)', leftOver() === '', leftOver() || 'no run, no float, no prompt');
        out.numbers.reel = in1 / 60;
      }

      // The reset key.
      if (out.expect('a run (reset)', await startRun(), 'cast off and counted down')) {
        await step(30);
        ctx.events.emit('action:reset');
        await step(5);
        const spawn = ctx.worlds.current.zones[0].spawn;
        const r = rover();
        out.expect('nothing left (reset)', leftOver() === '' && Math.hypot(r.x - spawn.x, r.z - spawn.z) < 1, leftOver() || `no run, no float, no prompt; the rover ${num(Math.hypot(r.x - spawn.x, r.z - spawn.z), 2)} m from the spawn`);
      }

      // The fall.
      const hole = z.systems['blackhole:hole'];
      if (!hole) {
        out.tell('nothing left (the fall)', 'not checked: the hole is not installed');
      } else if (out.expect('a run (the fall)', await startRun(), 'cast off and counted down')) {
        await step(30);
        const fell = hole.debug.play();
        await step(2);
        out.expect('nothing left (the fall)', fell === true && leftOver() === '', fell ? leftOver() || 'no run, no float, no prompt' : 'the fall would not play');
        ctx.events.emit('action:reset');
        await step(60);
      }

      out.expect('no recall', d.recalls === recalls, `${d.recalls - recalls} in these three`);
      await home();
      return out.done();
    }),

    /* 8, the quick trip: the interface's own, by the clock */
    trip: guarded(async ({ timeout }) => {
      const out = report();
      const z = game();
      const ctx = z.ctx;
      const d = dock();
      if (!out.expect('a run (quick trip)', await startRun(), 'cast off and counted down')) return out.done();
      const moon = ctx.worlds.at(0, 0).zones[0].id;
      const arrive = async (world) => {
        const began = performance.now();
        while (ctx.worlds.current.id !== world || ctx.state.transit) {
          if (performance.now() - began > timeout) return false;
          await sleep(100);
        }
        return true;
      };
      resume();
      ctx.events.emit('ui:travel', { id: moon });
      let there = await arrive('moon');
      if (!there) {
        // The interface would not take it: the debug hook's teleport is the same move without the curtain.
        out.tell('the quick trip', "the interface did not take 'ui:travel': gone by __zemanister.teleport instead");
        there = (await Promise.race([z.teleport(moon), sleep(timeout).then(() => false)])) === true;
      }
      await sleep(500);
      out.expect('nothing left (on the Moon)', there && leftOver() === '', there ? leftOver() || 'no run, no float, no prompt' : 'the Moon was not reached');
      ctx.events.emit('ui:travel', { id: 'horizon' });
      let back = await arrive('blackhole');
      if (!back) back = (await Promise.race([z.teleport('horizon'), sleep(timeout).then(() => false)])) === true;
      await sleep(800);
      if (!pause()) throw new Error('the game would not pause again after the trip');
      await step(30);
      const wrong = notLanded();
      out.expect('nothing left (back again)', back && leftOver() === '' && wrong === '', back ? leftOver() || wrong || 'idle, the rover on its wheels on the station' : 'the black hole was not reached again');
      await home();
      return out.done();
    }),

    /* 8, hands off for 40 s */
    handsOff: guarded(async () => {
      const out = report();
      const ctx = context();
      const d = dock();
      await home();
      const heard = { teleports: 0, respawns: 0, fades: 0, notices: [] };
      const offs = [
        ctx.events.on('rover:teleport', () => heard.teleports++),
        ctx.events.on('rover:respawn', () => heard.respawns++),
        ctx.events.on('cine:fade', ({ opacity }) => {
          if (opacity > 0) heard.fades++;
        }),
        ctx.events.on('ui:notice', ({ text }) => heard.notices.push(text)),
      ];
      const recalls = d.recalls;
      try {
        if (!out.expect('a run', d.start() === true, `phase '${d.phase}'`)) return out.done();
        drive({});
        // The count, and forty seconds from GO.
        const count = await until(() => d.phase === 'run', 4);
        const reeled = await until(() => d.phase === 'reel', 40, 2);
        const landed = reeled < 0 ? -1 : await until(() => d.phase === 'idle', 40 - reeled / 60, 2);
        if (landed >= 0) await step(Math.max(1, (40 - (reeled + landed) / 60) * 60));
        const wrong = notLanded();
        out.expect('carried off, and reeled in', count >= 0 && reeled >= 0, reeled < 0 ? `never on the line: phase '${d.phase}'` : `out of the bay ${num(reeled / 60, 1)} s after GO`);
        out.expect('on the deck by 40 s', landed >= 0 && wrong === '' && leftOver() === '', landed < 0 ? `phase '${d.phase}' at 40 s` : wrong || leftOver() || `set down ${num((reeled + landed) / 60, 1)} s after GO`);
        out.expect('no recall', d.recalls === recalls && heard.respawns === 0, `${d.recalls - recalls} by the net, ${heard.respawns} respawns heard`);
        out.expect('no curtain', heard.fades === 0, `${heard.fades} 'cine:fade' above 0`);
        out.expect('one teleport', heard.teleports === 1, `${heard.teleports} 'rover:teleport' (the cast-off's own is one)`);
        out.tell('notices', heard.notices.length ? heard.notices.map((text) => `"${text}"`).join(' ') : 'none');
        out.numbers.handsOff = { reeled: reeled / 60, landed: landed < 0 ? null : (reeled + landed) / 60 };
      } finally {
        for (const off of offs) off();
      }
      await home();
      return out.done();
    }),

    /* 8, the clock run out */
    clock: guarded(async () => {
      const out = report();
      const z = game();
      const ctx = z.ctx;
      const d = dock();
      if (!out.expect('a run', await startRun(), 'cast off and counted down')) return out.done();
      let reason = null;
      const off = ctx.events.on('activity:cancel', (event) => {
        if (event.id === DOCK_ID) reason = event.reason;
      });
      const recalls = d.recalls;
      try {
        // Over the collar, where the cone keeps a rover that does nothing.
        await z.teleport(d.spots.hover);
        drive({});
        let clock = NaN;
        const waited = await until(() => {
          if (d.phase !== 'run') return true;
          if (ctx.activities.current) clock = ctx.activities.current.time;
          return false;
        }, 95, 5);
        out.expect('out of time', waited >= 0 && d.phase === 'reel' && reason === 'Out of time' && clock >= 89, `phase '${d.phase}', the run ended "${reason}" (its clock last read ${num(clock, 1)} s)`);
        const landed = await until(() => d.phase === 'idle', 20, 2);
        await step(90);
        const wrong = notLanded();
        out.expect('reeled in, not dropped', landed >= 0 && wrong === '' && d.recalls === recalls, landed < 0 ? `still '${d.phase}' after 20 s` : wrong || `on the deck ${num(landed / 60, 1)} s later, ${d.recalls - recalls} recalls`);
      } finally {
        off();
      }
      await home();
      return out.done();
    }),

    /* 8, the line from where something could hold a rover, and past what stands in its way */
    reels: guarded(async () => {
      const out = report();
      const z = game();
      const ctx = z.ctx;
      const d = dock();
      const zone = ctx.worlds.current.zones[0];
      const [sx, sz] = zone.center;
      let broken = 0;
      const off = ctx.events.on('prop:break', () => broken++);
      /**
       * The run cancelled under the rover where it floats: seconds on the line until it is
       * over, or -1 (never on the line, or still on it after 21 s: the net takes a rover at
       * 20). `watch` is called after every step of it.
       */
      const reelIn = async (watch) => {
        drive({});
        ctx.activities.cancel('The check');
        if (d.phase !== 'reel') return -1;
        const chunk = watch ? 1 : 2;
        for (let steps = chunk; steps <= 21 * 60; steps += chunk) {
          await step(chunk);
          if (watch) watch();
          if (d.phase !== 'reel') return steps / 60;
        }
        return -1;
      };
      /** One reel is over: was the rover set down on the deck, by the line and not by the net? `before`: the recalls there were. */
      const judge = async (name, seconds, before) => {
        await step(90);
        const wrong = notLanded();
        const caught = d.recalls - before;
        const text = seconds < 0 ? (d.phase === 'reel' ? 'still on the line after 21 s' : `never on the line: phase '${d.phase}'`) : caught ? `given up to the net after ${num(seconds, 1)} s` : wrong || leftOver() || `on the deck ${num(seconds, 1)} s after the line took it`;
        return out.expect(name, seconds >= 0 && caught === 0 && wrong === '' && leftOver() === '', text);
      };
      try {
        // Under the deck. A teleport cannot put a rover there (it would stand it on the deck), so
        // it is flown in: from 2 m beyond the rim on the mark's bearing, which is 4 m along the
        // rim from the stay, 3 m under the deck's level, nose to the station's middle.
        if (out.expect('a run (under the deck)', await startRun(), 'cast off and counted down')) {
          const mark = d.spots.mark;
          const far = Math.hypot(mark.x - sx, mark.z - sz);
          const ux = (mark.x - sx) / far;
          const uz = (mark.z - sz) / far;
          await z.teleport({ x: sx + ux * (zone.radius + 2), z: sz + uz * (zone.radius + 2), heading: Math.atan2(ux, uz), surfaceY: -3 });
          drive({ throttle: 1 });
          const flown = await until(() => Math.hypot(rover().x - sx, rover().z - sz) < zone.radius - 3, 6);
          const from = rover();
          const inside = zone.radius - Math.hypot(from.x - sx, from.z - sz);
          const before = d.recalls;
          if (out.expect('under the deck', flown >= 0 && d.phase === 'run' && from.tyres < -1 && ctx.terrain.surfaceAt(from.x, from.z) !== 'void', `phase '${d.phase}', ${num(inside, 1)} m inside the rim, its tyres ${num(from.tyres)} m from the deck's level`)) {
            const seconds = await reelIn();
            await judge('out from under the deck, and home', seconds, before);
            out.numbers.fromUnderTheDeck = seconds;
          }
        }

        // Under the module: a metre from the axis, under the hub.
        if (out.expect('a run (under the module)', await startRun(), 'cast off and counted down')) {
          await z.teleport({ x: d.module.x + 1, z: d.module.z, heading: 0, surfaceY: -7 });
          await step(5);
          const from = rover();
          const before = d.recalls;
          if (out.expect('under the module', d.phase === 'run' && from.tyres < -5 && d.error.offset < 2, `phase '${d.phase}', ${num(d.error.offset, 1)} m from the axis, its tyres ${num(from.tyres)} m from the deck's level`)) {
            const seconds = await reelIn();
            await judge('out from under the module, and home', seconds, before);
            out.numbers.fromUnderTheModule = seconds;
          }
        }

        // South of the module, where home lies behind a lamp of the deck's rim and the pad's own
        // mast. How high the line carries the rover over the deck's outer ring, where the rail,
        // the lamps (3.6 m) and that mast stand: from the pad's own distance outwards.
        if (out.expect('a run (past the poles)', await startRun(), 'cast off and counted down')) {
          await z.teleport({ x: d.module.x + 3, z: d.module.z + 23, heading: 0, surfaceY: 1.2 });
          await step(5);
          const before = d.recalls;
          const were = broken;
          const ring = Math.hypot(d.spots.pad.x - sx, d.spots.pad.z - sz);
          let low = Infinity;
          const seconds = await reelIn(() => {
            const r = rover();
            const from = Math.hypot(r.x - sx, r.z - sz);
            if (from < zone.radius && from > ring) low = Math.min(low, r.tyres);
          });
          await judge('past the poles, and home', seconds, before);
          out.expect('over them', low >= 3.3 && low !== Infinity && broken === were, `its tyres no lower than ${num(low)} m over the deck's outer ${num(zone.radius - ring, 1)} m (its belly is 0.36 m higher; the lamps stand 3.6 m), ${broken - were} broken`);
          out.numbers.overTheRim = low === Infinity ? null : low;
        }

        // Told, not judged: a rover that flew straight on from the mark under the module and is
        // 2 m past the axis. The way out from under the module is straight away from the axis,
        // and there that is the bearing of the buoy that stands opposite the mark: the line
        // looks for nothing overhead but the deck and the module (plan.ts `REEL`).
        if (await startRun()) {
          const heading = d.spots.mark.heading;
          await z.teleport({ x: d.module.x - Math.sin(heading) * 2, z: d.module.z - Math.cos(heading) * 2, heading, surfaceY: -7 });
          await step(5);
          const before = d.recalls;
          const seconds = d.phase === 'run' ? await reelIn() : -1;
          await step(90);
          const caught = d.recalls - before;
          out.tell('from under the module towards a buoy', seconds < 0 ? `not brought home: phase '${d.phase}' after 21 s` : caught ? `held, and given up to the net after ${num(seconds, 1)} s` : `${notLanded() || 'on the deck'} ${num(seconds, 1)} s after the line took it`);
        }
      } finally {
        off();
      }
      await home();
      return out.done();
    }),

    /* 8, the finale */
    finale: guarded(async ({ timeout }) => {
      const out = report();
      const z = game();
      const ctx = z.ctx;
      const d = dock();
      const site = ctx.worlds.site('blackhole:finale');
      if (site) await Promise.race([site.ensure(), sleep(timeout)]);
      const finale = z.systems['blackhole:finale'];
      if (!finale) {
        out.tell('the finale', 'not checked: the finale is not installed');
        return out.done();
      }
      if (!out.expect('adrift', (await matchDock()) && d.release() === true && d.phase === 'adrift', `phase '${d.phase}'`)) return out.done();
      drive({});
      z.passport.grant('all');
      let played = false;
      for (let second = 0; second < 8; second++) {
        await step(60);
        if (finale.debug.playing || ctx.state.cinematic) played = true;
      }
      out.expect('the finale waits', !played && ctx.rover.weightless === true, played ? 'it began with the rover adrift' : `not playing after 8 s with every stamp held (phase '${d.phase}')`);
      // Before the rover is back on the deck, where the finale would rightly begin.
      z.passport.reset();
      await home();
      return out.done();
    }),

    /* 9 */
    calm: guarded(async () => {
      const out = report();
      const z = game();
      const ctx = z.ctx;
      const d = dock();
      if (!out.expect('a run', await startRun(), 'cast off and counted down')) return out.done();
      await z.teleport(d.spots.hover);
      await step(10);
      // Never steering: over the rails until the bar comes round, then down. The last metre
      // and the clamps take a second and a third, in which the bar turns fourteen degrees: it
      // is met early (`coming`: how far the bar still has to turn to lie along the nose, below
      // zero while it is on its way), and left again if it has gone by.
      let steered = false;
      let sinking = false;
      for (let i = 0; i < 60 * 60 && d.phase === 'run'; i++) {
        const e = d.error;
        const coming = e.phase * Math.sign(e.rate || 1);
        if (!sinking) sinking = d.ok.rate && d.ok.place && coming >= -13 * DEG && coming <= -6 * DEG;
        else if (coming > 11 * DEG || coming < -14 * DEG) sinking = false;
        drive({ ...heightKeys(sinking ? 0 : 1.1, e.height, rover().vy) });
        if (ctx.input.state.steer !== 0) steered = true;
        await step(1);
      }
      drive({});
      const time = ctx.activities.record(DOCK_ID).last;
      out.expect('docked without steering', d.phase === 'docked' && !steered, d.phase === 'docked' ? `in ${num(time)} s` : `phase '${d.phase}' after a minute`);
      out.expect('no knock', d.knocks === 0, `${d.knocks}`);
      if (d.phase === 'docked') {
        const seat = await seated();
        out.expect('held to its seat', seat.wrong === '', seat.wrong || seat.text);
      }
      await home();
      return out.done();
    }),

    /**
     * 10: what is drawn looking at the dock from the spawn (the median of a dozen frames), as
     * it is and with everything of the dock hidden (the same page, the same moment: whatever
     * else comes and goes in the view is in both), and how many shader programs the renderer
     * holds. `to`: where to look, for a page that has no dock to ask.
     */
    async view({ to }) {
      const z = game();
      const ctx = z.ctx;
      await home();
      const spawn = ctx.worlds.current.zones[0].spawn;
      z.look({ x: spawn.x, y: 3.2, z: spawn.z }, to);
      const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
      const frames = async () => {
        const calls = [];
        const triangles = [];
        // (The first frame asked for may still be the one before the change.)
        await z.renderStats();
        for (let i = 0; i < 12; i++) {
          const stats = await z.renderStats();
          calls.push(stats.calls);
          triangles.push(stats.triangles);
        }
        return { calls: middle(calls), triangles: middle(triangles) };
      };
      const shown = await frames();
      // The dock's three roots, by the names dock.ts and dock/module.ts give them.
      const root = ctx.worlds.root('blackhole');
      const parts = ['dock-module', 'dock-surround', 'blackhole-dock'].map((name) => root.getObjectByName(name)).filter((object) => object !== undefined);
      const were = parts.map((object) => object.visible);
      for (const object of parts) object.visible = false;
      let hidden;
      try {
        hidden = await frames();
      } finally {
        parts.forEach((object, i) => {
          object.visible = were[i];
        });
      }
      z.look();
      const d = dock();
      return { ...shown, hidden, parts: parts.length, programs: (ctx.renderer.info.programs ?? []).length, counts: d ? d.counts : null, tier: ctx.quality.settings.tier };
    },

    /** 10: everything the dock draws and does, once through, and the count of what it draws while it reels. */
    exercise: guarded(async () => {
      const out = report();
      const ctx = context();
      const d = dock();
      const programs = () => (ctx.renderer.info.programs ?? []).length;
      const before = programs();
      const idle = d.counts.drawCalls;
      // A knock, a dock, the ride, cast loose.
      if (await startRun()) {
        await game().teleport(d.spots.hover);
        await step(10);
        drive({ boost: true });
        await until(() => d.knocks > 0, 8);
        drive({});
        await step(60);
      }
      const docked = await matchDock();
      await step(60);
      if (docked) d.release();
      await step(30);
      // And the line: a run cancelled out from under an afloat rover.
      let reeling = null;
      if (await startRun()) {
        ctx.activities.cancel('The check');
        await step(30);
        if (d.phase === 'reel') reeling = d.counts.drawCalls;
        await until(() => d.phase === 'idle', 20, 2);
        await step(60);
      }
      out.expect('one more while it reels', reeling === idle + 1, `${reeling === null ? 'no reel' : reeling} drawn by the dock on the line, ${idle} at rest`);
      out.expect('no program linked', programs() === before, `${programs()} programs after a knock, a dock, a ride and a reel (${before} before)`);
      out.numbers.drawn = { idle, reeling };
      await home();
      return out.done();
    }),

    /** For a person: a rover riding the module; and a rover on the line. Each leaves the game where the picture is. */
    async poseDocked() {
      const docked = await matchDock();
      await step(240);
      return docked;
    },
    async poseReel() {
      const d = dock();
      if (!(await startRun())) return false;
      drive({ throttle: 1 });
      await step(40);
      drive({});
      context().activities.cancel('The picture');
      await step(100);
      return d.phase === 'reel';
    },

    /** Keys of the page's storage that begin with the old name: src/core/migrate.ts takes such a key away on the next load. */
    storage() {
      const keys = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith('outpost.')) keys.push(key);
      }
      return keys;
    },

    /** Put the game back as it was found. */
    finish() {
      const z = game();
      if (!z) return;
      z.drive(null);
      z.look();
      resume();
    },
  };
  window.__dockProbe = probe;
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('dock.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`dock.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('dock.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5187 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', null);
const wanted = new Set(only === null ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : only.split(',').map((value) => Number(value.trim())));
if ([...wanted].some((value) => !Number.isInteger(value) || value < 1 || value > 10)) {
  console.error('dock.mjs: --only takes check numbers from 1 to 10, e.g. 2,6,8');
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('dock.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));

const num = (value, digits = 2) => (value === null || value === undefined || !Number.isFinite(value) ? 'n/a' : value.toFixed(digits));
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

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

console.log('[dock] A fixed step at a time through every check of the dock. Headless Chrome has no real GPU: what is judged is where things are and what is drawn, not GPU time.');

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

/** Every table, in the order it was made: `{ title, rows, numbers }`. */
const tables = [];
const messages = [];
let exitCode = 0;

/** Print one check's table and keep it. */
function show(title, result) {
  tables.push({ title, rows: result.rows, numbers: result.numbers });
  console.log(`\n${title}`);
  const width = Math.max(...result.rows.map((row) => row.name.length), 4) + 2;
  for (const row of result.rows) {
    const mark = row.ok === true ? 'ok  ' : row.ok === false ? 'FAIL' : '--  ';
    console.log(`  ${mark}  ${row.name.padEnd(width)}${row.text}`);
  }
  if (result.rows.some((row) => row.ok === false)) exitCode = Math.max(exitCode, 1);
}

/**
 * Open the game at the black hole's station with these query parameters, make it ready and
 * paused, run `work(page, info)`, check the storage, and close the page again.
 */
async function withPage(context, label, params, work) {
  const url = new URL(baseUrl);
  url.searchParams.set('autostart', '1');
  url.searchParams.set('mute', '1');
  url.searchParams.set('zone', 'horizon');
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[${label}] [console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[${label}] [pageerror] ${error.stack || error.message}`));
  try {
    await page.goto(url.href, { waitUntil: 'load', timeout });
    await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
    await page.waitForTimeout(1500);
    const info = await within(page.evaluate((options) => window.__dockProbe.prepare(options), { timeout }), timeout + 120000, `${label}: getting ready`);
    if (info.error) throw new Error(`${label}: ${info.error}`);
    console.log(`\n[dock] ${label}: ${info.tier} graphics${info.calm ? ', reduced motion' : ''}; the dock's place is ${info.site ?? 'not declared'}${info.failures.length ? `; failed to build: ${info.failures.join(', ')}` : ''}`);
    await work(page, info);
    const stale = await page.evaluate(() => window.__dockProbe.storage());
    show(`${label}: storage`, { rows: [{ name: 'no key of the old name', ok: stale.length === 0, text: stale.length ? stale.join(', ') : 'none begins with "outpost."' }], numbers: {} });
  } finally {
    await page.evaluate(() => window.__dockProbe && window.__dockProbe.finish()).catch(() => {});
    await page.close();
  }
}

/** Run one check of the probe in the page and show its table. */
async function check(page, title, name, options, ms = 180000) {
  const result = await within(page.evaluate(([method, opts]) => window.__dockProbe[method](opts), [name, options ?? {}]), ms, title);
  show(title, result);
  return result;
}

/** The dock is there to be checked: installed, and its activity in the world's data. Throws (exit 2) if not. */
function needDock(label, info) {
  if (!info.installed) throw new Error(`${label}: the dock is not installed (is 'blackhole:dock' a site of src/worlds/blackhole/pack.ts, and did it build?)`);
  if (!info.wired) throw new Error(`${label}: the dock built nothing: there is no activity "blackhole.dock" in src/worlds/blackhole/places.ts`);
}

try {
  const context = await browser.newContext({ viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 });
  await context.addInitScript(installProbe);
  const has = (n) => wanted.has(n);

  /** What the dock adds to the view from the spawn, by tier: the frames with it and without it. */
  const views = {};
  /** Where a page without the dock looks. */
  const lookAt = (info) => ({ x: info.center[0] + AXIS.east, y: AXIS.y, z: info.center[1] + AXIS.south });

  /* High graphics: everything but reduced motion, and the high half of the cost. */
  if ([1, 2, 3, 4, 5, 6, 7, 8, 10].some(has)) {
    await withPage(context, 'high', { q: 'high' }, async (page, info) => {
      needDock('high', info);
      if (has(10)) {
        // First, before anything else is drawn: the programs the page holds are then the world's own.
        views.high = { with: await within(page.evaluate((to) => window.__dockProbe.view({ to }), lookAt(info)), 60000, 'the view (high)') };
        await check(page, '10 cost: what the dock links and draws (high)', 'exercise');
      }
      if (has(1)) await check(page, '1 idle', 'idle', { rate: SPIN.rate });
      if (has(2)) await check(page, '2 cast off', 'castOff');
      if (has(3)) await check(page, '3 the pull is felt', 'pull');
      if (has(4)) await check(page, '4 the spin is kept', 'spin', { timeout }, timeout + 180000);
      if (has(5)) await check(page, '5 a failed touch', 'knock');
      if (has(6)) {
        const result = await check(page, '6 a good dock', 'goodDock', {}, 300000);
        const time = result.numbers.time;
        const gold = info.medals ? info.medals[0] : null;
        if (typeof time === 'number' && gold !== null) {
          const stand = gold >= 1.25 * time && gold <= 2.5 * time;
          const next = [1.6 * time, 2.8 * time, 6 * time].map((value) => Math.round(value));
          show('6 the medals (judged, never failed)', {
            rows: [
              {
                name: 'gold against the measured docking',
                ok: null,
                text: stand
                  ? `T = ${num(time)} s; gold ${gold} s lies between 1.25 T (${num(1.25 * time)}) and 2.5 T (${num(2.5 * time)}): the medals [${info.medals.join(', ')}] stand`
                  : `T = ${num(time)} s; gold ${gold} s is ${gold < 1.25 * time ? 'under 1.25 T' : 'over 2.5 T'}: the medals in src/worlds/blackhole/places.ts are to become [${next.join(', ')}], and their comment to say MEASURED BY SCRIPT`,
              },
            ],
            numbers: { time, medals: info.medals, stand, next },
          });
        }
      }
      if (has(7)) await check(page, '7 riding, and home again', 'ride', {}, 300000);
      if (has(8)) {
        await check(page, '8 ways out: thrust away, the reset key, the fall', 'waysOut', {}, 300000);
        await check(page, '8 ways out: a quick trip and back', 'trip', { timeout }, 3 * timeout + 120000);
        await check(page, '8 hands off for 40 s', 'handsOff', {}, 300000);
        await check(page, '8 the clock run out', 'clock', {}, 300000);
        await check(page, '8 the line: from under the deck, from under the module, past the poles', 'reels', {}, 300000);
        await check(page, '8 the finale waits for a rover adrift', 'finale', { timeout }, timeout + 180000);
      }
      if (out) {
        mkdirSync(out, { recursive: true });
        if (await within(page.evaluate(() => window.__dockProbe.poseDocked()), 120000, 'the picture of a docking')) await page.screenshot({ path: join(out, 'dock-docked.png') });
        if (await within(page.evaluate(() => window.__dockProbe.poseReel()), 120000, 'the picture of a reel')) await page.screenshot({ path: join(out, 'dock-reel.png') });
        console.log(`[dock] for a person: ${join(out, 'dock-docked.png')} and ${join(out, 'dock-reel.png')}`);
      }
    });
  }

  /* Reduced motion. */
  if (has(9)) {
    await withPage(context, 'reduced motion', { q: 'high', motion: 'reduced' }, async (page, info) => {
      needDock('reduced motion', info);
      await check(page, '9 reduced motion: idle', 'idle', { rate: SPIN.calm });
      await check(page, '9 reduced motion: wait for the bar and sink', 'calm', {}, 300000);
    });
  }

  /* The cost: the same view without the dock, and both again on low graphics. */
  if (has(10)) {
    await withPage(context, 'high, without the dock', { q: 'high', skip: 'blackhole:dock' }, async (page, info) => {
      views.high.without = await within(page.evaluate((to) => window.__dockProbe.view({ to }), lookAt(info)), 60000, 'the view (high, without)');
    });
    await withPage(context, 'low', { q: 'low' }, async (page, info) => {
      needDock('low', info);
      views.low = { with: await within(page.evaluate((to) => window.__dockProbe.view({ to }), lookAt(info)), 60000, 'the view (low)') };
      await check(page, '10 cost: what the dock links and draws (low)', 'exercise');
    });
    await withPage(context, 'low, without the dock', { q: 'low', skip: 'blackhole:dock' }, async (page, info) => {
      views.low.without = await within(page.evaluate((to) => window.__dockProbe.view({ to }), lookAt(info)), 60000, 'the view (low, without)');
    });
    const rows = [];
    for (const tier of ['high', 'low']) {
      const seen = views[tier];
      // Judged in one page, the dock shown and hidden: whatever else comes and goes in the view is in both.
      const more = seen.with.calls - seen.with.hidden.calls;
      const own = seen.with.counts ? seen.with.counts.drawCalls : NaN;
      rows.push({
        name: `draw calls (${tier})`,
        ok: seen.with.parts === 3 && more <= BUDGET[tier] && own <= BUDGET[tier],
        text:
          seen.with.parts === 3
            ? `${more} more with the dock shown than hidden (${seen.with.calls} against ${seen.with.hidden.calls}); its own count is ${own}; ${BUDGET[tier]} allowed`
            : `only ${seen.with.parts} of the dock's three roots were found by name ('dock-module', 'dock-surround', 'blackhole-dock')`,
      });
      rows.push({
        name: `against a page without it (${tier})`,
        ok: null,
        text: `${seen.with.calls - seen.without.calls} more draw calls than with ?skip=blackhole:dock (${seen.with.calls} against ${seen.without.calls}: two loads, so anything else that roams the view is in this number too)`,
      });
      rows.push({
        name: `triangles (${tier})`,
        ok: null,
        text: `${seen.with.triangles - seen.with.hidden.triangles} more with the dock shown (${seen.with.counts ? seen.with.counts.triangles : 'n/a'} by its own count), ${seen.with.counts ? seen.with.counts.colliders : 'n/a'} colliders`,
      });
      rows.push({
        name: `programs (${tier})`,
        ok: seen.with.programs <= seen.without.programs,
        text: `${seen.with.programs} with the dock, ${seen.without.programs} without: ${seen.with.programs <= seen.without.programs ? 'none is the dock\'s alone' : 'the dock draws with a program its world does not have'}`,
      });
    }
    show('10 cost: looking at the dock from the spawn', { rows, numbers: { views } });
  }

  await context.close();
} catch (error) {
  console.log('[dock] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (tables.length === 0 && exitCode === 0) {
  console.log('[dock] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'dock.json');
  writeFileSync(file, JSON.stringify({ note: 'Every line of every table of scripts/dock.mjs, and the numbers each check measured.', url: baseUrl, budget: BUDGET, tables, messages }, null, 1));
  console.log(`[dock] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = tables.flatMap((table) => table.rows.filter((row) => row.ok === false).map((row) => `${table.title}: ${row.name}`));
const lines = tables.reduce((sum, table) => sum + table.rows.filter((row) => row.ok !== null).length, 0);
console.log(`\n[dock] ${plural(lines, 'line')} judged, ${failed.length} failed${failed.length ? `: ${failed.join('; ')}` : ''}`);
process.exit(exitCode);
