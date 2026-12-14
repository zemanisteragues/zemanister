import type { WeatherLoop } from '../types';
import type { Bed } from './bed';
import type { AudioGraph } from './graph';
import { clamp, degreeToHz, rand } from './shared';
import { Weather, type ThunderCall } from './weather';

interface PadVoice {
  oscillators: OscillatorNode[];
  gain: GainNode;
  degree: number;
  level: number;
  /** The root never wanders; it only moves when the world changes. */
  fixed: boolean;
  nextChange: number;
}

/**
 * Level and place of each pad voice; the notes come from the bed's chord. (Exported, with
 * PAD_SPREAD_LEVEL and SUB_LEVEL, for score/resolve.ts: the score's held notes are levelled
 * against the pad as it is built here.)
 */
export const PAD_VOICES = [
  { level: 0.024, pan: 0, fixed: true },
  { level: 0.02, pan: -0.4, fixed: false },
  { level: 0.016, pan: 0.4, fixed: false },
  { level: 0.014, pan: -0.15, fixed: false },
] as const;
/** Higher notes carry further, so a voice that moves up from here sits a little lower in the chord. */
const PAD_LEAN_FROM = 7;
/** Below this degree (D4) neighbouring scale notes beat roughly against each other, so voices keep apart. */
const PAD_CLEAR_ABOVE = 10;
/**
 * Level of the slightly sharp second oscillator of each voice (the bed's `spread` says how
 * sharp): the two drift in and out of phase every few seconds, which is what makes the pad
 * breathe instead of droning.
 */
export const PAD_SPREAD_LEVEL = 0.55;
/** A voice that changes note fades out, moves this long after, and fades back in. */
const PAD_SWAP = 4.2;
export const SUB_LEVEL = 0.012;
/** The pad makes room for the score (`makeRoom`) over this long, and only when its share moved this far. */
const ROOM_GLIDE = 0.5 / 3;
const ROOM_STEP = 0.01;
/** Nothing to keep clear of: no score, or one with no low pipes. */
const NO_DEGREES: readonly number[] = [];

const STEPS = [-2, -1, -1, 1, 1, 2] as const;

/** A bell struck (the default attack): its octave partial speaks a little sooner than its body. */
const STRUCK = 0.012;
const STRUCK_SHINE = 0.008;
/**
 * Behind a curtain nobody hears the pad move: a voice changes note in this long instead of
 * taking its usual slow turn.
 */
const SNAP = 0.15;

/**
 * Background music that never repeats: a quiet pad whose voices fade out, move to another
 * note of the scale and fade back in one at a time, plus a sparse bell line that takes
 * small steps through the same scale and trails off into the echo and reverb.
 *
 * What it plays is a `Bed`: one per world, and a hushed one for the flight between them. All
 * of it is drawn from the one scale, so every chime still fits over every bed. The air of the
 * world (wind, ticks on the hull, rumble, drone, thunder) is the bed's weather.
 */
export class Ambience {
  private readonly ctx: BaseAudioContext;
  private readonly voices: PadVoice[] = [];
  private readonly sources: AudioScheduledSourceNode[] = [];
  private readonly nodes: AudioNode[] = [];
  private readonly noteBus: GainNode;
  /** Everything that is the pad passes through here: the fade between two beds. */
  private readonly out: GainNode;
  private readonly filter: BiquadFilterNode;
  private readonly sweep: GainNode;
  private readonly sub: OscillatorNode;
  private readonly subGain: GainNode;
  private readonly spread: number;
  private readonly weather: Weather;
  /** Between the pad and its bus: what the pad keeps while the score plays (`makeRoom`). The bells and the weather do not pass it. */
  private readonly room: GainNode;
  private roomSent = 1;
  /** The pad voices' degrees as they stand: one array, filled again whenever it is asked for. */
  private readonly degrees: number[] = [];
  /** Low notes somebody else holds (the score's pipes under degree 10): a wandering voice keeps a step clear of them. */
  private clear: readonly number[] = NO_DEGREES;
  /** Audio-clock time at which the last bell is past its body. */
  private quiet = 0;

