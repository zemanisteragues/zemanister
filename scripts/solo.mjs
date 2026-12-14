#!/usr/bin/env node
/**
 * The rover's own flight: the launch plate, the lift-off and what the world takes back, the
 * funnel, open space with its mark and its pulls, the hold above a world that is not ready,
 * the way down, every way out, a destination changed on the way, and a flight between two
 * further worlds. What is built and why is written down in src/world/flight/solo.ts; every
 * number is in src/world/flight/solo/plan.ts (SOLO) and src/contract/space.ts (SPACE, FIELD).
 * This drives `window.__zemanister.systems.flight.debug` (`f`) and its `solo` (`s`) and FAILS
 * when an expectation is not met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/solo.mjs --url "http://localhost:5191/" --out /abs/solo
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q,
 *                       rocket and the parameters a group needs are set by this script.
 *   --only <a,b>        Groups to run. Default: all of them, in this order:
 *                       plate, off, climb, space, wait, down, alone, ways, reaim, far, calm.
 *   --quality <tier>    high | medium | low. Default high. The draw calls of a climb and of a
 *                       descent are held to that tier's budget: run it once per tier.
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --out <dir>         Where to write solo.json (every check and what each flight recorded).
 *                       Default: not written.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * THE GROUPS (each on a page of its own, with storage of its own; the numbers are those of the
 * build plan's checks of the rover's own flight, 1 to 10):
 *   plate   1   the plate with no lander and with one: shown, lit, two draw calls, its card and
 *               its prompt; a flight begins with no lander; it does not begin for a rover that
 *               is held, afloat by somebody else, in a run or aboard.
 *   off     2   begun, Rise for 0.3 s, let go: back on its wheels within 4 s, nothing said.
 *   climb   3   Rise held from the Moon's plate: the seconds to the swap height, the funnel,
 *               the bend, draw calls; let go at 100 m; the latch.
 *   space   4   thrust held: the top speed, the view (also with the CPU slowed six times), the
 *               floor, the homing pull with nothing touched, the mark and the side it names,
 *               the tug of a world passed; and the field of staged globes, from the data.
 *   wait    5   a destination held back 20 s: the rover holds above it, then comes down.
 *   down    6   Sink and thrust held all the way down onto Mars.
 *   alone   7   nothing touched from above Mars; let go over a void of Jupiter; over Earth's sea.
 *   ways    8   the reset key over the black hole, the map, a load that is denied.
 *   reaim   9   bound for Mars, Sink held over Saturn: it lands on Saturn.
 *   far     10  Saturn to Pluto; Saturn's own pull does not reach a rover that flies itself.
 *   calm    —   reduced motion (the plan's 1.8): 70 m/s at most in open space.
 * Every group that flies also judges what was said and kept meanwhile: no notice but an
 * arrival's own (a stamp, a world now on the map), no record, and no storage key written but
 * the passport's, the unlocked worlds' (zemanister.progress.v1), the flight's, the outfit a
 * stamp earns, and the quality tier (the frame watchdog's, whatever the rover is doing).
 * Three more are written on these pages by somebody who is not the flight, each read in the
 * code that writes it, and each allowed for what it is and no further:
 *   zemanister.ui.seen.v1    the interface's list of the worlds the visitor has stood on
 *                            (src/ui/index.ts `noteSeen`): written as it is made, on the Moon,
 *                            and at every 'world:change'. Judged for what it HOLDS: no world
 *                            the rover only flew over.
 *   zemanister.companion.v1  every page here is a first visit, and 7 s into one that it has
 *                            spent in the picture the companion says its one greeting ("…
 *                            is tagging along. The pause menu can send it home.") and keeps
 *                            that it has (src/world/companion.ts, HELLO_AFTER). It is out of
 *                            the picture while `worlds.travelling`, so it falls on the plate
 *                            or after a touch-down. Allowed once a page. (The pages are not
 *                            run with companion=0: its two draw calls belong in the counts.)
 *   zemanister.wormhole.v1   4 s after Saturn's port is first entered the wormhole's one line
 *                            ("New here: a wormhole, …") is said and kept
 *                            (src/world/wormhole.ts `heed`, FOUND). Allowed only on a page
 *                            whose rover has STOOD on Saturn (reaim, far), never on one that
 *                            flew over it.
 *
 * WHAT IS DIFFERENT FROM THE PLAN'S CHECKS.
 *   1  On the orchestrator's word the rover may fly itself from the first minute. So with
 *      `rocket=0` the plate is LIT and a flight begins, and its card says nothing of a lander
 *      or of sections; there is no unlit plate to refuse on.
 *   4  "Never under 338 m" is judged from when the rover has come up to the floor. The ground
 *      gives way at the swap height (320 m on the Moon, 200 on the smallest worlds) and the
 *      leg is 'space' from there, with the rover still rising to the floor at 340: read from
 *      the leg's first frame, the lowest it is "in open space" is the swap height itself.
 *      And the half turn is made clear of every world (thrust is held on until `s.over` is
 *      null): over a world passed that world's line has the note, and the side is not read.
 *   5  The plan holds the destination back with `f.hold(20)`. A rover from the Moon is 40 s
 *      on its way, so those 20 s are over before it is there: this holds it back for 180 s,
 *      watches the wait for 8 s and lets go with `f.hold(0)`. The 8 s begin once the rover is
 *      down at the floor: it comes over the swap height at speed and levels off 400 m up or
 *      more, and the destination's pull sets it on the floor from there (SOLO.home.settle;
 *      30 s are given for it, and judged).
 *   6  Where the floor opens is read on the frame the flight first has the rover through it
 *      (`s.diving`), not on the first frame under 338 m. The floor is a spring: with Sink held
 *      a rover that has coasted out of the mouth presses some metres into it where it is shut
 *      (SOLO.wall.ease) and is let through only once it is back inside the mouth. How far it
 *      was pressed is printed.
 *   7  Jupiter's middle is no void: its main deck, 44 m in radius, lies under the whole mouth
 *      (37.5 m), and a rover that touches nothing comes down on it. So, as over Earth's sea,
 *      the rover is steered out, to a void between the decks that is found from the ground
 *      itself (nothing to stand on within 16 m, the nearest such to the port's spawn), and
 *      let go there. Judged: it is held up on the floor that waits (never lower than SOLO's
 *      own worst case under it), it is led towards the port's spawn, and it comes down on a
 *      deck on its wheels with no recall.
 *   8  `f.deny` fails the load at the answer, with the rover still on the plate, where the
 *      flight is simply called off. To see it TURN BACK, Rise is held from before the answer:
 *      a rover that is already rising is not dropped, it turns back once it is a trip.
 *
 * WHAT IS REPORTED AND NOT FAILED ON. The seconds of each leg of the flights that land (the
 * plan's "about a minute"). Whether the HUD draws its arrow (the element is the interface's:
 * the mark's event and the readout's note are what is judged). The heading's swing over
 * Saturn where the rover crossed within 30 m of its axis (there the tug lies along the way).
 * What stands on a pad when the rover arrives (the ships are another package's: `f.ships` is
 * printed where it is there).
 *
 * WHAT IS RECKONED AND MAY NEED TURNING (the numbers are at the top of this file). The climb
 * to the swap height in 16 ± 2 s: with only Rise held the funnel paces it, and SOLO's header
 * reckons 16.8 s from the Moon's plate. The fall-back at 100 m: the plan's -13 ± 2 m/s within
 * 1.5 s is 0.39 of the thrust AT 100 m, reached at once. The float comes to a speed at 1.6 a
 * second and the rover has drifted on up and fallen lower by then, where its thrust is less:
 * stepped through it is -10 after 1.5 s and never under -11.5. So the plan's number is
 * printed, and what is judged is the rule it stands for: 2.5 s after it was let go the rover
 * falls at the world's share of its thrust at the height it is then at, within a fifth.
 *
 * WHAT IT CANNOT SEE. Headless Chrome has no real GPU: draw calls and where things are are
 * counted, GPU time is not. Whether the world falling away reads as a climb, whether the pull
 * is felt and the field of globes reads as worlds with black between them is for a person.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no `flight.debug.solo`: the wiring is not in).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const GROUPS = ['plate', 'off', 'climb', 'space', 'wait', 'down', 'alone', 'ways', 'reaim', 'far', 'calm'];
/** scripts/perf.mjs: draw calls of a view on a further world, and on the Moon, by tier. */
const BUDGET = { high: 260, medium: 180, low: 130 };
const MOON_BUDGET = { high: 360, medium: 345, low: 235 };
/**
 * Check 3. The climb, seconds; the funnel, metres outside. Let go at `release` metres: the plan's
 * number (`fall` ± `fallSlack` m/s within `within` s), which is reported, and the rule it stands
 * for, which is judged `settle` seconds on, when the float has come to it (± `shareSlack`).
 */
const CLIMB = { seconds: 16, slack: 2, over: 9, release: 100, fall: -13, fallSlack: 2, within: 1.5, settle: 2.5, shareSlack: 0.2 };
/** SOLO.low.rise: rise and sink below the floor, m/s by height. */
const RISE = { base: 6, perMetre: 0.27, most: 90 };
/** Check 4. Top speed, the floor (the lowest a rover may be once it has come up to SPACE.floor, 340 m), the homing after 15 s idle, a view that cut (metres the lens moved against the rover in one frame; radians it turned). */
const SPACE_CHECK = { speed: 138, slack: 4, floor: 338, closing: 30, cut: 8, yawCut: 0.6 };
/** SPACE.floor, metres. */
const FLOOR = 340;
/** Check 5 and 6. The hold, the floor's mouth (a quarter of Mars's radius, and the funnel's 9 m), on its wheels within, sideways at the ground. */
const DOWN = { hold: 340, holdSlack: 5, mouth: 47 + 9, wheels: 20, sideways: 10 };
/** Check 5: the destination is held back for `seconds` (`f.hold`), the wait is watched for `watch`, then it is let go (`f.hold(0)`). */
const HOLD = { seconds: 180, watch: 8 };
/**
 * Check 7, over a void. SOLO.ground.floor, and the most a rover dips under it there (SOLO.ground:
 * 10 to 12 m with Sink held all the way down; let go, it comes to rest on it). `clear`: the void
 * it is let go over has nothing to stand on within this many metres. `nearer`: led, it ends at
 * least this much nearer the port's spawn than the farthest it was from it over the void.
 */
