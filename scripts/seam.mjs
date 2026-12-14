#!/usr/bin/env node
/**
 * The seam: drive over the horizon of a world that ends in its own curve, through the carry
 * to the far side and back inside the radius, ONE FIXED STEP AT A TIME, and FAIL when the
 * carry can be told from the steps before it. What is carried, where and why is written down
 * in src/contract/edge.ts; the hooks this leans on (`__zemanister.step`, `__zemanister.edge`) are in
 * src/core/game.ts.
 *
 *   OUTPOST_PORT=5181 npm run dev:test
 *   node scripts/seam.mjs --url "http://localhost:5181/" --worlds moon,ceres --out /abs/seam
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q and
 *                       nofx=1 (no post chain: the picture is compared pixel by pixel) are set
 *                       by this script.
 *   --worlds <a,b>      Worlds to drive, by id. Default moon,ceres. A world named here that
 *                       cannot be loaded, or that does not end in its own curve, is a failure.
 *   --bearings <a,b>    Compass bearings to drive out on, degrees (0 north, 90 east). Default
 *                       0,90,37. A bearing whose way out crosses a place, water or a step in
 *                       the ground is turned on by 7 degrees at a time until the way is clear;
 *                       the table says which bearing was driven.
 *   --inside <m>        How far inside the radius the rover starts. Default 30.
 *   --before <expr>     A JavaScript expression evaluated in the page for every run, once the
 *                       rover has been put on its start and before the world settles and the
 *                       first step is taken (awaited, if it gives a promise): a lever to
 *                       throw, a mode to set. If it throws, that run is not driven, which is
 *                       a failure. Default: nothing.
 *   --boost             Hold boost as well as full throttle.
 *   --quality <tier>    high | medium | low. Default high.
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --out <dir>         Where to write seam.json (every step of every run, not rounded), the
 *                       two shots of the worst pair (seam-worst-before.png, seam-worst-after.png)
 *                       and the two shots of every run whose picture test failed.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * WHAT IT DOES, per world and bearing. The rover is put `inside` metres inside the radius,
 * facing out; the world settles; the game is paused and from there stepped by hand
 * (`__zemanister.step(1)`: one fixed step, one update, one draw), full throttle, straight on,
 * until the rover has been carried round and is 5 m inside the radius on the far side. Every
 * step is recorded, not rounded: the rover's position as drawn and its body's, velocity, speed,
 * heading, quaternion, grounded, height above the ground under it, the camera's position from
 * the rover, its quaternion and field of view, the companion's place from the rover, the weight
 * of the bend and the count of carries. Round the carry a shot of the canvas is taken after
 * every step. The CARRY STEP, k, is the step in which `edge.wraps` went up.
 *
 * A stepped frame draws the bodies where they stood before the last step (see `step` in
 * src/core/game.ts), so "position" below is the drawn one, a step behind the body, and it
 * moves by exactly the velocity of the step before.
 *
 * WHAT FAILS (exit code 1), and what each failure means:
 *   one carry            `edge.wraps` went up some other number of times than once. 0: the rover
 *                        never got round (stopped, recalled, or the carry is not wired); 2 or
 *                        more: it was carried back again (the two sides do not agree where
 *                        the carry is).
 *   weight at the carry  The weight of the bend was not 1 on the step before the carry and on
 *                        the carry step: the far side was not hidden under the rover's own
 *                        dome, so the cut can be seen whatever else holds.
 *   grounded, out        Fewer than two wheels on the ground on a step between the radius and
 *                        the carry: the "fly out". The ground past the radius is not level,
 *                        not solid yet, or something launched the rover.
 *   grounded, in         The same from the carry back to the radius on the far side: the rover
 *                        was set down above or into the ground, or the far side was not built.
 *   carry position       The rover at step k is not where it was at k-1 plus one step of its
 *                        velocity plus the vector of the carry, to 2 cm; judged for the drawn
 *                        position (off: the interpolation was cut, the picture hops) and for
 *                        the body (off: the body was not moved by the vector the event gave).
 *   speed, heading, height above ground, tilt, camera from rover, camera rotation, camera
 *   fov, companion from rover
 *                        The change at the carry step, or at the step after it (a follower that
 *                        moved a frame late), is more than 1.5 times the largest change of the
 *                        30 steps before: that thing felt the carry. Speed: the body lost or
 *                        gained speed. Heading, tilt: it was turned. Height: it was dropped
 *                        or lifted. Camera: the rig was not moved by the vector, or it cut.
 *                        Companion: it was left behind, or it came in again beside the rover.
 *                        A change under a floor nobody could see (2 mm, 0.0001 rad, 0.005 m/s)
 *                        passes whatever the 30 steps before did.
 *   events               'rover:teleport', 'rover:respawn', 'zone:enter', 'ui:notice',
 *                        'cine:fade' (or the old 'rover:wrap') within 60 steps of the carry:
 *                        the carry was a teleport or a recall after all, or was announced.
 *   on screen            A notice, the signal pill or a place's banner came on within 60
 *                        steps of the carry, or a live region was given a new line to speak.
 *   shader programs      A program was linked during the drive: something first drawn out
 *                        there was not compiled with its world, which is a hitch on a real GPU.
 *   step time            A step's JavaScript took more than 25 ms. (Timings are noisy when the
 *                        machine is busy: repeat a failing run before believing this one. A
 *                        stepped game is paused, so the stream builds at the curtain's
 *                        allowance, not the drive's: the line says how much of the step it was.)
 *   picture              The shots one step before the carry and one step after it differ by
 *                        more than 1.5 times the most any two neighbouring shots of the
 *                        eight steps before differ by: in the mean difference per pixel, or in the share of
 *                        pixels that changed strongly. The minimap, the telemetry and the
 *                        control hints are left out. Something in the picture is not where the
 *                        step before left it: the sky, the stripes of the ground, a shadow,
 *                        dust, the tracks, or something that pops in or out.
 *   minimap              The minimap's own pixels before the carry and 8 steps after it differ
 *                        in more than 2% of the disc: it was not blank, and showed the world
 *                        change sides.
 * Exit code 2: the script itself failed (no page, no step hook, a step that never came back).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

/** WORLD_IDS of src/contract/ids.ts. (The Wheel is a ring, not a world that ends in its own curve: its seam is scripts/ring.mjs's, and here it is "not driven".) */
const WORLD_IDS = ['mercury', 'venus', 'earth', 'moon', 'wheel', 'mars', 'ceres', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'blackhole'];
/** EDGE of src/contract/edge.ts: where the rover is carried round, and how far past that it is recalled instead. */
const EDGE = { reach: 30, slack: 8, short: 2.75 };
/** Shots kept round the carry: the last is the step of the carry, the one before it the step before; the pairs among the rest are the usual change. */
const SHOTS = 10;
/** The carried rover must be where the step before left it, plus the vector, to this many metres. */
const POSITION_SLACK = 0.02;
/** A change at the carry may be this many times the largest of the steps before it. */
const FACTOR = 1.5;
/** How many steps before the carry set the measure. */
const BEFORE = 30;
/** Nothing may be told or shown within this many steps of the carry, either side. */
const QUIET = 60;
/** A step whose JavaScript took longer than this is a hitch, milliseconds. */
const HITCH = 25;
/** The picture: a mean difference under this many levels (of 255), and a share of strongly changed pixels under this, is no difference. */
const MEAN_FLOOR = 0.05;
const SHARE_FLOOR = 0.001;
/** A pixel changed strongly: any channel by more than this many levels. */
const STRONG = 24;
/** The minimap may differ across the carry in this share of its pixels (the arrow turns a little). */
const MINIMAP_SHARE = 0.02;
/** Changes smaller than these are nothing anyone could see: they pass whatever the steps before did. */
const FLOORS = { speed: 0.005, angle: 1e-4, metres: 0.002, fov: 0.005, companion: 0.005 };
/** What the interface can put over the picture, in the order of the bits of a step's `dom` (`.notice`, `.sig`, `.toast`). */
const BANNERS = ['a notice', 'the signal pill', "a place's banner"];

