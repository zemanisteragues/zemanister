import type { LoopName } from '../types';
import type { AudioGraph } from './graph';
import { clamp, createBurstCurve } from './shared';

/** Every loop there is. A name added to LoopName does not compile until it is listed here and has a voice below. */
const LOOPS: Record<LoopName, true> = { thrust: true, crane: true };
/** The loops, in the order they are indexed everywhere. */
export const LOOP_NAMES = Object.keys(LOOPS) as readonly LoopName[];

/** Time constant of the glide between two control ticks, and of the fade when a loop is let go. */
const GLIDE = 0.1;
/** A loop's nodes are released after this many silent seconds. */
const IDLE_SECONDS = 3;
/** Below this a loop counts as silent. */
const SILENT = 0.001;
/** Only the part of its slowly read noise above this tears the exhaust (see createBurstCurve). */
const CRACKLE_FLOOR = 0.62;

/** Slots of the rocket's automated parameters. */
const T = {
  BodyGain: 0,
  BodyCut: 1,
  MidGain: 2,
  MidFreq: 3,
  SubGain: 4,
  SubCut: 5,
  Rush: 6,
  RushFreq: 7,
  Crackle: 8,
  Flutter: 9,
  Pan: 10,
  Count: 11,
} as const;

/** Slots of the crane's. */
const C = {
  ToneA: 0,
  ToneB: 1,
  Whine: 2,
  MotorCut: 3,
  MotorGain: 4,
  WhineGain: 5,
  GearGain: 6,
  GearFreq: 7,
  Chop: 8,
  Pan: 9,
  Count: 10,
} as const;

/** The hoist motor's pitch at a crawl, and how far it climbs at full speed. */
const CRANE_HZ = 88;
const CRANE_RANGE = 70;
/** The second oscillator runs this much sharp, as the rover's motor does. */
const CRANE_DETUNE = 1.006;

interface Voice {
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  params: AudioParam[];
  /** Slots that are levels: the ones to drop when the loop has to fall silent at once. */
  gains: readonly number[];
  sent: Float32Array;
  idle: number;
}

/**
 * Sustained sounds that somebody else steers frame by frame: the rocket's engine and the
 * crane's hoist. The owner hands each loop a level, a tone and a place at every control tick;
 * a loop's nodes are built when it is first heard and released after a few silent seconds, so
 * a visit that never launches anything pays nothing.
 *
 * Everything here is dry. The reverb must idle between one-shots, so the tail of an engine
 * that cuts out is a one-shot of its own ('cutoff').
 */
export class LoopPlayer {
  private readonly ctx: BaseAudioContext;
  private readonly voices: (Voice | null)[] = LOOP_NAMES.map(() => null);
  private readonly spread: number;
  private burst: Float32Array<ArrayBuffer> | null = null;

  constructor(
    private readonly graph: AudioGraph,
    reducedMotion: boolean,
  ) {
    this.ctx = graph.ctx;
    this.spread = reducedMotion ? 0.4 : 1;
  }

  /** Loops whose nodes exist (for the leak check). */
  get active(): number {
    let count = 0;
    for (let i = 0; i < this.voices.length; i++) if (this.voices[i]) count++;
    return count;
  }

  /**
   * Control tick for one loop.
   * @param index Its place in LOOP_NAMES.
   * @param level 0 … 1 loudness as heard (distance already applied).
   * @param tone 0 … 1 brightness: the rocket's throttle, the crane's speed.
   * @param pan -1 … 1.
   */
  set(index: number, dt: number, level: number, tone: number, pan: number): void {
    let voice = this.voices[index];
    const l = clamp(level, 0, 1);
    if (l <= SILENT) {
      if (!voice) return;
      voice.idle += dt;
      if (voice.idle > IDLE_SECONDS) {
        this.stop(index);
        return;
      }
    } else {
      if (!voice) voice = this.voices[index] = this.start(LOOP_NAMES[index]);
      voice.idle = 0;
    }
    const t = clamp(tone, 0, 1);
    const p = clamp(pan, -1, 1) * this.spread;
    if (LOOP_NAMES[index] === 'thrust') this.steerThrust(voice, l, t, p);
    else this.steerCrane(voice, l, t, p);
  }

