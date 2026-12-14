/**
 * A world's sound as the voices want it: the recipe of its data (`WorldDef.sound`, see
 * contract/sound.ts) with every default filled in, plus the hushed form a flight uses.
 *
 * Resolved once per world and kept: the bed compares the object it is handed with the one in
 * force, so a bed made afresh on every tick would restart its own cross-fade for ever.
 */
import { HOME_WORLD, WORLDS, arrivalFigure, zoneById, zoneChime } from '../config';
import type {
  BedBells,
  BedCrackle,
  BedDef,
  BedDrone,
  BedPad,
  BedRumble,
  BedThunder,
  BedWind,
  WorldSoundDef,
} from '../contract/sound';
import type { WorldId, ZoneId } from '../types';
import { clamp, sane } from './shared';

/** A bed with nothing left to default. A layer the world does not have is there at level 0. */
export interface Bed {
  pad: Required<BedPad> & {
    /** Depth of the slow brightness sweep, hertz either side of `cutoff`. */
    sweep: number;
  };
  bells: Required<BedBells> | null;
  wind: Required<BedWind>;
  crackle: Required<BedCrackle>;
  rumble: Required<BedRumble>;
  drone: Required<BedDrone>;
  thunder: Required<BedThunder> | null;
}

/** Everything of a world the audio steers by. */
export interface WorldSound {
  bed: Bed;
  /** The same chord almost closed and almost gone: a flight in the air, a quick trip behind its curtain. */
  hush: Bed;
  /** Wheel noise as multiples of the moon's: [pitch, level, crunch]. */
  roll: readonly [number, number, number];
  /** The figure played on landing: scale degrees over a low root. */
  arrival: { notes: readonly number[]; root: number };
  /** Multipliers on the reverb and echo returns while the rover is on this world. */
  reverb: number;
  echo: number;
}

/** The pad's slow brightness sweep: 250 Hz either side, less on a bed too dark to spare it. */
const SWEEP = 250;
const SWEEP_SHARE = 0.45;
/** Lowest and highest scale degree a bed may name (D0 … D8): beyond them nothing is heard. */
const LOW = -10;
const HIGH = 30;

/** A scale degree: a whole number, or `degreeToHz` reads past the scale and answers NaN. */
function degree(value: number | undefined, fallback: number): number {
  return Math.round(sane(value, fallback, LOW, HIGH));
}

function span(range: readonly [number, number], low: number, high: number): [number, number] {
  const a = sane(range[0], low, low, high);
  const b = sane(range[1], a, low, high);
  return a <= b ? [a, b] : [b, a];
}

export function resolveBed(def: BedDef): Bed {
  const { pad, bells, wind, crackle, rumble, drone, thunder } = def;
  const root = degree(pad.chord[0], 5);
  const cutoff = sane(pad.cutoff, 760, 80, 6000);
  const padRange = span(pad.range, LOW, HIGH);
  const bellRange = bells ? span(bells.range, LOW, HIGH) : null;
  return {
    pad: {
      level: sane(pad.level, 1, 0, 2),
      cutoff,
      q: sane(pad.q, 0.3, 0.1, 6),
      spread: sane(pad.spread, 1.0013, 1, 1.02),
      sub: degree(pad.sub, root - 5),
      chord: [root, degree(pad.chord[1], root + 3), degree(pad.chord[2], root + 6), degree(pad.chord[3], root + 9)],
      range: [Math.round(padRange[0]), Math.round(padRange[1])],
      sweep: Math.min(SWEEP, SWEEP_SHARE * cutoff),
    },
    bells:
      bells && bellRange
        ? {
            range: [Math.round(bellRange[0]), Math.round(bellRange[1])],
            rest: span(bells.rest, 0.5, 600),
            level: sane(bells.level, 1, 0, 2),
            decay: sane(bells.decay, 1, 0.2, 4),
            attack: sane(bells.attack, 0.012, 0.002, 2),
            shine: sane(bells.shine, 0.22, 0, 1),
            most: bells.most ?? 3,
          }
        : null,
    wind: {
      amount: sane(wind?.amount, 0, 0, 1.5),
      pitch: sane(wind?.pitch, 640, 80, 6000),
      q: sane(wind?.q, 2.4, 0.3, 12),
      gust: sane(wind?.gust, 1, 0, 1.5),
      pace: sane(wind?.pace, 1, 0.1, 4),
    },
    crackle: {
      level: sane(crackle?.level, 0, 0, 1.5),
      pitch: sane(crackle?.pitch, 4200, 300, 12000),
      rate: sane(crackle?.rate, 16, 0.5, 60),
      ragged: sane(crackle?.ragged, 0, 0, 1),
      bySpeed: sane(crackle?.bySpeed, 0.75, 0, 1),
    },
    rumble: {
      level: sane(rumble?.level, 0, 0, 1.5),
      cutoff: sane(rumble?.cutoff, 160, 50, 800),
      gust: sane(rumble?.gust, 0.5, 0, 1),
    },
    drone: {
      degree: degree(drone?.degree, root - 5),
      level: sane(drone?.level, 0, 0, 1.5),
      beat: sane(drone?.beat, 0.4, 0, 4),
      cutoff: sane(drone?.cutoff, 240, 60, 2000),
    },
    thunder: thunder
      ? {
          rest: span(thunder.rest, 2, 600),
          level: sane(thunder.level, 1, 0, 1.5),
          far: sane(thunder.far, 0.6, 0, 1),
        }
      : null,
  };
}