  private bed: Bed;
  private nextPhrase: number;
  private melody = 15;
  private activeNotes = 0;

  constructor(
    private readonly graph: AudioGraph,
    detail: number,
    reducedMotion: boolean,
    bed: Bed,
    thunder: ThunderCall,
  ) {
    const ctx = graph.ctx;
    this.ctx = ctx;
    this.bed = bed;
    const pad = bed.pad;
    const now = ctx.currentTime;
    const rich = detail >= 0.5;
    // With reduced motion the notes stay near the centre instead of jumping from ear to ear.
    this.spread = reducedMotion ? 0.15 : 0.55;

    this.room = this.gain(1);
    this.room.connect(graph.ambienceBus);
    this.out = this.gain(pad.level);
    this.out.connect(this.room);
    const out = this.gain(0);
    out.gain.setTargetAtTime(1, now + 0.2, 1.6);
    out.connect(this.out);

    const filter = this.keep(ctx.createBiquadFilter());
    filter.type = 'lowpass';
    filter.frequency.value = pad.cutoff;
    filter.Q.value = pad.q;
    // The sweep below is far too slow to need per-sample filter coefficients.
    filter.frequency.automationRate = 'k-rate';
    filter.connect(out);
    this.filter = filter;

    // Two very slow sweeps, on brightness and on level, running entirely on the audio thread.
    const brightness = this.oscillator('sine', 0.027);
    this.sweep = this.gain(pad.sweep);
    brightness.connect(this.sweep);
    this.sweep.connect(filter.frequency);
    const swell = this.oscillator('sine', 0.011);
    const swellDepth = this.gain(0.16);
    swell.connect(swellDepth);
    swellDepth.connect(out.gain);

    this.sub = this.oscillator('sine', degreeToHz(pad.sub));
    this.subGain = this.gain(SUB_LEVEL);
    this.sub.connect(this.subGain);
    this.subGain.connect(out);

    const count = rich ? PAD_VOICES.length : PAD_VOICES.length - 1;
    for (let i = 0; i < count; i++) {
      const def = PAD_VOICES[i];
      const degree = pad.chord[i];
      const hz = degreeToHz(degree);
      const gain = this.gain(0);
      gain.gain.setTargetAtTime(def.level, now + 0.2 + i * 1.4, 1.8);
      const panner = this.keep(ctx.createStereoPanner());
      panner.pan.value = def.pan * (reducedMotion ? 0.4 : 1);
      gain.connect(panner);
      panner.connect(filter);

      const oscillators = [this.oscillator('triangle', hz)];
      oscillators[0].connect(gain);
      if (rich) {
        const second = this.oscillator('sine', hz * pad.spread);
        const secondLevel = this.gain(PAD_SPREAD_LEVEL);
        second.connect(secondLevel);
        secondLevel.connect(gain);
        oscillators.push(second);
      }

      this.voices.push({
        oscillators,
        gain,
        degree,
        level: def.level,
        fixed: def.fixed,
        nextChange: now + 14 + i * 8 + rand(0, 6),
      });
    }

    this.noteBus = this.gain(1);
    const dry = this.gain(0.8);
    const toReverb = this.gain(0.6);
    const toDelay = this.gain(0.4);
    this.noteBus.connect(dry);
    this.noteBus.connect(toReverb);
    this.noteBus.connect(toDelay);
    dry.connect(graph.ambienceBus);
    toReverb.connect(graph.reverbSend);
    toDelay.connect(graph.delaySend);

    if (bed.bells) this.melody = clamp(this.melody, bed.bells.range[0], bed.bells.range[1]);
    this.nextPhrase = bed.bells ? now + 3.5 : Infinity;

    this.weather = new Weather(graph, rich, reducedMotion, bed, thunder);
  }

