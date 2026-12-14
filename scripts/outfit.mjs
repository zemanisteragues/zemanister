#!/usr/bin/env node
/**
 * The outfit: what the passport's stamps earn the rover (a paint per world, a pennant at 3
 * stamps, bright lamps at 6, a light for every world with the last), checked in a running
 * game against what section 6 of the plan asks ("Unlocks", 1 to 9), and FAIL when one of them
 * does not hold.
 * What is earned and worn is decided in src/core/outfit.ts and drawn in src/vehicle/outfit.ts;
 * the hook this leans on is `__zemanister.systems.outfit.debug`.
 *
 *   OUTPOST_PORT=5181 npm run dev:test
 *   node scripts/outfit.mjs --url "http://localhost:5181/" --out /abs/outfit
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q and
 *                       companion=0 (the companion must not stand in a pixel that is read) are
 *                       set by this script, and each part adds its own.
 *   --quality <tier>    high | medium | low. Default high.
 *   --parts <a,b,…>     Which parts to run: main, bare, college, calm, touch, returning.
 *                       Default: all, in that order.
 *   --out <dir>         Where to write outfit.json (every expectation with its numbers) and the
 *                       pictures a person should look at: the rover in Mars's paint at Mars's
 *                       port, in the black hole's paint at the black hole's, the pennant
 *                       streaming seen from abeam, the full outfit on the Moon, the panel.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * THE PARTS, each in a browser context of its own (so each starts with an empty passport):
 *   main       1280x720. Checks 1 to 5, 7 (keyboard and pad), the photo half of 8, and 9, in
 *              the order a visit would meet them: a new visitor on the Moon; a second stamp
 *              (Mars) and the rover at Mars's port; the black hole's stamp landing by itself as
 *              the third, and the rover at its port; back on the Moon the pennant in the air of
 *              a drive; photo mode in the middle of a repaint; the sixth stamp; every stamp; a
 *              reload; a reset; an unearned choice; the Rover panel; a ghost.
 *   bare       The same first view with ?skip=outfit: its draw calls and triangles are what
 *              the stock rover of `main` must cost (check 1).
 *   college    ?for=college: the visit starts on Ceres, whose stamp is the passport's first
 *              and repaints nothing (check 6).
 *   calm       ?motion=reduced (check 8): a paint never in mid-turn, the pennant still at
 *              rest, the ring still.
 *   touch      A phone (390x844, touch): every chip and switch of the panel at least 44 px,
 *              and a tap chooses (check 7).
 *   returning  A passport from before there were outfits (four stamps kept, no outfit kept):
 *              the one line 10 s after the start, and not again after a reload.
 *
 * WHAT FAILS (exit code 1), by the number of the plan's check:
 *   1  a new visitor's rover is not the stock one: what is worn, the three paints read back
 *      from the hull, the vertices drawn of the two lengthened geometries, or its cost in
 *      draw calls and triangles against ?skip=outfit.
 *   2  the second stamp: its line is not "Passport stamp: Mars · 2 of 13. Rover: new paint
 *      Mars. Change it in the passport"; the paint is cut instead of turned, or takes more
 *      than 0.7 s of game (42 frames); the hull does not read back Mars's three colours; a
 *      draw call or a triangle is added. THE PAINT STANDS OFF ITS WORLD: at Mars's port, from
 *      straight astern, the middle of the hull's stern plate and the ground 3 m to either
 *      side of the rover are less than 0.25 apart (sRGB, 0 … 1); at the black hole's port the
 *      same pixel of the black hole's paint is not brighter than 0.5. (A strip of nine pixels
 *      is read each time, through the post chain: it is the visitor's own picture.)
 *   3  the third stamp flies no pennant of 3 bands; streaming, it is under 40 px wide seen
 *      from abeam at the chase view's distance; it does not point astern after 3 s of
 *      throttle (fly.z > 0.7), hang at rest (fly.y < -0.7), or swing forward in reverse.
 *      THE DRIVE is down a road of the Moon (its open ground is a wood with boulders and a
 *      sundial in it: a rover that has run into one of them is in no air for a pennant to
 *      stream in). If the rover is not doing 5 m/s after its 3 s on any of the runs tried,
 *      that fails by itself, and says which runs and how fast.
 *   4  the sixth stamp does not add exactly 36 triangles and no draw call; with every stamp
 *      there is not a light for every world turning at about 0.42 rad/s, or the whole outfit
 *      costs more than 192 triangles (OUTFIT_TRIANGLES), a draw call, a program, a texture or a
 *      geometry. (Each pair of pictures that is held against each other is taken in one pause
 *      of the game: what the world itself brings into the picture meanwhile is not the outfit's.)
 *   5  a chosen paint is lost by a later stamp or a reload; an unearned paint (chosen through
 *      the debug hook, or written into the store by hand) is worn; a reset does not undress
 *      the rover at once.
 *   6  the college visit's first stamp speaks of the rover or repaints it.
 *   7  the panel: not "Newest" and a paint for every world, an unearned one not disabled or
 *      not saying why, the status line not what is worn, the arrow keys, a pad's accept or a
 *      tap not choosing, a chip or (on a phone) a switch under 44 px (read once the dialog has
 *      come in: on its way it is drawn at 98.5 % of its size).
 *   8  reduced motion: the paint was seen in mid-turn, the pennant was rewritten at rest, or
 *      the ring turned. Photo mode opened in the middle of a repaint shows a half-turned paint.
 *   9  `ctx.rover.makeGhost(color)` is not two meshes in that colour, fully shown, with the
 *      bend among its uniforms.
 *   said       what a stamp earned unsaid by its line did not follow as a notice within 6 s;
 *              a returning visitor was not told once.
 *   storage    a key beginning with "outpost." was left, or the game recorded a failure.
 * Exit code 2: the script itself failed (no page, no outfit system, a world that would not load).
 *
 * WHAT IT CANNOT TELL. Headless Chrome has no real GPU. Whether the paints look right
 * on their own worlds, and whether the pennant reads as cloth, is for a person: the pictures
 * in --out are for that.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

/** STOCK and three rows of LIVERIES in src/contract/outfit.ts. */
const STOCK = { hull: '#f1eef9', shade: '#cfcae3', accent: '#ff7a3d' };
const MARS = { hull: '#f6e6d2', shade: '#b4674a', accent: '#35e0cf' };
const VENUS = { hull: '#e6c878', shade: '#54433f', accent: '#ff6a1c' };
/** WORLD_IDS.length of src/contract/ids.ts: a stamp, a paint, a band of the pennant and a light for each. Whoever adds a world changes it here. */
const WORLD_COUNT = 13;
/** What `fitOutfit` adds to the lamps and to the whip's tip, vertices (src/vehicle/outfit.ts): the tip gains 36 a world (a span of the pennant, 12, and a light, 24). */
const LAMP_VERTICES = 108;
const TIP_VERTICES = 36 * WORLD_COUNT;
/** The whole outfit over the stock rover, triangles at the most: the lamps' 36, and 12 a world (a span's four and a light's eight). Reckoned, not driven. */
const OUTFIT_TRIANGLES = 36 + 12 * WORLD_COUNT;
/** OUTFIT.blend is 0.6 s: a paint has turned within 0.7 s of game, which is this many frames at the most. */
const BLEND_FRAMES = 42;
/** OUTFIT.lights.spin, rad/s, and how far off it a measured rate may be (more on a machine that draws under 30 frames a second: the rig's step is capped). */
const SPIN = 0.42;
const SPIN_SLACK = 0.08;
/** The paint and the ground: this far apart in sRGB (0 … 1); a pale paint in the dark: brighter than this. */
const STAND_OFF = 0.25;
const BRIGHT = 0.5;
/** The pennant streaming, seen from abeam at 1280x720: at least this wide, CSS pixels. */
const PENNANT_PX = 40;
/**
 * The drive the pennant is judged in is one on which the rover GOT AWAY: after its 3 s of throttle it is doing
 * this much, m/s, or more. (The Moon's rover reaches its 14 m/s in a little over two seconds; one that has run
 * into something is doing next to nothing.) And how many runs are tried for one.
 */
