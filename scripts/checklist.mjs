#!/usr/bin/env node
/**
 * The reader's checklist on the college link: what is counted, when a card counts as seen, the
 * HUD's marker and its first seconds, the pointer, the end, the board, the pause menu's row,
 * the page view's list and its reading head, and what an ordinary visitor sees of all of it
 * (nothing). What is built and why is written down in src/contract/checklist.ts (the
 * agreement), src/core/checklist.ts (the store), src/worlds/ceres/pack/checklist.ts (the
 * watcher and the board) and src/ui/checklist.ts (the marker, the row, the page). This drives
 * `window.__zemanister.systems['ceres:checklist'].debug` (`w`) and
 * `['ceres:checklist-board'].debug` (`b`) and FAILS when an expectation is not met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/checklist.mjs --url "http://localhost:5191/" --out /abs/checklist
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q,
 *                       rocket, meteors, mark and the parameters a group needs are set by this
 *                       script (for=college, checklist=drafts, motion=reduced, view=page).
 *   --only <a,b>        Groups to run. Default: all of them, in this order:
 *                       plain, first, read, pointer, whole, away, calm, page, budget, layouts,
 *                       words.
 *   --quality <tier>    high | medium | low. Default high. The Commons' draw calls are held to
 *                       that tier's budget: run `budget` once per tier.
 *   --size <WxH>        Viewport of the desktop pages. Default 1280x720.
 *   --out <dir>         Where to write checklist.json (every check and what each page
 *                       recorded) and the pictures of `layouts` and of the map. Default: not
 *                       written.
 *   --timeout <ms>      How long to wait for the page and for a world to load. Default 90000.
 *
 * THE GROUPS (each on a page of its own, with storage of its own, but `whole`, whose three
 * parts share one browser's storage on purpose; the numbers are those of the proposal's
 * checks, checks/batch2/checklist.md 7.2):
 *   plain    1    an ordinary visitor on Ceres: nothing built, fed, read or stored; no row in
 *                 the pause menu; the pack counted 7 steps. Its draw calls at the spawn and
 *                 its minimap round the yard's place are kept for `budget` and `whole`.
 *   first    2    the link: 9 steps; the marker's first seconds sampled every frame from the
 *                 start (never before the banner, never on, off and on again; its one spoken
 *                 line); the count; every item with a pad and a place; the board west of the
 *                 lane, and its last line. Once more without autostart, Start pressed: the
 *                 arrow stands still from the marker's first frame.
 *   read     3–7  a drive past is not seen and the floor is where the contract says (three
 *                 passes: flat out, held at 2.4 to 3.2 m/s, held at 1.2 to 1.6 m/s); a dark
 *                 stand is not read; switched on and read (the word, the line in 32 steps,
 *                 nothing on #ui, the mark, the spoken line, one pluck), and, not in the
 *                 proposal, the count started over on that card's pad: it is read anew, not
 *                 seen again at once; leaving starts again; a pause does not count.
 *   pointer  8    at the spawn and with the view turned half round; at three places on the
 *                 yard's ground (the nearest unseen pad, by this script's own arithmetic);
 *                 with that card seen; parked on the pad pointed at.
 *   whole    9, 10, 11, 13   every card read: one notice, the end told once, the board's
 *                 words; the rings on the minimap (strong, then faint) and how often the maps
 *                 were asked to draw again. Then the same browser with ?checklist=drafts: the
 *                 placeholders counted, the chapter pointed at from the spawn, a read exhibit's
 *                 card, its title board, a card with no kicker, a seen card beside an unseen
 *                 one. Then the plain link again: kept; "Start over" in the pause menu; a mark
 *                 with a wrong hash.
 *   away     12   on the ship's lift: not free, not fed, the marker gone, nothing read aboard;
 *                 off it again; on the Moon and back; Ceres unloaded.
 *   calm     14   reduced motion: no line while reading, the word from the first frame, the
 *                 line whole once seen; the marker after the banner.
 *   page     15   the page view alone (the status line, the reading head one card at a time,
 *                 a card under the bar, a button, "Start over", and, not in the proposal, the
 *                 list's links: each heading clear of the bar, with the focus); without the
 *                 link; and in the game (a seventh project, the page opened from the board's
 *                 pad: nothing of the world speaks or sounds meanwhile, one line of the board's
 *                 card after).
 *   budget   16   the Commons from its spawn, four ways, on the link and off it (both with
 *                 rocket=3): no more than 8 draw calls apart, and inside the tier's budget.
 *                 The laps themselves are scripts/perf.mjs's: the commands are printed.
 *   layouts  17   1280 × 720, 390 × 844 and 844 × 390 (touch): the marker's box against the
 *                 identity chip, the telemetry, the minimap, the card, the banner and the
 *                 touch controls; the word on the card against its kicker and title. Pictures
 *                 with --out.
 *   words    —    the plan's addition: no string of pack/checklist.ts or ui/checklist.ts says
 *                 "rocket" or a number of worlds.
 *
 * WHAT IS DIFFERENT FROM THE PROPOSAL'S CHECKS.
 *   1   "Draw calls at the spawn equal a run without this build": there is no such build to
 *       run. What is judged is `budget`: the link against the same page without it.
 *   2   The marker is held back in GAME time (frames of 0.1 s at the most, none while paused)
 *       and the banner by a timer: on a slow frame the two drift. "Within 0.5 s of the banner
 *       going" is judged against the later of the two (the banner gone, 3.5 s of game time),
 *       with this script's own count of game time, made as the game makes it.
 *   3   The line is driven to 3 m past the pad, where stand 1's dark pad has the focus: the
 *       reading is null there either way. The longest a pad keeps the focus on that line is
 *       reckoned 4.54 m (stand 1's pad takes it 2.34 m past), a hair under the contract's 4.66.
 *       "Teleport 10 m off" is the line's own start, 6 m off: 10 m along it is the mast.
 *   8, 10   The pad, the metres and the turn are judged against this script's own arithmetic
 *       from `w.items()` and the view's yaw (a turn may be one step off: the pointer is worked
 *       out four times a second); the proposal's numbers (95 m; chapter:0 at 9 m, turn 3; 15 m)
 *       are printed beside them.
 *   12  The rover is put aboard by the flight's own `debug.board()` if standing it on the lift
 *       does not make the flight busy. `unload('ceres')` is refused while a ship stands there:
 *       reported then, not failed.
 *   13  "The map dialog prints the group's name under its ring" is on a canvas: a picture with
 *       --out, for a person. The minimap's ring is judged by its pixels round the yard's place,
 *       read from the Commons' spawn and held against the map's own ground beside it: a rover
 *       parked in the yard stands inside the ring, and its own mark's halo (10 px of orange on
 *       the 164 px disc) lies over all 7 px of it. "Faint" is judged both ways: under 0.6 of
 *       the strong ring's light, and still there.
 *   15  "No notice on return" is the checklist's own notice ("Checklist complete · n seen"): the
 *       Workshop tells its one line to whoever has been free a while, and that is not ours.
 *   16  The baseline is the same page with rocket=3 and without for=college (the link also
 *       stands the ship on Ceres).
 *
 * WHAT IT CANNOT SEE. Headless Chrome has no real GPU: what is judged is what is counted, said,
 * written and where things lie, not GPU time. Whether five words a second feels fair, whether
 * the word and the line on the card are noticed, whether the arrow at a single card reads as
 * help or as being led, how the marker reads on a real phone and what a screen reader makes of
 * the lines is for a person. Nobody has played it by hand.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no `ceres:checklist` on the link: the wiring is not in).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const GROUPS = ['plain', 'first', 'read', 'pointer', 'whole', 'away', 'calm', 'page', 'budget', 'layouts', 'words'];
/** scripts/perf.mjs: draw calls of a view on a further world, by tier. */
const BUDGET = { high: 260, medium: 180, low: 130 };
/** src/contract/checklist.ts (CHECKLIST), src/core/checklist.ts. */
const KEY = 'zemanister.checklist.v1';
const SETTLE = 3.5;
const LEAST = 2.5;
const LINE = 32;
/** The board and the link may add this many draw calls to the Commons' view. */
const ADDED = 8;
/** Check 3: the two speeds held, m/s, and the longest a stand's pad keeps the focus at the faster (4.66 m at 2.4 m/s). */
const PAST = { fast: [2.4, 3.2], slow: [1.2, 1.6], focus: 1.95 };
/** The pack's steps off the link and on it. */
const STEPS = { plain: 7, link: 9 };
const NUMBER = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: count game time, watch the live region and the notices, sample the marker's first seconds, and leave helpers at `window.__check`. */
function installKit() {
  const raf = window.requestAnimationFrame.bind(window);
  const HANDS_OFF = { throttle: 0, steer: 0, brake: false, boost: false, hop: false };
  const kit = {
    /** Called at the end of every animation frame the page asks for. */
    hooks: new Set(),
    /** Seconds of running game time since the page was opened, counted as the game counts them: 0.1 s a frame at the most, none while paused. */
    clock: 0,
    last: 0,
    /** When the visit started: wall milliseconds, and the game clock then; null before. */
    started: null,
    startedClock: 0,
    /** What the interface's live region received: { t: seconds since the start (-1 before it), g: the game clock, text }. */
    live: [],
    /** Every 'ui:notice'. */
    notices: [],
    /** The first seconds after the start, one sample a frame: { t, g, on, toast, shown, turn }. */
    samples: [],
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    frame: () => new Promise((resolve) => raf(() => resolve())),
    /** True as soon as `test` is, false after `ms`; asked once a frame. */
    async until(test, ms = 5000) {
      const begun = performance.now();
      for (;;) {
        let ok = false;
        try {
          ok = Boolean(test());
        } catch {
          ok = false;
        }
        if (ok) return true;
        if (performance.now() - begun > ms) return false;
        await kit.frame();
      }
    },
    /** Wait `seconds` of running game time (and no longer than ten times that on the wall, plus 5 s). */
    async game(seconds) {
      const end = kit.clock + seconds;
      return kit.until(() => kit.clock >= end, seconds * 10000 + 5000);
    },
    /** Seconds since the start on the wall; -1 before it. */
    since: () => (kit.started === null ? -1 : (performance.now() - kit.started) / 1000),
    w: () => window.__zemanister.systems['ceres:checklist']?.debug,
    b: () => window.__zemanister.systems['ceres:checklist-board']?.debug,
    yard: () => window.__zemanister.systems['ceres:projects'],
    ui: () => document.getElementById('ui'),
    card: () => document.querySelector('.card'),
    chip: () => document.querySelector('.check'),
    text: (selector) => document.querySelector(selector)?.textContent ?? null,
    /** The element is in the picture's layout (not `display: none`, nor hidden). */
    shown(selector) {
      const el = document.querySelector(selector);
      return Boolean(el && el.checkVisibility && el.checkVisibility());
    },
    /** Hold these controls and no others; null hands the rover back. */
    drive(controls) {
      window.__zemanister.drive(controls === null ? null : { ...HANDS_OFF, ...controls });
    },
    /** Use what is in focus, as the interact key does. */
    use() {
      window.__zemanister.ctx.events.emit('action:interact');
    },
    /** Put the rover somewhere and let it come to rest. */
    async put(x, z, heading = 0, ms = 900) {
      kit.drive(null);
      await window.__zemanister.teleport({ x, z, heading });
      await kit.sleep(ms);
    },
    /** What the content says is counted, by this script's own count: { total, waiting, drafts, groups }. */
    expected() {
      const content = window.__zemanister.ctx.content;
      const chapter = content.chapters.ceres;
      const groups = [
        { id: 'chapter', n: chapter.guide ? 0 : 1 + chapter.cards.length, placeholder: chapter.placeholder },
        ...['why', 'achievements', 'teams'].map((id) => ({ id, n: Math.min(8, content.college[id].items.length), placeholder: content.college[id].placeholder })),
        { id: 'projects', n: Math.min(12, content.projects.length), placeholder: false },
      ].filter((group) => group.n > 0);
      return {
        groups,
        total: groups.filter((group) => !group.placeholder).reduce((sum, group) => sum + group.n, 0),
        waiting: groups.filter((group) => group.placeholder).length,
        drafts: groups.reduce((sum, group) => sum + group.n, 0),
      };
    },
    /** A group as the watcher holds it. */
    group: (id) => kit.w().groups().find((group) => group.id === id),
    /**
     * Go to a group's ground and wait until its pads are stood. `back`: stand that many metres
     * short of its middle on the way in (the end of its walk), where no pad reaches: the middle
     * of a read exhibit lies on one.
     */
    async visit(id, back = 0, ms = 90000) {
      const place = kit.group(id)?.place;
      if (!place) return { error: `the watcher has no place for "${id}"` };
      let x = place.x;
      let z = place.z;
      const road = window.__zemanister.ctx.worlds.current.roads?.find((candidate) => candidate.id === `commons-${id}`);
      const gate = road ? road.points[road.points.length - 1] : null;
      if (back > 0 && gate) {
        const d = Math.hypot(gate[0] - x, gate[1] - z) || 1;
        x += ((gate[0] - x) / d) * back;
        z += ((gate[1] - z) / d) * back;
      }
      await kit.put(x, z);
      const ok = await kit.until(() => (kit.group(id)?.pads.length ?? 0) > 0, ms);
      return ok ? { place } : { error: `the pads of "${id}" were never stood (missing: ${kit.w().missing().join(', ') || 'none'})` };
    },
    /** Stand the rover on a stand's pad, and switch the stand on if it is dark. True once the pad has the focus. */
    async onto(index, ms = 500) {
      const Z = window.__zemanister;
      const stand = kit.yard().stands[index];
      await kit.put(stand.pad.x, stand.pad.z, 0, ms);
      const ok = await kit.until(() => Z.ctx.interactions.focused?.id === stand.interactable, 3000);
      if (ok && !kit.yard().stands[index].on) kit.use();
      return ok;
    },
    /** Wait until the marker is laid out: its first seconds are over and no banner has its slot. */
    up: (ms = 15000) => kit.until(() => kit.shown('.check'), ms),
    /** Back to the Commons' spawn, at rest, with the minimap drawn from there. */
    async home(ms = 1500) {
      kit.drive(null);
      await window.__zemanister.teleport('commons');
      await kit.sleep(ms);
    },
    /** The project yard's own ground from the world's data (the strip kept bare for it): what the pack tells the watcher, where there is no watcher to ask. */
    yardGround() {
      const strip = window.__zemanister.ctx.worlds.current.clear?.find((candidate) => candidate.id === 'ceres-exhibit-projects');
      return strip ? { x: strip.from[0], z: strip.from[1], radius: strip.halfWidth } : null;
    },
    /** A copy of what the marker points at (the watcher reuses its object). */
    pointer() {
      const p = kit.w().pointer;
      return p ? { group: p.group, here: p.here, pad: p.pad, metres: p.metres, turn: p.turn } : null;
    },
    /** A copy of the card being read. */
    reading() {
      const r = kit.w().reading;
      return r ? { key: r.key, clock: r.clock, need: r.need } : null;
    },
    /** Where (tx, tz) lies on the screen from the rover, in sixteenths of a turn clockwise from straight ahead of the view. */
    turnTo(tx, tz) {
      const Z = window.__zemanister;
      const p = Z.ctx.rover.position;
      const bearing = Math.atan2(-(tx - p.x), -(tz - p.z));
      const steps = Math.round((Z.ctx.cameraRig.yaw - bearing) / (Math.PI / 8)) % 16;
      return (steps + 16) % 16;
    },
    /** The nearest pad of `group` whose item is unseen, from the rover: this script's own arithmetic over `w.items()`. */
    nearest(group) {
      const p = window.__zemanister.ctx.rover.position;
      let best = null;
      for (const item of kit.w().items()) {
        if (item.group !== group || item.seen || !item.at) continue;
        const d = Math.hypot(item.at.x - p.x, item.at.z - p.z);
        if (!best || d < best.d) best = { key: item.key, pad: item.pad, d, at: item.at };
      }
      return best ? { ...best, metres: Math.max(1, Math.round(best.d)), turn: kit.turnTo(best.at.x, best.at.z) } : null;
    },
    /** The most draw calls of the view from the Commons' spawn, looking four ways. */
    async views() {
      const Z = window.__zemanister;
      kit.drive(null);
      await Z.teleport('commons');
      await kit.sleep(1500);
      const out = {};
      let most = 0;
      for (const [name, yaw] of [['north', 0], ['east', -90], ['south', 180], ['west', 90]]) {
        Z.cam(yaw, 20, 12);
        await kit.sleep(500);
        let calls = 0;
        for (let i = 0; i < 4; i++) calls = Math.max(calls, (await Z.renderStats()).calls);
        out[name] = calls;
        most = Math.max(most, calls);
      }
      Z.cam();
      out.most = most;
      return out;
    },
    /**
     * The ring round a place on the minimap (which follows the rover, north up). ui/map.ts draws
     * it to the scale of the place's own ground and never under 4 px, so where it must lie is
     * known: `at` is that ground ({ x, z, radius }, scene metres). At each of 72 bearings round
     * its middle the pixels within 1.5 px of that circle are held against the map's ground
     * beside it (the middle colour of the circle 3.5 px further out): how far the best of them
     * lies from that ground towards `color` ([r, g, b]), 0 … 1, counted only where it lies on
     * that line (within 30 of 765: a road, a pad's tick and a label do not). A line of 1.6 px
     * always leaves one pixel 0.8 covered; one of 1 px, a half. Given back: `share`, the
     * bearings at which the ring stands in half its light or more; `light`, the mean over all
     * 72; the circle's `radius` and how far its middle is from the rover (`off`), CSS px. Null
     * where it cannot be read: no canvas, or the circle would lie under the rover's own mark
     * (its halo covers a ring the rover stands in) or out among the pips on the rim.
     */
    ring(color, at) {
      const canvas = document.querySelector('.hud-map-canvas');
      if (!canvas || !canvas.width) return null;
      const g = canvas.getContext('2d');
      if (!g) return null;
      const Z = window.__zemanister;
      // As ui/map.ts and ui/hud.ts have them: the disc's size, the metres from its middle to its edge, the rover's halo, the pips on the rim.
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = canvas.width / dpr;
      const half = size / 2;
      const perMetre = half / (Z.ctx.worlds.current.map?.viewRadius ?? 150);
      const p = Z.ctx.rover.position;
      const cx = half + (at.x - p.x) * perMetre;
      const cy = half + (at.z - p.z) * perMetre;
      const radius = Math.max(4, at.radius * perMetre);
      const off = Math.hypot(cx - half, cy - half);
      const halo = 1.9 * Math.min(Math.max(size / 30, 4.2), 9);
      const pip = Math.max(2.4, size / 46);
      const beside = 3.5;
      if (off - radius - beside < halo + 1 || off + radius + beside > half - 2 * pip - 4.5) return null;
      const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
      const pixel = (a, r) => (Math.floor((cy + Math.sin(a) * r) * dpr) * canvas.width + Math.floor((cx + Math.cos(a) * r) * dpr)) * 4;
      const bearings = 72;
      // The ground the ring is drawn on: the middle colour of the circle just outside it.
      const outside = [[], [], []];
      for (let k = 0; k < bearings; k++) {
        const i = pixel((k / bearings) * Math.PI * 2, radius + beside);
        for (let channel = 0; channel < 3; channel++) outside[channel].push(data[i + channel]);
      }
      const ground = outside.map((values) => values.sort((m, n) => m - n)[bearings / 2]);
      const lit = color.map((value, channel) => value - ground[channel]);
      const length = lit[0] * lit[0] + lit[1] * lit[1] + lit[2] * lit[2];
      if (length === 0) return null;
      let stands = 0;
      let sum = 0;
      for (let k = 0; k < bearings; k++) {
        const a = (k / bearings) * Math.PI * 2;
        let best = 0;
        for (let d = -1.5; d <= 1.5; d += 0.5) {
          const i = pixel(a, radius + d);
          const v0 = data[i] - ground[0];
          const v1 = data[i + 1] - ground[1];
          const v2 = data[i + 2] - ground[2];
          const t = (v0 * lit[0] + v1 * lit[1] + v2 * lit[2]) / length;
          const stray = Math.abs(v0 - t * lit[0]) + Math.abs(v1 - t * lit[1]) + Math.abs(v2 - t * lit[2]);
          if (stray <= 30 && t > best) best = Math.min(1, t);
        }
        sum += best;
        if (best >= 0.5) stands++;
      }
      return { share: stands / bearings, light: sum / bearings, radius, off };
    },
    /** A box on the page, or null where the element is not laid out. */
    box(target) {
      const el = typeof target === 'string' ? document.querySelector(target) : target;
      if (!el || !el.checkVisibility || !el.checkVisibility()) return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom } : null;
    },
  };

  let tapped = false;
  let liveEl = null;
  const tick = () => {
    const now = performance.now();
    const Z = window.__zemanister;
    const ctx = Z && Z.ctx;
    if (ctx && kit.last && !ctx.state.paused) kit.clock += Math.min((now - kit.last) / 1000, 0.1);
    kit.last = now;
    if (!ctx) return;
    if (!tapped) {
      tapped = true;
      ctx.events.on('ui:notice', ({ text }) => kit.notices.push(text));
    }
    if (!liveEl) {
      liveEl = document.querySelector('div.sr-only[role="status"][aria-live="polite"]');
      if (liveEl) {
        const note = (node) => kit.live.push({ t: kit.since(), g: kit.clock, text: node.textContent ?? '' });
        for (const node of liveEl.childNodes) note(node);
        new MutationObserver((records) => {
          for (const record of records) for (const node of record.addedNodes) note(node);
        }).observe(liveEl, { childList: true });
      }
    }
    if (kit.started === null && ctx.state.started) {
      kit.started = now;
      kit.startedClock = kit.clock;
    }
    // The marker's first seconds: every frame of the first twelve after the start.
    if (kit.started !== null && now - kit.started < 12000) {
      const chip = document.querySelector('.check');
      const pointer = Z.systems['ceres:checklist']?.debug?.pointer ?? null;
      kit.samples.push({
        t: (now - kit.started) / 1000,
        g: kit.clock - kit.startedClock,
        on: Boolean(chip && chip.classList.contains('is-on')),
        toast: document.querySelector('.toast.is-on') !== null,
        shown: Boolean(chip && chip.checkVisibility && chip.checkVisibility()),
        turn: pointer ? pointer.turn : null,
      });
    }
  };
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      try {
        callback(time);
      } finally {
        try {
          tick();
        } catch {
          // The page is not built yet, or is going away: the next frame asks again.
        }
        for (const hook of [...kit.hooks]) {
          try {
            hook();
          } catch {
            kit.hooks.delete(hook);
          }
        }
      }
    });
  window.__check = kit;
}