  /** Bell notes currently sounding (for the leak check). */
  get active(): number {
    return this.activeNotes;
  }

  /** The wind's or the ticks' nodes exist (for the leak check). */
  get windActive(): boolean {
    return this.weather.airActive;
  }

  /** Weather layers whose nodes exist (for the leak check). */
  get layers(): number {
    return this.weather.layers;
  }

  /** Hold the bell line back for at least `seconds` from `now`: someone else is playing. */
  rest(now: number, seconds: number): void {
    if (now + seconds > this.nextPhrase) this.nextPhrase = now + seconds;
  }

  /**
   * The pad voices' degrees as they stand (a voice that is changing note counts where it is
   * going). For the score, whose drifting pipes count them as taken. The same array every call.
   */
  get padDegrees(): readonly number[] {
    const degrees = this.degrees;
    degrees.length = this.voices.length;
    for (let i = 0; i < this.voices.length; i++) degrees[i] = this.voices[i].degree;
    return degrees;
  }

  /**
   * Low notes held by somebody else (the score's pipes under degree 10, which double the bed's
   * own chord): from now on a wandering voice does not move to a scale step beside one of
   * them. The array is kept, not copied: hand over one that lives on. Empty: nothing to keep
   * clear of, the pad wanders as it always did.
   */
  keepClear(degrees: readonly number[]): void {
    this.clear = degrees;
  }

  /**
   * Audio-clock time at which the last bell is past its body: its start plus twice its decay,
   * where it is down to a seventh of its peak. 0 before any bell. For the score's second
   * melody, which takes the turn from the bells and begins after this, not after the bell's
   * whole tail (`active` counts a bell for seven time constants).
   */
  get quietAt(): number {
    return this.quiet;
  }

  /**
   * The pad steps back for the score: it keeps `share` (0.5 … 1) of itself, gliding there in
   * about half a second. Sent only when the share moved by a hundredth, so a still score
   * schedules nothing. The bells and the weather are not touched.
   */
  makeRoom(share: number, now: number): void {
    // (A share that is no number is not sent: an AudioParam throws on one. Back at 1 exactly, however little that moves it.)
    if (!(share >= 0) || share === this.roomSent) return;
    if (Math.abs(share - this.roomSent) < ROOM_STEP && share !== 1) return;
    this.roomSent = share;
    this.room.gain.setTargetAtTime(share, now, ROOM_GLIDE);
  }

  /** Push a layer of the weather for this control tick (see `Weather.steer`). */
  steer(layer: WeatherLoop, level: number, tone: number, pan: number): void {
    this.weather.steer(layer, level, tone, pan);
  }

