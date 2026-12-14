#!/usr/bin/env node
/**
 * The meteor showers of the Moon and of Mercury: the ground that is dug, what a landing does
 * to the rover and to what lies loose, where the rocks come down, when a shower may begin and
 * what makes it give way, what it costs, and what is kept between visits. What is built and
 * why is written down in src/world/meteors/index.ts; the law of a landing and every number of
 * the aim are src/world/meteors/plan.ts; the ground's part is src/world/terrain.ts (`dig`) and
 * src/world/terrain/fresh.ts (the store). This drives
 * `window.__zemanister.systems['<world>:meteors'].debug` (`d`) and FAILS when an expectation
 * is not met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/meteors.mjs --url "http://localhost:5191/" --base /abs/base.json --out /abs/meteors
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q,
 *                       rocket, mark and the parameters a group needs are set by this script.
 *   --only <a,b>        Groups to run. Default: all of them, in this order:
 *                       tiles, boot, dig, seam, throw, calm, aim, direct, refuse, yield, cost,
 *                       busiest, kept, forget, stale, mercury, dawn, drive, plants, unload,
 *                       sound, roads, stones, ramp.
 *   --quality <tier>    high | medium | low. Default high. The busiest view is held to that
 *                       tier's budget: run `--only busiest` once per tier.
 *   --base <file>       The measurements taken before the tile cutter was moved (step 0 of the
 *                       build plan): a JSON whose `<tier>.<world>Tiles.list` holds, per tile,
 *                       { v, i, sp, si }. Without it the group `tiles` prints the digests and
 *                       judges nothing.
 *   --showers <n>       Showers per way of driving and per world in the group `aim`. Default 8
 *                       (the plan asks for 20: about half an hour more).
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --out <dir>         Where to write meteors.json (every check and what each group
 *                       recorded). Default: not written.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * HOW IT DRIVES. Most groups pause the game and step it by hand (`__zemanister.step`), one
 * to six fixed steps to a drawn frame: a motion is then read on every step, a shower of half
 * a minute is over in a few seconds of the wall clock, and the background search for ground
 * still has a frame every tenth of a second of the game's time. `boot`, `busiest`, `cost` and
 * `sound` read the RUNNING game: draw calls, the background's own steps and a one-shot are
 * what a visitor's frames have.
 *
 * THE GROUPS (the numbers are those of the build plan's checks of the meteors, 1 to 25):
 *   tiles    1   with `?meteors=0` and a fresh profile: every tile of the Moon, Mars and
 *                Mercury, its vertices, its indices and two sums over its buffers, against
 *                `--base`. The cutter moved; nothing may have changed.
 *   boot     2   the Moon's pack is built before the rover: the shower is there, idle, its
 *                first wait 120 to 160 s, nothing drawn, and it costs no draw call.
 *   dig      3   one big rock 20 to 34 m from a standing rover: the lookup, a ray and the
 *                drawn tile agree on the bowl; the wheels never lose the ground; what slept
 *                outside the bowl sleeps on, unmoved.
 *   seam     -   (the proposal's risk 2) a crater dug on the corner of four tiles: along
 *                every border the two tiles draw the same vertices.
 *   throw    4   the rover 12, 14, 16, 20 and 30 m from a big landing, standing; and under
 *                way at 20 m. Held against `d.kick`. On the Moon and on Mercury.
 *   calm     5   reduced motion at 12 m: half of it, and three seconds of warning.
 *   aim      6   showers begun by hand, the rover standing, at full throttle and on boost:
 *                where each rock is marked and lands, against the rules of the aim.
 *   direct   7   driven into a lit ring.
 *   refuse   8   `d.start()` refused: just placed, in a place, at a card, in a run, switched off.
 *   yield    9   a shower settled by a placement; and one that gives way to a card. And the
 *                plan's addition: a card that RIDES with the rover (`yields`) ends nothing.
 *   cost     10  a whole shower: draw calls, triangles, the background's longest step, the batch.
 *   busiest  11  the view from the spawn of every place of the Moon, four ways, at rest and
 *                then with a rock's dust up.
 *   kept     12  three craters, the page loaded again with the same profile.
 *   forget   13  `d.forget()`; the records cleared; a clear between two digs; a world never loaded.
 *   stale    14  a stored crater that lies on a road, and one kept under another seed.
 *   mercury  17  Mercury: every site in the ring solid things keep to, off every ray; six
 *                craters a visit and the seventh big rock beyond the horizon.
 *   dawn     18  Mercury's run begun during a shower.
 *   drive    19  twelve craters, each driven through its middle on boost.
 *   plants   20  the plants' cells are the cells they were after a dig.
 *   unload   21  Mercury taken down after a shower: nothing left behind.
 *   sound    22  the last one-shot after a landing.
 *   roads    23  `?meteors=now`: every road of the Moon, and on Mercury the Rim Run and its
 *                rays, driven end to end: a shower begins on every one.
 *   stones   24  the meteorite and what it throws; and the rover driven into the bowl, at it.
 *   ramp     25  the rover aboard the lander: the wait stands.
 *
 * OPEN GROUND. Most groups need a spot where a crater may land and a place for the rover beside
 * it. `ground` (in the page) finds them: the rover is put at 48 places spread over the world in
 * turn, `d.find` is asked for a site within 40 m (every rule that does not move with the
 * rover: src/world/meteors/sites.ts), and a place to stand is looked for 22 to 34 m from that
 * site, on a line along which nothing solid stands and the ground is near level (asked of the
 * physics and the terrain: where these checks stand a rover, have it thrown and drive it).
 * Where there is none the check FAILS and says how many places were tried and which rules
 * said no. (The first run asked for a site within 14 m and, for the rover, a SECOND crater's
 * site 26 m south of it: on worlds where a bowl can lie on a few hundredths of the ground,
 * that found nothing, and nothing that needs a shower was judged.)
 * The group `drive` needs twelve such spots on ONE page, and searches thoroughly: 72 places
 * instead of 48; where the site nearest a place has no line for the rover, the sites nearest
 * four points 26 m round the place are tried as well; and since that group only drives the rover from where it stands
 * through the bowl and 20 m on, a line to 6 m past the rover will do, with the rover as near
 * as 15 m (the rule that is never forced asks 12). The second run found ten spots the first
 * way and then none: sites there still were (within 40 m of 7 of the 48 places), but no 33 m
 * of clear line beside the one nearest each. How many of the twelve were driven from a stand
 * nearer than 21 m is printed.
 *
 * WHAT IS DIFFERENT FROM THE PLAN'S CHECKS.
 *   1   The digests are those of the plan's step 0, which were taken by another script: the
 *       same two sums are worked out here (positions in millimetres, weighted by their place;
 *       indices likewise). `terrainStats().ms` was not in that measurement: the Moon's build
 *       time is printed and not judged.
 *   3   "Every body that was asleep before it and stood outside the bowl is where it was" is
 *       judged of the bodies that slept more than 12 m from the landing: the blast throws
 *       what lies loose within 12 m, before the dig and awake by design (the proposal's 2.4
 *       says so; its check 3 forgot it).
 *       "The centre lower by `last.depth`" is judged at the GRID: a bowl of three metres or
 *       less is sampled every 1.72 m, and the lookup at its very centre lies between
 *       vertices, some of them up its side. Judged: of the grid's vertices within half a
 *       radius of the middle, the one that went down most went down by 0.55 to 1.02 of the
 *       depth, and round the lip the ground came up by 0.05 to 0.5 m. The agreement of
 *       lookup, ray and tile is judged to 0.03 m as written: the drawn vertex against the
 *       lookup AT that vertex, and four rays 0.47 m round it (one in each cell that meets
 *       there) each against the lookup where it falls. NOT a ray through the vertex itself:
 *       that is the corner of six triangles, and the engine's ray finds nothing there more
 *       often than not, on any ground, dug or not (Rapier 0.21.0, measured outside the game:
 *       5,644 of 10,000 vertices of a grid the Moon's size, 6,156 of Mercury's; a hand's
 *       breadth beside them, none of 40,000). The second run failed Mercury on exactly that
 *       ray. What it finds at the vertex is printed. The rays are cast at what does not
 *       move: the meteorite lies in the bowl.
 *       `digMs`: up to 6 ms passes, over the game's own 8 (two such digs switch digging off
 *       for the visit) fails, between the two it is flagged for a person.
 *   4   A rover is not at exactly 12 m: 12.05, so that the rule that is never forced lets
 *       the rock down. The page runs with `?craters=0`, so the ground stays as it was for all
 *       five landings; the push does not depend on the dig.
 *       Under way at 20 m, what is judged is what the blow GAVE the rover: its speed away
 *       from the landing when the blow ends less what it had just before the ring reached it
 *       (a rover under way is never dead on its line: the second run read -0.81 m/s on
 *       Mercury, half of it drift and no blow). It must be FELT, by over 0.2 m/s either
 *       way, and by no more than the law gives in 0.3 s. The plan reckoned 0.8 to 1.8 m/s
 *       away; the tyres of both worlds hold more than twice what this blow pushes, so the
 *       line is bent by a turn of the nose of about a degree instead (third run).
 *   4, 5  The shake is read off the camera: the chase view looks at the rover with the
 *       world's up, so its right-hand axis is level unless the shake turns it. At 12 m it
 *       must stand off the level; with reduced motion, never.
 *   6   The rover "at full throttle" is steered a little (steer 0.12) so that it goes round
 *       inside the world instead of over its edge: it holds a LINE that bends, which is what
 *       the aim follows. A fresh page for every four showers (a visit digs twelve).
 *       "Felt" (a big rock within 16 m at its landing, of the showers that had one aimed
 *       within 16 m) had nothing to be judged by on the second run: the rover's stand is 22
 *       to 34 m from the one site that is known, so no rock could be aimed within 16 m of
 *       it. For a rover that stands, each page now begins two showers more on fresh open
 *       ground with the rover 14.5 m from the site, on its clear line: where the first big
 *       rock of a shower is aimed. Those are judged for "felt" alone.
 *       "No pebble within 1.5 R + 0.5 m of a fresh centre" is no longer the rule (the margins
 *       of the aim gave, see 23): the pebbles on a bowl's ground go DOWN WITH IT. Judged: every
 *       pebble within a fresh bowl's reach lies on the ground within 0.06 m. The plants within
 *       1.5 R + 0.5 m are counted and reported (none stands there when a rock is marked; a
 *       cell built afterwards plants on a bowl as on any ground).
 *   9, 25  The card that takes the focus is this script's own interactable, stood where the
 *       rover is: one that does not ride, and one that does (`yields`), in place of a find's
 *       card and of the mark's offer, which this script cannot make appear by itself.
 *   10  "Calls never over the baseline + 1" is judged from the first streak to the first
 *       landing: until then nothing in the world has moved, and what is drawn more than at
 *       rest is the shower's own (one mesh). Once rocks land, the rover is thrown and the
 *       view with it, and what the blast sent over lies about as the world draws a rammed
 *       lamp post (its fallen part a mesh of its own, and its shadow): that figure is held
 *       to the world's budget (the Moon's own; 260 / 180 / 130 on any other) and reported
 *       with what was sent over. The triangles are held to the plan's 400 and 150 a crater
 *       and to 2000 more, which the plan's check left out: the stones a landing leaves (80
 *       triangles each, drawn and shadowed), what the blast sent over, and a view that
 *       moves with a thrown rover; and to the tier's budget.
 *       "No background step over 6 ms" is judged of the steps taken WHILE THE SHOWER IS ON
 *       (the longest of each frame, `stream.stats().frameWorst`). The second run read the
 *       longest since the page opened (`worstStep`), which was the Rim Run's lamps and studs
 *       being built as Mercury arrived, minutes before the shower (the stream names a step
 *       after the breath that ends it): that one is printed, not judged.
 *   11  As the build plan words it: the rover is placed at the spawn FIRST, then a small rock
 *       is forced 15 m ahead. At EVERY place's spawn, not only the busiest, and each view is
 *       counted at rest first: what a rock adds is then read in the same view, seconds apart.
 *       (Another script counted 420 at the landing place with a rock's dust up, its first
 *       view of a page that had just opened, with no reading at rest beside it.)
 *       A BIG landing cannot be forced in a place (it digs), so what one costs in the
 *       busiest view is reckoned: the busiest view as counted at rest, and 9 (the shower's
 *       one mesh; BLAST.toppled = 2 pieces of furniture, each drawn by itself at up to four
 *       calls until it is put back; the crater and the stones cost none). That sum is held to
 *       the tier's budget. A whole shower in one view (1 + 3 x 8) is reported.
 *   13  "Clear the records in the UI" is `ctx.activities.clearRecords()`, which is what the
 *       button calls.
 *   15, 16  The carry (scripts/seam.mjs) and the laps (scripts/perf.mjs) are scripts of their
 *       own: they are not run from here. What is judged here in their place: no fresh crater
 *       lies within 36 m of its world's radius.
 *   18  The plan has the shower SUBSIDE when Mercury's run begins. The run puts the rover on
 *       its start line (`rover.teleport`, worlds/mercury/pack/dawn.ts), and a rover that is
 *       placed puts a shower away AT ONCE, as the plan's own 2.7 and its check 9 say of any
 *       placement. So what is right is "idle" two steps on, nothing drawn, no rock left; a
 *       run that did not place the rover would have to leave it "passing". Which of the two
 *       is asked follows from whether a 'rover:teleport' was heard.
 *   19  Twelve spots, each with a clear line for the rover beside it, are more than one
 *       search a place finds (the second run stopped at ten): this group searches
 *       thoroughly (see OPEN GROUND).
 *   20  The digest is compared cell by cell, of the cells held both before the strike and
 *       after the dig, once the planting round the rover has come to rest. (As one string
 *       it also changed when a cell round the rover was FINISHED while the rock fell.)
 *   21  "No collider, body or push more than before" is judged of the census the unload
 *       itself takes before and after, and of what hangs under Mercury's group afterwards.
 *   22  A key the game binds nothing to (F8) is pressed first: nothing of the audio exists
 *       before a gesture. The last one-shot is read in the frame the landing is seen in.
 *   23  The roads are driven along their control points (the world's data), not their
 *       sampled centre-lines, by a driver that steers at each in turn. On the first run no
 *       crater was dug on any of the twenty, so the margins of the aim gave, in the
 *       proposal's order: the fence from 14 m to the bowl's reach and 2 m, with a tight
 *       site taking a smaller bowl; then the pebbles on a bowl's ground lowered with it
 *       instead of barring it. And past that order, because reckoned on the worlds' data
 *       neither was what barred the ground: a fresh crater keeps from the others what the
 *       world's own craters keep from one another (1.6 radii together and a metre, where it
 *       was 2.6), and a search tries every spot of a 3 m lattice within 45 m instead of 48
 *       drawn at random. What every spot failed by is printed (`d.sites.failed`).
 *   24  What the blast sent over is drawn by itself until it is put back: the stones' "no
 *       draw call" allows for it (4 calls a piece: the most a sign's two meshes and their
 *       shadows take) and says how many went over.
 *       The rover is driven INTO the bowl at about 4 m/s, not through it at 10: in the
 *       Moon's gravity a rover at 10 m/s falls a third of a metre between the lip and the
 *       middle of a bowl three metres in radius whose floor lies a metre down, so its hull
 *       passes over whatever lies there, as the picture shows. "Loses under 1 m/s" is
 *       judged of the quarter second after the stone first moves; the bowl itself takes
 *       more than that off a rover that climbs out of it, and is reported. It comes in along
 *       the clear line from whichever side the stones thrown out do not lie on.
 *   25  The rover is put aboard by the flight's own debug (`board`), and kept there 26 s:
 *       past the 20 s after a placement, in which the wait stands whatever the rover is on.
 *       Its second half is in the group `plants`: one plant is stood by hand (the plants'
 *       own `standBy`, which is what the mark plants with) a metre from the middle of open
 *       ground; `test` must then bar it, a strike there must be refused, and with the
 *       plant taken away the ground must be open again.
 *
 * WHAT IS REPORTED AND NOT FAILED ON. `digMs` between 6 and 8 ms. The share of big landings
 * in frame and within 16 m where no big rock found ground at all (a rover at full throttle
 * or on boost, on the second run: every big rock of sixteen showers a world fell beyond the
 * horizon). On how many roads a crater was dug (under half of them, the margins of the aim
 * give, in the order the proposal names: that is the orchestrator's to apply). Whether the
 * blow at 20 m under way left the 0.8 to 1.8 m/s the plan reckoned. What a whole shower in the
 * busiest view would cost at the worst. What the spots a search tried failed by. The tiles of
 * check 1 without `--base`, and the Moon's build time (the plan's step 0 did not measure it).
 *
 * WHAT IT CANNOT SEE. Headless Chrome has no real GPU: draw calls and where things are are
 * counted, GPU time is not, and whether a dig shows as a hitch is not known from here. Whether
 * 0.7 m of air at 14 m, in every shower, FEELS right or is too much on a phone; whether the
 * ring and its column read at a glance from the chase view and on an upright phone; how
 * 'strike' sounds: for a person.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no shower to drive).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const GROUPS = ['tiles', 'boot', 'dig', 'seam', 'throw', 'calm', 'aim', 'direct', 'refuse', 'yield', 'cost', 'busiest', 'kept', 'forget', 'stale', 'mercury', 'dawn', 'drive', 'plants', 'unload', 'sound', 'roads', 'stones', 'ramp'];
/** scripts/perf.mjs: draw calls of a view on the Moon, by tier. */
const MOON_BUDGET = { high: 360, medium: 345, low: 235 };
/** scripts/perf.mjs (src/contract/budget.ts): what any ground view of any other world may cost, by tier; and the Moon's triangles. */
const VIEW_BUDGET = { high: { calls: 260, triangles: 700_000 }, medium: { calls: 180, triangles: 400_000 }, low: { calls: 130, triangles: 220_000 } };
const MOON_TRIANGLES = { high: 700_000, medium: 400_000, low: 265_000 };
/** world/meteors/plan.ts METEORS.digSlow: a dig that takes longer counts against digging, milliseconds. */
const DIG_SLOW = 8;
/**
 * What one big landing in view can add to the draw calls at the most, by the code's own
 * numbers: the shower's one mesh, and BLAST.toppled (2) pieces of furniture sent over, each
 * drawn by itself until it is put back: at the most a sign's two meshes and their shadows (4).
 * The crater is the ground's own tiles and the stones are instances of a mesh that is drawn
 * already: none. A whole shower of the Moon's (three big landings, all in one view, every one
 * beside two signs, none put back meanwhile): 1 + 3 x 8.
 */
