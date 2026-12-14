import type { BreakKind, ImpactKind, InspectSound, SfxName } from '../types';
import type { AudioGraph } from './graph';
import { clamp, degreeToHz, hzToDegree, rand } from './shared';

/** Everything the player can trigger: the public names plus the interact confirmation. */
export type OneShot = SfxName | 'activate';

/** Sounds playing at once before new ones are dropped: a pile of crates must not become a wall of noise. */
const MAX_VOICES = 18;

/** Minimum seconds between two plays of the same sound, so doubled-up triggers collapse into one. */
const MIN_GAP: Record<OneShot, number> = {
  'ui-hover': 0.045,
  'ui-open': 0.08,
  'ui-close': 0.08,
  zone: 0.8,
  focus: 0.14,
  ping: 0.16,
  hop: 0.1,
  land: 0.1,
  boost: 0.3,
  respawn: 0.35,
  activate: 0.12,
  countdown: 0.2,
  go: 0.3,
  checkpoint: 0.12,
  finish: 0.5,
  record: 0.5,
  buzzer: 0.3,
  score: 0.25,
  whistle: 0.4,
  collect: 0.05,
  splash: 0.12,
  save: 0.25,
  miss: 0.25,
  ignite: 0.5,
  stage: 0.3,
  cutoff: 0.5,
  latch: 0.15,
  hatch: 0.3,
  // A flurry of flashes is one long roll, not a clap for each.
  thunder: 1.5,
  // Two rocks of a shower never land within two seconds of each other; this is for a doubled trigger.
  strike: 0.25,
};
/** Hopping from world to world on the map must not stack one arrival figure on the next. */
const ARRIVE_GAP = 1.5;
const IMPACT_GAP_ANY = 0.035;
const IMPACT_GAP_KIND = 0.075;
/** Rate-limit keys of the impact voices (they share the table with the named sounds). */
const IMPACT_KEY: Record<ImpactKind, string> = {
  crate: 'impact:crate',
  metal: 'impact:metal',
  ball: 'impact:ball',
  rock: 'impact:rock',
  soft: 'impact:soft',
  rover: 'impact:rover',
};

/** Two props of one kind going down closer together than this are one sound. */
const BREAK_GAP = 0.06;
/** A lamp's glass and sparks last most of a second; a row of lamps gets one set this often. */
const LAMP_GAP = 0.22;

/** These play on the bus that stays audible while the game is paused. */
const UI_SOUNDS: ReadonlySet<OneShot> = new Set<OneShot>(['ui-hover', 'ui-open', 'ui-close']);

/** Scale degrees of the rising run that plays when the rover is put back on its wheels. */
const RESPAWN_RUN = [10, 12, 14, 15, 17] as const;
/** The home chord (A4, D5, F#5): the arrival chime when no place gives its own. */
const HOME_CHIME = [13, 15, 17] as const;
/** Seconds between the notes of an arrival chime. */
const CHIME_STEP = 0.115;
/** D major climbing from D5: the first three notes end a run, all five a personal best. */
const FANFARE_RUN = [15, 17, 18, 20, 22] as const;
/** Glitter after a personal best: D7, F#7, A7, D8. */
const RECORD_SPARKLE = [25, 27, 28, 30] as const;
/** How many times a second the pea of the referee's whistle rattles round. */
const WHISTLE_TRILL_HZ = 37;
/** Level of a clap of thunder of size 1, overhead. */
const THUNDER_LEVEL = 0.62;

interface Voice {
  out: GainNode;
  /** Last node before the bus (the panner when there is one). */
  tail: AudioNode;
  sends: GainNode[];
  pending: number;
}

interface StaticVoice {
  source: AudioBufferSourceNode;
  crackle: AudioBufferSourceNode;
  level: GainNode;
  depth: GainNode;
}

/**
 * One-shot effects, all built from two primitives: an enveloped oscillator (`tone`) and an
 * enveloped, filtered slice of noise (`hiss`). Every voice disconnects itself when its
 * last source ends, so nothing accumulates however long the tab stays open.
 */
export class SfxPlayer {
  /** Counters for the leak check. */
  created = 0;
  active = 0;
  dropped = 0;
  /** Rate-limit key of the sound that played most recently (for the automated checks). */
  last = '';
  /** Break sounds played. */
  broken = 0;

  private readonly ctx: BaseAudioContext;
  private readonly lastPlayed = new Map<string, number>();
  private lastImpact = -1;
  private lastArrival = -1;
  private radio: StaticVoice | null = null;

  constructor(
    private readonly graph: AudioGraph,
    private readonly reducedMotion: boolean,
    /** 0 … 1: how much optional detail (the tinkle of glass, the number of sparks) to build. */
    private readonly detail = 1,
  ) {
    this.ctx = graph.ctx;
  }

  get staticActive(): boolean {
    return this.radio !== null;
  }

