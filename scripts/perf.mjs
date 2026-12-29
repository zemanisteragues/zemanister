#!/usr/bin/env node
/**
 * The perf lap: drive every world at boost, straight through the open ground, sample every
 * frame and FAIL when a budget of the streaming decision is broken.
 *
 *   OUTPOST_PORT=5181 npm run dev:test
 *   node scripts/perf.mjs --url "http://localhost:5181/" --worlds moon,mars --quality high --out /abs/perf.json
 *
 * WHAT IT MEASURES. Animation-clock intervals during the lap, draw calls and triangles of
 * every frame (all passes), the game's own JavaScript and background work in `ctx.stream`.
 * The game's optional profiler gives a separate rolling snapshot at the end of the lap.
 * GPU timings require a working WebGL timer query. A headless run can use software rendering
 * and timings are noisy on a busy machine. Repeat a failing run before believing it.
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept (streamlab=1, bare=1,
 *                       stream=0 …); autostart, mute and q are set by this script.
 *                       With `?rocket=3` in it the lander counts as built, so the Mars ship
 *                       stands on the pad of every world that is driven: the state of a
 *                       visitor late in the game, which a fresh page never shows. Run the
 *                       laps both ways.
 *                       Required: there is no default and port 5173 is refused, so that a
 *                       lap never lands on the server that is on show.
 *   --worlds <a,b>      Worlds to drive, by id. Default: every world that can be loaded
 *                       (a world named here that cannot be loaded is a failure).
 *   --quality <tier>    high | medium | low | all. Default high.
 *   --seconds <n>       Length of the lap on each world. Default 40.
 *   --dpr <n>           Device pixels per CSS pixel. Default 1. Use 2 for high-DPI checks.
 *   --out <json>        Where to write the numbers and the frame log. Default: not written.
 *   --lap <x,z;x,z;…>   Drive these points instead of the lap worked out from the world's
 *                       data (scene coordinates; only with one world).
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * THE LAP. On a world of open ground: long chords across the world between points near its
 * edge, chosen to pass clear of every place (the roads are crossed, not followed). On a world
 * of decks: round every ring, across every disc and along each road and back, since there is
 * nothing else to drive on. The rover is steered at each point in turn with boost held (it
 * eases off in a sharp turn). Stopped by something solid, it backs off and
 * passes it (`bumps`); if it has still made no way after 6 s it is put down further along the
 * leg (`nudges`: a teleport, after which the cells ahead are given 1.2 s to follow).
 * On a ring (the Wheel) the lap is its loop road northward, with the spin, where the rover is
 * heavy and holds the road: a point every 60 m, the last one past the north end, where the
 * rover is carried round and the lap begins again.
 *
 * THE VIEWS. The lap passes clear of the places, and a place is where the most is drawn. So
 * after the lap the rover is put on every zone's spawn in turn and looks four ways from it;
 * the draw calls and triangles of those views are held to the same budget as the lap's
 * ("from any ground view").
 *
 * SLOW FRAMES. A frame whose JavaScript took more than 25 ms is listed (the five worst) with
 * the systems that took the time ('draw' is every render call, 'physics' the physics step),
 * so a hitch can be told from a slow machine; so is every shader program linked during the
 * lap (programs belong to a world's load, never to the drive). Both are reported, not failed
 * on: the decision sets no budget for them.
 *
 * WHAT FAILS (exit code 1), per world and quality tier:
 *   - draw calls or triangles of any frame of the lap, or of any view from a zone's spawn, over
 *     the tier's budget (high 260 / 700k, medium 180 / 400k, low 130 / 220k);
 *   - background building over its budget: any driven frame over budget + one step
 *     (3 + 6 ms; the stream starts no step once the budget is spent, so only one step can run
 *     over), or the 95th percentile of driven frames over the budget itself (3 ms: the layers
 *     are cut too coarsely). What a frame builds outside the budget on purpose (the touch
 *     ring after a teleport) is not counted;
 *   - any single background step longer than 6 ms while driving;
 *   - the rover on ground whose solid cells are not built, or cells not built 30 m ahead of it;
 *   - anything the game recorded as failed while this world was loaded and driven (a stream
 *     layer that threw or never finished a cell, a place that could not be built): the numbers
 *     would be those of a world with that part missing;
 *   - a lap that was not really driven: under 3 m/s on average (the rover was stuck or held),
 *     or more than a tenth of its frames behind a curtain, a pause or a load, where the
 *     driving budget does not apply.
 * Exit code 2: the script itself failed (no page, no world).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';

/** WORLD_IDS of src/contract/ids.ts. */
const WORLD_IDS = ['mercury', 'venus', 'earth', 'moon', 'wheel', 'mars', 'ceres', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'blackhole'];
/** RING of src/contract/ring.ts: the world that is a ring, and how far round it is, metres. */
const RING = { world: 'wheel', length: 756.25 };
/**
 * The lap on a ring, metres. `road`: its loop road (`wheel-loop` in src/worlds/wheel/places.ts)
 * swings this far either side of the strip's middle line, twice in one length. `step`: the
 * lap's points are this far apart along the ring. `past`: the last one lies this far past the
 * north end, where the rover is carried round before it gets there. `arrive`: a point is
 * reached this near.
 */
