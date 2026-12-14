/**
 * The sound of Neptune: F#, dark; a gale; ice needles on the hull.
 *
 * The bed's own wind is what is heard in the Lee, behind the wall: steady, with shallow gusts
 * of its own (at the starting depth of 1.4 it died to nothing every few seconds, which a gale
 * that never drops does not). Out on the pier the pack adds to it with
 * `audio.loop('wind', …)`, and more in every gust that runs down the pier.
 *
 * The score (contract/score.ts): driven. The bass is the gale: it follows the wind the pack
 * feeds and the push on the rover in full, four hits a bar and eighths when it blows; strings
 * over the pad's own F#2, a short figure, and a second melody that walks along the landing
 * figure's fall and climb (B5 D5 F#4 D5 F#5). Reckoned, heard by nobody.
 */
import type { WorldSoundDef } from '../../contract/sound';

export const SOUND: WorldSoundDef = {
  bed: {
    // F#3 D4 A4 B4
    pad: { level: 0.75, cutoff: 500, chord: [7, 10, 13, 14], range: [8, 13] },
    bells: { range: [10, 16], rest: [12, 26], decay: 1.2, level: 0.7 },
    wind: { amount: 0.5, pitch: 520, q: 3, gust: 0.45, pace: 1.4 },
    crackle: { level: 0.3, pitch: 5200, rate: 20, bySpeed: 0.5 },
  },
  roll: [1.15, 0.8, 0.3],
  // A fall and a climb back: the derived figure is Venus's an octave up, root included.
  arrival: { notes: [19, 15, 12, 15, 17], root: 7 },
  score: {
    bpm: 116, meter: [4, 2], stations: [0, 2], bars: [4, 8],
    follow: { speed: 0.6, run: 1, force: 1, weather: 1 },
    // Its lowest pipe is F#2: the pad's sub.
    hold: { kind: 'strings', stack: [2, 12, 15, 17], cutoff: [300, 1300], drift: [14, 24] },
    // F#2 (92 Hz): a triangle at three times it (277 Hz) is what a small speaker plays of it.
    pulse: { root: 2, hits: [4, 8], voice: { wave: 'sawtooth', partials: [{ ratio: 3, level: 0.3, wave: 'triangle' }], bright: [2.5, 1], q: 1.2, decay: 0.14 }, level: 0.8 },
    arp: { root: 12, span: 6, fill: [0.3, 0.6], voice: { wave: 'triangle', decay: 0.18, swing: 0.5 }, level: 0.7 },
    lead: { range: [12, 17], rest: [2, 5], most: 3, voice: { wave: 'triangle', attack: 0.02, decay: 0.5 }, level: 0.7 },
  },
};
