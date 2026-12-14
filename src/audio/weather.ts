import type { WeatherLoop } from '../types';
import type { Bed } from './bed';
import type { AudioGraph } from './graph';
import { approach, clamp, createBurstCurve, degreeToHz, rand } from './shared';

/** Plays one clap of thunder: its size 0 … 1, how far off it is 0 … 1, its side -1 … 1. */
export type ThunderCall = (size: number, far: number, pan: number) => void;

/** Level of the wind at full strength, and the depth of the ticks at full level. */
const WIND_LEVEL = 0.4;
const GRIT_LEVEL = 0.35;
/** The wind the levels were set by: Mars's band. Another band is trimmed to the same power. */
const WIND_PITCH = 640;
const WIND_Q = 2.4;
/** The low-pass over the band, as a multiple of its centre: no hiss rides on top of a low wind. */
const WIND_CUT = 3.75;
/** Level of the band between gusts, a little over the sum of the gust depths: it thins to almost nothing. */
const WIND_WASH = 0.5;
/** Speed (m/s) at which the ticks on the hull are at their normal full rate. */
const GRIT_SPEED = 14;
/** The tick the levels were set by: sand on metal. */
const GRIT_PITCH = 4200;
/**
 * Only the top of the slowly read noise gets through as a tick (see createBurstCurve). With
 * `ragged` 0 the ticks are kept much alike: grains of one size, not the odd pebble.
 */
const GRIT_FLOOR = 0.9;
const GRIT_EVEN = 0.7;
const GRIT_RAGGED = 1.8;
/**
 * The noise that times the ticks is read this many times slower than it was recorded, per
 * tick a second: 16 a second is 0.004. Fewer ticks are each longer, so a sparse crackle is
 * still heard. Driving at GRIT_SPEED adds GRIT_RATE_RANGE of the rate at rest, for a crackle
 * that depends on speed as Mars's does (GRIT_BY_SPEED).
 */
const GRIT_READ = 1 / 4000;
const GRIT_RATE_RANGE = 1.5;
const GRIT_BY_SPEED = 0.75;
/** Level of the ticks' band under the gusts that carry them. */
const GRIT_GUST = 0.55;
/** Time constant of the glide between two control ticks. */
const GLIDE = 0.15;
/** A layer is torn down after this many silent seconds, so a still world costs nothing. */
const IDLE_SECONDS = 3;
/** Below this a layer counts as silent. */
const SILENT = 0.004;
/** Seconds a layer takes to come up with a new world, and to die away behind it. */
const RISE = 2.2;
const FALL = 0.9;
/**
 * Gusts that shape the wind, as [rate Hz, depth of level, depth of pitch Hz]. Their rates
 * share no common period, so it never audibly repeats.
 */
const GUSTS = [
  [0.07, 0.24, 240],
  [0.19, 0.17, 130],
  [0.53, 0.07, 0],
] as const;

/** A steered layer follows its owner this fast: a gust that pushes the rover is heard as it does. */
const STEER = 0.12;
/** However hard a layer is pushed, it stays under this many times its full strength: the bed is not the event. */
const PUSH_MAX = 1.5;
/** A wind turned up by its owner: how far `tone` raises the band and quickens the gusts. */
const WIND_LEAN_PITCH = 0.5;
const WIND_LEAN_PACE = 1;

/**
 * Level of the rumble at full strength. Its body, under the bed's `cutoff`, is what a big
 * speaker shakes with; it is kept low, because down there it costs headroom and is barely
 * heard. The band above the corner is what the ear and a speaker with no bass get of it.
 */
const RUMBLE_LEVEL = 0.3;
const RUMBLE_BODY = 0.5;
const RUMBLE_MID = 1.7;
const RUMBLE_MID_PITCH = 2.4;
/** The rumble's own slow heave, as [rate Hz, depth at gust 1], around RUMBLE_BASE. */
const RUMBLE_BASE = 0.62;
const HEAVES = [
  [0.047, 0.3],
  [0.113, 0.18],
] as const;
/** A storm turned up by its owner opens the rumble this far and brings the thunder this much closer. */
const STORM_OPEN = 0.8;
const STORM_HURRY = 0.65;

