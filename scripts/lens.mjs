#!/usr/bin/env node
/**
 * The lens: the black hole's bent light (src/worlds/blackhole/pack/lens.ts), looked at pixel by
 * pixel from the places a visitor stands, and FAILED when the picture is not what the law
 * says it is. What is drawn and why is written down in lens.ts, lens/sheet.ts and lens/law.ts;
 * the hooks this leans on are `__zemanister.systems['blackhole:lens'].debug`, `__zemanister.look`,
 * `__zemanister.step` and `__zemanister.renderStats` (src/core/game.ts).
 *
 *   OUTPOST_PORT=5181 npm run dev:test
 *   node scripts/lens.mjs --url "http://localhost:5181/" --out /abs/lens
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>       The running game. Query parameters are kept; autostart, mute, q, nofx=1
 *                     (no post chain: pixels are read off the canvas itself), motion=reduced
 *                     (the disc's clock stands still, so two frames can be compared) and
 *                     companion=0 (nothing that walks about in a compared frame) are set by
 *                     this script.
 *   --runs <a,b>      Which pages to open, in this order. Default high,medium,low,param.
 *                       high    q=high: every check below
 *                       medium  q=medium: checks 1 and 2
 *                       low     q=low: check 1 (off, 'tier', the modelled rim drawn)
 *                       param   q=high&lens=0: check 1 (off, 'param')
 *   --size <WxH>      Viewport. Default 1280x720.
 *   --out <dir>       Where to write lens.json (every row of every run, every pixel read) and
 *                     the pictures: one of each view that was probed, and the three of check 8.
 *                     Without it nothing is written, and check 8 is said to be not done.
 *   --timeout <ms>    How long to wait for the page and for the world to load. Default 90000.
 *
 * HOW A PIXEL IS READ. The game is paused and stepped by hand (`__zemanister.step(1)`: one
 * fixed step, one update, one draw). The promise of a step is settled inside the frame that
 * drew it, so what is read off the canvas straight after it (`gl.readPixels`, with nothing
 * awaited in between) is that very frame, before the browser has shown it: no screenshot, and
 * nothing of the interface in the way. Where a pixel is asked for is the lens's own answer
 * (`debug.probe(pass, clock)`: the ray that passes the hole's middle at `pass` shadow radii,
 * `clock` degrees round it, 0 up and 90 to the right), and what should be there is its
 * arithmetic (`debug.trace`). A pixel is judged only where the law says what the check expects
 * and nothing nearer stands in front (`trace().covered`, and in the picture at all): the rest
 * is listed as not judged.
 *
 * TWO PICTURES OF ONE INSTANT. Where the picture with the lens is compared with the one without
 * (checks 5 and 7), nothing is stepped between the two: the paused game draws a frame on every
 * turn of its loop without stepping or updating anything, so the lens is switched and the next
 * of those frames is read (`redraw`). Stepped frames will not do for it. In the chase view the
 * rover itself is stepped: its whip is a spring that hangs towards the hole and swings on, and
 * its eyes blink at random times (src/vehicle/rover.ts, `animateBody`; neither stops for
 * reduced motion). A thing that swings or blinks can be the same in two frames and different
 * in the one between them, which is the frame the lens was off in. (The first run of this
 * script, which stepped, counted eight such pixels of 414,645 against the lens. It was not the
 * dust the hole draws in: with reduced motion, which this script sets, tide.ts makes none.)
 *
 * THE CHECKS (ADD-PLAN section 6, Lens), per run:
 *   1 state         on, why 'on', the sheet alone drawn of the four parts, and `armedAt` 0 … 5
 *                   frames (0: the loader's own draw of the world judged the program before a
 *                   frame was shown). Then the arming is watched: the verdict is forgotten
 *                   (`debug.rearm()`), one frame is stepped, and that frame must be the
 *                   modelled picture (the probe pixels of check 2 equal those of
 *                   `debug.set(false)` to 1 level), with `armedAt` 1 and the lens on from the
 *                   next frame. Never the ring and the arch twice.
 *   2 pier          from the pier (6 m up, 150 m south of the hole, looking at a point 25 m
 *                   over its middle), clocks -60 … 60: black inside the shadow (0.9 radii,
 *                   channels under 12); bright on the thin ring (its middle, 1.04 radii from
 *                   here: red over 200); dark in the gap (1.12: under 40); warm and bright on
 *                   the arch (the first pass the law lands 54 m out on the disc: clear of the
 *                   fine rings and of the Safe Line, which are pale blue on the arch too); dark
 *                   past the arch, straight up (2.6 radii, or the furthest out that is in the
 *                   picture). With the lens held off the arch's pixel is dark.
 *   3 trace         `trace(p, 0)` from the pier, 1.06 … 2.6: gap, then disc, then beyond or
 *                   sky, and the first radius of the disc between 32 and 45 m.
 *   4 other eyes    the pixels of 2 from the far-side lookout, the east, the Safe Line and
 *                   50 m out (the ring is probed at its own middle, which lies nearer the
 *                   shadow from close by). From above (150 m up, 120 m south): black at 0.97
 *                   and bright on the ring all round, wherever the near edge of the disc does
 *                   not stand in front. NO KINK where the far side of the disc, which the lens
 *                   draws, joins the near side, which is drawn as it stands: by the law, the
 *                   bend of the last ray on the far side is under 2% of the whole bend at that
 *                   pass (it was all of it, and every ring turned a corner there); and in the
 *                   picture the far side's inner edge is where that law puts it (warm and
 *                   bright where the law lands 37 m out, at five clocks over the hole: a
 *                   picture bent the old way has the black gap there). NO SEAM along clock 90
 *                   from 3.2 to 3.9 radii (looked at with the same eye turned east to it: 3.9
 *                   radii is off the picture that holds the hole): past where the bend ends
 *                   the picture is the unbent one to 2 levels, and so it is, to 4 levels, from
 *                   where a ray is turned by less than one pixel's angle: the lens's picture
 *                   runs into the unbent one with no step where the one takes over from the
 *                   other. (Not judged by the steps between neighbouring pixels: the largest
 *                   are the dark seams between the disc's own bands, 0.8 m wide and three
 *                   pixels from there, and how deep one is caught is a matter of where the
 *                   pixels fall. Both largest steps are said.)
 *   5 untouched     the lower 45% of the chase view on the pier, and the whole view with the
 *                   hole behind the camera: the same with the lens on and off, to 1 level, in
 *                   two pictures of one instant (see above). (A pixel that differs between two
 *                   pictures with the lens on is left out, and the share left out is said:
 *                   with nothing stepped there should be none.)
 *   6 cost          from the pier, 2 fewer draw calls on than off. No program is linked by
 *                   holding the lens off and on again. The low tier and back: none is linked
 *                   for the lens, either way (on the low tier its sheet is out of the scene),
 *                   and coming back none for the disc. Going down the disc gets one, with the
 *                   rest of the scene: a change of tier switches the shadows, three keys every
 *                   program on them, and the game compiles the whole scene anew for it
 *                   (`sceneWarmer` in src/render/postfx.ts). So the count of programs cannot
 *                   stay what it was through a change of tier, as ADD-PLAN had it. (What else
 *                   a change of tier links is listed, not failed on.)
 *   8 pictures      three, saved for a person, nothing asserted: the Watchers' post on
 *                   bearing 30 from the pier's head and from the spawn, and the wormhole's far
 *                   mouth from the far-side lookout. What stands beyond the hole is not bent.
 *   7 the fall      `systems['blackhole:hole'].debug.play()`: nothing throws, and in the well
 *                   the picture is the same with the lens on and off. Then to the Moon, and
 *                   the black hole unloaded: nothing left behind, and neither program.
 * Exit code 1: a check failed. Exit code 2: the script itself failed (no page, no world, no
 * step hook). Headless Chrome has no real GPU: what is judged is what is drawn, not how fast.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

/** The zone a visit to the black hole starts in, and one on the home world to leave for. */
const PORT_ZONE = 'horizon';
const HOME_ZONE = 'landing';
/** HOLE_RADIUS, FAR_SIDE and the Watchers' posts of src/worlds/blackhole/pack/layout.ts and watchers.ts: metres, bearings in degrees clockwise from north. */
const HOLE = { radius: 30 };
const FAR_SIDE = { north: 176 };
const POST = { bearing: 30, radius: 104, height: 4 };
/** WORMHOLE.ends.blackhole of src/contract/wormhole.ts: the far mouth. */
const MOUTH = { bearing: 160, radius: 205.9, height: 4 };
/** The clocks a view is probed at, degrees; and all round, for the view from above. */
const CLOCKS = [-60, -40, -20, 0, 20, 40, 60];
const ROUND = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
/** What a pixel must be: levels of 255. */
const BLACK = 12;
const DARK = 40;
const BRIGHT = 200;
/**
 * Where the arch is looked at: metres from the hole's axis, on the disc. In the band from 49.5
 * to 55 m, where the ramp's red is full; 4 m from the fine ring at 50 m, 6 from the one at 60
 * and far inside the Safe Line (all three are pale blue, on the arch as on the floor). A step
 * in radii past the first pass on the disc will not do: it is a different place on the disc
 * from every eye (0.08 radii is the 50 m ring from the pier, and the Safe Line from 50 m out).
 * Reckoned, not driven: from the five eyes of checks 2 and 4 the law lands 54.0 to 54.3 m out.
 */