const AWAY = 5;
const RUN_TRIES = 5;
/** A control under a finger, CSS pixels. */
const FINGER = 44;
/** A strip this many pixels wide and one high is read for a colour. */
const STRIP = 9;
const PARTS = ['main', 'bare', 'college', 'calm', 'touch', 'returning'];
const STORE_KEY = 'zemanister.outfit.v1';

/* ------------------------------------------------------------ in the page */

/** Leave `window.__outfitTest` behind: what every part reads the game through. */
function install() {
  const zem = window.__zemanister;
  const ctx = zem.ctx;
  const raf = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const mode = (values) => {
    const counts = new Map();
    let best = values[0];
    for (const value of values) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
      if (counts.get(value) > counts.get(best)) best = value;
    }
    return best;
  };
  const t = {
    /** Every notice asked of the interface since the page was opened (or since it was last emptied). */
    notices: [],
    debug: () => zem.systems.outfit?.debug ?? null,
    sleep,
    async frames(n) {
      for (let i = 0; i < n; i++) await raf();
    },
    /** The rover's state as plain numbers (the live object would not cross to the script). */
    rover() {
      const r = t.debug()?.rover;
      return r ? { livery: { ...r.livery }, blend: r.blend, bands: r.bands, fly: { ...r.fly }, lamps: r.lamps, lights: r.lights, turn: r.turn, wrote: r.wrote } : null;
    },
    /** On its wheels and still, with nothing left for the stream to build: up to `ms`. */
    async settle(ms = 15000) {
      const rover = ctx.rover;
      const started = performance.now();
      let still = 0;
      while (still < 30 && performance.now() - started < ms) {
        await raf();
        const v = rover.velocity;
        const s = ctx.stream.stats();
        still = (rover.grounded || rover.swimming) && Math.hypot(v.x, v.y, v.z) < 0.05 && s.waiting === 0 && s.sitesWaiting === 0 ? still + 1 : 0;
      }
      return still >= 30;
    },
    /** The chase view's own distance and elevation, pinned straight astern of the rover; `turn` degrees round from there. */
    view(turn = 0, pitch = 17, distance = 13) {
      zem.cam((ctx.rover.heading * 180) / Math.PI + turn, pitch, distance);
    },
    /**
     * Draw calls and triangles of the picture as it stands: the game is paused for it, so that
     * nothing drifts, ripples or builds between the frames that are counted. The most common
     * of `frames` readings, and whether all of them agreed.
     */
    async stats(frames = 10) {
      const was = ctx.state.paused;
      if (!was) ctx.events.emit('pause', { paused: true });
      await t.frames(3);
      const calls = [];
      const triangles = [];
      for (let i = 0; i < frames; i++) {
        const s = await zem.renderStats();
        calls.push(s.calls);
        triangles.push(s.triangles);
      }
      if (!was) ctx.events.emit('pause', { paused: false });
      await t.frames(2);
      return { calls: mode(calls), triangles: mode(triangles), steady: new Set(calls).size === 1 && new Set(triangles).size === 1 };
    },
    /** Where a point of the ground `metres` to the rover's right (negative: left) is in the picture, CSS pixels. */
    ground(metres) {
      const rover = ctx.rover;
      const f = rover.forward;
      const x = rover.position.x - f.z * metres;
      const z = rover.position.z + f.x * metres;
      const frame = ctx.canvas.getBoundingClientRect();
      const p = rover.position.clone().set(x, ctx.terrain.heightAt(x, z), z).project(ctx.camera);
      return { x: frame.left + (p.x * 0.5 + 0.5) * frame.width, y: frame.top + (0.5 - p.y * 0.5) * frame.height };
    },
    /**
     * Wait until nothing of the page's own is still moving `el` or what holds it. A dialog
     * comes in over a third of a second from 98.5 % of its size (overlay.css, `modal-in`), and
     * a box read in that time is that much too small: a 44 px chip reads 43.3. True once it
     * is at rest; false if it is not after `ms`.
     */
    async atRest(el, ms = 3000) {
      const started = performance.now();
      const moving = () => document.getAnimations().some((animation) => animation.playState !== 'finished' && animation.effect?.target?.contains(el) === true);
      // Two frames first: an animation the page has only just asked for starts with the next frame drawn.
      await t.frames(2);
      while (moving()) {
        if (performance.now() - started > ms) return false;
        await raf();
      }
      return true;
    },
    /**
     * Straight runs of `length` metres on the world the rover is on, the likeliest to be open
     * first: each is { x, z, heading, on } (where it starts, the way it goes, and what it lies
     * on, for the report). Empty on a world of decks.
     *
     * FIRST DOWN A ROAD, and back up it. A road is the one strip of a world that is kept bare
     * for a rover at speed: no rock, trunk, lamp or thing to find stands on its paint. So a
     * line whose every metre is on the paint, with `clear` metres of paint to spare on either
     * side of it, is open.
     * THEN OUTWARD OVER THE OPEN GROUND along a bearing, ending well inside the radius. That
     * ground is only as open as the data says, and the data does not say much: the boulders,
     * the trees and the eight things to find off the Moon's roads are laid out by the scatter
     * and the life, not written down as places. (Asked for 90 m, the first bearing of the Moon
     * to pass these tests was 81: through a wood and into the sundial.) So whoever drives a
     * run must see that the rover got away on it, and take the next if it did not.
     *
     * Every run keeps 10 m off every place and is dry, with no step in the ground.
     */
    runs(length = 64, clear = 1.5) {
      const def = ctx.worlds.current;
      if (def.surface !== 'field') return [];
      const [cx, cz] = def.center;
      const toSegment = (px, pz, a, b) => {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const k = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(px - a.x - dx * k, pz - a.z - dz * k);
      };
      const discs = def.zones.map((zone) => ({ x: zone.center[0], z: zone.center[1], r: zone.radius }));
      const home = def.life && def.life.settlement;
      if (home) discs.push({ x: home.center[0], z: home.center[1], r: home.radius });
      const heading = (a, b) => Math.atan2(-(b.x - a.x), -(b.z - a.z));
      /** The straight line from a to b, metre by metre: off every place, dry, with no step; `paint`: on a road's paint all the way, with room on either side. */
      const open = (a, b, paint) => {
        if (discs.some((disc) => toSegment(disc.x, disc.z, a, b) <= disc.r + 10)) return false;
        const span = Math.hypot(b.x - a.x, b.z - a.z);
        const ux = (b.x - a.x) / span;
        const uz = (b.z - a.z) / span;
        let last = null;
        for (let d = 0; d <= span; d += 1) {
          const x = a.x + ux * d;
          const z = a.z + uz * d;
          const height = ctx.terrain.heightAt(x, z);
          const body = ctx.water.bodyAt(x, z);
          if (ctx.terrain.surfaceAt(x, z) === 'void' || (body && body.level > height + 0.3)) return false;
          if (last !== null && Math.abs(height - last) > 0.4) return false;
          last = height;
          if (paint && [-clear, 0, clear].some((side) => ctx.terrain.surfaceAt(x - uz * side, z + ux * side) !== 'road')) return false;
        }
        return true;
      };
      const out = [];
      /* The roads: their centre-lines as the game smooths them (src/world/roads.ts: Catmull-Rom through the control points, a sample a metre or so). */
      const spline = (p0, p1, p2, p3, k) => 0.5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k * k + (3 * p1 - p0 - 3 * p2 + p3) * k * k * k);
      for (const road of def.roads ?? []) {
        const control = road.points;
        const line = [];
        for (let i = 0; i + 1 < control.length; i++) {
          const p0 = control[Math.max(0, i - 1)];
          const p1 = control[i];
          const p2 = control[i + 1];
          const p3 = control[Math.min(control.length - 1, i + 2)];
          const steps = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1])));
          for (let s = 0; s < steps; s++) line.push({ x: spline(p0[0], p1[0], p2[0], p3[0], s / steps), z: spline(p0[1], p1[1], p2[1], p3[1], s / steps) });
        }
        // The first stretch of it that a straight line can follow.
        for (let i = 0; i < line.length; i += 2) {
          const a = line[i];
          const b = line.find((point, k) => k > i && Math.hypot(point.x - a.x, point.z - a.z) >= length);
          if (!b) break;
          if (!open(a, b, true)) continue;
          out.push({ x: a.x, z: a.z, heading: heading(a, b), on: `the road "${road.id}"` });
          out.push({ x: b.x, z: b.z, heading: heading(b, a), on: `the road "${road.id}", the other way` });
          break;
        }
      }
      /* The open ground. */
      const end = def.radius - 25;
      const start = end - length;
      const at = (degrees, r) => {
        const a = (degrees * Math.PI) / 180;
        return { x: cx + Math.sin(a) * r, z: cz - Math.cos(a) * r };
      };
      for (let bearing = 0; start >= 20 && bearing < 360; bearing += 9) {
        const b = at(bearing, end);
        if (!open(at(bearing, start - 6), b, false)) continue;
        const from = at(bearing, start);
        out.push({ x: from.x, z: from.z, heading: heading(from, b), on: `open ground on bearing ${bearing}` });
      }
      return out;
    },
  };
  ctx.events.on('ui:notice', ({ text }) => t.notices.push(text));
  window.__outfitTest = t;
}

