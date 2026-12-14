/**
 * The sound of a world, as data: its bed (the pad chord, the bells and a small closed set of
 * weather layers), the tint of the wheels, and the figures derived from its root note.
 *
 * OWNER: the audio subsystem (src/audio) owns these types, the recipes behind them and the
 * moon's and Mars's values. A world is described with these recipes and nothing else: a pack
 * never registers synth code of its own.
 *
 * PITCH. Every pitch is a whole-number DEGREE of one D major pentatonic (0 = D2, +5 = one
 * octave; 13 = A4), which is why any chime fits over any bed. Do not give a world a key.
 *
 * SCORE. The generated music under the bed is data too: `score` (contract/score.ts), in the
 * same degrees. A world that gives none gets `defaultScore` of its bed's root.
 *
 * Pure data and pure functions: nothing here needs an AudioContext.
 */
import type { WorldId, ZoneId } from './ids';
import type { ScoreDef } from './score';

/** The pad: four soft voices through one low-pass, over a sub. */
export interface BedPad {
  /** Level, 1 being the moon's. */
  level: number;
  /** Corner of the pad's low-pass, hertz: how dark it is. */
  cutoff: number;
  /** Resonance of that low-pass. Default 0.3; 1 to 2 is glassy. */
  q?: number;
  /** Detune of each voice's second oscillator, as a ratio. Default 1.0013 (a slow breath); 1.004 is restless. */
  spread?: number;
  /** Degree of the sub. Default chord[0] - 5. */
  sub?: number;
  /** The four voices' starting degrees, the root first. No two neighbours below degree 10 (they beat). */
  chord: readonly [number, number, number, number];
  /** Lowest and highest degree the three wandering voices may move to. */
  range: readonly [number, number];
}

/** The generated bell line. */
export interface BedBells {
  /** Lowest and highest degree. */
  range: readonly [number, number];
  /** Seconds of rest between two phrases, shortest and longest. */
  rest: readonly [number, number];
  /** Default 1. */
  level?: number;
  /** Multiplier on the ring time. Default 1. */
  decay?: number;
  /** Seconds. Default 0.012 (struck); 0.5 swells in. */
  attack?: number;
  /** Level of the octave partial. Default 0.22. */
  shine?: number;
  /** Most notes in a phrase. Default 3. */
  most?: 1 | 2 | 3;
}

export interface BedWind {
  /** 0 … 1 (Mars is 1). */
  amount: number;
  /** Centre of the band, hertz. Default 640; 300 roars, 2800 hisses. */
  pitch?: number;
  /** Default 2.4. */
  q?: number;
  /** Depth of the gusts: 0 steady … 1 Mars … 1.5. Default 1. */
  gust?: number;
  /** Speed of the gusts, 1 being Mars. Default 1. */
  pace?: number;
}

/** Ticks on the hull: grit, ice grains, radiation, spitting lava. */
export interface BedCrackle {
  /** 0 … 1 (Mars grit is 1). */
  level: number;
  /** Hertz of each tick. Default 4200 (sand on metal). */
  pitch?: number;
  /** Ticks a second at rest. Default 16. */
  rate?: number;
  /** 0 ticks alike … 1 mostly small, a few big. Default 0. */
  ragged?: number;
  /** Share that depends on the rover's speed. Default 0.75; 0 is simply there; 1 only when moving. */
  bySpeed?: number;
}

export interface BedRumble {
  level: number;
  /** Hertz. Default 160. */
  cutoff?: number;
  /** Default 0.5. */
  gust?: number;
}

export interface BedDrone {
  degree: number;
  level: number;
  /** Hertz between its two voices. Default 0.4. */
  beat?: number;
  /** Hertz. Default 240. */
  cutoff?: number;
}

/**
 * Thunder the bed schedules by itself, for a world with NO visible lightning. Where flashes
 * are drawn, leave this out: whoever draws the flash plays the 'thunder' one-shot with it.
 */
