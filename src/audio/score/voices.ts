/**
 * The voices of the SCORE (audio/score.ts): what the generated music under a world's bed is
 * played on. Two kinds, both made of nodes that live as long as the voice:
 *
 *   HoldVoices   the PIPES: per pipe one to three oscillators into a gain; all pipes into two
 *                fixed panners (even pipes left, odd right), one low-pass and one gain.
 *   MonoVoice    the pulse, the moving figure, the second melody: one oscillator through a
 *                low-pass, beside it up to three partials that do NOT pass that low-pass (a
 *                filter that closes over a note must not close over what carries it on a small
 *                speaker), all into one envelope, the stem's gain, a panner and its sends.
 *
 * WHY persistent voices. `tone` (audio/notes.ts) makes five to nine nodes for every note,
 * which is right for a chime now and then and wrong for a bass four times a second for an
 * hour. Here a NOTE is only automation on nodes that exist: a frequency, the low-pass from
 * bright to dark, and on the envelope a target curve up and a target curve down. A target
 * curve starts from wherever the gain is, so a note that cuts into the last one's tail cannot
 * click, and no note needs an "off": every one dies away by itself. Nothing can be left
 * sounding.
 *
 * RULES IT KEEPS.
 *  - No node per note; nothing allocated after a voice is built.
 *  - A value is sent only when it moved (`turn`, the idiom of audio/weather.ts): a still world
 *    schedules nothing. Every call made to an AudioParam is counted (`Tally.sent`).
 *  - Only `setValueAtTime`, `setTargetAtTime`, `exponentialRampToValueAtTime` and
 *    `cancelScheduledValues`: what every browser has.
 *  - The sends go to the graph's `scoreEcho` and `scoreVerb`, never straight to the echo and
 *    the reverb, so the visitor's Music level reaches the wet share too. Only the second
 *    melody feeds the reverb (it has taken the turn from the bells, so the convolver has no
 *    more to do than before); a sustained voice never does.
 *  - Reduced motion narrows the stereo and nothing else: the pipes' pans × 0.4, a voice's
 *    step from ear to ear × 0.27 (the bells' own ratio, audio/ambience.ts).
 *  - Never detuned: every pitch is a whole degree of the one scale. (A pipe's second sawtooth
 *    a breath sharp is its timbre, as the pad's second oscillator is.)
 *
 * LEVEL is the one table to tune by ear; the mixing desk (audio/lab.ts) shows every line of
 * it. Every number in it is reckoned and has been heard by nobody.
 *
 * DEBUG: none of its own; what these voices do is read through
 * `window.__zemanister.systems.audio.debug.score` (`pipes`, `voices`, `sources`, `pans`, `sent`).
 */
import type { AudioGraph } from '../graph';
import { clamp, degreeToHz } from '../shared';
import type { Rank, ResolvedHold, ResolvedVoice } from './resolve';

/**
 * The levels of the score, as RELATIONS to what sounds at the same moment and not as
 * amplitudes set by likeness: parked, a hold stands 2 dB under its world's pad; at full energy
 * 3 dB over the pad as it is at rest, while the pad itself steps back 3 dB; at a settled
 * cruise the score as a whole stands within 6 dB of motor and wheels, while the engine bus
 * steps back up to 3 dB under the bass. Mutable: the mixing desk moves the lines and
 * `forgetScores` (score/resolve.ts) has the gains reckoned afresh.
 *
 * These are the relations BEFORE the mix's own trim on the whole score (audio/graph.ts
 * MIX.score: 1.25, 1.9 dB more on every line of this table alike), which is where the score
 * is set against everything else that sounds, the bells and the idling motor with the pad. As
 * heard a hold therefore stands level with its pad parked and 5 dB over it at full.
 */
export const LEVEL = {
  /** dB against the world's pad at rest: the hold parked, and the hold at full energy. */
  holdAtRest: -2,
  holdAtFull: 3,
  /** dB against the pad at rest: an organ with every stop open (`swell: 'stops'`). */
  stopsAtFull: 8,
  /** A pipe under degree 10 doubles a note the bed already holds: it speaks at this share of a pipe. */
  lowPipe: 0.5,
  /** Peak of a note's own wave at the bus, before the world's `level` and the visitor's. */
  pulse: 0.08,
  arp: 0.06,
  lead: 0.055,
  /** What the pad keeps at full energy, and the engine bus under a pulse that is all in, at Music Mid: -3 dB each. */
  padRoom: 0.71,
  engineRoom: 0.71,
};
export type LevelKey = keyof typeof LEVEL;

