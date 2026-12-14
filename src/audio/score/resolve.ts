/**
 * A world's SCORE as the composer and the voices want it: the recipe of its data
 * (`WorldSoundDef.score`, contract/score.ts) with every default filled in and every number
 * made safe, thinned for the quality tier, with what the composer would otherwise test bar by
 * bar worked out once, and with the hold's two gains reckoned against the world's own pad.
 *
 * WHY HERE. A world's score is data and may be wrong; nothing of it may reach an AudioParam or
 * an array index unchecked. And the levels of the held notes are RELATIONS to the pad that
 * sounds at the same moment (2 dB under it at rest, 3 dB over it at full energy; an organ with
 * every stop open 8 dB over it), which only arithmetic on both recipes can hold on every world
 * and every tier: `heard` is that arithmetic. (The mix's own trim on the whole score,
 * audio/graph.ts MIX.score, comes on top of these and is not reckoned here.)
 *
 * RULES IT KEEPS.
 *  - Resolved once per world and tier and kept (`worldScore`): the score compares the object
 *    it is handed with the one in force, as the bed does. `forgetScores` drops them all (the
 *    mixing desk moved a line of LEVEL).
 *  - A world whose block is missing or cannot be read gets `defaultScore` of its bed's root:
 *    one bad table must not leave a world without music or stop the game.
 *  - No sequence of notes is made here: stations, chord tones and voicings are sets to draw
 *    from, by rule. A melody draws from the world's landing figure (`worldSound(id).arrival`).
 *  - Whole degrees only, -10 … 30; a reckoned gain is clamped to 0 … 0.2.
 *
 * THE LOW-PASS. A Web Audio low-pass takes its Q in decibels: the resonance at the corner is
 * 10^(Q/20), so the data's 0.5 is a filter that stands 6% over level at its corner, not one
 * that is 6 dB down there. `heard` reckons with that.
 *
 * THE METER. The buses are metered as the sum of left and right, halved. A voice that passes
 * a panner therefore counts with half its power and one that does not (the pad's sub) with
 * all of it: PANNED.
 *
 * THE SAWTOOTH. An oscillator does not play the wave of the textbook. Its table holds the
 * harmonics under half the sample rate and is scaled until its highest sample is 1, and for a
 * wave with a jump in it that sample is the overshoot beside the jump: 1.179 of the wave's own
 * height. Every harmonic of a sawtooth (and of a square) is therefore 1.179 times smaller than
 * the series says, 1.43 dB; a triangle and a sine have no jump and are what the series says.
 * `harmonic` reckons with that (JUMPED). Without it the holds of sawtooths ('strings', 'brass')
 * stood that far under the relation the sine ones ('glass') kept. (So it metered in Chrome;
 * nobody has metered another browser.)
 *
 * ADDING BY POWER is what all of this does, and it holds only for voices that are not in step.
 * Pipes an octave apart that begin together are: the upper one's fundamental and the second
 * harmonic of the one under it are one frequency. So the pipes of a hold begin a quarter of
 * their own period apart (score/voices.ts QUARTER), where those two add by power.
 *
 * Metered once, on an OfflineAudioContext (scripts/music.mjs, check 4), before the sawtooth's
 * scale was in and with the pipes in step: the pads within half a decibel of this arithmetic,
 * the sine holds within a decibel and a half of their relation (over it), the sawtooth ones
 * 0.5 to 3 dB under theirs. With both in, a renderer of the same automation that read those
 * meterings to a hundredth of a decibel puts every hold within a decibel and a half of its
 * relation parked and within one at full energy; nobody has metered that yet.
 *
 * DEBUG: `window.__zemanister.systems.audio.debug.score.describe(world)` is `describeScore`
 * of what is resolved here.
 */
import { WORLDS } from '../../config';
import { defaultScore, type ScoreDef, type ScoreHold, type ScorePartial, type ScoreVoice } from '../../contract/score';
import type { WorldId, ZoneId } from '../../types';
import { PAD_SPREAD_LEVEL, PAD_VOICES, SUB_LEVEL } from '../ambience';
import { worldSound, type Bed } from '../bed';
import { clamp, degreeToHz, sane } from '../shared';
import { LEVEL } from './voices';

