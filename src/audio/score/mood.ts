/**
 * The MOOD of the score (audio/score.ts): one number, the ENERGY (0 … 1), worked out thirty
 * times a second from what the visitor is doing, the gates that make the rhythm fall away,
 * the four stems the energy opens one after another, and the room the pad and the motor are
 * asked to make. Pure arithmetic on numbers handed in by audio/audio.ts: no audio, no
 * allocation after `createMood` and `createInputs`.
 *
 * WHY. The bed is a world's stillness and never answers the visitor. The score does: a steady
 * drive brings a bass in, a fast one a moving figure, a fast cruise a second melody; a card, a
 * countdown, a floating rover, a place that is itself an instrument and a tuning tone each
 * close the rhythm again within a second.
 *
 * THE ENERGY.
 *   motion  = smoothstep(2, 14, ground speed)       14 m/s is the motor's own "top"; under 2 is manoeuvring
 *   drive   = motion × (0.7 + 0.3 × boosting)       a cruise tops out at 0.7; only a boost reaches 1
 *   run     = running ? 0.75 + 0.25 × motion : 0    a run is tense standing still; more so at speed
 *   push    = weightless ? 0 : smoothstep(1.5, 14, |rover.push|)
 *   weather = the loudest fed weather loop × its gain
 *   flight  = travelling ? 0.55 + 0.45 × thrust : 0 (thrust: the fed level of the 'thrust' loop)
 *   target  = min(1, max(speed × drive, run × run, force × push, weather × weather, flight, swell))
 * with the world's `follow` weights, and `swell` what a set-piece feeds (`AudioApi.swell`).
 * The energy rises to its target with a time constant of RISE (RISE_STOPS where the hold
 * swells in stops) and falls with FALL (with FALL_STOPS where the hold swells in stops, with
 * SOLO_FALL in the open space of a rover's own flight). A floating rover's push is not
 * counted: it is the place holding the rover against its own thrusters, not the world pressing
 * on a driver.
 *
 * THE ROVER'S OWN FLIGHT is not one held chord. While the rover flies itself the target is
 * the flight's alone: 0.55 + 0.45 × smoothstep(6, 60, speed) in the climb and on the way down
 * (the pulse and the figure of the world on show play), and smoothstep(40, 140, speed) in
 * open space, where only the held notes sound: the six seconds that build the speed are heard.
 * There the energy IS the speed: it falls to it with SOLO_FALL, not FALL. (The climb hands
 * open space an energy near 1 at a speed that reads 0: at FALL the held notes grew quieter
 * through the first half of the build while the speed rose, and letting the thrust go was not
 * heard at all.) The float gate does not apply to it.
 *
 * THE GATES. Each is 1 open … 0 shut and moves in a straight line over the seconds its row
 * gives; they multiply. "Rhythm" is pulse, figure and melody together. On the first step of a
 * score that was just made, switched on again or silenced (a mute, a hidden tab, a curtain)
 * the eased gates are SET to what they find (`Mood.fresh`): no tick ran meanwhile, and a score
 * that comes up in a trip's open space must not play its rhythm until a gate has shut.
 *   reading    a card in focus for 0.8 s at under 3 m/s    rhythm 0 in 0.8 s, back in 1.5; hold × 0.6
 *   breath     a countdown                                 rhythm 0 in 0.3 s; hold × 0.35, the pedal pipe only
 *   yield      a run or a zone that is an instrument       rhythm 0 in 0.5 s; hold × 0.5
 *   flurry     four notes asked in a short while           rhythm 0 in 0.5 s; the hold is left alone
 *   tuner      a tuning tone is fed                        rhythm 0 in 0.3 s; hold × 0.25 and its upper pipes
 *                                                          closed (where it swells in stops: only the pipes
 *                                                          that could beat, and the level is left alone)
 *   float      the rover is weightless                     rhythm 0 in 1 s
 *   cinematic  `state.cinematic`                           rhythm 0 in 0.5 s; hold × 0.6
 *   space      the open space of a trip                    rhythm 0 in 3 s; hold × 0.6
 *   air        off the ground for 0.35 s                   the pulse × 0.3, until 0.15 s after landing
 *   rest       a fanfare, an arrival (the score sets it)   rhythm 0 at once; after an arrival the hold too
 *   curtain    a quick trip's curtain                      everything 0, SET and not eased; open again in 1.6 s
 *
 * THE STEMS (0 … 1 before the world's own level): the hold is `energy^1.5` of the way from
 * its rest to its full; the pulse opens over 0.27 of energy from its `from` (0.18), the
 * figure over 0.30 from 0.45, the melody over 0.25 from 0.55; each times the rhythm's gates.
 *
 * THE ROOM. Instead of the mix growing louder the pad keeps `1 - (1 - LEVEL.padRoom) × g ×
 * energy × the hold's gates` of itself and the engine bus `1 - (1 - LEVEL.engineRoom) × g ×
 * the pulse's stem as heard`, `g` being the visitor's Music level as a gain; neither under a
 * half. With the music off or gated both are 1 and the mix is what it was.
 *
 * Reduced motion changes none of this: it is a setting about what moves, and Music: Low is
 * the calmer score. Every number here is reckoned and heard by nobody.
 *
 * DEBUG: `window.__zemanister.systems.audio.debug.score` shows `energy`, `inputs`, `gates`,
 * `stems` and `room` as this file last left them, and `pin(energy)` holds the energy by hand.
 */