/** Wait until the rover stands on Ceres, started, with nothing else in charge. `link`: the watcher must be there. */
async function pageSettle({ link, ms }) {
  const kit = window.__check;
  const Z = window.__zemanister;
  const ok = await kit.until(() => {
    const state = Z.ctx.state;
    return state.started && Z.ctx.worlds.current.id === 'ceres' && !state.transit && !state.cinematic && !Z.ctx.worlds.loading && (!link || Boolean(kit.w()));
  }, ms);
  if (!ok) {
    const state = Z.state();
    return { error: `the rover never stood on Ceres${link ? ' with the checklist watching' : ''} (world ${state.world}, started ${state.started}, loading ${state.loading}, college ${state.college}, watcher ${Boolean(kit.w())})` };
  }
  return { ok: true };
}

/** The pack's `steps`, read from its module where the server serves the source (a dev server); null elsewhere. */
async function pageSteps() {
  try {
    const mod = await import(new URL('src/worlds/ceres/pack.ts', document.baseURI).href);
    return typeof mod.default?.steps === 'number' ? mod.default.steps : null;
  } catch {
    return null;
  }
}

/** Check 1: an ordinary visitor, five seconds in. */
async function pagePlain() {
  const kit = window.__check;
  const Z = window.__zemanister;
  await kit.sleep(5000);
  const out = {
    watcher: Z.systems['ceres:checklist'] !== undefined,
    board: Z.systems['ceres:checklist-board'] !== undefined,
    chip: document.querySelector('.check') !== null,
    signs: document.querySelectorAll('[data-check]').length,
    stored: localStorage.getItem('zemanister.checklist.v1'),
    row: document.getElementById('set-checklist') !== null,
    item: Z.ctx.interactions.all.some((item) => item.id === 'ceres:checklist'),
    failures: [...Z.failures],
    calls: await kit.views(),
    ring: null,
  };
  // The minimap round the yard's place, read from the spawn as `whole` reads it, for `whole` to hold its ring
  // against. The yard's pads are waited for: their ticks are on the layer the link's page draws too.
  await kit.until(() => Z.ctx.interactions.all.filter((item) => item.id.startsWith('ceres:projects:')).length >= 3, 60000);
  const ground = kit.yardGround();
  if (ground) {
    await kit.home();
    out.ring = kit.ring([0xbf, 0xe6, 0xff], ground);
  }
  return out;
}

/** Check 2: the link's first seconds and what stands once every place is built. */
async function pageFirst() {
  const kit = window.__check;
  const Z = window.__zemanister;
  const w = kit.w();
  await kit.until(() => kit.since() >= 9.5, 40000);
  const count = kit.text('.check-count');
  const ready = await kit.until(() => Z.ctx.worlds.sites('ceres').every((site) => site.state === 'ready' || site.state === 'failed'), 120000);
  const b = kit.b();
  const state = Z.state();
  return {
    college: state.college,
    world: state.world,
    samples: kit.samples.slice(),
    live: kit.live.slice(),
    count,
    total: w.total,
    waiting: w.waiting,
    expected: kit.expected(),
    ready,
    missing: w.missing(),
    items: w.items(),
    board: b ? { at: b.at, spot: b.spot, pad: b.pad, body: b.card().body ?? '', title: b.card().title, tags: b.card().tags ?? [], interactable: b.interactable } : null,
    listed: Z.ctx.interactions.all.some((item) => item.id === 'ceres:checklist'),
    lane: Z.ctx.worlds.current.pad.x,
    failures: [...Z.failures],
    marks: kit.chip()?.dataset.marks ?? null,
    store: state.checklist ?? null,
  };
}

/** Check 2, once more without autostart: from the marker's first displayed frame the arrow stands still for two seconds, the rover parked. */
async function pageSweep() {
  const kit = window.__check;
  const ok = await kit.until(() => kit.shown('.check'), 30000);
  if (!ok) return { error: `the marker never came on (started ${kit.since().toFixed(1)} s ago)` };
  const at = kit.since();
  const turns = new Set();
  const hook = () => {
    const pointer = kit.w().pointer;
    turns.add(pointer ? pointer.turn : null);
  };
  kit.hooks.add(hook);
  await kit.sleep(2000);
  kit.hooks.delete(hook);
  return { at, turns: [...turns], reduced: window.__zemanister.ctx.reducedMotion };
}

/** Go to the yard and wait until its pads are stood: its middle and its stands. */
async function pageYard() {
  const kit = window.__check;
  const got = await kit.visit('projects');
  if (got.error) return got;
  return { place: got.place, stands: kit.yard().stands, missing: kit.w().missing() };
}

/**
 * Check 3: one pass along the line through stand 0's pad, square to the spoke from the yard's
 * middle, from 6 m short (on the side of the way in) to 3 m past. `first`: switch the stand on
 * first and be off its pad within a second. `rate`: divides the reading time. `low`, `high`:
 * the speed held, m/s; left out, the throttle is held down.
 */