const ARCH_AT = 54;
/** Two pictures are the same where no channel differs by more than this. */
const SAME = 1;
/** Past where the bend ends the lensed picture is the unbent one, to this many levels. */
const SEAM_SAME = 2;
/**
 * And to this many from where a ray is turned by less than one pixel's angle to where the bend
 * ends: there the lens's picture is the unbent one moved by under a third of a pixel (the
 * turned ray runs on for under a third of the way the eye's ray came), which is worth a level
 * or two on the slope of a band's seam. A step where the sheet takes over from the disc's own
 * mesh (another gain, another colour space, a line of sky) is worth far more.
 */
const SEAM_JOIN = 4;
/** At least this many pixels of the seam's line must lie in that stretch, short of where the bend ends, for the row to say anything. */
const SEAM_JOIN_PIXELS = 3;
/**
 * No kink: where the far side of the disc begins, the bend may be this share of the whole bend
 * at that pass (`debug.bend`), at the most. The passes it is asked at, and the step of the
 * clock, degrees (under a pixel of the picture from above).
 */
const KINK = 0.02;
const KINK_PASSES = [1.3, 1.6, 2, 2.6];
const KINK_STEP = 0.25;
/**
 * Where the far side's inner edge is looked at from above: metres from the hole's axis, on the
 * disc, 3 m in from its inner edge (34 m) and short of the first fine ring (40 m), and the
 * clocks. Reckoned, not driven: the law lands there at 1.375 to 1.388 radii, and a picture
 * that is bent the old way (the whole bend whatever lies beyond) lands 30.3 to 31.5 m out at
 * those radii: in the gap, which is black.
 */
const FAR_EDGE_AT = 37;
const FAR_CLOCKS = [-40, -20, 0, 20, 40];
/** A comparison in which more than this share of the pixels differ between two pictures with the lens on says nothing. */
const MOVING_SHARE = 0.2;
/** A line on the console that is the game's, three's or the GPU's own: it fails the run. (A missing icon does not.) */
const SERIOUS = /zemanister|three|webgl|shader|program/i;

/* ------------------------------------------------------------ in the page */