export interface BedThunder {
  /** Seconds between two, shortest and longest. */
  rest: readonly [number, number];
  /** Default 1. */
  level?: number;
  /** 0 a crack overhead … 1 a distant roll. Default 0.6. */
  far?: number;
}

export interface BedDef {
  pad: BedPad;
  /** null: no bells. */
  bells: BedBells | null;
  wind?: BedWind;
  crackle?: BedCrackle;
  rumble?: BedRumble;
  drone?: BedDrone;
  thunder?: BedThunder;
}

/** One world's sound block. */
export interface WorldSoundDef {
  bed: BedDef;
  /** Wheel noise as multiples of the moon's: [pitch, level, crunch]. */
  roll: readonly [number, number, number];
  /** The figure played on landing. Default: see `arrivalFigure`. */
  arrival?: { notes: readonly number[]; root: number };
  /** Degree the derived zone chimes are built on. Default chord[0] + 10. */
  home?: number;
  /** Multipliers on the reverb and echo returns. Default 1 and 1. */
  space?: { reverb?: number; echo?: number };
  /** The generated score under the bed (contract/score.ts). Left out: `defaultScore` of the bed's root. Its melodies walk along `arrival`. */
  score?: ScoreDef;
}

/** The pad's root: the one number most of a world's sound follows from. */
export function bedRoot(sound: WorldSoundDef): number {
  return sound.bed.pad.chord[0];
}

/**
 * The figure played on landing on a world: its own `arrival`, or else, with t the root of its
 * chord, the notes [t+5, t+8, t+10, t+12] over the root t. (That rule gives exactly today's
 * figures on the moon and Mars.)
 */
export function arrivalFigure(sound: WorldSoundDef): { notes: readonly number[]; root: number } {
  if (sound.arrival) return sound.arrival;
  const t = bedRoot(sound);
  return { notes: [t + 5, t + 8, t + 10, t + 12], root: t };
}

/** The degree a world's zone chimes are built on. */
export function chimeHome(sound: WorldSoundDef): number {
  return sound.home ?? bedRoot(sound) + 10;
}

/** What `zoneChime` needs to know of a place and of its world: `ZoneDef` and `WorldDef` both fit. */
export interface ChimeZone {
  readonly id: ZoneId;
  readonly kind: 'portfolio' | 'activity' | 'port';
  readonly chime?: readonly number[];
}
export interface ChimeWorld {
  readonly id: WorldId;
  readonly zones: readonly ChimeZone[];
  readonly sound: WorldSoundDef;
}

const ACTIVITY_FIGURES: readonly (readonly number[])[] = [
  [5, 3, 0, -5], // falling
  [-5, 0, 3, 5], // rising
  [0, 2, 0, 3], // rolling
  [0, 0, 2, 5], // leaping
];

/**
 * A place's arrival chime, as scale degrees: its own `chime` if it has one, else derived from
 * its world's home degree h and its number k among the world's zones of the same kind:
 *  - 'portfolio': three alternate notes from s = h, h+1, h-1, h+2, h-2 … : [s, s+2, s+4];
 *  - 'port': [h, h+2, h+5];
 *  - 'activity': one of four figures (falling, rising, rolling, leaping) on h, by k mod 4.
 * This reproduces the moon's six portfolio chimes and all four of Mars; the moon's five
 * activity places and its launch complex carry their own.
 */
export function zoneChime(world: ChimeWorld, zone: ChimeZone): readonly number[] {
  if (zone.chime) return zone.chime;
  const home = chimeHome(world.sound);
  const k = Math.max(0, world.zones.filter((other) => other.kind === zone.kind).findIndex((other) => other.id === zone.id));
  if (zone.kind === 'portfolio') {
    const start = home + (k % 2 ? (k + 1) / 2 : -k / 2);
    return [start, start + 2, start + 4];
  }
  if (zone.kind === 'port') return [home, home + 2, home + 5];
  return ACTIVITY_FIGURES[k % 4].map((degree) => home + degree);
}