async function pagePast({ first, rate, low, high }) {
  const kit = window.__check;
  const Z = window.__zemanister;
  const w = kit.w();
  const rover = Z.ctx.rover;
  const place = kit.group('projects').place;
  const stands = kit.yard().stands;
  const pad = stands[0].pad;
  const sx = pad.x - place.x;
  const sz = pad.z - place.z;
  const length = Math.hypot(sx, sz) || 1;
  let tx = -sz / length;
  let tz = sx / length;
  // "Past" is towards stand 1; the start lies on the side of the way in, where no stand stands.
  if (tx * (stands[1].pad.x - pad.x) + tz * (stands[1].pad.z - pad.z) < 0) {
    tx = -tx;
    tz = -tz;
  }
  const from = { x: pad.x - tx * 6, z: pad.z - tz * 6 };
  const heading = Math.atan2(-tx, -tz);
  const out = { off: null };
  if (first) {
    await kit.put(pad.x, pad.z, heading, 300);
    await kit.until(() => Z.ctx.interactions.focused?.id === stands[0].interactable, 3000);
    if (!kit.yard().stands[0].on) kit.use();
    await kit.sleep(250);
    await kit.put(from.x, from.z, heading, 600);
    out.off = { seen: w.seen, reading: kit.reading(), on: kit.yard().stands[0].on };
  }
  w.rate = rate ?? 1;
  await kit.put(from.x, from.z, heading, 1000);
  const seen0 = w.seen;
  const got = { focusFrom: null, focusTo: null, read: false, clock: 0, need: 0, checks: [], seenAt: null, seenSpeed: null, slowest: Infinity, fastest: 0, along: -6 };
  const hook = () => {
    const p = rover.position;
    got.along = (p.x - pad.x) * tx + (p.z - pad.z) * tz;
    const speed = Math.abs(rover.speed);
    if (low === undefined) kit.drive({ throttle: 1 });
    else kit.drive({ throttle: speed < (low + high) / 2 ? 1 : 0, brake: speed > high });
    const focused = Z.ctx.interactions.focused;
    if (focused && focused.id === stands[0].interactable) {
      if (got.focusFrom === null) got.focusFrom = kit.clock;
      got.focusTo = kit.clock;
      got.slowest = Math.min(got.slowest, speed);
      got.fastest = Math.max(got.fastest, speed);
    }
    const reading = w.reading;
    if (reading && reading.key === 'projects:0') {
      got.read = true;
      got.clock = Math.max(got.clock, reading.clock);
      got.need = reading.need;
    }
    const check = kit.card()?.dataset.check;
    if (check && !got.checks.includes(check)) got.checks.push(check);
    if (got.seenAt === null && w.seen > seen0) {
      got.seenAt = kit.clock;
      got.seenSpeed = speed;
    }
  };
  kit.hooks.add(hook);
  const through = await kit.until(() => got.along >= 3, 30000);
  kit.hooks.delete(hook);
  kit.drive({ brake: true });
  await kit.sleep(700);
  kit.drive(null);
  return {
    ...out,
    through,
    focus: got.focusFrom === null ? 0 : got.focusTo - got.focusFrom,
    read: got.read,
    clock: got.clock,
    need: got.need,
    checks: got.checks,
    after: got.seenAt === null ? null : got.seenAt - got.focusFrom,
    seenSpeed: got.seenSpeed,
    slowest: Number.isFinite(got.slowest) ? got.slowest : null,
    fastest: got.fastest,
    seen: w.seen,
    end: kit.reading(),
  };
}

/** After check 3: the rate back at 1 and the count started over; the stand stays lit. */
function pagePastOver() {
  const kit = window.__check;
  const w = kit.w();
  w.rate = 1;
  w.reset();
  return { seen: w.seen, on: kit.yard().stands[0].on, stored: localStorage.getItem('zemanister.checklist.v1') };
}

/** Check 4: eight seconds on a dark stand's pad. */
async function pageDark({ index }) {
  const kit = window.__check;
  const Z = window.__zemanister;
  const stand = kit.yard().stands[index];
  await kit.put(stand.pad.x, stand.pad.z);
  await kit.game(8);
  return {
    on: kit.yard().stands[index].on,
    focused: Z.ctx.interactions.focused?.id ?? null,
    want: stand.interactable,
    reading: kit.reading(),
    seen: kit.w().seen,
    check: kit.card()?.dataset.check ?? null,
  };
}

/**
 * Checks 5, 6, 7: stand `index` switched on and read. `mode` 'leave': off its pad half way and
 * back. 'pause': the pause menu up for ten seconds half way. What the card, the root, the
 * marker, the store, the live region and the audio were asked meanwhile.
 */
async function pageRead({ index, mode }) {
  const kit = window.__check;
  const Z = window.__zemanister;
  const w = kit.w();
  const key = `projects:${index}`;
  const item = w.items().find((candidate) => candidate.key === key);
  if (!item || !item.at) return { error: `no pad is stood for ${key}` };
  const card = kit.card();
  const ui = kit.ui();
  const read = (style) => /--check-read:\s*([^;]+)/.exec(style ?? '')?.[1]?.trim() ?? '';
  // Every value `--check-read` held on the card, in order: the one before each change of its style, then the one it holds.
  const before = [];
  const observer = new MutationObserver((records) => {
    for (const record of records) before.push(read(record.oldValue));
  });
  observer.observe(card, { attributes: true, attributeFilter: ['style'], attributeOldValue: true });
  const seen0 = w.seen;
  const sounds0 = w.sounds;
  const live0 = kit.live.length;
  const got = { from: null, at: null, first: null, root: false, kind: null, back: null, backClock: null };
  const hook = () => {
    const reading = w.reading;
    if (reading && reading.key === key && got.from === null) {
      got.from = kit.clock;
      got.first = card.dataset.check ?? null;
      got.kind = ui.dataset.card ?? null;
    }
    if (ui.style.getPropertyValue('--check-read') !== '' || 'check' in ui.dataset) got.root = true;
    if (got.at === null && w.seen > seen0) got.at = kit.clock;
  };
  kit.hooks.add(hook);
  await kit.onto(index, 400);
  const begun = await kit.until(() => got.from !== null, 5000);
  let held = null;
  if (begun && mode === 'leave') {
    await kit.game(item.seconds / 2);
    const place = kit.group('projects').place;
    await kit.put(place.x, place.z, 0, 600);
    const away = kit.reading();
    await Z.teleport({ x: item.at.x, z: item.at.z });
    await kit.until(() => w.reading !== null, 4000);
    got.back = kit.clock;
    got.backClock = w.reading ? w.reading.clock : null;
    held = { away };
  }
  if (begun && mode === 'pause') {
    await kit.game(item.seconds / 2);
    Z.ctx.events.emit('action:pause');
    await kit.sleep(400);
    const open = ui.dataset.view;
    const clock0 = w.reading ? w.reading.clock : null;
    await kit.sleep(10000);
    const clock1 = w.reading ? w.reading.clock : null;
    const seen = w.seen;
    Z.ctx.events.emit('action:pause');
    held = { open, clock0, clock1, seen };
  }
  const done = await kit.until(() => got.at !== null, (item.seconds + 8) * 1000);
  await kit.game(0.4);
  kit.hooks.delete(hook);
  observer.disconnect();
  const values = [...before, read(card.getAttribute('style'))].filter((value, i, all) => i === 0 || value !== all[i - 1]);
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem('zemanister.checklist.v1') ?? 'null');
  } catch {
    stored = null;
  }
  return {
    key,
    title: item.title,
    seconds: item.seconds,
    begun,
    done,
    took: got.at !== null && got.from !== null ? got.at - got.from : null,
    sinceBack: got.at !== null && got.back !== null ? got.at - got.back : null,
    backClock: got.backClock,
    held,
    first: got.first,
    kind: got.kind,
    root: got.root,
    // The writes: every time the value changed. The steps: each a whole number of 32nds, never falling.
    writes: Math.max(0, values.length - 1),
    values,
    check: card.dataset.check ?? null,
    count: kit.text('.check-count'),
    stored: stored && Array.isArray(stored.seen) ? stored.seen : [],
    want: `projects:${Z.ctx.content.projects[index].id}:`,
    live: kit.live.slice(live0).map((line) => line.text),
    sounds: w.sounds - sounds0,
    seen: w.seen,
    total: w.total,
    marks: kit.chip()?.dataset.marks ?? null,
  };
}

/**
 * After check 5, the rover still parked on the pad of the card it has just read: the count is
 * started over. For half that card's reading time nothing may be seen, sounded or spoken, and
 * the card says READING again. (A clock left standing at the reading time would credit the
 * card again on the first frame.)
 */
async function pageAnew({ index }) {
  const kit = window.__check;
  const Z = window.__zemanister;
  const w = kit.w();
  const key = `projects:${index}`;
  const item = w.items().find((candidate) => candidate.key === key);
  const stand = kit.yard().stands[index];
  if (!item || !stand) return { error: `no pad is stood for ${key}` };
  if (!item.seen || Z.ctx.interactions.focused?.id !== stand.interactable || kit.reading()?.key !== key) return { error: `the rover is not parked on the pad of ${key} with its card seen` };
  const sounds0 = w.sounds;
  const live0 = kit.live.length;
  w.reset();
  await kit.game(item.seconds / 2);
  const reading = kit.reading();
  return {
    key,
    title: item.title,
    seconds: item.seconds,
    seen: w.seen,
    sounds: w.sounds - sounds0,
    live: kit.live.slice(live0).map((line) => line.text),
    clock: reading && reading.key === key ? reading.clock : null,
    check: kit.card()?.dataset.check ?? null,
  };
}

/** Check 8: the pointer at the spawn, with the view turned half round, on the yard's ground, with a card seen, and on the pad pointed at. */
async function pagePointer() {
  const kit = window.__check;
  const Z = window.__zemanister;
  const w = kit.w();
  w.rate = 1;
  w.reset();
  kit.drive(null);
  await Z.teleport('commons');
  await kit.sleep(1800);
  await kit.up();
  await kit.game(0.6);
  const place = kit.group('projects').place;
  const p = Z.ctx.rover.position;
  // The nearest group that counts, by this script's own arithmetic (everything is unseen after the reset).
  const nearest = w
    .groups()
    .filter((group) => group.counted && group.place)
    .map((group) => ({ id: group.id, title: group.title, radius: group.place.radius, d: Math.hypot(group.place.x - p.x, group.place.z - p.z) }))
    .sort((a, b) => a.d - b.d)[0];
  const spawn = {
    pointer: kit.pointer(),
    nearest,
    straight: Math.hypot(place.x - p.x, place.z - p.z),
    next: kit.text('.check-next'),
    far: kit.text('.check-far'),
    left: kit.shown('.check-left'),
    arrow: kit.shown('.check-arrow'),
  };
  Z.cam(90, 20, 12);
  await kit.game(0.7);
  const one = kit.pointer();
  Z.cam(-90, 20, 12);
  await kit.game(0.7);
  const other = kit.pointer();
  Z.cam();

  const got = await kit.visit('projects');
  if (got.error) return { spawn, one, other, error: got.error };
  const stands = kit.yard().stands;
  const towards = (pad, metres) => {
    const dx = pad.x - place.x;
    const dz = pad.z - place.z;
    const d = Math.hypot(dx, dz) || 1;
    return { x: place.x + (dx / d) * metres, z: place.z + (dz / d) * metres };
  };
  // One 1.5 m from the middle towards stand 3; the middle; one 2 m towards stand 0.
  const spots = [towards(stands[Math.min(3, stands.length - 1)].pad, 1.5), { x: place.x, z: place.z }, towards(stands[0].pad, 2)];
  const ground = [];
  for (const spot of spots) {
    await kit.put(spot.x, spot.z, 0, 1500);
    await kit.game(0.6);
    ground.push({
      pointer: kit.pointer(),
      own: kit.nearest('projects'),
      left: kit.text('.check-left'),
      far: kit.text('.check-far'),
      arrow: kit.shown('.check-arrow'),
      focused: Z.ctx.interactions.focused?.id ?? null,
    });
  }
  // The first place again, with the card it pointed at seen.
  await kit.put(spots[0].x, spots[0].z, 0, 1500);
  await kit.game(0.6);
  const before = kit.pointer();
  const key = w.items().find((item) => item.pad === before?.pad)?.key ?? null;
  const marked = key !== null && w.see(key);
  await kit.game(0.5);
  const seen = { before, key, marked, pointer: kit.pointer(), own: kit.nearest('projects'), left: kit.text('.check-left') };
  // Parked on the pad pointed at: it has the focus.
  const target = w.items().find((item) => item.pad === seen.pointer?.pad);
  let parked = null;
  if (target && target.at) {
    await kit.put(target.at.x, target.at.z, 0, 1200);
    await kit.game(0.6);
    parked = {
      pad: target.pad,
      focused: Z.ctx.interactions.focused?.id ?? null,
      pointer: kit.pointer(),
      far: kit.shown('.check-far'),
      arrow: kit.shown('.check-arrow'),
      left: kit.text('.check-left'),
      leftShown: kit.shown('.check-left'),
    };
  }
  w.reset();
  return { spawn, one, other, ground, seen, parked, total: w.total };
}

/** Checks 9 and 13: every card read. The end, the board, the rings. */
async function pageAll() {
  const kit = window.__check;
  const Z = window.__zemanister;
  const w = kit.w();
  const got = await kit.visit('projects');
  if (got.error) return got;
  const color = [0xbf, 0xe6, 0xff];
  const place = got.place;
  // The ring is read from the Commons' spawn: a rover parked in the yard stands inside it, under its own mark's halo.
  await kit.home();
  const strong = kit.ring(color, place);
  const marks0 = kit.chip()?.dataset.marks ?? null;
  w.rate = 20;
  const notes0 = kit.notices.length;
  const live0 = kit.live.length;
  const ends0 = w.ends;
  const sounds0 = w.sounds;
  const stands = kit.yard().stands;
  const unread = [];
  for (let i = 0; i < stands.length; i++) {
    const key = `projects:${i}`;
    if (w.items().find((item) => item.key === key)?.seen) continue;
    await kit.onto(i);
    const ok = await kit.until(() => w.items().find((item) => item.key === key)?.seen === true, 8000);
    if (!ok) unread.push(key);
  }
  await kit.game(0.8);
  const end = {
    unread,
    notices: kit.notices.slice(notes0),
    said: kit.live.slice(live0).map((line) => line.text),
    ends: w.ends - ends0,
    sounds: w.sounds - sounds0,
    complete: w.complete,
    pointer: kit.pointer(),
    next: kit.text('.check-next'),
    count: kit.text('.check-count'),
    total: w.total,
    marksBefore: marks0,
    marks: kit.chip()?.dataset.marks ?? null,
  };
  // Back within the Commons: the ring is read from where it was read before, and the board prints at its next step.
  await kit.home();
  await kit.game(1);
  const faint = kit.ring(color, place);
  const b = kit.b();
  const board = b ? { title: b.card().title, body: b.card().body ?? '', stale: b.stale, prints: b.prints } : null;
  // Leaving and returning says it no second time.
  await kit.put(place.x, place.z, 0, 1200);
  await kit.game(1);
  await Z.teleport('commons');
  await kit.sleep(1200);
  await kit.game(1);
  w.rate = 1;
  return { end, strong, faint, board, again: kit.notices.slice(notes0), endsAgain: w.ends - ends0 };
}