/** Leaves `window.__lens` behind: everything this script does in the page. */
function installHarness() {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const raf = window.requestAnimationFrame.bind(window);
  const frames = (count) =>
    new Promise((resolve) => {
      let left = count;
      const tick = () => (--left <= 0 ? resolve() : raf(tick));
      raf(tick);
    });
  const game = () => window.__zemanister;
  const debug = () => {
    const system = game().systems['blackhole:lens'];
    return system ? system.debug : null;
  };

  /** `count` stepped frames of the paused game. What is read off the canvas straight after (nothing awaited in between) is the last one's picture. */
  async function step(count = 1) {
    const zemanister = game();
    for (let i = 0; i < count; i++) {
      if (!zemanister.ctx.state.paused) throw new Error('the game was resumed under the test (a dialog, a place, the page view?)');
      let timer = 0;
      const late = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('a step did not come back in 15 s (is the page hidden, or did a frame throw?)')), 15000);
      });
      try {
        await Promise.race([zemanister.step(1), late]);
      } finally {
        clearTimeout(timer);
      }
    }
  }
  /**
   * The next frame the paused game draws: nothing is stepped and nothing updated, so it is the
   * same instant drawn again, with whatever was switched since. What is read off the canvas
   * straight after (nothing awaited in between) is that frame. (`renderStats()`, awaited,
   * settles from a callback of the frame after the game's own: the game asks for its next
   * frame first thing in each, so a callback asked for later runs after it has drawn.)
   */
  async function redraw() {
    const zemanister = game();
    if (!zemanister.ctx.state.paused) throw new Error('the game was resumed under the test (a dialog, a place, the page view?)');
    let timer = 0;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('the paused game did not draw a frame in 15 s (is the page hidden?)')), 15000);
    });
    try {
      await Promise.race([zemanister.renderStats(), late]);
    } finally {
      clearTimeout(timer);
    }
  }
  const pause = () => {
    const ctx = game().ctx;
    if (!ctx.state.paused) ctx.events.emit('pause', { paused: true });
    if (!ctx.state.paused) throw new Error('the game would not pause');
  };
  const resume = () => {
    const ctx = game().ctx;
    if (ctx.state.paused) ctx.events.emit('pause', { paused: false });
  };

  /** The canvas's own buffer, bound, and how many of its pixels a CSS pixel is. */
  function buffer() {
    const { renderer, canvas } = game().ctx;
    renderer.setRenderTarget(null);
    const gl = renderer.getContext();
    return { gl, width: gl.drawingBufferWidth, height: gl.drawingBufferHeight, sx: gl.drawingBufferWidth / canvas.clientWidth, sy: gl.drawingBufferHeight / canvas.clientHeight };
  }
  /** The pixel that holds (x, y), CSS pixels from the canvas's top left: its colour, and the most red among it and its eight neighbours. */
  function pixel(x, y) {
    const b = buffer();
    const data = new Uint8Array(36);
    b.gl.readPixels(Math.floor(x * b.sx) - 1, b.height - 1 - Math.floor(y * b.sy) - 1, 3, 3, b.gl.RGBA, b.gl.UNSIGNED_BYTE, data);
    let red = 0;
    for (let i = 0; i < 36; i += 4) red = Math.max(red, data[i]);
    return { r: data[16], g: data[17], b: data[18], red };
  }
  const read = (points) => points.map((point) => (point.inView ? pixel(point.x, point.y) : null));
  /** A rectangle of the canvas, in shares of its width and height from the top left: RGBA, rows from the bottom. */
  function region(rect) {
    const b = buffer();
    const x0 = Math.floor(rect.x0 * b.width);
    const x1 = Math.ceil(rect.x1 * b.width);
    const y0 = Math.floor((1 - rect.y1) * b.height);
    const y1 = Math.ceil((1 - rect.y0) * b.height);
    const data = new Uint8Array((x1 - x0) * (y1 - y0) * 4);
    b.gl.readPixels(x0, y0, x1 - x0, y1 - y0, b.gl.RGBA, b.gl.UNSIGNED_BYTE, data);
    return data;
  }
  const gap = (a, b, i) => Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));

  /** The points at `pass` radii round the shadow, one per clock: where each is in the picture, and what the law makes of its ray. */
  function spots(name, pass, clocks) {
    const d = debug();
    return clocks.map((clock) => {
      const at = d.probe(pass, clock);
      const made = d.trace(pass, clock);
      return { name, pass, clock, x: at.x, y: at.y, inView: at.inView, kind: made.kind, covered: made.covered === true, radius: made.radius };
    });
  }
  /** The pass of the thin ring's middle from where the camera is, round a hole of `radius` metres (lens/sheet.ts, step 7). */
  function ringPass(radius) {
    const d = debug();
    const ring = d.law.ring;
    const distance = d.shadow().distance;
    let pass = 1;
    for (let i = 0; i < 4; i++) {
      const along = Math.sqrt(Math.max(distance * distance - pass * pass * radius * radius, 1));
      pass = 1 + ring.off * Math.min(ring.thin, (ring.perRadius * along) / radius);
    }
    return pass;
  }

  window.__lens = {
    /** Go to the black hole and let it settle. */
    async arrive({ zone, timeout }) {
      const zemanister = game();
      const ctx = zemanister.ctx;
      if (typeof zemanister.step !== 'function') return { skipped: 'this build has no __zemanister.step (src/core/game.ts)' };
      const calm = performance.now();
      while (!ctx.state.started || ctx.state.paused || ctx.state.cinematic || ctx.state.transit || (ctx.cameraRig && ctx.cameraRig.away)) {
        if (performance.now() - calm > 20000) return { skipped: `the game never became the visitor's to drive (started ${ctx.state.started}, paused ${ctx.state.paused}, cinematic ${ctx.state.cinematic}, transit ${ctx.state.transit})` };
        await sleep(100);
      }
      const went = await Promise.race([zemanister.teleport(zone), sleep(timeout).then(() => 'timeout')]);
      if (went !== true) return { skipped: went === 'timeout' ? 'loading the black hole timed out' : 'the black hole could not be loaded' };
      if (typeof ctx.stream.warm === 'function') await Promise.race([ctx.stream.warm(), sleep(20000)]);
      const settling = performance.now();
      for (;;) {
        const s = ctx.stream.stats();
        if ((s.waiting === 0 && s.sitesWaiting === 0) || performance.now() - settling > 30000) break;
        await sleep(100);
      }
      await sleep(1500);
      const def = ctx.worlds.current;
      if (def.id !== 'blackhole') return { skipped: `the rover is on "${def.id}", not at the black hole` };
      const port = def.zones.find((each) => each.id === zone);
      const d = debug();
      return {
        center: [def.center[0], def.center[1]],
        spawn: [port.spawn.x, port.spawn.z],
        failures: zemanister.failures.length,
        lens: d !== null,
        rearm: d !== null && typeof d.rearm === 'function',
        law: d ? d.law : null,
      };
    },
    status() {
      const d = debug();
      const parts = d.parts;
      return { on: d.on, why: d.why, armedAt: d.armedAt, parts: { sheet: parts.sheet, rim: parts.rim, arch: parts.arch, ring: parts.ring } };
    },
    /** The free camera at `eye`, looking at `target`; three stepped frames for the picture to follow. */
    async view({ eye, target }) {
      pause();
      game().look({ x: eye[0], y: eye[1], z: eye[2] }, { x: target[0], y: target[1], z: target[2] });
      await step(3);
    },
    /** Where check 2 looks, from the view that is set: per clock the shadow, the ring, the gap and the arch (the first pass the law lands `arch` metres out on the disc, or further); and once, straight up, past the arch. */
    points({ clocks, radius, arch }) {
      const d = debug();
      const list = [...spots('shadow', 0.9, clocks), ...spots('ring', ringPass(radius), clocks), ...spots('gap', 1.12, clocks)];
      for (const clock of clocks) {
        let at = NaN;
        // By 0.0005 radii: 0.13 m of the disc there from the pier, and 0.4 m from the nearest eye, 50 m out. Reckoned, not driven.
        for (let pass = 1.06; pass <= d.law.fadeTo && !Number.isFinite(at); pass += 0.0005) {
          const made = d.trace(pass, clock);
          if (made.kind === 'disc' && made.radius >= arch) at = pass;
        }
        if (Number.isFinite(at)) list.push(...spots('arch', at, [clock]));
      }
      let outside = 2.6;
      while (outside > 2.3 && !d.probe(outside, 0).inView) outside -= 0.02;
      list.push(...spots('outside', outside, [0]));
      return list;
    },
    /** From above: the shadow just inside its edge and the ring, all round. */
    round({ clocks, radius }) {
      return [...spots('shadow', 0.97, clocks), ...spots('ring', ringPass(radius), clocks)];
    },
    /** From above: the far side's inner edge, per clock: the first pass the law lands `at` metres out on the disc, or further (by 0.0005 radii: 0.03 m of the disc there). */
    far({ clocks, at }) {
      const d = debug();
      const list = [];
      for (const clock of clocks) {
        let found = NaN;
        for (let pass = 1.06; pass <= d.law.fadeTo && !Number.isFinite(found); pass += 0.0005) {
          const made = d.trace(pass, clock);
          if (made.kind === 'disc' && made.radius >= at) found = pass;
        }
        if (Number.isFinite(found)) list.push(...spots('edge', found, [clock]));
      }
      return list;
    },
    /**
     * Check 4's kink, by the law. For each pass the clock is turned from straight over the hole
     * towards the eye's side, `by` degrees at a time, until the near side of the disc stands in
     * front (`covered`): the ray before that is the last of the far side, and what is handed
     * back is how far it is turned, beside the whole bend at that pass.
     */
    kink({ passes, by }) {
      const d = debug();
      return passes.map((pass) => {
        let last = null;
        for (let clock = 0; clock <= 180; clock += by) {
          const made = d.trace(pass, clock);
          if (made.covered === true) return { pass, clock, found: last !== null, kind: last ? last.kind : 'none', bend: last ? last.bend : NaN, whole: d.bend(pass) };
          last = made;
        }
        return { pass, clock: NaN, found: false, kind: last ? last.kind : 'none', bend: last ? last.bend : NaN, whole: d.bend(pass) };
      });
    },
    /** The pixels of `points` in one stepped frame; with `off`, the same with the lens held off. */
    async pixels({ points, off }) {
      const d = debug();
      pause();
      d.set(off ? false : null);
      await step(2);
      const seen = read(points);
      d.set(null);
      return seen;
    },
    /** Check 1's second half: the frame that gives the verdict is the modelled picture, the next one the lens. */
    async arming({ points }) {
      const d = debug();
      pause();
      d.set(false);
      await step(2);
      const off = read(points);
      d.set(null);
      d.rearm();
      const whyBefore = d.why;
      await step(1);
      const during = read(points);
      const armedAt = d.armedAt;
      const whyAfter = d.why;
      const on = d.on;
      await step(1);
      const after = read(points);
      return { off, during, after, whyBefore, whyAfter, armedAt, on };
    },
    traceRun({ clock, from, to, by }) {
      const d = debug();
      const run = [];
      for (let pass = from; pass <= to + 1e-9; pass += by) {
        const made = d.trace(pass, clock);
        run.push({ pass, kind: made.kind, radius: made.radius, covered: made.covered === true });
      }
      return run;
    },
    /**
     * The pixels along the screen's line from `probe(from, clock)` to `probe(to, clock)`, with
     * the lens on and with it held off; how far the law turns the ray at each (`bends`,
     * radians), and the angle of one pixel of the picture (`pixel`, radians, at its middle).
     */
    async line({ clock, from, to }) {
      const d = debug();
      const a = d.probe(from, clock);
      const b = d.probe(to, clock);
      if (!a.inView || !b.inView) return { skipped: `${from} or ${to} radii at clock ${clock} is not in the picture` };
      const count = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
      const points = [];
      for (let i = 0; i <= count; i++) points.push({ x: a.x + ((b.x - a.x) * i) / count, y: a.y + ((b.y - a.y) * i) / count, pass: from + ((to - from) * i) / count, inView: true });
      const ctx = game().ctx;
      const pixelAngle = (2 * Math.tan((ctx.camera.fov * Math.PI) / 360)) / ctx.canvas.clientHeight;
      const bends = points.map((point) => d.trace(point.pass, clock).bend);
      pause();
      d.set(null);
      await step(2);
      const on = read(points);
      d.set(false);
      await step(2);
      const off = read(points);
      d.set(null);
      return { passes: points.map((point) => point.pass), bends, pixel: pixelAngle, on, off };
    },
    /**
     * A part of the picture with the lens on, off and on again, all three of one instant (two
     * steps to come to it, then nothing is stepped: `redraw`): how many of its pixels differ on
     * and off, those left out that differ between the two pictures with it on.
     */
    async same({ rect }) {
      const d = debug();
      pause();
      d.set(null);
      await step(2);
      const a = region(rect);
      d.set(false);
      await redraw();
      const b = region(rect);
      d.set(null);
      await redraw();
      const c = region(rect);
      let moved = 0;
      let differ = 0;
      let most = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (gap(a, c, i) > 1) {
          moved++;
          continue;
        }
        const here = gap(a, b, i);
        if (here > most) most = here;
        if (here > 1) differ++;
      }
      return { pixels: a.length / 4, moved, differ, most };
    },
    /** Draw calls and triangles of a frame with the lens on, and of one with it held off. */
    async stats() {
      const d = debug();
      pause();
      d.set(null);
      await step(2);
      const on = game().renderStats();
      d.set(false);
      await step(2);
      const off = game().renderStats();
      d.set(null);
      await step(1);
      return { on: { calls: on.calls, triangles: on.triangles }, off: { calls: off.calls, triangles: off.triangles } };
    },
    programs() {
      const list = game().ctx.renderer.info.programs ?? [];
      const named = (name) => list.filter((program) => program.name === name).map((program) => program.id);
      return { total: list.length, lens: named('blackhole-lens'), disc: named('blackhole-disc'), all: list.map((program) => `${program.id}:${program.name || 'unnamed'}`) };
    },
    /** Hold the lens on, or off, or neither; a few frames for it. */
    async hold({ on }) {
      debug().set(on);
      await frames(4);
    },
    async tier({ tier }) {
      game().ctx.quality.set(tier, true);
      await frames(8);
    },
    /** The picture of one stepped frame, as a PNG data URL: the canvas alone, nothing of the interface. */
    async shot() {
      pause();
      await step(1);
      return game().ctx.canvas.toDataURL('image/png');
    },
    /** The chase view from a spot on the decks: the free camera let go, the rover put there with its brake on, and time for the view to come to rest. */
    async park({ x, z, heading }) {
      const zemanister = game();
      resume();
      zemanister.look();
      zemanister.drive({ throttle: 0, steer: 0, brake: true, boost: false });
      await zemanister.teleport({ x, z, heading });
      await sleep(3000);
      pause();
      await step(2);
    },
    /** Check 7: the fall is played, and in the well the picture is compared with the lens on and off. */
    async fall({ timeout }) {
      const zemanister = game();
      const ctx = zemanister.ctx;
      const hole = zemanister.systems['blackhole:hole'];
      if (!hole || !hole.debug || typeof hole.debug.play !== 'function') return { skipped: 'there is no fall to play (systems["blackhole:hole"].debug.play)' };
      const failures = zemanister.failures.length;
      const inWell = () => ctx.rover.weightless === true && hole.debug.fall.playing === true;
      resume();
      zemanister.look();
      zemanister.drive(null);
      hole.debug.play();
      const started = performance.now();
      while (!inWell() && performance.now() - started < 20000) await sleep(50);
      if (!inWell()) return { reached: false, failures: zemanister.failures.slice(failures) };
      // The view cuts to the well behind the curtain; then the picture there is compared.
      await sleep(700);
      const same = await this.same({ rect: { x0: 0, y0: 0, x1: 1, y1: 1 } });
      const beat = hole.debug.fall.beat;
      resume();
      const ending = performance.now();
      while (hole.debug.fall.playing && performance.now() - ending < timeout) await sleep(100);
      return { reached: true, beat, same, ended: !hole.debug.fall.playing, failures: zemanister.failures.slice(failures) };
    },
    /** To the home world, and the black hole taken down: what it left. */
    async leave({ zone, timeout }) {
      const zemanister = game();
      const ctx = zemanister.ctx;
      resume();
      zemanister.look();
      const went = await Promise.race([zemanister.teleport(zone), sleep(timeout).then(() => 'timeout')]);
      if (went !== true) return { skipped: 'the rover could not be put on the home world' };
      const leaving = performance.now();
      while ((ctx.worlds.current.id === 'blackhole' || zemanister.state().shown === 'blackhole') && performance.now() - leaving < 20000) await sleep(100);
      await sleep(1000);
      const report = zemanister.unload('blackhole');
      await frames(3);
      const brief = (census) => ({ programs: census.programs, geometries: census.geometries, textures: census.textures, colliders: census.colliders, systems: census.systems });
      const programs = this.programs();
      return { ok: report.ok, left: report.left, before: brief(report.before), after: brief(zemanister.census()), lens: programs.lens.length, disc: programs.disc.length };
    },
  };
}