const BIG_LANDING_CALLS = 1 + 2 * 4;
const SHOWER_CALLS = 1 + 3 * 2 * 4;
/** Where each world is entered: a place of its own. */
const FIRST = { moon: 'landing', mars: 'base', mercury: 'dawnline' };
/** contract/meteors.ts FRESH, world/meteors/plan.ts: the numbers the checks hold the game to. */
const FRESH = { reach: 2.1, wobble: 0.06, edge: 36, discs: 20, key: 'zemanister.craters.v1' };
const AIM = { rover: 12, off: 10 };
/** Check 4: metres a second when the blow ends, by world and by distance: up [from, to]; out [from, to]. Mercury's upward figures are the Moon's less what its heavier ground takes (reckoned). */
const THROWN = {
  moon: { 12: { up: [3.7, 4.8], out: [5.2, 6.5] }, 14: { up: [2.6, 3.7], out: [4.2, 5.4] }, 16: { up: [1.5, 2.4], out: [3.0, 4.4] } },
  mercury: { 12: { up: [3.3, 4.4], out: [5.2, 6.5] }, 14: { up: [2.1, 3.2], out: [4.2, 5.4] }, 16: { up: [1.0, 2.0], out: [3.0, 4.4] } },
};
/** Check 4: off its wheels at 12 m, seconds, by world (reckoned from 1.2 s on the Moon and 0.9 on Mercury). */
const AIRBORNE = { moon: [0.9, 1.4], mercury: [0.6, 1.1] };

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: a few helpers at `window.__meteors`. */
function installKit() {
  const raf = window.requestAnimationFrame.bind(window);
  const HANDS_OFF = { throttle: 0, steer: 0, brake: false, boost: false, hop: false };
  const kit = {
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
    get z() {
      return window.__zemanister;
    },
    get ctx() {
      return window.__zemanister.ctx;
    },
    /** A world's shower, or null where it was not built. */
    d(world) {
      const system = window.__zemanister.systems[`${world}:meteors`];
      return system && system.debug ? system.debug : null;
    },
    /** Hold these controls and no others. */
    drive(controls = {}) {
      window.__zemanister.drive({ ...HANDS_OFF, ...controls });
    },
    pause(on) {
      const ctx = kit.ctx;
      if (ctx.state.paused !== on) ctx.events.emit('pause', { paused: on });
    },
    /** `n` fixed steps of the paused game, `chunk` of them to a drawn frame. */
    async step(n, chunk = 6) {
      let left = Math.round(n);
      while (left > 0) {
        const now = Math.min(chunk, left);
        await kit.z.step(now);
        left -= now;
      }
    },
    /** Step `chunk` at a time until `test()`, at most `max` steps: the steps taken, or -1. */
    async stepUntil(test, max, chunk = 1) {
      for (let done = 0; done < max; done += chunk) {
        if (test()) return done;
        await kit.z.step(chunk);
      }
      return test() ? max : -1;
    },
    /** Listen to events from now on: `log` grows, `stop()` ends it. Payloads are copied (some are reused by their sender). */
    tap(types) {
      const log = [];
      const events = kit.ctx.events;
      const offs = types.map((type) => events.on(type, (payload) => log.push({ type, payload: payload && typeof payload === 'object' ? { ...payload } : payload })));
      return {
        log,
        stop() {
          for (const off of offs) off();
        },
      };
    },
    /** The rover's heading that faces `to` from `from` (0 faces north, -z). */
    headingTo: (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z)),
    /** The game is the visitor's to drive on `world`: started, the opening sweep over, no curtain. Then paused, for stepping. */
    async calm(world, ms) {
      const ok = await kit.until(() => {
        const state = kit.z.state();
        return state.started && state.world === world && !state.cinematic && !state.transit && !state.loading;
      }, ms);
      const rig = kit.ctx.cameraRig;
      if (ok && rig && typeof rig.playIntro === 'function') await Promise.race([rig.playIntro(), kit.sleep(15000)]);
      await kit.sleep(600);
      kit.drive();
      kit.pause(true);
      return ok;
    },
    /** Put the rover at (x, z) and let it settle on its wheels. */
    async put(x, z, heading = 0, steps = 45) {
      kit.ctx.rover.teleport(x, z, heading);
      await kit.step(steps, 6);
    },
    /** Step until the time is free (twenty seconds after a placement), or `max` steps. */
    async free(world, max = 1500) {
      const d = kit.d(world);
      return (await kit.stepUntil(() => d.free, max, 30)) >= 0;
    },
    /** Step until the cells round the rover stand (the stream has none waiting), or `max` steps. */
    async built(max = 240) {
      await kit.step(12, 6);
      const stream = kit.ctx.stream;
      await kit.stepUntil(() => stream.stats().waiting === 0, max, 6);
      await kit.step(6, 6);
    },
    /** Does anything solid that does not move stand within `radius` of (x, z)? Asked of the physics, which holds what a streamed layer built only near the rover. */
    solidNear(x, z, radius) {
      const physics = kit.ctx.physics;
      const R = physics.rapier;
      let hit = false;
      physics.world.intersectionsWithShape(
        { x, y: kit.ctx.terrain.heightAt(x, z) + 1, z },
        { x: 0, y: 0, z: 0, w: 1 },
        new R.Ball(radius),
        (collider) => {
          if (collider.shapeType() === R.ShapeType.HeightField) return true;
          const body = collider.parent();
          if (body && body.isDynamic()) return true;
          hit = true;
          return false;
        },
        R.QueryFilterFlags.EXCLUDE_SENSORS,
      );
      return hit;
    },
    /**
     * Where the rover may stand beside a crater's site: 30 m from it (or 26, 34, 22), on a line
     * out from the site along which, from 9 m to 42 m, nothing solid stands, the ground rises or
     * falls by no more than `rise` in 3 m, and no place is nearer than 8 m: where these checks
     * stand a rover, have it thrown and drive it. And nothing solid on the same line beyond the
     * site, where they drive on through the bowl. The rover must stand AT the site when this
     * is asked (what stands round it is solid only near the rover). Null if no line will do.
     *
     * `short`: for a check that only DRIVES the rover from where it stands through the bowl and
     * 20 m on (the twelve craters of `drive`). Where no line of 42 m will do, a line to 6 m past
     * the rover does, with the rover as near as 15 m and a berth of 2.5 m either side: the rule
     * that is never forced asks 12 m, and the run-up is the same boost. (Twelve sites with a
     * clear 33 m beside each are more than the Moon has: the second run stopped at ten.)
     */
    stand(world, site, short = false) {
      const zones = kit.ctx.worlds.current.zones;
      const terrain = kit.ctx.terrain.of(world);
      const c = terrain.center;
      /** Is the line out from the site along (ux, uz) clear from 9 m to `to`, the ground rising or falling by no more than `rise` in 3 m, nothing solid within `berth` of it; and nothing solid on the same line for 21 m beyond the site? */
      const clear = (ux, uz, to, rise, berth) => {
        let last = null;
        for (let out = 9; out <= to; out += 3) {
          const px = site.x + ux * out;
          const pz = site.z + uz * out;
          const height = kit.ctx.terrain.heightAt(px, pz);
          if (zones.some((zone) => Math.hypot(px - zone.center[0], pz - zone.center[1]) < zone.radius + 8)) return false;
          if (last !== null && Math.abs(height - last) > rise) return false;
          if (kit.solidNear(px, pz, berth)) return false;
          last = height;
        }
        for (let out = 9; out <= 21; out += 3) {
          if (kit.solidNear(site.x - ux * out, site.z - uz * out, berth - 0.5)) return false;
        }
        return true;
      };
      // Near level if it can be had; then steeper; then any ground at all, so long as nothing solid stands on the line.
      for (const rise of [0.45, 0.75, Infinity]) {
        for (const far of [30, 26, 34, 22]) {
          for (let k = 0; k < 16; k++) {
            const a = (k / 16) * Math.PI * 2;
            const ux = Math.sin(a);
            const uz = Math.cos(a);
            const at = { x: site.x + ux * far, z: site.z + uz * far };
            if (Math.hypot(at.x - c.x, at.z - c.z) > terrain.radius - 45) continue;
            if (clear(ux, uz, 42, rise, 3.5)) return at;
          }
        }
      }
      if (!short) return null;
      for (const [far, berth] of [[30, 3.5], [26, 3.5], [22, 3.5], [18, 3], [15, 2.5]]) {
        for (let k = 0; k < 32; k++) {
          const a = (k / 32) * Math.PI * 2;
          const ux = Math.sin(a);
          const uz = Math.cos(a);
          const at = { x: site.x + ux * far, z: site.z + uz * far };
          if (Math.hypot(at.x - c.x, at.z - c.z) > terrain.radius - 45) continue;
          if (clear(ux, uz, far + 6, Infinity, berth)) return at;
        }
      }
      return null;
    },
    /** Where the last search for open ground looked, and what it found. */
    sought: { places: 0, sites: 0, why: {} },
    /** The place the last search found ground at: the next begins there. */
    groundAt: 0,
    /**
     * Open ground: a spot where a crater may land (`site`: what `d.find` answers, every rule
     * that does not move with the rover) and a place for the rover beside it (`rover`: see
     * `stand`). Looked for round 48 places spread over the world, the rover put at each in turn
     * (what stands round a point is known only where its cells are built), 40 m round each.
     * Null if there is none; `noGround()` then says what was tried and which rules said no.
     *
     * `thorough` (the twelve craters of `drive`, which need twelve such spots on one page): where
     * the nearest site to a place has no line for the rover, the sites nearest four points 26 m
     * round the place are tried too, and a shorter line will do (`stand`, `short`). The places
     * are tried in the same order, the nearest site and the long line first.
     */
    async ground(world, thorough = false) {
      const d = kit.d(world);
      const terrain = kit.ctx.terrain.of(world);
      const c = terrain.center;
      const places = [];
      for (const share of [0.62, 0.48, 0.72, 0.36]) {
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + share * 3;
          places.push({ x: c.x + Math.sin(a) * terrain.radius * share, z: c.z + Math.cos(a) * terrain.radius * share });
        }
      }
      // A thorough search looks round 24 places more, between those rings and those bearings (after the 48: the order of those is as it was).
      if (thorough) {
        for (const share of [0.55, 0.42]) {
          for (let k = 0; k < 12; k++) {
            const a = ((k + 0.5) / 12) * Math.PI * 2 + share * 3;
            places.push({ x: c.x + Math.sin(a) * terrain.radius * share, z: c.z + Math.cos(a) * terrain.radius * share });
          }
        }
      }
      const sought = { places: 0, sites: 0, why: {} };
      kit.sought = sought;
      for (let n = 0; n < places.length; n++) {
        // From the place that had ground last time: a check that asks again (a crater each time) does not walk the world from the start.
        const at = (kit.groundAt + n) % places.length;
        const { x, z } = places[at];
        kit.ctx.rover.teleport(x, z, 0);
        await kit.built();
        sought.places++;
        const site = d.find(x, z, 40);
        if (!site) {
          // Why not: what the rules say of sixteen spots 20 m round the rover.
          for (let k = 0; k < 16; k++) {
            const a = (k / 16) * Math.PI * 2;
            const why = d.test(x + Math.sin(a) * 20, z + Math.cos(a) * 20) || 'passes';
            sought.why[why] = (sought.why[why] ?? 0) + 1;
          }
          continue;
        }
        sought.sites++;
        const sites = [site];
        if (thorough) {
          // Asked while the rover is still at the place: what stands round a point is known only near the rover (60 m), and these lie within 48 m of it.
          for (const [ox, oz] of [[26, 0], [-26, 0], [0, 26], [0, -26]]) {
            const other = d.find(x + ox, z + oz, 22);
            if (other && !sites.some((known) => Math.hypot(known.x - other.x, known.z - other.z) < 6)) sites.push(other);
          }
        }
        for (const one of sites) {
          kit.ctx.rover.teleport(one.x, one.z, 0);
          await kit.built();
          const stand = kit.stand(world, one, thorough);
          if (!stand) continue;
          kit.groundAt = at;
          await kit.put(stand.x, stand.z, kit.headingTo(stand, one));
          return { rover: stand, site: one };
        }
      }
      return null;
    },
    /** What to say when `ground` found none: what was tried, and which rules said no. */
    noGround(where = '') {
      const { places, sites, why } = kit.sought;
      const total = Object.values(why).reduce((sum, count) => sum + count, 0);
      const said = Object.entries(why)
        .sort((a, b) => b[1] - a[1])
        .map(([rule, count]) => `${rule} ${Math.round((100 * count) / total)} %`)
        .join(', ');
      return `no open ground was found${where}: ${places} places tried, a crater's site within 40 m of ${sites} of them${sites > 0 ? ', none with a line clear of solid things for the rover to stand on' : ''}${said ? `; 20 m round the others the rules said: ${said}` : ''}`;
    },
    /** Every dynamic body of the physics: its handle, whether it sleeps, where it is. */
    bodies() {
      const list = [];
      kit.ctx.physics.world.bodies.forEach((body) => {
        if (!body.isDynamic()) return;
        const at = body.translation();
        list.push({ handle: body.handle, asleep: body.isSleeping(), x: at.x, y: at.y, z: at.z });
      });
      return list;
    },
    /**
     * The height a ray straight down finds on the GROUND at (x, z): on what does not move, so
     * that the stone lying in a bowl is not taken for its floor. Null if it finds nothing.
     */
    groundRay(x, z) {
      const physics = kit.ctx.physics;
      const R = physics.rapier;
      const top = kit.ctx.terrain.heightAt(x, z) + 12;
      const hit = physics.world.castRay(new R.Ray({ x, y: top, z }, { x: 0, y: -1, z: 0 }), 40, true, R.QueryFilterFlags.EXCLUDE_SENSORS | R.QueryFilterFlags.EXCLUDE_DYNAMIC);
      return hit ? top - hit.timeOfImpact : null;
    },
    /** The meshes of a world's drawn ground, with the corners of each in the scene. */
    tiles(world) {
      const object = kit.ctx.terrain.of(world).object;
      const out = [];
      object.traverse((node) => {
        if (!node.isMesh || !node.geometry) return;
        const box = node.geometry.boundingBox;
        out.push({ mesh: node, x0: box.min.x + object.position.x, x1: box.max.x + object.position.x, z0: box.min.z + object.position.z, z1: box.max.z + object.position.z });
      });
      return { object, tiles: out };
    },
    /** The drawn vertex nearest (x, z): where it is, and how high. */
    vertexNear(world, x, z) {
      const { object, tiles } = kit.tiles(world);
      let best = null;
      for (const tile of tiles) {
        if (x < tile.x0 - 2 || x > tile.x1 + 2 || z < tile.z0 - 2 || z > tile.z1 + 2) continue;
        const position = tile.mesh.geometry.attributes.position;
        for (let i = 0; i < position.count; i++) {
          const vx = position.getX(i) + object.position.x;
          const vz = position.getZ(i) + object.position.z;
          const d = Math.hypot(vx - x, vz - z);
          if (!best || d < best.d) best = { d, x: vx, z: vz, y: position.getY(i) + object.position.y };
        }
      }
      return best;
    },
    /** The height grid's own vertices within `reach` of (x, z), each with the ground's height there now (every field world's cell is 1.71875 m). */
    grid(world, x, z, reach) {
      const terrain = kit.ctx.terrain.of(world);
      const cell = 1.71875;
      const x0 = terrain.center.x - terrain.size / 2;
      const z0 = terrain.center.z - terrain.size / 2;
      const out = [];
      for (let iz = Math.floor((z - reach - z0) / cell); iz <= Math.ceil((z + reach - z0) / cell); iz++) {
        for (let ix = Math.floor((x - reach - x0) / cell); ix <= Math.ceil((x + reach - x0) / cell); ix++) {
          const gx = x0 + ix * cell;
          const gz = z0 + iz * cell;
          const far = Math.hypot(gx - x, gz - z);
          if (far <= reach) out.push({ x: gx, z: gz, out: far, height: terrain.heightAt(gx, gz) });
        }
      }
      return out;
    },
    /** Step until the rock that was just struck has landed (`d.landed` grows), reading `each()` on every step. Steps taken, or -1. */
    async toLanding(d, each, max = 260) {
      const was = d.landed;
      for (let i = 0; i < max; i++) {
        await kit.z.step(1);
        if (each) each(i);
        if (d.landed > was) return i + 1;
      }
      return -1;
    },
    /** The rover's up vector's height: 1 standing on its wheels. */
    upright() {
      const q = kit.ctx.rover.quaternion;
      return 1 - 2 * (q.x * q.x + q.z * q.z);
    },
    /** The two sums the plan's step 0 took over a tile's buffers. */
    digest(world) {
      const terrain = kit.ctx.terrain;
      if (!terrain.has(world)) return { missing: true };
      const list = [];
      terrain.of(world).object.traverse((node) => {
        if (!node.isMesh || !node.geometry) return;
        const position = node.geometry.attributes.position;
        const index = node.geometry.index;
        let sp = 0;
        if (position) {
          const a = position.array;
          for (let i = 0; i < a.length; i++) sp = (sp + Math.round(a[i] * 1000) * ((i % 97) + 1)) % 2147483647;
        }
        let si = 0;
        if (index) {
          const a = index.array;
          for (let i = 0; i < a.length; i++) si = (si + a[i] * ((i % 89) + 1)) % 2147483647;
        }
        list.push({ v: position ? position.count : 0, i: index ? index.count : 0, sp, si });
      });
      return { list };
    },
    /** The most draw calls and triangles over `frames` frames of the running game. */
    async calls(frames = 20) {
      let calls = 0;
      let triangles = 0;
      for (let i = 0; i < frames; i++) {
        await kit.frame();
        await kit.frame();
        const stats = kit.z.renderStats();
        calls = Math.max(calls, stats.calls);
        triangles = Math.max(triangles, stats.triangles ?? 0);
      }
      return { calls, triangles };
    },
    /** A driver for one frame: steer at `goal`, hold about `pace` m/s. Returns the metres to go. */
    steerAt(goal, pace, boost = false) {
      const rover = kit.ctx.rover;
      const p = rover.position;
      let turn = kit.headingTo(p, goal) - rover.heading;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const speed = Math.hypot(rover.velocity.x, rover.velocity.z);
      kit.drive({ throttle: speed < pace ? (Math.abs(turn) > 0.6 ? 0.5 : 1) : 0, steer: Math.max(-1, Math.min(1, turn * 2.2)), boost: boost && Math.abs(turn) < 0.4 });
      return Math.hypot(goal.x - p.x, goal.z - p.z);
    },
  };
  window.__meteors = kit;
}

