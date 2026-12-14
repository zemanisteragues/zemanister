/**
 * The moon's sound: an open D with an added ninth (D3, A3, E4, F#4) over a D2 sub, bells
 * E4 … B5, no air. Moved here from the audio's own tables, value for value: the sub (0) and
 * the arrival figure ([10, 13, 15, 17] over 5) follow from the chord's root by the defaults.
 *
 * The score (contract/score.ts): spare. Open fifths an octave over the pad (D4 A4 D5 A5), one
 * low D a bar from a steady drive, then two; a sparse plucked figure from a fast one; no second
 * melody (the bells are this world's). The garden is an instrument: the rhythm keeps out of
 * it, and out of its echo game. Reckoned, heard by nobody.
 */
import { CARRY } from '../../contract/score';
import type { WorldSoundDef } from '../../contract/sound';

export const SOUND: WorldSoundDef = {
  bed: {
    pad: { level: 1, cutoff: 760, chord: [5, 8, 11, 12], range: [7, 13] },
    bells: { range: [11, 19], rest: [4.5, 11] },
  },
  roll: [1, 1, 1],
  // A4: the landing pad's chime is the home chord, A4 D5 F#5.
  home: 13,
  score: {
    bpm: 60, meter: [4, 2], stations: [0, 3], bars: [4, 8],
    follow: { speed: 1, run: 1, force: 0.5, weather: 0 },
    hold: { kind: 'strings', stack: [10, 13, 15, 18], cutoff: [500, 1400], drift: [24, 40] },
    // D2, and A2 on the other station: the sub, and three degrees clear of it and of the pad's root.
    pulse: { root: 0, hits: [1, 2], voice: { wave: 'sine', partials: CARRY, strike: 1.3, attack: 0.008, decay: 0.9 } },
    arp: { root: 10, span: 6, fill: [0.2, 0.45], voice: { wave: 'triangle', bright: [6, 1.5], attack: 0.004, decay: 0.35, swing: 0.35 }, level: 0.8 },
    lead: null,
    yield: ['garden.echo'], quiet: ['garden'],
  },
};