/** The quality tier as the audio reads it: 0 the cheap form, 1 rich, 2 wide (audio/graph.ts, audio/ambience.ts). */
export type Tier = 0 | 1 | 2;

export function tierOf(detail: number): Tier {
  return detail >= 0.9 ? 2 : detail >= 0.5 ? 1 : 0;
}

/** Most steps a bar may have: the composer's arrays are this long. */
export const MAX_STEPS = 16;
/** Most pipes a hold may have, on any tier. */
export const MAX_PIPES = 6;
/** Below this degree (D4) neighbouring scale notes beat against each other (audio/ambience.ts). */
export const MUDDY = 10;
/** Lowest and highest degree a score may name (as a bed's: audio/bed.ts). */
const LOWEST = -10;
const HIGHEST = 30;
/** Where a bass may stand (contract/score.ts). */
const STATIONS: readonly number[] = [0, 2, 3, 5, -2, -3];
/** Degrees in an octave of the scale. */
const OCTAVE = 5;

/** Pipes a hold keeps on each tier, and an organ; oscillators a pipe has, and an organ's. */
const PIPES: readonly number[] = [3, 3, 4];
const ORGAN_PIPES: readonly number[] = [4, 4, 6];
const RANKS: readonly number[] = [1, 2, 2];
const ORGAN_RANKS: readonly number[] = [1, 2, 3];
/** A reckoned gain never leaves this range, whatever the data made of the arithmetic. */
const GAIN_MOST = 0.2;
/** See the header: what a panned voice counts for on a meter. */
const PANNED = 0.5;
/** Harmonics `heard` adds up. */
const HARMONICS = 12;

/** One oscillator of a voice: its wave, its pitch as a multiple of the note, its level. */
export interface Rank {
  wave: OscillatorType;
  ratio: number;
  level: number;
}

/**
 * How each kind of hold is made. NOT the pad's recipe (a triangle and a sine 0.13% apart): a
 * hold made that way would only be more pad.
 *  - 'strings': two sawtooths, the second 0.4% sharp at 0.7 of the first: a slow shimmer.
 *  - 'brass': two sawtooths 0.3% apart at equal level under a low-pass with an edge, which
 *    starts nearly shut.
 *  - 'glass': a sine and its octave at 0.3.
 *  - 'organ': three ranks, an 8, a 4 and a 2 2/3 foot stop (the note, its octave at 0.5, its
 *    twelfth at 0.3): sines. The twelfth's level is reckoned, heard by nobody.
 * A tier with fewer oscillators keeps the first of them.
 */
const KINDS: Record<ScoreHold['kind'], { ranks: readonly Rank[]; q: number }> = {
  strings: { ranks: [{ wave: 'sawtooth', ratio: 1, level: 1 }, { wave: 'sawtooth', ratio: 1.004, level: 0.7 }], q: 0.5 },
  brass: { ranks: [{ wave: 'sawtooth', ratio: 1, level: 1 }, { wave: 'sawtooth', ratio: 1.003, level: 1 }], q: 1.4 },
  glass: { ranks: [{ wave: 'sine', ratio: 1, level: 1 }, { wave: 'sine', ratio: 2, level: 0.3 }], q: 0.5 },
  organ: { ranks: [{ wave: 'sine', ratio: 1, level: 1 }, { wave: 'sine', ratio: 2, level: 0.5 }, { wave: 'sine', ratio: 3, level: 0.3 }], q: 0.5 },
};

/** A sequenced voice with nothing left to default. `partials` do not pass its low-pass. */
export interface ResolvedVoice {
  wave: OscillatorType;
  partials: readonly Rank[];
  bright: readonly [number, number];
  q: number;
  attack: number;
  decay: number;
  strike: number;
  glide: number;
  pan: number;
  swing: number;
  echo: number;
}