/** Wait until the rover stands on `world` with its shower there to drive; the game is then paused. */
async function pageSettle({ world, zone, ms }) {
  const kit = window.__meteors;
  const Z = window.__zemanister;
  if (Z.state().world !== world) {
    const went = await Z.teleport(zone);
    if (!went) return { error: `the rover could not be put on ${world}` };
  }
  const ok = await kit.calm(world, ms);
  if (!ok) return { error: `the rover never stood on ${world} (world ${Z.state().world}, started ${Z.state().started})` };
  return { ok: true, shower: kit.d(world) !== null, failures: Z.failures.slice() };
}

/** Check 1: the tiles of one world, as the plan's step 0 summed them. */
async function pageDigest({ world, zone }) {
  const kit = window.__meteors;
  const Z = window.__zemanister;
  if (!kit.ctx.terrain.has(world)) {
    const went = await Z.teleport(zone);
    if (!went) return { missing: true };
    await kit.sleep(6000);
  }
  return kit.digest(world);
}

/** Check 2: the shower as it stands when the page has loaded, and what the view costs. */
async function pageBoot({ world }) {
  const kit = window.__meteors;
  const Z = window.__zemanister;
  kit.pause(false);
  await kit.sleep(4000);
  const d = kit.d(world);
  const cost = await kit.calls(20);
  return { failures: Z.failures.slice(), there: d !== null, phase: d ? d.phase : null, wait: d ? d.wait : null, drawn: d ? d.look.drawn : null, why: d ? d.why : null, calls: cost.calls };
}

/** Check 3: one big rock beside a standing rover, read on every step. */
async function pageDig({ world }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const terrain = ctx.terrain;
  const spot = await kit.ground(world);
  if (!spot) return { error: kit.noGround(' for a crater and a rover beside it') };
  if (!(await kit.free(world))) return { error: `the time never came free (why "${d.why}")` };
  const { x, z } = spot.site;
  const before = { grid: kit.grid(world, x, z, 7.5), bodies: kit.bodies(), dug: d.dug, fresh: d.fresh.length };
  const struck = d.strike(x, z, { big: true });
  if (!struck) return { error: `strike refused: test says "${d.test(x, z)}", why "${d.why}"` };
  const radius = d.rocks[d.rocks.length - 1].radius;
  let lostGround = 0;
  const steps = await kit.toLanding(d, () => {
    if (!ctx.rover.grounded) lostGround++;
  });
  if (steps < 0) return { error: 'the rock never landed' };
  // Two steps after the dig: what the engine woke for nothing has been put back.
  for (let i = 0; i < 2; i++) {
    await kit.z.step(1);
    if (!ctx.rover.grounded) lostGround++;
  }
  const after = kit.bodies();
  const was = new Map(before.bodies.map((body) => [body.handle, body]));
  // What the blast throws lies within 12 m of the landing (and is thrown BEFORE the dig, awake by design); the hush is for everything that slept beyond that.
  const thrown = Math.max(12, radius * 2.1 * 1.06 + 1);
  let slept = 0;
  let moved = 0;
  let woken = 0;
  let near = 0;
  for (const body of after) {
    const old = was.get(body.handle);
    // (A body that was not there before is a stone the landing left.)
    if (!old || !old.asleep) continue;
    if (Math.hypot(old.x - x, old.z - z) <= thrown) {
      near++;
      continue;
    }
    slept++;
    if (!body.asleep) woken++;
    if (Math.hypot(body.x - old.x, body.y - old.y, body.z - old.z) > 0.001) moved++;
  }
  // The grid's own vertices: how far the lowest of the bowl went down, how far the lip came up, and whether lookup, ray and tile agree there.
  let lowered = 0;
  let raised = 0;
  let lowest = null;
  for (const vertex of before.grid) {
    const now = terrain.heightAt(vertex.x, vertex.z);
    const t = vertex.out / radius;
    if (t < 0.5 && vertex.height - now > lowered) {
      lowered = vertex.height - now;
      lowest = vertex;
    }
    if (t > 0.85 && t < 1.3) raised = Math.max(raised, now - vertex.height);
  }
  const drawn = lowest ? kit.vertexNear(world, lowest.x, lowest.z) : null;
  // The drawn vertex against the lookup AT that vertex; and four rays 0.47 m round it, one in each cell that meets there, each against the lookup where it falls (see the header, 3: a ray through the vertex itself is the engine's blind spot).
  const rays = lowest
    ? [[0.4, 0.25], [-0.4, 0.25], [0.4, -0.25], [-0.4, -0.25]].map(([dx, dz]) => ({ lookup: terrain.heightAt(lowest.x + dx, lowest.z + dz), ray: kit.groundRay(lowest.x + dx, lowest.z + dz) }))
    : [];
  const agree = lowest && drawn ? { lookup: terrain.heightAt(lowest.x, lowest.z), vertex: drawn.y, off: drawn.d, rays, atVertex: kit.groundRay(lowest.x, lowest.z) } : null;
  return { spot, radius, steps, lostGround, lowered, raised, agree, last: { ...d.last }, slept, woken, moved, near, dug: d.dug - before.dug, fresh: d.fresh.length - before.fresh };
}

/** The proposal's risk 2: a crater on the corner of four tiles, and the borders they share. */
async function pageSeam({ world }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const terrain = ctx.terrain.of(world);
  const { tiles } = kit.tiles(world);
  // Corners where four tiles meet, well inside the world; the first where a crater may be forced without harm (no place within 30 m).
  const corners = [];
  for (const tile of tiles) {
    const corner = { x: tile.x1, z: tile.z1 };
    if (Math.hypot(corner.x - terrain.center.x, corner.z - terrain.center.z) > terrain.radius - 60) continue;
    if (tiles.filter((other) => Math.abs(other.x0 - corner.x) < 0.01 || Math.abs(other.x1 - corner.x) < 0.01).filter((other) => Math.abs(other.z0 - corner.z) < 0.01 || Math.abs(other.z1 - corner.z) < 0.01).length !== 4) continue;
    const zones = ctx.worlds.current.zones;
    if (zones.some((zone) => Math.hypot(corner.x - zone.center[0], corner.z - zone.center[1]) < zone.radius + 30)) continue;
    corners.push(corner);
  }
  if (corners.length === 0) return { error: 'no corner of four tiles lies clear of every place' };
  let used = null;
  for (const corner of corners) {
    await kit.put(corner.x, corner.z + 30, 0, 90);
    // Open ground if there is any; else the corner as it is (the strike is forced: this page is thrown away).
    if (d.test(corner.x, corner.z) === '') {
      used = corner;
      break;
    }
  }
  const forced = used === null;
  if (!used) {
    used = corners[0];
    await kit.put(used.x, used.z + 30, 0, 90);
  }
  const struck = d.strike(used.x, used.z, { big: true, force: true });
  if (!struck) return { error: 'the strike on the corner was refused' };
  if ((await kit.toLanding(d)) < 0) return { error: 'the rock never landed' };
  await kit.z.step(2);
  // Along each of the two border lines through the corner, within the bowl's reach: the vertices each tile draws on it.
  const fresh = kit.tiles(world);
  const near = fresh.tiles.filter((tile) => used.x >= tile.x0 - 0.01 && used.x <= tile.x1 + 0.01 && used.z >= tile.z0 - 0.01 && used.z <= tile.z1 + 0.01);
  const onLine = (tile, axis, value) => {
    const position = tile.mesh.geometry.attributes.position;
    const set = new Set();
    for (let i = 0; i < position.count; i++) {
      const vx = position.getX(i) + fresh.object.position.x;
      const vz = position.getZ(i) + fresh.object.position.z;
      if (Math.abs((axis === 'x' ? vx : vz) - value) > 0.01) continue;
      if (Math.hypot(vx - used.x, vz - used.z) > 14) continue;
      set.add(`${Math.round(vx * 100)},${Math.round(vz * 100)},${Math.round(position.getY(i) * 1000)}`);
    }
    return set;
  };
  let borders = 0;
  let cracks = 0;
  let vertices = 0;
  const same = (p, q) => Math.abs(p - q) < 0.01;
  for (let a = 0; a < near.length; a++) {
    for (let b = a + 1; b < near.length; b++) {
      // Side by side along x they share the line x = the corner's; one above the other, the line z = the corner's.
      let axis = null;
      if (same(near[a].z0, near[b].z0) && (same(near[a].x1, near[b].x0) || same(near[a].x0, near[b].x1))) axis = 'x';
      else if (same(near[a].x0, near[b].x0) && (same(near[a].z1, near[b].z0) || same(near[a].z0, near[b].z1))) axis = 'z';
      if (!axis) continue;
      const one = onLine(near[a], axis, axis === 'x' ? used.x : used.z);
      const two = onLine(near[b], axis, axis === 'x' ? used.x : used.z);
      borders++;
      vertices += one.size;
      for (const key of one) if (!two.has(key)) cracks++;
      for (const key of two) if (!one.has(key)) cracks++;
    }
  }
  return { corner: used, forced, tiles: near.length, borders, vertices, cracks, last: { ...d.last } };
}

/** Check 4 and 5: the rover `distance` metres from a big landing, standing. */
async function pageThrow({ world, distance, spot }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const { site, rover: stand } = spot;
  const span = Math.hypot(stand.x - site.x, stand.z - site.z);
  const ux = (stand.x - site.x) / span;
  const uz = (stand.z - site.z) / span;
  const at = { x: site.x + ux * distance, z: site.z + uz * distance };
  // Side on to the landing, as a rover on a road is.
  await kit.put(at.x, at.z, kit.headingTo(at, site) + Math.PI / 2, 120);
  kit.drive();
  const rover = ctx.rover;
  const start = { x: rover.position.x, y: rover.position.y, z: rover.position.z };
  if (!d.strike(site.x, site.z, { big: true, force: true })) return { error: `the strike was refused ${distance} m from the rover` };
  const mark = await kit.toLanding(d);
  if (mark < 0) return { error: 'the rock never landed' };
  // From the landing: the ring reaches the rover, the blow, and two and a half seconds on.
  const ends = Math.round((distance / 60 + d.kick(distance, true).seconds) / (1 / 60));
  let peak = 0;
  let airborne = 0;
  let rose = 0;
  let outAtEnd = 0;
  let upAtEnd = 0;
  // The chase view has no roll of its own (it looks at the rover with the world's up): what its right-hand axis stands off the level by is the shake's.
  let roll = 0;
  for (let i = 0; i < 150; i++) {
    await kit.z.step(1);
    const push = rover.push;
    peak = Math.max(peak, Math.hypot(push.x, push.y, push.z));
    roll = Math.max(roll, Math.abs(ctx.camera.matrixWorld.elements[1]));
    if (!rover.grounded) airborne++;
    rose = Math.max(rose, rover.position.y - start.y);
    if (i === ends) {
      outAtEnd = rover.velocity.x * ux + rover.velocity.z * uz;
      upAtEnd = rover.velocity.y;
    }
  }
  await kit.step(60, 6);
  const law = d.kick(distance, true);
  return {
    distance,
    mark,
    peak,
    law: Math.hypot(law.out, law.up),
    lawOut: law.out,
    lawUp: law.up,
    out: outAtEnd,
    up: upAtEnd,
    airborne: airborne / 60,
    rose,
    slid: Math.hypot(rover.position.x - start.x, rover.position.z - start.z),
    upright: kit.upright(),
    roll: Math.asin(Math.min(1, roll)),
    view: window.__zemanister.systems.camera && window.__zemanister.systems.camera.debug ? window.__zemanister.systems.camera.debug.view : null,
    last: { ...d.last },
  };
}

/** Check 4, under way: a rover driving past a landing 20 m off its line. */
async function pageThrowMoving({ world, spot }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const rover = ctx.rover;
  const { site, rover: stand } = spot;
  // Along a line 20 m to one side of the site, from 40 m short of it.
  const span = Math.hypot(stand.x - site.x, stand.z - site.z);
  const ux = (stand.x - site.x) / span;
  const uz = (stand.z - site.z) / span;
  const px = -uz;
  const pz = ux;
  const from = { x: site.x + ux * 20 - px * 40, z: site.z + uz * 20 - pz * 40 };
  const to = { x: site.x + ux * 20 + px * 60, z: site.z + uz * 20 + pz * 60 };
  await kit.put(from.x, from.z, kit.headingTo(from, to), 90);
  kit.drive({ throttle: 0.5 });
  // Strike when the rover is as far short of abeam as it will drive before the ring arrives.
  let struck = false;
  for (let i = 0; i < 900 && !struck; i++) {
    await kit.z.step(1);
    const speed = Math.hypot(rover.velocity.x, rover.velocity.z);
    const lead = speed * (2.2 + 20 / 60);
    const abeam = (site.x + ux * 20 - rover.position.x) * px + (site.z + uz * 20 - rover.position.z) * pz;
    if (speed > 2 && abeam <= lead) struck = d.strike(site.x, site.z, { big: true, force: true });
    if (abeam < -5) break;
  }
  if (!struck) {
    kit.drive();
    return { error: 'the rover passed the landing before a rock could be struck' };
  }
  if ((await kit.toLanding(d)) < 0) return { error: 'the rock never landed' };
  let sideways = 0;
  let nearest = Infinity;
  // How fast the rover was going away from the landing just before the ring reached it (a rover under way is never dead on its line): what the blow gave it is the CHANGE.
  let drift = 0;
  let headingBefore = 0;
  let headingAfter = 0;
  let speedBefore = 0;
  let aloft = 0;
  const reaches = Math.round((20 / 60) * 60) - 3;
  const ends = Math.round((20 / 60 + 0.3) * 60);
  for (let i = 0; i < 90; i++) {
    await kit.z.step(1);
    nearest = Math.min(nearest, Math.hypot(rover.position.x - site.x, rover.position.z - site.z));
    if (i === reaches) {
      drift = rover.velocity.x * ux + rover.velocity.z * uz;
      headingBefore = rover.heading;
      speedBefore = Math.hypot(rover.velocity.x, rover.velocity.z);
    }
    if (i === ends) {
      sideways = rover.velocity.x * ux + rover.velocity.z * uz;
      headingAfter = rover.heading;
    }
    if (!rover.grounded) aloft++;
  }
  // How far the nose turned in the blow, degrees, positive TOWARDS the landing (heading 0 looks along -z, as the game has it: the nose is (-sin, -cos)).
  const noseOut = (heading) => -Math.sin(heading) * ux - Math.cos(heading) * uz;
  const turned = ((Math.asin(Math.max(-1, Math.min(1, noseOut(headingBefore)))) - Math.asin(Math.max(-1, Math.min(1, noseOut(headingAfter))))) * 180) / Math.PI;
  kit.drive();
  return { sideways, drift, nearest, turned, speedBefore, aloft, distance: d.last.distance, law: d.kick(20, true).out * d.kick(20, true).seconds };
}

/** Check 6: showers begun by hand, one way of driving. What every rock did. */
async function pageAim({ world, showers, seed, mode }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const rover = ctx.rover;
  const terrain = ctx.terrain;
  const def = ctx.worlds.current;
  const camp = def.life && def.life.settlement ? def.life.settlement : null;
  const spot = await kit.ground(world);
  if (!spot) return { error: kit.noGround() };
  const out = { showers: [], refused: 0, meshes: d.sites.meshes, rubble: 0 };
  ctx.worlds.root(world).traverse((node) => {
    if (node.name === 'scatter-rubble' || node.name === 'mercury:rocks:pebbles') out.rubble++;
  });
  const controls = mode === 'standing' ? {} : { throttle: 1, steer: 0.12, boost: mode === 'boost' };
  /** One shower begun by hand, the rover put at `from` facing `towards`: what every rock of it did; or why it was refused; or an error. */
  const one = async (from, towards, seedOf) => {
    await kit.put(from.x, from.z, kit.headingTo(from, towards));
    kit.drive();
    if (!(await kit.free(world))) return { error: `the time never came free (why "${d.why}")` };
    kit.drive(controls);
    // Under way before it begins, so that the search has a line to look along.
    await kit.step(120, 6);
    if (!d.start({ seed: seedOf })) {
      kit.drive();
      return { refused: d.why };
    }
    const shower = { rocks: [], pool: d.sites.big, tried: d.sites.tried, passed: d.sites.passed };
    const seen = new Map();
    for (let i = 0; i < 600 && d.phase !== 'idle'; i++) {
      await kit.z.step(6);
      const p = rover.position;
      d.rocks.forEach((rock, index) => {
        let entry = seen.get(index);
        if (!entry && (rock.state === 'marked' || rock.state === 'falling')) {
          const ahead = { x: d.ahead.x, z: d.ahead.z };
          entry = { big: rock.big, x: rock.x, z: rock.z, radius: rock.radius, aimed: rock.aimed, fromRover: Math.hypot(rock.x - p.x, rock.z - p.z), fromAhead: Math.hypot(rock.x - ahead.x, rock.z - ahead.z), nearest: Infinity, over: 0, landed: false, far: false, camp: camp ? Math.hypot(rock.x - camp.center[0], rock.z - camp.center[1]) - camp.radius : null };
          if (rock.big) {
            // The ring's first circle: no sampled point of the ground above the ring.
            for (let k = 0; k < 16; k++) {
              const a = (k / 16) * Math.PI * 2;
              const dx = Math.cos(a) * 2.2 * rock.radius;
              const dz = Math.sin(a) * 2.2 * rock.radius;
              entry.over = Math.max(entry.over, terrain.heightAt(rock.x + dx, rock.z + dz) - (rock.plane.y + rock.plane.sx * dx + rock.plane.sz * dz + rock.lift));
            }
          }
          seen.set(index, entry);
        }
        if (entry && !entry.landed) {
          if (rock.state === 'landed') {
            entry.landed = true;
            entry.distance = d.last.distance;
            entry.seen = d.last.seen;
            entry.dug = d.last.dug;
          } else entry.nearest = Math.min(entry.nearest, Math.hypot(rock.x - p.x, rock.z - p.z));
        }
        if (!entry && rock.state === 'far') seen.set(index, { big: rock.big, far: true });
      });
    }
    shower.rocks = [...seen.values()];
    shower.ended = d.phase === 'idle';
    kit.drive();
    return shower;
  };
  for (let n = 0; n < showers; n++) {
    const shower = await one(spot.rover, spot.site, seed + n);
    if (shower.error) return { ...out, error: shower.error };
    if (shower.refused !== undefined) out.refused++;
    out.showers.push(shower);
  }
  // "Felt" needs a rock that CAN be aimed within 16 m, and from the stand (22 to 34 m from the one site that is known) none can: the second run judged nothing. So, for a rover that stands: two showers more, each on fresh open ground with the rover stood 14.5 m from the site on its clear line, which is where the first big rock of a shower is aimed. They are judged for "felt" alone (a rover that has just been thrown holds no line).
  out.close = [];
  for (let n = 0; n < (mode === 'standing' ? 2 : 0); n++) {
    const fresh = await kit.ground(world);
    if (!fresh) break;
    const span = Math.hypot(fresh.rover.x - fresh.site.x, fresh.rover.z - fresh.site.z);
    const from = { x: fresh.site.x + ((fresh.rover.x - fresh.site.x) / span) * 14.5, z: fresh.site.z + ((fresh.rover.z - fresh.site.z) / span) * 14.5 };
    const shower = await one(from, fresh.site, seed + 50 + n);
    if (!shower.error && shower.refused === undefined) out.close.push(shower);
  }
  // After the digs: every pebble on the ground a bowl changed lies on that ground (it went down with it). And the plants that stand where it moved, counted.
  out.fresh = d.fresh.map((bowl) => ({ ...bowl }));
  out.pebbles = 0;
  out.hung = 0;
  ctx.worlds.root(world).traverse((node) => {
    if ((node.name !== 'scatter-rubble' && node.name !== 'mercury:rocks:pebbles') || !node.isInstancedMesh) return;
    const array = node.instanceMatrix.array;
    for (let i = 0; i < node.instanceMatrix.count; i++) {
      if (array[i * 16 + 15] === 0) continue;
      const x = array[i * 16 + 12];
      const z = array[i * 16 + 14];
      if (!out.fresh.some((bowl) => Math.hypot(x - bowl.x, z - bowl.z) < bowl.radius * 2.1 * 1.06)) continue;
      out.pebbles++;
      if (Math.abs(array[i * 16 + 13] - terrain.heightAt(x, z)) > 0.06) out.hung++;
    }
  });
  out.plants = 0;
  const plants = window.__zemanister.systems[`${world}:plants`];
  if (plants && typeof plants.forEach === 'function') {
    plants.forEach((_species, x, _y, z) => {
      if (out.fresh.some((bowl) => Math.hypot(x - bowl.x, z - bowl.z) < 1.5 * bowl.radius + 0.5)) out.plants++;
    });
  }
  out.meshes = d.sites.meshes;
  out.failed = { ...d.sites.failed };
  return out;
}

