#!/usr/bin/env node
/**
 * The workshop on Ceres: the yard and its ten pads, what is built with the place and what
 * only by the warm-up, the six levers and the two leashes they are held on, the breaker, the
 * seed dial, the pointers to the place, and what all of it costs. What is built and why is
 * written down in src/worlds/ceres/pack/workshop.ts; every number is in
 * src/worlds/ceres/pack/workshop/plan.ts. This drives
 * `window.__zemanister.systems['ceres:workshop'].debug` (`w`) and FAILS when an expectation
 * is not met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/workshop.mjs --url "http://localhost:5191/" --out /abs/workshop
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q,
 *                       rocket, meteors, mark and the parameters a group needs are set by
 *                       this script.
 *   --only <a,b>        Groups to run. Default: all of them, in the order of the list below.
 *   --quality <tier>    high | medium | low | all. Default high. The `budget` group judges the
 *                       tier it is run on: run it with `all` (or once per tier).
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --base <file>       The measurements taken before this batch (step 0 of its plan: a JSON
 *                       with `<tier>.ceresSpawn`, `.ceresYard`, `.ceresWorkshop`): printed
 *                       beside what `budget` measures. Not judged.
 *   --out <dir>         Where to write workshop.json (every check and what was recorded) and
 *                       the pictures kept for a person. Default: nothing is written.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * THE GROUPS (each on a page of its own, with storage of its own; the numbers are those of
 * the checks in the workshop's specification, 1 to 25):
 *   built    1      the site ready, ten pads, the rule of the pads (also reckoned here from
 *                   every pair), two gate lamps inside the disc, no lamp post of the dressing
 *                   on the walk, nothing built but what stands; a picture from the spawn.
 *   budget   2      the spawn four ways, the yard's middle four ways, the meters' pad facing
 *                   its bench and facing the pad, against the tier's budget; again with
 *                   SHAPES, BEND and CELLS thrown; the spawn's east view against the same
 *                   page without the place (`skip=ceres:workshop`); and once more by the
 *                   college link with a tour armed.
 *   warm     3      the warm-up from the wireframe's pad: running while anything is pending,
 *                   no step over the stream's limit, the programs it added and no more, the
 *                   picture after it as the picture before it.
 *   wire     4, 25  thrown by the key, twice; the frame of the throw; lines for triangles; no
 *                   program linked by a throw; the furniture solid; the dial's rock and plant
 *                   in lines with the world; pictures.
 *   leave    5      WIREFRAME, METERS and CELLS thrown, then out of the yard: what falls in
 *                   that frame, what is said, what goes with the rover; Reset puts it back.
 *   shapes   6      the collider lines, the ground under them, the rover's outline, a shove.
 *   meters   7      the readout in the page, and that the script's copy of the budget is the
 *                   page's.
 *   bend     8, 9   the ruler before the throw; the roll without a step; back; then out over
 *                   the rim: flat and ruler gone before the radius, one carry.
 *   cells    10     thrown before anything is laid; 32 cells cut at 104 m; the ribbons one draw
 *                   call; release and rebuild, twice: nothing built in the turn of the press,
 *                   the touch ring whole again, the second as the first, nothing left behind.
 *   glow     11     the chain stood aside, the photo mode's glow, what the canvas needed.
 *   low      12     the low tier: no glow to stand aside.
 *   seed     13     the dial: the rock comes round, geometries do not grow.
 *   away     14     every lever thrown, then the Moon: all normal, the Moon in triangles.
 *   tier     15     every lever thrown, then another tier: tripped, the warm-up forgotten.
 *   calm     16     reduced motion: the roll is a cut.
 *   mobile   17     the touch Use button throws a lever.
 *   unload   18     Ceres taken down from the Moon: nothing left, nothing left in lines.
 *   ships    20     the carried two fall on the ship's lift, aboard, and at wheels up; and a
 *                   visitor who arrives by ship is told only once the rover is on the lane.
 *   college  21     by the college link: the checklist's board keeps off the walk.
 *   moon     22     the Moon's bay of this site: the trip, the pointer on arrival; refused in
 *                   photo mode; a load that fails leaves no call standing.
 *   hop      23     the meters carried onto the stair's rocks yield the one readout.
 *   serial   24     no linking in the background: nothing of the programs before the throw.
 * Check 19 (the laps) and the second and third runs of check 9 (the seam with the bend
 * thrown, and with CELLS and METERS carried) are other scripts' runs: this one prints the
 * commands and judges nothing of them.
 *
 * WHAT IS DIFFERENT FROM THE SPECIFICATION'S CHECKS.
 *   3  "The picture equal to the one before" is judged on a small copy of the canvas with a
 *      tolerance: the pads pulse and ripple, the mast blinks. Reckoned: under 4% of its pixels
 *      differ by more than a tenth.
 *   4  "Triangles under a tenth of before" is judged as under a quarter: the furniture stays
 *      solid by the same specification, and its pads, benches and moving parts (the last two
 *      drawn again in the shadow pass) are some 17,000 triangles of a frame of about 100,000.
 *      The furniture's own count is printed beside what was drawn. Reckoned, not run.
 *   5  The Commons' spawn lies in the same cell as the yard (cell 0, 1): `cells.here` is read
 *      12 m west of the spawn, in the next cell.
 *   8  "Calls up by 1" on the bend's pad is judged from the same spot and heading with the
 *      ruler drawn and with it on no layer the camera draws, not from two different views.
 *      The cells' ribbons are judged the same way (check 10).
 *   10 "Built falls to 0 and is back within 5 s; colliders, bodies and geometries as before"
 *      took a rebuild to be slow enough to watch and to bring back all that stood. It is
 *      neither, and the stream is right on both counts.
 *      QUICK: the stream has its turn before the systems and the rocks' plans are remembered.
 *      On this script's first run the count the bench reads once a frame never read under 10
 *      after the release: the touch ring was whole again in the first frame.
 *      FEWER: a rebuild brings back what is WANTED from where the rover stands (a cell within a
 *      layer's `near`), not what was being KEPT from where it had been (until `far`). This
 *      page arrives at the Commons' spawn and is then put on the pad some 44 m east: 13 cells
 *      were whole before (the two touch rings together, reckoned from the two spots) and 10
 *      after (the pad's own), with one collider fewer (reckoned: what stood in the three let
 *      go; not read).
 *      Judged instead. In the turn of the press: the stream, asked here cell by cell, answers
 *      "built" for none and holds none, and the bench shows none. Then: the bench counts the
 *      rebuild out (`cells.lastFrames`) within 5 s, and the cells whole are those that reach
 *      inside the touch ring of the rover (reckoned here from STREAM.touch, half a metre of
 *      slack either way). Then a SECOND rebuild from the same spot: the same again, and no
 *      collider and no body more or fewer (the first may only let go, never add). And what
 *      the pad says at the end carries the bench's own numbers.
 *   22 What the Moon's bay left standing is read on Ceres (`w.call`): the flag is module
 *      state, and only the workshop's own system reads it out.
 *
 * WHAT IT CANNOT SEE. Headless Chrome has no real GPU: draw calls, programs and where things
 * are are counted, GPU time is not. Whether a wireframe of some 0.9 million line vertices
 * holds its frame rate on a phone or an integrated GPU, whether the ruler makes the bend read
 * at once as "the planet goes flat", how the copper of the mast, the gate lamps and the studs
 * reads from the landing, whether a visitor who drives off with the cells on understands why
 * the land is ruled, whether a rebuild that is over in a frame is seen at all (a blink of the
 * rocks and plants, and the sentence that says what it was), and a gamepad's X on a pad are
 * for a person.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no `ceres:workshop`: the wiring is not in).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const GROUPS = ['built', 'budget', 'warm', 'wire', 'leave', 'shapes', 'meters', 'bend', 'cells', 'glow', 'low', 'seed', 'away', 'tier', 'calm', 'mobile', 'unload', 'ships', 'college', 'moon', 'hop', 'serial'];
const TIERS = ['high', 'medium', 'low'];
/** VIEW_BUDGET of src/contract/budget.ts (and of scripts/perf.mjs): a copy, kept the same by hand. Check 7 holds it to the page's. */
const BUDGET = { high: { calls: 260, triangles: 700_000 }, medium: { calls: 180, triangles: 400_000 }, low: { calls: 130, triangles: 220_000 } };
/** What the place may add to the spawn's east view, draw calls: built with the place, and after a visit to the yard (its specification, section 6). */
const ADDS = { high: [27, 31], medium: [27, 31], low: [20, 22] };
/** YARD, plan.ts: the rule of the pads, the leave radius, the yard's radius. */
const YARD = { gap: 3, leave: 16, radius: 13 };
/** STREAM.maxStep, and what scripts/perf.mjs calls a hitch, milliseconds. */
const MAX_STEP = 6;
const HITCH = 25;
/** STREAM.touch, metres: the exact layers build no further from the rover, so only a cell that reaches inside it can be whole. A copy. */
const TOUCH = 60;
/** RIBBON.cooldown (plan.ts), seconds of the game's clock between two rebuilds. A copy. */
const REBUILD_EVERY = 5;
/** What the pad says when a rebuild is over (words.ts, `rebuiltNotice`): cells released, cells built again, frames (in words up to twelve). */
const REBUILT = /^Released (\d+) cells; (\d+) built again round the rover in (\S+) frames?\.$/;
const COUNTED = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** EDGE.flatten, seconds; and how far past its rim's end a flat world's radius is moved (EDGE.flatSpare). */
const FLATTEN = 2;
const FLAT_SPARE = 4;
const LEVERS = ['wire', 'shapes', 'meter', 'bend', 'cells', 'post'];
const SITE = 'ceres:workshop';
const KEY = 'zemanister.workshop.v1';
const POINT = /^The Workshop is (east|west) of the pad: look for the copper mast\.$/;
const TELL = /^(East|West) of the pad: the Workshop shows how this site is built\.$/;

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: a few helpers at `window.__shop`. */
function installKit() {
  const raf = window.requestAnimationFrame.bind(window);
  const HANDS_OFF = { throttle: 0, steer: 0, brake: false, boost: false, hop: false };
  const kit = {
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
    w: () => window.__zemanister.systems['ceres:workshop']?.debug,
    drive(controls = {}) {
      window.__zemanister.drive({ ...HANDS_OFF, ...controls });
    },
    /** Listen to events from now on: `log` grows, `stop()` ends it. Payloads are copied. */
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
    /** Put the rover somewhere, hands off, and let the frame come round. */
    async put(spot, frames = 12) {
      kit.drive();
      await window.__zemanister.teleport({ x: spot.x, z: spot.z, heading: spot.heading ?? 0 });
      await kit.frames(frames);
    },
    /** Draw calls and triangles of the view from a spot: the heaviest of eight frames, once the ground round it has settled. */
    async view(spot) {
      const Z = window.__zemanister;
      await kit.put(spot, 20);
      const arrived = performance.now();
      await kit.until(() => {
        const s = Z.ctx.stream.stats();
        return s.waiting === 0 && s.sitesWaiting === 0;
      }, 8000);
      const seen = { calls: 0, triangles: 0, settleMs: Math.round(performance.now() - arrived) };
      for (let i = 0; i < 8; i++) {
        const now = await Z.renderStats();
        seen.calls = Math.max(seen.calls, now.calls);
        seen.triangles = Math.max(seen.triangles, now.triangles);
      }
      return seen;
    },
    /** A lever thrown through its pad's own way, from wherever the rover is; waits until it is thrown (or `ms`). */
    async throwLever(id, ms = 20000) {
      const w = kit.w();
      if (!w.flip(id, true)) return false;
      return kit.until(() => w.levers[id].state === 'thrown', ms);
    },
    /** The readout as the page shows it: its title, its first cell's label, its note; null where none is up. */
    readout() {
      const panel = document.querySelector('.readout.is-on');
      if (!panel) return null;
      return { title: panel.querySelector('.run-title')?.textContent ?? '', label: panel.querySelector('.readout-label')?.textContent ?? '', note: panel.querySelector('.readout-note')?.textContent ?? '' };
    },
    /** The canvas as it stands, small: called in the frame's own task, before the buffer is given up. */
    async grab(width = 160, height = 90) {
      await kit.frame();
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const g = canvas.getContext('2d');
      g.drawImage(window.__zemanister.ctx.canvas, 0, 0, width, height);
      return g.getImageData(0, 0, width, height).data;
    },
    /** The share of pixels of two grabs that differ by more than a tenth in some channel. */
    differ(a, b) {
      let changed = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 26 || Math.abs(a[i + 1] - b[i + 1]) > 26 || Math.abs(a[i + 2] - b[i + 2]) > 26) changed++;
      return changed / (a.length / 4);
    },
    /** Every mesh of the picture by name, from the top scene. */
    named(name) {
      let top = window.__zemanister.ctx.scene;
      while (top.parent) top = top.parent;
      return top.getObjectByName(name) ?? null;
    },
    /** Materials of the whole scene whose `wireframe` is true. */
    wired() {
      let top = window.__zemanister.ctx.scene;
      while (top.parent) top = top.parent;
      const found = new Set();
      top.traverse((node) => {
        const material = node.material;
        if (!material) return;
        for (const each of Array.isArray(material) ? material : [material]) if (each.wireframe === true) found.add(each);
      });
      return found.size;
    },
  };
  window.__shop = kit;
}

