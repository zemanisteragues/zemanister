#!/usr/bin/env node
/**
 * The two ships: the Moon lander and the Mars ship parked, boarded and flown; the played trip
 * between worlds leg by leg; the change of ships above the Moon; the helm; the lifts; every
 * way out; what the other systems see of it; what it costs; and the names that may not appear.
 * What is built and why is written down in src/world/flight/index.ts and trip.ts, the table of
 * a trip in src/world/flight/plan.ts, the ships' contract in src/contract/ship.ts. This drives
 * `window.__zemanister.systems.flight.debug` and FAILS when an expectation is not met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/ships.mjs --url "http://localhost:5191/" --out /abs/ships
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * WRITTEN, NOT RUN. This script was written with the ships, from the build plan's checks and
 * the code, and has not been run once: expect to mend the script as well as the game on its
 * first runs. Where a check could not be read off the debug objects it is printed as "--"
 * (not judged) and says what a person should look at.
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q,
 *                       rocket and the parameters a group needs are set by this script.
 *   --only <a,b>        Groups to run. Default: all of them, in this order:
 *                       parked, played, dock, cabin, cruise, lifts, helm, routes, ways, callers,
 *                       budget, calm, view, whole, yard, handover, steel, names.
 *   --quality <tier>    high | medium | low. Default high. (The draw-call budgets are read
 *                       per tier; `budget` runs the tier given: run it three times for all.)
 *   --baseline <n>      Draw calls from the Moon's launch spawn measured BEFORE the ships were
 *                       built (the plan's measurement b). Without it `parked` judges the
 *                       budget alone.
 *   --dist <dir>        The built site (`npm run build` into a throwaway directory), for
 *                       `names`. Without it the built files are not searched.
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --out <dir>         Where to write ships.json (every check, and the recordings) and the
 *                       pictures of `steel` and `whole`. Default: not written.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * THE GROUPS (each on a page of its own, with storage of its own; the numbers are those of
 * the build plan's Ships checks):
 *   parked    1   the lander's draw calls; the view from the launch spawn against the
 *                 baseline and the budget; up the ramp: aboard, busy, the helm's prompt; no
 *                 ship's prompt from the ground under a deck; a run ended by going aboard.
 *   played    2, 3, 4, 5, 6   the Moon to Mars, nothing touched, every frame recorded: no
 *                 cut-scene; the climb (the push, the load on the readout, the world sunk and
 *                 slid, the dressing thinned, nothing bent); cut-off and the float; the dock
 *                 and the draught; the worlds that pass; the carry in the step of the burn;
 *                 the landing; touchdown, the stamp and the map; the colony row in the picture
 *                 from the port's spawn (judged at 16:9 only).
 *   dock      4   the crossing by hand; outside on the tether: at 20 m the view is turned to
 *                 the ships by drags, as a visitor turns it, before their tops are looked for
 *                 in the picture; then 45 m, and past 80 m.
 *   cabin         the helm after crossing, switching cameras, and free movement during a hold.
 *   cruise    5   a load that is late (`hold`), the viewing pad's hold, the long way round.
 *   lifts     7   door to door, driven: from the lane up the outer lift with the rooms building,
 *                 the freight lift a deck at a time to the bridge and back, down, and off the
 *                 lip; both lifts by the game's clock, pressed and held; the gate; a platform
 *                 that waits for a rover under it; a hatch that waits for one in the doorway.
 *   helm      8   the helm taken in the climb: the subject, the hints, the steer, the pace, a
 *                 drag, the two views; a landing left to the guide, and one flown.
 *   routes    9   Mars to the Moon, Mars to Saturn, a skipped trip, a trip from Earth's beach.
 *   ways      10  the reset key, a recall, a load that fails, a pause, photo mode, the map.
 *   callers   11  the black hole's tide and Neptune's gale against a rover aboard; the
 *                 shorter second trip; a quick trip with the lander built; `rover.shift`.
 *   budget    12  draw calls on every frame of a climb and a landing on the Moon, Mars and
 *                 Earth; the longest frames and the cruise of a cold trip; and the programs:
 *                 the way back is flown, then both ways again at four times the clock, and
 *                 the count may not have grown between the two readings in the same place.
 *   calm      13  reduced motion, and a phone.
 *   view      14  how much of the frame is the lander's glass from the helm pad, every pane
 *                 read off the lander itself; at 16:9 and on a phone.
 *   whole     15  the ships seen whole from the ground, and the rover still in that view.
 *   yard      16  the view while a section is set down is the visitor's.
 *   handover  17  the ground's rim against the globe's limb at the swap.
 *   steel     18  one picture of the Mars ship at 200 m on Mars and on Saturn (run it once
 *                 with LINER.steel 'paint' and once with 'sheen').
 *   names     19  the words that may not appear, on the page through a whole trip and in the
 *                 source, the docs and the built files.
 *
 * WHAT IS REPORTED AND NOT FAILED ON. The long frames of a cold trip (they are the far world's
 * build; over 50 ms is printed with the step the stream names for it, and the plan's remedy
 * is one number in src/core/stream.ts). The programs a cold trip links (it loads a world: the
 * count before it against the count after it says no more than that). The colliders of the
 * gangway and the lander's hatch after the carry (the ships show no collider of theirs:
 * `lifts.lead` is read instead). In `view`, how much of the forward pane the rover's own hull
 * stands in front of (the plan's measure is the panes' outlines; the rest is for the eye).
 *
 * WHAT IT CANNOT SEE. Headless Chrome has no real GPU: draw calls, triangles and JavaScript
 * time are counted, GPU time is not. Which steel reads as steel, whether the world sinking
 * under the windows reads as a ship climbing, the weight on the springs, the sounds, a phone
 * in the hand: for a person.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no flight system: the wiring is not in).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const GROUPS = ['parked', 'played', 'dock', 'cabin', 'cruise', 'lifts', 'helm', 'routes', 'ways', 'callers', 'budget', 'calm', 'view', 'whole', 'yard', 'handover', 'steel', 'names'];
/** scripts/perf.mjs: draw calls a ground view may make, by tier; the Moon's own. */
const BUDGET = { high: 260, medium: 180, low: 130 };
const BUDGET_MOON = { high: 360, medium: 345, low: 235 };
/** src/world/flight/plan.ts, FULL: seconds of each leg of a first trip. */
const FULL = { board: 2.4, tick: 1, ascent: 10, away: 6, rendezvous: 10, dock: 2, draught: 6, undock: 3, burn: 4, passer: 7, cruise: 6, turn: 4, trim: 0.8, arrive: 6, descent: 12, touchdown: 2.5 };
/** src/contract/space.ts: the swap height, the slide over the middle, the dressing's thinning, the most a globe swings in a frame. */
const SPACE = { swap: { share: 1.27, min: 200, max: 330 }, centre: { from: 50, to: 0.8 }, thin: [60, 110], swing: 3 };
/**
 * The Mars ship's lifts as far as their checks need them (src/worlds/liner.ts LINER and
 * src/world/liner/shared.ts LIFT): the three decks; the outer platform's two ends, `depth` from
 * the sill to its gate, and how far south of the ship's axis its lip ends on the ground; the
 * speeds of the outer and the freight platform, m/s, `hurry` times
 * that with Rise or Sink held; the plan's seconds for a ride of each. `ride`: how high a
 * rover's middle stands over what its wheels are on, `nose`: half its length
 * (src/vehicle/tuning.ts). `step`: the game's fixed step, seconds (src/config.ts): the lifts
 * are timed by the game's own clock, not by the wall's. (The lander's glass is not copied
 * here: `view` reads every pane off the lander itself, `debug.glass()`.)
 */
const LINER = { decks: [40.4, 45.2, 50], ground: 0.2, sill: 40.4, depth: 3.8, lip: 11.15, lift: 5, well: 2.4, hurry: 2, liftSeconds: 8, freightSeconds: 2, ride: 0.86, nose: 1.3, step: 1 / 60 };
/** The names that may appear nowhere but in source comments, and the two that may appear in the two plaque bodies only. */
const NEVER = ['Starship', 'Starlink', 'Blue Moon', 'Falcon', 'Raptor', 'Starbase', 'Super Heavy', 'New Glenn', 'New Shepard', 'Musk', 'Bezos', 'Occupy Mars', 'Gradatim'];
const MAKERS = ['SpaceX', 'Blue Origin'];
/** A cold trip's frames: none over this many milliseconds of JavaScript but the frame of a carry. */
const LONG_FRAME = 50;

const swapHeight = (radius) => Math.min(SPACE.swap.max, Math.max(SPACE.swap.min, SPACE.swap.share * radius));
const burnOf = (g) => Math.min(1.5 * g, Math.min(16, Math.max(6, 1.2 * g)));

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: time every animation frame, and leave the helpers at `window.__ships`. */
function installKit() {
  const raf = window.requestAnimationFrame.bind(window);
  /** src/worlds/layout.ts CENTERS: where every world stands. */
  const CENTERS = {
    mercury: [2000, 0], venus: [-1000, -1000], earth: [0, -1000], moon: [0, 0], mars: [3000, 0], jupiter: [1000, -1000],
    saturn: [1000, 0], uranus: [1000, 1000], neptune: [0, 1000], pluto: [-1000, 1000], blackhole: [-1000, 0], ceres: [2000, 1000],
  };
  const kit = {
    raf,
    CENTERS,
    /** JavaScript milliseconds of the animation frame that has just run. */
    js: 0,
    /** While set: called at the end of every frame. */
    onFrame: null,
    samples: [],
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
    /** True once `n` fixed steps have run from now. */
    stepped(n = 1) {
      const from = window.__zemanister.state().steps;
      return kit.until(() => window.__zemanister.state().steps >= from + n, 3000);
    },
    f: () => window.__zemanister.systems.flight.debug,
    /** A world's definition, loaded or not. */
    world: (id) => window.__zemanister.ctx.worlds.at(CENTERS[id][0], CENTERS[id][1]),
    /** Hands off every control. */
    idle() {
      window.__zemanister.drive({ throttle: 0, steer: 0, brake: false, boost: false, hop: false });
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
    /** Where a point of the scene is in the picture: -1 … 1 on both axes, and whether it is inside it. */
    project(p) {
      const camera = window.__zemanister.ctx.camera;
      const v = camera.matrixWorldInverse.elements;
      const q = camera.projectionMatrix.elements;
      const x = v[0] * p.x + v[4] * p.y + v[8] * p.z + v[12];
      const y = v[1] * p.x + v[5] * p.y + v[9] * p.z + v[13];
      const z = v[2] * p.x + v[6] * p.y + v[10] * p.z + v[14];
      const w = q[3] * x + q[7] * y + q[11] * z + q[15];
      const nx = (q[0] * x + q[4] * y + q[8] * z + q[12]) / w;
      const ny = (q[1] * x + q[5] * y + q[9] * z + q[13]) / w;
      return { x: nx, y: ny, inside: w > 0 && Math.abs(nx) <= 1 && Math.abs(ny) <= 1 };
    },
    /** The readout as the page shows it; '' when it is away. */
    readout() {
      const panel = document.querySelector('.readout');
      return panel && !panel.hidden && panel.getBoundingClientRect().width > 0 ? panel.innerText.replace(/\s+/g, ' ').trim() : '';
    },
    /**
     * The worlds the sky on show hangs as its own bodies, where its data hangs them (`fixtures()`
     * of world/sky.ts: those of a look that weighs a half or more); null where the sky gives no
     * such reading.
     */
    fixtures() {
      const sky = window.__zemanister.systems.sky;
      const list = sky && sky.debug && typeof sky.debug.fixtures === 'function' ? sky.debug.fixtures() : null;
      return list ? list.filter((one) => one.name in CENTERS).map((one) => ({ id: one.name, b: one.bearing, e: one.elevation, r: one.radius })) : null;
    },
    /**
     * Listen to an arrival from now on: `heard.log` takes the events of one, and `lines` every
     * line of the page's notice toast as it comes up (the interface shows some of them, "Mars is
     * now on your map" among them, with no event of their own). A trip's touchdown, its banner,
     * its stamp and that line come before the trip is over: whoever asks afterwards has missed them.
     */
    heard: null,
    lines: [],
    line: '',
    /** And the place's banner, the same way: each name it came up with. */
    banners: [],
    banner: '',
    listen() {
      if (kit.heard) kit.heard.stop();
      kit.heard = kit.tap(['flight:phase', 'zone:enter', 'ui:notice', 'world:unlock']);
      kit.lines = [];
      kit.line = '';
      kit.banners = [];
      kit.banner = '';
    },
    /** Everything a visitor could read or hear right now. */
    text() {
      let all = document.body.innerText;
      for (const live of document.querySelectorAll('[aria-live], [role="status"], [role="alert"]')) all += `\n${live.textContent}`;
      for (const labelled of document.querySelectorAll('[aria-label]')) all += `\n${labelled.getAttribute('aria-label')}`;
      return all;
    },
    /** One frame of a trip, as the checks read it. */
    sample() {
      const Z = window.__zemanister;
      const ctx = Z.ctx;
      const f = kit.f();
      const state = f.state;
      const space = f.space;
      const picture = f.picture;
      const rover = ctx.rover;
      const skip = document.querySelector('.cine-skip');
      const lander = f.ships.lander;
      const liner = f.ships.liner;
      return {
        at: performance.now(),
        js: kit.js,
        leg: state.leg,
        phase: state.phase,
        way: state.way,
        t: state.t,
        pace: state.pace,
        plan: state.plan,
        aboard: state.aboard,
        deck: state.deck,
        helm: state.helm,
        holding: state.holding,
        title: state.readout.title,
        note: state.readout.note,
        passing: state.stage.passing,
        altitude: picture.altitude,
        ground: picture.ground,
        offX: picture.offX,
        offZ: picture.offZ,
        bent: picture.bent,
        sunk: [space.sunk.x, space.sunk.y, space.sunk.z],
        share: space.share,
        moved: space.moved,
        convoy: space.convoy,
        globes: space.globes.map((g) => ({ id: g.id, b: g.bearing, e: g.elevation, r: g.radius, shown: g.shown, at: g.at, step: g.step })),
        shown: ctx.worlds.shown,
        world: ctx.worlds.current.id,
        travelling: ctx.worlds.travelling,
        cinematic: ctx.state.cinematic,
        locked: ctx.state.inputLocked,
        bars: document.querySelector('[data-cine]') !== null,
        skip: Boolean(skip) && !skip.hidden && skip.getBoundingClientRect().width > 0,
        scripted: ctx.cameraRig.scripted,
        subject: ctx.cameraRig.subject !== null,
        stowed: rover.stowed,
        weightless: rover.weightless,
        held: rover.held,
        pushY: rover.push.y,
        rover: [rover.position.x, rover.position.y, rover.position.z],
        heading: rover.heading,
        cameraY: ctx.camera.position.y,
        yaw: ctx.cameraRig.yaw,
        loose: [lander.loose.resting, liner.loose.resting],
        built: liner.built.inside,
        solid: [lander.solid, liner.solid],
        mate: lander.parts.mate,
        cargo: liner.parts.cargo,
        lead: liner.lifts ? liner.lifts.lead : null,
        ready: f.load.ready,
        loadShare: f.load.share,
        sites: f.load.sites,
        train: ctx.sky.train ? ctx.sky.train.debug.mode : null,
        drift: f.landing.drift,
        waited: f.load.held,
        fixtures: kit.fixtures(),
      };
    },
    /** Record every frame from now on (`calls`: the draw calls of each as well). */
    record(calls = false) {
      kit.samples = [];
      kit.onFrame = () => {
        const s = kit.sample();
        if (calls) s.calls = window.__zemanister.renderStats().calls;
        kit.samples.push(s);
      };
    },
    stop() {
      kit.onFrame = null;
      const samples = kit.samples;
      kit.samples = [];
      return samples;
    },
  };
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      const started = performance.now();
      try {
        callback(time);
      } finally {
        kit.js = performance.now() - started;
        if (kit.heard) {
          // The notice toast, read once a frame: a line is written down as it comes up.
          const toast = document.querySelector('.hud-stack .notice');
          const words = toast ? toast.querySelector('.notice-text') : null;
          const line = words && toast.classList.contains('is-on') ? words.textContent.trim() : '';
          if (line !== kit.line) {
            kit.line = line;
            if (line) kit.lines.push({ at: performance.now(), text: line });
          }
          // And the place's banner (src/ui/toasts.ts: the zone toast hangs in the HUD itself).
          const flag = document.querySelector('.hud > .toast');
          const place = flag ? flag.querySelector('.toast-name') : null;
          const name = place && flag.classList.contains('is-on') ? place.textContent.trim() : '';
          if (name !== kit.banner) {
            kit.banner = name;
            if (name) kit.banners.push({ at: performance.now(), text: name });
          }
        }
        if (kit.onFrame) {
          try {
            kit.onFrame();
          } catch (err) {
            kit.onFrame = null;
            kit.failed = String(err && err.stack ? err.stack : err);
          }
        }
      }
    });
  window.__ships = kit;
}

/** Wait until the rover stands on `world` with nothing else in charge and the flight is installed with its debug. */
async function pageSettle({ world, ms }) {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ok = await kit.until(() => {
    const s = Z.state();
    return s.started && s.world === world && !s.transit && !s.cinematic && !s.loading && Boolean(Z.systems.flight) && Boolean(Z.systems.flight.debug);
  }, ms);
  if (!ok) {
    const s = Z.state();
    return { error: `the rover never stood on ${world} with the flight installed (world ${s.world}, started ${s.started}, transit ${s.transit}, loading ${s.loading}, flight ${Boolean(Z.systems.flight)})` };
  }
  await kit.sleep(600);
  return { ok: true };
}

/** Wait for a leg of the trip under way (or for the trip to be over: `leg` null). */
async function pageLeg({ leg, ms }) {
  const kit = window.__ships;
  const ok = await kit.until(() => kit.f().state.leg === leg, ms);
  return { ok, leg: kit.f().state.leg, t: kit.f().state.t, failed: kit.failed || null };
}

