/** Small helpers shared by the audio modules: the scale, generated buffers, maths. */

/**
 * D major pentatonic. Any combination of its notes is consonant, so the pad, the generated
 * melody and the effect chimes can overlap freely without ever clashing.
 */
const PENTATONIC = [0, 2, 4, 7, 9] as const;
/** MIDI note of scale degree 0 (D2). */
const ROOT_MIDI = 38;

/** Frequency of a scale degree: 0 = D2, 5 = D3, 10 = D4, 15 = D5 … */
export function degreeToHz(degree: number): number {
  const octave = Math.floor(degree / PENTATONIC.length);
  const step = PENTATONIC[degree - octave * PENTATONIC.length];
  return 440 * 2 ** ((ROOT_MIDI + octave * 12 + step - 69) / 12);
}

/** Scale degree nearest in pitch to `hz`: pulls a free-running pitch back into tune. */
export function hzToDegree(hz: number): number {
  const semitones = 69 + 12 * Math.log2(hz / 440) - ROOT_MIDI;
  const octave = Math.floor(semitones / 12);
  const within = semitones - octave * 12;
  let best = 0;
  let bestGap = Infinity;
  // One past the end is the root of the next octave.
  for (let i = 0; i <= PENTATONIC.length; i++) {
    const gap = Math.abs((i < PENTATONIC.length ? PENTATONIC[i] : 12) - within);
    if (gap < bestGap) {
      bestGap = gap;
      best = i;
    }
  }
  return octave * PENTATONIC.length + best;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** `value` clamped to the range, or `fallback` when it is missing or not a number at all. */
export function sane(value: number | undefined, fallback: number, min: number, max: number): number {
  return value === undefined || Number.isNaN(value) ? fallback : clamp(value, min, max);
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/**
 * The tuning tones ('dial' and 'carrier' in loops.ts) are given their pitch as a number from
 * 0 to 1: two octaves up from A3, even by pitch. Whoever steers them turns a frequency into
 * that number here, so both ends agree on the range.
 */
const TUNER_LOW_HZ = 220;
const TUNER_OCTAVES = 2;

export function tunerHz(tone: number): number {
  return TUNER_LOW_HZ * 2 ** (TUNER_OCTAVES * clamp(tone, 0, 1));
}

export function tunerTone(hz: number): number {
  return clamp(Math.log2(Math.max(hz, 1) / TUNER_LOW_HZ) / TUNER_OCTAVES, 0, 1);
}

/** Frame-rate independent one-pole smoothing factor for a time constant in seconds. */
export function approach(dt: number, timeConstant: number): number {
  return 1 - Math.exp(-dt / timeConstant);
}

/** Mono white noise, looped by everything that needs noise. */
export function createNoiseBuffer(ctx: BaseAudioContext, seconds = 2): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/**
 * Mono brown noise (white noise through a leaky integrator), for rumbles: its energy lies where
 * a low-pass would have thrown nearly all of white noise away. The stream runs on past the end
 * and that run-on is folded into the start, so the loop has no step in it; in a signal this
 * slow a step would tick once every turn.
 *
 * Made in slices (`step`), so a world that rumbles can have it ready without one long frame;
 * `createRumbleBuffer` runs the same steps in one go.
 */
export class RumbleBuilder {
  private readonly length: number;
  private readonly overlap: number;
  private readonly data: Float32Array<ArrayBuffer>;
  private readonly runOn: Float32Array;
  private readonly leak: number;
  private value = 0;
  private peak = 0;
  private pass = 0;
  private at = 0;
  private result: AudioBuffer | null = null;

  constructor(
    private readonly ctx: BaseAudioContext,
    seconds = 4,
  ) {
    const rate = ctx.sampleRate;
    this.length = Math.floor(rate * seconds);
    this.overlap = Math.floor(rate * 0.25);
    this.data = new Float32Array(this.length);
    this.runOn = new Float32Array(this.overlap);
    // The leak stops the wander below about 24 Hz: it would use up headroom and never be heard.
    this.leak = 1 - (2 * Math.PI * 24) / rate;
  }

  /**
   * Do the next slice (well under a millisecond). True when the buffer is ready. Three passes
   * over the samples, each cut the same way: make the noise, fold the run-on into the start
   * and find the peak, then scale to full level.
   */
  step(samples = 32768): boolean {
    if (this.result) return true;
    const { data, runOn, length, overlap } = this;
    const from = this.at;
    if (this.pass === 0) {
      const total = length + overlap;
      const end = Math.min(total, from + samples);
      const leak = this.leak;
      let value = this.value;
      for (let i = from; i < end; i++) {
        value = value * leak + (Math.random() * 2 - 1);
        if (i < length) data[i] = value;
        else runOn[i - length] = value;
      }
      this.value = value;
      this.advance(end, total);
    } else if (this.pass === 1) {
      const end = Math.min(length, from + samples);
      let peak = this.peak;
      for (let i = from; i < end; i++) {
        if (i < overlap) {
          // Equal power: the two stretches are unrelated noise.
          const t = i / overlap;
          data[i] = data[i] * Math.sqrt(t) + runOn[i] * Math.sqrt(1 - t);
        }
        const magnitude = Math.abs(data[i]);
        if (magnitude > peak) peak = magnitude;
      }
      this.peak = peak;
      this.advance(end, length);
    } else {
      const end = Math.min(length, from + samples);
      const scale = this.peak > 0 ? 1 / this.peak : 1;
      for (let i = from; i < end; i++) data[i] *= scale;
      this.advance(end, length);
      if (this.pass > 2) {
        const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        buffer.copyToChannel(data, 0);
        this.result = buffer;
        return true;
      }
    }
    return false;
  }

  private advance(end: number, total: number): void {
    if (end < total) {
      this.at = end;
    } else {
      this.at = 0;
      this.pass++;
    }
  }

  /** The finished buffer: whatever is left to do is done now. */
  get buffer(): AudioBuffer {
    while (!this.result) this.step(1 << 30);
    return this.result;
  }
}

export function createRumbleBuffer(ctx: BaseAudioContext, seconds = 4): AudioBuffer {
  return new RumbleBuilder(ctx, seconds).buffer;
}

/**
 * Wave-shaper curve that passes nothing until its input is past `floor` (0 … 1 of full scale)
 * and then rises to full scale. Fed with slowly read noise it gives bursts at random moments
 * with silence between them: the crackle of an exhaust, grit ticking on a hull. `power` shapes
 * the rise: above 1 most bursts are small and a few are big, below 1 they are nearly alike.
 */
export function createBurstCurve(floor: number, power = 2): Float32Array<ArrayBuffer> {
  const size = 1025;
  const curve = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1;
    const over = Math.max(0, Math.abs(x) - floor) / (1 - floor);
    curve[i] = Math.sign(x) * over ** power;
  }
  return curve;
}

/**
 * Impulse response for the convolution reverb: decaying noise whose tail loses its highs
 * as it fades, the way a real space absorbs treble first.
 */
export function createImpulse(ctx: BaseAudioContext, seconds: number, stereo: boolean): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const buffer = ctx.createBuffer(stereo ? 2 : 1, length, rate);
  const onset = 0.006 * rate;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      low += (0.5 - 0.42 * t) * (Math.random() * 2 - 1 - low);
      const envelope = (1 - t) ** 2 * Math.exp(-3.4 * t);
      data[i] = low * envelope * Math.min(1, i / onset);
    }
  }
  return buffer;
}

/**
 * How far past full scale the soft clipper's curve is drawn. A wave shaper reads its input
 * only within ±1 and holds the end of its curve beyond that, which is a hard clip; so the
 * signal is fed in at 1 / SOFT_CLIP_RANGE and the curve is drawn for the stretched range.
 */
export const SOFT_CLIP_RANGE = 2;

/**
 * Transfer curve for the final safety stage: transparent below the knee, then bending
 * towards ±1, which it all but reaches at the end of its range. The output can never reach
 * full scale whatever the buses add up to, and it flattens without a corner.
 */
export function createSoftClipCurve(): Float32Array<ArrayBuffer> {
  const knee = 0.7;
  const size = 2049;
  const curve = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const x = ((i / (size - 1)) * 2 - 1) * SOFT_CLIP_RANGE;
    const magnitude = Math.abs(x);
    curve[i] =
      magnitude <= knee ? x : Math.sign(x) * (knee + (1 - knee) * Math.tanh((magnitude - knee) / (1 - knee)));
  }
  return curve;
}
