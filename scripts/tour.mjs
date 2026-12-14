#!/usr/bin/env node
/**
 * The Grand Tour: one clock from the first landing place's ring of lights the rover drives onto
 * until it has driven onto the ring of every world. What is built and why is written down in
 * src/core/tour.ts (the rules), src/core/tour/route.ts (the suggestion), dial.ts (the ring),
 * ghost.ts (the best run's ghost), store.ts (what is kept) and src/ui/tour.ts (the strip, the
 * panel, the card); every number is in src/contract/tour.ts (TOUR). This drives
 * `window.__zemanister.systems.tour.debug` (`t`) and the flight's (`f`, and its `solo`, `s`)
 * and FAILS when an expectation is not met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/tour.mjs --url "http://localhost:5191/" --out /abs/tour
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q,
 *                       rocket, meteors, mark and what a group needs are set by this script.
 *   --only <a,b>        Groups to run. Default: all of them, in this order:
 *                       idle, stops, legs, all, splits, ghost, finale, records, ask, limits,
 *                       reload, calm, tiers, rings, layouts, sight, route, picker, phone, line,
 *                       slow, again, finish.
 *   --quality <tier>    high | medium | low. Default high. (`tiers` runs all three by itself.)
 *   --size <WxH>        Viewport. Default 1280x720. (`ghost`, `layouts` and `phone` set their
 *                       own.)
 *   --out <dir>         Where to write tour.json and the pictures of `rings` and `layouts`.
 *                       Default: nothing is written, and those two groups take no pictures.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * THE GROUPS (each on a page of its own, with storage of its own; the numbers are those of the
 * tour's checks, 1 to 31, with what the build plan changed and added written in):
 *   idle     1-5    idle costs nothing; arming; a placement is not a start; a rolling start;
 *                   the clock is the game's (it stands behind the pause menu).
 *   stops    6-9    a placement during a run makes no stop and leaves that ring asleep, and the
 *                   strip says to roll away and then onto it; a stop by `touch()`; a quick trip
 *                   is refused; the net under it; reset costs 10 s.
 *   legs     10     two real legs, their seconds REPORTED (they set TOUR.medals and TOUR.leg):
 *                   the rover's own flight, and the Mars ship from its cargo bay. A reset at
 *                   230 m on a rover's descent and a reset in a ship's arrival each add 45 s
 *                   and leave the ring asleep. With the destination held back 20 s the clock
 *                   stands 20 s, and the strip says so. At the black hole, whose ring lies
 *                   nearest the edge of the funnel a flying rover is kept in, a rover that
 *                   flies itself comes down inside the touch disc: a stop with nothing driven.
 *   all      11     every world, by `touch()`: the finish, what is kept, the result's 12 s.
 *   splits   12     the ghost of numbers: the gap at each stop, the best run's pips.
 *   ghost    13     the ghost on the lane, in the air, as a light, and not in a ship's trip.
 *   finale   14     the finale waits while a tour is on, and its pad says why.
 *   records  15     the records' card, and "Clear records".
 *   ask      added  the panel's own button, pressed: "End the tour?" is asked in place; Escape
 *                   puts the question away and leaves the passport open; "End it" ends the tour.
 *   limits   16     an armed tour nobody starts is called off; a running clock has no limit.
 *   reload   17     a reload ends it, and the page asks first once two stops are made.
 *   calm     18,30  reduced motion: nothing breathes, nothing animates, nothing rises; the
 *                   longer marks, and the panel prints them.
 *   tiers    19     low, medium, high: what the ring and the ghost cost at two landing places
 *                   and from the air, counted as they are drawn; and each ground view against
 *                   its budget, on a line of its own.
 *   rings    20     every world's ring, a picture each, for a person; and what a script can
 *                   say of them: the ring clear of the launch plate, the black hole's touch
 *                   disc inside the funnel a flying rover is kept in.
 *   layouts  21     the strip with a readout under it at five sizes: it overlaps nothing.
 *   sight    23     the ring is drawn within 160 m on the ground and 400 m from the air.
 *   route    24     the suggestion: never further than the nearest untoured world; the whole
 *                   way from every start; through the wormhole once; the best run's own order.
 *   picker   25     the destination picker in a tour: where it opens, what its beads say.
 *   phone    26     on a phone: the gap, then what to go for; what a screen reader is told.
 *   line     27     the line that the tour is open: when it is said, and when never.
 *   slow     28     the clock under a slow machine keeps the trip's own time, from the trip's
 *                   start to its touchdown, less what its cruise waited for the destination.
 *   again    29     armed again straight from a finished tour's result.
 *   finish   31     the lights rise at the finish, but not into the lens or the rover.
 * Check 22 is not this script's: `npx tsc --noEmit`, `scripts/perf.mjs --worlds moon,earth
 * --quality all` and `scripts/seam.mjs --worlds moon` (the tour is idle in both).
 *
 * WHAT IS DIFFERENT FROM THE TOUR'S OWN LIST OF CHECKS, by the build plan.
 *   2, 6   The ring's place is the world's own: 0.4 m up the lane from the port's spawn, but
 *          4.4 m SOUTH of it on the Moon, on the spawn on Mars and 2.4 m up the lane at the
 *          black hole (TOUR.dial.aheadAt). It is reckoned here from the worlds' data.
 *   3      So on the Moon a rover on the spawn is not on the ring. The rover is put on the
 *          ring's own middle before the tour is armed: that is the placement that is no start.
 *          Added: armed there, a screen reader is told the armed line and then how to wake
 *          the ring (the strip's own words, which no longer say that the rover is ON the ring:
 *          put on the Moon's spawn by a reset, it stands beside it).
 *   6, 11, 14   PLACED IS NOT PLAYED: every teleport leaves the ring of the rover's world
 *          asleep, also one that changes worlds. So these make their stops by `debug.touch()`
 *          or a drive, and a teleport during a run is judged to make NO stop.
 *   7      The quick trip asked for is one the visitor may take: back to the landing place of
 *          the world the tour began on. The tour's own list asks for Mercury's ('dawnline'),
 *          and on a fresh profile Mercury is not open to the visitor: the interface drops a
 *          trip to such a world before it asks the tour (`travel` in src/ui/index.ts; nothing
 *          offers one), so it says nothing, and the notice then read was whatever stood there.
 *   9      A reset costs 10 s on the ground and 45 s inside a trip.
 *   10     "No jump and no stall" is judged against what the game itself counted: the frames'
 *          own times, each clamped to a tenth as the game clamps it, less the frames a trip
 *          waited or the game was paused. (Against the wall clock, one long frame of a world
 *          that builds reads as a stall.) And the flight goes ROUND the ship that stands on
 *          the destination's pad, 16 m abeam: from a world's middle the straight way to the
 *          ring runs through it, and it is solid and taller than the crossing.
 *   13     The clock runs on while the ghost is looked at: where the ghost should be is
 *          reckoned for the clock as it reads in the same moment, not for the clock it was
 *          set to. "600 m off" is whatever the range then is: the debug's range, the distance
 *          reckoned here and the strip's own figure must agree. That figure is read only
 *          where it is SHOWN, and the strip shows its range from a column of 560 px
 *          (src/ui/styles/tour.css), not from the tour's own 420: with the pips at 420 the
 *          range would cut the cell that names the world to go for to a letter or two. With
 *          the toolbar's seven buttons a window of 1280 px leaves the column 504 px, so this
 *          group runs 1440 px wide (664 px of column), whatever `--size` says.
 *   19     WHAT THE TOUR DRAWS IS COUNTED AS IT IS DRAWN, not taken from the difference of two
 *          readings of the whole frame. The scene has a life of its own (the companion alone
 *          shows a third mesh for a second whenever it cheers, and on a fresh profile it says
 *          hello seven seconds after the start): in the first run the same ring and ghost
 *          read as two calls more than the view before them in `ghost` and as four more
 *          here, on the same world and tier. So every draw of the tour's three things (the
 *          ring 'tour-dial', the two passes of 'tour-ghost', its light 'tour-ghost-light') is
 *          counted in three.js's own hooks, in the picture and into a shadow map, frame by frame:
 *          three at the most on the ground, four from the air. What the rest of the frame drew
 *          in those frames, what the view drew before the tour was armed and, from the air,
 *          with the tour ended are printed beside it. THE BUDGET is judged on a line of its
 *          own: a view that is within its budget and that the ring and the ghost take over
 *          it fails there. A view that is over its budget before the tour draws anything is
 *          the world's own (scripts/perf.mjs holds every world to its budget): it is
 *          REPORTED there, and says so, and a tour that keeps to its three calls is not
 *          failed for it. (Earth's port on low and medium stood at 157 of 130 and 221 of 180
 *          before the tour was armed, the ship on its pad included.)
 *   24     Thirteen worlds: the bounds on the whole way are the plan's (12.42 km flown, no leg
 *          over 1,415 m), and are REPORTED where the worlds' layout makes them otherwise.
 *   28     The span ends at the trip's touchdown ('flight:phase'), not at its end: that is
 *          where the trip writes its own seconds, two seconds and more before it lets the
 *          rover go. The destination is built whole before the CPU is slowed, so that the
 *          cruise does not wait for it past its patience; what it still waits is added to the
 *          tour's clock, which stands through that wait while the trip's own runs on.
 *
 * WHAT IS REPORTED AND NOT FAILED ON. The seconds of the two legs of check 10. What stands on
 * each ring's ground (the pictures are for a person). The reckoned seconds and metres of the
 * suggested way from every start. A landing place that is over its budget before the tour is
 * armed (check 19: the world's own, and scripts/perf.mjs's to fail).
 *
 * WHAT IT NEEDS OF THE WIRING. The tour's system installed ('tour'), its strip in the HUD's
 * stack, its panel in the passport, the interface's refusal of a quick trip, the finale's one
 * clause; and the three things the tour draws under their names in the scene ('tour-dial',
 * 'tour-ghost', 'tour-ghost-light': check 19 counts their draws). Where a piece is missing
 * its checks FAIL; with no tour system at all the script itself fails (exit 2).
 *
 * WHAT IT CANNOT SEE. Headless Chrome has no real GPU: draw calls and where things are are
 * counted, GPU time is not. Whether the lane drive and the turn feel like a stop and not a
 * chore, whether the medals are fair, whether a point of light 600 m off reads as "my best
 * run" or as a star, how the strip reads on a real phone and how the sounds sit together is
 * for a person.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const GROUPS = ['idle', 'stops', 'legs', 'all', 'splits', 'ghost', 'finale', 'records', 'ask', 'limits', 'reload', 'calm', 'tiers', 'rings', 'layouts', 'sight', 'route', 'picker', 'phone', 'line', 'slow', 'again', 'finish'];
/** scripts/perf.mjs: draw calls of a view on a further world, and on the Moon, by tier. */
const BUDGET = { high: 260, medium: 180, low: 130 };
const MOON_BUDGET = { high: 360, medium: 345, low: 235 };
/** src/contract/tour.ts (TOUR), as this script judges by it. */
const TOUR = {
  ahead: 0.4,
  aheadAt: { moon: -4.4, mars: 0, blackhole: 2.4 },
  radius: 2.8,
  touch: 3.8,
  wake: 5.8,
  sight: 160,
  sightAir: 400,
  reset: 10,
  resetAloft: 45,
  armedFor: 600,
  result: 12,
  tell: 20,
  medals: [840, 1020, 1320],
  calm: 1.08,
  column: 8,
  rise: 5,
};
/** src/ui/tour.ts (ROLL_OFF): how the strip and a screen reader say a sleeping ring is woken. */
const ROLL_OFF = 'Roll away, then onto the ring';
/** src/contract/space.ts: the launch plate south of a pad and its radius; the funnel's wide share of a world's radius. */
const SPACE = { plate: 16.6, plateRadius: 1.6, wide: 0.9 };
/** The port's stud a world light is drawn from, times across (src/core/tour/dial.ts): half its width, metres. */
const LIGHT_HALF = 0.19 * 2.4;
/** src/worlds/liner.ts, as scripts/ships.mjs has it: the cargo deck's sill and the ground, above the ship's base. */
const LINER = { sill: 40.4, ground: 0.2 };
/** The plan's bounds on the whole suggested way with no passage open: metres flown, and the longest leg. */
const WAY = { metres: 12420, leg: 1415 };
/** Sizes of check 21: width, height, touch. */
const LAYOUTS = [
  [1280, 720, false],
  [900, 700, false],
  [800, 360, true],
  [568, 320, true],
  [390, 844, true],
];

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: hooks at the end of every frame, and a few helpers at `window.__tour`. */
function installKit() {
  const raf = window.requestAnimationFrame.bind(window);
  const HANDS_OFF = { throttle: 0, steer: 0, brake: false, boost: false, hop: false };
  /** Metres abeam of a pad's middle at which a flying rover passes the ship that stands on it (the Mars ship's hull is 6 m in radius, and nothing of it stands further out than its lift's strip, 11.15 m). */
  const ROUND = 16;
  const wrap = (angle) => {
    let a = angle % (Math.PI * 2);
    if (a > Math.PI) a -= Math.PI * 2;
    if (a < -Math.PI) a += Math.PI * 2;
    return a;
  };
  const kit = {
    /** Called at the end of every animation frame the page asks for. */
    hooks: new Set(),
    /** The time the frame under way was called with, milliseconds; null before the first. */
    stamp: null,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    frame: () => new Promise((resolve) => raf(() => resolve())),
    async frames(count) {
      for (let i = 0; i < count; i++) await kit.frame();
    },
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
    t: () => window.__zemanister.systems.tour.debug,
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
      const offs = types.map((type) => events.on(type, (payload) => log.push({ type, at: performance.now(), clock: kit.t().state().clock, payload: payload && typeof payload === 'object' ? { ...payload } : payload })));
      return {
        log,
        stop() {
          for (const off of offs) off();
        },
      };
    },
    /** Every world's definition by id: each is found where its ring lies. */
    worlds() {
      const Z = window.__zemanister;
      const out = {};
      for (const [id, [x, z]] of Object.entries(kit.t().marks())) out[id] = Z.ctx.worlds.at(x, z);
      return out;
    },
    world: (id) => kit.worlds()[id],
    /** A world's landing place. */
    port(id) {
      const def = kit.world(id);
      return def.zones.find((zone) => zone.id === def.port);
    },
    /** The middle of a world's ring, as the tour has it. */
    mark(id) {
      const [x, z] = kit.t().marks()[id];
      return { x, z };
    },
    /** The unit vector up a world's lane, from its port's spawn towards its pad. */
    lane(id) {
      const def = kit.world(id);
      const spawn = kit.port(id).spawn;
      const dx = def.pad.x - spawn.x;
      const dz = def.pad.z - spawn.z;
      const length = Math.hypot(dx, dz) || 1;
      return { x: dx / length, z: dz / length, length };
    },
    /** Metres on the level from the rover to a world's ring. */
    off(id) {
      const mark = kit.mark(id);
      const p = window.__zemanister.ctx.rover.position;
      return Math.hypot(p.x - mark.x, p.z - mark.z);
    },
    here: () => window.__zemanister.ctx.worlds.current.id,
    /** The notice on show, as the page has it; '' when none is. */
    notice() {
      const el = document.querySelector('.notice.is-on .notice-text');
      return el ? el.textContent : '';
    },
    /** The last line handed to a screen reader, and every line that still stands in its region. */
    spoken() {
      const live = document.querySelector('div.sr-only[role="status"][aria-live="polite"]');
      return live && live.lastElementChild ? live.lastElementChild.textContent : '';
    },
    said() {
      const live = document.querySelector('div.sr-only[role="status"][aria-live="polite"]');
      return live ? [...live.children].map((line) => line.textContent).join(' | ') : '';
    },
    /** The strip as the page shows it; null where there is none (the wiring is not in). */
    strip() {
      const el = document.querySelector('.tour');
      if (!el) return null;
      const text = (selector) => {
        const node = el.querySelector(selector);
        return node ? node.textContent : '';
      };
      const cell = el.querySelector('.tour-cell');
      const bar = el.querySelector('.tour-strip');
      // The range as it is SHOWN: its node is written whatever the column's width, and drawn only in the strip's widest form.
      const farEl = el.querySelector('.tour-far');
      const box = bar ? bar.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
      return {
        on: el.classList.contains('is-on'),
        state: el.dataset.state,
        held: el.classList.contains('is-held'),
        clock: text('.tour-clock'),
        count: text('.tour-count'),
        cell: text('.tour-cell'),
        kind: cell ? cell.dataset.kind : '',
        sign: cell ? cell.dataset.sign : '',
        mine: el.querySelectorAll('.tour-mine i.is-on').length,
        ghost: el.querySelectorAll('.tour-ghost i.is-on').length,
        next: el.querySelectorAll('.tour-mine i.is-next').length,
        far: farEl && getComputedStyle(farEl).display !== 'none' ? farEl.textContent : '',
        animations: el.getAnimations({ subtree: true }).filter((animation) => animation.playState === 'running').length,
        box: { x: box.left, y: box.top, w: box.width, h: box.height },
      };
    },
    /** The most draw calls of `count` frames in a row. */
    async calls(count = 12) {
      let most = 0;
      for (let i = 0; i < count; i++) most = Math.max(most, (await window.__zemanister.renderStats()).calls);
      return most;
    },
    /**
     * Count what the tour itself draws, as it is drawn: every draw of its ring ('tour-dial'),
     * of the two passes of its ghost (the children of 'tour-ghost') and of the ghost's light
     * ('tour-ghost-light') through the game's own camera, and every draw of one of them into
     * a shadow map. (three.js calls an object's `onBeforeRender` before each draw of it in a
     * picture and its `onBeforeShadow` before each into a shadow map; none of the tour's
     * materials is drawn in two passes of its own, so a call is a draw call.) `now`: the
     * draws since `read` last took them. `found`: which of the three stand in the scene.
     * `stop()` takes the counting off again.
     */
    tally() {
      const Z = window.__zemanister;
      const eye = Z.ctx.camera;
      const now = { dial: 0, passes: 0, lamp: 0, shadow: 0 };
      const found = { dial: false, ghost: false, lamp: false };
      const undo = [];
      const count = (object, key) => {
        const own = { render: Object.hasOwn(object, 'onBeforeRender'), shadow: Object.hasOwn(object, 'onBeforeShadow') };
        const render = object.onBeforeRender;
        const shadow = object.onBeforeShadow;
        object.onBeforeRender = function (renderer, scene, camera, ...rest) {
          if (camera === eye) now[key]++;
          render.call(this, renderer, scene, camera, ...rest);
        };
        object.onBeforeShadow = function (renderer, self, camera, ...rest) {
          if (camera === eye) now.shadow++;
          shadow.call(this, renderer, self, camera, ...rest);
        };
        undo.push(() => {
          if (own.render) object.onBeforeRender = render;
          else delete object.onBeforeRender;
          if (own.shadow) object.onBeforeShadow = shadow;
          else delete object.onBeforeShadow;
        });
      };
      Z.ctx.scene.traverse((object) => {
        if (object.name === 'tour-dial') {
          found.dial = true;
          count(object, 'dial');
        } else if (object.name === 'tour-ghost') {
          found.ghost = true;
          for (const pass of object.children) count(pass, 'passes');
        } else if (object.name === 'tour-ghost-light') {
          found.lamp = true;
          count(object, 'lamp');
        }
      });
      return {
        now,
        found,
        stop() {
          for (const off of undo) off();
        },
      };
    },
    /**
     * `count` frames of the game, each read whole as it ends: the frame's draw calls (every
     * pass), what the tour's own things drew of them (`tally`; nothing without one), and
     * whether the companion had a heart or a spark over its head (a third mesh of its own for
     * a second). The most of each over those frames. `rest`: the most a frame drew that was
     * not the tour's. `cheered`: the frames with the companion's heart or spark in them.
     * `frames`: how many were read (fewer than `count` only where nothing was drawn for 15 s).
     */
    read(count = 20, tally = null) {
      const Z = window.__zemanister;
      const info = Z.ctx.renderer.info.render;
      const now = tally ? tally.now : null;
      const out = { calls: 0, own: 0, dial: 0, passes: 0, lamp: 0, shadow: 0, rest: 0, cheered: 0, frames: 0 };
      // (Nothing is drawn between two frames: what the counts hold now is of frames that are over.)
      if (now) now.dial = now.passes = now.lamp = now.shadow = 0;
      let drawn = info.frame;
      return new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          kit.hooks.delete(hook);
          resolve(out);
        };
        const timer = setTimeout(done, 15000);
        const hook = () => {
          // three.js numbers every picture it is asked for (`info.render.frame`), and only the game asks: a callback in which none was drawn was not the game's frame.
          if (info.frame === drawn) return;
          drawn = info.frame;
          const calls = Z.renderStats().calls;
          const own = now ? now.dial + now.passes + now.lamp + now.shadow : 0;
          out.calls = Math.max(out.calls, calls);
          out.own = Math.max(out.own, own);
          out.rest = Math.max(out.rest, calls - own);
          if (now) {
            out.dial = Math.max(out.dial, now.dial);
            out.passes = Math.max(out.passes, now.passes);
            out.lamp = Math.max(out.lamp, now.lamp);
            out.shadow = Math.max(out.shadow, now.shadow);
            now.dial = now.passes = now.lamp = now.shadow = 0;
          }
          const companion = Z.systems.companion;
          const creature = companion && companion.describe ? companion.describe() : null;
          if (creature && creature.visible && creature.emote) out.cheered++;
          if (++out.frames >= count) done();
        };
        kit.hooks.add(hook);
      });
    },
    /** Stand the rover on a world's port spawn, as the debug API places it (the world is loaded first), and let it settle. */
    async toPort(id) {
      kit.drive();
      const ok = await window.__zemanister.teleport(kit.world(id).port);
      await kit.sleep(900);
      return ok;
    },
    /**
     * Steer and thrust to a point on the ground, forwards, or backwards where it lies astern,
     * until within `near` of it, or `stop()` says so, or `ms` have gone. True unless the time ran out.
     */
    async driveTo(to, { near = 1.2, ms = 20000, stop = null, top = 0.7 } = {}) {
      const r = window.__zemanister.ctx.rover;
      const ok = await kit.until(() => {
        if (stop && stop()) return true;
        const dx = to.x - r.position.x;
        const dz = to.z - r.position.z;
        const far = Math.hypot(dx, dz);
        if (far < near) return true;
        let turn = wrap(Math.atan2(-dx, -dz) - r.heading);
        const astern = Math.abs(turn) > Math.PI / 2;
        // Backwards, it is the tail that is aimed, and the wheel turns the nose the other way.
        if (astern) turn = wrap(turn - Math.PI);
        const pace = Math.max(0.3, Math.min(top, far / 6));
        kit.drive({ throttle: astern ? -pace : pace, steer: Math.max(-1, Math.min(1, (astern ? -turn : turn) * 2)) });
        return false;
      }, ms);
      kit.drive();
      return ok;
    },
    /** Up the lane until the ring of the rover's world is awake, with room to spare. */
    async rollOff() {
      const here = kit.here();
      const mark = kit.mark(here);
      const lane = kit.lane(here);
      const ok = await kit.driveTo({ x: mark.x + lane.x * 9, z: mark.z + lane.z * 9 }, { ms: 14000, stop: () => kit.off(here) >= 6.6 });
      await kit.sleep(300);
      return ok && kit.off(here) >= 5.8;
    },
    /** Back onto the ring until a stop is made. */
    async rollOn() {
      const t = kit.t();
      const before = t.state().count;
      await kit.driveTo(kit.mark(kit.here()), { near: 0.4, ms: 16000, stop: () => t.state().count > before || t.state().phase === 'done' });
      return t.state().count > before || t.state().phase === 'done';
    },
    /** Arm a tour where the rover stands and start it by `touch()`: for the checks that are about something else. */
    begin() {
      const t = kit.t();
      const armed = t.arm();
      const touched = armed && t.touch();
      return armed && touched && t.state().phase === 'running';
    },
    /** A best run by hand: the worlds in display order, `gap` seconds apart. */
    plant(gap = 40) {
      const ids = Object.keys(kit.t().marks());
      return kit.t().plant(ids, ids.map((_, i) => i * gap));
    },
    /** A button of the dialog that is open, by its words; null if there is none. */
    button(words) {
      for (const button of document.querySelectorAll('.modal.is-on button')) if (button.textContent.trim() === words && !button.hidden && button.closest('[hidden]') === null) return button;
      return null;
    },
    /** Open the pause menu and, from it, the dialog its button `words` opens. */
    async dialog(words) {
      const Z = window.__zemanister;
      if (!Z.ctx.state.paused) Z.ctx.events.emit('action:pause');
      await kit.sleep(400);
      const button = kit.button(words);
      if (!button) return false;
      button.click();
      await kit.sleep(400);
      return true;
    },
    /** Close whatever dialog is open, as the pad's B does, as often as it takes. */
    async close() {
      const Z = window.__zemanister;
      for (let i = 0; i < 4 && Z.ctx.state.paused; i++) {
        Z.ctx.events.emit('ui:back');
        await kit.sleep(300);
      }
      return !Z.ctx.state.paused;
    },
    /**
     * The rover's own flight to `to`, from the plate of the world it is on: Rise held to open
     * space, thrust held until it is over the destination, Sink held down to 70 m, then across
     * to the destination's ring at that height and down onto it. The ship that stands on the
     * destination's pad is solid and taller than that crossing, and from the world's middle the
     * straight way to the ring runs through it: while the rover is further up the lane than the
     * pad it makes for a point ROUND metres abeam of the pad, on the side it is on, and turns
     * for the ring once it is level with the pad. Reckoned, not driven. `over(s)`: called once
     * a frame on the way down; true ends the driving there (the caller goes on). What it took,
     * in seconds of the page's clock, and where it came down.
     */
    async fly(to, { ms = 240000, over = null } = {}) {
      const Z = window.__zemanister;
      const s = kit.s();
      const r = Z.ctx.rover;
      const out = { began: false, up: -1, across: -1, down: -1, landed: false, off: -1 };
      kit.drive();
      if (s.active) s.end();
      await kit.until(() => !s.active && !r.weightless, 3000);
      const there = kit.world(to);
      r.teleport(s.plate.x, s.plate.z, Math.atan2(-(there.center[0] - s.plate.x), -(there.center[1] - s.plate.z)));
      await kit.sleep(900);
      out.began = s.start(to);
      if (!out.began) return out;
      let started = performance.now();
      kit.drive({ hop: true });
      if (!(await kit.until(() => !s.active || s.leg === 'space' || s.leg === 'approach', 90000)) || !s.active) return out;
      out.up = (performance.now() - started) / 1000;
      started = performance.now();
      const mouth = 0.25 * there.radius;
      const range = () => Math.hypot(r.position.x - there.center[0], r.position.z - there.center[1]);
      kit.drive({ throttle: 1 });
      if (!(await kit.until(() => !s.active || range() < mouth * 0.6, 140000)) || !s.active) return out;
      out.across = (performance.now() - started) / 1000;
      started = performance.now();
      const mark = kit.mark(to);
      const pad = there.pad;
      const lane = kit.lane(to);
      /** The point abeam of the pad the rover goes round the ship by, chosen as the crossing begins; and how far the ring is from it. */
      let abeam = null;
      let beyond = 0;
      const ended = await kit.until(() => {
        if (!s.active) return true;
        if (over && over(s)) return true;
        const far = Math.hypot(mark.x - r.position.x, mark.z - r.position.z);
        // Down through the mouth with Sink held; from 70 m, where the funnel has opened, across to the ring at that height; over it, down.
        if (s.leg !== 'descent' || s.altitude > 70) {
          kit.drive({ boost: true, throttle: range() > mouth * 0.5 ? 0.4 : 0 });
          return false;
        }
        if (far < 2.5) {
          kit.drive({ boost: true });
          return false;
        }
        if (abeam === null) {
          // (The lane's unit vector turned a quarter: positive on one side of the lane, negative on the other.)
          const side = (r.position.z - pad.z) * lane.x - (r.position.x - pad.x) * lane.z;
          const wide = side < 0 ? -ROUND : ROUND;
          abeam = { x: pad.x - lane.z * wide, z: pad.z + lane.x * wide };
          beyond = Math.hypot(mark.x - abeam.x, mark.z - abeam.z);
        }
        // Further up the lane than the pad (by two metres and more), the ship is between the rover and the ring.
        const round = (r.position.x - pad.x) * lane.x + (r.position.z - pad.z) * lane.z > 2;
        const aim = round ? abeam : mark;
        const left = round ? Math.hypot(abeam.x - r.position.x, abeam.z - r.position.z) + beyond : far;
        const turn = wrap(Math.atan2(-(aim.x - r.position.x), -(aim.z - r.position.z)) - r.heading);
        kit.drive({ throttle: Math.abs(turn) < 0.5 ? Math.max(0.12, Math.min(1, left / 50)) : 0.1, steer: Math.max(-1, Math.min(1, turn * 2)), hop: s.altitude < 30, boost: s.altitude > 60 });
        return false;
      }, ms);
      kit.drive();
      if (!ended || s.active) return out;
      out.down = (performance.now() - started) / 1000;
      out.landed = await kit.until(() => (r.grounded || r.swimming) && !r.weightless && !Z.ctx.flight.busy, 10000);
      out.off = kit.off(to);
      return out;
    },
  };
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      // The very number the game's own frame is called with: what a hook reckons the game's time from.
      kit.stamp = time;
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
  window.__tour = kit;
}