export interface ResolvedHold {
  kind: ScoreHold['kind'];
  /** The oscillators of one pipe on this tier. */
  ranks: readonly Rank[];
  q: number;
  /** For each station (as `ResolvedScore.stations`): the degree every pipe stands on there. */
  voicings: readonly Int8Array[];
  /** What each pipe speaks at: LEVEL.lowPipe where it doubles a low note of the bed, else 1. */
  shares: Float32Array;
  cutoff: readonly [number, number];
  drift: readonly [number, number];
  /** Where each pipe begins to speak and where it is whole, by the energy; null: all together, by gain. */
  stops: readonly (readonly [number, number])[] | null;
  /** The gain of the pipes at rest and at full energy, the world's own `level` included. With stops: one gain, twice. */
  rest: number;
  full: number;
  /** The world's own level (taste), as it is in `rest` and `full`. */
  level: number;
}

export interface ResolvedPulse {
  hits: readonly [number, number];
  loose: number;
  voice: ResolvedVoice;
  level: number;
  floor: number;
  from: number;
  /**
   * For each station: its note, then its +3 and its octave. Where one of those two is a scale
   * step from a low note of the bed it holds the station's note again, so the composer never
   * tests it.
   */
  notes: readonly Int8Array[];
}

export interface ResolvedArp {
  fill: readonly [number, number];
  voice: ResolvedVoice;
  level: number;
  from: number;
  /** For each station: the tones of its chord, low to high (the station's note, then alternate scale steps +2, +3 … up the span). */
  tones: readonly Int8Array[];
}

export interface ResolvedLead {
  range: readonly [number, number];
  rest: readonly [number, number];
  most: number;
  voice: ResolvedVoice;
  level: number;
  from: number;
  /** For each station: the tones of its chord that lie in `range`, low to high. Never empty. */
  tones: readonly Int8Array[];
}

/** A score with nothing left to default. */
export interface ResolvedScore {
  world: WorldId;
  tier: Tier;
  bpm: number;
  beats: number;
  div: number;
  /** Steps in a bar, and seconds a step lasts. */
  steps: number;
  step: number;
  stations: readonly number[];
  bars: readonly [number, number];
  follow: { speed: number; run: number; force: number; weather: number };
  /** The hold swells in stops: the energy lets go with whatever feeds it (mood.ts). */
  stops: boolean;
  hold: ResolvedHold;
  pulse: ResolvedPulse | null;
  arp: ResolvedArp | null;
  lead: ResolvedLead | null;
  /** The world's landing figure: what its melodies walk along. */
  figure: readonly number[];
  yield: readonly string[];
  quiet: readonly ZoneId[];
  /** The bed's chord, root first, then its sub. */
  low: readonly number[];
}

const WAVES: readonly OscillatorType[] = ['sine', 'triangle', 'sawtooth', 'square'];

/** A whole degree inside the scale's range. */
function degree(value: number, fallback: number): number {
  return Math.round(sane(value, fallback, LOWEST, HIGHEST));
}

/** A pitch class, 0 … 4. */
function classOf(value: number): number {
  return ((value % OCTAVE) + OCTAVE) % OCTAVE;
}

/** Two numbers in order inside a range. */
function pair(values: readonly [number, number], low: number, high: number, fallback: readonly [number, number]): [number, number] {
  const a = sane(values[0], fallback[0], low, high);
  const b = sane(values[1], fallback[1], low, high);
  return a <= b ? [a, b] : [b, a];
}

/**
 * What an oscillator makes of a wave with a jump in it (a sawtooth, a square): see the header.
 * 1 over 2/π × Si(π), the height the band-limited wave overshoots its jump to.
 */
const JUMPED = 1 / 1.179;

/** Amplitude of harmonic `n` of a wave as an oscillator of amplitude 1 plays it. */
function harmonic(wave: OscillatorType, n: number): number {
  if (wave === 'sine') return n === 1 ? 1 : 0;
  if (wave === 'sawtooth') return (JUMPED * 2) / (Math.PI * n);
  if (n % 2 === 0) return 0;
  return wave === 'triangle' ? 8 / (Math.PI * Math.PI * n * n) : (JUMPED * 4) / (Math.PI * n);
}