/**
 * Level of the drone at full strength, and of the sine an octave under it. The sine is kept
 * small: a speaker that can play it needs little, and the rest cannot play it at all.
 */
const DRONE_LEVEL = 0.11;
const DRONE_SUB = 0.22;
/** The drone's low-pass breathes this share of its corner either side, this slowly. */
const DRONE_SWEEP = 0.28;
const DRONE_SWEEP_HZ = 0.031;
/** A drone pushed by its owner with `tone` sags a whole tone and its beat slows to under half. */
const DRONE_SAG = 0.109;
const DRONE_SLOW = 0.6;

/** Worth scheduling a glide for: the value moved, or nothing was sent yet (`sent` is NaN). */
function moved(value: number, last: number): boolean {
  return !(Math.abs(value - last) <= Math.abs(last) * 0.003 + 1e-5);
}

/** One steered parameter and the last value it was sent, so a still world schedules nothing. */
interface Dial {
  param: AudioParam;
  sent: number;
}

/** `sent` is the value the node was built with; leave it out for a level that starts from nothing. */
function dial(param: AudioParam, sent = Number.NaN): Dial {
  return { param, sent };
}

function turn(target: Dial, value: number, now: number): void {
  if (!moved(value, target.sent)) return;
  target.sent = value;
  target.param.setTargetAtTime(value, now, GLIDE);
}

/** Nodes that are built and released together. */
interface Part {
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
}

/** A part of the air: `input` is where the shared noise enters it. */
interface AirPart extends Part {
  input: AudioNode;
}

interface WindPart extends AirPart {
  level: Dial;
  pitch: Dial;
  q: Dial;
  cut: Dial;
  wash: Dial;
  gusts: OscillatorNode[];
  rates: Dial[];
  toLevel: Dial[];
  toPitch: (Dial | null)[];
}

interface CracklePart extends AirPart {
  depth: Dial;
  rate: Dial;
  pitch: Dial;
  shaper: WaveShaperNode;
  /** The ticks' band rides the wind's gusts here, once there is a wind to ride. */
  gust: GainNode;
  links: GainNode[];
  toGust: Dial[];
}

/** Wind and ticks share a noise source and a place in the stereo image. */
interface Air {
  hiss: AudioBufferSourceNode;
  out: StereoPannerNode;
  pan: Dial;
  wind: WindPart | null;
  crackle: CracklePart | null;
}

interface Rumble extends Part {
  level: Dial;
  cut: Dial;
  mid: Dial;
  heaves: Dial[];
}

interface Drone extends Part {
  level: Dial;
  a: Dial;
  b: Dial;
  sub: Dial | null;
  cut: Dial;
  sweep: Dial | null;
}

/**
 * The weather of a bed: what a world's air does to the ear. Four layers, each built when the
 * world in force has it and released a few seconds after it has gone quiet:
 *
 *   wind     a band of noise that comes and goes in gusts;
 *   crackle  ticks on the hull: grit, ice grains, radiation, spitting lava;
 *   rumble   brown noise heaving slowly: pressure, a storm far below, an accretion disc;
 *   drone    two low voices beating against each other;
 *
 * and thunder, which is not a layer but a clap played now and then through `thunder`.
 *
 * The world's data gives each layer its level and its character. Whoever owns the weather may
 * push a layer further for a while (`steer`): a gust, a storm cell, the pull of the hole. A
 * layer the world does not have cannot be steered.
 */
export class Weather {
  private readonly ctx: BaseAudioContext;
  private bed: Bed;

  private air: Air | null = null;
  private windIdle = 0;
  private crackleIdle = 0;
  private crackleStale = false;
  private windNow = 0;
  /** 0 … 1: how far the air of a world with ticks has come up. They cut off with it at once. */
  private presence = 0;
  private readonly windChar = { pitch: WIND_PITCH, q: WIND_Q, gust: 1, pace: 1, trim: 1 };
  private readonly crackleChar = { level: 0, pitch: GRIT_PITCH, read: 16 * GRIT_READ, range: 0, bySpeed: GRIT_BY_SPEED, power: GRIT_EVEN };
  private readonly curves = new Map<number, Float32Array<ArrayBuffer>>();