/** Wait until the game has started with the tour's system in it, and the opening sweep has handed the rover over. */
async function pageSettle({ ms }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const ok = await kit.until(() => {
    const state = Z.state();
    return state.started && !state.transit && !state.cinematic && !state.loading;
  }, ms);
  if (!ok) return { error: 'the game never started' };
  const tour = Z.systems.tour;
  if (!tour || !tour.debug) return { error: "there is no 'tour' system (the wiring is not in, or ?skip=tour)" };
  await kit.sleep(2800);
  return { ok: true, worlds: Object.keys(tour.debug.marks()), strip: kit.strip() !== null };
}

/** Checks 1 to 5. */
async function pageIdle({ world }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const r = Z.ctx.rover;
  const out = {};
  await kit.toPort(world);
  // Onto the ring's own middle, nose up the lane (on the Moon the ring lies south of the spawn, which is then no part of it).
  const middle = kit.mark(world);
  const up = kit.lane(world);
  r.teleport(middle.x, middle.z, Math.atan2(-up.x, -up.z));
  await kit.sleep(900);
  const idle = t.state();
  out.idle = { phase: idle.phase, visible: idle.dial.visible, marks: idle.marks };
  out.base = await kit.calls();
  const before = { x: r.position.x, z: r.position.z };
  out.armed = t.arm();
  // What a screen reader is told from the arming on: each new last line of its region, in order. (Listened to, not read afterwards: the region is emptied between bursts.)
  const told = [];
  const listen = () => {
    const line = kit.spoken();
    if (line !== '' && line !== told[told.length - 1]) told.push(line);
  };
  listen();
  kit.hooks.add(listen);
  await kit.frames(16);
  const armed = t.state();
  const spawn = kit.port(world).spawn;
  const lane = kit.lane(world);
  out.arm = { phase: armed.phase, world: armed.dial.world, x: armed.dial.x, z: armed.dial.z, spawn, lane, visible: armed.dial.visible, instances: armed.dial.instances, moved: Math.hypot(r.position.x - before.x, r.position.z - before.z), held: r.held, calls: await kit.calls(), strip: kit.strip() };
  await kit.sleep(1000);
  kit.hooks.delete(listen);
  const placed = t.state();
  out.placed = { phase: placed.phase, asleep: placed.asleep, column: placed.dial.column, said: told };
  out.rolledOff = await kit.rollOff();
  out.awake = { asleep: t.state().asleep, column: (await kit.until(() => t.state().dial.column === 8, 2500)) ? 8 : t.state().dial.column };
  const speedIn = { v: 0 };
  const hook = () => {
    if (t.state().phase === 'armed') speedIn.v = Math.abs(r.speed);
  };
  kit.hooks.add(hook);
  out.rolledOn = await kit.rollOn();
  kit.hooks.delete(hook);
  const started = t.state();
  out.started = { phase: started.phase, count: started.count, first: started.stops[0], split: started.splits[0], clock: started.clock, speed: speedIn.v, held: r.held, strip: kit.strip() };
  out.columnDown = await kit.until(() => t.state().dial.column === 0, 2500);
  // The clock is the game's: behind the pause menu it stands.
  Z.ctx.events.emit('action:pause');
  await kit.sleep(300);
  const paused = Z.ctx.state.paused;
  const c0 = t.state().clock;
  await kit.sleep(2000);
  const c1 = t.state().clock;
  await kit.close();
  await kit.sleep(300);
  const c2 = t.state().clock;
  await kit.sleep(1000);
  const c3 = t.state().clock;
  out.pause = { paused, stood: c1 - c0, ran: c3 - c2, resumed: !Z.ctx.state.paused };
  return out;
}

