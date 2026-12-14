/**
 * The sound of Earth. The audio reader's starting values (valid on the scale, not yet metered
 * or heard): the moon's D as a full, bright major chord; a breeze; busy bells. The surf comes
 * from the sea's water body (`surf`), not from the bed.
 *
 * The score (contract/score.ts): lived-in, the fullest of them. A full major stack, the one
 * world with a bass at rest (a floor of 0.15: two soft low Ds a bar while parked), the busiest
 * figure, and from a fast cruise a second melody that walks along the landing figure (D4 F#4
 * A4 F#5 D5). It follows the wave's push in full. Reckoned, heard by nobody.
 */
import { CARRY } from '../../contract/score';
import type { WorldSoundDef } from '../../contract/sound';

export const SOUND: WorldSoundDef = {
  bed: {
    // D3 A3 F#4 D5
    pad: { level: 1, cutoff: 1150, chord: [5, 8, 12, 15], range: [8, 15] },
    // Metered by the audio engineer: without the shine and the brighter breeze the bed could
    // not be told from the moon's.
    bells: { range: [13, 22], rest: [2.5, 6], shine: 0.3 },
    wind: { amount: 0.5, pitch: 1100, q: 0.5, gust: 1, pace: 0.8 },
  },
  roll: [0.9, 1, 0.6],
  // D4 F#4 A4 F#5 D5: up the full triad and home to the root (the moon's is D4 A4 D5 F#5).
  arrival: { notes: [10, 12, 13, 17, 15], root: 5 },
  score: {
    bpm: 96, meter: [4, 2], stations: [0, 2, 3], bars: [4, 8],
    follow: { speed: 1, run: 1, force: 1, weather: 0.4 },
    hold: { kind: 'strings', stack: [10, 12, 13, 15], cutoff: [600, 1800], drift: [18, 30] },
    // D2 (73 Hz), the sub; F#2 and A2 on the other stations, two and three degrees clear of it.
    pulse: { root: 0, hits: [2, 4], voice: { wave: 'sine', partials: CARRY, strike: 1.3, decay: 0.4 }, floor: 0.15 },
    arp: { root: 10, span: 8, fill: [0.35, 0.75], voice: { wave: 'triangle', partials: [{ ratio: 2, level: 0.2 }], decay: 0.25, swing: 0.4 } },
    lead: { range: [15, 22], rest: [1, 3], most: 5, voice: { wave: 'sine', partials: [{ ratio: 2, level: 0.3 }], decay: 0.6, echo: 0.2 } },
  },
};
