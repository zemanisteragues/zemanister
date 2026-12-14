import {
  createImpulse,
  createNoiseBuffer,
  createRumbleBuffer,
  createSoftClipCurve,
  RumbleBuilder,
  SOFT_CLIP_RANGE,
} from './shared';

/** RMS per bus plus the absolute peak at the output, over the last ~40 ms. */
export interface AudioLevels {
  master: number;
  engine: number;
  ambience: number;
  sfx: number;
  /** Notes played by the visitor (`tone`). */
  music: number;
  /** The generated score under the bed (score.ts): its dry bus, after the visitor's Music level. */
  score: number;
  water: number;
  loops: number;
  peak: number;
}

export type MeterKey = Exclude<keyof AudioLevels, 'peak'>;

/**
 * Bus trims: the one place where the balance between the layers is set. These are the values
 * the mix starts with; the graph keeps ONE copy it can change (`setTrim`: the mixing desk,
 * lab.ts), and every fade and every change of space is worked out from that copy.
 */
export const MIX = {
  engine: 0.85,
  ambience: 1,
  sfx: 1,
  music: 1,
  /**
   * The generated score (score.ts). Its levels are relations held in score/voices.ts (LEVEL);
   * this is the desk's trim on all of it: the held notes, the bass, the figure, the melody and
   * their two sends alike. 1.25 (+1.9 dB), because those relations are to the PAD, and the pad
   * is not all that sounds. Metered in the running game with this at 1 (scripts/music.mjs):
   * parked on the Moon the score's bus stood 3.5 dB under the bed's (the bells are on that bus)
   * with the motor idling beside them, and Music Mid added between 1 and 1.5 dB to the output
   * where 2.1 was meant; on the black hole's Safe Line the organ stood 6.2 dB under the bed's
   * bus where 4 was meant. At 1.25 the same meterings give 1.6 dB under the bed's bus parked,
   * about 2 dB added to the output, and 4.3 dB under on the Safe Line. Reckoned from those
   * meterings; heard by nobody.
   */
  score: 1.25,
  water: 1,
  loops: 0.9,
  ui: 0.85,
  reverb: 0.5,
  delay: 0.45,
  /** After the limiter, whose built-in make-up gain lifts everything by a few dB. */
  output: 0.75,
} as const;

/** A line of the mix (`AudioGraph.setTrim`). */
export type TrimKey = keyof typeof MIX;
/** The buses whose place in the mix is faded from outside (`AudioGraph.fadeBus`). */
export type FadedBus = 'engine' | 'water' | 'ambience';

const METER_SIZE = 2048;
/** Time constant of the glide to a trim moved by hand, and of the score's level. */
const TRIM_GLIDE = 0.05;
/**
 * The score's dead-man: every re-arm of its level also schedules a fade to nothing this many
 * seconds on (time constant SCORE_LET_GO). Unfed for that long (a thrown error, a frozen loop,
 * a pause that outlasts the duck) the whole bus fades by itself.
 */