/**
 * The mean power a low-pass of corner `cutoff` and resonance `q` (decibels, as the node takes
 * it) lets through of one oscillator of amplitude 1 at `hz`: over its first twelve harmonics,
 * half the square of each harmonic's amplitude times the filter's gain there.
 */
export function heard(wave: OscillatorType, hz: number, cutoff: number, q: number): number {
  const sharp = 10 ** (q / 20);
  let power = 0;
  for (let n = 1; n <= HARMONICS; n++) {
    const amplitude = harmonic(wave, n);
    if (amplitude === 0) continue;
    const x = (n * hz) / cutoff;
    const through = 1 / ((1 - x * x) ** 2 + (x / sharp) ** 2);
    power += 0.5 * amplitude * amplitude * through;
  }
  return power;
}

/** The mean power of a world's pad at rest, as audio/ambience.ts builds it on this tier and as its bus is metered. */
function padPower(bed: Bed, rich: boolean): number {
  const pad = bed.pad;
  const count = rich ? PAD_VOICES.length : PAD_VOICES.length - 1;
  let power = 0;
  for (let i = 0; i < count; i++) {
    const hz = degreeToHz(pad.chord[i]);
    let voice = heard('triangle', hz, pad.cutoff, pad.q);
    if (rich) voice += PAD_SPREAD_LEVEL * PAD_SPREAD_LEVEL * heard('sine', hz * pad.spread, pad.cutoff, pad.q);
    power += PAD_VOICES[i].level * PAD_VOICES[i].level * voice * PANNED;
  }
  // The sub passes neither the pad's low-pass nor a panner.
  power += 0.5 * SUB_LEVEL * SUB_LEVEL;
  return power * pad.level * pad.level;
}

/** The mean power of a hold at a gain of 1, every pipe whole, under a low-pass at `cutoff`. */
function holdPower(stack: Int8Array, shares: Float32Array, ranks: readonly Rank[], q: number, cutoff: number): number {
  let power = 0;
  for (let i = 0; i < stack.length; i++) {
    const hz = degreeToHz(stack[i]);
    let pipe = 0;
    for (const rank of ranks) pipe += rank.level * rank.level * heard(rank.wave, hz * rank.ratio, cutoff, q);
    power += shares[i] * shares[i] * pipe * PANNED;
  }
  return power;
}

function rank(partial: ScorePartial): Rank {
  return {
    wave: partial.wave === 'triangle' ? 'triangle' : 'sine',
    ratio: sane(partial.ratio, 2, 1.5, 8),
    level: sane(partial.level, 0.3, 0, 1),
  };
}

/** `keep`: how many partials this tier has oscillators for. `top`: of those the data gives, only the highest (what a small speaker plays). */
function voice(def: ScoreVoice, keep: number, top: boolean): ResolvedVoice {
  let partials = (def.partials ?? []).slice(0, 3).map(rank);
  if (top && partials.length > 1) partials = [partials.reduce((best, partial) => (partial.ratio > best.ratio ? partial : best))];
  const bright = def.bright ?? [6, 2];
  return {
    wave: WAVES.includes(def.wave) ? def.wave : 'sine',
    partials: partials.slice(0, keep),
    bright: [sane(bright[0], 6, 0.5, 40), sane(bright[1], 2, 0.5, 40)],
    q: sane(def.q, 0.7, 0.1, 6),
    // Never under 2 ms: a note that cuts into the last one's tail must not click.
    attack: sane(def.attack, 0.006, 0.002, 0.5),
    decay: sane(def.decay, 0.3, 0.03, 4),
    strike: sane(def.strike, 1, 1, 3),
    glide: sane(def.glide, 0, 0, 1),
    pan: sane(def.pan, 0, -1, 1),
    swing: sane(def.swing, 0, 0, 1),
    echo: sane(def.echo, 0, 0, 1),
  };
}

/** Which pipes of `count` a tier with room for `keep` holds: from the top down, or spread from the inside (first and last kept). */
function thin(count: number, keep: number, inside: boolean): number[] {
  const kept: number[] = [];
  if (keep >= count) {
    for (let i = 0; i < count; i++) kept.push(i);
  } else if (inside && keep > 1) {
    for (let k = 0; k < keep; k++) kept.push(Math.round((k * (count - 1)) / (keep - 1)));
  } else {
    for (let i = 0; i < keep; i++) kept.push(i);
  }
  return kept;
}

