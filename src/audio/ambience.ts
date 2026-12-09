import type { AudioGraph } from './graph';
import { approach, clamp, createBurstCurve, degreeToHz, rand } from './shared';

/**
 * What the bed sounds like somewhere: one per world, and a hushed one for the flight between
 * them. All of it is drawn from the one scale, so every chime still fits over every bed.
 */
export interface AmbienceProfile {
  /** Level of the pad, 1 being the moon's. */
  pad: number;
  /** Corner of the pad's low-pass, hertz: how dark it is. */
  cutoff: number;
  /** Scale degree of the sub under the chord. */
  sub: number;
  /** Scale degrees the pad voices start on, the root first. The root stays; the others wander. */
  chord: readonly number[];
  /** Notes the wandering voices may move to. */
  padLow: number;
  padHigh: number;
  /** Range of the bell line. */
  noteLow: number;
  noteHigh: number;
  /** Seconds of rest between two bell phrases, shortest and longest. Infinity: no bells. */
  rest: readonly [number, number];
  /** Wind, 0 … 1, and the grit it throws at the hull. */
  wind: number;
  grit: number;
}

interface PadVoice {
  oscillators: OscillatorNode[];
  gain: GainNode;
  degree: number;
  level: number;
  /** The root never wanders; it only moves when the world changes. */
  fixed: boolean;
  nextChange: number;
}

interface Wind {
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  level: AudioParam;
  /** How hard the grit ticks, and how fast the noise that times the ticks is read. */
  grit: AudioParam;
  gritRate: AudioParam;
}