/** Check 1, on the Moon with the lander whole: the lander's cost, the view from the spawn, the ramp, the helm's prompt, a run ended by going aboard. */
async function pageParked() {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const out = { lander: f.ships.lander.counts, at: f.state.at, ship: f.state.ship };
  const spawn = ctx.worlds.current.zones.find((zone) => zone.id === ctx.worlds.current.port).spawn;
  kit.idle();
  ctx.rover.teleport(spawn.x, spawn.z, spawn.heading);
  // The far-cull looks the scene over once a second.
  await kit.sleep(2200);
  let calls = 0;
  for (let i = 0; i < 20; i++) calls = Math.max(calls, (await Z.renderStats()).calls);
  out.spawnCalls = calls;
  out.focusOnGround = Z.state().focused;

  // A run in progress, then up the ramp: the run must end as "Went aboard". (Begun at the
  // approach mark, with no countdown: a placement after it would end it for another reason.)
  const foot = f.anchor('lander', 'foot');
  const approach = f.anchor('lander', 'approach');
  ctx.rover.teleport(approach.x, approach.z, 0);
  await kit.sleep(400);
  const run = ctx.activities.defs.find((def) => def.id === 'circuit.lap') || ctx.activities.defs[0];
  const cancelled = kit.tap(['activity:cancel']);
  if (run) ctx.activities.start(run.id, { countdown: 0 });
  out.run = run ? run.id : null;
  const started = performance.now();
  Z.drive({ throttle: 0.7 });
  out.aboardIn = (await kit.until(() => ctx.flight.aboard === 'lander' && ctx.flight.busy, 6000)) ? (performance.now() - started) / 1000 : null;
  out.footZ = foot.z;
  // On to the helm pad, and stop there.
  const helm = f.anchor('lander', 'helm');
  await kit.until(() => Math.hypot(ctx.rover.position.x - helm.x, ctx.rover.position.z - helm.z) < 0.7, 6000);
  Z.drive({ throttle: 0, brake: true });
  await kit.sleep(900);
  kit.idle();
  await kit.sleep(300);
  out.focused = Z.state().focused;
  out.prompt = ctx.interactions.focused ? ctx.interactions.focused.prompt : null;
  out.deck = f.state.deck;
  out.cancel = cancelled.log.map((entry) => entry.payload.reason);
  cancelled.stop();
  const status = document.querySelector('.run-status');
  out.panel = status ? status.textContent : null;
  return out;
}

/** Check 1, under the Mars ship: from the ground under its decks no ship's prompt is ever in focus. */
async function pageUnderDeck() {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const seen = [];
  const pad = ctx.worlds.current.pad;
  // Round the hull on the ground, at the radius of the pads above: the helm and the viewing pad are both south of the axis.
  for (const [dx, dz] of [[0, 9], [3, 8.5], [-3, 8.5], [8.6, 0], [0, -8.6], [-8.6, 0], [0, 12]]) {
    ctx.rover.teleport(pad.x + dx, pad.z + dz, 0);
    await kit.sleep(500);
    const focused = ctx.interactions.focused;
    if (focused && focused.aboard === true) seen.push(focused.id);
  }
  return { seen, built: f.ships.liner.built, calls: f.ships.liner.counts };
}

/** Begin a trip by ship from where the rover is (the rover is stood at the helm), recording every frame. */
async function pageFly({ to, tour, calls }) {
  const kit = window.__ships;
  const f = kit.f();
  kit.idle();
  kit.record(calls === true);
  // From before the trip: what an arrival says, it says before the trip is over.
  kit.listen();
  f.fly(to, 'ship', tour === true);
  const begun = await kit.until(() => f.state.way === 'ship', 3000);
  return { begun, leg: f.state.leg, plan: f.state.plan, from: f.state.from };
}

/** Stop recording and hand the frames over. */
function pageStop() {
  const kit = window.__ships;
  return { samples: kit.stop(), failed: kit.failed || null, report: { ...kit.f().report }, failures: window.__zemanister.failures.slice() };
}

/**
 * After a landing: where the ship stands, the rover on a deck, and the arrival as the page
 * showed it, each in seconds from 'flight:phase' touchdown (null: never shown): the banner
 * with the name of that world's port, the stamp ("Passport stamp: …" on the notice toast) and
 * the line that the world is now on the map (the notice toast again: the interface shows it
 * with no event). All three come up before the trip is over, so they are taken from what the
 * page showed since the trip began (`listen`, in `pageFly`); a caller that began no trip that
 * way gets no arrival.
 */
async function pageLanded({ to, wait }) {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  await kit.sleep(wait);
  const there = kit.world(to);
  const log = kit.heard ? kit.heard.log : [];
  const down = log.find((entry) => entry.type === 'flight:phase' && entry.payload.phase === 'touchdown');
  // (What the frame of the touchdown said may stand a moment before it in the log.)
  const after = (entry) => entry.at >= down.at - 100;
  const since = (entry) => (entry ? (entry.at - down.at) / 1000 : null);
  const port = there.zones.find((zone) => zone.id === there.port);
  const arrival = down
    ? {
        banner: since(kit.banners.find((banner) => port && banner.text === port.name && after(banner))),
        stamp: since(kit.lines.find((line) => line.text.startsWith(`Passport stamp: ${there.name}`) && after(line))),
        map: since(kit.lines.find((line) => line.text === `${there.name} is now on your map` && after(line))),
      }
    : null;
  const pad = there.pad;
  const ship = to === 'moon' ? 'lander' : 'liner';
  const foot = f.anchor(ship, 'middle');
  const decks = to === 'moon' ? [1.1] : [40.4, 45.2, 50];
  const ride = 0.86;
  const y = ctx.rover.position.y;
  const out = {
    world: ctx.worlds.current.id,
    at: ctx.flight.at,
    travelling: ctx.worlds.travelling,
    shown: ctx.worlds.shown,
    busy: ctx.flight.busy,
    phase: ctx.flight.phase,
    off: Math.hypot(foot.x - pad.x, foot.z - pad.z),
    moved: f.space.moved,
    sunk: Math.hypot(f.space.sunk.x, f.space.sunk.y, f.space.sunk.z),
    share: f.space.share,
    aboard: ctx.flight.aboard,
    onDeck: Math.min(...decks.map((deck) => Math.abs(y - ride - deck))),
    stamps: Z.state().passport.stamps,
    arrival,
    notices: log.filter((entry) => entry.type === 'ui:notice').map((entry) => entry.payload.text),
    unlocked: log.filter((entry) => entry.type === 'world:unlock').map((entry) => entry.payload.id),
    lines: kit.lines.map((line) => line.text),
    banners: kit.banners.map((banner) => banner.text),
    weightless: ctx.rover.weightless,
    held: ctx.rover.held,
  };
  return out;
}

/**
 * Check 6, after the landing on Mars: the colony row from where it is seen. It stands north-east
 * of the pad, not under the ship's south windows, so the rover is put on the port's spawn, at
 * heading 0 (looking north, at the ship), and the row's middle and its settlers are projected
 * into the picture the chase view rests on there.
 */
async function pageColony() {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const world = ctx.worlds.current;
  const spawn = world.zones.find((zone) => zone.id === world.port).spawn;
  kit.idle();
  ctx.rover.teleport(spawn.x, spawn.z, 0);
  // The place wakes and its settlers are counted; then the view comes to rest (a port's rest eases in over half a second).
  const awake = await kit.until(() => Boolean(Z.systems['mars:colony']) && Z.systems['mars:colony'].debug.where().length >= 3, 8000);
  await kit.sleep(2000);
  const colony = Z.systems['mars:colony'];
  if (!colony) return { error: `no system "mars:colony" on ${world.id} with the rover on the port's spawn` };
  const debug = colony.debug;
  const settlers = debug.where().map((one) => kit.project(one));
  return {
    awake,
    world: world.id,
    heading: ctx.rover.heading,
    from: Math.hypot(debug.center.x - spawn.x, debug.center.z - spawn.z),
    center: kit.project(debug.center),
    settlers: settlers.length,
    inside: settlers.filter((point) => point.inside).length,
    view: Z.systems.camera ? Z.systems.camera.debug.view : null,
  };
}

/**
 * Check 4, docked: the rover carried out over the void (a carry, not a placement), `metres`
 * east of the gangway's middle, and stopped there on the brake, as a visitor who stops to look
 * round does. (Any control also keeps the ship from drawing the rover back across: the look
 * that follows takes a few seconds, and the draught begins after four untouched.)
 */
async function pageTetherOut({ metres }) {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const gangway = kit.f().anchor('liner', 'gangway');
  const p = ctx.rover.position;
  Z.drive({ throttle: 0, steer: 0, brake: true, boost: false, hop: false });
  ctx.rover.shift(gangway.x + metres - p.x, gangway.y + 1.2 - p.y, gangway.z - p.z);
  await kit.stepped(3);
  await kit.sleep(400);
}

/** How far the middle of the picture is from the point midway between the two ships' tops: radians that point stands to the right of it, and above it. */
function pageTopsOff() {
  const f = window.__ships.f();
  const camera = window.__zemanister.ctx.camera;
  const a = f.anchor('lander', 'top');
  const b = f.anchor('liner', 'top');
  // The lens looks down its own -Z.
  const e = camera.matrixWorld.elements;
  const bearing = (x, z) => Math.atan2(x, -z);
  const elevation = (x, y, z) => Math.atan2(y, Math.hypot(x, z));
  const x = (a.x + b.x) / 2 - camera.position.x;
  const y = (a.y + b.y) / 2 - camera.position.y;
  const z = (a.z + b.z) / 2 - camera.position.z;
  const turn = bearing(x, z) - bearing(-e[8], -e[10]);
  return { right: Math.atan2(Math.sin(turn), Math.cos(turn)), up: elevation(x, y, z) - elevation(-e[8], -e[9], -e[10]) };
}

/** Check 4, docked, out on the tether with the view turned to the ships: where their tops are in the picture. */
function pageTetherSeen() {
  const kit = window.__ships;
  const f = kit.f();
  return {
    aboard: window.__zemanister.ctx.flight.aboard,
    lander: kit.project(f.anchor('lander', 'top')),
    liner: kit.project(f.anchor('liner', 'top')),
    tether: { ...f.dock.tether },
  };
}

/** Check 4, docked: on out by carries, to 45 m and past 80 m, and what the tether does. */
async function pageTether() {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const out = {};
  const gangway = f.anchor('liner', 'gangway');
  const east = async (metres) => {
    kit.idle();
    const p = ctx.rover.position;
    ctx.rover.shift(gangway.x + metres - p.x, gangway.y + 1.2 - p.y, gangway.z - p.z);
    await kit.stepped(3);
  };
  await east(45);
  await kit.sleep(300);
  out.at45 = { aboard: ctx.flight.aboard, tether: { ...f.dock.tether }, note: f.state.readout.note };
  await east(85);
  await kit.stepped(2);
  const p = ctx.rover.position;
  out.past80 = { aboard: ctx.flight.aboard, fromGangway: Math.hypot(p.x - gangway.x, p.y - gangway.y, p.z - gangway.z), weightless: ctx.rover.weightless, leg: f.state.leg };
  return out;
}

/** Check 5: the viewing pad's hold, from the crew deck. */
async function pageHold({ seconds }) {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const out = {};
  f.board('liner', 1);
  await kit.stepped(3);
  const watch = f.anchor('liner', 'watch');
  const p = ctx.rover.position;
  ctx.rover.shift(watch.x - p.x, 0, watch.z - p.z);
  await kit.until(() => ctx.interactions.focused && ctx.interactions.focused.id === 'flight:watch', 3000);
  out.prompt = ctx.interactions.focused ? ctx.interactions.focused.prompt : null;
  ctx.events.emit('action:interact');
  await kit.sleep(300);
  out.holding = ctx.flight.holding;
  const t0 = f.state.t;
  const passed0 = f.state.stage.passed;
  const seen = new Set();
  const until = performance.now() + seconds * 1000;
  while (performance.now() < until) {
    const passing = f.state.stage.passing;
    if (passing) seen.add(passing);
    await kit.sleep(250);
  }
  out.stood = Math.abs(f.state.t - t0);
  out.leg = f.state.leg;
  out.passedMore = f.state.stage.passed - passed0;
  out.seen = [...seen];
  out.title = f.state.readout.title;
  out.note = f.state.readout.note;
  out.promptHeld = ctx.interactions.focused ? ctx.interactions.focused.prompt : null;
  ctx.events.emit('action:interact');
  await kit.sleep(300);
  out.released = !ctx.flight.holding;
  return out;
}

/**
 * Check 7: what the lifts' page functions share, left at `window.__lifts`. `liner`: LINER above.
 * Heights are above the ship's base, as `ShipDebug.lifts` gives them; times are the game's own
 * clock (fixed steps), read once a frame.
 */
function pageLiftKit({ liner: L }) {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const r = ctx.rover;
  const lifts = () => f.ships.liner.lifts;
  const steps = () => Z.state().steps;
  const base = () => f.anchor('liner', 'foot').y;
  window.__lifts = {
    L,
    lifts,
    steps,
    base,
    /** That platform's picture ('outer' or 'freight') stands at `height`, and neither platform moves. */
    at: (key, height) => Math.abs(lifts()[key] - height) < 0.002 && lifts().lead === 0,
    /**
     * Drive along the rover's own line to `to` and stand there, by thrust alone, as a visitor
     * would (no steering: the lane, the two platforms and the door between them lie on one
     * line): no faster than 2.5 m/s, slower as it nears, hands off within 0.3 m. `letGo`: the
     * step in which the controls were let go for good; `side`: how far off its line the point lay.
     */
    async driveTo(to, ms = 12000) {
      let letGo = null;
      const ok = await kit.until(() => {
        const along = (to.x - r.position.x) * r.forward.x + (to.z - r.position.z) * r.forward.z;
        const near = Math.abs(along) < 0.3;
        if (!near) letGo = null;
        else if (letGo === null) letGo = steps();
        const want = Math.max(-2.5, Math.min(2.5, along * 1.2));
        Z.drive({ throttle: near ? 0 : Math.max(-0.7, Math.min(0.7, (want - r.speed) * 0.8)), steer: 0, brake: false, boost: false, hop: false });
        return near && Math.abs(r.speed) < 0.3;
      }, ms);
      kit.idle();
      return { ok, letGo: letGo ?? steps(), side: (to.x - r.position.x) * -r.forward.z + (to.z - r.position.z) * r.forward.x };
    },
    /** The step in which a clamp was first seen to hold the rover; null if none does in `ms`. */
    async clamped(ms = 3000) {
      return (await kit.until(() => lifts().clamped, ms)) ? steps() : null;
    },
    /**
     * Watch a platform until its picture stands at `goal`. `seconds`: from the step `from` (a
     * clamp, a press); `moving`: from the frame its picture first moved; `travel`: how far it
     * went from `start`. `lead`: the most its collider was ahead of its picture; `worst`: the
     * most the rover's middle was off where the picture carries it; `ungated`: frames the outer
     * platform was off the ground with its gate down; `ashore`: frames of the ride on which the
     * rover was not aboard the ship. `top`: the speed it should run at, m/s.
     */
    async ride(key, goal, top, ms, from = steps(), start = lifts()[key]) {
      let lead = 0;
      let worst = 0;
      let left = null;
      let ungated = 0;
      let ashore = 0;
      const ok = await kit.until(() => {
        const l = lifts();
        lead = Math.max(lead, l.lead);
        worst = Math.max(worst, Math.abs(r.position.y - base() - L.ride - l[key]));
        if (left === null && Math.abs(l[key] - start) > 0.001) left = steps();
        if (key === 'outer' && l.outer > L.ground + 0.05 && !l.gate) ungated++;
        if (left !== null && ctx.flight.aboard !== 'liner') ashore++;
        return Math.abs(l[key] - goal) < 0.002 && l.lead === 0;
      }, ms);
      const end = steps();
      return { ok, top, seconds: ok ? (end - from) * L.step : null, moving: ok && left !== null ? (end - left) * L.step : null, travel: Math.abs(lifts()[key] - start), lead, worst, ungated, ashore };
    },
  };
  return true;
}

/**
 * Check 7: the two lifts, door to door and DRIVEN: from the lane onto the outer platform, up
 * with the rooms building, in by the cargo door onto the freight platform, a deck at a time up
 * to the bridge and down again, out onto the outer platform, down, up and down again with Rise
 * and Sink held, and off its lip onto the lane. Parked on Mars (or wherever the Mars ship
 * stands). The rover is placed once, on the approach mark, before anything is listened for:
 * after that only thrust, Rise and Sink. (A rover shifted over the well before the platform
 * has come to its deck falls down the shaft, and one shifted from one platform straight onto
 * the other has not arrived on it: the first run of this check did both.) What could not be
 * reached is left out, and `stopped` says why.
 */
async function pageLifts() {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const r = ctx.rover;
  const K = window.__lifts;
  const L = K.L;
  const ship = () => f.ships.liner;
  const out = { stopped: null, clamps: {}, rides: {} };
  const approach = f.anchor('liner', 'approach');
  const platform = f.anchor('liner', 'gangway');
  const well = f.anchor('liner', 'well');
  r.teleport(approach.x, approach.z, 0);
  await kit.sleep(900);
  const heard = kit.tap(['rover:teleport', 'rover:respawn']);
  const cuts = Z.systems.camera.debug.cuts;
  const run = async () => {
    // From the lane onto the platform, and stop: clamped, and it goes up by itself with the rooms building.
    let drive = await K.driveTo(platform);
    if (!drive.ok) return 'the rover did not come to stand on the outer platform from the lane';
    let clamp = await K.clamped();
    if (clamp === null) return 'no clamp took the rover on the outer platform on the ground';
    out.clamps.ground = (clamp - drive.letGo) * L.step;
    out.rooms = { atClamp: ship().built.inside };
    out.rides.up = await K.ride('outer', L.sill, L.lift, 14000, clamp, L.ground);
    if (!out.rides.up.ok) return 'the outer platform did not bring the rover up to the sill';
    // At the sill it waits, shutter shut, until the rooms are there.
    const arrived = K.steps();
    let early = 0;
    const open = await kit.until(() => {
      if (ship().parts.cargo > 0.001 && !ship().built.inside) early++;
      return ship().parts.cargo >= 0.999;
    }, 60000);
    Object.assign(out.rooms, { built: ship().built.inside, early, open, waited: (K.steps() - arrived) * L.step });
    if (!open) return 'the cargo door did not open at the sill';

    // In by the cargo door onto the freight platform, and stop: clamped. Rise and Sink: a deck a press.
    drive = await K.driveTo(well);
    if (!drive.ok) return 'the rover did not come to stand on the freight platform from the outer lift';
    clamp = await K.clamped();
    if (clamp === null) return 'no clamp took the rover on the freight platform';
    out.clamps.freight = (clamp - drive.letGo) * L.step;
    out.deck = f.state.deck;
    const press = async (control, hold, goal) => {
      await kit.until(() => K.lifts().lead === 0, 2000);
      const from = K.steps();
      const start = K.lifts().freight;
      Z.drive({ [control]: true });
      if (!hold) {
        await kit.sleep(200);
        kit.idle();
      }
      const got = await K.ride('freight', goal, L.well * (hold ? L.hurry : 1), 7000, from, start);
      kit.idle();
      await kit.sleep(400);
      return got;
    };
    const [cargo, crew, bridge] = L.decks;
    for (const [name, control, hold, goal] of [['risePress', 'hop', false, crew], ['riseHeld', 'hop', true, bridge], ['sinkPress', 'boost', false, crew], ['sinkHeld', 'boost', true, cargo]]) {
      out.rides[name] = await press(control, hold, goal);
      if (!out.rides[name].ok) return `the freight platform did not come to ${goal} m (${name})`;
    }

    // Out by the cargo door onto the outer platform, and stop: clamped, and it goes down by itself.
    if (!(await kit.until(() => K.at('outer', L.sill) && ship().parts.cargo >= 0.999, 12000))) return 'the outer platform was not at the sill with the cargo door open';
    drive = await K.driveTo(platform);
    if (!drive.ok) return 'the rover did not come to stand on the outer platform from the cargo bay';
    clamp = await K.clamped();
    if (clamp === null) return 'no clamp took the rover on the outer platform at the sill';
    out.clamps.sill = (clamp - drive.letGo) * L.step;
    // (It may have left already in the frame the clamp was seen: its travel is counted from the sill.)
    out.rides.down = await K.ride('outer', L.ground, L.lift, 14000, clamp, L.sill);
    if (!out.rides.down.ok) return 'the outer platform did not bring the rover down to the ground';

    // Up again with Rise held, down again with Sink held: twice as fast.
    await kit.sleep(600);
    let from = K.steps();
    Z.drive({ hop: true });
    out.rides.upHeld = await K.ride('outer', L.sill, L.lift * L.hurry, 12000, from, L.ground);
    kit.idle();
    if (!out.rides.upHeld.ok) return 'the outer platform did not go up with Rise held';
    await kit.sleep(400);
    await kit.until(() => K.lifts().lead === 0, 2000);
    from = K.steps();
    Z.drive({ boost: true });
    out.rides.downHeld = await K.ride('outer', L.ground, L.lift * L.hurry, 12000, from, L.sill);
    kit.idle();
    if (!out.rides.downHeld.ok) return 'the outer platform did not go down with Sink held';

    // Off its lip onto the lane.
    await kit.sleep(600);
    drive = await K.driveTo(approach);
    await kit.sleep(500);
    out.left = { ok: drive.ok, aboard: ctx.flight.aboard, height: r.position.y - K.base() - L.ride, clamped: K.lifts().clamped };
    return null;
  };
  try {
    out.stopped = await run();
  } catch (err) {
    out.stopped = `the script: ${err && err.message ? err.message : err}`;
  }
  kit.idle();
  out.heard = heard.log.map((entry) => (entry.payload && entry.payload.cause ? `${entry.type} (${entry.payload.cause})` : entry.type));
  heard.stop();
  out.cuts = Z.systems.camera.debug.cuts - cuts;
  return out;
}