const RING_LAP = { road: 26, step: 60, past: 30, arrive: 12 };
/** Decision 12 D: per world, from any ground view (every pass of the frame counted). A copy of src/contract/budget.ts, kept the same by hand. */
const VIEW_BUDGET = {
  high: { calls: 260, triangles: 700_000 },
  medium: { calls: 180, triangles: 400_000 },
  low: { calls: 130, triangles: 220_000 },
};
/**
 * The Moon was finished before there was a budget and breaks it with nothing streamed
 * (measured worst views: 341 / 330 / 222 draw calls, 238k triangles on low). It is held to
 * what it cost then plus what its life may add, so the lap still catches it getting worse.
 * A copy of src/contract/budget.ts, kept the same by hand.
 */
const WORLD_BUDGET = {
  moon: {
    high: { calls: 360, triangles: 700_000 },
    medium: { calls: 345, triangles: 400_000 },
    low: { calls: 235, triangles: 265_000 },
  },
};
/** STREAM of src/contract/stream.ts, used where the page does not say (`ctx.stream.limits`). */
const STREAM = { budget: 3, curtainBudget: 8, maxStep: 6 };
/** How far ahead of the rover the cells must be built, metres. */
const AHEAD = 30;
/** A frame whose JavaScript took longer than this is listed with what took the time, milliseconds. */
const HITCH = 25;
/** A lap slower than this on average was not driven, metres per second. */
const CRAWL = 3;
/** At least this share of a lap's frames must be driven frames (not behind a curtain, a pause or a load). */
const DRIVEN_SHARE = 0.9;

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('perf.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`perf.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('perf.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5181 npm run dev:test) and give that');
  process.exit(2);
}
const asked = arg('worlds', null);
const worlds = asked ? asked.split(',').map((id) => id.trim()).filter(Boolean) : WORLD_IDS;
const qualityArg = arg('quality', 'high');
const tiers = qualityArg === 'all' ? ['high', 'medium', 'low'] : [qualityArg];
const seconds = Number(arg('seconds', '40'));
const deviceScaleFactor = Number(arg('dpr', '1'));
if (!(deviceScaleFactor > 0 && deviceScaleFactor <= 4)) {
  console.error('perf.mjs: --dpr must be a positive device pixel ratio up to 4');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));
const lapArg = arg('lap', null);
const fixedLap = lapArg
  ? lapArg.split(';').map((pair) => {
      const [x, z] = pair.split(',').map(Number);
      return { x, z };
    })
  : null;

for (const tier of tiers) {
  if (!VIEW_BUDGET[tier]) {
    console.log(`[perf] unknown quality "${tier}" (high, medium, low or all)`);
    process.exit(2);
  }
}
for (const id of worlds) {
  if (!WORLD_IDS.includes(id)) {
    console.log(`[perf] unknown world "${id}" (${WORLD_IDS.join(', ')})`);
    process.exit(2);
  }
}

/* ------------------------------------------------------------ in the page */

/** Times every animation-frame callback of the page: the game's own JavaScript per frame. */
function installFrameTimer() {
  const raf = window.requestAnimationFrame.bind(window);
  const perf = { js: 0, raf };
  window.__perf = perf;
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      const started = performance.now();
      try {
        callback(time);
      } finally {
        perf.js += performance.now() - started;
      }
    });
}