/** On Ceres with the place built, or why not. */
async function pageSettle({ ms, site }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  if (Z.ctx.worlds.current.id !== 'ceres') {
    const went = await Z.teleport('commons');
    if (!went) return { error: 'Ceres could not be reached' };
  }
  await kit.until(() => Z.ctx.worlds.current.id === 'ceres' && Z.ctx.worlds.shown === 'ceres', ms);
  const handle = Z.ctx.worlds.site(site);
  if (!handle) return { error: `no site "${site}" on Ceres: the wiring is not in (or it was skipped)` };
  const built = await handle.ensure();
  await kit.frames(10);
  if (!built || !kit.w()) return { error: `the site "${site}" did not build (failures: ${Z.failures.join(', ') || 'none'})` };
  return { ok: true };
}

/** Check 1. */
async function pageBuilt({ site }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  const spots = w.spots;
  const ids = Object.keys(spots);
  let least = Infinity;
  for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) least = Math.min(least, Math.hypot(spots[ids[a]].x - spots[ids[b]].x, spots[ids[a]].z - spots[ids[b]].z));
  const listed = ids.filter((id) => Z.ctx.interactions.all.some((item) => item.id === spots[id].interactable));
  const world = Z.ctx.worlds.current;
  const walk = world.roads.find((road) => road.id === 'commons-workshop');
  // The dressing's own lamp posts, and how near the walk's centre-line the nearest stands.
  const dressing = Z.systems['ceres:dressing'];
  const posts = dressing?.wayfinding?.furniture?.filter((item) => item.kind === 'post') ?? null;
  let nearest = Infinity;
  if (walk && posts) {
    for (const post of posts) {
      for (let i = 0; i + 1 < walk.points.length; i++) {
        const [ax, az] = walk.points[i];
        const [bx, bz] = walk.points[i + 1];
        const t = Math.min(1, Math.max(0, ((post.x - ax) * (bx - ax) + (post.z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
        nearest = Math.min(nearest, Math.hypot(post.x - (ax + (bx - ax) * t), post.z - (az + (bz - az) * t)));
      }
    }
  }
  const report = (Z.state().sites.ceres ?? []).find((each) => each.id === site) ?? null;
  return {
    failures: [...Z.failures],
    site: report,
    counts: w.counts,
    pads: w.pads,
    least,
    spots: ids.length,
    listed: listed.length,
    lamps: w.gate.lamps.map((lamp) => Math.hypot(lamp.x - w.place.x, lamp.z - w.place.z)),
    walk: walk ? walk.points : null,
    posts: posts ? posts.length : null,
    nearest: Number.isFinite(nearest) ? nearest : null,
    laid: w.cells.laid,
    shapes: w.shapes.built,
    seed: w.seed.built,
    warm: w.warm.state,
    shed: w.shed,
    spawn: world.zones.find((zone) => zone.id === world.port)?.spawn ?? null,
  };
}

/** Check 2: the views. `phase`: 'spawn' (four ways), 'yard' (the middle four ways, the meters' pad two ways), 'thrown' (the same with SHAPES, BEND and CELLS thrown), 'after' (the spawn's east view after the visit, then with CELLS carried). */
async function pageViews({ phase, tour }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  // (A page without the place is not settled by the place: it is put on Ceres here.)
  if (Z.ctx.worlds.current.id !== 'ceres') await Z.teleport('commons');
  await kit.until(() => Z.ctx.worlds.shown === 'ceres', 20000);
  const w = kit.w();
  const world = Z.ctx.worlds.current;
  const spawn = world.zones.find((zone) => zone.id === world.port).spawn;
  const east = -Math.PI / 2;
  if (tour) Z.ctx.events.emit('tour:order', { order: 'arm' });
  const out = [];
  const look = async (name, spot) => out.push({ name, ...(await kit.view(spot)) });
  if (phase === 'spawn') {
    for (let quarter = 0; quarter < 4; quarter++) await look(`spawn ${quarter * 90}`, { x: spawn.x, z: spawn.z, heading: (spawn.heading ?? 0) - (quarter * Math.PI) / 2 });
    return { views: out, east: out.find((view) => view.name === 'spawn 90') };
  }
  if (phase === 'after') {
    if (w) w.trip();
    await kit.frames(6);
    const visited = await kit.view({ x: spawn.x, z: spawn.z, heading: east });
    let carried = null;
    if (w && (await kit.throwLever('cells'))) carried = await kit.view({ x: spawn.x, z: spawn.z, heading: east });
    return { visited, carried };
  }
  const meter = w.spots.meter;
  const pad = world.pad;
  const yard = async (tag) => {
    for (let quarter = 0; quarter < 4; quarter++) await look(`yard ${quarter * 90}${tag}`, { x: w.place.x, z: w.place.z, heading: -(quarter * Math.PI) / 2 });
    await look(`meters' pad, its bench${tag}`, meter);
    await look(`meters' pad, the pad${tag}`, { x: meter.x, z: meter.z, heading: Math.atan2(-(pad.x - meter.x), -(pad.z - meter.z)) });
  };
  if (phase === 'yard') {
    await yard('');
    return { views: out };
  }
  // 'thrown': the warm-up done, the three that add draw calls thrown from the middle of the yard.
  await kit.put({ x: w.place.x, z: w.place.z, heading: 0 });
  w.warm.start();
  const warm = await kit.until(() => w.warm.state === 'done', 30000);
  const thrown = { shapes: await kit.throwLever('shapes'), bend: await kit.throwLever('bend'), cells: await kit.throwLever('cells') };
  await yard(', thrown');
  // (The yard's four fall with a teleport out of it; inside it they hold.)
  return { views: out, warm, thrown, levers: w.levers };
}

/** Check 3. */
async function pageWarm({ ms }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  const spot = w.spots.wire;
  // From outside the yard, so that the picture before is taken before anything is warmed.
  await kit.put(spot, 4);
  const before = await kit.grab();
  const programs = Z.census().programs;
  const worstBefore = Z.ctx.stream.stats().worstStep;
  const seen = { stages: [], idleWhilePending: 0, frames: 0 };
  let done = false;
  const started = performance.now();
  while (performance.now() - started < ms) {
    await kit.frame();
    seen.frames++;
    const warm = w.warm;
    if (warm.stage && seen.stages[seen.stages.length - 1] !== warm.stage) seen.stages.push(warm.stage);
    if (warm.pending > 0 && warm.state !== 'running') seen.idleWhilePending++;
    if (warm.state === 'done') {
      done = true;
      break;
    }
  }
  const seconds = (performance.now() - started) / 1000;
  await kit.frames(20);
  const after = await kit.grab();
  const stats = Z.ctx.stream.stats();
  return {
    done,
    seconds,
    seen,
    warm: { steps: w.warm.steps, worstMs: w.warm.worstMs, parallel: w.warm.parallel, programs: w.warm.programs },
    wire: w.wire,
    grew: Z.census().programs - programs,
    worstStep: stats.worstStep,
    worstLabel: stats.worstLabel,
    worstBefore,
    differ: kit.differ(before, after),
    built: { laid: w.cells.laid, shapes: w.shapes.built, seed: w.seed.built, ruler: Boolean(kit.named('ceres-workshop-ruler')) },
  };
}

/** Check 4, before the key: on the pad facing the bench (or the pad of the port), warmed. */
async function pageWireReady({ facing, ms }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  const spot = w.spots.wire;
  const pad = Z.ctx.worlds.current.pad;
  await kit.put(facing === 'bench' ? spot : { x: spot.x, z: spot.z, heading: Math.atan2(-(pad.x - spot.x), -(pad.z - spot.z)) }, 20);
  w.warm.start();
  const warm = await kit.until(() => w.warm.state === 'done', ms);
  const focused = await kit.until(() => Z.ctx.interactions.focused?.id === spot.interactable, 3000);
  const stats = await Z.renderStats();
  return { warm, focused, programs: Z.census().programs, triangles: stats.triangles, calls: stats.calls, state: w.levers.wire.state };
}

/** Check 4, after the key: how soon the lever was thrown, what the frame of the throw took, what is drawn. */
async function pageWireThrown() {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  let frames = 0;
  while (w.levers.wire.state !== 'thrown' && frames < 600) {
    await kit.frame();
    frames++;
  }
  await kit.frames(30);
  const stats = await Z.renderStats();
  const flags = {};
  for (const name of ['ceres-workshop-benches', 'ceres-workshop-levers', 'ceres-workshop-lights', 'ceres-workshop-screens', 'ceres-workshop-instruments']) {
    const mesh = kit.named(name);
    flags[name] = mesh ? mesh.material.wireframe === true : null;
  }
  // `furniture`: the triangles of what the workshop stands up, each mesh once (an instanced mesh as one, no shadow pass, and the four shown things, which go to lines, among them): for a person to read beside what stayed solid, not to reckon with.
  return { frames, state: w.levers.wire.state, wire: w.wire, solid: w.solid, lines: w.meter.lines, triangles: stats.triangles, furniture: w.counts.triangles, programs: Z.census().programs, flags, inspecting: Z.ctx.state.inspecting === true };
}

/** Check 4: ten more flips; and check 25: the dial's two with the world in lines. */
async function pageWireMore() {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  const programs = Z.census().programs;
  for (let i = 0; i < 10; i++) {
    w.flip('wire');
    await kit.frames(4);
  }
  if (!w.levers.wire.on) w.flip('wire', true);
  await kit.until(() => w.levers.wire.state === 'thrown', 5000);
  await kit.frames(4);
  w.turn(1);
  await kit.frames(45);
  const metered = await kit.throwLever('meter');
  await kit.frames(10);
  const of = (name) => {
    const mesh = kit.named(name);
    return mesh ? mesh.material.wireframe === true : null;
  };
  return {
    grew: Z.census().programs - programs,
    late: w.wire.late,
    rock: of('ceres-workshop-seed-rock'),
    plant: of('ceres-workshop-seed-plant'),
    benches: of('ceres-workshop-benches'),
    instruments: of('ceres-workshop-instruments'),
    metered,
    seed: w.seed,
  };
}

/** Check 5. */
async function pageLeave({ leave }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  const world = Z.ctx.worlds.current;
  const spawn = world.zones.find((zone) => zone.id === world.port).spawn;
  // From the middle, facing the way out.
  await kit.put({ x: w.place.x, z: w.place.z, heading: Math.atan2(-(w.gate.x - w.place.x), -(w.gate.z - w.place.z)) }, 20);
  const thrown = { wire: await kit.throwLever('wire', 30000), meter: await kit.throwLever('meter'), cells: await kit.throwLever('cells') };
  await kit.frames(20);
  const inYard = [...w.cells.here];
  const tap = kit.tap(['ui:notice']);
  const far = () => Math.hypot(Z.ctx.rover.position.x - w.place.x, Z.ctx.rover.position.z - w.place.z);
  kit.drive({ throttle: 1 });
  let frame = null;
  const started = performance.now();
  let was = far();
  while (performance.now() - started < 20000) {
    await kit.frame();
    const now = far();
    if (was <= leave && now > leave) {
      // The frame the distance passed the leash: the system's update has had its turn in it.
      frame = { wire: w.levers.wire.state, flagged: w.wire.flagged, inspecting: Z.ctx.state.inspecting === true, meter: w.levers.meter.state, cells: w.levers.cells.state };
    }
    was = now;
    if (now > leave + 1.5) break;
  }
  kit.drive();
  await kit.frames(20);
  const notice = tap.log.map((entry) => entry.payload.text).find((text) => /^Workshop:/.test(text)) ?? null;
  await kit.put({ x: spawn.x, z: spawn.z, heading: 0 }, 30);
  // The spawn is in the yard's own cell: the next one begins 12 m west of it.
  await kit.put({ x: spawn.x - 12, z: spawn.z, heading: 0 }, 30);
  const carried = { meter: w.levers.meter.state, cells: w.levers.cells.state, readout: kit.readout(), here: [...w.cells.here], inYard };
  Z.ctx.events.emit('action:reset');
  await kit.frames(20);
  tap.stop();
  return { thrown, frame, notice, carried, after: w.levers, said: tap.log.map((entry) => entry.payload.text) };
}

/** Check 6. */
async function pageShapes() {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  await kit.put(w.spots.shapes, 20);
  w.warm.start();
  await kit.until(() => w.warm.state === 'done', 30000);
  const before = await Z.renderStats();
  const thrown = await kit.throwLever('shapes');
  await kit.frames(30);
  const after = await Z.renderStats();
  const shapes = w.shapes;
  // The crate (a loose body hangs under its world's own group): shoved by the rover from where it stands, its lines read against its body on every frame.
  const crate = Z.ctx.worlds.root('ceres').getObjectByName('crate');
  let off = null;
  if (crate && shapes.movers > 0) {
    const lines = kit.named('ceres-workshop-shapes-movers');
    const rover = Z.ctx.rover.position;
    // From 3 m east or west of it, whichever side the rover is on, nose towards it.
    const side = rover.x - crate.position.x > 0 ? 1 : -1;
    await kit.put({ x: crate.position.x + side * 3, z: crate.position.z, heading: (side * Math.PI) / 2 }, 20);
    kit.drive({ throttle: 0.6 });
    off = 0;
    const began = crate.position.clone();
    const middle = crate.position.clone();
    for (let i = 0; i < 150; i++) {
      await kit.frame();
      // The crate's outline is the first of the movers: a cube of 1 m, every corner half a diagonal from its middle.
      middle.set(0, 0.5, 0).applyQuaternion(crate.quaternion).add(crate.position);
      const at = lines.geometry.getAttribute('position');
      let far = 0;
      for (let v = 0; v < Math.min(at.count, 24); v++) far = Math.max(far, Math.hypot(at.getX(v) - middle.x, at.getY(v) - middle.y, at.getZ(v) - middle.z));
      off = Math.max(off, far - Math.sqrt(0.75));
    }
    kit.drive();
    return { thrown, shapes, calls: [before.calls, after.calls], off, moved: crate.position.distanceTo(began), after: w.shapes };
  }
  return { thrown, shapes, calls: [before.calls, after.calls], off, moved: 0, after: w.shapes };
}

/** Check 7. */
async function pageMeters() {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  await kit.put(w.spots.meter, 20);
  const thrown = await kit.throwLever('meter');
  await kit.sleep(900);
  const meter = w.meter;
  const stats = Z.renderStats();
  return { thrown, meter, calls: stats.calls, readout: kit.readout(), tier: Z.ctx.quality.settings.tier };
}

/** Check 8, a step at a time (the pictures are taken between them): 'pad' (on the pad, before the throw), 'throw', 'back', 'off' (off the pad again). */
async function pageBend({ step }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  const world = Z.ctx.worlds.current;
  if (step === 'pad') {
    await kit.put(w.spots.bend, 30);
    await kit.until(() => Z.ctx.interactions.focused?.id === w.spots.bend.interactable, 3000);
    await kit.frames(6);
    const ruler = kit.named('ceres-workshop-ruler');
    const shown = (await Z.renderStats()).calls;
    let hidden = null;
    if (ruler) {
      // The same spot and heading without it: on no layer the camera draws (the place's update only says whether it shows).
      const mask = ruler.layers.mask;
      ruler.layers.mask = 0;
      await kit.frames(2);
      hidden = (await Z.renderStats()).calls;
      ruler.layers.mask = mask;
      await kit.frames(2);
    }
    return { ruler: w.bend.ruler, shown, hidden, flat: w.bend.flat, radius: w.bend.radius, own: world.radius };
  }
  if (step === 'throw' || step === 'back') {
    const on = step === 'throw';
    const samples = [];
    if (!w.flip('bend', on)) return { error: 'the lever was refused' };
    const started = performance.now();
    while (performance.now() - started < 3000) {
      await kit.frame();
      samples.push([(performance.now() - started) / 1000, Z.edge.flat]);
    }
    let jump = 0;
    let wrong = 0;
    for (let i = 1; i < samples.length; i++) {
      const d = samples[i][1] - samples[i - 1][1];
      jump = Math.max(jump, Math.abs(d));
      if (on ? d < -1e-6 : d > 1e-6) wrong++;
    }
    const reached = samples.find(([, flat]) => (on ? flat >= 0.999 : flat <= 0.001));
    return { jump, wrong, reached: reached ? reached[0] : null, flat: Z.edge.flat, radius: w.bend.radius, ruler: w.bend.ruler, end: world.rimEnd, frames: samples.length };
  }
  // 'off': off the pad with the world bent again.
  const spot = w.spots.bend;
  await kit.put({ x: w.place.x, z: w.place.z, heading: spot.heading }, 30);
  return { ruler: w.bend.ruler, flat: Z.edge.flat };
}

/** Check 9: the bend thrown, then straight out over the rim. */
async function pageRim({ ms }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  await kit.put(w.spots.bend, 30);
  const thrown = await kit.throwLever('bend');
  await kit.sleep(2400);
  const wraps = Z.edge.wraps;
  const before = Z.edge.flat;
  kit.drive({ throttle: 1 });
  const seen = { flatAtRadius: null, rulerAtRadius: null, worstFlatPast: 0, rulerPast: 0, weight: 0 };
  const started = performance.now();
  while (performance.now() - started < ms && Z.edge.wraps === wraps) {
    await kit.frame();
    const past = Z.edge.past;
    if (past >= 0) {
      if (seen.flatAtRadius === null) {
        seen.flatAtRadius = Z.edge.flat;
        seen.rulerAtRadius = w.bend.ruler;
      }
      seen.worstFlatPast = Math.max(seen.worstFlatPast, Z.edge.flat);
      if (w.bend.ruler) seen.rulerPast++;
    }
    seen.weight = Math.max(seen.weight, Z.edge.weight);
  }
  kit.drive();
  return { thrown, before, seen, carried: Z.edge.wraps - wraps, lever: w.levers.bend.state, lastTrip: w.lastTrip };
}

/** Check 10. `touch`: STREAM.touch. `every`: RIBBON.cooldown, seconds. */
async function pageCells({ touch, every }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  const stream = Z.ctx.stream;
  // Thrown in the same turn as the rover arrives: nothing is laid yet.
  kit.drive();
  await Z.teleport(w.spots.cells);
  await kit.frames(3);
  const laidBefore = w.cells.laid;
  const flipped = w.flip('cells', true);
  const stateAtThrow = w.levers.cells.state;
  const thrown = await kit.until(() => w.levers.cells.state === 'thrown', 20000);
  // The throw starts the warm-up: its pieces share the frame's budget with the cells, and what it makes is counted in the census.
  await kit.until(() => w.warm.state !== 'running', 30000);
  await kit.until(() => stream.stats().waiting === 0, 15000);
  await kit.sleep(1000);
  const cells = w.cells;
  const failures = Z.failures.length;
  const worstBefore = stream.stats().worstStep;

  // One draw call: the same spot and heading with the ribbons drawn and with them on no layer the camera draws; the heaviest of six frames each way.
  const heaviest = async () => {
    const most = { calls: 0, triangles: 0 };
    for (let i = 0; i < 6; i++) {
      const now = await Z.renderStats();
      most.calls = Math.max(most.calls, now.calls);
      most.triangles = Math.max(most.triangles, now.triangles);
    }
    return most;
  };
  const ribbons = kit.named('ceres-workshop-cells');
  const drawn = await heaviest();
  let hidden = null;
  if (ribbons) {
    const mask = ribbons.layers.mask;
    ribbons.layers.mask = 0;
    await kit.frames(2);
    hidden = await heaviest();
    ribbons.layers.mask = mask;
    await kit.frames(2);
  }

  // The world's cells as the bench counts them (cells.ts): every one that reaches inside the radius, by its minimum corner.
  const world = Z.ctx.worlds.current;
  const size = stream.cell;
  const span = Math.ceil(world.radius / size);
  const grid = [];
  for (let iz = -span; iz < span; iz++) {
    for (let ix = -span; ix < span; ix++) {
      if (Math.hypot(Math.max(ix * size, 0, -(ix + 1) * size), Math.max(iz * size, 0, -(iz + 1) * size)) < world.radius) grid.push([world.center[0] + ix * size, world.center[1] + iz * size]);
    }
  }
  /** What the stream itself answers, asked now: cells whose every layer is built, cells whose exact layers are, the cells it holds, the cells it has waiting, and the reach in force (the tier's, times what the frame watchdog took: it scales every layer but the exact ones). */
  const asked = () => {
    let ready = 0;
    let solid = 0;
    for (const [x, z] of grid) {
      if (stream.ready(x + size / 2, z + size / 2)) ready++;
      if (stream.solid(x + size / 2, z + size / 2)) solid++;
    }
    const now = stream.stats();
    return { ready, solid, held: now.cells, waiting: now.waiting, reach: now.reach };
  };
  /** Cells some part of which lies within `reach` metres of the rover (the stream's own measure of a cell's distance). */
  const inReach = (reach) => {
    const p = Z.ctx.rover.position;
    let count = 0;
    for (const [x, z] of grid) if (Math.hypot(Math.max(x - p.x, 0, p.x - x - size), Math.max(z - p.z, 0, p.z - z - size)) <= reach) count++;
    return count;
  };
  const counts = ({ colliders, bodies, geometries }) => ({ colliders, bodies, geometries });

  /** One press of the pad, watched: what stands in the turn of the press, then frame by frame until the bench has counted the rebuild out, then what stands once settled. */
  const press = async () => {
    const before = { ...asked(), built: w.cells.built };
    const ok = w.rebuild();
    if (!ok) return { ok };
    // The same turn: no frame, and no turn of the stream, since the release.
    const atOnce = { ...asked(), built: w.cells.built };
    // At once again: refused (the last rebuild is too fresh).
    const again = w.rebuild();
    const frames = [];
    let inspecting = false;
    let back = null;
    const started = performance.now();
    while (performance.now() - started < 8000) {
      await kit.frame();
      const seconds = (performance.now() - started) / 1000;
      const now = stream.stats();
      // The first frames, for the record: cells whole on the bench, cells the stream holds, cells it has waiting.
      if (frames.length < 30) frames.push([w.cells.built, now.cells, now.waiting]);
      if (Z.ctx.state.inspecting === true) inspecting = true;
      if (back === null && now.waiting === 0 && w.cells.lastFrames > 0) back = seconds;
      // Half a second more once it is back: `inspecting` is held at least 0.3 s from the press.
      if (back !== null && seconds > back + 0.5) break;
    }
    await kit.until(() => stream.stats().waiting === 0, 10000);
    await kit.sleep(1500);
    const stats = w.cells;
    return {
      ok,
      again,
      before,
      atOnce,
      back,
      inspecting,
      frames,
      released: stats.lastReleased,
      took: stats.lastFrames,
      rebuilt: stats.lastBuilt,
      settled: { ...asked(), built: stats.built },
      ring: [inReach(touch - 0.5), inReach(touch + 0.5)],
      census: counts(Z.census()),
    };
  };

  const said = kit.tap(['ui:notice']);
  const census = counts(Z.census());
  const pressedAt = performance.now();
  const first = await press();
  // Again from the same spot, once the pad takes it: `every` seconds of the game's clock after the first (a refusal is a buzz and a sentence, nothing more).
  let second = { ok: false };
  if (first.ok) {
    await kit.sleep(Math.max(0, every * 1000 + 300 - (performance.now() - pressedAt)));
    for (let tries = 0; tries < 8 && !second.ok; tries++) {
      if (tries > 0) await kit.sleep(1000);
      second = await press();
    }
  }
  said.stop();
  return {
    laidBefore,
    flipped,
    stateAtThrow,
    thrown,
    cells,
    grid: grid.length,
    drawn,
    hidden,
    census,
    first,
    second,
    said: said.log.map((entry) => entry.payload?.text ?? ''),
    worstStep: [worstBefore, stream.stats().worstStep, stream.stats().worstLabel],
    failures: Z.failures.length - failures,
  };
}

/** Check 11. */
async function pageGlow() {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  await kit.put(w.spots.post, 20);
  w.warm.start();
  await kit.until(() => w.warm.state === 'done', 30000);
  const metered = await kit.throwLever('meter');
  await kit.frames(30);
  const before = { calls: (await Z.renderStats()).calls, post: w.post };
  const thrown = await kit.throwLever('post');
  await kit.sleep(700);
  const aside = { calls: (await Z.renderStats()).calls, post: w.post, note: kit.readout()?.note ?? null };
  const opened = Z.photo.open();
  await kit.frames(6);
  const inPhoto = w.post.drawnBy;
  Z.photo.close();
  await kit.frames(6);
  return { metered, thrown, before, aside, opened, inPhoto, afterPhoto: w.post.drawnBy };
}

/** Check 12. */
async function pageLow() {
  const kit = window.__shop;
  const w = kit.w();
  await kit.put(w.spots.post, 30);
  const state = w.levers.post.state;
  const flipped = w.flip('post', true);
  await kit.frames(6);
  return { state, why: w.levers.post.why, flipped, after: w.levers.post, post: w.post };
}

/** Check 13. */
async function pageSeed() {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  await kit.put(w.spots.seed, 20);
  // The warm-up first: its index job draws every geometry of the picture once, and three counts a geometry when it is first drawn. All of that is then behind the count taken below.
  w.warm.start();
  await kit.until(() => w.warm.state === 'done', 30000);
  w.turn(1);
  await kit.frames(40);
  const first = w.seed;
  // Twelve single turns, each drawn: the kit keeps its twelve rock shapes for good (seed.ts disposes none of them), so every one of them has been drawn, and counted, before the count is taken. Turned twelve at once, the forty turns below drew eight of them for the first time and the count rose by a cache, not by a leak.
  for (let i = 0; i < 12; i++) {
    w.turn(1);
    await kit.frames(3);
  }
  await kit.frames(40);
  const round = w.seed;
  const info = Z.ctx.renderer.info.memory;
  const geometries = info.geometries;
  for (let i = 0; i < 40; i++) {
    w.turn(1);
    await kit.frames(3);
  }
  await kit.frames(20);
  return { first, round, geometries: [geometries, info.geometries], store: w.store };
}

/** Every lever thrown, from the wireframe's pad. */
async function pageAll() {
  const kit = window.__shop;
  const w = kit.w();
  await kit.put(w.spots.wire, 20);
  const thrown = {};
  for (const id of ['meter', 'cells', 'bend', 'shapes', 'post', 'wire']) thrown[id] = await kit.throwLever(id, 40000);
  await kit.frames(20);
  return { thrown, levers: w.levers };
}

/** Check 14. */
async function pageAway() {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  const went = await Z.teleport('landing');
  await kit.frames(30);
  const moon = await Z.renderStats();
  const there = { world: Z.ctx.worlds.current.id, levers: w.levers, inspecting: Z.ctx.state.inspecting === true, wired: kit.wired(), triangles: moon.triangles, lastTrip: w.lastTrip };
  await Z.teleport('commons');
  await kit.frames(30);
  return { went, there, back: w.levers };
}

/** Check 15. */
async function pageTier({ to }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  Z.ctx.quality.set(to);
  const lastTrip = w.lastTrip;
  const warm = w.warm.state;
  await kit.frames(20);
  return { lastTrip, warm, levers: w.levers, wired: kit.wired() };
}

/** Check 16. */
async function pageCalm() {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  await kit.put(w.spots.bend, 30);
  const between = [];
  const sample = async (ms) => {
    const started = performance.now();
    while (performance.now() - started < ms) {
      await kit.frame();
      const flat = Z.edge.flat;
      if (flat > 0.001 && flat < 0.999) between.push(flat);
    }
  };
  const on = w.flip('bend', true);
  await sample(1500);
  const flat = Z.edge.flat;
  w.flip('bend', false);
  await sample(1500);
  return { on, flat, between: between.length, back: Z.edge.flat, reduced: Z.ctx.reducedMotion };
}

/** Check 17, before the tap. */
async function pageTouchReady() {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  await kit.put(w.spots.wire, 20);
  w.warm.start();
  const warm = await kit.until(() => w.warm.state === 'done', 40000);
  const focused = await kit.until(() => Z.ctx.interactions.focused?.id === w.spots.wire.interactable, 3000);
  return { warm, focused };
}

/** Check 18. */
async function pageUnload() {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  await kit.put(w.spots.wire, 20);
  const thrown = await kit.throwLever('wire', 40000);
  await kit.frames(30);
  w.flip('wire', false);
  await kit.frames(10);
  await Z.teleport('landing');
  await kit.frames(40);
  const programs = Z.census().programs;
  const report = Z.unload('ceres');
  await kit.frames(10);
  return { thrown, ok: report.ok, left: report.left, programs: [programs, Z.census().programs], wired: kit.wired(), inspecting: Z.ctx.state.inspecting === true };
}

/** Check 20: the two that are carried, then one way of leaving the ground. */
async function pageShip({ how }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  const f = Z.systems.flight?.debug;
  if (!f) return { error: 'no flight debug on this page' };
  const world = Z.ctx.worlds.current;
  const spawn = world.zones.find((zone) => zone.id === world.port).spawn;
  await kit.put({ x: spawn.x, z: spawn.z, heading: 0 }, 20);
  const thrown = { meter: await kit.throwLever('meter'), cells: await kit.throwLever('cells') };
  await kit.frames(20);
  const readoutBefore = kit.readout();
  let began = true;
  if (how === 'lift') {
    // The ship's lift lies on the lane south of the pad, out to 11 m from its middle: the rover is put on the middle of it.
    kit.drive();
    await Z.teleport({ x: world.pad.x, z: world.pad.z + 8.5, heading: 0 });
  } else if (how === 'aboard') {
    began = f.board('liner', 0) === true;
  } else {
    const plate = f.solo.plate;
    await kit.put({ x: plate.x, z: plate.z, heading: 0 }, 30);
    kit.drive({ hop: true });
    began = f.solo.start('moon') !== false;
  }
  let frame = null;
  const busy = await kit.until(() => {
    if (Z.ctx.flight.busy && frame === null) frame = { levers: w.levers, readout: kit.readout(), lastTrip: w.lastTrip };
    return frame !== null;
  }, 12000);
  await kit.frames(40);
  const during = { busy: Z.ctx.flight.busy, readout: kit.readout(), levers: w.levers };
  kit.drive();
  if (how === 'solo') f.end();
  await kit.until(() => !Z.ctx.flight.busy || how !== 'solo', 8000);
  await kit.put({ x: spawn.x, z: spawn.z, heading: 0 }, 30);
  return { thrown, readoutBefore, began, busy, frame, during, after: w.levers };
}

/** The addition to check 20: by ship from the Moon; told only once the rover is on the lane. */
async function pageArrive({ ms, site }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const f = Z.systems.flight?.debug;
  if (!f) return { error: 'no flight debug on this page' };
  const read = () => {
    try {
      return JSON.parse(window.localStorage.getItem('zemanister.workshop.v1') ?? 'null')?.told === true;
    } catch {
      return false;
    }
  };
  f.rate = 6;
  f.fly('ceres');
  const begun = await kit.until(() => Z.ctx.worlds.travelling, 60000);
  if (!begun) return { error: 'the ship did not leave the Moon' };
  let toldAboard = false;
  const landed = await kit.until(() => {
    if (read()) toldAboard = true;
    return Z.ctx.worlds.current.id === 'ceres' && !Z.ctx.worlds.travelling && Z.ctx.flight.phase === null;
  }, ms);
  f.rate = 1;
  if (!landed) return { error: 'the ship did not land on Ceres in time' };
  const handle = Z.ctx.worlds.site(site);
  if (!handle || !(await handle.ensure())) return { error: `the site "${site}" did not build` };
  // Aboard for ten seconds more than the notice waits: nothing is said to a rover a ship has.
  const waited = performance.now();
  while (performance.now() - waited < 10000 && Z.ctx.flight.busy) {
    await kit.frame();
    if (read()) toldAboard = true;
  }
  const stillAboard = Z.ctx.flight.busy;
  const world = Z.ctx.worlds.current;
  const spawn = world.zones.find((zone) => zone.id === world.port).spawn;
  const tap = kit.tap(['ui:notice']);
  await kit.put({ x: spawn.x, z: spawn.z, heading: 0 }, 10);
  const told = await kit.until(read, 12000);
  tap.stop();
  return { toldAboard, stillAboard, told, said: tap.log.map((entry) => entry.payload.text) };
}

/** Check 21. */
async function pageCollege() {
  const Z = window.__zemanister;
  const world = Z.ctx.worlds.current;
  const walk = world.roads.find((road) => road.id === 'commons-workshop');
  if (!walk) return { error: 'no road "commons-workshop" in Ceres\'s places' };
  // The board's pads and whatever else the checklist stands: its interactables.
  const items = Z.ctx.interactions.all.filter((item) => /checklist/.test(item.id));
  let nearest = Infinity;
  for (const item of items) {
    for (let i = 0; i + 1 < walk.points.length; i++) {
      const [ax, az] = walk.points[i];
      const [bx, bz] = walk.points[i + 1];
      const t = Math.min(1, Math.max(0, ((item.position.x - ax) * (bx - ax) + (item.position.z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
      nearest = Math.min(nearest, Math.hypot(item.position.x - (ax + (bx - ax) * t), item.position.z - (az + (bz - az) * t)));
    }
  }
  return { college: Z.state().college, items: items.map((item) => item.id), nearest: Number.isFinite(nearest) ? nearest : null, points: walk.points };
}

/** Check 22: the Moon's bay of this site. `how`: 'trip' | 'photo' | 'fail'. */
async function pageMoon({ how, ms, site }) {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const went = await Z.teleport('projects');
  if (!went) return { error: 'Hangar Row could not be reached' };
  await kit.frames(30);
  const item = Z.ctx.interactions.all.find((each) => each.id === 'projects-zemanister');
  if (!item) return { error: 'no bay "projects-zemanister" on Hangar Row' };
  const prompt = item.prompt;
  await kit.put({ x: item.position.x, z: item.position.z, heading: 0 }, 30);
  const focused = await kit.until(() => Z.ctx.interactions.focused?.id === item.id, 3000);
  const tap = kit.tap(['ui:notice', 'ui:transit']);
  const load = Z.ctx.worlds.load;
  if (how === 'fail') Z.ctx.worlds.load = () => Promise.resolve(false);
  if (how === 'photo') Z.photo.open();
  // The pad's own answer (in photo mode the interact control is the dialog's: the pad is asked itself).
  if (how === 'photo') item.onActivate();
  else Z.ctx.events.emit('action:interact');
  const transit = Z.ctx.state.transit === true;
  if (how === 'photo') Z.photo.close();
  let arrived = false;
  let seconds = null;
  if (how === 'trip') {
    arrived = await kit.until(() => Z.ctx.worlds.current.id === 'ceres' && !Z.ctx.state.transit, ms);
    const lifted = performance.now();
    const pointed = await kit.until(() => tap.log.some((entry) => entry.type === 'ui:notice' && /^The Workshop is /.test(entry.payload.text)), 15000);
    seconds = pointed ? (performance.now() - lifted) / 1000 : null;
  } else {
    await kit.until(() => !Z.ctx.state.transit, ms);
    Z.ctx.worlds.load = load;
    await kit.frames(10);
    // What was left standing is read on Ceres, by the place's own system.
    await Z.teleport('commons');
    const handle = Z.ctx.worlds.site(site);
    if (handle) await handle.ensure();
    await kit.sleep(3000);
  }
  tap.stop();
  const w = kit.w();
  return {
    prompt,
    focused,
    transit,
    arrived,
    seconds,
    said: tap.log.filter((entry) => entry.type === 'ui:notice').map((entry) => entry.payload.text),
    transits: tap.log.filter((entry) => entry.type === 'ui:transit').map((entry) => ({ active: entry.payload.active, arrived: entry.payload.arrived })),
    call: w ? w.call : null,
    told: w ? w.store.told : null,
  };
}

/** Check 23. */
async function pageHop() {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  const hop = Z.systems['ceres:hop']?.debug;
  if (!hop || typeof hop.put !== 'function') return { skipped: 'no `ceres:hop` debug with `put` on this page' };
  const world = Z.ctx.worlds.current;
  const spawn = world.zones.find((zone) => zone.id === world.port).spawn;
  await kit.put({ x: spawn.x, z: spawn.z, heading: 0 }, 20);
  const thrown = await kit.throwLever('meter');
  await kit.sleep(800);
  const before = kit.readout();
  hop.put(1);
  const ids = [];
  let swaps = 0;
  let yielded = false;
  const title = () => kit.readout()?.title ?? '';
  for (let i = 0; i < 240; i++) {
    await kit.frame();
    const now = title();
    if (ids.length > 0 && ids[ids.length - 1] !== now) swaps++;
    ids.push(now);
    if (w.meter.yielding) yielded = true;
  }
  // Off the rocks: the stair stops feeding, and the meters have the slot again.
  await kit.put({ x: spawn.x, z: spawn.z, heading: 0 }, 6);
  const freed = performance.now();
  const backOn = await kit.until(() => title() === 'Frame cost', 5000);
  return { thrown, before, swaps, yielded, titles: [...new Set(ids)], back: backOn ? (performance.now() - freed) / 1000 : null, lever: w.levers.meter.state };
}

/** Check 24. */
async function pageSerial() {
  const Z = window.__zemanister;
  const kit = window.__shop;
  const w = kit.w();
  w.warm.parallel = false;
  await kit.put(w.spots.wire, 20);
  const stages = [];
  const watch = async (ms) => {
    const started = performance.now();
    while (performance.now() - started < ms) {
      await kit.frame();
      const stage = w.warm.stage;
      if (stage && stages[stages.length - 1] !== stage) stages.push(stage);
    }
  };
  await watch(4000);
  const approach = { stages: [...stages], state: w.warm.state, laid: w.cells.laid, shapes: w.shapes.built, seed: w.seed.built, variants: w.wire.variants };
  const flipped = w.flip('wire', true);
  const stateAtThrow = w.levers.wire.state;
  const thrown = await kit.until(() => w.levers.wire.state === 'thrown', 60000);
  await kit.frames(30);
  const programs = Z.census().programs;
  w.flip('wire', false);
  await kit.frames(10);
  w.flip('wire', true);
  await kit.until(() => w.levers.wire.state === 'thrown', 5000);
  await kit.frames(30);
  return { approach, flipped, stateAtThrow, thrown, stages, grew: Z.census().programs - programs, warm: w.warm.state };
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('workshop.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`workshop.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('workshop.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`workshop.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const quality = arg('quality', 'high');
if (quality !== 'all' && !TIERS.includes(quality)) {
  console.error(`workshop.mjs: unknown quality "${quality}" (high, medium, low or all)`);
  process.exit(2);
}
const tiers = quality === 'all' ? TIERS : [quality];
const tier = tiers[0];
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('workshop.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));
let stepZero = null;
const baseFile = arg('base', null);
if (baseFile) {
  try {
    stepZero = JSON.parse(readFileSync(baseFile, 'utf8'));
  } catch (error) {
    console.error(`workshop.mjs: --base "${baseFile}" could not be read (${error.message})`);
    process.exit(2);
  }
}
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
/** One expectation: `ok` null is "not judged". */
const add = (group, name, ok, text) => {
  checks.push({ group, name, ok, text });
  const mark = ok === true ? 'ok  ' : ok === false ? 'FAIL' : '--  ';
  console.log(`  ${mark}  ${name.padEnd(36)}${text}`);
  if (ok === false) exitCode = Math.max(exitCode, 1);
};
const allNormal = (levers) => LEVERS.every((id) => levers[id].on === false && (levers[id].state === 'normal' || levers[id].state === 'unavailable'));
const states = (levers) => LEVERS.map((id) => `${id} ${levers[id].state}`).join(', ');

console.log('[workshop] Headless Chrome has no real GPU: what is judged is what is drawn, linked, said and kept, not GPU time.');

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

/** A page of its own, with storage of its own. `params` null: that parameter is left out. `store`: what the workshop kept on an earlier visit. */
async function open(params = {}, opts = {}) {
  const context = await browser.newContext(opts.mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 });
  await context.addInitScript(installKit);
  if (opts.store) await context.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [KEY, JSON.stringify(opts.store)]);
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));
  const url = new URL(baseUrl);
  const all = { autostart: '1', mute: '1', q: opts.tier ?? tier, rocket: '3', meteors: '0', mark: '0', zone: 'commons', ...params };
  for (const [key, value] of Object.entries(all)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  return { context, page };
}

/** On Ceres with the place built, or the script has failed: nothing can be checked. */
async function settle(page) {
  const got = await within(page.evaluate(pageSettle, { ms: timeout, site: SITE }), timeout + 30000, 'arriving on Ceres');
  if (got.error) throw new Error(got.error);
}
const shot = async (page, name) => {
  if (!out) return;
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log(`  --    picture                             ${join(out, `${name}.png`)}`);
};
const run = (name) => only.includes(name);

try {
  /* ------------------------------------------------------------- built */
  if (run('built')) {
    console.log('\n[built] check 1');
    const { context, page } = await open();
    await settle(page);
    const got = await page.evaluate(pageBuilt, { site: SITE });
    record.built = got;
    add('built', 'no failure', got.failures.length === 0, got.failures.length === 0 ? 'none recorded' : got.failures.join(', '));
    add('built', 'the site ready', got.site?.state === 'ready', got.site ? `"${got.site.id}" is ${got.site.state}` : 'not among Ceres\'s sites');
    add('built', 'ten pads, listed', got.spots === 10 && got.listed === 10 && got.counts.interactables === 10, `${got.spots} spots, ${got.listed} among the interactables, ${got.counts.interactables} counted`);
    add('built', 'the rule of the pads', got.pads.least >= YARD.gap && got.least >= YARD.gap && got.pads.rule === YARD.gap, `least ${num(got.pads.least)} m as built, ${num(got.least)} m reckoned here from every pair; the rule is ${got.pads.rule} m`);
    add('built', 'two gate lamps in the disc', got.lamps.length === 2 && got.lamps.every((d) => d < YARD.radius), `${got.lamps.map((d) => `${num(d)} m`).join(' and ')} from the middle (the disc is ${YARD.radius} m)`);
    add(
      'built',
      'no dressing lamp on the walk',
      got.walk === null || got.posts === null ? null : got.nearest === null || got.nearest >= 8,
      got.walk === null ? 'no road "commons-workshop" on this page' : got.posts === null ? 'the dressing\'s furniture is not there to read' : `${got.posts} lamp posts on Ceres, the nearest ${got.nearest === null ? 'none' : `${num(got.nearest, 1)} m`} from the walk's centre-line (no word may say "the lamps of the walk")`,
    );
    add('built', 'only what stands is built', !got.laid && !got.shapes && !got.seed && got.warm === 'idle', `ribbons laid ${got.laid}, lines built ${got.shapes}, specimens built ${got.seed}, the warm-up ${got.warm}`);
    add('built', 'what stands', null, `${got.counts.meshes} meshes, ${got.counts.triangles} triangles, ${got.counts.colliders} colliders of the benches' own; shed: ${Object.entries(got.shed).filter(([, is]) => is).map(([what]) => what).join(', ') || 'nothing'}`);
    if (got.spawn) {
      // From the spawn, looking east: the mast, the two copper lamps, the copper studs.
      await page.evaluate(async (spawn) => {
        await window.__shop.put({ x: spawn.x, z: spawn.z, heading: -Math.PI / 2 }, 60);
      }, got.spawn);
      await shot(page, 'built-from-the-spawn-east');
    }
    await context.close();
  }

  /* ------------------------------------------------------------ budget */
  if (run('budget')) {
    for (const each of tiers) {
      console.log(`\n[budget] check 2, ${each}`);
      const budget = BUDGET[each];
      const judge = (label, views) => {
        const over = views.filter((view) => view.calls > budget.calls || view.triangles > budget.triangles);
        const heaviest = views.reduce((a, b) => (b.calls > a.calls ? b : a));
        add('budget', label, over.length === 0, over.length === 0 ? `${views.length} views, the heaviest ${heaviest.calls} calls at "${heaviest.name}" (${budget.calls}), ${Math.round(Math.max(...views.map((view) => view.triangles)) / 1000)}k triangles (${Math.round(budget.triangles / 1000)}k)` : over.map((view) => `"${view.name}" ${view.calls} calls, ${Math.round(view.triangles / 1000)}k triangles`).join('; '));
        for (const view of views) console.log(`          ${view.name.padEnd(34)}${String(view.calls).padStart(4)} calls ${String(Math.round(view.triangles / 1000)).padStart(5)}k triangles`);
      };
      // The same page without the place: what the spawn's east view cost before.
      const bare = await open({ skip: SITE }, { tier: each });
      const without = await within(bare.page.evaluate(pageViews, { phase: 'spawn', tour: false }), 180000, 'the views without the place');
      await bare.context.close();

      const { context, page } = await open({}, { tier: each });
      await settle(page);
      const spawn = await within(page.evaluate(pageViews, { phase: 'spawn', tour: false }), 180000, 'the spawn\'s views');
      const yard = await within(page.evaluate(pageViews, { phase: 'yard', tour: false }), 240000, 'the yard\'s views');
      const thrown = await within(page.evaluate(pageViews, { phase: 'thrown', tour: false }), 300000, 'the yard\'s views with levers thrown');
      const after = await within(page.evaluate(pageViews, { phase: 'after', tour: false }), 180000, 'the spawn after the visit');
      record[`budget.${each}`] = { without, spawn, yard, thrown, after };
      judge(`${each}: the spawn, four ways`, spawn.views);
      judge(`${each}: the yard and the meters' pad`, yard.views);
      add('budget', `${each}: the three thrown`, thrown.warm && thrown.thrown.shapes && thrown.thrown.bend && thrown.thrown.cells, `the warm-up ${thrown.warm ? 'done' : 'NOT done'}; shapes ${thrown.thrown.shapes}, bend ${thrown.thrown.bend}, cells ${thrown.thrown.cells}`);
      judge(`${each}: the same, three levers thrown`, thrown.views);
      const [built, visited] = ADDS[each];
      const base = without.east.calls;
      add('budget', `${each}: the place, from the spawn`, spawn.east.calls - base <= built, `the east view ${spawn.east.calls} calls, ${base} without the place: ${spawn.east.calls - base} more (${built} allowed)`);
      add('budget', `${each}: after a visit`, after.visited.calls - base <= visited, `${after.visited.calls} calls: ${after.visited.calls - base} more (${visited} allowed)`);
      add('budget', `${each}: the cells carried`, after.carried === null ? null : after.carried.calls - after.visited.calls <= 2 && after.carried.calls <= budget.calls, after.carried === null ? 'the lever could not be thrown at the spawn' : `${after.carried.calls} calls: ${after.carried.calls - after.visited.calls} more than without them`);
      if (stepZero?.[each]) {
        const zero = stepZero[each];
        console.log(`  --    step 0, ${each}: the spawn ${(zero.ceresSpawn ?? []).map((view) => view.calls).join(' / ')}; the yard ${(zero.ceresYard ?? []).map((view) => `${view.bearing}: ${view.calls}`).join(', ')}; the workshop's views ${(zero.ceresWorkshop ?? []).map((view) => `${view.bearing}: ${view.calls}`).join(', ')}`);
      }
      await context.close();

      // By the college link, with a tour armed: the checklist's board and the tour's dial in the same views.
      const college = await open({ for: 'college' }, { tier: each });
      await settle(college.page);
      const linkSpawn = await within(college.page.evaluate(pageViews, { phase: 'spawn', tour: true }), 180000, 'the spawn\'s views by the college link');
      const linkYard = await within(college.page.evaluate(pageViews, { phase: 'yard', tour: true }), 240000, 'the yard\'s views by the college link');
      record[`budget.${each}.college`] = { linkSpawn, linkYard };
      judge(`${each}: college link, tour armed`, [...linkSpawn.views, ...linkYard.views]);
      await college.context.close();
    }
  }

  /* -------------------------------------------------------------- warm */
  if (run('warm')) {
    console.log('\n[warm] check 3');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageWarm, { ms: 15000 }), 60000, 'the warm-up');
    record.warm = got;
    add('warm', 'done within 10 s', got.done && got.seconds <= 10, got.done ? `${num(got.seconds, 1)} s, ${got.warm.steps} steps, stages ${got.seen.stages.join(' > ')}` : `not done after ${num(got.seconds, 1)} s (stages ${got.seen.stages.join(' > ') || 'none'})`);
    add('warm', 'running while pending', got.seen.idleWhilePending === 0, got.seen.idleWhilePending === 0 ? `on every one of ${got.seen.frames} frames` : `${got.seen.idleWhilePending} frames with work pending and the state not 'running'`);
    add('warm', `no step over ${MAX_STEP} ms`, got.worstStep <= Math.max(MAX_STEP, got.worstBefore), `the stream's longest step ${num(got.worstStep, 1)} ms ("${got.worstLabel}"; ${num(got.worstBefore, 1)} ms before); the warm-up's own longest piece ${num(got.warm.worstMs, 1)} ms`);
    const added = got.warm.programs.variants + got.warm.programs.own + got.warm.programs.post;
    add('warm', 'the programs it added', got.grew === added, `${got.grew} more programs: ${got.warm.programs.variants} variants, ${got.warm.programs.own} of its own, ${got.warm.programs.post} for the canvas (${got.wire.variants} pairs of ${got.wire.materials} materials; ${got.wire.geometries} geometries indexed in ${got.wire.indexSteps} steps; linking in the background: ${got.warm.parallel})`);
    add('warm', 'everything built', got.built.laid && got.built.shapes && got.built.seed && got.built.ruler, `ribbons ${got.built.laid}, lines ${got.built.shapes}, specimens ${got.built.seed}, ruler ${got.built.ruler}`);
    add('warm', 'the picture as before', got.differ <= 0.04, `${num(got.differ * 100, 1)}% of its pixels differ (the pads and the mast move; 4% allowed)`);
    await context.close();
  }

  /* -------------------------------------------------------------- wire */
  if (run('wire')) {
    console.log('\n[wire] checks 4 and 25');
    const { context, page } = await open();
    await settle(page);
    for (const facing of ['bench', 'port']) {
      const ready = await within(page.evaluate(pageWireReady, { facing, ms: 40000 }), 60000, 'warming the wireframe');
      if (!ready.warm || !ready.focused) {
        add('wire', `facing the ${facing}: ready`, false, `the warm-up ${ready.warm ? 'done' : 'not done'}, the pad ${ready.focused ? 'in focus' : 'not in focus'}`);
        continue;
      }
      // The key itself: Enter is the interact control.
      await page.keyboard.press('Enter');
      const got = await within(page.evaluate(pageWireThrown), 60000, 'the throw');
      record[`wire.${facing}`] = { ready, got };
      add('wire', `facing the ${facing}: thrown at once`, got.state === 'thrown' && got.frames <= 2, `thrown after ${got.frames} frames`);
      add('wire', `facing the ${facing}: the frame`, got.wire.throwMs > 0 && got.wire.throwMs < HITCH, `${num(got.wire.throwMs, 1)} ms from the update that set the flags to the next (${HITCH} allowed); ${got.wire.flagged} materials flagged`);
      // Under a quarter, not a tenth: the furniture stays solid (the header, WHAT IS DIFFERENT, 4).
      add('wire', `facing the ${facing}: lines`, got.lines > 100000 && got.triangles < ready.triangles / 4, `${Math.round(got.lines / 1000)}k lines; ${Math.round(got.triangles / 1000)}k triangles (${Math.round(ready.triangles / 1000)}k before; the furniture, which stays solid, is ${Math.round(got.furniture / 1000)}k of its own meshes)`);
      add('wire', `facing the ${facing}: no program`, got.programs === ready.programs, `${got.programs} programs (${ready.programs} before the throw)`);
      const wiredFurniture = Object.entries(got.flags).filter(([, is]) => is !== false);
      add('wire', `facing the ${facing}: furniture solid`, got.solid.sharedPaint === 0 && got.solid.wired === 0 && wiredFurniture.length === 0, wiredFurniture.length === 0 ? `shared paint ${got.solid.sharedPaint}, wired ${got.solid.wired}; benches, levers, lamps, screens and instruments read wireframe false` : `in lines or missing: ${wiredFurniture.map(([name, is]) => `${name} ${is}`).join(', ')}`);
      add('wire', `facing the ${facing}: inspecting`, got.inspecting, `state.inspecting ${got.inspecting}`);
      await shot(page, `wire-${facing}`);
      if (facing === 'bench') {
        await page.keyboard.press('Enter');
        await page.evaluate(() => window.__shop.frames(20));
      }
    }
    const more = await within(page.evaluate(pageWireMore), 120000, 'the flips');
    record['wire.more'] = more;
    add('wire', 'ten more flips: no program', more.grew === 0 && more.late === 0, `${more.grew} programs more, ${more.late} pairs first seen in lines`);
    add('wire', 'instruments in triangles', more.metered && more.instruments === false, `METERS thrown ${more.metered}; the instruments' material wireframe ${more.instruments}`);
    add('wire', 'the specimens in lines', more.rock === true && more.plant === true && more.benches === false, `the rock ${more.rock}, the plant ${more.plant} (the kit's shared paint); the benches ${more.benches}`);
    await shot(page, 'wire-specimens');
    await context.close();
  }

  /* ------------------------------------------------------------- leave */
  if (run('leave')) {
    console.log('\n[leave] check 5');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageLeave, { leave: YARD.leave }), 180000, 'leaving the yard');
    record.leave = got;
    add('leave', 'three thrown', got.thrown.wire && got.thrown.meter && got.thrown.cells, `wire ${got.thrown.wire}, meter ${got.thrown.meter}, cells ${got.thrown.cells}`);
    add('leave', `in the frame past ${YARD.leave} m`, got.frame !== null && got.frame.wire === 'normal' && got.frame.flagged === 0 && got.frame.inspecting === false && got.frame.meter === 'thrown' && got.frame.cells === 'thrown', got.frame === null ? 'the rover never passed the leash' : `wire ${got.frame.wire}, ${got.frame.flagged} flagged, inspecting ${got.frame.inspecting}; meter ${got.frame.meter}, cells ${got.frame.cells}`);
    add('leave', 'the notice', got.notice !== null && /wireframe/.test(got.notice) && /the meters and the cells stay on/i.test(got.notice), got.notice ?? `none (heard: ${got.said.join(' | ') || 'nothing'})`);
    add('leave', 'carried to the Commons', got.carried.meter === 'thrown' && got.carried.cells === 'thrown' && got.carried.readout?.label === 'Draw calls', `meter ${got.carried.meter}, cells ${got.carried.cells}; the readout ${got.carried.readout ? `"${got.carried.readout.title}"` : 'not up'}`);
    add('leave', 'the cell under the rover', got.carried.here.join() !== got.carried.inYard.join(), `cell ${got.carried.inYard.join(', ')} in the yard, ${got.carried.here.join(', ')} west of the spawn`);
    add('leave', 'Reset puts everything back', allNormal(got.after), states(got.after));
    await context.close();
  }

  /* ------------------------------------------------------------ shapes */
  if (run('shapes')) {
    console.log('\n[shapes] check 6');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageShapes), 120000, 'the collider lines');
    record.shapes = got;
    add('shapes', 'thrown', got.thrown, `${got.thrown}`);
    add('shapes', 'what is outlined', got.shapes.fixed > 10 && got.shapes.groundCells > 200, `${got.shapes.fixed} fixed colliders, ${got.shapes.groundCells} cells of ground, ${got.shapes.vertices} vertices; the gather took ${num(got.shapes.gatherMs, 1)} ms`);
    add('shapes', 'the rover\'s outline', got.shapes.roverError < 0.02, `${num(got.shapes.roverError * 100, 1)} cm from where the rover is drawn (2 allowed)`);
    add('shapes', 'three draw calls', got.calls[1] - got.calls[0] === 3, `${got.calls[0]} calls before, ${got.calls[1]} thrown`);
    add('shapes', 'the crate\'s lines follow it', got.off === null ? null : got.after.movers === 2 && got.moved > 0.2 && got.off <= 0.01, got.off === null ? 'no crate on this tier (shed), or none found by name' : `${got.after.movers} movers; the crate moved ${num(got.moved)} m; its lines at most ${num(Math.max(0, got.off) * 100, 1)} cm outside its own reach`);
    await context.close();
  }

  /* ------------------------------------------------------------ meters */
  if (run('meters')) {
    console.log('\n[meters] check 7');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageMeters), 60000, 'the meters');
    record.meters = got;
    const budget = BUDGET[got.tier];
    add('meters', 'the readout in the page', got.thrown && got.readout?.title === 'Frame cost' && got.readout?.label === 'Draw calls', got.readout ? `"${got.readout.title}", first cell "${got.readout.label}", note "${got.readout.note}"` : 'no readout is up');
    add('meters', 'the count is the frame\'s', Math.abs(got.meter.calls - got.calls) <= 3, `the meter reads ${got.meter.calls} calls, the frame drew ${got.calls}`);
    add('meters', 'the two copies of the budget', got.meter.budget.calls === budget.calls && got.meter.budget.triangles === budget.triangles && got.meter.tier === got.tier, `the page: ${got.meter.budget.calls} calls, ${got.meter.budget.triangles} triangles on ${got.meter.tier}; this script: ${budget.calls}, ${budget.triangles}`);
    add('meters', 'fed', got.meter.fed > 10 && !got.meter.yielding, `${got.meter.fed} feeds; yielding ${got.meter.yielding}`);
    await context.close();
  }

  /* -------------------------------------------------------------- bend */
  if (run('bend')) {
    console.log('\n[bend] checks 8 and 9');
    const { context, page } = await open();
    await settle(page);
    const pad = await within(page.evaluate(pageBend, { step: 'pad' }), 60000, 'the bend\'s pad');
    add('bend', 'the ruler before the throw', pad.ruler === true && pad.flat === 0, `shown ${pad.ruler}, flat ${num(pad.flat, 3)}`);
    add('bend', 'one draw call', pad.hidden === null ? null : pad.shown - pad.hidden === 1, pad.hidden === null ? 'no ruler to hide' : `${pad.shown} calls with it, ${pad.hidden} without`);
    await shot(page, 'bend-before');
    const on = await within(page.evaluate(pageBend, { step: 'throw' }), 60000, 'the roll');
    record.bend = { pad, on };
    if (on.error) add('bend', 'thrown', false, on.error);
    else {
      add('bend', 'the roll, without a step', on.wrong === 0 && on.jump <= 0.12 && on.flat >= 0.999, `flat ${num(on.flat, 3)}; the largest change in a frame ${num(on.jump, 3)}; ${on.wrong} frames the wrong way (${on.frames} frames)`);
      add('bend', `whole in ${FLATTEN} s`, on.reached !== null && Math.abs(on.reached - FLATTEN) <= 0.5, on.reached === null ? 'never whole' : `after ${num(on.reached)} s`);
      add('bend', 'the radius moved', Math.abs(pad.radius - pad.own) < 0.01 && Math.abs(on.radius - (on.end + FLAT_SPARE)) < 0.01, `${num(pad.radius, 1)} m bent, ${num(on.radius, 1)} m flat (the ground ends at ${on.end} m)`);
      await shot(page, 'bend-flat');
      const back = await within(page.evaluate(pageBend, { step: 'back' }), 60000, 'the roll back');
      add('bend', 'back', back.flat <= 0.001 && back.wrong === 0, `flat ${num(back.flat, 3)} after ${back.reached === null ? 'never' : `${num(back.reached)} s`}`);
      const off = await within(page.evaluate(pageBend, { step: 'off' }), 60000, 'leaving the pad');
      add('bend', 'off the pad: the ruler gone', off.ruler === false && off.flat === 0, `shown ${off.ruler}, flat ${num(off.flat, 3)}`);
      // The same two pictures in lines, for a person.
      const wired = await page.evaluate(async () => {
        const kit = window.__shop;
        const w = kit.w();
        await kit.put(w.spots.bend, 30);
        return kit.throwLever('wire', 40000);
      });
      if (wired) {
        await shot(page, 'bend-before-wireframe');
        await page.evaluate(async () => {
          window.__shop.w().flip('bend', true);
          await window.__shop.sleep(2600);
        });
        await shot(page, 'bend-flat-wireframe');
      }
      await page.evaluate(() => window.__shop.w().trip());
    }
    const rim = await within(page.evaluate(pageRim, { ms: 60000 }), 120000, 'the drive over the rim');
    record.rim = rim;
    add('bend', 'at the radius: bent, no ruler', rim.thrown && rim.seen.flatAtRadius === 0 && rim.seen.rulerAtRadius === false && rim.seen.worstFlatPast === 0 && rim.seen.rulerPast === 0, `flat ${num(rim.before, 2)} in the yard; at the radius flat ${rim.seen.flatAtRadius}, ruler ${rim.seen.rulerAtRadius}; past it flat at most ${num(rim.seen.worstFlatPast, 4)}, the ruler shown on ${rim.seen.rulerPast} frames`);
    add('bend', 'one carry', rim.carried === 1, `${rim.carried} carries; the lever ${rim.lever} (last trip: ${rim.lastTrip})`);
    const seam = `node scripts/seam.mjs --url "${baseUrl}" --worlds ceres --bearings 151 --inside 20`;
    console.log(`  --    the seam, for another run            ${seam}`);
    console.log(`  --    the seam, the bend thrown            ${seam} --before "window.__zemanister.systems['${SITE}'].debug.flip('bend', true)"`);
    console.log(`  --    the seam, CELLS and METERS carried   ${seam} --before "(() => { const w = window.__zemanister.systems['${SITE}'].debug; w.flip('cells', true); w.flip('meter', true); })()"`);
    await context.close();
  }

  /* ------------------------------------------------------------- cells */
  if (run('cells')) {
    console.log('\n[cells] check 10');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageCells, { touch: TOUCH, every: REBUILD_EVERY }), 180000, 'the cells');
    record.cells = got;
    const { first, second } = got;
    const framesOf = (count) => `${count} frame${count === 1 ? '' : 's'}`;
    /** In the turn of the press: the stream holds nothing and answers "built" and "solid" for no cell, and the bench shows none. */
    const bare = (press) => press.ok && press.atOnce.held === 0 && press.atOnce.ready === 0 && press.atOnce.solid === 0 && press.atOnce.built === 0;
    /** Counted out by the bench within 5 s, nothing waiting, and whole exactly where the touch ring of the rover reaches (the bench's count and the stream's own answer agreeing). */
    const whole = (press) =>
      press.ok && press.back !== null && press.back <= 5 && press.took > 0 && press.settled.waiting === 0 && press.settled.held > 0 && press.settled.built > 0 && press.settled.built === press.settled.ready && press.settled.built >= press.ring[0] && press.settled.built <= press.ring[1];
    const ringOf = (press) => (press.ring[0] === press.ring[1] ? String(press.ring[0]) : `${press.ring[0]} to ${press.ring[1]}`);
    /** The first frame after the press, as it was recorded: whole on the bench, held by the stream, waiting. */
    const firstFrame = (press) => (press.frames.length > 0 ? `the first frame after the press showed ${press.frames[0][0]} whole, ${press.frames[0][1]} held, ${press.frames[0][2]} waiting` : 'no frame was recorded');
    add('cells', 'thrown before anything is laid', got.laidBefore === false && got.flipped && got.stateAtThrow === 'warming' && got.thrown, `laid ${got.laidBefore} at the throw; the lever ${got.stateAtThrow}, then ${got.thrown ? 'thrown' : 'never thrown'}`);
    add('cells', '32 cells, cut at 104 m', got.cells.laid && got.cells.total === 32 && got.grid === 32 && got.cells.reach === 104, `${got.cells.total} cells (${got.grid} reckoned here), the ribbons end ${got.cells.reach} m from the centre; ${got.cells.built} built, ${got.cells.solid} solid; the rover in cell ${got.cells.here.join(', ')}`);
    add(
      'cells',
      'one draw call',
      got.hidden !== null && got.drawn.calls - got.hidden.calls === 1,
      got.hidden === null ? `${got.drawn.calls} calls; no mesh "ceres-workshop-cells" in the picture to take out of it` : `${got.drawn.calls} calls with the ribbons drawn, ${got.hidden.calls} without; ${got.drawn.triangles - got.hidden.triangles} triangles of ribbon (6144 before the cut at 104 m)`,
    );
    add(
      'cells',
      'released in the turn of the press',
      bare(first),
      first.ok ? `released ${first.released} cells; in the same turn the stream holds ${first.atOnce.held} and answers built for ${first.atOnce.ready} of ${got.grid}, solid for ${first.atOnce.solid}; the bench shows ${first.atOnce.built} (${first.before.built} before)` : 'refused',
    );
    add(
      'cells',
      'built again round the rover',
      whole(first),
      !first.ok
        ? 'refused'
        : first.back === null
          ? `not counted out in 8 s: ${first.settled.built} whole, ${first.settled.waiting} waiting, lastFrames ${first.took}; ${firstFrame(first)}`
          : `counted out after ${num(first.back, 2)} s, ${framesOf(first.took)}; ${first.settled.built} cells whole (the stream answers ${first.settled.ready}), where ${ringOf(first)} reach inside the ${TOUCH} m of the touch ring (${first.before.built} before: the rest were kept from where the rover had been, not wanted from here); the stream holds ${first.settled.held} (${first.released} before); ${firstFrame(first)}`,
    );
    add(
      'cells',
      'a second rebuild, the same',
      // (What the stream holds in all goes by the reach, which the frame watchdog may move: held to the first's only under the same reach. What is whole does not.)
      bare(second) && whole(second) && second.settled.built === first.settled.built && (second.settled.reach !== first.settled.reach || second.settled.held === first.settled.held),
      !second.ok
        ? first.ok
          ? `refused eight times running, ${REBUILD_EVERY} s and more after the first`
          : 'the first was refused'
        : second.back === null
          ? `not counted out in 8 s: ${second.settled.built} whole, ${second.settled.waiting} waiting, lastFrames ${second.took}; ${firstFrame(second)}`
          : `released ${second.released}, ${second.atOnce.ready} built in the same turn; counted out after ${num(second.back, 2)} s, ${framesOf(second.took)}; ${second.settled.built} whole and ${second.settled.held} held at reach ${num(second.settled.reach)} (${first.settled.built} and ${first.settled.held} at ${num(first.settled.reach)} after the first)`,
    );
    // What the pad says at the end of each: the last carries the bench's own numbers of the second.
    const ends = got.said.map((text) => REBUILT.exec(text)).filter(Boolean);
    const last = ends.length > 0 ? ends[ends.length - 1] : null;
    const saidFrames = last === null ? null : COUNTED.includes(last[3]) ? COUNTED.indexOf(last[3]) : Number(last[3]);
    add(
      'cells',
      'the end is said',
      second.ok && last !== null && ends.length === 2 && Number(last[1]) === second.released && Number(last[2]) === second.rebuilt && saidFrames === second.took,
      last === null ? `nothing of the kind (heard: ${got.said.join(' | ') || 'nothing'})` : `"${last[0]}" (${ends.length} such for two rebuilds; the bench: ${second.released} released, ${second.rebuilt} held again, ${framesOf(second.took)})`,
    );
    add('cells', 'inspecting while it builds', first.ok && first.inspecting, first.ok ? `state.inspecting was ${first.inspecting ? 'true' : 'never true'} during the rebuild` : 'refused');
    add('cells', `no step over ${MAX_STEP} ms`, got.worstStep[1] <= Math.max(MAX_STEP, got.worstStep[0]), `the longest step ${num(got.worstStep[1], 1)} ms ("${got.worstStep[2]}"; ${num(got.worstStep[0], 1)} ms before the first release)`);
    // The first rebuild may let go of what was only being kept behind the rover (never add); the second, from the same spot, must change nothing.
    const was = got.census;
    const one = first.census;
    const two = second.census;
    add(
      'cells',
      'nothing left behind',
      got.failures === 0 &&
        first.ok &&
        second.ok &&
        one.colliders <= was.colliders &&
        one.bodies <= was.bodies &&
        two.colliders === one.colliders &&
        two.bodies === one.bodies &&
        Math.abs(one.geometries - was.geometries) <= 2 &&
        Math.abs(two.geometries - one.geometries) <= 2,
      first.ok && second.ok
        ? `${got.failures} failures; before, after the first rebuild, after the second: colliders ${was.colliders} > ${one.colliders} > ${two.colliders}, bodies ${was.bodies} > ${one.bodies} > ${two.bodies}, geometries ${was.geometries} > ${one.geometries} > ${two.geometries}`
        : `${got.failures} failures; a rebuild was refused, so there is nothing to compare`,
    );
    add('cells', 'a second rebuild at once is refused', first.ok && first.again === false, first.ok ? `rebuild() again at once: ${first.again}` : 'the first was refused');
    // The ribbons from the pad, after the second rebuild: for the eye.
    await shot(page, 'cells-from-the-pad');
    await context.close();
  }

  /* -------------------------------------------------------------- glow */
  if (run('glow')) {
    console.log('\n[glow] check 11');
    const { context, page } = await open({}, { tier: 'high' });
    await settle(page);
    const got = await within(page.evaluate(pageGlow), 120000, 'the glow');
    record.glow = got;
    add('glow', 'stood aside', got.thrown && got.before.post.drawnBy === 'chain' && got.aside.post.drawnBy === 'aside', `${got.before.post.drawnBy} before, ${got.aside.post.drawnBy} thrown`);
    add('glow', 'the passes leave the count', got.before.calls - got.aside.calls >= 8, `${got.before.calls} calls with the chain, ${got.aside.calls} without`);
    add('glow', 'the note', /canvas smooths the edges/.test(got.aside.note ?? ''), got.aside.note ?? 'no readout is up');
    add('glow', 'photo mode has its glow', got.opened && got.inPhoto === 'chain' && got.afterPhoto === 'aside', `photo mode opened ${got.opened}: ${got.inPhoto} while open, ${got.afterPhoto} after`);
    add('glow', 'what the canvas needed', null, `${got.aside.post.programsAdded} programs added for the canvas`);
    await context.close();
  }

  /* --------------------------------------------------------------- low */
  if (run('low')) {
    console.log('\n[low] check 12');
    const { context, page } = await open({}, { tier: 'low' });
    await settle(page);
    const got = await within(page.evaluate(pageLow), 60000, 'the low tier');
    record.low = got;
    add('low', 'no glow to stand aside', got.state === 'unavailable' && got.flipped === false && got.after.on === false, `the lever ${got.state} (${got.why || 'no reason given'}); flip refused: ${got.flipped === false}; the frame drawn by ${got.post.drawnBy}`);
    await context.close();
  }

  /* -------------------------------------------------------------- seed */
  if (run('seed')) {
    console.log('\n[seed] check 13');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageSeed), 120000, 'the seed dial');
    record.seed = got;
    add('seed', 'the rock comes round after 12', got.first.built && got.round.rock === got.first.rock && got.round.value === got.first.value + 12, `seed ${got.first.value}: rock ${got.first.rock}; seed ${got.round.value}: rock ${got.round.rock}; ${got.first.rockFaces} faces`);
    add('seed', 'the plant', got.first.plantTriangles > 0, `${got.first.plantTriangles} triangles at seed ${got.first.value}, ${got.round.plantTriangles} at seed ${got.round.value}`);
    add('seed', 'geometries do not grow', got.geometries[1] <= got.geometries[0] + 1, `${got.geometries[0]} before forty turns, ${got.geometries[1]} after`);
    add('seed', 'tried', got.store.tried.includes('seed'), `kept: ${got.store.tried.join(', ') || 'nothing'}`);
    await context.close();
  }

  /* -------------------------------------------------------------- away */
  if (run('away')) {
    console.log('\n[away] check 14');
    const { context, page } = await open();
    await settle(page);
    const all = await within(page.evaluate(pageAll), 180000, 'throwing every lever');
    const every = LEVERS.every((id) => all.thrown[id]);
    add('away', 'every lever thrown', every, states(all.levers));
    const got = await within(page.evaluate(pageAway), 180000, 'the trip to the Moon');
    record.away = { all, got };
    add('away', 'on the Moon: all normal', got.went && got.there.world === 'moon' && allNormal(got.there.levers) && got.there.inspecting === false, `${states(got.there.levers)}; inspecting ${got.there.inspecting}; last trip: ${got.there.lastTrip}`);
    add('away', 'the Moon in triangles', got.there.wired === 0 && got.there.triangles > 10000, `${got.there.wired} materials in lines; ${Math.round(got.there.triangles / 1000)}k triangles drawn`);
    add('away', 'back on Ceres: all normal', allNormal(got.back), states(got.back));
    await context.close();
  }

  /* -------------------------------------------------------------- tier */
  if (run('tier')) {
    console.log('\n[tier] check 15');
    const { context, page } = await open({}, { tier: 'high' });
    await settle(page);
    const all = await within(page.evaluate(pageAll), 180000, 'throwing every lever');
    add('tier', 'every lever thrown', LEVERS.every((id) => all.thrown[id]), states(all.levers));
    const got = await within(page.evaluate(pageTier, { to: 'medium' }), 60000, 'the change of tier');
    record.tier = got;
    add('tier', 'tripped by the tier', got.lastTrip === 'quality' && allNormal(got.levers) && got.wired === 0, `last trip: ${got.lastTrip}; ${states(got.levers)}; ${got.wired} materials in lines`);
    add('tier', 'the warm-up forgotten', got.warm === 'idle', `the warm-up ${got.warm}`);
    await context.close();
  }

  /* -------------------------------------------------------------- calm */
  if (run('calm')) {
    console.log('\n[calm] check 16');
    const { context, page } = await open({ motion: 'reduced' });
    await settle(page);
    const got = await within(page.evaluate(pageCalm), 60000, 'the bend with reduced motion');
    record.calm = got;
    add('calm', 'the roll is a cut', got.reduced && got.on && got.between === 0 && got.flat >= 0.999 && got.back <= 0.001, `reduced motion ${got.reduced}; flat ${num(got.flat, 3)} thrown, ${num(got.back, 3)} back; ${got.between} frames between the two`);
    await context.close();
  }

  /* ------------------------------------------------------------ mobile */
  if (run('mobile')) {
    console.log('\n[mobile] check 17');
    const { context, page } = await open({}, { mobile: true });
    await settle(page);
    const ready = await within(page.evaluate(pageTouchReady), 90000, 'warming on a phone');
    if (!ready.warm || !ready.focused) add('mobile', 'ready', false, `the warm-up ${ready.warm ? 'done' : 'not done'}, the pad ${ready.focused ? 'in focus' : 'not in focus'}`);
    else {
      await page.locator('.touch-btn--interact').tap();
      const got = await within(page.evaluate(pageWireThrown), 60000, 'the tap');
      record.mobile = got;
      add('mobile', 'Use throws the lever', got.state === 'thrown', `the lever ${got.state} after ${got.frames} frames`);
      await shot(page, 'mobile-wire');
    }
    await context.close();
  }

  /* ------------------------------------------------------------ unload */
  if (run('unload')) {
    console.log('\n[unload] check 18');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageUnload), 180000, 'taking Ceres down');
    record.unload = got;
    add('unload', 'nothing left', got.ok && got.left.length === 0, got.ok ? (got.left.length === 0 ? 'the world left nothing behind' : got.left.join('; ')) : 'Ceres could not be taken down');
    add('unload', 'nothing left in lines', got.wired === 0 && got.inspecting === false, `${got.wired} materials in lines; inspecting ${got.inspecting}`);
    add('unload', 'programs', null, `${got.programs[0]} before the unload, ${got.programs[1]} after (the kit's materials keep their variants)`);
    await context.close();
  }

  /* ------------------------------------------------------------- ships */
  if (run('ships')) {
    console.log('\n[ships] check 20');
    for (const how of ['lift', 'aboard', 'solo']) {
      const { context, page } = await open();
      await settle(page);
      const got = await within(page.evaluate(pageShip, { how }), 180000, `the ${how} run`);
      record[`ships.${how}`] = got;
      const what = how === 'lift' ? 'onto the lift' : how === 'aboard' ? 'aboard' : 'wheels up';
      if (got.error) add('ships', what, null, got.error);
      else if (!got.began || !got.busy) add('ships', what, null, `the rover was never the flight's (began ${got.began}, busy ${got.busy})`);
      else {
        add('ships', `${what}: carried before`, got.thrown.meter && got.thrown.cells && got.readoutBefore?.title === 'Frame cost', `meter ${got.thrown.meter}, cells ${got.thrown.cells}; the readout ${got.readoutBefore ? 'up' : 'not up'}`);
        add('ships', `${what}: all normal at once`, allNormal(got.frame.levers), `${states(got.frame.levers)} in the frame the flight had the rover (last trip: ${got.frame.lastTrip})`);
        add('ships', `${what}: no readout`, got.during.readout === null || got.during.readout.title !== 'Frame cost', got.during.readout ? `"${got.during.readout.title}" is up` : 'none is up');
        add('ships', `${what}: back on the ground`, allNormal(got.after), states(got.after));
      }
      await context.close();
    }
    // By ship from the Moon: the one notice is not spent inside the ship.
    const { context, page } = await open({ zone: null });
    const got = await within(page.evaluate(pageArrive, { ms: 240000, site: SITE }), 400000, 'the ship to Ceres');
    record['ships.arrive'] = got;
    if (got.error) add('ships', 'by ship: told on the lane', null, got.error);
    else {
      add('ships', 'by ship: not told aboard', got.toldAboard === false, `told while the ship had the rover: ${got.toldAboard} (still aboard after the landing: ${got.stillAboard})`);
      add('ships', 'by ship: told on the lane', got.told && got.said.some((text) => TELL.test(text)), got.told ? (got.said.find((text) => TELL.test(text)) ?? `kept as told; heard: ${got.said.join(' | ') || 'nothing'}`) : 'not told within 12 s of standing on the lane');
    }
    await context.close();
  }

  /* ----------------------------------------------------------- college */
  if (run('college')) {
    console.log('\n[college] check 21');
    const { context, page } = await open({ for: 'college' });
    await settle(page);
    const got = await page.evaluate(pageCollege);
    record.college = got;
    if (got.error) add('college', 'the board keeps off the walk', null, got.error);
    else add('college', 'the board keeps off the walk', got.items.length === 0 ? null : got.nearest >= 4, got.items.length === 0 ? `no interactable of the checklist on this page (by the college link: ${got.college})` : `${got.items.length} of the checklist's, the nearest ${num(got.nearest, 1)} m from the walk's centre-line (4 wanted)`);
    await context.close();
  }

  /* -------------------------------------------------------------- moon */
  if (run('moon')) {
    console.log('\n[moon] check 22');
    for (const how of ['trip', 'photo', 'fail']) {
      // Told on an earlier visit: the pointer is said all the same to a visitor who asked.
      const { context, page } = await open({ zone: null }, { store: { told: true, tried: [] } });
      const got = await within(page.evaluate(pageMoon, { how, ms: timeout, site: SITE }), timeout + 120000, `the Moon's bay (${how})`);
      record[`moon.${how}`] = got;
      if (got.error) {
        add('moon', how, null, got.error);
      } else if (how === 'trip') {
        add('moon', 'the pad says it is a trip', got.focused && got.prompt === 'Quick trip: the Workshop on Ceres', `"${got.prompt}"`);
        add('moon', 'the curtain falls', got.transit && got.arrived, `state.transit ${got.transit} at the press; arrived on Ceres ${got.arrived}`);
        add('moon', 'pointed on arrival', got.seconds !== null && got.said.some((text) => POINT.test(text)) && got.told === true, got.seconds === null ? `not said (heard: ${got.said.join(' | ') || 'nothing'})` : `"${got.said.find((text) => POINT.test(text))}" ${num(got.seconds, 1)} s after the curtain lifted (the place is built first), though told before`);
        add('moon', 'the call answered', got.call === false, `call ${got.call}`);
      } else {
        const label = how === 'photo' ? 'photo mode' : 'a load that fails';
        add('moon', `${label}: no trip`, how === 'photo' ? got.transit === false : got.transits.some((each) => each.active === false && each.arrived === false), how === 'photo' ? `state.transit ${got.transit}` : `transits: ${got.transits.map((each) => `${each.active ? 'began' : each.arrived ? 'arrived' : 'failed'}`).join(', ') || 'none'}`);
        if (how === 'photo') add('moon', `${label}: says so`, got.said.includes('Not now.'), got.said.join(' | ') || 'nothing was said');
        add('moon', `${label}: no call left standing`, got.call === false && !got.said.some((text) => POINT.test(text)), `call ${got.call}; ${got.said.some((text) => POINT.test(text)) ? 'the pointer was said on Ceres' : 'no pointer was said on Ceres'}`);
      }
      await context.close();
    }
  }

  /* --------------------------------------------------------------- hop */
  if (run('hop')) {
    console.log('\n[hop] check 23');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageHop), 120000, 'the meters on the stair');
    record.hop = got;
    if (got.skipped) add('hop', 'one readout at a time', null, got.skipped);
    else {
      add('hop', 'never two in alternate frames', got.thrown && got.swaps <= 2, `${got.swaps} changes of readout in 240 frames (${got.titles.map((title) => `"${title}"`).join(', ')}); the meters yielded: ${got.yielded}`);
      add('hop', 'the meters again', got.back !== null && got.back >= 0.3 && got.back <= 2 && got.lever === 'thrown', got.back === null ? 'not back within 5 s' : `${num(got.back, 1)} s after the stair stopped feeding; the lever ${got.lever}`);
    }
    await context.close();
  }

  /* ------------------------------------------------------------ serial */
  if (run('serial')) {
    console.log('\n[serial] check 24');
    const { context, page } = await open();
    await settle(page);
    const got = await within(page.evaluate(pageSerial), 180000, 'the warm-up without background linking');
    record.serial = got;
    const early = got.approach.stages.filter((stage) => stage !== 'parts');
    add('serial', 'on approach: the parts only', early.length === 0 && got.approach.laid && got.approach.shapes && got.approach.seed && got.approach.variants === 0, `stages ${got.approach.stages.join(' > ') || 'none'}; ribbons ${got.approach.laid}, lines ${got.approach.shapes}, specimens ${got.approach.seed}; ${got.approach.variants} pairs seen; the warm-up ${got.approach.state}`);
    add('serial', 'the throw warms, then throws', got.flipped && got.stateAtThrow === 'warming' && got.thrown && got.warm === 'done', `the lever ${got.stateAtThrow}, then ${got.thrown ? 'thrown' : 'never thrown'}; stages ${got.stages.join(' > ')}; the warm-up ${got.warm}`);
    add('serial', 'the second throw: no program', got.grew === 0, `${got.grew} programs more`);
    await context.close();
  }

  // Check 19 is another script's run.
  console.log(`\n  --    the laps (check 19)                 node scripts/perf.mjs --url "${baseUrl}" --worlds ceres --quality all   and   --worlds moon`);
} catch (error) {
  console.log('[workshop] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0) {
  console.log('[workshop] nothing was checked');
  exitCode = 2;
}
if (out) {
  const file = join(out, 'workshop.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tiers, limits: { budget: BUDGET, adds: ADDS, yard: YARD, maxStep: MAX_STEP, hitch: HITCH }, checks, record, messages }));
  console.log(`[workshop] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[workshop] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
