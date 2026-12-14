/**
 * The sound of Saturn's rings. The audio reader's starting values (valid on the scale, not yet
 * metered or heard): A high, stacked fifths, glassy; no air; ice grains tick on the hull only
 * while moving; long frequent bells.
 *
 * The score (contract/score.ts): turning in three. Glass over the pad's own A2, a soft A, a
 * glass figure that goes round and round, and from a fast cruise a second melody high up that
 * walks along the landing figure (the rising fifths A4 E5 A5 E6 A6). The ring is an
 * instrument: while it is played the rhythm keeps out. Reckoned, heard by nobody.
 */
import { CARRY } from '../../contract/score';
import type { WorldSoundDef } from '../../contract/sound';

export const SOUND: WorldSoundDef = {
  bed: {
    // A3 E4 B4 F#5
    pad: { level: 0.8, cutoff: 1000, q: 1.2, chord: [8, 11, 14, 17], range: [10, 17] },
    bells: { range: [16, 24], rest: [2.5, 7], decay: 1.8, shine: 0.4, level: 0.9 },
    crackle: { level: 0.45, pitch: 7000, rate: 6, ragged: 0.3, bySpeed: 1 },
  },
  roll: [1.35, 1.05, 1.4],
  // A4 E5 A5 E6 A6: rising fifths.
  arrival: { notes: [13, 16, 18, 21, 23], root: 8 },
  score: {
    bpm: 84, meter: [3, 2], stations: [0, 2, 3], bars: [4, 8],
    follow: { speed: 1, run: 1, force: 1, weather: 0 },
    // Its lowest pipe is A2: the pad's sub.
    hold: { kind: 'glass', stack: [3, 13, 16, 18], cutoff: [700, 2200], drift: [14, 26] },
    pulse: { root: 3, hits: [1, 2], voice: { wave: 'sine', partials: CARRY, decay: 0.6 }, level: 0.8 },
    arp: { root: 13, span: 8, fill: [0.4, 0.8], voice: { wave: 'sine', partials: [{ ratio: 3, level: 0.15 }], decay: 0.3, swing: 0.5 } },
    lead: { range: [18, 24], rest: [2, 4], most: 3, voice: { wave: 'sine', partials: [{ ratio: 2, level: 0.25 }], decay: 0.9, echo: 0.25 }, level: 0.7 },
    yield: ['saturn.record'],
  },
};
