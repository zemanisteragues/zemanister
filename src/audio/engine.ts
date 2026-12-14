import type { SurfaceKind } from '../types';
import type { AudioGraph } from './graph';
import { approach, clamp, smoothstep } from './shared';

/** Speed (m/s) at which the motor sits at its normal top pitch; boosting pushes past it. */
const REF_SPEED = 14;
/** Time constant of the glide between two control ticks: long enough to hide the tick rate. */
const GLIDE = 0.07;
/** Motor pitch at rest, and how far it climbs by REF_SPEED. */
const IDLE_HZ = 58;
const PITCH_RANGE = 150;
/** The second oscillator runs this much sharp: under 1 Hz of slow beating, alive but not wobbly. */
const DETUNE = 1.004;
/** Wheel-noise low-pass as a multiple of its band-pass centre. */
const ROLL_CUT = 2.2;
/** Rate of the motor's tremolo at rest; it climbs with wheel speed. */
const FLUTTER_HZ = 9;

/** Resonance of the wheel noise's band where a surface does not say: broad, no pitch to it. */
const ROLL_Q = 0.7;

/**
 * Wheel noise per surface: loose regolith is low, loud and crunchy (`grit` is how deeply
 * the level crackles), packed tracks and pads roll smoothly and quietly. Sand is soft: lower
 * and duller than regolith with half its crunch. Ice hisses: thin, high and smooth. A deck
 * rings a little: a narrow band (`q`) gives the roll a pitch, as a plate does under a wheel.
 * The crust of a lava channel is the lowest and crunches all the way. Over a void there is
 * nothing to roll on.
 */
const SURFACE: Record<SurfaceKind, { freq: number; sweep: number; gain: number; grit: number; q?: number }> = {
  regolith: { freq: 300, sweep: 400, gain: 0.24, grit: 0.7 },
  road: { freq: 440, sweep: 480, gain: 0.13, grit: 0.2 },
  pad: { freq: 500, sweep: 520, gain: 0.1, grit: 0.05 },
  sand: { freq: 230, sweep: 250, gain: 0.2, grit: 0.35 },
  ice: { freq: 1250, sweep: 900, gain: 0.085, grit: 0.12, q: 1.1 },
  deck: { freq: 560, sweep: 300, gain: 0.3, grit: 0.1, q: 3.2 },
  lava: { freq: 210, sweep: 240, gain: 0.22, grit: 1 },
  void: { freq: 300, sweep: 400, gain: 0, grit: 0 },
};

/** Slots of the automated parameters, so each can remember the last value it was sent. */
const P = {
  ToneA: 0,
  ToneB: 1,
  Whine: 2,
  MotorCut: 3,
  MotorGain: 4,
  WhineGain: 5,
  RollFreq: 6,
  RollCut: 7,
  RollGain: 8,
  BoostFreq: 9,
  BoostTone: 10,
  BoostGain: 11,
  Flutter: 12,
  Grit: 13,
  RollQ: 14,
  Count: 15,
} as const;

/**
 * The rover's drive sound: two detuned oscillators through a low-pass that opens with speed
 * (the whirr), a quiet sine whine above it, band-passed noise for the wheels on the ground,
 * and a brighter layer that only exists while boosting.
 */
export class EngineSound {
  private readonly ctx: BaseAudioContext;
  private readonly sources: AudioScheduledSourceNode[] = [];
  private readonly nodes: AudioNode[] = [];
  private readonly params: AudioParam[] = [];
  private readonly sent = new Float32Array(P.Count).fill(Number.NaN);

  private spin = 0;
  private roll = 0;
  private load = 0;
  private boost = 0;
  private contact = 1;
  private float = 0;
  private trend = 0;
  private steady = 0;
  // How this world's ground differs from the moon's under the wheels.
  private groundFreq = 1;
  private groundGain = 1;
  private groundGrit = 1;