/** Check 10: the placeholders counted (`?checklist=drafts`). */
async function pageDrafts() {
  const kit = window.__check;
  const Z = window.__zemanister;
  const w = kit.w();
  const out = { total: w.total, waiting: w.waiting, expected: kit.expected() };
  // At the spawn, the view looking north: the chapter is pointed at, though none of its boards is in the picture.
  kit.drive(null);
  await Z.teleport('commons');
  await kit.sleep(1500);
  const stood = await kit.until(() => (kit.group('chapter')?.pads.length ?? 0) > 0, 30000);
  await kit.up();
  Z.cam(0, 20, 12);
  await kit.game(0.8);
  out.spawn = { stood, pointer: kit.pointer(), own: kit.nearest('chapter'), left: kit.text('.check-left'), far: kit.text('.check-far'), arrow: kit.shown('.check-arrow') };
  const first = w.see('chapter:0');
  await kit.game(0.6);
  out.second = { first, pointer: kit.pointer(), own: kit.nearest('chapter') };
  Z.cam();

  // A read exhibit: its first entry's card, then its title board.
  const hall = await kit.visit('achievements', 10);
  if (hall.error) return { ...out, error: hall.error };
  const entry = w.items().find((item) => item.key === 'achievements:0');
  const seen0 = w.seen;
  const mark = { from: null, at: null };
  const hook = () => {
    const reading = w.reading;
    if (reading && reading.key === 'achievements:0' && mark.from === null) mark.from = kit.clock;
    if (mark.at === null && w.seen > seen0) mark.at = kit.clock;
  };
  kit.hooks.add(hook);
  await kit.put(entry.at.x, entry.at.z, 0, 300);
  await kit.until(() => mark.at !== null, (entry.seconds + 8) * 1000);
  kit.hooks.delete(hook);
  await kit.game(0.6);
  // Parked on the pad of a card that is seen, beside one whose card is not: the arrow stays, at the other.
  out.entry = {
    pad: entry.pad,
    seconds: entry.seconds,
    took: mark.at !== null && mark.from !== null ? mark.at - mark.from : null,
    focused: Z.ctx.interactions.focused?.id ?? null,
    pointer: kit.pointer(),
    own: kit.nearest('achievements'),
    arrow: kit.shown('.check-arrow'),
    check: kit.card()?.dataset.check ?? null,
  };
  // A card with no kicker still shows the word, clear of the title.
  const focused = Z.ctx.interactions.focused;
  if (focused && focused.card) {
    const kicker = focused.card.kicker;
    focused.card.kicker = undefined;
    Z.ctx.events.emit('interact:focus', { item: focused });
    await kit.game(0.3);
    const body = document.querySelector('.card-body');
    const word = getComputedStyle(body, '::after');
    out.bare = {
      hidden: document.querySelector('.card-kicker')?.hidden === true,
      content: word.content,
      display: word.display,
      room: parseFloat(getComputedStyle(document.querySelector('.card-title')).paddingRight),
    };
    focused.card.kicker = kicker;
    Z.ctx.events.emit('interact:focus', { item: focused });
  }
  const title = Z.ctx.interactions.all.find((item) => item.id === 'ceres:achievements:0');
  if (title) {
    await kit.put(title.position.x, title.position.z, 0, 900);
    await kit.game(1.2);
    out.title = { focused: Z.ctx.interactions.focused?.id ?? null, reading: kit.reading(), check: kit.card()?.dataset.check ?? null };
  }
  return out;
}

/** Check 11: kept, and "Start over" in the pause menu. */
async function pageKept({ settle }) {
  const kit = window.__check;
  const Z = window.__zemanister;
  const w = kit.w();
  const b = kit.b();
  await kit.game(settle + 1);
  const out = { seen: w.seen, total: w.total, marks: kit.chip()?.dataset.marks ?? null, prints: b ? b.prints : null };
  const live0 = kit.live.length;
  const sounds0 = w.sounds;
  Z.ctx.events.emit('action:pause');
  await kit.sleep(500);
  const row = document.querySelector('.setting-check');
  const button = row?.querySelector('button');
  const status = row?.querySelector('[role="status"]');
  if (!row || !button || !status) {
    Z.ctx.events.emit('action:pause');
    return { ...out, error: 'the pause menu has no row for the checklist' };
  }
  out.open = kit.ui().dataset.view;
  out.label = document.getElementById('set-checklist')?.textContent ?? null;
  out.status = status.textContent;
  button.click();
  await kit.sleep(200);
  out.asked = { label: button.textContent, status: status.textContent, seen: w.seen };
  button.click();
  await kit.sleep(300);
  out.over = { label: button.textContent, status: status.textContent, seen: w.seen, stored: localStorage.getItem('zemanister.checklist.v1'), left: row.querySelector('.setting-check-left')?.textContent ?? null };
  out.quiet = { live: kit.live.slice(live0).map((line) => line.text), sounds: w.sounds - sounds0, printsBehind: b ? b.prints : null, staleBehind: b ? b.stale : null };
  Z.ctx.events.emit('action:pause');
  await kit.sleep(600);
  await kit.game(1);
  out.after = { prints: b ? b.prints : null, marks: kit.chip()?.dataset.marks ?? null, count: kit.text('.check-count') };
  return out;
}

/** Check 11's last part, after a reload with a mark of a wrong hash in storage: not counted, and gone at the next write. */
async function pageStray({ stray }) {
  const kit = window.__check;
  const w = kit.w();
  const before = { seen: w.seen, stored: localStorage.getItem('zemanister.checklist.v1') };
  const key = w.items().find((item) => !item.seen)?.key ?? null;
  const marked = key !== null && w.see(key);
  await kit.game(0.3);
  let stored = [];
  try {
    stored = JSON.parse(localStorage.getItem('zemanister.checklist.v1') ?? 'null')?.seen ?? [];
  } catch {
    stored = [];
  }
  w.reset();
  return { before, key, marked, seen: w.seen, stored, kept: stored.includes(stray) };
}

/** Check 12: on the ship's lift, off it, on the Moon and back, Ceres unloaded. */
async function pageAway() {
  const kit = window.__check;
  const Z = window.__zemanister;
  const w = kit.w();
  await kit.game(5);
  const out = { before: { on: kit.chip()?.classList.contains('is-on') ?? false, free: w.free, feeding: w.feeding } };
  // Onto the lift of the ship on the pad (its platform lies 6.35 to 10.15 m south of the pad's middle).
  const pad = Z.ctx.worlds.current.pad;
  await Z.teleport({ x: pad.x, z: pad.z + 8.3, heading: 0 });
  await kit.sleep(1500);
  let how = 'on the lift';
  if (!Z.ctx.flight?.busy) {
    const f = Z.systems.flight?.debug;
    how = f && f.board() ? 'put aboard by flight.debug.board()' : 'could not be put aboard';
    await kit.sleep(1200);
  }
  const feeds = w.feeds;
  await kit.frame();
  await kit.frame();
  out.aboard = {
    how,
    busy: Z.ctx.flight?.busy === true,
    aboard: Z.ctx.flight?.aboard ?? null,
    free: w.free,
    feeding: w.feeding,
    fed: w.feeds - feeds,
  };
  await kit.game(1);
  out.aboard.on = kit.chip()?.classList.contains('is-on') ?? false;
  let read = false;
  const hook = () => {
    if (w.reading !== null) read = true;
  };
  kit.hooks.add(hook);
  await kit.game(5);
  kit.hooks.delete(hook);
  out.aboard.read = read;
  out.aboard.signs = document.querySelectorAll('[data-check]').length;
  // Off again.
  await Z.teleport('commons');
  out.off = { back: await kit.until(() => kit.chip()?.classList.contains('is-on') === true && w.feeding, 4000), busy: Z.ctx.flight?.busy === true, free: w.free };
  // The Moon, and back.
  await kit.game(1);
  const went = await Z.teleport('landing');
  await kit.until(() => Z.ctx.worlds.current.id === 'moon' && !Z.ctx.worlds.loading, 60000);
  const fed = w.feeds;
  await kit.game(1);
  out.moon = {
    went,
    world: Z.ctx.worlds.current.id,
    on: kit.chip()?.classList.contains('is-on') ?? false,
    fed: w.feeds - fed,
    signs: document.querySelectorAll('[data-check]').length,
  };
  await Z.teleport('commons');
  await kit.until(() => Z.ctx.worlds.current.id === 'ceres' && !Z.ctx.worlds.loading, 60000);
  out.home = { back: await kit.until(() => kit.chip()?.classList.contains('is-on') === true, 5000), world: Z.ctx.worlds.current.id };
  // Ceres taken down from the Moon.
  await Z.teleport('landing');
  await kit.until(() => Z.ctx.worlds.current.id === 'moon' && !Z.ctx.worlds.loading, 60000);
  await kit.sleep(1500);
  const report = Z.unload('ceres');
  out.unload = {
    ok: report.ok,
    left: report.left,
    at: Z.ctx.flight?.at ?? null,
    listed: Z.ctx.interactions.all.some((item) => item.id === 'ceres:checklist'),
    watcher: Z.systems['ceres:checklist'] !== undefined,
    failures: [...Z.failures],
  };
  return out;
}

/** Check 14: reduced motion. The word and the line during a read and after it; the marker's first seconds are in the samples. */
async function pageCalm() {
  const kit = window.__check;
  const Z = window.__zemanister;
  const w = kit.w();
  await kit.until(() => kit.since() >= 6, 30000);
  const out = { reduced: Z.ctx.reducedMotion, samples: kit.samples.slice() };
  const got = await kit.visit('projects');
  if (got.error) return { ...out, error: got.error };
  const card = kit.card();
  const body = document.querySelector('.card-body');
  const seen0 = w.seen;
  const during = { line: [], word: [], frames: 0, firstWord: null };
  const hook = () => {
    if (card.dataset.check !== 'reading') return;
    during.frames++;
    const line = getComputedStyle(card, '::after').display;
    const word = getComputedStyle(body, '::after').content;
    if (during.firstWord === null) during.firstWord = word;
    if (!during.line.includes(line)) during.line.push(line);
    if (!during.word.includes(word)) during.word.push(word);
  };
  kit.hooks.add(hook);
  await kit.onto(0);
  const done = await kit.until(() => w.seen > seen0, 30000);
  kit.hooks.delete(hook);
  await kit.game(0.4);
  const line = getComputedStyle(card, '::after');
  out.read = {
    done,
    during,
    check: card.dataset.check ?? null,
    word: getComputedStyle(body, '::after').content,
    line: { display: line.display, transform: line.transform, width: line.width },
  };
  w.reset();
  return out;
}

/** Check 15, the page view alone: the status line, the reading head, a card under the bar, a button, "Start over". */
async function pagePageOnly() {
  const kit = window.__check;
  const scroller = document.querySelector('.page');
  const status = document.querySelector('.pg-check [role="status"]');
  if (!scroller || !status) return { error: `no page view with a checklist (page ${Boolean(scroller)}, list ${Boolean(document.querySelector('.pg-check'))})` };
  const Z = window.__zemanister;
  const cards = [...document.querySelectorAll('#pg-projects ul.pg-projects > li')];
  const buttons = cards.map((card) => card.querySelector('.pg-read'));
  const pressed = (i) => buttons[i]?.getAttribute('aria-pressed') === 'true';
  const bar = document.querySelector('.pg-top').getBoundingClientRect().bottom;
  const seconds = Z.ctx.content.projects.map((project) => {
    const words = `${project.title} ${project.summary}`.trim().split(/\s+/).length;
    return Math.min(20, Math.max(2.5, words / 5));
  });
  const out = { first: status.textContent, on: scroller.classList.contains('is-on'), cards: cards.length, buttons: buttons.filter(Boolean).length, seconds };
  if (!buttons[0] || cards.length < 4) return { ...out, error: 'the page has fewer than four project cards with a button' };

  // The first row, whole in view and clear of the bar. When each card was ticked is noted thirty times a second,
  // and by the very test that ends a wait: the wait is over the frame the button is pressed, which the timer
  // alone has not always seen by then (the first run read "never" beside "1 of 6 seen").
  const times = new Array(cards.length).fill(null);
  const watch = () => {
    for (let i = 0; i < cards.length; i++) if (times[i] === null && pressed(i)) times[i] = performance.now();
  };
  const ticked = (i) => {
    watch();
    return times[i] !== null;
  };
  const timer = setInterval(watch, 30);
  scroller.scrollTop += cards[0].getBoundingClientRect().top - bar - 24;
  const t0 = performance.now();
  await kit.until(() => ticked(0), (seconds[0] + 6) * 1000);
  out.one = { took: times[0] === null ? null : (times[0] - t0) / 1000, need: seconds[0], status: status.textContent, second: times[1] !== null && times[0] !== null && times[1] < times[0] };

  // The second row's cards with their top 40 px under the bar: not whole, however long they stay.
  const row = cards.findIndex((card, i) => i > 0 && card.getBoundingClientRect().top > cards[0].getBoundingClientRect().top + 20);
  if (row > 0) {
    scroller.scrollTop += cards[row].getBoundingClientRect().top - bar + 40;
    await kit.sleep((seconds[row] + 3) * 1000);
    const under = { index: row, top: cards[row].getBoundingClientRect().top - bar, pressed: pressed(row) };
    scroller.scrollTop -= 60;
    const t1 = performance.now();
    await kit.until(() => ticked(row), (seconds[row] + 6) * 1000);
    out.under = { ...under, clearTop: cards[row].getBoundingClientRect().top - bar, took: times[row] === null ? null : (times[row] - t1) / 1000, need: seconds[row] };
  }
  clearInterval(timer);

  // A button: the first card not yet seen.
  const free = buttons.findIndex((button, i) => button && !pressed(i));
  const count = () => Number(/^(\d+) of/.exec(status.textContent ?? '')?.[1] ?? (/^All (\d+)/.exec(status.textContent ?? '')?.[1] ?? NaN));
  if (free >= 0) {
    const before = count();
    buttons[free].click();
    await kit.sleep(150);
    out.button = { index: free, before, after: count(), pressed: pressed(free), label: buttons[free].textContent };
  }
  const reset = document.querySelector('.pg-check-reset');
  reset.click();
  await kit.sleep(150);
  const asked = { label: reset.textContent, status: status.textContent };
  reset.click();
  await kit.sleep(200);
  out.over = { asked, label: reset.textContent, status: status.textContent, pressed: buttons.filter((button, i) => button && pressed(i)).length, stored: localStorage.getItem('zemanister.checklist.v1') };

  // Not in the proposal: the list's links. Each heading comes to rest clear of the bar, with the focus.
  out.links = [];
  for (const link of document.querySelectorAll('.pg-check-groups a')) {
    const head = document.getElementById((link.getAttribute('href') ?? '').slice(1));
    if (!head) continue;
    // Where motion is welcome the page glides there: until the scroll has ended, three seconds at the most.
    const ended = new Promise((resolve) => {
      scroller.addEventListener('scrollend', resolve, { once: true });
      setTimeout(resolve, 3000);
    });
    link.click();
    await ended;
    await kit.frame();
    out.links.push({ name: link.textContent, id: head.id, clear: head.getBoundingClientRect().top - bar, focused: document.activeElement === head });
  }
  return out;
}