const VOID = { floor: 60, give: 12, clear: 16, nearer: 3 };
/** SOLO.space.calm. */
const CALM_SPEED = 70;
/** What a flight may write and say (see the header). */
// (`zemanister.mark.`: planting's own entry. A rover that stands still on fresh ground is shown the offer to plant, and the
// store counts how often that was explained (`told` in src/core/marks.ts): written with nothing planted, on any world.)
const KEYS = [/^zemanister\.passport\./, /^zemanister\.progress\./, /^zemanister\.rocket\./, /^zemanister\.outfit\./, /^zemanister\.quality$/, /^zemanister\.ui\.seen\./, /^zemanister\.companion\./, /^zemanister\.mark\./];
const NOTICES = [/^Passport stamp/, /is now on your map/];
/** The companion's one greeting on a first visit: once a page at the most. */
const GREETING = / is tagging along\. The pause menu can send it home\.$/;
/** What the wormhole writes and says on a first arrival at Saturn's port: only on a page whose rover has stood on Saturn. */
const SATURN = { key: /^zemanister\.wormhole\./, notice: /^New here: a wormhole/ };
/** Where the interface keeps the worlds the visitor has stood on, and the world it is made on. */
const SEEN_KEY = 'zemanister.ui.seen.v1';
const HOME = 'moon';

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: watch storage, call hooks at the end of every frame, and leave a few helpers at `window.__solo`. */
function installKit() {
  const raf = window.requestAnimationFrame.bind(window);
  const HANDS_OFF = { throttle: 0, steer: 0, brake: false, boost: false, hop: false };
  const kit = {
    /** Called at the end of every animation frame the page asks for. */
    hooks: new Set(),
    /** Every storage key written since the page was opened. */
    writes: [],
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
    f: () => window.__zemanister.systems.flight.debug,
    s: () => window.__zemanister.systems.flight.debug.solo,
    /** Hold these controls and no others. */
    drive(controls = {}) {
      window.__zemanister.drive({ ...HANDS_OFF, ...controls });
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
    /** Metres from the rover to a world's axis, on the level. */
    range(world) {
      const def = kit.world(world);
      const p = window.__zemanister.ctx.rover.position;
      return Math.hypot(p.x - def.center[0], p.z - def.center[1]);
    },
    /** A world's definition, by id: the one whose centre the lattice has there. */
    world(id) {
      const Z = window.__zemanister;
      for (let x = -1000; x <= 3000; x += 1000) {
        for (let z = -1000; z <= 1000; z += 1000) {
          const def = Z.ctx.worlds.at(x, z);
          if (def.id === id) return def;
        }
      }
      throw new Error(`no world "${id}" on the lattice`);
    },
    /** The height at which a world's ground gives way to its globe (SPACE.swap). */
    swap: (id) => Math.min(330, Math.max(200, 1.27 * kit.world(id).radius)),
    /** The floor of open space, metres (SPACE.floor). */
    floor: 340,
    /**
     * A void of the world `def`: a point with nothing to stand on at it or within `clear` metres
     * of it, between 0.3 and 0.6 of the world's radius from its axis (inside the funnel of a
     * rover 90 m up); of those, the nearest to `spawn`. Null: there is none, or the ground is
     * not built (it answers 'void' everywhere, which is no test). Asked of the ground itself,
     * as the flight asks it (`ctx.terrain.surfaceAt`).
     */
    hollow(def, spawn, clear) {
      const terrain = window.__zemanister.ctx.terrain;
      const empty = (x, z) => terrain.surfaceAt(x, z) === 'void';
      if (empty(spawn.x, spawn.z)) return null;
      let best = null;
      let least = Infinity;
      for (let r = 0.3 * def.radius; r <= 0.6 * def.radius; r += 5) {
        for (let k = 0; k < 48; k++) {
          const a = (k / 48) * Math.PI * 2;
          const x = def.center[0] + Math.sin(a) * r;
          const z = def.center[1] + Math.cos(a) * r;
          let free = empty(x, z);
          // Two rings round it, sixteen points each: 6 m apart at the most, and the narrowest deck is a bridge 8 m wide.
          for (let ring = 1; free && ring <= 2; ring++) {
            for (let j = 0; free && j < 16; j++) free = empty(x + Math.sin((j / 16) * Math.PI * 2) * clear * (ring / 2), z + Math.cos((j / 16) * Math.PI * 2) * clear * (ring / 2));
          }
          if (!free) continue;
          const d = Math.hypot(x - spawn.x, z - spawn.z);
          if (d < least) {
            least = d;
            best = { x, z };
          }
        }
      }
      return best;
    },
    /** Stand the rover on the plate of the world it is on, nose towards `to`'s axis, hands off. */
    async toPlate(to) {
      const Z = window.__zemanister;
      kit.drive();
      if (kit.s().active) kit.s().end();
      await kit.until(() => !kit.s().active && !Z.ctx.rover.weightless, 3000);
      const plate = kit.s().plate;
      const there = kit.world(to);
      Z.ctx.rover.teleport(plate.x, plate.z, Math.atan2(-(there.center[0] - plate.x), -(there.center[1] - plate.z)));
      await kit.sleep(900);
      return plate;
    },
    /** From the plate: begin a flight to `to`. `controls`: held from before the flight begins. */
    async begin(to, controls) {
      await kit.toPlate(to);
      if (controls) kit.drive(controls);
      return kit.s().start(to);
    },
    /** Hold Rise (and `more`) until the rover is `target` metres up, or in open space ('space'). Seconds it took; -1: the flight ended or `ms` passed. */
    async rise(target, ms = 60000, more = {}) {
      const s = kit.s();
      const started = performance.now();
      kit.drive({ hop: true, ...more });
      const ok = await kit.until(() => !s.active || (target === 'space' ? s.leg === 'space' || s.leg === 'approach' : s.altitude >= target), ms);
      return ok && s.active ? (performance.now() - started) / 1000 : -1;
    },
    /** Hold `controls` until `test()`; seconds it took, -1: the flight ended or `ms` passed. */
    async hold(controls, test, ms = 60000) {
      const s = kit.s();
      const started = performance.now();
      kit.drive(controls);
      const ok = await kit.until(() => !s.active || test(), ms);
      return ok && s.active ? (performance.now() - started) / 1000 : -1;
    },
    /**
     * Watch a flight frame by frame from now on. `stop()` gives what was seen: the worst of the
     * funnel, of the bend and of the view; the draw calls while a world's ground showed, by
     * world; the lowest it was in open space once it had come up to the floor, with the floor
     * shut or not yet gone through (null: it never came up to it); the fastest; whatever was a
     * cut-scene.
     */
    watch() {
      const Z = window.__zemanister;
      const s = kit.s();
      const rover = Z.ctx.rover;
      const camera = Z.ctx.camera;
      const seen = { frames: 0, over: 0, drawn: 0, speed: 0, cap: 0, floor: Infinity, tug: 0, cut: 0, yawCut: 0, calls: {}, cinematic: false, scripted: false, stowed: false, legs: [] };
      let last = null;
      // It has come up to the floor of open space, on this stretch of it.
      let reached = false;
      const hook = () => {
        if (!s.active) {
          last = null;
          return;
        }
        seen.frames++;
        if (seen.legs[seen.legs.length - 1] !== s.leg) seen.legs.push(s.leg);
        seen.over = Math.max(seen.over, s.funnel.over);
        seen.drawn = Math.max(seen.drawn, Math.abs(s.drawn));
        seen.speed = Math.max(seen.speed, s.speed);
        seen.cap = Math.max(seen.cap, s.cap);
        seen.tug = Math.max(seen.tug, s.tug);
        // The floor: the lowest it is in open space once it has come up to it (the leg is 'space' from the swap height, 320 m on the Moon and 200 on the smallest worlds, and the rover is still rising to the floor from there), and not on its way down through it where it is open.
        if (s.leg === 'space' || s.leg === 'approach') {
          if (s.altitude >= kit.floor) reached = true;
          if (reached && !s.diving) seen.floor = Math.min(seen.floor, s.altitude);
        } else reached = false;
        if (Z.ctx.state.cinematic) seen.cinematic = true;
        if (Z.ctx.cameraRig.scripted) seen.scripted = true;
        if (rover.stowed) seen.stowed = true;
        const shown = Z.ctx.worlds.shown;
        if (shown) seen.calls[shown] = Math.max(seen.calls[shown] ?? 0, Z.renderStats().calls);
        const now = { cx: camera.position.x, cy: camera.position.y, cz: camera.position.z, rx: rover.position.x, ry: rover.position.y, rz: rover.position.z, yaw: Z.ctx.cameraRig.yaw };
        if (last) {
          // The lens against the rover: on a cut it moves by metres that the rover did not.
          const moved = Math.hypot(now.cx - last.cx - (now.rx - last.rx), now.cy - last.cy - (now.ry - last.ry), now.cz - last.cz - (now.rz - last.rz));
          seen.cut = Math.max(seen.cut, moved);
          let turned = Math.abs(now.yaw - last.yaw) % (Math.PI * 2);
          if (turned > Math.PI) turned = Math.PI * 2 - turned;
          seen.yawCut = Math.max(seen.yawCut, turned);
        }
        last = now;
      };
      kit.hooks.add(hook);
      return {
        seen,
        stop() {
          kit.hooks.delete(hook);
          return { ...seen, floor: Number.isFinite(seen.floor) ? seen.floor : null };
        },
      };
    },
  };
  const setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    kit.writes.push(String(key));
    return setItem.call(this, key, value);
  };
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      try {
        callback(time);
      } finally {
        for (const hook of [...kit.hooks]) {
          try {
            hook();
          } catch {
            kit.hooks.delete(hook);
          }
        }
      }
    });
  window.__solo = kit;
}

/** Wait until the rover stands on `world` with nothing else in charge and the flight shows its `solo`. */
async function pageSettle({ world, ms }) {
  const kit = window.__solo;
  const Z = window.__zemanister;
  const ok = await kit.until(() => {
    const state = Z.state();
    const flight = Z.systems.flight;
    return state.started && state.world === world && !state.transit && !state.cinematic && !state.loading && Boolean(flight && flight.debug && flight.debug.solo);
  }, ms);
  if (!ok) {
    const state = Z.state();
    const flight = Z.systems.flight;
    return { error: `the rover never stood on ${world} with the flight's solo to drive (world ${state.world}, started ${state.started}, loading ${state.loading}, flight ${Boolean(flight)}, solo ${Boolean(flight && flight.debug && flight.debug.solo)})` };
  }
  await kit.sleep(2800);
  return { ok: true };
}

/** Check 1: the plate as it lies, what it costs, its card, and whether it is offered to a rover that stands on it. */
async function pagePlate() {
  const kit = window.__solo;
  const Z = window.__zemanister;
  const s = kit.s();
  await kit.toPlate('mars');
  const focused = await kit.until(() => Z.ctx.interactions.focused && Z.ctx.interactions.focused.id === 'flight:plate', 3000);
  const item = Z.ctx.interactions.all.find((one) => one.id === 'flight:plate');
  let meshes = 0;
  let casters = 0;
  let found = false;
  Z.ctx.scene.traverse((node) => {
    if (node.name !== 'launch-plate') return;
    found = true;
    node.traverse((part) => {
      if (!part.isMesh || !part.visible) return;
      meshes++;
      if (part.castShadow) casters++;
    });
  });
  const pad = Z.ctx.worlds.current.pad;
  const card = item && item.card ? [item.card.kicker, item.card.title, item.card.body, ...(item.card.facts ?? []).map((fact) => `${fact.label} ${fact.value}`)].join(' | ') : null;
  return { plate: { x: s.plate.x, z: s.plate.z, shown: s.plate.shown, lit: s.plate.lit }, south: s.plate.z - pad.z, aside: s.plate.x - pad.x, found, meshes, casters, focused, prompt: item ? item.prompt : null, card, built: Z.ctx.flight.built };
}