import type { FlightPhase, FlightWay, ZoneId } from '../../types';
import { approach, smoothstep } from '../shared';
import type { ResolvedScore } from './resolve';
import { LEVEL } from './voices';

/** Seconds the energy takes to rise: a dash of one second does not bring the band in. */
const RISE = 1.5;
/**
 * The same on a world whose hold swells in stops (the black hole). There is no band to bring
 * in there: the energy is the pack's own smooth feed, and the organ must be FULL when the pack
 * is. The fall feeds its drone at 1 from the lip on and its storm breaks 2.5 s into the well.
 * At RISE a rover driven in at full throttle stood at 0.94 as the storm broke: five of the six
 * pipes whole, the sixth at eight tenths (read off the running game: scripts/music.mjs, check
 * 17 d), which puts it near 0.45 on the lip, where the pack's table has all six. At this, an
 * energy that starts from nothing has every stop whole (0.96) two seconds on and stands at
 * 0.98 after those 2.5 s. Reckoned, not driven.
 */
const RISE_STOPS = 0.6;
/** Seconds it takes to fall: lifting off at a corner does not chop it. */
const FALL = 5;
/**
 * The same on a world whose hold swells in stops (the black hole). There the energy is the
 * pack's own smooth feed, nothing chops, and the organ must let go when the drone does: the
 * pack's quiet lasts 1.5 s, and at 5 s the organ would stand at three quarters through it.
 */
const FALL_STOPS = 0.2;
/** In the open space of a rover's own flight the energy IS the speed: it falls to it in this long. Reckoned, not driven. */
const SOLO_FALL = 0.6;
/** On GO of a run, and at a ship's lift-off, the energy is this at the least, at once. */
const GO_ENERGY = 0.75;
/** A card counts as being read after this long in focus, at under this speed (driving past a board is not reading). */
const READ_AFTER = 0.8;
const READ_SPEED = 3;
/** Seconds a gate takes to open again, where its row gives none. */
const OPEN = 1.5;
/** Off the ground for this long the bass thins; it is back this long after landing. */
const AIR_AFTER = 0.35;
const LAND_AFTER = 0.15;
const AIR_SHARE = 0.3;
/** Seconds the score takes to come back as a quick trip's curtain lifts with no arrival (audio.ts's TRANSIT_RISE). */
const CURTAIN_RISE = 1.6;
/** Energy over which each stem opens, from its `from`. */
const PULSE_OPENS = 0.27;
const ARP_OPENS = 0.3;
const LEAD_OPENS = 0.25;
/** Neither the pad nor the engine is asked to give up more than half of itself. */
const ROOM_LEAST = 0.5;