  /**
   * Cross over to another bed in about `seconds`: the pad's level and darkness glide there,
   * the voices that hold a different note change one after the other, the bells and the
   * weather follow the new bed. With `snap` the voices change at once and together: for a
   * change nobody can hear (behind a curtain), so that the new world's chord is there when
   * the sound comes back.
   */
  setBed(bed: Bed, now: number, seconds: number, snap = false): void {
    const from = this.bed;
    if (bed === from) return;
    this.bed = bed;
    const pad = bed.pad;

    const glide = Math.max(seconds, 0.1) / 3;
    this.out.gain.setTargetAtTime(pad.level, now, glide);
    this.filter.frequency.setTargetAtTime(pad.cutoff, now, glide);
    if (pad.q !== from.pad.q) this.filter.Q.setTargetAtTime(pad.q, now, glide);
    if (pad.sweep !== from.pad.sweep) this.sweep.gain.setTargetAtTime(pad.sweep, now, glide);

    if (pad.sub !== from.pad.sub) {
      const { sub, subGain } = this;
      const swapAt = now + (snap ? SNAP : PAD_SWAP * 0.6);
      subGain.gain.cancelScheduledValues(now);
      sub.frequency.cancelScheduledValues(now);
      subGain.gain.setTargetAtTime(0, now, snap ? SNAP / 4 : 0.6);
      sub.frequency.setValueAtTime(degreeToHz(pad.sub), swapAt);
      subGain.gain.setTargetAtTime(SUB_LEVEL, swapAt, snap ? SNAP : 1.2);
    }
    for (let i = 0; i < this.voices.length; i++) {
      const voice = this.voices[i];
      const degree = pad.chord[i];
      if (degree !== voice.degree) {
        this.move(voice, degree, snap ? now : now + i * 0.7, snap);
      } else if (pad.spread !== from.pad.spread && voice.oscillators.length > 1) {
        // The same note, breathing at another rate.
        voice.oscillators[1].frequency.setTargetAtTime(degreeToHz(degree) * pad.spread, now, glide);
      }
      // The new chord is heard as it is for a while before anything wanders off it.
      voice.nextChange = now + 14 + i * 8 + rand(0, 6);
    }

    if (!bed.bells) {
      this.nextPhrase = Infinity;
    } else {
      this.melody = clamp(this.melody, bed.bells.range[0], bed.bells.range[1]);
      if (!from.bells) this.nextPhrase = now + seconds + rand(1.5, 5);
    }
    this.weather.setBed(bed, now, seconds);
  }

  /**
   * Control tick. `now` is the audio clock, so a suspended tab simply pauses the score;
   * `groundSpeed` (m/s) is how fast the rover is going through whatever the air carries.
   */
  update(now: number, dt: number, groundSpeed: number): void {
    if (now >= this.nextPhrase) this.phrase(now);
    for (let i = 0; i < this.voices.length; i++) {
      const voice = this.voices[i];
      if (!voice.fixed && now >= voice.nextChange) this.retune(voice, now);
    }
    this.weather.update(now, dt, groundSpeed);
  }

  dispose(): void {
    this.weather.dispose();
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
    this.voices.length = 0;
  }