  private rumble: Rumble | null = null;
  private rumbleIdle = 0;
  private rumbleNow = 0;
  private readonly rumbleChar = { cutoff: 160, gust: 0.5 };

  private drone: Drone | null = null;
  private droneIdle = 0;
  private droneNow = 0;
  private readonly droneChar = { hz: degreeToHz(0), beat: 0.4, cutoff: 240 };

  private nextThunder = Infinity;

  // What each layer's owner last asked for (`steer`), and where the layer has got to.
  private windAsk = 0;
  private windAskTone = 0;
  private windAskPan = 0;
  private windPush = 0;
  private windLean = 0;
  private stormAsk = 0;
  private stormAskTone = 0;
  private stormPush = 0;
  private stormLean = 0;
  private droneAsk = 0;
  private droneAskTone = 0;
  private dronePush = 0;
  private droneLean = 0;

  constructor(
    private readonly graph: AudioGraph,
    private readonly rich: boolean,
    private readonly reducedMotion: boolean,
    bed: Bed,
    private readonly thunder: ThunderCall,
  ) {
    this.ctx = graph.ctx;
    this.bed = bed;
    this.adopt(bed);
    if (bed.thunder) this.nextThunder = graph.ctx.currentTime + rand(bed.thunder.rest[0], bed.thunder.rest[1]) * 0.5;
  }

  /** The wind's or the ticks' nodes exist (for the leak check). */
  get airActive(): boolean {
    return this.air !== null;
  }

  /** Layers whose nodes exist (for the leak check). */
  get layers(): number {
    return (this.air ? 1 : 0) + (this.rumble ? 1 : 0) + (this.drone ? 1 : 0);
  }

  /** Follow another bed. The levels come up and die away by themselves; `seconds` is the crossing. */
  setBed(bed: Bed, now: number, seconds: number): void {
    const from = this.bed;
    this.bed = bed;
    this.adopt(bed);
    if (!bed.thunder) this.nextThunder = Infinity;
    else if (!from.thunder) this.nextThunder = now + seconds + rand(bed.thunder.rest[0], bed.thunder.rest[1]) * 0.5;
  }

  /**
   * Push one layer beyond what the bed gives it, for as long as this is called every control
   * tick. `level` 0 … 1 adds to the layer; `tone` 0 … 1 changes its character (see
   * `AudioApi.loop`); `pan` -1 … 1 is where a wind comes from.
   */
  steer(layer: WeatherLoop, level: number, tone: number, pan: number): void {
    switch (layer) {
      case 'wind':
        this.windAsk = level;
        this.windAskTone = tone;
        this.windAskPan = pan;
        break;
      case 'storm':
        this.stormAsk = level;
        this.stormAskTone = tone;
        break;
      case 'drone':
        this.droneAsk = level;
        this.droneAskTone = tone;
        break;
    }
  }

  /** Control tick. `groundSpeed` (m/s) is how fast the rover goes through whatever the air carries. */
  update(now: number, dt: number, groundSpeed: number): void {
    this.blow(now, dt, groundSpeed);
    this.heave(now, dt);
    this.hum(now, dt);
    this.strike(now);
  }

  dispose(): void {
    this.stopAir();
    this.stopRumble();
    this.stopDrone();
  }