/** How far the desk may move each line: least, most, step. */
export const LEVEL_RANGE: Record<LevelKey, readonly [number, number, number]> = {
  holdAtRest: [-12, 6, 0.5],
  holdAtFull: [-6, 12, 0.5],
  stopsAtFull: [0, 14, 0.5],
  lowPipe: [0, 1, 0.05],
  pulse: [0, 0.2, 0.005],
  arp: [0, 0.2, 0.005],
  lead: [0, 0.2, 0.005],
  padRoom: [0.5, 1, 0.01],
  engineRoom: [0.5, 1, 0.01],
};

/** Calls made to AudioParams, counted where they are made. */
export interface Tally {
  sent: number;
}

/** Time constant of the glide between two control ticks (audio/weather.ts's). */
const GLIDE = 0.15;
/** Time constant of the fade that silences a voice at once (audio/notes.ts's). */
const CUT = 0.012;
/** Where the even and the odd pipes sit, either side of the middle. */
const HOLD_PAN = 0.3;
/** Reduced motion: the pipes' pans, and a sequenced voice's step from ear to ear. */
const CALM_PAN = 0.4;
const CALM_SWING = 0.15 / 0.55;
/** A struck note drops into its pitch in this long. */
const STRIKE_DROP = 0.05;
/** Share of the second melody sent to the reverb. */
const LEAD_VERB = 0.25;
/** The low-pass of a sequenced voice never opens past this, nor closes under that, hertz. */
const BRIGHT_MOST = 16000;
const BRIGHT_LEAST = 40;
/**
 * A pipe that changes note: it dips to half (time constant DIP), its pitch glides (time
 * constant SLIDE) from DIP_FOR on, and it comes back from BACK_AT (time constant BACK); the
 * move is over SETTLED after it began.
 */
const DIP = 0.12;
const DIP_FOR = 0.25;
const SLIDE = 0.06;
const BACK_AT = 0.45;
const BACK = 0.2;
const SETTLED = 1.05;
/** An organ pipe does not slide: it closes in this long, changes, and opens in that long. */
const ORGAN_CLOSE = 0.5;
const ORGAN_OPEN = 0.8;
/**
 * The pipes begin PIPES_IN after they are built (a moment the audio thread has not reached
 * yet, while the hold is still coming up from nothing), and each a QUARTER of its own period
 * after that. Pipes an octave apart that begin in step do not add by power, which is how the
 * resolver reckons a hold (score/resolve.ts): the upper pipe's fundamental meets the second
 * harmonic of the pipe under it head on (two sawtooths) or in step (a sine and its octave).
 * A quarter of its own period late, every pipe stands a quarter turn from the one an octave
 * under it, and there the two add by power. Reckoned on a renderer of this file's own
 * automation, which read what scripts/music.mjs had metered to a hundredth of a decibel: in
 * step, the holds at full energy stood 1.3 to 4.4 dB over their pads for a reckoned 3; a
 * quarter late, 2.1 to 3.6. Not driven. (A pipe that has changed note stands wherever its
 * glide left it.)
 */
const PIPES_IN = 0.05;
const QUARTER = 0.25;
/**
 * A pipe that is changing note and is asked for less than this share of what its move would
 * bring it back to is being shut: the move no longer has its level (`steerPipe`). Under a
 * half, not at it: a pipe that moves from an upper note to a low one asks exactly half of what
 * it left with (LEVEL.lowPipe), and its move is kept.
 */
const SHUT_UNDER = 0.5;

/** Worth scheduling a glide for: the value moved, or nothing was sent yet (`sent` is NaN). */
function moved(value: number, last: number): boolean {
  return !(Math.abs(value - last) <= Math.abs(last) * 0.003 + 1e-5);
}

/** One steered parameter and the last value it was sent, so a still world schedules nothing. */
interface Dial {
  param: AudioParam;
  sent: number;
}