/* ------------------------------------------------------- in node: judging */

const num = (value, digits = 2) => (value === null || value === undefined || !Number.isFinite(value) ? 'n/a' : value.toFixed(digits));
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const rgb = (seen) => (seen ? `(${seen.r}, ${seen.g}, ${seen.b})` : '(not read)');
const signed = (clock) => `${clock > 0 ? '+' : ''}${clock}`;
const apart = (a, b) => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));
const dark = (seen) => seen.r < DARK && seen.g < DARK && seen.b < DARK;

/** What each point must be, by its name: the kind the law must give its ray, and the test of its pixel. */
const EXPECT = {
  shadow: { kinds: ['shadow'], what: `black (channels under ${BLACK})`, test: (seen) => seen.r < BLACK && seen.g < BLACK && seen.b < BLACK },
  ring: { kinds: ['ring'], what: `bright (red over ${BRIGHT})`, test: (seen) => seen.red > BRIGHT },
  gap: { kinds: ['gap'], what: `dark (channels under ${DARK})`, test: dark },
  arch: { kinds: ['disc'], what: `warm and bright (red over ${BRIGHT}, and more red than blue)`, test: (seen) => seen.red > BRIGHT && seen.r > seen.b },
  outside: { kinds: ['sky', 'beyond'], what: `dark (channels under ${DARK})`, test: dark },
  // From above: the far side's inner edge, where the law lands FAR_EDGE_AT metres out.
  edge: { kinds: ['disc'], what: `warm and bright (red over ${BRIGHT}, and more red than blue)`, test: (seen) => seen.red > BRIGHT && seen.r > seen.b },
};