  /**
   * @param rate Pitch multiplier.
   * @param pan Where it sits, -1 … 1, for a sound that comes from a place in the world.
   * @param gain Extra attenuation (distance).
   * @returns false when the sound was rate limited or dropped.
   */
  play(name: OneShot, volume = 1, rate = 1, pan = 0, gain = 1): boolean {
    if (name === 'zone') return this.chime(HOME_CHIME, volume * gain, rate);
    if (name === 'splash') return this.splash(volume, pan, gain, rate);
    // Its `rate` is its distance: 1 a crack overhead, 0.5 and below the most distant roll.
    if (name === 'thunder') return this.thunder(volume, pan, gain, clamp(2 * (1 - rate), 0, 1));
    const level = volume * gain;
    if (level <= 0.001 || !this.allow(name, MIN_GAP[name])) return false;
    const ui = UI_SOUNDS.has(name);
    const at = this.ctx.currentTime + 0.005;
    const r = rate;
    const p = this.reducedMotion ? pan * 0.4 : pan;

    switch (name) {
      case 'ui-hover': {
        const v = this.begin(level, ui, p);
        if (!v) return false;
        this.tone(v, 'sine', at, 0.05, 1320 * r, 1320 * r, 0.09, 0.003);
        return true;
      }
      case 'ui-open':
      case 'ui-close': {
        const v = this.begin(level, ui, p);
        if (!v) return false;
        const low = degreeToHz(13) * r; // A4
        const high = degreeToHz(15) * r; // D5
        const first = name === 'ui-open' ? low : high;
        const second = name === 'ui-open' ? high : low;
        this.tone(v, 'triangle', at, 0.11, first, first, 0.15);
        this.tone(v, 'triangle', at + 0.065, 0.2, second, second, 0.16);
        this.tone(v, 'sine', at + 0.065, 0.12, second * 2, second * 2, 0.035);
        return true;
      }
      case 'focus': {
        const v = this.begin(level, ui, p);
        if (!v) return false;
        this.tone(v, 'sine', at, 0.12, degreeToHz(17) * r, degreeToHz(19) * r, 0.1, 0.008);
        return true;
      }
      case 'activate': {
        const v = this.begin(level, ui, p, 0.22);
        if (!v) return false;
        const first = degreeToHz(17) * r; // F#5
        const second = degreeToHz(19) * r; // B5
        this.tone(v, 'triangle', at, 0.09, first, first, 0.14);
        this.tone(v, 'triangle', at + 0.07, 0.26, second, second, 0.16);
        this.tone(v, 'sine', at + 0.07, 0.3, second * 1.5, second * 1.5, 0.04);
        return true;
      }
      case 'ping': {
        const v = this.begin(level, ui, p, 0.15, 0.4);
        if (!v) return false;
        const first = degreeToHz(19) * r; // B5
        const second = degreeToHz(21) * r; // E6
        // Each tone scoops up into its pitch, which is what makes a beep read as "cute".
        this.tone(v, 'triangle', at, 0.085, first * 0.93, first, 0.17, 0.005, true);
        this.tone(v, 'sine', at, 0.085, first * 0.5, first * 0.5, 0.06, 0.005, true);
        this.tone(v, 'triangle', at + 0.1, 0.14, second * 0.93, second, 0.17, 0.005, true);
        this.tone(v, 'sine', at + 0.1, 0.14, second * 0.5, second * 0.5, 0.06, 0.005, true);
        return true;
      }
      case 'hop': {
        const v = this.begin(level, ui, p);
        if (!v) return false;
        this.tone(v, 'sine', at, 0.24, 200 * r, 620 * r, 0.22, 0.006);
        this.tone(v, 'triangle', at, 0.16, 400 * r, 1240 * r, 0.045, 0.006);
        this.hiss(v, 'bandpass', at, 0.16, 1100 * r, 2600 * r, 1.2, 0.09, 0.01);
        return true;
      }
      case 'land': {
        const v = this.begin(level, ui, p);
        if (!v) return false;
        // Small speakers cannot play the sub thump, so a mid layer carries the hit for them.
        this.tone(v, 'sine', at, 0.26, 130 * r, 46 * r, 0.36, 0.004);
        this.tone(v, 'triangle', at, 0.12, 250 * r, 110 * r, 0.1, 0.004);
        this.hiss(v, 'lowpass', at, 0.22, 900 * r, 200 * r, 0.6, 0.4, 0.004);
        return true;
      }
      case 'boost': {
        const soften = this.reducedMotion ? 0.6 : 1;
        const v = this.begin(level * soften, ui, p, 0.12);
        if (!v) return false;
        this.hiss(v, 'bandpass', at, 0.6, 340 * r, 2500 * r, 1.4, 0.45, 0.09);
        this.tone(v, 'triangle', at, 0.42, degreeToHz(5) * r, degreeToHz(15) * r, 0.12, 0.05);
        return true;
      }
      case 'respawn': {
        const soften = this.reducedMotion ? 0.7 : 1;
        const v = this.begin(level * soften, ui, p, 0.45, 0.3);
        if (!v) return false;
        for (let i = 0; i < RESPAWN_RUN.length; i++) {
          const hz = degreeToHz(RESPAWN_RUN[i]) * r;
          this.tone(v, 'sine', at + i * 0.055, 0.4, hz, hz, 0.12, 0.006);
          this.tone(v, 'triangle', at + i * 0.055, 0.12, hz * 2, hz * 2, 0.025, 0.004);
        }
        this.hiss(v, 'bandpass', at, 0.42, 3200 * r, 900 * r, 2, 0.05, 0.03);
        return true;
      }
      case 'countdown': {
        // The three ticks sit on the fifth (A4) and `go` lands on the root above them, so the
        // count resolves like a cadence and the start cannot be mistaken for a fourth tick.
        const v = this.begin(level, ui, p, 0.1);
        if (!v) return false;
        const hz = degreeToHz(13) * r;
        this.tone(v, 'sine', at, 0.13, hz, hz, 0.2, 0.004, true);
        this.tone(v, 'triangle', at, 0.13, hz * 2, hz * 2, 0.04, 0.004, true);
        return true;
      }
      case 'go': {
        const v = this.begin(level, ui, p, 0.35, 0.12);
        if (!v) return false;
        const root = degreeToHz(15) * r; // D5
        this.tone(v, 'triangle', at, 0.42, root, root, 0.14, 0.005, true);
        this.tone(v, 'sine', at, 0.42, root * 2, root * 2, 0.13, 0.005, true);
        this.tone(v, 'sine', at, 0.42, root * 1.5, root * 1.5, 0.045, 0.005, true);
        this.tone(v, 'sine', at, 0.9, root * 4, root * 4, 0.03, 0.004);
        return true;
      }
      case 'checkpoint': {
        const v = this.begin(level, ui, p, 0.25, 0.1);
        if (!v) return false;
        const first = degreeToHz(18) * r; // A5
        const second = degreeToHz(20) * r; // D6
        this.tone(v, 'sine', at, 0.09, first, first, 0.13, 0.003);
        this.tone(v, 'sine', at + 0.065, 0.32, second, second, 0.15, 0.003);
        this.tone(v, 'triangle', at + 0.065, 0.1, second * 2, second * 2, 0.025, 0.002);
        return true;
      }
      case 'finish':
      case 'record': {
        const best = name === 'record';
        const v = this.begin(level, ui, p, best ? 0.5 : 0.4, best ? 0.32 : 0.18);
        if (!v) return false;
        const count = best ? FANFARE_RUN.length : 3;
        const step = best ? 0.075 : 0.085;
        for (let i = 0; i < count; i++) {
          const hz = degreeToHz(FANFARE_RUN[i]) * r;
          this.tone(v, 'triangle', at + i * step, 0.17, hz, hz, 0.12, 0.004);
          this.tone(v, 'sine', at + i * step, 0.1, hz * 2, hz * 2, 0.03, 0.003);
        }
        // The run lands on a held chord: an open D for a finish, the full bright triad for a best.
        const land = at + count * step;
        const hold = best ? 1.5 : 0.8;
        const top = degreeToHz(best ? 23 : 20) * r; // A6 or D6
        this.tone(v, 'triangle', land, hold, top, top, 0.12, 0.005);
        this.tone(v, 'sine', land, hold * 0.8, degreeToHz(18) * r, degreeToHz(18) * r, 0.065, 0.005);
        this.tone(v, 'sine', land, hold, degreeToHz(15) * r, degreeToHz(15) * r, 0.07, 0.005);
        if (!best) return true;
        this.tone(v, 'sine', land, hold, degreeToHz(22) * r, degreeToHz(22) * r, 0.075, 0.005);
        this.tone(v, 'sine', land, hold, degreeToHz(20) * r, degreeToHz(20) * r, 0.075, 0.005);
        for (let i = 0; i < RECORD_SPARKLE.length; i++) {
          const hz = degreeToHz(RECORD_SPARKLE[i]) * r;
          this.tone(v, 'sine', land + 0.2 + i * 0.11, 0.4, hz, hz, 0.028, 0.003);
        }
        return true;
      }
      case 'buzzer': {
        // Two low notes stepping down: "not this time" rather than an alarm.
        const v = this.begin(level, ui, p, 0.12);
        if (!v) return false;
        const first = degreeToHz(8) * r; // A3
        const second = degreeToHz(7) * r; // F#3
        // The second note starts under the release of the first, so there is no gap to thump.
        this.tone(v, 'triangle', at, 0.17, first, first, 0.2, 0.015, true);
        this.tone(v, 'square', at, 0.17, first * 0.5, first * 0.5, 0.022, 0.015, true);
        this.tone(v, 'triangle', at + 0.14, 0.36, second, second * 0.96, 0.2, 0.025);
        this.tone(v, 'square', at + 0.14, 0.3, second * 0.5, second * 0.48, 0.022, 0.025);
        return true;
      }
      case 'score': {
        // "Ta-daa": a short third, then the chord above it left to ring.
        const v = this.begin(level, ui, p, 0.45, 0.28);
        if (!v) return false;
        this.tone(v, 'triangle', at, 0.16, degreeToHz(15) * r, degreeToHz(15) * r, 0.12, 0.004);
        this.tone(v, 'triangle', at, 0.16, degreeToHz(17) * r, degreeToHz(17) * r, 0.1, 0.004);
        const land = at + 0.13;
        this.tone(v, 'triangle', land, 0.8, degreeToHz(18) * r, degreeToHz(18) * r, 0.12, 0.004);
        this.tone(v, 'sine', land, 0.8, degreeToHz(20) * r, degreeToHz(20) * r, 0.12, 0.004);
        this.tone(v, 'sine', land, 0.6, degreeToHz(22) * r, degreeToHz(22) * r, 0.07, 0.004);
        this.tone(v, 'sine', land + 0.05, 0.45, degreeToHz(25) * r, degreeToHz(25) * r, 0.03, 0.003);
        return true;
      }
      case 'whistle': {
        const v = this.begin(level, ui, p, 0.2);
        if (!v) return false;
        this.blow(v, at, 0.52, degreeToHz(27) * r, 0.11); // F#7
        return true;
      }
      case 'save': {
        // Stopped: the padded thump of the catch, and one note that slides down as it dies
        // (from B4 towards D4). The same "not this time" as the buzzer, an octave up and
        // without its edge.
        const v = this.begin(level, ui, p, 0.1);
        if (!v) return false;
        this.tone(v, 'sine', at, 0.2, 170 * r, 66 * r, 0.24, 0.005);
        this.hiss(v, 'lowpass', at, 0.13, 720 * r, 210 * r, 0.6, 0.4, 0.006);
        const from = degreeToHz(14) * r;
        const to = degreeToHz(10) * r;
        this.tone(v, 'triangle', at + 0.03, 0.45, from, to, 0.15, 0.012);
        this.tone(v, 'sine', at + 0.03, 0.4, from * 0.5, to * 0.5, 0.08, 0.012);
        return true;
      }
      case 'miss': {
        // A sigh: two soft notes a step apart (F#5, E5) with breath behind them, the second
        // drooping as it fades. It stops on the second of the scale, so it never sounds final.
        const v = this.begin(level, ui, p, 0.3);
        if (!v) return false;
        const first = degreeToHz(17) * r;
        const second = degreeToHz(16) * r;
        this.tone(v, 'sine', at, 0.26, first, first, 0.14, 0.03);
        this.tone(v, 'triangle', at, 0.2, first * 0.5, first * 0.5, 0.04, 0.03);
        this.tone(v, 'sine', at + 0.2, 0.52, second, second * 0.94, 0.14, 0.035);
        this.tone(v, 'triangle', at + 0.2, 0.4, second * 0.5, second * 0.47, 0.04, 0.035);
        this.hiss(v, 'bandpass', at, 0.62, 1900 * r, 850 * r, 0.9, 0.055, 0.07);
        return true;
      }
      case 'collect': {
        // `rate` is pulled onto the nearest note of the scale, so a climbing streak of
        // pickups plays up the scale instead of sliding out of tune.
        const v = this.begin(level, ui, p, 0.12);
        if (!v) return false;
        const degree = hzToDegree(degreeToHz(18) * r);
        const first = degreeToHz(degree);
        const second = degreeToHz(degree + 2);
        this.tone(v, 'sine', at, 0.05, first, first, 0.14, 0.002);
        this.tone(v, 'sine', at + 0.04, 0.17, second, second, 0.15, 0.002);
        this.tone(v, 'triangle', at + 0.04, 0.07, second * 2, second * 2, 0.025, 0.002);
        return true;
      }
      case 'ignite': {
        // A spark, then the swell of the chamber lighting: it peaks two thirds of a second in
        // and hands over to the thrust loop, which is rising under it by then.
        const v = this.begin(level, ui, p, 0.3);
        if (!v) return false;
        this.hiss(v, 'highpass', at, 0.03, 4200, 4200, 0.7, 0.2, 0.001);
        this.tone(v, 'square', at, 0.035, 150 * r, 110 * r, 0.04, 0.001);
        this.hiss(v, 'lowpass', at + 0.04, 1.3, 170 * r, 1700 * r, 0.7, 0.5, 0.62);
        this.hiss(v, 'bandpass', at + 0.5, 0.6, 330 * r, 150 * r, 0.8, 0.42, 0.12);
        this.tone(v, 'sine', at + 0.04, 0.9, 38 * r, 92 * r, 0.3, 0.45);
        this.tone(v, 'triangle', at + 0.04, 0.8, 76 * r, 184 * r, 0.1, 0.45);
        return true;
      }
      case 'stage': {
        // Clamps letting go: a dull metal clunk with a few partials that do not agree, then
        // the puff of the gas that pushed the stage away.
        const v = this.begin(level, ui, p, 0.3);
        if (!v) return false;
        const base = 182 * r;
        this.tone(v, 'sine', at, 0.2, 96 * r, 48 * r, 0.32, 0.003);
        this.tone(v, 'sine', at, 0.3, base, base * 0.97, 0.22, 0.002);
        this.tone(v, 'sine', at, 0.2, base * 1.47, base * 1.47, 0.13, 0.002);
        this.tone(v, 'sine', at, 0.13, base * 2.71, base * 2.71, 0.08, 0.002);
        this.tone(v, 'sine', at, 0.08, base * 4.1, base * 4.1, 0.045, 0.002);
        this.hiss(v, 'bandpass', at, 0.05, 820 * r, 520 * r, 1.2, 0.5, 0.001);
        this.hiss(v, 'bandpass', at + 0.05, 0.5, 1500 * r, 520 * r, 0.8, 0.22, 0.04);
        this.hiss(v, 'highpass', at + 0.05, 0.38, 2600, 2600, 0.5, 0.11, 0.03);
        return true;
      }
      case 'cutoff': {
        // What the dry thrust loop cannot do: the roar running down into the room after the
        // engine has stopped.
        const v = this.begin(level, ui, p, 0.6);
        if (!v) return false;
        this.hiss(v, 'lowpass', at, 1.8, 900 * r, 110 * r, 0.6, 0.34, 0.012);
        this.hiss(v, 'bandpass', at, 0.9, 420 * r, 180 * r, 0.8, 0.2, 0.012);
        this.tone(v, 'sine', at, 1.2, 68 * r, 30 * r, 0.2, 0.012);
        this.tone(v, 'triangle', at, 0.9, 136 * r, 52 * r, 0.07, 0.012);
        return true;
      }
      case 'latch': {
        // Something heavy set down on its seat: the weight, the ring of the collar it landed
        // in, and the lock snapping shut a moment later.
        const v = this.begin(level, ui, p, 0.25);
        if (!v) return false;
        const base = 262 * r;
        this.tone(v, 'sine', at, 0.24, 122 * r, 52 * r, 0.4, 0.003);
        this.tone(v, 'triangle', at, 0.1, 244 * r, 122 * r, 0.12, 0.003);
        this.hiss(v, 'bandpass', at, 0.045, 1700 * r, 1100 * r, 1.4, 0.45, 0.001);
        this.tone(v, 'sine', at, 0.36, base, base, 0.15, 0.002);
        this.tone(v, 'sine', at, 0.25, base * 1.52, base * 1.52, 0.09, 0.002);
        this.tone(v, 'sine', at, 0.15, base * 2.4, base * 2.4, 0.05, 0.002);
        this.hiss(v, 'highpass', at + 0.09, 0.025, 3000, 3000, 0.7, 0.2, 0.001);
        this.tone(v, 'square', at + 0.09, 0.03, 900 * r, 700 * r, 0.03, 0.001);
        return true;
      }
      case 'hatch': {
        // Pneumatics: the seal letting go, air running out while the servo winds down, and
        // the soft stop at the end of the travel.
        const v = this.begin(level, ui, p, 0.15);
        if (!v) return false;
        this.hiss(v, 'highpass', at, 0.22, 4200, 4200, 0.6, 0.2, 0.004);
        this.hiss(v, 'bandpass', at, 0.9, 2600 * r, 700 * r, 1.2, 0.3, 0.03);
        this.tone(v, 'triangle', at + 0.05, 0.75, 168 * r, 112 * r, 0.06, 0.05, true);
        this.tone(v, 'sine', at + 0.8, 0.16, 112 * r, 56 * r, 0.26, 0.003);
        this.hiss(v, 'lowpass', at + 0.8, 0.1, 900 * r, 300 * r, 0.6, 0.3, 0.003);
        return true;
      }
      case 'strike': {
        // A rock landing. No air carries it: what is heard is the ground, through the wheels.
        const v = this.begin(level, ui, p, 0.25);
        if (!v) return false;
        this.tone(v, 'sine', at, 0.7, 96 * r, 30, 0.5, 0.004);
        // Small speakers cannot play the sub thump, so a mid layer carries the hit for them.
        this.tone(v, 'triangle', at, 0.16, 210 * r, 90 * r, 0.12, 0.004);
        this.hiss(v, 'lowpass', at, 1.4, 520 * r, 90, 0.5, 0.5, 0.01);
        // Grit raining back, a moment later.
        this.hiss(v, 'bandpass', at + 0.12, 0.9, 2400 * r, 900, 1.2, 0.1, 0.05);
        return true;
      }
    }
  }

