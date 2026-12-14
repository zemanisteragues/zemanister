/**
 * The sound of Mars: the relative minor. B2, F#3, D4, E4 over a B1 sub, darker and a little
 * further back, the bells lower and rarer, and wind and grit over all of it. Moved here from
 * the audio's own tables, value for value: the sub (-1), the arrival figure ([9, 12, 14, 16]
 * over 4) and the chimes' home (14: B4) follow from the chord's root by the defaults.
 *
 * The score (contract/score.ts): dry and wide, in the minor mode. Short notes and long gaps: a
 * low B like a dry skin, a figure thrown far left and far right, and from a fast cruise a
 * second melody that walks along the landing figure (B3 F#4 B4 E5). It follows the dust
 * devils' push and the wind as well as the driving. Reckoned, heard by nobody.
 */
import { CARRY_LOW } from '../../contract/score';
import type { WorldSoundDef } from '../../contract/sound';

export const SOUND: WorldSoundDef = {
  bed: {
    pad: { level: 0.8, cutoff: 560, chord: [4, 7, 10, 11], range: [6, 12] },
    bells: { range: [9, 16], rest: [8, 18] },
    wind: { amount: 1 },
    crackle: { level: 1 },
  },
  // Sand: lower, louder, grittier.
  roll: [0.82, 1.12, 1.3],
  score: {
    bpm: 76, meter: [4, 2], stations: [0, 2, 3], bars: [3, 6],
    follow: { speed: 1, run: 1, force: 1, weather: 0.6 },
    hold: { kind: 'strings', stack: [12, 14, 17, 19], cutoff: [380, 1100], drift: [30, 50] },
    // B1 (62 Hz), the sub: under D2, so it is carried by the low set (its top partial at 370 Hz).
    pulse: { root: -1, hits: [2, 3], voice: { wave: 'sine', partials: CARRY_LOW, strike: 1.5, decay: 0.28 } },
    arp: { root: 9, span: 7, fill: [0.25, 0.5], voice: { wave: 'sawtooth', bright: [5, 1.2], q: 1.4, decay: 0.16, swing: 0.8 } },
    lead: { range: [14, 19], rest: [2, 4], most: 3, voice: { wave: 'triangle', decay: 0.5, echo: 0.15 } },
  },
};
