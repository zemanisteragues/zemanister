#!/usr/bin/env node
/**
 * The loose shelf in the tesseract (a message through the bookshelves), and the window that
 * the lane has for the world it had no slot for. What is built and why is written down in
 * src/worlds/blackhole/pack/tesseract/message.ts and its five parts under message/; the
 * thirteenth window is place.ts `windowAt` and windows.ts `FACING`. This drives
 * `window.__zemanister.systems['blackhole:tesseract'].debug` and its `.message`, and FAILS when
 * an expectation is not met.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/message.mjs --url "http://localhost:5191/" --out /abs/message
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused).
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q, zone,
 *                       companion, rocket, meteors, mark and what a group needs are set here.
 *   --only <a,b>        Groups to run. Default: all of them, in this order:
 *                       word, found, bump, use, letters, played, kept, ways, calm, touch,
 *                       inert, said, windows.
 *   --quality <tier>    high | medium | low. Default high. (Check 2 holds the view from the
 *                       run to that tier's budget: run it once a tier.)
 *   --size <WxH>        Viewport. Default 1280x720 (check 3's strand is judged at 16:9).
 *   --out <dir>         Where to write message.json (every check and what was read for it).
 *   --timeout <ms>      How long to wait for the page and for the place to be built. Default 90000.
 *
 * THE GROUPS (each on a page of its own, with storage of its own; the numbers are those of
 * message.md's section 7 and of the build plan's section 6):
 *   word     1, 2    the word is the content's, its code is the table's, nothing is set; five
 *                    draw calls, the view from the run inside the tier's budget, no program
 *                    compiled by a nudge or by the whole word.
 *   found    3       in nobody's way: no prompt at the start or in the crossing, the strand in
 *                    the picture from the lane's third crossing, the way back in the readout
 *                    everywhere but with the nose at the shelf, the view's rest there, nothing
 *                    in the corridor above, the solid boxes as they were.
 *   bump     4       a bump nudges, once an approach: at a crawl, held, backed off and in
 *                    again, at full speed, at four fixed steps a frame, and with the thrust
 *                    held on after a full-speed bump; a nose-in from where a press's bounce
 *                    leaves the rover is a new approach.
 *   use      5, 6    Use is a lunge that ends in a touch (stepped one fixed step at a time),
 *                    two presses are two knocks, a held rover knocks nothing; too high.
 *   letters  7, 8    a letter sets and locks; a wrong letter does not.
 *   played   9       the word, played: kept at once, the card only when the window is open,
 *                    the story behind Use, every control live throughout; and a leave four
 *                    seconds into the read-back.
 *   kept     10, 11  nudge by nudge across reloads; the books put back only on purpose; a
 *                    window once opened stays lit; another word's entry and a damaged one.
 *   ways     12      a leave in the frame of a nudge, the reset key, a throw in `away`, a
 *                    throw in `step`.
 *   calm     13      reduced motion: the lunge is kept, nothing slides, the window is a cut.
 *   touch    14      a phone: the Use button with the prompt, Rise and Sink, the code on the HUD.
 *   inert    15      ?message=0: plain books, no prompt, no strand, the place as ever.
 *   said     16      what a screen reader is told at the shelf, and why a press found nothing.
 *   windows  17      a window for every world: the two that share the last slot, and the
 *                    Wheel's picture with nothing in its middle.
 * Check 18 (the whole run) is every page's last line: `__zemanister.failures` empty and no
 * console error but the two that group `ways` asks for.
 *
 * WHAT IS REPORTED AND NOT FAILED ON. The numbers nobody has driven: how many steps a lunge
 * takes, the speed at the touch, where the lens rests, how far a held thrust bounces back off
 * the shelf, where a lunge's bounce leaves the rover and how soon the bump is armed again.
 * They are printed beside each check. On a tier other than the one given, check 2's budget is
 * not judged.
 *
 * WHAT IT CANNOT SEE. Headless Chrome has no real GPU: draw calls, triangles and programs are
 * counted, GPU time is not. Whether a bar of light 0.24 m wide on the floor reads as a dot and
 * one of 0.73 m as a dash, whether the lit edge is found without being told, whether the lunge
 * feels like the rover's own shove, whether the pale strand is followed, and how the dots and
 * dashes sound, are for a person. `scripts/perf.mjs --worlds blackhole --quality all` is run
 * after this, by itself: no lap goes through the tesseract, so it must give what it gave.
 *
 * Exit code 0: every check passed. 1: an expectation failed. 2: the script itself failed (no
 * page, no tesseract, no message: the wiring is not in).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const GROUPS = ['word', 'found', 'bump', 'use', 'letters', 'played', 'kept', 'ways', 'calm', 'touch', 'inert', 'said', 'windows'];
/** The alphabet in dots and dashes: a copy of message/code.ts, kept the same by hand. */
const CODE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..' };
/** Check 1 and 2: a book's width, the widest step between two threes, the shelf's own cost. */
const SHELF = { unit: [0.2, 0.26], step: 1.34, calls: 5, triangles: 1300 };
/** Decision 12 D of the streaming plan, as scripts/perf.mjs has it: draw calls and triangles of any view, by tier. */
const VIEW_BUDGET = { high: { calls: 260, triangles: 700_000 }, medium: { calls: 180, triangles: 400_000 }, low: { calls: 130, triangles: 220_000 } };
/** place.ts `solids`. */
const SOLIDS = 69;
/** message.ts: the hull is AT the shelf within this gap, metres; an asked nudge is dropped after this many fixed steps; two are given this many apart. */
const TOUCH = { gap: 0.12, drop: 48, apart: 9 };
/** Check 3: where the lens rests with the nose at the shelf, metres over the shelf's floor (40 degrees on an arm of 13 m), and how long it may take to come there. */
const LENS = { height: 9.8, slack: 0.5, within: 4000 };
/** Check 9: the read-back and the room coming up, at the most; with reduced motion, the cut. Milliseconds. */
const OPENING = { played: 11000, calm: 500 };
const ITEM = 'blackhole:tesseract:message';
const STORE = 'zemanister.message.v1';
const PROMPTS = { nudge: 'Nudge a book', read: 'Read the full story', back: 'Put the books back' };
const TITLE = 'A message through the bookshelves';
/** The two console errors group `ways` asks for. */
const ASKED_FOR = /the tesseract's loose shelf gave up in (away|step)/;

/* ------------------------------------------------------------ in the page */

/** Before the page's own scripts: a few helpers at `window.__msg`. */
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
    t: () => window.__zemanister.systems['blackhole:tesseract'].debug,
    m: () => window.__zemanister.systems['blackhole:tesseract'].debug.message,
    /** Hold these controls and no others; with nothing, hand the controls back. */
    drive(controls) {
      window.__zemanister.drive(controls ? { ...HANDS_OFF, ...controls } : null);
    },
    /** True once `n` fixed steps have run from now: what the shelf says of its last step is then of a step after whatever was just done. */
    stepped(n = 2) {
      const from = window.__zemanister.state().steps;
      return kit.until(() => window.__zemanister.state().steps >= from + n, 4000);
    },
    /** Put the rover somewhere in the place and let two steps see it there. */
    async put(spot) {
      kit.drive(null);
      await window.__zemanister.teleport(spot);
      await kit.stepped(2);
      await kit.frame();
    },
    /** Pause the game, or let it run. Paused, it is stepped by hand (`one`). */
    pause(on) {
      const ctx = window.__zemanister.ctx;
      if (ctx.state.paused !== on) ctx.events.emit('pause', { paused: on });
    },
    one: (n = 1) => Promise.race([window.__zemanister.step(n), kit.sleep(20000).then(() => Promise.reject(new Error('a stepped frame never came')))]),
    /** Use, as the key does it. */
    press() {
      window.__zemanister.ctx.events.emit('action:interact');
    },
    /** Listen to events from now on: `log` grows, `stop()` ends it. */
    tap(types) {
      const log = [];
      const events = window.__zemanister.ctx.events;
      const offs = types.map((type) => events.on(type, (payload) => log.push({ type, text: payload && typeof payload === 'object' && 'text' in payload ? payload.text : null })));
      return {
        log,
        stop() {
          for (const off of offs) off();
        },
      };
    },
    states: () => kit.m().threes.map((three) => three.state).join(''),
    wants: () => kit.m().threes.map((three) => three.want).join(''),
    moving: () => kit.m().threes.some((three) => three.moving),
    /** The HUD as a reader has it: the readout's last line, the page's live region, the notice, the card. */
    note: () => document.querySelector('.readout-note')?.textContent ?? '',
    live: () => document.querySelector('div.sr-only[role="status"]')?.textContent ?? '',
    notice: () => document.querySelector('.notice')?.textContent ?? '',
    card: () => ({
      title: document.querySelector('.card-title')?.textContent ?? '',
      text: document.querySelector('.card-text')?.textContent ?? '',
      prompt: document.querySelector('.card-go-label')?.textContent ?? '',
    }),
    listed: (id) => window.__zemanister.ctx.interactions.all.some((item) => item.id === id),
    failures: () => [...window.__zemanister.failures],
  };
  window.__msg = kit;
}