  /** A plucked string with the pick attack, or one stroke of a record under the needle.
   * Scratching in opposite directions reverses both the pitch and the noise sweep.
   * Each gesture uses the same finite voice pool as every other short effect. */
  instrument(note: { midi: number; delay?: number } | { scratch: number }): void {
    const at = this.ctx.currentTime + 0.005;
    if ('scratch' in note) {
      if (!this.allow('instrument:scratch', 0.035)) return;
      const v = this.begin(0.84, true);
      if (!v) return;
      const rate = clamp(Math.abs(note.scratch), 0.25, 2.5);
      const from = note.scratch < 0 ? 630 * rate : 94;
      const to = note.scratch < 0 ? 94 : 630 * rate;
      this.hiss(v, 'bandpass', at, 0.14, from * 4, to * 4, 2.5, 0.27);
      this.tone(v, 'triangle', at, 0.14, from, to, 0.105);
    } else {
      if (!this.allow('instrument:' + note.midi, 0.023)) return;
      const v = this.begin(0.85, true);
      if (!v) return;
      const hz = 440 * 2 ** ((note.midi - 69) / 12);
      const start = at + (note.delay ?? 0);
      this.hiss(v, 'bandpass', start, 0.035, 3400, 1400, 1.1, 0.072);
      this.tone(v, 'triangle', start, 0.82, hz * 1.008, hz, 0.15, 0.003);
      this.tone(v, 'sine', start, 0.32, hz * 2, hz * 2, 0.055);
      this.tone(v, 'sine', start, 0.17, hz * 3, hz * 3, 0.032);
    }
  }

