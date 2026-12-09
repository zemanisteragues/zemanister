import { createImpulse, createNoiseBuffer, createRumbleBuffer, createSoftClipCurve, SOFT_CLIP_RANGE } from './shared';

/** RMS per bus plus the absolute peak at the output, over the last ~40 ms. */
export interface AudioLevels {
  master: number;
  engine: number;
  ambience: number;
  sfx: number;
  music: number;
  water: number;
  loops: number;
  peak: number;
}

export type MeterKey = Exclude<keyof AudioLevels, 'peak'>;

/** Bus trims: the one place where the balance between the layers is set. */
const MIX = {
  engine: 0.85,
  ambience: 1,
  sfx: 1,
  music: 1,
  water: 1,
  loops: 0.9,
  ui: 0.85,
  reverb: 0.5,
  delay: 0.45,
  /** After the limiter, whose built-in make-up gain lifts everything by a few dB. */
  output: 0.75,
} as const;

const METER_SIZE = 2048;

function gainNode(ctx: BaseAudioContext, value: number): GainNode {
  const node = ctx.createGain();
  node.gain.value = value;
  return node;
}

/**
 * The fixed part of the signal path:
 *
 *   engine ──┐
 *   ambience ┤
 *   sfx ─────┤                                   ┌ meters (analysers, silent)
 *   music ───┼→ world (ducked while paused) ┐    │
 *   water ───┤                              ├→ limiter → soft clip → trim → master → out
 *   loops ───┤                         ui ──┘                               (mute / tab fade)
 *   reverb ──┤
 *   delay ───┘
 *
 * Interface sounds bypass the pause duck so menus still click while the world is silent.
 */
export class AudioGraph {
  readonly noise: AudioBuffer;
  readonly engineBus: GainNode;
  readonly ambienceBus: GainNode;
  readonly sfxBus: GainNode;
  /** Notes played by the visitor (`tone`). */
  readonly musicBus: GainNode;
  /** Lapping near a shore and the churn of a paddling rover. */
  readonly waterBus: GainNode;
  /** Sustained sounds steered per frame (the rocket, the crane). Dry: nothing here feeds the reverb. */
  readonly loopBus: GainNode;
  readonly uiBus: GainNode;
  /** Feed these to add space to a voice; both return into the world mix. */
  readonly reverbSend: GainNode;
  readonly delaySend: GainNode;

  private readonly world: GainNode;
  private readonly master: GainNode;
  private readonly limiter: DynamicsCompressorNode;
  private rumbleBuffer: AudioBuffer | null = null;
  private readonly nodes: AudioNode[] = [];
  private readonly meters: { key: MeterKey; node: AnalyserNode; source: AudioNode }[] = [];
  private readonly scratch = new Float32Array(METER_SIZE);