/** The rover into the tesseract, as a fall puts it there but without the fall. */
async function pageEnter({ ms }) {
  const kit = window.__msg;
  const Z = window.__zemanister;
  const stood = await kit.until(() => {
    const s = Z.state();
    return s.started && s.world === 'blackhole' && !s.transit && !s.cinematic && !s.loading && Boolean(Z.systems['blackhole:tesseract']);
  }, ms);
  if (!stood) {
    const s = Z.state();
    return { error: `the rover never stood at the black hole with the tesseract installed (world ${s.world}, started ${s.started}, transit ${s.transit}, loading ${s.loading})` };
  }
  // (A place that is still coming up refuses: asked again until it takes the rover.)
  const started = performance.now();
  let went = false;
  while (!went && performance.now() - started < ms) {
    went = await kit.t().enter();
    if (!went) await kit.sleep(250);
  }
  if (!went) return { error: 'the tesseract would not take the rover (debug.enter() stayed false)' };
  await kit.stepped(2);
  if (!kit.m()) return { error: 'the tesseract has no message (debug.message is null once built: the build slice is not in)' };
  return { ok: true, why: kit.m().why, word: kit.m().word };
}

/** Checks 1 and 2 (the first half): the shelf as it stands on a fresh page. */
function pageWord({ codes }) {
  const kit = window.__msg;
  const Z = window.__zemanister;
  const m = kit.m();
  const expected = [];
  for (const letter of m.letters) for (const mark of codes[letter.letter] ?? '') expected.push(mark === '-' ? 2 : 1);
  let widest = 0;
  for (let k = 1; k < m.threes.length; k++) widest = Math.max(widest, m.threes[k].x - m.threes[k - 1].x);
  return {
    word: m.word,
    name: Z.ctx.content.site.worldName,
    from: m.from,
    why: m.why,
    letters: m.letters.length,
    threes: m.threes.length,
    unit: m.unit,
    states: kit.states(),
    wants: kit.wants(),
    expected: expected.join(''),
    table: m.letters.every((letter) => letter.code === codes[letter.letter]),
    solved: m.solved,
    kept: m.kept,
    window: m.window,
    widest,
    counts: m.counts,
  };
}

/** Check 2 (the second half): the view from the run, and the programs before the first nudge, after it and after the whole word. */
async function pageCheap() {
  const kit = window.__msg;
  const Z = window.__zemanister;
  const m = kit.m();
  const programs = () => Z.ctx.renderer.info.programs?.length ?? 0;
  await kit.put(m.spots.run);
  await kit.sleep(800);
  const view = await Z.renderStats();
  const before = programs();
  m.nudge(0);
  await kit.sleep(1500);
  const nudged = programs();
  m.solve();
  await kit.until(() => m.window === 'open', 14000);
  await kit.sleep(300);
  return { view: { calls: view.calls, triangles: view.triangles }, before, nudged, solved: programs(), window: m.window };
}

/** Check 3. */
async function pageFound({ title, lens }) {
  const kit = window.__msg;
  const Z = window.__zemanister;
  const t = kit.t();
  const m = kit.m();
  const out = {};
  const wayBack = (note) => note.startsWith('Way back') || note.startsWith('The lane');

  await kit.put(t.spots.start);
  await kit.sleep(300);
  out.start = { focused: m.focused, line: m.line, note: kit.note(), way: wayBack(kit.note()) };

  // The lane's third crossing, nose east: the west strand begins in the picture.
  await kit.put(t.spots.node(2, 0, 0));
  await kit.sleep(900);
  out.lure = m.frame.lure;

  // The crossing west of the run: no prompt; two seconds of thrust east: the card, and still the way back.
  await kit.put(t.spots.node(2, 1, 0));
  await kit.sleep(300);
  out.crossing = { focused: m.focused };
  kit.drive({ throttle: 1 });
  await kit.sleep(2000);
  kit.drive(null);
  await kit.sleep(300);
  out.entered = { focused: m.focused, title: kit.card().title, note: kit.note(), way: wayBack(kit.note()), same: kit.card().title === title };

  await kit.put(m.spots.run);
  await kit.sleep(400);
  out.run = { focused: m.focused, line: m.line, note: kit.note(), way: wayBack(kit.note()) };

  // Nose to the shelf: near, the shelf's own line, and the view comes to rest over it.
  const spot = m.spots.three(1);
  await kit.put(spot);
  await kit.sleep(400);
  const floor = spot.surfaceY - 0.05;
  const rested = await kit.until(() => Math.abs(Z.ctx.camera.position.y - floor - lens.height) <= lens.slack, lens.within);
  out.shelf = { near: m.reach?.near === true, note: kit.note(), rested, lens: Z.ctx.camera.position.y - floor };

  // The corridor straight over the run: never a prompt.
  await kit.put(t.spots.node(2, 1, 1));
  let above = false;
  kit.drive({ throttle: 1 });
  const until = performance.now() + 3000;
  while (performance.now() < until) {
    above = above || m.focused;
    await kit.frame();
  }
  kit.drive(null);
  out.above = above;
  out.solids = t.counts.solids;
  return out;
}

/** Check 4: a bump nudges, and once. */
async function pageBump() {
  const kit = window.__msg;
  const Z = window.__zemanister;
  const m = kit.m();
  const out = {};
  const spot = m.spots.three(1);
  const state = () => m.threes[1].state;
  /** Thrust in until a bump is counted (or `ms` have gone); then let go. */
  const inUntilBump = async (ms) => {
    const from = m.bumps;
    kit.drive({ throttle: 1 });
    await kit.until(() => m.bumps > from, ms);
    kit.drive(null);
    await kit.sleep(250);
  };

  await kit.put(spot);
  out.aimed = { aim: m.aim, inBand: m.reach?.inBand === true };
  kit.drive({ throttle: 1 });
  await kit.sleep(600);
  out.first = { state: state(), bumps: m.bumps };
  // Held against the shelf for two seconds more: still one.
  await kit.sleep(2000);
  kit.drive(null);
  out.held = { state: state(), bumps: m.bumps };
  // Backed off a second and in again: a dash. And again: whole.
  for (const key of ['second', 'third']) {
    kit.drive({ throttle: -1 });
    await kit.sleep(1000);
    await inUntilBump(3000);
    out[key] = { state: state(), bumps: m.bumps };
  }

  // From eight metres off, square to it, at full thrust: exactly one bump by the first frame on which the rover goes away from the wall.
  const far = { ...spot, z: spot.z + Math.sign(m.spots.run.z - spot.z) * 7.2 };
  const fast = async (stepsAFrame) => {
    kit.pause(false);
    await kit.put(far);
    const from = m.bumps;
    let closed = 0;
    let away = false;
    if (stepsAFrame > 0) kit.pause(true);
    kit.drive({ throttle: 1 });
    for (let n = 0; n < 600 && !away; n++) {
      if (stepsAFrame > 0) await kit.one(stepsAFrame);
      else await kit.frame();
      const closing = m.reach?.closing ?? 0;
      closed = Math.max(closed, closing);
      away = closed > 2 && closing < -0.05;
    }
    kit.drive(null);
    kit.pause(false);
    return { away, speed: closed, bumps: m.bumps - from, gap: m.reach?.gap ?? null };
  };
  out.fast = await fast(0);
  out.coarse = await fast(4);

  // The same run with the thrust held on for two seconds after the bump: what a held thrust bounces back is not a new approach.
  await kit.put(far);
  const leantFrom = m.bumps;
  kit.drive({ throttle: 1 });
  const leantIn = await kit.until(() => m.bumps > leantFrom, 6000);
  /** The furthest the hull drew off the face after that bump, as the frames saw it. */
  let back = 0;
  const leantUntil = performance.now() + 2000;
  while (performance.now() < leantUntil) {
    back = Math.max(back, m.reach?.gap ?? 0);
    await kit.frame();
  }
  kit.drive(null);
  out.leant = { bumped: leantIn, bumps: m.bumps - leantFrom, back };

  // A press, and from where its bounce leaves the rover (two seconds: it has drifted to rest) the nose in: a new approach, and the next state.
  await kit.put(spot);
  await kit.until(() => m.focused && m.aim === 1, 2000);
  const pressFrom = { state: state(), uses: m.uses, bumps: m.bumps };
  kit.press();
  const knocked = await kit.until(() => m.uses > pressFrom.uses, 2000);
  const knockedAt = performance.now();
  const pressedTo = state();
  const rearmed = await kit.until(() => m.reach?.armed === true, 2000);
  const rearmedIn = performance.now() - knockedAt;
  await kit.until(() => performance.now() - knockedAt >= 2000, 2500);
  const rest = m.reach?.gap ?? null;
  await inUntilBump(3000);
  out.pressed = { knocked, rearmed, rearmedIn, rest, states: [pressFrom.state, pressedTo, state()], bumps: m.bumps - pressFrom.bumps };

  await kit.sleep(300);
  out.failures = Z.failures.length;
  return out;
}