/** Check 7: a rover driven into a lit ring. */
async function pageDirect({ world }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const rover = ctx.rover;
  const spot = await kit.ground(world);
  if (!spot) return { error: kit.noGround() };
  const span = Math.hypot(spot.rover.x - spot.site.x, spot.rover.z - spot.site.z);
  const from = { x: spot.site.x + ((spot.rover.x - spot.site.x) / span) * 16.5, z: spot.site.z + ((spot.rover.z - spot.site.z) / span) * 16.5 };
  await kit.put(from.x, from.z, kit.headingTo(from, spot.site), 120);
  const heard = kit.tap(['ui:notice', 'rover:respawn']);
  const before = ctx.terrain.heightAt(spot.site.x, spot.site.z);
  if (!d.strike(spot.site.x, spot.site.z, { big: true, force: true })) return { error: 'the strike was refused' };
  kit.drive({ throttle: 1 });
  const radius = d.rocks[d.rocks.length - 1].radius;
  if ((await kit.toLanding(d)) < 0) return { error: 'the rock never landed' };
  const distance = d.last.distance;
  kit.drive();
  let up = 0;
  for (let i = 0; i < 18; i++) {
    await kit.z.step(1);
    up = rover.velocity.y;
  }
  await kit.step(300, 6);
  const righted = kit.upright();
  kit.drive({ throttle: 0.6 });
  const at = { x: rover.position.x, z: rover.position.z };
  await kit.step(120, 6);
  kit.drive();
  heard.stop();
  return {
    distance,
    radius,
    up,
    righted,
    drove: Math.hypot(rover.position.x - at.x, rover.position.z - at.z),
    bowl: before - ctx.terrain.heightAt(spot.site.x, spot.site.z),
    notices: heard.log.filter((entry) => entry.type === 'ui:notice').map((entry) => entry.payload.text),
    respawns: heard.log.filter((entry) => entry.type === 'rover:respawn').map((entry) => entry.payload.cause),
  };
}

/** Check 8: `start()` refused, and why. */
async function pageRefuse({ world }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const out = {};
  const spot = await kit.ground(world);
  if (!spot) return { error: kit.noGround() };
  // Five seconds after a placement.
  await kit.put(spot.rover.x, spot.rover.z, 0);
  await kit.step(300, 30);
  out.placed = { began: d.start(), why: d.why };
  // In a place: the middle of the nearest disc with no card in reach.
  await kit.free(world);
  const zones = ctx.worlds.current.zones;
  out.place = null;
  for (const item of zones) {
    await kit.put(item.spawn.x, item.spawn.z, item.spawn.heading ?? 0, 60);
    if (!(await kit.free(world, 1500))) continue;
    out.place = { zone: item.id, began: d.start(), why: d.why };
    if (out.place.why === 'place') break;
  }
  if (d.phase !== 'idle') d.settle();
  // At a card: this script's own, stood where the rover is.
  await kit.put(spot.rover.x, spot.rover.z, 0);
  await kit.free(world);
  ctx.interactions.add({ id: 'check.meteors.card', position: ctx.rover.position.clone(), radius: 5, prompt: 'Check' });
  const focused = (await kit.stepUntil(() => ctx.interactions.focused && ctx.interactions.focused.id === 'check.meteors.card', 240, 6)) >= 0;
  out.card = { focused, began: d.start(), why: d.why };
  ctx.interactions.remove('check.meteors.card');
  if (d.phase !== 'idle') d.settle();
  await kit.step(30, 6);
  // In a run's countdown.
  const run = ctx.activities.defs.find((def) => ctx.worlds.current.zones.some((item) => item.id === def.zone));
  if (run) {
    ctx.activities.start(run.id, { countdown: 3 });
    await kit.step(12, 6);
    out.run = { id: run.id, on: ctx.activities.current !== null, began: d.start(), why: d.why };
    ctx.activities.cancel('meteors check');
    await kit.step(12, 6);
  } else out.run = null;
  if (d.phase !== 'idle') d.settle();
  return out;
}

/** Check 9: a placement settles a shower; a card makes one give way; a card that rides with the rover does not. */
async function pageYield({ world }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const spot = await kit.ground(world);
  if (!spot) return { error: kit.noGround() };
  const out = {};
  const begin = async () => {
    await kit.put(spot.rover.x, spot.rover.z, kit.headingTo(spot.rover, spot.site));
    if (!(await kit.free(world))) return false;
    return d.start({ seed: 7 });
  };
  // A placement.
  if (!(await begin())) return { error: `no shower could be begun (why "${d.why}")` };
  await kit.step(420, 6);
  const on = d.phase;
  ctx.rover.teleport(spot.rover.x + 3, spot.rover.z, 0);
  out.placed = { on, after: d.phase, drawn: d.look.drawn, alive: d.look.alive };
  await kit.step(12, 6);
  out.placed.drawnAfter = d.look.drawn;
  // A card that does not ride.
  if (!(await begin())) return { ...out, error: `no second shower could be begun (why "${d.why}")` };
  const heard = kit.tap(['ui:notice']);
  await kit.step(480, 6);
  const marked = () => d.rocks.filter((rock) => rock.state !== 'due' && rock.state !== 'far').length;
  ctx.interactions.add({ id: 'check.meteors.card', position: ctx.rover.position.clone(), radius: 5, prompt: 'Check' });
  const focused = (await kit.stepUntil(() => ctx.interactions.focused && ctx.interactions.focused.id === 'check.meteors.card', 240, 1)) >= 0;
  await kit.z.step(1);
  const phase = d.phase;
  const before = marked();
  const idle = await kit.stepUntil(() => d.phase === 'idle', 600, 6);
  out.card = { focused, phase, markedAfter: marked() - before, idleAfter: idle < 0 ? null : idle / 60, notices: heard.log.map((entry) => entry.payload.text) };
  heard.stop();
  ctx.interactions.remove('check.meteors.card');
  await kit.step(30, 6);
  // A card that rides with the rover (an offer, as the mark's is): the shower goes on.
  if (!(await begin())) return { ...out, error: `no third shower could be begun (why "${d.why}")` };
  await kit.step(420, 6);
  ctx.interactions.add({ id: 'check.meteors.offer', position: ctx.rover.position.clone(), radius: 5, prompt: 'Check', yields: true });
  const offered = (await kit.stepUntil(() => ctx.interactions.focused && ctx.interactions.focused.id === 'check.meteors.offer', 240, 1)) >= 0;
  await kit.step(120, 6);
  out.offer = { focused: offered, phase: d.phase, free: d.free, why: d.why };
  ctx.interactions.remove('check.meteors.offer');
  d.settle();
  return out;
}

/** Check 10: a whole shower of the RUNNING game, frame by frame (the background's steps are then judged as a visitor's are). */
async function pageCost({ world, seed = 11 }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const Z = window.__zemanister;
  const d = kit.d(world);
  const spot = await kit.ground(world);
  if (!spot) return { error: kit.noGround() };
  await kit.put(spot.rover.x, spot.rover.z, kit.headingTo(spot.rover, spot.site));
  if (!(await kit.free(world))) return { error: `the time never came free (why "${d.why}")` };
  kit.pause(false);
  // Three seconds of it: what the view draws at rest is not one number (a lamp that blinks, a creature that turns), and the most of it is what the shower is held against.
  const rest = await kit.calls(90);
  const dugBefore = d.dug;
  const landedBefore = d.landed;
  if (!d.start({ seed })) return { error: `the shower was refused (why "${d.why}")` };
  // Before the first rock lands nothing in the world has moved: what is drawn more than at rest is the shower's own. From then on the rover is thrown (the view moves with it) and what the blast sent over lies about.
  let before = 0;
  let calls = 0;
  let triangles = 0;
  let alive = 0;
  let capacity = 0;
  let drawnFrames = 0;
  let broken = 0;
  let pebbles = 0;
  let seen = landedBefore;
  let due = 0;
  let searchMs = 0;
  let searchSpots = 0;
  // The background's longest step WHILE THE SHOWER IS ON: each frame's own longest (`frameWorst`), not the visit's (`worstStep` is since the page opened, and holds whatever was built as this world arrived).
  let worstStep = 0;
  let worstLabel = '';
  const until = performance.now() + 60000;
  while (d.phase !== 'idle' && performance.now() < until) {
    await kit.frame();
    const stats = Z.renderStats();
    const background = ctx.stream.stats();
    if (background.frameWorst > worstStep) {
      worstStep = background.frameWorst;
      worstLabel = background.frameWorstLabel;
    }
    if (d.landed === landedBefore && d.look.drawn) before = Math.max(before, stats.calls);
    calls = Math.max(calls, stats.calls);
    triangles = Math.max(triangles, stats.triangles ?? 0);
    alive = Math.max(alive, d.look.alive);
    capacity = d.look.capacity;
    if (d.look.drawn) drawnFrames++;
    // A search for ground: its own milliseconds in all (it is cut into slices of one), and the spots it tried.
    if (d.sites.ms > searchMs) {
      searchMs = d.sites.ms;
      searchSpots = d.sites.tried;
    }
    // What each big landing sent over, read once its ring has run past the furthest of it (a third of a second; the next landing is two seconds off).
    if (d.landed > seen) {
      seen = d.landed;
      due = d.last.big ? performance.now() + 400 : 0;
    }
    if (due !== 0 && performance.now() >= due) {
      due = 0;
      broken += d.last.broken;
      pebbles += d.last.pebbles;
    }
  }
  // Until the last of the dust and the glow has gone.
  await kit.until(() => !d.look.drawn, 12000);
  const after = await kit.calls(6);
  const stream = ctx.stream.stats();
  kit.pause(true);
  return { base: rest, before, calls, triangles, alive, capacity, drawnFrames, broken, pebbles, searchMs, searchSpots, dug: d.dug - dugBefore, stones: d.stones.live, failed: { ...d.sites.failed }, worstStep, worstLabel, visitWorst: stream.worstStep, visitWorstLabel: stream.worstLabel, restAfter: after.calls, drawnAfter: d.look.drawn, phase: d.phase };
}

/** Check 11: the view from a place's spawn, four ways, at rest and then with a rock's dust up. */
async function pageBusiest({ zone }) {
  const kit = window.__meteors;
  const Z = window.__zemanister;
  const d = kit.d('moon');
  const spawn = kit.ctx.worlds.current.zones.find((item) => item.id === zone).spawn;
  kit.pause(false);
  const views = [];
  for (let k = 0; k < 4; k++) {
    const heading = (spawn.heading ?? 0) + (k * Math.PI) / 2;
    await Z.teleport({ x: spawn.x, z: spawn.z, heading, surfaceY: spawn.surfaceY });
    // What stands round the spawn, and the camera behind the rover, before the view is counted.
    await kit.sleep(k === 0 ? 4200 : 1800);
    const rest = await kit.calls(30);
    // Fifteen metres ahead of the rover, forced: this is a place, and the rover was just put here.
    const struck = d.strike(spawn.x - Math.sin(heading) * 15, spawn.z - Math.cos(heading) * 15, { big: false, force: true });
    let calls = 0;
    let drawn = 0;
    const until = performance.now() + 5200;
    while (performance.now() < until) {
      await kit.frame();
      if (!d.look.drawn) {
        // The streak, the flash and the last of the dust have gone.
        if (drawn > 0) break;
        continue;
      }
      drawn++;
      calls = Math.max(calls, Z.renderStats().calls);
    }
    views.push({ heading, struck, rest: rest.calls, calls, drawn, thrown: d.last.bodies });
    d.settle();
  }
  return { zone, views };
}

/** Check 12, first half: three craters, and what stands where the ground moved. */
async function pageKeep({ world, count }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const dug = [];
  let spot = null;
  for (let n = 0; n < count; n++) {
    spot = await kit.ground(world);
    if (!spot) break;
    if (!(await kit.free(world))) return { error: `the time never came free (why "${d.why}")` };
    if (!d.strike(spot.site.x, spot.site.z, { big: true })) continue;
    if ((await kit.toLanding(d)) < 0) return { error: 'a rock never landed' };
    await kit.step(30, 6);
  }
  for (const bowl of d.fresh) dug.push({ ...bowl, height: ctx.terrain.heightAt(bowl.x, bowl.z) });
  // Long enough for the write (a quarter of a second after the last dig).
  await kit.step(60, 6);
  return { dug, storage: d.storage, key: window.localStorage.getItem('zemanister.craters.v1') };
}

/** Check 12, second half (and 13, 14): the ground as it was built from what was kept. */
async function pageKept({ world, dug }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const fresh = d.fresh.map((bowl) => ({ ...bowl, height: ctx.terrain.heightAt(bowl.x, bowl.z) }));
  let worst = 0;
  for (const bowl of dug ?? []) {
    const same = fresh.find((other) => Math.hypot(other.x - bowl.x, other.z - bowl.z) < 0.02);
    worst = Math.max(worst, same ? Math.abs(same.height - bowl.height) : Infinity);
  }
  // What stands within a bowl stands on it: pebbles as they are drawn, plants as they are rooted.
  let hung = 0;
  let stood = 0;
  const within = (x, z) => fresh.some((bowl) => Math.hypot(x - bowl.x, z - bowl.z) < 1.5 * bowl.radius);
  for (const bowl of fresh) {
    await kit.put(bowl.x + 18, bowl.z, 0, 120);
  }
  ctx.worlds.root(world).traverse((node) => {
    if (node.name !== 'scatter-rubble' || !node.isInstancedMesh) return;
    const array = node.instanceMatrix.array;
    for (let i = 0; i < node.instanceMatrix.count; i++) {
      const x = array[i * 16 + 12];
      const z = array[i * 16 + 14];
      if (array[i * 16 + 15] === 0 || !within(x, z)) continue;
      stood++;
      if (Math.abs(array[i * 16 + 13] - ctx.terrain.heightAt(x, z)) > 0.06) hung++;
    }
  });
  const plants = window.__zemanister.systems[`${world}:plants`];
  if (plants && typeof plants.forEach === 'function') {
    plants.forEach((_species, x, y, z) => {
      if (!within(x, z)) return;
      stood++;
      if (Math.abs(y - ctx.terrain.heightAt(x, z)) > 0.03) hung++;
    });
  }
  return { fresh, worst, stood, hung, key: window.localStorage.getItem('zemanister.craters.v1'), storage: d.storage };
}

/** Check 13: dig `first`, clear by `how`, dig `then`: what the store holds afterwards. */
async function pageForget({ world, first, how, then }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const digSome = async (count) => {
    let done = 0;
    for (let n = 0; n < count; n++) {
      const spot = await kit.ground(world);
      if (!spot || !(await kit.free(world))) break;
      if (!d.strike(spot.site.x, spot.site.z, { big: true })) continue;
      if ((await kit.toLanding(d)) < 0) break;
      await kit.step(60, 6);
      done++;
    }
    return done;
  };
  const before = await digSome(first);
  if (how === 'forget') d.forget();
  else if (how === 'records') ctx.activities.clearRecords();
  await kit.step(6, 6);
  const cleared = window.localStorage.getItem('zemanister.craters.v1');
  const after = await digSome(then);
  await kit.step(60, 6);
  return { before, after, cleared, key: window.localStorage.getItem('zemanister.craters.v1'), fresh: d.fresh.length };
}

/** Check 17: Mercury's showers, where the world lets solid things stand. */
async function pageMercury({ showers, ring }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d('mercury');
  const terrain = ctx.terrain.of('mercury');
  const c = terrain.center;
  const spot = await kit.ground('mercury');
  if (!spot) return { error: kit.noGround(' between the rays') };
  const sites = [];
  let far = 0;
  let begun = 0;
  for (let n = 0; n < showers; n++) {
    await kit.put(spot.rover.x, spot.rover.z, kit.headingTo(spot.rover, spot.site));
    if (!(await kit.free('mercury'))) break;
    if (!d.start({ seed: 40 + n })) continue;
    begun++;
    const seen = new Set();
    for (let i = 0; i < 600 && d.phase !== 'idle'; i++) {
      await kit.z.step(6);
      d.rocks.forEach((rock, index) => {
        if (!rock.big || seen.has(index)) return;
        if (rock.state === 'far') {
          seen.add(index);
          far++;
        } else if (rock.state === 'marked' || rock.state === 'falling') {
          seen.add(index);
          const reach = rock.radius * 2.1 * 1.06;
          const out = Math.hypot(rock.x - c.x, rock.z - c.z);
          sites.push({ out, reach, inRing: out - reach >= ring[0] && out + reach <= ring[1], shower: n });
        }
      });
    }
  }
  return { begun, sites, far, dug: d.dug, fresh: d.fresh.length };
}