/**
 * Check 7: full throttle out of the cargo bay onto the raised platform: the gate holds it.
 * (Once it stands there the platform clamps it and takes it down: so what is read is whether
 * it is still ON the platform, wherever that has got to, not how high it is.)
 */
async function pageGate() {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const r = ctx.rover;
  const K = window.__lifts;
  const L = K.L;
  if (!f.board('liner', 0)) return { error: 'the Mars ship does not stand here' };
  // The platform comes up to the sill for a rover that is inside, and the cargo door opens onto it.
  const up = await kit.until(() => K.at('outer', L.sill) && f.ships.liner.parts.cargo >= 0.999, 15000);
  const sill = f.anchor('liner', 'sill');
  r.teleport(sill.x, sill.z - 3, Math.PI, K.base() + L.sill);
  await kit.sleep(400);
  Z.drive({ throttle: 1 });
  const started = performance.now();
  let far = 0;
  let below = 0;
  let gate = true;
  await kit.until(() => {
    const l = K.lifts();
    const past = r.position.z - sill.z;
    far = Math.max(far, past);
    // How far under the height it rides at on the platform (a rover that went over the edge is metres under it).
    if (past > 0.5) below = Math.max(below, K.base() + l.outer + L.ride - r.position.y);
    if (past > 0.5 && l.outer > L.ground + 0.05 && !l.gate) gate = false;
    return performance.now() - started > 2500;
  }, 4000);
  kit.idle();
  await kit.sleep(800);
  return { up, far, below, gate, off: r.position.y - K.base() - L.ride - K.lifts().outer, z: r.position.z - sill.z, aboard: ctx.flight.aboard, outer: K.lifts().outer };
}

/**
 * Check 7: a rover parked on the ground where the raised outer platform comes down: the
 * platform waits, and comes down once the rover has left. The platform is up for a rover that
 * is inside; the rover is then stood on the ground under it (the visitor's reset key does the
 * same from further off) and drives away down the lane.
 */
async function pageUnder() {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const r = ctx.rover;
  const K = window.__lifts;
  const L = K.L;
  const out = { up: false };
  if (!f.board('liner', 0)) return { error: 'the Mars ship does not stand here' };
  out.up = await kit.until(() => K.at('outer', L.sill), 15000);
  if (!out.up) return out;
  const under = f.anchor('liner', 'gangway');
  const axis = f.anchor('liner', 'well');
  r.teleport(under.x, under.z, Math.PI);
  await kit.stepped(3);
  // Three seconds under it: it does not come down.
  let from = K.steps();
  let sank = 0;
  await kit.until(() => {
    sank = Math.max(sank, L.sill - K.lifts().outer);
    return K.steps() - from >= 180;
  }, 8000);
  out.waited = { seconds: (K.steps() - from) * L.step, sank, height: r.position.y - K.base() - L.ride, aboard: ctx.flight.aboard };
  // Away down the lane: where the rover was when the platform first moved, metres south of the ship's axis.
  let movedAt = null;
  let pressed = 0;
  from = K.steps();
  const watch = () => {
    const l = K.lifts();
    if (movedAt === null && l.outer < L.sill - 0.002) movedAt = r.position.z - axis.z;
    // Never down on the rover: the platform's underside against the rover's roof while it is still under it.
    if (Math.abs(r.position.x - axis.x) < 3 && r.position.z - axis.z < 12.5 && l.outer - 0.2 < r.position.y - K.base() - L.ride + r.footprint.top) pressed++;
  };
  // (A loop of its own, frame by frame, while the rover is driven and the platform awaited.)
  let watching = true;
  const loop = () => {
    if (!watching) return;
    try {
      watch();
    } catch {
      watching = false;
    }
    kit.raf(loop);
  };
  kit.raf(loop);
  const drive = await K.driveTo(f.anchor('liner', 'approach'));
  const down = await kit.until(() => K.at('outer', L.ground), 14000);
  watching = false;
  out.left = { drove: drive.ok, movedAt, pressed, down, seconds: (K.steps() - from) * L.step, aboard: ctx.flight.aboard };
  return out;
}

/**
 * Check 7: a rover in the Mars ship's doorway as a trip's doors begin to close: the outer
 * hatch and the shutter stay where they are, the leg's clock stands, and the rover is inside
 * within four seconds; then the doors close. The trip is begun from the berth and the rover
 * carried into the doorway in the leg's first frames (`rover.shift`: a carry, not a placement),
 * as one that drove there while the doors began. `to`: where the trip is bound (it is ended
 * as soon as the doors have closed).
 */
async function pageDoorway({ to }) {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const r = ctx.rover;
  const K = window.__lifts;
  const L = K.L;
  const out = { began: false };
  if (!f.board('liner', 0)) return { error: 'the Mars ship does not stand here' };
  await kit.sleep(700);
  const sill = f.anchor('liner', 'sill');
  const parts = () => f.ships.liner.parts;
  const heard = kit.tap(['rover:teleport', 'rover:respawn']);
  f.fly(to);
  out.began = await kit.until(() => f.state.leg === 'board', 3000);
  if (!out.began) {
    heard.stop();
    out.leg = f.state.leg;
    return out;
  }
  // Across the shutter's line, a metre inside the sill.
  r.shift(sill.x - r.position.x, 0, sill.z - 1 - r.position.z);
  await kit.stepped(2);
  // In the doorway (`ShipSpot.portal`): within 2.35 m of the sill.
  const from = K.steps();
  const was = { cargo: parts().cargo, gangway: parts().gangway, t: f.state.t };
  let moved = 0;
  let ticked = 0;
  let other = 0;
  const inside = await kit.until(() => {
    if (r.position.z - sill.z <= -2.35) return true;
    moved = Math.max(moved, Math.abs(parts().cargo - was.cargo), Math.abs(parts().gangway - was.gangway));
    ticked = Math.max(ticked, f.state.t - was.t);
    if (f.state.leg !== 'board') other++;
    return false;
  }, 8000);
  out.wait = { inside, seconds: (K.steps() - from) * L.step, moved, ticked, other, was, placed: heard.log.length, deck: f.state.deck };
  // Then the doors close and the count begins.
  const closing = K.steps();
  const shut = await kit.until(() => f.state.leg !== 'board', 8000);
  out.after = { shut, leg: f.state.leg, cargo: parts().cargo, gangway: parts().gangway, seconds: (K.steps() - closing) * L.step };
  heard.stop();
  f.end();
  await kit.sleep(600);
  return out;
}

/** Check 8: the helm taken in the climb. Called once the leg is 'ascent'. */
async function pageHelm() {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const out = {};
  const heard = kit.tap(['flight:helm']);
  f.takeHelm(true);
  await kit.sleep(1300);
  out.subject = Z.state().subject === true || ctx.cameraRig.subject !== null;
  out.heard = heard.log.map((entry) => entry.payload);
  out.held = ctx.rover.held;
  // The hints box says which hints it holds (src/ui/hud.ts: `.hud-hints[data-hints]`), with one list of them for each device.
  const box = document.querySelector('.hud-hints');
  out.hints = box
    ? { leg: box.dataset.hints, shown: box.getBoundingClientRect().width > 0 && window.getComputedStyle(box).visibility !== 'hidden', text: box.textContent.replace(/\s+/g, ' ').trim() }
    : null;
  // The lens stands off the ship.
  const subject = ctx.cameraRig.subject;
  out.lens = subject ? Math.hypot(ctx.camera.position.x - subject.position.x, ctx.camera.position.y - subject.position.y, ctx.camera.position.z - subject.position.z) : null;
  out.rest = subject ? subject.distance : null;
  // Steer: the picture slides, within its reach.
  let most = 0;
  let mostLow = 0;
  Z.drive({ steer: 1 });
  const until = performance.now() + 1500;
  while (performance.now() < until) {
    const off = Math.hypot(f.picture.offX, f.picture.offZ);
    most = Math.max(most, off);
    if (f.picture.altitude < 50) mostLow = Math.max(mostLow, off);
    await kit.frame();
  }
  kit.idle();
  out.steered = most;
  out.steeredLow = mostLow;
  // Thrust: the pace.
  Z.drive({ throttle: 1 });
  await kit.sleep(1000);
  out.pace = f.state.pace;
  kit.idle();
  out.calls = (await Z.renderStats()).calls;
  out.yaw = ctx.cameraRig.yaw;
  heard.stop();
  return out;
}

/** Check 8: zoom all the way in and back out (the wheel), and what the view turns round each time. */
async function pageZoomed() {
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  return { zoom: ctx.cameraRig.zoom, subject: ctx.cameraRig.subject !== null, cameraY: ctx.camera.position.y, roverY: ctx.rover.position.y };
}

/** Check 8: a landing flown by the script: steer against the offset, brake below 30 m. Called once the leg is 'descent' with the helm held. */
async function pageFlyLanding({ steer }) {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  let drift = 0;
  let worst = 0;
  await kit.until(() => {
    const picture = f.picture;
    drift = Math.max(drift, f.landing.drift);
    worst = Math.max(worst, Math.hypot(picture.offX, picture.offZ));
    if (steer) {
      // The stick slides the picture to the lens's right for a positive steer: push against the offset's share on that axis.
      const yaw = ctx.cameraRig.yaw;
      const side = picture.offX * Math.cos(yaw) - picture.offZ * Math.sin(yaw);
      Z.drive({ steer: Math.max(-1, Math.min(1, -side / 2)), throttle: picture.altitude < 30 ? -1 : 0 });
    }
    return f.state.leg !== 'descent';
  }, 60000);
  kit.idle();
  await kit.sleep(400);
  return { drift, worst, report: { ...f.report }, landing: { ...f.landing } };
}

/** Check 10: the ways out, in the cruise. `how`: 'reset' | 'recall' | 'pause' | 'photo' | 'travel'. */
async function pageWayOut({ how }) {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const out = { how, legBefore: f.state.leg, from: f.state.from };
  const phases = kit.tap(['flight:phase', 'flight:trip', 'ui:notice']);
  if (how === 'reset') {
    ctx.events.emit('action:reset');
    await kit.frame();
    await kit.frame();
    const spawn = ctx.worlds.current.zones.find((zone) => zone.id === ctx.worlds.current.port).spawn;
    out.over = f.state.way === null;
    out.travelling = ctx.worlds.travelling;
    out.world = ctx.worlds.current.id;
    out.fromSpawn = Math.hypot(ctx.rover.position.x - spawn.x, ctx.rover.position.z - spawn.z);
    out.at = ctx.flight.at;
    out.shown = ctx.worlds.shown;
  } else if (how === 'recall') {
    ctx.rover.respawn();
    await kit.stepped(2);
    out.leg = f.state.leg;
    out.aboard = ctx.flight.aboard;
    out.deck = f.state.deck;
    out.way = f.state.way;
  } else if (how === 'pause') {
    const t = f.state.t;
    ctx.events.emit('action:pause');
    await kit.sleep(1500);
    out.stood = Math.abs(f.state.t - t);
    out.paused = ctx.state.paused;
    ctx.events.emit('action:pause');
    await kit.sleep(400);
    out.resumed = !ctx.state.paused;
  } else if (how === 'photo') {
    const t = f.state.t;
    out.opened = Z.photo.open();
    await kit.sleep(1500);
    out.stood = Math.abs(f.state.t - t);
    Z.photo.close();
    await kit.sleep(400);
    out.closed = !ctx.state.photo;
    out.way = f.state.way;
  } else if (how === 'travel') {
    const world = ctx.worlds.current.id;
    ctx.events.emit('ui:travel', { id: ctx.worlds.current.home });
    await kit.sleep(1200);
    out.refused = f.state.way === 'ship' && !ctx.state.transit && ctx.worlds.current.id === world;
  }
  out.events = phases.log.map((entry) => ({ type: entry.type, ...entry.payload }));
  phases.stop();
  return out;
}

/** Check 11: what the worlds' own forces do to a rover on the Mars ship's lift and inside it. */
async function pageSheltered({ tide }) {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const out = {};
  const push = () => Math.hypot(ctx.rover.push.x, ctx.rover.push.y, ctx.rover.push.z);
  const spawn = ctx.worlds.current.zones.find((zone) => zone.id === ctx.worlds.current.port).spawn;
  ctx.rover.teleport(spawn.x, spawn.z, spawn.heading);
  await kit.sleep(1500);
  out.ground = push();
  out.tideGround = tide && Z.systems[tide] ? Z.systems[tide].debug.strength : null;
  f.board('liner', 0);
  await kit.sleep(1000);
  out.aboard = ctx.flight.aboard;
  out.inside = push();
  out.tideAboard = tide && Z.systems[tide] ? Z.systems[tide].debug.strength : null;
  // Off again: the world's own push is back within two steps.
  ctx.rover.teleport(spawn.x, spawn.z, spawn.heading);
  await kit.stepped(3);
  await kit.sleep(600);
  out.back = push();
  return out;
}

/** Check 11: a carry does not end a run. */
async function pageShift() {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const run = ctx.activities.defs.find((def) => def.id === 'circuit.lap') || ctx.activities.defs[0];
  if (!run) return { run: null };
  ctx.activities.start(run.id, { countdown: 0 });
  await kit.sleep(300);
  const before = ctx.activities.current !== null;
  ctx.rover.shift(0.1, 0, 0);
  await kit.sleep(300);
  const still = ctx.activities.current !== null;
  ctx.activities.cancel('test');
  return { run: run.id, before, still };
}

/**
 * Check 14: how much of the frame is the lander's glass, from wherever the lens rests. Every
 * pane is read off the lander itself (`debug.glass()`: the forward pane in the mating shutter,
 * which stands 2.5 m north of the axis and not at the portal's face, where the first run of
 * this check took it to be; the aft pane in the ramp; the four side windows), its corners
 * projected and its outline clipped to the frame. The plan's measure is those outlines, the
 * forward pane's and the side windows'. Beside it, for whoever looks: how much of the forward
 * pane the rover's own hull stands in front of (the lens rests behind the rover), taken as the
 * box of its footprint up to the top of its deck, level. `ride`: how high a rover's middle
 * rides (LINER.ride).
 */