/** Check 15, off the link: no list and no button on the page view. */
function pagePagePlain() {
  return { page: document.querySelector('.page.is-on') !== null, list: document.querySelector('.pg-check') !== null, buttons: document.querySelectorAll('.pg-read').length, apply: document.querySelector('#pg-apply') !== null };
}

/** Check 15, in the game: a seventh project, then the page opened from the board's pad. */
async function pagePageGame() {
  const kit = window.__check;
  const Z = window.__zemanister;
  const w = kit.w();
  const b = kit.b();
  if (!b || !b.pad) return { error: 'the board does not stand' };
  await kit.until(() => Z.ctx.worlds.sites('ceres').every((site) => site.state === 'ready' || site.state === 'failed'), 120000);
  w.reset();
  // One more project than the store and the yard were made with, before the page is first made.
  const projects = Z.ctx.content.projects;
  projects.push({ ...projects[0], id: 'one-more', title: 'One more' });
  kit.drive(null);
  await Z.teleport({ x: b.pad.x, z: b.pad.z, heading: 0 });
  await kit.sleep(1500);
  await kit.game(1);
  const out = { focused: Z.ctx.interactions.focused?.id ?? null, total: w.total };
  const live0 = kit.live.length;
  const sounds0 = w.sounds;
  const ends0 = w.ends;
  const prints0 = b.prints;
  const notes0 = kit.notices.length;
  kit.use();
  const up = await kit.until(() => document.querySelector('.page.is-on') !== null, 4000);
  if (!up) return { ...out, error: 'the board\'s pad did not open the page view' };
  await kit.sleep(400);
  const status = document.querySelector('.pg-check [role="status"]');
  const cards = [...document.querySelectorAll('#pg-projects ul.pg-projects > li')];
  const buttons = cards.map((card) => card.querySelector('.pg-read'));
  out.page = { cards: cards.length, buttons: buttons.filter(Boolean).length, last: buttons[cards.length - 1] !== null, status: status?.textContent ?? null };
  let changes = 0;
  const observer = new MutationObserver(() => changes++);
  observer.observe(status, { childList: true, characterData: true, subtree: true });
  for (let i = 0; i < 3; i++) {
    buttons[i].click();
    await kit.sleep(200);
  }
  await kit.sleep(300);
  out.three = { changes, status: status.textContent, live: kit.live.slice(live0).map((line) => line.text), sounds: w.sounds - sounds0, ends: w.ends - ends0, prints: b.prints - prints0, stale: b.stale };
  // Back to the world.
  const back = document.querySelector('.pg-top button');
  const live1 = kit.live.length;
  back.click();
  await kit.until(() => document.querySelector('.page.is-on') === null, 4000);
  await kit.sleep(500);
  await kit.game(1.5);
  out.back = { live: kit.live.slice(live1).map((line) => line.text), prints: b.prints - prints0, count: kit.text('.check-count'), seen: w.seen };
  // The last three ticked on the page: no notice and no chime on the way back.
  kit.use();
  await kit.until(() => document.querySelector('.page.is-on') !== null, 4000);
  await kit.sleep(400);
  for (let i = 3; i < buttons.length; i++) {
    if (!buttons[i]) continue;
    buttons[i].click();
    await kit.sleep(200);
  }
  const pageStatus = status.textContent;
  back.click();
  await kit.until(() => document.querySelector('.page.is-on') === null, 4000);
  await kit.sleep(500);
  await kit.game(1.5);
  out.end = { status: pageStatus, notices: kit.notices.slice(notes0), sounds: w.sounds - sounds0, ends: w.ends - ends0, next: kit.text('.check-next'), complete: w.complete };
  projects.pop();
  w.reset();
  return out;
}

/** Check 17: one arrangement of the HUD. The marker's box against everything it may not meet; the word on the card against its kicker and title. */
async function pageLayout({ state }) {
  const kit = window.__check;
  const Z = window.__zemanister;
  const w = kit.w();
  kit.drive(null);
  if (state === 'spawn') {
    await Z.teleport('commons');
    await kit.sleep(1200);
    // (The banner of that arrival has the slot for three seconds.)
    await kit.until(() => document.querySelector('.toast.is-on') === null, 6000);
    await kit.sleep(800);
  } else if (state === 'banner') {
    const place = kit.group('projects').place;
    await kit.put(place.x, place.z, 0, 1500);
    await Z.teleport('commons');
    await kit.until(() => document.querySelector('.toast.is-on') !== null, 3000);
    await kit.sleep(500);
  } else {
    const got = await kit.visit('projects');
    if (got.error) return got;
    if (state === 'card') {
      await kit.onto(0, 600);
      await kit.until(() => kit.card()?.dataset.check !== undefined, 4000);
      await kit.sleep(400);
    } else {
      await kit.put(got.place.x, got.place.z, 0, 1500);
      await kit.until(() => document.querySelector('.toast.is-on') === null, 6000);
      await kit.game(0.8);
    }
  }
  const mark = kit.box('.check');
  const others = {};
  for (const [name, selector] of [['identity', '.hud-id'], ['telemetry', '.hud-tel'], ['minimap', '.hud-map'], ['card', '.card.is-on'], ['banner', '.toast.is-on']]) others[name] = kit.box(selector);
  const touch = [...document.querySelectorAll('#touch-controls *')].map((el) => kit.box(el)).filter(Boolean);
  const meets = (a, b) => a !== null && b !== null && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const met = Object.entries(others).filter(([, box]) => meets(mark, box)).map(([name]) => name);
  if (touch.some((box) => meets(mark, box))) met.push('touch controls');
  // The word: where the card's own style puts it, against the text of the kicker and of the title.
  let word = null;
  const card = kit.card();
  if (card && card.dataset.check !== undefined && card.dataset.kind === 'card' && card.classList.contains('is-on')) {
    const body = card.querySelector('.card-body');
    const style = getComputedStyle(body, '::after');
    const frame = card.getBoundingClientRect();
    const width = parseFloat(style.width);
    const height = parseFloat(style.height);
    const box = { x1: frame.right - parseFloat(style.right), y0: frame.top + parseFloat(style.top) };
    box.x0 = box.x1 - width;
    box.y1 = box.y0 + height;
    const lines = (el) => {
      if (!el || el.hidden || !el.firstChild) return [];
      const range = document.createRange();
      range.selectNodeContents(el);
      return [...range.getClientRects()].map((r) => ({ x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }));
    };
    const texts = [...lines(card.querySelector('.card-kicker')), ...lines(card.querySelector('.card-title'))];
    word = { content: style.content, box, measured: Number.isFinite(width) && Number.isFinite(height), meets: texts.some((text) => meets(box, text)) };
  }
  return {
    state,
    top: kit.ui().classList.contains('is-top'),
    on: kit.chip()?.classList.contains('is-on') ?? false,
    mark,
    met,
    word,
    text: kit.chip()?.textContent ?? null,
    pointer: kit.pointer(),
    seen: w.seen,
  };
}

/* ------------------------------------------------------- in node: the run */

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};

