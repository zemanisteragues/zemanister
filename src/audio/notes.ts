import type { AudioGraph } from './graph';
import { clamp, degreeToHz } from './shared';

export type NoteVoice = 'chime' | 'pluck' | 'pad' | 'bass';

interface Instrument {
  /** Seconds a note lasts when the caller does not say. */
  duration: number;
  /** Peak of the loudest partial at volume 1. */
  level: number;
  /** Share of the instrument sent to the reverb and to the echo. */
  reverb: number;
  echo: number;
}

const INSTRUMENTS: Record<NoteVoice, Instrument> = {
  chime: { duration: 3, level: 0.085, reverb: 0.5, echo: 0.2 },
  pluck: { duration: 0.7, level: 0.125, reverb: 0.3, echo: 0.16 },
  pad: { duration: 2.8, level: 0.062, reverb: 0.55, echo: 0 },
  bass: { duration: 2, level: 0.17, reverb: 0.22, echo: 0 },
};
const VOICES = Object.keys(INSTRUMENTS) as NoteVoice[];

/**
 * Notes are placed this far ahead of "now": the audio clock moves on while the nodes of a note
 * are being built, and a note that arrives late loses the start of its attack.
 */
const LOOKAHEAD = 0.01;
const MIN_DURATION = 0.08;
const MAX_DURATION = 8;
/** Lowest and highest degrees a caller may ask for: D2 … D8. */
const LOW = 0;
const HIGH = 30;
/**
 * The bass voice sounds this many degrees (one octave) under the note asked for, so the same
 * numbers that make a melody on another voice make its bass line. Always a whole octave: folding
 * only the lowest notes up would turn a rising line into a falling one.
 */
const BASS_DROP = 5;
/** Below this the fundamental is felt on big speakers and lost on small ones; see `bass`. */
const SUB_BASS_HZ = 60;
/** Partials above this are left out: that close to the top of the audio band they add nothing but risk. */
const PARTIAL_CEILING_HZ = 15000;
/** Time constant of the fade that removes a stolen or silenced note. */
const CUT = 0.012;
/** Notes that may exist at once, sounding or still waiting for their start time. */
const MAX_SCHEDULED = 128;

interface Note {
  start: number;
  /** When it stops counting as sounding: its natural end, or the moment it was cut. */
  end: number;
  /** Its level starts falling at `fadeFrom` and reaches silence at `fadeEnd`. */
  fadeFrom: number;
  fadeEnd: number;
  /** Level before the fade, dB. */
  gainDb: number;
  out: GainNode;
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  pending: number;
}

/**
 * The instruments behind `audio.tone`: four voices built from a handful of oscillators each.
 *
 * Notes are scheduled on the audio clock, so a sequence given as delays plays in exact time
 * however unevenly the frames arrive. All notes asked for in one turn of the event loop (one
 * frame) are measured from the same instant, so a chord is together and a run is even although
 * the clock ticks on while they are being built.
 *
 * Polyphony is capped per moment rather than per call: when a new note would be one too many at
 * its own start time, a note sounding then is faded out at that instant. A whole bar scheduled
 * ahead therefore never steals from itself. The note given up is the quietest one on the bus
 * by then: among equal notes the oldest, but a chime in its last tenth goes before a gong in
 * its first third, and a pad still holding is left alone.
 */
export class NotePlayer {
  /** Counters for the leak and polyphony checks. */
  played = 0;
  stolen = 0;
  dropped = 0;
  /** Audio-clock start of the most recent note. */
  lastStart = 0;

  private readonly ctx: BaseAudioContext;
  private readonly notes: Note[] = [];
  private readonly inputs = {} as Record<NoteVoice, GainNode>;
  private readonly nodes: AudioNode[] = [];
  private readonly polyphony: number;
  private readonly rich: boolean;
  /** Audio clock latched by the first note of this turn of the event loop; negative when free. */
  private anchor = -1;
  private readonly unlatch = (): void => {
    this.anchor = -1;
  };

  constructor(graph: AudioGraph, detail: number) {
    const ctx = graph.ctx;
    this.ctx = ctx;
    this.rich = detail >= 0.5;
    // A sounding note costs the audio thread roughly as much as the whole engine sound does.
    this.polyphony = detail >= 0.9 ? 24 : this.rich ? 16 : 10;

    // One bus per instrument carries its dry level and its sends, so a note costs no send nodes.
    for (const voice of VOICES) {
      const def = INSTRUMENTS[voice];
      const input = this.keep(ctx.createGain());
      input.connect(graph.musicBus);
      this.send(input, graph.reverbSend, def.reverb);
      this.send(input, graph.delaySend, def.echo);
      this.inputs[voice] = input;
    }
  }

  /** Notes sounding or scheduled. */
  get active(): number {
    return this.notes.length;
  }

