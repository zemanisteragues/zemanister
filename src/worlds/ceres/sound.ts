/**
 * The sound of Ceres: a clear, open chord and unhurried bells; a study, not a wilderness. (Nobody has heard it.)
 *
 * The score (contract/score.ts): a study. Two quiet lines when moving, nothing but held notes
 * when reading. It follows the speed in full (there is no force and no weather here: with
 * less, its second line could never sound); the bass begins at an energy of 0.3, so the walk
 * from board to board is silent, and the melody at 0.45: about 9 and 11 m/s. The melody walks
 * along the landing figure (F#4 D5 B5). Reckoned, heard by nobody.
 */
import type { WorldSoundDef } from '../../contract/sound';

export const SOUND: WorldSoundDef = {
  bed: {
    pad: { level: 0.75, cutoff: 700, chord: [1, 5, 8, 12], range: [6, 12] },
    bells: { range: [12, 20], rest: [8, 18], decay: 1.8, shine: 0.4, most: 2, level: 0.8 },
    wind: { amount: 0.06, pitch: 900, q: 3, gust: 0.4, pace: 0.5 },
  },
  roll: [1.2, 0.95, 1.05],
  arrival: { notes: [12, 15, 19], root: 1 },
  score: {
    bpm: 72, meter: [4, 2], stations: [0, 2], bars: [3, 6],
    follow: { speed: 1, run: 0.8, force: 0, weather: 0 },
    hold: { kind: 'strings', stack: [11, 13, 16], cutoff: [500, 1200], drift: [24, 40], level: 0.8 },
    // E2 (82 Hz), the pad's root: a sine at four times it (330 Hz) is what a small speaker plays of it.
    pulse: { root: 1, hits: [1, 2], voice: { wave: 'triangle', partials: [{ ratio: 4, level: 0.25 }], bright: [3, 1.5], decay: 0.5 }, level: 0.6, from: 0.3 },
    arp: null,
    lead: { range: [13, 19], rest: [2, 4], most: 4, voice: { wave: 'sine', partials: [{ ratio: 2, level: 0.2 }], decay: 0.8, echo: 0.15 }, level: 0.7, from: 0.45 },
  },
};