/** Check 18: Mercury's run begun during a shower. */
async function pageDawn() {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d('mercury');
  const spot = await kit.ground('mercury');
  if (!spot) return { error: kit.noGround() };
  if (!(await kit.free('mercury'))) return { error: `the time never came free (why "${d.why}")` };
  if (!d.start({ seed: 3 })) return { error: `the shower was refused (why "${d.why}")` };
  await kit.step(420, 6);
  const dawn = window.__zemanister.systems['mercury:dawn'];
  let began = false;
  // What the shower was doing as the run began; then two steps on. (A rock is a shower's only while one is on: put away, it has none.)
  const live = () => (d.phase === 'idle' ? 0 : d.rocks.filter((rock) => rock.state === 'marked' || rock.state === 'falling').length);
  const before = { phase: d.phase, marked: live() };
  const placed = kit.tap(['rover:teleport']);
  if (dawn && dawn.debug && typeof dawn.debug.start === 'function') {
    dawn.debug.start();
    began = true;
  } else {
    const run = ctx.activities.defs.find((def) => def.id === 'mercury.dawn');
    if (run) {
      ctx.activities.start(run.id, { countdown: 3 });
      began = true;
    }
  }
  await kit.z.step(2);
  placed.stop();
  // (Asked now: a rover that stands still does not outrun the dawn for long.)
  const run = ctx.activities.current !== null;
  const phase = d.phase;
  const marked = live();
  const drawn = d.look.drawn;
  let later = 0;
  for (let i = 0; i < 120 && d.phase !== 'idle'; i++) {
    await kit.z.step(6);
    later = Math.max(later, live());
  }
  // And through the countdown and the first seconds of the run: nothing more is marked.
  let showers = d.showers;
  for (let i = 0; i < 60; i++) {
    await kit.z.step(6);
    later = Math.max(later, live());
  }
  showers = d.showers - showers;
  ctx.activities.cancel('meteors check');
  return { began, run, before, placed: placed.log.length > 0, phase, marked, drawn, later, showers, ended: d.phase === 'idle' };
}

/** Check 19: `count` craters, each driven through its middle on boost. */
async function pageDriveThrough({ world, count }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const Z = window.__zemanister;
  const d = kit.d(world);
  const rover = ctx.rover;
  const heard = kit.tap(['rover:respawn']);
  let dug = 0;
  let through = 0;
  let slowest = Infinity;
  let stopped = '';
  let refused = 0;
  let near = 0;
  // Twelve spots on one page: the thorough search (more than one site a place, a shorter line for the rover). A strike that is refused is tried elsewhere, a few times.
  for (let tries = 0; dug < count && tries < count + 6; tries++) {
    const spot = await kit.ground(world, true);
    if (!spot) {
      stopped = kit.noGround();
      break;
    }
    if (!(await kit.free(world))) {
      stopped = `the time never came free (why "${d.why}")`;
      break;
    }
    const was = d.dug;
    if (!d.strike(spot.site.x, spot.site.z, { big: true })) {
      refused++;
      stopped = `${refused} strikes were refused, the last because of "${d.test(spot.site.x, spot.site.z)}"`;
      // The next search begins a place further on.
      kit.groundAt++;
      continue;
    }
    stopped = '';
    if (Math.hypot(spot.rover.x - spot.site.x, spot.rover.z - spot.site.z) < 21) near++;
    if ((await kit.toLanding(d)) < 0) {
      stopped = 'a rock never landed';
      break;
    }
    // (Digging switches itself off for the visit after two digs of over 8 ms: `why` then says 'dig'.)
    if (d.dug === was) {
      stopped = `a rock landed and dug nothing (why "${d.why}", the last dig ${d.last.digMs.toFixed(1)} ms)`;
      break;
    }
    dug++;
    await kit.step(180, 6);
    // From where it stood, through the middle and 20 m on.
    const span = Math.hypot(spot.site.x - spot.rover.x, spot.site.z - spot.rover.z);
    const goal = { x: spot.site.x + ((spot.site.x - spot.rover.x) / span) * 20, z: spot.site.z + ((spot.site.z - spot.rover.z) / span) * 20 };
    await kit.put(spot.rover.x, spot.rover.z, kit.headingTo(spot.rover, spot.site), 60);
    let crossed = false;
    for (let i = 0; i < 300; i++) {
      const left = kit.steerAt(goal, 40, true);
      await kit.z.step(2);
      if (Math.hypot(rover.position.x - spot.site.x, rover.position.z - spot.site.z) < 1.5) crossed = true;
      if (crossed) slowest = Math.min(slowest, Math.hypot(rover.velocity.x, rover.velocity.z));
      if (left < 3) break;
    }
    kit.drive();
    if (crossed) through++;
    await kit.step(120, 6);
  }
  if (dug < count && !stopped) stopped = `${refused} strikes were refused in ${count + 6} tries`;
  heard.stop();
  return { dug, through, stopped: dug < count ? stopped : '', refused, near, slowest: Number.isFinite(slowest) ? slowest : null, respawns: heard.log.map((entry) => entry.payload.cause), failures: Z.failures.slice(), upright: kit.upright() };
}

/** Check 20: the plants' cells before and after a dig. */
async function pagePlants({ world }) {
  const kit = window.__meteors;
  const d = kit.d(world);
  const plants = window.__zemanister.systems[`${world}:plants`];
  if (!plants || typeof plants.digest !== 'function') return { missing: true };
  const spot = await kit.ground(world);
  if (!spot) return { error: kit.noGround() };
  if (!(await kit.free(world))) return { error: `the time never came free (why "${d.why}")` };
  // The cells round the rover are still being planted for a while after it is put somewhere (a held cell is in the digest only once it is whole): wait until two readings a second apart are the same, so that a cell which is finished DURING the fall is not taken for one the dig changed.
  let before = plants.digest();
  let settled = false;
  for (let i = 0; i < 20 && !settled; i++) {
    await kit.step(60, 6);
    const now = plants.digest();
    settled = JSON.stringify(now) === JSON.stringify(before);
    before = now;
  }
  if (!d.strike(spot.site.x, spot.site.z, { big: true })) return { error: 'the strike was refused' };
  if ((await kit.toLanding(d)) < 0) return { error: 'the rock never landed' };
  await kit.step(60, 6);
  // Cell by cell: one that was held at both moments must be the cell it was. One built or let go meanwhile is counted, not compared.
  const after = plants.digest();
  let held = 0;
  let changed = 0;
  let gone = 0;
  let fresh = 0;
  const which = [];
  for (const [cell, number] of Object.entries(before)) {
    if (!(cell in after)) gone++;
    else {
      held++;
      if (after[cell] !== number) {
        changed++;
        if (which.length < 6) which.push(cell);
      }
    }
  }
  for (const cell of Object.keys(after)) if (!(cell in before)) fresh++;
  // The cells the bowl's ground lies in are among them only if they were held: how far the nearest plant of all stands from the middle.
  let nearest = Infinity;
  plants.forEach((_species, x, _y, z) => {
    nearest = Math.min(nearest, Math.hypot(x - spot.site.x, z - spot.site.z));
  });
  return { settled, held, changed, gone, fresh, which, cells: Object.keys(after).length, nearest: Number.isFinite(nearest) ? nearest : null, radius: d.last.radius, dug: d.last.dug };
}

/** Check 25, second half: what a visitor has planted bars a crater. One plant stood by hand on open ground: `test` must say so, a strike there must be refused, and with the plant taken away again the ground is open as it was. */
async function pagePlanted({ world }) {
  const kit = window.__meteors;
  const d = kit.d(world);
  const plants = window.__zemanister.systems[`${world}:plants`];
  if (!plants || typeof plants.standBy !== 'function' || !plants.species || plants.species.length === 0) return { missing: true };
  const spot = await kit.ground(world);
  if (!spot) return { error: kit.noGround() };
  if (!(await kit.free(world))) return { error: `the time never came free (why "${d.why}")` };
  const { x, z } = spot.site;
  const open = d.test(x, z);
  // The smallest of the world's species (the list has the big ones first), a metre from the middle: well inside 1.5 R + 0.5 m.
  const species = plants.species[plants.species.length - 1];
  const stood = plants.standBy(species.id, { x: x + 1, z, size: 1 });
  if (!stood) return { error: `"${species.id}" could not be stood by hand` };
  await kit.step(6, 6);
  const barred = d.test(x, z);
  const dug = d.dug;
  const struck = d.strike(x, z, { big: true });
  if (struck) await kit.toLanding(d);
  stood.remove();
  await kit.step(6, 6);
  return { species: species.id, open, barred, struck, dug: d.dug - dug, again: d.test(x, z) };
}

/** Check 21: Mercury taken down after a shower. */
async function pageUnload() {
  const kit = window.__meteors;
  const Z = window.__zemanister;
  const d = kit.d('mercury');
  const spot = await kit.ground('mercury');
  if (!spot) return { error: kit.noGround() };
  if (!(await kit.free('mercury'))) return { error: `the time never came free (why "${d.why}")` };
  if (!d.strike(spot.site.x, spot.site.z, { big: true })) return { error: 'the strike was refused' };
  if ((await kit.toLanding(d)) < 0) return { error: 'the rock never landed' };
  await kit.step(120, 6);
  const stones = d.stones.live;
  kit.pause(false);
  await Z.teleport('landing');
  await kit.sleep(4000);
  const report = Z.unload('mercury');
  return { stones, ok: report.ok, left: report.left, before: report.before, after: report.after, gone: !Z.systems['mercury:meteors'] };
}

/** Check 22: the last one-shot after a landing. */
async function pageSound({ world }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const spot = await kit.ground(world);
  if (!spot) return { error: kit.noGround() };
  if (!(await kit.free(world))) return { error: `the time never came free (why "${d.why}")` };
  // A one-shot is refused while the game is paused: this one runs.
  kit.pause(false);
  if (!d.strike(spot.site.x, spot.site.z, { big: false, force: true })) return { error: 'the strike was refused' };
  const was = d.landed;
  const landed = await kit.until(() => d.landed > was, 6000);
  // Read in the frame the landing is seen in: a moment later any knock or chirp of the world's would be the last one-shot.
  const info = typeof ctx.audio.debugInfo === 'function' ? ctx.audio.debugInfo() : null;
  kit.pause(true);
  return { landed, last: info ? info.lastSfx : null, muted: info ? info.muted : null, unlocked: info ? info.unlocked : null, state: info ? info.state : null };
}

/** Check 23: one road, driven end to end and back until a shower has begun and ended, or the time is up. */
async function pageRoad({ world, points, seconds }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d(world);
  const zones = ctx.worlds.current.zones;
  await kit.put(points[0].x, points[0].z, kit.headingTo(points[0], points[1]), 60);
  const showers = d.showers;
  const dug = d.dug;
  const was = { ...d.sites.failed };
  let target = 1;
  let way = 1;
  let began = null;
  let ended = null;
  let withSite = null;
  let nearPlace = Infinity;
  const whys = new Set();
  const log = [];
  let travelled = 0;
  let last = { x: ctx.rover.position.x, z: ctx.rover.position.z };
  let logAt = 0;
  for (let i = 0; i < seconds * 20; i++) {
    const left = kit.steerAt(points[target], 5);
    if (left < 4) {
      if (target + way < 0 || target + way >= points.length) way = -way;
      target += way;
    }
    await kit.z.step(3);
    const p = ctx.rover.position;
    travelled += Math.hypot(p.x - last.x, p.z - last.z);
    last = { x: p.x, z: p.z };
    if (travelled - logAt >= 10) {
      logAt = travelled;
      whys.add(d.why);
      log.push({ at: Math.round(travelled), why: d.why, big: d.sites.big, passed: d.sites.passed, tried: d.sites.tried });
    }
    if (began === null && d.showers > showers) {
      began = i / 20;
      withSite = d.sites.big > 0 || d.rocks.some((rock) => rock.big && rock.state === 'marked');
    }
    for (const rock of d.rocks) {
      if (rock.state !== 'marked' && rock.state !== 'falling' && rock.state !== 'landed') continue;
      for (const zone of zones) nearPlace = Math.min(nearPlace, Math.hypot(rock.x - zone.center[0], rock.z - zone.center[1]) - zone.radius);
    }
    if (began !== null && d.phase === 'idle') {
      ended = i / 20;
      break;
    }
  }
  kit.drive();
  // What every spot the searches tried along this road failed by.
  const failed = {};
  for (const [rule, count] of Object.entries(d.sites.failed)) failed[rule] = count - (was[rule] ?? 0);
  return { began, ended, withSite, dug: d.dug - dug, failed, nearPlace: Number.isFinite(nearPlace) ? nearPlace : null, whys: [...whys], log: log.slice(0, 40), states: d.rocks.map((rock) => `${rock.big ? 'B' : 's'}:${rock.state}`) };
}

/** The roads of the world the rover is on, as their control points; on Mercury the Rim Run, two rays and a line across the dial. */
function pageRoads({ world }) {
  const ctx = window.__meteors.ctx;
  const def = ctx.worlds.current;
  const roads = def.roads.map((road) => ({ id: road.id, points: road.points.map(([x, z]) => ({ x, z })) }));
  if (world !== 'mercury') return roads;
  const rays = roads.filter((road) => /ray/.test(road.id)).slice(0, 2);
  const rim = roads.filter((road) => /rim/.test(road.id)).slice(0, 1);
  const [cx, cz] = def.center;
  return [...rim, ...rays, { id: 'the dial', points: [{ x: cx - 50, z: cz }, { x: cx - 20, z: cz + 40 }, { x: cx + 20, z: cz + 40 }, { x: cx + 50, z: cz }] }];
}

/** Check 24: the meteorite and what it throws; then the bowl driven through. */
async function pageStones({ world }) {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const Z = window.__zemanister;
  const d = kit.d(world);
  const rover = ctx.rover;
  const spot = await kit.ground(world);
  if (!spot) return { error: kit.noGround() };
  if (!(await kit.free(world))) return { error: `the time never came free (why "${d.why}")` };
  await kit.step(30, 6);
  const rest = Z.renderStats().calls;
  const before = new Set(kit.bodies().map((body) => body.handle));
  if (!d.strike(spot.site.x, spot.site.z, { big: true })) return { error: `the strike was refused ("${d.test(spot.site.x, spot.site.z)}")` };
  const radius = d.rocks[d.rocks.length - 1].radius;
  if ((await kit.toLanding(d)) < 0) return { error: 'the rock never landed' };
  const left = d.last.stones;
  // Six seconds: they have come to rest. Then until the dust and the ember have gone.
  await kit.step(360, 6);
  // What the blast sent over lies about as the world draws a rammed one: counted, so that it is not taken for the stones'.
  const broken = d.last.broken;
  const stones = kit.bodies().filter((body) => !before.has(body.handle));
  const lying = stones.map((body) => ({ out: Math.hypot(body.x - spot.site.x, body.z - spot.site.z), above: body.y - ctx.terrain.heightAt(body.x, body.z), asleep: body.asleep }));
  await kit.stepUntil(() => !d.look.drawn, 900, 6);
  await kit.step(12, 6);
  const calls = Z.renderStats().calls;
  // INTO the bowl at about 4 m/s, at the meteorite. (At 10 m/s, as the plan has it, a rover in this gravity is in the air from the lip to past the middle of a bowl six metres wide and its hull passes over the stone on the floor: see the header, 24.)
  const meteorite = stones.slice().sort((a, b) => Math.hypot(a.x - spot.site.x, a.z - spot.site.z) - Math.hypot(b.x - spot.site.x, b.z - spot.site.z))[0];
  const span = Math.hypot(spot.site.x - spot.rover.x, spot.site.z - spot.rover.z);
  const aim = meteorite ?? spot.site;
  // The line that is clear of solid things (see `stand`) runs both ways through the site: 42 m on the side the rover stood, 21 m beyond. Come in from the side on which fewer of the stones thrown out lie in the way.
  const ux = (spot.rover.x - spot.site.x) / span;
  const uz = (spot.rover.z - spot.site.z) / span;
  const inWay = (side) =>
    stones.filter((body) => {
      if (body === meteorite) return false;
      const dx = body.x - aim.x;
      const dz = body.z - aim.z;
      const along = (dx * ux + dz * uz) * side;
      return along > 0 && along < 25 && Math.abs(dx * uz - dz * ux) < 2.4;
    }).length;
  const side = inWay(1) <= inWay(-1) ? 1 : -1;
  const from = { x: aim.x + ux * side * (side === 1 ? 24 : 20), z: aim.z + uz * side * (side === 1 ? 24 : 20) };
  const goal = { x: aim.x - ux * side * 20, z: aim.z - uz * side * 20 };
  await kit.put(from.x, from.z, kit.headingTo(from, aim), 60);
  const stone = meteorite ? ctx.physics.world.getRigidBody(meteorite.handle) : null;
  let fastest = 0;
  let slowestAfter = Infinity;
  let hit = false;
  // The stone's share of the rover's speed: what the rover had two steps before the stone first moved, less its least in the quarter second after.
  let went = null;
  let least = Infinity;
  let since = -1;
  let last = 0;
  let knocked = 0;
  for (let i = 0; i < 400; i++) {
    const to = kit.steerAt(goal, 4);
    await kit.z.step(2);
    const speed = Math.hypot(rover.velocity.x, rover.velocity.z);
    const near = Math.hypot(rover.position.x - aim.x, rover.position.z - aim.z);
    if (near > 6 && !hit) fastest = Math.max(fastest, speed);
    if (near < 2.5) hit = true;
    if (hit && near < 8) slowestAfter = Math.min(slowestAfter, speed);
    if (stone) {
      const at = stone.translation();
      // How far it was knocked is the MOST it was from where it lay: in a bowl a stone knocked up the wall rolls back to the
      // floor, and the heavier the world the sooner (Mercury: 0.10 m from its place a second on, though the rover lost 0.74 m/s to it).
      knocked = Math.max(knocked, Math.hypot(at.x - meteorite.x, at.z - meteorite.z));
      if (since < 0 && Math.hypot(at.x - meteorite.x, at.y - meteorite.y, at.z - meteorite.z) > 0.02) {
        since = 0;
        went = last;
      }
    }
    if (since >= 0 && since < 8) {
      least = Math.min(least, speed);
      since++;
    }
    last = speed;
    if (to < 3) break;
  }
  kit.drive();
  // A second more, the stone still watched: what it is knocked by may be the rover's tail.
  for (let i = 0; i < 10; i++) {
    await kit.step(6, 6);
    if (stone) {
      const at = stone.translation();
      knocked = Math.max(knocked, Math.hypot(at.x - meteorite.x, at.z - meteorite.z));
    }
  }
  let moved = null;
  let lies = null;
  if (meteorite) {
    const now = kit.bodies().find((body) => body.handle === meteorite.handle);
    lies = now ? Math.hypot(now.x - meteorite.x, now.z - meteorite.z) : null;
    moved = now ? Math.max(knocked, lies) : null;
  }
  return { left, live: d.stones.live, capacity: d.stones.capacity, radius, lying, rest, calls, broken, hit, fastest, slowestAfter: Number.isFinite(slowestAfter) ? slowestAfter : null, moved, lies, lost: went === null ? null : went - least, inWay: inWay(side), upright: kit.upright() };
}