/** Load one world, put the rover on its lap, drive it and return the frame log. */
async function driveLap({ world, seconds, ahead, fixedLap, loadTimeout, hitchMs, firstWorld, ring, ringLap }) {
  const zemanister = window.__zemanister;
  const ctx = zemanister.ctx;
  const stream = ctx.stream;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const frame = () => new Promise((resolve) => window.__perf.raf(resolve));

  /* The world: loaded, or it cannot be driven. */
  const worlds = ctx.worlds;
  // What had failed before this world was touched is not this world's: unless the page booted
  // on it, in which case everything so far is.
  const bootWorld = firstWorld && typeof worlds.loaded === 'function' && worlds.loaded(world);
  const failedBefore = new Set(bootWorld ? [] : zemanister.failures);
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

  /* The lap. */
  const cx = def.center[0];
  const cz = def.center[1];
  // Every liquid counts, lava included: levelAt answers for water only, so ask for the body.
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
  let lap = [];
  let lapKind = 'given';
  if (fixedLap) {
    lap = fixedLap.map((point) => ({ x: point.x, z: point.z, jump: false }));
  } else if (def.id === ring.world) {
    // A ring: along its loop road from just inside the south end to the north end (north is
    // -z), a point every `step` metres. The last point lies past the north end: the rover is
    // carried round before it gets there (`carry`), and the list starts again.
    lapKind = 'ring';
    const end = ring.length / 2;
    const roadX = (z) => cx + ringLap.road * Math.sin((4 * Math.PI * (z - cz + end)) / ring.length);
    for (let z = cz + end - ringLap.past; z > cz - end; z -= ringLap.step) lap.push({ x: roadX(z), z, jump: false });
    lap.push({ x: roadX(cz - end - ringLap.past), z: cz - end - ringLap.past, jump: false, carry: true });
  } else if (def.surface === 'field') {
    lapKind = 'chords';
    const discs = def.zones.map((zone) => ({ x: zone.center[0], z: zone.center[1], r: zone.radius }));
    const candidates = [];
    for (const share of [0.84, 0.62]) {
      for (let bearing = 5; bearing < 360; bearing += 10) {
        const a = (bearing * Math.PI) / 180;
        const x = cx + Math.sin(a) * def.radius * share;
        const z = cz - Math.cos(a) * def.radius * share;
        if (dry(x, z) && discs.every((disc) => Math.hypot(x - disc.x, z - disc.z) > disc.r + 16)) candidates.push({ x, z, jump: false });
      }
    }
    const clear = (a, b, margin) => discs.every((disc) => toSegment(disc.x, disc.z, a, b) > disc.r + margin);
    const used = new Set();
    let at = candidates[0];
    if (at) {
      lap.push(at);
      used.add(at);
      for (let leg = 0; leg < 7; leg++) {
        let best = null;
        let bestLength = 0;
        for (const margin of [14, 6, 0]) {
          for (const next of candidates) {
            if (used.has(next) || !clear(at, next, margin)) continue;
            const length = Math.hypot(next.x - at.x, next.z - at.z);
            if (length > bestLength) {
              best = next;
              bestLength = length;
            }
          }
          if (best && bestLength > def.radius * 0.7) break;
        }
        if (!best) break;
        lap.push(best);
        used.add(best);
        at = best;
      }
    }
  } else {
    // Decks: round every ring, across every disc, and each road out and back. The rover is
    // set down at the start of each (there may be nothing but air between two of them).
    lapKind = 'decks';
    for (const shape of def.shapes ?? []) {
      if (shape.kind === 'ring') {
        const width = shape.outer - shape.inner;
        for (const share of width > 60 ? [0.3, 0.75] : [0.5]) {
          const radius = shape.inner + width * share;
          for (let bearing = 0; bearing <= 360; bearing += 10) {
            const a = (bearing * Math.PI) / 180;
            lap.push({ x: shape.center[0] + Math.sin(a) * radius, z: shape.center[1] - Math.cos(a) * radius, jump: bearing === 0 });
          }
        }
      } else if (shape.kind === 'disc' && shape.radius >= 14) {
        const reach = shape.radius * 0.7;
        lap.push({ x: shape.center[0] - reach, z: shape.center[1], jump: true });
        lap.push({ x: shape.center[0] + reach, z: shape.center[1], jump: false });
        lap.push({ x: shape.center[0], z: shape.center[1] + reach, jump: false });
        lap.push({ x: shape.center[0], z: shape.center[1] - reach, jump: false });
      }
    }
    for (const road of def.roads) {
      const points = road.points.map((p) => ({ x: p[0], z: p[1], jump: false }));
      if (points.length < 2) continue;
      points[0] = { ...points[0], jump: true };
      lap.push(...points);
      for (let i = points.length - 2; i >= 0; i--) lap.push({ x: points[i].x, z: points[i].z, jump: false });
    }
    lap = lap.filter((point) => dry(point.x, point.z));
    if (lap.length > 0) lap[0] = { ...lap[0], jump: true };
  }
  // On a deck a corner cut is a fall: come closer to each point before turning for the next.
  const arrive = lapKind === 'ring' ? ringLap.arrive : def.surface === 'field' ? 14 : 6;
  // Carries round a ring since the page was opened (src/core/ring.ts), where that system is installed.
  const ringSystem = zemanister.systems.ring;
  const wraps = () => (ringSystem && ringSystem.debug ? ringSystem.debug.wraps : 0);
  let wrapsAt = wraps();
  if (lap.length < 2) {
    const zone = def.zones.find((z) => z.id === def.home) ?? def.zones[0];
    lap = [
      { x: zone.spawn.x, z: zone.spawn.z, jump: true },
      { x: zone.center[0], z: zone.center[1], jump: false },
    ];
    lapKind = 'home';
  }

  const headingTo = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
  const rover = ctx.rover;
  let grace = 0;
  let recalls = 0;
  const put = (point, toward) => {
    rover.teleport(point.x, point.z, headingTo(point, toward));
    grace = 1.2;
  };

  /* Arrive: the rover on the first point, everything round it built, as behind a curtain. */
  put(lap[0], lap[1]);
  if (typeof stream.warm === 'function') await Promise.race([stream.warm(), sleep(20000)]);
  const settleStart = performance.now();
  for (;;) {
    const s = stream.stats();
    if ((s.waiting === 0 && s.sitesWaiting === 0) || performance.now() - settleStart > 30000) break;
    await sleep(100);
  }
  const settleMs = performance.now() - settleStart;
  await sleep(600);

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
  const hitches = [];
  /* Programs linked while driving: there should be none (they belong to the world's load). */
  const programList = () => ctx.renderer.info.programs ?? [];
  const seenPrograms = new Set(programList().map((program) => program.id));
  const compiled = [];

  /* Drive and sample. */
  const offTeleport = ctx.events.on('rover:teleport', () => {
    grace = Math.max(grace, 1.2);
  });
  const offRespawn = ctx.events.on('rover:respawn', () => {
    recalls++;
    grace = Math.max(grace, 1.2);
  });
  const info = ctx.renderer.info;
  const wasAutoReset = info.autoReset;
  info.autoReset = false;
  info.reset();
  window.__perf.js = 0;
  const log = { t: [], dt: [], js: [], width: [], height: [], bg: [], unbudgeted: [], budget: [], step: [], calls: [], triangles: [], cells: [], waiting: [], solid: [], ready: [], grace: [], x: [], z: [], speed: [] };
  const stepLabels = {};
  const first = stream.stats();
  const builtAtStart = first.built ?? 0;
  const releasedAtStart = first.released ?? 0;
  let target = 1;
  let nudges = 0;
  let bumps = 0;
  let slowFor = 0;
  let mode = 'drive';
  let modeFor = 0;
  let side = 1;
  let distance = 0;
  let last = await frame();
  let lastX = rover.position.x;
  let lastZ = rover.position.z;
  const started = last;
  let anchorX = lastX;
  let anchorZ = lastZ;
  let anchorAt = last;
  let worstSolid = null;
  let worstReady = null;
  while (last - started < seconds * 1000) {
    const now = await frame();
    const dt = now - last;
    last = now;
    const p = rover.position;
    const v = rover.velocity;
    const speed = Math.hypot(v.x, v.z);
    distance += Math.hypot(p.x - lastX, p.z - lastZ) < 30 ? Math.hypot(p.x - lastX, p.z - lastZ) : 0;
    lastX = p.x;
    lastZ = p.z;

    /* Steer at the next point. */
    let goal = lap[target];
    // (The last point of a ring's lap is never reached: the rover is carried round on its way to it.)
    const carried = goal.carry === true && wraps() > wrapsAt;
    if (carried) wrapsAt = wraps();
    if (carried || Math.hypot(goal.x - p.x, goal.z - p.z) < arrive) {
      target = (target + 1) % lap.length;
      goal = lap[target];
      if (goal.jump) {
        put(goal, lap[(target + 1) % lap.length]);
        target = (target + 1) % lap.length;
        goal = lap[target];
      }
    }
    let turn = headingTo(p, goal) - rover.heading;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (mode === 'drive') {
      // Flat out on the straight; a sharp turn is taken slower, without boost.
      const sharp = Math.abs(turn) > 0.5;
      zemanister.drive({ throttle: sharp ? 0.45 : 1, steer: Math.max(-1, Math.min(1, turn * 2.2)), boost: !sharp, brake: false });
      slowFor = speed < 1.5 && grace <= 0 ? slowFor + dt / 1000 : 0;
      if (slowFor > 0.7) {
        // Stopped by something solid: back off to one side, then pass it.
        mode = 'back';
        modeFor = 0.9;
        side = -side;
        slowFor = 0;
        bumps++;
      }
    } else if (mode === 'back') {
      zemanister.drive({ throttle: -1, steer: side, boost: false, brake: false });
      modeFor -= dt / 1000;
      if (modeFor <= 0) {
        mode = 'pass';
        modeFor = 0.8;
      }
    } else {
      zemanister.drive({ throttle: 1, steer: 0, boost: true, brake: false });
      modeFor -= dt / 1000;
      if (modeFor <= 0) mode = 'drive';
    }
    if (Math.hypot(p.x - anchorX, p.z - anchorZ) > 6 || grace > 0) {
      anchorX = p.x;
      anchorZ = p.z;
      anchorAt = now;
    } else if (now - anchorAt > 6000) {
      // Still not past it: carry on from further along the leg.
      const reach = Math.hypot(goal.x - p.x, goal.z - p.z);
      const hop = Math.min(25, Math.max(0, reach - 5));
      const spot = { x: p.x + ((goal.x - p.x) / (reach || 1)) * hop, z: p.z + ((goal.z - p.z) / (reach || 1)) * hop };
      put(dry(spot.x, spot.z) ? spot : goal, goal);
      nudges++;
      mode = 'drive';
      anchorAt = now;
    }

    /* Sample. */
    const s = stream.stats();
    const fx = speed > 1 ? v.x / speed : rover.forward.x;
    const fz = speed > 1 ? v.z / speed : rover.forward.z;
    const solid = typeof stream.solid === 'function' ? stream.solid(p.x, p.z) : true;
    const ready = typeof stream.ready === 'function' ? stream.ready(p.x + fx * ahead, p.z + fz * ahead) : true;
    const quiet = grace <= 0;
    if (!solid && !worstSolid) worstSolid = [Math.round(p.x), Math.round(p.z)];
    if (!ready && quiet && !worstReady) worstReady = [Math.round(p.x + fx * ahead), Math.round(p.z + fz * ahead)];
    if (window.__perf.js > hitchMs && log.t.length > 2) {
      const top = [...parts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
      hitches.push({ t: Math.round(now - started), js: +window.__perf.js.toFixed(1), background: +s.ms.toFixed(1), at: [Math.round(p.x), Math.round(p.z)], top: top.map(([name, ms]) => `${name} ${ms.toFixed(1)}`) });
    }
    parts.clear();
    if (programList().length !== seenPrograms.size) {
      const fresh = programList().filter((program) => !seenPrograms.has(program.id));
      for (const program of fresh) seenPrograms.add(program.id);
      // A program's name is its material's type, or the name its ShaderMaterial was given.
      if (fresh.length) compiled.push({ t: Math.round(now - started), programs: fresh.map((program) => program.name || 'unnamed'), at: [Math.round(p.x), Math.round(p.z)] });
      else for (const id of [...seenPrograms]) if (!programList().some((program) => program.id === id)) seenPrograms.delete(id);
    }
    log.t.push(Math.round(now - started));
    log.dt.push(+dt.toFixed(2));
    log.js.push(+window.__perf.js.toFixed(2));
    log.width.push(ctx.canvas.width);
    log.height.push(ctx.canvas.height);
    log.bg.push(+s.ms.toFixed(2));
    log.unbudgeted.push(+(s.unbudgeted ?? 0).toFixed(2));
    log.budget.push(s.budget ?? 0);
    log.step.push(+(s.frameWorst ?? 0).toFixed(2));
    if ((s.frameWorst ?? 0) > 0 && s.frameWorstLabel) stepLabels[s.frameWorstLabel] = Math.max(stepLabels[s.frameWorstLabel] ?? 0, s.frameWorst);
    log.calls.push(info.render.calls);
    log.triangles.push(info.render.triangles);
    log.cells.push(s.cells);
    log.waiting.push(s.waiting);
    log.solid.push(solid ? 1 : 0);
    log.ready.push(ready ? 1 : 0);
    log.grace.push(quiet ? 0 : 1);
    log.x.push(+p.x.toFixed(1));
    log.z.push(+p.z.toFixed(1));
    log.speed.push(+speed.toFixed(1));
    window.__perf.js = 0;
    info.reset();
    grace -= dt / 1000;
  }
  zemanister.drive(null);
  for (const undo of restore) undo();
  offTeleport();
  offRespawn();
  const end = { ...stream.stats() };
  // Take the rolling sample here, before the spawn checks replace the measured drive.
  const profile = zemanister.performance?.() ?? null;

  /* The views: from every zone's spawn, four ways. The lap keeps clear of the places. */
  const views = [];
  for (const zone of def.zones) {
    const spawn = zone.spawn;
    if (!spawn) continue;
    const view = { zone: zone.id, calls: 0, triangles: 0, heading: 0 };
    for (let quarter = 0; quarter < 4; quarter++) {
      const heading = (spawn.heading ?? 0) + (quarter * Math.PI) / 2;
      rover.teleport(spawn.x, spawn.z, heading, spawn.surfaceY);
      // What stands round the spawn, and the camera behind the rover, before the view is judged.
      const arrived = performance.now();
      for (let i = 0; i < 20; i++) await frame();
      for (;;) {
        const s = stream.stats();
        if ((s.waiting === 0 && s.sitesWaiting === 0) || performance.now() - arrived > 8000) break;
        await frame();
      }
      for (let i = 0; i < 8; i++) {
        info.reset();
        await frame();
        if (info.render.calls > view.calls) {
          view.calls = info.render.calls;
          view.heading = Math.round((heading * 180) / Math.PI);
        }
        view.triangles = Math.max(view.triangles, info.render.triangles);
      }
    }
    views.push(view);
  }
  info.autoReset = wasAutoReset;
  return {
    log,
    profile,
    lap: lap.map((point) => [Math.round(point.x), Math.round(point.z)]),
    lapKind,
    tier: ctx.quality.settings.tier,
    limits: stream.limits ?? null,
    settleMs: Math.round(settleMs),
    nudges,
    bumps,
    recalls,
    distance: Math.round(distance),
    built: (end.built ?? 0) - builtAtStart,
    released: (end.released ?? 0) - releasedAtStart,
    standing: end.cells,
    layers: end.layers ?? null,
    reach: end.reach,
    whole: end.whole === true,
    stepLabels,
    hitches: hitches.sort((a, b) => b.js - a.js).slice(0, 5),
    compiled,
    worstSolid,
    worstReady,
    views,
    failures: [...zemanister.failures],
    newFailures: zemanister.failures.filter((name) => !failedBefore.has(name)),
  };
}

/* ---------------------------------------------------------------- in node */

const percentile = (values, share) => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
};
const max = (values) => values.reduce((a, b) => Math.max(a, b), 0);
const fixed = (value, digits = 1) => value.toFixed(digits);
const thousands = (value) => `${Math.round(value / 1000)}k`;