/** Check 5 (and with `calm` check 13's first part): Use is a lunge that ends in a touch. Stepped one fixed step at a time. */
async function pageUse({ touch, single }) {
  const kit = window.__msg;
  const Z = window.__zemanister;
  const m = kit.m();
  const out = {};
  const k = 2;
  const state = () => m.threes[k].state;
  await kit.put(m.spots.three(k));
  out.aim = m.aim;
  kit.pause(true);
  /** Step one at a time for `steps`; every step on which the three's state changed, with the gap the body had on it. */
  const watch = async (steps) => {
    const changes = [];
    let was = state();
    let widest = 0;
    for (let n = 1; n <= steps; n++) {
      await kit.one(1);
      widest = Math.max(widest, m.reach?.closing ?? 0);
      const now = state();
      if (now !== was) changes.push({ step: n, to: now, gap: m.reach?.gap ?? null });
      was = now;
    }
    return { changes, speed: widest };
  };

  // One press from 0.8 m off.
  const uses = m.uses;
  const bumps = m.bumps;
  kit.press();
  const one = await watch(60);
  out.one = { ...one, state: state(), uses: m.uses - uses, bumps: m.bumps - bumps };

  if (!single) {
    // Two presses a tenth of a second apart: two knocks.
    kit.press();
    await kit.one(6);
    const early = state();
    kit.press();
    const two = await watch(150);
    out.two = { ...two, early, state: state() };

    // A held rover knocks nothing, and what was asked is dropped.
    const before = kit.states();
    Z.ctx.rover.setHeld(true);
    kit.press();
    await kit.one(touch.drop);
    const asked = m.reach?.asked ?? null;
    await kit.one(60 - touch.drop);
    Z.ctx.rover.setHeld(false);
    out.held = { asked, same: kit.states() === before };
  }
  kit.pause(false);
  return out;
}

/** Check 6: too high. */
async function pageHigh() {
  const kit = window.__msg;
  const m = kit.m();
  const spot = m.spots.three(2);
  await kit.put({ ...spot, surfaceY: spot.surfaceY + 1.6 });
  await kit.sleep(600);
  const up = { aim: m.aim, note: kit.note(), live: kit.live() };
  kit.press();
  await kit.sleep(250);
  up.notice = kit.notice();
  kit.drive({ boost: true });
  await kit.sleep(1000);
  kit.drive(null);
  await kit.stepped(2);
  return { up, down: { aim: m.aim, height: m.reach?.height ?? null } };
}

/** Checks 7 and 8: a letter sets and locks; a wrong one does not. */
async function pageLetters() {
  const kit = window.__msg;
  const m = kit.m();
  const out = {};
  await kit.put(m.spots.run);
  // The first letter with one element, and the first with two.
  const single = m.letters.findIndex((letter) => letter.code.length === 1);
  const double = m.letters.findIndex((letter) => letter.code.length === 2);
  const of = (letter) => m.threes.map((three, k) => (three.letter === letter ? k : -1)).filter((k) => k >= 0);
  if (single >= 0) {
    const [k] = of(single);
    const want = m.threes[k].want;
    const taps = kit.tap(['ui:notice']);
    let got = -1;
    for (let n = 0; n < want; n++) got = m.nudge(k);
    await kit.frame();
    taps.stop();
    out.single = { letter: m.letters[single].letter, got, want, set: m.letters[single].set, notice: taps.log.map((entry) => entry.text).find((text) => text && text.includes(' is set')) ?? null, again: m.nudge(k) };
  }
  if (double >= 0) {
    const ks = of(double);
    const wants = ks.map((k) => m.threes[k].want);
    // Every three to the state the code does NOT want of the first: nothing may lock.
    const wrong = wants[0] === 1 ? 2 : 1;
    for (const k of ks) while (m.threes[k].state !== wrong && !m.letters[double].set) m.nudge(k);
    const whenWrong = wants.every((want) => want === wrong) ? null : m.letters[double].set;
    for (const k of ks) for (let n = 0; n < 3 && m.threes[k].state !== m.threes[k].want; n++) m.nudge(k);
    out.double = { letter: m.letters[double].letter, whenWrong, set: m.letters[double].set };
  }
  m.settle();
  return out;
}

/** Check 9: the word, played. */
async function pagePlayed({ prompts, store, opening }) {
  const kit = window.__msg;
  const Z = window.__zemanister;
  const m = kit.m();
  const content = Z.ctx.content;
  const out = { tagline: content.owner.tagline, name: content.site.worldName };
  await kit.put(m.spots.run);
  await kit.sleep(300);
  const taps = kit.tap(['ui:notice', 'ui:page']);
  const solved = m.solve();
  out.solved = solved && m.solved;
  out.stored = window.localStorage.getItem(store);
  out.during = { window: m.window, prompt: m.prompt };
  // Every control live throughout: no cinematic, no lock, no bars, the HUD up, and the rover turns.
  let live = true;
  const heading = Z.ctx.rover.heading;
  kit.drive({ steer: 1 });
  const started = performance.now();
  const check = () => {
    const readout = document.querySelector('.readout');
    live = live && Z.state().cinematic === false && Z.ctx.state.inputLocked === false && document.querySelector('[data-cine]') === null && Boolean(readout) && readout.classList.contains('is-on');
  };
  let nudgeAllTheWay = true;
  /** The furthest the nose has swung from where it pointed, radians (it goes round more than once). */
  let swung = 0;
  while (m.window !== 'open' && performance.now() - started < opening + 3000) {
    check();
    nudgeAllTheWay = nudgeAllTheWay && m.prompt === prompts.nudge;
    const off = Z.ctx.rover.heading - heading;
    swung = Math.max(swung, Math.abs(Math.atan2(Math.sin(off), Math.cos(off))));
    await kit.frame();
  }
  out.took = performance.now() - started;
  kit.drive(null);
  out.turned = swung > 0.3;
  out.live = live;
  out.nudgeUntilOpen = nudgeAllTheWay;
  out.window = m.window;
  await kit.sleep(500);
  out.answer = taps.log.filter((entry) => entry.type === 'ui:notice').map((entry) => entry.text).find((text) => text && text.includes(out.tagline)) ?? null;
  out.card = kit.card();
  out.prompt = m.prompt;
  out.focused = m.focused;
  // Use now reads the full story, and wipes nothing.
  kit.press();
  await kit.frame();
  taps.stop();
  out.page = taps.log.some((entry) => entry.type === 'ui:page');
  out.whole = kit.states() === kit.wants();
  return out;
}

