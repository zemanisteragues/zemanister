import type { AudioGraph } from './graph';
import { approach, clamp, rand } from './shared';

/** Level of the lapping at the shore, and of the churn at full paddle. */
const LAP_LEVEL = 0.21;
const CHURN_LEVEL = 0.3;
/** Paddling speed (m/s) at which the churn is at its normal full level. */
const PADDLE_SPEED = 5;
/** Time constant of the glide between two control ticks. */
const GLIDE = 0.12;
/** The loops are torn down after this many silent seconds, so dry land costs nothing. */
const IDLE_SECONDS = 3;
/** Droplet blips sounding at once. */
const MAX_DROPS = 3;

/** Slots of the automated parameters, so each can remember the last value it was sent. */
const P = {
  LapLevel: 0,
  LapPan: 1,
  ChurnLevel: 2,
  ChurnFreq: 3,
  PaddleRate: 4,
  Count: 5,
} as const;

/**
 * Slow swells that shape the lapping, as [rate Hz, depth of level, depth of brightness Hz].
 * Their rates share no common period, so the wash never audibly repeats.
 */
const SWELLS = [
  [0.27, 0.25, 130],
  [0.43, 0.19, 90],
  [1.07, 0.06, 0],
] as const;

interface Loop {
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  params: AudioParam[];
  /** Droplets enter here so they share the lapping's place in the stereo image. */
  drops: GainNode;
}

/**
 * Water, in two layers that share one noise source: waves lapping at a shore (filtered noise
 * that swells and brightens on a few slow, unrelated cycles) and the churn of a paddling rover
 * (a brighter band chopped at the rate of the wheels). Sparse droplet blips sit on top; they
 * are what makes filtered noise read as water rather than wind.
 *
 * Nothing runs away from water: the loops are built on approach and released after a few
 * seconds of silence.
 */
export class WaterSound {
  private readonly ctx: BaseAudioContext;
  private readonly sent = new Float32Array(P.Count).fill(Number.NaN);
  private loop: Loop | null = null;
  private idle = 0;
  private near = 0;
  private float = 0;
  private paddle = 0;
  private nextDrop = 0;
  private dropsActive = 0;

  constructor(
    private readonly graph: AudioGraph,
    private readonly reducedMotion: boolean,
  ) {
    this.ctx = graph.ctx;
  }

  /** The loops exist (for the leak check). */
  get active(): boolean {
    return this.loop !== null;
  }

  /**
   * Control tick.
   * @param near 0 … 1: how close the rover is to the nearest shore (1 at the water's edge and on the water).
   * @param pan -1 … 1: where that water lies, left to right.
   * @param immersion 0 … 1: how far the rover is in the water (1 afloat, part-way while wading).
   * @param speed The rover's horizontal speed, m/s.
   * @param effort 0 … 1: how hard it is being driven.
   */
  update(dt: number, near: number, pan: number, immersion: number, speed: number, effort: number): void {
    const wet = clamp(immersion, 0, 1);
    this.near += (clamp(near, 0, 1) - this.near) * approach(dt, 0.6);
    this.float += (wet - this.float) * approach(dt, wet > this.float ? 0.18 : 0.4);
    // Paddling hard against a bank still churns water, so effort counts even at a standstill.
    const drive = wet > 0 ? clamp(Math.max(speed / PADDLE_SPEED, 0.3 * effort), 0, 1.3) : 0;
    this.paddle += (drive - this.paddle) * approach(dt, 0.2);

    const wanted = this.near > 0.004 || this.float > 0.004;
    if (!wanted) {
      if (!this.loop) return;
      this.idle += dt;
      if (this.idle > IDLE_SECONDS) {
        this.stop();
        return;
      }
    } else {
      this.idle = 0;
    }
    const loop = this.loop ?? (this.loop = this.start());
    const now = this.ctx.currentTime;
    const spread = this.reducedMotion ? 0.4 : 1;
    const churn = this.float * this.paddle;

    // In the water the lapping steps back for the churn and stops pulling to one side.
    this.send(loop, P.LapLevel, wanted ? LAP_LEVEL * this.near * (1 - 0.4 * this.float) : 0, now);
    this.send(loop, P.LapPan, clamp(pan, -1, 1) * spread * (1 - this.float), now);
    this.send(loop, P.ChurnLevel, wanted ? CHURN_LEVEL * churn ** 1.15 : 0, now);
    this.send(loop, P.ChurnFreq, 520 + 520 * this.paddle, now);
    this.send(loop, P.PaddleRate, 2.2 + 3.6 * this.paddle, now);

    if (now < this.nextDrop) return;
    const liveliness = Math.max(this.near * 0.45, churn);
    if (liveliness > 0.05 && this.dropsActive < MAX_DROPS) this.drop(loop, now + 0.01, liveliness);
    this.nextDrop = now + rand(0.5, 2.2) / (0.4 + 1.6 * liveliness);
  }

