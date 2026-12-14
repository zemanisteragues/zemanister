#!/usr/bin/env node
/**
 * The finale: play the black hole's finale as a visitor gets it, and FAIL when anything is
 * taken from the visitor while it plays, when the lights do not go with the rover, when the
 * card is not read, when the ways out do not work, or when it starts where it should not.
 * What is played, and what `?finale=directed` keeps, is written down in
 * src/worlds/blackhole/pack/finale.ts; the hooks this leans on are that file's `debug`
 * (`__zemanister.systems['blackhole:finale'].debug`), `__zemanister.passport`, and the name
 * of the group its lights hang in (`finale-lights`), which is hidden for a moment to read
 * what they cost.
 *
 *   OUTPOST_PORT=5191 npm run dev:test
 *   node scripts/finale.mjs --url "http://localhost:5191/" --out /abs/finale
 *
 * Run it alone: one browser at a time on this machine, and never against the server that is
 * on show (there is no default URL, and port 5173 is refused). It opens five browsers, one
 * after the other, each closed before the next is opened.
 *
 * Options
 *   --url <url>         The running game. Query parameters are kept; autostart, mute, q and
 *                       zone=horizon are set by this script, and motion=reduced or
 *                       finale=directed by the runs that need them.
 *   --only <a,b>        Runs to make: played, left, held, reduced, directed. Default: all five.
 *                       (The cost is judged only when `left` and `directed` are both made.)
 *   --quality <tier>    high | medium | low. Default high.
 *   --size <WxH>        Viewport. Default 1280x720.
 *   --out <dir>         Where to write finale.json: every frame of every run, not rounded.
 *   --timeout <ms>      How long to wait for the page and for the black hole to load. Default 90000.
 *
 * WHAT IT DOES. Every run is a new browser with empty storage, opened at the black hole's
 * station. While a run lasts the page is sampled once a frame (the finale's debug, the rover,
 * the game's state, what the interface shows) and what the finale sends is written down (the
 * readout, the notices, the notes it asks of the audio, any 'cine:*').
 *   played     Every stamp is granted with the finale unplayed, and it is left to start by
 *              itself. While it plays the rover is driven for two seconds and braked to a
 *              stand, and the view is dragged; then it is left to run to its end.
 *   left       The ways out. The pad is used to start it and used again; it is started and
 *              the rover driven down the pier past 64 m from the station's middle; it is
 *              started and the rover put on the Moon. In between, its draw calls are measured
 *              from a view of this script's own (for the cost, below).
 *   held       Where it must not start by itself: within six seconds of the rover being
 *              placed; with the rover weightless; during a run; with the rover put where the
 *              wormhole's far mouth lets it out, off the station. After each of the first
 *              three the hold is taken away and it must start, or the hold proved nothing.
 *   reduced    motion=reduced: left to start by itself, the rover driven meanwhile.
 *   directed   finale=directed: left to start by itself; its draw calls are measured as in
 *              `left`; then it is skipped.
 *
 * EVERY DRIVE THAT IS TO STAY ENDS ON THE BRAKES. At the black hole a rover that is let go
 * rolls on towards the hole (src/worlds/blackhole/feel.ts: a coast towards it sheds only
 * 0.75 m/s², and let go at 12.8 m/s or more it never stops): off the station, where the
 * finale does not start, and past 64 m from its middle, where the lights are let go. A
 * visitor who stays to watch brakes, and so does this script, with the service brakes
 * (`STOP`). What is judged here is the finale, not the pull.
 *
 * WHAT FAILS (exit code 1), and what each failure means:
 *   mode                 `debug.mode` is not 'played' (or not 'directed' with the parameter).
 *   plays by itself      Not playing within 12 s of the stamps being granted.
 *   nothing is taken     On some frame from its start to its end `state.cinematic` or
 *                        `state.inputLocked` was set, `#ui` carried `data-cine`, the Skip
 *                        button was shown, the HUD was inert, the view was scripted or the
 *                        rover was held: it was shown, not played. Or it sent a 'cine:*'.
 *   the readout          Not titled "Every world visited" while a line of the card was up.
 *   the rover drives     Full throttle for 2 s moved the rover 10 m or less.
 *   the view turns       A 300 px drag turned the view by 0.3 rad or less.
 *   the lights follow    Three seconds after the drive the ring's middle was more than 4 m
 *                        from the rover, which had been braked to a stand. (Not judged, and
 *                        failed, if the rover got past 64 m from the station's middle while
 *                        the show was up: there the lights are let go.)
 *   every light          Not all of them at their height when the last is due (ALL_UP).
 *   every note           Not one a light by then, or not one a light up the scale.
 *   the card             Its three lines did not come up in order at their times, or the
 *                        readout did not carry the passport's count, then the site's name
 *                        over the owner's, then the Now page's headline (marked while that is
 *                        a stand-in), or a screen reader was not given the two sentences.
 *   over                 Still playing 14.5 s after it began.
 *   afterwards           The passport does not say the finale was played, the notice about
 *                        the pad did not come, the readout stayed, or the view's rest was kept.
 *   clear of the lens    A light was drawn within 2 m of the lens. (A light under a twentieth
 *                        of its size is not counted: the finale reckons from the lens of the
 *                        frame before.)
 *   the pad              Its prompt did not read "Let the lights go" while they were up, or
 *                        using it then did not end the show within 1.5 s.
 *   driven away          The show was not over within 1.5 s of the rover passing 64 m.
 *   another world        Still playing, the readout still up or the rest still asked for
 *                        on the frame the rover stood on the Moon.
 *   not on arrival       It started less than 6 s after the rover was placed.
 *   not while adrift, not during a run, not off the station
 *                        It started there; or it did not start once the hold was gone.
 *   reduced motion       A light moved between two frames, or the ring left where it began.
 *   directed             With the parameter: no cinematic, no bars, no Skip, the rover not
 *                        held or the view not scripted while it played; or its three captions
 *                        did not come; or the game was not the visitor's again after the skip.
 *   cost                 The lights of the played finale cost more draw calls than the
 *                        directed one's, each read during its show from the same view of
 *                        its own ring: with the lights up, and with their group hidden for
 *                        as many frames.
 *   the game             Something was recorded in `__zemanister.failures`, the page threw,
 *                        the game logged an error of its own, or a storage key begins with
 *                        "outpost." (src/core/migrate.ts takes those away on the next load).
 * Exit code 2: the script itself failed (no page, no finale, an evaluation that never came back).
 *
 * WHAT IT CANNOT TELL. Whether the ring reads well over a driven rover, and how the notes
 * sound: a person has to look and listen. Headless Chrome has no real GPU: the cost is draw
 * calls, not GPU time. The pad is used through 'action:interact', the event every device
 * sends: the touch button and a gamepad's own are not pressed here. The readout's title is
 * read from the page, drawn or not: on a narrow phone, or one held sideways, the HUD hides
 * every readout's title (src/ui/styles/hud.css), so "Every world visited" is not on the
 * screen there and the card begins at the count; a person judges whether the count is enough.
 * Nor can it tell whether the card's two values, the count beside the owner's name, sit well
 * in the readout at a desktop size, where they are wider than its inner width and lean into
 * its right padding (Reckoned, not driven.): a person looks at 1280x720 as well as on a phone.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

/** As src/worlds/blackhole/pack/finale.ts has them: whoever changes one there changes it here. */
const FINALE_ID = 'blackhole:finale';
/** A light for every world: WORLD_IDS.length of src/contract/ids.ts. ALL_UP and LINE_AT follow from it. */
const COUNT = 13;
const SHOW = { first: 0.7, stagger: 0.26, rise: 2.1, leave: 12.4, end: 14.2 };
const ALL_UP = SHOW.first + (COUNT - 1) * SHOW.stagger + SHOW.rise;
const LINE_AT = [1, ALL_UP + 0.3, ALL_UP + 3.5];
const ROUND = { high: 7.5, wave: 0.9, bob: 0.3, rest: 0.1 };
const REACH = { leave: 64, asleep: 74 };
const ARRIVAL = { rest: 6, moved: 3, latest: 10 };
const LEAD = 4.6;
const PROMPT = { play: 'Play the finale', leave: 'Let the lights go' };
const TITLE = 'Every world visited';
const SAID = 'Every world visited. A light rises round the rover for each world.';
const AGAIN = 'The finale plays again from the pad by the sign, left of the pier.';
/** The group the lights hang in, by the name finale.ts gives it (`lights.name`). */
const LIGHTS = 'finale-lights';
/** WORMHOLE.ends.blackhole of src/contract/wormhole.ts: where a rover comes out of the far mouth. */
const MOUTH = { bearing: 160, out: 182 };
/**
 * Bringing the rover to a stand, as src/worlds/blackhole/feel.ts and src/vehicle/rover.ts have
 * it. Let go, a rover on the station rolls on towards the hole (driven: let go at 14.1 m/s on
 * the station's middle it was 65 m on, down the pier, 5.5 s later, and still doing 9.6). The input's
 * `brake` is the handbrake, which does not stop it either (driven: a second of it took a rover
 * from 12 to 8.7 m/s, and it rolled 44 m more). What stops it is the service brake: full
 * reverse while it still rolls forward (9.5 m/s², 7 against the pull: reckoned, not driven),
 * let go at `crawl` m/s, just above the 0.8 m/s under which reverse would back the rover up.
 * From there it rolls on under a metre and its parking brake takes it. `wait`: given up after
 * this many ms.
 */
