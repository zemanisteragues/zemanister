/**
 * The sound of Jupiter: A low and wide over a 55 Hz sub; roaring bands and rumble; slow low
 * bells. Metered by the audio's engineer (bed peak -15.0 dB, RMS -30.8, two weather layers:
 * air and rumble); nobody has heard it.
 *
 * No scheduled thunder in the bed: this sky shows its lightning, and thunder must come with
 * the flash. The pack plays the 'thunder' one-shot a moment after each 'sky:flash', and
 * pushes the bed's rumble with nearness to the storm and its wind with the rover's speed
 * (pack/weather.ts).
 *
 * The score (contract/score.ts): heavy. A great slow drum on A1 (55 Hz, carried by the low
 * set: its top partial at 330 Hz), horns that open with the storm (it follows the weather in
 * full), a thin dark figure; no second melody. Its lowest pipe is the pad's own A2. The radio
 * is an instrument: while it is tuned the rhythm keeps out, and a fed tuning tone closes every
 * pipe from degree 9 up (the dial is the octave from D4). Reckoned, heard by nobody.
 */
import { CARRY_LOW } from '../../contract/score';
import type { WorldSoundDef } from '../../contract/sound';

export const SOUND: WorldSoundDef = {
  bed: {
    // A2 E3 D4 A4
    pad: { level: 0.9, cutoff: 480, chord: [3, 6, 10, 13], range: [6, 12] },
    bells: { range: [8, 14], rest: [10, 22], decay: 1.4, level: 0.8 },
    wind: { amount: 0.7, pitch: 300, q: 1.1, gust: 1.2, pace: 0.6 },
    rumble: { level: 0.7, cutoff: 150, gust: 0.7 },
  },
  roll: [1.15, 0.8, 0.3],
  score: {
    bpm: 54, meter: [4, 2], stations: [0, 3], bars: [3, 6],
    follow: { speed: 0.7, run: 1, force: 0.8, weather: 1 },
    hold: { kind: 'brass', stack: [3, 10, 13, 15], cutoff: [240, 1200], drift: [20, 36], level: 1.1 },
    pulse: { root: -2, hits: [1, 2], voice: { wave: 'sine', partials: CARRY_LOW, strike: 1.4, decay: 1.2 }, level: 1.1 },
    arp: { root: 8, span: 6, fill: [0.15, 0.35], voice: { wave: 'sawtooth', bright: [3, 1], decay: 0.5, swing: 0.6 }, level: 0.6 },
    lead: null,
    yield: ['jupiter.radio'],
  },
};