  /**
   * Take the character of each layer the bed has. A layer it does not have keeps the character
   * it had: it is dying away, and should not change its voice while it does.
   */
  private adopt(bed: Bed): void {
    const { wind, crackle, rumble, drone } = bed;
    if (wind.amount > 0) {
      const char = this.windChar;
      char.pitch = wind.pitch;
      char.q = wind.q;
      char.gust = wind.gust;
      char.pace = wind.pace;
      // A band-pass lets through power in proportion to its width: every wind is as loud as Mars's at the same amount.
      char.trim = Math.sqrt(WIND_PITCH / WIND_Q / (wind.pitch / wind.q));
    }
    const char = this.crackleChar;
    if (crackle.level > 0) {
      char.level = crackle.level * Math.sqrt(GRIT_PITCH / crackle.pitch);
      char.pitch = crackle.pitch;
      char.read = crackle.rate * GRIT_READ;
      char.range = char.read * GRIT_RATE_RANGE * (crackle.bySpeed / GRIT_BY_SPEED);
      char.bySpeed = crackle.bySpeed;
      const power = GRIT_EVEN + GRIT_RAGGED * crackle.ragged;
      // A wave shaper takes its curve once: ticks of another raggedness need the part built again.
      if (power !== char.power && this.air?.crackle) this.crackleStale = true;
      char.power = power;
    } else {
      char.level = 0;
    }
    if (rumble.level > 0) {
      this.rumbleChar.cutoff = rumble.cutoff;
      this.rumbleChar.gust = rumble.gust;
    }
    if (drone.level > 0) {
      this.droneChar.hz = degreeToHz(drone.degree);
      this.droneChar.beat = drone.beat;
      this.droneChar.cutoff = drone.cutoff;
    }
  }

  private curve(power: number): Float32Array<ArrayBuffer> {
    let curve = this.curves.get(power);
    if (!curve) {
      curve = createBurstCurve(GRIT_FLOOR, power);
      this.curves.set(power, curve);
    }
    return curve;
  }

  /* ------------------------------------------------------- wind and ticks */

  private blow(now: number, dt: number, groundSpeed: number): void {
    const bed = this.bed;
    const want = bed.wind.amount;
    this.windNow += (want - this.windNow) * approach(dt, want > this.windNow ? RISE : FALL);
    // Only a world with wind has a wind to turn up.
    const windy = want > 0;
    this.windPush += ((windy ? this.windAsk : 0) - this.windPush) * approach(dt, STEER);
    this.windLean += ((windy ? this.windAskTone : 0) - this.windLean) * approach(dt, STEER);
    const windLive = windy || this.windNow >= SILENT || this.windPush >= SILENT;
    if (!windLive) {
      this.windNow = 0;
      this.windPush = 0;
    }

    const ticking = bed.crackle.level > 0;
    const airy = ticking || windy ? 1 : 0;
    this.presence += (airy - this.presence) * approach(dt, airy > this.presence ? RISE : FALL);
    if (airy <= 0 && this.presence < SILENT) this.presence = 0;

    // The wind and the ticks come and go separately; what they share goes with the last of them.
    this.windIdle = windLive ? 0 : this.windIdle + dt;
    this.crackleIdle = ticking ? 0 : this.crackleIdle + dt;
    let air = this.air;
    if (air) {
      if (air.wind && this.windIdle > IDLE_SECONDS) this.dropWind(air);
      if (air.crackle && (this.crackleIdle > IDLE_SECONDS || this.crackleStale)) this.dropCrackle(air);
      if (!air.wind && !air.crackle && !windLive && !ticking) {
        this.stopAir();
        return;
      }
    } else {
      if (!windLive && !ticking) return;
      air = this.air = this.startAir();
    }
    this.crackleStale = false;
    if (windLive && !air.wind) this.addWind(air);
    if (ticking && !air.crackle) this.addCrackle(air);

    const wind = air.wind;
    const windChar = this.windChar;
    if (wind) {
      const lean = this.windLean;
      const pitch = windChar.pitch * (1 + WIND_LEAN_PITCH * lean);
      turn(wind.level, WIND_LEVEL * Math.min(this.windNow + this.windPush, PUSH_MAX) * windChar.trim, now);
      turn(wind.pitch, pitch, now);
      turn(wind.q, windChar.q, now);
      turn(wind.cut, pitch * WIND_CUT, now);
      turn(wind.wash, WIND_WASH * Math.max(1, windChar.gust), now);
      for (let i = 0; i < wind.gusts.length; i++) {
        turn(wind.rates[i], GUSTS[i][0] * windChar.pace * (1 + WIND_LEAN_PACE * lean), now);
        turn(wind.toLevel[i], GUSTS[i][1] * windChar.gust, now);
        const toPitch = wind.toPitch[i];
        if (toPitch) turn(toPitch, this.gustPitch(i), now);
      }
      turn(air.pan, clamp(this.windAskPan, -1, 1) * (this.reducedMotion ? 0.2 : 0.5) * Math.min(1, this.windPush * 4), now);
    }

    const crackle = air.crackle;
    if (crackle) {
      const char = this.crackleChar;
      // Standing still the air alone throws a little at the hull; driving into it throws the
      // rest, harder and more often.
      const pace = clamp(groundSpeed / GRIT_SPEED, 0, 1.3);
      turn(crackle.depth, GRIT_LEVEL * this.presence * char.level * (1 - char.bySpeed + char.bySpeed * pace), now);
      turn(crackle.rate, char.read + char.range * pace, now);
      turn(crackle.pitch, char.pitch, now);
      // The ticks arrive with the gusts that carry them; ticks in still air come evenly.
      const ride = this.rideDepth();
      for (let i = 0; i < crackle.toGust.length; i++) turn(crackle.toGust[i], GUSTS[i][1] * ride, now);
    }
  }

