import type { MachineLoop } from '../types';
import type { AudioGraph } from './graph';
import { clamp, createBurstCurve, tunerHz } from './shared';

/**
 * Every loop with a voice of its own. A name added to MachineLoop does not compile until it is
 * listed here and has a voice below. The weather loops ('wind', 'storm', 'drone') are not
 * here: they steer the bed's own layers (see weather.ts).
 */
const LOOPS: Record<MachineLoop, true> = { thrust: true, crane: true, dial: true, carrier: true, roller: true };
/** The machine loops, in the order they are indexed everywhere. */
export const LOOP_NAMES = Object.keys(LOOPS) as readonly MachineLoop[];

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

/** Slots of a tuning tone's: the dial's and the carrier's alike (the dial has no octave). */
const U = {
  Pitch: 0,
  Octave: 1,
  Gain: 2,
  Pan: 3,
  Count: 4,
} as const;

/**
 * Peak of each tuning tone at level 1. Alike at the fundamental (a triangle's is four fifths
 * of its peak), so that the two cancel and add in full and the beat is as deep as it can be.
 * In step the two reach about 0.15: a little less than two chimes of `tone` put on their bus
 * (0.085 each), and held where a chime dies away. Reasoned from those figures; nobody has
 * heard them yet.
 */
const CARRIER_PEAK = 0.065;
const DIAL_PEAK = 0.08;
/** A pitch is sent on when it has moved this far, hertz: far under the slowest beat anyone waits for (a third of a hertz). */
const TUNE_STEP = 0.01;

/** Slots of the roller's. */
const R = {
  BodyGain: 0,
  BodyCut: 1,
  MidGain: 2,
  WashGain: 3,
  WashFreq: 4,
  Pan: 5,
  Count: 6,
} as const;

/**
 * The roller, a wall of water. Its rumble: brown noise from `floor` hertz up to a low-pass
 * that opens from `cut` by `open` hertz as it breaks. Its body on a speaker with no bass: a
 * band of white noise at `mid` hertz. Its hiss: a band that climbs from `wash` by `washOpen`
 * hertz, under `top`. The gains are those of each at level 1 (the hiss at tone 1; a fifth of
 * that at tone 0). `heave`: how far the rumble swells and sinks by itself, and how slowly the
 * noise that does it is read (about one swell every second or two). Reasoned from the
 * thrust's figures, which were tuned by meter; nobody has heard it yet.
 */