  /**
   * @param degree Scale degree (whole number).
   * @param duration Seconds; undefined for the voice's own length.
   * @param delay Seconds from now, on the audio clock.
   * @returns false when the note was dropped.
   */
  play(degree: number, voice: NoteVoice, volume: number, duration: number | undefined, delay: number): boolean {
    const def = INSTRUMENTS[voice];
    if (volume <= 0.001) return false;
    if (this.notes.length >= MAX_SCHEDULED) {
      this.dropped++;
      return false;
    }
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (this.anchor < 0) {
      this.anchor = now;
      queueMicrotask(this.unlatch);
    }
    // Never in the past, though: a note asked for late in a long frame starts when it can.
    const at = Math.max(this.anchor + LOOKAHEAD + delay, now + 0.002);
    const length = clamp(duration ?? def.duration, MIN_DURATION, MAX_DURATION);
    this.makeRoom(at);

    const step = clamp(degree, LOW, HIGH);
    const hz = degreeToHz(voice === 'bass' ? step - BASS_DROP : step);
    // High notes cut through and low ones hide, so the level leans against the pitch a little.
    const peak = def.level * (voice === 'bass' ? 1 : clamp((440 / hz) ** 0.3, 0.55, 1.5));

    const out = ctx.createGain();
    out.gain.value = volume;
    out.connect(this.inputs[voice]);
    const note: Note = {
      start: at,
      end: at + length,
      fadeFrom: at,
      fadeEnd: at + length,
      // What it really puts on the bus, so a quiet chime is given up before a loud gong
      // although both were asked for at the same volume.
      gainDb: 20 * Math.log10(volume * peak),
      out,
      sources: [],
      nodes: [],
      pending: 0,
    };

    switch (voice) {
      case 'chime':
        this.chime(note, at, length, hz, peak);
        break;
      case 'pluck':
        this.pluck(note, at, length, hz, peak);
        break;
      case 'pad':
        this.pad(note, at, length, hz, peak);
        break;
      case 'bass':
        this.bass(note, at, length, hz, peak);
        break;
    }

    this.notes.push(note);
    this.played++;
    this.lastStart = at;
    return true;
  }

  /** Fade out and cancel everything, including notes that have not started yet. */
  stopAll(): void {
    const now = this.ctx.currentTime;
    for (const note of this.notes) this.cut(note, now);
  }

  dispose(): void {
    this.stopAll();
    for (const note of this.notes) this.release(note);
    this.notes.length = 0;
    for (const node of this.nodes) node.disconnect();
    this.nodes.length = 0;
  }

  /* --------------------------------------------------------------- voices */

  /** Struck metal bar: a pure fundamental under partials that die away quickly, the way a glockenspiel rings. */
  private chime(note: Note, at: number, length: number, hz: number, peak: number): void {
    this.partial(note, 'sine', hz, at, peak, 0.004, length);
    this.partial(note, 'sine', hz * 2, at, peak * 0.26, 0.003, length * 0.55);
    this.partial(note, 'sine', hz * 2.76, at, peak * 0.2, 0.002, length * 0.26);
    if (!this.rich) return;
    // A second fundamental a little sharp: the pair drifts in and out of phase about once a
    // second at any pitch, which is the shimmer in the tail.
    this.partial(note, 'sine', hz + 1.3, at, peak * 0.42, 0.004, length);
    if (hz * 5.4 < PARTIAL_CEILING_HZ) this.partial(note, 'sine', hz * 5.4, at, peak * 0.07, 0.002, length * 0.11);
  }

  /** Plucked string: a bright sawtooth whose filter closes faster than its level falls. */
  private pluck(note: Note, at: number, length: number, hz: number, peak: number): void {
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.4;
    filter.frequency.automationRate = 'k-rate';
    filter.frequency.setValueAtTime(Math.min(hz * 9, 9000), at);
    filter.frequency.exponentialRampToValueAtTime(Math.min(hz * 1.4, 4000), at + length * 0.55);
    const envelope = ctx.createGain();
    this.strike(envelope.gain, at, peak, 0.003, length);
    filter.connect(envelope);
    envelope.connect(note.out);
    note.nodes.push(filter, envelope);

    this.source(note, 'sawtooth', hz, at, length, filter);
    // A sine on the same note keeps the body once the filter has closed over the sawtooth.
    this.source(note, 'sine', hz, at, length, envelope, 0.5);
  }

  /** Soft swell: triangles a fraction of a hertz apart through a dark filter, in slowly and out slowly. */
  private pad(note: Note, at: number, length: number, hz: number, peak: number): void {
    const ctx = this.ctx;
    const attack = Math.min(clamp(length * 0.35, 0.12, 1.2), length * 0.5);
    const release = clamp(length * 0.45, 0.15, 2.5);
    const holdUntil = Math.max(at + attack, at + length - release);
    note.fadeFrom = holdUntil;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.5;
    filter.frequency.value = Math.min(hz * 3.2, 2600);
    const envelope = ctx.createGain();
    envelope.gain.value = 0;
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(peak, at + attack);
    envelope.gain.setValueAtTime(peak, holdUntil);
    envelope.gain.exponentialRampToValueAtTime(peak * 0.001, at + length);
    filter.connect(envelope);
    envelope.connect(note.out);
    note.nodes.push(filter, envelope);

    // The outer voices are quiet and detuned by different amounts, so the three drift against
    // each other without ever cancelling: slow movement, never a tremolo.
    this.source(note, 'triangle', hz, at, length, filter);
    this.source(note, 'triangle', hz + 0.6, at, length, filter, 0.42);
    if (!this.rich) return;
    this.source(note, 'triangle', hz - 0.37, at, length, filter, 0.42);
    // A little of the octave below warms the middle of the range; any more, or under a high
    // note, and the ear takes it for the note itself.
    if (hz > 120 && hz < 700) this.source(note, 'sine', hz * 0.5, at, length, filter, 0.2);
  }