  /** How far gust `i` bends the wind's pitch: in proportion to the band, and no deeper than Mars's. */
  private gustPitch(i: number): number {
    return GUSTS[i][2] * (this.windChar.pitch / WIND_PITCH) * Math.min(this.windChar.gust, 1);
  }

  /** How deep the wind's gusts reach into the ticks: not at all on a world with ticks and no wind. */
  private rideDepth(): number {
    const bed = this.bed;
    return bed.wind.amount > 0 || bed.crackle.level <= 0 ? this.windChar.gust : 0;
  }

  private startAir(): Air {
    const { ctx, graph } = this;
    const out = ctx.createStereoPanner();
    out.connect(graph.ambienceBus);
    const hiss = ctx.createBufferSource();
    hiss.buffer = graph.noise;
    hiss.loop = true;
    hiss.start(0, Math.random() * graph.noise.duration);
    return { hiss, out, pan: dial(out.pan, 0), wind: null, crackle: null };
  }

  private addWind(air: Air): void {
    const { ctx } = this;
    const char = this.windChar;
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    const gain = (value: number): GainNode => this.gain(nodes, value);

    // Thin air on Mars: a narrow band well above the pad, so it whistles more than it roars.
    // Each world tunes the band; the low-pass follows it.
    const band = this.filter(nodes, 'bandpass', char.pitch, char.q);
    const cut = this.filter(nodes, 'lowpass', char.pitch * WIND_CUT, 0.5);
    const wash = gain(WIND_WASH * Math.max(1, char.gust));
    const level = gain(0);
    air.hiss.connect(band);
    band.connect(cut);
    cut.connect(wash);
    wash.connect(level);
    level.connect(air.out);

    const part: WindPart = {
      sources,
      nodes,
      input: band,
      level: dial(level.gain),
      pitch: dial(band.frequency, char.pitch),
      q: dial(band.Q, char.q),
      cut: dial(cut.frequency, char.pitch * WIND_CUT),
      wash: dial(wash.gain, WIND_WASH * Math.max(1, char.gust)),
      gusts: [],
      rates: [],
      toLevel: [],
      toPitch: [],
    };
    air.wind = part;
    const gusts = this.rich ? GUSTS.length : GUSTS.length - 1;
    for (let i = 0; i < gusts; i++) {
      const gust = ctx.createOscillator();
      gust.frequency.value = GUSTS[i][0] * char.pace;
      gust.start();
      sources.push(gust);
      const toLevel = gain(GUSTS[i][1] * char.gust);
      gust.connect(toLevel);
      toLevel.connect(wash.gain);
      part.gusts.push(gust);
      part.rates.push(dial(gust.frequency, GUSTS[i][0] * char.pace));
      part.toLevel.push(dial(toLevel.gain, GUSTS[i][1] * char.gust));
      if (GUSTS[i][2] > 0) {
        const toPitch = gain(this.gustPitch(i));
        gust.connect(toPitch);
        toPitch.connect(band.frequency);
        part.toPitch.push(dial(toPitch.gain, this.gustPitch(i)));
      } else {
        part.toPitch.push(null);
      }
    }
    if (this.rich) {
      // It comes from somewhere, and that somewhere drifts.
      const veer = ctx.createOscillator();
      veer.frequency.value = 0.043;
      veer.start();
      sources.push(veer);
      const veerDepth = gain(this.reducedMotion ? 0.12 : 0.45);
      veer.connect(veerDepth);
      veerDepth.connect(air.out.pan);
    }
    this.ride(air);
  }

