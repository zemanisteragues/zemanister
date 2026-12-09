/**
 * Audio: every sound is synthesised with the Web Audio API, there are no audio files.
 *
 * Nothing exists until `unlock()` (the start gesture): no AudioContext, no nodes. A muted
 * session never builds the graph at all; it is created on the first unmute instead.
 *
 *   engine.ts    rover drive sound, driven from `update`
 *   ambience.ts  pad + sparse generated notes
 *   sfx.ts       one-shot effects, impacts, splashes, radio static
 *   notes.ts     the instruments behind `tone`
 *   water.ts     lapping near a shore, churn while the rover paddles
 *   loops.ts     sounds held and steered by someone else: the rocket's engine, the crane
 *   graph.ts     buses, reverb/echo, limiter, meters
 */
import { CONFIG } from '../config';
import type {
  AudioSystem,
  GameContext,
  GameEvents,
  ImpactKind,
  LoopName,
  SfxName,
  SurfaceKind,
  Vec3Like,
  WorldId,
  ZoneId,
} from '../types';
import { Ambience, type AmbienceProfile } from './ambience';
import { EngineSound } from './engine';
import { AudioGraph, type AudioLevels, type MeterKey } from './graph';
import { LOOP_NAMES, LoopPlayer } from './loops';
import { NotePlayer } from './notes';
import { SfxPlayer } from './sfx';
import { clamp, sane, smoothstep } from './shared';
import { WaterSound } from './water';

const STORAGE_KEY = 'outpost.muted';

/** Engine and score are steered at this rate; the audio thread glides between the ticks. */
const CONTROL_DT = 1 / 30;
/** Time constants of the output fade: quick enough to feel instant, slow enough not to click. */
const FADE_OUT = 0.035;
const FADE_IN = 0.09;
/** A silent context is suspended after the fade so a muted or hidden tab costs no CPU. */
const SUSPEND_AFTER_MS = 600;
/** Distance (m) from the rover at which a collision is heard at half level. */
const HEARING = 22;
/** Seconds between the start gesture and the arrival chime. */
const WELCOME_DELAY = 1.3;
/** Events that count as a user gesture somewhere (which ones do differs between browsers). */
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const;

/**
 * Contact force (newtons) from "barely a touch" to "as hard as it gets", per material. The
 * event carries no mass, and force scales with it, so each kind is judged against the weight
 * of the props that use it; the rover's own range is derived from its real mass instead.
 */
const FORCE_RANGE: Record<Exclude<ImpactKind, 'rover'>, readonly [number, number]> = {
  crate: [350, 5000],
  metal: [280, 4500],
  ball: [60, 1200],
  soft: [80, 1200],
  rock: [600, 15000],
};
/** The rover's range as speed change in m/s: force = mass × Δv / step. */
const ROVER_DV_RANGE = [0.6, 6] as const;
const IMPACT_KINDS: readonly ImpactKind[] = ['crate', 'metal', 'ball', 'rock', 'soft', 'rover'];
const ROVER_SLOT = IMPACT_KINDS.indexOf('rover');
/** A second material may sound in the same frame only if it was hit at least this hard. */
const LAYER_MIN_LEVEL = 0.35;
/**
 * This many notes asked for in one frame are something being struck (the garden's gong, a
 * full step of its loop). The thing that was struck is ringing, and that is the sound of the
 * hit: the collision thud that lands with it or just after stays well under it, instead of
 * the two stacking up into the loudest moment in the world.
 */
const BURST_NOTES = 3;
/** Seconds after such a burst that a thud is still part of it: the contact, and the bounce off it. */
const BURST_HOLD = 0.15;
const THUD_UNDER_NOTES = 0.3;
/**
 * A prop that breaks is heard as its snap. For this long afterwards the contact that goes
 * with it stays under that: the hull meeting the stump makes no thump at all, and a piece
 * thrown clear of the hull only a quiet clang. The pieces landing, later, ring as usual.
 */
const BREAK_HOLD = 0.2;
const THUD_UNDER_BREAK = 0.3;
/** Closing speed (m/s) at which a break is as loud as it gets: a little under a full boost. */
const BREAK_FULL_SPEED = 20;
/**
 * A row of props mown down: every break raises the count by one and it drains at CROWD_DRAIN
 * a second. Each further one is quieter by CROWD_DUCK of itself per count, and from CROWD_FROM
 * on only its crack is added, so twenty posts in two seconds are a rattle and not a wall.
 */
const CROWD_DRAIN = 2.5;
const CROWD_DUCK = 0.25;
const CROWD_FROM = 2.5;
const CROWD_MAX = 6;

/** A loop nobody has fed for this long (game time) is let go: its owner has stopped or is gone. */
const LOOP_STARVE = 0.25;
/** Seconds the bed takes to cross over to another world's, and to sink into the hush of a flight. */
const BED_CROSS = 5;
const BED_HUSH = 2.5;
const ARRIVAL_VOLUME = 0.7;