const baseUrl = arg('url', null);
if (!baseUrl) {
  console.error('checklist.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`checklist.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('checklist.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`checklist.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!BUDGET[tier]) {
  console.error(`checklist.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('checklist.mjs: --size takes WxH');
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
/** One expectation: `ok` null is "not judged". */
const add = (group, name, ok, text) => {
  checks.push({ group, name, ok, text });
  const mark = ok === true ? 'ok  ' : ok === false ? 'FAIL' : '--  ';
  console.log(`  ${mark}  ${name.padEnd(34)}${text}`);
  if (ok === false) exitCode = Math.max(exitCode, 1);
};

/** The count in the marker's words, the row's and the page's. */
const seenOf = (seen, total) => `Seen ${seen} of ${total}`;
const countLine = (seen, total, tail = '') => (seen >= total ? `All ${total} seen${tail}` : `${seen} of ${total} seen${tail}`);
const waitingLine = (waiting) => (waiting === 0 ? '' : waiting === 1 ? 'One part is still a placeholder and is not counted.' : `${NUMBER[waiting] ?? waiting} parts are still placeholders and are not counted.`);
/** Two turns of the arrow are the same, or one step apart (the pointer is worked out four times a second). */
const turnNear = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.min((a - b + 16) % 16, (b - a + 16) % 16) <= 1;

/**
 * The marker's first seconds, from one sample a frame: when the banner was up, when the marker
 * was first laid out, and whether it was ever on, off and on again in the first eight seconds.
 */
function firstSeconds(samples) {
  const early = samples.filter((sample) => sample.t < 3 && sample.on).length;
  const toastOn = samples.find((sample) => sample.toast);
  const toastOff = toastOn ? samples.find((sample) => sample.t > toastOn.t && !sample.toast) : null;
  const shown = samples.find((sample) => sample.shown);
  let rises = 0;
  let falls = 0;
  for (let i = 1; i < samples.length && samples[i].t <= 8; i++) {
    if (samples[i].shown && !samples[i - 1].shown) rises++;
    if (!samples[i].shown && samples[i - 1].shown) falls++;
  }
  // Due: when the banner has gone, or the marker's own 3.5 s of game time are up, whichever is later.
  const settled = samples.find((sample) => sample.g >= SETTLE);
  const due = Math.max(toastOff ? toastOff.t : 0, settled ? settled.t : Infinity);
  return { early, toastOn: toastOn ? toastOn.t : null, toastOff: toastOff ? toastOff.t : null, shown: shown ? shown.t : null, shownGame: shown ? shown.g : null, due, rises, falls, frames: samples.length };
}

console.log('[checklist] Headless Chrome has no real GPU: what is judged is what is counted, said, written and where things lie, not GPU time.');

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

/**
 * A page of its own, with storage of its own; or, with `opts.page`, the same page (and its
 * browser's storage) loaded afresh at another address. `params`: null takes a parameter away.
 */
async function open(params = {}, opts = {}) {
  let context = opts.page ? opts.page.context() : null;
  if (!context) {
    context = await browser.newContext(
      opts.touch ? { viewport: { width: opts.width, height: opts.height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: opts.width ?? viewWidth, height: opts.height ?? viewHeight }, deviceScaleFactor: 1 },
    );
    await context.addInitScript(installKit);
  }
  const page = opts.page ?? (await context.newPage());
  if (!opts.page) {
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') messages.push(`[console.${message.type()}] ${message.text()}`);
    });
    page.on('pageerror', (error) => messages.push(`[pageerror] ${error.stack || error.message}`));
  }
  const url = new URL(baseUrl);
  if (opts.autostart === false) url.searchParams.delete('autostart');
  else url.searchParams.set('autostart', '1');
  url.searchParams.set('mute', '1');
  url.searchParams.set('q', tier);
  url.searchParams.set('rocket', '3');
  url.searchParams.set('meteors', '0');
  url.searchParams.set('mark', '0');
  for (const [key, value] of Object.entries(params)) {
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  return { context, page, url: url.href };
}

/** The rover on Ceres, started; on the link, with the watcher there, or the script has failed: nothing can be checked. */
async function settle(page, link = true) {
  const got = await within(page.evaluate(pageSettle, { link, ms: timeout }), timeout + 20000, 'arriving on Ceres');
  if (got.error) throw new Error(got.error);
  return got;
}

const LINK = { for: 'college' };
const shot = async (page, name) => {
  if (!out) return;
  const file = join(out, name);
  await page.screenshot({ path: file });
  console.log(`  --    picture                           ${file}`);
};

try {
  /* ------------------------------------------------------------------ plain */
  if (only.includes('plain')) {
    console.log('\nplain (check 1): an ordinary visitor on Ceres');
    const { context, page } = await open({ zone: 'commons' });
    await settle(page, false);
    const got = await within(page.evaluate(pagePlain), 120000, 'the ordinary visit');
    const steps = await page.evaluate(pageSteps);
    record.plain = { ...got, steps };
    add('plain', 'nothing is built', !got.watcher && !got.board && !got.item, `watcher ${got.watcher}, board ${got.board}, its pad among the interactables ${got.item}`);
    add('plain', 'nothing is on the page', !got.chip && got.signs === 0 && !got.row, `a marker ${got.chip}, ${got.signs} elements with data-check, a row in the pause menu ${got.row}`);
    add('plain', 'nothing is stored', got.stored === null, got.stored === null ? `${KEY} is not there` : `${KEY} holds ${got.stored}`);
    add('plain', 'the pack counted its steps', steps === null ? null : steps === STEPS.plain, steps === null ? 'the pack\'s source is not served here (not a dev server): not judged' : `${steps} (expected ${STEPS.plain})`);
    add('plain', 'nothing failed to build', got.failures.length === 0, got.failures.length === 0 ? 'no failures' : got.failures.join(' | '));
    console.log(`  --    draw calls at the spawn           ${got.calls.most} at the most, four ways (north ${got.calls.north}, east ${got.calls.east}, south ${got.calls.south}, west ${got.calls.west}); held against the link in "budget"`);
    await context.close();
  }

  /* ------------------------------------------------------------------ first */
  if (only.includes('first')) {
    console.log('\nfirst (check 2): the link, and the marker\'s first seconds');
    const { context, page } = await open(LINK);
    await settle(page);
    const got = await within(page.evaluate(pageFirst), 240000, 'the first seconds');
    const steps = await page.evaluate(pageSteps);
    record.first = { ...got, samples: undefined, steps };
    const first = firstSeconds(got.samples);
    record.firstSeconds = first;
    add('first', 'a college visit on Ceres', got.college === true && got.world === 'ceres', `college ${got.college}, world ${got.world}`);
    add('first', 'the pack counted its steps', steps === null ? null : steps === STEPS.link, steps === null ? 'the pack\'s source is not served here (not a dev server): not judged' : `${steps} (expected ${STEPS.link})`);
    add('first', 'not on in the first 3 s', first.early === 0, `${first.early} of ${first.frames} frames had .check.is-on before 3 s`);
    add(
      'first',
      'the banner has its turn',
      first.toastOn !== null && first.toastOff !== null && first.toastOn > 1 && first.toastOn < 3 && first.toastOff - first.toastOn > 2.4 && first.toastOff - first.toastOn < 4,
      first.toastOn === null ? 'no banner came' : `up from ${num(first.toastOn, 1)} s to ${first.toastOff === null ? 'past the samples' : `${num(first.toastOff, 1)} s`} (about 1.6 to 4.6)`,
    );
    add(
      'first',
      'the marker after the banner',
      first.shown !== null && (first.toastOff === null || first.shown >= first.toastOff) && first.shown - first.due <= 0.5,
      first.shown === null ? 'the marker was never laid out in the first 12 s' : `first laid out ${num(first.shown, 2)} s after the start (${num(first.shownGame, 2)} s of game time); the banner went at ${num(first.toastOff, 2)} s, due by ${num(first.due + 0.5, 2)} s`,
    );
    add('first', 'never on, off and on again', first.rises <= 1 && first.falls === 0, `${first.rises} time(s) laid out and ${first.falls} time(s) taken away in the first 8 s`);
    const total = got.expected.total;
    const spoken = got.live.filter((line) => line.text.startsWith("Reader's checklist:"));
    const want = `Reader's checklist: ${countLine(0, total)}.${got.expected.waiting ? ` ${waitingLine(got.expected.waiting)}` : ''}`;
    add('first', 'its one spoken line', spoken.length === 1 && spoken[0].text === want && spoken[0].t >= 3, spoken.length === 0 ? `not spoken (wanted "${want}")` : `${spoken.length} time(s), ${num(spoken[0].t, 1)} s after the start: "${spoken[0].text}"`);
    add('first', 'the count', got.count === seenOf(0, total) && got.total === total && got.waiting === got.expected.waiting, `"${got.count}"; total ${got.total}, waiting ${got.waiting} (the content: ${total} counted, ${got.expected.waiting} parts placeholders)`);
    if (got.store) add('first', 'state().checklist', got.store.total === total && got.store.seen === 0, `seen ${got.store.seen} of ${got.store.total}, waiting ${got.store.waiting}, drafts ${got.store.drafts}`);
    else add('first', 'state().checklist', null, 'not in state(): the wiring of core/game.ts is not in');
    const padded = got.items.filter((item) => item.pad && item.at);
    add('first', 'every item has a pad', got.ready && got.missing.length === 0 && got.items.length === total && padded.length === total, `${padded.length} of ${got.items.length} items stood (${total} counted); missing: ${got.missing.join(', ') || 'none'}; every place built: ${got.ready}`);
    add('first', 'the maps were asked once', got.marks === '1', `data-marks ${got.marks}`);
    if (!got.board) add('first', 'the board', false, 'no ceres:checklist-board');
    else {
      add('first', 'the board stands west of the lane', got.board.at !== null && (got.board.spot === 'southWest' || got.board.spot === 'west') && got.board.at.x < got.lane && got.listed, got.board.at === null ? 'it was left out' : `at "${got.board.spot}", ${num(got.lane - got.board.at.x, 1)} m west of the lane's middle; its pad ${got.listed ? 'is' : 'is NOT'} among the interactables`);
      add('first', 'the board\'s words', got.board.title === seenOf(0, total) && got.board.tags.length === got.expected.groups.length, `"${got.board.title}"; tags: ${got.board.tags.join(' | ')}`);
      add('first', 'its last line names the workshop', got.board.body.endsWith('Also here: the Workshop, east of the pad: how this site is built.'), `"…${got.board.body.slice(-70)}"`);
    }
    add('first', 'nothing failed to build', got.failures.length === 0, got.failures.length === 0 ? 'no failures' : got.failures.join(' | '));
    await context.close();

    // Once more as a reader gets it: the welcome, Start pressed, the opening sweep.
    const again = await open(LINK, { autostart: false });
    await again.page.click('#college-start', { timeout: 30000 });
    await settle(again.page);
    const sweep = await within(again.page.evaluate(pageSweep), 60000, 'the sweep');
    record.sweep = sweep;
    if (sweep.error) add('first', 'the arrow after the sweep', false, sweep.error);
    else add('first', 'the arrow after the sweep', sweep.turns.length === 1 && sweep.at >= SETTLE - 0.1, `the marker came ${num(sweep.at, 1)} s after Start; over its first 2 s the arrow stood at ${sweep.turns.join(', ')} (reduced motion ${sweep.reduced})`);
    await again.context.close();
  }

  /* ------------------------------------------------------------------- read */
  if (only.includes('read')) {
    console.log('\nread (checks 3 to 7): past, dark, read, read anew, left, paused');
    const { context, page } = await open(LINK);
    await settle(page);
    const yard = await within(page.evaluate(pageYard), 150000, 'the yard');
    if (yard.error) add('read', 'the yard', false, yard.error);
    else if (yard.stands.length < 4) add('read', 'the yard', null, `${yard.stands.length} stands: these checks need four`);
    else {
      // Check 3.
      const flat = await within(page.evaluate(pagePast, { first: true }), 90000, 'the pass flat out');
      record.past = { flat };
      add('read', 'switched on and left at once', flat.off.on === true && flat.off.seen === 0 && flat.off.reading === null, `stand 0 on ${flat.off.on}; seen ${flat.off.seen}, reading ${JSON.stringify(flat.off.reading)}`);
      add('read', 'flat out: read, never seen', flat.through && flat.read && flat.end === null && flat.clock < flat.need && flat.seen === 0 && flat.checks.includes('reading') && !flat.checks.includes('seen'), `the card was up ${num(flat.clock)} s of ${num(flat.need)} s; data-check ${flat.checks.join(', ') || 'never'}; seen ${flat.seen}; reading at the end ${JSON.stringify(flat.end)}`);
      const need = flat.need;
      const fast = await within(page.evaluate(pagePast, { rate: need / LEAST, low: PAST.fast[0], high: PAST.fast[1] }), 90000, 'the pass at 2.4 m/s');
      record.past.fast = fast;
      add('read', 'at 2.4 m/s or more: not seen', fast.through && fast.seen === 0 && fast.focus <= PAST.focus + 0.1 && fast.slowest !== null && fast.slowest >= PAST.fast[0] - 0.3, `the pad had the focus ${num(fast.focus)} s (limit ${PAST.focus}) at ${num(fast.slowest, 1)} to ${num(fast.fastest, 1)} m/s; the card needed ${num(fast.need)} s; seen ${fast.seen}`);
      const slow = await within(page.evaluate(pagePast, { rate: need / LEAST, low: PAST.slow[0], high: PAST.slow[1] }), 120000, 'the pass at 1.4 m/s');
      record.past.slow = slow;
      add('read', 'at 1.6 m/s or less: seen at 2.5 s', slow.through && slow.seen === 1 && slow.after !== null && Math.abs(slow.after - LEAST) <= 0.25 && slow.seenSpeed > 0.5, `the pad had the focus ${num(slow.focus)} s at ${num(slow.slowest, 1)} to ${num(slow.fastest, 1)} m/s; seen ${slow.after === null ? 'never' : `${num(slow.after)} s after the focus came`}, the rover rolling at ${num(slow.seenSpeed, 1)} m/s`);
      const over = await page.evaluate(pagePastOver);
      add('read', 'started over, the stand still lit', over.seen === 0 && over.on === true && over.stored === null, `seen ${over.seen}, stand 0 on ${over.on}, ${KEY} ${over.stored === null ? 'gone' : 'still there'}`);

      // Check 4.
      const dark = await within(page.evaluate(pageDark, { index: 1 }), 120000, 'the dark stand');
      record.dark = dark;
      add('read', 'a dark stand is not read', dark.on === false && dark.focused === dark.want && dark.reading === null && dark.seen === 0 && dark.check === null, `stand 1 on ${dark.on}; in focus "${dark.focused}"; reading ${JSON.stringify(dark.reading)}; seen ${dark.seen}; data-check ${dark.check}`);

      // Check 5.
      const one = await within(page.evaluate(pageRead, { index: 1, mode: 'plain' }), 120000, 'the read');
      record.read = one;
      if (one.error) add('read', 'switched on and read', false, one.error);
      else {
        const steps = one.values.filter((value) => value !== '').map(Number);
        const stepped = steps.every((value, i) => Number.isInteger(value * LINE) && (i === 0 || value >= steps[i - 1]));
        add('read', 'the word from the first frame', one.begun && one.first === 'reading' && one.kind === 'card', `data-check "${one.first}" on the frame the reading began; #ui[data-card] "${one.kind}"`);
        add('read', 'the line in 32 steps', stepped && one.writes <= LINE + 1 && steps.length > 4, `${one.writes} writes of --check-read (at most ${LINE + 1}): ${steps.slice(0, 4).join(', ')} … ${steps[steps.length - 1]}`);
        add('read', 'nothing on the root', one.root === false, one.root ? '#ui carried data-check or --check-read' : '#ui carried neither');
        add('read', 'seen at its reading time', one.done && one.took !== null && Math.abs(one.took - one.seconds) <= 0.3, `"${one.title}": ${one.took === null ? 'never' : `${num(one.took)} s`} (its ${num(one.seconds, 1)} s ± 0.3)`);
        add('read', 'the card and the count say so', one.check === 'seen' && one.count === seenOf(1, one.total), `data-check "${one.check}"; "${one.count}"`);
        add('read', 'the mark', one.stored.length === 1 && one.stored[0].startsWith(one.want), `${one.stored.length} mark(s): ${one.stored.join(', ')} (wanted ${one.want}…)`);
        const line = `${one.title}: seen. 1 of ${one.total}.`;
        add('read', 'spoken once, one pluck', one.live.filter((text) => text === line).length === 1 && one.sounds === 1, `"${line}" ${one.live.filter((text) => text === line).length} time(s); ${one.sounds} tone(s) asked`);
        add('read', 'the maps not asked again', one.marks === '1', `data-marks ${one.marks}`);

        // Not in the proposal: started over where the rover stands, on the pad of the card just read.
        const anew = await within(page.evaluate(pageAnew, { index: 1 }), 120000, 'the card read anew');
        record.anew = anew;
        if (anew.error) add('read', 'started over on its pad: read anew', null, anew.error);
        else {
          const said = anew.live.filter((text) => text.startsWith(`${anew.title}: seen.`)).length;
          add('read', 'started over on its pad: read anew', anew.seen === 0 && anew.sounds === 0 && said === 0 && anew.clock !== null && anew.clock <= anew.seconds / 2 + 0.3 && anew.check === 'reading', `half its ${num(anew.seconds, 1)} s after the reset: seen ${anew.seen}, ${anew.sounds} tone(s) asked, spoken ${said} time(s); the clock at ${anew.clock === null ? 'no card' : `${num(anew.clock)} s`}; data-check "${anew.check}"`);
        }
      }

      // Check 6.
      const left = await within(page.evaluate(pageRead, { index: 2, mode: 'leave' }), 120000, 'the read that was left');
      record.left = left;
      if (left.error) add('read', 'leaving starts again', false, left.error);
      else add('read', 'leaving starts again', left.done && left.held.away === null && left.backClock !== null && left.backClock < 0.3 && left.sinceBack !== null && Math.abs(left.sinceBack - left.seconds) <= 0.4, `away: reading ${JSON.stringify(left.held.away)}; back, the clock stood at ${num(left.backClock)} s; seen ${num(left.sinceBack)} s after the return (its ${num(left.seconds, 1)} s)`);

      // Check 7.
      const paused = await within(page.evaluate(pageRead, { index: 3, mode: 'pause' }), 120000, 'the read that was paused');
      record.paused = paused;
      if (paused.error) add('read', 'a pause does not count', false, paused.error);
      else add('read', 'a pause does not count', paused.held.open === 'pause' && paused.held.clock0 !== null && paused.held.clock0 === paused.held.clock1 && paused.done, `the menu up 10 s: the clock ${num(paused.held.clock0)} s before, ${num(paused.held.clock1)} s after; then it completed: ${paused.done}`);
    }
    await context.close();
  }

  /* ---------------------------------------------------------------- pointer */
  if (only.includes('pointer')) {
    console.log('\npointer (check 8)');
    const { context, page } = await open(LINK);
    await settle(page);
    const got = await within(page.evaluate(pagePointer), 240000, 'the pointer');
    record.pointer = got;
    const near = got.spawn.nearest;
    const near5 = Math.max(5, Math.round(near.d / 5) * 5);
    const p = got.spawn.pointer;
    if (near.d <= near.radius) add('pointer', 'at the spawn', null, `the spawn lies on the ground of "${near.id}" (the content has grown): the pointer away from every group is not judged here`);
    else {
      add('pointer', 'at the spawn', p !== null && p.group === near.id && p.here === false && p.pad === null && p.metres === near5, `${JSON.stringify(p)}; own: "${near.id}", ${num(near.d, 1)} m off; the yard's middle is ${num(got.spawn.straight, 1)} m off (the proposal: 95 m)`);
      add('pointer', 'the marker says it', got.spawn.next === near.title && got.spawn.far === `${near5} m` && got.spawn.arrow && !got.spawn.left, `"${got.spawn.next}" · "${got.spawn.far}", arrow shown ${got.spawn.arrow}, "n left" shown ${got.spawn.left}`);
    }
    add('pointer', 'the view turned half round', got.one !== null && got.other !== null && (got.one.turn - got.other.turn + 16) % 16 === 8 && got.one.metres === got.other.metres && got.one.group === got.other.group && got.one.here === got.other.here, `turn ${got.one?.turn} looking one way, ${got.other?.turn} the other; metres ${got.one?.metres} and ${got.other?.metres}`);
    if (got.error) add('pointer', 'on the yard\'s ground', false, got.error);
    else {
      got.ground.forEach((at, i) => {
        const q = at.pointer;
        const ok = q !== null && at.own !== null && q.here === true && q.pad === at.own.pad && q.metres === at.own.metres && turnNear(q.turn, at.own.turn) && at.left === `${got.total} left` && at.far === `${at.own.metres} m` && at.arrow;
        add('pointer', `on the yard's ground, place ${i + 1}`, ok, `${JSON.stringify(q)}; own: ${at.own ? `${at.own.pad} at ${at.own.metres} m, turn ${at.own.turn}` : 'none'}; "${at.left}" · "${at.far}", arrow ${at.arrow}`);
      });
      const s = got.seen;
      add('pointer', 'with that card seen', s.marked && s.pointer !== null && s.own !== null && s.pointer.pad !== s.before.pad && s.pointer.pad === s.own.pad && s.left === `${got.total - 1} left`, `${s.key} marked ${s.marked}: the pad was ${s.before?.pad}, is ${s.pointer?.pad} (own: ${s.own?.pad}); "${s.left}"`);
      const k = got.parked;
      if (!k) add('pointer', 'on the pad pointed at', false, 'no pad was pointed at');
      else add('pointer', 'on the pad pointed at', k.focused === k.pad && k.pointer !== null && k.pointer.metres === 0 && !k.far && !k.arrow && k.leftShown && k.left === `${got.total - 1} left`, `in focus "${k.focused}"; metres ${k.pointer?.metres}; distance shown ${k.far}, arrow shown ${k.arrow}; "${k.left}"`);
    }
    await context.close();
  }

  /* ------------------------------------------------------------------ whole */
  if (only.includes('whole')) {
    console.log('\nwhole (checks 9 and 13): every card read');
    const { context, page } = await open(LINK);
    await settle(page);
    const got = await within(page.evaluate(pageAll), 300000, 'reading everything');
    record.whole = got;
    if (got.error) add('whole', 'every card read', false, got.error);
    else {
      const end = got.end;
      const notice = `Checklist complete · ${end.total} seen`;
      add('whole', 'every card read', end.unread.length === 0 && end.complete, end.unread.length === 0 ? `${end.total} of ${end.total}; "${end.count}"` : `not seen: ${end.unread.join(', ')}`);
      add('whole', 'the end, told once', end.notices.filter((text) => text === notice).length === 1 && end.ends === 1, `"${notice}" ${end.notices.filter((text) => text === notice).length} time(s); ends ${end.ends}; ${end.sounds} tones asked (${end.total} plucks and three chimes)`);
      add('whole', 'said to a screen reader', end.said.some((text) => text.startsWith('You have seen every item on the checklist.') && text.includes('The ship on the pad')), end.said.filter((text) => text.startsWith('You have seen')).join(' | ') || 'not said');
      add('whole', 'the marker', end.pointer === null && end.next === 'All seen' && end.count === seenOf(end.total, end.total), `pointer ${JSON.stringify(end.pointer)}; "${end.count}" · "${end.next}"`);
      add('whole', 'the maps asked when the yard was done', end.marksBefore === '1' && end.marks === '2', `data-marks ${end.marksBefore} before, ${end.marks} after the last card`);
      const plain = record.plain?.ring ?? null;
      add('whole', 'a ring on the minimap', got.strong !== null && got.strong.share >= 0.6 && (plain === null || plain.share <= 0.3), got.strong === null ? 'the minimap could not be read at the yard\'s place' : `${num(got.strong.share * 100, 0)}% of a circle ${num(got.strong.radius, 1)} px round the yard's place, ${num(got.strong.off, 0)} px from the rover, stands in the yard's light (${num(got.strong.light)} of it on the whole)${plain === null ? ' (no ordinary page to hold it against: run "plain" too)' : `; ${num(plain.share * 100, 0)}% (${num(plain.light)}) on an ordinary visit`}`);
      // Faint, not gone: under 0.6 of the strong ring's light both ways, and a tenth of the light or more still on the circle (a 1 px line at 0.4 leaves 0.2 at the least), which an ordinary visit's bare ground does not have.
      add(
        'whole',
        'faint once it is done',
        got.faint !== null && got.strong !== null && got.faint.share < got.strong.share * 0.6 && got.faint.light < got.strong.light * 0.6 && got.faint.light >= 0.1 && (plain === null || got.faint.light > plain.light + 0.05),
        got.faint === null ? 'the minimap could not be read at the yard\'s place' : `after the last card ${num(got.faint.share * 100, 0)}% of the circle stands in the yard's light and ${num(got.faint.light)} of it lies on the whole (${num(got.strong?.light)} before${plain === null ? '' : `, ${num(plain.light)} on an ordinary visit`})`,
      );
      if (!got.board) add('whole', 'the board', false, 'no ceres:checklist-board');
      else add('whole', 'the board', got.board.title === `All ${end.total} seen` && got.board.body.includes('the ship on the pad') && !/rocket/i.test(got.board.body) && got.board.stale === false, `"${got.board.title}": "${got.board.body}"`);
      add('whole', 'no second notice', got.again.filter((text) => text === notice).length === 1 && got.endsAgain === 1, `after leaving and returning: ${got.again.filter((text) => text === notice).length} notice(s), ends ${got.endsAgain}`);
      // The map dialog: the name under the ring is on a canvas. A picture, for a person.
      if (out) {
        await page.evaluate(() => window.__zemanister.ctx.events.emit('action:pause'));
        await page.waitForTimeout(400);
        await page.evaluate(() => {
          const open = [...document.querySelectorAll('.modal-pause button')].find((button) => button.textContent?.includes('Open map'));
          open?.click();
        });
        await page.waitForTimeout(900);
        await shot(page, 'checklist-map.png');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(400);
      }
    }

    console.log('\nwhole (check 10): the same browser with ?checklist=drafts');
    await open({ ...LINK, checklist: 'drafts' }, { page });
    await settle(page);
    const drafts = await within(page.evaluate(pageDrafts), 300000, 'the drafts');
    record.drafts = drafts;
    add('whole', 'the placeholders counted', drafts.total === drafts.expected.drafts && drafts.waiting === 0, `total ${drafts.total} (the content: ${drafts.expected.drafts}; the proposal: 15), waiting ${drafts.waiting}`);
    const sp = drafts.spawn;
    add(
      'whole',
      'the chapter, from the spawn',
      sp.stood && sp.pointer !== null && sp.own !== null && sp.pointer.group === 'chapter' && sp.pointer.here === true && sp.pointer.pad === sp.own.pad && sp.pointer.metres === sp.own.metres && turnNear(sp.pointer.turn, sp.own.turn) && sp.arrow && sp.far === `${sp.own.metres} m`,
      `${JSON.stringify(sp.pointer)} (the proposal: ceres:chapter:0, 9 m, turn 3); own: ${sp.own ? `${sp.own.pad} at ${sp.own.metres} m, turn ${sp.own.turn}` : 'none'}; "${sp.left}" · "${sp.far}", arrow ${sp.arrow}`,
    );
    const se = drafts.second;
    add('whole', 'with its first card seen', se.first && se.pointer !== null && se.own !== null && se.pointer.pad === se.own.pad && se.pointer.pad !== sp.pointer?.pad && se.pointer.metres === se.own.metres, `${JSON.stringify(se.pointer)} (the proposal: ceres:chapter:1, 15 m)`);
    if (drafts.error) add('whole', 'a read exhibit', false, drafts.error);
    else {
      const en = drafts.entry;
      add('whole', 'a read exhibit\'s card', en.took !== null && Math.abs(en.took - en.seconds) <= 0.3 && en.check === 'seen', `${en.pad}: seen ${en.took === null ? 'never' : `at ${num(en.took)} s`} (its ${num(en.seconds, 1)} s); data-check "${en.check}"`);
      add('whole', 'a seen card beside an unseen one', en.focused === en.pad && en.pointer !== null && en.own !== null && en.pointer.here && en.pointer.pad === en.own.pad && en.pointer.pad !== en.pad && en.pointer.metres >= 1 && en.arrow, `parked on ${en.pad}: the pointer is at ${en.pointer?.pad}, ${en.pointer?.metres} m, arrow shown ${en.arrow}`);
      if (drafts.bare) add('whole', 'a card with no kicker', drafts.bare.hidden && /seen|reading/.test(drafts.bare.content) && drafts.bare.display !== 'none' && drafts.bare.room >= 60, `kicker hidden ${drafts.bare.hidden}; the word's content ${drafts.bare.content}; ${num(drafts.bare.room, 0)} px kept clear beside the title`);
      else add('whole', 'a card with no kicker', null, 'no card was in focus to try it on');
      if (drafts.title) add('whole', 'a title board is no item', drafts.title.focused === 'ceres:achievements:0' && drafts.title.reading === null && drafts.title.check === null, `in focus "${drafts.title.focused}"; reading ${JSON.stringify(drafts.title.reading)}; data-check ${drafts.title.check}`);
      else add('whole', 'a title board is no item', null, 'ceres:achievements:0 is not registered');
    }

    console.log('\nwhole (check 11): the plain link again, in the same browser');
    await open({ ...LINK, checklist: null }, { page });
    await settle(page);
    const kept = await within(page.evaluate(pageKept, { settle: SETTLE }), 120000, 'what was kept');
    record.kept = kept;
    add('whole', 'kept, the drafts not counted', kept.seen === kept.total && kept.total > 0, `seen ${kept.seen} of ${kept.total}`);
    add('whole', 'the maps asked once after the reload', kept.marks === '1', `data-marks ${kept.marks}`);
    if (kept.error) add('whole', 'the row in the pause menu', false, kept.error);
    else {
      add('whole', 'the row in the pause menu', kept.open === 'pause' && kept.label === "Reader's checklist" && kept.status === countLine(kept.total, kept.total), `"${kept.label}": "${kept.status}"`);
      add('whole', 'the first press asks', kept.asked.label === 'Sure? Start over' && kept.asked.seen === kept.total && kept.asked.status === kept.status, `the button reads "${kept.asked.label}"; seen ${kept.asked.seen}`);
      add('whole', 'the second starts over', kept.over.seen === 0 && kept.over.status === countLine(0, kept.total) && kept.over.stored === null && kept.over.label === 'Start over', `"${kept.over.status}"; ${KEY} ${kept.over.stored === null ? 'gone' : 'still there'}; under it: "${kept.over.left}"`);
      add('whole', 'said by the row alone', kept.quiet.live.length === 0 && kept.quiet.sounds === 0 && kept.quiet.printsBehind === kept.prints, `the HUD's live region got ${kept.quiet.live.length} line(s), ${kept.quiet.sounds} tone(s) asked, the board printed ${kept.quiet.printsBehind - kept.prints} time(s) behind the menu`);
      add('whole', 'the board prints once, after', kept.after.prints === kept.prints + 1 && kept.after.count === seenOf(0, kept.total), `prints ${kept.prints} before, ${kept.after.prints} after the menu closed; "${kept.after.count}"`);
      add('whole', 'the maps asked again', kept.after.marks === '2', `data-marks ${kept.after.marks}`);
    }
    // A mark with a wrong hash: not counted, and gone at the next write.
    const stray = 'projects:nothing-of-ours:00000000';
    await page.evaluate(({ key, mark }) => localStorage.setItem(key, JSON.stringify({ seen: [mark] })), { key: KEY, mark: stray });
    await open({ ...LINK, checklist: null }, { page });
    await settle(page);
    const strayed = await page.evaluate(pageStray, { stray });
    record.stray = strayed;
    add('whole', 'a mark with a wrong hash', strayed.before.seen === 0 && strayed.marked && strayed.stored.length === 1 && !strayed.kept, `read back: seen ${strayed.before.seen}; after ${strayed.key} was marked the entry holds ${strayed.stored.length} mark(s), the stray one ${strayed.kept ? 'still among them' : 'gone'}`);
    await context.close();
  }

  /* ------------------------------------------------------------------- away */
  if (only.includes('away')) {
    console.log('\naway (check 12): leaving the ground, and the world');
    const { context, page } = await open(LINK);
    await settle(page);
    const got = await within(page.evaluate(pageAway), 400000, 'leaving');
    record.away = got;
    add('away', 'the marker is up on the ground', got.before.on && got.before.free && got.before.feeding, `on ${got.before.on}, free ${got.before.free}, feeding ${got.before.feeding}`);
    const a = got.aboard;
    add('away', 'aboard: not free, not fed', a.busy ? !a.free && !a.feeding && a.fed === 0 : null, a.busy ? `${a.how} (aboard "${a.aboard}"): free ${a.free}, feeding ${a.feeding}, ${a.fed} feed(s) in two frames` : `${a.how}: the flight is not busy, not judged`);
    add('away', 'aboard: the marker gone, nothing read', a.busy ? !a.on && !a.read && a.signs === 0 : null, a.busy ? `.is-on ${a.on} a second later; a card read aboard ${a.read}; ${a.signs} elements with data-check` : 'not judged');
    add('away', 'off again: it is back', got.off.back && got.off.free, `back within 4 s ${got.off.back}; busy ${got.off.busy}, free ${got.off.free}`);
    add('away', 'on the Moon: gone', got.moon.world === 'moon' && !got.moon.on && got.moon.fed === 0 && got.moon.signs === 0, `world ${got.moon.world}; .is-on ${got.moon.on}; ${got.moon.fed} feeds in a second; ${got.moon.signs} elements with data-check`);
    add('away', 'back on Ceres: it is back', got.home.back && got.home.world === 'ceres', `world ${got.home.world}; back within 5 s ${got.home.back}`);
    const u = got.unload;
    add('away', 'Ceres unloaded', u.ok ? u.left.length === 0 && !u.listed && !u.watcher : null, u.ok ? `left behind: ${u.left.join(', ') || 'nothing'}; its pad listed ${u.listed}; the watcher installed ${u.watcher}` : `unload('ceres') was refused (a ship stands on "${u.at}"): not judged`);
    await context.close();
  }

  /* ------------------------------------------------------------------- calm */
  if (only.includes('calm')) {
    console.log('\ncalm (check 14): reduced motion');
    const { context, page } = await open({ ...LINK, motion: 'reduced' });
    await settle(page);
    const got = await within(page.evaluate(pageCalm), 240000, 'the calm read');
    record.calm = { ...got, samples: undefined };
    const first = firstSeconds(got.samples);
    record.calmSeconds = first;
    add('calm', 'reduced motion is on', got.reduced === true, `ctx.reducedMotion ${got.reduced}`);
    add('calm', 'the marker after the banner', first.shown !== null && first.early === 0 && (first.toastOff === null || first.shown >= first.toastOff) && first.shown - first.due <= 0.5, first.shown === null ? 'the marker was never laid out' : `the banner up from ${num(first.toastOn, 1)} s to ${num(first.toastOff, 1)} s (about 0.5 to 3.5); the marker first laid out at ${num(first.shown, 2)} s`);
    if (got.error) add('calm', 'the read', false, got.error);
    else {
      const r = got.read;
      add('calm', 'no line while reading', r.during.frames > 0 && r.during.line.length === 1 && r.during.line[0] === 'none', `over ${r.during.frames} frames the line's display was ${r.during.line.join(', ') || 'never read'}`);
      add('calm', 'the word from the first frame', r.during.firstWord !== null && /reading/.test(r.during.firstWord) && r.during.word.every((word) => /reading/.test(word)), `content ${r.during.word.join(', ') || 'never read'}`);
      add('calm', 'seen: the word, the line whole', r.done && r.check === 'seen' && /seen/.test(r.word) && r.line.display !== 'none' && (r.line.transform === 'none' || r.line.transform === 'matrix(1, 0, 0, 1, 0, 0)'), `data-check "${r.check}"; content ${r.word}; the line: display ${r.line.display}, transform ${r.line.transform}`);
    }
    await context.close();
  }

  /* ------------------------------------------------------------------- page */
  if (only.includes('page')) {
    console.log('\npage (check 15): the page view alone');
    {
      const { context, page } = await open({ ...LINK, view: 'page' });
      const got = await within(page.evaluate(pagePageOnly), 240000, 'the page view');
      record.page = got;
      if (got.error) add('page', 'the list', false, got.error);
      else {
        const total = /of (\d+) seen/.exec(got.first ?? '')?.[1] ?? null;
        add('page', 'the list, and its status line', got.on && total !== null && got.first === `0 of ${total} seen in this browser`, `"${got.first}" in a role="status"; ${got.buttons} of ${got.cards} project cards carry a button`);
        add('page', 'a card in view is ticked', got.one.took !== null && Math.abs(got.one.took - got.one.need) <= 0.6 && /^1 of /.test(got.one.status ?? ''), `the first card after ${got.one.took === null ? 'never' : `${num(got.one.took)} s`} (its ${num(got.one.need, 1)} s ± 0.5); "${got.one.status}"`);
        add('page', 'one card at a time', got.one.second === false, got.one.second ? 'the second card was ticked before the first' : 'the second card not before the first');
        if (got.under) {
          add('page', 'not under the bar', got.under.pressed === false && got.under.top < 0, `card ${got.under.index + 1} with its top ${num(-got.under.top, 0)} px under the bar for ${num(got.under.need + 3, 1)} s: ticked ${got.under.pressed}`);
          add('page', 'ticked once clear of it', got.under.took !== null && got.under.clearTop >= 0 && Math.abs(got.under.took - got.under.need) <= 0.6, `scrolled ${num(got.under.clearTop, 0)} px clear: ${got.under.took === null ? 'never ticked' : `ticked after ${num(got.under.took)} s`} (its ${num(got.under.need, 1)} s)`);
        } else add('page', 'not under the bar', null, 'the project cards stand in one row at this size: not judged');
        if (got.button) add('page', 'a button', got.button.pressed && got.button.after === got.button.before + 1 && got.button.label === 'Seen', `card ${got.button.index + 1}: the count went from ${got.button.before} to ${got.button.after}; the button reads "${got.button.label}"`);
        else add('page', 'a button', null, 'every card was ticked already');
        add('page', 'start over, twice', got.over.asked.label === 'Sure? Start over' && got.over.pressed === 0 && /^0 of /.test(got.over.status ?? '') && got.over.stored === null, `first press: "${got.over.asked.label}", "${got.over.asked.status}"; second: "${got.over.status}", ${got.over.pressed} buttons pressed, ${KEY} ${got.over.stored === null ? 'gone' : 'still there'}`);
        if (got.links.length === 0) add('page', "the list's links", null, 'the list holds no link: not judged');
        else add('page', "the list's links: clear of the bar, with the focus", got.links.every((link) => link.clear >= 0 && link.focused), got.links.map((link) => `"${link.name}" ${num(link.clear, 0)} px under the bar, the focus ${link.focused ? 'on it' : 'not on it'}`).join('; '));
      }
      await context.close();
    }
    {
      const { context, page } = await open({ view: 'page' });
      const got = await page.evaluate(pagePagePlain);
      record.pagePlain = got;
      add('page', 'off the link: nothing', got.page && !got.list && got.buttons === 0 && !got.apply, `the page is up ${got.page}; a list ${got.list}; ${got.buttons} buttons; the Application block ${got.apply}`);
      await context.close();
    }
    console.log('\npage (check 15): in the game, from the board\'s pad');
    {
      const { context, page } = await open(LINK);
      await settle(page);
      const got = await within(page.evaluate(pagePageGame), 300000, 'the page in the game');
      record.pageGame = got;
      if (got.error) add('page', 'opened from the board', false, got.error);
      else {
        add('page', 'a seventh project', got.page.cards === got.total + 1 && got.page.buttons === got.total && got.page.last === false && new RegExp(`of ${got.total} seen`).test(got.page.status ?? ''), `${got.page.cards} cards, ${got.page.buttons} with a button, the last one ${got.page.last ? 'with' : 'without'}; "${got.page.status}"`);
        add('page', 'three ticked: the page says so', got.three.changes === 3 && /^3 of /.test(got.three.status ?? ''), `the status line changed ${got.three.changes} time(s): "${got.three.status}"`);
        add('page', 'nothing of the world meanwhile', got.three.live.length === 0 && got.three.sounds === 0 && got.three.ends === 0 && got.three.prints === 0 && got.three.stale === true, `the HUD's live region got ${got.three.live.length} line(s); ${got.three.sounds} tone(s); the board printed ${got.three.prints} time(s) (stale ${got.three.stale})`);
        const line = `${seenOf(3, got.total)}. View as a simple page.`;
        add('page', 'back: one line of the board\'s card', got.back.live.filter((text) => text === line).length === 1 && got.back.prints === 1 && got.back.count === seenOf(3, got.total), `"${line}" ${got.back.live.filter((text) => text === line).length} time(s) of ${got.back.live.length} line(s); the board printed ${got.back.prints} time(s); the marker: "${got.back.count}"`);
        // The checklist's own notice is the end's ("Checklist complete · n seen"). Whatever else was said meanwhile is another's
        // (the Workshop tells its one line to a visitor who has been free a while) and is printed, not judged.
        const told = got.end.notices.filter((text) => /^Checklist complete/.test(text));
        const others = got.end.notices.filter((text) => !/^Checklist complete/.test(text));
        add(
          'page',
          'the rest ticked there: no fanfare',
          got.end.complete && told.length === 0 && got.end.sounds === 0 && got.end.ends === 0 && got.end.next === 'All seen',
          `"${got.end.status}" on the page; back in the world ${told.length} notice(s) of the checklist's, ${got.end.sounds} tone(s), the end told ${got.end.ends} time(s); the marker: "${got.end.next}"${others.length > 0 ? `; not its own: ${others.map((text) => `"${text}"`).join(', ')}` : ''}`,
        );
      }
      await context.close();
    }
  }

  /* ----------------------------------------------------------------- budget */
  if (only.includes('budget')) {
    console.log(`\nbudget (check 16): the Commons from its spawn, on ${tier}`);
    let base = record.plain?.calls ?? null;
    if (!base) {
      const { context, page } = await open({ zone: 'commons' });
      await settle(page, false);
      await page.waitForTimeout(4000);
      base = await within(page.evaluate(() => window.__check.views()), 60000, 'the baseline');
      await context.close();
    }
    const { context, page } = await open(LINK);
    await settle(page);
    await page.waitForTimeout(4000);
    const link = await within(page.evaluate(() => window.__check.views()), 60000, 'the link\'s view');
    record.budget = { base, link };
    // The busiest of the four ways against the busiest: what walks through one view (an Usher, the companion) is not the board's.
    const gaps = ['north', 'east', 'south', 'west'].map((way) => `${way} ${link[way] - base[way] >= 0 ? '+' : ''}${link[way] - base[way]}`);
    add('budget', 'no more than 8 calls over', link.most - base.most <= ADDED, `${link.most} at the most on the link, ${base.most} off it (both with rocket=3): ${link.most - base.most} over (limit ${ADDED}); way by way: ${gaps.join(', ')}`);
    add('budget', 'inside the tier\'s budget', link.most <= BUDGET[tier], `${link.most} of ${BUDGET[tier]} on ${tier}`);
    const perf = new URL(baseUrl);
    perf.searchParams.set('for', 'college');
    console.log(`  --    the laps                          node scripts/perf.mjs --url "${perf.href}" --worlds ceres --quality ${tier}`);
    perf.searchParams.delete('for');
    perf.searchParams.set('rocket', '3');
    console.log(`  --    their baseline                    node scripts/perf.mjs --url "${perf.href}" --worlds ceres --quality ${tier}`);
    await context.close();
  }

  /* ---------------------------------------------------------------- layouts */
  if (only.includes('layouts')) {
    console.log('\nlayouts (check 17): where the marker and the word lie');
    for (const size of [
      { name: '1280x720', width: 1280, height: 720, touch: false },
      { name: '390x844', width: 390, height: 844, touch: true },
      { name: '844x390', width: 844, height: 390, touch: true },
    ]) {
      const { context, page } = await open(LINK, size);
      await settle(page);
      await page.waitForTimeout(5000);
      for (const state of ['spawn', 'card', 'ground', 'banner']) {
        const got = await within(page.evaluate(pageLayout, { state }), 150000, `the layout ${size.name} ${state}`);
        record[`layout-${size.name}-${state}`] = got;
        if (got.error) {
          add('layouts', `${size.name} ${state}`, false, got.error);
          continue;
        }
        const where = got.mark ? `the marker at ${num(got.mark.x0, 0)}, ${num(got.mark.y0, 0)} to ${num(got.mark.x1, 0)}, ${num(got.mark.y1, 0)} ("${got.text}")` : 'the marker is not laid out';
        add('layouts', `${size.name} ${state}: the marker`, got.met.length === 0, got.met.length === 0 ? `${where}; it meets nothing` : `${where}; it meets ${got.met.join(', ')}`);
        if (state === 'banner') add('layouts', `${size.name} ${state}: the slot is the banner's`, got.mark === null, got.mark === null ? 'the marker stands aside while the banner is up' : 'the marker is laid out under the banner');
        if (state === 'card') {
          if (got.word) add('layouts', `${size.name} ${state}: the word`, got.word.measured ? !got.word.meets && /reading|seen/.test(got.word.content) : null, got.word.measured ? `${got.word.content} at ${num(got.word.box.x0, 0)}, ${num(got.word.box.y0, 0)}: it ${got.word.meets ? 'MEETS' : 'clears'} the kicker and the title` : 'its box could not be measured: for the picture');
          else add('layouts', `${size.name} ${state}: the word`, null, 'no full card with the word is up at this size (a phone\'s card may be a prompt): for the picture');
        }
        await shot(page, `checklist-${size.name}-${state}.png`);
      }
      await context.close();
    }
  }

  /* ------------------------------------------------------------------ words */
  if (only.includes('words')) {
    console.log('\nwords (the plan\'s addition): what the two files say');
    for (const file of ['src/worlds/ceres/pack/checklist.ts', 'src/ui/checklist.ts']) {
      let source = null;
      try {
        source = readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), 'utf8');
      } catch (error) {
        add('words', file, null, `could not be read (${error.message})`);
        continue;
      }
      const strings = source.match(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g) ?? [];
      const rockets = strings.filter((text) => /rocket/i.test(text));
      const counts = strings.filter((text) => /\b(?:\d+|ten|eleven|twelve|thirteen|fourteen)\s+(?:more\s+|other\s+|further\s+)?worlds?\b/i.test(text));
      add('words', `${file}: no "rocket"`, rockets.length === 0, rockets.length === 0 ? `${strings.length} strings, none says it` : rockets.join(' | '));
      add('words', `${file}: no count of worlds`, counts.length === 0, counts.length === 0 ? 'none written' : counts.join(' | '));
    }
  }
} catch (error) {
  console.log('[checklist] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0) {
  console.log('[checklist] nothing was checked');
  exitCode = 2;
}
if (out) {
  const file = join(out, 'checklist.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, limits: { settle: SETTLE, least: LEAST, line: LINE, added: ADDED, past: PAST, steps: STEPS, budget: BUDGET }, checks, record, messages }));
  console.log(`[checklist] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[checklist] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
