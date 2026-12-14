/**
 * The sound of the black hole. The audio reader's starting values (valid on the scale, not yet
 * metered or heard): D at the bottom; a beating drone, the disc's rumble, sparse ticks; notes
 * that swell in instead of striking. The pack deepens the drone as the rover nears the hole
 * with `audio.loop('drone', …)`.
 *
 * THE SCORE (contract/score.ts): an organ and nothing else. Six pipes on D2, A2, D3 (the pad's
 * own three low notes), then E4, A4 and D5 (a ninth, a fifth and an octave: no third, so
 * neither major nor minor). It has no pulse, no figure and no melody, it is in no tempo, and
 * no field here could hold one: held, drawn voicings of the one scale over a pedal. It stands
 * in tune with the pad while the drone alone sinks under both. Reckoned, heard by nobody.
 *
 * IT SWELLS IN STOPS, and the six pairs of `stops` are set against what the pack feeds the
 * audio: the drone's level (pack/hole.ts: 0.6 × depth², and up to 0.4 more inside 46 m) and
 * the pull on a rover that is on its wheels (pack/layout.ts: 22000 / r², read by the score
 * through smoothstep(1.5, 14, …)). The energy is the greater of the two:
 *
 *   where                              feed   pull   energy  pipes whole
 *   the station, the pier, the rim     0      0      0       the pedal, at a third
 *   150 m                              0.04   0      0.04    D2
 *   126 m                              0.10   0      0.10    D2 A2, D3 half
 *   the Safe Line, 100 m               0.20   0.01   0.20    four: D2 A2 D3 E4
 *   60 m                               0.42   0.31   0.42    four, brighter
 *   50 m                               0.48   0.63   0.63    four, A4 beginning
 *   46 m                               0.51   0.80   0.80    five
 *   40 m, the edge at 34 m, the plunge 0.76+  1      1       six
 *   the tesseract (the drone at 0.55)  0.55   -      0.55    four: the fifth begins just above
 *
 * Between 0.2 and 0.56 no pipe opens: there the organ only brightens. Whoever changes the
 * pull or the drone's feed moves these six pairs (scripts/music.mjs, check 17, fails first).
 * On the two lower tiers four pipes stand (D2, D3, E4, D5), each with its own pair.
 */
import type { WorldSoundDef } from '../../contract/sound';

export const SOUND: WorldSoundDef = {
  bed: {
    // D2 A2 D3 B3
    pad: { level: 0.6, cutoff: 320, spread: 1.004, chord: [0, 3, 5, 9], range: [5, 11] },
    bells: { range: [9, 15], rest: [16, 34], attack: 0.7, decay: 2, shine: 0, most: 1, level: 0.7 },
    rumble: { level: 0.4, cutoff: 120, gust: 0.3 },
    drone: { degree: 0, level: 0.8, beat: 0.25, cutoff: 240 },
    crackle: { level: 0.25, pitch: 3000, rate: 2, ragged: 1, bySpeed: 0 },
  },
  roll: [0.7, 0.7, 0.2],
  // D5 F#4 B3 D3 D2: falling in.
  arrival: { notes: [15, 12, 9, 5, 0], root: 0 },
  score: {
    // No rhythm is ever played here: with no pulse, figure or melody the tempo and the metre place nothing.
    bpm: 40, meter: [4, 1], stations: [0], bars: [8, 8],
    follow: { speed: 0.2, run: 0.6, force: 1, weather: 1 },
    hold: {
      kind: 'organ', swell: 'stops', stack: [0, 3, 5, 11, 13, 15], cutoff: [300, 2400], drift: [18, 34],
      // Where each pipe begins to speak and where it is whole, by the energy: the table in the header.
      stops: [[0, 0.05], [0.02, 0.08], [0.05, 0.14], [0.1, 0.2], [0.56, 0.8], [0.8, 1]],
    },
    pulse: null, arp: null, lead: null,
  },
};