/** The generated bell line stays out of the way for this long after the visitor's last note. */
const REST_AFTER_NOTES = 5;
/** Furthest ahead (seconds) a `tone` may be scheduled. */
const MAX_TONE_DELAY = 30;
/** Size of the splash sound for a `water:splash` of strength 0; strength 1 is always size 1. */
const SPLASH_FLOOR = 0.15;
/** The buzzer for an abandoned run is kept well under the other activity sounds. */
const CANCEL_VOLUME = { volume: 0.5 } as const;
/** The leap out of the water: the hop's chirp, higher and much lighter, under the splash it makes. */
const LEAP = { volume: 0.4, rate: 1.5 } as const;
/**
 * Lapping water is at full level within NEAR_SHORE metres of a shore and gone by FAR_SHORE:
 * heard across the whole of a lakeside place and a little way down the road to it.
 */
const NEAR_SHORE = 6;
const FAR_SHORE = 55;
/**
 * Wading: wheels on the bed of the shallows churn water before the hull floats. The churn
 * starts once the water is WADE_FROM metres deep at the rover, grows over the next WADE_SPAN
 * and tops out at WADE_SHARE of what a floating rover makes.
 */
const WADE_FROM = 0.08;
const WADE_SPAN = 0.5;
const WADE_SHARE = 0.6;

/**
 * Each place's arrival chime, as scale degrees (see degreeToHz). The portfolio places climb
 * three alternate notes from their own starting note; the activity places each have a figure
 * of their own, so the ear can tell the two rings of the map apart.
 */
export const ZONE_CHIME: Record<ZoneId, readonly number[]> = {
  landing: [13, 15, 17], // A4 D5 F#5 — the home chord
  projects: [14, 16, 18],
  about: [12, 14, 16],
  skills: [15, 17, 19],
  contact: [11, 13, 15],
  playground: [16, 18, 20],
  stadium: [13, 15, 15, 18], // a terrace chant: up, repeat, up
  lake: [19, 17, 15, 13], // falling, like drops into water
  circuit: [16, 16, 18, 21], // two revs and away
  garden: [14, 17, 16, 19], // a little tune that leans upward
  gym: [10, 13, 15], // a strong open fifth from low down
  launch: [10, 13, 15, 18], // open fifths stacked upward, like the rocket
  // Mars: the same scale heard from B, its minor side.
  base: [14, 16, 19], // B4 E5 B5 — the home figure of Mars
  canyon: [19, 17, 14, 9], // dropping to the floor
  mesa: [9, 14, 17, 19], // climbing to the top
  dunes: [14, 16, 14, 17], // rolling
};

/** The moon's bed: an open D with an added ninth (D3, A3, E4, F#4) over a D2 sub, bells E4 … B5. */
const MOON_BED: AmbienceProfile = {
  pad: 1,
  cutoff: 760,
  sub: 0,
  chord: [5, 8, 11, 12],
  padLow: 7,
  padHigh: 13,
  noteLow: 11,
  noteHigh: 19,
  rest: [4.5, 11],
  wind: 0,
  grit: 0,
};
/**
 * Mars: the relative minor. B2, F#3, D4, E4 over a B1 sub, darker and a little further back,
 * the bells lower and rarer, and wind over all of it.
 */
const MARS_BED: AmbienceProfile = {
  pad: 0.8,
  cutoff: 560,
  sub: -1,
  chord: [4, 7, 10, 11],
  padLow: 6,
  padHigh: 12,
  noteLow: 9,
  noteHigh: 16,
  rest: [8, 18],
  wind: 1,
  grit: 1,
};

/** The hush of a flight: the world's own chord, almost closed and almost gone; no bells, no wind. */
function hushed(bed: AmbienceProfile): AmbienceProfile {
  return { ...bed, pad: 0.2, cutoff: 300, rest: [Infinity, Infinity], wind: 0, grit: 0 };
}

/**
 * What changes with the world: the bed and its hushed form, the wheel noise as multiples of
 * the moon's [pitch, level, crunch] (Mars is sand: lower, louder, grittier), and the figure
 * that plays on arrival (scale degrees over a low root).
 */
const WORLD_SOUND: Record<
  WorldId,
  {
    bed: AmbienceProfile;
    hush: AmbienceProfile;
    roll: readonly [number, number, number];
    arrival: readonly number[];
    root: number;
  }
> = {
  moon: { bed: MOON_BED, hush: hushed(MOON_BED), roll: [1, 1, 1], arrival: [10, 13, 15, 17], root: 5 },
  mars: { bed: MARS_BED, hush: hushed(MARS_BED), roll: [0.82, 1.12, 1.3], arrival: [9, 12, 14, 16], root: 4 },
};