/** In a blank page: the mean colour of a small PNG, three channels 0 … 1. */
async function meanOf(base64) {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.drawImage(bitmap, 0, 0);
  const data = c.getImageData(0, 0, bitmap.width, bitmap.height).data;
  const sum = [0, 0, 0];
  for (let at = 0; at < data.length; at += 4) {
    sum[0] += data[at];
    sum[1] += data[at + 1];
    sum[2] += data[at + 2];
  }
  const pixels = data.length / 4;
  return sum.map((value) => value / pixels / 255);
}

/* ---------------------------------------------------------------- in node */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('outfit.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`outfit.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('outfit.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5181 npm run dev:test) and give that');
  process.exit(2);
}
const tier = arg('quality', 'high');
if (!['high', 'medium', 'low'].includes(tier)) {
  console.error(`outfit.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const parts = arg('parts', PARTS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of parts) {
  if (!PARTS.includes(name)) {
    console.error(`outfit.mjs: unknown part "${name}" (${PARTS.join(', ')})`);
    process.exit(2);
  }
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));

const num = (value, digits = 2) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : 'n/a');
const show = (value) => JSON.stringify(value);
const same = (a, b) => a !== null && b !== null && a !== undefined && Object.keys(b).every((key) => a[key] === b[key]) && Object.keys(a).length === Object.keys(b).length;
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const rgb = (c) => `(${c.map((v) => num(v)).join(', ')})`;

/** Every expectation: which part, the plan's check, what was expected, whether it held, what was found. */
const checks = [];
const messages = [];
let current = '';
const expect = (check, name, ok, found) => {
  checks.push({ part: current, check, name, ok: ok === true, found });
  console.log(`  ${ok === true ? 'ok  ' : 'FAIL'}  ${String(check).padEnd(9)}${name}${found ? `: ${found}` : ''}`);
};

/** The address of one part: the caller's, with what the script sets and what the part adds. */
function address(extra = {}) {
  const url = new URL(baseUrl);
  url.searchParams.set('autostart', '1');
  url.searchParams.set('mute', '1');
  url.searchParams.set('q', tier);
  url.searchParams.set('companion', '0');
  for (const [key, value] of Object.entries(extra)) url.searchParams.set(key, value);
  return url.href;
}

/** True once `test` holds in the page; false if it has not within `ms`. */
async function until(page, test, input, ms) {
  try {
    await page.waitForFunction(test, input, { timeout: ms, polling: 100 });
    return true;
  } catch {
    return false;
  }
}

/** Open (or reload) the game, wait for the visit to have started, and install the hooks. */
async function ready(page, url) {
  if (url) await page.goto(url, { waitUntil: 'load', timeout });
  else await page.reload({ waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  await page.waitForFunction(() => window.__zemanister.state().started === true, null, { timeout: 20000 });
  await page.evaluate(install);
}

async function newPage(context, label) {
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') messages.push(`[${label}] [console.${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => messages.push(`[${label}] [pageerror] ${error.stack || error.message}`));
  return page;
}

/** The outfit system is there and the rover can be dressed: without that nothing below means anything. */
async function mustFit(page) {
  const state = await page.evaluate(() => {
    const o = window.__outfitTest.debug();
    return o ? o.state() : null;
  });
  if (!state) throw new Error('there is no "outfit" system (is it installed in src/main.ts, or skipped?)');
  if (!state.fits) throw new Error('the rover cannot be dressed: RoverApi.wear is not there (src/vehicle/rover.ts, src/vehicle/mesh.ts)');
  return state;
}

/** What every part ends on: nothing kept under the old name, nothing the game recorded as failed. */
async function leaveClean(page) {
  const left = await page.evaluate(() => ({
    old: Object.keys(window.localStorage).filter((key) => key.startsWith('outpost.')),
    failures: [...window.__zemanister.failures],
  }));
  expect('storage', 'no key begins with "outpost."', left.old.length === 0, left.old.join(', '));
  expect('storage', 'the game recorded no failure', left.failures.length === 0, left.failures.join(', '));
}

const shot = async (page, name) => {
  if (!out) return;
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, name), await page.screenshot({ type: 'png' }));
  console.log(`  wrote ${join(out, name)}`);
};

/** The mean colour of a strip of the picture, STRIP pixels wide and one high, centred on (x, y). */
async function colourAt(page, blank, x, y) {
  const view = page.viewportSize();
  const left = Math.round(x) - (STRIP - 1) / 2;
  const top = Math.round(y);
  if (left < 0 || top < 0 || left + STRIP > view.width || top + 1 > view.height) return null;
  const png = await page.screenshot({ type: 'png', clip: { x: left, y: top, width: STRIP, height: 1 } });
  return blank.evaluate(meanOf, png.toString('base64'));
}

/** Stamp a world as an arrival would, and watch the paint turn: what was said, how the turn went, what the hull reads back. */
async function grantAndWatch(world) {
  const t = window.__outfitTest;
  const o = t.debug();
  t.notices.length = 0;
  const started = performance.now();
  window.__zemanister.passport.grant(world);
  const first = o.rover.blend;
  let low = first;
  let frames = 0;
  while (o.rover.blend < 1 && frames < 240) {
    await t.frames(1);
    frames++;
    low = Math.min(low, o.rover.blend);
  }
  const seconds = (performance.now() - started) / 1000;
  await t.frames(2);
  return { first, low, frames, seconds, notices: [...t.notices], colors: o.colors(), worn: o.state().worn, rover: t.rover() };
}

/* ------------------------------------------------------------- the parts */

