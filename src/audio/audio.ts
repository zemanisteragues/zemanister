/**
 * Audio: every sound is synthesised with the Web Audio API, there are no audio files.
 *
 * Nothing exists until `unlock()` (the start gesture): no AudioContext, no nodes. A muted
 * session never builds the graph at all; it is created on the first unmute instead.
 *
 *   engine.ts    rover drive sound, driven from `update`
 *   bed.ts       a world's sound as data (`WorldDef.sound`), resolved; the places' chimes
 *   ambience.ts  the bed: pad + sparse generated notes
 *   weather.ts   the bed's air: wind, ticks on the hull, rumble, drone, thunder
 *   sfx.ts       one-shot effects, impacts, splashes, thunder, radio static
 *   notes.ts     the instruments behind `tone`
 *   water.ts     lapping near a shore, surf, lava, churn while the rover paddles
 *   loops.ts     sounds held and steered by someone else: the rocket's engine, the crane
 *   score.ts     the SCORE: generated music under the bed, which answers what the visitor does
 *   score/       its mood (energy, gates, stems), composer, voices, resolver and kept level
 *   graph.ts     buses, reverb/echo, limiter, meters
 *   lab.ts       ?soundlab=1: the mixing desk (fetched only then)
 *
 * Nothing here is per world: the one bed plays whatever world the rover is on, from that
 * world's data, so a world's sound exists before its code is fetched and costs nothing after
 * the rover has left. The score is the same: one object, any world's data.
 *
 * THE BED IS THE STILLNESS, THE SCORE IS WHAT ANSWERS THE VISITOR. This file is where the
 * score learns what the visitor is doing: once a control tick it fills one `MoodInputs`
 * (speed, boost, a run, the push on the rover, the weather loops the packs feed, a trip's
 * leg, a card being read, a tuning tone …) and hands it over. The score's levels are
 * RELATIONS to the pad and the motor (score/voices.ts LEVEL), and instead of the mix growing
 * louder the pad and the engine bus make room (`Ambience.makeRoom`, the engine's fade).
 * Nothing is ever signalled by the score alone. The visitor's word for it is Music: its level
 * ('music:set' / 'music:change', `zemanister.music.v1`, `?music=0..3`) is apart from Sound.
 *
 * TRIPS, one rule read in the control tick, latching nothing but the trip's `to`. The leg is
 * `ctx.flight.phase` for a ship; for a rover that flies itself, ascent while the world it
 * left is on show, space while none is, descent while the destination is. The score's world
 * is set in `followWorld` alone: the world on show while travelling, the trip's `to` while
 * none is shown, the rover's own otherwise and at every end of a trip. The landing figure and
 * the score's arrival rest begin where the tick plays the figure and nowhere else.
 *
 * DEBUG: `window.__zemanister.systems.audio.debug` (`AudioDebug` below): the meters, the mix
 * as it stands, the gains last sent, a pad rendered alone, and `score` (`ScoreDebug`): what
 * the score is doing and why, its energy by hand, any world's score previewed, its bars
 * planned without a sound, and a stretch of it rendered and measured offline. The three older
 * calls (`debugLevels`, `debugInfo`, `debugTap`) stay on the system itself.
 */
import { CONFIG } from '../config';
import { EDGE } from '../contract/edge';
import { edge } from '../core/edge';
import type {
  AudioSystem,
  FlightPhase,
  FlightWay,
  GameContext,
  GameEvents,
  ImpactKind,
  LoopName,
  MusicLevel,
  SfxName,
  SurfaceKind,
  Vec3Like,
  WaterBodyDef,
  WeatherLoop,
  WorldId,
  ZoneId,
} from '../types';
import { Ambience } from './ambience';
import { placeChime, worldSound, type Bed } from './bed';
import { EngineSound } from './engine';
import { AudioGraph, MIX, type AudioLevels, type MeterKey, type TrimKey } from './graph';
import { LOOP_NAMES, LoopPlayer } from './loops';
import { NotePlayer } from './notes';
import { measure, renderScore, Score, type Measured, type StemName } from './score';
import { plan, type PlannedBar } from './score/compose';
import { createInputs, stemsAt, TUNER_NONE, type Leg } from './score/mood';
import { describeScore, forgetScores, worldScore } from './score/resolve';
import { MUSIC_GAIN, readMusic, storeMusic } from './score/store';
import { LEVEL, LEVEL_RANGE, type LevelKey } from './score/voices';
import { SfxPlayer } from './sfx';
import { clamp, sane, smoothstep, tunerHz } from './shared';
import { WaterSound, type WaterKind } from './water';

const STORAGE_KEY = 'zemanister.muted';

/** Engine and score are steered at this rate; the audio thread glides between the ticks. */
const CONTROL_DT = 1 / 30;
/** Time constants of the output fade: quick enough to feel instant, slow enough not to click. */
const FADE_OUT = 0.035;
const FADE_IN = 0.09;
/** A silent context is suspended after the fade so a muted or hidden tab costs no CPU. */
const SUSPEND_AFTER_MS = 600;
/** Distance (m) from the rover at which a collision is heard at half level. */
const HEARING = 22;
/**
 * Driven out over a world that ends in its own curve the rover is carried to the far side of
 * it (src/contract/edge.ts), and a sound that stands somewhere in the world would be near at
 * one moment and a world away the next. So such sounds go down with the bend's weight and are
 * silent where the rover is on its own dome, well before it is carried: whatever is heard by
 * its distance from the rover (`locate`: collisions, breaks, splashes, the loops and effects
 * given a place) and the water lapping at a shore. What sounds within OWN_NEAR metres of the
 * rover is the rover's own (its hull on the ground, something it carries) and goes with it:
 * that is heard as ever, and from OWN_FAR on nothing is. Nothing that stands in the world is
 * as near as that out there: the ground is bare from the radius on. The rover's motor and
 * wheels, the bed and the notes have no place and are not touched.
 */
const OWN_NEAR = EDGE.flat;
const OWN_FAR = 10;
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
 * Surf is at full level within SURF_NEAR metres of the line where a sea meets its shore and
 * gone by SURF_FAR: heard over a beach and the ground behind it, and a little way out to sea.
 */
const SURF_NEAR = 8;
const SURF_FAR = 90;
/** Something thick: a splash into lava is the water's, slowed down and an octave lower. */
const LAVA_SPLASH_RATE = 0.5;

/** The weather loops, which steer the bed instead of sounding by themselves, after the machines. */
const WEATHER_LOOPS: readonly WeatherLoop[] = ['wind', 'storm', 'drone'];
const ALL_LOOPS: readonly LoopName[] = [...LOOP_NAMES, ...WEATHER_LOOPS];

/**
 * A quick trip between worlds goes behind a curtain. The bed sinks into its hush in this
 * long as the curtain falls, and comes up as the new world's in this long as it lifts: much
 * quicker than after a flight, because the trip itself took no time.
 */