  constructor(
    readonly ctx: BaseAudioContext,
    detail: number,
  ) {
    this.noise = createNoiseBuffer(ctx);

    this.master = this.keep(gainNode(ctx, 0));
    this.master.connect(ctx.destination);
    const trim = this.keep(gainNode(ctx, MIX.output));
    trim.connect(this.master);

    const clip = this.keep(ctx.createWaveShaper());
    clip.curve = createSoftClipCurve();
    clip.connect(trim);
    // The limiter lets the first milliseconds of a sudden pile of notes through. Scaled into
    // the curve's range, even twice full scale still lands on its bend, not on a flat top.
    const clipFeed = this.keep(gainNode(ctx, 1 / SOFT_CLIP_RANGE));
    clipFeed.connect(clip);

    const limiter = this.keep(ctx.createDynamicsCompressor());
    this.limiter = limiter;
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 16;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    limiter.connect(clipFeed);

    this.world = this.keep(gainNode(ctx, 1));
    this.world.connect(limiter);

    this.engineBus = this.keep(gainNode(ctx, MIX.engine));
    this.ambienceBus = this.keep(gainNode(ctx, MIX.ambience));
    this.sfxBus = this.keep(gainNode(ctx, MIX.sfx));
    this.musicBus = this.keep(gainNode(ctx, MIX.music));
    this.waterBus = this.keep(gainNode(ctx, MIX.water));
    this.loopBus = this.keep(gainNode(ctx, MIX.loops));
    this.uiBus = this.keep(gainNode(ctx, MIX.ui));
    this.engineBus.connect(this.world);
    this.ambienceBus.connect(this.world);
    this.sfxBus.connect(this.world);
    this.musicBus.connect(this.world);
    this.waterBus.connect(this.world);
    this.loopBus.connect(this.world);
    this.uiBus.connect(limiter);

    // Echo: one damped feedback tap.
    this.delaySend = this.keep(gainNode(ctx, 1));
    const delay = this.keep(ctx.createDelay(1));
    delay.delayTime.value = 0.41;
    const damp = this.keep(ctx.createBiquadFilter());
    damp.type = 'lowpass';
    damp.frequency.value = 1500;
    damp.Q.value = 0.4;
    const feedback = this.keep(gainNode(ctx, 0.36));
    const delayReturn = this.keep(gainNode(ctx, MIX.delay));
    this.delaySend.connect(delay);
    delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(delay);
    damp.connect(delayReturn);
    delayReturn.connect(this.world);

    // Reverb: a generated impulse response. Convolution is the one expensive node here, so:
    // only the top tier gets the wide stereo version (two convolutions); the others sum the
    // input to mono and run one, shorter convolution. It is fed only by one-shot voices
    // (never by the echo loop or the pad), so between sounds its input is silent and the
    // browser skips the work altogether.
    const wide = detail >= 0.9;
    this.reverbSend = this.keep(gainNode(ctx, 1));
    const convolver = this.keep(ctx.createConvolver());
    if (!wide) {
      convolver.channelCount = 1;
      convolver.channelCountMode = 'explicit';
    }
    convolver.buffer = createImpulse(ctx, 1.1 + 1.5 * detail * detail, wide);
    const reverbReturn = this.keep(gainNode(ctx, MIX.reverb));
    this.reverbSend.connect(convolver);
    convolver.connect(reverbReturn);
    reverbReturn.connect(this.world);

    // Meters hang off the buses; routing them into a silent sink keeps every browser pulling them.
    const sink = this.keep(gainNode(ctx, 0));
    sink.connect(ctx.destination);
    const sfxSum = this.keep(gainNode(ctx, 1));
    this.sfxBus.connect(sfxSum);
    this.uiBus.connect(sfxSum);
    this.addMeter('master', this.master, sink);
    this.addMeter('engine', this.engineBus, sink);
    this.addMeter('ambience', this.ambienceBus, sink);
    this.addMeter('sfx', sfxSum, sink);
    this.addMeter('music', this.musicBus, sink);
    this.addMeter('water', this.waterBus, sink);
    this.addMeter('loops', this.loopBus, sink);
  }

  /** Brown noise for rumbles. Made on first use: only a rocket needs it. */
  get rumble(): AudioBuffer {
    return this.rumbleBuffer ?? (this.rumbleBuffer = createRumbleBuffer(this.ctx));
  }

  /** How far the limiter is holding the mix down right now, in dB (0 or negative). */
  get reduction(): number {
    return this.limiter.reduction;
  }

  /** Glide the output fade (mute, hidden tab) towards 0 … 1. */
  fadeMaster(target: number, timeConstant: number): void {
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, timeConstant);
  }

  /** Glide the world duck (pause) towards 0 … 1. */
  fadeWorld(target: number, timeConstant: number): void {
    this.world.gain.setTargetAtTime(target, this.ctx.currentTime, timeConstant);
  }

  /** Glide one layer towards 0 … 1 of its place in the mix (the rover put away, a flight in the air). */
  fadeBus(bus: 'engine' | 'water', target: number, timeConstant: number): void {
    const node = bus === 'engine' ? this.engineBus : this.waterBus;
    node.gain.setTargetAtTime(MIX[bus] * target, this.ctx.currentTime, timeConstant);
  }

  readLevels(out: AudioLevels): AudioLevels {
    const data = this.scratch;
    for (const meter of this.meters) {
      meter.node.getFloatTimeDomainData(data);
      let sum = 0;
      let peak = 0;
      for (let i = 0; i < data.length; i++) {
        const sample = data[i];
        sum += sample * sample;
        const magnitude = sample < 0 ? -sample : sample;
        if (magnitude > peak) peak = magnitude;
      }
      out[meter.key] = Math.sqrt(sum / data.length);
      if (meter.key === 'master') out.peak = peak;
    }
    return out;
  }

  dispose(): void {
    for (const node of this.nodes) node.disconnect();
    this.nodes.length = 0;
    this.meters.length = 0;
  }

  /** The node a meter listens to, so a check can record the bus itself. */
  tap(key: MeterKey): AudioNode | null {
    for (const meter of this.meters) if (meter.key === key) return meter.source;
    return null;
  }

  private addMeter(key: MeterKey, source: AudioNode, sink: AudioNode): void {
    const node = this.keep(this.ctx.createAnalyser());
    node.fftSize = METER_SIZE;
    source.connect(node);
    node.connect(sink);
    this.meters.push({ key, node, source });
  }

  private keep<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }
}
