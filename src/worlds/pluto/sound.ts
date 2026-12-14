/**
 * The sound of Pluto: E, empty octaves, far away; a whisper of air; one long bell at a time,
 * rarely. The quietest bed of all (metered by the audio's engineer; nobody has heard it). The
 * whisper of air is also the geysers' voice: the pack pushes the bed's wind up as the rover
 * nears a blowing vent, and further while a plume has hold of it (pack/geysers.ts).
 *
 * The score (contract/score.ts): far. Two glass pipes an octave apart, the slowest tempo and
 * one low E a bar at the most (none at an easy pace): the only bass that trails into the
 * echo. No figure, no second melody, and its bass never leaves home. It follows a plume's
 * push in full. Reckoned, heard by nobody.
 */
import { CARRY } from '../../contract/score';
import type { WorldSoundDef } from '../../contract/sound';

export const SOUND: WorldSoundDef = {
  bed: {
    // E2 E3 B3 E4
    // Metered: still the quietest world, no longer under the motor on a laptop speaker.
    pad: { level: 0.7, cutoff: 520, chord: [1, 6, 9, 11], range: [6, 12] },
    bells: { range: [14, 21], rest: [14, 32], decay: 2.2, shine: 0.3, most: 1, level: 0.8 },
    wind: { amount: 0.12, pitch: 800, q: 3, gust: 0.6, pace: 0.5 },
  },
  roll: [1.25, 0.9, 1.1],
  // The derived figure is Mercury's an octave lower.
  arrival: { notes: [19, 16, 21], root: 1 },
  score: {
    // One station: `bars` is never drawn from.
    bpm: 42, meter: [4, 2], stations: [0], bars: [4, 8],
    follow: { speed: 0.6, run: 1, force: 1, weather: 0.8 },
    hold: { kind: 'glass', stack: [11, 16], cutoff: [400, 1200], drift: [40, 70], level: 0.8 },
    // E2 (82 Hz), the pad's root.
    pulse: { root: 1, hits: [0, 1], voice: { wave: 'sine', partials: CARRY, decay: 1.5, echo: 0.3 }, level: 0.7 },
    arp: null,
    lead: null,
  },
};