  private addCrackle(air: Air): void {
    const { ctx, graph } = this;
    const char = this.crackleChar;
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    const gain = (value: number): GainNode => this.gain(nodes, value);

    // Only the peaks of slowly read noise get through, each one a tick on the hull.
    const band = this.filter(nodes, 'bandpass', char.pitch, 0.9);
    const ticks = gain(0);
    const gust = gain(GRIT_GUST);
    const slow = ctx.createBufferSource();
    slow.buffer = graph.noise;
    slow.loop = true;
    slow.playbackRate.value = char.read;
    slow.start(0, Math.random() * graph.noise.duration);
    sources.push(slow);
    const shaper = ctx.createWaveShaper();
    nodes.push(shaper);
    shaper.curve = this.curve(char.power);
    const depth = gain(0);
    slow.connect(shaper);
    shaper.connect(depth);
    depth.connect(ticks.gain);
    air.hiss.connect(band);
    band.connect(ticks);
    ticks.connect(gust);
    gust.connect(air.out);

    air.crackle = {
      sources,
      nodes,
      input: band,
      depth: dial(depth.gain),
      rate: dial(slow.playbackRate),
      pitch: dial(band.frequency, char.pitch),
      shaper,
      gust,
      links: [],
      toGust: [],
    };
    this.ride(air);
  }

  /** Let the ticks ride the gusts, once both are there. */
  private ride(air: Air): void {
    const { wind, crackle } = air;
    if (!wind || !crackle || crackle.links.length > 0) return;
    const depth = this.rideDepth();
    for (let i = 0; i < wind.gusts.length; i++) {
      const toGust = this.ctx.createGain();
      toGust.gain.value = GUSTS[i][1] * depth;
      wind.gusts[i].connect(toGust);
      toGust.connect(crackle.gust.gain);
      crackle.links.push(toGust);
      crackle.toGust.push(dial(toGust.gain, GUSTS[i][1] * depth));
    }
  }

  private unride(air: Air): void {
    const { wind, crackle } = air;
    if (!crackle) return;
    for (let i = 0; i < crackle.links.length; i++) {
      const link = crackle.links[i];
      // Both ends: a gust that goes on blowing must not keep the link alive.
      if (wind) wind.gusts[i].disconnect(link);
      link.disconnect();
    }
    crackle.links.length = 0;
    crackle.toGust.length = 0;
  }

  private dropWind(air: Air): void {
    const wind = air.wind;
    if (!wind) return;
    this.unride(air);
    air.wind = null;
    air.hiss.disconnect(wind.input);
    this.release(wind.sources, wind.nodes);
  }

  private dropCrackle(air: Air): void {
    const crackle = air.crackle;
    if (!crackle) return;
    this.unride(air);
    air.crackle = null;
    air.hiss.disconnect(crackle.input);
    this.release(crackle.sources, crackle.nodes);
  }

  private stopAir(): void {
    const air = this.air;
    if (!air) return;
    this.air = null;
    this.dropWind(air);
    this.dropCrackle(air);
    try {
      air.hiss.stop();
    } catch {
      /* already stopped */
    }
    air.hiss.disconnect();
    air.out.disconnect();
  }

  /* --------------------------------------------------------------- rumble */

