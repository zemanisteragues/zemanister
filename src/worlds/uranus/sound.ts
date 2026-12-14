/**
 * The sound of Uranus: E, cold; a thin, high, steady whistle. The audio reader's values,
 * metered by the audio engineer and heard by nobody yet. The pack adds to the bed's wind with
 * the rover's own speed (pack/ice.ts): on ice the whistle is how fast you are going.
 *
 * The score (contract/score.ts): cold. Glass, a soft low E, no figure (nothing ticks on ice),
 * and a line that slides from note to note along the landing figure's zigzag (E5 F#4 B4 B3
 * F#5), sooner the faster the rover goes: it begins at an energy of 0.4. Slow: 62 beats a
 * minute. (It stood at 66, six from Ceres's 72, and at full energy a meter could not tell the
 * two worlds apart by tempo, notes a second, centre or low share: scripts/music.mjs, check 5.)
 * Reckoned, heard by nobody.
 */
import { CARRY } from '../../contract/score';
import type { WorldSoundDef } from '../../contract/sound';

export const SOUND: WorldSoundDef = {
  bed: {
    // E3 B3 F#4 D5
    pad: { level: 0.7, cutoff: 620, q: 2, chord: [6, 9, 12, 15], range: [8, 14] },
    bells: { range: [12, 19], rest: [9, 20], decay: 1.3 },
    wind: { amount: 0.55, pitch: 950, q: 4, gust: 0.5, pace: 0.8 },
  },
  roll: [1.15, 0.8, 0.3],
  // E5 F#4 B4 B3 F#5: a zigzag that ends on the ninth (the derived figure is Mercury's).
  arrival: { notes: [16, 12, 14, 9, 17], root: 6 },
  score: {
    bpm: 62, meter: [4, 2], stations: [0, 2, 3], bars: [3, 6],
    follow: { speed: 1, run: 1, force: 0.5, weather: 0.5 },
    hold: { kind: 'glass', stack: [11, 14, 16], cutoff: [450, 1500], drift: [26, 44] },
    // E2 (82 Hz), the sub.
    pulse: { root: 1, hits: [1, 2], voice: { wave: 'sine', partials: CARRY, decay: 0.8 }, level: 0.8 },
    arp: null,
    lead: { range: [14, 20], rest: [1, 3], most: 4, voice: { wave: 'sine', glide: 0.12, attack: 0.06, decay: 1.2, echo: 0.2 }, from: 0.4 },
  },
};