const TRANSIT_HUSH = 0.6;
const TRANSIT_RISE = 1.6;
/** A transit announced by the UI but no longer in `state.transit` is over after this long (game time). */
const TRANSIT_STALE = 1;

/** From the rover's own eye (core/camera/seat.ts) the motor and the wheels are nearer and the world a little duller: +3 dB and -2 dB. */
const SEAT_ENGINE = 1.41;
const SEAT_BED = 0.79;

/**
 * The score (score.ts). After the start gesture it waits START_REST seconds (the arrival chime
 * sounds 1.3 s in) and its held notes then come up over START_RISE. The landing figure stands
 * alone for ARRIVAL_REST: its root rings 2.6 s under notes that end 2.7 s in. A fanfare stands
 * alone for FANFARE_REST.
 */
const START_REST = 3.3;
const START_RISE = 6;
const ARRIVAL_REST = 3.2;
/** After the landing figure the held notes come up over this long (score.ts's own, for a score that is told late). */
const ARRIVAL_RISE = 4;
const FANFARE_REST = 2.5;
/** In the open space of a trip the pipes move onto the destination's notes over this long. */
const SPACE_CROSS = 8;
/** The score's second melody waits this long after a place's chime. */
const CHIME_REST = 2;
/**
 * The visitor is playing a figure: `tone` was asked for NOTE_FLURRY times within a count that
 * drains at FLURRY_DRAIN a second (and holds no more than FLURRY_MOST). A place's three-note
 * chime or the companion's chirp does not reach it; a figure played on pads does within a second.
 */
const NOTE_FLURRY = 4;
const FLURRY_DRAIN = 0.5;
const FLURRY_MOST = 8;
/** A tuning tone counts as fed above this level. */
const TUNER_HEARD = 0.01;
/** A set-piece's swell (`AudioApi.swell`) unfed for this long (game time) is let go. */
const SWELL_STARVE = 0.5;
/** The engine bus is sent again when the room it makes for the score's bass has moved this far. */
const ROOM_STEP = 0.01;
/** Ticks of the score whose cost is kept (`debug.score.cost`). */
const COST_TICKS = 300;
/**
 * A pad is rendered alone for this long and measured over its last stretch (`debug.renderPad`):
 * the ten seconds that lie either side of where the pad's slow swell of level (a sine of
 * 0.011 Hz at a depth of 0.16, audio/ambience.ts) crosses its middle, 45.45 s in, so that the
 * mean gain measured is 1, as the score's resolver reckons the pad (score/resolve.ts
 * `padPower`: without the swell). Over seconds 20 to 30 the swell stood at its crest and the
 * pad read 1.2 dB up.
 */
const PAD_RENDER = 50.5;
const PAD_MEASURED = 10;
/** The sample rate of a render made before any context exists. */
const RENDER_RATE = 44100;
const NO_DEGREES: readonly number[] = [];
const ROOM_NONE = { pad: 1, engine: 1 } as const;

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
  /**
   * The bed in force: a world, or 'space' in the hush of a flight or of a quick trip's
   * curtain; 'none' before the first control tick.
   */
  bed: WorldId | 'space' | 'none';
  /** The world whose chord the bed holds, hushed or not. */
  bedWorld: WorldId | 'none';
  /** The wind's or the ticks' nodes exist; weather layers whose nodes exist (air, rumble, drone). */
  windActive: boolean;
  layers: number;
  /** The surface under the wheels and the kind of the nearest body of water, as last sampled. */
  surface: SurfaceKind;
  shore: WaterKind;
  surf: number;
  /** The engine bus is faded out: the rover is put away. (Not in a trip between worlds: a rover that rides in a ship or flies itself is heard.) */
  roverOut: boolean;
  /** 'prop:break' events answered, and how many of them made a sound of their own. */
  breaks: number;
  breaksPlayed: number;
  /** Gain reduction the limiter is applying, dB (0 or negative). */
  reduction: number;
}

/** What the score is doing and why (`__zemanister.systems.audio.debug.score`). The objects it hands out are the same every call. */
export interface ScoreDebug {
  readonly level: MusicLevel;
  /** Its nodes exist. */
  readonly built: boolean;
  /** Whose score is in force: a world, or 'none' before the first tick. */
  readonly world: WorldId | 'none';
  readonly bpm: number;
  readonly bar: number;
  readonly step: number;
  /** The bass's offset from the world's root. */
  readonly station: number;
  /** 0 … 1 as heard, and what it was made from this tick. `dial` and `carrier`: the pitch of each fed tuning tone, hertz (0: not fed). */
  readonly energy: number;
  readonly inputs: Readonly<{ motion: number; boost: number; run: number; push: number; weather: number; thrust: number; swell: number; flight: FlightPhase | null; way: FlightWay | null; leg: Leg | null; dial: number; carrier: number }>;
  /** Each gate, 0 (shut) … 1 (open). `yield` is shut by a place that is an instrument or by a flurry of the visitor's notes (`flurry` alone is the latter). */
  readonly gates: Readonly<{ reading: number; breath: number; yield: number; flurry: number; tuner: number; float: number; cinematic: number; space: number; air: number; rest: number; curtain: number }>;
  /** The stems as heard, 0 … 1 before the world's own level; `hold` is how far it is from rest to full, times its gates. */
  readonly stems: Readonly<{ hold: number; pulse: number; arp: number; lead: number }>;
  /** The gain of the pipes as last sent. */
  readonly holdGain: number;
  /** What the pad and the engine bus are asked to keep, 0.5 … 1. */
  readonly room: Readonly<{ pad: number; engine: number }>;
  /** The three gains the visitor's level sets, as last sent. */
  readonly sends: Readonly<{ dry: number; echo: number; verb: number }>;
  /** Degree and level of every pipe (a pipe is "whole" from 0.9). */
  readonly pipes: readonly Readonly<{ degree: number; level: number }>[];
  /** The widest pan of a pipe and the widest step of a sequenced voice, as in force. */
  readonly pans: Readonly<{ hold: number; swing: number }>;
  /** Oscillators running, by voice, and their sum. */
  readonly voices: Readonly<{ hold: number; pulse: number; arp: number; lead: number }>;
  readonly sources: number;
  /** Notes placed since it was built. */
  readonly notes: Readonly<{ pulse: number; arp: number; lead: number }>;
  /** Steps passed over for being late; restarts of the grid; bars that had to stand although they repeat (expected 0); times the melody took the turn from the bells. */
  readonly late: number;
  readonly restarts: number;
  readonly repeats: number;
  readonly rested: number;
  /** Audio-clock times: the last note placed, the next step. */
  readonly lastNoteAt: number;
  readonly nextStepAt: number;
  /** Milliseconds of the score's own tick over the last 300: the worst and the mean. `sent`: AudioParam calls it has made since it was built. */
  readonly cost: Readonly<{ worst: number; mean: number }>;
  readonly sent: number;
  /** What 'music:set' does. */
  set(level: MusicLevel): void;
  /** Hold the energy; null: follow the game. */
  pin(energy: number | null): void;
  /** Restart the generator. */
  seed(value: number): void;
  /** This world's bed and score where the rover stands (its wheels keep their own ground); null: the rover's own. */
  preview(world: WorldId | null): void;
  /** Stop feeding it, to see the dead-man work. */
  stall(on: boolean): void;
  /** Let one stem alone sound, or (null) all of them; or switch one off and on. */
  only(stem: StemName | null): void;
  sound(stem: StemName, on: boolean): void;
  /** The table the levels are tuned by (score/voices.ts LEVEL) with how far each line may be moved, and one line of it moved: the gains are reckoned afresh. */
  levelTable(): Record<LevelKey, { value: number; least: number; most: number; step: number }>;
  tune(key: LevelKey, value: number): void;
  /** Allocates: a world's score as it is resolved on this tier (score/resolve.ts `describeScore`). */
  describe(world: WorldId): ReturnType<typeof describeScore>;
  /** PURE, allocates: the bars that would be played. A step with no note holds -128. Works muted and before the start. */
  plan(world: WorldId, energy: number, bars: number, seed: number): PlannedBar[];
  /**
   * Allocates: renders the score alone (or one stem of it) on an OfflineAudioContext and measures the last third.
   * `low`: the share of power under 200 Hz. `high`: the share at or above 250 Hz (what a small speaker plays).
   */
  render(world: WorldId, energy: number, seconds: number, seed: number, only?: StemName): Promise<Measured>;
}