async function partMain(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  // The page the pictures are decoded in comes first, so that the game is the one in front.
  const blank = await context.newPage();
  const page = await newPage(context, 'main');
  await page.bringToFront();
  const result = {};
  await ready(page, address());
  await mustFit(page);

  /* 1. A new visitor: the stock rover, at the stock cost. */
  if (!(await until(page, () => window.__outfitTest.notices.some((text) => text.startsWith('Passport stamp: Moon')), null, 15000))) {
    throw new Error("the Moon's stamp was never said: the visit did not start on the Moon");
  }
  const fresh = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const o = t.debug();
    await t.settle();
    t.view();
    await t.frames(4);
    return { state: o.state(), colors: o.colors(), ranges: o.ranges(), rover: t.rover(), notices: [...t.notices], stats: await t.stats() };
  });
  result.fresh = fresh;
  expect(1, 'the first stamp of a passport says nothing of the rover', fresh.notices.filter((text) => text.startsWith('Passport stamp')).join(' | ') === `Passport stamp: Moon · 1 of ${WORLD_COUNT}`, show(fresh.notices));
  expect(1, 'worn: the stock paint and no fitting', same(fresh.state.worn, { paint: 'moon', pennant: false, lamps: false, lights: false }), show(fresh.state.worn));
  expect(1, `colors() ${STOCK.hull} / ${STOCK.shade} / ${STOCK.accent}`, same(fresh.colors, STOCK), show(fresh.colors));
  expect(
    1,
    'ranges(): the lamps and the tip draw the vertices they had',
    fresh.ranges !== null && fresh.ranges.lamps[0] === fresh.ranges.lamps[1] - LAMP_VERTICES && fresh.ranges.tip[0] === fresh.ranges.tip[1] - TIP_VERTICES,
    show(fresh.ranges),
  );
  expect(1, 'nothing kept until something is chosen or said', fresh.state.stored === false);

  /* 2. The second stamp: said on the stamp's own line, turned over 0.6 s, no cost. */
  const second = await page.evaluate(grantAndWatch, 'mars');
  result.second = second;
  expect(2, 'the line of the second stamp', second.notices[0] === `Passport stamp: Mars · 2 of ${WORLD_COUNT}. Rover: new paint Mars. Change it in the passport`, show(second.notices));
  expect(2, 'the paint turns: not a cut', second.first < 1, `blend ${num(second.first)} as the stamp landed`);
  expect(2, `blend reaches 1 within 0.7 s of game (${BLEND_FRAMES} frames)`, second.rover.blend === 1 && second.frames <= BLEND_FRAMES, `${second.frames} frames, ${num(second.seconds)} s by the clock`);
  expect(2, `colors() ${MARS.hull} / ${MARS.shade} / ${MARS.accent}`, same(second.colors, MARS), show(second.colors));
  const painted = await page.evaluate(() => window.__outfitTest.stats());
  expect(
    2,
    'draw calls and triangles unchanged by a paint',
    painted.calls === fresh.stats.calls && painted.triangles === fresh.stats.triangles,
    `${fresh.stats.calls} calls, ${fresh.stats.triangles} triangles before; ${painted.calls}, ${painted.triangles} after${fresh.stats.steady && painted.steady ? '' : ' (the readings were not steady)'}`,
  );

  /* 2, the paint against its world: Mars's paint at Mars's port. */
  const atMars = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const went = await window.__zemanister.teleport('base');
    const settled = await t.settle();
    t.view();
    await t.sleep(2500);
    return { went, settled, world: window.__zemanister.state().world, hull: t.debug().measure().hull, sides: [t.ground(3), t.ground(-3)] };
  });
  if (!atMars.went || atMars.world !== 'mars') throw new Error('Mars could not be reached');
  await shot(page, 'outfit-mars.png');
  if (!atMars.hull) {
    expect(2, "the hull's stern plate is in the picture at Mars's port", false, 'measure().hull is null');
  } else {
    const hull = await colourAt(page, blank, atMars.hull.x + atMars.hull.width / 2, atMars.hull.y + atMars.hull.height / 2);
    const ground = [];
    for (const side of atMars.sides) ground.push(await colourAt(page, blank, side.x, side.y));
    const gaps = ground.map((colour) => (hull && colour ? apart(hull, colour) : NaN));
    result.mars = { box: atMars.hull, hull, ground, gaps };
    expect(
      2,
      `Mars's paint stands off Mars's ground by ${STAND_OFF} or more`,
      gaps.every((gap) => gap >= STAND_OFF),
      `hull ${hull ? rgb(hull) : 'not read'}; ground to the right ${ground[0] ? rgb(ground[0]) : 'not read'}, ${num(gaps[0])} apart; to the left ${ground[1] ? rgb(ground[1]) : 'not read'}, ${num(gaps[1])} apart`,
    );
  }

  /* 3. The third stamp lands by itself: the black hole's, at its port. And its paint there. */
  await page.evaluate(() => {
    window.__outfitTest.notices.length = 0;
  });
  const went = await page.evaluate(() => window.__zemanister.teleport('horizon'));
  if (!went) throw new Error('the black hole could not be reached');
  const stamped = await until(page, () => window.__zemanister.state().passport.stamps.includes('blackhole'), null, 15000);
  const third = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const o = t.debug();
    await t.sleep(1200);
    o.choose({ paint: 'blackhole' });
    await t.settle();
    t.view();
    await t.sleep(1500);
    return { notices: [...t.notices], worn: o.state().worn, rover: t.rover(), hull: o.measure().hull };
  });
  result.third = third;
  expect(3, "the black hole's stamp lands at its port", stamped);
  expect(3, 'its line names the paint and the pennant, and the hint is not said twice', third.notices.includes(`Passport stamp: Black hole · 3 of ${WORLD_COUNT}. Rover: new paint Black hole and the pennant`), show(third.notices));
  expect(3, 'a pennant of 3 bands', third.worn.pennant === true && third.rover.bands === 3, `bands ${third.rover.bands}`);
  await shot(page, 'outfit-blackhole.png');
  if (!third.hull) {
    expect(2, "the hull's stern plate is in the picture at the black hole's port", false, 'measure().hull is null');
  } else {
    const hull = await colourAt(page, blank, third.hull.x + third.hull.width / 2, third.hull.y + third.hull.height / 2);
    const light = hull ? (hull[0] + hull[1] + hull[2]) / 3 : NaN;
    result.blackhole = { box: third.hull, hull, light };
    expect(2, `the black hole's paint is brighter than ${BRIGHT} at the black hole`, light > BRIGHT, `hull ${hull ? rgb(hull) : 'not read'}, ${num(light)} bright`);
  }

  /* 3, the pennant in the air of a drive: back on the Moon, down a road. */
  const drive = await page.evaluate(
    async ({ away, tries }) => {
      const t = window.__outfitTest;
      const zem = window.__zemanister;
      const ctx = zem.ctx;
      const o = t.debug();
      if (!(await zem.teleport('launch'))) return { error: 'the Moon could not be reached' };
      await t.settle();
      const runs = t.runs().slice(0, tries);
      if (runs.length === 0) return { error: 'no straight run was found on the Moon' };
      // A run is only as open as the data says (see `runs`): the first on which the rover gets away is the one that is judged.
      const tried = [];
      let run = null;
      let ahead = null;
      for (const next of runs) {
        zem.drive(null);
        await zem.teleport(next);
        await t.settle();
        // From abeam, at the chase view's own distance: the streamer's length is across the picture.
        t.view(90, 12);
        zem.drive({ throttle: 1, steer: 0, brake: false, boost: false });
        await t.sleep(3000);
        run = next;
        ahead = { fly: { ...o.rover.fly }, speed: ctx.rover.speed, box: o.measure().pennant };
        tried.push(`${ahead.speed.toFixed(1)} m/s on ${next.on}`);
        if (ahead.speed >= away) break;
      }
      return { run, ahead, tried };
    },
    { away: AWAY, tries: RUN_TRIES },
  );
  if (drive.error) throw new Error(drive.error);
  await shot(page, 'outfit-pennant.png');
  const rest = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const zem = window.__zemanister;
    const ctx = zem.ctx;
    const o = t.debug();
    // To rest in a straight line: the service brakes (the throttle against the way it goes) down to a crawl, then the handbrake holds it.
    zem.drive({ throttle: -1, steer: 0, brake: false, boost: false });
    const braking = performance.now();
    while (ctx.rover.speed > 1 && performance.now() - braking < 6000) await t.frames(1);
    zem.drive({ throttle: 0, steer: 0, brake: true, boost: false });
    await t.settle(10000);
    await t.sleep(1500);
    const still = { fly: { ...o.rover.fly }, speed: ctx.rover.speed };
    zem.drive({ throttle: -1, steer: 0, brake: false, boost: false });
    await t.sleep(2500);
    const astern = { fly: { ...o.rover.fly }, speed: ctx.rover.speed };
    zem.drive({ throttle: 0, steer: 0, brake: true, boost: false });
    await t.settle(10000);
    zem.drive(null);
    return { still, astern };
  });
  result.drive = { ...drive, ...rest };
  expect(3, `the drive the pennant is judged in: the rover got away (${AWAY} m/s or more after 3 s of throttle)`, drive.ahead.speed >= AWAY, drive.tried.join('; then '));
  expect(3, 'after 3 s of throttle the pennant streams astern (fly.z > 0.7)', drive.ahead.fly.z > 0.7, `fly.z ${num(drive.ahead.fly.z)} at ${num(drive.ahead.speed, 1)} m/s on ${drive.run.on}`);
  expect(3, `streaming, it is at least ${PENNANT_PX} px wide from abeam`, drive.ahead.box !== null && drive.ahead.box.width >= PENNANT_PX, drive.ahead.box ? `${num(drive.ahead.box.width, 1)} x ${num(drive.ahead.box.height, 1)} px` : 'measure().pennant is null');
  expect(3, 'at rest it hangs (fly.y < -0.7)', rest.still.fly.y < -0.7, `fly.y ${num(rest.still.fly.y)} at ${num(rest.still.speed, 2)} m/s`);
  expect(3, 'in reverse it swings forward (fly.z < 0)', rest.astern.fly.z < 0, `fly.z ${num(rest.astern.fly.z)} at ${num(rest.astern.speed, 1)} m/s`);

  /* 8, photo mode in the middle of a repaint: the picture that is kept is not half painted. */
  const photo = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const zem = window.__zemanister;
    const o = t.debug();
    o.choose({ paint: 'newest' });
    await t.sleep(900);
    t.notices.length = 0;
    zem.passport.grant('venus');
    const turning = o.rover.blend;
    const opened = zem.photo.open();
    await t.frames(2);
    const kept = { blend: o.rover.blend, photo: zem.state().photo, hull: o.rover.livery.hull };
    zem.photo.close();
    await t.frames(3);
    // Pinned from here on: a later stamp must leave it.
    o.choose({ paint: 'blackhole' });
    await t.sleep(900);
    return { turning, opened, kept, notices: [...t.notices] };
  });
  result.photo = photo;
  expect(2, 'the fourth stamp is said without the hint', photo.notices[0] === `Passport stamp: Venus · 4 of ${WORLD_COUNT}. Rover: new paint Venus`, show(photo.notices));
  expect(8, 'photo mode within 0.2 s of a stamp: blend 1', photo.turning < 1 && photo.opened === true && photo.kept.photo === true && photo.kept.blend === 1 && photo.kept.hull === VENUS.hull, show(photo));

  /* 4. The sixth stamp: bright lamps, exactly 36 triangles. */
  const lamps = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const zem = window.__zemanister;
    const ctx = zem.ctx;
    const o = t.debug();
    await t.settle();
    t.view();
    await t.frames(4);
    zem.passport.grant('earth');
    await t.sleep(900);
    const before = o.rover.lamps;
    // The two pictures that are held against each other are taken in ONE pause, the stamp landing between them, so
    // that all they differ by is what the stamp put on the rover. Taken a second apart with the game running, they
    // differ as well by whatever of the world came into the picture meanwhile: one draw call of 16 triangles was
    // once counted as the lamps', which draw inside a mesh the rover already has and can add no call.
    ctx.events.emit('pause', { paused: true });
    const five = await t.stats();
    t.notices.length = 0;
    zem.passport.grant('ceres');
    const six = await t.stats();
    ctx.events.emit('pause', { paused: false });
    await t.sleep(900);
    return { before, five, six, rover: t.rover(), worn: o.state().worn, notices: [...t.notices], bar: o.measure().bar };
  });
  result.lamps = lamps;
  expect(4, 'the sixth stamp is said with the lamps', lamps.notices[0] === `Passport stamp: Ceres · 6 of ${WORLD_COUNT}. Rover: new paint Ceres and bright lamps`, show(lamps.notices));
  expect(4, 'bright lamps are worn from the sixth stamp, not the fifth, and the bar is in the picture', lamps.before === false && lamps.rover.lamps === true && lamps.bar !== null, `${lamps.before ? 'worn with five stamps already; ' : ''}${lamps.bar ? `the bar ${num(lamps.bar.width, 1)} px wide` : 'measure().bar is null'}`);
  expect(
    4,
    'the lamps: exactly 36 triangles and no draw call',
    lamps.six.triangles - lamps.five.triangles === 36 && lamps.six.calls === lamps.five.calls,
    `${lamps.five.calls} calls, ${lamps.five.triangles} triangles with five stamps; ${lamps.six.calls}, ${lamps.six.triangles} with six${lamps.five.steady && lamps.six.steady ? '' : ' (the readings were not steady)'}`,
  );
  expect(5, 'a chosen paint survives later stamps', lamps.worn.paint === 'blackhole', `worn ${lamps.worn.paint} after the fifth and sixth stamps`);

  /* 4. Every stamp: the ring, its rate, and what the whole outfit costs. */
  const all = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const zem = window.__zemanister;
    const ctx = zem.ctx;
    const o = t.debug();
    const before = zem.census();
    t.notices.length = 0;
    zem.passport.grant('all');
    await t.sleep(1200);
    const worn = o.state().worn;
    const turn0 = o.rover.turn;
    const t0 = performance.now();
    await t.sleep(2000);
    const rate = (o.rover.turn - turn0) / ((performance.now() - t0) / 1000);
    const fps = zem.state().fps;
    const rover = t.rover();
    // What was earned and not said by a stamp's line follows by itself.
    const started = performance.now();
    while (!t.notices.some((text) => text.startsWith('Rover:')) && performance.now() - started < 6000) await t.sleep(100);
    const said = t.notices.filter((text) => text.startsWith('Rover:'));
    // In one pause, as the lamps were counted: the two pictures differ by the outfit and by nothing of the world's.
    ctx.events.emit('pause', { paused: true });
    o.wear({ paint: 'moon', pennant: false, lamps: false, lights: false });
    const stock = await t.stats();
    o.wear(null);
    const full = await t.stats();
    ctx.events.emit('pause', { paused: false });
    await t.frames(2);
    const after = zem.census();
    return { worn, rate, fps, rover, said, stock, full, lights: o.measure().lights, before: [before.programs, before.textures, before.geometries], after: [after.programs, after.textures, after.geometries] };
  });
  result.all = all;
  await shot(page, 'outfit-all.png');
  expect(4, 'a light for every world', all.rover.lights === WORLD_COUNT && all.worn.lights === true && all.lights !== null, `lights ${all.rover.lights} of ${WORLD_COUNT}`);
  // Under 30 frames a second the rig's step is capped at a thirtieth, so the ring turns slower by the clock: then only "it turns, and no faster".
  const turns = all.fps >= 30 ? Math.abs(all.rate - SPIN) <= SPIN_SLACK : all.rate > SPIN * 0.3 && all.rate <= SPIN + SPIN_SLACK;
  expect(4, `the ring turns at about ${SPIN} rad/s`, turns, `${num(all.rate, 3)} rad/s by the clock at ${all.fps} frames a second`);
  expect(
    4,
    `the whole outfit: at most ${OUTFIT_TRIANGLES} triangles more than stock, and no draw call`,
    all.full.calls === all.stock.calls && all.full.triangles - all.stock.triangles <= OUTFIT_TRIANGLES && all.full.triangles >= all.stock.triangles,
    `stock ${all.stock.calls} calls, ${all.stock.triangles} triangles; dressed ${all.full.calls}, ${all.full.triangles} (${all.full.triangles - all.stock.triangles} more)`,
  );
  expect(4, 'the same programs, textures and geometries', show(all.before) === show(all.after), `programs, textures, geometries ${show(all.before)} before, ${show(all.after)} after`);
  expect('said', 'what the stamps earned unsaid follows as one notice', all.said.length === 1 && all.said[0] === `Rover: ${WORLD_COUNT - 6} new paints and a light for every world`, show(all.said));

  /* 5. Kept over a reload; a reset undresses; an unearned paint is the stock paint. */
  const chosen = await page.evaluate(
    async (key) => {
      const t = window.__outfitTest;
      const o = t.debug();
      o.choose({ paint: 'mars' });
      await t.sleep(900);
      return { kept: window.localStorage.getItem(key), colors: o.colors() };
    },
    STORE_KEY,
  );
  await ready(page, null);
  await mustFit(page);
  const reloaded = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const o = t.debug();
    await t.frames(5);
    return { state: o.state(), colors: o.colors(), rover: t.rover() };
  });
  result.reloaded = reloaded;
  let keptPaint = null;
  try {
    keptPaint = JSON.parse(chosen.kept).paint;
  } catch {
    // Nothing was kept, or not as JSON: said below.
  }
  expect(5, `a chosen paint is kept under ${STORE_KEY}`, keptPaint === 'mars', String(chosen.kept));
  expect(
    5,
    'a chosen paint and the fittings survive a reload',
    reloaded.state.choice.paint === 'mars' && reloaded.state.worn.paint === 'mars' && same(reloaded.colors, MARS) && reloaded.rover.bands === WORLD_COUNT && reloaded.rover.lamps === true && reloaded.rover.lights === WORLD_COUNT,
    `worn ${show(reloaded.state.worn)}, colors ${show(reloaded.colors)}, bands ${reloaded.rover.bands}`,
  );
  const undressed = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const o = t.debug();
    window.__zemanister.passport.reset();
    // Read in the same breath: no frame has been drawn since.
    const now = { worn: o.state().worn, rover: t.rover(), colors: o.colors(), ranges: o.ranges() };
    await t.sleep(600);
    o.choose({ paint: 'venus' });
    await t.sleep(300);
    return { now, unearned: { choice: o.state().choice.paint, worn: o.state().worn, colors: o.colors() } };
  });
  result.undressed = undressed;
  expect(
    5,
    'passport.reset() undresses within a frame',
    same(undressed.now.worn, { paint: 'moon', pennant: false, lamps: false, lights: false }) &&
      undressed.now.rover.blend === 1 &&
      undressed.now.rover.bands === 0 &&
      undressed.now.rover.lights === 0 &&
      same(undressed.now.colors, STOCK) &&
      undressed.now.ranges.lamps[0] === undressed.now.ranges.lamps[1] - LAMP_VERTICES &&
      undressed.now.ranges.tip[0] === undressed.now.ranges.tip[1] - TIP_VERTICES,
    `worn ${show(undressed.now.worn)}, colors ${show(undressed.now.colors)}, ranges ${show(undressed.now.ranges)}`,
  );
  expect(5, 'an unearned paint chosen through the debug hook wears stock', undressed.unearned.choice === 'venus' && undressed.unearned.worn.paint === 'moon' && same(undressed.unearned.colors, STOCK), show(undressed.unearned));
  await page.evaluate((key) => window.localStorage.setItem(key, JSON.stringify({ paint: 'pluto', pennant: true, lamps: true, lights: true, told: true })), STORE_KEY);
  await ready(page, null);
  await mustFit(page);
  const forged = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const o = t.debug();
    await t.frames(5);
    return { choice: o.state().choice.paint, worn: o.state().worn, colors: o.colors(), ranges: o.ranges() };
  });
  result.forged = forged;
  expect(
    5,
    'an unearned outfit written into the store by hand wears stock',
    forged.choice === 'pluto' && same(forged.worn, { paint: 'moon', pennant: false, lamps: false, lights: false }) && same(forged.colors, STOCK) && forged.ranges.tip[0] === forged.ranges.tip[1] - TIP_VERTICES,
    show(forged),
  );

  /* 7. The panel, by keyboard and by pad. Three stamps: Moon, Mars, Venus. */
  await until(page, () => window.__zemanister.state().passport.stamps.includes('moon'), null, 8000);
  await page.evaluate(async () => {
    const t = window.__outfitTest;
    const zem = window.__zemanister;
    t.debug().reset();
    zem.passport.grant('mars');
    // Not in one instant: the newest stamp is then Venus's whatever the worlds' order.
    await t.sleep(50);
    zem.passport.grant('venus');
    await t.sleep(900);
  });
  await page.click('.hud-passport');
  const opened = await until(page, () => document.querySelector('#passport')?.classList.contains('is-on') === true, null, 5000);
  expect(7, 'the passport opens from the HUD', opened);
  const panel = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const o = t.debug();
    const root = document.querySelector('#passport .rv');
    if (!root) return null;
    // The boxes are read once the dialog has come in: on its way it is drawn smaller than it is.
    const rested = await t.atRest(root);
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { width: r.width, height: r.height };
    };
    return {
      rested,
      radios: [...root.querySelectorAll('input[name="zemanister-paint"]')].map((input) => ({
        value: input.value,
        checked: input.checked,
        disabled: input.disabled,
        text: (input.closest('.rv-chip')?.textContent ?? '').trim(),
        ...box(input.closest('.rv-chip')),
      })),
      switches: [...root.querySelectorAll('.switch')].map((button) => ({
        label: document.getElementById(button.getAttribute('aria-labelledby'))?.textContent ?? '',
        checked: button.getAttribute('aria-checked'),
        disabled: button.disabled,
        text: (button.textContent ?? '').trim(),
        ...box(button),
      })),
      status: root.querySelector('[role="status"]')?.textContent ?? '',
      say: o.say(),
      note: document.getElementById('passport-note')?.textContent ?? '',
    };
  });
  result.panel = panel;
  await shot(page, 'outfit-panel.png');
  if (!panel) {
    expect(7, 'the Rover panel stands in the passport', false, 'no .rv under #passport');
  } else {
    const locked = panel.radios.filter((radio) => radio.disabled);
    expect(7, '"Newest" and a paint for every world, "Newest" chosen', panel.radios.length === WORLD_COUNT + 1 && panel.radios[0].value === 'newest' && panel.radios[0].checked, panel.radios.map((radio) => radio.value).join(' '));
    expect(7, `the ${WORLD_COUNT - 3} unearned paints are disabled and say why`, locked.length === WORLD_COUNT - 3 && locked.every((radio) => /not earned: stamp \S/.test(radio.text)), locked.map((radio) => radio.text).join(' | '));
    expect(7, `every chip at least ${FINGER} px`, panel.radios.every((radio) => radio.height >= FINGER && radio.width >= FINGER), `the lowest ${num(Math.min(...panel.radios.map((radio) => radio.height)), 1)} px${panel.rested ? '' : ' (read while the dialog was still coming in)'}`);
    expect(7, 'the status line is what is worn', panel.status === panel.say && /^Wearing \S.* paint, pennant with 3 bands$/.test(panel.status), `"${panel.status}"`);
    expect(
      7,
      'three switches: the pennant on, the lamps and the lights locked and saying how far off',
      panel.switches.length === 3 &&
        panel.switches[0].checked === 'true' &&
        !panel.switches[0].disabled &&
        panel.switches[1].disabled &&
        panel.switches[1].text === '3 more stamps' &&
        panel.switches[2].disabled &&
        panel.switches[2].text === `${WORLD_COUNT - 3} more stamps`,
      panel.switches.map((item) => `${item.label}: ${item.text}${item.disabled ? ' (disabled)' : ''}`).join(' | '),
    );
    expect(7, "the passport's note names the paints", panel.note.includes('Each is also a paint for the rover.'), `"${panel.note}"`);

    // The keyboard: the arrows move the choice through the paints that are held, skipping the rest.
    await page.focus('#passport input[name="zemanister-paint"]:checked');
    await page.keyboard.press('ArrowRight');
    const one = await page.evaluate(() => ({ choice: window.__outfitTest.debug().state().choice.paint, rover: window.__outfitTest.rover() }));
    await page.keyboard.press('ArrowRight');
    const two = await page.evaluate(() => window.__outfitTest.debug().state().choice.paint);
    expect(7, 'the arrow keys choose the next paint that is held, applied at once', one.choice === 'venus' && one.rover.livery.hull === VENUS.hull && one.rover.blend === 1 && two === 'moon', `venus then moon expected: ${one.choice} (hull ${one.rover.livery.hull}, blend ${one.rover.blend}), then ${two}`);

    // The pad: a direction moves the focus, accept presses what has it.
    const pad = await page.evaluate(async () => {
      const t = window.__outfitTest;
      const ctx = window.__zemanister.ctx;
      const o = t.debug();
      const dialog = document.querySelector('#passport');
      const mars = dialog.querySelector('input[name="zemanister-paint"][value="mars"]');
      mars.focus();
      ctx.events.emit('ui:accept');
      await t.frames(2);
      const chosen = { choice: o.state().choice.paint, hull: o.rover.livery.hull, blend: o.rover.blend };
      const before = document.activeElement;
      ctx.events.emit('ui:nav', { dx: 0, dy: 1 });
      const stepped = document.activeElement !== before && dialog.contains(document.activeElement);
      const pennant = dialog.querySelector('.rv .switch');
      pennant.focus();
      ctx.events.emit('ui:accept');
      await t.frames(2);
      const off = { checked: pennant.getAttribute('aria-checked'), bands: o.rover.bands, status: dialog.querySelector('.rv [role="status"]').textContent };
      ctx.events.emit('ui:accept');
      await t.frames(2);
      const on = { checked: pennant.getAttribute('aria-checked'), bands: o.rover.bands };
      return { chosen, stepped, off, on };
    });
    result.pad = pad;
    expect(7, "a pad's accept chooses the paint in focus", pad.chosen.choice === 'mars' && pad.chosen.hull === MARS.hull && pad.chosen.blend === 1, show(pad.chosen));
    expect(7, "a pad's direction moves the focus inside the dialog", pad.stepped);
    expect(7, "a pad's accept throws the pennant's switch, and back", pad.off.checked === 'false' && pad.off.bands === 0 && pad.off.status === 'Wearing Mars paint' && pad.on.checked === 'true' && pad.on.bands === 3, show({ off: pad.off, on: pad.on }));
    await page.keyboard.press('Escape');
    expect(7, 'Escape closes the passport', await until(page, () => document.querySelector('#passport')?.classList.contains('is-on') !== true, null, 5000));
  }

  /* 9. A ghost wears nothing, and is still the ghost it was. */
  const ghost = await page.evaluate(() => {
    const ghost = window.__zemanister.ctx.rover.makeGhost('#35e0cf');
    const meshes = ghost.children.filter((child) => child.isMesh);
    const shell = meshes.find((mesh) => mesh.material.colorWrite !== false);
    const found = {
      meshes: meshes.length,
      children: ghost.children.length,
      color: shell ? `#${shell.material.uniforms.uColor.value.getHexString()}` : null,
      fade: ghost.userData.fade ? ghost.userData.fade.value : null,
      bend: meshes.length > 0 && meshes.every((mesh) => 'zemanisterBend' in mesh.material.uniforms),
    };
    ghost.userData.dispose();
    return found;
  });
  result.ghost = ghost;
  expect(9, 'makeGhost: two meshes in the colour asked for, wholly shown, bent with the world', ghost.meshes === 2 && ghost.children === 2 && ghost.color === '#35e0cf' && ghost.fade === 1 && ghost.bend === true, show(ghost));

  await leaveClean(page);
  await context.close();
  return result;
}