/** Checks 6 to 9. */
async function pageStops({ to }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const r = Z.ctx.rover;
  const out = {};
  const phases = kit.tap(['tour:phase', 'tour:penalty', 'tour:stop']);
  /** The world the tour is begun on: the one a visitor on a fresh profile may always travel to. */
  const from = kit.here();
  out.began = kit.begin();
  await kit.sleep(500);
  // A placement on another world's port: no stop, and that ring asleep.
  out.went = await kit.toPort(to);
  const placed = t.state();
  const mark = kit.mark(to);
  // (The strip says how to wake a ring the rover was put on once it has been asleep a quarter of a second of the tour's clock: waited for, since a world that has just loaded makes long frames.)
  await kit.until(() => kit.strip() !== null && kit.strip().kind === 'asleep', 3000);
  out.placed = { count: placed.count, asleep: placed.asleep, world: placed.dial.world, dx: placed.dial.x - mark.x, dz: placed.dial.z - mark.z, off: kit.off(to), strip: kit.strip(), said: kit.said() };
  out.touched = t.touch();
  const made = t.state();
  out.stop = { count: made.count, second: made.stops[1], split: made.splits[1], next: made.next };
  // A quick trip is refused while the clock runs: one the visitor may take, back to the landing place the tour began on. (A trip to a world that is not open to the visitor is dropped by the interface before it asks the tour, and without a word: nothing offers one.)
  const quick = kit.world(from).port;
  const open = Z.ctx.worlds.unlocked(from);
  Z.ctx.events.emit('ui:travel', { id: quick });
  await kit.sleep(400);
  const said = kit.notice();
  await kit.sleep(1600);
  await kit.close();
  out.refused = { to: quick, open, world: kit.here(), refused: t.counts.refused, notice: said, phase: t.state().phase };
  // The net under it.
  Z.ctx.events.emit('ui:transit', { from: to, to: 'mercury', active: true, arrived: false });
  const ended = phases.log.filter((entry) => entry.type === 'tour:phase').pop();
  out.net = { phase: t.state().phase, reason: ended ? ended.payload.reason : null };
  Z.ctx.events.emit('ui:transit', { from: to, to: 'mercury', active: false, arrived: false });
  await kit.sleep(300);
  // Reset: ten seconds, the ring asleep, the rover on the spawn, no stop.
  out.again = kit.begin();
  await kit.rollOff();
  await kit.sleep(300);
  const c0 = t.state().clock;
  const count0 = t.state().count;
  Z.ctx.events.emit('action:reset');
  const c1 = t.state().clock;
  await kit.sleep(700);
  const spawn = kit.port(to).spawn;
  const after = t.state();
  out.reset = { jump: c1 - c0, asleep: after.asleep, fromSpawn: Math.hypot(r.position.x - spawn.x, r.position.z - spawn.z), stops: after.count - count0, penalties: after.penalties, said: kit.said(), strip: kit.strip() };
  out.woke = (await kit.rollOff()) && !t.state().asleep;
  out.heard = phases.log.map((entry) => ({ type: entry.type, phase: entry.payload.phase, reason: entry.payload.reason, seconds: entry.payload.seconds }));
  phases.stop();
  t.end('tour.mjs');
  return out;
}

/** Check 10 (a): the rover's own flight, from the world it is on to `to`, and onto the ring there. */
async function pageLegRover({ to }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const out = { recorded: false, stalls: 0, jumps: 0 };
  const count0 = t.state().count;
  const clock0 = t.state().clock;
  const stops = kit.tap(['tour:stop']);
  // The clock: no jump and no stall of more than a tenth, sampled every 100 ms and judged against what the game itself counted in between: each frame's own time (the number its frame was called with, less the last one's), clamped to a tenth as the game clamps it, and left out while a trip waits for its destination alone or the game is paused. (Against the wall clock, one long frame of a world that builds would read as a stall: the game drops what a frame takes over a tenth, by design.) And no stop while the flight has the rover.
  let last = { at: performance.now(), clock: clock0 };
  let stamp = kit.stamp ?? performance.now();
  let expected = 0;
  let busyStops = 0;
  const hook = () => {
    const now = performance.now();
    const ghost = t.ghost;
    if (ghost.recording && ghost.recording.kind === 'flight') out.recorded = true;
    if (Z.ctx.flight.busy && stops.log.length > 0) busyStops++;
    const dt = Math.min(Math.max((kit.stamp - stamp) / 1000, 0), 0.1);
    stamp = kit.stamp;
    if (!Z.ctx.flight.waiting && !Z.ctx.state.paused) expected += dt;
    if (now - last.at < 100) return;
    const clock = t.state().clock;
    const ran = clock - last.clock;
    // (The thousandth over the tenth: a hook that runs before the game's own callback in the same frame has counted a frame the clock has not yet.)
    if (ran > expected + 0.101) out.jumps++;
    if (ran < expected - 0.101) out.stalls++;
    expected = 0;
    last = { at: now, clock };
  };
  kit.hooks.add(hook);
  out.flight = await kit.fly(to);
  // Down beside the ring, or on it: the last metres are driven.
  if (out.flight.landed && t.state().count === count0) out.drove = await kit.rollOn();
  kit.hooks.delete(hook);
  stops.stop();
  const state = t.state();
  out.stop = state.count === count0 + 1 && state.stops[state.count - 1] === to;
  out.seconds = out.stop ? state.splits[state.count - 1] - state.splits[state.count - 2] : -1;
  out.busyStops = busyStops;
  out.asleep = state.asleep;
  out.world = kit.here();
  return out;
}

/** Check 10 (b): the Mars ship from its cargo bay to `to`, the outer lift down with Sink held, and the lane. */
async function pageLegShip({ to, liner }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const f = kit.f();
  const r = Z.ctx.rover;
  const out = { boarded: false, flown: false, shown: 0, stopsAboard: 0 };
  const count0 = t.state().count;
  const clock0 = t.state().clock;
  const heard = kit.tap(['flight:trip', 'tour:stop']);
  const hook = () => {
    // Nothing of the tour hangs in a sky: while a ship's trip is on, the ring is not drawn. And nobody tours a world from inside a ship.
    if (Z.ctx.flight.phase !== null && t.state().dial.visible) out.shown++;
    if (Z.ctx.flight.busy && heard.log.some((entry) => entry.type === 'tour:stop')) out.stopsAboard++;
  };
  kit.hooks.add(hook);
  out.boarded = f.board('liner', 0);
  if (!out.boarded) {
    kit.hooks.delete(hook);
    heard.stop();
    return out;
  }
  await kit.sleep(900);
  f.fly(to);
  const ended = await kit.until(() => heard.log.some((entry) => entry.type === 'flight:trip' && entry.payload.active === false), 240000);
  const end = heard.log.find((entry) => entry.type === 'flight:trip' && entry.payload.active === false);
  out.flown = ended && end !== undefined && end.payload.arrived === true;
  out.trip = end ? end.clock - clock0 : -1;
  out.report = f.report ? f.report.seconds : -1;
  if (!out.flown) {
    kit.hooks.delete(hook);
    heard.stop();
    return out;
  }
  // Off the ship: the outer platform comes up to the sill for a rover that is inside, and the cargo door opens onto it.
  const lifts = () => f.ships.liner.lifts;
  out.door = await kit.until(() => Math.abs(lifts().outer - liner.sill) < 0.002 && lifts().lead === 0 && f.ships.liner.parts.cargo >= 0.999, 25000);
  const sill = f.anchor('liner', 'sill');
  // Three metres inside the door, nose out: the cargo bay is no place for a script to turn round in. (A ship's own placements are teleports too: the ring is 20 m off and awake again on the next step.)
  r.teleport(sill.x, sill.z - 3, Math.PI, f.anchor('liner', 'foot').y + liner.sill);
  await kit.sleep(400);
  // Onto the middle of the outer platform, and stop: it clamps a rover that stands on it.
  await kit.driveTo(f.anchor('liner', 'gangway'), { near: 0.4, ms: 6000, top: 0.5 });
  out.clamped = await kit.until(() => lifts().clamped, 5000);
  kit.drive({ boost: true });
  out.down = await kit.until(() => Math.abs(lifts().outer - liner.ground) < 0.01 && lifts().lead === 0, 16000);
  kit.drive();
  await kit.until(() => Z.ctx.flight.aboard === null || !lifts().clamped, 3000);
  out.drove = await kit.rollOn();
  kit.hooks.delete(hook);
  heard.stop();
  const state = t.state();
  out.stop = state.count === count0 + 1 && state.stops[state.count - 1] === to;
  out.seconds = out.stop ? state.splits[state.count - 1] - state.splits[state.count - 2] : -1;
  out.world = kit.here();
  return out;
}

/** Check 10, added: a reset on a rover's descent, under `below` metres. */
async function pageResetDescent({ to, below }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const out = { reset: false };
  const count0 = t.state().count;
  const flight = await kit.fly(to, {
    over: (s) => {
      if (s.leg !== 'descent' || s.altitude > below) return false;
      out.altitude = s.altitude;
      const c0 = t.state().clock;
      Z.ctx.events.emit('action:reset');
      out.jump = t.state().clock - c0;
      out.reset = true;
      return true;
    },
  });
  out.began = flight.began;
  await kit.sleep(1200);
  const state = t.state();
  out.asleep = state.asleep;
  out.stops = state.count - count0;
  out.world = kit.here();
  out.busy = Z.ctx.flight.busy;
  return out;
}

/** Check 10, added: a reset in a ship's arrival. */
async function pageResetArrive({ to }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const f = kit.f();
  const out = { boarded: false, reset: false };
  const count0 = t.state().count;
  out.boarded = f.board('liner', 0);
  if (!out.boarded) return out;
  await kit.sleep(900);
  f.fly(to);
  const there = await kit.until(() => f.state.leg === 'arrive' || f.state.leg === 'descent', 200000);
  if (!there) {
    out.leg = f.state.leg;
    return out;
  }
  await kit.sleep(500);
  out.leg = f.state.leg;
  out.travelling = Z.ctx.worlds.travelling;
  const c0 = t.state().clock;
  Z.ctx.events.emit('action:reset');
  out.jump = t.state().clock - c0;
  out.reset = true;
  await kit.sleep(1500);
  const state = t.state();
  out.asleep = state.asleep;
  out.stops = state.count - count0;
  out.world = kit.here();
  out.busy = Z.ctx.flight.busy;
  return out;
}

/** Check 10, added: the destination held back for `seconds`: the clock stands that long, and the strip says so. */
async function pageHeld({ to, seconds }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const f = kit.f();
  const out = { held: 0, ran: 0, strip: null, said: '', named: null };
  // (The rover is half a minute on its way: held back for three minutes, the destination is still not ready when it is there. It is let go once the trip has waited `seconds` for it alone.)
  f.hold(180);
  let last = { at: performance.now(), clock: t.state().clock, waiting: false };
  const hook = () => {
    const now = performance.now();
    const clock = t.state().clock;
    const waiting = Z.ctx.flight.waiting;
    if (waiting && last.waiting) {
      // What the page's clock ran while the trip waited, and what the tour's did.
      out.held += (now - last.at) / 1000;
      out.ran += clock - last.clock;
      if (out.strip === null) {
        const strip = kit.strip();
        if (strip && strip.kind === 'held') {
          out.strip = strip;
          out.said = kit.said();
          out.named = t.state().waiting;
        }
      }
      if (out.held >= seconds) f.hold(0);
    }
    last = { at: now, clock, waiting };
  };
  kit.hooks.add(hook);
  out.flight = await kit.fly(to);
  kit.hooks.delete(hook);
  f.hold(0);
  return out;
}

/** Check 10, added: a tour begun where the rover stands, the rover's own flight to `to` and down onto its ring, and nothing driven after: the stop is made as the wheels come down. */
async function pageLand({ to }) {
  const kit = window.__tour;
  const t = kit.t();
  const out = { stop: false };
  out.began = kit.begin();
  const count0 = t.state().count;
  out.flight = await kit.fly(to);
  // (The touch is tested in the fixed step: a rover that is down inside the disc has made its stop within a frame or two.)
  if (out.flight.landed) out.stop = await kit.until(() => t.state().count > count0, 2000);
  const state = t.state();
  out.stops = state.stops;
  out.asleep = state.asleep;
  out.world = kit.here();
  t.end('tour.mjs');
  return out;
}

/** Check 11: every world that is left, by `touch()`, to the finish. */
async function pageAll() {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const out = { stops: [], placed: [] };
  const heard = kit.tap(['tour:stop', 'tour:finish', 'tour:phase']);
  out.began = kit.begin();
  const ids = Object.keys(t.marks());
  for (const id of ids) {
    if (t.state().stops.includes(id)) continue;
    const count = t.state().count;
    const went = await kit.toPort(id);
    // Placed there, it has made no stop.
    out.placed.push({ id, went, stops: t.state().count - count, asleep: t.state().asleep });
    const clock = t.state().clock;
    const touched = t.touch();
    out.stops.push({ id, touched, count: t.state().count, clock });
  }
  const finish = heard.log.find((entry) => entry.type === 'tour:finish');
  const state = t.state();
  out.finish = finish ? { value: finish.payload.value, previous: finish.payload.previous, improved: finish.payload.improved, medal: finish.payload.medal, clock: state.clock } : null;
  out.order = heard.log.filter((entry) => entry.type !== 'tour:phase' || entry.payload.phase === 'done').map((entry) => entry.type).slice(-3);
  out.done = { phase: state.phase, guard: state.guard, best: state.best ? state.best.time : null, runs: state.runs, strip: kit.strip() };
  await kit.sleep(600);
  let stored = null;
  let ghost = null;
  try {
    stored = JSON.parse(window.localStorage.getItem('zemanister.tour.v1'));
    ghost = JSON.parse(window.localStorage.getItem('zemanister.tour.ghost.v1'));
  } catch {
    stored = null;
  }
  out.stored = stored && stored.best ? { order: stored.best.order.length, time: stored.best.time, runs: stored.runs } : null;
  out.ghost = ghost ? { t: ghost.t, legs: ghost.legs.length, flights: ghost.flights.length } : null;
  out.worlds = ids.length;
  await kit.sleep(12500);
  out.after = { phase: t.state().phase, strip: kit.strip(), visible: t.state().dial.visible };
  heard.stop();
  return out;
}

/** Check 12: the gap at each stop against a best run kept by hand, and the best run's pips. */
async function pageSplits({ worlds, gap }) {
  const kit = window.__tour;
  const t = kit.t();
  const out = { deltas: [] };
  out.planted = kit.plant(gap);
  const heard = kit.tap(['tour:stop']);
  out.began = kit.begin();
  for (let i = 0; i < worlds.length; i++) {
    await kit.toPort(worlds[i]);
    const clock = gap * (i + 1) + 7.5 * (i % 2 === 0 ? 1 : -1);
    t.set({ clock });
    t.touch();
    const stop = heard.log[heard.log.length - 1];
    out.deltas.push({ world: worlds[i], count: stop.payload.count, delta: stop.payload.delta, want: stop.payload.time - gap * (stop.payload.count - 1), cell: kit.strip() });
  }
  // The pips follow the clock: as many as the best run's splits it has passed.
  t.set({ clock: gap * 4 + 5 });
  await kit.frames(6);
  out.pips = { ghost: kit.strip() ? kit.strip().ghost : -1, want: 5, mine: kit.strip() ? kit.strip().mine : -1, count: t.state().count };
  heard.stop();
  t.end('tour.mjs');
  return out;
}