/**
 * Judge the pixels of one view against what the law says of each point: one row for each of
 * `names`. `need`: how many of a name's points must have been judged for the row to pass (a
 * point the law does not put there, that the near disc covers or that is out of the picture is
 * listed, not judged); 'all' for the pier, whose numbers the plan gives, and for the far side's
 * inner edge from above, whose five points all lie in that picture.
 */
function judgePixels(view, points, seen, names, need) {
  const rows = [];
  for (const name of names) {
    const expect = EXPECT[name];
    const bad = [];
    const left = [];
    let judged = 0;
    let total = 0;
    points.forEach((point, i) => {
      if (point.name !== name) return;
      total++;
      const where = `clock ${signed(point.clock)} at ${num(point.pass)} radii`;
      if (!point.inView) left.push(`${where}: not in the picture`);
      else if (point.covered) left.push(`${where}: the near side of the disc stands in front`);
      else if (!expect.kinds.includes(point.kind)) left.push(`${where}: the law makes it "${point.kind}" there`);
      else {
        judged++;
        if (!expect.test(seen[i])) bad.push(`${where}: ${rgb(seen[i])}${name === 'ring' || name === 'arch' || name === 'edge' ? `, most red beside it ${seen[i].red}` : ''}`);
      }
    });
    const enough = need === 'all' ? total : Math.min(need, total);
    const notJudged = left.length ? `; not judged: ${left.join('; ')}` : '';
    const label = `${view}: ${name}`;
    if (total === 0) rows.push({ name: label, ok: need === 'all' ? false : null, text: `the law never lands ${name === 'edge' ? FAR_EDGE_AT : ARCH_AT} m out on the disc from here: there is no such point` });
    else if (bad.length > 0) rows.push({ name: label, ok: false, text: `must be ${expect.what}; not so at ${bad.join('; ')}${notJudged}` });
    else if (judged < enough) rows.push({ name: label, ok: need === 'all' || judged > 0 ? false : null, text: `${expect.what} at ${judged} of ${total}, and ${enough} must be judged${notJudged}` });
    else rows.push({ name: label, ok: true, text: `${expect.what} at ${plural(judged, 'clock')}${notJudged}` });
  }
  return rows;
}

/** Check 3: gap, then disc, then beyond or sky. */
function judgeTrace(run) {
  const kinds = [];
  for (const each of run) if (kinds[kinds.length - 1] !== each.kind) kinds.push(each.kind);
  const first = run.find((each) => each.kind === 'disc');
  const last = run.map((each) => each.kind).lastIndexOf('disc');
  const head = run.slice(0, last + 1);
  const tail = run.slice(last + 1);
  // (The lit ring in the gap and the disc are 0.3 m apart: a step of the trace may fall between them.)
  const ordered = first !== undefined && run[0].kind === 'gap' && head.every((each) => each.kind === 'gap' || each.kind === 'disc') && tail.length > 0 && tail.every((each) => each.kind === 'beyond' || each.kind === 'sky');
  return [
    { name: 'trace: order', ok: ordered, text: `${kinds.join(' → ')} from ${num(run[0].pass)} to ${num(run[run.length - 1].pass)} radii, straight up (must be gap, disc, then beyond or sky)` },
    {
      name: 'trace: first disc',
      ok: first !== undefined && first.radius >= 32 && first.radius <= 45,
      text: first ? `the disc is first met at ${num(first.pass)} radii, ${num(first.radius, 1)} m from the axis (must be 32 … 45 m)` : 'the law never lands on the disc',
    },
  ];
}

/**
 * Check 4's line. Past the end of the bend the two pictures are one. And they run into one
 * another with no step: from where the law turns a ray by less than one pixel's angle the
 * lens's picture is the unbent one, all the way to where the disc's own mesh takes over. (The
 * steps between neighbouring pixels are said and not judged: the largest are the seams between
 * the disc's own bands, in the one picture as in the other, and how deep a seam three pixels
 * wide is caught depends on where the pixels fall, which the lens shifts.)
 */
function judgeSeam(line, fadeTo) {
  if (line.skipped) return [{ name: 'above: no seam', ok: false, text: line.skipped }];
  let most = 0;
  let mostAt = NaN;
  let join = 0;
  let joinAt = NaN;
  let joinFrom = NaN;
  let joined = 0;
  let stepOn = 0;
  let stepOff = 0;
  for (let i = 0; i < line.passes.length; i++) {
    const here = apart(line.on[i], line.off[i]);
    if (line.passes[i] > fadeTo + 0.02) {
      if (here > most) {
        most = here;
        mostAt = line.passes[i];
      }
    } else if (line.bends[i] <= line.pixel) {
      // Turned by less than a pixel's angle (and by more than nothing, or it would be past the bend): the lens's picture, where it runs out.
      if (!Number.isFinite(joinFrom)) joinFrom = line.passes[i];
      if (line.passes[i] <= fadeTo) joined++;
      if (here > join) {
        join = here;
        joinAt = line.passes[i];
      }
    }
    if (i === 0) continue;
    stepOn = Math.max(stepOn, apart(line.on[i], line.on[i - 1]));
    stepOff = Math.max(stepOff, apart(line.off[i], line.off[i - 1]));
  }
  const steps = `the largest step between two neighbouring pixels of the ${line.passes.length} along clock 90 is ${stepOn} level(s) with the lens and ${stepOff} without: the seams of the disc's own bands, not judged`;
  return [
    { name: 'above: past the bend', ok: most <= SEAM_SAME, text: `past ${num(fadeTo + 0.02)} radii the lensed and the unbent picture differ by ${most} level(s) at most${most > SEAM_SAME ? ` (at ${num(mostAt)} radii)` : ''} (limit ${SEAM_SAME})` },
    joined < SEAM_JOIN_PIXELS
      ? { name: 'above: no seam', ok: false, text: `only ${plural(joined, 'pixel')} of the line lie where the law turns a ray by less than one pixel's angle (${num(line.pixel * 1000, 2)} mrad) and the bend has not ended (${num(fadeTo)} radii): ${SEAM_JOIN_PIXELS} are needed to say how the two pictures join; ${steps}` }
      : {
          name: 'above: no seam',
          ok: join <= SEAM_JOIN,
          text: `from ${num(joinFrom)} radii, where the law turns a ray by less than one pixel's angle (${num(line.pixel * 1000, 2)} mrad), to where the bend ends (${num(fadeTo)}) the lensed picture is the unbent one to ${join} level(s) over ${plural(joined, 'pixel')}${join > SEAM_JOIN ? ` (the most at ${num(joinAt)} radii)` : ''} (limit ${SEAM_JOIN}); ${steps}`,
        },
  ];
}

