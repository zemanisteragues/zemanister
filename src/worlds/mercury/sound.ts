/**
 * Mercury's sound: hollow fourths and fifths over B, bright and dry; no air; sparse
 * radiation ticks. Metered by the sound's tester (bed peak -21.8 dB, about two ticks a
 * second); nobody has heard it. Left as the tester set it.
 *
 * The score (contract/score.ts): brittle and quick. Glass fourths over the pad, a short dry B
 * that goes from one hit a bar to three, a quick glass figure; no second melody. Reckoned,
 * heard by nobody.
 */
import type { WorldSoundDef } from '../../contract/sound';

export const SOUND: WorldSoundDef = {
  bed: {
    // B3 F#4 B4 E5: the one root no other world uses. On E it could not be told from Uranus
    // by level, partials or centre (metered by the sound's tester; rendered, not heard).
    pad: { level: 0.7, cutoff: 980, q: 0.6, chord: [9, 12, 16, 19], range: [10, 17] },
    bells: { range: [15, 22], rest: [6, 14], decay: 0.7, shine: 0.35, level: 0.9 },
    crackle: { level: 0.35, pitch: 6500, rate: 3, ragged: 0.8, bySpeed: 0 },
  },
  roll: [1.1, 0.95, 1.0],
  // Kept as they were on E, so the landing figure and the port's chime did not move with the pad.
  arrival: { notes: [11, 14, 16, 18], root: 6 },
  home: 16,
  score: {
    bpm: 104, meter: [4, 2], stations: [0, 3], bars: [4, 8],
    follow: { speed: 1, run: 1, force: 0.3, weather: 0 },
    hold: { kind: 'glass', stack: [14, 17, 19], cutoff: [900, 2600], drift: [16, 28] },
    // B2 (123 Hz), the sub: a sine at three times it (370 Hz) is what a small speaker plays of it.
    pulse: { root: 4, hits: [1, 3], voice: { wave: 'triangle', partials: [{ ratio: 3, level: 0.3 }], bright: [3, 1], decay: 0.12 }, level: 0.7 },
    arp: { root: 14, span: 8, fill: [0.3, 0.7], voice: { wave: 'sine', partials: [{ ratio: 2, level: 0.35 }], decay: 0.22, swing: 0.5 } },
    lead: null,
  },
};