  /**
   * One voice per inspection. The written page pauses the world immediately, so let the
   * tail play on the UI bus. All sources go through the usual voice limit and end cleanup.
   */
  inspect(sound: InspectSound): boolean {
    if (!this.allow(`inspect:${sound}`, MIN_GAP.activate)) return false;
    const v = this.begin(1, true);
    if (!v) return false;
    const at = this.ctx.currentTime + 0.005;
    switch (sound) {
      case 'camera':
        // Switch, latch and the record light.
        this.hiss(v, 'bandpass', at, 0.055, 3900, 900, 1.7, 0.24);
        this.hiss(v, 'highpass', at + 0.052, 0.046, 1800, 3600, 1, 0.11);
        this.tone(v, 'sine', at + 0.09, 0.17, 988, 988, 0.09, 0.006);
        break;
      case 'buoys':
        this.hiss(v, 'lowpass', at, 0.47, 4300, 550, 1.4, 0.17, 0.04);
        for (let i = 0; i < 4; i++) this.tone(v, 'sine', at + i * 0.065, 0.12, 280 + i * 85, 770 + i * 140, 0.065);
        break;
      case 'football':
        for (const t of [0, 0.28]) {
          this.tone(v, 'sine', at + t, 0.21, 158, 61, t ? 0.14 : 0.25);
          this.hiss(v, 'lowpass', at + t, 0.09, 1700, 180, 1, t ? 0.1 : 0.2);
        }
        break;
      case 'dumbbell':
        this.hiss(v, 'bandpass', at, 0.1, 1300, 450, 1.6, 0.24);
        for (const hz of [364, 845, 1580]) this.tone(v, 'sine', at + 0.025, 0.38, hz, hz * 0.99, 0.08);
        break;
      case 'loop':
      case 'globe': {
        const notes = sound === 'loop' ? [10, 12, 13, 10] : [13, 15, 18];
        notes.forEach((degree, i) => {
          const hz = degreeToHz(degree);
          this.tone(v, 'sine', at + i * 0.115, 0.36, hz, hz, 0.13, 0.009);
        });
        break;
      }
      case 'guitar':
        // D3, A3, D4, F#4. The pick reaches each string a little later than the last.
        [5, 8, 10, 12].forEach((degree, i) => {
          const hz = degreeToHz(degree);
          const pluck = at + i * 0.026;
          this.hiss(v, 'bandpass', pluck, 0.031, 3400, 1200, 1.1, 0.06);
          this.tone(v, 'triangle', pluck, 0.95 - i * 0.055, hz * 1.002, hz, 0.105, 0.002);
          this.tone(v, 'sine', pluck, 0.36, hz * 2, hz * 2, 0.04, 0.003);
        });
        break;
      case 'turntable':
        this.tone(v, 'triangle', at, 0.12, 205, 58, 0.17);
        this.hiss(v, 'highpass', at, 0.58, 2300, 3900, 0.8, 0.038, 0.02);
        for (const t of [0.021, 0.06, 0.162, 0.275, 0.297]) this.hiss(v, 'bandpass', at + t, 0.017, 2700, 650, 1, 0.13, 0.001);
        break;
      case 'easel':
        this.hiss(v, 'bandpass', at, 0.072, 2500, 460, 0.8, 0.31);
        this.tone(v, 'triangle', at, 0.08, 575, 236, 0.13);
        this.hiss(v, 'bandpass', at + 0.09, 0.29, 900, 3500, 1, 0.1, 0.09);
        break;
      case 'lens':
        for (let i = 0; i < 3; i++) this.tone(v, 'triangle', at + 0.075 * i, 0.092, 720 + i * 310, 570 + i * 310, 0.11);
        break;
      case 'plant':
        this.hiss(v, 'bandpass', at, 0.32, 1300, 4500, 1.1, 0.105, 0.06);
        this.hiss(v, 'bandpass', at + 0.15, 0.31, 3800, 1550, 1.6, 0.12, 0.065);
        break;
      case 'lantern':
        this.hiss(v, 'highpass', at, 0.042, 2400, 1700, 1, 0.12);
        for (const t of [0.08, 0.39]) {
          this.tone(v, 'sine', at + t, 0.14, 128, 67, 0.16);
          this.hiss(v, 'lowpass', at + t, 0.19, 1300, 310, 1, 0.15, 0.022);
        }
        break;
    }
    return true;
  }

