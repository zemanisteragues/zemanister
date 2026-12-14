/**
 * The sound of Venus: F# low, dark and restless; pressure rumble, a hiss, spitting crackle;
 * one dull swelling bell now and then. The pack swells the rumble near lava and lets the hiss
 * gust a little (pack/weather.ts).
 *
 * The crackle is pitched well under the hiss (900 Hz against a band round 2800): at the first
 * draft's 1500 Hz the audio's meter could not tell the two apart. Not heard by anyone yet.
 *
 * The score (contract/score.ts): heavy and uneasy. Dark strings whose low-pass starts at
 * 260 Hz, and thuds on F# that do not keep time (two in five land a step late: pressure does
 * not). No figure and no second melody. It follows the pack's rumble and hiss nearly as much
 * as the driving. Reckoned, heard by nobody.
 */
import { CARRY } from '../../contract/score';
import type { WorldSoundDef } from '../../contract/sound';

export const SOUND: WorldSoundDef = {
  bed: {
    // F#2 D3 A3 E4
    pad: { level: 0.85, cutoff: 400, spread: 1.003, chord: [2, 5, 8, 11], range: [6, 11] },
    bells: { range: [7, 12], rest: [18, 40], attack: 0.4, decay: 1.5, shine: 0, most: 1, level: 0.7 },
    wind: { amount: 0.45, pitch: 2800, q: 0.7, gust: 0.35, pace: 0.6 },
    rumble: { level: 0.6, cutoff: 220, gust: 0.6 },
    crackle: { level: 0.55, pitch: 900, rate: 4, ragged: 1, bySpeed: 0 },
  },
  roll: [0.75, 1.2, 0.8],
  score: {
    bpm: 50, meter: [4, 2], stations: [0, 3], bars: [3, 6],
    follow: { speed: 0.7, run: 1, force: 0.6, weather: 0.8 },
    hold: { kind: 'strings', stack: [10, 12, 15], cutoff: [260, 700], drift: [12, 22] },
    // F#2 (92 Hz), the pad's root; D3 on the other station, its second voice.
    pulse: { root: 2, hits: [1, 2], loose: 0.4, voice: { wave: 'sine', partials: CARRY, strike: 1.6, decay: 0.7 } },
    arp: null,
    lead: null,
  },
};