/** `__zemanister.systems.audio.debug`. */
export interface AudioDebug {
  readonly score: ScoreDebug;
  /** `debugLevels()`: with `score`. */
  levels(): AudioLevels;
  /** `debugInfo()`. */
  info(): AudioDebugInfo;
  /** The mix as it stands: the graph's one copy (the mix it starts with, before there is a graph). */
  trims(): Readonly<Record<string, number>>;
  /** What each bus and return was last sent (trim × fade × room; trim × the world's space). */
  gains(): Readonly<Record<string, number>>;
  /** Move one line of the mix (the mixing desk). Nothing before there is a graph. */
  trim(key: TrimKey, value: number): void;
  /** Allocates: renders a world's PAD alone (no bells, no weather) on an OfflineAudioContext, 50.5 s, and measures the last 10: the stretch over which its slow swell of level averages out. */
  renderPad(world: WorldId): Promise<{ rms: number }>;
}

/** The audio system plus the hooks the automated checks read (`__zemanister.ctx.audio`). */
export interface ZemanisterAudio extends AudioSystem {
  /** RMS per bus over the last ~40 ms. Returns the same object every call. */
  debugLevels(): AudioLevels;
  debugInfo(): AudioDebugInfo;
  /** The node behind one of the meters, for a check that wants to record a bus. */
  debugTap(bus: MeterKey): AudioNode | null;
  readonly debug: AudioDebug;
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

export function createAudio(ctx: GameContext): ZemanisterAudio {
  const { events } = ctx;

  // `?mute=1` silences this visit without touching the stored preference: main.ts follows up
  // with setMuted(true), which is then a no-op and therefore never written to storage.
  let muted = ctx.params.has('mute') || readStoredMute();
  let unlocked = false;
  let hidden = document.hidden;
  let unsupported = false;

  let audioCtx: AudioContext | null = null;
  let startFrame = 0;
  let startTask = 0;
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
  let shoreKind: WaterKind = 'water';
  let shoreSurf = 0;
  // Where a sound in the world sits for the listener, written by `locate`.
  let heardPan = 0;
  let heardGain = 1;
  // The frame's biggest splash, as heard.
  let splashSize = 0;
  let splashPan = 0;
  let splashGain = 0;
  let splashRate = 1;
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
  const loopLevel = new Float32Array(ALL_LOOPS.length);
  const loopTone = new Float32Array(ALL_LOOPS.length);
  const loopPan = new Float32Array(ALL_LOOPS.length);
  const loopGain = new Float32Array(ALL_LOOPS.length);
  /** Game seconds since each loop was last fed. */
  const loopAge = new Float32Array(ALL_LOOPS.length).fill(LOOP_STARVE + 1);
  // What the bed, the engine and the water were last steered to; the control tick compares
  // these with `ctx.worlds`, so a graph built late starts in the right state.
  let bedWorld: WorldId | null = null;
  let bedHushed = false;
  /** The hush in force is a quick trip's curtain, not a flight. */
  let bedCurtain = false;
  /** The UI said a quick trip is behind its curtain, and for how long `state.transit` has not agreed. */
  let transitOn = false;
  let transitStale = 0;
  let roverOut = false;
  /** The picture is from the rover's own eye: the motor is nearer, the bed a little duller. */
  let seatedIn = false;
  /** What the engine bus was last faded to (the rover put away, the seat, the room for the score's bass). */
  let engineSent = 1;
  let waterOut = false;
  /** A world was entered and its arrival figure has not played yet. */
  let arrival: WorldId | null = null;
  const levels: AudioLevels = { master: 0, engine: 0, ambience: 0, sfx: 0, music: 0, score: 0, water: 0, loops: 0, peak: 0 };

  // The score. Made in the control tick, so never before the start gesture nor while muted.
  let score: Score | null = null;
  /** The visitor's Music level: `?music=`, else what was kept, else Mid. */
  let musicLevel: MusicLevel = readMusic(ctx.params);
  /** The quality tier's detail, read once when the graph is built (as the rest of the audio reads it). */
  let detail = ctx.quality.settings.detail;
  /** The world whose score is in force, and whether its pipes under degree 10 have their notes (the bed holds that world's chord). */
  let scoreWorld: WorldId | null = null;
  let scoreLow = true;
  /** DEBUG: a world whose bed and score are played where the rover stands. */
  let previewWorld: WorldId | null = null;
  /** DEBUG: the energy held by hand, for a score that is made later too. */
  let pinned: number | null = null;
  /** Where the trip under way is bound: the one thing a trip latches. */
  let tripTo: WorldId | null = null;
  /** Audio-clock time until which a score that is not made yet is to stand back (the start, an arrival), and how long it then takes to come up. */
  let restUntil = 0;
  let restRise = START_RISE;
  /** The leaky count of the notes the visitor asked for. */
  let asked = 0;
  /** What a set-piece last fed `swell`, and game seconds since. */
  let swellLevel = 0;
  let swellAge = SWELL_STARVE + 1;
  /** What the score is told every control tick: one object, filled again each time. */
  const inputs = createInputs();
  /** Milliseconds each of the score's last ticks took, and what `debug.score.cost` hands out. */
  const costs = new Float32Array(COST_TICKS);
  let costAt = 0;
  let costCount = 0;
  const cost = { worst: 0, mean: 0 };
  const dialIndex = ALL_LOOPS.indexOf('dial');
  const carrierIndex = ALL_LOOPS.indexOf('carrier');
  const thrustIndex = ALL_LOOPS.indexOf('thrust');

  const wantSound = (): boolean => unlocked && !muted && !hidden;
  const inTransit = (): boolean => transitOn || ctx.state.transit === true;

  /** The bed's own thunder (a world with thunder and no lightning to go with it). */
  const clap = (size: number, far: number, pan: number): void => {
    if (sfx && canPlay() && !ctx.state.paused) sfx.thunder(size, pan, 1, far);
  };

  function openContext(): boolean {
    if (audioCtx) return true;
    if (unsupported) return false;
    const Context =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) {
      unsupported = true;
      return false;
    }
    try {
      audioCtx = new Context({ latencyHint: 'interactive' });
      return true;
    } catch (err) {
      console.warn('[zemanister] audio is unavailable', err);
      unsupported = true;
      return false;
    }
  }