  /**
   * A place's arrival chime: its own few notes (scale degrees), evenly spaced and left to ring.
   * @param delay Seconds from now, on the audio clock.
   */
  chime(notes: readonly number[], volume = 1, rate = 1, delay = 0): boolean {
    if (volume <= 0.001 || !this.allow('zone', MIN_GAP.zone)) return false;
    const v = this.begin(volume, false, 0, 0.5, 0.22);
    if (!v) return false;
    const at = this.ctx.currentTime + 0.005 + delay;
    for (let i = 0; i < notes.length; i++) {
      const hz = degreeToHz(notes[i]) * rate;
      const start = at + i * CHIME_STEP;
      this.tone(v, 'sine', start, 1.25, hz, hz, Math.max(0.09, 0.15 - i * 0.02), 0.006);
      this.tone(v, 'sine', start, 0.5, hz * 2, hz * 2, 0.045, 0.004);
      this.tone(v, 'sine', start, 0.22, hz * 3.01, hz * 3.01, 0.018, 0.003);
    }
    return true;
  }

  /**
   * Landing on a world: its notes laid out wider and left to ring longer than a place's chime,
   * over a low root that swells in under them. It takes the chime's turn, so the place the
   * rover lands in does not chime straight over it.
   */
  arrive(notes: readonly number[], root: number, volume = 1): boolean {
    if (volume <= 0.001) return false;
    const now = this.ctx.currentTime;
    const before = this.lastArrival;
    if (before >= 0 && now - before < ARRIVE_GAP) return false;
    const v = this.begin(volume, false, 0, 0.55, 0.3);
    if (!v) return false;
    this.lastArrival = now;
    this.lastPlayed.set('zone', now);
    this.last = 'arrive';
    const at = now + 0.005;
    const low = degreeToHz(root);
    this.tone(v, 'sine', at, 2.6, low, low, 0.11, 0.5);
    this.tone(v, 'triangle', at, 2.2, low * 2, low * 2, 0.035, 0.6);
    for (let i = 0; i < notes.length; i++) {
      const hz = degreeToHz(notes[i]);
      const start = at + 0.12 + i * 0.17;
      this.tone(v, 'sine', start, 1.9, hz, hz, Math.max(0.07, 0.12 - i * 0.012), 0.008);
      this.tone(v, 'sine', start, 0.7, hz * 2, hz * 2, 0.035, 0.005);
    }
    return true;
  }

  /**
   * A prop giving way under the rover: the snap itself, by what it was. The clang of its
   * pieces coming down is not here; that is theirs to make when they land (`impact`).
   * @param level 0 … 1 from the closing speed.
   * @param gain Extra attenuation (distance).
   * @param lit It carried a lamp: the glass goes, and the wiring spits for a moment.
   * @param crowded Others have just gone down too: only the crack of this one is added.
   */
  shatter(kind: BreakKind, level: number, pan: number, gain: number, lit: boolean, crowded = false): boolean {
    const volume = (0.4 + 0.6 * level) * gain;
    if (volume < 0.02 || !this.allow(`break:${kind}`, BREAK_GAP)) return false;
    const v = this.begin(volume, false, this.reducedMotion ? pan * 0.4 : pan, crowded ? 0 : 0.22);
    if (!v) return false;
    this.broken++;

    const at = this.ctx.currentTime + 0.003;
    const r = rand(0.92, 1.08);
    // A harder hit tears for longer.
    const long = 0.75 + 0.5 * level;
    switch (kind) {
      case 'sign':
        // A board on a thin post: the flat slap of the board, its rattle, the post cracking under it.
        this.hiss(v, 'lowpass', at, 0.08, 1800 * r, 500 * r, 0.6, 0.8, 0.001);
        this.tone(v, 'sine', at, 0.1, 215 * r, 120 * r, 0.28, 0.002);
        this.hiss(v, 'highpass', at, 0.03, 2800, 2800, 0.7, 0.3, 0.001);
        if (crowded) break;
        this.hiss(v, 'lowpass', at + 0.06, 0.07, 1500 * r, 480 * r, 0.6, 0.28, 0.001);
        this.tone(v, 'sine', at + 0.06, 0.07, 180 * r, 110 * r, 0.09, 0.002);
        this.tone(v, 'triangle', at + 0.01, 0.16 * long, 300 * r, 140 * r, 0.05, 0.003);
        break;
      case 'cone':
        // Hollow plastic: a round bonk an octave above anything metal here, and no ring at all.
        this.tone(v, 'sine', at, 0.1, 520 * r, 300 * r, 0.32, 0.002);
        this.tone(v, 'triangle', at, 0.05, 1040 * r, 700 * r, 0.08, 0.002);
        this.hiss(v, 'bandpass', at, 0.04, 900 * r, 700 * r, 2, 0.3, 0.002);
        if (crowded) break;
        this.tone(v, 'sine', at + 0.07, 0.07, 430 * r, 290 * r, 0.09, 0.003);
        break;
      case 'rail':
        // A rail buckling: the crack, then metal dragged out of shape, two partials sagging together.
        this.hiss(v, 'highpass', at, 0.03, 2400, 2400, 0.7, 0.42, 0.001);
        this.hiss(v, 'bandpass', at, 0.2 * long, 900 * r, 2300 * r, 4, 0.4, 0.012);
        this.tone(v, 'sine', at, 0.11, 150 * r, 72 * r, 0.22, 0.003);
        if (crowded) break;
        this.tone(v, 'sine', at, 0.3 * long, 335 * r, 250 * r, 0.13, 0.004);
        this.tone(v, 'sine', at, 0.26 * long, 502 * r, 372 * r, 0.085, 0.004);
        this.tone(v, 'sawtooth', at + 0.01, 0.2 * long, 168 * r, 96 * r, 0.055, 0.006);
        break;
      case 'panel':
        // A big sheet going over flat: air slapped out from under it, the plate wobbling, a
        // rattle as it settles.
        this.hiss(v, 'lowpass', at, 0.24, 1400 * r, 300 * r, 0.6, 0.75, 0.004);
        this.tone(v, 'sine', at, 0.3, 96 * r, 46 * r, 0.3, 0.004);
        if (crowded) break;
        this.tone(v, 'triangle', at, 0.34 * long, 148 * r, 92 * r, 0.09, 0.006);
        this.hiss(v, 'bandpass', at + 0.07, 0.06, 620 * r, 520 * r, 1, 0.3, 0.002);
        this.hiss(v, 'bandpass', at + 0.16, 0.05, 700 * r, 560 * r, 1, 0.16, 0.002);
        break;
      case 'mast':
        // A post twice the weight: the same snap lower and longer, with a thud where it parts.
        this.hiss(v, 'highpass', at, 0.04, 2100, 2100, 0.7, 0.5, 0.001);
        this.hiss(v, 'bandpass', at, 0.08, 1100 * r, 480 * r, 1.5, 0.5, 0.001);
        this.tone(v, 'sine', at, 0.26, 112 * r, 46 * r, 0.3, 0.003);
        if (crowded) break;
        this.tone(v, 'sawtooth', at, 0.36 * long, 124 * r, 46 * r, 0.075, 0.006);
        this.tone(v, 'triangle', at + 0.015, 0.44 * long, 212 * r, 78 * r, 0.075, 0.006);
        break;
      case 'post':
      default:
        // A metal post snapping at the foot: a crack, the knock of the wall giving with the
        // weight of the rover behind it, and the short groan of it bending over. No ring:
        // that comes when it lands.
        this.hiss(v, 'highpass', at, 0.035, 2600, 2600, 0.7, 0.5, 0.001);
        this.hiss(v, 'bandpass', at, 0.07, 1500 * r, 700 * r, 1.5, 0.55, 0.001);
        this.tone(v, 'sine', at, 0.12, 165 * r, 76 * r, 0.24, 0.003);
        if (crowded) break;
        this.tone(v, 'sawtooth', at, 0.22 * long, 190 * r, 70 * r, 0.09, 0.005);
        this.tone(v, 'triangle', at + 0.01, 0.3 * long, 310 * r, 120 * r, 0.1, 0.005);
        break;
    }
    if (lit && this.allow('break:lamp', LAMP_GAP)) this.lampOut(v, at, crowded);
    return true;
  }