  /**
   * Deep and round, and a gong when it is given a long duration: the fundamental drops into
   * its pitch like a struck skin, and a second partial swells in late and beats against the first.
   */
  private bass(note: Note, at: number, length: number, hz: number, peak: number): void {
    const body = this.partial(note, 'sine', hz, at, peak, 0.008, length);
    body.frequency.setValueAtTime(hz * 1.3, at);
    body.frequency.exponentialRampToValueAtTime(hz, at + 0.05);
    // Small speakers cannot play the fundamental; these two carry the note for them.
    this.partial(note, 'triangle', hz * 2, at, peak * 0.4, 0.008, length * 0.7);
    this.partial(note, 'triangle', hz * 3, at, peak * 0.14, 0.006, length * 0.35);
    if (hz < SUB_BASS_HZ) this.partial(note, 'triangle', hz * 4, at, peak * 0.2, 0.008, length * 0.6);
    if (this.rich) this.partial(note, 'sine', hz * 2 + 0.9, at, peak * 0.24, Math.min(0.3, length * 0.4), length);
  }

  /* ----------------------------------------------------------- primitives */

  /** One enveloped oscillator: up in `attack` seconds, then a struck decay to silence at `length`. */
  private partial(
    note: Note,
    type: OscillatorType,
    hz: number,
    at: number,
    peak: number,
    attack: number,
    length: number,
  ): OscillatorNode {
    const ctx = this.ctx;
    const envelope = ctx.createGain();
    this.strike(envelope.gain, at, peak, attack, length);
    envelope.connect(note.out);
    note.nodes.push(envelope);
    return this.source(note, type, hz, at, length, envelope);
  }

  /** A bare oscillator into `to`, optionally through a fixed level. */
  private source(
    note: Note,
    type: OscillatorType,
    hz: number,
    at: number,
    length: number,
    to: AudioNode,
    level = 1,
  ): OscillatorNode {
    const ctx = this.ctx;
    const oscillator = ctx.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = hz;
    if (level === 1) {
      oscillator.connect(to);
    } else {
      const mix = ctx.createGain();
      mix.gain.value = level;
      oscillator.connect(mix);
      mix.connect(to);
      note.nodes.push(mix);
    }
    oscillator.start(at);
    oscillator.stop(at + length + 0.02);
    note.sources.push(oscillator);
    note.pending++;
    oscillator.onended = () => {
      oscillator.disconnect();
      if (--note.pending > 0) return;
      this.release(note);
      const index = this.notes.indexOf(note);
      if (index >= 0) this.notes.splice(index, 1);
    };
    return oscillator;
  }

  private strike(gain: AudioParam, at: number, peak: number, attack: number, length: number): void {
    gain.value = 0;
    gain.setValueAtTime(0, at);
    gain.linearRampToValueAtTime(peak, at + Math.min(attack, length * 0.5));
    // -60 dB at the end: the stop that follows is inaudible.
    gain.exponentialRampToValueAtTime(peak * 0.001, at + length);
  }

  /** Keep the number of notes sounding at `at` under the cap by cutting the quietest of them there. */
  private makeRoom(at: number): void {
    let sounding = 0;
    let quietest: Note | null = null;
    let quietestDb = Infinity;
    for (const note of this.notes) {
      if (note.start > at || note.end <= at) continue;
      sounding++;
      // Every envelope falls 60 dB over its fade, near enough in a straight line.
      const db = note.gainDb - 60 * clamp((at - note.fadeFrom) / (note.fadeEnd - note.fadeFrom), 0, 1);
      if (db < quietestDb) {
        quietestDb = db;
        quietest = note;
      }
    }
    if (sounding < this.polyphony || !quietest) return;
    this.cut(quietest, at);
    this.stolen++;
  }

  /** Fade a note out from `at` and stop its sources once it is silent. */
  private cut(note: Note, at: number): void {
    const from = Math.max(at, this.ctx.currentTime);
    if (note.end <= from) return;
    note.end = from;
    note.out.gain.setTargetAtTime(0, from, CUT);
    for (const source of note.sources) {
      try {
        source.stop(from + CUT * 8);
      } catch {
        /* already ended */
      }
    }
  }

  private release(note: Note): void {
    for (const node of note.nodes) node.disconnect();
    note.out.disconnect();
    note.nodes.length = 0;
    note.sources.length = 0;
  }

  private send(from: AudioNode, to: AudioNode, amount: number): void {
    if (amount <= 0) return;
    const node = this.keep(this.ctx.createGain());
    node.gain.value = amount;
    from.connect(node);
    node.connect(to);
  }

  private keep<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }
}