const ROLLER = {
  floor: 45,
  cut: 140,
  open: 520,
  body: 0.7,
  bodyCurve: 1.2,
  mid: 300,
  midGain: 0.9,
  wash: 900,
  washOpen: 1900,
  top: 5200,
  washGain: 0.16,
  washFloor: 0.2,
  heave: 0.3,
  heaveRate: 0.00006,
} as const;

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
 * Sustained sounds that somebody else steers frame by frame: the rocket's engine, the
 * crane's hoist, the two tones of a radio that is tuned by ear and the roar of a wall of water
 * coming in. The owner hands each loop a level, a tone and a place at every control tick;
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
   * @param tone 0 … 1 brightness: the rocket's throttle, the crane's speed, how far the roller has broken. A tuning tone's pitch.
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
    switch (LOOP_NAMES[index]) {
      case 'thrust':
        this.steerThrust(voice, l, t, p);
        break;
      case 'crane':
        this.steerCrane(voice, l, t, p);
        break;
      case 'dial':
        this.steerTuner(voice, l * DIAL_PEAK, t, p);
        break;
      case 'carrier':
        this.steerTuner(voice, l * CARRIER_PEAK, t, p);
        break;
      case 'roller':
        this.steerRoller(voice, l, t, p);
        break;
    }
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

  private start(name: MachineLoop): Voice {
    switch (name) {
      case 'thrust':
        return this.startThrust();
      case 'crane':
        return this.startCrane();
      case 'dial':
        return this.startTuner(true);
      case 'carrier':
        return this.startTuner(false);
      case 'roller':
        return this.startRoller();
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

  /* ---------------------------------------------------------------- tuner */

  /**
   * A tuning tone: one plain oscillator that is steered in pitch and in nothing else. Two of
   * them sound at once, the station's carrier and the dial's own tone, and where their pitches
   * come close they beat against each other by themselves, slower the closer they are: no
   * tremolo is made here. The carrier is a sine with a little of its octave (a whistle); the
   * dial is a triangle under a low-pass (a reed), so the two can be told apart while they are
   * far from each other and share nothing but a fundamental to beat on.
   */
  private startTuner(dial: boolean): Voice {
    const voice = this.voice(U.Count, [U.Gain]);
    const out = this.out(voice, U.Pan);
    const level = this.gain(voice, 0);
    level.connect(out);
    const tone = this.oscillator(voice, dial ? 'triangle' : 'sine', tunerHz(0.5));
    voice.params[U.Pitch] = tone.frequency;
    tone.frequency.automationRate = 'k-rate';
    if (dial) {
      const soften = this.filter(voice, 'lowpass', 2400, 0.5);
      tone.connect(soften);
      soften.connect(level);
    } else {
      tone.connect(level);
      const octave = this.oscillator(voice, 'sine', tunerHz(0.5) * 2);
      const upper = this.gain(voice, 0.15);
      octave.connect(upper);
      upper.connect(level);
      voice.params[U.Octave] = octave.frequency;
      octave.frequency.automationRate = 'k-rate';
    }
    voice.params[U.Gain] = level.gain;
    return voice;
  }

  /** `peak` is the level already scaled to the tone's own; `tone` 0 … 1 is its pitch (see `tunerHz`). */
  private steerTuner(voice: Voice, peak: number, tone: number, pan: number): void {
    const now = this.ctx.currentTime;
    const hz = tunerHz(tone);
    this.tune(voice, U.Pitch, hz, now);
    if (voice.params[U.Octave]) this.tune(voice, U.Octave, hz * 2, now);
    this.send(voice, U.Gain, peak, now);
    this.send(voice, U.Pan, pan, now);
  }

  /**
   * `send` for a pitch that is tuned by ear. `send` passes over a change of less than a third
   * of a percent, which at 440 Hz is more than a hertz, and two tones a hertz apart beat once
   * a second: the beat would never be let come to rest. The first pitch a voice is given is
   * set outright, so that it does not swoop up to it from where it was built.
   */
  private tune(voice: Voice, index: number, hz: number, now: number): void {
    const last = voice.sent[index];
    if (Math.abs(hz - last) <= TUNE_STEP) return;
    voice.sent[index] = hz;
    if (Number.isNaN(last)) voice.params[index].setValueAtTime(hz, now);
    else voice.params[index].setTargetAtTime(hz, now, GLIDE);
  }

  /* --------------------------------------------------------------- roller */

  /**
   * A wall of water, in three layers (see `ROLLER`): the rumble of it far out (brown noise
   * under a low-pass that opens as it breaks, heaving slowly by itself), a band in the middle
   * that carries it on speakers with no bass, and the hiss of white water, which is next to
   * nothing until it breaks. Like the engine, nothing in it is periodic: it is held for most of
   * a minute.
   */
  private startRoller(): Voice {
    const { graph } = this;
    const voice = this.voice(R.Count, [R.BodyGain, R.MidGain, R.WashGain]);
    const out = this.out(voice, R.Pan);

    const rumble = this.noise(voice, graph.rumble, 1);
    const hiss = this.noise(voice, graph.noise, 1);
    // The very bottom is headroom lost on any speaker, as in the engine.
    const floor = this.filter(voice, 'highpass', ROLLER.floor, 0.5);
    const bodyCut = this.filter(voice, 'lowpass', ROLLER.cut, 0.5);
    // The heave: the rumble swells and sinks at random, slowly, as a sea does.
    const heave = this.gain(voice, 1);
    const bodyGain = this.gain(voice, 0);
    rumble.connect(floor);
    floor.connect(bodyCut);
    bodyCut.connect(heave);
    heave.connect(bodyGain);
    bodyGain.connect(out);
    // White noise read some sixteen thousand times slower is a new height about three times a second: a swell every second or two.
    const swell = this.noise(voice, graph.noise, ROLLER.heaveRate);
    const heaveDepth = this.gain(voice, ROLLER.heave);
    swell.connect(heaveDepth);
    heaveDepth.connect(heave.gain);

    // White noise here, as in the engine: brown has too little left this far up to carry a small speaker.
    const midBand = this.filter(voice, 'bandpass', ROLLER.mid, 0.55);
    const midGain = this.gain(voice, 0);
    hiss.connect(midBand);
    midBand.connect(midGain);
    midGain.connect(out);

    // The wash: the hiss of it breaking. The low-pass keeps the top from sounding like static.
    const washBand = this.filter(voice, 'bandpass', ROLLER.wash, 0.7);
    const washCut = this.filter(voice, 'lowpass', ROLLER.top, 0.5);
    const washGain = this.gain(voice, 0);
    hiss.connect(washBand);
    washBand.connect(washCut);
    washCut.connect(washGain);
    washGain.connect(out);

    voice.params[R.BodyGain] = bodyGain.gain;
    voice.params[R.BodyCut] = bodyCut.frequency;
    voice.params[R.MidGain] = midGain.gain;
    voice.params[R.WashGain] = washGain.gain;
    voice.params[R.WashFreq] = washBand.frequency;
    return voice;
  }

  /** `tone` 0 is the rumble at sea, 1 the hiss of it breaking. */
  private steerRoller(voice: Voice, level: number, tone: number, pan: number): void {
    const now = this.ctx.currentTime;
    this.send(voice, R.BodyGain, ROLLER.body * level ** ROLLER.bodyCurve, now);
    this.send(voice, R.BodyCut, ROLLER.cut + ROLLER.open * tone, now);
    this.send(voice, R.MidGain, ROLLER.midGain * level, now);
    this.send(voice, R.WashGain, ROLLER.washGain * level * (ROLLER.washFloor + (1 - ROLLER.washFloor) * tone), now);
    this.send(voice, R.WashFreq, ROLLER.wash + ROLLER.washOpen * tone, now);
    this.send(voice, R.Pan, pan, now);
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