  /**
   * Drop every loop to silence now (mute, a hidden tab). The owner keeps feeding its numbers,
   * so the next control tick brings back whatever should still be heard, from nothing.
   */
  silence(): void {
    const now = this.ctx.currentTime;
    for (let i = 0; i < this.voices.length; i++) {
      const voice = this.voices[i];
      if (!voice) continue;
      for (const slot of voice.gains) this.send(voice, slot, 0, now);
    }
  }

  dispose(): void {
    for (let i = 0; i < this.voices.length; i++) this.stop(i);
  }

  private start(name: LoopName): Voice {
    switch (name) {
      case 'thrust':
        return this.startThrust();
      case 'crane':
        return this.startCrane();
    }
  }

  /* --------------------------------------------------------------- thrust */

  /**
   * A rocket engine, in four layers: the body (brown noise under a low-pass that opens with
   * the throttle), a wide band around 260 to 380 Hz that carries it on speakers with no bass,
   * a wavering sub for the ones that have it, and the rush and crackle of the exhaust on top.
   * Nothing in it is periodic, which is what lets it be held for a quarter of a minute.
   */
  private startThrust(): Voice {
    const { ctx, graph } = this;
    const voice = this.voice(T.Count, [T.BodyGain, T.MidGain, T.SubGain, T.Rush, T.Crackle]);
    const out = this.out(voice, T.Pan);

    const rumble = this.noise(voice, graph.rumble, 1);
    const hiss = this.noise(voice, graph.noise, 1);
    // The very bottom is headroom lost on any speaker, and its slow heave is what would make
    // the limiter breathe.
    const floor = this.filter(voice, 'highpass', 60, 0.5);
    rumble.connect(floor);

    const bodyCut = this.filter(voice, 'lowpass', 400, 0.5);
    // The flutter: the level shivers at random, a dozen times a second.
    const flutter = this.gain(voice, 1);
    const bodyGain = this.gain(voice, 0);
    floor.connect(bodyCut);
    bodyCut.connect(flutter);
    flutter.connect(bodyGain);
    bodyGain.connect(out);

    // White noise here: brown has too little left this far up to carry a small speaker.
    const midBand = this.filter(voice, 'bandpass', 320, 0.55);
    const midGain = this.gain(voice, 0);
    hiss.connect(midBand);
    midBand.connect(midGain);
    midGain.connect(out);

    // White noise read a thousand times slower is a random wobble of a few hertz.
    const wobble = this.noise(voice, graph.noise, 0.0009);
    const flutterDepth = this.gain(voice, 0);
    wobble.connect(flutterDepth);
    flutterDepth.connect(flutter.gain);

    // The sub never settles on a pitch: the same wobble pushes it a few hertz either way.
    const sub = this.oscillator(voice, 'triangle', 39);
    const drift = this.gain(voice, 5);
    wobble.connect(drift);
    drift.connect(sub.frequency);
    const subCut = this.filter(voice, 'lowpass', 150, 0.5);
    const subGain = this.gain(voice, 0);
    sub.connect(subCut);
    subCut.connect(subGain);
    subGain.connect(out);

    // Exhaust: a steady rush, torn by bursts. The low-pass keeps the top from hissing.
    const rushBand = this.filter(voice, 'bandpass', 1800, 0.7);
    const rushCut = this.filter(voice, 'lowpass', 3800, 0.5);
    const rush = this.gain(voice, 0);
    hiss.connect(rushBand);
    rushBand.connect(rushCut);
    rushCut.connect(rush);
    rush.connect(out);
    const tear = this.noise(voice, graph.noise, 0.012);
    const shaper = ctx.createWaveShaper();
    voice.nodes.push(shaper);
    shaper.curve = this.burst ?? (this.burst = createBurstCurve(CRACKLE_FLOOR));
    const crackle = this.gain(voice, 0);
    tear.connect(shaper);
    shaper.connect(crackle);
    crackle.connect(rush.gain);

    voice.params[T.BodyGain] = bodyGain.gain;
    voice.params[T.BodyCut] = bodyCut.frequency;
    voice.params[T.MidGain] = midGain.gain;
    voice.params[T.MidFreq] = midBand.frequency;
    voice.params[T.SubGain] = subGain.gain;
    voice.params[T.SubCut] = subCut.frequency;
    voice.params[T.Rush] = rush.gain;
    voice.params[T.RushFreq] = rushBand.frequency;
    voice.params[T.Crackle] = crackle.gain;
    voice.params[T.Flutter] = flutterDepth.gain;
    return voice;
  }