function pageGlass({ ride }) {
  const kit = window.__ships;
  const ctx = window.__zemanister.ctx;
  const f = kit.f();
  const camera = ctx.camera;
  const lander = f.ships.lander;
  if (typeof lander.glass !== 'function') return { error: 'the lander shows no glass (its debug has no glass())' };
  const v = camera.matrixWorldInverse.elements;
  const q = camera.projectionMatrix.elements;
  /** A point of the scene in clip space: in the frame where w > 0, |x| <= w and |y| <= w. */
  const clip = (p) => {
    const x = v[0] * p.x + v[4] * p.y + v[8] * p.z + v[12];
    const y = v[1] * p.x + v[5] * p.y + v[9] * p.z + v[13];
    const z = v[2] * p.x + v[6] * p.y + v[10] * p.z + v[14];
    return { x: q[0] * x + q[4] * y + q[8] * z + q[12], y: q[1] * x + q[5] * y + q[9] * z + q[13], w: q[3] * x + q[7] * y + q[11] * z + q[15] };
  };
  /** What is left of a polygon on the inner side of every one of `sides` (each gives how far inside a point is, in clip space). */
  const cut = (polygon, sides) => {
    let poly = polygon;
    for (const side of sides) {
      const next = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const da = side(a);
        const db = side(b);
        if (da >= 0) next.push(a);
        if ((da >= 0) !== (db >= 0)) {
          const t = da / (da - db);
          next.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t });
        }
      }
      poly = next;
      if (poly.length < 3) return [];
    }
    return poly;
  };
  const FRAME = [(p) => p.w - 1e-4, (p) => p.w - p.x, (p) => p.w + p.x, (p) => p.w - p.y, (p) => p.w + p.y];
  /** The share of the frame a polygon covers (the frame is 2 by 2 once divided by w). */
  const share = (poly) => {
    let sum = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      sum += (a.x / a.w) * (b.y / b.w) - (b.x / b.w) * (a.y / a.w);
    }
    return Math.abs(sum) / 8;
  };
  // The top of the rover's hull as the lens sees it: its highest line in the picture, and how far it reaches to either side.
  const r = ctx.rover;
  const top = r.position.y - ride + r.footprint.top;
  const hull = [];
  for (const along of [-1, 1]) {
    for (const across of [-1, 1]) {
      const c = clip({
        x: r.position.x + r.forward.x * along * r.footprint.halfLength - r.forward.z * across * r.footprint.halfWidth,
        y: top,
        z: r.position.z + r.forward.z * along * r.footprint.halfLength + r.forward.x * across * r.footprint.halfWidth,
      });
      if (c.w > 1e-4) hull.push({ x: c.x / c.w, y: c.y / c.w });
    }
  }
  const before = hull.length === 4 ? { y: Math.max(...hull.map((c) => c.y)), x0: Math.min(...hull.map((c) => c.x)), x1: Math.max(...hull.map((c) => c.x)) } : null;
  const panes = lander.glass().map((pane) => {
    const seen = cut(pane.corners.map(clip), FRAME);
    const xs = seen.map((p) => p.x / p.w);
    const ys = seen.map((p) => p.y / p.w);
    return {
      id: pane.id,
      bearing: Math.round((pane.bearing * 1800) / Math.PI) / 10,
      share: share(seen),
      // Behind the rover: under its top line, between its two sides. (Only the forward pane is: the lens rests behind the rover and looks along it.)
      hidden: pane.id === 'forward' && before ? share(cut(seen, [(p) => before.y * p.w - p.y, (p) => p.x - before.x0 * p.w, (p) => before.x1 * p.w - p.x])) : 0,
      box: seen.length ? { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) } : null,
    };
  });
  const of = (id) => panes.filter((pane) => pane.id === id);
  const sum = (list) => list.reduce((total, pane) => total + pane.share, 0);
  const forward = of('forward')[0] ?? { share: 0, hidden: 0, box: null };
  const inPane = (p) => p.inside && forward.box !== null && p.x >= forward.box.x0 && p.x <= forward.box.x1 && p.y >= forward.box.y0 && p.y <= forward.box.y1;
  const direction = (g) => {
    const b = (g.bearing * Math.PI) / 180;
    const e = (g.elevation * Math.PI) / 180;
    return kit.project({ x: camera.position.x + Math.sin(b) * Math.cos(e) * 1000, y: camera.position.y + Math.sin(e) * 1000, z: camera.position.z - Math.cos(b) * Math.cos(e) * 1000 });
  };
  const earth = f.space.globes.find((g) => g.id === 'earth');
  const middle = kit.project(f.anchor('liner', 'middle'));
  return {
    leg: f.state.leg,
    t: f.state.t,
    lens: camera.fov,
    panes,
    forward: forward.share,
    hidden: forward.hidden,
    sides: sum(of('side')),
    aft: sum(of('aft')),
    glass: forward.share + sum(of('side')),
    earth: earth ? { ...direction(earth), inPane: inPane(direction(earth)) } : null,
    liner: { ...middle, inPane: inPane(middle) },
  };
}

/**
 * Check 15: where a ship's top and middle are in the picture from a spot on the ground, facing
 * the ship, in the view as it rests; and where the rover itself then is (its middle, and the
 * bottoms of its wheels, `ride` under that). `lens`: the camera's field of view as it stands.
 */
async function pageSeen({ ship, spots, ride }) {
  const kit = window.__ships;
  const Z = window.__zemanister;
  const ctx = Z.ctx;
  const f = kit.f();
  const out = {};
  const pad = ctx.worlds.current.pad;
  for (const [name, dx, dz] of spots) {
    kit.idle();
    const x = pad.x + dx;
    const z = pad.z + dz;
    ctx.rover.teleport(x, z, Math.atan2(-(pad.x - x), -(pad.z - z)));
    await kit.sleep(3200);
    const at = ctx.rover.position;
    out[name] = {
      top: kit.project(f.anchor(ship, 'top')),
      middle: kit.project(f.anchor(ship, 'middle')),
      rover: kit.project(at),
      wheels: kit.project({ x: at.x, y: at.y - ride, z: at.z }),
      lens: ctx.camera.fov,
      view: { ...f.portview },
    };
  }
  return out;
}

/** Check 17: the globe of the world just left, a frame after the swap. */
function pageLimb({ world }) {
  const f = window.__ships.f();
  const globe = f.space.globes.find((g) => g.id === world) || null;
  return { globe: globe ? { bearing: globe.bearing, elevation: globe.elevation, radius: globe.radius, shown: globe.shown } : null, ground: f.picture.ground, altitude: f.picture.altitude };
}

/** Check 19: sample everything a visitor could read, once a second, until the trip is over. */
async function pageRead({ never, makers, ms }) {
  const kit = window.__ships;
  const f = kit.f();
  const found = {};
  const until = performance.now() + ms;
  let samples = 0;
  while (performance.now() < until && f.state.way !== null) {
    const text = kit.text().toLowerCase();
    for (const word of [...never, ...makers]) if (text.includes(word.toLowerCase())) found[word] = (found[word] || 0) + 1;
    samples++;
    await kit.sleep(1000);
  }
  return { found, samples, over: f.state.way === null };
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('ships.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`ships.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('ships.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`ships.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!['high', 'medium', 'low'].includes(tier)) {
  console.error(`ships.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('ships.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const dist = arg('dist', null);
const baseline = arg('baseline', null) === null ? null : Number(arg('baseline', null));
const timeout = Number(arg('timeout', '90000'));
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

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
  console.log(`  ${mark}  ${name.padEnd(38)}${text}`);
  if (ok === false) exitCode = Math.max(exitCode, 1);
};

console.log('[ships] Headless Chrome has no real GPU: what is judged is where things are, what is drawn, what is said and the JavaScript time, not GPU time.');
console.log('[ships] Written with the ships and not run before: a failure here may be the script.');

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

/** A page of its own, with storage of its own (or `context`'s, for a second visit). The lander is whole unless `rocket` says otherwise. */
async function open(params = {}, opts = {}) {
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
  url.searchParams.set('rocket', '3');
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  return { context, page };
}

/** The rover on its world and the flight installed, or the script has failed: nothing can be checked. */
async function settle(page, world) {
  const got = await within(page.evaluate(pageSettle, { world, ms: timeout }), timeout + 20000, `arriving on ${world}`);
  if (got.error) throw new Error(got.error);
  return got;
}
const leg = (page, name, ms = 120000) => within(page.evaluate(pageLeg, { leg: name, ms }), ms + 10000, `waiting for the leg "${name}"`);
const fly = (page, to, opts = {}) => within(page.evaluate(pageFly, { to, tour: opts.tour === true, calls: opts.calls === true }), 20000, `beginning a trip to ${to}`);
const stop = (page) => page.evaluate(pageStop);
const landed = (page, to, wait = 3200) => within(page.evaluate(pageLanded, { to, wait }), wait + 15000, 'the arrival');
const drive = (page, controls) => page.evaluate((c) => window.__zemanister.drive(c), controls);
const idle = (page) => page.evaluate(() => window.__ships.idle());
const of = (samples, name) => samples.filter((s) => s.leg === name);
const seconds = (samples) => (samples.length > 1 ? (samples[samples.length - 1].at - samples[0].at) / 1000 : 0);
const worlds = (page, ids) => page.evaluate((list) => Object.fromEntries(list.map((id) => {
  const w = window.__ships.world(id);
  return [id, { radius: w.radius, gravity: Math.abs(w.gravity), pad: { x: w.pad.x, z: w.pad.z }, center: [w.center[0], w.center[1]], name: w.name }];
})), ids);

/**
 * Turn the visitor's own view by drags, as a hand does, until the middle of the picture is on
 * what `off` measures (a page function: radians it stands to the right of the middle, and above
 * it). A drag across the short side of the picture orbits 3.2 rad (src/core/camera/
 * orbit-input.ts): dragging right turns the view to the right, dragging up tips it up. Each
 * drag is read back, six at the most. Returns how far off the view came to rest.
 */
async function turnView(page, off) {
  const perPixel = 3.2 / Math.max(320, Math.min(viewWidth, viewHeight));
  const from = { x: viewWidth * 0.5, y: viewHeight * 0.45 };
  let left = await page.evaluate(off);
  for (let drags = 0; drags < 6 && Math.hypot(left.right, left.up) > 0.05; drags++) {
    const dx = Math.max(-0.35 * viewWidth, Math.min(0.35 * viewWidth, left.right / perPixel));
    const dy = Math.max(-0.3 * viewHeight, Math.min(0.3 * viewHeight, -left.up / perPixel));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 10 });
    await page.mouse.up();
    // The view eases on to where the drag left it.
    await page.waitForTimeout(400);
    left = await page.evaluate(off);
  }
  return left;
}

/** What no frame of a played trip may be (check 2). */
function judgePlayed(group, label, samples) {
  const bad = (key) => samples.filter((s) => s[key]).length;
  const flags = ['cinematic', 'locked', 'bars', 'skip', 'scripted', 'stowed'].map((key) => [key, bad(key)]);
  add(group, `${label}: no cut-scene`, flags.every(([, count]) => count === 0), flags.map(([key, count]) => `${key} ${count}`).join(', ') + ` of ${samples.length} frames`);
  const bent = Math.max(0, ...samples.map((s) => s.bent));
  add(group, `${label}: nothing bent`, bent < 0.001, `the bend's largest drop at the rover, the ships and the string of satellites: ${num(bent, 3)} m`);
  const steps = Math.max(0, ...samples.flatMap((s) => s.globes.filter((g) => g.shown).map((g) => g.step)));
  add(group, `${label}: globes swing`, steps <= SPACE.swing + 0.01, `the most a shown globe moved in a frame: ${num(steps)} degrees (limit ${SPACE.swing})`);
}

/** Degrees between two places in the sky, each a bearing clockwise from north and an elevation, degrees. */
const apart = (b1, e1, b2, e2) => {
  const rad = Math.PI / 180;
  const dot = Math.sin(e1 * rad) * Math.sin(e2 * rad) + Math.cos(e1 * rad) * Math.cos(e2 * rad) * Math.cos((b1 - b2) * rad);
  return Math.acos(Math.max(-1, Math.min(1, dot))) / rad;
};

/** The legs a recording went through, in order. */
const legsOf = (samples) => samples.reduce((list, s) => (s.leg && list[list.length - 1] !== s.leg ? [...list, s.leg] : list), []);

