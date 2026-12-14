/**
 * A world's SCORE, as data: the generated music under its bed (src/audio/score.ts plays it).
 *
 * WORDS. `music` in the audio is the bus of the notes the VISITOR plays; "the soundtrack" in
 * older comments is the bed; an activity has a `score` of its own. Here and in src/audio
 * "score" is this. The visitor's word for it is Music.
 *
 * PITCH. As in contract/sound.ts: every pitch is a whole-number DEGREE of one D major
 * pentatonic (0 = D2, +5 = one octave). A score is never detuned.
 *
 * NO SEQUENCE IS WRITTEN IN A SCORE. It holds ranges, densities and timbres only; what is
 * played is drawn bar by bar. A melody may draw its notes from its world's own landing figure
 * (`arrivalFigure` in contract/sound.ts), which is this project's and is already there. No
 * field for a sequence of notes may be added.
 *
 * Nothing is ever signalled by the score alone.
 *
 * Pure data and pure functions; type imports only.
 *
 * DEBUG: none of its own. The audio that plays it has one
 * (`window.__zemanister.systems.audio.debug`).
 */
import type { ZoneId } from './ids';

/** One more oscillator beside a voice's own, at `ratio` times the note and `level` of it. It does not pass the voice's low-pass. */
export interface ScorePartial {
  ratio: number;
  level: number;
  /** Default 'sine'. */
  wave?: 'sine' | 'triangle';
}

/**
 * What carries a low note on a small speaker, which plays next to nothing under 250 Hz: the
 * octave, the twelfth and the double octave, as triangles. For a pulse whose lowest note is
 * D2 (73 Hz) or higher: its top partial is then at 294 Hz or over.
 */
export const CARRY: readonly ScorePartial[] = [
  { ratio: 2, level: 0.45, wave: 'triangle' },
  { ratio: 3, level: 0.25, wave: 'triangle' },
  { ratio: 4, level: 0.3, wave: 'triangle' },
];
/** The same for a pulse that goes under D2 (down to 42 Hz): the octave, the double octave and the twelfth over that. */
export const CARRY_LOW: readonly ScorePartial[] = [
  { ratio: 2, level: 0.45, wave: 'triangle' },
  { ratio: 4, level: 0.3, wave: 'triangle' },
  { ratio: 6, level: 0.25, wave: 'triangle' },
];

/** How one sequenced voice sounds. Every such voice is the same few nodes; these are its settings. */
export interface ScoreVoice {
  wave: 'sine' | 'triangle' | 'sawtooth' | 'square';
  /** Up to three oscillators beside it (see `CARRY`). A pulse must have one at or above 250 Hz on its lowest note. */
  partials?: readonly ScorePartial[];
  /** The low-pass over the voice's own wave, as multiples of the note: where a note opens, where it closes to. Default [6, 2]. */
  bright?: readonly [number, number];
  /** Default 0.7. */
  q?: number;
  /** Seconds to the peak. Default 0.006. */
  attack?: number;
  /** Time constant of the fall, seconds. Default 0.3. */
  decay?: number;
  /** The pitch starts this many times the note and drops into it in 50 ms: a struck skin. Default 1. */
  strike?: number;
  /** Seconds the pitch slides from the last note. Default 0. */
  glide?: number;
  /** Where it sits, -1 … 1, and how far alternate notes step either side. Default 0 and 0. */
  pan?: number;
  swing?: number;
  /** Share sent to the echo. Default 0. Only a lead also reaches the reverb. */
  echo?: number;
}