function turn(target: Dial, value: number, now: number, tally: Tally, glide = GLIDE): void {
  // (A value that is no number is never sent: an AudioParam throws on one.)
  if (!Number.isFinite(value) || !moved(value, target.sent)) return;
  target.sent = value;
  target.param.setTargetAtTime(value, now, glide);
  tally.sent++;
}

interface Pipe {
  oscillators: OscillatorNode[];
  level: Dial;
  /** A move is under way between these two audio-clock times: its level is the move's. */
  busyFrom: number;
  busyUntil: number;
  /** The level the move under way (or still to come) brings the pipe back to: what it had when the move was asked for. */
  back: number;
}

/** The pipes of one hold. */
export class HoldVoices {
  /** Where each pipe stands, or is moving to. */
  readonly degrees: Int8Array;
  readonly count: number;
  /** Oscillators running. */
  readonly oscillators: number;
  /** The widest pan of a pipe, as in force. */
  readonly pan: number;
  /** What its world resolved to: the pipes are kept for another world whose hold is built alike (`adopt`). */
  hold: ResolvedHold;

  private readonly sources: OscillatorNode[] = [];
  private readonly nodes: AudioNode[] = [];
  private readonly pipes: Pipe[] = [];
  /**
   * What each pipe speaks at, as it stands. Its own copy: a pipe that waits on the low note of
   * a world left keeps that world's share until it takes a note of the hold in force (`move`).
   */
  private readonly shares: Float32Array;
  private readonly cutoff: Dial;
  private readonly out: Dial;
  private readonly enter: AudioParam;
  private readonly slides: boolean;

  /**
   * @param stack The degree each pipe starts on.
   * @param rise Seconds the pipes take to come in (they are built silent).
   */
  constructor(
    graph: AudioGraph,
    hold: ResolvedHold,
    stack: Int8Array,
    reducedMotion: boolean,
    private readonly tally: Tally,
    now: number,
    rise: number,
  ) {
    const ctx = graph.ctx;
    this.hold = hold;
    this.count = stack.length;
    this.degrees = Int8Array.from(stack);
    this.shares = Float32Array.from(hold.shares);
    this.slides = hold.kind !== 'organ';
    this.pan = HOLD_PAN * (reducedMotion ? CALM_PAN : 1);

    const out = this.keep(ctx.createGain());
    out.gain.value = 0;
    out.connect(graph.scoreIn);
    this.out = { param: out.gain, sent: 0 };
    const enter = this.keep(ctx.createGain());
    enter.gain.value = 0;
    enter.gain.setTargetAtTime(1, now, Math.max(rise, 0.05) / 3);
    enter.connect(out);
    this.enter = enter.gain;

    const filter = this.keep(ctx.createBiquadFilter());
    filter.type = 'lowpass';
    filter.frequency.value = hold.cutoff[0];
    filter.Q.value = hold.q;
    // Steered thirty times a second: far too slowly to need per-sample coefficients.
    filter.frequency.automationRate = 'k-rate';
    filter.connect(enter);
    this.cutoff = { param: filter.frequency, sent: hold.cutoff[0] };

    const sides = [-this.pan, this.pan].map((pan) => {
      const panner = this.keep(ctx.createStereoPanner());
      panner.pan.value = pan;
      panner.connect(filter);
      return panner;
    });

    let oscillators = 0;
    for (let i = 0; i < this.count; i++) {
      const hz = degreeToHz(stack[i]);
      // Every oscillator of the pipe at the same instant: a quarter of the pipe's period after the others' common start.
      const from = now + PIPES_IN + QUARTER / hz;
      const gain = this.keep(ctx.createGain());
      gain.gain.value = 0;
      gain.connect(sides[i % 2]);
      const pipe: Pipe = { oscillators: [], level: { param: gain.gain, sent: 0 }, busyFrom: 0, busyUntil: 0, back: 0 };
      for (const rank of hold.ranks) {
        const oscillator = ctx.createOscillator();
        oscillator.type = rank.wave;
        oscillator.frequency.value = hz * rank.ratio;
        if (rank.level === 1) {
          oscillator.connect(gain);
        } else {
          const share = this.keep(ctx.createGain());
          share.gain.value = rank.level;
          oscillator.connect(share);
          share.connect(gain);
        }
        oscillator.start(from);
        this.sources.push(oscillator);
        pipe.oscillators.push(oscillator);
        oscillators++;
      }
      this.pipes.push(pipe);
    }
    this.oscillators = oscillators;
  }