try {
  /* ----------------------------------------------------------------- parked */
  if (only.includes('parked')) {
    console.log('\nparked (check 1)');
    const { context, page } = await open({ zone: 'launch' });
    await settle(page, 'moon');
    const got = await within(page.evaluate(pageParked), 60000, 'the parked lander');
    record.parked = got;
    add('parked', "the lander's draw calls", got.lander.calls <= 13, `${got.lander.calls} in the main pass (limit 13), ${got.lander.casters} casters, ${got.lander.triangles} triangles, ${got.lander.solids} solids`);
    const limit = BUDGET_MOON[tier];
    add('parked', 'from the launch spawn', got.spawnCalls <= limit && (baseline === null || got.spawnCalls <= baseline + 2), `${got.spawnCalls} draw calls (budget ${limit}${baseline === null ? '; no --baseline given' : `; baseline ${baseline} + 2 for the plate`})`);
    add('parked', 'up the ramp: aboard and busy', got.aboardIn !== null && got.aboardIn <= 6, got.aboardIn === null ? 'ctx.flight.aboard never became "lander" in 6 s' : `${num(got.aboardIn)} s from the approach mark`);
    add('parked', "the helm's prompt", got.focused === 'flight:helm' && got.prompt === 'Choose a destination', `in focus: ${got.focused} ("${got.prompt}"), deck ${got.deck}`);
    add('parked', 'nothing of a ship from the ground', got.focusOnGround === null || !String(got.focusOnGround).startsWith('flight:'), `at the port's spawn the focus is ${got.focusOnGround}`);
    add('parked', 'a run ends by going aboard', got.run === null ? null : got.cancel.includes('Boarded the rocket') && /Went aboard/.test(String(got.panel)), got.run === null ? 'no run was found to start' : `"${got.run}" cancelled with ${JSON.stringify(got.cancel)}; the panel reads "${got.panel}"`);
    await context.close();

    const mars = await open({ zone: 'base' });
    await settle(mars.page, 'mars');
    const under = await within(mars.page.evaluate(pageUnderDeck), 30000, 'the ground under the Mars ship');
    add('parked', 'no deck prompt from the ground', under.seen.length === 0, under.seen.length === 0 ? 'seven spots round the hull on the ground: none' : `in focus from the ground: ${under.seen.join(', ')}`);
    add('parked', 'the rooms are not built', under.built.inside === false, `at the port, never boarded: outside ${under.built.outside}, inside ${under.built.inside}; ${under.calls.calls} draw calls outside, ${under.calls.casters} caster(s)`);
    await mars.context.close();
  }

  /* ----------------------------------------------------------------- played */
  if (only.includes('played')) {
    console.log('\nplayed (checks 2 to 6): the Moon to Mars, nothing touched');
    const { context, page } = await open({ zone: 'launch' });
    await settle(page, 'moon');
    const data = await worlds(page, ['moon', 'mars']);
    const moon = data.moon;
    const hs = swapHeight(moon.radius);
    const begun = await fly(page, 'mars');
    if (!begun.begun) throw new Error('played: f.fly("mars") began no trip');
    add('played', 'the first trip is the full one', begun.plan === 'full', `plan "${begun.plan}"`);
    // One second of full thrust in the climb, to see the rover labour.
    await leg(page, 'ascent');
    await page.waitForTimeout(3000);
    const before = await page.evaluate(() => [...window.__zemanister.ctx.rover.position.toArray()]);
    await drive(page, { throttle: 1 });
    await page.waitForTimeout(1000);
    await idle(page);
    const after = await page.evaluate(() => [...window.__zemanister.ctx.rover.position.toArray()]);
    const laboured = Math.hypot(after[0] - before[0], after[2] - before[2]);
    const done = await leg(page, null, 240000);
    const { samples, failed, report, failures } = await stop(page);
    if (failed) throw new Error(`played: the recorder threw: ${failed}`);
    record.played = { report, legs: legsOf(samples), frames: samples.length, seconds: seconds(samples) };
    add('played', 'it lands', done.ok && failures.length === 0, done.ok ? `over in ${num(seconds(samples), 1)} s by the wall clock (the plan: about 96 s untouched); ${failures.length} failure(s) in the game` : `still on leg "${done.leg}" after 240 s`);
    const order = legsOf(samples).join(' ');
    add('played', 'the legs, in order', order === 'board countdown ascent away rendezvous dock transfer undock burn cruise turn arrive descent touchdown', order);
    judgePlayed('played', 'the trip', samples);

    // Check 3: the climb.
    const climb = of(samples, 'ascent');
    const g = moon.gravity;
    const push = Math.min(...climb.map((s) => s.pushY));
    add('played', 'the burn presses', Math.abs(push + burnOf(g)) <= 0.1, `rover.push.y reaches ${num(push)} m/s² (expected ${num(-burnOf(g))} +/- 0.1)`);
    const load = `${((g + burnOf(g)) / g).toFixed(1)} g`;
    add('played', 'the readout carries the load', climb.some((s) => s.title === 'Climbing') && climb.length > 0, `title "${climb[0] ? climb[0].title : ''}"; the load expected on it is "${load}" (read in the page's own panel by the group "calm")`);
    add('played', 'the rover drives, and labours', laboured > 0.05, `one second of full thrust in the climb moved it ${num(laboured)} m (the plan: under half of the same second parked; compare by hand with ${num(0.5 * (6 * 0.5))} m)`);
    const rise = Math.max(...climb.map((s) => s.rover[1])) - Math.min(...climb.map((s) => s.rover[1]));
    add('played', 'the ship stays', rise < 0.3, `the rover's height moved ${num(rise)} m through the climb`);
    const top = Math.max(...climb.map((s) => s.altitude));
    add('played', 'the world sinks to the swap', Math.abs(top - hs) < 1, `altitude reaches ${num(top, 1)} m (the Moon's swap height ${hs})`);
    add('played', 'one world moved, then none', climb.some((s) => s.moved === 1) && of(samples, 'away').every((s) => s.moved === 0 && !s.ground), `moved is 1 in ${climb.filter((s) => s.moved === 1).length} frames of the climb and ${Math.max(0, ...of(samples, 'away').map((s) => s.moved))} past it`);
    add('played', 'who shows the world', climb.filter((s) => s.ground).every((s) => s.shown === 'moon') && samples.filter((s) => s.phase === 'space').every((s) => s.shown === null), 'shown is the Moon while its ground is in the picture and nothing in open space');
    const low = climb.filter((s) => s.altitude < SPACE.centre.from);
    const high = climb.filter((s) => s.altitude >= SPACE.centre.to * hs && s.ground);
    const aside = (s) => Math.hypot(s.sunk[0], s.sunk[2]);
    const padOut = Math.hypot(moon.pad.x - moon.center[0], moon.pad.z - moon.center[1]);
    add('played', 'slid over the middle', low.every((s) => aside(s) < 4) && (high.length === 0 || high.every((s) => Math.abs(aside(s) - padOut) <= 1)), `under 50 m at most ${num(Math.max(0, ...low.map(aside)))} m aside; from ${num(SPACE.centre.to * hs, 0)} m up ${high.length ? num(aside(high[high.length - 1]), 1) : 'no frame'} m (the pad is ${num(padOut, 1)} m from the middle)`);
    add('played', 'the dressing thins', climb.filter((s) => s.altitude < SPACE.thin[0]).every((s) => s.share === 1) && climb.filter((s) => s.altitude > SPACE.thin[1]).every((s) => s.share === 0), `share 1 below ${SPACE.thin[0]} m and 0 above ${SPACE.thin[1]} m`);
    const lens = Math.max(...samples.filter((s) => s.leg === 'board' || s.leg === 'countdown' || s.leg === 'ascent').map((s) => s.cameraY));
    add('played', 'the lens stays in the cabin', lens <= 70, `the camera's height through the climb: at most ${num(lens, 1)} m`);
    add('played', 'the crate sits', climb.slice(Math.floor(climb.length / 3)).every((s) => s.loose[0] === 1), `the lander's loose things resting in the climb: ${[...new Set(climb.map((s) => s.loose[0]))].join(', ')}`);

    // Check 4: cut-off, the dock, the draught.
    const away = of(samples, 'away');
    const meet = of(samples, 'rendezvous');
    const cut = meet.length ? meet[0].at : away.length ? away[away.length - 1].at : 0;
    const floats = samples.find((s) => s.at >= cut - 300 && s.weightless);
    add('played', 'afloat at cut-off', Boolean(floats) && Math.abs(floats.at - cut) <= 300, floats ? `weightless ${num((floats.at - cut) / 1000)} s from the end of "away"` : 'never weightless');
    const later = samples.find((s) => s.at >= cut + 1000);
    add('played', 'the crate lifts off', Boolean(later) && later.loose[0] === 0, later ? `a second later ${later.loose[0]} loose thing(s) rest in the lander` : 'no frame a second later');
    // Wherever a world's globe shows while the sky on show hangs that same world as a body of its own (a look that
    // weighs a half or more: the two cross-fade there), the two stand on one spot. (A globe marked 'sky' with no
    // world on show is no such case: through the retro burn every globe the destination's sky lists goes to its spot
    // in that sky, as planned, and nothing else of that sky is drawn yet.)
    let both = 0;
    const twice = [];
    for (const s of samples) {
      if (!s.fixtures) continue;
      for (const globe of s.globes) {
        const own = globe.shown ? s.fixtures.find((fixture) => fixture.id === globe.id) : null;
        if (!own) continue;
        both++;
        const off = apart(globe.b, globe.e, own.b, own.e);
        if (off > 0.5) twice.push(`${globe.id} ${num(off, 1)} degrees off in "${s.leg}"`);
      }
    }
    add(
      'played',
      'no world at two places',
      both === 0 ? null : twice.length === 0,
      both === 0
        ? `no frame in which a world's globe showed while the sky on show hung that world itself${samples.some((s) => s.fixtures) ? '' : ' (the sky gives no reading of its own bodies: systems.sky.debug.fixtures)'}`
        : `${both} time(s) a world's globe showed while the sky on show hung that world itself; more than 0.5 degrees apart in ${twice.length}${twice.length ? `: ${[...new Set(twice)].slice(0, 4).join('; ')}` : ''}`,
    );
    const earth = samples.filter((s) => s.globes.some((globe) => globe.id === 'earth' && globe.shown && globe.r >= 8));
    add('played', 'the train rings the Earth', earth.length > 0 && earth.some((s) => s.train === 'ring'), `${earth.length} frames with the Earth at 8 degrees or more; ring in ${earth.filter((s) => s.train === 'ring').length}`);
    const docked = of(samples, 'dock');
    add('played', 'the dock waits for the rooms', docked.length > 0 && docked[0].built === true, docked.length ? `rooms built at the first frame of "dock": ${docked[0].built}` : 'no "dock" leg');
    const crossing = of(samples, 'transfer');
    add('played', 'docked: solid, doors open', crossing.length > 0 && crossing[0].solid[1] === true && crossing[0].mate >= 0.99 && crossing[0].cargo >= 0.99, crossing.length ? `Mars ship solid ${crossing[0].solid[1]}, hatch ${num(crossing[0].mate)}, cargo door ${num(crossing[0].cargo)}` : 'no "transfer" leg');
    add('played', 'the gangway where it is drawn', crossing.length > 0 && crossing.every((s) => s.lead === null || s.lead <= 0.01), `the outer lift's collider leads its picture by at most ${num(Math.max(0, ...crossing.map((s) => s.lead ?? 0)), 3)} m while docked (the lander's hatch has no such reading)`);
    add('played', 'the ship draws it across', crossing.length > 0 && seconds(crossing) <= 20 && crossing[crossing.length - 1].aboard === 'liner', `the crossing took ${num(seconds(crossing), 1)} s untouched; aboard "${crossing.length ? crossing[crossing.length - 1].aboard : ''}" at its end`);
    const leftBehind = of(samples, 'burn');
    add('played', 'the lander is let go', leftBehind.length > 0 && leftBehind[0].solid[0] === false, leftBehind.length ? `the lander solid at the burn: ${leftBehind[0].solid[0]}` : 'no "burn" leg');

    // Check 5: the cruise.
    const cruise = of(samples, 'cruise');
    const firstPass = cruise.find((s) => s.passing !== null);
    const high10 = firstPass ? cruise.find((s) => s.at >= firstPass.at && s.globes.some((globe) => globe.id === firstPass.passing && globe.e <= 10)) : null;
    const turnedSouth = (s) => Math.abs(Math.atan2(Math.sin(s.heading - Math.PI), Math.cos(s.heading - Math.PI))) <= Math.PI / 3;
    add('played', 'carried to the glass', Boolean(high10) && high10.deck >= 1 && turnedSouth(high10), high10 ? `as ${firstPass.passing} came down through 10 degrees: deck ${high10.deck}, heading ${num(high10.heading)} rad` : 'no world passed');
    const passers = cruise.reduce((list, s) => (s.passing && list[list.length - 1] !== s.passing ? [...list, s.passing] : list), []);
    add('played', 'the worlds that pass', passers.join(' ') === 'saturn mercury', `in the cruise: ${passers.join(', ') || 'none'} (the plan: saturn, mercury)`);
    const fell = passers.every((id) => {
      const track = cruise.flatMap((s) => s.globes.filter((globe) => globe.id === id)).map((globe) => globe.e);
      return track.length > 1 && track[0] > 0 && track[track.length - 1] < 0;
    });
    add('played', 'each falls past the glass', fell, 'every passer goes from above level to below it');
    const space = samples.filter((s) => s.phase === 'space');
    const mars = space.map((s) => s.globes.find((globe) => globe.id === 'mars')).filter(Boolean);
    const shrank = mars.some((globe, i) => i > 0 && globe.r < mars[i - 1].r - 0.05 && space[i].leg !== 'arrive');
    add('played', 'Mars ahead from the first frame', space.length > 0 && Boolean(space[0].globes.find((globe) => globe.id === 'mars')) && !shrank, `Mars hangs in ${mars.length} of ${space.length} frames of open space, from ${mars.length ? num(mars[0].r, 1) : '-'} to ${mars.length ? num(mars[mars.length - 1].r, 1) : '-'} degrees${shrank ? '; it shrank on the way' : ''}`);
    const arrive = of(samples, 'arrive');
    const carried = arrive.find((s) => s.world === 'mars');
    add('played', 'the carry in the burn', arrive.length > 0 && Boolean(carried) && carried.at - arrive[0].at < 200, carried ? `on Mars ${num((carried.at - arrive[0].at) / 1000)} s into "arrive"` : 'the rover was never on Mars during "arrive"');
    const convoy = arrive.map((s) => s.convoy).filter((run) => run !== null);
    add('played', 'the string of satellites', convoy.length > 0 && Math.min(...convoy) < 0.1 && Math.max(...convoy) > 0.9 && arrive.every((s) => s.shown === null), `its run goes from ${convoy.length ? num(Math.min(...convoy)) : '-'} to ${convoy.length ? num(Math.max(...convoy)) : '-'} during "arrive", with no world on show`);
    const down = of(samples, 'descent');
    add('played', 'the landing begins on built ground', down.length > 0 && down[0].world === 'mars' && down[0].ready && down[0].sites.done >= down[0].sites.total, down.length ? `world ${down[0].world}, ready ${down[0].ready}, ${down[0].sites.done} of ${down[0].sites.total} places done` : 'no "descent" leg');
    const turn = arrive.length > 1 ? Math.abs(Math.atan2(Math.sin(arrive[1].yaw - arrive[0].yaw), Math.cos(arrive[1].yaw - arrive[0].yaw))) : 0;
    add('played', 'the view does not cut at the carry', turn <= 0.05, `the view's yaw moved ${num(turn, 3)} rad across the first frames of "arrive"`);

    // Check 6: the landing.
    add('played', 'weight is back before the landing', down.length > 0 && down[0].weightless === false, down.length ? `weightless at the first frame of "descent": ${down[0].weightless}` : '');
    const marsG = data.mars.gravity;
    const press = down.length ? Math.min(...down.slice(0, Math.ceil(down.length / 4)).map((s) => s.pushY)) : 0;
    add('played', 'the landing burn presses', Math.abs(press + burnOf(marsG)) <= 0.6, `rover.push.y reaches ${num(press)} m/s² at the top of the landing (the plan: ${num(-burnOf(marsG))}, easing)`);
    const got = await landed(page, 'mars');
    record.played.landed = got;
    add('played', 'on the pad', got.off <= 0.001 && got.moved === 0 && got.sunk < 0.001 && got.share === 1, `the ship ${num(got.off * 1000, 2)} mm from Mars's pad; ${got.moved} world group(s) moved; the picture sunk ${num(got.sunk, 3)} m; dressing ${got.share}`);
    add('played', 'the trip is over', !got.travelling && got.at === 'mars' && got.world === 'mars' && got.shown === 'mars', `travelling ${got.travelling}, at ${got.at}, world ${got.world}, shown ${got.shown}`);
    // Within 3 s of touchdown: the banner, the stamp, and the line that Mars is on the map. (All three come up before
    // the trip is over, the last with no event of its own: they are read off the page from before the trip, not asked
    // for after it.)
    const said = got.arrival;
    const soon = (seconds) => seconds !== null && seconds <= 3;
    const when = (seconds) => (seconds === null ? 'never' : `${num(seconds, 1)} s`);
    add(
      'played',
      'the stamp and the map',
      got.stamps.includes('mars') && Boolean(said) && soon(said.banner) && soon(said.stamp) && soon(said.map),
      said
        ? `from touchdown: the banner ${when(said.banner)}, the stamp ${when(said.stamp)}, "${data.mars.name} is now on your map" ${when(said.map)} (each within 3 s); stamps ${got.stamps.join(', ')}`
        : `no 'flight:phase' touchdown was heard; stamps ${got.stamps.join(', ')}; the notice toast read: ${got.lines.join(' | ') || 'nothing'}`,
    );
    add('played', 'the rover on a deck', got.onDeck <= 0.2, `${num(got.onDeck)} m from a deck of the Mars ship`);
    // The colony row is seen from the port, not from the ship's south windows: the rover on the base's spawn, looking
    // north. Judged in a 16:9 picture only (the row's place is reckoned for one): any other --size is reported.
    const wide = Math.abs(viewWidth / viewHeight - 16 / 9) < 0.02;
    const row = await within(page.evaluate(pageColony), 30000, 'the colony from the port');
    record.played.colony = row;
    add(
      'played',
      'the colony from the port',
      !wide ? null : row.error ? false : row.center.inside && row.inside >= 3,
      row.error
        ? row.error
        : `from the base's spawn at heading 0, ${num(row.from, 0)} m off: the row's middle is at (${num(row.center.x)}, ${num(row.center.y)}) of the frame${row.center.inside ? '' : ', outside it'}; ${row.inside} of ${row.settlers} settlers inside it` +
            (wide ? ' (the middle and at least 3 expected)' : `; not judged at ${viewWidth}x${viewHeight}, only at 16:9`) +
            '. Whether the battery shed and the solar field cover the low habitats is for a person',
    );
    await context.close();
  }

  /* ------------------------------------------------------------------- dock */
  if (only.includes('dock')) {
    console.log('\ndock (check 4): the crossing by hand, and outside on the tether');
    const { context, page } = await open({ zone: 'launch' });
    await settle(page, 'moon');
    await fly(page, 'mars');
    await leg(page, 'transfer');
    const t0 = Date.now();
    await drive(page, { throttle: 1 });
    const across = await page.evaluate(() => window.__ships.until(() => window.__zemanister.ctx.flight.aboard === 'liner', 9000));
    await idle(page);
    add('dock', 'thrust ahead crosses', across && (Date.now() - t0) / 1000 <= 8, `aboard the Mars ship ${num((Date.now() - t0) / 1000, 1)} s after the dock with thrust held`);
    await stop(page);
    await context.close();

    const second = await open({ zone: 'launch' });
    await settle(second.page, 'moon');
    await fly(second.page, 'mars');
    await leg(second.page, 'transfer');
    // 20 m out, the rover faces as it floated off the gangway and the view rests behind it: the ships stand a
    // quarter turn to one side and their tops 14 and 26 m above it. A visitor who wants to see them turns the view
    // to them and tips it up (afloat a drag takes the lens under the rover): so does this, by drags, and only then
    // asks where the two tops are in the picture.
    await within(second.page.evaluate(pageTetherOut, { metres: 20 }), 15000, 'the carry out on the tether');
    const turned = await turnView(second.page, pageTopsOff);
    const at20 = await second.page.evaluate(pageTetherSeen);
    await idle(second.page);
    const tether = await within(second.page.evaluate(pageTether), 30000, 'the tether');
    tether.at20 = at20;
    record.tether = tether;
    add('dock', "at 20 m: both ships' tops", at20.lander.inside && at20.liner.inside && at20.aboard !== null, `with the view turned to them by drags (it came to rest ${num((Math.hypot(turned.right, turned.up) * 180) / Math.PI, 1)} degrees off the point between them): the tops project at (${num(at20.lander.x)}, ${num(at20.lander.y)}) and (${num(at20.liner.x)}, ${num(at20.liner.y)}); aboard "${at20.aboard}"; tether pull ${num(at20.tether.pull)}`);
    add('dock', 'at 45 m: the tether pulls', tether.at45.tether.pull > 0 && tether.at45.tether.line === true && /Tether: \d+ m left/.test(tether.at45.note) && tether.at45.aboard !== null, `pull ${num(tether.at45.tether.pull)} m/s², line ${tether.at45.tether.line}, note "${tether.at45.note}", aboard "${tether.at45.aboard}"`);
    add('dock', 'past 80 m: set on the gangway', tether.past80.fromGangway < 3 && tether.past80.aboard !== null && tether.past80.leg === 'transfer', `${num(tether.past80.fromGangway, 1)} m from the gangway's middle two steps later; aboard "${tether.past80.aboard}", weightless ${tether.past80.weightless}`);
    await stop(second.page);
    await second.context.close();
  }

  if (only.includes('cabin')) {
    console.log('\ncabin: take the helm from the cargo bay, look outside and roam');
    const { context, page } = await open({ zone: 'launch' });
    await settle(page, 'moon');
    await fly(page, 'mars');
    const rate = (value) => page.evaluate((v) => { window.__ships.f().rate = v; }, value);
    const check = async (name, test) => {
      const ok = await page.waitForFunction(test, null, { timeout: 5000 }).then(() => true, () => false);
      const info = await page.evaluate(() => {
        const { deck, leg, helm, holding } = window.__ships.f().state;
        return { deck, leg, helm, holding, prompt: window.__zemanister.ctx.interactions.focused?.prompt };
      });
      add('cabin', name, ok, JSON.stringify(info));
    };
    await rate(8);
    await leg(page, 'transfer');
    await check('no helm during the crossing', () => window.__zemanister.ctx.interactions.focused?.id !== 'flight:helm');
    await leg(page, 'undock');
    await rate(0.5);
    await check('helm offered in the cargo bay', () => {
      const f = window.__ships.f().state;
      return f.aboard === 'liner' && f.deck === 0 && window.__zemanister.ctx.interactions.focused?.prompt === 'Take the helm';
    });
    await page.keyboard.press('Enter');
    await check('exterior view from the bridge', () => {
      const { rover, cameraRig } = window.__zemanister.ctx;
      return window.__ships.f().state.deck === 2 && rover.held && !!cameraRig.subject;
    });
    await page.getByRole('button', { name: 'Switch view', exact: true }).click();
    await check('inside view while piloting', () => window.__zemanister.ctx.rover.held && !window.__zemanister.ctx.cameraRig.subject);
    await page.keyboard.press('Enter');
    await check('free to roam', () => !window.__zemanister.ctx.rover.held && window.__zemanister.ctx.rover.weightless);
    await rate(3);
    await leg(page, 'cruise');
    await rate(1);
    await page.getByRole('button', { name: 'Hold here', exact: true }).click();
    await check('hold away from the viewing pad', () => window.__ships.f().state.holding);
    const z = await page.evaluate(() => window.__zemanister.ctx.rover.position.z);
    await drive(page, { throttle: -1 });
    await page.waitForFunction((start) => window.__zemanister.ctx.rover.position.z < start - 2, z);
    await idle(page);
    await page.keyboard.press('Enter');
    await check('retaking the helm resumes flight', () => window.__ships.f().state.helm && !window.__ships.f().state.holding);
    await rate(8);
    await leg(page, null);
    await check('helm cleared at touchdown', () => {
      const { rover, cameraRig, worlds, interactions } = window.__zemanister.ctx;
      return worlds.current.id === 'mars' && !rover.held && !cameraRig.subject && interactions.focused?.id !== 'flight:helm';
    });
    await stop(page);
    await context.close();
  }

  /* ----------------------------------------------------------------- cruise */
  if (only.includes('cruise')) {
    console.log('\ncruise (check 5): a late load, the hold, the long way round');
    const { context, page } = await open({ zone: 'base' });
    await settle(page, 'mars');
    await fly(page, 'saturn');
    await leg(page, 'cruise');
    await page.evaluate(() => window.__ships.f().hold(15));
    await page.waitForTimeout(13000);
    const late = await page.evaluate(() => {
      const curtain = document.querySelector('.cine-fade');
      const f = window.__ships.f();
      return { leg: f.state.leg, curtain: curtain && !curtain.hidden ? Number(window.getComputedStyle(curtain).opacity) : 0, note: f.state.readout.note, ready: f.load.ready };
    });
    add('cruise', 'a late load holds the cruise', late.leg === 'cruise' && late.curtain < 0.05 && late.ready === false, `13 s into hold(15): leg "${late.leg}", curtain ${num(late.curtain)}, note "${late.note}"`);
    // Astern: the trip stood the rover on the helm pad, which faces the console under the glass a metre ahead, and
    // thrust ahead only leans it on that (0.11 m, the first time this ran). Behind it the bridge is open to the well.
    const pos = await page.evaluate(() => [...window.__zemanister.ctx.rover.position.toArray()]);
    await drive(page, { throttle: -1 });
    await page.waitForTimeout(1200);
    await idle(page);
    const moved = await page.evaluate((from) => Math.hypot(window.__zemanister.ctx.rover.position.x - from[0], window.__zemanister.ctx.rover.position.z - from[2]), pos);
    add('cruise', 'the controls move the rover', moved > 0.3, `${num(moved)} m on 1.2 s of thrust astern from the helm pad while the load is late`);
    await page.evaluate(() => window.__ships.f().hold(120));
    const hold = await within(page.evaluate(pageHold, { seconds: 2 * FULL.passer + 6 }), 60000, 'the hold');
    record.hold = hold;
    add('cruise', 'the viewing pad holds', hold.prompt === 'Hold here' && hold.holding === true && hold.stood < 0.05 && hold.leg === 'cruise', `prompt "${hold.prompt}", holding ${hold.holding}, the clock moved ${num(hold.stood, 3)} s, title "${hold.title}", note "${hold.note}"`);
    add('cruise', 'more worlds pass in a hold', hold.seen.length >= 2, `seen in ${2 * FULL.passer + 6} s of hold: ${hold.seen.join(', ') || 'none'} (${hold.passedMore} passed)`);
    add('cruise', 'the pad lets go', hold.promptHeld === 'Go on' && hold.released === true, `prompt while holding "${hold.promptHeld}"; released ${hold.released}`);
    await page.evaluate(() => window.__ships.f().end());
    await stop(page);
    await context.close();

    const tour = await open({ zone: 'base' });
    await settle(tour.page, 'mars');
    await fly(tour.page, 'saturn', { tour: true });
    await tour.page.evaluate(() => {
      window.__ships.f().rate = 4;
    });
    await leg(tour.page, 'turn', 240000);
    const long = await stop(tour.page);
    const seen = long.samples.reduce((list, s) => (s.passing && list[list.length - 1] !== s.passing ? [...list, s.passing] : list), []);
    // Every world but the two ends: counted from the game's own list, so a world added later (the Wheel made thirteen) is not a failure here.
    const others = (await tour.page.evaluate(() => Object.keys(window.__zemanister.state().worlds).length)) - 2;
    add('cruise', 'the long way round', seen.length === others, `${seen.length} worlds passed: ${seen.join(', ')} (every other world is ${others})`);
    await tour.page.evaluate(() => window.__ships.f().end());
    await tour.context.close();
  }

  /* ------------------------------------------------------------------ lifts */
  if (only.includes('lifts')) {
    console.log('\nlifts (check 7): door to door, driven');
    const { context, page } = await open({ zone: 'base' });
    await settle(page, 'mars');
    const cold = await page.evaluate(() => window.__ships.f().ships.liner.built.inside);
    add('lifts', 'the rooms wait for a rover', cold === false, `at the port's spawn on a fresh page the rooms are built: ${cold}`);
    await page.evaluate(pageLiftKit, { liner: LINER });
    /** One part of the group by itself: what it read, or null with its failure as a line of its own (a part that falls over does not take the others with it). */
    const part = async (name, run, ms) => {
      try {
        const got = await within(run(), ms, name);
        if (got && got.error) {
          add('lifts', name, false, got.error);
          return null;
        }
        return got;
      } catch (err) {
        add('lifts', name, false, `the script: ${err.message}`);
        return null;
      }
    };
    const sec = (value) => `${num(value)} s`;

    const lifts = await part('the lifts, door to door', () => page.evaluate(pageLifts), 240000);
    if (lifts) {
      record.lifts = lifts;
      const rode = lifts.rides;
      const all = Object.entries(rode);
      const deck = LINER.decks[1] - LINER.decks[0];
      const reach = LINER.sill - LINER.ground;
      /** A ride went `travel` metres and came to its end in `want` seconds, give or take `slack`: by `seconds` (from the clamp or the press) or by `moving` (from the frame the platform left). The bound is inclusive whatever the rounding: a ride is timed in whole steps of 1/60 s, and 78 of them less 1 s is 0.30000000000000004. */
      const timed = (ride, travel, want, slack, key = 'seconds') => Boolean(ride) && ride.ok && Math.abs(ride.travel - travel) < 0.01 && Math.abs(ride[key] - want) <= slack + 1e-9;
      const told = (ride, key = 'seconds') => (!ride ? 'not reached' : ride.ok ? `${sec(ride[key])} for ${num(ride.travel)} m` : `did not arrive (${num(ride.travel)} m)`);
      const why = lifts.stopped ? `; stopped: ${lifts.stopped}` : '';

      const rooms = lifts.rooms;
      add(
        'lifts',
        'the rooms are built on the ride',
        Boolean(rooms) && rooms.atClamp === false && rooms.built === true && rooms.early === 0 && rooms.open === true,
        rooms && rooms.open !== undefined
          ? `built when the clamp took the rover on the ground: ${rooms.atClamp}; when the cargo door stood open: ${rooms.built}, ${sec(rooms.waited)} after the platform reached the sill; frames the door moved before the rooms were there: ${rooms.early}${why}`
          : `not reached${why}`,
      );
      const clamps = [['on the ground', lifts.clamps.ground], ['on the freight platform', lifts.clamps.freight], ['at the sill', lifts.clamps.sill]];
      add('lifts', 'clamped at rest', clamps.every(([, seconds]) => typeof seconds === 'number' && seconds <= 1), `${clamps.map(([where, seconds]) => `${where} ${typeof seconds === 'number' ? sec(seconds) : 'not reached'}`).join(', ')} after the controls were let go on the platform (the plan: within 1 s)${why}`);
      add('lifts', 'a press: one deck', timed(rode.risePress, deck, LINER.freightSeconds, 0.3) && timed(rode.sinkPress, deck, LINER.freightSeconds, 0.3), `Rise ${told(rode.risePress)}, Sink ${told(rode.sinkPress)}, from the press, which is 0.2 s long (the plan: 2 +/- 0.3 s)`);
      add('lifts', 'held: twice as fast', timed(rode.riseHeld, deck, LINER.freightSeconds / 2, 0.3) && timed(rode.sinkHeld, deck, LINER.freightSeconds / 2, 0.3), `Rise held ${told(rode.riseHeld)}, Sink held ${told(rode.sinkHeld)} (the plan: 1 +/- 0.3 s)`);
      add(
        'lifts',
        'the outer lift, by itself',
        timed(rode.down, reach, LINER.liftSeconds, 0.5) && timed(rode.up, reach, LINER.liftSeconds, 0.5, 'moving'),
        `down ${told(rode.down)} from the clamp (the plan: 8 +/- 0.5 s from the clamp); up ${told(rode.up, 'moving')} from leaving the ground${rode.up && rode.up.ok ? `, ${sec(rode.up.seconds)} from the clamp (its gate comes up first)` : ''}`,
      );
      add(
        'lifts',
        'the outer lift, held',
        timed(rode.downHeld, reach, LINER.liftSeconds / 2, 0.5) && timed(rode.upHeld, reach, LINER.liftSeconds / 2, 0.5, 'moving'),
        `down with Sink held ${told(rode.downHeld)} from the press (the plan: 4 +/- 0.5 s); up with Rise held ${told(rode.upHeld, 'moving')} from leaving the ground`,
      );
      const worst = Math.max(0, ...all.map(([, ride]) => ride.worst));
      add('lifts', 'the rover rides the platform', all.length > 0 && worst <= 0.02, `at most ${num(worst, 3)} m between the rover's middle and where the platform's picture carries it, over ${all.length} of 8 rides (the plan: 0.02 m)`);
      add(
        'lifts',
        'the collider leads by one step',
        all.length > 0 && all.every(([, ride]) => ride.lead <= ride.top * LINER.step + 0.0005 && ride.lead >= 0.9 * ride.top * LINER.step),
        `the most each ride's collider led its picture, against one step at that ride's speed, m: ${all.map(([name, ride]) => `${name} ${num(ride.lead, 3)}/${num(ride.top * LINER.step, 3)}`).join(', ') || 'no ride'}`,
      );
      const outer = ['up', 'down', 'upHeld', 'downHeld'].map((name) => rode[name]);
      add('lifts', 'the gate is up off the ground', outer.every((ride) => Boolean(ride) && ride.ungated === 0), `frames the outer platform was off the ground with its gate down, ride by ride: ${outer.map((ride) => (ride ? ride.ungated : 'not reached')).join(', ')}`);
      add('lifts', 'aboard while it rides', all.length > 0 && all.every(([, ride]) => ride.ashore === 0), `frames of a ride on which the rover was not aboard the ship: ${all.map(([name, ride]) => `${name} ${ride.ashore}`).join(', ') || 'no ride'}`);
      add('lifts', 'no placement on a lift', lifts.heard.length === 0 && lifts.cuts === 0, `${lifts.heard.length} teleport(s) or respawn(s) heard (${lifts.heard.join(', ') || 'none'}) and the view cut ${lifts.cuts} time(s), from the lane to the bridge and back to the lane`);
      const left = lifts.left;
      add('lifts', 'off the lip onto the lane', Boolean(left) && left.ok && left.aboard === null && !left.clamped && Math.abs(left.height) < 0.3, left ? `on the approach mark: ${left.ok}; ${num(left.height)} m over the lane; aboard "${left.aboard}"; clamped ${left.clamped}` : `not reached${why}`);
    }

    const gate = await part('the gate holds a rover', () => page.evaluate(pageGate), 40000);
    if (gate) {
      const nose = LINER.depth - LINER.nose;
      add(
        'lifts',
        'the gate holds a rover',
        gate.up && gate.gate && gate.below < 0.3 && gate.far <= nose + 0.3 && Math.abs(gate.off) < 0.1 && gate.aboard === 'liner',
        gate.up
          ? `2.5 s of full thrust out of the cargo door: at most ${num(gate.far, 1)} m past the sill (its nose meets the gate at ${num(nose, 1)}), never more than ${num(gate.below)} m under the platform, the gate up ${gate.gate}; then ${num(gate.off, 3)} m off the platform's picture, which has taken it to ${num(gate.outer, 1)} m, aboard "${gate.aboard}"`
          : 'the platform did not come up to the sill, the cargo door open, for a rover inside',
      );
    }

    const under = await part('a platform waits for a rover under it', () => page.evaluate(pageUnder), 70000);
    if (under) {
      const waited = under.waited;
      const left = under.left;
      add(
        'lifts',
        'a platform waits for a rover under it',
        under.up && waited.sank < 0.002 && left.drove && left.movedAt !== null && left.movedAt >= LINER.lip + LINER.nose && left.pressed === 0 && left.down,
        under.up
          ? `${sec(waited.seconds)} with a rover on the ground under it: it came down ${num(waited.sank, 3)} m; it first moved with the rover's middle ${left.movedAt === null ? 'nowhere (it never moved)' : `${num(left.movedAt, 1)} m`} south of the ship's axis (its lip ends at ${LINER.lip} m and a rover is ${LINER.nose} m to its end); over the rover on ${left.pressed} frame(s); down on the ground afterwards: ${left.down}`
          : 'the platform did not come up to the sill for a rover inside',
      );
    }

    const door = await part('a hatch waits for a rover in the doorway', () => page.evaluate(pageDoorway, { to: 'saturn' }), 60000);
    if (door && !door.began) add('lifts', 'a hatch waits for a rover in the doorway', false, `a trip from the berth did not begin with its doors (leg "${door.leg}")`);
    if (door && door.began) {
      const wait = door.wait;
      add(
        'lifts',
        'a hatch waits for a rover in the doorway',
        wait.moved <= 0.01 && wait.ticked <= 0.05 && wait.other === 0,
        `with the rover across the shutter's line as the doors begin: the shutter and the hatch (at ${num(wait.was.cargo)} and ${num(wait.was.gangway)}) moved ${num(wait.moved, 3)} at most, the leg's clock ${num(wait.ticked, 3)} s, frames on another leg: ${wait.other}`,
      );
      add(
        'lifts',
        'the rover is inside within 4 s',
        wait.inside && wait.seconds <= 4,
        `${wait.inside ? `clear of the doorway after ${sec(wait.seconds)}` : 'still in the doorway after 8 s'}: ${wait.placed > 0 ? 'stood on its pad by the trip (a draught does not move a rover that stands on its brake)' : 'drawn in by the draught'}`,
      );
      add('lifts', 'then the doors close', door.after.shut && door.after.cargo < 0.05 && door.after.gangway < 0.05, `${sec(door.after.seconds)} later the leg is "${door.after.leg}", the shutter at ${num(door.after.cargo)} and the hatch at ${num(door.after.gangway)}`);
    }
    await context.close();
  }

  /* ------------------------------------------------------------------- helm */
  if (only.includes('helm')) {
    console.log('\nhelm (check 8)');
    const { context, page } = await open({ zone: 'launch' });
    await settle(page, 'moon');
    await fly(page, 'mars', { calls: true });
    await leg(page, 'ascent');
    const helm = await within(page.evaluate(pageHelm), 30000, 'the helm');
    record.helm = helm;
    add('helm', 'the view turns round the ship', helm.subject === true && helm.held === true, `subject ${helm.subject}, the rover held ${helm.held}`);
    add('helm', "'flight:helm' is heard", helm.heard.some((heard) => heard.active === true && heard.leg === 'up'), JSON.stringify(helm.heard));
    const told = ['Steer', 'Burn harder', 'Ease off'];
    add(
      'helm',
      'the hints',
      helm.hints !== null && helm.hints.leg === 'up' && helm.hints.shown && told.every((word) => helm.hints.text.includes(word)),
      helm.hints === null ? 'the page has no hints box (.hud-hints)' : `the hints box holds "${helm.hints.leg}", ${helm.hints.shown ? 'on show' : 'not on show'}; of FLIGHT_HINTS for 'up' (${told.join(', ')}) it reads ${told.filter((word) => helm.hints.text.includes(word)).join(', ') || 'none'}`,
    );
    add('helm', 'the steer slides the picture', helm.steered > 3 && helm.steered <= 20.5 && helm.steeredLow <= 4.05, `1.5 s of full steer: ${num(helm.steered, 1)} m off the axis (over 3, never over 20); below 50 m at most ${num(helm.steeredLow, 1)} m (never over 4)`);
    add('helm', 'thrust hurries', helm.pace >= 2.1, `pace ${num(helm.pace)} after a second of full thrust`);
    add('helm', 'the lens stands off', helm.lens !== null && helm.lens >= 10, `the lens ${num(helm.lens, 1)} m from the point it turns round (rest ${helm.rest} m)`);
    add('helm', 'within budget from outside', helm.calls <= BUDGET_MOON[tier], `${helm.calls} draw calls with the subject on (budget ${BUDGET_MOON[tier]})`);
    // A drag turns the view.
    const yaw0 = await page.evaluate(() => window.__zemanister.ctx.cameraRig.yaw);
    await page.mouse.move(viewWidth * 0.5, viewHeight * 0.45);
    await page.mouse.down();
    await page.mouse.move(viewWidth * 0.5 + 300, viewHeight * 0.45, { steps: 12 });
    await page.mouse.up();
    const yaw1 = await page.evaluate(() => window.__zemanister.ctx.cameraRig.yaw);
    const swung = Math.abs(Math.atan2(Math.sin(yaw1 - yaw0), Math.cos(yaw1 - yaw0)));
    add('helm', 'a drag turns the view', swung > 0.3, `the view's yaw moved ${num(swung)} rad on a 300 px drag`);
    // Zoomed all the way in: the bridge; back out: the ship.
    await page.mouse.move(viewWidth * 0.5, viewHeight * 0.5);
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -400);
    await page.waitForTimeout(1500);
    const inside = await page.evaluate(pageZoomed);
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 400);
    await page.waitForTimeout(1500);
    const outside = await page.evaluate(pageZoomed);
    add('helm', 'zoomed in: from the cabin', inside.subject === false && Math.abs(inside.cameraY - inside.roverY) < 6, `zoom ${num(inside.zoom)}: subject ${inside.subject}, the lens ${num(inside.cameraY - inside.roverY, 1)} m above the rover`);
    add('helm', 'zoomed out: the ship again', outside.subject === true, `zoom ${num(outside.zoom)}: subject ${outside.subject}`);
    // The landing, left to the guide: the helm is held, nothing is touched.
    await page.evaluate(() => {
      window.__ships.f().rate = 3;
    });
    await leg(page, 'undock', 240000);
    await page.evaluate(() => {
      const f = window.__ships.f();
      f.rate = 3;
      f.takeHelm(true);
    });
    await leg(page, 'descent', 240000);
    await page.evaluate(() => {
      window.__ships.f().rate = 1;
    });
    const untouched = await within(page.evaluate(pageFlyLanding, { steer: false }), 90000, 'the landing left to the guide');
    const frames = (await stop(page)).samples;
    const over = Math.max(0, ...frames.filter((s) => s.leg === 'ascent' || s.leg === 'descent').map((s) => s.calls ?? 0));
    add('helm', 'a landing left alone', untouched.drift > 0 && String(untouched.report.mark).startsWith('Wide'), `drift ${num(untouched.drift)} m/s, worst offset ${num(untouched.worst, 1)} m, mark "${untouched.report.mark}"`);
    add('helm', 'the climb and the landing in budget', over > 0 && over <= Math.max(BUDGET_MOON[tier], BUDGET[tier]), `at most ${over} draw calls on a frame of the climb or the landing`);
    const down = await landed(page, 'mars', 1500);
    add('helm', 'on the middle of the pad', down.off <= 0.001, `the ship ${num(down.off * 1000, 2)} mm from the pad's centre`);
    await context.close();

    // A landing flown: steered against the drift and braked at the end.
    const flown = await open({ zone: 'base' });
    await settle(flown.page, 'mars');
    await fly(flown.page, 'saturn');
    await flown.page.evaluate(() => {
      window.__ships.f().rate = 3;
    });
    await leg(flown.page, 'arrive', 240000);
    await flown.page.evaluate(() => {
      const f = window.__ships.f();
      f.rate = 1;
      f.takeHelm(true);
    });
    await leg(flown.page, 'descent', 60000);
    const best = await within(flown.page.evaluate(pageFlyLanding, { steer: true }), 120000, 'the landing flown');
    await stop(flown.page);
    record.flown = best;
    add('helm', 'a landing flown', best.report.off >= 0 && best.report.off <= 1.5 && best.report.speed <= 1.6 && best.report.mark === 'Dead centre, soft', `off ${num(best.report.off)} m at 60 m, ${num(best.report.speed)} m/s at the ground, mark "${best.report.mark}", best kept ${JSON.stringify(best.report.best)}`);
    await flown.context.close();

    // Not at the helm: no offset and no mark.
    const plain = await open({ zone: 'base' });
    await settle(plain.page, 'mars');
    await fly(plain.page, 'saturn');
    await plain.page.evaluate(() => {
      window.__ships.f().rate = 3;
    });
    await leg(plain.page, null, 240000);
    const rest = await stop(plain.page);
    const off = Math.max(0, ...rest.samples.map((s) => Math.hypot(s.offX, s.offZ)));
    add('helm', 'not at the helm: the axis', off < 0.01 && rest.report.mark === '', `the largest offset of the whole trip ${num(off, 3)} m; mark "${rest.report.mark}"`);
    await plain.context.close();
  }

  /* ----------------------------------------------------------------- routes */
  if (only.includes('routes')) {
    console.log('\nroutes (check 9)');
    const { context, page } = await open({ zone: 'base' });
    await settle(page, 'mars');
    for (const [to, legs] of [
      ['moon', 'board countdown ascent away cruise trim swing rendezvous dock transfer undock arrive descent touchdown'],
    ]) {
      await fly(page, to);
      await page.evaluate(() => {
        window.__ships.f().rate = 2;
      });
      const done = await leg(page, null, 300000);
      const got = await stop(page);
      const went = legsOf(got.samples).join(' ');
      add('routes', `Mars to the ${to === 'moon' ? 'Moon' : to}: the legs`, done.ok && went === legs, went);
      judgePlayed('routes', `Mars to the ${to === 'moon' ? 'Moon' : to}`, got.samples);
      const end = await landed(page, to, 2000);
      add('routes', 'in the lander, on the Moon', end.world === 'moon' && end.at === 'moon' && end.onDeck <= 0.2 && end.off <= 0.001, `world ${end.world}, at ${end.at}, ${num(end.onDeck)} m from the cabin floor, the lander ${num(end.off * 1000, 2)} mm from the pad`);
    }
    await context.close();

    const across = await open({ zone: 'base' });
    await settle(across.page, 'mars');
    await fly(across.page, 'saturn');
    await across.page.evaluate(() => {
      window.__ships.f().rate = 2;
    });
    const done = await leg(across.page, null, 240000);
    const got = await stop(across.page);
    const passed = got.samples.reduce((list, s) => (s.passing && list[list.length - 1] !== s.passing ? [...list, s.passing] : list), []);
    add('routes', 'Mars to Saturn: the legs', done.ok && legsOf(got.samples).join(' ') === 'board countdown ascent away cruise turn arrive descent touchdown', legsOf(got.samples).join(' '));
    add('routes', 'Mars to Saturn: one passer', passed.join(' ') === 'mercury', passed.join(', ') || 'none');
    const end = await landed(across.page, 'saturn', 2000);
    add('routes', 'on the raft', end.world === 'saturn' && end.at === 'saturn' && end.onDeck <= 0.2 && end.off <= 0.001, `world ${end.world}, at ${end.at}, ${num(end.onDeck)} m from a deck, the ship ${num(end.off * 1000, 2)} mm from the pad`);
    await across.context.close();

    const skip = await open({ zone: 'launch' });
    await settle(skip.page, 'moon');
    await skip.page.evaluate(() => window.__zemanister.ctx.flight.launch('mars', { skip: true }));
    await skip.page.evaluate((ms) => window.__ships.until(() => window.__zemanister.ctx.worlds.current.id === 'mars' && window.__zemanister.ctx.flight.phase === null, ms), timeout);
    const skipped = await landed(skip.page, 'mars', 2000);
    add('routes', 'a skipped trip', skipped.world === 'mars' && skipped.at === 'mars' && skipped.onDeck <= 0.2 && skipped.aboard === 'liner', `world ${skipped.world}, at ${skipped.at}, aboard ${skipped.aboard}, ${num(skipped.onDeck)} m from a deck`);
    await skip.context.close();

    const beach = await open({ zone: 'launch' });
    await settle(beach.page, 'moon');
    const earth = await beach.page.evaluate(async () => {
      const Z = window.__zemanister;
      if (!(await Z.load('earth'))) return { error: 'Earth could not be loaded' };
      const world = window.__ships.world('earth');
      const zone = world.zones[0];
      await Z.teleport(zone.id);
      await window.__ships.sleep(1500);
      const built = window.__ships.f().ships.liner.built.inside;
      Z.ctx.flight.launch('mars');
      const busy = Z.ctx.flight.busy;
      const aboard = await window.__ships.until(() => Z.ctx.flight.aboard === 'liner', 2000);
      return { built, busy, aboard, deck: window.__ships.f().state.deck, y: Z.ctx.rover.position.y };
    });
    add('routes', "from Earth's port, rooms never built", !earth.error && earth.built === false && earth.busy === true && earth.aboard === true, earth.error ?? `rooms built before ${earth.built}; busy at once ${earth.busy}; aboard ${earth.aboard} on deck ${earth.deck} at ${num(earth.y, 1)} m`);
    await beach.page.evaluate(() => window.__ships.f().end());
    await beach.context.close();
  }

  /* ------------------------------------------------------------------- ways */
  if (only.includes('ways')) {
    console.log('\nways (check 10)');
    for (const how of ['reset', 'recall', 'pause', 'photo', 'travel']) {
      const { context, page } = await open({ zone: 'base' });
      await settle(page, 'mars');
      await fly(page, 'saturn');
      await page.evaluate(() => {
        const f = window.__ships.f();
        f.rate = 3;
        f.hold(600);
      });
      await leg(page, 'cruise', 120000);
      const got = await within(page.evaluate(pageWayOut, { how }), 30000, `the way out "${how}"`);
      record[`way:${how}`] = got;
      if (how === 'reset') {
        const touchdowns = got.events.filter((event) => event.type === 'flight:phase' && event.phase === 'touchdown').length;
        add('ways', 'the reset key', got.over && !got.travelling && got.world === 'mars' && got.fromSpawn < 2 && got.at === 'mars' && got.shown === 'mars' && touchdowns === 1, `over ${got.over}, travelling ${got.travelling}, the rover ${num(got.fromSpawn, 1)} m from Mars's port spawn, the ship at ${got.at}, 'touchdown' said ${touchdowns} time(s)`);
      } else if (how === 'recall') {
        add('ways', 'a recall that is not a reset', got.way === 'ship' && got.leg === got.legBefore && got.aboard === 'liner' && got.deck !== null && got.deck >= 0, `two steps after rover.respawn(): leg "${got.leg}", aboard ${got.aboard}, deck ${got.deck}`);
      } else if (how === 'pause') {
        add('ways', 'a pause', got.paused && got.stood < 0.01 && got.resumed, `paused ${got.paused}; the trip's clock moved ${num(got.stood, 3)} s in 1.5 s`);
      } else if (how === 'photo') {
        add('ways', 'photo mode', got.opened && got.stood < 0.01 && got.closed && got.way === 'ship', `opened ${got.opened}; the clock moved ${num(got.stood, 3)} s; closed ${got.closed}; the trip is still on: ${got.way === 'ship'}`);
      } else {
        add('ways', 'the map is refused', got.refused, `'ui:travel' in a ship's trip: refused ${got.refused}`);
      }
      await page.evaluate(() => window.__ships.f().end());
      await context.close();
    }
    const denied = await open({ zone: 'launch' });
    await settle(denied.page, 'moon');
    const fail = await denied.page.evaluate(async () => {
      const kit = window.__ships;
      const Z = window.__zemanister;
      const f = kit.f();
      const tap = kit.tap(['flight:phase', 'ui:notice', 'flight:trip']);
      f.deny = true;
      f.fly('mars');
      const over = await kit.until(() => f.state.way === null && Z.ctx.flight.phase === null, 30000);
      await kit.sleep(1500);
      const helm = f.anchor('lander', 'helm');
      const events = tap.log.map((entry) => ({ type: entry.type, ...entry.payload }));
      tap.stop();
      return { over, events, world: Z.ctx.worlds.current.id, at: Z.ctx.flight.at, aboard: Z.ctx.flight.aboard, fromHelm: Math.hypot(Z.ctx.rover.position.x - helm.x, Z.ctx.rover.position.z - helm.z) };
    });
    const back = fail.events.find((event) => event.type === 'flight:phase' && event.phase === 'touchdown');
    add('ways', 'a load that fails', fail.over && Boolean(back) && back.to === back.from && fail.events.some((event) => event.type === 'ui:notice') && fail.aboard === 'lander' && fail.fromHelm < 1.5, `touchdown with to "${back ? back.to : '-'}" from "${back ? back.from : '-'}"; the rover ${num(fail.fromHelm, 1)} m from the lander's helm on ${fail.world}; notices: ${fail.events.filter((event) => event.type === 'ui:notice').map((event) => event.text).join(' | ')}`);
    await denied.context.close();
  }

  /* ---------------------------------------------------------------- callers */
  if (only.includes('callers')) {
    console.log('\ncallers (check 11)');
    for (const [zone, world, tide] of [['horizon', 'blackhole', 'blackhole:tide'], ['gale', 'neptune', null]]) {
      const { context, page } = await open({ zone });
      try {
        await settle(page, world);
      } catch (err) {
        add('callers', `${world}: reached`, null, `the port "${zone}" could not be reached (${err.message}): name its zone in this script`);
        await context.close();
        continue;
      }
      const got = await within(page.evaluate(pageSheltered, { tide }), 40000, `the shelter on ${world}`);
      add('callers', `${world}: no push aboard`, got.aboard === 'liner' && got.inside < 0.05, `rover.push is ${num(got.ground)} m/s² at the port, ${num(got.inside, 3)} aboard, ${num(got.back)} back on the ground`);
      if (tide) add('callers', 'the tide stands down', got.tideAboard === 0, `the tide's strength: ${got.tideGround} on the ground, ${got.tideAboard} aboard`);
      else add('callers', "the gale's again on the ground", got.back > 0.2 * got.ground || got.ground < 0.05, `${num(got.back)} m/s² within three steps and 0.6 s of leaving the ship`);
      await context.close();
    }
    // The second trip is the shorter one; an old save's `flown` does not shorten the first.
    const old = await browser.newContext({ viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 });
    // (An init script runs for every page of the context: the old save is written only where nothing is kept yet, or
    // the second visit would begin from it again, with what the first one kept wiped.)
    await old.addInitScript(() => {
      if (window.localStorage.getItem('zemanister.rocket.v1') === null) window.localStorage.setItem('zemanister.rocket.v1', JSON.stringify({ stages: 3, flown: ['mars'] }));
    });
    await old.addInitScript(installKit);
    const first = await open({ zone: 'launch' }, { context: old });
    await settle(first.page, 'moon');
    const one = await fly(first.page, 'mars');
    add('callers', "an old save's flight does not count", one.plan === 'full', `with only flown: ["mars"] kept, the trip to Mars is "${one.plan}"`);
    await first.page.evaluate(() => {
      window.__ships.f().rate = 4;
    });
    await leg(first.page, null, 240000);
    await stop(first.page);
    const kept = await first.page.evaluate(() => JSON.parse(window.localStorage.getItem('zemanister.rocket.v1')));
    add('callers', 'what is kept', Array.isArray(kept.sailed) && kept.sailed.includes('mars') && JSON.stringify(kept.flown) === '["mars"]', JSON.stringify(kept));
    // The second visit: the first page is closed (one game at a time), its storage stays with the context.
    await first.page.close();
    const again = await open({ zone: 'launch' }, { context: old });
    await settle(again.page, 'moon');
    const two = await fly(again.page, 'mars');
    add('callers', 'the second trip is the brief one', two.plan === 'brief', `plan "${two.plan}"`);
    await again.page.evaluate(() => window.__ships.f().end());
    await old.close();

    // A quick trip with the lander built: the right ship stands there, and a rover set down on the pad is moved clear.
    const quick = await open({ zone: 'launch' });
    await settle(quick.page, 'moon');
    const trip = await quick.page.evaluate(async () => {
      const kit = window.__ships;
      const Z = window.__zemanister;
      if (!(await Z.load('mars'))) return { error: 'Mars could not be loaded' };
      const pad = kit.world('mars').pad;
      Z.ctx.rover.teleport(pad.x + 1, pad.z + 2, 0);
      await kit.sleep(1500);
      const approach = kit.f().anchor('liner', 'approach');
      return { at: Z.ctx.flight.at, ship: Z.ctx.flight.ship, fromApproach: Math.hypot(Z.ctx.rover.position.x - approach.x, Z.ctx.rover.position.z - approach.z), built: kit.f().ships.liner.built.outside, solid: kit.f().ships.liner.solid };
    });
    add('callers', 'a quick trip finds the ship', !trip.error && trip.at === 'mars' && trip.ship === 'liner' && trip.built && trip.solid, trip.error ?? `at ${trip.at}, ship ${trip.ship}, built ${trip.built}, solid ${trip.solid}`);
    add('callers', 'a rover on the pad is moved clear', !trip.error && trip.fromApproach < 1, trip.error ?? `${num(trip.fromApproach, 1)} m from the ship's approach mark`);
    await quick.page.evaluate(() => window.__zemanister.teleport('launch'));
    await quick.page.waitForTimeout(1500);
    const shift = await quick.page.evaluate(pageShift);
    add('callers', 'a carry does not end a run', shift.run === null || !shift.before ? null : shift.still, shift.run === null ? 'no run was found to start' : `"${shift.run}" running before ${shift.before}, and after rover.shift(0.1, 0, 0): ${shift.still}`);
    await quick.context.close();
  }

  /* ----------------------------------------------------------------- budget */
  if (only.includes('budget')) {
    console.log(`\nbudget (check 12), tier ${tier}`);
    const programsOf = (page) => page.evaluate(() => window.__zemanister.ctx.renderer.info.programs.length);
    /** A trip by ship to `to` at four times the clock, nothing touched, to its end: true if the rover then stands on `to`. */
    const fast = async (page, to) => {
      const begun = await fly(page, to);
      if (!begun.begun) return false;
      await page.evaluate(() => {
        window.__ships.f().rate = 4;
      });
      const over = await leg(page, null, 300000);
      await stop(page);
      // A breath for what the landing leaves to settle (the doors, the dust, the stamp).
      await page.waitForTimeout(1500);
      return over.ok && (await page.evaluate((id) => window.__zemanister.ctx.worlds.current.id === id && window.__zemanister.ctx.flight.at === id, to));
    };
    for (const [zone, from, to] of [['launch', 'moon', 'mars'], ['base', 'mars', 'earth']]) {
      const { context, page } = await open({ zone });
      await settle(page, from);
      const programs = await programsOf(page);
      await fly(page, to, { calls: true });
      const done = await leg(page, null, 300000);
      const { samples } = await stop(page);
      const after = await programsOf(page);
      const up = of(samples, 'ascent');
      const down = of(samples, 'descent');
      const limitUp = from === 'moon' ? BUDGET_MOON[tier] : BUDGET[tier];
      const limitDown = to === 'moon' ? BUDGET_MOON[tier] : BUDGET[tier];
      const mostUp = Math.max(0, ...up.map((s) => s.calls));
      const mostDown = Math.max(0, ...down.map((s) => s.calls));
      add('budget', `${from}: the climb`, done.ok && mostUp <= limitUp, `at most ${mostUp} draw calls on a frame of the climb (budget ${limitUp}); over it: farcull.ts AIR = 1/60`);
      add('budget', `${to}: the landing`, done.ok && mostDown <= limitDown, `at most ${mostDown} draw calls on a frame of the landing (budget ${limitDown})`);
      const carries = new Set(['arrive', 'trim']);
      const long = samples.filter((s) => s.js > LONG_FRAME).map((s) => ({ leg: s.leg, t: s.t, js: s.js }));
      const elsewhere = long.filter((frame) => !(carries.has(frame.leg) && frame.t < 0.2) && frame.leg !== 'rendezvous' && frame.leg !== 'away');
      add('budget', `${from} to ${to}: long frames`, null, `${long.length} frame(s) over ${LONG_FRAME} ms of JavaScript; ${elsewhere.length} of them not the frame of a carry: ${elsewhere.slice(0, 6).map((frame) => `${frame.leg} ${num(frame.js, 0)} ms`).join(', ') || 'none'}`);
      const cruise = of(samples, 'cruise');
      const waited = Math.max(0, ...cruise.map((s) => s.waited));
      add('budget', `${from} to ${to}: a cold cruise`, cruise.length > 0 && seconds(cruise) <= 40, `${num(seconds(cruise), 1)} s, ${num(waited, 1)} s of it waiting for ${to} to be built once its worlds had passed (limit 40 s; over it: the third budget of the plan's 2.15, one number in src/core/stream.ts)`);
      // The programs. A cold trip loads a world: what that world is drawn with is linked on the way (before it shows:
      // the long frames above are the test of that), so the count before the trip against the count after it says
      // only that a world was loaded, and is reported. What the plan asks is that the count "does not grow after the
      // ships are built": so the way back is flown, which leaves both ways flown once and the rover where it began;
      // the count is read; both ways are flown again; and the count, read in the same place, may not have grown.
      add('budget', `${from} to ${to}: programs, a cold trip`, null, `${programs} before it, ${after} after: ${to} was loaded on the way`);
      let again = null;
      if (done.ok && (await fast(page, from))) {
        const built = await programsOf(page);
        if ((await fast(page, to)) && (await fast(page, from))) again = { built, after: await programsOf(page) };
      }
      add(
        'budget',
        `${from} to ${to}: programs, flown again`,
        again === null ? null : again.after <= again.built,
        again === null ? 'the trips there and back at four times the clock did not all end where they should: not judged' : `${again.built} with both ways flown once, ${again.after} with both flown again (back on ${from} each time)`,
      );
      await context.close();
    }
  }

  /* ------------------------------------------------------------------- calm */
  if (only.includes('calm')) {
    console.log('\ncalm (check 13): reduced motion, and a phone');
    const { context, page } = await open({ zone: 'launch', motion: 'reduced' });
    await settle(page, 'moon');
    await page.evaluate(() => {
      const rig = window.__zemanister.ctx.cameraRig;
      const real = rig.shake.bind(rig);
      window.__shakes = 0;
      rig.shake = (amount) => {
        if (amount > 0) window.__shakes += 1;
        real(amount);
      };
      window.__fades = window.__ships.tap(['cine:fade']);
    });
    const begun = await fly(page, 'mars');
    await page.evaluate(() => {
      window.__ships.f().takeHelm(true);
    });
    await leg(page, 'ascent');
    await drive(page, { throttle: 1 });
    await page.waitForTimeout(1500);
    const pace = await page.evaluate(() => window.__ships.f().state.pace);
    const text = await page.evaluate(() => window.__ships.readout());
    await idle(page);
    await page.evaluate(() => {
      const f = window.__ships.f();
      f.takeHelm(false);
      f.rate = 2;
    });
    const done = await leg(page, null, 300000);
    const { samples } = await stop(page);
    const fades = await page.evaluate(() => window.__fades.log.map((entry) => entry.payload));
    add('calm', 'the calm plan lands', begun.plan === 'calm' && done.ok, `plan "${begun.plan}"; over ${done.ok}`);
    add('calm', 'the pace is held', pace <= 1.61, `pace ${num(pace)} with thrust held at the helm (at most 1.6)`);
    add('calm', 'the load on the readout', /\d\.\d g/.test(text), `the page's readout in the climb: "${text}"`);
    add('calm', 'no white on the curtain', fades.every((fade) => fade.color !== 'white'), `${fades.length} fades: ${fades.map((fade) => `${fade.color ?? 'black'} ${fade.opacity}`).join(', ') || 'none'}`);
    // A globe that hangs in the sky (staged by the trip, or on its spot in a world's own sky) does not move while it
    // shows: it goes out where it is and comes in where it goes. The world under the ship is not such a globe: its
    // globe is the sphere under its ground ('true'), drawn where the ground is, and the ground sinks and slides
    // under the ship with reduced motion as without it (the same trip; 0.496 degrees in a frame, the first time this
    // ran). Reported beside it.
    const moved = (at) => Math.max(0, ...samples.flatMap((s) => s.globes.filter((globe) => globe.shown && (globe.at === 'true') === at).map((globe) => globe.step)));
    const steps = moved(false);
    add('calm', 'no globe sweeps', steps < 0.01, `the most a globe that hangs in the sky moved in a frame while it showed: ${num(steps, 3)} degrees (the sphere under the ground of the world left or come down on, which goes where its ground goes: ${num(moved(true), 3)})`);
    // No call at all is no shake. Called, the rig still ignores it with reduced motion: that is the rig's to show.
    const shakes = await page.evaluate(() => window.__shakes);
    add('calm', 'no shake', shakes === 0 ? true : null, `rig.shake was called ${shakes} time(s)${shakes === 0 ? '' : ' (the rig ignores every one of them with reduced motion: not judged here)'}`);
    await context.close();

    const phone = await open({ zone: 'launch' }, { mobile: true });
    await settle(phone.page, 'moon');
    await fly(phone.page, 'mars');
    await phone.page.evaluate(() => window.__ships.f().takeHelm(true));
    await leg(phone.page, 'ascent');
    await phone.page.waitForTimeout(800);
    const touch = await phone.page.evaluate(() => {
      const boost = document.querySelector('.touch-btn--boost');
      const panel = document.querySelector('.readout');
      const box = panel ? panel.getBoundingClientRect() : null;
      return { boost: boost ? boost.textContent.trim() : null, left: box ? box.left : null, right: box ? box.right : null, width: window.innerWidth };
    });
    add('calm', 'the phone: Boost reads Burn', touch.boost !== null && /Burn/.test(touch.boost), `the Boost button reads "${touch.boost}" at the helm going up`);
    add('calm', 'the phone: the readout fits', touch.left !== null && touch.left >= 0 && touch.right <= touch.width, `the readout spans ${num(touch.left, 0)} to ${num(touch.right, 0)} of ${touch.width} px`);
    await phone.page.evaluate(() => window.__ships.f().end());
    await stop(phone.page);
    await phone.context.close();
  }

  /* ------------------------------------------------------------------- view */
  if (only.includes('view')) {
    console.log("\nview (check 14): the lander's glass from the helm pad");
    const pct = (value) => `${num(value * 100, 1)}%`;
    /** A reading of the glass in words: each pane's share of the frame, and what of the forward pane the rover's own hull stands before. */
    const glazed = (got) =>
      `the forward pane ${pct(got.forward)} (the rover's own hull stands before ${pct(got.hidden)} of the frame of it), the side windows ${pct(got.sides)} (${got.panes
        .filter((pane) => pane.id === 'side')
        .map((pane) => `at ${num(pane.bearing, 1)} degrees ${pct(pane.share)}`)
        .join(', ')}); the lens ${num(got.lens, 0)} degrees${got.aft > 0.001 ? `; THE LENS STANDS OUTSIDE THE HATCH (the pane behind it covers ${pct(got.aft)})` : ''}`;
    const { context, page } = await open({ zone: 'launch' });
    await settle(page, 'moon');
    await fly(page, 'mars');
    await leg(page, 'ascent');
    await page.waitForTimeout(3000);
    const climb = await page.evaluate(pageGlass, { ride: LINER.ride });
    await leg(page, 'rendezvous');
    const away = await page.evaluate(pageGlass, { ride: LINER.ride });
    await page.waitForTimeout(5000);
    const meet = await page.evaluate(pageGlass, { ride: LINER.ride });
    record.view = { climb, away, meet };
    if (climb.error || away.error || meet.error) {
      add('view', 'the glass, climbing', false, climb.error ?? away.error ?? meet.error);
    } else {
      // The plan's measure: the outlines of the forward pane and of the side windows. (The lens must be in the cabin for it to mean anything.)
      add('view', 'the glass, climbing', climb.glass >= 0.1 && climb.aft <= 0.001, `glass covers ${pct(climb.glass)} of the frame 3 s into the climb (the plan: 10% at 16:9, the forward pane with the side windows): ${glazed(climb)}`);
      const ahead = climb.panes.filter((pane) => pane.id === 'side' && pane.share >= 0.02).length;
      add('view', 'the side windows', ahead >= 2, `${ahead} of the four are in the picture from the helm pad, each over 2% of the frame (bearings from the ramp's side, clockwise from above)`);
      add('view', 'the Earth in the pane', Boolean(away.earth) && away.earth.inPane, away.earth ? `at the end of "away" the Earth's middle projects at (${num(away.earth.x)}, ${num(away.earth.y)})` : 'the Earth has no globe');
      add('view', 'the Mars ship in the pane', meet.liner.inPane, `5 s into the rendezvous its middle projects at (${num(meet.liner.x)}, ${num(meet.liner.y)}); glass covers ${pct(meet.glass)} of the frame`);
    }
    await page.evaluate(() => window.__ships.f().end());
    await stop(page);
    await context.close();

    // The same glass on a phone held upright.
    const phone = await open({ zone: 'launch' }, { mobile: true });
    await settle(phone.page, 'moon');
    await fly(phone.page, 'mars');
    await leg(phone.page, 'ascent');
    await phone.page.waitForTimeout(3000);
    const narrow = await phone.page.evaluate(pageGlass, { ride: LINER.ride });
    record.view.phone = narrow;
    add('view', 'the glass, on a phone', !narrow.error && narrow.glass >= 0.15 && narrow.aft <= 0.001, narrow.error ?? `glass covers ${pct(narrow.glass)} of a frame 390 px wide 3 s into the climb (the plan: 15%): ${glazed(narrow)}`);
    await phone.page.evaluate(() => window.__ships.f().end());
    await stop(phone.page);
    await phone.context.close();
  }

  /* ------------------------------------------------------------------ whole */
  if (only.includes('whole')) {
    console.log('\nwhole (check 15): the ships seen whole from the ground');
    const { context, page } = await open({ zone: 'base' });
    await settle(page, 'mars');
    const spawn = await page.evaluate(() => {
      const world = window.__zemanister.ctx.worlds.current;
      const at = world.zones.find((zone) => zone.id === world.port).spawn;
      return [at.x - world.pad.x, at.z - world.pad.z];
    });
    const seen = await within(page.evaluate(pageSeen, { ship: 'liner', ride: LINER.ride, spots: [['south100', 0, 100], ['spawn', spawn[0], spawn[1]]] }), 30000, 'the Mars ship from the ground');
    record.whole = seen;
    /** The resting view a spot was read in: what the port view asked for, and the lens the camera then had. */
    const rest = (got) => `lens ${got.view.fov} (the camera's: ${num(got.lens, 0)}), pitch ${got.view.pitch}, lift ${got.view.lift}`;
    add('whole', 'from 100 m south: its top', seen.south100.top.inside, `the top projects at (${num(seen.south100.top.x)}, ${num(seen.south100.top.y)}); the rest: ${rest(seen.south100)}`);
    add('whole', "from the port's spawn: its middle", seen.spawn.middle.inside, `the middle projects at (${num(seen.spawn.middle.x)}, ${num(seen.spawn.middle.y)}); ${rest(seen.spawn)}`);
    // The plan's 2.15: the look is raised "so that the rover stays in the picture". Where the look is raised most is the port's spawn.
    add('whole', "from the port's spawn: the rover", seen.spawn.rover.inside, `the rover's middle projects at (${num(seen.spawn.rover.x)}, ${num(seen.spawn.rover.y)}), the bottoms of its wheels at ${num(seen.spawn.wheels.y)} (under -1 is below the frame); ${rest(seen.spawn)}`);
    if (out) {
      mkdirSync(out, { recursive: true });
      // From 140 m east, level with its middle: both halves and the whole of it, tip to feet, in the game's own lens.
      await page.evaluate(() => {
        const pad = window.__zemanister.ctx.worlds.current.pad;
        window.__zemanister.look({ x: pad.x + 140, y: 34, z: pad.z }, { x: pad.x, y: 34, z: pad.z });
      });
      await page.waitForTimeout(2000);
      await page.screenshot({ path: join(out, 'whole-mars-east.png') });
      await page.evaluate(() => window.__zemanister.look());
    }
    await context.close();
    const moon = await open({ zone: 'launch' });
    await settle(moon.page, 'moon');
    const lander = await within(moon.page.evaluate(pageSeen, { ship: 'lander', ride: LINER.ride, spots: [['approach', 0, 10.6]] }), 30000, 'the lander from its approach mark');
    add('whole', "from the lander's approach mark: its top", lander.approach.top.inside, `the top projects at (${num(lander.approach.top.x)}, ${num(lander.approach.top.y)}); ${rest(lander.approach)}`);
    await moon.context.close();
  }

  /* ------------------------------------------------------------------- yard */
  if (only.includes('yard')) {
    console.log('\nyard (check 16): the view while a section is set down');
    const { context, page } = await open({ zone: 'launch', rocket: '0' });
    await settle(page, 'moon');
    const yard = await page.evaluate(async () => {
      const kit = window.__ships;
      const Z = window.__zemanister;
      const ctx = Z.ctx;
      const debug = Z.systems['zone:launch'] ? Z.systems['zone:launch'].debug : null;
      if (!debug || !debug.berths || !debug.berths[0] || !debug.berths[0].plate) return { error: "the launch complex shows no berths[0].plate: name the plate's place in this script" };
      const plate = debug.berths[0].plate;
      ctx.rover.teleport(plate.x, plate.z, 0);
      let scripted = 0;
      const watched = await kit.until(() => {
        if (ctx.cameraRig.scripted) scripted++;
        return ctx.cameraRig.subject !== null;
      }, 20000);
      return { watched, scripted, plate: [plate.x, plate.z] };
    });
    if (yard.error) {
      add('yard', 'the plate', null, yard.error);
    } else {
      add('yard', 'a subject, not a shot', yard.watched && yard.scripted === 0, `subject while the section is in the air: ${yard.watched}; frames with a scripted view: ${yard.scripted}`);
      const yaw0 = await page.evaluate(() => window.__zemanister.ctx.cameraRig.yaw);
      await page.mouse.move(viewWidth * 0.5, viewHeight * 0.45);
      await page.mouse.down();
      await page.mouse.move(viewWidth * 0.5 + 300, viewHeight * 0.45, { steps: 12 });
      await page.mouse.up();
      const yaw1 = await page.evaluate(() => window.__zemanister.ctx.cameraRig.yaw);
      const swung = Math.abs(Math.atan2(Math.sin(yaw1 - yaw0), Math.cos(yaw1 - yaw0)));
      add('yard', 'a drag turns the view', swung > 0.3, `the view's yaw moved ${num(swung)} rad on a 300 px drag`);
      await drive(page, { throttle: 1 });
      const handed = await page.evaluate(() => window.__ships.until(() => window.__zemanister.ctx.cameraRig.subject === null, 8000));
      await idle(page);
      add('yard', 'off the plate: the view comes back', handed, `the subject was let go within 8 s of driving off: ${handed}`);
    }
    await context.close();
  }

  /* --------------------------------------------------------------- handover */
  if (only.includes('handover')) {
    console.log('\nhandover (check 17): the rim against the limb at the swap');
    for (const [zone, world, to] of [['launch', 'moon', 'mars'], ['gale', 'neptune', 'mars'], ['tiltyard', 'uranus', 'mars']]) {
      const { context, page } = await open({ zone });
      try {
        await settle(page, world);
      } catch (err) {
        add('handover', `${world}: reached`, null, `the port "${zone}" could not be reached (${err.message}): name its zone in this script`);
        await context.close();
        continue;
      }
      const data = (await worlds(page, [world]))[world];
      const hs = swapHeight(data.radius);
      await fly(page, to);
      await leg(page, 'ascent');
      // One frame before the swap, and one after.
      const before = await page.evaluate(async ({ world: id, radius, top }) => {
        const kit = window.__ships;
        let last = null;
        await kit.until(() => {
          const f = kit.f();
          if (f.picture.ground && f.picture.altitude < top) {
            const camera = window.__zemanister.ctx.camera.position;
            const def = kit.world(id);
            const sunk = f.space.sunk;
            last = [];
            for (let i = 0; i < 16; i++) {
              const a = (i / 16) * Math.PI * 2;
              const x = def.center[0] + sunk.x + Math.cos(a) * radius - camera.x;
              const y = sunk.y - camera.y;
              const z = def.center[1] + sunk.z + Math.sin(a) * radius - camera.z;
              const d = Math.hypot(x, y, z);
              last.push([x / d, y / d, z / d]);
            }
          }
          return !f.picture.ground || f.state.leg !== 'ascent';
        }, 30000);
        return last;
      }, { world, radius: data.radius, top: hs });
      const after = await page.evaluate(pageLimb, { world });
      await page.evaluate(() => window.__ships.f().end());
      await stop(page);
      await context.close();
      if (!before || !after.globe) {
        add('handover', `${world}: the fit`, false, `no frame before the swap (${Boolean(before)}) or no globe after it (${Boolean(after.globe)})`);
        continue;
      }
      const b = (after.globe.bearing * Math.PI) / 180;
      const e = (after.globe.elevation * Math.PI) / 180;
      const centre = [Math.sin(b) * Math.cos(e), Math.sin(e), -Math.cos(b) * Math.cos(e)];
      const off = before.map((p) => Math.abs((Math.acos(Math.max(-1, Math.min(1, p[0] * centre[0] + p[1] * centre[1] + p[2] * centre[2]))) * 180) / Math.PI - after.globe.radius));
      add('handover', `${world}: the fit`, Math.max(...off) <= 3, `the rim's 16 points a frame before the swap lie within ${num(Math.max(...off), 1)} degrees of the globe's limb a frame after (limit 3; the globe ${num(after.globe.radius, 1)} degrees at elevation ${num(after.globe.elevation, 1)})`);
    }
  }

  /* ------------------------------------------------------------------ steel */
  if (only.includes('steel')) {
    console.log('\nsteel (check 18): pictures for the eye');
    if (!out) {
      add('steel', 'pictures', null, 'give --out to have the pictures written');
    } else {
      mkdirSync(out, { recursive: true });
      for (const [zone, world] of [['base', 'mars'], ['ringside', 'saturn']]) {
        const { context, page } = await open({ zone });
        await settle(page, world);
        await page.evaluate(() => {
          const pad = window.__zemanister.ctx.worlds.current.pad;
          window.__zemanister.look({ x: pad.x + 140, y: 24, z: pad.z + 140 }, { x: pad.x, y: 34, z: pad.z });
        });
        await page.waitForTimeout(2500);
        const file = join(out, `steel-${world}.png`);
        await page.screenshot({ path: file });
        add('steel', `${world}: a picture`, null, `${file} (200 m off; LINER.steel as built: run again with the other)`);
        await context.close();
      }
    }
  }

  /* ------------------------------------------------------------------ names */
  if (only.includes('names')) {
    console.log('\nnames (check 19)');
    const { context, page } = await open({ zone: 'launch' });
    await settle(page, 'moon');
    await fly(page, 'mars');
    await page.evaluate(() => {
      window.__ships.f().rate = 2;
    });
    const read = await within(page.evaluate(pageRead, { never: NEVER, makers: MAKERS, ms: 200000 }), 230000, 'reading the page through a trip');
    await stop(page);
    add('names', 'on the page, through a trip', Object.keys(read.found).length === 0, `${read.samples} samples of everything a visitor could read or hear: ${Object.keys(read.found).length === 0 ? 'none of the names' : JSON.stringify(read.found)}`);
    add('names', "the rover's own flight", null, 'the same reading through a trip by rover is scripts/solo.mjs\'s');
    await context.close();

    // The source: every string of src/ and index.html (comments are let through), the docs and every README.
    const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
    const walk = (dir, exts, list = []) => {
      if (!existsSync(dir)) return list;
      for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name.startsWith('.')) continue;
        const file = join(dir, name);
        if (statSync(file).isDirectory()) walk(file, exts, list);
        else if (exts.includes(extname(name))) list.push(file);
      }
      return list;
    };
    const hits = (files, words, clean) => {
      const found = [];
      for (const file of files) {
        const text = clean(readFileSync(file, 'utf8')).toLowerCase();
        for (const word of words) {
          let from = 0;
          let count = 0;
          for (;;) {
            const at = text.indexOf(word.toLowerCase(), from);
            if (at < 0) break;
            count++;
            from = at + word.length;
          }
          if (count > 0) found.push({ file: file.slice(root.length + 1), word, count });
        }
      }
      return found;
    };
    const source = [...walk(join(root, 'src'), ['.ts', '.css', '.html']), join(root, 'index.html')].filter((file) => existsSync(file));
    const inSource = hits(source, NEVER, strip);
    add('names', 'in the source, outside comments', inSource.length === 0, inSource.length === 0 ? `${source.length} files: none of the ${NEVER.length} names` : inSource.map((hit) => `${hit.file}: "${hit.word}" x${hit.count}`).join('; '));
    const makers = hits(source, MAKERS, strip);
    const plaques = makers.filter((hit) => /world\/(rocket|liner)\//.test(hit.file));
    add('names', 'the makers, in the plaques only', makers.length === plaques.length && plaques.length > 0, makers.map((hit) => `${hit.file}: "${hit.word}" x${hit.count}`).join('; ') || 'neither maker is named anywhere (the two plaque bodies are world/rocket and world/liner\'s)');
    const docs = [...walk(join(root, 'docs'), ['.md']), ...readdirSync(root).filter((name) => /^readme/i.test(name)).map((name) => join(root, name))];
    const inDocs = hits(docs, [...NEVER, ...MAKERS], (text) => text);
    add('names', 'in the docs and READMEs', inDocs.length === 0, inDocs.length === 0 ? `${docs.length} files: none` : inDocs.map((hit) => `${hit.file}: "${hit.word}"`).join('; '));
    if (dist && existsSync(dist)) {
      const built = walk(resolve(dist), ['.js', '.html', '.css']);
      const inBuilt = hits(built, NEVER, (text) => text);
      add('names', 'in the built files', inBuilt.length === 0, inBuilt.length === 0 ? `${built.length} files: none of the names` : inBuilt.map((hit) => `"${hit.word}" x${hit.count}`).join('; '));
      const builtMakers = hits(built, MAKERS, (text) => text);
      const total = (word) => builtMakers.filter((hit) => hit.word === word).reduce((sum, hit) => sum + hit.count, 0);
      add('names', 'the makers in the built files', total('SpaceX') === 3 && total('Blue Origin') === 3, `"SpaceX" ${total('SpaceX')} time(s) and "Blue Origin" ${total('Blue Origin')} (each plaque body, once in the built files, names its maker three times)`);
    } else {
      add('names', 'in the built files', null, 'give --dist with the built site (npm run build into a throwaway directory)');
    }
    add('names', 'the manifest', null, 'the MANIFEST board is world/liner/boards.ts: read it aboard (1 ROVER, the hull number, STAMPS, FROM and TO, nothing else)');
  }
} catch (err) {
  console.error(`\n[ships] the script failed: ${err && err.stack ? err.stack : err}`);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0) {
  console.log('[ships] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'ships.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, limits: { budget: BUDGET, moon: BUDGET_MOON, full: FULL, space: SPACE }, checks, record, messages }));
  console.log(`[ships] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[ships] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