  constructor(graph: AudioGraph) {
    const ctx = graph.ctx;
    this.ctx = ctx;
    const now = ctx.currentTime;

    const out = this.gain(0);
    out.gain.setTargetAtTime(1, now + 0.1, 0.5);
    out.connect(graph.engineBus);

    // Motor: a soft triangle and a slightly sharp sawtooth beat slowly against each other.
    const motorFilter = this.keep(ctx.createBiquadFilter());
    motorFilter.type = 'lowpass';
    motorFilter.frequency.value = 240;
    motorFilter.Q.value = 1.1;
    const motorGain = this.gain(0);
    // A shallow tremolo that speeds up with the wheels: the difference between a tone and a whirr.
    const flutter = this.gain(1);
    const flutterRate = this.oscillator('sine', FLUTTER_HZ);
    const flutterDepth = this.gain(0.1);
    flutterRate.connect(flutterDepth);
    flutterDepth.connect(flutter.gain);
    motorFilter.connect(flutter);
    flutter.connect(motorGain);
    motorGain.connect(out);

    const toneA = this.oscillator('triangle', IDLE_HZ);
    const toneB = this.oscillator('sawtooth', IDLE_HZ * DETUNE);
    const mixA = this.gain(0.75);
    const mixB = this.gain(0.25);
    toneA.connect(mixA);
    toneB.connect(mixB);
    mixA.connect(motorFilter);
    mixB.connect(motorFilter);

    const whine = this.oscillator('sine', IDLE_HZ * 3);
    const whineGain = this.gain(0);
    whine.connect(whineGain);
    whineGain.connect(out);

    // Wheels and boost share one looping noise source.
    const noise = ctx.createBufferSource();
    noise.buffer = graph.noise;
    noise.loop = true;
    noise.start();
    this.sources.push(noise);

    // Band-pass for the tone of the surface, then a low-pass so no hiss rides on top of it.
    const rollFilter = this.keep(ctx.createBiquadFilter());
    rollFilter.type = 'bandpass';
    rollFilter.frequency.value = SURFACE.regolith.freq;
    rollFilter.Q.value = ROLL_Q;
    const rollCut = this.keep(ctx.createBiquadFilter());
    rollCut.type = 'lowpass';
    rollCut.frequency.value = SURFACE.regolith.freq * ROLL_CUT;
    rollCut.Q.value = 0.5;
    const rollGain = this.gain(0);
    noise.connect(rollFilter);
    rollFilter.connect(rollCut);
    rollCut.connect(rollGain);
    rollGain.connect(out);

    // The same noise read a few hundred times slower is a random wobble of some tens of
    // hertz; added to the wheel level it breaks the smooth hiss into the crunch of loose ground.
    const grit = ctx.createBufferSource();
    grit.buffer = graph.noise;
    grit.loop = true;
    grit.playbackRate.value = 0.004;
    grit.start(0, 0.7);
    this.sources.push(grit);
    const gritDepth = this.gain(0);
    grit.connect(gritDepth);
    gritDepth.connect(rollGain.gain);

    const boostFilter = this.keep(ctx.createBiquadFilter());
    boostFilter.type = 'bandpass';
    boostFilter.frequency.value = 700;
    boostFilter.Q.value = 1.2;
    const boostTone = this.oscillator('sawtooth', 110);
    const boostToneMix = this.gain(0.3);
    const boostGain = this.gain(0);
    boostTone.connect(boostToneMix);
    boostToneMix.connect(boostFilter);
    noise.connect(boostFilter);
    boostFilter.connect(boostGain);
    boostGain.connect(out);

    this.params[P.ToneA] = toneA.frequency;
    this.params[P.ToneB] = toneB.frequency;
    this.params[P.Whine] = whine.frequency;
    this.params[P.MotorCut] = motorFilter.frequency;
    this.params[P.MotorGain] = motorGain.gain;
    this.params[P.WhineGain] = whineGain.gain;
    this.params[P.RollFreq] = rollFilter.frequency;
    this.params[P.RollCut] = rollCut.frequency;
    this.params[P.RollGain] = rollGain.gain;
    this.params[P.BoostFreq] = boostFilter.frequency;
    this.params[P.BoostTone] = boostTone.frequency;
    this.params[P.BoostGain] = boostGain.gain;
    this.params[P.Flutter] = flutterRate.frequency;
    this.params[P.Grit] = gritDepth.gain;
    this.params[P.RollQ] = rollFilter.Q;
    // The band is built at the usual resonance: only a surface that rings ever moves it.
    this.sent[P.RollQ] = ROLL_Q;

    // Pitches and cut-offs glide all the time. Left at audio rate every one of them would be
    // recomputed per sample; once per render block (under 3 ms) is inaudibly different and
    // several times cheaper. Gains stay at audio rate so level changes cannot zipper.
    const gains: AudioParam[] = [motorGain.gain, whineGain.gain, rollGain.gain, boostGain.gain, gritDepth.gain];
    for (const param of this.params) {
      if (!gains.includes(param)) param.automationRate = 'k-rate';
    }
  }

  /**
   * Tint the wheel noise for the world the rover is on, as multiples of the moon's: the pitch
   * of the roll, its level, and how deeply it crunches.
   */
  setGround(freq: number, gain: number, grit: number): void {
    this.groundFreq = freq;
    this.groundGain = gain;
    this.groundGrit = grit;
  }