  /** Counts a break as a chassis hit so the contact that goes with it does not thump on top. */
  noteBreak(): void {
    this.lastPlayed.set(IMPACT_KEY.rover, this.ctx.currentTime);
  }

  /**
   * Something hits the water. `size` 0 … 1.5 sets everything at once: a pebble is a short
   * bright plip, a rover is a long low crash with a plunge under it and a tail of spray.
   * @param gain Extra attenuation (distance).
   */
  splash(size: number, pan = 0, gain = 1, rate = 1): boolean {
    const s = clamp(size, 0, 1.5);
    const volume = 0.7 * s ** 0.7 * gain;
    if (volume < 0.02 || !this.allow('splash', MIN_GAP.splash)) return false;
    const v = this.begin(volume, false, this.reducedMotion ? pan * 0.4 : pan, s > 0.45 ? 0.16 : 0);
    if (!v) return false;
    const at = this.ctx.currentTime + 0.005;
    const r = rate;
    const big = Math.min(s, 1);

    // The slap of the surface, then the hiss of what was thrown up falling back.
    this.hiss(v, 'lowpass', at, 0.16 + 0.5 * s, (2800 - 1300 * big) * r, 340 * r, 0.6, 0.4, 0.004);
    this.hiss(v, 'highpass', at, 0.28 + 0.7 * s, 2400 * r, 2400 * r, 0.5, 0.09 + 0.07 * big, 0.03 + 0.05 * s);
    if (s > 0.25) this.tone(v, 'sine', at, 0.18 + 0.2 * s, 150 * r, 55 * r, 0.24 * big, 0.006);
    // Droplets landing afterwards: short upward chirps, the most "watery" sound there is.
    const drops = 1 + Math.round(3 * big);
    for (let i = 0; i < drops; i++) {
      const start = at + 0.09 + Math.random() * (0.2 + 0.5 * s);
      const hz = rand(520, 1100) * r;
      this.tone(v, 'sine', start, rand(0.05, 0.08), hz, hz * rand(1.5, 2), 0.05, 0.004);
    }
    return true;
  }

  /**
   * Thunder. `size` 0 … 1.5 is how big the clap is; `far` 0 … 1 how far off: overhead it
   * opens with the crack of the bolt, far away the crack is gone, the body comes in slowly
   * and what is left is the roll. Under it a sub drop for the speakers that have one and a
   * band above it for the ones that do not, and three echoes of the body rolling away.
   * @param gain Extra attenuation (distance from the rover).
   */
  thunder(size: number, pan = 0, gain = 1, far = 0.6): boolean {
    const s = clamp(size, 0, 1.5);
    const f = clamp(far, 0, 1);
    const volume = THUNDER_LEVEL * s ** 0.8 * (1 - 0.45 * f) * gain;
    if (volume < 0.02 || !this.allow('thunder', MIN_GAP.thunder)) return false;
    const v = this.begin(volume, false, this.reducedMotion ? pan * 0.4 : pan, 0.5);
    if (!v) return false;
    const near = 1 - f;
    const at = this.ctx.currentTime + 0.005;
    if (near > 0.15) {
      this.hiss(v, 'highpass', at, 0.09, 2600, 2600, 0.7, 0.4 * near, 0.001);
      this.hiss(v, 'bandpass', at, 0.24, 1700, 420, 0.8, 0.55 * near, 0.002);
    }
    // Sound takes its time over the distance, and arrives with its edges worn off.
    const body = at + 0.3 * f;
    const swell = 0.02 + 0.3 * f;
    this.hiss(v, 'lowpass', body, 2.2 + 1.3 * f, 520 - 200 * f, 110, 0.6, 0.8, swell);
    this.tone(v, 'sine', body, 1.5, 62, 33, 0.36, swell);
    // The band a speaker with no bass plays: without it a distant roll would be nothing at all there.
    this.hiss(v, 'bandpass', body, 1.8 + 0.7 * f, 460, 240, 0.7, 0.75, swell);
    let roll = body + 0.5;
    for (let i = 0; i < 3; i++) {
      this.hiss(v, 'lowpass', roll, rand(0.7, 1.2), rand(320, 480), 150, 0.6, 0.5 * 0.72 ** i, 0.09 + 0.1 * f);
      roll += rand(0.38, 0.62);
    }
    return true;
  }