const STOP = { crawl: 1, wait: 6000 };

/** The plan's numbers (section 6, Finale). */
const LIMITS = {
  /** Seconds from the stamps to the finale starting by itself. */
  byItself: 12,
  /** Metres the rover must make in `driven` seconds of full throttle. */
  moved: 10,
  driven: 2,
  /** Pixels the view is dragged by, and radians it must turn. */
  drag: 300,
  turned: 0.3,
  /** Metres the ring's middle may be from the rover `settle` seconds after the drive. */
  follows: 4,
  settle: 3,
  /** Seconds from its start by which the show is over. */
  overBy: 14.5,
  /** Seconds from being let go by which it is over. */
  letGo: 1.5,
  /** Metres from the lens inside which no light is drawn. */
  lens: 2,
};
/** A light drawn smaller than this share of its size is not counted as drawn (see "clear of the lens"). */
const DRAWN = 0.05;
/** A light is at its height from here up: the lowest of the ring, less its bob, less a hair. */
const UP_AT = ROUND.high - ROUND.wave - ROUND.bob - 0.1;
/** How late a line of the card may come up after its time, seconds: a frame or two. */
const LINE_SLACK = 0.3;
/** Frames the draw calls are read over: this many with the lights up, then this many with them hidden. */
const COST_FRAMES = 60;
const RUNS = ['played', 'left', 'held', 'reduced', 'directed'];
const WATCH = { id: FINALE_ID, upAt: UP_AT, drawnAt: DRAWN };
const COST = { id: FINALE_ID, name: LIGHTS, frames: COST_FRAMES, leave: SHOW.leave };

/* ------------------------------------------------------------ in the page */

/**
 * Wait until the game is the visitor's own and the finale is built, and say what stands where:
 * the pad, the station, the words the card is made of.
 */
async function finaleArrive({ id, wait }) {
  const zemanister = window.__zemanister;
  const ctx = zemanister.ctx;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const since = performance.now();
  const late = () => performance.now() - since > wait;
  // The picture must be the visitor's own: no curtain, no flight, no dialog.
  while (!ctx.state.started || ctx.state.paused || ctx.state.cinematic || ctx.state.transit || (ctx.cameraRig && ctx.cameraRig.away)) {
    if (late()) {
      return { failed: `the game never became the visitor's to drive (started ${ctx.state.started}, paused ${ctx.state.paused}, cinematic ${ctx.state.cinematic}, transit ${ctx.state.transit})` };
    }
    await sleep(100);
  }
  const world = ctx.worlds.current;
  if (world.id !== 'blackhole') return { failed: `the rover stands on ${world.id}, not at the black hole (the page is opened with zone=horizon)` };
  const site = ctx.worlds.site(id);
  if (!site) return { failed: `the black hole declares no place "${id}"` };
  const built = await Promise.race([site.ensure(), sleep(wait).then(() => 'timeout')]);
  if (built !== true) return { failed: built === 'timeout' ? 'the finale was not built in time' : 'the finale could not be built' };
  while (!zemanister.systems[id]) {
    if (late()) return { failed: `no system "${id}" was installed` };
    await sleep(100);
  }
  const finale = zemanister.systems[id].debug;
  if (!finale || typeof finale.leave !== 'function' || !finale.ring || !finale.lights || !finale.pad) {
    return { failed: 'the finale has no debug of the played kind (mode, ring, lines, leave, lights, pad): this build shows it only' };
  }
  const zone = world.zones.find((entry) => entry.id === world.port);
  const now = ctx.content.now;
  return {
    mode: finale.mode,
    reduced: ctx.reducedMotion === true,
    pad: { x: finale.pad.x, z: finale.pad.z },
    center: [world.center[0], world.center[1]],
    station: { x: zone.center[0], z: zone.center[1], radius: zone.radius },
    activity: world.activities.length > 0 ? world.activities[0].id : null,
    words: { site: ctx.content.site.worldName, owner: ctx.content.owner.name, headline: now.headline, placeholder: now.placeholder === true },
  };
}

/**
 * Sample the page once a frame and write down what the finale sends, until `__finale.stop()`
 * hands the record over. `__finale.mark(name)` notes a moment; `__finale.log` is the record so far.
 */