/** The held notes: up to six pipes, the first the pedal. */
export interface ScoreHold {
  /** 'strings' two sawtooths a breath apart (not the pad's triangle and sine); 'brass' sawtooths under a filter that opens; 'glass' a sine and its octave; 'organ' up to three ranks a pipe: an 8, a 4 and a 2 2/3 foot stop on high, the first two on medium, the first on low. */
  kind: 'strings' | 'brass' | 'glass' | 'organ';
  /**
   * Degrees, low to high, on station 0. No two neighbours below degree 10, and a pipe below
   * degree 10 is a note of the bed's own chord or its sub (it speaks at half a pipe). The
   * tiers drop pipes: from the top, or from the inside where the hold swells in stops.
   */
  stack: readonly number[];
  /** Corner of the low-pass at rest and at full energy, hertz. */
  cutoff: readonly [number, number];
  /** Seconds between two steps of an upper pipe, shortest and longest. */
  drift: readonly [number, number];
  /** 'gain' (default): all pipes together. 'stops': one after another, as the energy rises. */
  swell?: 'gain' | 'stops';
  /**
   * For 'stops': the energy at which each pipe of `stack` begins to speak and at which it is
   * whole, the pedal first (it never closes: a third of itself at rest). Set against what the
   * world's own pack feeds the audio (the black hole: its drone and its pull). Left out: evenly,
   * pipe i of N over [i/N - 0.1, (i+1)/N].
   */
  stops?: readonly (readonly [number, number])[];
  /**
   * Taste, on top of the relation the audio holds by itself: at rest a hold stands 2 dB under
   * its world's pad, at full energy 3 dB over it (before the mix's trim on the whole score,
   * audio/graph.ts MIX.score). Default 1; 0.7 … 1.4.
   */
  level?: number;
}
export interface ScorePulse {
  /** Degree of its note on station 0. */
  root: number;
  /** Hits in a bar when the stem opens, and at full energy. */
  hits: readonly [number, number];
  /** Chance a hit other than the bar's first lands a step late. Default 0. */
  loose?: number;
  voice: ScoreVoice;
  /** Default 1; 0.3 … 1.5. */
  level?: number;
  /** The level it keeps at rest, 0 … 1. Default 0. */
  floor?: number;
  /** Energy at which it begins. Default 0.18. */
  from?: number;
}
export interface ScoreArp {
  root: number;
  /** Scale steps of the stacked chord it may climb, 2 or more. */
  span: number;
  /** Share of steps that sound when the stem opens, and at full energy. */
  fill: readonly [number, number];
  voice: ScoreVoice;
  /** Default 1; 0.3 … 1.5. */
  level?: number;
  /** Default 0.45. */
  from?: number;
}
/** A second melody: phrases that walk along the world's landing figure. */
export interface ScoreLead {
  /** Lowest and highest degree; five degrees or more, so that every note of the figure has an octave in it. */
  range: readonly [number, number];
  /** Bars of rest between two phrases, shortest and longest. */
  rest: readonly [number, number];
  /** Most notes in a phrase, 2 … 6. */
  most: number;
  voice: ScoreVoice;
  /** Default 1; 0.3 … 1.5. */
  level?: number;
  /** Default 0.55. */
  from?: number;
}
/** A world's score: ranges, densities and timbres only (see the header). */
export interface ScoreDef {
  /** Beats a minute, 30 … 140. */
  bpm: number;
  /** Beats in a bar and steps in a beat; at most 16 steps a bar. */
  meter: readonly [number, number];
  /** Where the bass may stand: offsets from the root in degrees. 0 first; the others from 2, 3, 5, -2, -3. */
  stations: readonly number[];
  /** Bars a station is held, shortest and longest. */
  bars: readonly [number, number];
  /** What the music follows here, 0 … 1 each: the rover's speed, a run, a push on the rover, the weather loops. */
  follow: { speed: number; run: number; force: number; weather: number };
  hold: ScoreHold;
  pulse: ScorePulse | null;
  arp: ScoreArp | null;
  lead: ScoreLead | null;
  /** Activities during which the place is the instrument: held notes only. */
  yield?: readonly string[];
  /** Zones where it is so all the time. */
  quiet?: readonly ZoneId[];
}