  /**
   * A collision voice per material.
   * @param level 0 … 1 from the impact force; also lengthens ringing materials.
   * @param gain Extra attenuation (distance).
   * @param layered Sounds together with another impact, so the gap between impacts does not apply.
   */
  impact(kind: ImpactKind, level: number, pan: number, gain = 1, layered = false): boolean {
    const now = this.ctx.currentTime;
    if (!layered && now - this.lastImpact < IMPACT_GAP_ANY) return false;
    const volume = (0.12 + 0.88 * level ** 1.4) * gain;
    if (volume < 0.02 || !this.allow(IMPACT_KEY[kind], IMPACT_GAP_KIND)) return false;
    // Only metal rings long enough to be worth waking the reverb for.
    const v = this.begin(volume, false, this.reducedMotion ? pan * 0.4 : pan, kind === 'metal' ? 0.25 : 0);
    if (!v) return false;
    this.lastImpact = now;

    const at = now + 0.003;
    const r = rand(0.92, 1.08);
    switch (kind) {
      case 'crate':
        // Hollow box: a knock with two short body resonances over a low thump.
        this.hiss(v, 'bandpass', at, 0.07, 560 * r, 430 * r, 1.4, 0.9);
        this.tone(v, 'sine', at, 0.07, 345 * r, 310 * r, 0.2, 0.002);
        this.tone(v, 'sine', at, 0.045, 610 * r, 560 * r, 0.1, 0.002);
        this.tone(v, 'sine', at, 0.12, 150 * r, 92 * r, 0.26, 0.003);
        break;
      case 'metal': {
        // Inharmonic partials ring like sheet metal; harder hits ring longer.
        const ring = 0.5 + 0.5 * level;
        const base = 410 * r;
        this.tone(v, 'sine', at, 0.55 * ring, base, base, 0.2, 0.002);
        this.tone(v, 'sine', at, 0.4 * ring, base * 1.51, base * 1.51, 0.14, 0.002);
        this.tone(v, 'sine', at, 0.27 * ring, base * 2.33, base * 2.33, 0.09, 0.002);
        this.tone(v, 'sine', at, 0.16 * ring, base * 3.47, base * 3.47, 0.05, 0.002);
        this.hiss(v, 'highpass', at, 0.03, 3000, 3000, 0.7, 0.16, 0.001);
        break;
      }
      case 'ball':
        // Rubber: a fast downward chirp with almost no noise.
        this.tone(v, 'sine', at, 0.17, 270 * r, 128 * r, 0.4, 0.004);
        this.tone(v, 'triangle', at, 0.08, 540 * r, 260 * r, 0.07, 0.003);
        break;
      case 'rock':
        // Dense and dead: a crack and some grit over a short thud.
        this.hiss(v, 'lowpass', at, 0.09, 1300 * r, 380 * r, 0.8, 0.6, 0.002);
        this.hiss(v, 'bandpass', at, 0.03, 2100 * r, 1700 * r, 1.5, 0.3, 0.001);
        this.tone(v, 'sine', at, 0.1, 190 * r, 80 * r, 0.3, 0.003);
        break;
      case 'soft':
        // Padded: no click at all, just a slow muffled puff.
        this.hiss(v, 'lowpass', at, 0.2, 520 * r, 180 * r, 0.5, 0.8, 0.014);
        this.tone(v, 'sine', at, 0.14, 170 * r, 95 * r, 0.14, 0.012);
        break;
      case 'rover':
        // Chassis: suspension thump plus a little panel rattle.
        this.tone(v, 'sine', at, 0.14, 150 * r, 62 * r, 0.36, 0.003);
        this.tone(v, 'triangle', at, 0.07, 245 * r, 205 * r, 0.12, 0.002);
        this.hiss(v, 'bandpass', at, 0.06, 1400 * r, 1000 * r, 1.2, 0.3, 0.002);
        break;
      default:
        // A material nobody gave a voice still has to sound: a voice with nothing in it is never released.
        this.tone(v, 'sine', at, 0.1, 190 * r, 80 * r, 0.3, 0.003);
        break;
    }
    return true;
  }

  /** Counts a landing as a chassis hit so the contact event that follows does not double it. */
  noteLanding(): void {
    this.lastPlayed.set(IMPACT_KEY.rover, this.ctx.currentTime);
  }

  /** Radio static for the out-of-range warning: `amount` 0 … 1, and 0 removes it. */
  setStatic(amount: number): void {
    const now = this.ctx.currentTime;
    const a = clamp(amount, 0, 1);
    if (a <= 0.001) {
      const voice = this.radio;
      if (!voice) return;
      this.radio = null;
      voice.level.gain.setTargetAtTime(0, now, 0.06);
      voice.depth.gain.setTargetAtTime(0, now, 0.06);
      voice.source.stop(now + 0.45);
      voice.crackle.stop(now + 0.45);
      return;
    }
    const voice = this.radio ?? (this.radio = this.startStatic());
    const level = 0.24 * a ** 1.5;
    voice.level.gain.setTargetAtTime(level, now, 0.08);
    voice.depth.gain.setTargetAtTime(level * 0.9, now, 0.08);
  }

  dispose(): void {
    this.setStatic(0);
    this.lastPlayed.clear();
  }

  private startStatic(): StaticVoice {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.graph.noise;
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1500;
    band.Q.value = 0.6;
    const level = ctx.createGain();
    level.gain.value = 0;
    source.connect(band);
    band.connect(level);
    level.connect(this.graph.sfxBus);

    // The same noise read ~400× slower is a random wobble of a few dozen hertz: fed into
    // the gain it turns a steady hiss into crackling, dropping-out radio static.
    const crackle = ctx.createBufferSource();
    crackle.buffer = this.graph.noise;
    crackle.loop = true;
    crackle.playbackRate.value = 0.0025;
    const depth = ctx.createGain();
    depth.gain.value = 0;
    crackle.connect(depth);
    depth.connect(level.gain);

    source.start();
    crackle.start(0, Math.random());
    source.onended = () => {
      source.disconnect();
      band.disconnect();
      level.disconnect();
      crackle.disconnect();
      depth.disconnect();
    };
    return { source, crackle, level, depth };
  }

  /**
   * A lamp going out: the pop of the glass and its pieces tinkling down, then the wiring
   * arcing a few times, further apart each time, over a mains hum that sags and dies.
   */
  private lampOut(v: Voice, at: number, crowded: boolean): void {
    this.tone(v, 'sine', at, 0.05, 1900, 700, 0.25, 0.001);
    this.hiss(v, 'highpass', at, 0.09, 5200, 5200, 0.7, 0.35, 0.001);
    if (crowded) return;
    const tinkles = Math.round(2 + 4 * this.detail);
    for (let i = 0; i < tinkles; i++) {
      const hz = rand(3200, 6800);
      this.tone(v, 'sine', at + 0.04 + Math.random() * 0.35, rand(0.04, 0.09), hz, hz * rand(0.97, 1.03), 0.035, 0.002);
    }
    const sparks = Math.round(2 + 6 * this.detail);
    const span = rand(0.5, 0.8);
    for (let i = 0; i < sparks; i++) {
      // Squared: most of them come at once and the last few straggle.
      const t = at + 0.03 + span * (i / sparks) ** 2 + rand(0, 0.03);
      const fade = 1 - (0.6 * i) / sparks;
      this.hiss(v, 'highpass', t, rand(0.012, 0.03), 5000, 5000, 0.8, rand(0.2, 0.4) * fade, 0.0005);
      this.tone(v, 'square', t, 0.03, 120, 90, 0.03 * fade, 0.001);
    }
    this.tone(v, 'sawtooth', at, 0.4, 104, 96, 0.04, 0.004, true);
  }