/** Check 1: a flight begins from the plate, and does not for a rover that somebody has. */
async function pageRefusals() {
  const kit = window.__solo;
  const Z = window.__zemanister;
  const s = kit.s();
  const f = kit.f();
  const rover = Z.ctx.rover;
  const out = {};
  const off = async () => {
    if (s.active) s.end();
    await kit.until(() => !s.active && !rover.weightless, 3000);
  };
  await kit.toPlate('mars');
  rover.setHeld(true);
  out.held = s.start('mars');
  rover.setHeld(false);
  await off();
  rover.setWeightless({});
  out.afloat = s.start('mars');
  rover.setWeightless(null);
  await off();
  await kit.toPlate('mars');
  // In a run: any challenge of this world, begun with no countdown.
  const def = Z.ctx.worlds.current.activities[0];
  if (def) {
    Z.ctx.activities.start(def.id, { countdown: 0 });
    await kit.sleep(300);
    out.run = Z.ctx.activities.current ? s.start('mars') : null;
    Z.ctx.activities.cancel('solo.mjs');
    await off();
  } else out.run = null;
  // Aboard: where the flight's debug can put the rover on a ship.
  if (typeof f.board === 'function' && Z.ctx.flight.built) {
    try {
      f.board();
      await kit.until(() => Z.ctx.flight.aboard !== null, 4000);
      out.aboard = Z.ctx.flight.aboard !== null ? s.start('mars') : null;
    } catch (error) {
      out.aboard = null;
      out.aboardError = String(error && error.message ? error.message : error);
    }
    await off();
  } else out.aboard = null;
  // And it begins for a rover that stands free on the plate.
  out.free = await kit.begin('mars');
  out.leg = s.leg;
  out.busy = Z.ctx.flight.busy;
  out.way = Z.ctx.flight.way;
  out.weightless = rover.weightless;
  await off();
  return out;
}

/** Check 2: begun, Rise for 0.3 s, let go. */
async function pageOff() {
  const kit = window.__solo;
  const Z = window.__zemanister;
  const s = kit.s();
  const rover = Z.ctx.rover;
  const tap = kit.tap(['ui:notice', 'flight:trip', 'activity:cancel']);
  const began = await kit.begin('mars');
  await kit.sleep(600);
  const hover = { weightless: rover.weightless, busy: Z.ctx.flight.busy, travelling: Z.ctx.worlds.travelling, leg: s.leg };
  const y0 = rover.position.y;
  kit.drive({ hop: true });
  await kit.sleep(300);
  kit.drive();
  const lifted = rover.position.y - y0;
  const started = performance.now();
  const down = await kit.until(() => !s.active && !rover.weightless && rover.grounded, 6000);
  const seconds = (performance.now() - started) / 1000;
  await kit.sleep(600);
  tap.stop();
  return { began, hover, lifted, down, seconds, busy: Z.ctx.flight.busy, travelling: Z.ctx.worlds.travelling, heard: tap.log.map((entry) => `${entry.type}${entry.payload && entry.payload.text ? `: ${entry.payload.text}` : ''}`) };
}

/** Check 3, first flight: Rise held from the plate to the swap height. */
async function pageClimb({ to }) {
  const kit = window.__solo;
  const Z = window.__zemanister;
  const s = kit.s();
  const here = Z.ctx.worlds.current;
  const swap = kit.swap(here.id);
  if (!(await kit.begin(to))) return { error: 'the flight did not begin on the plate' };
  const watch = kit.watch();
  const started = performance.now();
  kit.drive({ hop: true });
  // Where it is over the world's middle when the funnel is at its narrowest (0.9 of the swap height).
  let axis = null;
  const narrow = () => {
    if (axis === null && s.altitude >= 0.9 * swap) axis = kit.range(here.id);
  };
  kit.hooks.add(narrow);
  const up = await kit.until(() => !s.active || s.altitude >= swap, 60000);
  const seconds = (performance.now() - started) / 1000;
  kit.hooks.delete(narrow);
  const shown = Z.ctx.worlds.shown;
  await kit.until(() => !s.active || s.leg === 'space' || s.leg === 'approach', 4000);
  await kit.sleep(400);
  const seen = watch.stop();
  const out = { up: up && s.active, seconds, swap, axis, radius: here.radius, shownAtSwap: shown, shownAfter: Z.ctx.worlds.shown, leg: s.leg, travelling: Z.ctx.worlds.travelling, way: Z.ctx.flight.way, phase: Z.ctx.flight.phase, seen };
  kit.drive();
  s.end();
  await kit.until(() => !s.active, 3000);
  await kit.sleep(500);
  out.after = { world: Z.state().world, shown: Z.ctx.worlds.shown, travelling: Z.ctx.worlds.travelling, weightless: Z.ctx.rover.weightless };
  return out;
}

/** Check 3, second flight: let go at 100 m; and what a rover that is let go does then. */
async function pageRelease({ at, low, high, within, settle }) {
  const kit = window.__solo;
  const Z = window.__zemanister;
  const s = kit.s();
  const rover = Z.ctx.rover;
  if (!(await kit.begin('mars'))) return { error: 'the flight did not begin on the plate' };
  if ((await kit.rise(at)) < 0) return { error: `it never reached ${at} m` };
  kit.drive();
  const started = performance.now();
  let inBand = -1;
  let atLimit = null;
  let settled = null;
  let least = Infinity;
  while (performance.now() - started < 4000) {
    await kit.frame();
    const t = (performance.now() - started) / 1000;
    const vy = rover.velocity.y;
    least = Math.min(least, vy);
    if (inBand < 0 && vy >= low && vy <= high) inBand = t;
    if (atLimit === null && t >= within) atLimit = vy;
    // Once the float has come to it: what it falls at, where it is, and the share the world takes there.
    if (settled === null && t >= settle) settled = { vy, altitude: s.altitude, share: s.share };
  }
  const back = await kit.until(() => !s.active && rover.grounded && !rover.weightless, 90000);
  return { inBand, atLimit, settled, least, back, seconds: (performance.now() - started) / 1000, world: Z.state().world, travelling: Z.ctx.worlds.travelling };
}

/** Check 3, third flight: two presses of Rise and no key. */
async function pageLatch() {
  const kit = window.__solo;
  const s = kit.s();
  if (!(await kit.begin('mars'))) return { error: 'the flight did not begin on the plate' };
  for (let i = 0; i < 2; i++) {
    kit.drive({ hop: true });
    await kit.sleep(90);
    kit.drive();
    await kit.sleep(90);
  }
  const latched = s.latch;
  const from = s.altitude;
  await kit.sleep(4000);
  const climbed = s.altitude - from;
  const still = s.latch;
  kit.drive({ hop: true });
  await kit.sleep(90);
  kit.drive();
  await kit.sleep(120);
  const after = s.latch;
  const active = s.active;
  s.end();
  await kit.until(() => !s.active, 3000);
  return { latched, climbed, still, after, active };
}

/** Lift off for `to` and reach open space, nose towards it. */
async function pageToSpace({ to, controls }) {
  const kit = window.__solo;
  const s = kit.s();
  if (!(await kit.begin(to, controls))) return { error: `the flight to ${to} did not begin on the plate` };
  const seconds = await kit.rise('space');
  if (seconds < 0) return { error: `it never reached open space (leg ${s.leg}, ${Math.round(s.altitude)} m, active ${s.active})` };
  return { seconds, to: s.to, leg: s.leg, altitude: s.altitude };
}

/** Check 4: nothing touched, then thrust held; the mark; the tug. */
async function pageSpace() {
  const kit = window.__solo;
  const Z = window.__zemanister;
  const s = kit.s();
  const rover = Z.ctx.rover;
  const out = {};
  const watch = kit.watch();
  const marks = kit.tap(['ui:mark', 'ui:readout']);
  // A little to one side first, so that the way to Mars does not run over Saturn's very axis (where its tug lies along the way).
  kit.drive({ throttle: 1, steer: 0.6 });
  await kit.sleep(2000);
  // Nothing touched, while Mars is still 3 km off: after 15 s it draws the rover in.
  kit.drive();
  const idleFrom = performance.now();
  const homing = await kit.until(() => !s.active || s.homing, 30000);
  out.homingAfter = (performance.now() - idleFrom) / 1000;
  await kit.sleep(5000);
  const r0 = kit.range('mars');
  await kit.sleep(3000);
  out.homing = { on: homing && s.homing, closing: (r0 - kit.range('mars')) / 3, range: kit.range('mars') };
  // Thrust held: the nose is on Mars, the speed builds.
  kit.drive({ throttle: 1 });
  await kit.sleep(3000);
  out.facing = { inside: s.mark.inside, x: s.mark.x, y: s.mark.y };
  // The tug of a world passed, and the nose's swing to it with nothing touched.
  const over = await kit.until(() => !s.active || s.over === 'saturn', 20000);
  if (over && s.active) {
    const saturn = kit.world('saturn');
    const off = () => {
      const want = Math.atan2(-(saturn.center[0] - rover.position.x), -(saturn.center[1] - rover.position.z));
      let d = (rover.heading - want) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      return Math.abs(d);
    };
    kit.drive();
    const before = off();
    const aside = kit.range('saturn');
    await kit.sleep(1200);
    out.tug = { seen: s.tug, aside, before, after: off(), over: s.over };
  } else out.tug = null;
  kit.drive({ throttle: 1 });
  await kit.sleep(9000);
  out.top = watch.seen.speed;
  out.capAtTop = s.cap;
  // Clear of every world first (9 s of thrust end over Mercury, and over a world passed that world's line has the note): thrust on until nothing is under it. From Mercury's far edge to Mars's near one is 650 m of nothing, and the turn coasts over 230 of it.
  await kit.hold({ throttle: 1 }, () => s.over === null, 6000);
  // A half turn, the steering held (let go, the destination's pull has the nose back on it): Mars is out of the picture, and the note says where.
  const heading = rover.heading;
  kit.drive({ steer: 1 });
  const round = await kit.until(() => {
    let d = Math.abs(rover.heading - heading) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    return d > 2.6;
  }, 8000);
  // (The view comes round behind the nose a moment after it.)
  await kit.sleep(700);
  const lastMark = [...marks.log].reverse().find((entry) => entry.type === 'ui:mark');
  const lastNote = [...marks.log].reverse().find((entry) => entry.type === 'ui:readout');
  const arrow = [...document.querySelectorAll('[class*="mark"]')].some((el) => el.getClientRects().length > 0);
  out.turned = { round, inside: s.mark.inside, event: lastMark ? lastMark.payload : null, note: lastNote ? lastNote.payload.note : null, arrow };
  kit.drive();
  marks.stop();
  out.seen = watch.stop();
  out.world = Z.state().world;
  out.shown = Z.ctx.worlds.shown;
  return out;
}