/** The first view of `main`, without the outfit system: what a stock rover must cost. */
async function partBare(browser, fresh) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await newPage(context, 'bare');
  await ready(page, address({ skip: 'outfit' }));
  await until(page, () => window.__outfitTest.notices.some((text) => text.startsWith('Passport stamp: Moon')), null, 15000);
  const bare = await page.evaluate(async () => {
    const t = window.__outfitTest;
    await t.settle();
    t.view();
    await t.frames(4);
    return { system: t.debug() !== null, stats: await t.stats() };
  });
  expect(1, '?skip=outfit leaves the system out', bare.system === false);
  if (!fresh) {
    expect(1, 'renderStats() of a stock rover equals ?skip=outfit', false, `${bare.stats.calls} calls, ${bare.stats.triangles} triangles without the system; "main" was not run, so there is nothing to hold it against`);
  } else {
    expect(
      1,
      'renderStats() of a stock rover equals ?skip=outfit',
      bare.stats.calls === fresh.stats.calls && bare.stats.triangles === fresh.stats.triangles,
      `${fresh.stats.calls} calls, ${fresh.stats.triangles} triangles with the system; ${bare.stats.calls}, ${bare.stats.triangles} without${fresh.stats.steady && bare.stats.steady ? '' : ' (the readings were not steady)'}`,
    );
  }
  await leaveClean(page);
  await context.close();
  return bare;
}