  /**
   * Another world's hold, built alike (the same kind, as many pipes and oscillators): the
   * pipes stay and take its low-pass; the score moves them onto its notes. A pipe that already
   * stands on its note there takes its share now (the same hold reckoned afresh by the desk);
   * every other takes it as it moves (`move`). Nothing is sent here: `turn` sends whatever
   * differs from the last value on the next tick, and a move dips from the level in force.
   */
  adopt(hold: ResolvedHold): void {
    this.hold = hold;
    const stack = hold.voicings[0];
    for (let i = 0; i < this.count; i++) {
      if (stack[i] === this.degrees[i]) this.shares[i] = hold.shares[i];
    }
  }

  /** The gain of all the pipes together. */
  steerOut(value: number, now: number): void {
    turn(this.out, value, now, this.tally);
  }

  /** The corner of their low-pass, hertz. */
  steerCutoff(hz: number, now: number): void {
    turn(this.cutoff, hz, now, this.tally);
  }

  /**
   * How far one pipe is open, 0 … 1. Held back while that pipe is changing note, unless it is
   * asked to shut. A move comes back to the level the pipe had when the move was ASKED for,
   * and pipes that move together are staggered: left to finish, a move brought its pipe up to
   * that old level through a countdown's breath, under a tuning tone, or after the stops had
   * closed with the drone. So a pipe asked for less than SHUT_UNDER of what its move comes
   * back to is taken out of the move, begun or still to come, and steered: its change of note
   * stays, its way back is cancelled.
   */
  steerPipe(index: number, level: number, now: number): void {
    const pipe = this.pipes[index];
    const wanted = level * this.shares[index];
    if (pipe.busyUntil > 0) {
      if (now >= pipe.busyUntil) {
        // The move came back to the level it left with: whatever is wanted now is sent afresh.
        pipe.busyUntil = 0;
        pipe.level.sent = Number.NaN;
      } else if (wanted < SHUT_UNDER * pipe.back) {
        pipe.level.param.cancelScheduledValues(now);
        this.tally.sent++;
        pipe.busyUntil = 0;
        pipe.level.sent = Number.NaN;
      } else if (now >= pipe.busyFrom) {
        return;
      }
    }
    turn(pipe.level, wanted, now, this.tally);
  }

  /** How far a pipe was last asked to be open, its share included (for the debug's `pipes`). */
  levelOf(index: number): number {
    const sent = this.pipes[index].level.sent;
    const share = this.shares[index];
    return Number.isNaN(sent) || share <= 0 ? 0 : sent / share;
  }

  /**
   * One pipe to another note, from `at` on: a dip, a glide and back, or for an organ a close,
   * a change and an opening. With `snap` the pitch changes at once and the level is left
   * alone: for a change nobody can hear (behind a curtain, or a pipe that is closed).
   */
  move(index: number, degree: number, at: number, snap: boolean): void {
    const pipe = this.pipes[index];
    this.degrees[index] = degree;
    // It is a pipe of the hold in force from here on, and speaks at its share there.
    this.shares[index] = this.hold.shares[index];
    const hz = degreeToHz(degree);
    const ranks = this.hold.ranks;
    const gain = pipe.level.param;
    const level = Number.isNaN(pipe.level.sent) ? 0 : pipe.level.sent;
    if (snap) {
      for (let i = 0; i < pipe.oscillators.length; i++) {
        const frequency = pipe.oscillators[i].frequency;
        frequency.cancelScheduledValues(at);
        frequency.setValueAtTime(hz * ranks[i].ratio, at);
      }
      this.tally.sent += 2 * pipe.oscillators.length;
      return;
    }
    // A move still under way (two stations in a few seconds) must not finish over this one.
    gain.cancelScheduledValues(at);
    const changeAt = at + (this.slides ? DIP_FOR : ORGAN_CLOSE);
    gain.setTargetAtTime(this.slides ? level * 0.5 : 0, at, this.slides ? DIP : ORGAN_CLOSE / 4);
    for (let i = 0; i < pipe.oscillators.length; i++) {
      const frequency = pipe.oscillators[i].frequency;
      frequency.cancelScheduledValues(at);
      if (this.slides) frequency.setTargetAtTime(hz * ranks[i].ratio, changeAt, SLIDE);
      else frequency.setValueAtTime(hz * ranks[i].ratio, changeAt);
    }
    gain.setTargetAtTime(level, this.slides ? at + BACK_AT : changeAt, this.slides ? BACK : ORGAN_OPEN / 4);
    this.tally.sent += 3 + 2 * pipe.oscillators.length;
    pipe.back = level;
    pipe.busyFrom = at;
    pipe.busyUntil = at + (this.slides ? SETTLED : ORGAN_CLOSE + ORGAN_OPEN);
  }

