/**
 * The sound of the Wheel: an open E with a fourth and a ninth over it (E3, B3, F#4, A4) over
 * an E2 sub, bells E4 … E6, and a little air, because the Wheel has air and it turns with the
 * land. The landing figure goes up a fifth and a fourth and comes back the way it went: where
 * going on brings you back.
 *
 * The score: soft horns over a lilting two-in-three, seventeen bars to a turn at this tempo
 * (65 beats a minute, two to a bar: 31.4 s, the Wheel's own turn), a low E for a pulse and a
 * dark square figure above; the push of the spin is what it follows besides speed. No world's
 * notes by formula: another kind of hold, a closer stack and other stations than the Moon's,
 * and a tempo of its own. (It stood at Mars's 76, twenty bars to a turn, and at full energy a
 * meter could not tell the two worlds apart by tempo, notes a second, centre or low share:
 * scripts/music.mjs, check 5.) Reckoned, heard by nobody.
 */
import { CARRY } from '../../contract/score';
import type { WorldSoundDef } from '../../contract/sound';

/** The bed's root: E3. */
const ROOT = 6;

export const SOUND: WorldSoundDef = {
  bed: {
    pad: { level: 0.85, cutoff: 820, chord: [ROOT, 9, 12, 13], range: [8, 14] },
    bells: { range: [11, 21], rest: [5, 12], decay: 1.3, shine: 0.3 },
    wind: { amount: 0.1, pitch: 520, q: 2, gust: 0.3, pace: 0.4 },
  },
  // Meadow: a little higher, quieter and softer than regolith.
  roll: [1.05, 0.9, 0.8],
  // E4 B4 E5 B4 E4: out and home again.
  arrival: { notes: [11, 14, 16, 14, 11], root: ROOT },
  score: {
    bpm: 65,
    meter: [2, 3],
    stations: [0, 2, 5],
    bars: [4, 8],
    follow: { speed: 1, run: 1, force: 0.6, weather: 0 },
    hold: { kind: 'brass', stack: [ROOT + 5, ROOT + 7, ROOT + 10, ROOT + 12], cutoff: [420, 1500], drift: [20, 34] },
    pulse: { root: ROOT - 5, hits: [1, 2], voice: { wave: 'sine', partials: CARRY, strike: 1.3, attack: 0.008, decay: 0.6 } },
    arp: { root: ROOT + 5, span: 7, fill: [0.3, 0.6], voice: { wave: 'square', bright: [3, 1.2], attack: 0.004, decay: 0.28, swing: 0.4 }, level: 0.7 },
    lead: null,
  },
};