  /** Move one wandering pad voice to a free note of the scale. */
  private retune(voice: PadVoice, now: number): void {
    const [low, high] = this.bed.pad.range;
    let degree = voice.degree;
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = low + Math.floor(Math.random() * (high - low + 1));
      if (candidate !== voice.degree && this.fits(voice, candidate)) {
        degree = candidate;
        break;
      }
    }
    voice.nextChange = now + rand(20, 38);
    this.move(voice, degree, now, false);
  }

  /** Fade a pad voice out, change its note, fade it back in. */
  private move(voice: PadVoice, degree: number, at: number, snap: boolean): void {
    voice.degree = degree;
    const swapAt = at + (snap ? SNAP : PAD_SWAP);
    const hz = degreeToHz(degree);
    const level = voice.fixed ? voice.level : voice.level * (1 - (degree - PAD_LEAN_FROM) * 0.035);
    const gain = voice.gain.gain;
    // A move still under way (worlds changed twice in a few seconds) must not finish over this one.
    gain.cancelScheduledValues(at);
    gain.setTargetAtTime(0, at, snap ? SNAP / 4 : 1.1);
    for (let i = 0; i < voice.oscillators.length; i++) {
      const frequency = voice.oscillators[i].frequency;
      frequency.cancelScheduledValues(at);
      frequency.setValueAtTime(i === 0 ? hz : hz * this.bed.pad.spread, swapAt);
    }
    gain.setTargetAtTime(level, swapAt, snap ? SNAP : 1.7);
  }

  /** A note fits when no other voice holds it, nor sits a step away from it down in the muddy register. */
  private fits(voice: PadVoice, candidate: number): boolean {
    for (let i = 0; i < this.voices.length; i++) {
      const other = this.voices[i];
      if (other === voice) continue;
      const gap = Math.abs(other.degree - candidate);
      if (gap === 0) return false;
      if (gap === 1 && Math.min(other.degree, candidate) < PAD_CLEAR_ABOVE) return false;
    }
    // A step beside a low pipe of the score would beat against it; ON it the voice only doubles a note of its own chord.
    for (let i = 0; i < this.clear.length; i++) {
      const held = this.clear[i];
      if (Math.abs(held - candidate) === 1 && Math.min(held, candidate) < PAD_CLEAR_ABOVE) return false;
    }
    return true;
  }

  /** One to three notes, each a small step from the last, then a long rest. */
  private phrase(now: number): void {
    const bells = this.bed.bells;
    if (!bells) {
      this.nextPhrase = Infinity;
      return;
    }
    const [low, high] = bells.range;
    const roll = Math.random();
    const count = Math.min(roll < 0.45 ? 1 : roll < 0.8 ? 2 : 3, bells.most);
    let at = now + 0.05;
    for (let i = 0; i < count; i++) {
      let next = this.melody + STEPS[Math.floor(Math.random() * STEPS.length)];
      if (next < low || next > high) next = this.melody - (next - this.melody);
      // A range narrower than a step: stay inside it whatever the step was.
      this.melody = clamp(next, low, high);
      // Later notes of a phrase are softer, like an answer to the first.
      this.note(at, degreeToHz(this.melody), rand(0.06, 0.09) * (1 - i * 0.18) * bells.level, bells);
      at += rand(0.32, 0.75);
    }
    this.nextPhrase = at + rand(bells.rest[0], bells.rest[1]);
  }

  private note(at: number, hz: number, peak: number, bells: NonNullable<Bed['bells']>): void {
    const ctx = this.ctx;
    const decay = rand(0.5, 0.85) * bells.decay;
    // A bell that swells in instead of being struck rings on for as much longer.
    const attack = bells.attack;
    const late = Math.max(0, attack - STRUCK);
    // Past its body two time constants after its peak (see `quietAt`).
    if (at + late + 2 * decay > this.quiet) this.quiet = at + late + 2 * decay;

    const panner = ctx.createStereoPanner();
    panner.pan.value = rand(-this.spread, this.spread);
    panner.connect(this.noteBus);

    const body = ctx.createOscillator();
    body.frequency.value = hz;
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0, at);
    bodyGain.gain.linearRampToValueAtTime(peak, at + attack);
    bodyGain.gain.setTargetAtTime(0, at + attack, decay);
    body.connect(bodyGain);
    bodyGain.connect(panner);
    body.start(at);

    if (bells.shine > 0) {
      // A short-lived octave partial gives the attack its glassy edge.
      const shineAttack = STRUCK_SHINE + late * 0.5;
      const shine = ctx.createOscillator();
      shine.frequency.value = hz * 2;
      const shineGain = ctx.createGain();
      shineGain.gain.setValueAtTime(0, at);
      shineGain.gain.linearRampToValueAtTime(peak * bells.shine, at + shineAttack);
      shineGain.gain.setTargetAtTime(0, at + shineAttack, decay * 0.35);
      shine.connect(shineGain);
      shineGain.connect(panner);
      shine.start(at);
      shine.stop(at + decay * 2.8 + late * 0.5);
      shine.onended = () => {
        shine.disconnect();
        shineGain.disconnect();
      };
    }
    body.stop(at + decay * 7 + late);

    this.activeNotes++;
    body.onended = () => {
      body.disconnect();
      bodyGain.disconnect();
      panner.disconnect();
      this.activeNotes--;
    };
  }

  /* -------------------------------------------------------------- helpers */

  private oscillator(type: OscillatorType, frequency: number): OscillatorNode {
    const node = this.ctx.createOscillator();
    node.type = type;
    node.frequency.value = frequency;
    node.start();
    this.sources.push(node);
    return node;
  }

  private gain(value: number): GainNode {
    const node = this.keep(this.ctx.createGain());
    node.gain.value = value;
    return node;
  }

  private keep<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }
}