/** Check 4's kink, by the law: where the far side of the disc begins, next to nothing of the bend. */
function judgeKink(list) {
  const bad = [];
  const said = [];
  for (const each of list) {
    const share = each.bend / each.whole;
    const where = `at ${num(each.pass)} radii`;
    if (!each.found) bad.push(`${where}: the near side of the disc never stands in front, round to clock 180`);
    else if (!(share <= KINK)) bad.push(`${where}: the last ray of the far side (clock ${num(each.clock, 2)}, "${each.kind}") is turned ${num(each.bend, 3)} rad of ${num(each.whole, 3)}`);
    else said.push(`${num(each.pass)} radii: ${num(share * 100, 1)}% (clock ${num(each.clock, 2)})`);
  }
  const limit = `(limit ${num(KINK * 100, 0)}%: with the whole bend there, every ring of the disc turns a corner)`;
  return {
    name: 'above: no kink',
    ok: bad.length === 0 && list.length > 0,
    text: bad.length ? `where the far side of the disc joins the near side the bend must be next to nothing ${limit}; not so ${bad.join('; ')}` : `where the far side of the disc joins the near side, the share of the whole bend the last ray of the far side has: ${said.join('; ')} ${limit}`,
  };
}

function judgeSame(name, same) {
  const share = same.pixels > 0 ? same.moved / same.pixels : 1;
  if (share > MOVING_SHARE) return { name, ok: null, text: `not judged: ${num(share * 100, 1)}% of the ${same.pixels} pixels differ between two pictures of one instant with the lens on` };
  return { name, ok: same.differ === 0, text: `${same.differ} of ${same.pixels - same.moved} pixels differ on and off by more than ${SAME} level (the most: ${same.most}), in two pictures of one instant; ${same.moved} left out as differing between two pictures with the lens on` };
}

function print(title, rows) {
  console.log(`\n${title}`);
  const width = Math.max(...rows.map((row) => row.name.length)) + 2;
  for (const row of rows) {
    const mark = row.ok === true ? 'ok  ' : row.ok === false ? 'FAIL' : '--  ';
    console.log(`  ${mark}  ${row.name.padEnd(width)}${row.text}`);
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
  console.error('lens.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`lens.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('lens.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5181 npm run dev:test) and give that');
  process.exit(2);
}
/** The pages opened: the tier, what `lens` is set to in the URL, and how much is checked. */
const RUNS = {
  high: { tier: 'high', lens: null, depth: 'all' },
  medium: { tier: 'medium', lens: null, depth: 'pier' },
  low: { tier: 'low', lens: null, depth: 'state' },
  param: { tier: 'high', lens: '0', depth: 'state' },
};
const wanted = arg('runs', 'high,medium,low,param').split(',').map((name) => name.trim()).filter(Boolean);
for (const name of wanted) {
  if (!RUNS[name]) {
    console.error(`lens.mjs: unknown run "${name}" (${Object.keys(RUNS).join(', ')})`);
    process.exit(2);
  }
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('lens.mjs: --size takes WxH');
  process.exit(2);
}
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));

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

/** The point `radius` metres from `center` on `bearing` (degrees clockwise from north): [x, z]. */
const onBearing = (center, bearing, radius) => {
  const a = (bearing * Math.PI) / 180;
  return [center[0] + Math.sin(a) * radius, center[1] - Math.cos(a) * radius];
};