/** Thrust held (the view watched), for `seconds`: what a slowed CPU does to the view. */
async function pageThrust({ seconds }) {
  const kit = window.__solo;
  const s = kit.s();
  const watch = kit.watch();
  kit.drive({ throttle: 1 });
  await kit.sleep(seconds * 1000);
  kit.drive();
  return { seen: watch.stop(), active: s.active, leg: s.leg };
}

/** Thrust held until the rover is over its destination's middle. */
async function pageOver({ ms }) {
  const kit = window.__solo;
  const s = kit.s();
  const mouth = 0.25 * kit.world(s.to).radius;
  const seconds = await kit.hold({ throttle: 1 }, () => kit.range(s.to) < mouth * 0.6, ms);
  kit.drive();
  if (seconds < 0) return { error: `it never came over ${s.to} (leg ${s.leg}, ${Math.round(kit.range(s.to))} m off, active ${s.active})` };
  return { seconds, range: kit.range(s.to), altitude: s.altitude, leg: s.leg, waiting: s.waiting, ready: s.ready };
}

/** Check 5: held above a destination that is not ready, brought down to `under` metres (the floor and its slack), watched there for `watch` ms, then let go (`hold(0)`), then down. */
async function pageWait({ watch, under }) {
  const kit = window.__solo;
  const Z = window.__zemanister;
  const s = kit.s();
  const notes = new Set();
  const tap = kit.tap(['ui:readout']);
  const waited = await kit.until(() => !s.active || s.waiting === 'load', 15000);
  // It came over the swap height at speed and levelled off 400 m up or more: the destination's pull sets it on the floor (SOLO.home.settle), from the ceiling in about 20 s. The hold is watched from there.
  const settleFrom = s.altitude;
  const settleStarted = performance.now();
  const lowered = await kit.until(() => !s.active || s.altitude <= under, 30000);
  const settle = (performance.now() - settleStarted) / 1000;
  let low = Infinity;
  let high = -Infinity;
  const started = performance.now();
  while (s.active && s.waiting === 'load' && performance.now() - started < watch) {
    await kit.frame();
    low = Math.min(low, s.altitude);
    high = Math.max(high, s.altitude);
    const last = tap.log[tap.log.length - 1];
    if (last && last.payload.note) notes.add(last.payload.note);
    tap.log.length = 0;
  }
  const held = (performance.now() - started) / 1000;
  tap.stop();
  kit.f().hold(0);
  const down = await kit.until(() => !s.active || s.leg === 'descent', 60000);
  return { waited: waited && s.active, lowered, settleFrom, settle, held, low, high, notes: [...notes].slice(0, 12), descends: down && s.leg === 'descent', world: Z.state().world, weightless: Z.ctx.rover.weightless };
}

/**
 * Check 6 and 7: from over the destination's middle down onto it, with `controls` held.
 * `steerOut`: first out from the middle, then hands off: 'sea', until there is water under it;
 * 'void', to a void between the decks with nothing to stand on within `clear` metres.
 */
async function pageDown({ controls, steerOut, clear, ms }) {
  const kit = window.__solo;
  const Z = window.__zemanister;
  const s = kit.s();
  const rover = Z.ctx.rover;
  const to = s.to;
  const there = kit.world(to);
  const port = there.zones.find((zone) => zone.id === there.port) ?? there.zones[0];
  const fromSpawn = () => Math.hypot(rover.position.x - port.spawn.x, rover.position.z - port.spawn.z);
  const tap = kit.tap(['ui:notice', 'flight:trip', 'rocket:pad', 'activity:finish', 'world:change', 'rover:respawn']);
  const watch = kit.watch();
  const out = { to, opened: null, entered: null, at200: null, ground: null, waitedGround: false, swam: false, letGo: null, lowVoid: null, farthest: null, waitNotes: [] };
  // What the readout's note says while the rover waits on the floor for ground.
  const offNotes = Z.ctx.events.on('ui:readout', (payload) => {
    if (payload && payload.id === 'flight:solo' && payload.note && s.waiting === 'ground' && !out.waitNotes.includes(payload.note) && out.waitNotes.length < 4) out.waitNotes.push(payload.note);
  });
  const hook = () => {
    if (!s.active) return;
    const y = s.altitude;
    // Where the floor let it through: the first frame the flight has it under the floor and on its way down. (Not the first frame under 338 m: with Sink held a rover that has coasted out of the mouth presses some metres into the spring of a floor that is shut there, and is let through only once it is back inside.)
    if (out.opened === null && s.diving) out.opened = { range: kit.range(to), altitude: y, ready: s.ready };
    // Let go over a void: the lowest it comes while there is nothing under it, and the farthest it is from the port's spawn there.
    if (out.letGo !== null && s.leg === 'descent' && Z.ctx.terrain.surfaceAt(rover.position.x, rover.position.z) === 'void') {
      out.lowVoid = Math.min(out.lowVoid ?? Infinity, y);
      out.farthest = Math.max(out.farthest ?? 0, fromSpawn());
    }
    // The frame the world changed under it.
    if (out.entered === null && Z.ctx.worlds.current.id === to && s.leg === 'descent') {
      const sites = Z.ctx.worlds.sites(to);
      out.entered = { altitude: y, weightless: rover.weightless, unbuilt: sites.filter((site) => site.state === 'waiting' || site.state === 'building').length, sites: sites.length, cut: watch.seen.cut, swap: kit.swap(to) };
    }
    if (out.at200 === null && s.leg === 'descent' && y < 200) out.at200 = { at: Z.ctx.flight.at, ship: Z.ctx.flight.ship };
    if (s.waiting === 'ground') out.waitedGround = true;
    // The last metres: how fast it goes sideways.
    if (s.leg === 'descent' && y < 4) out.ground = Math.max(out.ground ?? 0, Math.hypot(rover.velocity.x, rover.velocity.z));
  };
  kit.hooks.add(hook);
  const started = performance.now();
  kit.drive(controls);
  if (steerOut) {
    // Out from the middle until what it is to come down over is under it, then hands off. Rise is held below 90 m while there is ground under it, so that it does not come down on the way. Not over a void: the floor that waits holds it up there, and a rover that rises is drawn in by the funnel (which reckons where its wall will be 8 s up).
    await kit.until(() => !s.active || s.leg === 'descent', 60000);
    // (Looked for once the rover is on that world: the ground answers for a world that is built.)
    const on = s.active && s.leg === 'descent';
    const aim = steerOut === 'void' && on ? kit.hollow(there, port.spawn, clear) : null;
    if (steerOut === 'void' && aim === null) out.steerError = on ? `no void was found on ${to}: nowhere between 0.3 and 0.6 of its radius with nothing to stand on within ${clear} m` : `the rover was not over ${to}'s ground within 60 s of being let go over its middle (leg "${s.leg}", active ${s.active})`;
    else {
      const away = Math.atan2(-(rover.position.x - there.center[0]), -(rover.position.z - there.center[1]));
      const reached = await kit.until(() => {
        if (!s.active) return true;
        const p = rover.position;
        // To the sea: straight out from the middle. To a void: to the point found, slower as it comes near (let go at speed it coasts on for 20 m).
        const far = aim ? Math.hypot(aim.x - p.x, aim.z - p.z) : Infinity;
        const want = aim ? Math.atan2(-(aim.x - p.x), -(aim.z - p.z)) : away;
        let d = (want - rover.heading) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        const hollow = aim !== null && Z.ctx.terrain.surfaceAt(p.x, p.z) === 'void';
        kit.drive({ throttle: Math.abs(d) < 0.5 ? Math.max(0.15, Math.min(1, far / 60)) : 0.2, steer: Math.max(-1, Math.min(1, d * 2)), hop: s.altitude < 90 && !hollow });
        return aim ? far < 6 : Z.ctx.water.levelAt(p.x, p.z) > Z.ctx.terrain.heightAt(p.x, p.z) + 1;
      }, 60000);
      kit.drive();
      // (Should two of those presses of Rise have fallen within the latch's 0.35 s, it would go on rising with nothing held: a press of the brake ends a latch.)
      if (s.active && s.latch !== null) {
        kit.drive({ brake: true });
        await kit.frame();
        await kit.frame();
        kit.drive();
      }
      if (aim) {
        out.letGo = { reached: reached && s.active, void: Z.ctx.terrain.surfaceAt(rover.position.x, rover.position.z) === 'void', at: (performance.now() - started) / 1000, altitude: s.altitude, fromAxis: kit.range(to), fromSpawn: fromSpawn(), aim };
        // What is judged is what it does from here, with nothing held.
        out.waitedGround = false;
      }
    }
  }
  const ended = await kit.until(() => !s.active, ms);
  const flightSeconds = (performance.now() - started) / 1000;
  const wheels = await kit.until(() => (rover.grounded || rover.swimming) && !rover.weightless, 8000);
  out.seconds = (performance.now() - started) / 1000;
  kit.hooks.delete(hook);
  kit.drive();
  await kit.sleep(2500);
  tap.stop();
  offNotes();
  const state = Z.state();
  out.ended = ended;
  out.flightSeconds = flightSeconds;
  out.wheels = wheels;
  out.swam = rover.swimming;
  out.grounded = rover.grounded;
  out.world = state.world;
  out.shown = state.shown;
  out.travelling = state.travelling;
  out.at = Z.ctx.flight.at;
  out.stamps = state.passport.stamps;
  out.fromSpawn = fromSpawn();
  out.fromAxis = kit.range(to);
  out.heard = tap.log.map((entry) => ({ type: entry.type, text: entry.payload && entry.payload.text, active: entry.payload && entry.payload.active, arrived: entry.payload && entry.payload.arrived, world: entry.payload && (entry.payload.world ?? entry.payload.to), cause: entry.payload && entry.payload.cause }));
  out.seen = watch.stop();
  const f = kit.f();
  out.ships = f.ships ? Object.fromEntries(Object.entries(f.ships).map(([id, ship]) => [id, { solid: ship.solid, parked: ship.parked }])) : null;
  return out;
}