/** Check 13: the ghost on the lane, as a light from the ground, in the air, at range, and not in a ship's trip. */
async function pageGhost({ world, to, ship }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const f = kit.f();
  const s = kit.s();
  const r = Z.ctx.rover;
  const out = {};
  await kit.toPort(world);
  out.base = await kit.calls();
  out.planted = kit.plant(40);
  const mark = kit.mark(world);
  const lane = kit.lane(world);
  // A line down the launch lane: from 24 m up it to 4 m short of the ring, 2 m/s, a point every tenth of a second, from 5 s on the clock.
  const run = [];
  for (let i = 0; i <= 100; i++) run.push([mark.x + lane.x * (24 - 0.2 * i), mark.z + lane.z * (24 - 0.2 * i)]);
  out.leg = t.plantLeg(world, 5, run);
  // A climb from the plate to 400 m in 15 s, then a kilometre east at 420 m in 10 s: a point every half second, from 60 s on the clock.
  const plate = s.plate;
  const air = [];
  for (let i = 0; i <= 30; i++) air.push([plate.x, 1 + (399 * i) / 30, plate.z]);
  for (let i = 1; i <= 20; i++) air.push([plate.x + 50 * i, 420, plate.z]);
  out.flight = t.plantFlight(60, air);
  const where = (points, rate, t0, clock) => {
    const at = Math.min(points.length - 1, Math.max(0, (clock - t0) * rate));
    const i = Math.min(points.length - 2, Math.floor(at));
    const u = at - i;
    const a = points[i];
    const b = points[i + 1];
    return a.length > 2 ? [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u] : [a[0] + (b[0] - a[0]) * u, null, a[1] + (b[1] - a[1]) * u];
  };
  const miss = (ghost, want) => Math.hypot(ghost.position[0] - want[0], want[1] === null ? 0 : ghost.position[1] - want[1], ghost.position[2] - want[2]);
  out.began = kit.begin();
  await kit.sleep(400);
  // On the lane.
  t.set({ clock: 6 });
  await kit.sleep(700);
  let ghost = t.ghost;
  out.lane = { built: ghost.built, visible: ghost.visible, light: ghost.light, kind: ghost.kind, world: ghost.world, miss: miss(ghost, where(run, 10, 5, ghost.clock)), calls: await kit.calls() };
  t.set({ clock: 40 });
  await kit.sleep(900);
  ghost = t.ghost;
  out.gone = { visible: ghost.visible, light: ghost.light, kind: ghost.kind };
  // In the air, seen from the lane: its light alone.
  t.set({ clock: 62 });
  await kit.sleep(700);
  ghost = t.ghost;
  out.lit = { visible: ghost.visible, light: ghost.light, kind: ghost.kind, calls: await kit.calls() };
  // Flying beside it: the clock is put where the best run was some thirty metres over the rover.
  r.teleport(plate.x, plate.z, 0);
  await kit.sleep(900);
  out.flew = s.start(to);
  kit.drive({ hop: true });
  await kit.until(() => !s.active || s.altitude > 60, 30000);
  t.set({ clock: 60 + ((s.altitude + 30) / 399) * 15 });
  await kit.sleep(600);
  ghost = t.ghost;
  out.beside = { visible: ghost.visible, light: ghost.light, kind: ghost.kind, miss: miss(ghost, where(air, 2, 60, ghost.clock)), range: ghost.range, altitude: s.altitude, recording: ghost.recording ? ghost.recording.kind : null };
  // In open space, far off: its light, its range, and the strip's own figure.
  await kit.until(() => !s.active || s.leg === 'space' || s.leg === 'approach', 60000);
  kit.drive();
  t.set({ clock: 60 + 15 + 6 });
  await kit.sleep(700);
  ghost = t.ghost;
  const want = where(air, 2, 60, ghost.clock);
  out.far = { leg: s.leg, visible: ghost.visible, light: ghost.light, range: ghost.range, reckoned: Math.hypot(r.position.x - want[0], r.position.y - want[1], r.position.z - want[2]), strip: kit.strip() ? kit.strip().far : null };
  s.end();
  await kit.until(() => !s.active && !r.weightless, 5000);
  await kit.sleep(1500);
  // Aboard a ship in a trip: neither.
  out.boarded = f.board(ship);
  if (out.boarded) {
    await kit.sleep(900);
    f.fly(to);
    out.trip = await kit.until(() => Z.ctx.flight.phase === 'ascent' || Z.ctx.flight.phase === 'space', 60000);
    t.set({ clock: 62 });
    await kit.sleep(700);
    ghost = t.ghost;
    out.aboard = { phase: Z.ctx.flight.phase, visible: ghost.visible, light: ghost.light, dial: t.state().dial.visible };
    f.end();
    await kit.sleep(1500);
  }
  t.end('tour.mjs');
  return out;
}

/** Check 14: the finale waits while a tour is on, and its pad says why. */
async function pageFinale() {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const out = {};
  Z.passport.grant('all');
  out.armed = t.arm();
  out.went = await kit.toPort('blackhole');
  const site = Z.ctx.worlds.site('blackhole:finale');
  if (site) await site.ensure();
  out.touched = t.touch();
  const finale = () => Z.systems['blackhole:finale'];
  out.built = await kit.until(() => Boolean(finale() && finale().debug), 20000);
  if (!out.built) return out;
  await kit.sleep(7000);
  out.waited = { playing: finale().debug.playing, phase: t.state().phase };
  // Its pad, used during a tour: it says why it waits.
  const pad = Z.ctx.interactions.all.find((item) => /finale/.test(item.id) && typeof item.onActivate === 'function');
  if (pad) {
    const said = kit.tap(['ui:notice']);
    pad.onActivate();
    await kit.sleep(300);
    out.pad = { said: said.log.map((entry) => entry.payload.text), playing: finale().debug.playing };
    said.stop();
  } else out.pad = null;
  out.ended = t.end('tour.mjs');
  out.played = await kit.until(() => finale().debug.playing, 6000);
  return out;
}

/** Check 15: the records' card, and clearing the records. */
async function pageRecords() {
  const kit = window.__tour;
  const t = kit.t();
  const out = {};
  out.planted = kit.plant(40);
  const told = t.state().told;
  out.opened = await kit.dialog('Records');
  const best = document.querySelector('.rec-tour .rec-best');
  out.card = { best: best ? best.textContent : null, shown: best ? !best.closest('[hidden]') : false, marks: document.querySelector('.rec-tour .rec-marks') ? document.querySelector('.rec-tour .rec-marks').textContent : null };
  const clear = kit.button('Clear records');
  out.clear = clear ? !clear.disabled : null;
  if (clear) {
    clear.click();
    await kit.sleep(200);
    const yes = kit.button('Clear them');
    if (yes) yes.click();
    await kit.sleep(500);
  }
  const none = document.querySelector('.rec-tour .rec-none');
  out.cleared = { best: t.state().best, none: none && !none.hidden ? none.textContent : null, disabled: kit.button('Clear records') ? kit.button('Clear records').disabled : null, told: t.state().told === told, stored: window.localStorage.getItem('zemanister.tour.ghost.v1') };
  await kit.close();
  return out;
}

/** Added by the build plan: a running tour, the passport open, the panel's own button pressed: "End the tour?" is asked in place. */
async function pageAsk() {
  const kit = window.__tour;
  const out = {};
  // (Heard across the three steps of this check: Escape is pressed from outside the page in between.)
  window.__tourAsk = kit.tap(['tour:phase']);
  out.began = kit.begin();
  out.opened = await kit.dialog('Passport');
  const go = document.querySelector('#passport .tp-go');
  const confirm = document.querySelector('#passport .tp-confirm');
  out.button = go ? go.textContent.trim() : null;
  if (go) go.click();
  await kit.sleep(200);
  out.asked = confirm !== null && !confirm.hidden;
  return out;
}

/** After Escape: the question is put away and the button is back; the passport is still open, the game still paused, the tour still running. */
async function pageAskKept() {
  const kit = window.__tour;
  await kit.sleep(300);
  const go = document.querySelector('#passport .tp-go');
  const confirm = document.querySelector('#passport .tp-confirm');
  const dialog = document.querySelector('#passport');
  return {
    asked: confirm !== null && !confirm.hidden,
    button: go !== null && !go.hidden && go.closest('[hidden]') === null,
    open: dialog !== null && dialog.classList.contains('is-on'),
    paused: window.__zemanister.ctx.state.paused,
    phase: kit.t().state().phase,
  };
}

/** Then the button again and "End it": the tour is ended, and says why. */
async function pageAskEnd() {
  const kit = window.__tour;
  const out = {};
  const go = document.querySelector('#passport .tp-go');
  if (go) go.click();
  await kit.sleep(200);
  const end = kit.button('End it');
  out.offered = end !== null;
  if (end) end.click();
  await kit.sleep(200);
  const heard = window.__tourAsk;
  const last = heard.log[heard.log.length - 1];
  out.phase = kit.t().state().phase;
  out.reason = last ? last.payload.reason : null;
  heard.stop();
  await kit.close();
  return out;
}

/** Check 16: an armed tour nobody starts; a running clock past the hour. */
async function pageLimits({ armedFor }) {
  const kit = window.__tour;
  const t = kit.t();
  const out = {};
  const heard = kit.tap(['tour:phase']);
  t.arm();
  t.set({ armedFor: armedFor - 0.5 });
  out.unused = await kit.until(() => t.state().phase === 'idle', 2500);
  const last = heard.log[heard.log.length - 1];
  out.reason = last ? last.payload.reason : null;
  await kit.sleep(3200);
  out.began = kit.begin();
  t.set({ clock: 3659 });
  await kit.sleep(2000);
  out.long = { phase: t.state().phase, clock: t.state().clock, strip: kit.strip() ? kit.strip().clock : null };
  heard.stop();
  t.end('tour.mjs');
  return out;
}

/** Check 17, before a reload: a tour with `stops` stops made. */
async function pageBeforeReload({ stops, second }) {
  const kit = window.__tour;
  const t = kit.t();
  const began = kit.begin();
  if (stops > 1) {
    await kit.toPort(second);
    t.touch();
  }
  return { began, count: t.state().count, guard: t.state().guard };
}

/** Check 17, after a reload, and what the guard is after a finish and after an end. */
function pageAfterReload() {
  const kit = window.__tour;
  const t = kit.t();
  return { phase: t.state().phase, best: t.state().best ? t.state().best.time : null, guard: t.state().guard };
}

/** Check 18 (reduced motion): nothing breathes, nothing animates, nothing rises. And check 30: the marks. */
async function pageCalm({ world, second }) {
  const kit = window.__tour;
  const t = kit.t();
  const out = {};
  await kit.toPort(world);
  out.marks = t.state().marks;
  t.arm();
  await kit.rollOff();
  await kit.sleep(600);
  const c0 = t.state().dial.changes;
  await kit.sleep(2000);
  out.armed = { changes: t.state().dial.changes - c0, column: t.state().dial.column, asleep: t.state().asleep, animations: kit.strip() ? kit.strip().animations : -1 };
  // The panel prints the marks it uses.
  out.opened = await kit.dialog('Passport');
  const marks = document.querySelector('.tp-marks');
  out.panel = marks ? marks.textContent : null;
  await kit.close();
  // A finish by hand: every world toured but this one, then this one.
  t.touch();
  const ids = Object.keys(t.marks());
  let most = 0;
  const hook = () => {
    for (const height of t.state().dial.heights) most = Math.max(most, height);
  };
  for (const id of ids) {
    if (t.state().stops.includes(id) || id === second) continue;
    await kit.toPort(id);
    t.touch();
  }
  await kit.toPort(second);
  await kit.rollOff();
  kit.hooks.add(hook);
  t.touch();
  await kit.sleep(3400);
  kit.hooks.delete(hook);
  out.finish = { phase: t.state().phase, rose: most, strip: kit.strip() ? kit.strip().animations : -1 };
  return out;
}

/**
 * Check 19: what the ring and the ghost cost at a landing place, and from the air. What the
 * tour's own things draw is counted as they are drawn (`kit.tally`), frame by frame beside the
 * frame's own count (`kit.read`): `own` is theirs, `rest` what else those frames drew. `base`
 * (and `before`, whole): the same view before anything of the tour's stood in the scene.
 */
async function pageTier({ world, to }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const s = kit.s();
  const r = Z.ctx.rover;
  const out = { world };
  await kit.toPort(world);
  await kit.sleep(1500);
  out.before = await kit.read(20);
  out.base = out.before.calls;
  kit.plant(40);
  const mark = kit.mark(world);
  const lane = kit.lane(world);
  const run = [];
  // The best run stands and drives slowly 8 to 12 m up the lane for 20 s: in view of the spawn throughout.
  for (let i = 0; i < 200; i++) run.push([mark.x + lane.x * (8 + 0.02 * i), mark.z + lane.z * (8 + 0.02 * i)]);
  t.plantLeg(world, 1, run);
  const plate = s.plate;
  const air = [];
  // And hangs a hundred metres east of the plate, 150 m up, from 60 s to 120 s.
  for (let i = 0; i <= 120; i++) air.push([plate.x + 100, 150, plate.z + 0.05 * i]);
  t.plantFlight(60, air);
  kit.begin();
  t.set({ clock: 3 });
  await kit.sleep(900);
  // (The ring was built at the arming and the ghost with it, a leg being kept: all three stand in the scene by now, drawn or not.)
  const tally = kit.tally();
  out.found = tally.found;
  out.ground = { ...(await kit.read(20, tally)), ring: t.state().dial.visible, ghost: t.ghost.visible, light: t.ghost.light, draws: t.draws, instances: t.state().dial.instances };
  // From the air, 150 m over the landing place, the best run a hundred metres off.
  r.teleport(plate.x, plate.z, 0);
  await kit.sleep(900);
  out.flew = s.start(to);
  kit.drive({ hop: true });
  await kit.until(() => !s.active || s.altitude >= 150, 40000);
  kit.drive();
  t.set({ clock: 70 });
  await kit.sleep(500);
  out.air = { altitude: s.altitude, shown: Z.ctx.worlds.shown, ...(await kit.read(8, tally)), ring: t.state().dial.visible, ghost: t.ghost.visible, light: t.ghost.light };
  t.end('tour.mjs');
  tally.stop();
  out.air.without = await kit.calls(8);
  out.air.after = s.altitude;
  s.end();
  await kit.until(() => !s.active && !r.weightless, 5000);
  return out;
}

/** Check 20: one world's ring, awake, and the view a picture of it is taken from. */
async function pageRing({ id, numbers, space }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const out = { id };
  out.went = await kit.toPort(id);
  if (!out.went) return out;
  const site = Z.ctx.worlds.site(kit.world(id).port);
  if (site) await site.ensure();
  out.armed = t.arm();
  out.awake = await kit.rollOff();
  await kit.until(() => t.state().dial.column === 8, 2500);
  const def = kit.world(id);
  const mark = kit.mark(id);
  const lane = kit.lane(id);
  const spawn = kit.port(id).spawn;
  const lead = numbers.aheadAt[id] ?? numbers.ahead;
  // Where the data says the ring lies, against where the tour laid it.
  out.miss = Math.hypot(mark.x - (spawn.x + lane.x * lead), mark.z - (spawn.z + lane.z * lead));
  // The nearest light's edge against the launch plate's, along the lane; the touch disc against the funnel a flying rover is kept in.
  out.toPlate = lane.length - lead - numbers.radius - numbers.lightHalf - (space.plate + space.plateRadius);
  out.inFunnel = space.wide * def.radius - (Math.hypot(mark.x - def.center[0], mark.z - def.center[1]) - numbers.touch);
  out.ground = Z.ctx.terrain.surfaceAt(mark.x, mark.z);
  out.column = t.state().dial.column;
  out.visible = t.state().dial.visible;
  out.calls = await kit.calls();
  // From 12 m down the lane and 6 m up, looking up it past the ring at the plate.
  Z.look({ x: mark.x - lane.x * 12, y: 6, z: mark.z - lane.z * 12 }, { x: mark.x + lane.x * 6, y: 0.5, z: mark.z + lane.z * 6 });
  await kit.frames(6);
  return out;
}

/** Check 20: the view from the air, and back to the rover's own. */
async function pageRingAir({ id, up, angle }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const mark = kit.mark(id);
  const lane = kit.lane(id);
  const back = up / Math.tan((angle * Math.PI) / 180);
  Z.look({ x: mark.x - lane.x * back, y: up, z: mark.z - lane.z * back }, { x: mark.x, y: 4, z: mark.z });
  await kit.frames(6);
  // The column's top, in the picture: -1 … 1 on both axes.
  const top = Z.ctx.camera.position.clone().set(mark.x, 8, mark.z).project(Z.ctx.camera);
  return { x: top.x, y: top.y, column: kit.t().state().dial.column, visible: kit.t().state().dial.visible };
}

function pageRingDone() {
  const kit = window.__tour;
  window.__zemanister.look();
  kit.t().disarm();
}