export interface AudioDebugInfo {
  /** 'none' until the AudioContext exists. */
  state: AudioContextState | 'none';
  unlocked: boolean;
  muted: boolean;
  voicesCreated: number;
  voicesActive: number;
  voicesDropped: number;
  /** Name of the one-shot that played most recently. */
  lastSfx: string;
  notesActive: number;
  staticActive: boolean;
  /** `tone` notes sounding or scheduled, and the running totals. */
  tonesActive: number;
  tonesPlayed: number;
  tonesStolen: number;
  tonesDropped: number;
  /** Audio-clock start time of the most recent `tone` note, and the clock itself. */
  toneStart: number;
  clock: number;
  /** The water loops exist; the rover is paddling. */
  waterActive: boolean;
  afloat: boolean;
  /** Loops (`loop`) whose nodes exist, and loops fed within the last quarter second. */
  loopsActive: number;
  loopsFed: number;
  /** The bed in force: a world, or 'space' during a flight; 'none' before the first control tick. */
  bed: WorldId | 'space' | 'none';
  windActive: boolean;
  /** The engine bus is faded out (rover stowed, or a flight in the air). */
  roverOut: boolean;
  /** 'prop:break' events answered, and how many of them made a sound of their own. */
  breaks: number;
  breaksPlayed: number;
  /** Gain reduction the limiter is applying, dB (0 or negative). */
  reduction: number;
}

/** The audio system plus the hooks the automated checks read (`__outpost.ctx.audio`). */
export interface OutpostAudio extends AudioSystem {
  /** RMS per bus over the last ~40 ms. Returns the same object every call. */
  debugLevels(): AudioLevels;
  debugInfo(): AudioDebugInfo;
  /** The node behind one of the meters, for a check that wants to record a bus. */
  debugTap(bus: MeterKey): AudioNode | null;
}

function readStoredMute(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function storeMute(muted: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    /* storage unavailable: the preference lasts for this visit only */
  }
}

const ignore = (): void => {};