/** Level and place of each pad voice; the notes come from the profile's chord. */
const PAD_VOICES = [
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
 * Slightly sharp, quieter second oscillator per voice: the two drift in and out of phase
 * every few seconds, which is what makes the pad breathe instead of droning.
 */
const PAD_SPREAD = 1.0013;
const PAD_SPREAD_LEVEL = 0.55;
/** A voice that changes note fades out, moves this long after, and fades back in. */
const PAD_SWAP = 4.2;
const SUB_LEVEL = 0.012;

const STEPS = [-2, -1, -1, 1, 1, 2] as const;

/** Level of the wind at full strength, and the depth of the grit ticking in it. */
const WIND_LEVEL = 0.4;
const GRIT_LEVEL = 0.35;
/** Speed (m/s) at which the grit on the hull is at its normal full rate. */
const GRIT_SPEED = 14;
/**
 * Only the top of the slowly read noise gets through as a tick (see createBurstCurve), and the
 * ticks are kept much alike: grains of one size, not the odd pebble.
 */
const GRIT_FLOOR = 0.9;
const GRIT_EVEN = 0.7;
/**
 * The noise that times the ticks is read this many times slower than it was recorded: about
 * twenty ticks a second standing still, fifty at speed, each a few milliseconds long.
 */
const GRIT_RATE = 0.004;
const GRIT_RATE_RANGE = 0.006;
/** Time constant of the glide between two control ticks. */
const GLIDE = 0.15;
/** The wind is torn down after this many silent seconds, so a still world costs nothing. */
const IDLE_SECONDS = 3;
/**
 * Gusts that shape the wind, as [rate Hz, depth of level, depth of pitch Hz]. Their rates
 * share no common period, so it never audibly repeats.
 */
const GUSTS = [
  [0.07, 0.24, 240],
  [0.19, 0.17, 130],
  [0.53, 0.07, 0],
] as const;

/** Worth scheduling a glide for: the value moved, or nothing was sent yet (`last` is NaN). */
function moved(value: number, last: number): boolean {
  return !(Math.abs(value - last) <= Math.abs(last) * 0.003 + 1e-5);
}

/**
 * Background music that never repeats: a quiet pad whose voices fade out, move to another
 * note of the scale and fade back in one at a time, plus a sparse bell line that takes
 * small steps through the same scale and trails off into the echo and reverb.
 *
 * Where there is air there is also wind: a thin band of noise that comes and goes in gusts,
 * with grit ticking on the hull the faster the rover goes.
 */
export class Ambience {
  private readonly ctx: BaseAudioContext;
  private readonly voices: PadVoice[] = [];
  private readonly sources: AudioScheduledSourceNode[] = [];
  private readonly nodes: AudioNode[] = [];
  private readonly noteBus: GainNode;
  /** Everything that is the pad passes through here: the fade between two profiles. */
  private readonly bed: GainNode;
  private readonly filter: BiquadFilterNode;
  private readonly sub: OscillatorNode;
  private readonly subGain: GainNode;
  private readonly spread: number;
  private readonly rich: boolean;

  private profile: AmbienceProfile;
  private nextPhrase: number;
  private melody = 15;
  private activeNotes = 0;

  private wind: Wind | null = null;
  private windNow = 0;
  private windIdle = 0;
  private windSent = Number.NaN;
  private gritSent = Number.NaN;
  private gritRateSent = Number.NaN;

  constructor(
    private readonly graph: AudioGraph,
    detail: number,
    private readonly reducedMotion: boolean,
    profile: AmbienceProfile,
  ) {
    const ctx = graph.ctx;
    this.ctx = ctx;
    this.profile = profile;
    const now = ctx.currentTime;
    const rich = detail >= 0.5;
    this.rich = rich;
    // With reduced motion the notes stay near the centre instead of jumping from ear to ear.
    this.spread = reducedMotion ? 0.15 : 0.55;

    this.bed = this.gain(profile.pad);
    this.bed.connect(graph.ambienceBus);
    const out = this.gain(0);
    out.gain.setTargetAtTime(1, now + 0.2, 1.6);
    out.connect(this.bed);

    const filter = this.keep(ctx.createBiquadFilter());
    filter.type = 'lowpass';
    filter.frequency.value = profile.cutoff;
    filter.Q.value = 0.3;
    // The sweep below is far too slow to need per-sample filter coefficients.
    filter.frequency.automationRate = 'k-rate';
    filter.connect(out);
    this.filter = filter;

    // Two very slow sweeps, on brightness and on level, running entirely on the audio thread.
    const brightness = this.oscillator('sine', 0.027);
    const brightnessDepth = this.gain(250);
    brightness.connect(brightnessDepth);
    brightnessDepth.connect(filter.frequency);
    const swell = this.oscillator('sine', 0.011);
    const swellDepth = this.gain(0.16);
    swell.connect(swellDepth);
    swellDepth.connect(out.gain);

    this.sub = this.oscillator('sine', degreeToHz(profile.sub));
    this.subGain = this.gain(SUB_LEVEL);
    this.sub.connect(this.subGain);
    this.subGain.connect(out);

    const count = rich ? PAD_VOICES.length : PAD_VOICES.length - 1;
    for (let i = 0; i < count; i++) {
      const def = PAD_VOICES[i];
      const degree = profile.chord[i] ?? profile.chord[0] + 3 * i;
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
        const second = this.oscillator('sine', hz * PAD_SPREAD);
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

    this.melody = clamp(this.melody, profile.noteLow, profile.noteHigh);
    this.nextPhrase = Number.isFinite(profile.rest[0]) ? now + 3.5 : Infinity;
  }

  /** Bell notes currently sounding (for the leak check). */
  get active(): number {
    return this.activeNotes;
  }

  /** The wind's nodes exist (for the leak check). */
  get windActive(): boolean {
    return this.wind !== null;
  }

  /** Hold the bell line back for at least `seconds` from `now`: someone else is playing. */
  rest(now: number, seconds: number): void {
    if (now + seconds > this.nextPhrase) this.nextPhrase = now + seconds;
  }

  /**
   * Cross over to another bed in about `seconds`: the pad's level and darkness glide there,
   * the voices that hold a different note change one after the other, the bells and the wind
   * follow the new profile.
   */
  setProfile(profile: AmbienceProfile, now: number, seconds: number): void {
    const from = this.profile;
    if (profile === from) return;
    this.profile = profile;

    const glide = Math.max(seconds, 0.1) / 3;
    this.bed.gain.setTargetAtTime(profile.pad, now, glide);
    this.filter.frequency.setTargetAtTime(profile.cutoff, now, glide);

    if (profile.sub !== from.sub) {
      const { sub, subGain } = this;
      const swapAt = now + PAD_SWAP * 0.6;
      subGain.gain.cancelScheduledValues(now);
      sub.frequency.cancelScheduledValues(now);
      subGain.gain.setTargetAtTime(0, now, 0.6);
      sub.frequency.setValueAtTime(degreeToHz(profile.sub), swapAt);
      subGain.gain.setTargetAtTime(SUB_LEVEL, swapAt, 1.2);
    }
    for (let i = 0; i < this.voices.length; i++) {
      const voice = this.voices[i];
      const degree = profile.chord[i];
      if (degree !== undefined && degree !== voice.degree) this.move(voice, degree, now + i * 0.7);
      // The new chord is heard as it is for a while before anything wanders off it.
      voice.nextChange = now + 14 + i * 8 + rand(0, 6);
    }

    this.melody = clamp(this.melody, profile.noteLow, profile.noteHigh);
    if (!Number.isFinite(profile.rest[0])) this.nextPhrase = Infinity;
    else if (!Number.isFinite(from.rest[0])) this.nextPhrase = now + seconds + rand(1.5, 5);
  }

  /**
   * Control tick. `now` is the audio clock, so a suspended tab simply pauses the score;
   * `groundSpeed` (m/s) is how fast the rover is going through whatever the wind carries.
   */
  update(now: number, dt: number, groundSpeed: number): void {
    if (now >= this.nextPhrase) this.phrase(now);
    for (let i = 0; i < this.voices.length; i++) {
      const voice = this.voices[i];
      if (!voice.fixed && now >= voice.nextChange) this.retune(voice, now);
    }
    this.blow(now, dt, groundSpeed);
  }

  dispose(): void {
    this.stopWind();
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
    const { padLow, padHigh } = this.profile;
    let degree = voice.degree;
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = padLow + Math.floor(Math.random() * (padHigh - padLow + 1));
      if (candidate !== voice.degree && this.fits(voice, candidate)) {
        degree = candidate;
        break;
      }
    }
    voice.nextChange = now + rand(20, 38);
    this.move(voice, degree, now);
  }

  /** Fade a pad voice out, change its note, fade it back in. */
  private move(voice: PadVoice, degree: number, at: number): void {
    voice.degree = degree;
    const swapAt = at + PAD_SWAP;
    const hz = degreeToHz(degree);
    const level = voice.fixed ? voice.level : voice.level * (1 - (degree - PAD_LEAN_FROM) * 0.035);
    const gain = voice.gain.gain;
    // A move still under way (worlds changed twice in a few seconds) must not finish over this one.
    gain.cancelScheduledValues(at);
    gain.setTargetAtTime(0, at, 1.1);
    for (let i = 0; i < voice.oscillators.length; i++) {
      const frequency = voice.oscillators[i].frequency;
      frequency.cancelScheduledValues(at);
      frequency.setValueAtTime(i === 0 ? hz : hz * PAD_SPREAD, swapAt);
    }
    gain.setTargetAtTime(level, swapAt, 1.7);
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
    return true;
  }

  /** One to three notes, each a small step from the last, then a long rest. */
  private phrase(now: number): void {
    const { noteLow, noteHigh, rest } = this.profile;
    const roll = Math.random();
    const count = roll < 0.45 ? 1 : roll < 0.8 ? 2 : 3;
    let at = now + 0.05;
    for (let i = 0; i < count; i++) {
      let next = this.melody + STEPS[Math.floor(Math.random() * STEPS.length)];
      if (next < noteLow || next > noteHigh) next = this.melody - (next - this.melody);
      this.melody = next;
      // Later notes of a phrase are softer, like an answer to the first.
      this.note(at, degreeToHz(next), rand(0.06, 0.09) * (1 - i * 0.18));
      at += rand(0.32, 0.75);
    }
    this.nextPhrase = at + rand(rest[0], rest[1]);
  }

  private note(at: number, hz: number, peak: number): void {
    const ctx = this.ctx;
    const decay = rand(0.5, 0.85);

    const panner = ctx.createStereoPanner();
    panner.pan.value = rand(-this.spread, this.spread);
    panner.connect(this.noteBus);

    const body = ctx.createOscillator();
    body.frequency.value = hz;
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0, at);
    bodyGain.gain.linearRampToValueAtTime(peak, at + 0.012);
    bodyGain.gain.setTargetAtTime(0, at + 0.012, decay);
    body.connect(bodyGain);
    bodyGain.connect(panner);

    // A short-lived octave partial gives the attack its glassy edge.
    const shine = ctx.createOscillator();
    shine.frequency.value = hz * 2;
    const shineGain = ctx.createGain();
    shineGain.gain.setValueAtTime(0, at);
    shineGain.gain.linearRampToValueAtTime(peak * 0.22, at + 0.008);
    shineGain.gain.setTargetAtTime(0, at + 0.008, decay * 0.35);
    shine.connect(shineGain);
    shineGain.connect(panner);

    body.start(at);
    shine.start(at);
    shine.stop(at + decay * 2.8);
    body.stop(at + decay * 7);

    this.activeNotes++;
    shine.onended = () => {
      shine.disconnect();
      shineGain.disconnect();
    };
    body.onended = () => {
      body.disconnect();
      bodyGain.disconnect();
      panner.disconnect();
      this.activeNotes--;
    };
  }

  /* ----------------------------------------------------------------- wind */

  /** Steer the wind towards the profile's, building it when it is first wanted. */
  private blow(now: number, dt: number, groundSpeed: number): void {
    const want = this.profile.wind;
    this.windNow += (want - this.windNow) * approach(dt, want > this.windNow ? 2.2 : 0.9);
    if (want <= 0 && this.windNow < 0.004) {
      this.windNow = 0;
      if (!this.wind) return;
      this.windIdle += dt;
      if (this.windIdle > IDLE_SECONDS) {
        this.stopWind();
        return;
      }
    } else {
      this.windIdle = 0;
    }
    const wind = this.wind ?? (this.wind = this.startWind());

    const level = WIND_LEVEL * this.windNow;
    if (moved(level, this.windSent)) {
      this.windSent = level;
      wind.level.setTargetAtTime(level, now, GLIDE);
    }
    // Standing still the wind alone throws a little at the hull; driving into it throws the
    // rest, harder and more often.
    const pace = clamp(groundSpeed / GRIT_SPEED, 0, 1.3);
    const grit = GRIT_LEVEL * this.windNow * this.profile.grit * (0.25 + 0.75 * pace);
    if (moved(grit, this.gritSent)) {
      this.gritSent = grit;
      wind.grit.setTargetAtTime(grit, now, GLIDE);
    }
    const rate = GRIT_RATE + GRIT_RATE_RANGE * pace;
    if (moved(rate, this.gritRateSent)) {
      this.gritRateSent = rate;
      wind.gritRate.setTargetAtTime(rate, now, GLIDE);
    }
  }

  private startWind(): Wind {
    const { ctx, graph } = this;
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    const keep = <T extends AudioNode>(node: T): T => {
      nodes.push(node);
      return node;
    };
    const gain = (value: number): GainNode => {
      const node = keep(ctx.createGain());
      node.gain.value = value;
      return node;
    };
    const filter = (type: BiquadFilterType, frequency: number, q: number): BiquadFilterNode => {
      const node = keep(ctx.createBiquadFilter());
      node.type = type;
      node.frequency.value = frequency;
      node.Q.value = q;
      // Swept slowly: per-block steps are plenty.
      node.frequency.automationRate = 'k-rate';
      return node;
    };
    const oscillator = (frequency: number): OscillatorNode => {
      const node = ctx.createOscillator();
      node.frequency.value = frequency;
      node.start();
      sources.push(node);
      return node;
    };
    const noise = (rate: number): AudioBufferSourceNode => {
      const node = ctx.createBufferSource();
      node.buffer = graph.noise;
      node.loop = true;
      node.playbackRate.value = rate;
      node.start(0, Math.random() * graph.noise.duration);
      sources.push(node);
      return node;
    };

    const pan = keep(ctx.createStereoPanner());
    pan.connect(graph.ambienceBus);

    // Thin air: a narrow band well above the pad, so it whistles more than it roars.
    const hiss = noise(1);
    const band = filter('bandpass', 640, 2.4);
    const cut = filter('lowpass', 2400, 0.5);
    // A little over the sum of the gust depths: between gusts it thins to almost nothing.
    const wash = gain(0.5);
    const level = gain(0);
    hiss.connect(band);
    band.connect(cut);
    cut.connect(wash);
    wash.connect(level);
    level.connect(pan);

    // Grit: only the peaks of slowly read noise get through, each one a tick of sand on metal.
    const gritBand = filter('bandpass', 4200, 0.9);
    const ticks = gain(0);
    const gritGust = gain(0.55);
    const slow = noise(GRIT_RATE);
    const shaper = keep(ctx.createWaveShaper());
    shaper.curve = createBurstCurve(GRIT_FLOOR, GRIT_EVEN);
    const depth = gain(0);
    slow.connect(shaper);
    shaper.connect(depth);
    depth.connect(ticks.gain);
    hiss.connect(gritBand);
    gritBand.connect(ticks);
    ticks.connect(gritGust);
    gritGust.connect(pan);

    const gusts = this.rich ? GUSTS.length : GUSTS.length - 1;
    for (let i = 0; i < gusts; i++) {
      const [rate, depthOfLevel, depthOfPitch] = GUSTS[i];
      const gust = oscillator(rate);
      const toLevel = gain(depthOfLevel);
      gust.connect(toLevel);
      toLevel.connect(wash.gain);
      // The grit arrives with the gusts that carry it.
      const toGrit = gain(depthOfLevel);
      gust.connect(toGrit);
      toGrit.connect(gritGust.gain);
      if (depthOfPitch > 0) {
        const toPitch = gain(depthOfPitch);
        gust.connect(toPitch);
        toPitch.connect(band.frequency);
      }
    }
    if (this.rich) {
      // It comes from somewhere, and that somewhere drifts.
      const veer = oscillator(0.043);
      const veerDepth = gain(this.reducedMotion ? 0.12 : 0.45);
      veer.connect(veerDepth);
      veerDepth.connect(pan.pan);
    }

    this.windSent = Number.NaN;
    this.gritSent = Number.NaN;
    this.gritRateSent = Number.NaN;
    this.windIdle = 0;
    return { sources, nodes, level: level.gain, grit: depth.gain, gritRate: slow.playbackRate };
  }

  private stopWind(): void {
    const wind = this.wind;
    if (!wind) return;
    this.wind = null;
    for (const source of wind.sources) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
      source.disconnect();
    }
    for (const node of wind.nodes) node.disconnect();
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
