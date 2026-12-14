import type { AudioGraph } from './graph';
import { approach, clamp, rand } from './shared';

/** What a body sounds like: water that laps and drips, or lava that seethes low and slow. */
export type WaterKind = 'water' | 'lava';

/** Level of the lapping at the shore, and of the churn at full paddle. */
const LAP_LEVEL = 0.21;
const CHURN_LEVEL = 0.3;
/** The lapping's band and the low-pass over it, hertz. */
const LAP_PITCH = 470;
const LAP_CUT = 1500;
/**
 * Lava is the same wash an octave and a half down, heavier and unhurried: its level, its
 * band, its low-pass, and how much slower its swells and its bubbles come.
 */
const SEETHE_LEVEL = 0.5;
const SEETHE_PITCH = 185;
const SEETHE_CUT = 520;
const SEETHE_PACE = 0.4;
/** Level of the surf at a shore with `surf` 1, and what is left of it between two breakers. */
const SURF_LEVEL = 0.2;
const SURF_FLOOR = 0.18;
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
  LapFreq: 5,
  LapCut: 6,
  /** The first of the swells' rates; the others follow it. */
  Swell: 7,
  SurfLevel: 10,
  /** The first of the swells' depths of brightness; the others follow it. */
  Bright: 11,
  Count: 14,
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
  noise: AudioBufferSourceNode;
  /** Where the lapping and everything with it is placed, left to right. */
  place: StereoPannerNode;
  /** Breakers: built the first time a shore with surf is near. */
  surf: { swell: AudioParam; cut: AudioParam } | null;
}