  /** Fade out for good in about `seconds`: another hold is taking over. Dispose it afterwards. */
  leave(now: number, seconds: number): void {
    this.enter.cancelScheduledValues(now);
    this.enter.setTargetAtTime(0, now, Math.max(seconds, 0.05) / 3);
    this.tally.sent += 2;
  }

  /** Silent at once: a curtain, a mute. The next `steerOut` brings it back. */
  cut(now: number): void {
    this.out.param.cancelScheduledValues(now);
    this.out.param.setTargetAtTime(0, now, CUT);
    this.out.sent = 0;
    this.tally.sent += 2;
  }

  dispose(): void {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
      source.disconnect();
    }
    for (const node of this.nodes) node.disconnect();
    this.sources.length = 0;
    this.nodes.length = 0;
    this.pipes.length = 0;
  }

  private keep<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }
}

/** One sequenced voice: the pulse, the moving figure or the second melody. */
export class MonoVoice {
  /** Oscillators running. */
  readonly oscillators: number;
  /** How far its alternate notes step either side, as in force. */
  readonly swing: number;
  /** Audio-clock time of the last note placed on it. */
  lastNote = -Infinity;
  /** What it was built from: the score keeps the voice for as long as this is its world's. */
  readonly voice: ResolvedVoice;

  private readonly sources: OscillatorNode[] = [];
  private readonly nodes: AudioNode[] = [];
  private readonly main: AudioParam;
  private readonly partials: AudioParam[] = [];
  private readonly ratios: number[] = [];
  private readonly bright: AudioParam;
  private readonly envelope: AudioParam;
  private readonly pan: AudioParam;
  private readonly stem: Dial;
  private left = false;
  private sounded = false;
  /** The pitch of the last note placed, hertz. */
  private pitch = 0;

  /** @param wet It may feed the reverb: the second melody alone, and never on the low tier. */
  constructor(
    graph: AudioGraph,
    voice: ResolvedVoice,
    reducedMotion: boolean,
    private readonly tally: Tally,
    wet: boolean,
  ) {
    const ctx = graph.ctx;
    this.voice = voice;
    this.swing = voice.swing * (reducedMotion ? CALM_SWING : 1);

    const panner = this.keep(ctx.createStereoPanner());
    panner.pan.value = voice.pan;
    panner.connect(graph.scoreIn);
    this.pan = panner.pan;
    if (voice.echo > 0) {
      const echo = this.keep(ctx.createGain());
      echo.gain.value = voice.echo;
      panner.connect(echo);
      echo.connect(graph.scoreEcho);
    }
    if (wet) {
      const verb = this.keep(ctx.createGain());
      verb.gain.value = LEAD_VERB;
      panner.connect(verb);
      verb.connect(graph.scoreVerb);
    }

    const stem = this.keep(ctx.createGain());
    stem.gain.value = 0;
    stem.connect(panner);
    this.stem = { param: stem.gain, sent: 0 };
    const envelope = this.keep(ctx.createGain());
    envelope.gain.value = 0;
    envelope.connect(stem);
    this.envelope = envelope.gain;

    const filter = this.keep(ctx.createBiquadFilter());
    filter.type = 'lowpass';
    filter.frequency.value = 800;
    filter.Q.value = voice.q;
    filter.frequency.automationRate = 'k-rate';
    filter.connect(envelope);
    this.bright = filter.frequency;

    const main = ctx.createOscillator();
    main.type = voice.wave;
    main.connect(filter);
    main.start();
    this.sources.push(main);
    this.main = main.frequency;
    for (const partial of voice.partials) this.addPartial(ctx, partial, envelope);
    this.oscillators = this.sources.length;
  }