function finaleWatch({ id, upAt, drawnAt }) {
  const zemanister = window.__zemanister;
  const ctx = zemanister.ctx;
  // A run that died half way left its taps behind.
  if (window.__finale) window.__finale.stop();
  const started = performance.now();
  const at = () => (performance.now() - started) / 1000;
  const log = { frames: [], marks: [], notices: [], readouts: [], others: [], cines: [], captions: [], placings: [], tones: [], chords: 0, audio: false };
  const offs = [];

  offs.push(ctx.events.on('ui:notice', ({ text }) => log.notices.push({ t: at(), text })));
  // The readout is fed every frame: only what differs from the feed before is kept.
  let fed = '';
  offs.push(
    ctx.events.on('ui:readout', (payload) => {
      if (payload.id !== id) {
        if (payload.cells.length > 0 && !log.others.includes(payload.id)) log.others.push(payload.id);
        return;
      }
      const entry = { title: payload.title, cells: payload.cells.map((cell) => [cell.label, cell.value]), note: payload.note ?? '', say: payload.say ?? '' };
      const key = JSON.stringify(entry);
      if (key === fed) return;
      fed = key;
      log.readouts.push({ t: at(), ...entry });
    }),
  );
  for (const type of ['cine:begin', 'cine:end']) {
    offs.push(ctx.events.on(type, (payload) => log.cines.push({ t: at(), type, id: payload.id, skipped: payload.skipped === true })));
  }
  offs.push(ctx.events.on('cine:caption', ({ text, kicker }) => log.captions.push({ t: at(), text, kicker: kicker ?? '' })));
  for (const type of ['rover:teleport', 'rover:respawn', 'world:change']) {
    offs.push(ctx.events.on(type, () => log.placings.push({ t: at(), type })));
  }

  // The notes. The audio is muted, not absent: what the finale asks of it can be counted.
  const audio = ctx.audio;
  const playingNow = () => {
    const system = zemanister.systems[id];
    return !!system && system.debug.playing === true;
  };
  if (audio && typeof audio.tone === 'function' && typeof audio.play === 'function') {
    log.audio = true;
    for (const method of ['tone', 'play']) {
      const original = audio[method];
      const had = Object.prototype.hasOwnProperty.call(audio, method);
      audio[method] = function (first, opts) {
        if (playingNow()) {
          if (method === 'tone' && opts && opts.voice === 'chime') log.tones.push({ t: at(), degree: first });
          if (method === 'play' && first === 'score') log.chords += 1;
        }
        return original.apply(this, arguments);
      };
      offs.push(() => {
        if (had) audio[method] = original;
        else delete audio[method];
      });
    }
  }

  const ui = document.getElementById('ui');
  /** Where every light was on the frame before, to tell whether one moved. */
  const before = new Float64Array(64 * 3);
  let wasPlaying = false;
  let on = true;
  const tick = () => {
    if (!on) return;
    const system = zemanister.systems[id];
    const finale = system ? system.debug : null;
    const rover = ctx.rover;
    if (finale && rover) {
      const lens = ctx.camera.position;
      const lights = finale.lights;
      let near = Infinity;
      let drawn = 0;
      let up = 0;
      let shift = 0;
      for (let i = 0; i < lights.length && i < 64; i++) {
        const light = lights[i];
        if (light.scale > drawnAt) {
          drawn += 1;
          near = Math.min(near, Math.hypot(light.x - lens.x, light.y - lens.y, light.z - lens.z));
        }
        if (light.y >= upAt) up += 1;
        if (finale.playing && wasPlaying) shift = Math.max(shift, Math.hypot(light.x - before[i * 3], light.y - before[i * 3 + 1], light.z - before[i * 3 + 2]));
        before[i * 3] = light.x;
        before[i * 3 + 1] = light.y;
        before[i * 3 + 2] = light.z;
      }
      wasPlaying = finale.playing;
      const skip = document.querySelector('.cine-skip');
      const hud = document.querySelector('.hud');
      const readout = document.querySelector('.readout');
      const title = readout && readout.classList.contains('is-on') ? readout.querySelector('.run-title') : null;
      const focused = ctx.interactions.focused;
      log.frames.push({
        t: at(),
        playing: finale.playing,
        clock: finale.clock,
        lines: finale.lines,
        notes: finale.notes,
        ring: [finale.ring.x, finale.ring.z, finale.ring.radius],
        rover: [rover.position.x, rover.position.z],
        placed: finale.placed,
        rest: finale.rest,
        // What a cinematic takes.
        cinematic: ctx.state.cinematic === true,
        locked: ctx.state.inputLocked === true,
        bars: !!(ui && ui.dataset.cine),
        skip: !!skip && skip.hidden === false,
        inert: !!hud && hud.inert === true,
        scripted: !!ctx.cameraRig && ctx.cameraRig.scripted === true,
        held: rover.held === true,
        weightless: rover.weightless === true,
        // The readout's title while it is up; null while it is not.
        readout: title ? title.textContent : null,
        // The nearest drawn light to the lens (null: none is drawn), lights drawn, lights at their height, the most any light moved since the frame before.
        near: Number.isFinite(near) ? near : null,
        drawn,
        up,
        shift,
        // The pad's prompt while the pad is in focus; null while it is not.
        prompt: focused && focused.id === id ? focused.prompt : null,
      });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  window.__finale = {
    /** The record as far as it has got, for a run that judges one part before the next. */
    log,
    mark(name) {
      const t = at();
      log.marks.push({ name, t });
      return t;
    },
    stop() {
      on = false;
      for (const off of offs) off();
      delete window.__finale;
      return log;
    },
  };
  return true;
}

/**
 * Look at the finale's ring from a place of this script's own (the same for both finales, by
 * the ring's own middle) and read the draw calls of the next `frames` frames: `up`, the most
 * of them. With `hide`, which is for a show that is up, the group the lights hang in (`name`)
 * is then hidden for as many frames more and those are read too (`hidden`): the same show,
 * the same view and nothing else changed, so `lights`, the difference, is what the lights
 * cost and nothing else. (The picture just after the show will not do for that: the directed
 * finale is a cinematic, and what a cinematic keeps out of the picture is back in it once it
 * is over.) `whole`: every light was up for as long as they were read. The group is given
 * back as the show has it, and the view handed back.
 */
async function finaleCalls({ id, name, frames, leave, hide }) {
  const zemanister = window.__zemanister;
  const ctx = zemanister.ctx;
  const finale = zemanister.systems[id].debug;
  const group = hide ? ctx.scene.getObjectByName(name) : null;
  if (hide && !group) return { failed: `nothing in the scene is named "${name}" (finale.ts gives its lights' group that name)` };
  const ring = finale.ring;
  const eye = { x: ring.x + 2.6, y: 2.7, z: ring.z + 29 };
  zemanister.look(eye, { x: ring.x, y: 6.5, z: ring.z });
  // Two frames for the view to be this one.
  await zemanister.renderStats();
  await zemanister.renderStats();
  const lens = ctx.camera.position;
  const strayed = () => Math.hypot(lens.x - eye.x, lens.y - eye.y, lens.z - eye.z);
  const most = async () => {
    let calls = 0;
    for (let i = 0; i < frames; i++) calls = Math.max(calls, (await zemanister.renderStats()).calls);
    return calls;
  };
  let off = strayed();
  const shown = !!group && group.visible === true;
  const up = await most();
  off = Math.max(off, strayed());
  let hidden = null;
  let whole = false;
  if (group) {
    // The show was on from the first of those frames to the last, and its lights had not begun to leave.
    whole = shown && finale.playing === true && finale.clock < leave;
    group.visible = false;
    try {
      // One frame for the picture to be without them.
      await zemanister.renderStats();
      hidden = await most();
      off = Math.max(off, strayed());
    } finally {
      // As the show has it: up while it plays, away once it is over.
      group.visible = finale.playing === true;
    }
  }
  zemanister.look();
  return { up, hidden, lights: hidden === null ? null : up - hidden, off, whole, eye };
}

/**
 * Bring the rover to a stand on its service brakes (see STOP), hand the controls back, and say
 * where it stands. `stopped` is false if it was still rolling when the wait ran out.
 */
async function finaleStop({ crawl, wait }) {
  const zemanister = window.__zemanister;
  const rover = zemanister.ctx.rover;
  const since = performance.now();
  zemanister.drive({ throttle: -1, steer: 0, brake: false, boost: false });
  while (rover.speed > crawl && performance.now() - since < wait) await new Promise((resolve) => requestAnimationFrame(resolve));
  zemanister.drive(null);
  const p = rover.position;
  return { stopped: rover.speed <= crawl, speed: rover.speed, at: [p.x, p.z], took: (performance.now() - since) / 1000 };
}

/* ------------------------------------------------------- in node: judging */

const num = (value, digits = 2) => (value === null || value === undefined || !Number.isFinite(value) ? 'n/a' : value.toFixed(digits));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** What a cinematic takes from the visitor, as a frame of the watch shows it. */
const TAKEN = [
  ['cinematic', 'state.cinematic was set'],
  ['locked', 'the input was locked'],
  ['bars', '#ui carried data-cine (the bars)'],
  ['skip', 'the Skip button was shown'],
  ['inert', 'the HUD was inert'],
  ['scripted', 'the view was scripted'],
  ['held', 'the rover was held'],
];

/** The moment `name` was marked, seconds on the watch's clock; NaN if it never was. */
const markAt = (log, name) => {
  const mark = log.marks.find((entry) => entry.name === name);
  return mark ? mark.t : NaN;
};

/** The first show in `frames` from time `from` on: the indices of its first and last playing frame, and of the first frame after it (-1: still playing at the end of the record). */
function showFrom(frames, from) {
  const first = frames.findIndex((frame) => frame.t >= from && frame.playing);
  if (first < 0) return null;
  let after = -1;
  for (let i = first; i < frames.length; i++) {
    if (!frames[i].playing) {
      after = i;
      break;
    }
  }
  return { first, last: after < 0 ? frames.length - 1 : after - 1, after };
}

/** "Nothing is taken": every frame of a show against TAKEN, and no 'cine:*' in its time. */
function judgeUntouched(add, log, show) {
  const frames = log.frames.slice(show.first, show.last + 1);
  const found = [];
  for (const [key, text] of TAKEN) {
    const bad = frames.filter((frame) => frame[key]);
    if (bad.length > 0) found.push(`${text} on ${plural(bad.length, 'frame')} (first at ${num(bad[0].clock)} s into it)`);
  }
  const from = log.frames[show.first].t;
  const to = log.frames[show.last].t;
  const cines = log.cines.filter((entry) => entry.t >= from - 0.05 && entry.t <= to + 0.05);
  const captions = log.captions.filter((entry) => entry.t >= from - 0.05 && entry.t <= to + 0.05 && entry.text !== '');
  if (cines.length > 0) found.push(`'${cines[0].type}' was sent (${cines[0].id})`);
  if (captions.length > 0) found.push(`${plural(captions.length, 'caption')} went under the picture`);
  add(
    'nothing is taken',
    found.length === 0,
    found.length === 0
      ? `${frames.length} frames from its start to its end: no cinematic, no locked input, no bars, no Skip, the HUD live, the view and the rover the visitor's, no 'cine:*'`
      : found.join('; '),
  );
}

/** The card as the readout carried it, and as the lines came up on the finale's own clock. */
function judgeCard(add, log, show, info, held) {
  const frames = log.frames.slice(show.first, show.last + 1);
  const from = log.frames[show.first].t;
  const problems = [];
  const came = [];
  for (let k = 1; k <= 3; k++) {
    const frame = frames.find((entry) => entry.lines >= k);
    if (!frame) {
      problems.push(`line ${k} never came up`);
      continue;
    }
    came.push(num(frame.clock));
    if (frame.lines > k && k < 3 && !frames.some((entry) => entry.lines === k)) problems.push(`line ${k} and the next came up together`);
    if (frame.clock < LINE_AT[k - 1] - 0.001 || frame.clock > LINE_AT[k - 1] + LINE_SLACK) problems.push(`line ${k} came up ${num(frame.clock)} s in (due at ${num(LINE_AT[k - 1])})`);
  }
  const fed = log.readouts.filter((entry) => entry.t >= from - 0.05);
  const one = fed.find((entry) => entry.cells.length === 1);
  const two = fed.find((entry) => entry.cells.length === 2);
  const three = fed.find((entry) => entry.note !== '');
  const count = `${held} of ${COUNT}`;
  if (!one) problems.push('the readout never carried one cell');
  else {
    if (one.title !== TITLE) problems.push(`the readout is titled "${one.title}"`);
    if (one.cells[0][0] !== 'Passport' || one.cells[0][1] !== count) problems.push(`the first cell reads "${one.cells[0][0]}: ${one.cells[0][1]}" (expected "Passport: ${count}")`);
    if (one.say !== SAID) problems.push(`a screen reader was first given "${one.say}"`);
    if (one.note !== '') problems.push('the headline was up with the first line');
  }
  if (!two) problems.push('the readout never carried a second cell');
  else if (two.cells[1][0] !== info.words.site || two.cells[1][1] !== info.words.owner) {
    problems.push(`the second cell reads "${two.cells[1][0]}: ${two.cells[1][1]}" (expected "${info.words.site}: ${info.words.owner}", from the content)`);
  }
  if (!three) problems.push('the readout never carried the headline');
  else {
    const marked = three.note !== info.words.headline;
    if (!three.note.endsWith(info.words.headline)) problems.push(`the line under the cells reads "${three.note}" (expected the Now page's headline, "${info.words.headline}")`);
    else if (marked !== info.words.placeholder) problems.push(info.words.placeholder ? 'the headline is a stand-in and is not marked as one' : `the headline is marked ("${three.note}") though the Now page is written`);
    if (three.cells.length !== 2) problems.push('the headline came up without both cells');
    for (const part of [TITLE, info.words.owner, info.words.headline]) {
      if (!three.say.includes(part)) problems.push(`what a screen reader hears of the whole card lacks "${part}" ("${three.say}")`);
    }
  }
  const order = one && two && three && one.t <= two.t && two.t <= three.t;
  if (one && two && three && !order) problems.push('the readout did not fill in that order');
  add(
    'the card',
    problems.length === 0,
    problems.length === 0 ? `lines up at ${came.join(', ')} s (due ${LINE_AT.map((t) => num(t)).join(', ')}); "${count}", then ${info.words.site} over ${info.words.owner}, then "${three.note}"` : problems.join('; '),
  );
  const wrong = frames.filter((frame) => frame.lines >= 1 && frame.readout !== TITLE);
  add(
    'the readout',
    wrong.length === 0 && frames.some((frame) => frame.lines >= 1),
    wrong.length === 0
      ? `titled "${TITLE}" on every frame with a line up`
      : `${plural(wrong.length, 'frame')} with a line up and the readout ${wrong[0].readout === null ? 'not on show' : `titled "${wrong[0].readout}"`} (first ${num(wrong[0].clock)} s in)`,
  );
}

function print(name, title, checks) {
  console.log(`\n${name}  ${title}`);
  const width = Math.max(...checks.map((check) => check.name.length)) + 2;
  for (const check of checks) {
    const mark = check.ok === true ? 'ok  ' : check.ok === false ? 'FAIL' : '--  ';
    console.log(`  ${mark}  ${check.name.padEnd(width)}${check.text}`);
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
  console.error('finale.mjs: give the server to drive with --url (there is no default, so that a test never lands on a server that is on show)');
  process.exit(2);
}
let parsedUrl;
try {
  parsedUrl = new URL(baseUrl);
} catch {
  console.error(`finale.mjs: "${baseUrl}" is not a URL`);
  process.exit(2);
}
if (parsedUrl.port === '5173') {
  console.error('finale.mjs: port 5173 is the preview that is on show. Start a server of its own (OUTPOST_PORT=5191 npm run dev:test) and give that');
  process.exit(2);
}
const only = arg('only', RUNS.join(',')).split(',').map((name) => name.trim()).filter(Boolean);
const tier = arg('quality', 'high');
const [viewWidth, viewHeight] = arg('size', '1280x720').split('x').map(Number);
const out = arg('out', null);
const timeout = Number(arg('timeout', '90000'));

for (const name of only) {
  if (!RUNS.includes(name)) {
    console.error(`finale.mjs: unknown run "${name}" (${RUNS.join(', ')})`);
    process.exit(2);
  }
}
if (!['high', 'medium', 'low'].includes(tier)) {
  console.error(`finale.mjs: unknown quality "${tier}" (high, medium or low)`);
  process.exit(2);
}
if (!Number.isFinite(viewWidth) || !Number.isFinite(viewHeight) || viewWidth < LIMITS.drag + 200) {
  console.error(`finale.mjs: --size takes WxH, at least ${LIMITS.drag + 200} wide (the view is dragged ${LIMITS.drag} px)`);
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

/** Wait until the finale is playing (or is not): true if it came to that within `ms`. */
const untilPlaying = (page, playing, ms) =>
  page
    .waitForFunction(({ id, playing: wanted }) => window.__zemanister.systems[id].debug.playing === wanted, { id: FINALE_ID, playing }, { timeout: ms, polling: 'raf' })
    .then(
      () => true,
      () => false,
    );
/** Wait until the finale's clock has reached `clock` while it plays. */
const untilClock = (page, clock, ms) =>
  page
    .waitForFunction(({ id, clock: wanted }) => {
      const finale = window.__zemanister.systems[id].debug;
      return finale.playing && finale.clock >= wanted;
    }, { id: FINALE_ID, clock }, { timeout: ms, polling: 'raf' })
    .then(
      () => true,
      () => false,
    );
const mark = (page, name) => page.evaluate((label) => window.__finale.mark(label), name);
/** Bring the rover to a stand on its service brakes and hand the controls back (see STOP): where it stands, and whether it does. */
const toAStand = (page) => within(page.evaluate(finaleStop, STOP), STOP.wait + 10000, 'bringing the rover to a stand');
/** Let the lights go and wait for the show to be over: between two parts of a run. */
const letGo = async (page) => {
  await page.evaluate((id) => window.__zemanister.systems[id].debug.leave(), FINALE_ID);
  return untilPlaying(page, false, 5000);
};
/** Why the finale is not playing, as far as the page can say. */
const standing = (page) =>
  page.evaluate((id) => {
    const zemanister = window.__zemanister;
    const state = zemanister.state();
    const finale = zemanister.systems[id].debug;
    return `zone ${state.zone}, ${state.passport.stamps.length} stamps, finale played ${state.passport.finalePlayed}, placed ${finale.placed.toFixed(1)} s ago, weightless ${state.rover.weightless}, activity ${state.activity ? state.activity.id : 'none'}, cinematic ${state.cinematic}`;
  }, FINALE_ID);

/* ------------------------------------------------------------- the runs */

/** Checks 1 to 3: it starts by itself, is played and not shown, the controls are the visitor's, and the show is whole. */
async function runPlayed(page, info) {
  const checks = [];
  const add = (name, ok, text) => checks.push({ name, ok, text });
  add('mode', info.mode === 'played', `debug.mode is '${info.mode}'`);
  await page.evaluate(finaleWatch, WATCH);
  await page.evaluate(() => {
    window.__zemanister.passport.grant('all');
    window.__finale.mark('granted');
  });
  const began = await untilPlaying(page, true, (LIMITS.byItself + 4) * 1000);
  if (!began) {
    add('plays by itself', false, `not playing ${LIMITS.byItself + 4} s after every stamp was granted (${await standing(page)})`);
    return { checks, log: await page.evaluate(() => window.__finale.stop()) };
  }

  // The controls are the visitor's: the rover drives, the view turns, the lights come along.
  const from = await page.evaluate(() => {
    const zemanister = window.__zemanister;
    const p = zemanister.ctx.rover.position;
    zemanister.drive({ throttle: 1, steer: 0, brake: false, boost: false });
    window.__finale.mark('drive');
    return [p.x, p.z];
  });
  await page.waitForTimeout(LIMITS.driven * 1000);
  // The throttle is let go and the brakes go on, as a visitor's do who stays to watch: let go
  // at this speed the rover would roll on down the pier and out from under the lights (STOP).
  const coast = await page.evaluate(() => {
    const zemanister = window.__zemanister;
    const p = zemanister.ctx.rover.position;
    zemanister.drive({ throttle: -1, steer: 0, brake: false, boost: false });
    window.__finale.mark('coast');
    return { at: [p.x, p.z], yaw: zemanister.ctx.cameraRig.yaw };
  });
  const coastAt = Date.now();
  // The view is dragged while the rover is still under way, two seconds or so from its stand.
  const dragY = Math.round(viewHeight * 0.62);
  const dragX = Math.round((viewWidth - LIMITS.drag) / 2);
  await page.mouse.move(dragX, dragY);
  await page.mouse.down();
  await page.mouse.move(dragX + LIMITS.drag, dragY, { steps: 15 });
  await page.waitForTimeout(150);
  const yaw = await page.evaluate(() => window.__zemanister.ctx.cameraRig.yaw);
  await page.mouse.up();
  const stood = await toAStand(page);
  await page.waitForTimeout(Math.max(0, LIMITS.settle * 1000 - (Date.now() - coastAt)));
  const follow = await page.evaluate((id) => {
    const zemanister = window.__zemanister;
    const finale = zemanister.systems[id].debug;
    const p = zemanister.ctx.rover.position;
    return { gap: Math.hypot(finale.ring.x - p.x, finale.ring.z - p.z), playing: finale.playing, clock: finale.clock };
  }, FINALE_ID);

  const over = await untilPlaying(page, false, 25000);
  await page.waitForTimeout(1500);
  const after = await page.evaluate((id) => {
    const zemanister = window.__zemanister;
    return { passport: zemanister.state().passport, rest: zemanister.systems[id].debug.rest };
  }, FINALE_ID);
  const log = await page.evaluate(() => window.__finale.stop());

  const show = showFrom(log.frames, markAt(log, 'granted'));
  if (!show) {
    add('plays by itself', false, 'the watch never saw it playing');
    return { checks, log };
  }
  const frames = log.frames.slice(show.first, show.last + 1);
  const start = log.frames[show.first].t;
  const waited = start - markAt(log, 'granted');
  add('plays by itself', waited <= LIMITS.byItself, `${num(waited)} s after every stamp was granted (limit ${LIMITS.byItself}); the rover had been placed ${num(log.frames[show.first].placed)} s`);
  judgeUntouched(add, log, show);

  const moved = distance(from, coast.at);
  add('the rover drives', moved > LIMITS.moved, `${num(moved)} m in ${LIMITS.driven} s of full throttle while it played (more than ${LIMITS.moved})`);
  const turned = Math.abs(wrapAngle(yaw - coast.yaw));
  add('the view turns', turned > LIMITS.turned, `a ${LIMITS.drag} px drag turned it ${num(turned)} rad (more than ${LIMITS.turned})`);
  // The ring is read with the rover at a stand, and only if the drive kept it under the lights.
  let furthest = 0;
  for (const frame of frames) furthest = Math.max(furthest, distance(frame.rover, [info.station.x, info.station.z]));
  const braked = stood.stopped
    ? `braked to a stand ${num(distance(from, stood.at))} m from where it set off`
    : `still doing ${num(stood.speed)} m/s when its brakes were given up (${STOP.wait / 1000} s)`;
  add(
    'the lights follow',
    furthest <= REACH.leave && follow.playing && follow.gap <= LIMITS.follows,
    furthest > REACH.leave
      ? `could not be judged: the rover got ${num(furthest)} m from the station's middle while the show was up, past where the lights are let go (${REACH.leave}); it was ${braked}`
      : follow.playing
        ? `${LIMITS.settle} s after the drive the ring's middle is ${num(follow.gap)} m from the rover (limit ${LIMITS.follows}), which was ${braked}`
        : 'the show was over before the ring could be read',
  );

  const up = frames.find((frame) => frame.clock >= ALL_UP);
  add('every light', !!up && up.up === COUNT, up ? `${up.up} of ${COUNT} at their height ${num(up.clock)} s in (the last is due at ${num(ALL_UP)})` : `the show never reached ${num(ALL_UP)} s`);
  const tones = log.tones.filter((tone) => tone.t >= start - 0.05 && tone.degree >= 10 && tone.degree < 10 + COUNT);
  const scale = tones.every((tone, i) => tone.degree === 10 + i);
  add(
    'every note',
    !!up && up.notes === COUNT && (!log.audio || (tones.length === COUNT && scale && log.chords === 1)),
    `${up ? up.notes : 0} lights sounded by then${log.audio ? `; the audio was asked for ${plural(tones.length, 'note')}${scale ? ', one a degree up the scale' : ', NOT in order'}, and ${plural(log.chords, 'chord')}` : '; no audio was built, so what it was asked could not be counted'}`,
  );
  judgeCard(add, log, show, info, after.passport.stamps.length);

  const lasted = show.after < 0 ? Infinity : log.frames[show.after].t - start;
  add('over', over && lasted <= LIMITS.overBy, over ? `${num(lasted)} s after it began (limit ${LIMITS.overBy}); its own clock last read ${num(frames[frames.length - 1].clock)} s` : `still playing 25 s on (${await standing(page)})`);

  const end = show.after < 0 ? Infinity : log.frames[show.after].t;
  const notice = log.notices.find((entry) => entry.text === AGAIN);
  const tail = show.after < 0 ? [] : log.frames.slice(show.after);
  const stayed = tail.filter((frame) => frame.readout === TITLE && frame.t > end + 0.2);
  const problems = [];
  if (!after.passport.finalePlayed) problems.push('the passport does not say the finale was played');
  if (!notice) problems.push(`the notice "${AGAIN}" never came`);
  else if (notice.t < end - 0.05) problems.push(`the notice about the pad came ${num(end - notice.t)} s before the end`);
  if (stayed.length > 0) problems.push(`the readout was still up ${num(stayed[stayed.length - 1].t - end)} s after the end`);
  if (after.rest !== null) problems.push(`the view is still asked to rest at ${after.rest}`);
  const rested = frames.filter((frame) => frame.clock < SHOW.leave && frame.rest !== ROUND.rest);
  if (rested.length > 0) problems.push(`the view was not given its rest (${ROUND.rest}) on ${plural(rested.length, 'frame')} of the show`);
  add('afterwards', problems.length === 0, problems.length === 0 ? `the passport has it as played, the notice about the pad came ${num(notice.t - end)} s after the end, the readout and the view's rest are gone` : problems.join('; '));

  let nearest = Infinity;
  let nearestAt = 0;
  for (const frame of frames) {
    if (frame.near !== null && frame.near < nearest) {
      nearest = frame.near;
      nearestAt = frame.clock;
    }
  }
  add(
    'clear of the lens',
    Number.isFinite(nearest) && nearest >= LIMITS.lens,
    Number.isFinite(nearest) ? `the nearest drawn light came within ${num(nearest)} m of the lens, ${num(nearestAt)} s in (limit ${LIMITS.lens})` : 'no light was ever drawn',
  );
  return { checks, log };
}

/** Check 4, and the played half of check 8: the pad, driving on, another world; and what the lights cost. */
async function runLeft(page, info) {
  const checks = [];
  const add = (name, ok, text) => checks.push({ name, ok, text });
  let cost = null;
  await page.evaluate(finaleWatch, WATCH);
  await page.evaluate(() => window.__zemanister.passport.grant('all'));

  /* The pad: it plays, and while the lights are up it lets them go. */
  await page.evaluate((pad) => window.__zemanister.teleport({ x: pad.x, z: pad.z, heading: 0 }), info.pad);
  const focused = await page
    .waitForFunction((id) => window.__zemanister.ctx.interactions.focused?.id === id, FINALE_ID, { timeout: 6000, polling: 'raf' })
    .then(
      () => true,
      () => false,
    );
  if (!focused) {
    add('the pad', false, `standing on it (${num(info.pad.x)}, ${num(info.pad.z)}) with every stamp held did not put it in focus (${await standing(page)})`);
  } else {
    const first = await page.evaluate((id) => {
      const zemanister = window.__zemanister;
      const label = document.querySelector('.card-go-label');
      const before = { prompt: zemanister.ctx.interactions.focused.prompt, label: label ? label.textContent : null };
      window.__finale.mark('pad');
      zemanister.ctx.events.emit('action:interact');
      return { ...before, playing: zemanister.systems[id].debug.playing };
    }, FINALE_ID);
    await page.waitForTimeout(2000);
    const second = await page.evaluate((id) => {
      const zemanister = window.__zemanister;
      const finale = zemanister.systems[id].debug;
      const item = zemanister.ctx.interactions.focused;
      const label = document.querySelector('.card-go-label');
      const up = { prompt: item && item.id === id ? item.prompt : null, label: label ? label.textContent : null, clock: finale.clock, playing: finale.playing };
      window.__finale.mark('pad again');
      zemanister.ctx.events.emit('action:interact');
      return up;
    }, FINALE_ID);
    const gone = await untilPlaying(page, false, 5000);
    await page.waitForTimeout(400);
    const last = await page.evaluate((id) => {
      const zemanister = window.__zemanister;
      const item = zemanister.ctx.interactions.focused;
      const readout = document.querySelector('.readout');
      return { prompt: item && item.id === id ? item.prompt : null, readout: !!readout && readout.classList.contains('is-on'), rest: zemanister.systems[id].debug.rest };
    }, FINALE_ID);
    const frames = await page.evaluate(() => window.__finale.log.frames.map((frame) => ({ t: frame.t, playing: frame.playing })));
    const pressed = await page.evaluate(() => window.__finale.log.marks.find((entry) => entry.name === 'pad again').t);
    const off = frames.find((frame) => frame.t >= pressed && !frame.playing);
    const took = off ? off.t - pressed : Infinity;
    const problems = [];
    if (first.prompt !== PROMPT.play) problems.push(`before the show its prompt read "${first.prompt}" (expected "${PROMPT.play}")`);
    if (!first.playing) problems.push('using it did not start the show');
    if (second.prompt !== PROMPT.leave) problems.push(`while the lights were up its prompt read "${second.prompt}" (expected "${PROMPT.leave}")`);
    if (second.label !== null && second.label !== PROMPT.leave) problems.push(`the card on screen still said "${second.label}"`);
    if (!second.playing || second.clock >= SHOW.leave) problems.push(`the show was ${second.playing ? `${num(second.clock)} s in, leaving by itself` : 'not playing'} when the pad was used again`);
    if (!gone || took > LIMITS.letGo) problems.push(gone ? `the show was over ${num(took)} s after the pad was used again (limit ${LIMITS.letGo})` : 'the show went on after the pad was used again');
    if (last.prompt !== PROMPT.play) problems.push(`after the show its prompt read "${last.prompt}"`);
    if (last.readout) problems.push('the readout stayed up');
    if (last.rest !== null) problems.push(`the view is still asked to rest at ${last.rest}`);
    add('the pad', problems.length === 0, problems.length === 0 ? `"${first.prompt}" started it; "${second.prompt}" ${num(second.clock)} s in ended it in ${num(took)} s (limit ${LIMITS.letGo}); the prompt, the readout and the view's rest are back` : problems.join('; '));
  }
  await letGo(page);

  /* Driving on: down the pier, past where the lights are let go. */
  await page.evaluate((station) => window.__zemanister.teleport({ x: station.x, z: station.z - 22, heading: 0 }), info.station);
  await page.waitForTimeout(500);
  const drove = await page.evaluate((id) => {
    const zemanister = window.__zemanister;
    const started = zemanister.systems[id].debug.play();
    window.__finale.mark('drive away');
    if (started) zemanister.drive({ throttle: 1, steer: 0, brake: false, boost: false });
    return started;
  }, FINALE_ID);
  if (!drove) {
    add('driven away', false, `it would not play from the deck north of the pad (${await standing(page)})`);
  } else {
    const gone = await untilPlaying(page, false, 16000);
    await page.evaluate(() => window.__zemanister.drive({ throttle: 0, steer: 0, brake: true, boost: false }));
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__zemanister.drive(null));
    const record = await page.evaluate(() => ({
      from: window.__finale.log.marks.find((entry) => entry.name === 'drive away').t,
      frames: window.__finale.log.frames.map((frame) => ({ t: frame.t, playing: frame.playing, clock: frame.clock, rover: frame.rover })),
    }));
    const station = [info.station.x, info.station.z];
    const frames = record.frames.filter((frame) => frame.t >= record.from);
    const past = frames.findIndex((frame) => distance(frame.rover, station) > REACH.leave);
    let furthest = 0;
    for (const frame of frames) furthest = Math.max(furthest, distance(frame.rover, station));
    if (past < 0) {
      add('driven away', false, `the rover never got ${REACH.leave} m from the station's middle (${num(furthest)} m at most): ${gone ? 'the show ended first' : 'the show went on'}`);
    } else if (!frames[past].playing || frames[past].clock >= SHOW.leave - 0.2) {
      add('driven away', false, `could not be judged: the rover passed ${REACH.leave} m ${frames[past].playing ? `${num(frames[past].clock)} s in, when the lights were leaving by themselves` : 'after the show was over'}`);
    } else {
      const off = frames.slice(past).find((frame) => !frame.playing);
      const took = off ? off.t - frames[past].t : Infinity;
      const there = off ? distance(off.rover, station) : furthest;
      add(
        'driven away',
        took <= LIMITS.letGo,
        off
          ? `past ${REACH.leave} m ${num(frames[past].clock)} s in; over ${num(took)} s later (limit ${LIMITS.letGo}), with the rover ${num(there)} m out${there >= REACH.asleep ? ` (put out at ${REACH.asleep} m, short of where the place sleeps, not let go)` : ''}`
          : `past ${REACH.leave} m ${num(frames[past].clock)} s in, and the show went on`,
      );
    }
  }
  await letGo(page);

  /* What the lights cost, from a view of this script's own: with them up and with them hidden. (And, not judged, the same view just after they have gone.) */
  await page.evaluate(() => window.__zemanister.teleport('horizon'));
  await page.waitForTimeout(600);
  const again = await page.evaluate((id) => window.__zemanister.systems[id].debug.play(), FINALE_ID);
  if (again && (await untilClock(page, ALL_UP + 0.5, 12000))) {
    cost = await within(page.evaluate(finaleCalls, { ...COST, hide: true }), 60000, 'reading the draw calls');
    await letGo(page);
    await page.waitForTimeout(300);
    const after = await within(page.evaluate(finaleCalls, { ...COST, hide: false }), 60000, 'reading the draw calls');
    cost = { ...cost, after: after.up, off: Math.max(cost.off ?? 0, after.off) };
  }
  await letGo(page);

  /* Another world: gone on the frame the rover stands there. */
  await page.waitForTimeout(600);
  const once = await page.evaluate((id) => window.__zemanister.systems[id].debug.play(), FINALE_ID);
  if (!once) {
    add('another world', false, `it would not play from the spawn (${await standing(page)})`);
  } else {
    await page.waitForTimeout(2000);
    const there = await within(
      page.evaluate(async (id) => {
        const zemanister = window.__zemanister;
        const finale = zemanister.systems[id].debug;
        const was = { playing: finale.playing, lines: finale.lines };
        const went = await zemanister.teleport('landing');
        const readout = document.querySelector('.readout');
        return { was, went, world: zemanister.state().world, playing: finale.playing, readout: !!readout && readout.classList.contains('is-on'), rest: finale.rest };
      }, FINALE_ID),
      30000,
      'the trip to the Moon',
    );
    const problems = [];
    if (!there.was.playing || there.was.lines < 1) problems.push('the show was not up with a line of its card when the rover was taken');
    if (!there.went || there.world !== 'moon') problems.push(`the rover did not get to the Moon (it stands on ${there.world})`);
    if (there.playing) problems.push('still playing');
    if (there.readout) problems.push('the readout is still up');
    if (there.rest !== null) problems.push(`the view is still asked to rest at ${there.rest}`);
    add('another world', problems.length === 0, problems.length === 0 ? 'put on the Moon with the lights up: not playing, the readout gone and no rest asked of the view, at once' : problems.join('; '));
  }
  return { checks, cost, log: await page.evaluate(() => window.__finale.stop()) };
}

/** Check 5: where it must not start by itself. */
async function runHeld(page, info) {
  const checks = [];
  const add = (name, ok, text) => checks.push({ name, ok, text });
  await page.evaluate(finaleWatch, WATCH);
  /** Frames from a mark on, as far as the watch has got. */
  const since = (name) =>
    page.evaluate((label) => {
      const log = window.__finale.log;
      const from = log.marks.find((entry) => entry.name === label).t;
      return log.frames.filter((frame) => frame.t >= from).map((frame) => ({ t: frame.t - from, playing: frame.playing, placed: frame.placed, rover: frame.rover, weightless: frame.weightless }));
    }, name);
  /** The hold is gone: it must start now, or the hold proved nothing. Then the lights are let go for the next part. */
  const mustStart = async (name, text) => {
    const started = await untilPlaying(page, true, (LEAD + 4) * 1000);
    if (!started) add(name, false, `${text}, and it did not start within ${LEAD + 4} s once that was over: the wait proved nothing (${await standing(page)})`);
    await letGo(page);
    return started;
  };

  /*
   * Not on top of an arrival: placed, driven off the spot at once, and still not before six
   * seconds. The drive ends on the brakes (STOP): let go, the rover rolls off the station
   * before the six seconds are up, and off the station the finale does not start at all. The
   * two parts after this one find it where this one leaves it, on the station.
   */
  await page.evaluate(async () => {
    const zemanister = window.__zemanister;
    zemanister.passport.grant('all');
    await zemanister.teleport('horizon');
    window.__finale.mark('placed');
    zemanister.drive({ throttle: 1, steer: 0, brake: false, boost: false });
  });
  await page.waitForTimeout(1200);
  const stood = await toAStand(page);
  const arrived = await untilPlaying(page, true, (ARRIVAL.latest + 5) * 1000);
  {
    const frames = await since('placed');
    const first = frames.find((frame) => frame.playing);
    // How far the rover was from where it was put, when the show began (or at the last frame seen).
    const then = first ?? frames[frames.length - 1];
    const drove = then ? distance(frames[0].rover, then.rover) : 0;
    if (!arrived || !first) {
      add(
        'not on arrival',
        false,
        `it never started after the rover was placed, driven ${num(drove)} m and ${stood.stopped ? 'braked to a stand' : `braked for ${num(stood.took)} s, which left it doing ${num(stood.speed)} m/s`} (${await standing(page)})`,
      );
    } else {
      add(
        'not on arrival',
        first.placed >= ARRIVAL.rest - 0.02 && drove >= ARRIVAL.moved,
        `started ${num(first.placed)} s after the rover was placed (not before ${ARRIVAL.rest}), ${num(first.t)} s by the wall clock, the rover ${num(drove)} m from where it was put${drove < ARRIVAL.moved ? ` (it has to have driven ${ARRIVAL.moved} m for this to be the six seconds' doing)` : ''}`,
      );
    }
  }
  await letGo(page);

  /* Not while the rover is adrift (as after a docking). */
  await page.evaluate(() => {
    const zemanister = window.__zemanister;
    zemanister.passport.reset();
    zemanister.ctx.rover.setWeightless({});
    zemanister.passport.grant('all');
    window.__finale.mark('adrift');
  });
  await page.waitForTimeout((LEAD + 4.4) * 1000);
  {
    const frames = await since('adrift');
    const zone = await page.evaluate(() => window.__zemanister.state().zone);
    const began = frames.find((frame) => frame.playing);
    const afloat = frames.every((frame) => frame.weightless);
    await page.evaluate(() => {
      window.__zemanister.ctx.rover.setWeightless(null);
    });
    if (began) add('not while adrift', false, `it started ${num(began.t)} s after the stamps, with the rover weightless`);
    else if (!afloat || zone !== 'horizon') add('not while adrift', false, `could not be judged: the rover ${afloat ? `drifted off the station (zone ${zone})` : 'did not stay weightless'}`);
    else if (await mustStart('not while adrift', `it did not start in ${num(LEAD + 4.4)} s with the rover weightless on the station`)) {
      add('not while adrift', true, `${num(LEAD + 4.4)} s weightless on the station with every stamp held: it did not start; it did once the rover stood again`);
    }
  }

  /* Not during a run. */
  if (!info.activity) {
    add('not during a run', false, 'could not be judged: the black hole has no activity to start');
  } else {
    await page.evaluate((activity) => {
      const zemanister = window.__zemanister;
      zemanister.passport.reset();
      zemanister.ctx.activities.start(activity, { countdown: 0 });
      zemanister.passport.grant('all');
      window.__finale.mark('run');
    }, info.activity);
    await page.waitForTimeout((LEAD + 4.4) * 1000);
    const frames = await since('run');
    const now = await page.evaluate(() => {
      const state = window.__zemanister.state();
      return { zone: state.zone, activity: state.activity ? state.activity.id : null };
    });
    const began = frames.find((frame) => frame.playing);
    await page.evaluate(() => window.__zemanister.ctx.activities.cancel('finale.mjs'));
    if (began) add('not during a run', false, `it started ${num(began.t)} s after the stamps, with "${info.activity}" running`);
    else if (now.activity !== info.activity || now.zone !== 'horizon') add('not during a run', false, `could not be judged: ${now.activity !== info.activity ? `the run ended by itself (now ${now.activity ?? 'none'})` : `the rover left the station (zone ${now.zone})`}`);
    else if (await mustStart('not during a run', `it did not start in ${num(LEAD + 4.4)} s with "${info.activity}" running`)) {
      add('not during a run', true, `${num(LEAD + 4.4)} s with "${info.activity}" running and every stamp held: it did not start; it did once the run was cancelled`);
    }
  }

  /* Not off the station: where the wormhole's far mouth lets a rover out. */
  const out = await page.evaluate(
    async ({ center, mouth }) => {
      const zemanister = window.__zemanister;
      const a = (mouth.bearing * Math.PI) / 180;
      const x = center[0] + Math.sin(a) * mouth.out;
      const z = center[1] - Math.cos(a) * mouth.out;
      zemanister.passport.reset();
      const went = await zemanister.teleport({ x, z, heading: Math.PI - a });
      zemanister.passport.grant('all');
      window.__finale.mark('mouth');
      return { went, x, z, passage: !!zemanister.systems['blackhole:wormhole'] };
    },
    { center: info.center, mouth: MOUTH },
  );
  await page.waitForTimeout((ARRIVAL.latest + 2) * 1000);
  {
    const frames = await since('mouth');
    const state = await page.evaluate(() => {
      const s = window.__zemanister.state();
      return { zone: s.zone, world: s.world, at: s.rover.position };
    });
    const began = frames.find((frame) => frame.playing);
    const far = distance([state.at[0], state.at[2]], [info.station.x, info.station.z]);
    const note = out.passage ? ' (the passage itself is scripts/wormhole.mjs, check 4)' : ' (the wormhole is not wired in this build: the rover was put there)';
    if (began) add('not off the station', false, `it started ${num(began.t)} s after the rover was put where the far mouth lets it out, ${num(far)} m from the station's middle`);
    else if (!out.went || state.world !== 'blackhole' || state.zone === 'horizon') add('not off the station', false, `could not be judged: the rover is ${state.world === 'blackhole' ? `in zone ${state.zone}` : `on ${state.world}`}, not where the far mouth lets it out`);
    else add('not off the station', true, `${ARRIVAL.latest + 2} s where the far mouth lets a rover out, ${num(far)} m from the station's middle, with every stamp held: it did not start${note}`);
  }
  return { checks, log: await page.evaluate(() => window.__finale.stop()) };
}

/** Check 6: the still version. */
async function runReduced(page, info) {
  const checks = [];
  const add = (name, ok, text) => checks.push({ name, ok, text });
  add('mode', info.mode === 'played' && info.reduced, `debug.mode is '${info.mode}', reduced motion ${info.reduced ? 'on' : 'OFF (motion=reduced was not taken)'}`);
  await page.evaluate(finaleWatch, WATCH);
  await page.evaluate(() => {
    window.__zemanister.passport.grant('all');
    window.__finale.mark('granted');
  });
  const began = await untilPlaying(page, true, (LIMITS.byItself + 4) * 1000);
  if (!began) {
    add('plays by itself', false, `not playing ${LIMITS.byItself + 4} s after every stamp was granted (${await standing(page)})`);
    return { checks, log: await page.evaluate(() => window.__finale.stop()) };
  }
  // Driven meanwhile: nothing of the show may come along. (A short drive, and braked to a stand
  // (STOP): the view stays inside the ring, so that no light is hidden for being by the lens.
  // On the handbrake the rover rolled on down the pier, to within 19 m of where a still show
  // is put out.)
  await page.evaluate(() => window.__zemanister.drive({ throttle: 1, steer: 0, brake: false, boost: false }));
  await page.waitForTimeout(1200);
  await toAStand(page);
  const over = await untilPlaying(page, false, 25000);
  await page.waitForTimeout(600);
  const held = await page.evaluate(() => window.__zemanister.state().passport.stamps.length);
  const log = await page.evaluate(() => window.__finale.stop());

  const show = showFrom(log.frames, markAt(log, 'granted'));
  if (!show) {
    add('plays by itself', false, 'the watch never saw it playing');
    return { checks, log };
  }
  const frames = log.frames.slice(show.first, show.last + 1);
  const start = log.frames[show.first].t;
  add('plays by itself', start - markAt(log, 'granted') <= LIMITS.byItself, `${num(start - markAt(log, 'granted'))} s after every stamp was granted (limit ${LIMITS.byItself})`);
  judgeUntouched(add, log, show);

  let shift = 0;
  let strayed = 0;
  for (const frame of frames) {
    shift = Math.max(shift, frame.shift);
    strayed = Math.max(strayed, distance(frame.ring, frames[0].ring));
  }
  const drove = distance(frames[0].rover, frames[frames.length - 1].rover);
  const lit = frames.find((frame) => frame.clock >= SHOW.first + (COUNT - 1) * SHOW.stagger + 0.1);
  const problems = [];
  if (shift > 1e-6) problems.push(`a light moved ${shift.toExponential(2)} m between two frames`);
  if (strayed > 1e-6) problems.push(`the ring's middle went ${num(strayed)} m from where it began`);
  if (drove < ARRIVAL.moved) problems.push(`the rover only made ${num(drove)} m meanwhile: that nothing follows was not put to the test`);
  if (!lit || lit.drawn !== COUNT) problems.push(lit ? `${lit.drawn} of ${COUNT} lights were on ${num(lit.clock)} s in` : 'the show ended before every light was due');
  add('reduced motion', problems.length === 0, problems.length === 0 ? `no light moved on any of ${frames.length} frames and the ring stayed where it began, while the rover drove ${num(drove)} m; all ${COUNT} came on` : problems.join('; '));
  judgeCard(add, log, show, info, held);
  const lasted = show.after < 0 ? Infinity : log.frames[show.after].t - start;
  add('over', over && lasted <= LIMITS.overBy, over ? `${num(lasted)} s after it began (limit ${LIMITS.overBy})` : `still playing 25 s on (${await standing(page)})`);
  return { checks, log };
}

/** Check 7, and the directed half of check 8: the finale as a cinematic, behind its parameter. */
async function runDirected(page, info) {
  const checks = [];
  const add = (name, ok, text) => checks.push({ name, ok, text });
  let cost = null;
  add('mode', info.mode === 'directed', `debug.mode is '${info.mode}' with finale=directed`);
  await page.evaluate(finaleWatch, WATCH);
  await page.evaluate(() => {
    window.__zemanister.passport.grant('all');
    window.__finale.mark('granted');
  });
  const began = await untilPlaying(page, true, (LIMITS.byItself + 4) * 1000);
  if (!began) {
    add('directed', false, `not playing ${LIMITS.byItself + 4} s after every stamp was granted (${await standing(page)})`);
    return { checks, cost, log: await page.evaluate(() => window.__finale.stop()) };
  }
  // What the lights cost, as in `left`: with them up and with them hidden, while the show is on.
  if (await untilClock(page, ALL_UP + 0.5, 12000)) {
    cost = await within(page.evaluate(finaleCalls, { ...COST, hide: true }), 60000, 'reading the draw calls');
  }
  // The third caption, then the skip. (False: the show was over before it came to that.)
  const inTime = await untilClock(page, LINE_AT[2] + 0.2, 12000);
  await mark(page, 'skip');
  await page.evaluate(() => window.__zemanister.ctx.events.emit('cine:skip'));
  const over = await untilPlaying(page, false, 5000);
  await page.waitForTimeout(300);
  if (cost) {
    // Not judged: the same view once the cinematic is over, when what it kept out of the picture is back.
    const after = await within(page.evaluate(finaleCalls, { ...COST, hide: false }), 60000, 'reading the draw calls');
    cost = { ...cost, after: after.up, off: Math.max(cost.off ?? 0, after.off) };
  }
  await page.waitForTimeout(1500);
  const log = await page.evaluate(() => window.__finale.stop());

  const show = showFrom(log.frames, markAt(log, 'granted'));
  if (!show) {
    add('directed', false, 'the watch never saw it playing');
    return { checks, cost, log };
  }
  // The interface takes a moment to bring its bars in: judged from half a second into the show.
  const frames = log.frames.slice(show.first, show.last + 1).filter((frame) => frame.clock >= 0.5);
  const start = log.frames[show.first].t;
  const problems = [];
  for (const [key, text] of [
    ['cinematic', 'state.cinematic was not set'],
    ['bars', '#ui did not carry data-cine (no bars)'],
    ['skip', 'the Skip button was not shown'],
    ['scripted', 'the view was not scripted'],
    ['held', 'the rover was not held'],
  ]) {
    const bad = frames.filter((frame) => !frame[key]);
    if (bad.length > 0) problems.push(`${text} on ${plural(bad.length, 'frame')} of ${frames.length}`);
  }
  const captions = log.captions.filter((entry) => entry.t >= start - 0.05 && entry.text !== '').map((entry) => entry.text);
  const wanted = [TITLE, info.words.owner, info.words.headline];
  if (captions.length !== 3 || captions.some((text, i) => text !== wanted[i])) problems.push(`its captions were ${captions.length === 0 ? 'none' : captions.map((text) => `"${text}"`).join(', ')} (expected ${wanted.map((text) => `"${text}"`).join(', ')})`);
  if (!log.cines.some((entry) => entry.type === 'cine:begin' && entry.id === FINALE_ID)) problems.push("it sent no 'cine:begin'");
  const ended = log.cines.find((entry) => entry.type === 'cine:end' && entry.id === FINALE_ID);
  if (!inTime) problems.push('the skip could not be judged: the show was over before its third caption was due (reading the draw calls took too long: run it again)');
  else if (!over || !ended) problems.push('the skip did not end it');
  else if (!ended.skipped) problems.push("its 'cine:end' did not say it was skipped");
  const last = log.frames[log.frames.length - 1];
  if (over && last) {
    const kept = TAKEN.filter(([key]) => last[key]).map(([, text]) => text);
    if (kept.length > 0) problems.push(`a second and a half after the skip: ${kept.join(', ')}`);
  }
  if (log.readouts.some((entry) => entry.t >= start - 0.05 && entry.cells.length > 0)) problems.push('it fed the readout as the played one does');
  add('directed', problems.length === 0, problems.length === 0 ? `a cinematic on ${frames.length} frames (bars, Skip, the rover held, one shot), its three captions under the picture, skipped ${num(markAt(log, 'skip') - start)} s in, and the game the visitor's again` : problems.join('; '));
  return { checks, cost, log };
}

const RUN = {
  played: { title: 'left to start by itself, driven and dragged while it plays', params: {}, run: runPlayed },
  left: { title: 'the pad used again, the rover driven on, the rover put on the Moon', params: {}, run: runLeft },
  held: { title: 'where it must not start by itself', params: {}, run: runHeld },
  reduced: { title: 'motion=reduced', params: { motion: 'reduced' }, run: runReduced },
  directed: { title: 'finale=directed', params: { finale: 'directed' }, run: runDirected },
};

console.log('[finale] Five runs, one browser at a time. Headless Chrome has no real GPU: what is judged is what the game and the interface say and where things are, not how it looks or sounds.');

const results = [];
const messages = [];
const costs = {};
let exitCode = 0;

for (const name of only) {
  const scene = RUN[name];
  const result = { name, checks: [], log: null };
  results.push(result);
  let browser = null;
  try {
    browser = await chromium.launch({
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
    const url = new URL(baseUrl);
    url.searchParams.set('autostart', '1');
    url.searchParams.set('mute', '1');
    url.searchParams.set('q', tier);
    url.searchParams.set('zone', 'horizon');
    // Each run says which finale it is after: neither parameter is carried over from the URL given.
    url.searchParams.delete('finale');
    url.searchParams.delete('motion');
    for (const [key, value] of Object.entries(scene.params)) url.searchParams.set(key, value);
    // A new context: empty storage, so no stamp is held and the finale is unplayed.
    const context = await browser.newContext({ viewport: { width: viewWidth, height: viewHeight }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const heard = [];
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') heard.push(`[${name}] [console.${message.type()}] ${message.text()}`);
    });
    page.on('pageerror', (error) => heard.push(`[${name}] [pageerror] ${error.stack || error.message}`));
    await page.goto(url.href, { waitUntil: 'load', timeout });
    await page.waitForFunction(() => window.__zemanister && window.__zemanister.ready === true, null, { timeout });
    await page.waitForTimeout(1500);

    const info = await within(page.evaluate(finaleArrive, { id: FINALE_ID, wait: timeout }), timeout * 2 + 30000, `${name}: getting ready`);
    if (info.failed) {
      result.checks.push({ name: 'the finale', ok: false, text: `not driven: ${info.failed}` });
    } else {
      const made = await within(scene.run(page, info), 300000, `${name}: the run`);
      result.checks = made.checks;
      result.log = made.log;
      if (made.cost) costs[name] = made.cost;
      // What the game says of itself, and what it left in the browser.
      const left = await page.evaluate(() => {
        const keys = [];
        for (let i = 0; i < window.localStorage.length; i++) keys.push(window.localStorage.key(i));
        return { failures: [...window.__zemanister.failures], old: keys.filter((key) => key !== null && key.startsWith('outpost.')) };
      });
      const thrown = heard.filter((line) => line.includes('[pageerror]') || (line.includes('[console.error]') && line.includes('[zemanister]')));
      const problems = [];
      if (left.failures.length > 0) problems.push(`the game recorded as failed: ${left.failures.join(', ')}`);
      if (thrown.length > 0) problems.push(`${plural(thrown.length, 'error')} of the page's or the game's own (below)`);
      if (left.old.length > 0) problems.push(`storage keys that begin with "outpost.": ${left.old.join(', ')}`);
      result.checks.push({ name: 'the game', ok: problems.length === 0, text: problems.length === 0 ? 'nothing recorded as failed, nothing thrown, no storage key under the old name' : problems.join('; ') });
    }
    messages.push(...heard);
    await context.close();
  } catch (error) {
    console.log(`[finale] ${name}: harness error: ${error.message}`);
    exitCode = 2;
  } finally {
    // Closed before the next is opened: one browser at a time.
    if (browser) await browser.close().catch(() => {});
  }
  if (result.checks.length > 0) print(name, scene.title, result.checks);
  if (result.checks.some((check) => check.ok === false)) exitCode = Math.max(exitCode, 1);
}

/* The cost: the played finale's lights against the directed one's (check 8). */
if (only.includes('left') && only.includes('directed')) {
  const played = costs.left;
  const directed = costs.directed;
  const checks = [];
  const unjudged = (text) => checks.push({ name: 'cost', ok: false, text: `could not be judged: ${text}` });
  if (!played || !directed) {
    unjudged(`the ${!played ? 'played' : 'directed'} finale's draw calls were not read (it did not play long enough)`);
  } else if (played.failed || directed.failed) {
    unjudged(played.failed ?? directed.failed);
  } else if (!played.whole || !directed.whole) {
    unjudged(`the ${!played.whole ? 'played' : 'directed'} finale's lights were not all up for as long as they were read`);
  } else if (played.off > 0.05 || directed.off > 0.05) {
    unjudged(`the view was not this script's own while the calls were read (the lens was ${num(Math.max(played.off, directed.off))} m from where it was put)`);
  } else if (played.lights <= 0 || directed.lights <= 0) {
    unjudged(`hiding the lights took no draw call away (${played.lights} played, ${directed.lights} directed): they were not in the picture`);
  } else {
    checks.push({
      name: 'cost',
      // The two shows have the same meshes: a halo for each world and one instanced mesh of hearts,
      // COUNT + 1 calls with every light in the picture. The directed shot is composed and may leave
      // one halo out of its frame (measured with twelve worlds: it read 12, the played view 13), so
      // the played finale is held to the whole set and not to whatever the other view happened to show.
      ok: played.lights <= Math.max(directed.lights, COUNT + 1),
      text: `the lights cost ${played.lights} draw calls played (${played.up} with them up, ${played.hidden} with them hidden) and ${directed.lights} directed (${directed.up}, ${directed.hidden}), the most of ${COST_FRAMES} frames each, on ${tier}; just after the show the same views drew ${played.after} and ${directed.after} (not judged: once a cinematic is over, what it kept out of the picture is back)`,
    });
  }
  print('cost', 'the played finale against the directed one', checks);
  results.push({ name: 'cost', checks, log: null });
  if (checks.some((check) => check.ok === false)) exitCode = Math.max(exitCode, 1);
} else {
  console.log('\ncost  not judged: it takes the runs `left` and `directed` both');
}

if (results.every((result) => result.checks.length === 0) && exitCode === 0) {
  console.log('[finale] nothing was run');
  exitCode = 2;
}
if (out) {
  mkdirSync(out, { recursive: true });
  const file = join(out, 'finale.json');
  writeFileSync(
    file,
    JSON.stringify({
      note: 'Every frame of every run as the watch sampled it, not rounded; t is seconds on the watch of that run.',
      url: baseUrl,
      quality: tier,
      limits: { ...LIMITS, drawn: DRAWN, upAt: UP_AT, lineSlack: LINE_SLACK, show: SHOW, allUp: ALL_UP, lineAt: LINE_AT, reach: REACH, arrival: ARRIVAL, lead: LEAD, stop: STOP },
      costs,
      runs: results,
      messages,
    }),
  );
  console.log(`[finale] wrote ${file}`);
}
if (messages.length) {
  console.log(`\n--- ${messages.length} console message(s) ---`);
  for (const message of messages.slice(0, 40)) console.log(message);
}
const failed = results.flatMap((result) => result.checks.filter((check) => check.ok === false).map((check) => `${result.name}: ${check.name}`));
console.log(`\n[finale] ${plural(results.filter((result) => result.checks.length > 0).length, 'run')} judged, ${plural(failed.length, 'expectation')} failed${failed.length ? `: ${failed.join('; ')}` : ''}`);
process.exit(exitCode);