/** Where a bass may stand (`ScoreDef.stations`). */
const STATIONS: readonly number[] = [0, 2, 3, 5, -2, -3];
/** Lowest and highest degree a score may name (D0 … D8, as a bed's: audio/bed.ts). */
const LOWEST = -10;
const HIGHEST = 30;
/** Below this degree (D4) neighbouring scale notes beat against each other (audio/ambience.ts). */
const MUDDY = 10;
/** A small speaker plays next to nothing under this, hertz. */
const HEARD = 250;

/** The scale's own arithmetic, as `degreeToHz` of audio/shared.ts has it (a contract leaf imports no code): a whole-number degree in hertz. */
const PENTATONIC: readonly number[] = [0, 2, 4, 7, 9];
function hertz(degree: number): number {
  const octave = Math.floor(degree / PENTATONIC.length);
  return 440 * 2 ** ((38 + octave * 12 + PENTATONIC[degree - octave * PENTATONIC.length] - 69) / 12);
}

/** Every problem in a score, one line each (worlds/check.ts prints them). `low` is the bed's chord, root first, then its sub. */
export function checkScore(score: ScoreDef | undefined, low: readonly number[], zones: readonly string[], activities: readonly string[]): string[] {
  const problems: string[] = [];
  if (!score) return problems;
  const wrong = (text: string): void => {
    problems.push(text);
  };
  // False for a number that is none, too.
  const within = (value: number, least: number, most: number): boolean => value >= least && value <= most;
  const degree = (value: number, what: string): void => {
    if (!Number.isInteger(value)) wrong(`${what} is not a whole number`);
    else if (!within(value, LOWEST, HIGHEST)) wrong(`${what} lies outside ${LOWEST} to ${HIGHEST}`);
  };
  const stem = (level: number | undefined, what: string): void => {
    if (level !== undefined && !within(level, 0.3, 1.5)) wrong(`the level of ${what} is outside 0.3 to 1.5`);
  };
  const voice = (sound: ScoreVoice, what: string): void => {
    const partials = sound.partials ?? [];
    if (partials.length > 3) wrong(`${what} has more than three partials`);
    for (const partial of partials) {
      if (!within(partial.ratio, 1.5, 8)) wrong(`${what} has a partial at a ratio outside 1.5 to 8`);
      if (!within(partial.level, 0, 1)) wrong(`${what} has a partial at a level outside 0 to 1`);
    }
  };

  if (!within(score.bpm, 30, 140)) wrong('its tempo is outside 30 to 140 beats a minute');
  const steps = score.meter[0] * score.meter[1];
  if (!within(steps, 2, 16)) wrong('its bar has fewer than 2 or more than 16 steps');
  if (score.stations[0] !== 0) wrong('its first station is not 0');
  for (const station of score.stations) {
    if (!STATIONS.includes(station)) wrong(`station ${station} is not one of ${STATIONS.join(', ')}`);
  }

  const hold = score.hold;
  const stack = hold.stack;
  if (stack.length < 2 || stack.length > 6) wrong('the hold has fewer than 2 or more than 6 pipes');
  for (let i = 0; i < stack.length; i++) {
    degree(stack[i], `pipe ${i} of the hold`);
    if (i > 0 && !(stack[i] > stack[i - 1])) wrong(`pipe ${i} of the hold does not stand over the one under it`);
    if (i > 0 && stack[i] < MUDDY && stack[i] - stack[i - 1] === 1) wrong(`the hold has two neighbouring pipes below degree ${MUDDY}`);
    if (stack[i] < MUDDY && !low.includes(stack[i])) wrong(`pipe ${i} of the hold lies below degree ${MUDDY} and is no note of the bed's chord or its sub`);
  }
  const stops = hold.stops;
  if (stops !== undefined) {
    if (hold.swell !== 'stops') wrong("the hold gives stops without swell 'stops'");
    if (stops.length !== stack.length) wrong('the hold does not give one pair of stops a pipe');
    for (let i = 0; i < stops.length; i++) {
      const [from, whole] = stops[i];
      if (!(from < whole)) wrong(`the stops of pipe ${i} do not rise`);
      if (!within(from, 0, 1) || !within(whole, 0, 1)) wrong(`the stops of pipe ${i} lie outside 0 to 1`);
      if (i > 0 && from < stops[i - 1][0]) wrong(`pipe ${i} of the hold begins to speak before the one under it`);
    }
  }
  if (hold.level !== undefined && !within(hold.level, 0.7, 1.4)) wrong('the level of the hold is outside 0.7 to 1.4');

  const pulse = score.pulse;
  if (pulse) {
    degree(pulse.root, 'the root of the pulse');
    stem(pulse.level, 'the pulse');
    voice(pulse.voice, 'the pulse');
    if (pulse.hits[1] < pulse.hits[0]) wrong('the hits of the pulse fall where they should rise');
    if (Math.max(pulse.hits[0], pulse.hits[1]) > steps) wrong('the pulse has more hits than its bar has steps');
    for (const station of score.stations) {
      const note = pulse.root + station;
      if (note < MUDDY && low.some((other) => Math.abs(other - note) === 1)) {
        wrong(`the pulse on station ${station} lies below degree ${MUDDY}, a scale step from a low note of the bed`);
      }
    }
    // Its lowest note: the note itself and each partial over it. (A note that is no whole degree is reported above.)
    const lowest = pulse.root + Math.min(...score.stations);
    if (Number.isInteger(lowest)) {
      let top = 1;
      for (const partial of pulse.voice.partials ?? []) top = Math.max(top, partial.ratio);
      if (!(hertz(lowest) * top >= HEARD)) wrong(`the pulse has nothing at or above ${HEARD} Hz on its lowest note`);
    }
  }

  const arp = score.arp;
  if (arp) {
    degree(arp.root, 'the root of the arp');
    stem(arp.level, 'the arp');
    voice(arp.voice, 'the arp');
    if (!within(arp.fill[0], 0, 1) || !within(arp.fill[1], 0, 1)) wrong('the fill of the arp lies outside 0 to 1');
    if (!(arp.span >= 2)) wrong('the span of the arp is under 2');
  }

  const lead = score.lead;
  if (lead) {
    degree(lead.range[0], 'the lowest degree of the lead');
    degree(lead.range[1], 'the highest degree of the lead');
    stem(lead.level, 'the lead');
    voice(lead.voice, 'the lead');
    if (!(lead.range[1] - lead.range[0] + 1 >= 5)) wrong('the range of the lead holds fewer than five degrees');
    if (!within(lead.most, 2, 6)) wrong('the most notes of a phrase of the lead is outside 2 to 6');
  }

  const follow = [score.follow.speed, score.follow.run, score.follow.force, score.follow.weather];
  if (follow.some((weight) => !within(weight, 0, 1))) wrong('a follow weight lies outside 0 to 1');
  if (follow.every((weight) => weight === 0)) wrong('it follows nothing: all four weights are 0');
  for (const id of score.yield ?? []) {
    if (!activities.includes(id)) wrong(`it yields to "${id}", which is no activity of this world`);
  }
  for (const id of score.quiet ?? []) {
    if (!zones.includes(id)) wrong(`it is quiet in "${id}", which is no zone of this world`);
  }
  return problems;
}

/** The score of a world that gives none. */
export function defaultScore(root: number): ScoreDef {
  // An octave over the root, or two where one would put a pipe under degree 10; the bass an octave under it, never under F#1.
  const up = root < 5 ? 10 : 5;
  const bass = root >= 2 ? root - 5 : root;
  return {
    bpm: 72,
    meter: [4, 2],
    stations: [0, 3],
    bars: [4, 8],
    follow: { speed: 1, run: 1, force: 0.5, weather: 0 },
    hold: { kind: 'strings', stack: [root + up, root + up + 3, root + up + 5], cutoff: [500, 1400], drift: [24, 40] },
    pulse: { root: bass, hits: [1, 2], voice: { wave: 'sine', partials: bass < 0 ? CARRY_LOW : CARRY, decay: 0.8 } },
    arp: null,
    lead: null,
  };
}