/**
 * Where the pipes stand on a station: on station 0 the stack as written; on another, each
 * pipe at or above degree 10 on the nearest note of the stack's chord moved to that station
 * (any octave of it, never under degree 10, never a note a lower pipe has taken; of two
 * equally near, the lower). The pipes under degree 10 stay: they are the bed's own low notes.
 */
function voicing(stack: Int8Array, station: number): Int8Array {
  const out = Int8Array.from(stack);
  if (station === 0) return out;
  const classes: number[] = [];
  for (let i = 0; i < stack.length; i++) classes.push(classOf(stack[i] + station));
  let least = MUDDY;
  for (let i = 0; i < stack.length; i++) {
    const home = stack[i];
    if (home < MUDDY) continue;
    let best = Math.max(home, least);
    let gap = Infinity;
    for (let candidate = least; candidate <= HIGHEST; candidate++) {
      if (!classes.includes(classOf(candidate))) continue;
      const away = Math.abs(candidate - home);
      if (away < gap) {
        gap = away;
        best = candidate;
      }
    }
    out[i] = best;
    least = best + 1;
  }
  return out;
}

/** The tones a figure climbs from `root`: the note, then alternate scale steps +2, +3, +2 … for as long as they lie within `span`. */
function chordTones(root: number, span: number): Int8Array {
  const tones: number[] = [];
  for (let offset = 0, k = 0; offset <= span && root + offset <= HIGHEST; offset += k % 2 === 0 ? 2 : 3, k++) tones.push(root + offset);
  return Int8Array.from(tones);
}