  function build(): boolean {
    if (graph) return true;
    if (!openContext() || !audioCtx) return false;
    try {
      detail = ctx.quality.settings.detail;
      graph = new AudioGraph(audioCtx, detail);
      // Wherever the rover is by now: the bed starts as that world's, or as the hush of a flight.
      const world = ctx.worlds.current.id;
      const sound = worldSound(world);
      const travelling = ctx.worlds.travelling;
      bedWorld = world;
      bedCurtain = !travelling && inTransit();
      bedHushed = travelling || bedCurtain;
      roverOut = false;
      seatedIn = false;
      engineSent = 1;
      waterOut = false;
      // The score is made by the first control tick, for whatever world it then finds.
      scoreWorld = null;
      scoreLow = true;
      if (!travelling) graph.setSpace(sound.reverb, sound.echo, 0.1);
      engine = new EngineSound(graph);
      engine.setGround(sound.roll[0], sound.roll[1], sound.roll[2]);
      ambience = new Ambience(graph, detail, ctx.reducedMotion, bedHushed ? sound.hush : sound.bed, clap);
      sfx = new SfxPlayer(graph, ctx.reducedMotion, detail);
      notes = new NotePlayer(graph, detail);
      water = new WaterSound(graph, ctx.reducedMotion);
      loops = new LoopPlayer(graph, ctx.reducedMotion);
      if (ctx.state.paused) graph.fadeWorld(0, 0.01);
      return true;
    } catch (err) {
      console.warn('[zemanister] audio is unavailable', err);
      unsupported = true;
      teardown();
      return false;
    }
  }

  function teardown(): void {
    window.cancelAnimationFrame(startFrame);
    window.clearTimeout(startTask);
    startFrame = startTask = 0;
    window.clearTimeout(suspendTimer);
    suspendTimer = 0;
    score?.dispose();
    sfx?.dispose();
    notes?.dispose();
    water?.dispose();
    loops?.dispose();
    engine?.dispose();
    ambience?.dispose();
    graph?.dispose();
    if (audioCtx && audioCtx.state !== 'closed') audioCtx.close().catch(ignore);
    score = null;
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
    } else if (audioCtx && !graph) {
      // Hidden or muted before the deferred graph could be built.
      void audioCtx.suspend().catch(ignore);
    } else if (graph) {
      graph.fadeMaster(0, FADE_OUT);
      // Notes scheduled ahead would otherwise sit in the frozen context and sound on return.
      notes?.stopAll();
      // Likewise a loop: whatever is still being fed when the sound returns comes up from nothing.
      loops?.silence();
      // And the score: what it placed ahead is cut, and its grid starts again when the sound is back.
      if (audioCtx) score?.silence(audioCtx.currentTime);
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
    return placeChime(zone ?? ctx.worlds.current.home);
  }

  /**
   * Bring the bed, the wheels' ground and the space in line with the world the rover is on
   * and with whether it is away from it (a flight in the air, a quick trip behind its curtain).
   * Called from the control tick, and from the events of a quick trip: the game is paused
   * behind the curtain, so no tick comes until it has lifted.
   */
  function followWorld(now: number): void {
    if (!graph || !engine || !ambience) return;
    // (DEBUG: a previewed world's bed and score play where the rover stands.)
    const here = previewWorld ?? ctx.worlds.current.id;
    const travelling = ctx.worlds.travelling;
    const curtain = !travelling && inTransit();
    const hush = travelling || curtain;
    followScore(now, here, travelling, curtain);
    if (here === bedWorld && hush === bedHushed) return;
    const sound = worldSound(here);
    const moved = here !== bedWorld;
    // Behind the curtain nobody hears the chord change, so it changes at once; out of it the
    // new world comes up quickly. A flight sinks and rises at its own, slower pace.
    const seconds = curtain ? TRANSIT_HUSH : travelling ? BED_HUSH : bedHushed && bedCurtain ? TRANSIT_RISE : BED_CROSS;
    ambience.setBed(hush ? sound.hush : sound.bed, now, seconds, curtain && moved);
    if (moved) {
      // The wheels roll on the ground the rover stands on, whatever is previewed.
      const roll = worldSound(ctx.worlds.current.id).roll;
      engine.setGround(roll[0], roll[1], roll[2]);
    }
    // In flight the space is nobody's: the mix as it was set.
    graph.setSpace(travelling ? 1 : sound.reverb, travelling ? 1 : sound.echo, seconds);
    bedWorld = here;
    bedHushed = hush;
    bedCurtain = curtain;
  }

  /**
   * The score's world, by the one rule: the world on show while a trip is in the air, the
   * trip's `to` while none is shown (open space: the pipes move onto the destination's notes),
   * the rover's own otherwise and at every end of a trip (a flight called off on the plate,
   * ended by the map or by reset, or turned back, leaves the origin's score). `here` is the
   * world whose chord the bed holds: until it is the score's too (the carried 'world:change'),
   * the score's pipes under degree 10 wait: never the destination's low pipes over the
   * origin's bed.
   */
  function followScore(now: number, here: WorldId, travelling: boolean, curtain: boolean): void {
    if (!score) return;
    const want = travelling && previewWorld === null ? (ctx.worlds.shown ?? tripTo ?? scoreWorld ?? here) : here;
    const low = want === here;
    if (want !== scoreWorld) {
      // Behind a curtain, and for the first world it is handed, the change is made at once.
      const snap = curtain || scoreWorld === null;
      score.setWorld(worldScore(want, detail), now, travelling ? SPACE_CROSS : BED_CROSS, snap, low);
      scoreWorld = want;
      scoreLow = low;
    } else if (low && !scoreLow) {
      score.settleLow(now);
      scoreLow = true;
    }
  }

  /**
   * The score stands back for `seconds`: with `all` the held notes too (the start, an
   * arrival). One that is not made yet is told when it is.
   */
  function restScore(seconds: number, all: boolean, rise?: number): void {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    if (score) {
      score.rest(now, seconds, all, rise);
    } else if (all && now + seconds > restUntil) {
      restUntil = now + seconds;
      restRise = rise ?? ARRIVAL_RISE;
    }
  }