export function createAudio(ctx: GameContext): OutpostAudio {
  const { events } = ctx;

  // `?mute=1` silences this visit without touching the stored preference: main.ts follows up
  // with setMuted(true), which is then a no-op and therefore never written to storage.
  let muted = ctx.params.has('mute') || readStoredMute();
  let unlocked = false;
  let hidden = document.hidden;
  let unsupported = false;

  let audioCtx: AudioContext | null = null;
  let graph: AudioGraph | null = null;
  let engine: EngineSound | null = null;
  let ambience: Ambience | null = null;
  let sfx: SfxPlayer | null = null;
  let notes: NotePlayer | null = null;
  let water: WaterSound | null = null;
  let loops: LoopPlayer | null = null;

  let suspendTimer = 0;
  /** While a context is starting, effects are accepted although it does not report "running" yet. */
  let startingUntil = 0;
  let pending = 0;
  let boosting = false;
  let surface: SurfaceKind = 'regolith';
  let surfaceIn = 0;
  let lastSignal = 0;
  let roverMass = 0;
  let afloat = false;
  /** Seconds the rover has claimed to float with no water under it. */
  let adrift = 0;
  let shoreNear = 0;
  let shorePan = 0;
  // Where a sound in the world sits for the listener, written by `locate`.
  let heardPan = 0;
  let heardGain = 1;
  // The frame's biggest splash, as heard.
  let splashSize = 0;
  let splashPan = 0;
  let splashGain = 0;
  // Activity sounds wait for the end of the event's turn, so a later event can overrule them.
  let splitPending = false;
  let cancelPending = false;
  /** A run finished in this turn: a start that follows at once (lap after lap) has been announced by its fanfare. */
  let finishedNow = false;
  let deferred = false;
  // Collisions of one frame, strongest per material: a pile-up reports dozens in a single
  // physics step and the one worth hearing is rarely the first.
  const hitScore = new Float32Array(IMPACT_KINDS.length);
  const hitLevel = new Float32Array(IMPACT_KINDS.length);
  const hitPan = new Float32Array(IMPACT_KINDS.length);
  const hitGain = new Float32Array(IMPACT_KINDS.length);
  let hitsPending = false;
  /** Notes asked for since the last update, and how much longer a burst of them keeps thuds down. */
  let tonesAsked = 0;
  let burstHold = 0;
  /** Seconds left in which a collision is part of a break, and how many props have just gone down. */
  let breakHold = 0;
  let crowd = 0;
  let breaks = 0;
  // What each loop was last asked for. Plain numbers, so `loop` works before the graph exists
  // and while muted; the control tick hands them on.
  const loopLevel = new Float32Array(LOOP_NAMES.length);
  const loopTone = new Float32Array(LOOP_NAMES.length);
  const loopPan = new Float32Array(LOOP_NAMES.length);
  const loopGain = new Float32Array(LOOP_NAMES.length);
  /** Game seconds since each loop was last fed. */
  const loopAge = new Float32Array(LOOP_NAMES.length).fill(LOOP_STARVE + 1);
  // What the bed, the engine and the water were last steered to; the control tick compares
  // these with `ctx.worlds`, so a graph built late starts in the right state.
  let bedWorld: WorldId | null = null;
  let bedHushed = false;
  let roverOut = false;
  let waterOut = false;
  /** A world was entered and its arrival figure has not played yet. */
  let arrival: WorldId | null = null;
  const levels: AudioLevels = { master: 0, engine: 0, ambience: 0, sfx: 0, music: 0, water: 0, loops: 0, peak: 0 };

  const wantSound = (): boolean => unlocked && !muted && !hidden;

  function build(): boolean {
    if (graph) return true;
    if (unsupported) return false;
    const Context =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) {
      unsupported = true;
      return false;
    }
    try {
      audioCtx = new Context({ latencyHint: 'interactive' });
      const detail = ctx.quality.settings.detail;
      graph = new AudioGraph(audioCtx, detail);
      // Wherever the rover is by now: the bed starts as that world's, or as the hush of a flight.
      const world = ctx.worlds.current.id;
      const sound = WORLD_SOUND[world];
      bedWorld = world;
      bedHushed = ctx.worlds.travelling;
      roverOut = false;
      waterOut = false;
      engine = new EngineSound(graph);
      engine.setGround(sound.roll[0], sound.roll[1], sound.roll[2]);
      ambience = new Ambience(graph, detail, ctx.reducedMotion, bedHushed ? sound.hush : sound.bed);
      sfx = new SfxPlayer(graph, ctx.reducedMotion, detail);
      notes = new NotePlayer(graph, detail);
      water = new WaterSound(graph, ctx.reducedMotion);
      loops = new LoopPlayer(graph, ctx.reducedMotion);
      if (ctx.state.paused) graph.fadeWorld(0, 0.01);
      return true;
    } catch (err) {
      console.warn('[outpost] audio is unavailable', err);
      unsupported = true;
      teardown();
      return false;
    }
  }

  function teardown(): void {
    window.clearTimeout(suspendTimer);
    suspendTimer = 0;
    sfx?.dispose();
    notes?.dispose();
    water?.dispose();
    loops?.dispose();
    engine?.dispose();
    ambience?.dispose();
    graph?.dispose();
    if (audioCtx && audioCtx.state !== 'closed') audioCtx.close().catch(ignore);
    sfx = null;
    notes = null;
    water = null;
    loops = null;
    engine = null;
    ambience = null;
    graph = null;
    audioCtx = null;
  }

  function resume(): void {
    if (!audioCtx || audioCtx.state === 'running') return;
    // Without a user activation the browser keeps the context suspended until one happens;
    // effects accepted now would all fire at that moment, so the grace window stays shut.
    const activation = navigator.userActivation;
    if (!activation || activation.hasBeenActive) startingUntil = performance.now() + 500;
    audioCtx.resume().catch(ignore);
  }

  /** Bring the context and the output fade in line with unlocked / muted / hidden. */
  function apply(): void {
    if (wantSound()) {
      if (!build() || !graph) return;
      window.clearTimeout(suspendTimer);
      suspendTimer = 0;
      resume();
      graph.fadeMaster(1, FADE_IN);
    } else if (graph) {
      graph.fadeMaster(0, FADE_OUT);
      // Notes scheduled ahead would otherwise sit in the frozen context and sound on return.
      notes?.stopAll();
      // Likewise a loop: whatever is still being fed when the sound returns comes up from nothing.
      loops?.silence();
      if (suspendTimer) return;
      suspendTimer = window.setTimeout(() => {
        suspendTimer = 0;
        if (!wantSound() && audioCtx?.state === 'running') audioCtx.suspend().catch(ignore);
      }, SUSPEND_AFTER_MS);
    }
  }

  /** Effects are refused while silent so they cannot pile up and all fire on resume. */
  function canPlay(): boolean {
    if (!audioCtx || muted || hidden) return false;
    return audioCtx.state === 'running' || performance.now() < startingUntil;
  }

  /** The chime of a place, or of the home of the world the rover is on when it is in none. */
  function chimeOf(zone: ZoneId | null): readonly number[] {
    return ZONE_CHIME[zone ?? ctx.worlds.current.home] ?? ZONE_CHIME.landing;
  }

  function play(name: SfxName, opts?: { volume?: number; rate?: number; at?: Vec3Like }): void {
    if (!sfx || !canPlay()) return;
    // Callers compute these (a speed, a streak); a stray NaN must not reach an AudioParam.
    const volume = sane(opts?.volume, 1, 0, 2);
    const rate = sane(opts?.rate, 1, 0.25, 4);
    const at = opts?.at;
    let pan = 0;
    let gain = 1;
    if (at) {
      locate(at.x, at.y, at.z);
      pan = heardPan;
      gain = heardGain;
    }
    if (name === 'zone') sfx.chime(chimeOf(ctx.state.zone), volume * gain, rate);
    else sfx.play(name, volume, rate, pan, gain);
  }

  function loop(name: LoopName, level: number, opts?: { tone?: number; at?: Vec3Like }): void {
    const index = LOOP_NAMES.indexOf(name);
    if (index < 0) return;
    const loudness = sane(level, 0, 0, 1);
    loopLevel[index] = loudness;
    // Left out, the tone follows the level: louder is brighter.
    loopTone[index] = sane(opts?.tone, loudness, 0, 1);
    const at = opts?.at;
    if (at) {
      locate(at.x, at.y, at.z);
      loopPan[index] = heardPan;
      loopGain[index] = heardGain;
    } else {
      loopPan[index] = 0;
      loopGain[index] = 1;
    }
    loopAge[index] = 0;
  }

  function tone(degree: number, opts?: Parameters<AudioSystem['tone']>[1]): void {
    // Refused while paused as well: the world is silent then, and a note given a delay
    // would otherwise turn up after the game resumes.
    if (!notes || !canPlay() || ctx.state.paused || !Number.isFinite(degree)) return;
    tonesAsked++;
    const duration = opts?.duration;
    notes.play(
      Math.round(degree),
      opts?.voice ?? 'chime',
      sane(opts?.volume, 1, 0, 2),
      duration !== undefined && duration > 0 ? duration : undefined,
      sane(opts?.delay, 0, 0, MAX_TONE_DELAY),
    );
  }

  /**
   * Work out how a sound at a point in the world reaches the listener: `heardGain` falls with
   * its distance from the rover, `heardPan` is its side from the camera's point of view.
   */
  function locate(x: number, y: number, z: number): void {
    const rover = ctx.rover;
    heardGain = 1;
    if (rover) {
      const dx = x - rover.position.x;
      const dz = z - rover.position.z;
      heardGain = 1 / (1 + (dx * dx + dz * dz) / (HEARING * HEARING));
    }
    const camera = ctx.camera;
    const right = camera.matrixWorld.elements;
    const cx = x - camera.position.x;
    const cy = y - camera.position.y;
    const cz = z - camera.position.z;
    const distance = Math.hypot(cx, cy, cz);
    heardPan = clamp((cx * right[0] + cy * right[1] + cz * right[2]) / (distance + 3), -1, 1) * 0.7;
    // A position that is not a number is heard as "all around" rather than passed on to a node.
    if (!Number.isFinite(heardGain) || !Number.isFinite(heardPan)) {
      heardGain = 1;
      heardPan = 0;
    }
  }

  function setMuted(value: boolean): void {
    const next = Boolean(value);
    if (next === muted) return;
    muted = next;
    storeMute(muted);
    apply();
    events.emit('audio:mute', { muted });
  }

  function onImpact({ kind, other, force, position }: GameEvents['physics:impact']): void {
    if (!sfx || !canPlay()) return;
    const rover = ctx.rover;
    // When the rover runs into something, the thing it hit is the interesting sound.
    const voice: ImpactKind = kind === 'rover' && other !== 'ground' ? other : kind;

    let min: number;
    let max: number;
    if (voice === 'rover') {
      if (roverMass <= 0) roverMass = rover ? rover.body.mass() : 250;
      const perSpeed = roverMass / CONFIG.physics.fixedDt;
      min = ROVER_DV_RANGE[0] * perSpeed;
      max = ROVER_DV_RANGE[1] * perSpeed;
    } else {
      const range = FORCE_RANGE[voice];
      min = range[0];
      max = range[1];
    }
    // Forces span orders of magnitude between a nudge and a crash, so the level is logarithmic.
    const level = clamp(Math.log(Math.max(force, 1) / min) / Math.log(max / min), 0, 1);

    locate(position.x, position.y, position.z);
    const slot = IMPACT_KINDS.indexOf(voice);
    const score = (level + 0.15) * heardGain;
    if (score <= hitScore[slot]) return;
    hitScore[slot] = score;
    hitLevel[slot] = level;
    hitPan[slot] = heardPan;
    hitGain[slot] = heardGain;
    hitsPending = true;
  }

  /** Several things can land in the water in one step; only the splash heard loudest plays. */
  function onSplash({ x, z, strength }: GameEvents['water:splash']): void {
    if (!sfx || !canPlay()) return;
    const level = ctx.water ? ctx.water.levelAt(x, z) : 0;
    locate(x, Number.isFinite(level) ? level : 0, z);
    // Even the smallest thing worth announcing should be heard next to the rover.
    const size = SPLASH_FLOOR + (1 - SPLASH_FLOOR) * sane(strength, 0, 0, 1);
    if (size * heardGain <= splashSize * splashGain) return;
    splashSize = size;
    splashPan = heardPan;
    splashGain = heardGain;
  }

  /**
   * How near the rover is to water (`shoreNear` 0 … 1, 1 at the edge and on the water) and on
   * which side the nearest of it lies (`shorePan`).
   */
  function findShore(x: number, z: number): void {
    shoreNear = 0;
    shorePan = 0;
    const bodies = ctx.water ? ctx.water.bodies : null;
    if (!bodies) return;
    const right = ctx.camera.matrixWorld.elements;
    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i];
      const dx = body.x - x;
      const dz = body.z - z;
      const toCentre = Math.hypot(dx, dz);
      const near = 1 - smoothstep(NEAR_SHORE, FAR_SHORE, toCentre - body.radius);
      if (near <= shoreNear) continue;
      shoreNear = near;
      // Out on the water it is all around; from the bank it lies to one side.
      const side = (dx * right[0] + dz * right[2]) / Math.max(toCentre, 1);
      shorePan = side * clamp(toCentre / body.radius, 0, 1) * 0.6;
    }
  }

  /** How far the rover at (x, z) is in water, 0 … 1: afloat is 1, wheels in the shallows part of the way. */
  function immersionAt(x: number, z: number, grounded: boolean, dt: number): number {
    // `shoreNear` is 1 from the bank inwards: nowhere else is there water to stand in.
    const level = ctx.water && (afloat || shoreNear >= 1) ? ctx.water.levelAt(x, z) : -Infinity;
    if (afloat) {
      // Safety net, as for the static: a rover with no water under it is not paddling,
      // whatever the last `rover:swim` said.
      adrift = level === -Infinity ? adrift + dt : 0;
      if (adrift <= 1) return 1;
      afloat = false;
    }
    if (!grounded || level === -Infinity || !ctx.terrain) return 0;
    return WADE_SHARE * clamp((level - ctx.terrain.heightAt(x, z) - WADE_FROM) / WADE_SPAN, 0, 1);
  }

  /** Runs once the event that asked for a sound has been fully delivered. */
  function flushDeferred(): void {
    deferred = false;
    if (splitPending) play('checkpoint');
    if (cancelPending) play('buzzer', CANCEL_VOLUME);
    splitPending = false;
    cancelPending = false;
    finishedNow = false;
  }

  function defer(): void {
    if (deferred) return;
    deferred = true;
    queueMicrotask(flushDeferred);
  }

  function onBreak({ kind, position, speed, lit }: GameEvents['prop:break']): void {
    if (!sfx || !canPlay()) return;
    breaks++;
    locate(position.x, position.y, position.z);
    // The snap is the sound of this hit; the contact that comes with it stays under it.
    breakHold = BREAK_HOLD;
    sfx.noteBreak();
    const level = clamp(sane(speed, 8, 0, 100) / BREAK_FULL_SPEED, 0, 1);
    sfx.shatter(kind, level, heardPan, heardGain / (1 + CROWD_DUCK * crowd), lit, crowd >= CROWD_FROM);
    crowd = Math.min(crowd + 1, CROWD_MAX);
  }

  /** Play the frame's strongest collision, plus the runner-up if it is a different, solid hit. */
  function flushImpacts(): void {
    hitsPending = false;
    const broke = breakHold > 0;
    let first = -1;
    let second = -1;
    for (let i = 0; i < hitScore.length; i++) {
      if (hitScore[i] <= 0) continue;
      // The hull's own thump is the one sound a break replaces outright.
      if (broke && i === ROVER_SLOT) continue;
      if (first < 0 || hitScore[i] > hitScore[first]) {
        second = first;
        first = i;
      } else if (second < 0 || hitScore[i] > hitScore[second]) {
        second = i;
      }
    }
    if (sfx && first >= 0) {
      const under = broke ? THUD_UNDER_BREAK : burstHold > 0 ? THUD_UNDER_NOTES : 1;
      sfx.impact(IMPACT_KINDS[first], hitLevel[first], hitPan[first], hitGain[first] * under);
      if (second >= 0 && hitLevel[second] >= LAYER_MIN_LEVEL) {
        sfx.impact(IMPACT_KINDS[second], hitLevel[second], hitPan[second], hitGain[second] * under, true);
      }
    }
    hitScore.fill(0);
  }

  const unsubscribe = [
    events.on('start', () => {
      api.unlock();
      // A soft arrival chime for wherever the visit begins, once the pad has faded in a little.
      if (sfx && canPlay()) sfx.chime(chimeOf(ctx.state.zone), 0.6, 1, WELCOME_DELAY);
    }),
    // Listeners that only follow the event learn about a muted start (URL or stored preference) here.
    events.on('ready', () => {
      if (muted) events.emit('audio:mute', { muted });
    }),
    events.on('pause', ({ paused }) => {
      graph?.fadeWorld(paused ? 0 : 1, paused ? 0.05 : 0.18);
      // Whoever scheduled a sequence is frozen too; it must not play on without them.
      if (paused) notes?.stopAll();
      splashSize = 0;
      splashGain = 0;
    }),
    events.on('action:mute', () => setMuted(!muted)),
    events.on('action:ping', () => play('ping')),
    events.on('physics:impact', onImpact),
    events.on('prop:break', onBreak),
    // A leap can also start in water too shallow to count as swimming; its splash, which the
    // rover sends first, gives it away.
    events.on('rover:hop', () => play('hop', ctx.rover?.swimming || splashSize > 0 ? LEAP : undefined)),
    events.on('rover:land', ({ speed }) => {
      // Rolling over a bump is not a landing: only real drops make a sound.
      play('land', { volume: clamp((Math.abs(speed) - 0.4) / 9, 0, 1.2) });
      sfx?.noteLanding();
    }),
    events.on('rover:boost', ({ active }) => {
      if (active && !boosting) play('boost');
      boosting = active;
    }),
    events.on('rover:respawn', () => {
      boosting = false;
      sfx?.setStatic(0);
      // Not in the hush of a flight: the rover is aboard, wherever its body was put.
      if (!ctx.worlds.travelling) play('respawn');
    }),
    events.on('rover:signal', ({ amount }) => {
      if (!sfx || !audioCtx) return;
      // Aboard the rocket the rover is where it should be, however far from any ground.
      if (amount > 0 && (!canPlay() || ctx.worlds.travelling)) return;
      lastSignal = audioCtx.currentTime;
      sfx.setStatic(amount);
    }),
    events.on('zone:enter', ({ id }) => {
      // During a flight the place below is not arrived at yet; the world's own figure plays on touchdown.
      if (sfx && canPlay() && !ctx.worlds.travelling) sfx.chime(chimeOf(id));
    }),
    events.on('world:change', ({ to }) => {
      // Nothing left over from the world behind may sound on in this one.
      boosting = false;
      afloat = false;
      adrift = 0;
      shoreNear = 0;
      surfaceIn = 0;
      sfx?.setStatic(0);
      // The control tick plays it: at once after a quick trip, on touchdown after a flight.
      arrival = to;
    }),
    events.on('rover:swim', ({ active }) => {
      afloat = active;
      adrift = 0;
    }),
    events.on('water:splash', onSplash),
    events.on('activity:countdown', ({ count }) => {
      if (count > 0) {
        // A run restarted in one go (cancel, then count again) should tick, not buzz.
        cancelPending = false;
        play('countdown');
        return;
      }
      // A run that starts in the same step as the last one ended (lap after lap) needs no
      // "go" on top: the fanfare for the lap just set, or the buzz for the one that did not
      // count, has said it.
      if (!finishedNow && !cancelPending) play('go');
    }),
    // A split announced in the same breath as the finish would only blur the fanfare.
    events.on('activity:split', () => {
      splitPending = true;
      defer();
    }),
    events.on('activity:finish', ({ improved, previous, medal }) => {
      splitPending = false;
      finishedNow = true;
      defer();
      // The service calls every first result an improvement; it is a record worth the big
      // fanfare only if it earned a medal.
      play(improved && (previous !== null || medal !== null) ? 'record' : 'finish');
    }),
    events.on('activity:cancel', ({ restart }) => {
      // A run replaced by a new start is not a failure: the countdown or the "go" speaks for it.
      if (restart) return;
      cancelPending = true;
      defer();
    }),
    events.on('interact:focus', () => play('focus')),
    events.on('interact:activate', () => {
      if (sfx && canPlay()) sfx.play('activate');
    }),
  ];

  const onVisibility = (): void => {
    hidden = document.hidden;
    apply();
  };
  // Browsers may leave or put the context in "suspended"/"interrupted" (no gesture yet, a phone
  // call, a device change). The next real gesture is always allowed to wake it up again.
  const onGesture = (): void => {
    if (audioCtx && wantSound() && audioCtx.state !== 'running') resume();
  };
  document.addEventListener('visibilitychange', onVisibility);
  for (const type of GESTURES) window.addEventListener(type, onGesture, { capture: true, passive: true });

  const api: OutpostAudio = {
    get muted() {
      return muted;
    },
    setMuted,
    unlock() {
      unlocked = true;
      apply();
    },
    play,
    loop,
    tone,

    update(dt, elapsed) {
      if (tonesAsked >= BURST_NOTES) burstHold = BURST_HOLD;
      else if (burstHold > 0) burstHold -= dt;
      tonesAsked = 0;
      if (hitsPending) flushImpacts();
      // After the flush: the contact of a break arrives in the same frame as the break.
      if (breakHold > 0) breakHold -= dt;
      if (crowd > 0) crowd = Math.max(0, crowd - CROWD_DRAIN * dt);
      if (splashSize > 0) {
        sfx?.splash(splashSize, splashPan, splashGain);
        splashSize = 0;
        splashGain = 0;
      }
      // The watchdog: whoever feeds a loop does so every frame, so one that has gone unfed
      // belongs to something that stopped without saying so.
      for (let i = 0; i < loopAge.length; i++) {
        if (loopAge[i] > LOOP_STARVE) continue;
        loopAge[i] += dt;
        if (loopAge[i] > LOOP_STARVE) loopLevel[i] = 0;
      }
      const silent = muted || hidden || !audioCtx || audioCtx.state !== 'running';
      // An arrival nobody could hear is not played late.
      if (silent) arrival = null;
      if (!audioCtx || !graph || !engine || !ambience || !sfx || !water || !notes || !loops) return;
      if (silent) return;
      pending += dt;
      if (pending < CONTROL_DT) return;
      const step = Math.min(pending, 0.25);
      pending = 0;
      const now = audioCtx.currentTime;

      // The world, and whether a flight is in the air, are read here and not only taken from
      // the event: the graph may have been built long after either changed.
      const here = ctx.worlds.current;
      const travelling = ctx.worlds.travelling;
      if (here.id !== bedWorld || travelling !== bedHushed) {
        const sound = WORLD_SOUND[here.id];
        ambience.setProfile(travelling ? sound.hush : sound.bed, now, travelling ? BED_HUSH : BED_CROSS);
        if (here.id !== bedWorld) engine.setGround(sound.roll[0], sound.roll[1], sound.roll[2]);
        bedWorld = here.id;
        bedHushed = travelling;
      }
      const rover = ctx.rover;
      // Put away inside the rocket, or riding in it: no motor, no wheels.
      const away = travelling || (rover ? rover.stowed === true : false);
      if (away !== roverOut) {
        roverOut = away;
        graph.fadeBus('engine', away ? 0 : 1, away ? 0.08 : 0.3);
      }
      if (travelling !== waterOut) {
        waterOut = travelling;
        graph.fadeBus('water', travelling ? 0 : 1, travelling ? 0.3 : 0.6);
        if (travelling) sfx.setStatic(0);
      }
      if (arrival !== null && !travelling) {
        const sound = WORLD_SOUND[arrival];
        sfx.arrive(sound.arrival, sound.root, ARRIVAL_VOLUME);
        arrival = null;
      }

      let speed = 0;
      let groundSpeed = 0;
      let grounded = true;
      let immersion = 0;
      if (rover) {
        if (!away) {
          speed = rover.speed;
          groundSpeed = Math.hypot(rover.velocity.x, rover.velocity.z);
        }
        grounded = rover.grounded;
        const { x, z } = rover.position;
        if (--surfaceIn <= 0) {
          surfaceIn = 6;
          if (ctx.terrain) surface = ctx.terrain.surfaceAt(x, z);
          // Safety net: static must never outlive the warning if its final "0" goes missing.
          const dx = x - here.center[0];
          const dz = z - here.center[1];
          const inside = dx * dx + dz * dz < (here.radius - 4) ** 2;
          if (sfx.staticActive && inside && now - lastSignal > 1) sfx.setStatic(0);
          findShore(x, z);
        }
        immersion = immersionAt(x, z, grounded, step);
      }
      const throttle = !away && ctx.input ? ctx.input.state.throttle : 0;
      engine.update(step, elapsed, speed, groundSpeed, throttle, grounded, surface, boosting && !away, immersion);
      water.update(step, shoreNear, shorePan, immersion, groundSpeed, Math.abs(throttle));
      // Two melodies at once are one too many: while the visitor plays, the soundtrack only holds its chord.
      if (notes.active > 0) ambience.rest(now, REST_AFTER_NOTES);
      ambience.update(now, step, groundSpeed);
      for (let i = 0; i < loopLevel.length; i++) {
        loops.set(i, step, loopLevel[i] * loopGain[i], loopTone[i], loopPan[i]);
      }
    },

    dispose() {
      for (const off of unsubscribe) off();
      document.removeEventListener('visibilitychange', onVisibility);
      for (const type of GESTURES) window.removeEventListener(type, onGesture, { capture: true });
      teardown();
    },

    debugLevels() {
      if (graph && audioCtx?.state === 'running') return graph.readLevels(levels);
      // A suspended context holds stale buffers: report the silence that is actually coming out.
      levels.master = levels.engine = levels.ambience = levels.sfx = levels.music = levels.water = 0;
      levels.loops = levels.peak = 0;
      return levels;
    },
    debugInfo() {
      return {
        state: audioCtx ? audioCtx.state : 'none',
        unlocked,
        muted,
        voicesCreated: sfx?.created ?? 0,
        voicesActive: sfx?.active ?? 0,
        voicesDropped: sfx?.dropped ?? 0,
        lastSfx: sfx?.last ?? '',
        notesActive: ambience?.active ?? 0,
        staticActive: sfx?.staticActive ?? false,
        tonesActive: notes?.active ?? 0,
        tonesPlayed: notes?.played ?? 0,
        tonesStolen: notes?.stolen ?? 0,
        tonesDropped: notes?.dropped ?? 0,
        toneStart: notes?.lastStart ?? 0,
        clock: audioCtx ? audioCtx.currentTime : 0,
        waterActive: water?.active ?? false,
        afloat,
        loopsActive: loops?.active ?? 0,
        loopsFed: loopAge.reduce((count, age) => (age <= LOOP_STARVE ? count + 1 : count), 0),
        bed: bedWorld === null ? 'none' : bedHushed ? 'space' : bedWorld,
        windActive: ambience?.windActive ?? false,
        roverOut,
        breaks,
        breaksPlayed: sfx?.broken ?? 0,
        reduction: graph && audioCtx?.state === 'running' ? graph.reduction : 0,
      };
    },
    debugTap(bus) {
      return graph ? graph.tap(bus) : null;
    },
  };

  return api;
}