function resolve(id: WorldId, def: ScoreDef, tier: Tier): ResolvedScore {
  const sound = worldSound(id);
  const bed = sound.bed;
  const root = bed.pad.chord[0];
  const low = [...bed.pad.chord, bed.pad.sub];
  /** A sustained note there would beat against a low note of the bed. */
  const crowded = (note: number): boolean => low.some((other) => Math.abs(other - note) === 1 && Math.min(other, note) < MUDDY);

  const bpm = sane(def.bpm, 72, 30, 140);
  const beats = Math.round(sane(def.meter[0], 4, 1, MAX_STEPS));
  let div = Math.round(sane(def.meter[1], 2, 1, MAX_STEPS));
  div = Math.max(1, Math.min(div, Math.floor(MAX_STEPS / beats)));
  if (beats * div < 2) div = 2;
  const steps = beats * div;

  const stations = [0];
  for (const station of def.stations) {
    if (station !== 0 && STATIONS.includes(station) && !stations.includes(station)) stations.push(station);
  }
  const bars = pair(def.bars, 1, 64, [4, 8]);

  // The hold.
  const organ = def.hold.kind === 'organ';
  const stopped = def.hold.swell === 'stops';
  const kind = KINDS[def.hold.kind] ?? KINDS.strings;
  const written: number[] = [];
  for (const pipe of def.hold.stack.slice(0, MAX_PIPES)) {
    const at = degree(pipe, root + 5);
    // Rising, and none twice.
    if (written.length === 0 || at > written[written.length - 1]) written.push(at);
  }
  if (written.length === 0) written.push(degree(root + 5, 10));
  const kept = thin(written.length, (organ ? ORGAN_PIPES : PIPES)[tier], stopped);
  const stack = Int8Array.from(kept.map((index) => written[index]));
  const shares = Float32Array.from(stack, (pipe) => (pipe < MUDDY ? LEVEL.lowPipe : 1));
  const ranks = kind.ranks.slice(0, (organ ? ORGAN_RANKS : RANKS)[tier]);
  const cutoff = pair(def.hold.cutoff, 80, 8000, [500, 1400]);
  const taste = sane(def.hold.level, 1, 0.7, 1.4);
  let stops: (readonly [number, number])[] | null = null;
  if (stopped) {
    stops = kept.map((index) => {
      const given = def.hold.stops?.[index];
      const count = written.length;
      const from = sane(given?.[0], Math.max(0, index / count - 0.1), 0, 1);
      // Whole a little after it begins, at the least: a stop that opens in no time clicks.
      return [from, sane(given?.[1], (index + 1) / count, from + 0.01, 1.01)] as const;
    });
  }
  const pad = padPower(bed, tier >= 1);
  const gain = (decibels: number, at: number): number =>
    clamp(Math.sqrt((pad * 10 ** (decibels / 10)) / Math.max(holdPower(stack, shares, ranks, kind.q, at), 1e-9)) * taste, 0, GAIN_MOST);
  const full = gain(stopped ? LEVEL.stopsAtFull : LEVEL.holdAtFull, cutoff[1]);
  const rest = stopped ? full : gain(LEVEL.holdAtRest, cutoff[0]);

  // The pulse.
  let pulse: ResolvedPulse | null = null;
  if (def.pulse) {
    const base = degree(def.pulse.root, root - 5);
    const hits = pair(def.pulse.hits, 0, steps, [1, 2]);
    pulse = {
      hits: [Math.round(hits[0]), Math.round(hits[1])],
      loose: sane(def.pulse.loose, 0, 0, 1),
      // The low tier, where the small speakers are, keeps the note and its highest partial.
      voice: voice(def.pulse.voice, tier === 0 ? 1 : 3, tier === 0),
      level: sane(def.pulse.level, 1, 0.3, 1.5),
      floor: sane(def.pulse.floor, 0, 0, 1),
      from: sane(def.pulse.from, 0.18, 0, 0.95),
      notes: stations.map((station) => {
        const note = clamp(base + station, LOWEST, HIGHEST);
        const third = note + 3;
        const octave = note + OCTAVE;
        return Int8Array.from([note, third <= HIGHEST && !crowded(third) ? third : note, octave <= HIGHEST && !crowded(octave) ? octave : note]);
      }),
    };
  }

  // The moving figure.
  let arp: ResolvedArp | null = null;
  if (def.arp) {
    const base = degree(def.arp.root, root + 5);
    const span = Math.round(sane(def.arp.span, 6, 2, 20));
    const fill = def.arp.fill;
    arp = {
      fill: [sane(fill[0], 0.3, 0, 1), sane(fill[1], 0.6, 0, 1)],
      voice: voice(def.arp.voice, tier === 0 ? 0 : 1, false),
      level: sane(def.arp.level, 1, 0.3, 1.5),
      from: sane(def.arp.from, 0.45, 0, 0.95),
      // (Kept two degrees under the top of the scale: a chord has two tones at the least.)
      tones: stations.map((station) => chordTones(clamp(base + station, LOWEST, HIGHEST - 2), span)),
    };
  }

  // The second melody: not on the low tier.
  let lead: ResolvedLead | null = null;
  if (def.lead && tier > 0) {
    const range = pair(def.lead.range, LOWEST, HIGHEST, [15, 20]);
    const lowest = Math.round(Math.min(range[0], HIGHEST - (OCTAVE - 1)));
    // Five degrees at the least, so that every note of the figure has an octave in it.
    const highest = Math.max(Math.round(range[1]), lowest + OCTAVE - 1);
    const rests = pair(def.lead.rest, 0, 64, [2, 4]);
    lead = {
      range: [lowest, highest],
      rest: [Math.round(rests[0]), Math.round(rests[1])],
      most: Math.round(sane(def.lead.most, 3, 2, 6)),
      voice: voice(def.lead.voice, 1, false),
      level: sane(def.lead.level, 1, 0.3, 1.5),
      from: sane(def.lead.from, 0.55, 0, 0.95),
      tones: stations.map((station) => {
        const tones: number[] = [];
        for (let at = lowest; at <= highest; at++) {
          const step = classOf(at - root - station);
          if (step === 0 || step === 2) tones.push(at);
        }
        return Int8Array.from(tones);
      }),
    };
  }

  const follow = def.follow;
  return {
    world: id,
    tier,
    bpm,
    beats,
    div,
    steps,
    step: 60 / bpm / div,
    stations,
    bars: [Math.round(bars[0]), Math.round(bars[1])],
    follow: {
      speed: sane(follow.speed, 1, 0, 1),
      run: sane(follow.run, 1, 0, 1),
      force: sane(follow.force, 0.5, 0, 1),
      weather: sane(follow.weather, 0, 0, 1),
    },
    stops: stopped,
    hold: {
      kind: KINDS[def.hold.kind] ? def.hold.kind : 'strings',
      ranks,
      q: kind.q,
      voicings: stations.map((station) => voicing(stack, station)),
      shares,
      cutoff,
      drift: pair(def.hold.drift, 5, 600, [24, 40]),
      stops,
      rest,
      full,
      level: taste,
    },
    pulse,
    arp,
    lead,
    figure: sound.arrival.notes,
    yield: def.yield ?? [],
    quiet: def.quiet ?? [],
    low,
  };
}