/** Check 21: the strip with a readout under it, and what it must not overlap. */
async function pageLayout() {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const out = {};
  out.began = kit.begin();
  const feed = { id: 'tour.mjs', title: 'Mars ship · Ceres', cells: [{ label: 'Altitude', value: '212 m' }, { label: 'To go', value: '0:41' }], note: 'A readout, as a trip shows one' };
  const hook = () => Z.ctx.events.emit('ui:readout', feed);
  kit.hooks.add(hook);
  await kit.sleep(900);
  const strip = kit.strip();
  out.strip = strip;
  const hits = [];
  if (strip && strip.on) {
    const a = strip.box;
    for (const selector of ['.hud-id', '.hud-actions', '.hud-map', '.hud-tel', '#touch-controls > *', '.readout.is-on']) {
      for (const el of document.querySelectorAll(selector)) {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) continue;
        if (a.x < b.right - 0.5 && a.x + a.w > b.left + 0.5 && a.y < b.bottom - 0.5 && a.y + a.h > b.top + 0.5) hits.push(`${selector} (${Math.round(b.left)}, ${Math.round(b.top)}, ${Math.round(b.width)} x ${Math.round(b.height)})`);
      }
    }
    out.inside = a.x >= -0.5 && a.y >= -0.5 && a.x + a.w <= window.innerWidth + 0.5 && a.y + a.h <= window.innerHeight + 0.5;
  }
  out.hits = hits;
  out.readout = document.querySelector('.readout.is-on') !== null;
  window.__tourFeed = hook;
  return out;
}

function pageLayoutDone() {
  const kit = window.__tour;
  kit.hooks.delete(window.__tourFeed);
  kit.t().end('tour.mjs');
}

/** Check 23: where the ring is drawn from. */
async function pageSight({ world, to, far, air }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const s = kit.s();
  const r = Z.ctx.rover;
  const out = {};
  await kit.toPort(world);
  t.arm();
  await kit.frames(16);
  out.near = { visible: t.state().dial.visible, off: kit.off(world) };
  // On the ground, further than it is drawn from: straight away from the ring along the lane, where the ground lets it stand.
  const mark = kit.mark(world);
  const lane = kit.lane(world);
  let stood = null;
  for (const side of [-1, 1]) {
    const x = mark.x + lane.x * far * side;
    const z = mark.z + lane.z * far * side;
    if (Z.ctx.terrain.surfaceAt(x, z) === 'void') continue;
    r.teleport(x, z, 0);
    await kit.sleep(900);
    stood = { visible: t.state().dial.visible, off: kit.off(world) };
    break;
  }
  out.far = stood;
  // From the air, further off than it is drawn from on the ground: up and towards the world's middle, where the climb is drawn in any case.
  const centre = kit.world(world).center;
  r.teleport(s.plate.x, s.plate.z, Math.atan2(-(centre[0] - s.plate.x), -(centre[1] - s.plate.z)));
  await kit.sleep(900);
  out.flew = s.start(to);
  kit.drive({ hop: true, throttle: 1 });
  await kit.until(() => !s.active || s.leg === 'space' || kit.off(world) >= air, 60000);
  kit.drive();
  await kit.frames(4);
  out.air = { visible: t.state().dial.visible, off: kit.off(world), altitude: s.altitude, shown: Z.ctx.worlds.shown, way: Z.ctx.flight.way };
  s.end();
  await kit.until(() => !s.active && !r.weightless, 5000);
  t.disarm();
  return out;
}

/** Check 24: the suggestion, from the debug's own reckoning. */
function pageRoute({ home }) {
  const kit = window.__tour;
  const t = kit.t();
  const ids = Object.keys(t.marks());
  const centre = (id) => kit.world(id).center;
  const apart = (a, b) => Math.hypot(centre(a)[0] - centre(b)[0], centre(a)[1] - centre(b)[1]);
  const out = { starts: [], ids };
  t.forget();
  for (const start of ids) {
    const first = t.suggest(start, []);
    const next = t.suggest(start, [start]);
    let nearest = Infinity;
    for (const id of ids) if (id !== start) nearest = Math.min(nearest, apart(start, id));
    const none = t.route(start, [], 'none');
    out.starts.push({ start, first: first.world, next: next.world, via: next.via, reach: next.world ? apart(start, next.world) : -1, nearest, seconds: none.seconds, metres: none.metres, longest: none.longest, stops: none.order.length, passages: none.passages });
  }
  const none = t.route(home, [], 'none');
  const both = t.route(home, [], 'both');
  out.home = { none: { seconds: none.seconds, order: none.order }, both: { seconds: both.seconds, passages: both.passages, order: both.order } };
  // A best run in display order: after the first stop its next world is not suggested where that is over the slack slower.
  t.plant(ids, ids.map((_, i) => i * 40));
  const displayed = t.suggest(ids[0], [ids[0]]);
  const shortest = t.route(ids[0], [ids[0]]);
  out.display = { suggested: displayed.world, theirs: ids[1], shortest: shortest.order[0] };
  // And one in the suggested order: its next world is.
  const way = t.route(home, []);
  t.plant(way.order, way.order.map((_, i) => i * 40));
  const followed = t.suggest(home, [home]);
  out.followed = { suggested: followed.world, theirs: way.order[1] };
  t.forget();
  return out;
}

/** Check 25: the destination picker while a tour's clock runs, and without one. */
async function pagePicker({ worlds }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const out = {};
  const read = async () => {
    Z.ctx.events.emit('flight:choose', { from: kit.here(), way: 'rover' });
    await kit.sleep(600);
    const dialog = document.querySelector('#chooser');
    const beads = [...document.querySelectorAll('#chooser .wp-bead')];
    const group = document.querySelector('#chooser [role="radiogroup"]');
    const kicker = document.querySelector('#chooser .modal-kicker');
    const selected = beads.find((bead) => bead.getAttribute('aria-checked') === 'true');
    const got = {
      open: Boolean(dialog && dialog.classList.contains('is-on')),
      selected: selected ? selected.dataset.world : null,
      visited: beads.filter((bead) => bead.dataset.state === 'visited').map((bead) => bead.dataset.world),
      fresh: beads.filter((bead) => bead.dataset.state === 'new').map((bead) => bead.dataset.world),
      here: beads.filter((bead) => bead.dataset.state === 'here').map((bead) => bead.dataset.world),
      kicker: kicker ? kicker.textContent : null,
      label: group ? group.getAttribute('aria-label') : null,
      note: document.querySelector('#chooser-note') ? document.querySelector('#chooser-note').textContent : null,
    };
    await kit.close();
    await kit.sleep(300);
    return got;
  };
  out.without = await read();
  out.began = kit.begin();
  for (const id of worlds) {
    await kit.toPort(id);
    t.touch();
  }
  await kit.sleep(300);
  const state = t.state();
  out.state = { fly: state.fly, next: state.next, stops: state.stops, here: kit.here(), left: Object.keys(t.marks()).length - state.count };
  out.within = await read();
  t.end('tour.mjs');
  return out;
}

/** Check 26: on a phone, the gap and then what to go for; what a screen reader is told. */
async function pagePhone({ second }) {
  const kit = window.__tour;
  const t = kit.t();
  const out = {};
  kit.plant(40);
  out.began = kit.begin();
  await kit.toPort(second);
  t.set({ clock: 47.2 });
  t.touch();
  await kit.frames(4);
  out.gap = { strip: kit.strip(), said: kit.spoken(), next: t.state().next };
  await kit.sleep(9000);
  out.next = { strip: kit.strip(), next: t.state().next, via: t.state().via, short: t.state().next ? kit.world(t.state().next).words.short : null };
  t.end('tour.mjs');
  return out;
}

/** Check 27: the line that the tour is open. `how`: 'all' (every stamp granted), 'last' (every stamp but the black hole's, then its landing place), 'armed' (a tour armed and called off first). */
async function pageLine({ how, watch }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const out = { said: [], at: null };
  const heard = kit.tap(['ui:notice']);
  const started = performance.now();
  if (how === 'armed') {
    t.arm();
    t.disarm();
  }
  if (how === 'last') {
    for (const id of Object.keys(t.marks())) if (id !== 'blackhole') Z.passport.grant(id);
    await kit.sleep(4000);
    await kit.toPort('blackhole');
    const site = Z.ctx.worlds.site('blackhole:finale');
    if (site) await site.ensure();
  } else {
    await kit.sleep(500);
    Z.passport.grant('all');
  }
  const granted = performance.now();
  const finale = () => Z.systems['blackhole:finale'];
  let showAt = null;
  await kit.until(() => {
    if (showAt === null && finale() && finale().debug && finale().debug.playing) showAt = performance.now();
    return heard.log.some((entry) => /Grand Tour/.test(entry.payload.text));
  }, watch);
  const line = heard.log.find((entry) => /Grand Tour/.test(entry.payload.text));
  out.said = heard.log.map((entry) => entry.payload.text);
  out.at = line ? (line.at - granted) / 1000 : null;
  out.afterShow = line && showAt !== null ? (line.at - showAt) / 1000 : null;
  out.showed = showAt !== null;
  out.text = line ? line.payload.text : null;
  out.told = t.state().told;
  out.counts = t.counts.told;
  out.took = (performance.now() - started) / 1000;
  let stored = null;
  try {
    stored = JSON.parse(window.localStorage.getItem('zemanister.tour.v1'));
  } catch {
    stored = null;
  }
  out.stored = stored ? stored.told : null;
  heard.stop();
  return out;
}

/** Check 27 (a), after a reload: never again. */
async function pageLineAgain({ watch }) {
  const kit = window.__tour;
  const heard = kit.tap(['ui:notice']);
  await kit.sleep(watch);
  heard.stop();
  return { said: heard.log.map((entry) => entry.payload.text).filter((text) => /Grand Tour/.test(text)), told: kit.t().state().told };
}

/**
 * Check 28: one leg by ship, untouched: the tour's clock from the trip's start to its TOUCHDOWN
 * against the trip's own seconds. The trip writes those as it enters its touchdown, in the call
 * that sends 'flight:phase' touchdown, and goes on for two seconds and more before it ends: the
 * span to its end would be that much too long. `held`: the seconds the trip's cruise waited for
 * the destination alone, through which the tour's clock stands and the trip's own runs on.
 */
async function pageSlow({ to }) {
  const kit = window.__tour;
  const f = kit.f();
  const out = {};
  out.began = kit.begin();
  const heard = kit.tap(['flight:trip', 'flight:phase']);
  out.boarded = f.board('liner', 0);
  if (!out.boarded) return out;
  await kit.sleep(900);
  f.fly(to);
  out.ended = await kit.until(() => heard.log.some((entry) => entry.type === 'flight:trip' && entry.payload.active === false), 400000);
  const from = heard.log.find((entry) => entry.type === 'flight:trip' && entry.payload.way === 'ship' && entry.payload.active === true);
  const down = heard.log.find((entry) => entry.type === 'flight:phase' && entry.payload.phase === 'touchdown');
  const till = heard.log.find((entry) => entry.type === 'flight:trip' && entry.payload.way === 'ship' && entry.payload.active === false);
  out.clock = from && down ? down.clock - from.clock : -1;
  out.held = f.load.held;
  out.report = f.report.seconds;
  out.arrived = till ? till.payload.arrived : false;
  heard.stop();
  kit.t().end('tour.mjs');
  return out;
}

/** Checks 29 and 31: a finish by hand with the rover `off` metres down the lane from the ring's middle, the lights' heights through it, and a tour armed again straight from the result. */
async function pageFinish({ world, off, again }) {
  const kit = window.__tour;
  const Z = window.__zemanister;
  const t = kit.t();
  const r = Z.ctx.rover;
  const out = {};
  // Every other world first (the tour is begun on one of them), so that `world`'s ring is the last.
  const ids = Object.keys(t.marks());
  const others = ids.filter((id) => id !== world);
  await kit.toPort(others[0]);
  out.began = kit.begin();
  for (const id of others.slice(1)) {
    await kit.toPort(id);
    t.touch();
  }
  await kit.toPort(world);
  const mark = kit.mark(world);
  const lane = kit.lane(world);
  // Down the lane from the ring, nose towards it.
  r.teleport(mark.x - lane.x * off, mark.z - lane.z * off, Math.atan2(-lane.x, -lane.z));
  await kit.sleep(900);
  out.base = await kit.calls();
  const most = ids.map(() => 0);
  let calls = 0;
  const hook = () => {
    const heights = t.state().dial.heights;
    for (let i = 0; i < heights.length; i++) most[i] = Math.max(most[i], heights[i]);
    calls = Math.max(calls, Z.renderStats().calls);
  };
  kit.hooks.add(hook);
  out.touched = t.touch();
  await kit.sleep(3600);
  kit.hooks.delete(hook);
  out.phase = t.state().phase;
  out.rose = most;
  out.flat = t.state().dial.heights.every((height) => height === 0);
  out.calls = calls;
  out.off = kit.off(world);
  // Which lights stand within three metres of the rover: those may not rise.
  out.nearRover = ids.map((_, i) => {
    const angle = (i / ids.length) * Math.PI * 2;
    return Math.hypot(mark.x + Math.sin(angle) * 2.8 - r.position.x, mark.z - Math.cos(angle) * 2.8 - r.position.z) < 3;
  });
  if (again) {
    Z.ctx.events.emit('tour:order', { order: 'arm' });
    const state = t.state();
    out.again = { phase: state.phase, asleep: state.asleep, count: state.count, strip: kit.strip(), off: kit.off(world) };
    await kit.frames(3);
    out.again.cell = kit.strip() ? kit.strip().cell : null;
    t.disarm();
  }
  return out;
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('tour.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`tour.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('tour.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`tour.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!BUDGET[tier]) {
  console.error(`tour.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('tour.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));
if (out) mkdirSync(out, { recursive: true });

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
/** One expectation: `ok` null is "not judged" (reported). */
const add = (group, name, ok, text) => {
  checks.push({ group, name, ok, text });
  const mark = ok === true ? 'ok  ' : ok === false ? 'FAIL' : '--  ';
  console.log(`  ${mark}  ${name.padEnd(34)}${text}`);
  if (ok === false) exitCode = Math.max(exitCode, 1);
};
const budgetOf = (world, quality = tier) => (world === 'moon' ? MOON_BUDGET[quality] : BUDGET[quality]);
/** "9:42.3": seconds as the strip writes them. */
const clockText = (seconds) => {
  const total = Math.max(0, Math.floor(seconds * 10 + 1e-6));
  return `${Math.floor(total / 600)}:${String(Math.floor(total / 10) % 60).padStart(2, '0')}.${total % 10}`;
};
/** "10:30": a medal mark. */
const markText = (seconds) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

console.log('[tour] Headless Chrome has no real GPU: what is judged is where things are, what is drawn, what is said and kept, not GPU time.');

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

/** Every dialog a page raised (a page that is left mid-tour asks first): accepted, and recorded. */
const dialogs = [];

/** A page of its own, with storage of its own. `view`: [width, height, touch]. */
async function open(params = {}, opts = {}) {
  const [width, height, touch] = opts.view ?? [viewWidth, viewHeight, false];
  const context = await browser.newContext(touch ? { viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width, height }, deviceScaleFactor: 1 });
  await context.addInitScript(installKit);
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));
  page.on('dialog', (dialog) => {
    dialogs.push({ type: dialog.type(), at: Date.now() });
    dialog.accept().catch(() => {});
  });
  const url = new URL(baseUrl);
  url.searchParams.set('autostart', '1');
  url.searchParams.set('mute', '1');
  url.searchParams.set('q', opts.quality ?? tier);
  url.searchParams.set('rocket', '3');
  // A shower can throw a rover that drives two minutes on the Moon or Mercury, and the seed's offer is in focus wherever one rests on soil.
  url.searchParams.set('meteors', '0');
  url.searchParams.set('mark', '0');
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  return { context, page };
}

/** The game started with the tour in it, or the script has failed: nothing can be checked. */
async function settle(page) {
  const got = await within(page.evaluate(pageSettle, { ms: timeout }), timeout + 20000, 'starting');
  if (got.error) throw new Error(got.error);
  return got;
}

/** A picture, where `--out` says to keep them. */
async function shot(page, name) {
  if (!out) return null;
  const file = join(out, `${name}.png`);
  await page.screenshot({ path: file });
  return file;
}

/** Where the data says a world's ring lies: `lead` metres up its lane from its port's spawn. */
const leadOf = (id) => TOUR.aheadAt[id] ?? TOUR.ahead;