  private heave(now: number, dt: number): void {
    const want = this.bed.rumble.level;
    this.rumbleNow += (want - this.rumbleNow) * approach(dt, want > this.rumbleNow ? RISE : FALL);
    const rumbling = want > 0;
    this.stormPush += ((rumbling || this.bed.thunder ? this.stormAsk : 0) - this.stormPush) * approach(dt, STEER);
    this.stormLean += ((rumbling ? this.stormAskTone : 0) - this.stormLean) * approach(dt, STEER);
    const push = rumbling ? this.stormPush : 0;
    if (!rumbling && this.rumbleNow < SILENT) {
      this.rumbleNow = 0;
      if (!this.rumble) return;
      this.rumbleIdle += dt;
      if (this.rumbleIdle > IDLE_SECONDS) {
        this.stopRumble();
        return;
      }
    } else {
      this.rumbleIdle = 0;
    }
    const rumble = this.rumble ?? (this.rumble = this.startRumble());
    const char = this.rumbleChar;
    const cutoff = char.cutoff * (1 + STORM_OPEN * this.stormLean);
    turn(rumble.level, RUMBLE_LEVEL * Math.min(this.rumbleNow + push, PUSH_MAX), now);
    turn(rumble.cut, cutoff, now);
    turn(rumble.mid, cutoff * RUMBLE_MID_PITCH, now);
    for (let i = 0; i < rumble.heaves.length; i++) turn(rumble.heaves[i], HEAVES[i][1] * char.gust, now);
  }

  /**
   * Brown noise under a low-pass, heaving on two slow cycles that share no period. A wider
   * band above the corner carries it on speakers with no bass, as the rocket's engine is.
   */
  private startRumble(): Rumble {
    const { ctx, graph } = this;
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    const char = this.rumbleChar;

    const brown = ctx.createBufferSource();
    brown.buffer = graph.rumble;
    brown.loop = true;
    brown.start(0, Math.random() * graph.rumble.duration);
    sources.push(brown);
    // The very bottom is headroom lost on any speaker.
    const floor = this.filter(nodes, 'highpass', 45, 0.5);
    const body = this.filter(nodes, 'lowpass', char.cutoff, 0.5);
    const low = this.gain(nodes, RUMBLE_BODY);
    const midBand = this.filter(nodes, 'bandpass', char.cutoff * RUMBLE_MID_PITCH, 0.6);
    const mid = this.gain(nodes, RUMBLE_MID);
    const swell = this.gain(nodes, RUMBLE_BASE);
    const level = this.gain(nodes, 0);
    brown.connect(floor);
    floor.connect(body);
    body.connect(low);
    low.connect(swell);
    floor.connect(midBand);
    midBand.connect(mid);
    mid.connect(swell);
    swell.connect(level);
    level.connect(graph.ambienceBus);

    const heaves: Dial[] = [];
    const count = this.rich ? HEAVES.length : HEAVES.length - 1;
    for (let i = 0; i < count; i++) {
      const heave = ctx.createOscillator();
      heave.frequency.value = HEAVES[i][0];
      heave.start(0);
      sources.push(heave);
      const depth = this.gain(nodes, HEAVES[i][1] * char.gust);
      heave.connect(depth);
      depth.connect(swell.gain);
      heaves.push(dial(depth.gain, HEAVES[i][1] * char.gust));
    }
    this.rumbleIdle = 0;
    return {
      sources,
      nodes,
      level: dial(level.gain),
      cut: dial(body.frequency, char.cutoff),
      mid: dial(midBand.frequency, char.cutoff * RUMBLE_MID_PITCH),
      heaves,
    };
  }

  private stopRumble(): void {
    const rumble = this.rumble;
    if (!rumble) return;
    this.rumble = null;
    this.release(rumble.sources, rumble.nodes);
  }

  /* ---------------------------------------------------------------- drone */

  private hum(now: number, dt: number): void {
    const want = this.bed.drone.level;
    this.droneNow += (want - this.droneNow) * approach(dt, want > this.droneNow ? RISE : FALL);
    const droning = want > 0;
    this.dronePush += ((droning ? this.droneAsk : 0) - this.dronePush) * approach(dt, STEER);
    this.droneLean += ((droning ? this.droneAskTone : 0) - this.droneLean) * approach(dt, STEER);
    if (!droning && this.droneNow < SILENT) {
      this.droneNow = 0;
      this.dronePush = 0;
      if (!this.drone) return;
      this.droneIdle += dt;
      if (this.droneIdle > IDLE_SECONDS) {
        this.stopDrone();
        return;
      }
    } else {
      this.droneIdle = 0;
    }
    const drone = this.drone ?? (this.drone = this.startDrone());
    const char = this.droneChar;
    const lean = this.droneLean;
    const hz = char.hz * (1 - DRONE_SAG * lean);
    turn(drone.level, DRONE_LEVEL * Math.min(this.droneNow + this.dronePush, PUSH_MAX), now);
    turn(drone.a, hz, now);
    turn(drone.b, hz + char.beat * (1 - DRONE_SLOW * lean), now);
    if (drone.sub) turn(drone.sub, hz / 2, now);
    turn(drone.cut, char.cutoff, now);
    if (drone.sweep) turn(drone.sweep, char.cutoff * DRONE_SWEEP, now);
  }