/** The college link: the first stamp is Ceres's, and it is not the rover's business. */
async function partCollege(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await newPage(context, 'college');
  await ready(page, address({ for: 'college' }));
  await mustFit(page);
  const stamped = await until(page, () => window.__outfitTest.notices.some((text) => text.startsWith('Passport stamp: Ceres')), null, 20000);
  const college = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const o = t.debug();
    // Long enough for anything that waits its 4 s to have spoken.
    await t.sleep(6000);
    return { world: window.__zemanister.state().world, notices: [...t.notices], state: o.state(), colors: o.colors(), rover: t.rover() };
  });
  expect(6, 'the visit starts on Ceres and its stamp lands', stamped && college.world === 'ceres', `world ${college.world}`);
  expect(6, 'Ceres\'s stamp has no "Rover:" part, and nothing follows it', college.notices.includes(`Passport stamp: Ceres · 1 of ${WORLD_COUNT}`) && !college.notices.some((text) => text.includes('Rover:') || text.startsWith('Your stamps')), show(college.notices));
  expect(6, 'the rover stays stock', same(college.state.worn, { paint: 'moon', pennant: false, lamps: false, lights: false }) && same(college.colors, STOCK) && college.rover.blend === 1, `worn ${show(college.state.worn)}, colors ${show(college.colors)}`);
  await leaveClean(page);
  await context.close();
  return college;
}

