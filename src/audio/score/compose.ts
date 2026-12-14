/**
 * The COMPOSER of the score (audio/score.ts): it draws one bar at a time, at random inside
 * rules, into arrays that exist from the start. Pure: no audio, no clock; one small seeded
 * generator. Nothing is written down anywhere: a world's data holds ranges, densities and
 * timbres (contract/score.ts), and what is played is drawn here.
 *
 * NO MELODY, FIGURE OR RHYTHM OF ANY EXISTING WORK IS IN THIS FILE, and none may be added.
 * Every note comes out of one of these rules:
 *
 *  - THE STATIONS. The bass stands on a station (an offset from the world's root) for a
 *    number of bars drawn between the world's two; the next is any other; the third move at
 *    the latest goes home to 0.
 *  - THE PULSE. Hits in a bar go from the world's first number to its second by the stem's
 *    level, spread evenly over the bar (a Euclidean spread: arithmetic, nobody's rhythm), the
 *    first on the bar's first step. That one plays the station; any other plays the station
 *    (55%), its +3 (25%) or its octave (20%), whichever is clear of the bed's low notes
 *    (score/resolve.ts has worked that out). `loose` is the chance a hit lands a step late.
 *  - THE FIGURE. The chord is the station's note and alternate scale steps (+2, +3 …) up the
 *    span. Each bar draws a contour (rise, fall, arch, walk) and a start: the chord tone
 *    nearest to a note of the world's LANDING FIGURE moved by octaves into the span. The
 *    bar's first step always sounds; the other beats sound from a stem of 0.3; every other
 *    step sounds by chance, more with the stem; never the same note twice running.
 *  - THE MELODY: a walk along the world's landing figure (what is played on arriving there,
 *    this project's own and in the tree before the score). A phrase of 2 to `most` notes
 *    begins on a note of the figure drawn at random; each next note is the figure's NEIGHBOUR
 *    of the last, forward or back, turned round at the figure's two ends; each is moved by
 *    whole octaves into the melody's range (where two fit, the one nearer the last note). The
 *    first falls on a beat, each lasts 1 to 3 steps, the last is moved to the nearest tone of
 *    the station's chord; then bars of rest. A phrase never crosses a bar line. So every
 *    interval of the melody is an interval of the figure heard on landing.
 *  - NEVER THE SAME BAR TWICE RUNNING, NEVER THE SAME FOUR WITHIN SIXTY-FOUR, as a rule and
 *    not a likelihood, wherever the figure plays: a bar equal to the last one, or closing a
 *    window of four bars that is among the last 64 such windows, has its figure's contour and
 *    start drawn again, up to three times; then the start is moved up a chord tone at a time,
 *    which cannot equal the last bar (an open figure always sounds on the first step). If the
 *    whole chord is used up the bar stands and `repeats` counts it (not expected). Where no
 *    figure plays, a bar may equal the one before: a bass note once a bar is the same bar by
 *    design.
 *
 * RULES IT KEEPS. Whole degrees only. Nothing allocated in `planBar`: the two bars, the mask,
 * the phrase's gaps and the ring of 64 window hashes are fixed arrays. `plan` allocates, and
 * is for checks.
 *
 * DEBUG: `window.__zemanister.systems.audio.debug.score.plan(world, energy, bars, seed)` is
 * `plan` here: pure, the same seed gives the same bars, and it works muted and before the
 * start. `.seed(value)` restarts the live generator; `.repeats` is the live count.
 */
import { MAX_STEPS, type ResolvedScore } from './resolve';

/** A step on which a voice is silent. */
export const REST = -128;
/** Windows of four bars remembered. */
const WINDOWS = 64;
/** A stem under this places no notes. */
export const STEM_SILENT = 0.02;
/** From this stem on every beat of the figure sounds. */
const BEATS_FROM = 0.3;
/** Draws of a figure's contour and start before its start is moved by hand. */
const REDRAWS = 3;
const CONTOURS = 4;