/** The part of a trip between worlds that is on. */
export type Leg = 'ascent' | 'space' | 'descent';

/** What audio/audio.ts hands the score every control tick: one object, filled again each time. */
export interface MoodInputs {
  /** Metres a second over the ground; 0 while the rover is put away. */
  speed: number;
  /** The length of the rover's velocity: what its own flight is heard by. */
  airspeed: number;
  boosting: boolean;
  /** The id of the run that is counted down or under way; '' when there is none. */
  run: string;
  running: boolean;
  /** A run's countdown, or a ship's. */
  countdown: boolean;
  /** The length of `rover.push`, m/s². */
  push: number;
  weightless: boolean;
  /** On its wheels or afloat: not in the air. */
  grounded: boolean;
  /** The loudest fed weather loop times its gain; 0 in the hush of a trip or a curtain. */
  weather: number;
  /** The fed level of the 'thrust' loop. */
  thrust: number;
  /** What a set-piece feeds (`AudioApi.swell`). */
  swell: number;
  travelling: boolean;
  way: FlightWay | null;
  /** A ship's phase, as the flight has it (shown by the debug; the gates go by `leg` and `countdown`). */
  phase: FlightPhase | null;
  leg: Leg | null;
  /** A card is in focus that is not a riding offer. */
  reading: boolean;
  zone: ZoneId | null;
  /** The visitor is playing a figure: notes were asked for four times within the leaky count. */
  flurry: boolean;
  /** A tuning tone is fed above nothing, and each one's pitch as it sounds, hertz (TUNER_NONE: not fed). */
  tuner: boolean;
  dial: number;
  carrier: number;
  cinematic: boolean;
  /** A quick trip is behind its curtain. */
  curtain: boolean;
}

/** `MoodInputs.dial` and `.carrier` of a tone that is not fed: no pitch. */
export const TUNER_NONE = 0;

export function createInputs(): MoodInputs {
  return {
    speed: 0,
    airspeed: 0,
    boosting: false,
    run: '',
    running: false,
    countdown: false,
    push: 0,
    weightless: false,
    grounded: true,
    weather: 0,
    thrust: 0,
    swell: 0,
    travelling: false,
    way: null,
    phase: null,
    leg: null,
    reading: false,
    zone: null,
    flurry: false,
    tuner: false,
    dial: TUNER_NONE,
    carrier: TUNER_NONE,
    cinematic: false,
    curtain: false,
  };
}

export interface Mood {
  /** 0 … 1 as heard. */
  energy: number;
  /** Held by hand (the desk, a check): 0 … 1; under 0 it follows the game. */
  pin: number;
  /** What the energy was made from this tick, each 0 … 1 before the world's `follow`. */
  made: { motion: number; boost: number; run: number; push: number; weather: number; thrust: number };
  /**
   * The next step SETS the eased gates to what it finds instead of easing them: true in a mood
   * just made, and set by the score when it is switched on again or silenced (no step ran
   * meanwhile, so the gates are as some other moment left them).
   */
  fresh: boolean;
  /** Each 1 open … 0 shut. */
  gates: {
    reading: number;
    breath: number;
    yield: number;
    flurry: number;
    tuner: number;
    float: number;
    cinematic: number;
    space: number;
    air: number;
    rest: number;
    curtain: number;
  };
  /** The gates' product on the rhythm, and on the hold. */
  rhythm: number;
  holdGate: number;
  /** The stems as heard, 0 … 1 before the world's own level. */
  stems: { hold: number; pulse: number; arp: number; lead: number };
  /** What the pad and the engine bus are asked to keep, 0.5 … 1. */
  room: { pad: number; engine: number };
  /** Set by the score before every step: 0 nothing rests, 1 the rhythm does (a fanfare), 2 everything does (an arrival). */
  resting: 0 | 1 | 2;
  /** Seconds the rest takes to lift once it is over. */
  restRise: number;
  /** The rest that is lifting is one of everything: the hold comes up with the gate. */
  restAll: boolean;
  /** Seconds a card has been read; seconds off the ground, and on it; the bass is thinned for being in the air. */
  readFor: number;
  airFor: number;
  downFor: number;
  aloft: boolean;
}