const scores: Map<WorldId, ResolvedScore>[] = [new Map(), new Map(), new Map()];

/** The score of a world on a tier (`detail` as the quality settings give it). */
export function worldScore(id: WorldId, detail: number): ResolvedScore {
  const tier = tierOf(detail);
  let score = scores[tier].get(id);
  if (!score) {
    const root = worldSound(id).bed.pad.chord[0];
    try {
      score = resolve(id, WORLDS[id].sound.score ?? defaultScore(root), tier);
    } catch (err) {
      console.warn(`[zemanister] the score of "${id}" cannot be read; using the one its bed's root gives`, err);
      score = resolve(id, defaultScore(root), tier);
    }
    scores[tier].set(id, score);
  }
  return score;
}

/** Drop every resolved score: the next one asked for is reckoned afresh (a line of LEVEL moved). */
export function forgetScores(): void {
  for (const tier of scores) tier.clear();
}

/** A resolved score as plain numbers, for a check to read. Allocates. */
export function describeScore(score: ResolvedScore): {
  world: WorldId;
  tier: Tier;
  bpm: number;
  beats: number;
  div: number;
  steps: number;
  stations: number[];
  bars: number[];
  low: number[];
  figure: number[];
  hold: { kind: string; ranks: number; stack: number[]; voicings: number[][]; cutoff: number[]; stops: number[][] | null; rest: number; full: number; level: number };
  pulse: { hits: number[]; notes: number[][]; level: number; from: number; floor: number; oscillators: number } | null;
  arp: { tones: number[][]; level: number; from: number; swing: number; oscillators: number } | null;
  lead: { range: number[]; rest: number[]; most: number; tones: number[][]; level: number; from: number; oscillators: number } | null;
} {
  const { hold, pulse, arp, lead } = score;
  return {
    world: score.world,
    tier: score.tier,
    bpm: score.bpm,
    beats: score.beats,
    div: score.div,
    steps: score.steps,
    stations: [...score.stations],
    bars: [...score.bars],
    low: [...score.low],
    figure: [...score.figure],
    hold: {
      kind: hold.kind,
      ranks: hold.ranks.length,
      stack: Array.from(hold.voicings[0]),
      voicings: hold.voicings.map((pipes) => Array.from(pipes)),
      cutoff: [...hold.cutoff],
      stops: hold.stops ? hold.stops.map((stop) => [...stop]) : null,
      rest: hold.rest,
      full: hold.full,
      level: hold.level,
    },
    pulse: pulse
      ? { hits: [...pulse.hits], notes: pulse.notes.map((notes) => Array.from(notes)), level: pulse.level, from: pulse.from, floor: pulse.floor, oscillators: 1 + pulse.voice.partials.length }
      : null,
    arp: arp ? { tones: arp.tones.map((tones) => Array.from(tones)), level: arp.level, from: arp.from, swing: arp.voice.swing, oscillators: 1 + arp.voice.partials.length } : null,
    lead: lead
      ? { range: [...lead.range], rest: [...lead.rest], most: lead.most, tones: lead.tones.map((tones) => Array.from(tones)), level: lead.level, from: lead.from, oscillators: 1 + lead.voice.partials.length }
      : null,
  };
}