/**
 * The hush of a flight: the world's own chord, almost closed and almost gone; no bells and
 * no weather. Every layer is named here, so one added to `Bed` cannot sound on through a flight
 * without failing to compile first.
 */
export function hushedBed(bed: Bed): Bed {
  return {
    pad: { ...bed.pad, level: 0.2, cutoff: 300 },
    bells: null,
    wind: { ...bed.wind, amount: 0 },
    crackle: { ...bed.crackle, level: 0 },
    rumble: { ...bed.rumble, level: 0 },
    drone: { ...bed.drone, level: 0 },
    thunder: null,
  };
}

function resolveSound(def: WorldSoundDef): WorldSound {
  const bed = resolveBed(def.bed);
  const figure = arrivalFigure(def);
  return {
    bed,
    hush: hushedBed(bed),
    roll: [sane(def.roll[0], 1, 0.25, 4), sane(def.roll[1], 1, 0, 2), sane(def.roll[2], 1, 0, 3)],
    arrival: { notes: figure.notes.map((note) => degree(note, 13)), root: degree(figure.root, 5) },
    reverb: sane(def.space?.reverb, 1, 0, 2),
    echo: sane(def.space?.echo, 1, 0, 2),
  };
}

const sounds = new Map<WorldId, WorldSound>();

/**
 * The sound of a world. A world whose block is missing or broken sounds like the home world:
 * one bad table must not leave the whole visit silent.
 */
export function worldSound(id: WorldId): WorldSound {
  let sound = sounds.get(id);
  if (!sound) {
    try {
      sound = resolveSound(WORLDS[id].sound);
    } catch (err) {
      console.warn(`[zemanister] the sound of "${id}" cannot be read; using the home world's`, err);
      sound = resolveSound(WORLDS[HOME_WORLD].sound);
    }
    sounds.set(id, sound);
  }
  return sound;
}

/** The home chord (A4, D5, F#5): the chime of a place nobody can name. */
const HOME_CHIME: readonly number[] = [13, 15, 17];
const chimes = new Map<ZoneId, readonly number[]>();

/** A place's arrival chime, as scale degrees: its own, or derived from its world's root. */
export function placeChime(id: ZoneId): readonly number[] {
  let chime = chimes.get(id);
  if (!chime) {
    try {
      const zone = zoneById(id);
      chime = zoneChime(WORLDS[zone.world], zone).map((note) => clamp(Math.round(note), LOW, HIGH));
      if (chime.length === 0 || chime.some((note) => Number.isNaN(note))) chime = HOME_CHIME;
    } catch {
      chime = HOME_CHIME;
    }
    chimes.set(id, chime);
  }
  return chime;
}