export function createMood(): Mood {
  return {
    energy: 0,
    pin: -1,
    made: { motion: 0, boost: 0, run: 0, push: 0, weather: 0, thrust: 0 },
    fresh: true,
    gates: { reading: 1, breath: 1, yield: 1, flurry: 1, tuner: 1, float: 1, cinematic: 1, space: 1, air: 1, rest: 1, curtain: 1 },
    rhythm: 1,
    holdGate: 1,
    stems: { hold: 0, pulse: 0, arp: 0, lead: 0 },
    room: { pad: 1, engine: 1 },
    resting: 0,
    restRise: 0.5,
    restAll: false,
    readFor: 0,
    airFor: 0,
    downFor: 1,
    aloft: false,
  };
}

/** One gate, a tick on: towards shut over `shut` seconds, or towards open over `rise`. */
function ease(value: number, open: boolean, dt: number, shut: number, rise: number): number {
  return open ? Math.min(1, value + dt / rise) : Math.max(0, value - dt / shut);
}

/** What a gate that is `gate` open leaves of a hold it takes down to `share`. */
function part(gate: number, share: number): number {
  return share + (1 - share) * gate;
}

/** The three sequenced stems an energy opens, before any gate. `out` is written and returned. */
export function stemsAt(score: ResolvedScore, energy: number, out: { pulse: number; arp: number; lead: number }): { pulse: number; arp: number; lead: number } {
  const { pulse, arp, lead } = score;
  out.pulse = pulse ? Math.max(pulse.floor, smoothstep(pulse.from, pulse.from + PULSE_OPENS, energy)) : 0;
  out.arp = arp ? smoothstep(arp.from, arp.from + ARP_OPENS, energy) : 0;
  out.lead = lead ? smoothstep(lead.from, lead.from + LEAD_OPENS, energy) : 0;
  return out;
}

/** GO of a run, a ship's lift-off: the one jump. The breath it held is let go at once. */
export function goMood(mood: Mood): void {
  if (mood.energy < GO_ENERGY) mood.energy = GO_ENERGY;
  mood.gates.breath = 1;
}

/**
 * One control tick. `gain` is the visitor's Music level as a gain (0.4, 1, 1.6).
 * Nothing here may throw: every input is a number or a flag, and the score's fields are
 * resolved (score/resolve.ts).
 */