const SCORE_FUSE = 2;
const SCORE_LET_GO = 0.25;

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
 *   score ───┤                              ├→ limiter → soft clip → trim → master → out
 *   water ───┤                         ui ──┘                               (mute / tab fade)
 *   loops ───┤
 *   reverb ──┤
 *   delay ───┘
 *
 * Interface sounds bypass the pause duck so menus still click while the world is silent.
 *
 * The score (score.ts) comes in through three gains of its own, all set by `setScoreLevel`:
 *
 *   its voices ─→ scoreIn (the visitor's Music level; the dead-man's fuse) ─→ score (the trim) ─→ world
 *   their sends → scoreEcho ─→ delay send     (the visitor's level times the trim: Music Low
 *               → scoreVerb ─→ reverb send     halves a melody's echo with the melody)
 *
 * DEBUG: `window.__zemanister.systems.audio.debug`: `levels()` reads the meters, `trims()` is
 * the mix as it stands, `gains()` what each bus and return was last sent.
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
  /** The generated score, after the visitor's level: what its meter reads. Nothing connects here but `scoreIn`. */
  readonly scoreBus: GainNode;
  /** Where the score's voices play into: the visitor's Music level, with the dead-man's fuse on it. */
  readonly scoreIn: GainNode;
  /** Where the score's voices send to for the echo and for the reverb, never to `delaySend` and `reverbSend` themselves. */
  readonly scoreEcho: GainNode;
  readonly scoreVerb: GainNode;

  private readonly world: GainNode;
  private readonly master: GainNode;
  private readonly output: GainNode;
  private readonly limiter: DynamicsCompressorNode;
  private readonly reverbReturn: GainNode;
  private readonly delayReturn: GainNode;
  /** The mix as it stands: the one copy every fade, every space and the desk read. */
  private readonly mix: Record<TrimKey, number> = { ...MIX };
  /** How far each faded bus is in, 0 … 1 of its place in the mix (more than 1 from the rover's own eye). */
  private readonly fades: Record<FadedBus, number> = { engine: 1, water: 1, ambience: 1 };
  /** What `gains()` fills. */
  private readonly sentGains: Record<TrimKey, number> = { ...MIX };
  /** The score's level as last set, and what its two sends were last sent. */
  private scoreLevel = 0;
  private scoreSend = 0;
  /** The space in force, as multiples of the mix's own returns. */
  private reverbScale = 1;
  private echoScale = 1;
  private rumbleBuffer: AudioBuffer | null = null;
  private rumbleWarming: Promise<void> | null = null;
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
    this.output = trim;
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
    // The score: silent until `setScoreLevel` says how loud the visitor wants it.
    this.scoreBus = this.keep(gainNode(ctx, MIX.score));
    this.scoreBus.connect(this.world);
    this.scoreIn = this.keep(gainNode(ctx, 0));
    this.scoreIn.connect(this.scoreBus);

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
    this.delayReturn = delayReturn;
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
    this.reverbReturn = reverbReturn;
    this.reverbSend.connect(convolver);
    convolver.connect(reverbReturn);
    reverbReturn.connect(this.world);

    // The score's two sends: at nothing until its level is set, so they add nothing to either
    // return while the music is off. Only its second melody ever feeds the reverb.
    this.scoreEcho = this.keep(gainNode(ctx, 0));
    this.scoreEcho.connect(this.delaySend);
    this.scoreVerb = this.keep(gainNode(ctx, 0));
    this.scoreVerb.connect(this.reverbSend);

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
    this.addMeter('score', this.scoreBus, sink);
    this.addMeter('water', this.waterBus, sink);
    this.addMeter('loops', this.loopBus, sink);
  }

  /** Brown noise for rumbles. Made on first use: only a rocket and a world that rumbles need it. */
  get rumble(): AudioBuffer {
    return this.rumbleBuffer ?? (this.rumbleBuffer = createRumbleBuffer(this.ctx));
  }

  /**
   * Make the brown noise ahead of its first use, a slice at a time: `breath` resolves when
   * the frame has time for the next slice. A world that rumbles asks for this while it loads,
   * so the buffer is not made in one go in the frame the rover arrives. Whoever needs the
   * buffer before this is done gets it made at once, as before.
   */
  warmRumble(breath: () => Promise<void>): Promise<void> {
    if (this.rumbleBuffer) return Promise.resolve();
    if (this.rumbleWarming) return this.rumbleWarming;
    const builder = new RumbleBuilder(this.ctx);
    const work = async (): Promise<void> => {
      while (!this.rumbleBuffer && !builder.step()) await breath();
      if (!this.rumbleBuffer && this.nodes.length > 0) this.rumbleBuffer = builder.buffer;
    };
    this.rumbleWarming = work().catch(() => {
      /* the getter makes it when it is needed */
    });
    return this.rumbleWarming;
  }

  /**
   * The space the world is heard in: scale the reverb and echo returns (1 and 1 is the mix
   * as it was set), gliding there in about `seconds`.
   */
  setSpace(reverb: number, echo: number, seconds: number): void {
    const now = this.ctx.currentTime;
    const glide = Math.max(seconds, 0.1) / 3;
    if (reverb !== this.reverbScale) {
      this.reverbScale = reverb;
      this.reverbReturn.gain.setTargetAtTime(this.mix.reverb * reverb, now, glide);
    }
    if (echo !== this.echoScale) {
      this.echoScale = echo;
      this.delayReturn.gain.setTargetAtTime(this.mix.delay * echo, now, glide);
    }
  }

  /**
   * The score's level as the visitor has set it (0 off … 1 as mixed … 1.6), at audio-clock
   * time `now`: its own gain, and its two sends at that level times the trim. EVERY CALL
   * RE-ARMS THE DEAD-MAN: the level is followed by a fade to nothing SCORE_FUSE seconds on,
   * which the next call takes away again. The score calls this a few times a second for as
   * long as it is fed; left alone, the bus fades by itself. (At level 0 there is nothing to
   * fuse.) It returns the calls it made to AudioParams, for the score's count: three, and two
   * more when the sends moved.
   */
  setScoreLevel(level: number, now: number): number {
    const gain = this.scoreIn.gain;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(level, now, TRIM_GLIDE);
    if (level > 0) gain.setTargetAtTime(0, now + SCORE_FUSE, SCORE_LET_GO);
    this.scoreLevel = level;
    return (level > 0 ? 3 : 2) + this.sendScore(now);
  }

  /** The level the score was last set to. */
  get scoreDry(): number {
    return this.scoreLevel;
  }

  /** What the score's two sends were last sent: its level times its trim. */
  get scoreWet(): number {
    return this.scoreSend;
  }

  /**
   * Move one line of the mix (the mixing desk). The bus's fade, the world's space or the
   * score's level in force is applied again on top of it, so the number on the desk is the
   * number that is heard, and stays so through the next stow, flight or change of world.
   */
  setTrim(key: TrimKey, value: number): void {
    const now = this.ctx.currentTime;
    this.mix[key] = Math.min(Math.max(Number.isFinite(value) ? value : MIX[key], 0), 2);
    const trim = this.mix[key];
    switch (key) {
      case 'engine':
      case 'water':
      case 'ambience':
        this.busOf(key).gain.setTargetAtTime(trim * this.fades[key], now, TRIM_GLIDE);
        break;
      case 'sfx':
        this.sfxBus.gain.setTargetAtTime(trim, now, TRIM_GLIDE);
        break;
      case 'music':
        this.musicBus.gain.setTargetAtTime(trim, now, TRIM_GLIDE);
        break;
      case 'loops':
        this.loopBus.gain.setTargetAtTime(trim, now, TRIM_GLIDE);
        break;
      case 'ui':
        this.uiBus.gain.setTargetAtTime(trim, now, TRIM_GLIDE);
        break;
      case 'score':
        this.scoreBus.gain.setTargetAtTime(trim, now, TRIM_GLIDE);
        this.sendScore(now);
        break;
      case 'reverb':
        this.reverbReturn.gain.setTargetAtTime(trim * this.reverbScale, now, TRIM_GLIDE);
        break;
      case 'delay':
        this.delayReturn.gain.setTargetAtTime(trim * this.echoScale, now, TRIM_GLIDE);
        break;
      case 'output':
        this.output.gain.setTargetAtTime(trim, now, TRIM_GLIDE);
        break;
    }
  }

  /** The mix as it stands: the one copy. Read it, do not write it (`setTrim` does). */
  trims(): Readonly<Record<TrimKey, number>> {
    return this.mix;
  }

  /**
   * What each bus and return was last sent: its trim times its fade (the engine's includes the
   * room it makes for the score), a return's trim times the world's space. The same object
   * every call.
   */
  gains(): Readonly<Record<TrimKey, number>> {
    const out = this.sentGains;
    const mix = this.mix;
    out.engine = mix.engine * this.fades.engine;
    out.water = mix.water * this.fades.water;
    out.ambience = mix.ambience * this.fades.ambience;
    out.sfx = mix.sfx;
    out.music = mix.music;
    out.score = mix.score;
    out.loops = mix.loops;
    out.ui = mix.ui;
    out.reverb = mix.reverb * this.reverbScale;
    out.delay = mix.delay * this.echoScale;
    out.output = mix.output;
    return out;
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

  /**
   * Glide one layer towards 0 … 1 of its place in the mix (the rover put away, a flight in the
   * air, the room the motor makes for the score's bass), or a little over 1 (from the rover's
   * own eye the motor is nearer: core/camera/seat.ts).
   */
  fadeBus(bus: FadedBus, target: number, timeConstant: number): void {
    this.fades[bus] = target;
    this.busOf(bus).gain.setTargetAtTime(this.mix[bus] * target, this.ctx.currentTime, timeConstant);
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

  private busOf(bus: FadedBus): GainNode {
    return bus === 'engine' ? this.engineBus : bus === 'water' ? this.waterBus : this.ambienceBus;
  }

  /** Bring the score's two sends in line with its level and its trim; the calls it made. */
  private sendScore(now: number): number {
    const send = this.scoreLevel * this.mix.score;
    if (send === this.scoreSend) return 0;
    this.scoreSend = send;
    this.scoreEcho.gain.setTargetAtTime(send, now, TRIM_GLIDE);
    this.scoreVerb.gain.setTargetAtTime(send, now, TRIM_GLIDE);
    return 2;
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