/** Match FrameHistory's nearest-rank percentiles. The 1% low is the rate over the slowest
 * 1% of intervals, so a long hitch still counts even when p99 misses it. */
function frameTiming(intervals) {
  const sorted = intervals.filter((ms) => Number.isFinite(ms) && ms > 0).sort((a, b) => a - b);
  const n = sorted.length;
  const average = sorted.reduce((sum, ms) => sum + ms, 0) / Math.max(n, 1);
  const tail = Math.ceil(n / 100);
  const slow = sorted.slice(n - tail).reduce((sum, ms) => sum + ms, 0);
  const at = (share) => sorted[Math.ceil(n * share) - 1] ?? 0;
  return {
    fps: average ? +(1000 / average).toFixed(1) : 0,
    low1: slow ? +(1000 * tail / slow).toFixed(1) : 0,
    frameMs: { samples: n, average, p50: at(0.5), p95: at(0.95), p99: at(0.99), worst: at(1) },
  };
}

function judge(world, tier, run) {
  const { log } = run;
  const n = log.t.length;
  const limits = { ...STREAM, ...(run.limits ?? {}) };
  const view = WORLD_BUDGET[world]?.[run.tier ?? tier] ?? VIEW_BUDGET[run.tier] ?? VIEW_BUDGET[tier];
  // The first frames carry what was drawn before sampling began.
  const from = Math.min(2, n);
  const keep = (values) => values.slice(from);
  const driven = [];
  for (let i = from; i < n; i++) if (log.budget[i] === 0 || log.budget[i] === limits.budget) driven.push(i);
  const bg = driven.map((i) => Math.max(0, log.bg[i] - log.unbudgeted[i]));
  const steps = driven.map((i) => log.step[i]);
  const unsolid = log.solid.filter((flag, i) => i >= from && flag === 0).length;
  const unready = log.ready.filter((flag, i) => i >= from && flag === 0 && log.grace[i] === 0).length;
  const summary = {
    world,
    quality: run.tier,
    frames: n,
    ...frameTiming(keep(log.dt)),
    performance: run.profile ?? null,
    jsMs: { p50: percentile(keep(log.js), 0.5), p95: percentile(keep(log.js), 0.95), worst: max(keep(log.js)) },
    backgroundMs: { p50: percentile(bg, 0.5), p95: percentile(bg, 0.95), worst: max(bg), overBudgetShare: bg.length ? bg.filter((ms) => ms > limits.budget).length / bg.length : 0 },
    worstStepMs: max(steps),
    worstStepLabel: Object.entries(run.stepLabels).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '',
    drawCalls: { peak: max(keep(log.calls)), p95: percentile(keep(log.calls), 0.95), budget: view.calls },
    triangles: { peak: max(keep(log.triangles)), p95: percentile(keep(log.triangles), 0.95), budget: view.triangles },
    cells: { built: run.built, released: run.released, standing: run.standing, peak: max(log.cells), peakWaiting: max(log.waiting) },
    ground: { framesNotSolid: unsolid, framesNotReadyAhead: unready, firstNotSolid: run.worstSolid, firstNotReady: run.worstReady },
    lap: { kind: run.lapKind, points: run.lap, metres: run.distance, bumps: run.bumps, nudges: run.nudges, recalls: run.recalls, settleMs: run.settleMs, drivenShare: n > from ? driven.length / (n - from) : 0 },
    views: run.views,
    reach: run.whole ? 'whole world' : run.reach,
    layers: run.layers,
    hitches: run.hitches,
    programsCompiled: run.compiled,
    pageFailures: run.failures,
    newPageFailures: run.newFailures,
  };
  const failures = [];
  if (summary.drawCalls.peak > view.calls) failures.push(`draw calls ${summary.drawCalls.peak} > ${view.calls} (${run.tier})`);
  if (summary.triangles.peak > view.triangles) failures.push(`triangles ${summary.triangles.peak} > ${view.triangles} (${run.tier})`);
  for (const seen of run.views) {
    if (seen.calls > view.calls) failures.push(`draw calls ${seen.calls} > ${view.calls} (${run.tier}) in the view from the spawn of "${seen.zone}", heading ${seen.heading} deg`);
    if (seen.triangles > view.triangles) failures.push(`triangles ${seen.triangles} > ${view.triangles} (${run.tier}) in the view from the spawn of "${seen.zone}"`);
  }
  if (run.newFailures.length > 0) {
    failures.push(`the game recorded failures on this world (${run.newFailures.join(', ')}): the numbers are those of a world with these parts missing`);
  }
  const lapSeconds = n > 0 ? (log.t[n - 1] - log.t[0]) / 1000 : 0;
  if (lapSeconds > 0 && run.distance < lapSeconds * CRAWL) {
    failures.push(`the lap was not driven: ${run.distance} m in ${fixed(lapSeconds, 0)} s (the rover was stuck or held; give a lap with --lap)`);
  }
  if (summary.lap.drivenShare < DRIVEN_SHARE) {
    failures.push(`only ${fixed(summary.lap.drivenShare * 100, 0)}% of the lap's frames were driven frames (the rest behind a curtain, a pause or a load): the driving budget was not tested`);
  }
  if (summary.backgroundMs.worst > limits.budget + limits.maxStep) {
    failures.push(`background ${fixed(summary.backgroundMs.worst)} ms in one frame > ${limits.budget} + ${limits.maxStep} ms`);
  }
  if (summary.backgroundMs.p95 > limits.budget) failures.push(`background p95 ${fixed(summary.backgroundMs.p95)} ms > ${limits.budget} ms`);
  if (summary.worstStepMs > limits.maxStep) {
    // One long step among short ones is as likely the machine as the layer: say how alone it stands.
    const long = steps.filter((ms) => ms > limits.maxStep).length;
    const rest = max(steps.filter((ms) => ms <= limits.maxStep));
    failures.push(`a step of ${fixed(summary.worstStepMs)} ms > ${limits.maxStep} ms (${summary.worstStepLabel}); ${long} such frame(s) of ${steps.length}, the longest of the others ${fixed(rest)} ms`);
  }
  if (unsolid > 0) failures.push(`ground not solid under the rover in ${unsolid} frame(s), first near ${run.worstSolid}`);
  if (unready > 0) failures.push(`cells not built ${AHEAD} m ahead in ${unready} frame(s), first near ${run.worstReady}`);
  return { summary, failures };
}