/** Reduced motion: nothing is seen in mid-turn, nothing stirs at rest. */
async function partCalm(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await newPage(context, 'calm');
  await ready(page, address({ motion: 'reduced' }));
  await mustFit(page);
  await until(page, () => window.__zemanister.state().passport.stamps.includes('moon'), null, 15000);
  const calm = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const zem = window.__zemanister;
    const o = t.debug();
    await t.settle();
    // A paint: never below 1, on any frame.
    zem.passport.grant('mars');
    let low = o.rover.blend;
    for (let i = 0; i < 60; i++) {
      await t.frames(1);
      low = Math.min(low, o.rover.blend);
    }
    const colors = o.colors();
    // The pennant: once it has come to hang, it is not rewritten.
    zem.passport.grant('venus');
    await t.sleep(2500);
    const hang = { ...o.rover.fly };
    let stirred = 0;
    let wrote = 0;
    for (let i = 0; i < 60; i++) {
      await t.frames(1);
      const fly = o.rover.fly;
      stirred = Math.max(stirred, Math.abs(fly.x - hang.x) + Math.abs(fly.y - hang.y) + Math.abs(fly.z - hang.z));
      wrote = Math.max(wrote, o.rover.wrote);
    }
    const bands = o.rover.bands;
    // The ring: it stands.
    zem.passport.grant('all');
    await t.sleep(800);
    const turn = o.rover.turn;
    let turned = 0;
    for (let i = 0; i < 90; i++) {
      await t.frames(1);
      turned = Math.max(turned, Math.abs(o.rover.turn - turn));
    }
    return { low, colors, hang, stirred, wrote, bands, lights: o.rover.lights, turned };
  });
  expect(8, 'reduced motion: blend never below 1', calm.low === 1 && same(calm.colors, MARS), `lowest ${num(calm.low)}, colors ${show(calm.colors)}`);
  expect(8, 'reduced motion: the pennant hangs still at rest', calm.bands === 3 && calm.hang.y < -0.7 && calm.stirred < 1e-4 && calm.wrote === 0, `fly ${show(calm.hang)}, moved ${calm.stirred.toExponential(1)}, ${calm.wrote} vertices rewritten a frame`);
  expect(8, 'reduced motion: the ring stands still', calm.lights === WORLD_COUNT && calm.turned === 0, `turned ${calm.turned} rad in 90 frames`);
  await leaveClean(page);
  await context.close();
  return calm;
}