  dispose(): void {
    this.stop();
  }

  private start(): Loop {
    const { ctx, graph } = this;
    const loop: Loop = { sources: [], nodes: [], params: [], drops: ctx.createGain() };
    const keep = <T extends AudioNode>(node: T): T => {
      loop.nodes.push(node);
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
      loop.sources.push(node);
      return node;
    };

    const noise = ctx.createBufferSource();
    noise.buffer = graph.noise;
    noise.loop = true;
    noise.start(0, Math.random());
    loop.sources.push(noise);

    // Lapping: a low, dark band whose level and brightness ride the swells.
    const lapBand = filter('bandpass', 470, 0.5);
    const lapCut = filter('lowpass', 1500, 0.5);
    // A little over the sum of the swell depths, so the wash thins out between waves but never cuts off.
    const wash = gain(0.56);
    const lapLevel = gain(0);
    const lapPan = keep(ctx.createStereoPanner());
    noise.connect(lapBand);
    lapBand.connect(lapCut);
    lapCut.connect(wash);
    wash.connect(lapLevel);
    lapLevel.connect(lapPan);
    lapPan.connect(graph.waterBus);
    for (const [rate, level, brightness] of SWELLS) {
      const swell = oscillator(rate);
      const toLevel = gain(level);
      swell.connect(toLevel);
      toLevel.connect(wash.gain);
      if (brightness > 0) {
        const toBrightness = gain(brightness);
        swell.connect(toBrightness);
        toBrightness.connect(lapBand.frequency);
      }
    }
    keep(loop.drops);
    loop.drops.connect(lapPan);

    // Churn: a brighter band chopped by the paddling wheels. The low-pass keeps it wet:
    // left open, the top of the band hisses like the radio static.
    const churnBand = filter('bandpass', 520, 0.9);
    const churnCut = filter('lowpass', 2600, 0.5);
    const slosh = gain(0.56);
    const churnLevel = gain(0);
    const paddle = oscillator(2.2);
    const paddleDepth = gain(0.4);
    paddle.frequency.automationRate = 'k-rate';
    paddle.connect(paddleDepth);
    paddleDepth.connect(slosh.gain);
    noise.connect(churnBand);
    churnBand.connect(churnCut);
    churnCut.connect(slosh);
    slosh.connect(churnLevel);
    churnLevel.connect(graph.waterBus);

    loop.params[P.LapLevel] = lapLevel.gain;
    loop.params[P.LapPan] = lapPan.pan;
    loop.params[P.ChurnLevel] = churnLevel.gain;
    loop.params[P.ChurnFreq] = churnBand.frequency;
    loop.params[P.PaddleRate] = paddle.frequency;
    this.sent.fill(Number.NaN);
    this.idle = 0;
    return loop;
  }

  private stop(): void {
    const loop = this.loop;
    if (!loop) return;
    this.loop = null;
    for (const source of loop.sources) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
      source.disconnect();
    }
    for (const node of loop.nodes) node.disconnect();
  }

  /** A droplet: a short sine that chirps upward, the sound of a bubble closing. */
  private drop(loop: Loop, at: number, liveliness: number): void {
    const ctx = this.ctx;
    const from = rand(380, 900);
    const length = rand(0.06, 0.11);
    const peak = rand(0.018, 0.04) * (0.5 + liveliness);

    const source = ctx.createOscillator();
    source.frequency.setValueAtTime(from, at);
    source.frequency.exponentialRampToValueAtTime(from * rand(1.5, 2.1), at + length * 0.7);
    const envelope = ctx.createGain();
    envelope.gain.value = 0;
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(peak, at + 0.005);
    envelope.gain.exponentialRampToValueAtTime(peak * 0.001, at + length);
    source.connect(envelope);
    envelope.connect(loop.drops);
    source.start(at);
    source.stop(at + length + 0.02);

    this.dropsActive++;
    source.onended = () => {
      source.disconnect();
      envelope.disconnect();
      this.dropsActive--;
    };
  }

  /** Schedule a glide only when the value moved: still water adds no automation events. */
  private send(loop: Loop, index: number, value: number, now: number): void {
    const last = this.sent[index];
    if (Math.abs(value - last) <= Math.abs(last) * 0.003 + 1e-5) return;
    this.sent[index] = value;
    loop.params[index].setTargetAtTime(value, now, GLIDE);
  }
}