/** Check 25: the rover on the ship's lift with the wait run out. */
async function pageRamp() {
  const kit = window.__meteors;
  const ctx = kit.ctx;
  const d = kit.d('moon');
  const flight = window.__zemanister.systems.flight;
  const pad = ctx.worlds.current.zones.find((zone) => zone.id === ctx.worlds.current.port) ?? ctx.worlds.current.zones[0];
  // Beside the ship, then aboard it by the flight's own debug (`board`: it puts the rover on the ship's deck).
  await kit.put(pad.center[0], pad.center[1] + 9, 0, 120);
  const boarded = Boolean(flight && flight.debug && typeof flight.debug.board === 'function' && flight.debug.board());
  const busy = await kit.stepUntil(() => ctx.flight && ctx.flight.busy, boarded ? 120 : 900, 6);
  const wait0 = d.wait;
  // Twenty-six seconds: past the twenty that follow a placement, in which the wait stands anyway, and past the five the wait is with ?meteors=now.
  await kit.step(1560, 30);
  return { busy: busy >= 0 && Boolean(ctx.flight && ctx.flight.busy), boarded, flight: Boolean(flight), why: d.why, wait: [wait0, d.wait], phase: d.phase, showers: d.showers };
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('meteors.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`meteors.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('meteors.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`meteors.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!MOON_BUDGET[tier]) {
  console.error(`meteors.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('meteors.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));
const showersWanted = Math.max(1, Number(arg('showers', '8')) || 8);
const basePath = arg('base', null);
let base = null;
if (basePath) {
  try {
    base = JSON.parse(readFileSync(basePath, 'utf8'));
  } catch (error) {
    console.error(`meteors.mjs: --base ${basePath} could not be read (${error.message})`);
    process.exit(2);
  }
}

const num = (value, digits = 2) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : String(value));
const between = (value, range) => typeof value === 'number' && value >= range[0] && value <= range[1];
/** `d.sites.failed` in words: every spot the searches of a page tried, by the first rule that failed it. */
const tally = (failed) => {
  const total = Object.values(failed).reduce((sum, count) => sum + count, 0);
  if (total === 0) return 'no search has run';
  const shares = Object.entries(failed)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([rule, count]) => `${rule} ${num((100 * count) / total, 1)} %`);
  return `${total} spots tried: ${shares.join(', ')}`;
};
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
/** What a page function answered: its error is a failed check, and nothing more is judged of it. */
const failed = (group, name, got) => {
  if (!got || !got.error) return false;
  add(group, name, false, got.error);
  return true;
};

console.log('[meteors] Headless Chrome has no real GPU: what is judged is where things are, what is drawn, what the rover is given and what is kept, not GPU time.');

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

/** A page of its own; with `context`, in a profile that is already there (its storage is kept). */
async function open(params = {}, context = null) {
  const own = context ?? (await browser.newContext({ viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 }));
  if (!context) await own.addInitScript(installKit);
  const page = await own.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));
  const url = new URL(baseUrl);
  url.searchParams.set('autostart', '1');
  url.searchParams.set('mute', '1');
  url.searchParams.set('q', tier);
  url.searchParams.set('rocket', '3');
  // The seed's offer is in focus wherever a rover rests on soil: it is not what these checks are about.
  url.searchParams.set('mark', '0');
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  return { context: own, page };
}

/** The rover on `world` with its shower to drive, the game paused; or the script has failed. */
async function settle(page, world = 'moon', needShower = true) {
  const got = await within(page.evaluate(pageSettle, { world, zone: FIRST[world], ms: timeout }), timeout + 40000, `arriving on ${world}`);
  if (got.error) throw new Error(got.error);
  if (needShower && !got.shower) throw new Error(`there is no "${world}:meteors" among the systems (failures: ${got.failures.join('; ') || 'none'})`);
  return got;
}

/** A page on `world`, settled, for one group. */
async function ready(world, params = {}) {
  const opened = await open(params);
  await settle(opened.page, world);
  return opened;
}

const worlds = ['moon', 'mercury'];