function print(summary, failures) {
  const s = summary;
  const row = (name, text) => console.log(`  ${name.padEnd(18)}${text}`);
  console.log(`\n${s.world}  (${s.quality})  ${s.frames} frames at ${s.fps} fps (1% low ${s.low1} fps), ${s.lap.metres} m driven on ${s.lap.points.length} points (${s.lap.kind})`);
  row('frame ms', `avg ${fixed(s.frameMs.average)}   p50 ${fixed(s.frameMs.p50)}   p95 ${fixed(s.frameMs.p95)}   p99 ${fixed(s.frameMs.p99)}   worst ${fixed(s.frameMs.worst)}   (${s.frameMs.samples} samples)`);
  row('js frame ms', `p50 ${fixed(s.jsMs.p50)}   p95 ${fixed(s.jsMs.p95)}   worst ${fixed(s.jsMs.worst)}`);
  const p = s.performance;
  if (p) {
    const gpu = Number.isFinite(p.gpuMs) ? `${fixed(p.gpuMs, 2)} ms` : 'unavailable';
    row('rolling profile', `${p.samples} frames   CPU ${fixed(p.cpuMs, 2)} ms   GPU ${gpu}   limiter ${p.limiter}`);
    if (p.phases) row('CPU phases ms', Object.entries(p.phases).map(([name, ms]) => `${name} ${fixed(ms, 2)}`).join('   '));
    row('drawing buffer', `${p.width}×${p.height}   scale ${fixed(p.scale * 100, 0)}%   ${p.adaptive ? 'adaptive' : 'fixed'}   ${p.geometries} geometries   ${p.textures} textures`);
  }
  row('background ms', `p50 ${fixed(s.backgroundMs.p50, 2)}   p95 ${fixed(s.backgroundMs.p95, 2)}   worst ${fixed(s.backgroundMs.worst, 2)}   over budget in ${fixed(s.backgroundMs.overBudgetShare * 100)}% of frames`);
  row('worst step ms', `${fixed(s.worstStepMs, 2)}${s.worstStepLabel ? `  (${s.worstStepLabel})` : ''}`);
  row('draw calls', `peak ${s.drawCalls.peak}   p95 ${s.drawCalls.p95}   budget ${s.drawCalls.budget}`);
  row('triangles', `peak ${thousands(s.triangles.peak)}   p95 ${thousands(s.triangles.p95)}   budget ${thousands(s.triangles.budget)}`);
  row('cells', `built ${s.cells.built}   released ${s.cells.released}   standing ${s.cells.standing}   most waiting ${s.cells.peakWaiting}   reach ${s.reach}`);
  row('ground', `not solid under the rover: ${s.ground.framesNotSolid} frames   not built ${AHEAD} m ahead: ${s.ground.framesNotReadyAhead} frames`);
  row('lap', `${s.lap.bumps} bump(s) driven round, ${s.lap.nudges} nudge(s), ${s.lap.recalls} recall(s), arrival settled in ${s.lap.settleMs} ms`);
  if (s.views.length > 0) {
    const heaviest = s.views.reduce((a, b) => (b.calls > a.calls ? b : a));
    row('views', `${s.views.length} spawn(s), four ways each: most draw calls ${heaviest.calls} at "${heaviest.zone}", most triangles ${thousands(max(s.views.map((seen) => seen.triangles)))}`);
  }
  if (s.cells.built === 0 && s.cells.standing === 0) row('note', 'nothing was streamed on this lap (no cell was built): the cell budgets were not exercised');
  for (const hitch of s.hitches) {
    row('slow frame', `${fixed(hitch.js)} ms of JavaScript at ${fixed(hitch.t / 1000)} s near ${hitch.at}: ${hitch.top.join(', ')}; background ${fixed(hitch.background)} ms`);
  }
  for (const event of s.programsCompiled) {
    row('compiled', `${event.programs.length} shader program(s) at ${fixed(event.t / 1000)} s near ${event.at} (${event.programs.join(', ')}): nothing should compile while driving`);
  }
  if (s.pageFailures.length) row('page failures', s.pageFailures.join(', '));
  if (failures.length) for (const failure of failures) console.log(`  FAIL  ${failure}`);
  else console.log('  ok');
}