  private steerThrust(voice: Voice, level: number, tone: number, pan: number): void {
    const now = this.ctx.currentTime;
    const open = tone ** 1.5;
    this.send(voice, T.BodyGain, 0.82 * level ** 1.3, now);
    this.send(voice, T.BodyCut, 180 + 1100 * open, now);
    this.send(voice, T.MidGain, 1.3 * level, now);
    this.send(voice, T.MidFreq, 260 + 120 * tone, now);
    this.send(voice, T.SubGain, 0.075 * level, now);
    this.send(voice, T.SubCut, 110 + 90 * tone, now);
    this.send(voice, T.Rush, 0.11 * level * (0.25 + 0.75 * tone), now);
    this.send(voice, T.RushFreq, 1400 + 1200 * tone, now);
    this.send(voice, T.Crackle, 0.7 * level * tone, now);
    this.send(voice, T.Flutter, 0.1 + 0.12 * tone, now);
    this.send(voice, T.Pan, pan, now);
  }

  /* ---------------------------------------------------------------- crane */

  /**
   * An electric hoist: the rover's motor recipe an octave of gearing away. Two oscillators
   * beating through a low-pass, a tremolo that quickens with the drum, a whine above, and the
   * tick of the gear train chopped at the same rate.
   */
  private startCrane(): Voice {
    const { graph } = this;
    const voice = this.voice(C.Count, [C.MotorGain, C.WhineGain, C.GearGain]);
    const out = this.out(voice, C.Pan);

    const motorCut = this.filter(voice, 'lowpass', 520, 1.2);
    const tremolo = this.gain(voice, 1);
    const motorGain = this.gain(voice, 0);
    motorCut.connect(tremolo);
    tremolo.connect(motorGain);
    motorGain.connect(out);

    const toneA = this.oscillator(voice, 'sawtooth', CRANE_HZ);
    const toneB = this.oscillator(voice, 'triangle', CRANE_HZ * CRANE_DETUNE);
    const mixA = this.gain(voice, 0.7);
    const mixB = this.gain(voice, 0.3);
    toneA.connect(mixA);
    toneB.connect(mixB);
    mixA.connect(motorCut);
    mixB.connect(motorCut);

    const chop = this.oscillator(voice, 'sine', 13);
    const chopDepth = this.gain(voice, 0.16);
    chop.connect(chopDepth);
    chopDepth.connect(tremolo.gain);

    const whine = this.oscillator(voice, 'sine', CRANE_HZ * 5);
    const whineGain = this.gain(voice, 0);
    whine.connect(whineGain);
    whineGain.connect(out);

    // Gear train: a narrow band of noise that only sounds on the upswing of the tremolo.
    const hiss = this.noise(voice, graph.noise, 1);
    const gearBand = this.filter(voice, 'bandpass', 900, 2.5);
    const teeth = this.gain(voice, 0.5);
    const teethDepth = this.gain(voice, 0.5);
    const gearGain = this.gain(voice, 0);
    chop.connect(teethDepth);
    teethDepth.connect(teeth.gain);
    hiss.connect(gearBand);
    gearBand.connect(teeth);
    teeth.connect(gearGain);
    gearGain.connect(out);

    voice.params[C.ToneA] = toneA.frequency;
    voice.params[C.ToneB] = toneB.frequency;
    voice.params[C.Whine] = whine.frequency;
    voice.params[C.MotorCut] = motorCut.frequency;
    voice.params[C.MotorGain] = motorGain.gain;
    voice.params[C.WhineGain] = whineGain.gain;
    voice.params[C.GearGain] = gearGain.gain;
    voice.params[C.GearFreq] = gearBand.frequency;
    voice.params[C.Chop] = chop.frequency;
    for (const slot of [C.ToneA, C.ToneB, C.Whine, C.Chop]) voice.params[slot].automationRate = 'k-rate';
    return voice;
  }