  /**
   * Two sawtooths a fraction of a hertz apart, so every harmonic beats at its own slow rate
   * and the sound never settles, over a sine an octave down for the speakers that have it.
   */
  private startDrone(): Drone {
    const { ctx, graph } = this;
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    const char = this.droneChar;
    const voice = (type: OscillatorType, hz: number, mix: number, into: AudioNode): OscillatorNode => {
      const node = ctx.createOscillator();
      node.type = type;
      node.frequency.value = hz;
      node.start();
      sources.push(node);
      const level = this.gain(nodes, mix);
      node.connect(level);
      level.connect(into);
      return node;
    };

    const cut = this.filter(nodes, 'lowpass', char.cutoff, 1.1);
    const level = this.gain(nodes, 0);
    cut.connect(level);
    level.connect(graph.ambienceBus);
    const a = voice('sawtooth', char.hz, 0.5, cut);
    const b = voice('sawtooth', char.hz + char.beat, 0.5, cut);

    let sub: Dial | null = null;
    let sweep: Dial | null = null;
    if (this.rich) {
      // Past the low-pass: it is a sine and needs none.
      sub = dial(voice('sine', char.hz / 2, DRONE_SUB, level).frequency, char.hz / 2);
      const breath = ctx.createOscillator();
      breath.frequency.value = DRONE_SWEEP_HZ;
      breath.start();
      sources.push(breath);
      const depth = this.gain(nodes, char.cutoff * DRONE_SWEEP);
      breath.connect(depth);
      depth.connect(cut.frequency);
      sweep = dial(depth.gain, char.cutoff * DRONE_SWEEP);
    }
    this.droneIdle = 0;
    return {
      sources,
      nodes,
      level: dial(level.gain),
      a: dial(a.frequency, char.hz),
      b: dial(b.frequency, char.hz + char.beat),
      sub,
      cut: dial(cut.frequency, char.cutoff),
      sweep,
    };
  }

  private stopDrone(): void {
    const drone = this.drone;
    if (!drone) return;
    this.drone = null;
    this.release(drone.sources, drone.nodes);
  }

  /* -------------------------------------------------------------- thunder */

  /** A bed with thunder of its own (a world that draws no lightning) claps now and then. */
  private strike(now: number): void {
    const thunder = this.bed.thunder;
    if (!thunder || now < this.nextThunder) return;
    // A storm turned up claps sooner, and nearer.
    const push = clamp(this.stormPush, 0, 1);
    this.thunder(
      clamp(thunder.level * rand(0.6, 1) * (1 + 0.4 * push), 0, 1.5),
      clamp(thunder.far * (1 - 0.5 * push) + rand(-0.15, 0.15), 0, 1),
      rand(-0.6, 0.6) * (this.reducedMotion ? 0.3 : 1),
    );
    this.nextThunder = now + rand(thunder.rest[0], thunder.rest[1]) * (1 - STORM_HURRY * push);
  }

  /* -------------------------------------------------------------- helpers */

  private gain(nodes: AudioNode[], value: number): GainNode {
    const node = this.ctx.createGain();
    node.gain.value = value;
    nodes.push(node);
    return node;
  }

  private filter(nodes: AudioNode[], type: BiquadFilterType, frequency: number, q: number): BiquadFilterNode {
    const node = this.ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    // Swept slowly: per-block steps are plenty.
    node.frequency.automationRate = 'k-rate';
    nodes.push(node);
    return node;
  }

  private release(sources: AudioScheduledSourceNode[], nodes: AudioNode[]): void {
    for (const source of sources) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
      source.disconnect();
    }
    for (const node of nodes) node.disconnect();
  }
}