/** Check 9, the second run: leave four seconds into the read-back, and come back. */
async function pageLeaveMidway({ ms }) {
  const kit = window.__msg;
  const t = kit.t();
  const m = kit.m();
  await kit.put(m.spots.run);
  m.solve();
  await kit.sleep(4000);
  const during = m.window;
  t.leave();
  await kit.sleep(600);
  const started = performance.now();
  let went = false;
  while (!went && performance.now() - started < ms) {
    went = await t.enter();
    if (!went) await kit.sleep(250);
  }
  await kit.stepped(2);
  return { during, went, window: kit.m().window, moving: kit.moving(), whole: kit.states() === kit.wants() };
}

/** What the shelf is, read in one go: for the checks that reload. */
function pageShelf({ store }) {
  const kit = window.__msg;
  const m = kit.m();
  return { states: kit.states(), wants: kit.wants(), stored: m.stored, solved: m.solved, kept: m.kept, window: m.window, prompt: m.prompt, offer: m.offer, raw: window.localStorage.getItem(store) };
}

/** Check 10, the first part: three nudges on an empty shelf. */
async function pageThreeNudges() {
  const kit = window.__msg;
  const m = kit.m();
  m.nudge(0);
  m.nudge(0);
  m.nudge(Math.min(5, m.threes.length - 1));
  await kit.sleep(200);
  return { states: kit.states(), stored: m.stored };
}

/** Check 10, the middle: the word spelled; Use at the shelf reads the story until the rover has been away; then the books can be put back. */
async function pagePutBack({ opening }) {
  const kit = window.__msg;
  const m = kit.m();
  const out = {};
  await kit.put(m.spots.run);
  m.solve();
  out.opened = await kit.until(() => m.window === 'open', opening + 3000);
  // Without leaving the run: no offer, and Use reads the story.
  await kit.put(m.spots.three(0));
  await kit.sleep(1100);
  out.stay = { offer: m.offer, prompt: m.prompt, aim: m.aim };
  const taps = kit.tap(['ui:page']);
  kit.press();
  await kit.frame();
  taps.stop();
  out.stay.page = taps.log.length > 0;
  out.stay.whole = kit.states() === kit.wants();
  return out;
}

/** Check 10, after the page view has been closed: out of reach and back, the offer, and the books put back. */
async function pageOffer() {
  const kit = window.__msg;
  const t = kit.t();
  const m = kit.m();
  const out = {};
  await kit.put(t.spots.node(2, 1, 0));
  await kit.sleep(300);
  await kit.put(m.spots.three(0));
  out.offered = await kit.until(() => m.offer, 1500);
  await kit.sleep(400);
  out.prompt = m.prompt;
  out.live = kit.live();
  kit.press();
  await kit.sleep(300);
  out.after = { states: kit.states(), solved: m.solved, kept: m.kept, window: m.window, prompt: m.prompt };
  return out;
}

/** Check 10, the last part: a shelf kept solved counts as having been out of reach. */
async function pageKeptOffer() {
  const kit = window.__msg;
  const m = kit.m();
  await kit.put(m.spots.three(0));
  const offered = await kit.until(() => m.offer, 1500);
  return { offered, prompt: m.prompt };
}

/** Check 12: the ways out, and a throw. */
async function pageWays({ item, ms }) {
  const kit = window.__msg;
  const Z = window.__zemanister;
  const t = kit.t();
  const out = {};
  const enter = async () => {
    const started = performance.now();
    let went = false;
    while (!went && performance.now() - started < ms) {
      went = await t.enter();
      if (!went) await kit.sleep(250);
    }
    await kit.stepped(2);
    return went;
  };
  const hidden = () => Z.ctx.scene.getObjectByName('blackhole-tesseract')?.visible === false;
  const anyListed = () => Z.ctx.interactions.all.some((entry) => entry.id.startsWith('blackhole:tesseract'));

  // A nudge, and a leave in the same frame.
  await kit.put(kit.m().spots.three(0));
  const got = kit.m().nudge(0);
  t.leave();
  out.nudge = { got, listed: kit.listed(item), inside: t.inside };
  await kit.sleep(600);
  out.nudge.back = await enter();
  out.nudge.state = kit.m().threes[0].state;
  out.nudge.moving = kit.moving();
  out.nudge.failures = kit.failures();

  // The reset key at the shelf.
  await kit.put(kit.m().spots.three(0));
  Z.ctx.events.emit('action:reset');
  await kit.sleep(600);
  out.reset = { inside: t.inside, hidden: hidden(), listed: anyListed(), weightless: Z.state().rover.weightless };

  // A throw in `away`, on the way out.
  out.away = { back: await enter() };
  kit.m().trip('away');
  t.leave();
  await kit.sleep(600);
  out.away.failures = kit.failures();
  out.away.hidden = hidden();
  out.away.readout = Boolean(document.querySelector('.readout.is-on'));
  out.away.listed = anyListed();
  out.away.weightless = Z.state().rover.weightless;
  out.away.jammedOutside = kit.m().jammed;
  out.away.again = await enter();
  out.away.jammed = kit.m().jammed;

  // A throw in `step`.
  await kit.put(kit.m().spots.three(1));
  await kit.sleep(400);
  const noteBefore = kit.note();
  kit.m().trip('step');
  await kit.stepped(2);
  await kit.sleep(300);
  out.step = { jammed: kit.m().jammed, noteBefore, note: kit.note(), failures: kit.failures(), inside: t.inside };
  return out;
}

/** Check 13: reduced motion. Nothing slides, and the window is a cut. */
async function pageCalm({ opening }) {
  const kit = window.__msg;
  const m = kit.m();
  await kit.put(m.spots.run);
  m.nudge(5);
  await kit.sleep(300);
  const after = kit.moving();
  const started = performance.now();
  m.solve();
  const opened = await kit.until(() => m.window === 'open', opening + 1500);
  return { reduced: window.__zemanister.ctx.reducedMotion, moving: after, opened, took: performance.now() - started };
}

/** Check 14: a phone. */
async function pageTouch() {
  const kit = window.__msg;
  const m = kit.m();
  const k = Math.min(12, m.threes.length - 1);
  await kit.put(m.spots.three(k));
  await kit.sleep(700);
  const use = document.querySelector('.touch-btn--interact');
  const hop = document.querySelector('.touch-btn--hop');
  const boost = document.querySelector('.touch-btn--boost');
  return {
    use: use ? { label: use.getAttribute('aria-label'), shown: !use.classList.contains('touch-btn--hidden') } : null,
    hop: hop ? hop.textContent.trim() : null,
    boost: boost ? boost.textContent.trim() : null,
    aim: m.aim,
    letter: m.letters[m.threes[k].letter].letter,
    note: kit.note(),
  };
}

/** Check 15: an inert shelf, and the place as ever. */
async function pageInert({ item }) {
  const kit = window.__msg;
  const Z = window.__zemanister;
  const t = kit.t();
  const m = kit.m();
  const out = { word: m.word, why: m.why, prompt: m.prompt, counts: m.counts };
  await kit.put(m.spots.run);
  await kit.sleep(400);
  out.run = { focused: Z.state().focused, listed: kit.listed(item) };
  await kit.put(t.spots.node(2, 0, 0));
  await kit.sleep(600);
  out.lure = m.frame.lure;
  // The pad of the present still leads back.
  await kit.put(t.spots.pad);
  await kit.sleep(400);
  out.pad = { focused: Z.state().focused, id: t.spots.pad.id };
  kit.press();
  out.pad.left = await kit.until(() => !t.inside, 5000);
  return out;
}