/** One bar: for each voice the degree that starts on each step, or REST. */
export interface Bar {
  /** Index into the score's stations. */
  station: number;
  pulse: Int8Array;
  arp: Int8Array;
  lead: Int8Array;
  /** Chord tones the figure's start was moved up to keep the bar from repeating. */
  moved: number;
  /** The bass's stem was open when it was drawn. */
  pulsed: boolean;
}

function createBar(): Bar {
  return {
    station: 0,
    pulse: new Int8Array(MAX_STEPS).fill(REST),
    arp: new Int8Array(MAX_STEPS).fill(REST),
    lead: new Int8Array(MAX_STEPS).fill(REST),
    moved: 0,
    pulsed: false,
  };
}

/** Everything the composer remembers from bar to bar. */
export interface ComposeState {
  /** The generator's state (mulberry32). */
  seed: number;
  /** Bars drawn since the seed was set. */
  bars: number;
  station: number;
  /** Bars the station still stands, and moves made since the bass was last home. */
  left: number;
  moves: number;
  /** The figure's last note (REST: none yet). */
  arpLast: number;
  /** Bars of rest left before the melody's next phrase, and its last note (REST: none yet). */
  leadIdle: number;
  leadLast: number;
  /** The bar just drawn and the one before it; they change places every bar. */
  bar: Bar;
  last: Bar;
  /** Hashes of the last four bars, oldest first, and of the last 64 windows of four. */
  recent: Uint32Array;
  windows: Uint32Array;
  windowAt: number;
  windowCount: number;
  /** Bars that had to stand although they repeat. */
  repeats: number;
  /** Scratch: the steps on which the figure sounds, and the steps between a phrase's notes. */
  mask: Uint8Array;
  gaps: Uint8Array;
}

export function createComposer(seed: number): ComposeState {
  const state: ComposeState = {
    seed: 0,
    bars: 0,
    station: 0,
    left: 0,
    moves: 0,
    arpLast: REST,
    leadIdle: 0,
    leadLast: REST,
    bar: createBar(),
    last: createBar(),
    recent: new Uint32Array(4),
    windows: new Uint32Array(WINDOWS),
    windowAt: 0,
    windowCount: 0,
    repeats: 0,
    mask: new Uint8Array(MAX_STEPS),
    gaps: new Uint8Array(MAX_STEPS),
  };
  reseed(state, seed);
  return state;
}

/** Start the generator again from `seed`: the stations, the phrases and what was played are forgotten with it. */
export function reseed(state: ComposeState, seed: number): void {
  state.seed = seed >>> 0;
  state.bars = 0;
  state.station = 0;
  state.left = 0;
  state.moves = 0;
  state.arpLast = REST;
  state.leadIdle = 0;
  state.leadLast = REST;
  state.windowAt = 0;
  state.windowCount = 0;
  state.repeats = 0;
}