/** A phone: the panel under a finger. */
async function partTouch(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await newPage(context, 'touch');
  await ready(page, address());
  await mustFit(page);
  await until(page, () => window.__zemanister.state().passport.stamps.includes('moon'), null, 15000);
  await page.evaluate(async () => {
    const t = window.__outfitTest;
    window.__zemanister.passport.grant('mars');
    await t.sleep(50);
    window.__zemanister.passport.grant('venus');
    await t.sleep(1200);
  });
  await page.tap('.hud-passport');
  const opened = await until(page, () => document.querySelector('#passport')?.classList.contains('is-on') === true, null, 5000);
  expect(7, 'on a phone the passport opens from the HUD', opened);
  const sizes = await page.evaluate(async () => {
    const root = document.querySelector('#passport .rv');
    if (!root) return null;
    // What a finger is offered is the dialog as it stands, not as it comes in (98.5 % of its size at first: 44 px read 43.3).
    const rested = await window.__outfitTest.atRest(root);
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { width: r.width, height: r.height };
    };
    return { rested, chips: [...root.querySelectorAll('.rv-chip')].map(box), switches: [...root.querySelectorAll('.switch')].map(box), panel: box(root), view: window.innerWidth };
  });
  if (!sizes) {
    expect(7, 'the Rover panel stands in the passport on a phone', false, 'no .rv under #passport');
  } else {
    const least = (boxes) => Math.min(...boxes.map((box) => Math.min(box.width, box.height)));
    const moving = sizes.rested ? '' : ' (read while the dialog was still coming in)';
    expect(7, `on a phone every chip is at least ${FINGER} px`, sizes.chips.length === WORLD_COUNT + 1 && least(sizes.chips) >= FINGER, `the smallest side ${num(least(sizes.chips), 1)} px${moving}`);
    expect(7, `on a phone every switch is at least ${FINGER} px`, sizes.switches.length === 3 && least(sizes.switches) >= FINGER, `the smallest side ${num(least(sizes.switches), 1)} px${moving}`);
    expect(7, 'the panel fits the phone', sizes.panel.width <= sizes.view, `${num(sizes.panel.width, 0)} px in ${sizes.view}`);
    const mars = page.locator('#passport .rv-chip:has(input[value="mars"])');
    await mars.scrollIntoViewIfNeeded();
    await mars.tap();
    const tapped = await page.evaluate(async () => {
      const t = window.__outfitTest;
      await t.frames(2);
      return { choice: t.debug().state().choice.paint, hull: t.debug().rover.livery.hull };
    });
    expect(7, 'a tap chooses a paint', tapped.choice === 'mars' && tapped.hull === MARS.hull, show(tapped));
    const pennant = page.locator('#passport .rv .switch').first();
    await pennant.scrollIntoViewIfNeeded();
    await pennant.tap();
    const thrown = await page.evaluate(async () => {
      const t = window.__outfitTest;
      await t.frames(2);
      return { checked: document.querySelector('#passport .rv .switch').getAttribute('aria-checked'), bands: t.debug().rover.bands };
    });
    expect(7, "a tap throws the pennant's switch", thrown.checked === 'false' && thrown.bands === 0, show(thrown));
    // The picture is for a person: taken once the switch has finished sliding (0.18 s), not half way, reading "Off" in the colour of "On".
    await page.evaluate(() => window.__outfitTest.sleep(400));
    await shot(page, 'outfit-panel-phone.png');
  }
  await leaveClean(page);
  await context.close();
  return sizes;
}

/** A visitor whose stamps are older than the outfit: told once what they earned. */
async function partReturning(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  // Four stamps kept, an hour apart, the last of them Earth's; nothing kept of an outfit. Once: a reload finds what the visit left.
  await context.addInitScript(() => {
    if (window.sessionStorage.getItem('outfit-test-seeded')) return;
    window.sessionStorage.setItem('outfit-test-seeded', '1');
    const hour = 3600000;
    const then = Date.now() - 30 * 24 * hour;
    window.localStorage.setItem('zemanister.passport.v1', JSON.stringify({ stamps: { moon: then, mars: then + hour, venus: then + 2 * hour, earth: then + 3 * hour }, finale: false }));
  });
  const page = await newPage(context, 'returning');
  await ready(page, address());
  await mustFit(page);
  const first = await page.evaluate(async () => {
    const t = window.__outfitTest;
    const o = t.debug();
    await t.frames(5);
    const boot = { worn: o.state().worn, bands: o.rover.bands, stored: o.state().stored, welcome: o.state().welcome };
    const started = performance.now();
    while (!t.notices.some((text) => text.startsWith('Your stamps')) && performance.now() - started < 16000) await t.sleep(100);
    return { boot, seconds: (performance.now() - started) / 1000, notices: [...t.notices], stored: o.state().stored };
  });
  expect('said', 'a returning visitor wears the newest stamp at once', first.boot.worn.paint === 'earth' && first.boot.bands === 4 && first.boot.stored === false, show(first.boot));
  expect(
    'said',
    'and hears once what the stamps earned',
    first.notices.filter((text) => text.startsWith('Your stamps')).join(' | ') === 'Your stamps earned the rover 3 paints and the pennant. Choose in the passport' && first.stored === true,
    `${show(first.notices)} after ${num(first.seconds, 1)} s`,
  );
  await ready(page, null);
  const again = await page.evaluate(async () => {
    const t = window.__outfitTest;
    await t.sleep(13000);
    return { notices: [...t.notices], welcome: t.debug().state().welcome };
  });
  expect('said', 'not again after a reload', again.welcome < 0 && !again.notices.some((text) => text.startsWith('Your stamps')), show(again.notices));
  await leaveClean(page);
  await context.close();
  return { first, again };
}

/* ----------------------------------------------------------------- the run */

console.log('[outfit] Headless Chrome has no real GPU: what is judged is what is worn, what is drawn, what is said and a few pixels of the picture; how the paints look is for a person.');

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

const results = {};
let exitCode = 0;
try {
  for (const name of PARTS) {
    if (!parts.includes(name)) continue;
    current = name;
    console.log(`\n${name}`);
    if (name === 'main') results.main = await partMain(browser);
    else if (name === 'bare') results.bare = await partBare(browser, results.main ? results.main.fresh : null);
    else if (name === 'college') results.college = await partCollege(browser);
    else if (name === 'calm') results.calm = await partCalm(browser);
    else if (name === 'touch') results.touch = await partTouch(browser);
    else results.returning = await partReturning(browser);
  }
} catch (error) {
  console.log(`[outfit] harness error in "${current}": ${error.message}`);
  exitCode = 2;
} finally {
  await browser.close();
}

const failed = checks.filter((check) => !check.ok);
if (failed.length > 0) exitCode = Math.max(exitCode, 1);
if (checks.length === 0 && exitCode === 0) {
  console.log('[outfit] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'outfit.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, parts, limits: { blendFrames: BLEND_FRAMES, spin: SPIN, spinSlack: SPIN_SLACK, standOff: STAND_OFF, bright: BRIGHT, pennantPx: PENNANT_PX, finger: FINGER, strip: STRIP }, checks, results, messages }, null, 1));
  console.log(`[outfit] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
console.log(
  `\n[outfit] ${checks.length} expectations, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.part} ${check.check} (${check.name})`).join('; ')}` : ''}${exitCode === 2 ? '; the script did not run to its end' : ''}`,
);
process.exit(exitCode);