  private allow(key: string, gap: number): boolean {
    const now = this.ctx.currentTime;
    const last = this.lastPlayed.get(key);
    if (last !== undefined && now - last < gap) return false;
    this.lastPlayed.set(key, now);
    this.last = key;
    return true;
  }

  private begin(volume: number, ui: boolean, pan = 0, reverb = 0, delay = 0): Voice | null {
    if (this.active >= MAX_VOICES) {
      this.dropped++;
      return null;
    }
    const { ctx, graph } = this;
    const out = ctx.createGain();
    out.gain.value = volume;
    let tail: AudioNode = out;
    if (pan !== 0) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -1, 1);
      out.connect(panner);
      tail = panner;
    }
    tail.connect(ui ? graph.uiBus : graph.sfxBus);

    const sends: GainNode[] = [];
    if (reverb > 0) sends.push(this.send(tail, graph.reverbSend, reverb));
    if (delay > 0) sends.push(this.send(tail, graph.delaySend, delay));

    this.created++;
    this.active++;
    return { out, tail, sends, pending: 0 };
  }

  private send(from: AudioNode, to: AudioNode, amount: number): GainNode {
    const node = this.ctx.createGain();
    node.gain.value = amount;
    from.connect(node);
    node.connect(to);
    return node;
  }

  /**
   * Oscillator gliding from `from` to `to` hertz. By default the level decays like a struck
   * object; `sustain` holds it flat and releases at the end, for beeps.
   */
  private tone(
    v: Voice,
    type: OscillatorType,
    at: number,
    duration: number,
    from: number,
    to: number,
    peak: number,
    attack = 0.004,
    sustain = false,
  ): void {
    const ctx = this.ctx;
    const source = ctx.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(from, at);
    if (to !== from) source.frequency.exponentialRampToValueAtTime(to, at + duration * (sustain ? 0.25 : 0.8));
    const envelope = ctx.createGain();
    this.shape(envelope.gain, at, duration, peak, attack, sustain);
    source.connect(envelope);
    envelope.connect(v.out);
    source.start(at);
    source.stop(at + duration + 0.02);
    this.track(v, source, envelope, null);
  }

  /** A slice of noise through a filter sweeping from `from` to `to` hertz. */
  private hiss(
    v: Voice,
    type: BiquadFilterType,
    at: number,
    duration: number,
    from: number,
    to: number,
    q: number,
    peak: number,
    attack = 0.003,
  ): void {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.graph.noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    // Per-block steps are plenty for a sweep, and spare the per-sample coefficient maths.
    filter.frequency.automationRate = 'k-rate';
    filter.frequency.setValueAtTime(from, at);
    if (to !== from) filter.frequency.exponentialRampToValueAtTime(to, at + duration * 0.8);
    const envelope = ctx.createGain();
    this.shape(envelope.gain, at, duration, peak, attack, false);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(v.out);
    source.start(at, Math.random() * 1.5);
    source.stop(at + duration + 0.02);
    this.track(v, source, envelope, filter);
  }

  private shape(gain: AudioParam, at: number, duration: number, peak: number, attack: number, sustain: boolean): void {
    // Shut until its first event: a source that starts a sample ahead of `at` would otherwise
    // put that one sample out at full level, a tick before a sound that swells in.
    gain.value = 0;
    gain.setValueAtTime(0, at);
    gain.linearRampToValueAtTime(peak, at + attack);
    if (sustain) {
      const release = Math.min(0.03, duration * 0.35);
      gain.setValueAtTime(peak, at + duration - release);
      gain.linearRampToValueAtTime(0, at + duration);
    } else {
      // -60 dB at the end: the stop that follows is inaudible.
      gain.exponentialRampToValueAtTime(peak * 0.001, at + duration);
    }
  }

  /**
   * A pea whistle: one piercing tone whose level and pitch are rattled by the pea, with breath
   * noise blown through the same chamber.
   */
  private blow(v: Voice, at: number, duration: number, hz: number, peak: number): void {
    const ctx = this.ctx;
    const end = at + duration;

    const envelope = ctx.createGain();
    envelope.gain.value = 0;
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(peak, at + 0.018);
    envelope.gain.setValueAtTime(peak, end - 0.07);
    envelope.gain.linearRampToValueAtTime(0, end);
    envelope.connect(v.out);
    // The trill: the level swings between about a fifth of full and full.
    const chamber = ctx.createGain();
    chamber.gain.value = 0.6;
    chamber.connect(envelope);

    const pipe = ctx.createOscillator();
    // Breath pressure builds and falls away, and the pitch follows it.
    pipe.frequency.setValueAtTime(hz * 0.96, at);
    pipe.frequency.linearRampToValueAtTime(hz, at + 0.05);
    pipe.frequency.setValueAtTime(hz, end - 0.08);
    pipe.frequency.linearRampToValueAtTime(hz * 0.975, end);
    pipe.connect(chamber);

    const pea = ctx.createOscillator();
    pea.frequency.value = WHISTLE_TRILL_HZ;
    const flutter = ctx.createGain();
    flutter.gain.value = 0.4;
    const warble = ctx.createGain();
    warble.gain.value = hz * 0.022;
    pea.connect(flutter);
    flutter.connect(chamber.gain);
    pea.connect(warble);
    warble.connect(pipe.frequency);

    const breath = ctx.createBufferSource();
    breath.buffer = this.graph.noise;
    breath.loop = true;
    const throat = ctx.createBiquadFilter();
    throat.type = 'bandpass';
    throat.frequency.value = hz;
    throat.Q.value = 2.5;
    const air = ctx.createGain();
    air.gain.value = 0.5;
    breath.connect(throat);
    throat.connect(air);
    air.connect(chamber);

    pipe.start(at);
    pea.start(at);
    breath.start(at, Math.random() * 1.5);
    pipe.stop(end + 0.02);
    pea.stop(end + 0.02);
    breath.stop(end + 0.02);
    this.track(v, pipe, chamber, envelope);
    this.track(v, pea, flutter, warble);
    this.track(v, breath, throat, air);
  }

  private track(v: Voice, source: AudioScheduledSourceNode, envelope: AudioNode, filter: AudioNode | null): void {
    v.pending++;
    source.onended = () => {
      source.disconnect();
      envelope.disconnect();
      filter?.disconnect();
      if (--v.pending > 0) return;
      v.out.disconnect();
      if (v.tail !== v.out) v.tail.disconnect();
      for (const send of v.sends) send.disconnect();
      this.active--;
    };
  }
}