try {
  /* ------------------------------------------------------------------- idle */
  if (only.includes('idle')) {
    console.log('\nidle (checks 1 to 5)');
    const { context, page } = await open();
    const ready = await settle(page);
    const got = await within(page.evaluate(pageIdle, { world: 'moon' }), 120000, 'the start of a tour');
    record.idle = got;
    add('idle', '1 idle costs nothing', got.idle.phase === 'idle' && got.idle.visible === false, `phase "${got.idle.phase}", the ring drawn: ${got.idle.visible}; ${got.base} draw calls at the launch complex`);
    add('idle', '30 the marks', got.idle.marks.join() === TOUR.medals.join(), `${got.idle.marks.map(markText).join(', ')} (gold, silver, bronze)`);
    add('idle', '2 armed', got.armed === true && got.arm.phase === 'armed', `arm() ${got.armed}, phase "${got.arm.phase}"`);
    const want = { x: got.arm.spawn.x + got.arm.lane.x * leadOf('moon'), z: got.arm.spawn.z + got.arm.lane.z * leadOf('moon') };
    add('idle', '2 where the ring lies', got.arm.world === 'moon' && Math.hypot(got.arm.x - want.x, got.arm.z - want.z) < 0.01, `on "${got.arm.world}" at (${num(got.arm.x, 1)}, ${num(got.arm.z, 1)}); the data says (${num(want.x, 1)}, ${num(want.z, 1)}): ${num(leadOf('moon'), 1)} m up the lane from the spawn`);
    add('idle', '2 what it costs', got.arm.visible === true && got.arm.calls <= got.base + 1, `${got.arm.calls} draw calls armed against ${got.base} (one more at the most); ${got.arm.instances} instances`);
    add('idle', '2 nothing is held', got.arm.moved < 0.05 && got.arm.held === false, `the rover moved ${num(got.arm.moved)} m, held ${got.arm.held}`);
    add('idle', '2 the strip', ready.strip && got.arm.strip !== null && got.arm.strip.on && got.arm.strip.state === 'armed', got.arm.strip ? `state "${got.arm.strip.state}": "${got.arm.strip.cell}"` : 'there is no strip in the HUD (the wiring is not in)');
    add('idle', '3 a placement is no start', got.placed.phase === 'armed' && got.placed.asleep === true && got.placed.column === 0, `after a second on the ring it was put on: phase "${got.placed.phase}", asleep ${got.placed.asleep}, the column ${num(got.placed.column, 1)} m`);
    const armedSaid = got.placed.said.findIndex((line) => line.startsWith('Grand Tour armed.'));
    add('idle', '3 a screen reader is told how to wake it', armedSaid >= 0 && got.placed.said.indexOf(`${ROLL_OFF}.`) > armedSaid, `said from the arming on: ${got.placed.said.map((line) => `"${line}"`).join(' ') || 'nothing'}`);
    add('idle', '4 rolled off: awake', got.rolledOff && got.awake.asleep === false && got.awake.column === TOUR.column, `asleep ${got.awake.asleep}, the column ${num(got.awake.column, 1)} m (${TOUR.column})`);
    add('idle', '4 a rolling start', got.rolledOn && got.started.phase === 'running' && got.started.count === 1 && got.started.first === 'moon' && got.started.split === 0 && got.started.clock < 0.2 && got.started.held === false, `phase "${got.started.phase}", ${got.started.count} stop ("${got.started.first}" at ${num(got.started.split)}), clock ${num(got.started.clock)} s, crossing at ${num(got.started.speed, 1)} m/s, held ${got.started.held}`);
    add('idle', '4 the column goes down', got.columnDown === true, `the column flat within 2.5 s: ${got.columnDown}`);
    add('idle', '4 the strip runs', got.started.strip !== null && got.started.strip.state === 'running' && got.started.strip.count.startsWith('1/') && got.started.strip.mine === 1, got.started.strip ? `"${got.started.strip.clock}" "${got.started.strip.count}" "${got.started.strip.cell}", ${got.started.strip.mine} pip` : 'no strip');
    add('idle', "5 the clock is the game's", got.pause.paused && got.pause.stood < 0.11 && Math.abs(got.pause.ran - 1) < 0.1 && got.pause.resumed, `paused ${got.pause.paused}: ${num(got.pause.stood)} s in 2 s behind the menu; ${num(got.pause.ran)} s in the second after`);
    await context.close();
  }

  /* ------------------------------------------------------------------ stops */
  if (only.includes('stops')) {
    console.log('\nstops (checks 6 to 9)');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageStops, { to: 'mars' }), 180000, 'the stops');
    record.stops = got;
    add('stops', '6 placed is not played', got.began && got.went && got.placed.count === 1 && got.placed.asleep === true, `after a teleport to Mars's port: ${got.placed.count} stop, the ring asleep ${got.placed.asleep}, the rover ${num(got.placed.off, 1)} m from it`);
    add('stops', '6 the ring is on Mars', got.placed.world === 'mars' && Math.hypot(got.placed.dx, got.placed.dz) < 0.01, `on "${got.placed.world}", ${num(Math.hypot(got.placed.dx, got.placed.dz), 3)} m from where the tour's own reckoning has it`);
    // (What a screen reader was told is printed, not judged: the arrival's own lines may have taken the region since.)
    add('stops', '6 the strip says how to wake it', got.placed.strip !== null && got.placed.strip.kind === 'asleep' && got.placed.strip.cell === ROLL_OFF, got.placed.strip ? `put on a ring still to tour: "${got.placed.strip.cell}" (${got.placed.strip.kind}); said since: "${got.placed.said}"` : 'no strip');
    add('stops', '6 a stop', got.touched && got.stop.count === 2 && got.stop.second === 'mars' && got.stop.split > 0, `touch() ${got.touched}: ${got.stop.count} stops, the second "${got.stop.second}" at ${num(got.stop.split)} s; next "${got.stop.next}"`);
    add('stops', '7 a quick trip is refused', got.refused.open === true && got.refused.world === 'mars' && got.refused.refused === 1 && got.refused.notice.startsWith('Quick trips are off') && got.refused.phase === 'running', `asked for "${got.refused.to}" (its world open to the visitor: ${got.refused.open}): still on "${got.refused.world}", refused ${got.refused.refused}, phase "${got.refused.phase}"; the notice: "${got.refused.notice}"`);
    add('stops', '8 the net under it', got.net.phase === 'idle' && got.net.reason === 'A quick trip was taken', `phase "${got.net.phase}", reason "${got.net.reason}"`);
    add('stops', '9 reset: ten seconds', got.again && Math.abs(got.reset.jump - TOUR.reset) < 0.1 && got.reset.penalties === TOUR.reset, `the clock jumped ${num(got.reset.jump)} s (${TOUR.reset}); penalties ${got.reset.penalties} s`);
    add('stops', '9 reset: no stop', got.reset.asleep === true && got.reset.fromSpawn < 0.6 && got.reset.stops === 0, `asleep ${got.reset.asleep}, ${num(got.reset.fromSpawn)} m from the spawn, ${got.reset.stops} stops made`);
    add('stops', '9 reset: said', /Reset: 10 seconds added/.test(got.reset.said), `"${got.reset.said}"`);
    add('stops', '9 awake again', got.woke === true, `rolled off the ring: awake ${got.woke}`);
    await context.close();
  }

  /* ------------------------------------------------------------------- legs */
  if (only.includes('legs')) {
    console.log('\nlegs (check 10: two real legs, reported; and the resets, the hold and the landing at the black hole the plan added)');
    {
      const { context, page } = await open();
      const ready = await settle(page);
      /** A tour is a leg fewer than there are worlds: what a leg's seconds come to over all of them is printed beside the mark they are to set. */
      const legs = ready.worlds.length - 1;
      const whole = (seconds) => (seconds > 0 ? `${legs} such legs are ${markText(seconds * legs)}` : 'no leg was timed');
      await page.evaluate(async () => {
        const kit = window.__tour;
        await kit.toPort('mars');
        return kit.begin();
      });
      const rover = await within(page.evaluate(pageLegRover, { to: 'ceres' }), 420000, "the rover's own flight");
      record.legRover = rover;
      add('legs', '10a the flight', rover.flight.began && rover.flight.landed, `began ${rover.flight.began}; ${num(rover.flight.up, 0)} s up, ${num(rover.flight.across, 0)} s across, ${num(rover.flight.down, 0)} s down; ${num(rover.flight.off, 1)} m from the ring as its wheels came down`);
      add('legs', '10a a stop on Ceres', rover.stop === true && rover.world === 'ceres', `a stop made: ${rover.stop} (on "${rover.world}"${rover.drove === undefined ? ', on the ring as it landed' : `, the last metres driven: ${rover.drove}`})`);
      add('legs', '10a the clock', rover.jumps === 0 && rover.stalls === 0, `${rover.jumps} jumps and ${rover.stalls} stalls of more than a tenth against what the game's own frames counted, sampled every 100 ms`);
      add('legs', '10a recorded as a flight', rover.recorded === true, `the recorder was in a flight leg meanwhile: ${rover.recorded}`);
      add('legs', '10a no stop in the air', rover.busyStops === 0, `${rover.busyStops} frames with a stop made while the flight had the rover`);
      console.log(`  --    10a the leg                       ${num(rover.seconds, 1)} s on the tour's clock, ring to ring (the reckoning: 66 for a step of the lattice; ${whole(rover.seconds)}, and gold stands at ${markText(TOUR.medals[0])}; REPORTED: it sets TOUR.medals and TOUR.leg)`);
      const ship = await within(page.evaluate(pageLegShip, { to: 'jupiter', liner: LINER }), 420000, 'the leg by ship');
      record.legShip = ship;
      add('legs', '10b the trip', ship.boarded && ship.flown, `aboard ${ship.boarded}, arrived ${ship.flown}; ${num(ship.trip, 1)} s to the trip's end on the tour's clock (the trip's own: ${num(ship.report, 1)} s)`);
      add('legs', '10b nothing hangs in a sky', ship.shown === 0, `${ship.shown} frames with the ring drawn during the ship's trip`);
      add('legs', '10b no stop aboard', ship.stopsAboard === 0, `${ship.stopsAboard} frames with a stop made while aboard`);
      add('legs', '10b off the ship', ship.door === true && ship.clamped === true && ship.down === true, `the door open at the sill ${ship.door}, clamped on the outer platform ${ship.clamped}, down with Sink held ${ship.down}`);
      add('legs', '10b a stop on Jupiter', ship.stop === true && ship.world === 'jupiter', `a stop made: ${ship.stop} (on "${ship.world}", the lane driven: ${ship.drove})`);
      console.log(`  --    10b the leg                       ${num(ship.seconds, 1)} s on the tour's clock, ring to ring (the reckoning: about 80 by the berth; ${whole(ship.seconds)}, and bronze stands at ${markText(TOUR.medals[2])}; REPORTED)`);
      await context.close();
    }
    {
      const { context, page } = await open();
      await settle(page);
      await page.evaluate(async () => {
        const kit = window.__tour;
        await kit.toPort('mars');
        return kit.begin();
      });
      const down = await within(page.evaluate(pageResetDescent, { to: 'ceres', below: 230 }), 420000, 'a reset on the way down');
      record.resetDescent = down;
      add('legs', 'reset at 230 m: 45 s', down.began && down.reset && Math.abs(down.jump - TOUR.resetAloft) < 0.2, `reset at ${num(down.altitude, 0)} m on the descent: the clock jumped ${num(down.jump)} s (${TOUR.resetAloft})`);
      add('legs', 'reset at 230 m: asleep', down.asleep === true && down.stops === 0 && down.busy === false, `on "${down.world}": the ring asleep ${down.asleep}, ${down.stops} stops made, the flight over ${!down.busy}`);
      const arrive = await within(page.evaluate(pageResetArrive, { to: 'jupiter' }), 420000, "a reset in a ship's arrival");
      record.resetArrive = arrive;
      add('legs', 'reset in arrival: 45 s', arrive.boarded && arrive.reset && arrive.travelling === true && Math.abs(arrive.jump - TOUR.resetAloft) < 0.2, `reset in the ship's "${arrive.leg}" (a trip in the air: ${arrive.travelling}): the clock jumped ${num(arrive.jump)} s (${TOUR.resetAloft})`);
      add('legs', 'reset in arrival: asleep', arrive.asleep === true && arrive.stops === 0, `on "${arrive.world}": the ring asleep ${arrive.asleep}, ${arrive.stops} stops made`);
      await context.close();
    }
    {
      const { context, page } = await open();
      await settle(page);
      await page.evaluate(async () => {
        const kit = window.__tour;
        await kit.toPort('mars');
        return kit.begin();
      });
      const held = await within(page.evaluate(pageHeld, { to: 'ceres', seconds: 20 }), 480000, 'a destination held back');
      record.held = held;
      add('legs', 'held 20 s: the clock stands', held.flight.began && Math.abs(held.held - 20) < 1 && held.ran < 0.3, `the trip waited ${num(held.held, 1)} s for its destination alone (20 ± 1); the tour's clock ran ${num(held.ran)} s meanwhile`);
      add('legs', 'held 20 s: the strip says so', held.strip !== null && /^Clock held: /.test(held.strip.cell) && held.strip.held === true && /clock held while .+ builds/.test(held.said), held.strip ? `"${held.strip.cell}" (for "${held.named}"); said: "${held.said}"` : 'the strip never said the clock was held');
      await context.close();
    }
    {
      // From the Moon, a step of the lattice east of the black hole. Its ring's middle lies outside the funnel a flying rover is kept in and its touch disc reaches inside (check 20 reckons by how much): here a rover is flown down onto it.
      const { context, page } = await open();
      await settle(page);
      const hole = await within(page.evaluate(pageLand, { to: 'blackhole' }), 520000, "the rover's own flight to the black hole");
      record.land = hole;
      add('legs', 'the black hole: down on the ring', hole.began && hole.flight.began && hole.flight.landed && hole.flight.off <= TOUR.touch, `begun ${hole.began}, flown ${hole.flight.began}, down ${hole.flight.landed}: ${num(hole.flight.off, 1)} m from the ring's middle as its wheels came down (the touch disc: ${TOUR.touch} m)`);
      add('legs', 'the black hole: a stop, undriven', hole.stop === true && hole.world === 'blackhole' && hole.stops.includes('blackhole'), `a stop made as it landed, with nothing driven: ${hole.stop} (on "${hole.world}", the ring asleep ${hole.asleep}; toured: ${hole.stops.join(', ')})`);
      await context.close();
    }
  }

  /* -------------------------------------------------------------------- all */
  if (only.includes('all')) {
    console.log('\nall (check 11: every world, by touch())');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageAll), 900000, 'every world');
    record.all = got;
    const lazy = got.placed.filter((entry) => !entry.went);
    add('all', '11 every world reached', got.began && lazy.length === 0, lazy.length === 0 ? `${got.placed.length} worlds loaded and stood on` : `not reached: ${lazy.map((entry) => entry.id).join(', ')}`);
    const free = got.placed.filter((entry) => entry.stops !== 0 || entry.asleep !== true);
    add('all', '11 placed is not played', free.length === 0, free.length === 0 ? 'no placement made a stop, and each left its ring asleep' : `a placement counted on: ${free.map((entry) => entry.id).join(', ')}`);
    const missed = got.stops.filter((entry, i) => !entry.touched || entry.count !== i + 2);
    add('all', '11 a stop each', missed.length === 0, missed.length === 0 ? `${got.stops.length + 1} stops in all` : `no stop on: ${missed.map((entry) => entry.id).join(', ')}`);
    add('all', '11 the finish', got.finish !== null && Math.abs(got.finish.value - got.finish.clock) < 0.02 && got.finish.improved === true && got.finish.previous === null, got.finish ? `'tour:finish' ${num(got.finish.value)} s (the clock ${num(got.finish.clock)}), a first result, medal ${got.finish.medal}` : "no 'tour:finish' was heard");
    add('all', '11 stop, finish, done', got.order.join() === 'tour:stop,tour:finish,tour:phase', `the last three: ${got.order.join(', ')}`);
    add('all', '11 done', got.done.phase === 'done' && got.done.guard === false && got.finish !== null && got.done.best === got.finish.value && got.done.runs === 1, `phase "${got.done.phase}", the page asks before leaving ${got.done.guard}, best ${num(got.done.best)} s, ${got.done.runs} tour finished`);
    add('all', '11 the strip', got.done.strip !== null && got.done.strip.state === 'done' && got.finish !== null && got.done.strip.clock === clockText(got.finish.value), got.done.strip ? `"${got.done.strip.clock}" "${got.done.strip.cell}"` : 'no strip');
    add('all', '11 kept', got.stored !== null && got.stored.order === got.worlds && got.finish !== null && got.stored.time === got.finish.value, got.stored ? `zemanister.tour.v1: best of ${got.stored.order} worlds in ${num(got.stored.time)} s, ${got.stored.runs} finished` : 'nothing under zemanister.tour.v1');
    add('all', '11 its ghost kept', got.ghost !== null && got.finish !== null && got.ghost.t === got.finish.value, got.ghost ? `zemanister.tour.ghost.v1: of the time ${num(got.ghost.t)} s, ${got.ghost.legs} lane legs, ${got.ghost.flights} flight legs` : 'nothing under zemanister.tour.ghost.v1');
    add('all', '11 idle after 12 s', got.after.phase === 'idle' && got.after.visible === false && (got.after.strip === null || got.after.strip.on === false), `phase "${got.after.phase}", the ring drawn ${got.after.visible}, the strip on ${got.after.strip ? got.after.strip.on : 'none'}`);
    await context.close();
  }

  /* ----------------------------------------------------------------- splits */
  if (only.includes('splits')) {
    console.log('\nsplits (check 12: the ghost of numbers)');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageSplits, { worlds: ['mars', 'mercury'], gap: 40 }), 240000, 'the splits');
    record.splits = got;
    add('splits', '12 a best kept by hand', got.planted === true && got.began === true, `plant() ${got.planted}, begun ${got.began}`);
    for (const stop of got.deltas) {
      add('splits', `12 the gap at stop ${stop.count}`, stop.delta !== null && Math.abs(stop.delta - stop.want) < 0.02, `delta ${num(stop.delta)} s against ${num(stop.want)} s; the strip: "${stop.cell ? stop.cell.cell : 'none'}" (${stop.cell ? stop.cell.sign : ''})`);
    }
    add('splits', "12 the best run's pips", got.pips.ghost === got.pips.want && got.pips.mine === got.pips.count, `${got.pips.ghost} of the best run's pips are filled (${got.pips.want}); ${got.pips.mine} of the visitor's (${got.pips.count} stops)`);
    await context.close();
  }

  /* ------------------------------------------------------------------ ghost */
  if (only.includes('ghost')) {
    console.log('\nghost (check 13: on the lane, in the air, as a light, and not in a ship)');
    // Wide enough for the strip to show its range: 664 px of column beside the toolbar's seven buttons, and the range comes from 560.
    const { context, page } = await open({}, { view: [1440, 810, false] });
    await settle(page);
    const got = await within(page.evaluate(pageGhost, { world: 'moon', to: 'saturn', ship: 'lander' }), 420000, 'the ghost');
    record.ghost = got;
    add('ghost', '13 kept by hand', got.planted && got.leg && got.flight && got.began, `a best ${got.planted}, a lane leg ${got.leg}, a flight leg ${got.flight}; begun ${got.began}`);
    add('ghost', '13 on the lane', got.lane.built && got.lane.visible && got.lane.kind === 'lane' && got.lane.world === 'moon' && got.lane.miss < 0.1, `drawn ${got.lane.visible} as "${got.lane.kind}" on "${got.lane.world}", ${num(got.lane.miss, 3)} m from the planted pose for its clock`);
    add('ghost', '13 on the lane: its cost', got.lane.calls <= got.base + 3, `${got.lane.calls} draw calls against ${got.base} (three more at the most: the ring and its two passes)`);
    add('ghost', '13 past its leg: gone', got.gone.visible === false && got.gone.light === false, `drawn ${got.gone.visible}, its light ${got.gone.light}`);
    add('ghost', '13 in the air, from the lane', got.lit.light === true && got.lit.visible === false && got.lit.kind === 'flight' && got.lit.calls <= got.base + 2, `its light ${got.lit.light}, the rover ${got.lit.visible}; ${got.lit.calls} draw calls against ${got.base} (two more at the most)`);
    add('ghost', '13 flying beside it', got.flew && got.beside.visible === true && got.beside.miss < 0.5, `at ${num(got.beside.altitude, 0)} m: drawn ${got.beside.visible}, ${num(got.beside.miss, 2)} m from the planted curve, ${num(got.beside.range, 0)} m off; recording a "${got.beside.recording}" leg`);
    const figure = got.far.strip ? /^Ghost (\d+) m$|^Ghost (\d\.\d) km$/.exec(got.far.strip) : null;
    const shown = figure ? (figure[1] ? Number(figure[1]) : Number(figure[2]) * 1000) : NaN;
    add('ghost', '13 far off: its light', got.far.light === true && Math.abs(got.far.range - got.far.reckoned) < 10, `in "${got.far.leg}": its light ${got.far.light}, range ${num(got.far.range, 0)} m (reckoned here: ${num(got.far.reckoned, 0)})`);
    add('ghost', "13 far off: the strip's figure", Number.isFinite(shown) && Math.abs(shown - got.far.range) < (shown >= 1000 ? 120 : 40), `"${got.far.strip}"`);
    add('ghost', "13 not in a ship's trip", got.boarded && got.trip && got.aboard.visible === false && got.aboard.light === false && got.aboard.dial === false, got.aboard ? `in "${got.aboard.phase}": the ghost ${got.aboard.visible}, its light ${got.aboard.light}, the ring ${got.aboard.dial}` : `the rover could not be put aboard (${got.boarded})`);
    await context.close();
  }

  /* ----------------------------------------------------------------- finale */
  if (only.includes('finale')) {
    console.log('\nfinale (check 14)');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageFinale), 240000, 'the finale');
    record.finale = got;
    add('finale', '14 a tour at the station', got.armed && got.went && got.touched && got.built, `armed ${got.armed}, at the black hole ${got.went}, started by touch() ${got.touched}, the finale built ${got.built}`);
    if (got.built) {
      add('finale', '14 the finale waits', got.waited.playing === false && got.waited.phase === 'running', `seven seconds on the station with every stamp held: playing ${got.waited.playing}, the tour "${got.waited.phase}"`);
      add('finale', '14 its pad says why', got.pad === null ? null : got.pad.playing === false && got.pad.said.includes('The finale waits for the Grand Tour to end.'), got.pad === null ? 'no pad of the finale was found: not judged' : `playing ${got.pad.playing}; said: ${got.pad.said.map((text) => `"${text}"`).join(' ') || 'nothing'}`);
      add('finale', '14 after the tour: it plays', got.ended && got.played, `ended ${got.ended}; playing within 6 s: ${got.played}`);
    }
    await context.close();
  }

  /* ---------------------------------------------------------------- records */
  if (only.includes('records')) {
    console.log('\nrecords (check 15)');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageRecords), 60000, 'the records');
    record.records = got;
    add('records', "15 the tour's card", got.planted && got.opened && got.card.shown && typeof got.card.best === 'string' && got.card.best.length > 0, `opened ${got.opened}; best "${got.card.best}"; marks "${got.card.marks}"`);
    add('records', '15 there is something to clear', got.clear === true, `"Clear records" enabled: ${got.clear}`);
    add('records', '15 cleared', got.cleared.best === null && got.cleared.none === 'No result yet' && got.cleared.disabled === true && got.cleared.told === true && got.cleared.stored === null, `best ${got.cleared.best}, the card "${got.cleared.none}", the button disabled ${got.cleared.disabled}, told as it was ${got.cleared.told}, the ghost's key ${got.cleared.stored === null ? 'gone' : 'still there'}`);
    await context.close();
  }

  /* -------------------------------------------------------------------- ask */
  if (only.includes('ask')) {
    console.log('\nask (added by the build plan: "End the tour?", Escape, "End it")');
    const { context, page } = await open();
    await settle(page);
    const asked = await within(page.evaluate(pageAsk), 60000, 'the question');
    // The key itself, as a visitor presses it: the interface's own listener has to take it.
    await page.keyboard.press('Escape');
    const kept = await within(page.evaluate(pageAskKept), 30000, 'the question put away');
    const ended = await within(page.evaluate(pageAskEnd), 30000, 'the tour ended in the passport');
    record.ask = { asked, kept, ended };
    add('ask', "the panel's button asks first", asked.began && asked.opened && asked.button === 'End the tour' && asked.asked === true, `begun ${asked.began}, the passport open ${asked.opened}; the button "${asked.button}", pressed: the question up ${asked.asked}`);
    add('ask', 'Escape keeps going', kept.asked === false && kept.button === true && kept.open === true && kept.paused === true && kept.phase === 'running', `the question up ${kept.asked}, the button back ${kept.button}, the passport open ${kept.open}, the game paused ${kept.paused}, phase "${kept.phase}"`);
    add('ask', '"End it" ends the tour', ended.offered && ended.phase === 'idle' && ended.reason === 'Ended in the passport', `"End it" offered ${ended.offered}; phase "${ended.phase}", reason "${ended.reason}"`);
    await context.close();
  }

  /* ----------------------------------------------------------------- limits */
  if (only.includes('limits')) {
    console.log('\nlimits (check 16)');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageLimits, { armedFor: TOUR.armedFor }), 60000, 'the limits');
    record.limits = got;
    add('limits', '16 armed and unused', got.unused === true && got.reason === 'The ring went unused', `idle within a second of ${TOUR.armedFor} s: ${got.unused}; reason "${got.reason}"`);
    add('limits', '16 no limit on the clock', got.began && got.long.phase === 'running' && typeof got.long.strip === 'string' && /^61:0[01]\.\d$/.test(got.long.strip), `2 s past ${num(3659, 0)} s: phase "${got.long.phase}", the strip reads "${got.long.strip}"`);
    await context.close();
  }

  /* ----------------------------------------------------------------- reload */
  if (only.includes('reload')) {
    console.log('\nreload (check 17)');
    for (const stops of [1, 2]) {
      const { context, page } = await open();
      await settle(page);
      // A browser asks before a page is left only once somebody has touched it: one key that the game binds to nothing.
      await page.keyboard.press('F8');
      const before = await within(page.evaluate(pageBeforeReload, { stops, second: 'mars' }), 120000, 'a tour before a reload');
      const asked = dialogs.length;
      await page.reload({ waitUntil: 'load', timeout });
      await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
      await settle(page);
      const after = await page.evaluate(pageAfterReload);
      const raised = dialogs.slice(asked);
      record[`reload${stops}`] = { before, after, raised };
      add('reload', `17 ${stops} stop${stops === 1 ? '' : 's'}: the guard`, before.began && before.count === stops && before.guard === (stops > 1), `${before.count} stops made; the page asks before it is left: ${before.guard}`);
      add('reload', `17 ${stops} stop${stops === 1 ? '' : 's'}: the question`, stops > 1 ? raised.length === 1 && raised[0].type === 'beforeunload' : raised.length === 0, raised.length === 0 ? 'no dialog' : raised.map((dialog) => dialog.type).join(', '));
      add('reload', `17 ${stops} stop${stops === 1 ? '' : 's'}: ended`, after.phase === 'idle' && after.guard === false && after.best === null, `after the reload: phase "${after.phase}", guard ${after.guard}, best ${after.best}`);
      await context.close();
    }
  }

  /* ------------------------------------------------------------------- calm */
  if (only.includes('calm')) {
    console.log('\ncalm (checks 18 and 30: reduced motion)');
    const { context, page } = await open({ motion: 'reduced' });
    await settle(page);
    const got = await within(page.evaluate(pageCalm, { world: 'moon', second: 'mars' }), 900000, 'reduced motion');
    record.calm = got;
    const longer = TOUR.medals.map((mark) => Math.round(mark * TOUR.calm));
    add('calm', '30 the longer marks', got.marks.join() === longer.join(), `${got.marks.join(', ')} (${longer.join(', ')})`);
    add('calm', '30 the panel prints them', got.opened && got.panel === `Gold ${markText(longer[0])} · Silver ${markText(longer[1])} · Bronze ${markText(longer[2])} (reduced motion)`, `"${got.panel}"`);
    add('calm', '18 nothing breathes', got.armed.changes === 0 && got.armed.asleep === false && got.armed.column === TOUR.column, `${got.armed.changes} writes of the ring's colours in 2 s; awake ${!got.armed.asleep}, the column ${num(got.armed.column, 1)} m`);
    add('calm', '18 nothing animates', got.armed.animations === 0 && got.finish.strip === 0, `${got.armed.animations} running animations on the strip armed, ${got.finish.strip} at the finish`);
    add('calm', '18 nothing rises', got.finish.phase === 'done' && got.finish.rose === 0, `at the finish (phase "${got.finish.phase}") the tallest light stood ${num(got.finish.rose)} m`);
    await context.close();
  }

  /* ------------------------------------------------------------------ tiers */
  if (only.includes('tiers')) {
    console.log('\ntiers (check 19: what it costs on low, medium and high)');
    for (const quality of ['low', 'medium', 'high']) {
      for (const [world, to] of [
        ['moon', 'mars'],
        ['earth', 'moon'],
      ]) {
        const { context, page } = await open({}, { quality });
        await settle(page);
        const got = await within(page.evaluate(pageTier, { world, to }), 240000, `${world} on ${quality}`);
        record[`tier-${quality}-${world}`] = got;
        const label = `19 ${quality}, ${world}`;
        const budget = budgetOf(world, quality);
        const g = got.ground;
        const a = got.air;
        const missing = [got.found.dial ? '' : "'tour-dial'", got.found.ghost ? '' : "'tour-ghost'", got.found.lamp ? '' : "'tour-ghost-light'"].filter(Boolean);
        const unfound = missing.length > 0 ? ` (not found in the scene by name: ${missing.join(', ')})` : '';
        const cheered = g.cheered > 0 || got.before.cheered > 0 ? `; the companion had a heart or a spark over its head in ${g.cheered} of those ${g.frames} frames and in ${got.before.cheered} of the ${got.before.frames} before` : '';
        // What the tour adds, counted as it is drawn: the ring once, the ghost's two passes, and nothing else of its own.
        add('tiers', `${label}: on the ground`, missing.length === 0 && g.frames === 20 && g.ring && g.ghost && g.dial === 1 && g.passes === 2 && g.own <= 3, `the tour's own things drew ${g.own} calls in a frame at the most (three allowed): the ring ${g.dial} (${g.instances} instances, shown ${g.ring}), the ghost's passes ${g.passes} (shown ${g.ghost}), its light ${g.lamp}, into a shadow map ${g.shadow}${unfound}. The frame: ${g.calls} with them, ${g.rest} of it not theirs; ${got.base} before the tour was armed${cheered}`);
        // The view against its budget, on a line of its own. A view that the ring and the ghost take over its budget fails here. One that was over before the tour was armed is the world's own
        // (scripts/perf.mjs holds every world to its budget, and with `?rocket=3` in its URL the ship on its pad included): it is REPORTED here in the same words and not failed, and what the tour adds to it is judged on the line above.
        const worlds = got.base > budget;
        add('tiers', `${label}: the ground view's budget`, g.frames !== 20 ? false : g.calls <= budget ? true : worlds ? null : false, `${g.calls} draw calls of ${budget} with the ring and the ghost drawn${worlds ? `; ${got.base} before the tour was armed: the view is over its budget with nothing of the tour's in it (the world's own, the ship on its pad included)` : ''}`);
        add('tiers', `${label}: from the air`, got.flew && missing.length === 0 && a.frames === 8 && a.ring && a.dial === 1 && a.own <= 4 && a.calls <= budget, `at ${num(a.altitude, 0)} m: the tour's own things drew ${a.own} calls in a frame at the most (four allowed): the ring ${a.dial} (shown ${a.ring}), the ghost's passes ${a.passes} (shown ${a.ghost}), its light ${a.lamp} (shown ${a.light}), into a shadow map ${a.shadow}. The frame: ${a.calls} of ${budget}, ${a.rest} of it not theirs; ${a.without} with the tour ended`);
        await context.close();
      }
    }
  }

  /* ------------------------------------------------------------------ rings */
  if (only.includes('rings')) {
    console.log('\nrings (check 20: every ring; the pictures are for a person)');
    const { context, page } = await open();
    const ready = await settle(page);
    for (const id of ready.worlds) {
      const got = await within(page.evaluate(pageRing, { id, numbers: { ahead: TOUR.ahead, aheadAt: TOUR.aheadAt, radius: TOUR.radius, touch: TOUR.touch, lightHalf: LIGHT_HALF }, space: { plate: SPACE.plate, plateRadius: SPACE.plateRadius, wide: SPACE.wide } }), timeout + 60000, `the ring on ${id}`);
      record[`ring-${id}`] = got;
      if (!got.went) {
        add('rings', `20 ${id}`, false, 'the world could not be reached');
        continue;
      }
      const file = await shot(page, `ring-${id}`);
      add('rings', `20 ${id}: where it lies`, got.armed && got.miss < 0.01 && got.ground !== 'void', `${num(leadOf(id), 1)} m up the lane from the spawn, on "${got.ground}" (${num(got.miss, 3)} m from where the data puts it)`);
      add('rings', `20 ${id}: clear of the plate`, got.toPlate > 0, `its nearest light ends ${num(got.toPlate)} m short of the launch plate`);
      add('rings', `20 ${id}: inside the funnel`, got.inFunnel >= 2, `its touch disc reaches ${num(got.inFunnel, 1)} m inside the funnel a flying rover is kept in (2 at the least)`);
      add('rings', `20 ${id}: awake, its column up`, got.awake && got.column === TOUR.column && got.visible, `awake ${got.awake}, the column ${num(got.column, 1)} m, drawn ${got.visible}; ${got.calls} draw calls${file ? `; ${file}` : ''}`);
      if (id === 'earth') {
        const air = await page.evaluate(pageRingAir, { id, up: 120, angle: 38 });
        const high = await shot(page, 'ring-earth-air');
        add('rings', '20 earth: from 120 m up', air.visible && Math.abs(air.x) < 1 && Math.abs(air.y) < 1, `the column's top is at (${num(air.x)}, ${num(air.y)}) of the picture, the ring drawn ${air.visible}${high ? `; ${high}` : ''}`);
      }
      await page.evaluate(pageRingDone);
    }
    if (!out) console.log('  --    20 the pictures                   none taken: give --out');
    await context.close();
  }

  /* ---------------------------------------------------------------- layouts */
  if (only.includes('layouts')) {
    console.log('\nlayouts (check 21)');
    for (const view of LAYOUTS) {
      const { context, page } = await open({}, { view });
      await settle(page);
      const got = await within(page.evaluate(pageLayout), 60000, `the strip at ${view[0]}x${view[1]}`);
      const name = `${view[0]}x${view[1]}${view[2] ? ' touch' : ''}`;
      record[`layout-${view[0]}x${view[1]}`] = got;
      const file = await shot(page, `layout-${view[0]}x${view[1]}`);
      add('layouts', `21 ${name}: on show`, got.began && got.strip !== null && got.strip.on && got.readout && got.inside === true, got.strip ? `the strip ${Math.round(got.strip.box.w)} x ${Math.round(got.strip.box.h)} px at (${Math.round(got.strip.box.x)}, ${Math.round(got.strip.box.y)}), a readout under it ${got.readout}, inside the window ${got.inside}${file ? `; ${file}` : ''}` : 'no strip');
      add('layouts', `21 ${name}: overlaps nothing`, got.hits.length === 0, got.hits.length === 0 ? 'clear of the identity chip, the toolbar, the telemetry, the minimap, the touch controls and the readout' : `over ${got.hits.join('; ')}`);
      await page.evaluate(pageLayoutDone);
      await context.close();
    }
  }

  /* ------------------------------------------------------------------ sight */
  if (only.includes('sight')) {
    console.log('\nsight (check 23)');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageSight, { world: 'moon', to: 'mars', far: 200, air: 175 }), 180000, 'the sights');
    record.sight = got;
    add('sight', '23 beside it', got.near.visible === true, `${num(got.near.off, 0)} m off on the ground: drawn ${got.near.visible}`);
    add('sight', '23 200 m off on the ground', got.far === null ? null : got.far.visible === false && got.far.off > TOUR.sight, got.far === null ? 'no ground 200 m along the lane to stand on: not judged' : `${num(got.far.off, 0)} m off: drawn ${got.far.visible}`);
    const judged = got.flew && got.air.way === 'rover' && got.air.shown === 'moon' && got.air.off < TOUR.sightAir && got.air.off > TOUR.sight;
    add('sight', '23 from the air', judged ? got.air.visible === true : null, `flying at ${num(got.air.altitude, 0)} m, ${num(got.air.off, 0)} m from it on the level, "${got.air.shown}" on show: drawn ${got.air.visible}${judged ? '' : ` (not judged: the rover was not between ${TOUR.sight} and ${TOUR.sightAir} m from it with its world on show)`}`);
    await context.close();
  }

  /* ------------------------------------------------------------------ route */
  if (only.includes('route')) {
    console.log('\nroute (check 24)');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageRoute, { home: 'moon' }), 60000, 'the suggestion');
    record.route = got;
    const own = got.starts.filter((entry) => entry.first !== entry.start);
    add('route', '24 first: the ring under the rover', own.length === 0, own.length === 0 ? `from each of ${got.starts.length} starts with nothing done, the start itself` : `not from ${own.map((entry) => entry.start).join(', ')}`);
    const far = got.starts.filter((entry) => !(entry.reach <= entry.nearest + 0.5) && entry.via === 'flight');
    add('route', '24 after the start: the nearest', far.length === 0 ? true : null, far.length === 0 ? 'the world suggested after the start is as near as the nearest untoured one, from every start' : `further than the nearest (the shortest way through everything may ask for it: REPORTED): ${far.map((entry) => `${entry.start} to ${entry.next} (${Math.round(entry.reach)} m; the nearest is ${Math.round(entry.nearest)})`).join('; ')}`);
    const whole = got.starts.filter((entry) => entry.stops !== got.ids.length);
    add('route', '24 the whole way', whole.length === 0, whole.length === 0 ? `every world once from every start (${got.ids.length})` : `not whole from ${whole.map((entry) => entry.start).join(', ')}`);
    const long = got.starts.filter((entry) => entry.metres > WAY.metres || entry.longest > WAY.leg);
    add('route', '24 flown metres, no passage', long.length === 0 ? true : null, `${num(Math.min(...got.starts.map((entry) => entry.metres)) / 1000, 2)} to ${num(Math.max(...got.starts.map((entry) => entry.metres)) / 1000, 2)} km, the longest leg ${Math.round(Math.max(...got.starts.map((entry) => entry.longest)))} m; ${num(Math.min(...got.starts.map((entry) => entry.seconds)), 0)} to ${num(Math.max(...got.starts.map((entry) => entry.seconds)), 0)} s reckoned${long.length ? ` (over the plan's ${WAY.metres / 1000} km or ${WAY.leg} m from ${long.map((entry) => entry.start).join(', ')}: REPORTED)` : ''}`);
    add('route', '24 through the wormhole once', got.home.both.passages === 1 && got.home.both.seconds < got.home.none.seconds, `from the Moon with both mouths open: ${got.home.both.passages} passage, ${num(got.home.both.seconds, 0)} s reckoned against ${num(got.home.none.seconds, 0)} s with none: ${got.home.both.order.join(', ')}`);
    add('route', '24 a best run in display order', got.display.suggested === got.display.shortest && got.display.suggested !== got.display.theirs, `after the first stop the suggestion is "${got.display.suggested}" (the shortest way's is "${got.display.shortest}"; the best run's next, "${got.display.theirs}", is over the slack slower)`);
    add('route', '24 a best run in the suggested order', got.followed.suggested === got.followed.theirs, `after the first stop the suggestion is "${got.followed.suggested}", the best run's own next ("${got.followed.theirs}")`);
    await context.close();
  }

  /* ----------------------------------------------------------------- picker */
  if (only.includes('picker')) {
    console.log('\npicker (check 25)');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pagePicker, { worlds: ['mars', 'ceres'] }), 240000, 'the picker');
    record.picker = got;
    add('picker', '25 with no tour', got.without.open && got.without.label === 'Fly to' && got.without.kicker === 'Flying the rover', `label "${got.without.label}", kicker "${got.without.kicker}"`);
    const toured = got.state.stops.filter((id) => id !== got.state.here).sort();
    add('picker', '25 it opens on the suggestion', got.began && got.within.open && got.within.selected === got.state.fly, `opened on "${got.within.selected}"; the tour would fly to "${got.state.fly}"`);
    add('picker', '25 toured and still to tour', got.within.visited.slice().sort().join() === toured.join() && got.within.here.join() === got.state.here && got.within.fresh.every((id) => !got.state.stops.includes(id)), `"visited": ${got.within.visited.join(', ') || 'none'} (toured: ${toured.join(', ')}); "here": ${got.within.here.join(', ')}; "new": ${got.within.fresh.length}`);
    add('picker', '25 its words', got.within.kicker === `Flying the rover · Grand Tour, ${got.state.left} left` && got.within.label === `Fly to · Grand Tour, ${got.state.left} left` && /In a Grand Tour, Visited marks/.test(got.within.note ?? ''), `kicker "${got.within.kicker}", label "${got.within.label}"`);
    await context.close();
  }

  /* ------------------------------------------------------------------ phone */
  if (only.includes('phone')) {
    console.log('\nphone (check 26: 390 x 844, touch)');
    const { context, page } = await open({}, { view: [390, 844, true] });
    await settle(page);
    const got = await within(page.evaluate(pagePhone, { second: 'mars' }), 120000, 'the strip on a phone');
    record.phone = got;
    add('phone', '26 the gap, while it is news', got.began && got.gap.strip !== null && got.gap.strip.kind === 'gap' && got.gap.strip.cell === '+0:07.2' && got.gap.strip.sign === 'behind', got.gap.strip ? `"${got.gap.strip.cell}" (${got.gap.strip.sign})` : 'no strip');
    add('phone', '26 said at the stop', got.gap.next !== null && new RegExp(`Next: .+\\.$`).test(got.gap.said) && /behind your best/.test(got.gap.said), `"${got.gap.said}"`);
    add('phone', '26 then what to go for', got.next.strip !== null && got.next.strip.kind === 'next' && got.next.short !== null && got.next.strip.cell === (got.next.via === 'wormhole' ? `Next: ${got.next.short} · wormhole` : `Next: ${got.next.short}`), got.next.strip ? `9 s after the stop: "${got.next.strip.cell}"` : 'no strip');
    await context.close();
  }

  /* ------------------------------------------------------------------- line */
  if (only.includes('line')) {
    console.log('\nline (check 27: the line that the tour is open)');
    {
      const { context, page } = await open();
      await settle(page);
      const got = await within(page.evaluate(pageLine, { how: 'all', watch: 26000 }), 60000, 'the line');
      record.lineAll = got;
      add('line', '27a twenty free seconds on', got.at !== null && got.at >= 19 && got.at <= 23 && got.text !== null && got.text.startsWith('Every stamp held'), got.at === null ? `never said in 26 s; heard: ${got.said.join(' | ') || 'nothing'}` : `said ${num(got.at, 1)} s after the last stamp: "${got.text}"`);
      add('line', '27a kept', got.told === true && got.stored === true, `told ${got.told}; under zemanister.tour.v1: ${got.stored}`);
      await page.reload({ waitUntil: 'load', timeout });
      await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
      await settle(page);
      const again = await within(page.evaluate(pageLineAgain, { watch: 30000 }), 60000, 'the line after a reload');
      add('line', '27a never again', again.said.length === 0 && again.told === true, `30 s after a reload: ${again.said.length} lines about the tour`);
      await context.close();
    }
    {
      const { context, page } = await open();
      await settle(page);
      const got = await within(page.evaluate(pageLine, { how: 'last', watch: 70000 }), 240000, "the line after the finale's show");
      record.lineLast = got;
      const stamp = got.said.find((text) => /^Passport stamp: /.test(text) && /Black hole/i.test(text));
      add('line', "27b the stamp's own line", stamp !== undefined, stamp ? `"${stamp}"` : `heard: ${got.said.join(' | ') || 'nothing'}`);
      add('line', "27b after the finale's show", got.showed && got.afterShow !== null && got.afterShow >= 14 && got.afterShow <= 24, got.afterShow === null ? `the finale played ${got.showed}; the line was ${got.text === null ? 'never said' : 'said before it'}` : `${num(got.afterShow, 1)} s after the show began (it is 14.2 s long, and its closing line follows)`);
      await context.close();
    }
    {
      const { context, page } = await open();
      await settle(page);
      const got = await within(page.evaluate(pageLine, { how: 'armed', watch: 26000 }), 60000, 'the line after an arming');
      record.lineArmed = got;
      add('line', '27c armed before: never', got.at === null && got.told === true, got.at === null ? 'not said in 26 s (told was written at the arming)' : `said after ${num(got.at, 1)} s: "${got.text}"`);
      await context.close();
    }
  }

  /* ------------------------------------------------------------------- slow */
  if (only.includes('slow')) {
    console.log('\nslow (check 28: the CPU slowed six times)');
    const { context, page } = await open();
    await settle(page);
    // The destination is built whole first, at full speed: the trip's cruise waits for every place of it, and slowed six times that wait could outlast the trip's patience and turn the ship back.
    const built = await within(
      page.evaluate(async (to) => {
        const Z = window.__zemanister;
        await window.__tour.toPort('mars');
        const loaded = await Z.load(to);
        for (const site of Z.ctx.worlds.sites(to)) await site.ensure();
        return loaded;
      }, 'ceres'),
      timeout + 180000,
      'building the destination',
    );
    const client = await context.newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    const got = await within(page.evaluate(pageSlow, { to: 'ceres' }), 600000, 'a leg by ship on a slow machine');
    await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    record.slow = got;
    add('slow', "28 the trip's own time", built && got.began && got.boarded && got.ended && got.arrived && Math.abs(got.clock + got.held - got.report) < 0.5, `the tour's clock ran ${num(got.clock, 1)} s from the trip's start to its touchdown, and stood ${num(got.held, 1)} s while the cruise waited for the destination alone; the trip's own: ${num(got.report, 1)} s (the destination built beforehand: ${built})`);
    await context.close();
  }

  /* ------------------------------------------------------------------ again */
  if (only.includes('again')) {
    console.log('\nagain (check 29)');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageFinish, { world: 'moon', off: 1, again: true }), 900000, 'a tour armed again');
    record.again = got;
    add('again', '29 a finished tour', got.began && got.touched && got.phase === 'done', `phase "${got.phase}"`);
    add('again', '29 armed in the same frame', got.again.phase === 'armed' && got.again.count === 0 && got.again.asleep === true, `phase "${got.again.phase}" as the order returned, ${got.again.count} stops, the ring under the rover (${num(got.again.off, 1)} m) asleep ${got.again.asleep}`);
    add('again', '29 the strip', got.again.strip !== null && got.again.strip.state === 'armed' && got.again.cell === ROLL_OFF, got.again.strip ? `state "${got.again.strip.state}": "${got.again.cell}"` : 'no strip');
    await context.close();
  }

  /* ----------------------------------------------------------------- finish */
  if (only.includes('finish')) {
    console.log('\nfinish (check 31)');
    for (const off of [6, 0.5]) {
      const { context, page } = await open();
      await settle(page);
      const got = await within(page.evaluate(pageFinish, { world: 'moon', off, again: false }), 900000, 'the finish');
      record[`finish${off}`] = got;
      const label = off > 3 ? '31 from 6 m down the lane' : '31 on the ring';
      const low = got.rose.filter((height, i) => !got.nearRover[i] && Math.abs(height - TOUR.rise) > 0.1).length;
      const near = got.rose.filter((height, i) => got.nearRover[i] && height > 0).length;
      if (off > 3) add('finish', `${label}: every light rises`, got.touched && got.phase === 'done' && low === 0, `${got.rose.length - low} of ${got.rose.length} lights reached ${TOUR.rise} m (the least ${num(Math.min(...got.rose))}, the most ${num(Math.max(...got.rose))})`);
      else add('finish', `${label}: none into the rover`, got.touched && near === 0 && low === 0, `${got.nearRover.filter(Boolean).length} lights within 3 m of the rover: ${near} of them rose; of the others ${low} fell short of ${TOUR.rise} m`);
      add('finish', `${label}: flat again`, got.flat === true, `all flat 3.6 s on: ${got.flat}`);
      add('finish', `${label}: no draw call more`, got.calls <= got.base + 1, `${got.calls} draw calls at the most through the finish against ${got.base} before it (the ring is one)`);
      await context.close();
    }
  }
} catch (error) {
  console.error(`\n[tour] the script failed: ${error && error.stack ? error.stack : error}`);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0) {
  console.log('[tour] nothing was checked');
  exitCode = 2;
}
if (out) {
  const file = join(out, 'tour.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, numbers: { tour: TOUR, space: SPACE, budget: BUDGET, moon: MOON_BUDGET }, checks, record, dialogs, messages }));
  console.log(`[tour] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[tour] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