/** Check 16: the screen reader. */
async function pageSaid() {
  const kit = window.__msg;
  const m = kit.m();
  const out = {};
  // The last three of the first letter.
  const first = m.letters[0];
  const k = first.code.length - 1;
  out.letter = first.letter;
  out.code = first.code;
  out.of = first.code.length;
  await kit.put(m.spots.three(k));
  await kit.sleep(700);
  out.whole = { live: kit.live(), note: kit.note(), say: m.say, aim: m.aim };
  m.nudge(k);
  await kit.sleep(500);
  out.nudged = { live: kit.live(), note: kit.note(), say: m.say, state: m.threes[k].state };
  // Use in the middle of the corridor: why nothing was knocked.
  await kit.put(m.spots.run);
  await kit.sleep(300);
  const taps = kit.tap(['ui:notice']);
  kit.press();
  await kit.frame();
  taps.stop();
  out.why = taps.log.map((entry) => entry.text).find((text) => text && text.startsWith('Shelf:')) ?? null;
  return out;
}

/** Check 17: a window for every world. */
async function pageWindows() {
  const kit = window.__msg;
  const Z = window.__zemanister;
  const t = kit.t();
  const out = { windows: t.windows.length, worlds: Object.keys(Z.state().worlds).length };
  const spots = t.spots.windows;
  const last = spots[spots.length - 1];
  const twin = spots.find((spot) => spot !== last && Math.abs(spot.x - last.x) < 0.01) ?? null;
  out.last = last.id;
  out.twin = twin ? twin.id : null;
  if (!twin) return out;
  const lane = t.spots.start.z;
  const focusAt = async (x, z) => {
    // From the lane's west end each time: nothing in focus carries over.
    await kit.put(t.spots.start);
    await kit.put({ ...t.spots.start, x, z });
    await kit.sleep(250);
    return Z.state().focused;
  };
  const south = Math.sign(twin.z - last.z) || 1;
  out.middle = await focusAt(last.x, lane);
  out.aside = await focusAt(last.x, lane + south * 1);
  out.three = { later: await focusAt(last.x, lane - south * 3), earlier: await focusAt(last.x, lane + south * 3) };
  out.own = { later: await focusAt(last.x, last.z), earlier: await focusAt(twin.x, twin.z) };
  out.items = { later: last.item, earlier: twin.item };
  out.off = { later: Math.abs(last.z - lane), earlier: Math.abs(twin.z - lane) };

  // The Wheel's picture in the windows' atlas: nothing in its middle.
  const index = t.windows.findIndex((window) => window.id === 'wheel');
  const faces = Z.ctx.scene.getObjectByName('tesseract-window-faces');
  const canvas = faces?.material?.map?.image;
  const uv = faces?.geometry?.getAttribute('uv');
  if (index >= 0 && canvas && uv) {
    // Every window is two faces, its card and then its picture: four points each.
    const at = index * 8 + 4;
    const u0 = uv.getX(at);
    const v0 = uv.getY(at);
    const u1 = uv.getX(at + 2);
    const v1 = uv.getY(at + 2);
    const g = canvas.getContext('2d');
    const px = (u, v) => Array.from(g.getImageData(Math.round(u * canvas.width), Math.round((1 - v) * canvas.height), 1, 1).data.slice(0, 3));
    const sum = (rgb) => rgb[0] + rgb[1] + rgb[2];
    const middle = px((u0 + u1) / 2, (v0 + v1) / 2);
    const corner = px(u0 + (u1 - u0) * 0.04, v0 + (v1 - v0) * 0.08);
    let brightest = 0;
    for (let n = 1; n < 40; n++) brightest = Math.max(brightest, sum(px((u0 + u1) / 2, v0 + ((v1 - v0) * n) / 40)));
    out.wheel = { middle, corner, apart: Math.max(...middle.map((value, i) => Math.abs(value - corner[i]))), band: brightest - sum(middle) };
  } else {
    out.wheel = null;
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
  console.error('message.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`message.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('message.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', GROUPS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
for (const name of only) {
  if (!GROUPS.includes(name)) {
    console.error(`message.mjs: unknown group "${name}" (${GROUPS.join(', ')})`);
    process.exit(2);
  }
}
const tier = arg('quality', 'high');
if (!VIEW_BUDGET[tier]) {
  console.error(`message.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight)) {
  console.error('message.mjs: --size takes WxH');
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

console.log('[message] Headless Chrome has no real GPU: what is judged is what stands where, what is drawn, what is said and what is kept, not how it looks or sounds.');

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

/** Console errors and warnings of the page now open; `spare` is what the group asked for. */
let heard = [];
/** A page of its own at the black hole's port, with storage of its own (or `context`'s, for a second visit). */
async function open(params = {}, opts = {}) {
  const context =
    opts.context ??
    (await browser.newContext(
      opts.mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 },
    ));
  if (!opts.context) await context.addInitScript(installKit);
  const page = opts.page ?? (await context.newPage());
  if (!opts.page) {
    page.on('console', (message) => {
      if (message.type() !== 'error' && message.type() !== 'warning') return;
      const line = `[console.${message.type()}] ${message.text()}`;
      messages.push(line);
      if (message.type() === 'error') heard.push(line);
    });
    page.on('pageerror', (error) => {
      const line = `[pageerror] ${error.stack || error.message}`;
      messages.push(line);
      heard.push(line);
    });
  }
  const url = new URL(baseUrl);
  for (const [key, value] of Object.entries({ autostart: '1', mute: '1', q: tier, zone: 'horizon', companion: '0', rocket: '3', meteors: '0', mark: '0', ...params })) url.searchParams.set(key, value);
  await page.goto(url.href, { waitUntil: 'load', timeout });
  await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
  return { context, page };
}

/** Into the tesseract, or the script has failed: nothing can be checked. */
async function enter(page) {
  const got = await within(page.evaluate(pageEnter, { ms: timeout }), 2 * timeout + 20000, 'entering the tesseract');
  if (got.error) throw new Error(got.error);
  return got;
}

/** Load the page again with the storage it has, and go back in. */
async function again(context, page, params = {}) {
  await open(params, { context, page });
  return enter(page);
}

const run = (page, fn, args, what, ms = 60000) => within(page.evaluate(fn, args), ms, what);

/** Check 18, a page at a time: nothing failed in the game, no console error but those asked for, and no storage key of the old name. */
async function whole(page, group, spare = null) {
  const got = await page.evaluate(() => {
    const names = [];
    for (let i = 0; i < window.localStorage.length; i++) names.push(window.localStorage.key(i));
    return { failures: [...window.__zemanister.failures], keys: names };
  });
  const errors = heard.filter((line) => !(spare && spare.test(line)));
  add(group, 'nothing failed', got.failures.length === 0 && errors.length === 0, got.failures.length === 0 && errors.length === 0 ? `no failure, no console error${spare ? ` but the ${heard.length - errors.length} asked for` : ''}` : `failures: ${got.failures.join(', ') || 'none'}; console: ${errors.slice(0, 3).join(' | ') || 'none'}`);
  const old = got.keys.filter((key) => key && key.startsWith('outpost.'));
  add(group, 'storage keys', old.length === 0, old.length === 0 ? `${got.keys.length} keys, none begins with "outpost."` : `keys that begin with "outpost.": ${old.join(', ')}`);
  heard = [];
}

/** The shelf plays (a word, a print): the groups that need it are not judged on an inert one. */
const playable = (group, got) => {
  if (got.why === 'ok') return true;
  add(group, 'a shelf to play', false, `the shelf is inert here (why: ${got.why}): this group needs the word`);
  return false;
};

try {
  /* -------------------------------------------------------------------- word */
  if (only.includes('word')) {
    console.log('\nword (checks 1 and 2)');
    const { context, page } = await open();
    const entered = await enter(page);
    if (playable('word', entered)) {
      const got = await run(page, pageWord, { codes: CODE }, 'reading the shelf');
      record.word = got;
      add('word', 'the word is the content\'s', got.word === got.name.toUpperCase() && got.from === 'site.worldName' && got.why === 'ok', `"${got.word}" from ${got.from} (site.worldName is "${got.name}")`);
      add('word', 'its code is the table\'s', got.table && got.wants === got.expected, `${got.letters} letters, ${got.threes} threes; wants ${got.wants}`);
      add('word', 'a book\'s width', got.unit >= SHELF.unit[0] && got.unit <= SHELF.unit[1], `${num(got.unit, 4)} m (from ${SHELF.unit[0]} to ${SHELF.unit[1]})`);
      add('word', 'a whole shelf', /^0+$/.test(got.states) && got.solved === false && got.kept === false && got.window === 'chart', `states ${got.states}, solved ${got.solved}, kept ${got.kept}, window ${got.window}`);
      add('word', 'no gap in the aim', got.widest <= SHELF.step + 0.005, `the widest step between two threes is ${num(got.widest, 3)} m (at most ${SHELF.step})`);
      add('word', 'cheap', got.counts.drawCalls === SHELF.calls && got.counts.triangles <= SHELF.triangles, `${got.counts.drawCalls} draw calls, ${got.counts.triangles} triangles, ${got.counts.books} books of which ${got.counts.loose} loose`);
      const cheap = await run(page, pageCheap, null, 'the view from the run', 90000);
      record.cheap = cheap;
      const budget = VIEW_BUDGET[tier];
      add('word', `the view on ${tier}`, cheap.view.calls <= budget.calls && cheap.view.triangles <= budget.triangles, `${cheap.view.calls} draw calls of ${budget.calls}, ${cheap.view.triangles} triangles of ${budget.triangles}`);
      add('word', 'nothing compiles', cheap.before === cheap.nudged && cheap.nudged === cheap.solved, `${cheap.before} programs before the first nudge, ${cheap.nudged} after it, ${cheap.solved} after the word (window ${cheap.window})`);
    }
    await whole(page, 'word');
    await context.close();
  }

  /* ------------------------------------------------------------------- found */
  if (only.includes('found')) {
    console.log('\nfound (check 3)');
    const { context, page } = await open();
    const entered = await enter(page);
    if (playable('found', entered)) {
      const got = await run(page, pageFound, { title: TITLE, lens: LENS }, 'finding the shelf', 90000);
      record.found = got;
      add('found', 'nothing at the start', !got.start.focused && got.start.line === null && got.start.way, `focused ${got.start.focused}, the note "${got.start.note}"`);
      add('found', 'the strand from the lane', got.lure === true, got.lure ? 'the west strand begins in the picture at the lane\'s third crossing' : 'its first metre does not project inside the picture');
      add('found', 'no prompt in the crossing', !got.crossing.focused, `focused ${got.crossing.focused}`);
      add('found', 'the card in the run', got.entered.focused && got.entered.same && got.entered.way, `focused ${got.entered.focused}, "${got.entered.title}", the note "${got.entered.note}"`);
      add('found', 'the way back stands', got.run.focused && got.run.line === null && got.run.note.startsWith('Way back'), `in the middle of the run the note is "${got.run.note}"`);
      add('found', 'the shelf\'s own line', got.shelf.near && got.shelf.note.startsWith('Shelf:'), `near ${got.shelf.near}, the note "${got.shelf.note}"`);
      add('found', 'the view rests over it', got.shelf.rested, `the lens stands ${num(got.shelf.lens)} m over the shelf's floor (${LENS.height} ± ${LENS.slack})`);
      add('found', 'nothing in the corridor above', got.above === false, got.above ? 'the prompt came up one storey up' : 'never focused');
      add('found', 'the solid boxes', got.solids === SOLIDS, `${got.solids} (${SOLIDS})`);
    }
    await whole(page, 'found');
    await context.close();
  }

  /* -------------------------------------------------------------------- bump */
  if (only.includes('bump')) {
    console.log('\nbump (check 4)');
    const { context, page } = await open();
    const entered = await enter(page);
    if (playable('bump', entered)) {
      const got = await run(page, pageBump, null, 'bumping the shelf', 120000);
      record.bump = got;
      add('bump', 'aimed at the spot', got.aimed.aim === 1 && got.aimed.inBand, `aim ${got.aimed.aim}, in the height band ${got.aimed.inBand}`);
      add('bump', 'a bump is a dot', got.first.state === 1 && got.first.bumps === 1, `state ${got.first.state} after ${got.first.bumps} bump(s)`);
      add('bump', 'leaning nudges once', got.held.state === 1 && got.held.bumps === 1, `state ${got.held.state}, ${got.held.bumps} bump(s) after two seconds held`);
      add('bump', 'again: a dash', got.second.state === 2 && got.second.bumps === 2, `state ${got.second.state}, ${got.second.bumps} bumps`);
      add('bump', 'once more: whole', got.third.state === 0 && got.third.bumps === 3, `state ${got.third.state}, ${got.third.bumps} bumps`);
      add('bump', 'at full speed', got.fast.away && got.fast.bumps === 1, `${got.fast.bumps} bump(s) by the first frame going away (closing at up to ${num(got.fast.speed, 1)} m/s)`);
      add('bump', 'at four steps a frame', got.coarse.away && got.coarse.bumps === 1, `${got.coarse.bumps} bump(s) (closing at up to ${num(got.coarse.speed, 1)} m/s)`);
      add('bump', 'held on after the bump', got.leant.bumped && got.leant.bumps === 1, `${got.leant.bumps} bump(s) with the thrust held two seconds more; the hull drew ${num(got.leant.back)} m off at the most`);
      const pressed = got.pressed;
      const onward = pressed.states[1] === (pressed.states[0] + 1) % 3 && pressed.states[2] === (pressed.states[1] + 1) % 3;
      add('bump', 'a nose-in after a press', pressed.knocked && pressed.bumps === 1 && onward, `states ${pressed.states.join(', ')}, ${pressed.bumps} bump(s); the bounce left the hull ${num(pressed.rest)} m off, ${pressed.rearmed ? `armed again ${num(pressed.rearmedIn / 1000, 1)} s after the knock` : 'never armed again'}`);
    }
    await whole(page, 'bump');
    await context.close();
  }

  /* --------------------------------------------------------------------- use */
  if (only.includes('use')) {
    console.log('\nuse (checks 5 and 6)');
    const { context, page } = await open();
    const entered = await enter(page);
    if (playable('use', entered)) {
      const got = await run(page, pageUse, { touch: TOUCH, single: false }, 'the lunge', 180000);
      record.use = got;
      const one = got.one;
      const touched = (changes) => changes.every((change) => change.gap !== null && change.gap <= TOUCH.gap + 1e-6);
      add('use', 'a press is a knock', one.state === 1 && one.uses === 1 && one.bumps === 0 && one.changes.length === 1, `state ${one.state} at step ${one.changes[0]?.step ?? '-'}, ${one.uses} use(s), ${one.bumps} bump(s), closing at up to ${num(one.speed, 1)} m/s`);
      add('use', 'only at the touch', one.changes.length > 0 && touched(one.changes), one.changes.map((change) => `gap ${num(change.gap, 3)} m`).join(', ') || 'no change');
      const two = got.two;
      const apart = two.changes.length === 2 ? two.changes[1].step - two.changes[0].step : null;
      // (The first of the two may have been given in the tenth of a second between the presses.)
      const tos = [...(two.early !== 1 ? [two.early] : []), ...two.changes.map((change) => change.to)];
      add('use', 'two presses, two knocks', two.state === 0 && tos.join(',') === '2,0' && touched(two.changes) && (apart === null || apart >= TOUCH.apart), `a dash, then whole (${tos.join(', ')}), ${apart === null ? 'the first between the presses' : `${apart} steps apart`}`);
      add('use', 'a held rover knocks nothing', got.held.same && got.held.asked === 0, `asked ${got.held.asked} after ${TOUCH.drop} steps, the shelf ${got.held.same ? 'as it was' : 'changed'}`);
      const high = await run(page, pageHigh, null, 'too high');
      record.high = high;
      add('use', 'too high', high.up.aim === -1 && high.up.note.includes('lower') && high.up.live.includes('The shelf is lower') && high.up.notice.includes('lower'), `aim ${high.up.aim}; the note "${high.up.note}"; the notice "${high.up.notice}"`);
      add('use', 'Sink brings it down', high.down.aim >= 0, `aim ${high.down.aim} with the centre ${num(high.down.height)} m over the floor`);
    }
    await whole(page, 'use');
    await context.close();
  }

  /* ----------------------------------------------------------------- letters */
  if (only.includes('letters')) {
    console.log('\nletters (checks 7 and 8)');
    const { context, page } = await open();
    const entered = await enter(page);
    if (playable('letters', entered)) {
      const got = await run(page, pageLetters, null, 'setting letters');
      record.letters = got;
      if (got.single) add('letters', 'a letter sets and locks', got.single.set && got.single.again === -1 && Boolean(got.single.notice), `${got.single.letter}: "${got.single.notice}"; a nudge on it now gives ${got.single.again}`);
      else add('letters', 'a letter sets and locks', null, 'the word has no letter of one element');
      if (got.double) add('letters', 'wrong does not lock', got.double.whenWrong !== true && got.double.set, `${got.double.letter}: set while wrong ${got.double.whenWrong}, set when right ${got.double.set}`);
      else add('letters', 'wrong does not lock', null, 'the word has no letter of two elements');
    }
    await whole(page, 'letters');
    await context.close();
  }

  /* ------------------------------------------------------------------ played */
  if (only.includes('played')) {
    console.log('\nplayed (check 9)');
    const { context, page } = await open();
    const entered = await enter(page);
    if (playable('played', entered)) {
      const got = await run(page, pagePlayed, { prompts: PROMPTS, store: STORE, opening: OPENING.played }, 'the word, played', 60000);
      record.played = got;
      let kept = null;
      try {
        kept = JSON.parse(got.stored ?? 'null');
      } catch {
        kept = null;
      }
      add('played', 'kept at once', got.solved && kept !== null && kept.word === entered.word && kept.solved === true && /^[012]+$/.test(kept.states ?? ''), `${got.stored}`);
      add('played', 'the card waits', got.during.window === 'opening' && got.during.prompt === PROMPTS.nudge && got.nudgeUntilOpen, `while the window is ${got.during.window} the prompt is "${got.during.prompt}"`);
      add('played', 'the window opens', got.window === 'open' && got.took <= OPENING.played, `after ${num(got.took / 1000, 1)} s (at most ${OPENING.played / 1000})`);
      add('played', 'played, not shown', got.live && got.turned, `no cinematic, no lock, no bars, the HUD up: ${got.live}; the rover turned under the hand: ${got.turned}`);
      add('played', 'the owner\'s line', Boolean(got.answer), got.answer ? `"${got.answer}"` : 'no notice held the tagline');
      add('played', 'the owner\'s card', got.focused && got.card.title === got.name && got.card.text === got.tagline && got.prompt === PROMPTS.read, `"${got.card.title}": "${got.card.text}"; the prompt "${got.prompt}"`);
      add('played', 'Use reads the story', got.page && got.whole, `'ui:page' ${got.page ? 'sent' : 'not sent'}; the shelf ${got.whole ? 'still written' : 'changed'}`);
    }
    await page.keyboard.press('Escape').catch(() => {});
    await whole(page, 'played');
    await context.close();

    const second = await open();
    const reentered = await enter(second.page);
    if (playable('played', reentered)) {
      const got = await run(second.page, pageLeaveMidway, { ms: timeout }, 'leaving in the read-back', timeout + 30000);
      record.midway = got;
      add('played', 'left in the read-back', got.went && got.window === 'open' && !got.moving && got.whole, `left while ${got.during}; back in: window ${got.window}, moving ${got.moving}`);
    }
    await whole(second.page, 'played');
    await second.context.close();
  }

  /* -------------------------------------------------------------------- kept */
  if (only.includes('kept')) {
    console.log('\nkept (checks 10 and 11)');
    const { context, page } = await open();
    const entered = await enter(page);
    if (playable('kept', entered)) {
      const nudged = await run(page, pageThreeNudges, null, 'three nudges');
      await again(context, page);
      const back = await run(page, pageShelf, { store: STORE }, 'reading the shelf');
      record.kept = { nudged, back };
      add('kept', 'nudge by nudge', back.states === nudged.states && back.stored === nudged.states && !/^0+$/.test(nudged.states), `${nudged.states} before the reload, ${back.states} after (stored ${back.stored})`);

      const put = await run(page, pagePutBack, { opening: OPENING.played }, 'spelling the word', 60000);
      record.kept.put = put;
      add('kept', 'not wiped by habit', put.opened && put.stay.offer === false && put.stay.prompt === PROMPTS.read && put.stay.page && put.stay.whole, `at the shelf without having left: offer ${put.stay.offer}, "${put.stay.prompt}", 'ui:page' ${put.stay.page ? 'sent' : 'not sent'}`);
      // The page view Use opened: closed again, as its reader closes it.
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => window.__zemanister.ctx.state.inputLocked === false && window.__zemanister.ctx.state.paused === false, null, { timeout: 10000 });
      const offer = await run(page, pageOffer, null, 'the offer');
      record.kept.offer = offer;
      add('kept', 'offered on purpose', offer.offered && offer.prompt === PROMPTS.back && offer.live.includes(PROMPTS.back), `out of reach and back: "${offer.prompt}"; the live region "${offer.live.slice(-60)}"`);
      add('kept', 'the books put back', /^0+$/.test(offer.after.states) && offer.after.solved === false && offer.after.kept === true && offer.after.window === 'open' && offer.after.prompt === PROMPTS.nudge, `states ${offer.after.states}, solved ${offer.after.solved}, kept ${offer.after.kept}, window ${offer.after.window}, "${offer.after.prompt}"`);

      await again(context, page);
      const whole1 = await run(page, pageShelf, { store: STORE }, 'reading the shelf');
      add('kept', 'a window once opened', /^0+$/.test(whole1.states) && whole1.kept && whole1.window === 'open', `after a reload: states ${whole1.states}, kept ${whole1.kept}, window ${whole1.window}`);
      await run(page, () => window.__msg.m().solve(), null, 'spelling the word again');
      await again(context, page);
      const solved = await run(page, pageShelf, { store: STORE }, 'reading the shelf');
      const keptOffer = await run(page, pageKeptOffer, null, 'the offer on a kept shelf');
      add('kept', 'a shelf kept solved', solved.kept && solved.solved && solved.window === 'open' && solved.states === solved.wants && keptOffer.offered, `solved ${solved.solved}, window ${solved.window}; at the shelf: "${keptOffer.prompt}"`);

      // Check 11: another word's entry, and two damaged ones.
      const zeros = '0'.repeat(solved.states.length);
      const entries = [
        ['another word', { v: 1, word: 'OTHER', solved: true, states: zeros }],
        ['a digit short', { v: 1, word: entered.word, solved: true, states: zeros.slice(1) }],
        ['a 3 among them', { v: 1, word: entered.word, solved: true, states: `3${zeros.slice(1)}` }],
      ];
      for (const [name, entry] of entries) {
        await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), { key: STORE, value: JSON.stringify(entry) });
        await again(context, page);
        const got = await run(page, pageShelf, { store: STORE }, 'reading the shelf');
        add('kept', name, got.kept === false && /^0+$/.test(got.states) && got.window === 'chart' && got.stored === null, `kept ${got.kept}, states ${got.states}, window ${got.window}`);
      }
    }
    await whole(page, 'kept');
    await context.close();
  }

  /* -------------------------------------------------------------------- ways */
  if (only.includes('ways')) {
    console.log('\nways (check 12)');
    const { context, page } = await open();
    const entered = await enter(page);
    if (playable('ways', entered)) {
      const got = await run(page, pageWays, { item: ITEM, ms: timeout }, 'the ways out', 4 * timeout);
      record.ways = got;
      add('ways', 'a leave in the nudge\'s frame', got.nudge.got === 1 && !got.nudge.listed && !got.nudge.inside && got.nudge.back && got.nudge.state === 1 && !got.nudge.moving && got.nudge.failures.length === 0, `listed outside ${got.nudge.listed}; back in: state ${got.nudge.state}, moving ${got.nudge.moving}`);
      add('ways', 'the reset key', !got.reset.inside && got.reset.hidden && !got.reset.listed && !got.reset.weightless, `inside ${got.reset.inside}, the place hidden ${got.reset.hidden}, a prompt listed ${got.reset.listed}`);
      add('ways', 'a throw in away', got.away.back && got.away.failures.length === 0 && got.away.hidden && !got.away.readout && !got.away.listed && !got.away.weightless && got.away.again && got.away.jammed === false, `jammed outside ${got.away.jammedOutside}; the place hidden ${got.away.hidden}, readout ${got.away.readout}, listed ${got.away.listed}, weightless ${got.away.weightless}; back in: jammed ${got.away.jammed}`);
      add('ways', 'a throw in step', got.step.jammed && got.step.inside && !got.step.note.startsWith('Shelf') && got.step.failures.length === 0, `jammed ${got.step.jammed}; the note was "${got.step.noteBefore}" and is "${got.step.note}"; failures ${got.step.failures.length}`);
    }
    await whole(page, 'ways', ASKED_FOR);
    await context.close();
  }

  /* -------------------------------------------------------------------- calm */
  if (only.includes('calm')) {
    console.log('\ncalm (check 13, reduced motion)');
    const { context, page } = await open({ motion: 'reduced' });
    const entered = await enter(page);
    if (playable('calm', entered)) {
      const use = await run(page, pageUse, { touch: TOUCH, single: true }, 'the lunge', 120000);
      const one = use.one;
      add('calm', 'the lunge is kept', one.state === 1 && one.uses === 1 && one.changes.every((change) => change.gap !== null && change.gap <= TOUCH.gap + 1e-6), `state ${one.state} at step ${one.changes[0]?.step ?? '-'}, gap ${num(one.changes[0]?.gap, 3)} m`);
      const got = await run(page, pageCalm, { opening: OPENING.calm }, 'the calm shelf');
      record.calm = { use, got };
      add('calm', 'nothing slides', got.reduced && got.moving === false, `0.3 s after a nudge: moving ${got.moving}`);
      // (A hundred milliseconds of slack for the frames it is read on.)
      add('calm', 'the window is a cut', got.opened && got.took <= OPENING.calm + 100, `open after ${num(got.took, 0)} ms (within ${OPENING.calm}, and the frames it is read on)`);
    }
    await whole(page, 'calm');
    await context.close();
  }

  /* ------------------------------------------------------------------- touch */
  if (only.includes('touch')) {
    console.log('\ntouch (check 14, a phone)');
    const { context, page } = await open({}, { mobile: true });
    const entered = await enter(page);
    if (playable('touch', entered)) {
      const got = await run(page, pageTouch, null, 'the phone');
      record.touch = got;
      add('touch', 'the Use button', Boolean(got.use) && got.use.shown && got.use.label === PROMPTS.nudge, got.use ? `"${got.use.label}", shown ${got.use.shown}` : 'no Use button');
      add('touch', 'Rise and Sink', got.hop === 'Rise' && got.boost === 'Sink', `"${got.hop}" and "${got.boost}"`);
      add('touch', 'the code on the HUD', got.aim >= 0 && got.note.startsWith('Shelf:') && got.note.includes(got.letter) && /[·–]/.test(got.note), `the note "${got.note}"`);
    }
    await whole(page, 'touch');
    await context.close();
  }

  /* ------------------------------------------------------------------- inert */
  if (only.includes('inert')) {
    console.log('\ninert (check 15, ?message=0)');
    const { context, page } = await open({ message: '0' });
    await enter(page);
    const got = await run(page, pageInert, { item: ITEM }, 'the inert shelf');
    record.inert = got;
    add('inert', 'no word', got.word === null && got.why === 'param' && got.prompt === null, `word ${got.word}, why ${got.why}`);
    add('inert', 'no prompt in the run', got.run.focused !== ITEM && !got.run.listed, `focused ${got.run.focused}`);
    add('inert', 'no strand', got.lure === false, `frame.lure ${got.lure}`);
    add('inert', 'plain books', got.counts.drawCalls === 3 && got.counts.loose === 0, `${got.counts.drawCalls} draw calls, ${got.counts.triangles} triangles`);
    add('inert', 'the pad as ever', got.pad.focused === got.pad.id && got.pad.left, `at the pad: focused ${got.pad.focused}; Use: ${got.pad.left ? 'back on the station' : 'still inside'}`);
    await whole(page, 'inert');
    await context.close();
  }

  /* -------------------------------------------------------------------- said */
  if (only.includes('said')) {
    console.log('\nsaid (check 16, the screen reader)');
    const { context, page } = await open();
    const entered = await enter(page);
    if (playable('said', entered)) {
      const got = await run(page, pageSaid, null, 'what is said');
      record.said = got;
      const spoken = [...got.code].map((mark) => (mark === '-' ? 'dash' : 'dot')).join(' ');
      add('said', 'the letter and its code', got.whole.live.includes(`${got.letter}: ${spoken}`) && got.whole.live.includes(`Three ${got.of} of ${got.of}, now whole`), `"${got.whole.say}"`);
      add('said', 'after a nudge', got.nudged.state === 1 && got.nudged.live.includes('now a dot'), `"${got.nudged.say}"`);
      add('said', 'the code on the line', got.nudged.note.includes(got.letter) && /\[[·–]\]/.test(got.nudged.note), `the note "${got.nudged.note}"`);
      add('said', 'why nothing was knocked', Boolean(got.why), got.why ? `"${got.why}"` : 'no notice began "Shelf:"');
    }
    await whole(page, 'said');
    await context.close();
  }

  /* ----------------------------------------------------------------- windows */
  if (only.includes('windows')) {
    console.log('\nwindows (check 17, a window for every world)');
    const { context, page } = await open();
    await enter(page);
    const got = await run(page, pageWindows, null, 'the windows', 60000);
    record.windows = got;
    add('windows', 'one a world', got.windows === got.worlds, `${got.windows} windows for ${got.worlds} worlds`);
    if (got.twin) {
      add('windows', 'two share the last slot', got.off.later < got.off.earlier, `${got.last} ${num(got.off.later, 1)} m off the lane's middle, ${got.twin} ${num(got.off.earlier, 1)} m`);
      add('windows', 'on the lane\'s middle', got.middle === got.items.later, `focused ${got.middle}`);
      add('windows', 'a metre aside', got.aside === got.items.earlier, `focused ${got.aside}`);
      add('windows', 'three metres either way', got.three.later === got.items.later && got.three.earlier === got.items.earlier, `${got.three.later} and ${got.three.earlier}`);
      add('windows', 'each at its own spot', got.own.later === got.items.later && got.own.earlier === got.items.earlier, `${got.own.later} and ${got.own.earlier}`);
    } else {
      add('windows', 'two share the last slot', null, 'no two windows stand at one place along the lane: as many slots as worlds');
    }
    if (got.wheel) add('windows', 'the Wheel has no disc', got.wheel.apart <= 12 && got.wheel.band >= 30, `the middle of its picture is ${got.wheel.middle.join(' ')} (its corner ${got.wheel.corner.join(' ')}), its band ${got.wheel.band} brighter`);
    else add('windows', 'the Wheel has no disc', null, 'no window for the Wheel, or the atlas could not be read');
    await whole(page, 'windows');
    await context.close();
  }
} catch (error) {
  console.log('[message] harness error:', error.message);
  exitCode = 2;
} finally {
  await browser.close();
}

if (checks.length === 0 && exitCode === 0) {
  console.log('[message] nothing was checked');
  exitCode = 2;
}
console.log('  --    the laps                          not run here: `node scripts/perf.mjs --worlds blackhole --quality all` must give what it gave (no lap goes through the tesseract)');
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'message.json');
  writeFileSync(file, JSON.stringify({ url: baseUrl, quality: tier, limits: { shelf: SHELF, touch: TOUCH, lens: LENS, opening: OPENING }, checks, record, messages }));
  console.log(`[message] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = checks.filter((check) => check.ok === false);
console.log(`\n[message] ${checks.length} checks, ${failed.length} failed${failed.length ? `: ${failed.map((check) => `${check.group} / ${check.name}`).join('; ')}` : ''}`);
process.exit(exitCode);