  /** The visitor's Music level: kept for the next visit, handed to the score, and said. */
  function setMusic(level: MusicLevel): void {
    if (level !== 0 && level !== 1 && level !== 2 && level !== 3) return;
    if (level !== musicLevel) {
      musicLevel = level;
      storeMusic(level);
      if (score && audioCtx) score.setLevel(MUSIC_GAIN[level], audioCtx.currentTime);
    }
    events.emit('music:change', { level: musicLevel });
  }

  /** Resolves when the frame has time for more background work; a frame later where nobody keeps that budget. */
  const breath = (): Promise<void> =>
    ctx.stream ? ctx.stream.breath() : new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  /** The brown noise a rumbling world needs, made ahead of the arrival in slices. */
  function warm(world: WorldId): void {
    if (!graph) return;
    const bed = worldSound(world).bed;
    if (bed.rumble.level > 0) void graph.warmRumble(breath);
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
    const index = ALL_LOOPS.indexOf(name);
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
   * its distance from the rover, `heardPan` is its side from the camera's point of view. Out
   * on the rover's own dome only what is at the rover itself is heard at all (see OWN_NEAR).
   */
  function locate(x: number, y: number, z: number): void {
    const rover = ctx.rover;
    heardGain = 1;
    if (rover) {
      const dx = x - rover.position.x;
      const dz = z - rover.position.z;
      const d2 = dx * dx + dz * dz;
      heardGain = 1 / (1 + d2 / (HEARING * HEARING));
      if (edge.weight > 0) heardGain *= 1 - edge.weight * smoothstep(OWN_NEAR, OWN_FAR, Math.sqrt(d2));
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
    const weight = (level + 0.15) * heardGain;
    if (weight <= hitScore[slot]) return;
    hitScore[slot] = weight;
    hitLevel[slot] = level;
    hitPan[slot] = heardPan;
    hitGain[slot] = heardGain;
    hitsPending = true;
  }

  /**
   * The body whose surface lies over (x, z). The water system answers where it can; one that
   * cannot yet is searched here, by the same rule (a disc, or a ring round `innerRadius`).
   */
  function bodyOver(x: number, z: number): WaterBodyDef | null {
    const water = ctx.water;
    if (!water) return null;
    if (typeof water.bodyAt === 'function') return water.bodyAt(x, z);
    const bodies = water.bodies;
    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i];
      const d2 = (body.x - x) ** 2 + (body.z - z) ** 2;
      const inner = body.innerRadius ?? 0;
      if (d2 <= body.radius * body.radius && d2 >= inner * inner) return body;
    }
    return null;
  }

  /** Several things can land in the water in one step; only the splash heard loudest plays. */
  function onSplash({ x, z, strength }: GameEvents['water:splash']): void {
    if (!sfx || !canPlay()) return;
    const kind = bodyOver(x, z)?.sound ?? 'water';
    // A body that makes no sound makes none when something falls in it either.
    if (kind === 'none') return;
    const level = ctx.water ? ctx.water.levelAt(x, z) : 0;
    locate(x, Number.isFinite(level) ? level : 0, z);
    // Even the smallest thing worth announcing should be heard next to the rover.
    const size = SPLASH_FLOOR + (1 - SPLASH_FLOOR) * sane(strength, 0, 0, 1);
    if (size * heardGain <= splashSize * splashGain) return;
    splashSize = size;
    splashPan = heardPan;
    splashGain = heardGain;
    splashRate = kind === 'lava' ? LAVA_SPLASH_RATE : 1;
  }

  /**
   * How near the rover is to water (`shoreNear` 0 … 1, 1 at the edge and on the water), on
   * which side the nearest of it lies (`shorePan`), what that body is (`shoreKind`), and how
   * much surf reaches the rover from any shore (`shoreSurf`).
   */
  function findShore(x: number, z: number): void {
    shoreNear = 0;
    shorePan = 0;
    shoreSurf = 0;
    const bodies = ctx.water ? ctx.water.bodies : null;
    if (!bodies) return;
    const right = ctx.camera.matrixWorld.elements;
    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i];
      const kind = body.sound ?? 'water';
      if (kind === 'none') continue;
      const dx = body.x - x;
      const dz = body.z - z;
      const toCentre = Math.hypot(dx, dz);
      // A sea lies round its island: from the island the water is outwards, past `innerRadius`.
      const inner = body.innerRadius ?? 0;
      const ashore = toCentre < inner;
      const surf = body.surf ?? 0;
      if (surf > 0 && kind === 'water') {
        const line = inner > 0 ? inner : body.radius;
        const heard = surf * (1 - smoothstep(SURF_NEAR, SURF_FAR, Math.abs(toCentre - line)));
        if (heard > shoreSurf) shoreSurf = heard;
      }
      const near = 1 - smoothstep(NEAR_SHORE, FAR_SHORE, ashore ? inner - toCentre : toCentre - body.radius);
      if (near <= shoreNear) continue;
      shoreNear = near;
      shoreKind = kind;
      // Out on the water it is all around; from the bank it lies to one side.
      const side = (dx * right[0] + dz * right[2]) / Math.max(toCentre, 1);
      if (ashore) shorePan = -side * clamp(toCentre / inner, 0, 1) * 0.6;
      else if (inner > 0 && toCentre <= body.radius) shorePan = 0;
      else shorePan = side * clamp(toCentre / body.radius, 0, 1) * 0.6;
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
    // Wheels in lava churn no water.
    if (shoreKind !== 'water') return 0;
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

  function startSound(): void {
    startTask = 0;
    apply();
    if (sfx && canPlay()) sfx.chime(chimeOf(ctx.state.zone), 0.6, 1, WELCOME_DELAY);
    restScore(START_REST, true, START_RISE);
  }