/* ------------------------------------------------------------ in the page */

/** Times every animation-frame callback of the page: `last` is the one that has just run. */
function installFrameTimer() {
  const raf = window.requestAnimationFrame.bind(window);
  const perf = { last: 0, raf };
  window.__seamPerf = perf;
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      const started = performance.now();
      try {
        callback(time);
      } finally {
        perf.last = performance.now() - started;
      }
    });
}

/**
 * Load one world, put the rover on its way out, let the world settle, pause, and leave
 * `window.__seam` behind: `run(mode)` steps the game and records, `finish()` hands the record
 * over and puts everything back.
 */
async function seamPrepare({ world, bearing, inside, boost, before, loadTimeout, hitchMs, reach, maxSteps, bannerNames }) {
  const zemanister = window.__zemanister;
  const ctx = zemanister.ctx;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const frame = () => new Promise((resolve) => window.__seamPerf.raf(resolve));

  // A run that died half way left its taps behind.
  if (window.__seam) window.__seam.finish();
  if (typeof zemanister.step !== 'function') return { skipped: 'this build has no __zemanister.step (src/core/game.ts)' };
  const liveEdge = zemanister.edge;
  const readEdge = liveEdge
    ? () => liveEdge
    : () => {
        const e = zemanister.state().edge;
        return e ? { active: e.active, weight: e.weight, past: e.past ?? -Infinity, wraps: e.wraps, shiftX: e.shift[0], shiftZ: e.shift[1] } : null;
      };
  if (!readEdge()) return { skipped: 'this build does not say where the edge is (__zemanister.edge, state().edge)' };

  /* The world: loaded, and one that ends in its own curve. */
  const worlds = ctx.worlds;
  if (typeof worlds.loaded === 'function' && !worlds.loaded(world)) {
    if (typeof worlds.load !== 'function') return { skipped: 'this build cannot load a world' };
    const loaded = await Promise.race([worlds.load(world), sleep(loadTimeout).then(() => 'timeout')]);
    if (loaded !== true) return { skipped: loaded === 'timeout' ? 'loading timed out' : 'it could not be loaded' };
  }
  let ground;
  try {
    ground = ctx.terrain.of(world);
  } catch {
    return { skipped: 'its ground is not built' };
  }
  if (!ground || ground.world !== world) return { skipped: 'its ground is not built' };
  const def = worlds.at(ground.center.x, ground.center.z);
  if (!def || def.id !== world) return { skipped: 'its data is not there' };
  if (def.surface !== 'field' || !def.rim || def.rim.kind !== 'curve') return { skipped: 'it does not end in its own curve (its rim is not "curve")' };

  /* The way out: clear of every place, dry, and with no step in the ground. */
  const cx = def.center[0];
  const cz = def.center[1];
  const R = def.radius;
  const at = (degrees, r) => {
    const a = (degrees * Math.PI) / 180;
    return { x: cx + Math.sin(a) * r, z: cz - Math.cos(a) * r };
  };
  const liquid = (x, z) => {
    const body = ctx.water && ctx.water.bodyAt ? ctx.water.bodyAt(x, z) : null;
    return body ? body.level : -Infinity;
  };
  const dry = (x, z) => ctx.terrain.surfaceAt(x, z) !== 'void' && !(liquid(x, z) > ctx.terrain.heightAt(x, z) + 0.3);
  const toSegment = (px, pz, a, b) => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(px - a.x - dx * t, pz - a.z - dz * t);
  };
  const discs = def.zones.map((zone) => ({ id: zone.id, x: zone.center[0], z: zone.center[1], r: zone.radius }));
  const home = def.life && def.life.settlement;
  if (home) discs.push({ id: 'the settlement', x: home.center[0], z: home.center[1], r: home.radius });
  const blockedAt = (degrees) => {
    const a = at(degrees, R - inside - 6);
    const b = at(degrees, R);
    for (const disc of discs) if (toSegment(disc.x, disc.z, a, b) <= disc.r + 8) return `it crosses "${disc.id}"`;
    let last = null;
    for (let r = R - inside - 6; r <= R; r += 1) {
      const p = at(degrees, r);
      if (!dry(p.x, p.z)) return `it is not dry ground ${Math.round(R - r)} m inside the radius`;
      const height = ctx.terrain.heightAt(p.x, p.z);
      if (last !== null && Math.abs(height - last) > 0.5) return `the ground steps ${Math.abs(height - last).toFixed(2)} m in a metre, ${Math.round(R - r)} m inside the radius`;
      last = height;
    }
    return null;
  };
  let used = ((bearing % 360) + 360) % 360;
  let turned = null;
  for (let tries = 0; ; tries++) {
    const blocked = blockedAt(used);
    if (!blocked) break;
    if (tries === 0) turned = blocked;
    if (tries >= 50) return { skipped: `no clear way out was found from bearing ${bearing} on (the first: ${turned})` };
    used = (used + 7) % 360;
  }
  const start = at(used, R - inside);
  const far = at(used, R + 60);
  const heading = Math.atan2(-(far.x - start.x), -(far.z - start.z));

  /* The picture must be the visitor's own: no intro, no flight, no dialog. */
  const calm = performance.now();
  while (!ctx.state.started || ctx.state.paused || ctx.state.cinematic || ctx.state.transit || (ctx.cameraRig && ctx.cameraRig.away)) {
    if (performance.now() - calm > 20000) {
      return { skipped: `the game never became the visitor's to drive (started ${ctx.state.started}, paused ${ctx.state.paused}, cinematic ${ctx.state.cinematic}, transit ${ctx.state.transit})` };
    }
    await sleep(100);
  }

  /* Arrive: the rover on its mark, everything round it built, as behind a curtain. */
  const rover = ctx.rover;
  const stream = ctx.stream;
  zemanister.drive({ throttle: 0, steer: 0, brake: true, boost: false });
  rover.teleport(start.x, start.z, heading);
  // What the caller wants done on the spot (--before), in the page's own scope: after the
  // start teleport, so that nothing a placement undoes is lost, and before the world settles,
  // so that whatever it sets off has settled too by the first step.
  if (before) {
    try {
      await (0, eval)(before);
    } catch (error) {
      return { skipped: `the --before expression threw: ${error && error.message ? error.message : String(error)}` };
    }
  }
  if (typeof stream.warm === 'function') await Promise.race([stream.warm(), sleep(20000)]);
  const settleStart = performance.now();
  for (;;) {
    const s = stream.stats();
    if ((s.waiting === 0 && s.sitesWaiting === 0) || performance.now() - settleStart > 30000) break;
    await sleep(100);
  }
  // On its wheels and still, the camera behind it and still.
  const cam = ctx.camera;
  let stillFor = 0;
  let lastX = NaN;
  let lastY = NaN;
  let lastZ = NaN;
  const restStart = performance.now();
  while (stillFor < 30 && performance.now() - restStart < 8000) {
    await frame();
    const dx = cam.position.x - rover.position.x;
    const dy = cam.position.y - rover.position.y;
    const dz = cam.position.z - rover.position.z;
    const moved = Math.hypot(dx - lastX, dy - lastY, dz - lastZ);
    const v = rover.velocity;
    stillFor = rover.grounded && Math.hypot(v.x, v.y, v.z) < 0.05 && moved < 0.001 ? stillFor + 1 : 0;
    lastX = dx;
    lastY = dy;
    lastZ = dz;
  }
  await sleep(400);
  // Arrival notices fade on wall time, even while stepping a paused game. Let them
  // finish before starting so the comparison still catches any HUD change on the drive.
  const arrival = [...document.querySelectorAll('.notice, .toast')];
  const until = performance.now() + 15000;
  while (arrival.some(el => el.classList.contains('is-on') || Number(getComputedStyle(el).opacity) > 0)) {
    if (performance.now() > until) return { skipped: 'arrival messages did not clear before the drive' };
    await frame();
  }
  const settleMs = performance.now() - settleStart;

  /* Pause: from here the game moves only when it is stepped. */
  ctx.events.emit('pause', { paused: true });
  if (!ctx.state.paused) return { skipped: 'the game would not pause' };
  zemanister.drive({ throttle: 1, steer: 0, brake: false, boost: boost === true });

  /* Who takes the time: every system's steps, the physics and the drawing are timed apart. */
  const parts = new Map();
  const restore = [];
  const timed = (owner, method, name) => {
    const original = owner[method];
    if (typeof original !== 'function') return;
    const had = Object.prototype.hasOwnProperty.call(owner, method);
    owner[method] = function (...args) {
      const started = performance.now();
      try {
        return original.apply(this, args);
      } finally {
        parts.set(name, (parts.get(name) ?? 0) + performance.now() - started);
      }
    };
    restore.push(() => {
      if (had) owner[method] = original;
      else delete owner[method];
    });
  };
  for (const [name, system] of Object.entries(zemanister.systems)) {
    timed(system, 'update', name);
    timed(system, 'fixedUpdate', name);
  }
  timed(ctx.physics, 'step', 'physics');
  timed(ctx.renderer, 'render', 'draw');

  /* What is heard, said and shown while it drives. */
  let current = 0;
  const events = [];
  const shifts = [];
  const offs = [];
  const brief = (payload) => {
    if (payload === undefined || payload === null) return '';
    try {
      return JSON.stringify(payload).slice(0, 120);
    } catch {
      return '';
    }
  };
  for (const type of ['rover:teleport', 'rover:respawn', 'zone:enter', 'ui:notice', 'cine:fade', 'rover:wrap']) {
    offs.push(ctx.events.on(type, (payload) => events.push({ step: current, type, detail: brief(payload) })));
  }
  // The payload is reused by the rover: the numbers are taken, not the object.
  offs.push(ctx.events.on('rover:shift', (payload) => shifts.push({ step: current, dx: payload.dx, dz: payload.dz })));

  const programList = () => ctx.renderer.info.programs ?? [];
  const seenPrograms = new Set(programList().map((program) => program.id));
  const compiled = [];
  const hitches = [];

  const liveEls = [...document.querySelectorAll('[aria-live], [role="status"], [role="alert"]')];
  const liveText = liveEls.map((el) => el.textContent ?? '');
  const spoken = [];
  const banners = ['.notice', '.sig', '.toast'].map((selector, j) => [bannerNames[j], document.querySelector(selector)]);
  const shown = [];
  let shownMask = 0;

  const mateRoot = ctx.scene.getObjectByName('companion') ?? null;
  const mate = ctx.scene.getObjectByName('companion:body') ?? mateRoot;

  const miniCanvas = document.querySelector('.hud-map-canvas');
  const grabMini = () => {
    if (!miniCanvas || miniCanvas.width === 0 || miniCanvas.getClientRects().length === 0) return null;
    const c = miniCanvas.getContext('2d');
    return c ? c.getImageData(0, 0, miniCanvas.width, miniCanvas.height).data : null;
  };
  const mini = { previous: null, latest: null, before: null };

  const wraps0 = readEdge().wraps;
  const dt = Number.isFinite(ctx.physics.world.timestep) && ctx.physics.world.timestep > 0 ? ctx.physics.world.timestep : 1 / 60;
  const names = [
    'x', 'y', 'z', 'bx', 'by', 'bz', 'vx', 'vy', 'vz', 'speed', 'heading', 'qx', 'qy', 'qz', 'qw', 'grounded', 'above', 'past', 'bodyPast',
    'cx', 'cy', 'cz', 'cqx', 'cqy', 'cqz', 'cqw', 'fov', 'mx', 'my', 'mz', 'weight', 'wraps', 'shiftX', 'shiftZ', 'js', 'bg', 'solid', 'dom',
  ];
  const log = Object.fromEntries(names.map((name) => [name, []]));
  let carriedAt = -1;
  let movedAt = -1;

  /** Write down the frame that has just been drawn. */
  function record() {
    const i = log.x.length;
    const p = rover.position;
    const q = rover.quaternion;
    const v = rover.velocity;
    const b = rover.body.translation();
    const e = readEdge();
    const s = stream.stats();
    const past = Math.hypot(p.x - cx, p.z - cz) - R;
    log.x.push(p.x);
    log.y.push(p.y);
    log.z.push(p.z);
    log.bx.push(b.x);
    log.by.push(b.y);
    log.bz.push(b.z);
    log.vx.push(v.x);
    log.vy.push(v.y);
    log.vz.push(v.z);
    log.speed.push(rover.speed);
    log.heading.push(rover.heading);
    log.qx.push(q.x);
    log.qy.push(q.y);
    log.qz.push(q.z);
    log.qw.push(q.w);
    log.grounded.push(rover.grounded ? 1 : 0);
    log.above.push(p.y - ctx.terrain.heightAt(p.x, p.z));
    log.past.push(past);
    log.bodyPast.push(Math.hypot(b.x - cx, b.z - cz) - R);
    log.cx.push(cam.position.x - p.x);
    log.cy.push(cam.position.y - p.y);
    log.cz.push(cam.position.z - p.z);
    log.cqx.push(cam.quaternion.x);
    log.cqy.push(cam.quaternion.y);
    log.cqz.push(cam.quaternion.z);
    log.cqw.push(cam.quaternion.w);
    log.fov.push(cam.fov);
    if (mate && mate.visible && (!mateRoot || mateRoot.visible)) {
      // Where it was drawn: its matrix is the last frame's.
      const m = mate.matrixWorld.elements;
      log.mx.push(m[12] - p.x);
      log.my.push(m[13] - p.y);
      log.mz.push(m[14] - p.z);
    } else {
      log.mx.push(null);
      log.my.push(null);
      log.mz.push(null);
    }
    log.weight.push(e.weight);
    log.wraps.push(e.wraps - wraps0);
    log.shiftX.push(e.shiftX);
    log.shiftZ.push(e.shiftZ);
    const js = i === 0 ? 0 : window.__seamPerf.last;
    log.js.push(js);
    log.bg.push(s.ms ?? 0);
    log.solid.push(typeof stream.solid === 'function' ? (stream.solid(p.x, p.z) ? 1 : 0) : 1);

    let mask = 0;
    for (let j = 0; j < banners.length; j++) {
      const el = banners[j][1];
      if (el && el.classList.contains('is-on')) mask |= 1 << j;
    }
    log.dom.push(mask);
    if (mask !== shownMask) {
      for (let j = 0; j < banners.length; j++) {
        if ((mask & (1 << j)) !== 0 && (shownMask & (1 << j)) === 0) shown.push({ step: i, what: banners[j][0], text: (banners[j][1].textContent ?? '').trim().slice(0, 140) });
      }
      shownMask = mask;
    }
    for (let j = 0; j < liveEls.length; j++) {
      const text = liveEls[j].textContent ?? '';
      if (text === liveText[j]) continue;
      liveText[j] = text;
      if (text.trim()) spoken.push({ step: i, where: liveEls[j].className || liveEls[j].tagName, text: text.trim().slice(0, 140) });
    }

    let fresh = null;
    for (const program of programList()) {
      if (seenPrograms.has(program.id)) continue;
      seenPrograms.add(program.id);
      (fresh ??= []).push(program.name || 'unnamed');
    }
    if (fresh) compiled.push({ step: i, past, programs: fresh });
    if (js > hitchMs) {
      const top = [...parts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
      hitches.push({ step: i, past, js, background: s.ms ?? 0, top: top.map(([name, ms]) => `${name} ${ms.toFixed(1)}`) });
    }

    if (carriedAt < 0 && i > 0 && log.wraps[i] > log.wraps[i - 1]) carriedAt = i;
    if (movedAt < 0 && events.some((event) => event.type === 'rover:respawn' || event.type === 'rover:teleport')) movedAt = i;
  }

  /** One fixed step, one update, one draw; then the record of it. */
  async function stepOnce() {
    if (!ctx.state.paused) throw new Error(`the game was resumed under the test at step ${log.x.length - 1} (a dialog, a place, the page view?)`);
    current = log.x.length;
    parts.clear();
    const gone = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve('timeout'), 15000);
      zemanister.step(1).then(
        (counts) => {
          clearTimeout(timer);
          resolve(counts);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });
    if (gone === 'timeout') throw new Error(`step ${current} did not come back in 15 s (is the page hidden, or did a frame throw?)`);
    record();
  }

  const last = () => log.x.length - 1;
  /** Metres the body moves in a step, at least a little: for "how many steps until". */
  const stride = () => {
    const i = last();
    return Math.max(Math.hypot(log.vx[i], log.vz[i]) * dt, 0.05);
  };
  /** No way made in four seconds of game. */
  const stuck = () => {
    const i = last();
    return carriedAt < 0 && i >= 300 && log.bodyPast[i] - log.bodyPast[i - 240] < 0.5;
  };

  const seam = {
    stop: null,
    minimap: null,
    /**
     * 'near': step until the body is a few steps short of where it is carried round (the shots
     * begin there). 'one': one step. 'end': step until the rover is back inside the radius on
     * the far side and the quiet after the carry has passed.
     */
    async run(mode) {
      let stop = null;
      let ran = 0;
      if (mode === 'one') {
        if (!mini.latest) mini.latest = grabMini();
        await stepOnce();
        mini.previous = mini.latest;
        mini.latest = grabMini();
        if (carriedAt === last()) mini.before = mini.previous;
      } else {
        for (;;) {
          const i = last();
          if (mode === 'near') {
            if (carriedAt >= 0) stop = 'carried';
            else if (log.bodyPast[i] >= reach - Math.max(3, 16 * stride())) stop = 'near';
          } else if (carriedAt >= 0) {
            if (i - carriedAt >= 70 && log.past[i] < -5) stop = 'done';
            else if (i - carriedAt >= 900) stop = 'it never came back inside the radius';
          } else if (ran >= 180) {
            stop = 'no carry';
          }
          if (!stop && movedAt >= 0 && (mode === 'near' || i - movedAt >= 30)) stop = 'the rover was moved (a respawn or a teleport)';
          if (!stop && stuck()) stop = 'the rover made no way';
          if (!stop && i >= maxSteps) stop = `the limit of ${maxSteps} steps`;
          if (stop) break;
          await stepOnce();
          ran++;
          if (carriedAt >= 0 && last() === carriedAt + 8 && mini.before && !seam.minimap) {
            const after = grabMini();
            if (after && after.length === mini.before.length) {
              let differ = 0;
              for (let at4 = 0; at4 < after.length; at4 += 4) {
                const d = Math.max(
                  Math.abs(after[at4] - mini.before[at4]),
                  Math.abs(after[at4 + 1] - mini.before[at4 + 1]),
                  Math.abs(after[at4 + 2] - mini.before[at4 + 2]),
                  Math.abs(after[at4 + 3] - mini.before[at4 + 3]),
                );
                if (d > 12) differ++;
              }
              seam.minimap = { differ, pixels: after.length / 4 };
            }
          }
        }
      }
      seam.stop = stop;
      const i = last();
      return { stop, step: i, bodyPast: log.bodyPast[i], past: log.past[i], carriedAt, movedAt, stride: stride() };
    },
    /** Hand the record over, and put the game back as it was found. */
    finish() {
      zemanister.drive(null);
      for (const undo of restore) undo();
      for (const off of offs) off();
      if (ctx.state.paused) ctx.events.emit('pause', { paused: false });
      delete window.__seam;
      return { log, events, shifts, compiled, hitches, spoken, shown, minimap: seam.minimap, stop: seam.stop };
    },
  };
  window.__seam = seam;
  record();

  /* Where the shots are taken, and what of them is left out of the comparison. */
  const box = ctx.canvas.getBoundingClientRect();
  const masks = [];
  for (const selector of ['.hud-map', '.hud-tel', '.hud-hints']) {
    const el = document.querySelector(selector);
    const r = el ? el.getBoundingClientRect() : null;
    if (!r || r.width === 0 || r.height === 0) continue;
    masks.push({ what: selector, x: r.left - box.left - 8, y: r.top - box.top - 8, width: r.width + 16, height: r.height + 16 });
  }

  return {
    world,
    asked: bearing,
    bearing: used,
    turned,
    radius: R,
    center: [cx, cz],
    start: [start.x, start.z],
    heading,
    dt,
    tier: ctx.quality.settings.tier,
    settleMs: Math.round(settleMs),
    companion: mate !== null,
    minimap: grabMini() !== null,
    clip: { x: box.left, y: box.top, width: box.width, height: box.height },
    masks,
  };
}