export function stepMood(mood: Mood, inputs: MoodInputs, score: ResolvedScore, dt: number, gain: number): void {
  const follow = score.follow;
  const made = mood.made;
  made.motion = smoothstep(2, 14, inputs.speed);
  made.boost = inputs.boosting ? 1 : 0;
  made.run = inputs.running ? 0.75 + 0.25 * made.motion : 0;
  made.push = inputs.weightless ? 0 : smoothstep(1.5, 14, inputs.push);
  made.weather = inputs.weather;
  made.thrust = inputs.thrust;

  let target: number;
  if (inputs.travelling && inputs.way === 'rover') {
    target = inputs.leg === 'space' ? smoothstep(40, 140, inputs.airspeed) : 0.55 + 0.45 * smoothstep(6, 60, inputs.airspeed);
  } else {
    const drive = made.motion * (0.7 + 0.3 * made.boost);
    const flight = inputs.travelling ? 0.55 + 0.45 * made.thrust : 0;
    target = Math.min(1, Math.max(follow.speed * drive, follow.run * made.run, follow.force * made.push, follow.weather * made.weather, flight, inputs.swell));
  }
  // (A speed or a push that is no number must not reach a gain: it counts as none.)
  if (!(target >= 0)) target = 0;
  if (mood.pin >= 0) {
    mood.energy = mood.pin;
  } else {
    const fall = inputs.travelling && inputs.way === 'rover' && inputs.leg === 'space' ? SOLO_FALL : score.stops ? FALL_STOPS : FALL;
    const rise = score.stops ? RISE_STOPS : RISE;
    mood.energy += (target - mood.energy) * approach(dt, target > mood.energy ? rise : fall);
    // An energy that only creeps towards its target would move a gain on every tick for ever.
    if (Math.abs(target - mood.energy) < 1e-4 || !Number.isFinite(mood.energy)) mood.energy = target;
  }

  const gates = mood.gates;
  // A fresh mood's gates are set, not eased: an endless step takes each all the way at once.
  const gdt = mood.fresh ? Infinity : dt;
  mood.fresh = false;
  mood.readFor = inputs.reading && inputs.speed < READ_SPEED ? mood.readFor + dt : 0;
  gates.reading = ease(gates.reading, mood.readFor < READ_AFTER, gdt, 0.8, 1.5);
  gates.breath = ease(gates.breath, !inputs.countdown, gdt, 0.3, OPEN);
  const yielding = (inputs.run !== '' && score.yield.includes(inputs.run)) || (inputs.zone !== null && score.quiet.includes(inputs.zone));
  gates.yield = ease(gates.yield, !yielding, gdt, 0.5, OPEN);
  gates.flurry = ease(gates.flurry, !inputs.flurry, gdt, 0.5, OPEN);
  gates.tuner = ease(gates.tuner, !inputs.tuner, gdt, 0.3, OPEN);
  gates.float = ease(gates.float, !(inputs.weightless && inputs.way !== 'rover'), gdt, 1, OPEN);
  gates.cinematic = ease(gates.cinematic, !inputs.cinematic, gdt, 0.5, OPEN);
  gates.space = ease(gates.space, inputs.leg !== 'space', gdt, 3, OPEN);

  if (inputs.grounded || inputs.weightless) {
    mood.airFor = 0;
    mood.downFor += dt;
    if (mood.downFor >= LAND_AFTER) mood.aloft = false;
  } else {
    mood.airFor += dt;
    mood.downFor = 0;
    if (mood.airFor > AIR_AFTER) mood.aloft = true;
  }
  gates.air = ease(gates.air, !mood.aloft, gdt, LAND_AFTER, LAND_AFTER);

  // Set, not eased, while the curtain is down: the game runs on under it as it lifts.
  gates.curtain = inputs.curtain ? 0 : Math.min(1, gates.curtain + dt / CURTAIN_RISE);
  if (mood.resting > 0) {
    gates.rest = 0;
    if (mood.resting === 2) mood.restAll = true;
  } else {
    gates.rest = Math.min(1, gates.rest + dt / mood.restRise);
    if (gates.rest >= 1) mood.restAll = false;
  }

  mood.rhythm = gates.reading * gates.breath * gates.yield * gates.flurry * gates.tuner * gates.float * gates.cinematic * gates.space * gates.curtain * gates.rest;
  mood.holdGate =
    part(gates.reading, 0.6) *
    part(gates.breath, 0.35) *
    part(gates.yield, 0.5) *
    (score.stops ? 1 : part(gates.tuner, 0.25)) *
    part(gates.cinematic, 0.6) *
    part(gates.space, 0.6) *
    gates.curtain *
    (mood.restAll ? gates.rest : 1);

  const stems = stemsAt(score, mood.energy, mood.stems);
  stems.pulse *= mood.rhythm * part(gates.air, AIR_SHARE);
  stems.arp *= mood.rhythm;
  stems.lead *= mood.rhythm;
  mood.stems.hold = mood.energy ** 1.5 * mood.holdGate;

  mood.room.pad = Math.max(ROOM_LEAST, 1 - (1 - LEVEL.padRoom) * gain * mood.energy * mood.holdGate);
  mood.room.engine = Math.max(ROOM_LEAST, 1 - (1 - LEVEL.engineRoom) * gain * stems.pulse);
}