  const unsubscribe = [
    events.on('start', () => {
      unlocked = true;
      if (!wantSound() || graph || ctx.params.has('autostart')) return startSound();
      if (startFrame || startTask || !openContext()) return;
      // Resume inside the trusted gesture. Generate noise, reverb and voices in
      // a separate task after the HUD has had a chance to paint.
      resume();
      startFrame = window.requestAnimationFrame(() => {
        startFrame = 0;
        startTask = window.setTimeout(startSound, 0);
      });
    }),
    // Listeners that only follow the event learn about a muted start (URL or stored preference) here.
    events.on('ready', () => {
      if (muted) events.emit('audio:mute', { muted });
      // The score's level as it stands: whoever shows a control for it learns that there is one.
      events.emit('music:change', { level: musicLevel });
    }),
    events.on('music:set', ({ level }) => setMusic(level)),
    events.on('pause', ({ paused }) => {
      graph?.fadeWorld(paused ? 0 : 1, paused ? 0.05 : 0.18);
      // Whoever scheduled a sequence is frozen too; it must not play on without them.
      if (paused) notes?.stopAll();
      // The audio clock ran on through the pause and the score's scheduler did not: its grid starts again.
      else score?.downbeat();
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
      // During a flight the place below is not arrived at yet; the world's own figure plays on
      // touchdown. Nor does a place chime under the figure of the world it was just reached in.
      if (sfx && canPlay() && !ctx.worlds.travelling && !inTransit() && arrival === null) {
        sfx.chime(chimeOf(id));
        // The score's second melody lets the chime ring.
        if (audioCtx) score?.holdLead(audioCtx.currentTime, CHIME_REST);
      }
    }),
    events.on('world:change', ({ to, carried }) => {
      // A trip that changes worlds on the way is bound for the one it changed to (a rover that came down somewhere else).
      if (carried && tripTo !== null) tripTo = to;
      // Nothing left over from the world behind may sound on in this one.
      boosting = false;
      afloat = false;
      adrift = 0;
      shoreNear = 0;
      shoreSurf = 0;
      shoreKind = 'water';
      surfaceIn = 0;
      sfx?.setStatic(0);
      // The control tick plays it: at once after a quick trip, when the curtain of one has
      // lifted, on touchdown after a flight.
      arrival = to;
      // Behind a curtain there are no ticks: the chord changes here, while nobody can hear it.
      if (audioCtx && inTransit()) followWorld(audioCtx.currentTime);
    }),
    events.on('ui:transit', ({ to, active }) => {
      transitOn = active;
      transitStale = 0;
      if (active) warm(to);
      if (audioCtx) {
        // The score is shut and silenced as the curtain falls: no tick comes behind it.
        score?.curtain(active, audioCtx.currentTime);
        followWorld(audioCtx.currentTime);
      }
    }),
    // A trip between worlds: where it is bound is the one thing the score keeps of it.
    events.on('flight:phase', ({ phase, to }) => {
      tripTo = phase === 'touchdown' ? null : to;
      // Lift-off: the bar starts again on the beat, with the energy up.
      if (phase === 'ascent') score?.go();
    }),
    events.on('flight:trip', ({ to, active }) => {
      tripTo = active ? to : null;
    }),
    // A world on its way in: have what its bed needs ready before the rover stands on it.
    events.on('world:load', ({ id, state }) => {
      if (state === 'loading') warm(id);
    }),
    events.on('flight:chosen', ({ to }) => {
      if (to) warm(to);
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
      // GO: the score's bar starts again on that beat, with the rhythm in at once.
      score?.go();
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
      // The fanfare stands alone.
      restScore(FANFARE_REST, false);
    }),
    events.on('activity:cancel', ({ restart }) => {
      // A run replaced by a new start is not a failure: the countdown or the "go" speaks for it.
      if (restart) return;
      cancelPending = true;
      defer();
      restScore(FANFARE_REST, false);
    }),
    events.on('music:play', (note) => {
      if (sfx && canPlay()) sfx.instrument(note);
    }),
    events.on('interact:focus', () => play('focus')),
    events.on('interact:activate', ({ item }) => {
      if (!sfx || !canPlay()) return;
      if (item.inspectSound) sfx.inspect(item.inspectSound);
      else sfx.play('activate');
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

  /* ---------------------------------------------------------------- debug */

  // What the score's debug hands out while there is no score, and the objects it fills.
  const idleStems = { hold: 0, pulse: 0, arp: 0, lead: 0 };
  const idleVoices = { hold: 0, pulse: 0, arp: 0, lead: 0 };
  const idleNotes = { pulse: 0, arp: 0, lead: 0 };
  const idlePans = { hold: 0, swing: 0 };
  const idlePipes: readonly { degree: number; level: number }[] = [];
  const shownInputs: { motion: number; boost: number; run: number; push: number; weather: number; thrust: number; swell: number; flight: FlightPhase | null; way: FlightWay | null; leg: Leg | null; dial: number; carrier: number } = {
    motion: 0,
    boost: 0,
    run: 0,
    push: 0,
    weather: 0,
    thrust: 0,
    swell: 0,
    flight: null,
    way: null,
    leg: null,
    dial: TUNER_NONE,
    carrier: TUNER_NONE,
  };
  const shownGates = { reading: 1, breath: 1, yield: 1, flurry: 1, tuner: 1, float: 1, cinematic: 1, space: 1, air: 1, rest: 1, curtain: 1 };
  const shownSends = { dry: 0, echo: 0, verb: 0 };

  const scoreDebug: ScoreDebug = {
    get level() {
      return musicLevel;
    },
    get built() {
      return score ? score.snapshot.built : false;
    },
    get world() {
      return score ? score.snapshot.world : 'none';
    },
    get bpm() {
      return score ? score.snapshot.bpm : 0;
    },
    get bar() {
      return score ? score.snapshot.bar : 0;
    },
    get step() {
      return score ? score.snapshot.step : 0;
    },
    get station() {
      return score ? score.snapshot.station : 0;
    },
    get energy() {
      return score ? score.mood.energy : 0;
    },
    get inputs() {
      const made = score ? score.mood.made : null;
      shownInputs.motion = made ? made.motion : 0;
      shownInputs.boost = made ? made.boost : 0;
      shownInputs.run = made ? made.run : 0;
      shownInputs.push = made ? made.push : 0;
      shownInputs.weather = made ? made.weather : 0;
      shownInputs.thrust = made ? made.thrust : 0;
      shownInputs.swell = inputs.swell;
      shownInputs.flight = inputs.phase;
      shownInputs.way = inputs.way;
      shownInputs.leg = inputs.leg;
      shownInputs.dial = inputs.dial;
      shownInputs.carrier = inputs.carrier;
      return shownInputs;
    },
    get gates() {
      if (score) {
        const gates = score.mood.gates;
        shownGates.reading = gates.reading;
        shownGates.breath = gates.breath;
        // As the rhythm hears it: a place that is an instrument, or the visitor's own flurry.
        shownGates.yield = Math.min(gates.yield, gates.flurry);
        shownGates.flurry = gates.flurry;
        shownGates.tuner = gates.tuner;
        shownGates.float = gates.float;
        shownGates.cinematic = gates.cinematic;
        shownGates.space = gates.space;
        shownGates.air = gates.air;
        shownGates.rest = gates.rest;
        shownGates.curtain = gates.curtain;
      }
      return shownGates;
    },
    get stems() {
      return score ? score.mood.stems : idleStems;
    },
    get holdGain() {
      return score ? score.snapshot.holdGain : 0;
    },
    get room() {
      return score ? score.room : ROOM_NONE;
    },
    get sends() {
      shownSends.dry = graph ? graph.scoreDry : 0;
      shownSends.echo = shownSends.verb = graph ? graph.scoreWet : 0;
      return shownSends;
    },
    get pipes() {
      return score ? score.snapshot.pipes : idlePipes;
    },
    get pans() {
      return score ? score.snapshot.pans : idlePans;
    },
    get voices() {
      return score ? score.snapshot.voices : idleVoices;
    },
    get sources() {
      return score ? score.snapshot.sources : 0;
    },
    get notes() {
      return score ? score.snapshot.notes : idleNotes;
    },
    get late() {
      return score ? score.snapshot.late : 0;
    },
    get restarts() {
      return score ? score.snapshot.restarts : 0;
    },
    get repeats() {
      return score ? score.snapshot.repeats : 0;
    },
    get rested() {
      return score ? score.snapshot.rested : 0;
    },
    get lastNoteAt() {
      return score ? score.snapshot.lastNoteAt : 0;
    },
    get nextStepAt() {
      return score ? score.snapshot.nextStepAt : 0;
    },
    get cost() {
      let worst = 0;
      let sum = 0;
      for (let i = 0; i < costCount; i++) {
        sum += costs[i];
        if (costs[i] > worst) worst = costs[i];
      }
      cost.worst = worst;
      cost.mean = costCount > 0 ? sum / costCount : 0;
      return cost;
    },
    get sent() {
      return score ? score.snapshot.sent : 0;
    },
    set: setMusic,
    pin(energy) {
      pinned = energy === null || Number.isNaN(energy) ? null : clamp(energy, 0, 1);
      score?.pin(pinned);
    },
    seed(value) {
      score?.seed(value);
    },
    preview(world) {
      previewWorld = world;
      if (audioCtx) followWorld(audioCtx.currentTime);
    },
    stall(on) {
      score?.stall(on);
    },
    only(stem) {
      score?.only(stem);
    },
    sound(stem, on) {
      score?.sound(stem, on);
    },
    levelTable() {
      const table = {} as Record<LevelKey, { value: number; least: number; most: number; step: number }>;
      for (const key of Object.keys(LEVEL) as LevelKey[]) {
        const [least, most, step] = LEVEL_RANGE[key];
        table[key] = { value: LEVEL[key], least, most, step };
      }
      return table;
    },
    tune(key, value) {
      const range = LEVEL_RANGE[key];
      if (!range || !Number.isFinite(value)) return;
      LEVEL[key] = clamp(value, range[0], range[1]);
      // The hold's gains are reckoned from the table: every world's afresh, and the one in force handed over again.
      forgetScores();
      if (score && scoreWorld && audioCtx) score.setWorld(worldScore(scoreWorld, detail), audioCtx.currentTime, 0.5, false, scoreLow);
    },
    describe(world) {
      return describeScore(worldScore(world, detail));
    },
    plan(world, energy, bars, seed) {
      const resolved = worldScore(world, detail);
      const stems = stemsAt(resolved, clamp(sane(energy, 0, 0, 1), 0, 1), { pulse: 0, arp: 0, lead: 0 });
      return plan(resolved, stems.pulse, stems.arp, stems.lead, Math.round(sane(bars, 16, 1, 4096)), seed).bars;
    },
    render(world, energy, seconds, seed, only) {
      return renderScore(worldScore(world, detail), detail, ctx.reducedMotion, sane(energy, 0, 0, 1), sane(seconds, 20, 1, 120), seed, only ?? null, audioCtx ? audioCtx.sampleRate : RENDER_RATE);
    },
  };

  const debug: AudioDebug = {
    score: scoreDebug,
    levels: () => api.debugLevels(),
    info: () => api.debugInfo(),
    trims: () => (graph ? graph.trims() : MIX),
    gains: () => (graph ? graph.gains() : MIX),
    trim(key, value) {
      graph?.setTrim(key, value);
    },
    async renderPad(world) {
      const rate = audioCtx ? audioCtx.sampleRate : RENDER_RATE;
      const offline = new OfflineAudioContext(2, Math.ceil(PAD_RENDER * rate), rate);
      const stage = new AudioGraph(offline, detail);
      const bed = worldSound(world).bed;
      // The pad alone: no bells, and every layer of the weather at nothing.
      const bare: Bed = {
        ...bed,
        bells: null,
        wind: { ...bed.wind, amount: 0 },
        crackle: { ...bed.crackle, level: 0 },
        rumble: { ...bed.rumble, level: 0 },
        drone: { ...bed.drone, level: 0 },
        thunder: null,
      };
      const pad = new Ambience(stage, detail, ctx.reducedMotion, bare, ignore);
      // Its bus as the meter hears it: the master stays shut.
      stage.ambienceBus.connect(offline.destination);
      const buffer = await offline.startRendering();
      pad.dispose();
      stage.dispose();
      return { rms: measure(buffer, PAD_RENDER - PAD_MEASURED, PAD_RENDER).rms };
    },
  };

  const api: ZemanisterAudio = {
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
    swell(level) {
      // Fed every frame while it should hold, as a loop is; a level that is no number is none.
      swellLevel = sane(level, 0, 0, 1);
      swellAge = 0;
    },

    update(dt, elapsed) {
      if (tonesAsked >= BURST_NOTES) burstHold = BURST_HOLD;
      else if (burstHold > 0) burstHold -= dt;
      // The leaky count behind the score's flurry rule, taken before the frame's count is cleared.
      asked = Math.min(FLURRY_MOST, Math.max(0, asked - FLURRY_DRAIN * dt) + tonesAsked);
      tonesAsked = 0;
      if (hitsPending) flushImpacts();
      // After the flush: the contact of a break arrives in the same frame as the break.
      if (breakHold > 0) breakHold -= dt;
      if (crowd > 0) crowd = Math.max(0, crowd - CROWD_DRAIN * dt);
      if (splashSize > 0) {
        sfx?.splash(splashSize, splashPan, splashGain, splashRate);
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
      // The same for a set-piece's swell of the score.
      if (swellAge <= SWELL_STARVE) {
        swellAge += dt;
        if (swellAge > SWELL_STARVE) swellLevel = 0;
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
      // A curtain the UI announced and never took back must not hold the bed down for ever.
      if (transitOn && !ctx.state.transit) {
        transitStale += step;
        if (transitStale > TRANSIT_STALE) transitOn = false;
      } else {
        transitStale = 0;
      }
      const curtain = inTransit();
      followWorld(now);
      const rover = ctx.rover;
      // Put away: no motor, no wheels. A rover that rides in a ship or flies itself is heard.
      const away = rover ? rover.stowed === true : travelling;
      // From the rover's own eye the motor is nearer and the bed a little duller. And under the
      // score's bass the engine bus steps back (the room the score had on its last tick): the
      // mix does not grow louder for the music.
      const seated = !away && ctx.cameraRig?.seated === true;
      const room = score ? score.room.engine : 1;
      const engineGain = away ? 0 : (seated ? SEAT_ENGINE : 1) * room;
      if (away !== roverOut || seated !== seatedIn || Math.abs(engineGain - engineSent) >= ROOM_STEP || (room === 1 && engineGain !== engineSent)) {
        if (seated !== seatedIn) graph.fadeBus('ambience', seated ? SEAT_BED : 1, 0.3);
        roverOut = away;
        seatedIn = seated;
        engineSent = engineGain;
        graph.fadeBus('engine', engineGain, away ? 0.08 : 0.3);
      }
      if (travelling !== waterOut) {
        waterOut = travelling;
        graph.fadeBus('water', travelling ? 0 : 1, travelling ? 0.3 : 0.6);
        if (travelling) sfx.setStatic(0);
      }
      if (arrival !== null && !travelling && !curtain) {
        const figure = worldSound(arrival).arrival;
        sfx.arrive(figure.notes, figure.root, ARRIVAL_VOLUME);
        arrival = null;
        // The landing figure stands alone: the score's arrival rest begins here and nowhere else.
        restScore(ARRIVAL_REST, true);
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
      // A shore is a place in the world: its lapping and its surf go down with the bend's weight
      // (see OWN_NEAR). The churn of a rover in the water is the rover's own, and is not touched.
      const shores = edge.weight > 0 ? 1 - edge.weight : 1;
      water.update(step, shoreNear * shores, shorePan, immersion, groundSpeed, Math.abs(throttle), shoreKind, shoreSurf * shores);
      // Two melodies at once are one too many: while the visitor plays, the soundtrack only holds its chord.
      if (notes.active > 0) ambience.rest(now, REST_AFTER_NOTES);
      const machines = LOOP_NAMES.length;
      for (let i = 0; i < machines; i++) {
        loops.set(i, step, loopLevel[i] * loopGain[i], loopTone[i], loopPan[i]);
      }
      // The weather loops push the bed's own layers, and let go in the hush of a flight or a
      // curtain. An unfed one has let go of its tone as well as its level.
      const held = travelling || curtain;
      // The loudest of them as fed: what the world is doing to the visitor, for the score.
      let weather = 0;
      for (let i = 0; i < WEATHER_LOOPS.length; i++) {
        const slot = machines + i;
        const fed = !held && loopAge[slot] <= LOOP_STARVE;
        const level = fed ? loopLevel[slot] * loopGain[slot] : 0;
        if (level > weather) weather = level;
        ambience.steer(WEATHER_LOOPS[i], level, fed ? loopTone[slot] : 0, loopPan[slot]);
      }

      // The score: made here, so never before the start gesture nor while the sound is off.
      if (!score && musicLevel > 0) {
        score = new Score(graph, ctx.reducedMotion);
        score.setLevel(MUSIC_GAIN[musicLevel], now);
        if (pinned !== null) score.pin(pinned);
        scoreWorld = null;
        followScore(now, previewWorld ?? here.id, travelling, curtain && !travelling);
        // What it was to stand back for before it existed: the start, an arrival.
        if (restUntil > now) score.rest(now, restUntil - now, true, restRise);
        restUntil = 0;
      }
      if (score) {
        const flight = ctx.flight;
        const way = flight?.way ?? null;
        const phase = flight?.phase ?? null;
        // The leg of a trip: a ship says it; a rover that flies itself is read by what is on show.
        let leg: Leg | null = null;
        if (way === 'ship') {
          if (phase === 'ascent' || phase === 'space' || phase === 'descent') leg = phase;
        } else if (way === 'rover' && travelling) {
          leg = ctx.worlds.shown === null ? 'space' : ctx.worlds.shown === tripTo ? 'descent' : 'ascent';
        }
        const run = ctx.activities.current;
        const focused = ctx.interactions.focused;
        const dialFed = loopAge[dialIndex] <= LOOP_STARVE && loopLevel[dialIndex] * loopGain[dialIndex] > TUNER_HEARD;
        const carrierFed = loopAge[carrierIndex] <= LOOP_STARVE && loopLevel[carrierIndex] * loopGain[carrierIndex] > TUNER_HEARD;
        inputs.speed = groundSpeed;
        inputs.airspeed = rover && !away ? rover.velocity.length() : 0;
        inputs.boosting = boosting && !away;
        inputs.run = run ? run.def.id : '';
        inputs.running = run !== null && run.phase === 'running';
        inputs.countdown = (run !== null && run.phase === 'countdown') || phase === 'countdown';
        inputs.push = rover && !away ? rover.push.length() : 0;
        inputs.weightless = rover ? rover.weightless === true : false;
        // Afloat is not in the air (`grounded || swimming`, RoverApi.grounded): a swim does not thin the bass.
        inputs.grounded = grounded || (rover ? rover.swimming : false);
        inputs.weather = weather;
        inputs.thrust = loopAge[thrustIndex] <= LOOP_STARVE ? loopLevel[thrustIndex] * loopGain[thrustIndex] : 0;
        inputs.swell = swellLevel;
        inputs.travelling = travelling;
        inputs.way = way;
        inputs.phase = phase;
        inputs.leg = leg;
        // The card of an offer that rides with the rover is not a card being read.
        inputs.reading = focused !== null && focused.card !== undefined && focused.yields !== true;
        inputs.zone = ctx.state.zone;
        inputs.flurry = asked >= NOTE_FLURRY;
        inputs.tuner = dialFed || carrierFed;
        // Each tone's pitch as it sounds, not the scale's nearest note: what a held pipe beats with is hertz.
        inputs.dial = dialFed ? tunerHz(loopTone[dialIndex]) : TUNER_NONE;
        inputs.carrier = carrierFed ? tunerHz(loopTone[carrierIndex]) : TUNER_NONE;
        inputs.cinematic = ctx.state.cinematic;
        inputs.curtain = curtain;

        // Two melodies at once are one too many, for the score's second melody as for the bells.
        if (notes.active > 0) score.holdLead(now, REST_AFTER_NOTES);
        const before = performance.now();
        score.steer(inputs);
        score.update(now, step, ambience.quietAt);
        costs[costAt] = performance.now() - before;
        costAt = (costAt + 1) % COST_TICKS;
        if (costCount < COST_TICKS) costCount++;

        // The second melody takes the turn from the bells; the pad steps back for the held
        // notes; and the two keep clear of each other's low and wandering notes.
        const ahead = score.restBells;
        if (ahead > 0) ambience.rest(now, ahead);
        ambience.makeRoom(score.room.pad, now);
        score.taken(ambience.padDegrees);
        ambience.keepClear(score.lowPipes);
      } else {
        ambience.makeRoom(1, now);
        ambience.keepClear(NO_DEGREES);
      }
      ambience.update(now, step, groundSpeed);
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
      levels.loops = levels.peak = levels.score = 0;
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
        bedWorld: bedWorld ?? 'none',
        windActive: ambience?.windActive ?? false,
        layers: ambience?.layers ?? 0,
        surface,
        shore: shoreKind,
        surf: shoreSurf,
        roverOut,
        breaks,
        breaksPlayed: sfx?.broken ?? 0,
        reduction: graph && audioCtx?.state === 'running' ? graph.reduction : 0,
      };
    },
    debugTap(bus) {
      return graph ? graph.tap(bus) : null;
    },
    debug,
  };

  return api;
}