/**
 * Water, in two layers that share one noise source: waves lapping at a shore (filtered noise
 * that swells and brightens on a few slow, unrelated cycles) and the churn of a paddling rover
 * (a brighter band chopped at the rate of the wheels). Sparse droplet blips sit on top; they
 * are what makes filtered noise read as water rather than wind.
 *
 * A sea adds surf near its shore: a third band that gathers, breaks and runs out every few
 * seconds. Lava is the lapping tuned low and slowed down, with fat bubbles in place of drops.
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
  private surf = 0;
  private nextBreaker = 0;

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
   * @param kind What that nearest body is.
   * @param surf 0 … 1: how much surf reaches the rover (the body's `surf`, faded by the distance to its shore).
   */
  update(
    dt: number,
    near: number,
    pan: number,
    immersion: number,
    speed: number,
    effort: number,
    kind: WaterKind = 'water',
    surf = 0,
  ): void {
    const lava = kind === 'lava';
    const wet = clamp(immersion, 0, 1);
    this.near += (clamp(near, 0, 1) - this.near) * approach(dt, 0.6);
    this.float += (wet - this.float) * approach(dt, wet > this.float ? 0.18 : 0.4);
    // Paddling hard against a bank still churns water, so effort counts even at a standstill.
    const drive = wet > 0 ? clamp(Math.max(speed / PADDLE_SPEED, 0.3 * effort), 0, 1.3) : 0;
    this.paddle += (drive - this.paddle) * approach(dt, 0.2);

    this.surf += ((lava ? 0 : clamp(surf, 0, 1)) - this.surf) * approach(dt, 0.6);

    const wanted = this.near > 0.004 || this.float > 0.004 || this.surf > 0.004;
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
    this.send(loop, P.LapLevel, wanted ? (lava ? SEETHE_LEVEL : LAP_LEVEL) * this.near * (1 - 0.4 * this.float) : 0, now);
    this.send(loop, P.LapPan, clamp(pan, -1, 1) * spread * (1 - this.float), now);
    this.send(loop, P.LapFreq, lava ? SEETHE_PITCH : LAP_PITCH, now);
    this.send(loop, P.LapCut, lava ? SEETHE_CUT : LAP_CUT, now);
    for (let i = 0; i < SWELLS.length; i++) {
      this.send(loop, P.Swell + i, SWELLS[i][0] * (lava ? SEETHE_PACE : 1), now);
      // The swells brighten the band in proportion to it: the water's depth would sweep lava's band shut.
      if (SWELLS[i][2] > 0) this.send(loop, P.Bright + i, SWELLS[i][2] * (lava ? SEETHE_PITCH / LAP_PITCH : 1), now);
    }
    this.send(loop, P.ChurnLevel, wanted ? CHURN_LEVEL * churn ** 1.15 : 0, now);
    this.send(loop, P.ChurnFreq, 520 + 520 * this.paddle, now);
    this.send(loop, P.PaddleRate, 2.2 + 3.6 * this.paddle, now);

    if (this.surf > 0.004 || loop.surf) {
      const surfing = loop.surf ?? (loop.surf = this.startSurf(loop));
      // Afloat the breakers are behind the rover, on the beach it left.
      this.send(loop, P.SurfLevel, wanted ? SURF_LEVEL * this.surf * (1 - 0.5 * this.float) : 0, now);
      if (this.surf > 0.02 && now >= this.nextBreaker) this.breaker(surfing, now);
    }

    if (now < this.nextDrop) return;
    const liveliness = Math.max(this.near * 0.45, churn);
    if (liveliness > 0.05 && this.dropsActive < MAX_DROPS) {
      if (lava) this.bubble(loop, now + 0.01, liveliness);
      else this.drop(loop, now + 0.01, liveliness);
    }
    this.nextDrop = now + (rand(0.5, 2.2) / (0.4 + 1.6 * liveliness)) * (lava ? 1 / SEETHE_PACE : 1);
  }

  dispose(): void {
    this.stop();
  }

  private start(): Loop {
    const { ctx, graph } = this;
    const noise = ctx.createBufferSource();
    const place = ctx.createStereoPanner();
    const loop: Loop = { sources: [], nodes: [], params: [], drops: ctx.createGain(), noise, place, surf: null };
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

    noise.buffer = graph.noise;
    noise.loop = true;
    noise.start(0, Math.random());
    loop.sources.push(noise);

    // Lapping: a low, dark band whose level and brightness ride the swells.
    const lapBand = filter('bandpass', LAP_PITCH, 0.5);
    const lapCut = filter('lowpass', LAP_CUT, 0.5);
    // A little over the sum of the swell depths, so the wash thins out between waves but never cuts off.
    const wash = gain(0.56);
    const lapLevel = gain(0);
    const lapPan = keep(place);
    noise.connect(lapBand);
    lapBand.connect(lapCut);
    lapCut.connect(wash);
    wash.connect(lapLevel);
    lapLevel.connect(lapPan);
    lapPan.connect(graph.waterBus);
    for (let i = 0; i < SWELLS.length; i++) {
      const [rate, level, brightness] = SWELLS[i];
      const swell = oscillator(rate);
      loop.params[P.Swell + i] = swell.frequency;
      const toLevel = gain(level);
      swell.connect(toLevel);
      toLevel.connect(wash.gain);
      if (brightness > 0) {
        const toBrightness = gain(brightness);
        swell.connect(toBrightness);
        toBrightness.connect(lapBand.frequency);
        loop.params[P.Bright + i] = toBrightness.gain;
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
    loop.params[P.LapFreq] = lapBand.frequency;
    loop.params[P.LapCut] = lapCut.frequency;
    this.sent.fill(Number.NaN);
    // Built as water: only lava ever moves these.
    this.sent[P.LapFreq] = LAP_PITCH;
    this.sent[P.LapCut] = LAP_CUT;
    for (let i = 0; i < SWELLS.length; i++) {
      this.sent[P.Swell + i] = SWELLS[i][0];
      this.sent[P.Bright + i] = SWELLS[i][2];
    }
    this.idle = 0;
    return loop;
  }

  /**
   * Surf: a wide band of the same noise under a low-pass, held low between breakers. Each
   * breaker is written onto its level and its brightness as it comes (see `breaker`).
   */
  private startSurf(loop: Loop): { swell: AudioParam; cut: AudioParam } {
    const ctx = this.ctx;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 820;
    band.Q.value = 0.35;
    const cut = ctx.createBiquadFilter();
    cut.type = 'lowpass';
    cut.frequency.value = 900;
    cut.Q.value = 0.5;
    cut.frequency.automationRate = 'k-rate';
    const swell = ctx.createGain();
    swell.gain.value = SURF_FLOOR;
    const level = ctx.createGain();
    level.gain.value = 0;
    loop.noise.connect(band);
    band.connect(cut);
    cut.connect(swell);
    swell.connect(level);
    level.connect(loop.place);
    loop.nodes.push(band, cut, swell, level);
    loop.params[P.SurfLevel] = level.gain;
    this.sent[P.SurfLevel] = Number.NaN;
    this.nextBreaker = 0;
    return { swell: swell.gain, cut: cut.frequency };
  }

  /** One breaker: the wave gathers, brightens as it breaks, and runs out up the beach. */
  private breaker(surf: { swell: AudioParam; cut: AudioParam }, now: number): void {
    const rise = rand(1.1, 1.8);
    const size = rand(0.65, 1);
    surf.swell.setTargetAtTime(size, now, rise / 3);
    surf.swell.setTargetAtTime(SURF_FLOOR, now + rise, 1.3);
    surf.cut.setTargetAtTime(2400 + 900 * size, now + rise * 0.55, 0.3);
    surf.cut.setTargetAtTime(900, now + rise + 0.2, 1.1);
    this.nextBreaker = now + rise + rand(3.2, 6.5);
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

  /** A bubble of lava: a low note that swells, climbs a little and bursts. */
  private bubble(loop: Loop, at: number, liveliness: number): void {
    const ctx = this.ctx;
    const from = rand(62, 135);
    const length = rand(0.22, 0.42);
    const peak = rand(0.07, 0.13) * (0.5 + liveliness);

    // A triangle: its third harmonic is what a speaker with no bass plays of it.
    const source = ctx.createOscillator();
    source.type = 'triangle';
    source.frequency.setValueAtTime(from, at);
    source.frequency.exponentialRampToValueAtTime(from * rand(1.3, 1.7), at + length * 0.8);
    const envelope = ctx.createGain();
    envelope.gain.value = 0;
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(peak, at + length * 0.6);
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