  /**
   * Control tick (a few dozen times a second, not per audio sample).
   * `speed` is along the rover's nose, `groundSpeed` its horizontal speed, both in m/s.
   * `immersion` 0 … 1: how far the rover is in water (1 afloat, part-way while wading); the
   * tyres lose the ground and the hull muffles the motor.
   */
  update(
    dt: number,
    elapsed: number,
    speed: number,
    groundSpeed: number,
    throttle: number,
    grounded: boolean,
    surface: SurfaceKind,
    boosting: boolean,
    immersion: number,
  ): void {
    const now = this.ctx.currentTime;
    const target = clamp(Math.abs(speed) / REF_SPEED, 0, 1.8);

    const push = clamp(Math.abs(throttle), 0, 1);
    this.spin += (target - this.spin) * approach(dt, 0.09);
    this.roll += (clamp(groundSpeed / REF_SPEED, 0, 1.8) - this.roll) * approach(dt, 0.12);
    this.load += (push - this.load) * approach(dt, push > this.load ? 0.07 : 0.28);
    this.boost += ((boosting ? 1 : 0) - this.boost) * approach(dt, boosting ? 0.1 : 0.35);
    this.contact += ((grounded ? 1 : 0.12) - this.contact) * approach(dt, 0.08);
    this.float += (clamp(immersion, 0, 1) - this.float) * approach(dt, 0.22);

    // A motor held at one speed is the part of a driving game that grates, so it settles
    // back by itself after a few seconds of cruising and returns the moment the speed moves
    // away from its recent average (bumps and jitter do not count as a change).
    this.trend += (target - this.trend) * approach(dt, 1.5);
    const cruising = Math.abs(target - this.trend) < 0.1 && target > 0.2;
    this.steady = cruising ? this.steady + dt : Math.max(0, this.steady - dt * 3);
    const ease = 1 - 0.42 * smoothstep(1.5, 8, this.steady);

    const { spin, load, boost } = this;
    const dry = 1 - this.float;
    const drift = 1 + 0.005 * Math.sin(elapsed * 1.9) + 0.003 * Math.sin(elapsed * 0.43 + 1.3);
    // Off the ground the wheels lose their load and spin up a little.
    const airborne = 1 + 0.07 * (1 - this.contact);
    const pitch = (IDLE_HZ + PITCH_RANGE * spin ** 0.8 + 16 * load + 26 * boost) * drift * airborne;
    const fullSpin = Math.min(spin, 1);

    this.send(P.ToneA, pitch, now);
    this.send(P.ToneB, pitch * DETUNE, now);
    this.send(P.Whine, pitch * 3, now);
    this.send(P.Flutter, FLUTTER_HZ + 26 * spin, now);
    this.send(P.MotorCut, (280 + 600 * spin + 460 * load + 300 * boost) * (1 - 0.45 * this.float), now);
    // Effort only gets loud once the wheels are actually turning: flooring it from rest stays polite.
    const motor = 0.03 + 0.025 * load + 0.03 * fullSpin + 0.035 * load * fullSpin;
    this.send(P.MotorGain, motor * ease * (1 - 0.45 * this.float), now);
    // The whine's floor is the idle hum: at rest it is the only part small speakers can reproduce.
    const whine = 0.008 + 0.006 * Math.min(spin, 1.5) + 0.01 * load * Math.min(spin * 2, 1);
    this.send(P.WhineGain, whine * ease * (1 - 0.6 * this.float), now);

    // A ground that names a surface nobody has heard of rolls like open ground.
    const ground = SURFACE[surface] ?? SURFACE.regolith;
    const rolling = Math.min(this.roll, 1.4);
    const rollFreq = (ground.freq + ground.sweep * this.roll) * this.groundFreq;
    // Tyres on water make no ground noise at all; the water layer takes over (see water.ts).
    const rollLevel = ground.gain * this.groundGain * rolling ** 1.2 * this.contact * (0.6 + 0.4 * ease) * dry;
    this.send(P.RollFreq, rollFreq, now);
    this.send(P.RollQ, ground.q ?? ROLL_Q, now);
    this.send(P.RollCut, rollFreq * ROLL_CUT, now);
    this.send(P.RollGain, rollLevel, now);
    this.send(P.Grit, rollLevel * Math.min(1, ground.grit * this.groundGrit), now);

    this.send(P.BoostFreq, 650 + 900 * spin, now);
    this.send(P.BoostTone, pitch * 2, now);
    // Scaled by effort so a boost flag left on by a missed event is inaudible at rest.
    this.send(P.BoostGain, 0.1 * boost * (0.3 + 0.7 * Math.max(load, fullSpin)) * (1 - 0.5 * this.float), now);
  }

  dispose(): void {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        /* never started or already stopped */
      }
      source.disconnect();
    }
    for (const node of this.nodes) node.disconnect();
    this.sources.length = 0;
    this.nodes.length = 0;
  }

  /** Schedule a glide only when the value moved: an idle rover adds no automation events. */
  private send(index: number, value: number, now: number): void {
    const last = this.sent[index];
    if (Math.abs(value - last) <= Math.abs(last) * 0.003 + 1e-5) return;
    this.sent[index] = value;
    this.params[index].setTargetAtTime(value, now, GLIDE);
  }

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