const note = 'Headless Chrome may use software rendering. GPU timing is reported only when a WebGL timer query returns a sample.';
console.log(`[perf] ${note}`);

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
  ],
});

const runs = [];
const skipped = [];
const messages = [];
let exitCode = 0;

try {
  for (const tier of tiers) {
    const url = new URL(baseUrl);
    url.searchParams.set('autostart', '1');
    url.searchParams.set('mute', '1');
    url.searchParams.set('q', tier);
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor });
    await context.addInitScript(installFrameTimer);
    const page = await context.newPage();
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') messages.push(`[${tier}] [console.${message.type()}] ${message.text()}`);
    });
    page.on('pageerror', (error) => messages.push(`[${tier}] [pageerror] ${error.stack || error.message}`));
    await page.goto(url.href, { waitUntil: 'load', timeout });
    await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
    await page.waitForTimeout(1500);
    for (const world of worlds) {
      const run = await page.evaluate(driveLap, { world, seconds, ahead: AHEAD, fixedLap: worlds.length === 1 ? fixedLap : null, loadTimeout: timeout, hitchMs: HITCH, firstWorld: world === worlds[0], ring: RING, ringLap: RING_LAP });
      if (run.skipped) {
        skipped.push({ world, quality: tier, reason: run.skipped });
        console.log(`\n${world}  (${tier})  not driven: ${run.skipped}`);
        // A world asked for by name must be there.
        if (asked) exitCode = 1;
        continue;
      }
      const { summary, failures } = judge(world, tier, run);
      print(summary, failures);
      if (failures.length) exitCode = 1;
      runs.push({ summary, failures, frames: run.log });
    }
    await context.close();
  }
} catch (error) {
  console.log('[perf] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (runs.length === 0 && exitCode === 0) {
  console.log('[perf] no world was driven');
  exitCode = 2;
}
if (out) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(
    out,
    JSON.stringify({
      note,
      url: baseUrl,
      seconds,
      deviceScaleFactor,
      budgets: { view: VIEW_BUDGET, stream: STREAM, aheadMetres: AHEAD, crawlMetresPerSecond: CRAWL, drivenShare: DRIVEN_SHARE },
      runs,
      skipped,
      messages,
    }),
  );
  console.log(`\n[perf] wrote ${out}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = runs.filter((run) => run.failures.length > 0);
const timed = runs.filter((run) => Number.isFinite(run.summary.performance?.gpuMs)).length;
console.log(
  `\n[perf] ${runs.length} lap(s), ${failed.length} failed${skipped.length ? `, ${skipped.length} world(s) not driven` : ''}. GPU timing available on ${timed} lap(s).`,
);
process.exit(exitCode);