/** Write a picture the page handed over as a data URL; null without --out. */
function save(name, dataUrl) {
  if (!out) return null;
  mkdirSync(out, { recursive: true });
  const file = join(out, name);
  writeFileSync(file, Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
  console.log(`[lens] wrote ${file}`);
  return file;
}

console.log('[lens] The bent light of the black hole, pixel by pixel. Headless Chrome has no real GPU: what is judged is what is drawn, not how fast.');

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

const record = [];
const messages = [];
let exitCode = 0;

try {
  for (const name of wanted) {
    const run = RUNS[name];
    const url = new URL(baseUrl);
    url.searchParams.set('autostart', '1');
    url.searchParams.set('mute', '1');
    url.searchParams.set('q', run.tier);
    url.searchParams.set('nofx', '1');
    url.searchParams.set('motion', 'reduced');
    url.searchParams.set('companion', '0');
    if (run.lens !== null) url.searchParams.set('lens', run.lens);
    const context = await browser.newContext({ viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 });
    await context.addInitScript(installHarness);
    const page = await context.newPage();
    /** What went wrong in the page that is the game's own to answer for. */
    const errors = [];
    page.on('console', (message) => {
      if (message.type() !== 'error' && message.type() !== 'warning') return;
      messages.push(`[${name}] [console.${message.type()}] ${message.text()}`);
      if (message.type() === 'error' && SERIOUS.test(message.text())) errors.push(message.text());
    });
    page.on('pageerror', (error) => {
      messages.push(`[${name}] [pageerror] ${error.stack || error.message}`);
      errors.push(error.message);
    });
    await page.goto(url.href, { waitUntil: 'load', timeout });
    await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
    await page.waitForTimeout(1500);
    const call = (method, args = {}, ms = 60000) => within(page.evaluate(([m, a]) => window.__lens[m](a), [method, args]), ms, `${name}: ${method}`);

    const rows = [];
    const add = (row) => rows.push(row);
    const detail = { run: name, tier: run.tier, lens: run.lens, pixels: {} };
    const title = `${name}  (q=${run.tier}${run.lens !== null ? `, lens=${run.lens}` : ''})`;

    const info = await call('arrive', { zone: PORT_ZONE, timeout }, timeout + 90000);
    if (info.skipped) {
      print(title, [{ name: 'arrive', ok: false, text: info.skipped }]);
      exitCode = Math.max(exitCode, 2);
      await context.close();
      continue;
    }
    if (!info.lens) {
      print(title, [{ name: 'the lens', ok: false, text: 'systems["blackhole:lens"] is not installed (the pack does not build it, or it was skipped)' }]);
      exitCode = Math.max(exitCode, 1);
      await context.close();
      continue;
    }
    const center = info.center;
    const middle = [center[0], 25, center[1]];
    const pier = { eye: [center[0], 6, center[1] + 150], target: middle };
    /** Probe a view as check 2 does, and save its picture. */
    const probe = async (where, view, need) => {
      await call('view', view);
      const points = await call('points', { clocks: CLOCKS, radius: HOLE.radius, arch: ARCH_AT });
      const seen = await call('pixels', { points, off: false });
      detail.pixels[where] = points.map((point, i) => ({ ...point, seen: seen[i] }));
      // 'edge' is the view from above's own (the far side's inner edge): the other eyes have no such point to judge.
      for (const row of judgePixels(where, points, seen, Object.keys(EXPECT).filter((name) => name !== 'edge'), need)) add(row);
      save(`lens-${name}-${where.replace(/\s+/g, '-')}.png`, await call('shot'));
      return { points, seen };
    };

    /* 1. The state as the world was loaded. */
    const state = await call('status');
    detail.state = state;
    if (run.depth === 'state') {
      const why = run.lens === '0' ? 'param' : 'tier';
      add({ name: 'state: off', ok: state.on === false && state.why === why, text: `on ${state.on}, why '${state.why}' (must be off, '${why}')` });
      await call('view', pier);
      const parts = (await call('status')).parts;
      add({ name: 'state: modelled', ok: parts.sheet === false && parts.rim === true && parts.ring === true, text: `from the pier: sheet ${parts.sheet}, rim ${parts.rim}, arch ${parts.arch}, ring ${parts.ring} (the modelled rim and the ring must be drawn, the sheet not)` });
    } else {
      add({ name: 'state: on', ok: state.on === true && state.why === 'on', text: `on ${state.on}, why '${state.why}'` });
      add({ name: 'state: parts', ok: state.parts.sheet && !state.parts.rim && !state.parts.arch && !state.parts.ring, text: `sheet ${state.parts.sheet}, rim ${state.parts.rim}, arch ${state.parts.arch}, ring ${state.parts.ring} (must be the sheet alone)` });
      add({
        name: 'state: armedAt',
        ok: state.armedAt >= 0 && state.armedAt <= 5,
        text: `${state.armedAt} frame(s) of the world on show before the verdict (must be 0 … 5${state.armedAt === 0 ? "; 0: the loader's own draw gave it, and the first frame shown was the lens" : ''})`,
      });

      /* 2. From the pier. */
      const { points, seen: lensed } = await probe('pier', pier, 'all');
      const arch = points.findIndex((point) => point.name === 'arch' && point.clock === 0);
      const modelled = await call('pixels', { points, off: true });
      if (arch < 0 || !modelled[arch]) add({ name: 'pier: arch, lens off', ok: false, text: 'there is no point on the arch straight up to look at' });
      else add({ name: 'pier: arch, lens off', ok: dark(modelled[arch]), text: `with the lens held off the arch's pixel (${num(points[arch].pass)} radii, straight up) is ${rgb(modelled[arch])} (must be under ${DARK}); with it on ${rgb(lensed[arch])}` });

      /* 1, again: the frame that gives the verdict. */
      if (!info.rearm) add({ name: 'arming', ok: false, text: 'this build has no debug.rearm(): the frame before the lens arms cannot be watched' });
      else {
        const arming = await call('arming', { points });
        detail.arming = arming;
        let before = 0;
        let turned = 0;
        let back = 0;
        points.forEach((point, i) => {
          if (!point.inView) return;
          before = Math.max(before, apart(arming.during[i], arming.off[i]));
          turned = Math.max(turned, apart(arming.during[i], lensed[i]));
          back = Math.max(back, apart(arming.after[i], lensed[i]));
        });
        add({ name: 'arming: the frame before', ok: arming.whyBefore === 'arming' && before <= SAME, text: `why '${arming.whyBefore}' going into the frame; its probe pixels differ from the modelled picture's by ${before} level(s) at most (limit ${SAME}), and from the lens's by ${turned}` });
        add({ name: 'arming: one frame', ok: arming.armedAt === 1 && arming.whyAfter === 'on' && arming.on === true, text: `armedAt ${arming.armedAt}, why '${arming.whyAfter}', on ${arming.on} after that one frame (must be 1, 'on', true)` });
        add({ name: 'arming: the frame after', ok: back <= SAME + 1, text: `the next frame's probe pixels differ from the lens's by ${back} level(s) at most (limit ${SAME + 1})` });
      }
    }

    if (run.depth === 'all') {
      /* 3. What the law makes of the rays straight up, from the pier. */
      await call('view', pier);
      const trace = await call('traceRun', { clock: 0, from: 1.06, to: 2.6, by: 0.01 });
      detail.trace = trace;
      for (const row of judgeTrace(trace)) add(row);

      /* 4. From elsewhere. */
      const top = [center[0], HOLE.radius, center[1]];
      await probe('far side', { eye: [center[0], 6, center[1] - FAR_SIDE.north], target: middle }, 3);
      await probe('east', { eye: [center[0] + 150, 6, center[1]], target: middle }, 3);
      await probe('safe line', { eye: [center[0], 6, center[1] + 100], target: top }, 3);
      await probe('50 m out', { eye: [center[0], 6, center[1] + 50], target: top }, 1);
      const above = [center[0], 150, center[1] + 120];
      await call('view', { eye: above, target: [center[0], 0, center[1]] });
      const round = await call('round', { clocks: ROUND, radius: HOLE.radius });
      const seenRound = await call('pixels', { points: round, off: false });
      detail.pixels.above = round.map((point, i) => ({ ...point, seen: seenRound[i] }));
      // All round, as far as the near edge of the disc lets the limb be seen: half the clocks at the least.
      for (const row of judgePixels('above', round, seenRound, ['shadow', 'ring'], ROUND.length / 2)) add(row);
      // No kink where the far side joins the near side: by the law, and (the far side's inner edge where that law puts it) in the picture.
      const kink = await call('kink', { passes: KINK_PASSES, by: KINK_STEP });
      detail.kink = kink;
      add(judgeKink(kink));
      const far = await call('far', { clocks: FAR_CLOCKS, at: FAR_EDGE_AT });
      const seenFar = await call('pixels', { points: far, off: false });
      detail.pixels['above, far edge'] = far.map((point, i) => ({ ...point, seen: seenFar[i] }));
      for (const row of judgePixels('above', far, seenFar, ['edge'], 'all')) add(row);
      save(`lens-${name}-above.png`, await call('shot'));
      // The seam's line is off that picture (at 1280x720 it is 34.3 degrees wide to a side, and the ray at 3.9 radii is 37.5 from the hole's middle). So the same eye is turned east, to where the unbent ray at 3.55 radii meets the disc, 128 m out: the line's rays meet it from 111 to 148 m. Only now, with the round judged and its picture saved: turned so, seven of the round's twelve clocks are out of the picture. Reckoned, not driven.
      await call('view', { eye: above, target: [center[0] + 128, 0, center[1]] });
      const line = await call('line', { clock: 90, from: 3.2, to: 3.9 });
      detail.seam = line;
      for (const row of judgeSeam(line, info.law.fadeTo)) add(row);
      save(`lens-${name}-seam.png`, await call('shot'));

      /* 5. Nearer things are not touched. */
      await call('park', { x: center[0], z: center[1] + 150, heading: 0 }, 30000);
      add(judgeSame('untouched: chase view, lower 45%', await call('same', { rect: { x0: 0, y0: 0.55, x1: 1, y1: 1 } })));
      await call('view', { eye: pier.eye, target: [center[0], 6, center[1] + 400] });
      const before = errors.length;
      add(judgeSame('untouched: hole behind the camera', await call('same', { rect: { x0: 0, y0: 0, x1: 1, y1: 1 } })));
      add({ name: 'untouched: no errors', ok: errors.length === before, text: errors.length === before ? 'none with the hole behind the camera' : errors.slice(before).join(' | ').slice(0, 300) });

      /* 6. What it costs. */
      await call('view', pier);
      const stats = await call('stats');
      detail.stats = stats;
      add({ name: 'cost: draw calls', ok: stats.off.calls - stats.on.calls === 2, text: `${stats.on.calls} with the lens, ${stats.off.calls} without (must be 2 fewer with it); triangles ${stats.on.triangles} and ${stats.off.triangles}` });
      const first = await call('programs');
      await call('hold', { on: false });
      const held = await call('programs');
      await call('hold', { on: true });
      await call('hold', { on: null });
      const again = await call('programs');
      add({
        name: 'cost: programs, off and on',
        ok: first.lens.length >= 1 && held.total === first.total && again.total === first.total,
        text: `${first.total} programs (${first.lens.length} named blackhole-lens), ${held.total} with the lens held off, ${again.total} with it on again (none may be linked for it)`,
      });
      await call('tier', { tier: 'low' });
      const low = await call('programs');
      const lowState = await call('status');
      await call('tier', { tier: run.tier });
      const high = await call('programs');
      const highState = await call('status');
      const ids = (list) => list.join(',') || 'none';
      const sameIds = (a, b) => a.length === b.length && a.every((id) => b.includes(id));
      // The lens: no program is linked for it, going down (its sheet is out of the scene on the low tier) or coming back (the one it was first drawn with is still its material's).
      const lensKept = sameIds(low.lens, first.lens) && sameIds(high.lens, first.lens);
      // The disc is drawn on every tier, and a change of tier links every program of the scene anew (three keys them on the shadows, and the game compiles the whole scene for it: `sceneWarmer` in src/render/postfx.ts). So the low tier gives it one more; its first is kept, and coming back links none.
      const discKept = first.disc.every((id) => low.disc.includes(id)) && low.disc.length <= first.disc.length + 1 && sameIds(high.disc, low.disc);
      const down = low.all.filter((each) => !first.all.includes(each));
      const back = high.all.filter((each) => !low.all.includes(each));
      add({
        name: 'cost: programs, low and back',
        ok: lensKept && discKept,
        text: `the lens's program (id ${ids(first.lens)}) is ${ids(low.lens)} on low and ${ids(high.lens)} back on ${run.tier} (none may be linked for it, either way); the disc's (id ${ids(first.disc)}) is ${ids(low.disc)} on low and ${ids(high.disc)} back (one more for the low tier at the most, none coming back); all programs: ${first.total}, ${low.total} on low, ${high.total} back: going down linked ${down.length} for the whole scene (a change of tier switches the shadows, which every program is keyed on: not the lens's doing, not failed on), coming back ${back.length}${back.length ? ` (${back.slice(0, 8).join(', ')}${back.length > 8 ? ', …' : ''})` : ''}`,
      });
      add({
        name: 'cost: the low tier',
        ok: lowState.on === false && lowState.why === 'tier' && lowState.parts.rim === true && highState.on === true && highState.why === 'on',
        text: `on low: on ${lowState.on}, why '${lowState.why}', the modelled rim drawn ${lowState.parts.rim}; back on ${run.tier}: on ${highState.on}, why '${highState.why}'`,
      });

      /* 8. Three pictures for a person: what stands beyond the hole is not bent. */
      const post = onBearing(center, POST.bearing, POST.radius);
      const mouth = onBearing(center, MOUTH.bearing, MOUTH.radius);
      const pictures = [
        ['lens-post-from-the-pier.png', { eye: [center[0], 6, center[1] + 112], target: [post[0], POST.height, post[1]] }, "the Watchers' post on bearing 30 from the pier's head"],
        ['lens-post-from-the-spawn.png', { eye: [info.spawn[0], 6, info.spawn[1]], target: [post[0], POST.height, post[1]] }, 'the same post from the spawn'],
        ['lens-mouth-from-the-far-side.png', { eye: [center[0], 6, center[1] - FAR_SIDE.north], target: [mouth[0], MOUTH.height, mouth[1]] }, "the wormhole's far mouth from the far-side lookout"],
      ];
      for (const [file, view] of pictures) {
        await call('view', view);
        save(file, await call('shot'));
      }
      add({ name: 'pictures', ok: null, text: out ? `for a person to judge, nothing asserted: ${pictures.map(([file, , what]) => `${what} (${file})`).join('; ')}` : 'not saved: give --out <dir> for the three pictures of what stands beyond the hole' });

      /* 7. The fall, and the world taken down. */
      const fall = await call('fall', { timeout: 45000 }, 120000);
      detail.fall = fall;
      if (fall.skipped) add({ name: 'fall', ok: false, text: fall.skipped });
      else if (!fall.reached) add({ name: 'fall', ok: false, text: `the rover never hung in the well within 20 s of play()${fall.failures.length ? ` (the game recorded: ${fall.failures.join(', ')})` : ''}` });
      else {
        add(judgeSame(`fall: in the well ('${fall.beat}')`, fall.same));
        add({ name: 'fall: nothing throws', ok: fall.failures.length === 0 && fall.ended, text: fall.failures.length ? `the game recorded: ${fall.failures.join(', ')}` : fall.ended ? 'the fall played to its end and nothing was recorded as failed' : 'the fall had not ended 45 s after the well' });
      }
      const left = await call('leave', { zone: HOME_ZONE, timeout }, timeout + 60000);
      detail.unload = left;
      if (left.skipped) add({ name: 'unload', ok: false, text: left.skipped });
      else {
        add({
          name: 'unload',
          ok: left.ok === true && left.left.length === 0 && left.lens === 0 && left.disc === 0,
          text: `${left.ok ? 'unloaded' : 'NOT unloaded'}; left behind: ${left.left.length ? left.left.join(', ') : 'nothing'}; programs named blackhole-lens ${left.lens}, blackhole-disc ${left.disc} (must be 0 and 0); all programs ${left.before.programs} → ${left.after.programs}, geometries ${left.before.geometries} → ${left.after.geometries}, textures ${left.before.textures} → ${left.after.textures}`,
        });
      }
    }

    const failures = await page.evaluate(() => window.__zemanister.failures.slice());
    const clean = failures.length === info.failures && errors.length === 0;
    add({ name: 'the game', ok: clean, text: clean ? 'no error of its own on the console and nothing recorded as failed' : `${plural(errors.length, 'error')}${errors.length ? `: ${errors.join(' | ').slice(0, 300)}` : ''}; recorded as failed: ${failures.slice(info.failures).join(', ') || 'nothing'}` });

    print(title, rows);
    if (rows.some((row) => row.ok === false)) exitCode = Math.max(exitCode, 1);
    record.push({ ...detail, rows });
    await context.close();
  }
} catch (error) {
  console.log('[lens] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (record.length === 0 && exitCode === 0) {
  console.log('[lens] nothing was checked');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'lens.json');
  writeFileSync(
    file,
    JSON.stringify({
      note: "Every row of every run, and every pixel read (x and y in CSS pixels from the canvas's top left; r, g, b of that pixel; red: the most among it and its eight neighbours).",
      url: baseUrl,
      limits: { black: BLACK, dark: DARK, bright: BRIGHT, same: SAME, seamSame: SEAM_SAME, seamJoin: SEAM_JOIN, kink: KINK, farEdgeAt: FAR_EDGE_AT, movingShare: MOVING_SHARE },
      runs: record,
      messages,
    }),
  );
  console.log(`\n[lens] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = record.flatMap((run) => run.rows.filter((row) => row.ok === false).map((row) => `${run.run}: ${row.name}`));
console.log(`\n[lens] ${plural(record.length, 'run')}, ${plural(failed.length, 'check')} failed${failed.length ? `: ${failed.join('; ')}` : ''}. Whether the arch hugs the shadow as it should, and is bright enough, only a person can judge.`);
process.exit(exitCode);