/** In a blank page: how much two shots differ, the masked rectangles left out. */
async function compareShots({ a, b, masks, clipWidth, strongAt }) {
  const load = async (base64) => {
    const text = atob(base64);
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  };
  const [first, second] = await Promise.all([load(a), load(b)]);
  const width = first.width;
  const height = first.height;
  if (second.width !== width || second.height !== height) return { error: `the two shots differ in size (${width}x${height}, ${second.width}x${second.height})` };
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.drawImage(first, 0, 0);
  const da = c.getImageData(0, 0, width, height).data;
  c.clearRect(0, 0, width, height);
  c.drawImage(second, 0, 0);
  const db = c.getImageData(0, 0, width, height).data;

  const skip = new Uint8Array(width * height);
  const scale = width / clipWidth;
  for (const mask of masks) {
    const x0 = Math.max(0, Math.floor(mask.x * scale));
    const y0 = Math.max(0, Math.floor(mask.y * scale));
    const x1 = Math.min(width, Math.ceil((mask.x + mask.width) * scale));
    const y1 = Math.min(height, Math.ceil((mask.y + mask.height) * scale));
    for (let y = y0; y < y1; y++) skip.fill(1, y * width + x0, y * width + x1);
  }

  let sum = 0;
  let strong = 0;
  let pixels = 0;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let i = 0, at = 0; i < skip.length; i++, at += 4) {
    if (skip[i]) continue;
    const dr = Math.abs(da[at] - db[at]);
    const dg = Math.abs(da[at + 1] - db[at + 1]);
    const dbl = Math.abs(da[at + 2] - db[at + 2]);
    sum += (dr + dg + dbl) / 3;
    pixels++;
    if (dr > strongAt || dg > strongAt || dbl > strongAt) {
      strong++;
      const x = i % width;
      const y = (i - x) / width;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return {
    mean: pixels ? sum / pixels : 0,
    strong,
    share: pixels ? strong / pixels : 0,
    pixels,
    // Where the strongly changed pixels lie, in the shot's own pixels: left, top, right, bottom.
    box: strong > 0 ? [x0, y0, x1, y1] : null,
  };
}

/* ------------------------------------------------------- in node: judging */

const num = (value, digits = 3) => (value === null || value === undefined || !Number.isFinite(value) ? 'n/a' : value.toFixed(digits));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/**
 * Judge one run. `picture` is the comparison of the shots round the carry ({ early, across }),
 * or a string saying why there is none. Returns the lines of the table: `ok` true, false, or
 * null where there was nothing to judge (said, not counted).
 */
function judge(run, picture) {
  const { info, log, events, shifts, compiled, hitches, spoken, shown, minimap } = run;
  const n = log.x.length;
  const dt = info.dt;
  const checks = [];
  const add = (name, ok, text) => checks.push({ name, ok, text });

  const carries = [];
  for (let i = 1; i < n; i++) if (log.wraps[i] > log.wraps[i - 1]) carries.push(i);
  const k = carries.length > 0 ? carries[0] : -1;
  const heard = `'rover:shift' heard ${shifts.length === 1 ? 'once' : `${shifts.length} times`}`;
  if (carries.length === 1) {
    add('one carry', true, `1 (edge.wraps went up once, at step ${k}; ${heard})`);
  } else if (carries.length === 0) {
    let furthest = 0;
    for (let i = 1; i < n; i++) if (log.bodyPast[i] > log.bodyPast[furthest]) furthest = i;
    add(
      'one carry',
      false,
      `0 carries in ${n - 1} steps (${heard}). The body got ${num(log.bodyPast[furthest], 2)} m past the radius at step ${furthest} (the carry is at ${EDGE.reach}) and ended ${num(log.bodyPast[n - 1], 2)} m past it at ${num(Math.hypot(log.vx[n - 1], log.vz[n - 1]), 2)} m/s; the drive stopped because: ${run.stop ?? 'it ended'}`,
    );
  } else {
    add('one carry', false, `${carries.length} carries, at steps ${carries.join(', ')} (${heard}): judged below at the first`);
  }

  const summary = { carries: carries.length, step: k };
  if (k < 0) {
    for (const name of ['weight at the carry', 'grounded, out', 'grounded, in', 'carry position', 'changes at the carry', 'events', 'on screen', 'picture', 'minimap']) {
      add(name, null, 'not judged: there was no carry');
    }
  } else {
    const speedAt = Math.hypot(log.vx[k - 1], log.vz[k - 1]);
    summary.from = log.bodyPast[k - 1];
    summary.to = log.bodyPast[k];
    summary.speed = speedAt;
    summary.shift = [log.shiftX[k], log.shiftZ[k]];
    summary.shiftLength = Math.hypot(log.shiftX[k], log.shiftZ[k]);
    summary.swerved = wrapAngle(log.heading[k] - log.heading[0]);

    /* The premise: the rover's own dome hides the far side. */
    const w0 = log.weight[k - 1];
    const w1 = log.weight[k];
    add('weight at the carry', w0 >= 0.999 && w1 >= 0.999, `${num(w0, 4)} on the step before, ${num(w1, 4)} on the carry step (must be 1)`);

    /* On the ground, out and in. */
    let out = k;
    while (out > 0 && log.past[out - 1] >= 0) out--;
    const air = (from, to) => {
      const steps = [];
      for (let i = from; i <= to; i++) if (!log.grounded[i]) steps.push(i);
      return steps;
    };
    const told = (steps, from, to) => {
      const first = steps[0];
      let high = first;
      for (const i of steps) if (log.above[i] > log.above[high]) high = i;
      const unsolid = steps.filter((i) => !log.solid[i]).length;
      return `in the air on ${steps.length} of ${to - from + 1} steps: first at step ${first} (${first - k >= 0 ? '+' : ''}${first - k} from the carry), ${num(log.past[first], 2)} m past the radius; highest ${num(log.above[high], 3)} m above the ground at step ${high} (it rides at ${num(log.above[0], 3)} m at rest)${unsolid ? `; the ground was not solid yet on ${unsolid} of them` : ''}`;
    };
    if (log.past[k - 1] < 0) {
      add('grounded, out', null, `not judged: the carry came ${num(-log.past[k - 1], 2)} m INSIDE the radius`);
    } else {
      // A hop that began on the plain (the rover arrives at the radius already in the air: a
      // crest inside it threw it, as crests do on a light world) is not the far side's doing:
      // judged from where the wheels are first down past the radius.
      let landed = out;
      while (landed < k && !log.grounded[landed]) landed++;
      const flown = air(landed, k);
      const arrived = landed > out ? ` (it reached the radius in the air and came down ${landed - out} steps later, ${num(log.past[landed], 2)} m past it)` : '';
      add('grounded, out', flown.length === 0, flown.length === 0 ? `on the ground on all ${k - landed + 1} steps from the radius (step ${landed}) to the carry (step ${k})${arrived}` : told(flown, landed, k));
    }
    let back = k + 1;
    while (back < n && log.past[back] >= 0) back++;
    if (back >= n) {
      const flown = air(k + 1, n - 1);
      add('grounded, in', false, `the rover was not back inside the radius when the drive ended (${num(log.past[n - 1], 2)} m past it, ${n - 1 - k} steps after the carry: ${run.stop ?? 'it ended'})${flown.length ? `; ${told(flown, k + 1, n - 1)}` : ''}`);
    } else {
      const flown = air(k + 1, back);
      add('grounded, in', flown.length === 0, flown.length === 0 ? `on the ground on all ${back - k} steps from the carry to the radius on the far side (step ${back})` : told(flown, k + 1, back));
    }

    /* Where it was, plus a step of its velocity, plus the vector. */
    const off = (px, py, pz, i) =>
      Math.hypot(
        px[i] - (px[i - 1] + log.vx[i - 1] * dt + (i === k ? log.shiftX[k] : 0)),
        py[i] - (py[i - 1] + log.vy[i - 1] * dt),
        pz[i] - (pz[i - 1] + log.vz[i - 1] * dt + (i === k ? log.shiftZ[k] : 0)),
      );
    const usual = (px, py, pz) => {
      let most = 0;
      for (let i = Math.max(2, k - BEFORE); i < k; i++) most = Math.max(most, off(px, py, pz, i));
      return most;
    };
    const drawnOff = off(log.x, log.y, log.z, k);
    const bodyOff = off(log.bx, log.by, log.bz, k);
    const vector = `the vector (${num(log.shiftX[k], 3)}, ${num(log.shiftZ[k], 3)}), ${num(summary.shiftLength, 3)} m long (2 x (radius + reach) - short is ${num(2 * (info.radius + EDGE.reach) - EDGE.short, 3)}, rounded to whole ground cells on both axes)`;
    add(
      'carry position',
      drawnOff <= POSITION_SLACK && bodyOff <= POSITION_SLACK,
      `as drawn ${num(drawnOff * 1000, 2)} mm off, the body ${num(bodyOff * 1000, 2)} mm off (limit ${POSITION_SLACK * 1000} mm; the largest of the ${BEFORE} steps before: ${num(usual(log.x, log.y, log.z) * 1000, 2)} and ${num(usual(log.bx, log.by, log.bz) * 1000, 2)} mm); ${vector}`,
    );

    /* What changed at the carry, against what changes on any step. */
    const up = (i) => {
      const x = log.qx[i];
      const y = log.qy[i];
      const z = log.qz[i];
      const w = log.qw[i];
      return [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
    };
    const between = (a, b) => {
      const cross = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
      return Math.atan2(cross, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
    };
    const turn = (i) => {
      // Two unit quaternions an angle t apart are 2 sin(t / 4) apart as vectors (the nearer of the two signs).
      const sign = log.cqx[i] * log.cqx[i - 1] + log.cqy[i] * log.cqy[i - 1] + log.cqz[i] * log.cqz[i - 1] + log.cqw[i] * log.cqw[i - 1] < 0 ? -1 : 1;
      const gap = Math.hypot(log.cqx[i] - sign * log.cqx[i - 1], log.cqy[i] - sign * log.cqy[i - 1], log.cqz[i] - sign * log.cqz[i - 1], log.cqw[i] - sign * log.cqw[i - 1]);
      return 4 * Math.asin(Math.min(1, gap / 2));
    };
    const mated = (i) => log.mx[i] !== null && log.mx[i - 1] !== null;
    const present = (i) => log.mx[i] !== null;
    const series = [
      { name: 'speed', unit: 'm/s', floor: FLOORS.speed, change: (i) => Math.abs(log.speed[i] - log.speed[i - 1]) },
      { name: 'heading', unit: 'rad', floor: FLOORS.angle, change: (i) => Math.abs(wrapAngle(log.heading[i] - log.heading[i - 1])) },
      { name: 'height above ground', unit: 'm', floor: FLOORS.metres, change: (i) => Math.abs(log.above[i] - log.above[i - 1]) },
      { name: 'tilt', unit: 'rad', floor: FLOORS.angle, change: (i) => between(up(i), up(i - 1)) },
      { name: 'camera from rover', unit: 'm', floor: FLOORS.metres, change: (i) => Math.hypot(log.cx[i] - log.cx[i - 1], log.cy[i] - log.cy[i - 1], log.cz[i] - log.cz[i - 1]) },
      { name: 'camera rotation', unit: 'rad', floor: FLOORS.angle, change: turn },
      { name: 'camera fov', unit: 'deg', floor: FLOORS.fov, change: (i) => Math.abs(log.fov[i] - log.fov[i - 1]) },
      {
        name: 'companion from rover',
        unit: 'm',
        floor: FLOORS.companion,
        has: mated,
        change: (i) => Math.hypot(log.mx[i] - log.mx[i - 1], log.my[i] - log.my[i - 1], log.mz[i] - log.mz[i - 1]),
      },
    ];
    const from = k - BEFORE;
    const after = Math.min(k + 1, n - 1);
    for (const each of series) {
      // The first step of all starts from a frame of the running game: it is no measure.
      if (from < 2) {
        add(each.name, null, `not judged: the carry came at step ${k}, with fewer than ${BEFORE} stepped steps before it`);
        continue;
      }
      let counted = BEFORE;
      if (each.has) {
        // The companion: there on both sides of the carry, or on neither.
        const was = present(k - 1);
        const is = present(k) && present(after);
        counted = 0;
        for (let i = from; i < k; i++) if (each.has(i)) counted++;
        if (!was && !present(k) && !present(after) && counted === 0) {
          add(each.name, null, 'not judged: no companion was on show');
          continue;
        }
        if (was !== is) {
          add(each.name, false, was ? 'the companion was on show on the step before the carry and gone at it, or on the step after' : 'the companion was not on show on the step before the carry and came in at it, or on the step after');
          continue;
        }
        if (counted < 5) {
          add(each.name, null, `not judged: the companion was on show on only ${counted} of the ${BEFORE} steps before the carry`);
          continue;
        }
      }
      let most = 0;
      for (let i = from; i < k; i++) if (!each.has || each.has(i)) most = Math.max(most, each.change(i));
      const here = each.change(k);
      const next = after > k ? each.change(after) : 0;
      const worst = Math.max(here, next);
      const limit = Math.max(FACTOR * most, each.floor);
      add(
        each.name,
        worst <= limit,
        `${num(here, 5)} ${each.unit} at the carry step, ${num(next, 5)} on the step after; the largest of the ${counted} before ${num(most, 5)}; limit ${num(limit, 5)}${limit === each.floor ? ' (the floor)' : ''}${worst > limit ? `: ${num(worst / (most || each.floor), 1)} times the usual` : ''}`,
      );
    }

    /* Nothing told, nothing shown. */
    const near = (step) => Math.abs(step - k) <= QUIET;
    const signed = (step) => `${step - k >= 0 ? '+' : ''}${step - k}`;
    const loud = events.filter((event) => near(event.step));
    add(
      'events',
      loud.length === 0,
      loud.length === 0
        ? `none of rover:teleport, rover:respawn, zone:enter, ui:notice, cine:fade within ${QUIET} steps of the carry${n - 1 - k < QUIET ? ` (only ${n - 1 - k} steps were driven after it)` : ''}`
        : loud.map((event) => `'${event.type}' ${signed(event.step)} steps from the carry${event.detail ? ` ${event.detail}` : ''}`).join('; '),
    );
    const seen = [];
    for (let j = 0; j < BANNERS.length; j++) {
      let first = -1;
      // Only what COMES ON near the carry: a notice that was already up when the quiet began
      // (the companion's hello, a prop knocked over on the way out) has nothing to do with it.
      for (let i = Math.max(1, k - QUIET); i <= Math.min(n - 1, k + QUIET) && first < 0; i++) {
        if ((log.dom[i] & (1 << j)) !== 0 && (log.dom[i - 1] & (1 << j)) === 0) first = i;
      }
      if (first < 0) continue;
      const line = [...shown].reverse().find((entry) => entry.what === BANNERS[j] && entry.step <= first);
      seen.push(`${BANNERS[j]} came on ${signed(first)} steps from the carry${line && line.text ? ` ("${line.text}")` : ''}`);
    }
    for (const line of spoken) if (near(line.step)) seen.push(`a live region (${line.where}) was given "${line.text}" ${signed(line.step)} steps from the carry`);
    add('on screen', seen.length === 0, seen.length === 0 ? `no notice, signal pill or banner came on, and nothing new was spoken, within ${QUIET} steps of the carry` : seen.join('; '));
  }

  /* Nothing compiled, nothing slow: the whole drive. */
  const where = (step) => (k >= 0 ? `${step - k >= 0 ? '+' : ''}${step - k} steps from the carry` : `step ${step}`);
  add(
    'shader programs',
    compiled.length === 0,
    compiled.length === 0
      ? `none linked in ${n - 1} steps`
      : compiled.map((entry) => `${plural(entry.programs.length, 'program')} (${entry.programs.join(', ')}) ${where(entry.step)}, ${num(entry.past, 1)} m past the radius`).join('; '),
  );
  let slowest = 1;
  for (let i = 2; i < n; i++) if (log.js[i] > log.js[slowest]) slowest = i;
  const slow = [...hitches].sort((a, b) => b.js - a.js);
  add(
    'step time',
    slow.length === 0,
    slow.length === 0
      ? `the slowest step took ${num(n > 1 ? log.js[slowest] : 0, 1)} ms of JavaScript (${n > 1 ? where(slowest) : 'no step'}; limit ${HITCH})`
      : `${plural(slow.length, 'step')} over ${HITCH} ms: ${slow
          .slice(0, 3)
          .map((hitch) => `${num(hitch.js, 1)} ms ${where(hitch.step)}, ${num(hitch.past, 1)} m past the radius (${hitch.top.join(', ')}; background building ${num(hitch.background, 1)} ms)`)
          .join('; ')}`,
  );

  if (k >= 0) {
    /* The picture. */
    if (typeof picture === 'string') {
      add('picture', false, `not compared: ${picture}`);
    } else {
      const { early, across } = picture;
      const meanLimit = Math.max(FACTOR * early.mean, MEAN_FLOOR);
      const shareLimit = Math.max(FACTOR * early.share, SHARE_FLOOR);
      const ok = across.mean <= meanLimit && across.share <= shareLimit;
      summary.picture = across.mean / Math.max(early.mean, MEAN_FLOOR / FACTOR);
      add(
        'picture',
        ok,
        `mean difference ${num(across.mean, 3)} levels across the carry, ${num(early.mean, 3)} at most in the steps before (limit ${num(meanLimit, 3)}); pixels changed by more than ${STRONG} levels ${num(across.share * 100, 3)}% across, ${num(early.share * 100, 3)}% earlier (limit ${num(shareLimit * 100, 3)}%)${
          !ok && across.box ? `; the strong changes lie in x ${across.box[0]}..${across.box[2]}, y ${across.box[1]}..${across.box[3]} of the shot` : ''
        }`,
      );
    }
    /* The minimap. */
    if (!info.minimap) add('minimap', null, 'not judged: no minimap is on show at this size');
    else if (!minimap) add('minimap', null, 'not judged: the minimap was not caught on both sides of the carry');
    else {
      const limit = Math.round(minimap.pixels * MINIMAP_SHARE);
      add('minimap', minimap.differ <= limit, `${minimap.differ} of ${minimap.pixels} of its pixels differ between the step before the carry and 8 steps after it (limit ${limit})`);
    }
  }

  return { checks, summary, failed: checks.filter((check) => check.ok === false).map((check) => check.name) };
}

function print(run, verdict) {
  const { info, log } = run;
  const { checks, summary } = verdict;
  const n = log.x.length;
  const bearing = info.bearing === info.asked ? `bearing ${info.bearing}` : `bearing ${info.bearing} (${info.asked} asked${info.turned ? `: ${info.turned}` : ''})`;
  console.log(`\n${info.world}  ${bearing}  (${info.tier}; radius ${info.radius} m; ${n - 1} steps of ${num(info.dt * 1000, 2)} ms; settled in ${info.settleMs} ms)`);
  if (summary.carries > 0) {
    console.log(
      `  carried at step ${summary.step}: the body from ${num(summary.from, 2)} m past the radius to ${num(summary.to, 2)} m past it on the far side, at ${num(summary.speed, 2)} m/s, ${num((summary.swerved * 180) / Math.PI, 2)} degrees off the heading it set out on`,
    );
  }
  const width = Math.max(...checks.map((check) => check.name.length)) + 2;
  for (const check of checks) {
    const mark = check.ok === true ? 'ok  ' : check.ok === false ? 'FAIL' : '--  ';
    console.log(`  ${mark}  ${check.name.padEnd(width)}${check.text}`);
  }
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const has = (name) => argv.includes(`--${name}`);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('seam.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`seam.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('seam.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5181 npm run dev:test) and give that');
  process.exit(2);
}
const worlds = arg('worlds', 'moon,ceres').split(',').map((id) => id.trim()).filter(Boolean);
const bearings = arg('bearings', '0,90,37').split(',').map((value) => Number(value.trim()));
const inside = Number(arg('inside', '30'));
const before = arg('before', null);
const boost = has('boost');
const tier = arg('quality', 'high');
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));

for (const id of worlds) {
  if (!WORLD_IDS.includes(id)) {
    console.error(`seam.mjs: unknown world "${id}" (${WORLD_IDS.join(', ')})`);
    process.exit(2);
  }
}
if (bearings.length === 0 || bearings.some((value) => !Number.isFinite(value))) {
  console.error('seam.mjs: --bearings takes degrees, e.g. 0,90,37');
  process.exit(2);
}
if (!['high', 'medium', 'low'].includes(tier)) {
  console.error(`seam.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
if (!Number.isFinite(inside) || inside < 10 || !Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('seam.mjs: --inside takes metres (10 or more), --size takes WxH');
  process.exit(2);
}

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

console.log('[seam] One fixed step at a time through the carry. Headless Chrome has no real GPU: what is judged is where things are, what is drawn and the JavaScript time, not GPU time.');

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

const runs = [];
const skipped = [];
const messages = [];
let exitCode = 0;

try {
  const url = new URL(baseUrl);
  url.searchParams.set('autostart', '1');
  url.searchParams.set('mute', '1');
  url.searchParams.set('q', tier);
  url.searchParams.set('nofx', '1');
  const context = await browser.newContext({ viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 });
  await context.addInitScript(installFrameTimer);
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  await page.waitForTimeout(1500);

  /* Drive every run first: nothing else is open beside the game while it is stepped. */
  for (const world of worlds) {
    for (const asked of bearings) {
     // A way out that a rock or a post blocks short of the radius says nothing about the carry:
     // the next direction but one is tried instead, a few times, and the table says which was driven.
     for (let attempt = 0, bearing = asked; attempt < 4; attempt++, bearing = (asked + attempt * 13) % 360) {
      const label = `${world} bearing ${bearing}`;
      const info = await within(
        page.evaluate(seamPrepare, { world, bearing, inside, boost, before, loadTimeout: timeout, hitchMs: HITCH, reach: EDGE.reach, maxSteps: 3600, bannerNames: BANNERS }),
        timeout + 120000,
        `${label}: getting ready`,
      );
      if (info.skipped) {
        skipped.push({ world, bearing, reason: info.skipped });
        console.log(`[seam] ${label}: not driven: ${info.skipped}`);
        exitCode = 1;
        break;
      }
      let record = null;
      const shots = [];
      try {
        // Up to a few steps short of the carry, in the page; then a shot after every step until it has come.
        let status = await within(page.evaluate(() => window.__seam.run('near')), 240000, `${label}: the drive out`);
        if (status.stop === 'near') {
          for (let taken = 0; taken < 400; taken++) {
            shots.push({ step: status.step, png: await page.screenshot({ type: 'png', clip: info.clip }) });
            if (shots.length > SHOTS) shots.shift();
            if (status.carriedAt >= 0 || status.movedAt >= 0 || status.bodyPast > EDGE.reach + EDGE.slack + 6) break;
            status = await within(page.evaluate(() => window.__seam.run('one')), 30000, `${label}: a step`);
          }
        }
        status = await within(page.evaluate(() => window.__seam.run('end')), 240000, `${label}: the drive in`);
        console.log(`[seam] ${label}: ${status.step} steps driven${status.carriedAt >= 0 ? `, carried at step ${status.carriedAt}` : ', NOT carried'} (${status.stop})`);
      } finally {
        record = await page.evaluate(() => (window.__seam ? window.__seam.finish() : null)).catch(() => null);
      }
      if (!record) throw new Error(`${label}: the record of the drive was lost`);
      const blocked = record.stop === 'the rover made no way' && attempt < 3;
      if (blocked) console.log(`[seam] ${label}: blocked short of the radius, trying another way out`);
      else runs.push({ info, ...record, shots });
      await page.waitForTimeout(300);
      if (!blocked) break;
     }
    }
  }
  await page.close();

  /* Compare the shots in a blank page, judge, print. */
  const blank = await context.newPage();
  const compare = (a, b, info) =>
    blank.evaluate(compareShots, { a: a.png.toString('base64'), b: b.png.toString('base64'), masks: info.masks, clipWidth: info.clip.width, strongAt: STRONG });
  let worst = null;
  for (const run of runs) {
    const carries = [];
    for (let i = 1; i < run.log.wraps.length; i++) if (run.log.wraps[i] > run.log.wraps[i - 1]) carries.push(i);
    const k = carries.length > 0 ? carries[0] : -1;
    let picture = 'there was no carry';
    if (k >= 0) {
      const shots = run.shots;
      const inOrder = shots.length === SHOTS && shots.every((shot, i) => shot.step === k - (SHOTS - 1) + i);
      if (!inOrder) {
        picture = `the shots caught were of steps ${shots.map((shot) => shot.step).join(', ') || '(none)'}, and the carry came at step ${k}, ${num(run.log.bodyPast[k - 1], 2)} m past the radius (expected at ${EDGE.reach}): the four steps k-3 … k were not all caught`;
      } else {
        // The usual change between two steps: the largest of the pairs before the carry, each
        // measure by itself (one pair alone is at the mercy of that step's dust).
        let early = null;
        for (let i = 0; i + 2 < SHOTS && !(early && early.error); i++) {
          const pair = await compare(shots[i], shots[i + 1], run.info);
          if (pair.error) early = pair;
          else if (!early) early = pair;
          else early = { ...early, mean: Math.max(early.mean, pair.mean), share: Math.max(early.share, pair.share) };
        }
        const across = await compare(shots[SHOTS - 2], shots[SHOTS - 1], run.info);
        picture = early.error || across.error ? (early.error ?? across.error) : { early, across };
      }
    }
    const verdict = judge(run, picture);
    run.verdict = verdict;
    run.picture = picture;
    print(run, verdict);
    if (verdict.failed.length > 0) exitCode = Math.max(exitCode, 1);
    if (typeof picture !== 'string') {
      const ratio = verdict.summary.picture ?? 0;
      if (!worst || ratio > worst.ratio) worst = { ratio, run };
      if (out && verdict.failed.includes('picture')) {
        mkdirSync(out, { recursive: true });
        const stem = join(out, `seam-${run.info.world}-${run.info.bearing}`);
        writeFileSync(`${stem}-before.png`, run.shots[SHOTS - 2].png);
        writeFileSync(`${stem}-after.png`, run.shots[SHOTS - 1].png);
        console.log(`  wrote ${stem}-before.png and ${stem}-after.png`);
      }
    }
  }
  await blank.close();
  if (out && worst) {
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'seam-worst-before.png'), worst.run.shots[SHOTS - 2].png);
    writeFileSync(join(out, 'seam-worst-after.png'), worst.run.shots[SHOTS - 1].png);
    console.log(
      `\n[seam] the worst pair (${worst.run.info.world} bearing ${worst.run.info.bearing}: the carry changed the picture ${num(worst.ratio, 2)} times as much as the largest of the steps before it) is in ${join(out, 'seam-worst-before.png')} and ${join(out, 'seam-worst-after.png')}`,
    );
  }
  await context.close();
} catch (error) {
  console.log('[seam] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (runs.length === 0 && exitCode === 0) {
  console.log('[seam] nothing was driven');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'seam.json');
  writeFileSync(
    file,
    JSON.stringify({
      note: 'Every step of every run, not rounded. Step k of a run is the first whose wraps is larger than the step before.',
      url: baseUrl,
      before,
      limits: { edge: EDGE, positionSlack: POSITION_SLACK, factor: FACTOR, before: BEFORE, quiet: QUIET, hitchMs: HITCH, meanFloor: MEAN_FLOOR, shareFloor: SHARE_FLOOR, strong: STRONG, minimapShare: MINIMAP_SHARE, floors: FLOORS },
      runs: runs.map(({ shots, ...rest }) => ({ ...rest, shotSteps: shots.map((shot) => shot.step) })),
      skipped,
      messages,
    }),
  );
  console.log(`[seam] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failedRuns = runs.filter((run) => run.verdict && run.verdict.failed.length > 0);
console.log(
  `\n[seam] ${plural(runs.length, 'run')}, ${failedRuns.length} failed${skipped.length ? `, ${skipped.length} not driven` : ''}${
    failedRuns.length ? `: ${failedRuns.map((run) => `${run.info.world} ${run.info.bearing} (${run.verdict.failed.join(', ')})`).join('; ')}` : ''
  }`,
);
process.exit(exitCode);