try {
  /* ------------------------------------------------------------------ tiles */
  if (only.includes('tiles')) {
    console.log('\ntiles (check 1)');
    for (const world of ['moon', 'mars', 'mercury']) {
      const { context, page } = await open({ meteors: '0' });
      await page.waitForTimeout(4000);
      const got = await within(page.evaluate(pageDigest, { world, zone: FIRST[world] }), timeout + 30000, `the tiles of ${world}`);
      record[`tiles:${world}`] = got;
      if (got.missing) add('tiles', `${world}: its ground`, false, 'the ground was not there to be read');
      else {
        const was = base && base[tier] && base[tier][`${world}Tiles`] ? base[tier][`${world}Tiles`].list : null;
        const vertices = got.list.reduce((sum, tile) => sum + tile.v, 0);
        const indices = got.list.reduce((sum, tile) => sum + tile.i, 0);
        if (!was) add('tiles', `${world}: every tile`, null, `${got.list.length} tiles, ${vertices} vertices, ${indices} indices: no --base to hold them against`);
        else {
          const differ = [];
          for (let i = 0; i < Math.max(was.length, got.list.length); i++) {
            const a = was[i];
            const b = got.list[i];
            if (!a || !b || a.v !== b.v || a.i !== b.i || a.sp !== b.sp || a.si !== b.si) differ.push(i);
          }
          add('tiles', `${world}: every tile`, differ.length === 0, differ.length === 0 ? `${got.list.length} tiles, ${vertices} vertices, ${indices} indices: identical to before the cutter was moved` : `${differ.length} of ${got.list.length} tiles differ (the first: ${differ.slice(0, 6).join(', ')})`);
        }
      }
      await context.close();
    }
    add('tiles', 'the Moon: its build time', null, 'not in the measurement of step 0: read terrainStats() by hand if a tile is suspected of being cut twice');
  }

  /* ------------------------------------------------------------------- boot */
  if (only.includes('boot')) {
    console.log('\nboot (check 2)');
    const withIt = await ready('moon');
    const got = await within(withIt.page.evaluate(pageBoot, { world: 'moon' }), 60000, 'the Moon at boot');
    await withIt.context.close();
    const without = await open({ skip: 'moon:meteors' });
    await settle(without.page, 'moon', false);
    const bare = await within(without.page.evaluate(pageBoot, { world: 'moon' }), 60000, 'the Moon without its showers');
    await without.context.close();
    record.boot = { got, bare };
    add('boot', 'built before the rover', got.there && !got.failures.some((line) => /meteors/.test(line)), got.there ? `the debug object is there; ${got.failures.length} failures in all` : `no shower; failures: ${got.failures.join('; ') || 'none'}`);
    add('boot', 'idle, its first wait', got.phase === 'idle' && between(got.wait, [80, 160]), `phase "${got.phase}", ${num(got.wait, 0)} s of free time to the first shower (120 to 160 when the page opens; it has run a little since)`);
    add('boot', 'nothing drawn', got.drawn === false, `look.drawn ${got.drawn}`);
    add('boot', 'no draw call at rest', got.calls === bare.calls, `${got.calls} with the shower installed, ${bare.calls} with ?skip=moon:meteors`);
  }

  /* -------------------------------------------------------------------- dig */
  if (only.includes('dig')) {
    console.log('\ndig (check 3)');
    for (const world of worlds) {
      const { context, page } = await ready(world);
      const got = await within(page.evaluate(pageDig, { world }), 240000, `a crater on ${world}`);
      record[`dig:${world}`] = got;
      if (!failed('dig', `${world}: a crater`, got)) {
        const depth = got.last.depth;
        add('dig', `${world}: dug`, got.last.dug === true && got.dug === 1 && got.fresh === 1 && between(got.last.tiles, [1, 4]), `dug ${got.last.dug}, ${got.last.tiles} tiles cut again, radius ${num(got.radius)} m, depth ${num(depth)} m, ${got.steps} steps from the mark`);
        add('dig', `${world}: the bowl`, between(got.lowered, [0.55 * depth, 1.02 * depth + 0.02]), `the grid vertex nearest its middle went down ${num(got.lowered)} m (the depth is ${num(depth)}; judged at the grid, see the header)`);
        add('dig', `${world}: the lip`, between(got.raised, [0.05, 0.5]), `${num(got.raised)} m over what stood there, at the most, round the lip`);
        const agree = got.agree;
        const missed = agree ? agree.rays.filter((one) => one.ray === null).length : 0;
        const rayOff = agree && missed === 0 ? Math.max(...agree.rays.map((one) => Math.abs(one.ray - one.lookup))) : null;
        const tileOff = agree ? Math.abs(agree.lookup - agree.vertex) : null;
        add(
          'dig',
          `${world}: lookup, ray, tile`,
          rayOff !== null && rayOff <= 0.03 && tileOff <= 0.03 && agree.off < 0.05,
          agree
            ? `at the grid vertex that went down most the lookup says ${num(agree.lookup, 3)} and the drawn vertex ${num(agree.vertex, 3)} (${num(agree.off, 3)} m from it); of four rays 0.47 m round it ${missed > 0 ? `${missed} found no ground` : `the furthest from the lookup where it falls is ${num(rayOff, 4)} m off`} (0.03)${agree.atVertex === null ? '; a ray through the vertex itself finds nothing, as on any ground (not judged: see the header, 3)' : ''}`
            : 'no vertex of the grid went down',
        );
        add('dig', `${world}: the wheels`, got.lostGround === 0, `${got.lostGround} steps without the ground, from the mark to two steps after the dig`);
        add('dig', `${world}: the hush`, got.woken === 0 && got.moved === 0, `${got.slept} bodies slept beyond the blast's 12 m: ${got.woken} awake two steps after the dig, ${got.moved} moved by a millimetre; ${got.near} slept nearer (${got.last.bodies} were thrown, before the dig); the dig held ${got.last.hushed} (those of its own world)`);
        // The processor's time, no GPU in it. Up to 6 ms is what the plan reckoned; over the game's own 8 (METEORS.digSlow: two such digs switch digging off for the visit) it fails; between the two it is flagged for a person, as the plan asks.
        const cost = got.last.digMs;
        add('dig', `${world}: what it cost`, cost <= 6 ? true : cost > DIG_SLOW ? false : null, `${num(cost, 2)} ms${cost > DIG_SLOW ? ` (over the ${DIG_SLOW} ms that count against digging: two such switch it off for the visit)` : cost > 6 ? ` (OVER 6: look at it; a dig over ${DIG_SLOW} counts against digging)` : ''}`);
      }
      await context.close();
    }
  }

  /* ------------------------------------------------------------------- seam */
  if (only.includes('seam')) {
    console.log('\nseam (a crater on the corner of four tiles)');
    const { context, page } = await ready('moon');
    const got = await within(page.evaluate(pageSeam, { world: 'moon' }), 240000, 'the corner');
    record.seam = got;
    if (!failed('seam', 'a crater on a corner', got)) {
      add('seam', 'four tiles cut again', got.tiles === 4 && got.last.tiles === 4, `${got.tiles} tiles meet at (${num(got.corner.x, 1)}, ${num(got.corner.z, 1)})${got.forced ? ', forced' : ''}; the dig cut ${got.last.tiles}`);
      add('seam', 'no crack', got.borders >= 4 && got.cracks === 0, `${got.borders} borders, ${got.vertices} vertices along them within the reach: ${got.cracks} drawn by one tile and not by the other`);
    }
    await context.close();
  }

  /* ------------------------------------------------------------------ throw */
  if (only.includes('throw')) {
    console.log('\nthrow (check 4)');
    for (const world of worlds) {
      const { context, page } = await ready(world, { craters: '0' });
      const spot = await within(page.evaluate(async (id) => window.__meteors.ground(id), world), 240000, 'open ground');
      if (!spot) {
        add('throw', `${world}: open ground`, false, await page.evaluate(() => window.__meteors.noGround()));
        await context.close();
        continue;
      }
      record[`throw:${world}`] = {};
      for (const distance of [12.05, 14, 16, 20, 30]) {
        const got = await within(page.evaluate(pageThrow, { world, distance, spot }), 120000, `a landing ${distance} m off`);
        record[`throw:${world}`][distance] = got;
        const name = `${world}: ${Math.round(distance)} m`;
        if (failed('throw', name, got)) continue;
        const band = THROWN[world][Math.round(distance)];
        if (band) {
          add('throw', `${name}, thrown`, between(got.up, band.up) && between(got.out, band.out), `${num(got.up)} m/s up (${band.up.join(' to ')}), ${num(got.out)} out (${band.out.join(' to ')}) when the blow ends; off its wheels ${num(got.airborne)} s, ${num(got.rose)} m up`);
          if (Math.round(distance) === 12) {
            add('throw', `${name}, off its wheels`, between(got.airborne, AIRBORNE[world]) && got.upright > 0.9, `${num(got.airborne)} s (${AIRBORNE[world].join(' to ')}); upright ${num(got.upright)} three seconds on`);
            // The rig shows trauma squared: 0.74 asked at 12 m is some 0.6 degrees. Read off the camera itself, so that the calm check's "never" below is not an empty reading.
            add('throw', `${name}, the shake`, got.view === 'chase' ? got.last.shake > 0.6 && got.roll > 0.002 : null, got.view === 'chase' ? `asked ${num(got.last.shake)} of the rig; the view stood up to ${num((got.roll * 180) / Math.PI, 2)}° off the level` : `the view was "${got.view}", not the chase view: not judged`);
          }
        } else if (Math.round(distance) === 20) {
          add('throw', `${name}, standing`, got.slid < 0.1 && between(got.rose, [0.02, 0.12]), `moved ${num(got.slid, 3)} m along the ground (the parking hold: under 0.1), rose ${num(got.rose, 3)} m on its springs (0.02 to 0.12)`);
        } else {
          add('throw', `${name}, the bob`, got.slid < 0.1 && got.airborne === 0, `moved ${num(got.slid, 3)} m, off its wheels ${num(got.airborne)} s, rose ${num(got.rose, 3)} m`);
        }
        add('throw', `${name}, the law`, got.peak <= 38 && (got.law < 0.5 || Math.abs(got.peak - got.law) <= 0.05 * got.law + 0.2), `rover.push peaked at ${num(got.peak, 1)} m/s²; d.kick says ${num(got.law, 1)} (${num(got.lawOut, 1)} out, ${num(got.lawUp, 1)} up)`);
      }
      const moving = await within(page.evaluate(pageThrowMoving, { world, spot }), 120000, 'a landing beside a rover under way');
      record[`throw:${world}`].moving = moving;
      if (moving.error) add('throw', `${world}: 20 m, under way`, null, moving.error);
      else {
        // What is certain of it: the blow pushes the rover AWAY, and by no more than the law gives in its 0.3 s (1.62 m/s at 20 m). How much of that the tyres take back was reckoned (0.8 to 1.8 left) and is reported.
        const gave = moving.sideways - moving.drift;
        // MEASURED (third run): the tyres of both worlds hold far more sideways than this blow pushes (the Moon's 1.75 x 7.5 and
        // Mercury's 1.6 x 9 m/s² against 5.4), so a rover under way is not slid outward as the plan reckoned: its line is bent by
        // a turn of the nose, about a degree either way (the Moon read +0.45 m/s with the nose 1.7° away, Mercury -0.41 with it
        // 0.9° towards). What is held: the blow is FELT (the line changes by over 0.2 m/s) and gives no more than the law's.
        add('throw', `${world}: 20 m, under way`, Math.abs(gave) > 0.2 && Math.abs(gave) <= moving.law + 0.2, `the blow changed its speed across its line by ${num(gave)} m/s (felt: over 0.2 either way, positive away from the landing; no more than the law's ${num(moving.law)}): ${num(moving.drift)} m/s before the ring reached it, ${num(moving.sideways)} when the blow ended, ${num(moving.nearest, 1)} m from the landing at the nearest; its nose turned ${num(moving.turned, 1)}° towards the landing in the blow, at ${num(moving.speedBefore, 1)} m/s, off its wheels on ${moving.aloft} of 90 steps`);
      }
      await context.close();
    }
  }

  /* ------------------------------------------------------------------- calm */
  if (only.includes('calm')) {
    console.log('\ncalm (check 5)');
    const { context, page } = await ready('moon', { motion: 'reduced', craters: '0' });
    const spot = await within(page.evaluate(async (id) => window.__meteors.ground(id), 'moon'), 240000, 'open ground');
    if (!spot) add('calm', 'open ground', false, await page.evaluate(() => window.__meteors.noGround()));
    else {
      const got = await within(page.evaluate(pageThrow, { world: 'moon', distance: 12.05, spot }), 120000, 'a calm landing');
      record.calm = got;
      if (!failed('calm', 'reduced motion at 12 m', got)) {
        add('calm', 'half the blow', between(got.out, [2.4, 3.4]) && got.up < 1.5, `${num(got.out)} m/s outward (2.4 to 3.4), ${num(got.up)} up (under 1.5)`);
        add('calm', 'three seconds of warning', Math.abs(got.mark - 180) <= 3, `${got.mark} steps from the mark to the landing (180)`);
        add('calm', 'the shake', got.view === 'chase' ? got.roll < 0.0001 : null, got.view === 'chase' ? `asked ${num(got.last.shake)} of the rig, which refuses it with reduced motion: the view never stood off the level (${num((got.roll * 180) / Math.PI, 4)}° at the most; with motion the same landing shows over 0.1°: throw, 12 m)` : `the view was "${got.view}", not the chase view: not judged`);
      }
    }
    await context.close();
  }

  /* -------------------------------------------------------------------- aim */
  if (only.includes('aim')) {
    console.log('\naim (check 6)');
    for (const world of worlds) {
      for (const mode of ['standing', 'throttle', 'boost']) {
        const all = [];
        /** The showers begun 14.5 m from fresh open ground (a rover that stands): judged for "felt" alone. */
        const beside = [];
        let hung = 0;
        let pebbles = 0;
        let plants = 0;
        let said = null;
        let meshes = null;
        let rubble = null;
        let error = null;
        for (let done = 0; done < showersWanted && !error; done += 4) {
          const { context, page } = await ready(world);
          const got = await within(page.evaluate(pageAim, { world, showers: Math.min(4, showersWanted - done), seed: 100 + done, mode }), 900000, `showers on ${world}, ${mode}`);
          record[`aim:${world}:${mode}:${done}`] = got;
          if (got.error) error = got.error;
          all.push(...(got.showers ?? []));
          beside.push(...(got.close ?? []));
          hung += got.hung ?? 0;
          pebbles += got.pebbles ?? 0;
          plants += got.plants ?? 0;
          if (got.failed) said = got.failed;
          meshes = got.meshes;
          rubble = got.rubble;
          await context.close();
        }
        const name = `${world}, ${mode}`;
        if (error) {
          add('aim', name, false, error);
          continue;
        }
        const began = all.filter((shower) => !shower.refused);
        const big = began.flatMap((shower) => shower.rocks.filter((rock) => rock.big && !rock.far));
        const landed = big.filter((rock) => rock.landed);
        add('aim', `${name}: begun`, began.length === all.length && began.every((shower) => shower.ended), `${began.length} of ${all.length} showers began and ended; ${big.length} big rocks marked, ${landed.length} landed, ${began.flatMap((shower) => shower.rocks.filter((rock) => rock.big && rock.far)).length} beyond the horizon`);
        const close = big.filter((rock) => rock.fromRover < AIM.rover - 0.01 || rock.fromAhead < AIM.rover - 0.01);
        add('aim', `${name}: never on the rover`, close.length === 0, close.length === 0 ? `no big rock marked within ${AIM.rover} m of the rover or of where it will be` : `${close.length} marked nearer`);
        const onLine = landed.filter((rock) => rock.nearest < AIM.off - 0.5);
        add('aim', `${name}: never on its line`, mode === 'standing' ? onLine.length === 0 : null, `${onLine.length} big rocks came within ${AIM.off} m of the rover before they landed${mode === 'standing' ? '' : ' (a rover that is steered round does not hold a straight line: reported)'}`);
        const rings = big.filter((rock) => rock.over > 0.001);
        add('aim', `${name}: the ring clear`, rings.length === 0, `${rings.length} rings with sampled ground above them`);
        const camp = big.filter((rock) => rock.camp !== null && rock.camp < rock.radius * FRESH.reach * (1 + FRESH.wobble) + 2);
        add('aim', `${name}: off the settlement`, camp.length === 0, `${camp.length} big sites within the reach and 2 m of its disc`);
        // (With the showers begun 14.5 m from fresh open ground, for a rover that stands: see pageAim.)
        const near = [...began, ...beside].filter((shower) => shower.rocks.some((rock) => rock.big && rock.landed && rock.distance <= 16));
        const could = [...began, ...beside].filter((shower) => shower.rocks.some((rock) => rock.big && !rock.far && rock.aimed <= 16));
        add('aim', `${name}: felt`, could.length === 0 ? null : near.length >= 0.8 * could.length, `a big rock within 16 m of the rover at its landing in ${near.length} of the ${could.length} showers that had one aimed within 16 m (80 %)${mode === 'standing' ? `; ${beside.length} showers more were begun 14.5 m from fresh open ground, where the first big rock is aimed` : could.length === 0 ? ': no big rock was aimed that near, not judged' : ''}`);
        const seen = landed.filter((rock) => rock.seen);
        add('aim', `${name}: in frame`, landed.length === 0 ? null : seen.length >= 0.7 * landed.length, `${seen.length} of ${landed.length} big landings in the camera's frame (70 % at 16:9); the pool passed ${began.map((shower) => `${shower.passed}/${shower.tried}`).join(', ')}`);
        add('aim', `${name}: nothing left hanging`, hung === 0, `${pebbles} pebbles on the ground the bowls changed, ${hung} of them not on it (0.06 m); ${plants} plants stand within 1.5 R + 0.5 m of a fresh centre now (none did when it fell; a cell built since plants on a bowl as on any ground)`);
        if (said) add('aim', `${name}: what the spots failed by`, null, tally(said));
        if (world === 'moon') add('aim', `${name}: every pebble mesh read`, meshes === rubble, `${meshes} meshes in the snapshot, ${rubble} named scatter-rubble under the Moon's group`);
      }
    }
  }

  /* ----------------------------------------------------------------- direct */
  if (only.includes('direct')) {
    console.log('\ndirect (check 7)');
    const { context, page } = await ready('moon');
    const got = await within(page.evaluate(pageDirect, { world: 'moon' }), 240000, 'a direct hit');
    record.direct = got;
    if (!failed('direct', 'driven into a ring', got)) {
      const hit = got.distance < got.radius + 1.5;
      if (!hit) add('direct', 'inside the lip', null, `the script's drive left the rover ${num(got.distance)} m from the middle (the lip and 1.5 m is ${num(got.radius + 1.5)}): not a direct hit, not judged`);
      else {
        add('direct', 'thrown upward', between(got.up, [5.6, 7]), `${num(got.up)} m/s up when the blow ends (5.6 to 7), ${num(got.distance)} m from the middle`);
        add('direct', 'said once', got.notices.filter((text) => text === 'Direct hit').length === 1, `notices: ${got.notices.join(' | ') || 'none'}`);
        add('direct', 'on its wheels again', got.righted > 0.9 && got.drove > 2 && !got.respawns.includes('stranded'), `upright ${num(got.righted)} five seconds on; drove ${num(got.drove, 1)} m; recalls: ${got.respawns.join(', ') || 'none'}`);
        add('direct', 'in a bowl', got.bowl > 0.3, `the ground at the middle is ${num(got.bowl)} m lower`);
      }
    }
    await context.close();
  }

  /* ----------------------------------------------------------------- refuse */
  if (only.includes('refuse')) {
    console.log('\nrefuse (check 8)');
    const { context, page } = await ready('moon');
    const got = await within(page.evaluate(pageRefuse, { world: 'moon' }), 600000, 'the refusals');
    record.refuse = got;
    if (!failed('refuse', 'the refusals', got)) {
      add('refuse', 'just placed', got.placed.began === false && got.placed.why === 'placed', `start() ${got.placed.began}, why "${got.placed.why}"`);
      add('refuse', 'in a place', got.place !== null && got.place.began === false && got.place.why === 'place', got.place ? `at the spawn of "${got.place.zone}": start() ${got.place.began}, why "${got.place.why}"` : 'no place was tried');
      add('refuse', 'at a card', got.card.focused ? got.card.began === false && got.card.why === 'focus' : null, got.card.focused ? `start() ${got.card.began}, why "${got.card.why}"` : 'the card never took the focus: not judged');
      add('refuse', 'in a run', got.run && got.run.on ? got.run.began === false && got.run.why === 'run' : null, got.run ? `"${got.run.id}" on: ${got.run.on}; start() ${got.run.began}, why "${got.run.why}"` : 'no run could be begun: not judged');
    }
    await context.close();
    const off = await ready('moon', { meteors: '0' });
    const none = await within(
      off.page.evaluate(async () => {
        const kit = window.__meteors;
        const d = kit.d('moon');
        await kit.free('moon', 1500);
        return { began: d.start(), why: d.why, wait: d.wait };
      }),
      120000,
      'the showers switched off',
    );
    add('refuse', '?meteors=0', none.began === false && none.why === 'off', `start() ${none.began}, why "${none.why}"`);
    await off.context.close();
  }

  /* ------------------------------------------------------------------ yield */
  if (only.includes('yield')) {
    console.log('\nyield (check 9)');
    const { context, page } = await ready('moon');
    const got = await within(page.evaluate(pageYield, { world: 'moon' }), 600000, 'a shower that gives way');
    record.yield = got;
    if (got.placed) add('yield', 'placed: settled at once', got.placed.on !== 'idle' && got.placed.after === 'idle' && got.placed.drawnAfter === false, `"${got.placed.on}" before the placement, "${got.placed.after}" after it; drawn afterwards: ${got.placed.drawnAfter}`);
    if (got.card) {
      add('yield', 'a card: it gives way', got.card.focused ? got.card.phase === 'passing' && got.card.markedAfter === 0 : null, got.card.focused ? `"${got.card.phase}" a step after the card took the focus; ${got.card.markedAfter} rocks marked afterwards` : 'the card never took the focus: not judged');
      add('yield', 'a card: over within 9 s', got.card.focused ? got.card.idleAfter !== null && got.card.idleAfter <= 9 : null, `idle ${got.card.idleAfter === null ? 'never' : `${num(got.card.idleAfter, 1)} s`} after`);
      add('yield', 'a card: without a word', !got.card.notices.some((text) => /shower has passed/.test(text)), `notices: ${got.card.notices.join(' | ') || 'none'}`);
    }
    if (got.offer) add('yield', 'an offer that rides: it goes on', got.offer.focused ? got.offer.phase !== 'idle' && got.offer.phase !== 'passing' && got.offer.free === true : null, got.offer.focused ? `"${got.offer.phase}" two seconds after the offer took the focus; free ${got.offer.free}, why "${got.offer.why}"` : 'the offer never took the focus: not judged');
    failed('yield', 'the three showers', got);
    await context.close();
  }

  /* ------------------------------------------------------------------- cost */
  if (only.includes('cost')) {
    console.log('\ncost (check 10)');
    for (const world of worlds) {
      const { context, page } = await ready(world);
      // A shower digs where its big rocks find open ground, and one may find none (Mercury's has two big rocks): the
      // cost that is held is that of a shower WITH a crater, so up to four showers are tried, each measured whole.
      let got = null;
      let seed = 11;
      for (; seed <= 14; seed++) {
        got = await within(page.evaluate(pageCost, { world, seed }), 300000, `a whole shower on ${world}`);
        if (!got || got.error || got.dug >= 1) break;
      }
      const tried = Math.min(seed, 14) - 10;
      record[`cost:${world}`] = got;
      if (!failed('cost', `${world}: a whole shower`, got)) {
        add('cost', `${world}: one draw call`, got.before > 0 && got.before <= got.base.calls + 1, `${got.before} at the most from the first streak to the first landing, ${got.base.calls} at rest before it (the shower's own: one)`);
        const over = got.calls - got.base.calls;
        const budget = world === 'moon' ? MOON_BUDGET[tier] : VIEW_BUDGET[tier].calls;
        add('cost', `${world}: the whole of it`, got.calls <= budget, `${got.calls} at the most once rocks land (${over >= 0 ? '+' : ''}${over}: the rover is thrown and the view with it; ${got.broken} pieces of furniture went over, each a mesh and its shadow until it is put back; ${got.pebbles} pebbles went down with the ground); ${world === 'moon' ? "the Moon's" : "a world's"} budget is ${budget} on ${tier}; ${got.restAfter} at rest after it`);
        // The plan's 400 (the shower's own quads) and 150 a crater; and 2000 for what the plan's check left out: the stones a landing leaves (80 triangles each, drawn and shadowed: 640 a landing), what the blast sent over, and a view that moves with a thrown rover.
        const allowed = 400 + 150 * got.dug + 2000;
        const most = world === 'moon' ? MOON_TRIANGLES[tier] : VIEW_BUDGET[tier].triangles;
        add('cost', `${world}: triangles`, got.triangles <= got.base.triangles + allowed && got.triangles <= most, `${got.triangles} at the most, ${got.base.triangles} at rest: ${got.triangles - got.base.triangles} more (${allowed} allowed: 400 for the shower, 150 a crater, and 2000 for the ${got.stones} stones it left with their shadows, what it sent over and the view that moves with the rover); the budget is ${most} on ${tier}`);
        add('cost', `${world}: the batch`, got.alive <= got.capacity && got.drawnFrames > 0 && got.drawnAfter === false, `${got.alive} quads alive at the most of ${got.capacity}; drawn on ${got.drawnFrames} frames, not after`);
        add('cost', `${world}: the background`, got.worstStep <= 6, `the longest background step while the shower was on ${num(got.worstStep, 1)} ms${got.worstLabel ? `, in "${got.worstLabel}"` : ''} (6); the longest search for ground took ${num(got.searchMs, 2)} ms in all for ${got.searchSpots} spots, in slices of one${got.visitWorst > 6 ? `. (Not the shower's, and not judged here: the longest since the page opened was ${num(got.visitWorst, 1)} ms, in "${got.visitWorstLabel}")` : ''}`);
        add('cost', `${world}: craters dug`, got.dug >= 1, `${got.dug} in the shower measured, the ${['first', 'second', 'third', 'fourth'][tried - 1]} tried (the Moon's has three big rocks, Mercury's two); ${tally(got.failed)}`);
      }
      await context.close();
    }
  }

  /* ---------------------------------------------------------------- busiest */
  if (only.includes('busiest')) {
    console.log('\nbusiest (check 11)');
    const { context, page } = await ready('moon');
    const places = await page.evaluate(() => window.__meteors.ctx.worlds.current.zones.map((zone) => zone.id));
    record.busiest = [];
    let most = 0;
    let busiest = 0;
    let busiestAt = '';
    for (const zone of places) {
      const got = await within(page.evaluate(pageBusiest, { zone }), 120000, `the views from "${zone}"`);
      record.busiest.push(got);
      for (const view of got.views) {
        if (view.rest > busiest) {
          busiest = view.rest;
          busiestAt = zone;
        }
      }
      const seen = got.views.filter((view) => view.struck && view.drawn > 0);
      const degrees = (view) => Math.round((((view.heading % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) * (180 / Math.PI));
      const each = got.views.map((view) => (view.struck && view.drawn > 0 ? `${degrees(view)}°: ${view.calls} (${view.rest} at rest${view.thrown > 0 ? `, ${view.thrown} loose things thrown` : ''})` : `${degrees(view)}°: the rock was ${view.struck ? 'never drawn' : 'refused'}, ${view.rest} at rest`));
      if (seen.length === 0) add('busiest', zone, null, each.join('; '));
      else {
        const worst = Math.max(...seen.map((view) => view.calls));
        for (const view of seen) most = Math.max(most, view.calls - view.rest);
        add('busiest', zone, worst <= MOON_BUDGET[tier], `${worst} draw calls at the most with the dust up (budget ${MOON_BUDGET[tier]} on ${tier}); looking ${each.join('; ')}`);
      }
    }
    add('busiest', 'what a rock adds', null, `${most} draw calls over the same view at rest, at the most (the shower's own is one mesh; each line says what else its blast moved)`);
    // A BIG landing cannot be forced inside a place (it digs), so what one costs in the busiest view is reckoned from the code's own numbers on the view as counted at rest: see BIG_LANDING_CALLS.
    add(
      'busiest',
      'a big landing in the busiest view',
      busiest > 0 ? busiest + BIG_LANDING_CALLS <= MOON_BUDGET[tier] : null,
      busiest > 0
        ? `the busiest view at rest is ${busiest} draw calls (from "${busiestAt}"); with one big landing in it at its worst (${BIG_LANDING_CALLS} more: the shower's mesh, and two pieces of furniture sent over at four calls each) ${busiest + BIG_LANDING_CALLS} of ${MOON_BUDGET[tier]} on ${tier}. Reported: a whole shower's three big landings in that one view, every one beside two signs, ${busiest + SHOWER_CALLS}${busiest + SHOWER_CALLS > MOON_BUDGET[tier] ? ` (OVER ${MOON_BUDGET[tier]}: the remedy is BLAST.toppled, one piece a landing)` : ''}`
        : 'no view was counted: not judged',
    );
    await context.close();
  }

  /* ------------------------------------------------------------------- kept */
  if (only.includes('kept')) {
    console.log('\nkept (check 12)');
    const first = await ready('moon');
    const dug = await within(first.page.evaluate(pageKeep, { world: 'moon', count: 3 }), 600000, 'three craters');
    record.keep = dug;
    if (!failed('kept', 'three craters', dug)) {
      add('kept', 'dug and written', dug.dug.length === 3 && typeof dug.key === 'string' && dug.storage === 'ok', `${dug.dug.length} dug; storage "${dug.storage}"; the key ${dug.key ? `holds ${dug.key.length} characters` : 'is empty'}`);
      await first.page.close();
      // The same profile, loaded again.
      const again = await open({}, first.context);
      await settle(again.page, 'moon');
      const got = await within(again.page.evaluate(pageKept, { world: 'moon', dug: dug.dug }), 300000, 'the ground built again');
      record.kept = got;
      add('kept', 'the same bowls', got.fresh.length === dug.dug.length && got.worst <= 0.01, `${got.fresh.length} fresh craters after the reload; the heights at their centres differ by ${num(got.worst, 4)} m at the most (0.01)`);
      add('kept', 'what stands in them', got.hung === 0, `${got.stood} pebbles and plants within 1.5 R of a centre, ${got.hung} not on the ground`);
    }
    await first.context.close();
  }

  /* ----------------------------------------------------------------- forget */
  if (only.includes('forget')) {
    console.log('\nforget (check 13)');
    const stored = (key) => {
      try {
        const data = JSON.parse(key ?? 'null');
        return data && data.w ? Object.fromEntries(Object.entries(data.w).map(([world, entry]) => [world, entry.c.length])) : {};
      } catch {
        return {};
      }
    };
    for (const how of ['forget', 'records']) {
      const first = await ready('moon');
      const got = await within(first.page.evaluate(pageForget, { world: 'moon', first: 2, how, then: 0 }), 600000, `a clear by ${how}`);
      await first.page.close();
      const again = await open({}, first.context);
      await settle(again.page, 'moon');
      const kept = await within(again.page.evaluate(pageKept, { world: 'moon', dug: [] }), 120000, 'the ground built again');
      record[`forget:${how}`] = { got, kept };
      add('forget', `${how === 'forget' ? 'd.forget()' : 'the records cleared'}: none kept`, got.before === 2 && got.cleared === null && kept.fresh.length === 0, `${got.before} dug; the key after the clear: ${got.cleared === null ? 'gone' : 'still there'}; ${kept.fresh.length} fresh craters after the reload`);
      await first.context.close();
    }
    {
      const first = await ready('moon');
      const got = await within(first.page.evaluate(pageForget, { world: 'moon', first: 2, how: 'records', then: 1 }), 600000, 'a clear between two digs');
      await first.page.close();
      const again = await open({}, first.context);
      await settle(again.page, 'moon');
      const kept = await within(again.page.evaluate(pageKept, { world: 'moon', dug: [] }), 120000, 'the ground built again');
      record['forget:floor'] = { got, kept };
      add('forget', 'a clear is a floor', got.before === 2 && got.after === 1 && kept.fresh.length === 1, `${got.before} dug, cleared, ${got.after} dug: ${kept.fresh.length} fresh crater after the reload (1: the two before the clear are not written back); the key holds ${JSON.stringify(stored(got.key))}`);
      await first.context.close();
    }
    {
      // A crater of Mercury's in the store, Mercury never loaded, the records cleared on the Moon.
      const context = await browser.newContext({ viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 });
      await context.addInitScript(installKit);
      await context.addInitScript((key) => {
        if (window.localStorage.getItem(key) === null && !window.sessionStorage.getItem('meteors.seeded')) {
          window.sessionStorage.setItem('meteors.seeded', '1');
          window.localStorage.setItem(key, JSON.stringify({ v: 1, t: 0, w: { mercury: { s: 0, e: 1, c: [[100000, 9000, 300, 70, 20]] } } }));
        }
      }, FRESH.key);
      const { page } = await open({}, context);
      await settle(page, 'moon');
      const got = await within(page.evaluate(pageForget, { world: 'moon', first: 1, how: 'records', then: 1 }), 600000, 'a clear with another world in the store');
      record['forget:other'] = got;
      const left = stored(got.key);
      add('forget', 'a world never loaded', !('mercury' in left), `after a dig, a clear and a dig on the Moon the key holds ${JSON.stringify(left)}: nothing of Mercury's`);
      await context.close();
    }
  }

  /* ------------------------------------------------------------------ stale */
  if (only.includes('stale')) {
    console.log('\nstale (check 14)');
    // The Moon's seed is read from the page; a bowl on the road north of the pad, and a sane one under another seed.
    const probe = await ready('moon');
    const info = await probe.page.evaluate(() => {
      const def = window.__meteors.ctx.worlds.current;
      const road = def.roads[0];
      return { seed: def.seed, road: road.points[1], id: road.id };
    });
    await probe.context.close();
    for (const [name, entry] of [
      ['on a road', { s: info.seed, e: 1, c: [[Math.round(info.road[0] * 100), Math.round(info.road[1] * 100), 320, 75, 20]] }],
      ['another seed', { s: info.seed + 1, e: 1, c: [[15000, 15000, 320, 75, 20]] }],
      ['another epoch', { s: info.seed, e: 0, c: [[15000, 15000, 320, 75, 20]] }],
      ['not a sane bowl', { s: info.seed, e: 1, c: [[15000, 15000, 900, 75, 20]] }],
    ]) {
      const context = await browser.newContext({ viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 });
      await context.addInitScript(installKit);
      await context.addInitScript(({ key, value }) => window.localStorage.setItem(key, value), { key: FRESH.key, value: JSON.stringify({ v: 1, t: 0, w: { moon: entry } }) });
      const { page } = await open({}, context);
      await settle(page, 'moon');
      const fresh = await page.evaluate(() => window.__meteors.d('moon').fresh.length);
      add('stale', `a kept crater ${name}`, fresh === 0, `${fresh} fresh craters in the ground (dropped: 0)`);
      await context.close();
    }
  }

  /* ---------------------------------------------------------------- mercury */
  if (only.includes('mercury')) {
    console.log('\nmercury (check 17)');
    const { context, page } = await ready('mercury');
    // The ring solid things keep to, from the world's own data (src/worlds/mercury/places.ts): the dial's 58 m and 10, the Rim Run's inner verge less 9.5.
    const got = await within(page.evaluate(pageMercury, { showers: 5, ring: [68, 126] }), 900000, 'five showers on Mercury');
    record.mercury = got;
    if (!failed('mercury', 'five showers', got)) {
      const outside = got.sites.filter((site) => !site.inRing);
      add('mercury', 'in the ring', got.sites.length > 0 && outside.length === 0, `${got.sites.length} big sites, ${outside.length} outside 68 + reach … 126 - reach from the centre`);
      add('mercury', 'six a visit', got.dug <= 6, `${got.dug} craters dug in ${got.begun} showers`);
      add('mercury', 'then beyond the horizon', got.begun * 2 > 6 ? got.far >= 1 : null, `${got.far} big rocks fell beyond the horizon (the seventh and on, and any that found no ground)`);
    }
    await context.close();
  }

  /* ------------------------------------------------------------------- dawn */
  if (only.includes('dawn')) {
    console.log('\ndawn (check 18)');
    const { context, page } = await ready('mercury');
    const got = await within(page.evaluate(pageDawn), 300000, "Mercury's run during a shower");
    record.dawn = got;
    if (!failed('dawn', 'a run during a shower', got)) {
      // The run puts the rover on its start line (pack/dawn.ts: `rover.teleport`), and a rover that is placed puts a shower away AT ONCE (as check 9 has it of a placement): "idle", nothing drawn, no rock left. A run that left the rover where it was would make the shower subside: "passing", what was marked lands, then over. Either is the shower giving way; which it must be follows from whether the rover was placed.
      const on = got.before.phase !== 'idle';
      const gave = got.placed ? got.phase === 'idle' && got.drawn === false && got.marked === 0 : got.phase === 'passing';
      add(
        'dawn',
        'it gives way',
        got.began && got.run && on ? gave && got.ended : null,
        got.began && got.run && on
          ? `"${got.before.phase}" with ${got.before.marked} rocks marked or falling when the run began; two steps on "${got.phase}", ${got.marked} marked or falling, ${got.drawn ? 'still drawn' : 'nothing drawn'} (${got.placed ? 'the run placed the rover on its line: a placement puts a shower away at once' : 'the rover was not placed: it subsides'}); ended ${got.ended}`
          : got.began && got.run
            ? 'the shower was over before the run began: not judged'
            : 'the run could not be begun: not judged',
      );
      add('dawn', 'no rock in the run', got.began && got.run ? got.later <= got.marked && got.showers === 0 : null, `${got.later} marked or falling at the most in the six seconds after the run began (${got.marked} two steps into it); ${got.showers} showers begun in it`);
    }
    await context.close();
  }

  /* ------------------------------------------------------------------ drive */
  if (only.includes('drive')) {
    console.log('\ndrive (check 19, and the edge of 15)');
    const { context, page } = await ready('moon');
    const got = await within(page.evaluate(pageDriveThrough, { world: 'moon', count: 12 }), 1800000, 'twelve craters driven through');
    record.drive = got;
    add('drive', 'twelve craters', got.dug === 12, `${got.dug} dug, ${got.through} driven through the middle on boost (${got.near} of them from a stand nearer than 21 m: see the header, OPEN GROUND); slowest in a bowl ${num(got.slowest, 1)} m/s${got.refused ? `; ${got.refused} strikes were refused and tried elsewhere` : ''}${got.stopped ? `; it stopped there: ${got.stopped}` : ''}`);
    add('drive', 'never stranded', !got.respawns.includes('stranded') && got.failures.length === 0, `recalls: ${got.respawns.join(', ') || 'none'}; failures: ${got.failures.join('; ') || 'none'}`);
    const edge = await page.evaluate((keep) => {
      const d = window.__meteors.d('moon');
      const terrain = window.__meteors.ctx.terrain.of('moon');
      return d.fresh.filter((bowl) => Math.hypot(bowl.x - terrain.center.x, bowl.z - terrain.center.z) > terrain.radius - keep).length;
    }, FRESH.edge);
    add('drive', 'none near the edge', edge === 0, `${edge} fresh craters within ${FRESH.edge} m of the radius (then run: node scripts/seam.mjs --worlds moon,mercury --bearings 51, and scripts/perf.mjs with and without ?meteors=0)`);
    await context.close();
  }

  /* ----------------------------------------------------------------- plants */
  if (only.includes('plants')) {
    console.log('\nplants (check 20)');
    const { context, page } = await ready('moon');
    const got = await within(page.evaluate(pagePlants, { world: 'moon' }), 300000, 'the plants round a dig');
    record.plants = got;
    if (got.missing) add('plants', 'the cells they were', null, 'systems["moon:plants"] has no digest(): not judged');
    else if (!failed('plants', 'the cells they were', got)) {
      add(
        'plants',
        'the cells they were',
        got.held > 0 ? got.changed === 0 && got.dug : null,
        got.held > 0
          ? `${got.held} cells held before the strike and after the dig: ${got.changed} of them changed${got.changed > 0 ? ` (${got.which.join('; ')})` : ''}; dug ${got.dug}. (${got.fresh} more were finished and ${got.gone} let go while the rock fell${got.settled ? '' : ': the planting round the rover had not come to rest in 20 s'}; the nearest plant of all stands ${num(got.nearest, 1)} m from the middle of a bowl of ${num(got.radius, 1)} m)`
          : 'no cell was held both before and after: not judged',
      );
    }
    // Check 25's second half: what a visitor plants bars a crater (the plants' own `standBy` is what the mark plants with).
    const planted = await within(page.evaluate(pagePlanted, { world: 'moon' }), 300000, 'a planted thing on open ground');
    record.planted = planted;
    if (planted.missing) add('plants', 'planted things', null, 'systems["moon:plants"] has no standBy(): not judged');
    else if (!failed('plants', 'planted things', planted)) {
      add(
        'plants',
        'planted things',
        planted.open === '' ? planted.barred !== '' && planted.struck === false && planted.dug === 0 && planted.again === '' : null,
        planted.open === ''
          ? `a "${planted.species}" stood by hand a metre from the middle of open ground: test says "${planted.barred}" (it said "" before), a strike there is ${planted.struck ? 'ALLOWED' : 'refused'}, ${planted.dug} dug; with it taken away again: "${planted.again}"`
          : `the ground was not open before anything was planted ("${planted.open}"): not judged`,
      );
    }
    await context.close();
  }

  /* ----------------------------------------------------------------- unload */
  if (only.includes('unload')) {
    console.log('\nunload (check 21)');
    const { context, page } = await ready('mercury');
    const got = await within(page.evaluate(pageUnload), 300000, 'Mercury taken down');
    record.unload = got;
    if (!failed('unload', 'Mercury taken down', got)) {
      add('unload', 'nothing left', got.ok && got.left.length === 0 && got.gone, `unload ${got.ok}; left: ${got.left.join(', ') || 'nothing'}; ${got.stones} stones lay there; its shower gone: ${got.gone}`);
      // What a count can say: with Mercury gone there is nothing under its group, and no more of anything than there was with it. (Against the page as it opened it cannot be held: the Moon's own places are built round the rover all the while. `left` above is the unload's own account of what stayed.)
      const kinds = ['colliders', 'bodies', 'geometries', 'textures', 'programs', 'systems', 'interactables'];
      const more = kinds.filter((kind) => got.after[kind] > got.before[kind]);
      const under = got.after.worlds && got.after.worlds.mercury ? got.after.worlds.mercury : null;
      add(
        'unload',
        'the census',
        under !== null && under.children === 0 && under.objects === 0 && more.length === 0,
        `${under ? `${under.objects} objects under Mercury's group` : "Mercury's group was not counted"}; ${kinds.map((kind) => `${kind} ${got.before[kind]} → ${got.after[kind]}`).join(', ')}${more.length > 0 ? `: MORE ${more.join(', ')} than with Mercury loaded` : ''}`,
      );
    }
    await context.close();
  }

  /* ------------------------------------------------------------------ sound */
  if (only.includes('sound')) {
    console.log('\nsound (check 22)');
    const { context, page } = await ready('moon', { mute: '0' });
    // Nothing of the audio exists before a gesture (audio.ts, `unlock`): a key the game binds nothing to is pressed, as a visitor's first key would be.
    await page.keyboard.press('F8');
    await page.waitForTimeout(400);
    const got = await within(page.evaluate(pageSound, { world: 'moon' }), 120000, 'the sound of a landing');
    record.sound = got;
    if (!failed('sound', 'a landing', got)) add('sound', "the last one-shot is 'strike'", got.state === 'running' && got.landed ? got.last === 'strike' : null, `lastSfx "${got.last}" in the frame of the landing (the audio is "${got.state}"${got.state === 'running' ? '' : ', after a key was pressed: no sound can be made in this browser, not judged'})`);
    await context.close();
  }

  /* ------------------------------------------------------------------ roads */
  if (only.includes('roads')) {
    console.log('\nroads (check 23)');
    for (const world of worlds) {
      const probe = await ready(world, { meteors: 'now' });
      const roads = await probe.page.evaluate(pageRoads, { world });
      await probe.context.close();
      let dugOn = 0;
      let driven = 0;
      const said = {};
      // A fresh page and profile for every four: a visit digs twelve at the most.
      for (let from = 0; from < roads.length; from += 4) {
        const { context, page } = await ready(world, { meteors: 'now' });
        for (const road of roads.slice(from, from + 4)) {
          if (road.points.length < 2) continue;
          const got = await within(page.evaluate(pageRoad, { world, points: road.points, seconds: 90 }), 400000, `the road ${road.id}`);
          record[`road:${world}:${road.id}`] = got;
          driven++;
          if (got.dug > 0) dugOn++;
          for (const [rule, count] of Object.entries(got.failed ?? {})) said[rule] = (said[rule] ?? 0) + count;
          add('roads', `${world}: ${road.id}`, got.began !== null && got.began <= 40, `a shower ${got.began === null ? 'never began in 90 s' : `began ${num(got.began, 0)} s after the placement`} ${got.began === null ? '' : got.withSite ? 'with a big site' : 'as small rocks and far flashes'}; ${got.dug} dug; why: ${got.whys.join(', ') || '(free)'}; ${got.states.join(' ')}`);
          if (got.nearPlace !== null) add('roads', `${world}: ${road.id}, off the places`, got.nearPlace >= 6 - 0.01, `the nearest rock ${num(got.nearPlace, 1)} m outside a place's disc (a big one keeps ${FRESH.discs} m, a small one 6)`);
        }
        await context.close();
      }
      add('roads', `${world}: roads with a crater`, null, `${dugOn} of ${driven} (the margins of the aim have given, in the proposal's order and past it: see WHAT IS DIFFERENT, 23)`);
      add('roads', `${world}: what the spots failed by`, null, tally(said));
    }
  }

  /* ----------------------------------------------------------------- stones */
  if (only.includes('stones')) {
    console.log('\nstones (check 24)');
    for (const world of worlds) {
      const { context, page } = await ready(world);
      const got = await within(page.evaluate(pageStones, { world }), 400000, `the stones of ${world}`);
      record[`stones:${world}`] = got;
      if (!failed('stones', `${world}: the stones`, got)) {
        const meteorite = got.lying.slice().sort((a, b) => a.out - b.out)[0];
        add('stones', `${world}: left`, between(got.left, [1, 4]) && got.lying.length === got.left, `${got.left} left (1 to 4), ${got.lying.length} new bodies; ${got.live} live of ${got.capacity} slots`);
        add('stones', `${world}: where they lie`, got.lying.every((stone) => stone.out <= 12) && meteorite !== undefined && meteorite.out <= got.radius && Math.abs(meteorite.above) <= 0.5, `out ${got.lying.map((stone) => num(stone.out, 1)).join(', ')} m (12 at the most); the meteorite ${meteorite ? `${num(meteorite.out, 1)} m from the middle (radius ${num(got.radius, 1)}), ${num(meteorite.above)} m over the ground` : 'is not there'}`);
        add('stones', `${world}: no draw call`, got.calls <= got.rest + (world === 'mercury' ? 2 : 0) + 4 * got.broken, `${got.calls} once the dust has gone, ${got.rest} before the strike${got.broken > 0 ? `; ${got.broken} pieces of furniture went over with the blast (each drawn by itself until it is put back: up to 4 calls allowed for each)` : ''}`);
        add(
          'stones',
          `${world}: knocked about`,
          got.hit ? got.moved !== null && got.moved > 0.2 && got.lost !== null && got.lost < 1 : null,
          got.hit
            ? `driven into at ${num(got.fastest, 1)} m/s, the meteorite was knocked ${num(got.moved)} m from where it lay at the most (over 0.2; it lies ${got.lies === null || got.lies === undefined ? '?' : num(got.lies)} m from there a second on) and took ${got.lost === null ? 'nothing the script could read' : `${num(got.lost)} m/s`} off the rover in the quarter second after it first moved (under 1); the rover was never under ${num(got.slowestAfter, 1)} m/s in the bowl, which slows it by itself, and stood ${num(got.upright)} upright a second on${got.inWay > 0 ? `; ${got.inWay} of the stones thrown out lay on its way in` : ''}`
            : 'the script never drove into the meteorite: not judged',
        );
      }
      await context.close();
    }
  }

  /* ------------------------------------------------------------------- ramp */
  if (only.includes('ramp')) {
    console.log('\nramp (check 25)');
    const { context, page } = await ready('moon', { meteors: 'now' });
    const got = await within(page.evaluate(pageRamp), 300000, 'the rover on the lift');
    record.ramp = got;
    if (!got.busy) add('ramp', 'the wait stands aboard', null, `the script did not keep the rover aboard the ship for the 26 s (flight.debug.board() ${got.boarded}; flight.busy false): not judged`);
    else add('ramp', 'the wait stands aboard', got.why === 'flight' && got.phase === 'idle' && got.showers === 0 && got.wait[0] > 0 && Math.abs(got.wait[1] - got.wait[0]) < 0.01, `why "${got.why}", phase "${got.phase}", ${got.showers} showers; the wait ${num(got.wait[0], 1)} s, and ${num(got.wait[1], 1)} s after 26 s aboard`);
    // (The second half of check 25, what a visitor has planted, is judged in the group `plants`.)
    await context.close();
  }
} catch (error) {
  console.log('[meteors] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0) {
  console.log('[meteors] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'meteors.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, limits: { fresh: FRESH, aim: AIM, thrown: THROWN, airborne: AIRBORNE, moon: MOON_BUDGET }, checks, record, messages }));
  console.log(`[meteors] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failures = checks.filter((check) => check.ok === false);
console.log(`\n[meteors] ${checks.length} checks, ${failures.length} failed${failures.length ? `: ${failures.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