/** Check 8: the reset key, the map. */
async function pageWayOut({ how, zone }) {
  const kit = window.__solo;
  const Z = window.__zemanister;
  const s = kit.s();
  const rover = Z.ctx.rover;
  const tap = kit.tap(['flight:trip', 'ui:notice']);
  const before = { leg: s.leg, over: s.over, altitude: s.altitude, world: Z.state().world };
  kit.drive();
  if (how === 'reset') Z.ctx.events.emit('action:reset');
  else Z.ctx.events.emit('ui:travel', { id: zone });
  const activeAtOnce = s.active;
  const ended = await kit.until(() => !s.active, 15000);
  await kit.until(() => !Z.state().transit, 15000);
  await kit.sleep(1200);
  tap.stop();
  const state = Z.state();
  const here = Z.ctx.worlds.current;
  const want = here.zones.find((one) => one.id === (how === 'reset' ? here.port : zone));
  return {
    before,
    activeAtOnce,
    ended,
    world: state.world,
    shown: state.shown,
    travelling: state.travelling,
    weightless: rover.weightless,
    grounded: rover.grounded,
    zone: state.zone,
    fromSpawn: want ? Math.hypot(rover.position.x - want.spawn.x, rover.position.z - want.spawn.z) : null,
    trips: tap.log.filter((entry) => entry.type === 'flight:trip').map((entry) => entry.payload),
    busy: Z.ctx.flight.busy,
  };
}

/** Check 8: a load that is denied. Rise is held from before the answer, so that the rover is rising when the load fails. */
async function pageDenied() {
  const kit = window.__solo;
  const Z = window.__zemanister;
  const s = kit.s();
  const f = kit.f();
  const rover = Z.ctx.rover;
  const tap = kit.tap(['flight:trip', 'ui:notice']);
  f.deny = true;
  const began = await kit.begin('mars', { hop: true });
  const up = began ? await kit.rise(30, 20000) : -1;
  const turned = { to: s.to, leg: s.leg, active: s.active };
  kit.drive();
  const back = await kit.until(() => !s.active && rover.grounded && !rover.weightless, 60000);
  await kit.sleep(800);
  tap.stop();
  return { began, up, turned, back, world: Z.state().world, travelling: Z.ctx.worlds.travelling, trips: tap.log.filter((entry) => entry.type === 'flight:trip').map((entry) => entry.payload), notices: tap.log.filter((entry) => entry.type === 'ui:notice').map((entry) => entry.payload.text) };
}

/** Check 9: bound for Mars, Sink held over Saturn. */
async function pageReaim() {
  const kit = window.__solo;
  const s = kit.s();
  const tap = kit.tap(['ui:readout']);
  const over = await kit.hold({ throttle: 1 }, () => s.over === 'saturn', 40000);
  if (over < 0) return { error: `it never passed over Saturn (over ${s.over}, leg ${s.leg}, active ${s.active})` };
  kit.drive({ boost: true });
  const started = performance.now();
  const took = await kit.until(() => !s.active || s.to === 'saturn', 4000);
  const held = (performance.now() - started) / 1000;
  kit.drive();
  await kit.sleep(300);
  const notes = [...new Set(tap.log.map((entry) => entry.payload.note))];
  const titles = [...new Set(tap.log.map((entry) => entry.payload.title))];
  tap.stop();
  return { took: took && s.active, to: s.to, held, notes: notes.slice(-6), titles };
}

/** Check 10: what pushes a rover parked on Saturn's plate, and one that floats there. */
async function pagePush() {
  const kit = window.__solo;
  const Z = window.__zemanister;
  const s = kit.s();
  const rover = Z.ctx.rover;
  const size = () => Math.hypot(rover.push.x, rover.push.y, rover.push.z);
  await kit.toPlate('pluto');
  await kit.sleep(1500);
  const parked = size();
  const began = s.start('pluto');
  await kit.sleep(1500);
  const afloat = size();
  const pull = s.pull;
  return { parked, afloat, pull, began, weightless: rover.weightless };
}