  private steerCrane(voice: Voice, level: number, tone: number, pan: number): void {
    const now = this.ctx.currentTime;
    const pitch = CRANE_HZ + CRANE_RANGE * tone;
    this.send(voice, C.ToneA, pitch, now);
    this.send(voice, C.ToneB, pitch * CRANE_DETUNE, now);
    this.send(voice, C.Whine, pitch * 5, now);
    // Open enough at a crawl that a speaker with no bass still hears a motor and not a hum.
    this.send(voice, C.MotorCut, 520 + 600 * tone, now);
    this.send(voice, C.MotorGain, 0.17 * level, now);
    this.send(voice, C.WhineGain, (0.02 + 0.015 * tone) * level, now);
    this.send(voice, C.GearGain, (0.4 + 0.3 * tone) * level, now);
    this.send(voice, C.GearFreq, 800 + 600 * tone, now);
    this.send(voice, C.Chop, 13 + 20 * tone, now);
    this.send(voice, C.Pan, pan, now);
  }

  /* -------------------------------------------------------------- helpers */

  private voice(slots: number, gains: readonly number[]): Voice {
    return { sources: [], nodes: [], params: [], gains, sent: new Float32Array(slots).fill(Number.NaN), idle: 0 };
  }

  /** The loop's output: everything in it meets here, is placed left to right and joins the bus. */
  private out(voice: Voice, panSlot: number): GainNode {
    const out = this.gain(voice, 1);
    const panner = this.ctx.createStereoPanner();
    voice.nodes.push(panner);
    out.connect(panner);
    panner.connect(this.graph.loopBus);
    voice.params[panSlot] = panner.pan;
    return out;
  }

  private stop(index: number): void {
    const voice = this.voices[index];
    if (!voice) return;
    this.voices[index] = null;
    for (const source of voice.sources) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
      source.disconnect();
    }
    for (const node of voice.nodes) node.disconnect();
  }

  private noise(voice: Voice, buffer: AudioBuffer, rate: number): AudioBufferSourceNode {
    const node = this.ctx.createBufferSource();
    node.buffer = buffer;
    node.loop = true;
    node.playbackRate.value = rate;
    node.start(0, Math.random() * buffer.duration);
    voice.sources.push(node);
    return node;
  }

  private oscillator(voice: Voice, type: OscillatorType, frequency: number): OscillatorNode {
    const node = this.ctx.createOscillator();
    node.type = type;
    node.frequency.value = frequency;
    node.start();
    voice.sources.push(node);
    return node;
  }

  private filter(voice: Voice, type: BiquadFilterType, frequency: number, q: number): BiquadFilterNode {
    const node = this.ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    // Steered thirty times a second: per-block steps are plenty.
    node.frequency.automationRate = 'k-rate';
    voice.nodes.push(node);
    return node;
  }

  private gain(voice: Voice, value: number): GainNode {
    const node = this.ctx.createGain();
    node.gain.value = value;
    voice.nodes.push(node);
    return node;
  }

  /** Schedule a glide only when the value moved: a loop held steady adds no automation events. */
  private send(voice: Voice, index: number, value: number, now: number): void {
    const last = voice.sent[index];
    if (Math.abs(value - last) <= Math.abs(last) * 0.003 + 1e-5) return;
    voice.sent[index] = value;
    voice.params[index].setTargetAtTime(value, now, GLIDE);
  }
}