  /** The stem's gain as heard. `quick`: at once (the bar that starts on GO), not over the usual glide. */
  steer(level: number, now: number, quick = false): void {
    turn(this.stem, level, now, this.tally, quick ? CUT : GLIDE);
  }

  /** One note at audio-clock time `at`: `velocity` 0 … 1 is the peak of its envelope. */
  note(at: number, degree: number, velocity: number): void {
    const voice = this.voice;
    const hz = degreeToHz(degree);
    if (voice.glide > 0 && this.sounded) {
      this.main.setTargetAtTime(hz, at, voice.glide / 3);
      for (let i = 0; i < this.partials.length; i++) this.partials[i].setTargetAtTime(hz * this.ratios[i], at, voice.glide / 3);
      this.tally.sent += 1 + this.partials.length;
    } else {
      if (voice.strike > 1) {
        // A struck skin: the pitch starts high and drops into the note.
        this.main.setValueAtTime(hz * voice.strike, at);
        this.main.exponentialRampToValueAtTime(hz, at + STRIKE_DROP);
        this.tally.sent++;
      } else {
        this.main.setValueAtTime(hz, at);
      }
      for (let i = 0; i < this.partials.length; i++) this.partials[i].setValueAtTime(hz * this.ratios[i], at);
      this.tally.sent += 1 + this.partials.length;
    }
    this.bright.setValueAtTime(clamp(voice.bright[0] * hz, BRIGHT_LEAST, BRIGHT_MOST), at);
    this.bright.setTargetAtTime(clamp(voice.bright[1] * hz, BRIGHT_LEAST, BRIGHT_MOST), at + voice.attack, voice.decay);
    this.envelope.cancelScheduledValues(at);
    this.envelope.setTargetAtTime(velocity, at, voice.attack / 3);
    this.envelope.setTargetAtTime(0, at + voice.attack, voice.decay);
    this.tally.sent += 5;
    if (this.swing > 0) {
      this.left = !this.left;
      this.pan.setTargetAtTime(clamp(voice.pan + (this.left ? -this.swing : this.swing), -1, 1), at, 0.004);
      this.tally.sent++;
    }
    this.sounded = true;
    this.lastNote = at;
    this.pitch = hz;
  }

  /**
   * Forget whatever is scheduled from `at` on: the grid starts again there, and a note placed
   * for the old grid must not bend the pitch of one placed for the new. What is sounding is
   * left to die away from `at` and stands on its own pitch: a note whose fall or whose drop
   * into pitch was still to come is not left hanging at its peak or a strike above itself.
   * (The next note placed at or after `at` takes all of this away again.)
   */
  clear(at: number): void {
    this.main.cancelScheduledValues(at);
    for (let i = 0; i < this.partials.length; i++) this.partials[i].cancelScheduledValues(at);
    this.bright.cancelScheduledValues(at);
    this.envelope.cancelScheduledValues(at);
    this.pan.cancelScheduledValues(at);
    this.tally.sent += 4 + this.partials.length;
    if (!this.sounded) return;
    this.main.setValueAtTime(this.pitch, at);
    for (let i = 0; i < this.partials.length; i++) this.partials[i].setValueAtTime(this.pitch * this.ratios[i], at);
    this.envelope.setTargetAtTime(0, at, this.voice.decay);
    this.tally.sent += 2 + this.partials.length;
  }

  /** Silent at once, and nothing scheduled sounds later: a curtain, a mute, a hidden tab. */
  cut(now: number): void {
    this.clear(now);
    this.envelope.setTargetAtTime(0, now, CUT);
    this.tally.sent++;
  }

  dispose(): void {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
      source.disconnect();
    }
    for (const node of this.nodes) node.disconnect();
    this.sources.length = 0;
    this.nodes.length = 0;
  }

  private addPartial(ctx: BaseAudioContext, partial: Rank, envelope: GainNode): void {
    const oscillator = ctx.createOscillator();
    oscillator.type = partial.wave;
    const level = this.keep(ctx.createGain());
    level.gain.value = partial.level;
    oscillator.connect(level);
    // Past the low-pass: what carries the note is not closed over with it.
    level.connect(envelope);
    oscillator.start();
    this.sources.push(oscillator);
    this.partials.push(oscillator.frequency);
    this.ratios.push(partial.ratio);
  }

  private keep<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }
}