/** What the page wrote to storage since it opened, what was recorded, and the worlds the interface has as stood on (under `seenKey`). */
function pageKept({ seenKey }) {
  const Z = window.__zemanister;
  let seen = [];
  try {
    const stored = JSON.parse(window.localStorage.getItem(seenKey) ?? '[]');
    if (Array.isArray(stored)) seen = stored.map(String);
  } catch {
    seen = ['(unreadable)'];
  }
  return { writes: [...new Set(window.__solo.writes)], records: Object.entries(Z.state().records).filter(([, best]) => best !== null).map(([id]) => id), seen };
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('solo.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`solo.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('solo.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`solo.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!BUDGET[tier]) {
  console.error(`solo.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('solo.mjs: --size takes WxH');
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

/** The staged globes, from the data (src/contract/space.ts, src/worlds/layout.ts): no two meet, the two giants are the largest, every top is under the floor less 40. */
function judgeField(group) {
  let field;
  let centres;
  let floor;
  try {
    const space = readFileSync(fileURLToPath(new URL('../src/contract/space.ts', import.meta.url)), 'utf8');
    const layout = readFileSync(fileURLToPath(new URL('../src/worlds/layout.ts', import.meta.url)), 'utf8');
    const block = space.slice(space.indexOf('export const FIELD'), space.indexOf('};', space.indexOf('export const FIELD')));
    field = Object.fromEntries([...block.matchAll(/(\w+): \{ radius: (\d+), top: (\d+) \}/g)].map((m) => [m[1], { radius: Number(m[2]), top: Number(m[3]) }]));
    const table = layout.slice(layout.indexOf('export const CENTERS'), layout.indexOf('} as const', layout.indexOf('export const CENTERS')));
    centres = Object.fromEntries([...table.matchAll(/(\w+): \[(-?\d+), (-?\d+)\]/g)].map((m) => [m[1], [Number(m[2]), Number(m[3])]]));
    floor = Number(/floor: (\d+)/.exec(space)?.[1]);
  } catch (error) {
    add(group, 'the field, from the data', null, `the data could not be read (${error.message})`);
    return;
  }
  const ids = Object.keys(field);
  if (ids.length !== 12 || ids.some((id) => !centres[id]) || !Number.isFinite(floor)) {
    add(group, 'the field, from the data', null, `FIELD has ${ids.length} worlds and the lattice ${Object.keys(centres).length}: not judged`);
    return;
  }
  const meets = [];
  for (let a = 0; a < ids.length; a++) {
    for (let b = a + 1; b < ids.length; b++) {
      const one = field[ids[a]];
      const two = field[ids[b]];
      // Each is a ball of its radius with its top at `top`.
      const gap = Math.hypot(centres[ids[a]][0] - centres[ids[b]][0], one.top - one.radius - (two.top - two.radius), centres[ids[a]][1] - centres[ids[b]][1]) - one.radius - two.radius;
      if (gap <= 0) meets.push(`${ids[a]} and ${ids[b]} (${Math.round(gap)} m)`);
    }
  }
  add(group, 'no two staged globes meet', meets.length === 0, meets.length === 0 ? '66 pairs, black between all of them' : meets.join(', '));
  const largest = ids.filter((id) => id !== 'blackhole').sort((a, b) => field[b].radius - field[a].radius).slice(0, 2).sort();
  add(group, 'the two largest', largest.join() === 'jupiter,saturn', `${largest.join(' and ')} (Jupiter ${field.jupiter.radius} m, Saturn ${field.saturn.radius} m)`);
  const tall = ids.filter((id) => field[id].top > floor - 40);
  add(group, 'every top under the floor', tall.length === 0, tall.length === 0 ? `none over ${floor - 40} m (the floor is ${floor})` : `${tall.join(', ')} reach into the band a rover flies in`);
}

console.log('[solo] Headless Chrome has no real GPU: what is judged is where things are, what is drawn, what is said and kept, not GPU time.');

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

/** A page of its own, with storage of its own. */
async function open(params = {}, opts = {}) {
  const context = await browser.newContext(opts.mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 });
  await context.addInitScript(installKit);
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

/** The rover on its world and the flight's solo there, or the script has failed: nothing can be checked. */
async function settle(page, world = 'moon') {
  const got = await within(page.evaluate(pageSettle, { world, ms: timeout }), timeout + 20000, `arriving on ${world}`);
  if (got.error) throw new Error(got.error);
  return got;
}

/**
 * What a group's page wrote and said: nothing but an arrival's own, and the three things the
 * header names. `heard`: the notices the group's flights tapped. `stood`: the worlds its rover
 * has stood on, beside the Moon (where the interface is made): what the interface may have as
 * seen, and, with Saturn among them, what the wormhole may say and keep.
 */
async function kept(page, group, heard = [], stood = []) {
  const got = await page.evaluate(pageKept, { seenKey: SEEN_KEY });
  const onSaturn = stood.includes('saturn');
  const old = got.writes.filter((key) => key.startsWith('outpost.'));
  const strange = got.writes.filter((key) => !KEYS.some((allowed) => allowed.test(key)) && !(onSaturn && SATURN.key.test(key)));
  // The interface's list of worlds stood on: none that the rover only flew over.
  const flownOver = got.seen.filter((id) => id !== HOME && !stood.includes(id));
  add(
    group,
    'storage',
    old.length === 0 && strange.length === 0 && flownOver.length === 0,
    strange.length > 0
      ? `keys that are not an arrival's: ${strange.join(', ')}`
      : flownOver.length > 0
        ? `the interface has as stood on: ${got.seen.join(', ')}; the rover never stood on ${flownOver.join(', ')}`
        : `${got.writes.length} keys written (${got.writes.join(', ') || 'none'}); the interface has as stood on: ${got.seen.join(', ') || 'none'}`,
  );
  add(group, 'records', got.records.length === 0, got.records.length === 0 ? 'none set' : `set meanwhile: ${got.records.join(', ')}`);
  const said = heard.filter(Boolean);
  const greetings = said.filter((text) => GREETING.test(text));
  const odd = said.filter((text) => !NOTICES.some((allowed) => allowed.test(text)) && !GREETING.test(text) && !(onSaturn && SATURN.notice.test(text)));
  // (The companion greets once.)
  if (greetings.length > 1) odd.push(...greetings.slice(1));
  add(group, 'notices', odd.length === 0, odd.length === 0 ? `${said.length} heard, all an arrival's own${greetings.length ? " but the companion's one greeting on a first visit" : ''}` : `heard: ${odd.join(' | ')}`);
}

const budgetOf = (world) => (world === 'moon' ? MOON_BUDGET[tier] : BUDGET[tier]);
/** The draw calls a flight saw while a world's ground showed, against that world's budget. */
function judgeCalls(group, label, seen) {
  for (const [world, calls] of Object.entries(seen.calls ?? {})) {
    add(group, `${label}: draw calls, ${world}`, calls <= budgetOf(world), `${calls} at the most while its ground showed (budget ${budgetOf(world)} on ${tier})`);
  }
}
/** What every flight must be, whatever it was for. */
function judgePlayed(group, label, seen) {
  add(group, `${label}: played`, !seen.cinematic && !seen.scripted && !seen.stowed, `cinematic ${seen.cinematic}, scripted view ${seen.scripted}, rover stowed ${seen.stowed} over ${seen.frames} frames (${seen.legs.join(' > ')})`);
  add(group, `${label}: nothing bent`, seen.drawn === 0, `the bend's drop at the rover was ${num(seen.drawn, 3)} m at the most`);
}
const toSpace = (page, to, controls) => within(page.evaluate(pageToSpace, { to, controls }), 90000, `lifting off for ${to}`);
const over = (page) => within(page.evaluate(pageOver, { ms: 120000 }), 140000, 'the crossing');
// (The watchdog is longer than the page's own waits together: 60 s to be on that world, 60 s of steering out, 240 s to come down, 11 s after. A rover that never lands is then a check that FAILS, not a script that fell over.)
const down = (page, args) => within(page.evaluate(pageDown, { ms: 240000, ...args }), 400000, 'the way down');

try {
  /* ------------------------------------------------------------------ plate */
  if (only.includes('plate')) {
    console.log('\nplate (check 1)');
    for (const rocket of ['0', '3']) {
      const { context, page } = await open({ rocket });
      await settle(page);
      const got = await within(page.evaluate(pagePlate), 30000, 'the plate');
      record[`plate${rocket}`] = got;
      const label = `rocket=${rocket}`;
      add('plate', `${label}: where it lies`, got.found && got.plate.shown && Math.abs(got.south - 16.6) < 0.01 && Math.abs(got.aside) < 0.01, `${num(got.south, 1)} m south of the pad, ${num(got.aside, 1)} m aside; shown ${got.plate.shown}`);
      add('plate', `${label}: lit`, got.plate.lit === true, `lit ${got.plate.lit} with ${rocket} of 3 sections (the rover may fly itself from the first minute)`);
      add('plate', `${label}: what it costs`, got.meshes === 2 && got.casters === 0, `${got.meshes} meshes drawn (2 lit, 1 dark), ${got.casters} of them cast`);
      add('plate', `${label}: offered`, got.focused === true && got.prompt === 'Fly the rover', `in focus on the plate: ${got.focused}; prompt "${got.prompt}"`);
      add('plate', `${label}: its card`, typeof got.card === 'string' && !/lander|section|rocket/i.test(got.card), `"${got.card}"`);
      if (rocket === '0') {
        const free = await within(
          page.evaluate(async () => {
            const kit = window.__solo;
            const began = await kit.begin('mars');
            const leg = kit.s().leg;
            kit.s().end();
            await kit.until(() => !kit.s().active, 3000);
            return { began, leg };
          }),
          30000,
          'a flight with no lander',
        );
        add('plate', 'no lander: it begins', free.began === true && free.leg === 'pad', `start('mars') ${free.began} with nothing stacked, leg "${free.leg}"`);
      } else {
        const no = await within(page.evaluate(pageRefusals), 60000, 'the refusals');
        record.refusals = no;
        add('plate', 'refused: held', no.held === false, `start('mars') ${no.held}`);
        add('plate', 'refused: afloat by another', no.afloat === false, `start('mars') ${no.afloat}`);
        add('plate', 'refused: in a run', no.run === null ? null : no.run === false, no.run === null ? 'no run could be begun here: not judged' : `start('mars') ${no.run}`);
        add('plate', 'refused: aboard', no.aboard === null ? null : no.aboard === false, no.aboard === null ? `the rover could not be put aboard${no.aboardError ? ` (${no.aboardError})` : ''}: not judged` : `start('mars') ${no.aboard}`);
        add('plate', 'begins: free on the plate', no.free === true && no.leg === 'pad' && no.busy === true && no.way === 'rover' && no.weightless === true, `start('mars') ${no.free}: leg "${no.leg}", busy ${no.busy}, way "${no.way}", weightless ${no.weightless}`);
      }
      await context.close();
    }
  }

  /* -------------------------------------------------------------------- off */
  if (only.includes('off')) {
    console.log('\noff (check 2)');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageOff), 40000, 'the call-off');
    record.off = got;
    add('off', 'afloat on the plate', got.began && got.hover.weightless && got.hover.busy && got.hover.leg === 'pad' && !got.hover.travelling, `began ${got.began}; weightless ${got.hover.weightless}, busy ${got.hover.busy}, leg "${got.hover.leg}", travelling ${got.hover.travelling}`);
    add('off', 'back on its wheels', got.down && got.seconds <= 4, `rose ${num(got.lifted)} m in 0.3 s; on its wheels ${got.down ? `${num(got.seconds)} s` : 'never'} after it was let go (limit 4)`);
    add('off', 'called off', got.busy === false && got.travelling === false, `busy ${got.busy}, travelling ${got.travelling}`);
    add('off', 'without a word', got.heard.length === 0, got.heard.length === 0 ? 'no notice, no trip, no run ended' : got.heard.join(' | '));
    await kept(page, 'off');
    await context.close();
  }

  /* ------------------------------------------------------------------ climb */
  if (only.includes('climb')) {
    console.log('\nclimb (check 3)');
    const { context, page } = await open();
    await settle(page);
    const up = await within(page.evaluate(pageClimb, { to: 'mars' }), 120000, 'the climb');
    record.climb = up;
    if (up.error) add('climb', 'begun', false, up.error);
    else {
      add('climb', 'to the swap height', up.up && Math.abs(up.seconds - CLIMB.seconds) <= CLIMB.slack, `${num(up.swap, 0)} m in ${num(up.seconds, 1)} s with only Rise held (${CLIMB.seconds} ± ${CLIMB.slack}; SOLO reckons 16.8 from the Moon's plate, where the funnel paces it)`);
      add('climb', 'the funnel', up.seen.over <= CLIMB.over, `never more than ${num(up.seen.over, 1)} m outside it (limit ${CLIMB.over})`);
      add('climb', 'over the middle', up.axis !== null && up.axis <= 0.25 * up.radius + CLIMB.over, `${num(up.axis, 0)} m from the axis at 0.9 of the swap height (a quarter of the radius is ${num(0.25 * up.radius, 0)} m, and the funnel's ${CLIMB.over})`);
      add('climb', 'the ground gives way', up.shownAfter === null && (up.leg === 'space' || up.leg === 'approach'), `shown "${up.shownAtSwap}" at the swap height and "${up.shownAfter}" in open space; leg "${up.leg}"`);
      add('climb', 'a trip, and not a ship\'s', up.travelling === true && up.way === 'rover' && up.phase === null, `travelling ${up.travelling}, way "${up.way}", phase ${up.phase}`);
      judgePlayed('climb', 'climb', up.seen);
      judgeCalls('climb', 'climb', up.seen);
      add('climb', 'ended in open space', up.after.world === 'moon' && up.after.shown === 'moon' && up.after.travelling === false && up.after.weightless === false, `end(): on "${up.after.world}", shown "${up.after.shown}", travelling ${up.after.travelling}, weightless ${up.after.weightless}`);
    }
    const low = CLIMB.fall - CLIMB.fallSlack;
    const high = CLIMB.fall + CLIMB.fallSlack;
    const fall = await within(page.evaluate(pageRelease, { at: CLIMB.release, low, high, within: CLIMB.within, settle: CLIMB.settle }), 180000, 'the fall-back');
    record.release = fall;
    if (fall.error) add('climb', 'let go at 100 m', false, fall.error);
    else {
      // The rule: let go, it falls back at the world's share of its thrust at the height it is at.
      const rule = fall.settled ? -fall.settled.share * Math.min(RISE.most, RISE.base + RISE.perMetre * fall.settled.altitude) : NaN;
      add('climb', 'let go: its share back', Boolean(fall.settled) && Math.abs(fall.settled.vy / rule - 1) <= CLIMB.shareSlack, fall.settled ? `${num(fall.settled.vy, 1)} m/s ${CLIMB.settle} s after it was let go, at ${num(fall.settled.altitude, 0)} m; the rule gives ${num(rule, 1)} (a share of ${num(fall.settled.share)}; ± ${CLIMB.shareSlack * 100}%)` : 'not seen');
      add('climb', "the plan's number", null, `${num(fall.atLimit, 1)} m/s after ${CLIMB.within} s; between ${low} and ${high} m/s ${fall.inBand < 0 ? 'never in 4 s' : `after ${num(fall.inBand)} s`}; the fastest it fell was ${num(fall.least, 1)} m/s (the plan: ${CLIMB.fall} ± ${CLIMB.fallSlack} within ${CLIMB.within} s; reported, see the header)`);
      add('climb', 'it falls back', fall.back && fall.world === 'moon' && fall.travelling === false, `on its wheels on "${fall.world}" ${fall.back ? `${num(fall.seconds, 0)} s` : 'never'} after it was let go; travelling ${fall.travelling}`);
    }
    const latch = await within(page.evaluate(pageLatch), 60000, 'the latch');
    record.latch = latch;
    if (latch.error) add('climb', 'the latch', false, latch.error);
    else {
      add('climb', 'two presses of Rise', latch.latched === 'rise' && latch.still === 'rise' && latch.climbed > 10, `latch "${latch.latched}"; ${num(latch.climbed, 0)} m climbed in 4 s with no key`);
      add('climb', 'any press ends it', latch.after === null && latch.active, `latch ${latch.after} after one press`);
    }
    await kept(page, 'climb');
    await context.close();
  }

  /* ------------------------------------------------------------------ space */
  if (only.includes('space')) {
    console.log('\nspace (check 4)');
    judgeField('space');
    const { context, page } = await open();
    await settle(page);
    const up = await toSpace(page, 'mars');
    if (up.error) add('space', 'in open space', false, up.error);
    else {
      const got = await within(page.evaluate(pageSpace), 150000, 'open space');
      record.space = got;
      add('space', 'top speed', Math.abs(got.top - SPACE_CHECK.speed) <= SPACE_CHECK.slack, `${num(got.top, 1)} m/s with thrust held (${SPACE_CHECK.speed} ± ${SPACE_CHECK.slack}); the float's own is ${num(got.capAtTop, 0)}`);
      add('space', 'the floor', got.seen.floor !== null && got.seen.floor >= SPACE_CHECK.floor, got.seen.floor === null ? `it never came up to the floor at ${FLOOR} m` : `never under ${num(got.seen.floor, 1)} m once it had come up to the floor at ${FLOOR} (limit ${SPACE_CHECK.floor})`);
      add('space', 'the view never cuts', got.seen.cut <= SPACE_CHECK.cut && got.seen.yawCut <= SPACE_CHECK.yawCut, `the lens moved ${num(got.seen.cut, 1)} m against the rover in one frame at the most (limit ${SPACE_CHECK.cut}) and turned ${num(got.seen.yawCut)} rad (limit ${SPACE_CHECK.yawCut})`);
      add('space', 'the mark, facing Mars', got.facing.inside === true, `inside ${got.facing.inside} at (${num(got.facing.x)}, ${num(got.facing.y)}) after 3 s of thrust`);
      add('space', 'the mark, turned away', got.turned.round && got.turned.inside === false && Boolean(got.turned.event) && got.turned.event.inside === false, `a half turn with the steering held: ${got.turned.round}; inside ${got.turned.inside}; 'ui:mark' ${got.turned.event ? `towards (${num(got.turned.event.x)}, ${num(got.turned.event.y)}), "${got.turned.event.label}" ${got.turned.event.fine}` : 'not sent'}`);
      // (Over a world passed, that world's line has the note: the side is not judged there.)
      const masked = /^Passing over/.test(got.turned.note ?? '');
      add('space', 'the note names the side', masked ? null : /Mars is/.test(got.turned.note ?? ''), `"${got.turned.note}"${masked ? ' (a world passed has the note: not judged)' : ''}`);
      add('space', "the HUD's arrow", null, `an element of the mark is ${got.turned.arrow ? '' : 'not '}on the page (the interface's own: reported)`);
      if (got.tug) {
        add('space', 'a world passed tugs', got.tug.seen > 0 && got.tug.over === 'saturn', `${num(got.tug.seen, 1)} m/s² over "${got.tug.over}", ${num(got.tug.aside, 0)} m from its axis`);
        add('space', 'the nose swings to it', got.tug.aside < 30 ? null : got.tug.after < got.tug.before, `${num(got.tug.before)} rad off Saturn's axis, ${num(got.tug.after)} after 1.2 s with nothing touched${got.tug.aside < 30 ? ' (it crossed over the axis itself, where the tug lies along the way: not judged)' : ''}`);
      } else add('space', 'a world passed tugs', false, 'the rover never passed over Saturn');
      add('space', 'nothing touched: drawn in', got.homing.on && got.homing.closing >= SPACE_CHECK.closing, `homing ${got.homing.on} ${num(got.homingAfter, 0)} s after the last control; the range falls by ${num(got.homing.closing, 0)} m/s (limit ${SPACE_CHECK.closing}), ${num(got.homing.range, 0)} m to go`);
      add('space', 'no world on show', got.shown === null && got.world === 'moon', `shown "${got.shown}", the rover's world "${got.world}"`);
      judgePlayed('space', 'space', got.seen);
      // The same crossing with the CPU slowed six times: the frames are long, the view must still not cut.
      const client = await context.newCDPSession(page);
      await client.send('Emulation.setCPUThrottlingRate', { rate: 6 });
      const slow = await within(page.evaluate(pageThrust, { seconds: 6 }), 60000, 'the slowed crossing');
      await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      record.slowed = slow;
      add('space', 'slowed six times', slow.active && slow.seen.cut <= 2 * SPACE_CHECK.cut && slow.seen.yawCut <= SPACE_CHECK.yawCut, `${slow.seen.frames} frames in 6 s; the lens moved ${num(slow.seen.cut, 1)} m against the rover at the most (limit ${2 * SPACE_CHECK.cut}: a frame is four steps there) and turned ${num(slow.seen.yawCut)} rad`);
      await page.evaluate(() => window.__solo.s().end());
    }
    await kept(page, 'space');
    await context.close();
  }

  /* ------------------------------------------------------------------- wait */
  if (only.includes('wait')) {
    console.log('\nwait (check 5)');
    const { context, page } = await open();
    await settle(page);
    // (The plan's 20 s are over before a rover from the Moon is there: held for longer than the way takes, and let go once the wait has been watched.)
    const held = await page.evaluate((seconds) => {
      const f = window.__solo.f();
      if (typeof f.hold !== 'function') return false;
      f.hold(seconds);
      return true;
    }, HOLD.seconds);
    if (!held) add('wait', 'held back', false, "the flight's debug has no hold(seconds)");
    else {
      const up = await toSpace(page, 'mars');
      const there = up.error ? up : await over(page);
      if (there.error) add('wait', 'over Mars', false, there.error);
      else {
        const got = await within(page.evaluate(pageWait, { watch: HOLD.watch * 1000, under: DOWN.hold + DOWN.holdSlack }), 150000, 'the hold');
        record.wait = got;
        add('wait', 'comes down to the floor', got.waited && got.lowered, `from ${num(got.settleFrom, 0)} m to within ${DOWN.holdSlack} m of ${DOWN.hold} in ${num(got.settle, 1)} s with nothing touched (limit 30)`);
        add('wait', 'holds above the globe', got.waited && got.held >= HOLD.watch - 0.5 && Math.abs(got.low - DOWN.hold) <= DOWN.holdSlack && Math.abs(got.high - DOWN.hold) <= DOWN.holdSlack, `waiting 'load' for ${num(got.held, 1)} s (watched for ${HOLD.watch}) between ${num(got.low, 1)} and ${num(got.high, 1)} m (${DOWN.hold} ± ${DOWN.holdSlack})`);
        add('wait', 'the note counts', got.notes.some((note) => /Mars \d+%/.test(note)), `"${got.notes.join('" | "')}"`);
        add('wait', 'then it comes down', got.descends, `leg 'descent' once Mars was ready: ${got.descends}; on "${got.world}", weightless ${got.weightless}`);
      }
      await page.evaluate(() => window.__solo.s().end());
    }
    await context.close();
  }

  /* ------------------------------------------------------------------- down */
  if (only.includes('down')) {
    console.log('\ndown (check 6)');
    const { context, page } = await open();
    await settle(page);
    const up = await toSpace(page, 'mars');
    const there = up.error ? up : await over(page);
    if (there.error) add('down', 'over Mars', false, there.error);
    else {
      const got = await down(page, { controls: { boost: true, throttle: 1 } });
      record.down = { up, there, got };
      console.log(`  --    the legs                          ${num(up.seconds, 0)} s up, ${num(there.seconds, 0)} s across, ${num(got.flightSeconds, 0)} s down (reported)`);
      // (Before it was let through, Sink may have pressed it into the floor where that is shut, outside the mouth: a spring, and SOLO.wall.ease. Printed, not judged: the plan sets no number for it.)
      const pressed = got.seen.floor === null ? 'not seen' : `${num(Math.max(0, FLOOR - got.seen.floor), 1)} m`;
      add('down', 'where the floor opens', got.opened !== null && got.opened.range <= DOWN.mouth && got.opened.ready, got.opened ? `let through ${num(got.opened.range, 0)} m from Mars's axis at ${num(got.opened.altitude, 0)} m, ready ${got.opened.ready} (limit ${DOWN.mouth}); before that, under the floor by ${pressed} at the most` : 'the flight never had it through the floor in open space');
      add('down', 'on Mars at its swap height', got.entered !== null && got.entered.altitude <= got.entered.swap && got.entered.altitude >= got.entered.swap - 25 && got.entered.weightless === true, got.entered ? `the world changed at ${num(got.entered.altitude, 0)} m (the swap height is ${num(got.entered.swap, 0)}); weightless ${got.entered.weightless}` : 'the world never changed under it');
      add('down', 'every place built', got.entered !== null && got.entered.unbuilt === 0, got.entered ? `${got.entered.unbuilt} of ${got.entered.sites} places waiting or building on that frame` : 'not seen');
      add('down', 'no cut', got.seen.cut <= SPACE_CHECK.cut && got.seen.yawCut <= SPACE_CHECK.yawCut, `the lens moved ${num(got.seen.cut, 1)} m against the rover in one frame at the most and turned ${num(got.seen.yawCut)} rad`);
      add('down', 'the ship is there first', got.at200 !== null && got.at200.at === 'mars', got.at200 ? `at 200 m: flight.at "${got.at200.at}", ship "${got.at200.ship}"${got.ships ? `; ${JSON.stringify(got.ships)}` : ''}` : 'it never came under 200 m in the descent');
      add('down', 'on its wheels', got.ended && got.wheels && got.grounded && got.seconds <= DOWN.wheels, `${got.wheels ? `${num(got.seconds, 1)} s` : 'never'} after Sink was held over the middle (limit ${DOWN.wheels}); grounded ${got.grounded}`);
      add('down', 'slow sideways at the ground', got.ground !== null && got.ground < DOWN.sideways, `${num(got.ground, 1)} m/s under 4 m with thrust and Sink held (limit ${DOWN.sideways})`);
      add('down', 'arrived', got.world === 'mars' && got.shown === 'mars' && got.travelling === false && got.at === 'mars' && got.stamps.includes('mars'), `on "${got.world}", shown "${got.shown}", travelling ${got.travelling}, flight.at "${got.at}"; stamps: ${got.stamps.join(', ')}`);
      const ends = got.heard.filter((entry) => entry.type === 'flight:trip' && entry.active === false);
      add('down', "the trip's end is said", ends.length === 1 && ends[0].arrived === true, `'flight:trip' ended ${ends.length} time(s), arrived ${ends[0]?.arrived}`);
      judgePlayed('down', 'down', got.seen);
      judgeCalls('down', 'down', got.seen);
      await kept(page, 'down', got.heard.filter((entry) => entry.type === 'ui:notice').map((entry) => entry.text), ['mars']);
    }
    await context.close();
  }

  /* ------------------------------------------------------------------ alone */
  if (only.includes('alone')) {
    console.log('\nalone (check 7)');
    for (const [to, label] of [
      ['mars', 'Mars, nothing touched'],
      ['jupiter', "Jupiter's void"],
      ['earth', "Earth's sea"],
    ]) {
      const { context, page } = await open();
      await settle(page);
      const up = await toSpace(page, to);
      const there = up.error ? up : await over(page);
      if (there.error) {
        add('alone', label, false, there.error);
        await context.close();
        continue;
      }
      const got = await down(page, { controls: {}, steerOut: to === 'earth' ? 'sea' : to === 'jupiter' ? 'void' : undefined, clear: VOID.clear });
      record[`alone-${to}`] = got;
      if (to === 'mars') add('alone', label, got.ended && got.grounded && got.world === 'mars', `on its wheels on "${got.world}" ${got.ended ? `${num(got.flightSeconds, 0)} s` : 'never'} after the last control, ${num(got.fromAxis, 0)} m from the middle (the plan: about 28 s)`);
      else if (to === 'jupiter') {
        // Its middle is the main deck, under the whole mouth: steered out over a void between the decks and let go there (see the header, 7).
        const go = got.letGo;
        if (got.steerError || go === null) add('alone', label, false, got.steerError ?? 'the rover was never steered out');
        else {
          const recalls = got.heard.filter((entry) => entry.type === 'rover:respawn');
          const ends = got.heard.filter((entry) => entry.type === 'flight:trip' && entry.active === false);
          const nearer = got.farthest === null ? NaN : got.farthest - got.fromSpawn;
          add('alone', `${label}: let go over it`, go.reached && go.void, `hands off ${num(go.altitude, 0)} m up, ${num(go.fromAxis, 0)} m from the middle and ${num(go.fromSpawn, 0)} m from the port's spawn; reached the void that was found: ${go.reached}; nothing under it: ${go.void}`);
          add('alone', `${label}: held up`, got.waitedGround && got.lowVoid !== null && got.lowVoid >= VOID.floor - VOID.give, `it waited on the floor: ${got.waitedGround}; never under ${num(got.lowVoid, 1)} m with nothing under it (the floor is at ${VOID.floor}; limit ${VOID.floor - VOID.give}); the note: "${got.waitNotes.join('" | "')}"`);
          add('alone', `${label}: led to ground`, got.ended && got.grounded && got.world === 'jupiter' && recalls.length === 0 && ends.length === 1 && ends[0].arrived === true && nearer >= VOID.nearer, `on its wheels on "${got.world}" ${got.ended ? `${num(got.flightSeconds - go.at, 0)} s` : 'never'} after it was let go, ${num(got.fromSpawn, 0)} m from the port's spawn and ${num(nearer, 0)} m nearer it than the farthest it was over the void (limit ${VOID.nearer}); recalled ${recalls.length} time(s)${recalls.length ? ` (${recalls.map((entry) => entry.cause).join(', ')})` : ''}; 'flight:trip' ended ${ends.length} time(s), arrived ${ends[0]?.arrived}`);
        }
      } else add('alone', label, got.ended && got.swam && got.world === 'earth', `swimming ${got.swam} on "${got.world}", ${num(got.fromAxis, 0)} m from the middle, ${got.ended ? `${num(got.flightSeconds, 0)} s` : 'never'} after it was steered out`);
      judgePlayed('alone', to, got.seen);
      judgeCalls('alone', to, got.seen);
      await kept(page, `alone`, got.heard.filter((entry) => entry.type === 'ui:notice').map((entry) => entry.text), [to]);
      await context.close();
    }
  }

  /* ------------------------------------------------------------------- ways */
  if (only.includes('ways')) {
    console.log('\nways (check 8)');
    const { context, page } = await open();
    await settle(page);
    // The reset key, over the black hole.
    let up = await toSpace(page, 'blackhole');
    if (up.error) add('ways', 'reset: in open space', false, up.error);
    else {
      await within(page.evaluate(() => window.__solo.hold({ throttle: 1 }, () => window.__solo.s().over === 'blackhole', 60000)), 80000, 'the way to the black hole');
      const got = await within(page.evaluate(pageWayOut, { how: 'reset' }), 40000, 'the reset');
      record.reset = got;
      add('ways', 'reset: over the black hole', got.before.over === 'blackhole' && got.before.world === 'moon', `over "${got.before.over}" at ${num(got.before.altitude, 0)} m, the rover's world "${got.before.world}"`);
      add('ways', 'reset: at once', got.activeAtOnce === false, `active ${got.activeAtOnce} as the key's event returned`);
      add('ways', "reset: on the Moon's port", got.world === 'moon' && got.fromSpawn !== null && got.fromSpawn < 3 && got.grounded && !got.weightless, `on "${got.world}", ${num(got.fromSpawn, 1)} m from the port's spawn, grounded ${got.grounded}`);
      add('ways', 'reset: all put away', got.shown === 'moon' && got.travelling === false && got.busy === false && got.trips.some((trip) => trip.active === false && trip.arrived === false), `shown "${got.shown}", travelling ${got.travelling}, busy ${got.busy}; 'flight:trip' ended ${got.trips.filter((trip) => !trip.active).length} time(s)`);
    }
    // The map, to another place of the Moon.
    up = await toSpace(page, 'mars');
    if (up.error) add('ways', 'the map: in open space', false, up.error);
    else {
      const zone = await page.evaluate(() => {
        const here = window.__zemanister.ctx.worlds.current;
        return (here.zones.find((one) => one.id !== here.port) ?? here.zones[0]).id;
      });
      const got = await within(page.evaluate(pageWayOut, { how: 'map', zone }), 60000, 'the quick trip');
      record.map = got;
      add('ways', 'the map: arrives', got.ended && got.world === 'moon' && got.fromSpawn !== null && got.fromSpawn < 3 && got.grounded, `to "${zone}": on "${got.world}", ${num(got.fromSpawn, 1)} m from its spawn, grounded ${got.grounded}`);
      add('ways', 'the map: flight over', got.shown === 'moon' && got.travelling === false && got.weightless === false && got.busy === false, `shown "${got.shown}", travelling ${got.travelling}, weightless ${got.weightless}, busy ${got.busy}`);
    }
    // A load that is denied.
    const no = await within(page.evaluate(pageDenied), 120000, 'the denied load');
    record.denied = no;
    add('ways', 'denied: turned back', no.began && no.up >= 0 && no.turned.to === 'moon', no.began ? `bound for "${no.turned.to}" at 30 m (leg "${no.turned.leg}")` : "start('mars') was refused with the load denied");
    add('ways', 'denied: lands on the Moon', no.back && no.world === 'moon' && no.travelling === false && no.trips.some((trip) => trip.active === false && trip.arrived === false), `on its wheels: ${no.back}, on "${no.world}", travelling ${no.travelling}; 'flight:trip' ended with arrived ${no.trips.find((trip) => !trip.active)?.arrived}`);
    console.log(`  --    the notices                       ${no.notices.join(' | ') || 'none'} (a failed load is the interface's to say)`);
    await context.close();
  }

  /* ------------------------------------------------------------------ reaim */
  if (only.includes('reaim')) {
    console.log('\nreaim (check 9)');
    const { context, page } = await open();
    await settle(page);
    const up = await toSpace(page, 'mars');
    if (up.error) add('reaim', 'in open space', false, up.error);
    else {
      const aim = await within(page.evaluate(pageReaim), 80000, 'the change of destination');
      record.reaim = aim;
      if (aim.error) add('reaim', 'over Saturn', false, aim.error);
      else {
        add('reaim', 'Sink held over Saturn', aim.took && aim.to === 'saturn' && aim.held >= 1.3 && aim.held <= 1.9, `bound for "${aim.to}" ${num(aim.held, 1)} s after Sink was held (1.5)`);
        add('reaim', 'the readout says so', aim.titles.includes('To Saturn') && aim.notes.some((note) => /^Now for Saturn/.test(note ?? '')), `titles: ${aim.titles.join(', ')}; notes: "${aim.notes.join('" | "')}"`);
        const there = await over(page);
        if (there.error) add('reaim', 'over Saturn again', false, there.error);
        else {
          // Its middle is the planet: the floor that waits for the ground stands over the globe there (140 m up, SOLO.ground.over), and with thrust held the nose is led to the port over the void.
          const got = await down(page, { controls: { boost: true, throttle: 1 } });
          record.reaimDown = got;
          add('reaim', 'lands on Saturn', got.ended && got.grounded && got.world === 'saturn' && got.at === 'saturn', `on its wheels on "${got.world}" ${got.ended ? `${num(got.flightSeconds, 0)} s` : 'never'} after Sink was held, ${num(got.fromSpawn, 0)} m from the port's spawn; waited for ground: ${got.waitedGround}`);
          add('reaim', 'the stamp', got.stamps.includes('saturn') && !got.stamps.includes('mars'), `stamps: ${got.stamps.join(', ')}`);
          judgePlayed('reaim', 'reaim', got.seen);
          // (It stood on Saturn and never on Mars, which it was first bound for.)
          await kept(page, 'reaim', got.heard.filter((entry) => entry.type === 'ui:notice').map((entry) => entry.text), ['saturn']);
        }
      }
    }
    await context.close();
  }

  /* -------------------------------------------------------------------- far */
  if (only.includes('far')) {
    console.log('\nfar (check 10)');
    const { context, page } = await open({ zone: 'ringside' });
    await settle(page, 'saturn');
    const push = await within(page.evaluate(pagePush), 30000, "Saturn's plate");
    record.push = push;
    add('far', "Saturn's pull does not reach it", push.began && push.weightless && push.afloat <= 0.05, `the push on the rover is ${num(push.parked)} m/s² parked on the plate and ${num(push.afloat)} afloat on it (the flight's own pull there: ${num(push.pull)})`);
    const seconds = await within(page.evaluate(() => window.__solo.rise('space')), 90000, 'the climb off Saturn');
    if (seconds < 0) add('far', 'off Saturn', false, 'it never reached open space');
    else {
      const there = await over(page);
      if (there.error) add('far', 'over Pluto', false, there.error);
      else {
        const got = await down(page, { controls: { boost: true } });
        record.far = { seconds, there, got };
        console.log(`  --    the legs                          ${num(seconds, 0)} s up, ${num(there.seconds, 0)} s across, ${num(got.flightSeconds, 0)} s down (the plan: 15, 19 and 9; reported)`);
        add('far', 'lands on Pluto', got.ended && got.grounded && got.world === 'pluto' && got.at === 'pluto' && got.stamps.includes('pluto'), `on its wheels on "${got.world}", flight.at "${got.at}"; stamps: ${got.stamps.join(', ')}`);
        add('far', 'its own ground from the swap', got.entered !== null && got.entered.altitude <= got.entered.swap && got.entered.unbuilt === 0, got.entered ? `the world changed at ${num(got.entered.altitude, 0)} m (swap ${num(got.entered.swap, 0)}), ${got.entered.unbuilt} places unbuilt` : 'the world never changed under it');
        judgePlayed('far', 'far', got.seen);
        judgeCalls('far', 'far', got.seen);
        // (The page opens on Saturn's port: the wormhole's one line is said and kept there, 4 s on, before the flight.)
        await kept(page, 'far', got.heard.filter((entry) => entry.type === 'ui:notice').map((entry) => entry.text), ['saturn', 'pluto']);
      }
    }
    await context.close();
  }

  /* ------------------------------------------------------------------- calm */
  if (only.includes('calm')) {
    console.log('\ncalm (reduced motion)');
    const { context, page } = await open({ motion: 'reduced' });
    await settle(page);
    const up = await toSpace(page, 'mars');
    if (up.error) add('calm', 'in open space', false, up.error);
    else {
      const got = await within(page.evaluate(pageThrust, { seconds: 12 }), 60000, 'the calm crossing');
      record.calm = got;
      add('calm', '70 m/s at most', got.seen.cap <= CALM_SPEED + 0.01 && got.seen.speed <= CALM_SPEED + 4 && got.seen.speed >= CALM_SPEED - 12, `the float's speed was ${num(got.seen.cap, 0)} m/s at the most, the rover's ${num(got.seen.speed, 1)} after 12 s of thrust`);
      judgePlayed('calm', 'calm', got.seen);
      await page.evaluate(() => window.__solo.s().end());
    }
    await context.close();
  }
} catch (error) {
  console.log('[solo] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0) {
  console.log('[solo] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'solo.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, limits: { climb: CLIMB, space: SPACE_CHECK, floor: FLOOR, down: DOWN, void: VOID, budget: BUDGET, moon: MOON_BUDGET }, checks, record, messages }));
  console.log(`[solo] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[solo] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