/** The next number of the generator, 0 … 1 (mulberry32). */
function random(state: ComposeState): number {
  state.seed = (state.seed + 0x6d2b79f5) >>> 0;
  let t = state.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A whole number from `low` to `high`, both included. */
function between(state: ComposeState, low: number, high: number): number {
  return low + Math.floor(random(state) * (high - low + 1));
}

/** The bass goes home and stands there for a freshly drawn while: a fanfare, another world. */
export function goHome(state: ComposeState, score: ResolvedScore): void {
  state.station = 0;
  state.moves = 0;
  state.left = between(state, score.bars[0], score.bars[1]);
}

function hashBar(bar: Bar, steps: number): number {
  let hash = 2166136261;
  hash = Math.imul(hash ^ (bar.station + 1), 16777619);
  for (let i = 0; i < steps; i++) hash = Math.imul(hash ^ (bar.pulse[i] & 0xff), 16777619);
  for (let i = 0; i < steps; i++) hash = Math.imul(hash ^ (bar.arp[i] & 0xff), 16777619);
  for (let i = 0; i < steps; i++) hash = Math.imul(hash ^ (bar.lead[i] & 0xff), 16777619);
  return hash >>> 0;
}

/** The hash of the window the last three bars close with one whose hash is `hash`. */
function hashWindow(state: ComposeState, hash: number): number {
  let window = 2166136261;
  for (let i = 1; i < 4; i++) window = Math.imul(window ^ state.recent[i], 16777619);
  return Math.imul(window ^ hash, 16777619) >>> 0;
}

function sameBar(a: Bar, b: Bar, steps: number): boolean {
  if (a.station !== b.station) return false;
  for (let i = 0; i < steps; i++) {
    if (a.pulse[i] !== b.pulse[i] || a.arp[i] !== b.arp[i] || a.lead[i] !== b.lead[i]) return false;
  }
  return true;
}

/** The bar repeats: it equals the last one, or closes a window of four that was played within the last 64. */
function repeats(state: ComposeState, steps: number): boolean {
  if (state.bars > 0 && sameBar(state.bar, state.last, steps)) return true;
  if (state.bars < 3) return false;
  const window = hashWindow(state, hashBar(state.bar, steps));
  for (let i = 0; i < state.windowCount; i++) {
    if (state.windows[i] === window) return true;
  }
  return false;
}

/** `note` moved by whole octaves to the degree in `low` … `high` nearest `near`; `low` where no octave of it fits. */
function place(note: number, low: number, high: number, near: number): number {
  let best = low;
  let gap = Infinity;
  for (let at = low + ((((note - low) % 5) + 5) % 5); at <= high; at += 5) {
    const away = Math.abs(at - near);
    if (away < gap) {
      gap = away;
      best = at;
    }
  }
  return best;
}

/** The index of the tone in `tones` nearest `note` (the lower of two equally near). */
function nearest(tones: Int8Array, note: number): number {
  let best = 0;
  let gap = Infinity;
  for (let i = 0; i < tones.length; i++) {
    const away = Math.abs(tones[i] - note);
    if (away < gap) {
      gap = away;
      best = i;
    }
  }
  return best;
}

/**
 * Where a figure starts: the chord tone nearest to a note drawn from the landing figure, that
 * note being moved by octaves into the chord's own span (where two octaves of it fit, the one
 * that lies nearer a chord tone).
 */
function drawStart(state: ComposeState, tones: Int8Array, figure: readonly number[]): number {
  if (figure.length === 0) return 0;
  const note = figure[Math.floor(random(state) * figure.length)];
  const low = tones[0];
  const high = tones[tones.length - 1];
  let best = 0;
  let gap = Infinity;
  for (let at = low + ((((note - low) % 5) + 5) % 5); at <= high; at += 5) {
    const index = nearest(tones, at);
    const away = Math.abs(tones[index] - at);
    if (away < gap) {
      gap = away;
      best = index;
    }
  }
  return best;
}

/** Write the figure of a bar: the notes of its contour from `start`, on the steps of the mask. */
function writeArp(state: ComposeState, tones: Int8Array, steps: number, contour: number, start: number): void {
  const arp = state.bar.arp;
  const count = tones.length;
  let index = start;
  // An arch climbs first.
  let up = true;
  let first = true;
  for (let step = 0; step < steps; step++) {
    if (state.mask[step] === 0) {
      arp[step] = REST;
      continue;
    }
    if (!first) {
      if (contour === 0) index = (index + 1) % count;
      else if (contour === 1) index = (index + count - 1) % count;
      else {
        // An arch turns at the top and the bottom; a walk draws its way at every note and turns at the ends.
        if (contour === 3) up = random(state) < 0.5;
        if (up && index >= count - 1) up = false;
        else if (!up && index <= 0) up = true;
        index += up ? 1 : -1;
      }
    }
    first = false;
    arp[step] = tones[index];
  }
}

/** One phrase of the melody into the bar: see the header. */
function writePhrase(state: ComposeState, score: ResolvedScore, station: number): void {
  const lead = score.lead;
  if (!lead) return;
  const { steps, div, figure } = score;
  const line = state.bar.lead;
  const [low, high] = lead.range;
  const count = Math.min(between(state, 2, lead.most), steps);
  // Each note lasts one to three steps; shortened, the longest first, until the phrase fits the bar.
  let total = 0;
  for (let i = 0; i < count - 1; i++) {
    state.gaps[i] = between(state, 1, 3);
    total += state.gaps[i];
  }
  while (total > steps - 1) {
    let longest = 0;
    for (let i = 1; i < count - 1; i++) {
      if (state.gaps[i] > state.gaps[longest]) longest = i;
    }
    state.gaps[longest]--;
    total--;
  }
  // The first note falls on a beat from which the phrase still fits.
  let at = between(state, 0, Math.floor((steps - 1 - total) / div)) * div;
  let where = figure.length > 0 ? Math.floor(random(state) * figure.length) : 0;
  let near = state.leadLast !== REST ? state.leadLast : (low + high) / 2;
  for (let i = 0; i < count; i++) {
    if (i > 0 && figure.length > 1) {
      // The figure's neighbour of the last note, forward or back; turned round at its two ends.
      let forward = random(state) < 0.5;
      if (forward && where >= figure.length - 1) forward = false;
      else if (!forward && where <= 0) forward = true;
      where += forward ? 1 : -1;
    }
    let note = place(figure.length > 0 ? figure[where] : low, low, high, near);
    // The last comes to rest on the station's chord.
    if (i === count - 1) {
      const tones = lead.tones[station];
      if (tones.length > 0) note = tones[nearest(tones, note)];
    }
    line[at] = note;
    near = note;
    if (i < count - 1) at += state.gaps[i];
  }
  state.leadLast = near;
}

/**
 * Draw the next bar. `pulse`, `arp` and `lead` are the stems as heard (0 … 1); `leadOpen` is
 * false while the melody must wait (the bells have not finished, the visitor is playing).
 * Returns the bar drawn: the same object every other call, read it before the next one.
 */
export function planBar(state: ComposeState, score: ResolvedScore, pulse: number, arp: number, lead: number, leadOpen: boolean): Bar {
  // The bar before becomes the last one; the one before that is drawn over.
  const bar = state.last;
  state.last = state.bar;
  state.bar = bar;
  const { steps, div, stations } = score;

  // The station. (One the score in force does not have: another world's. Home.)
  if (state.station >= stations.length) goHome(state, score);
  if (state.left <= 0) {
    if (stations.length > 1 && state.bars > 0) {
      if (state.station !== 0 && (state.moves >= 2 || stations.length === 2)) {
        state.station = 0;
      } else {
        // Any other station.
        const next = between(state, 0, stations.length - 2);
        state.station = next >= state.station ? next + 1 : next;
      }
      state.moves = state.station === 0 ? 0 : state.moves + 1;
    }
    state.left = between(state, score.bars[0], score.bars[1]);
  }
  state.left--;
  const station = state.station;
  bar.station = station;
  bar.moved = 0;

  // The pulse.
  bar.pulse.fill(REST);
  bar.pulsed = false;
  const bass = score.pulse;
  if (bass && pulse >= STEM_SILENT) {
    bar.pulsed = true;
    const hits = Math.round(bass.hits[0] + (bass.hits[1] - bass.hits[0]) * Math.min(1, pulse));
    const notes = bass.notes[station];
    for (let hit = 0; hit < hits; hit++) {
      let step = Math.floor((hit * steps) / hits);
      let note = notes[0];
      if (hit > 0) {
        const draw = random(state);
        note = draw < 0.55 ? notes[0] : draw < 0.8 ? notes[1] : notes[2];
        // A hit that does not keep time lands a step late, where that step is free.
        if (random(state) < bass.loose && step + 1 < steps && Math.floor(((hit + 1) * steps) / hits) > step + 1) step++;
      }
      bar.pulse[step] = note;
    }
  }

  // The melody.
  bar.lead.fill(REST);
  if (score.lead && lead >= STEM_SILENT) {
    if (leadOpen) {
      if (state.leadIdle > 0) {
        state.leadIdle--;
      } else {
        writePhrase(state, score, station);
        state.leadIdle = between(state, score.lead.rest[0], score.lead.rest[1]);
      }
    }
  } else {
    // A stem that opens again begins with a phrase, not with what was left of a rest.
    state.leadIdle = 0;
  }

  // The figure, and the rule that no bar and no four bars come twice.
  const figure = score.arp;
  // (A chord of one tone is no figure; score/resolve.ts gives every chord two at the least.)
  if (figure && arp >= STEM_SILENT && figure.tones[station].length > 1) {
    const tones = figure.tones[station];
    const count = tones.length;
    const chance = figure.fill[0] + (figure.fill[1] - figure.fill[0]) * Math.min(1, arp);
    state.mask[0] = 1;
    for (let step = 1; step < steps; step++) {
      // (The draw is made on every step, so that the same seed gives the same bars whatever the stem.)
      const drawn = random(state) < chance;
      state.mask[step] = drawn || (arp >= BEATS_FROM && step % div === 0) ? 1 : 0;
    }
    let contour = between(state, 0, CONTOURS - 1);
    let start = drawStart(state, tones, score.figure);
    // Never the same note twice running, across the bar line either.
    if (tones[start] === state.arpLast) start = (start + 1) % count;
    writeArp(state, tones, steps, contour, start);
    let draws = 0;
    while (repeats(state, steps)) {
      if (draws < REDRAWS) {
        draws++;
        contour = between(state, 0, CONTOURS - 1);
        start = drawStart(state, tones, score.figure);
        if (tones[start] === state.arpLast) start = (start + 1) % count;
      } else if (bar.moved < count - 1) {
        bar.moved++;
        start = (start + 1) % count;
      } else {
        state.repeats++;
        break;
      }
      writeArp(state, tones, steps, contour, start);
    }
    for (let step = steps - 1; step >= 0; step--) {
      if (bar.arp[step] !== REST) {
        state.arpLast = bar.arp[step];
        break;
      }
    }
  } else {
    bar.arp.fill(REST);
  }

  // Remember it: the last four bars, and the window of four it closes.
  const hash = hashBar(bar, steps);
  if (state.bars >= 3) {
    state.windows[state.windowAt] = hashWindow(state, hash);
    state.windowAt = (state.windowAt + 1) % WINDOWS;
    if (state.windowCount < WINDOWS) state.windowCount++;
  }
  state.recent.copyWithin(0, 1);
  state.recent[3] = hash;
  state.bars++;
  return bar;
}

/** One bar of a plan, as plain numbers: `station` is the bass's offset from the root; a step with no note holds REST (-128). */
export interface PlannedBar {
  station: number;
  pulse: number[];
  arp: number[];
  lead: number[];
  /** Chord tones the figure's start was moved up so that the bar would not repeat. */
  moved: number;
}

/**
 * FOR CHECKS (allocates): the bars a seed gives at stems held still, the melody never made
 * to wait. `pulse`, `arp` and `lead` are the stems (score/mood.ts `stemsAt` of an energy).
 */
export function plan(score: ResolvedScore, pulse: number, arp: number, lead: number, bars: number, seed: number): { bars: PlannedBar[]; repeats: number } {
  const state = createComposer(seed);
  const out: PlannedBar[] = [];
  for (let i = 0; i < bars; i++) {
    const bar = planBar(state, score, pulse, arp, lead, true);
    out.push({
      station: score.stations[bar.station],
      pulse: Array.from(bar.pulse.subarray(0, score.steps)),
      arp: Array.from(bar.arp.subarray(0, score.steps)),
      lead: Array.from(bar.lead.subarray(0, score.steps)),
      moved: bar.moved,
    });
  }
  return { bars: out, repeats: state.repeats };
}
