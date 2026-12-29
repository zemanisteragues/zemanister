/**
 * The sky of Saturn's rings: black with stars all round, below as well (there is no ground
 * under the rings), a small sun, and the planet's glow on everything.
 *
 * The planet itself is NOT a body in this sky: it is a real globe at the world's centre, built
 * by the pack, and so are the rings on the far side of it. So the sky paints no band on the
 * horizon: the first draft's pale rim read as a haze behind the globe, on a world with no air.
 * Titan hangs here, and the two neighbours: Jupiter beside the globe and Uranus in the west.
 *
 * The globe is real and the sky is not: from the raft it stands 32 degrees high and as wide
 * to either side of north, and it hides whatever hangs behind it from wherever the rover is
 * on the ring. The bodies are placed for the raft, where the visitor arrives.
 */
import type { WorldSkyDef } from '../../contract/sky';

export const SKY: WorldSkyDef = {
  grade: { exposure: 0.015, contrast: 0.17, saturation: 1.03, temperature: 0.008 },
  top: '#020309',
  mid: '#04050c',
  horizon: '#0c0b0a',
  sunGlow: '#fff2dc',
  sunCore: [2.6, 2.5, 2.3],
  sunRadius: 0.22,
  coronaSize: 0.5,
  sunGlare: 6,
  stars: 1,
  sphere: 1,
  fogNear: 500,
  fogFar: 1700,
  sunColor: '#fff6ea',
  sunIntensity: 3.4,
  fillSky: '#3a3448',
  fillGround: '#b8a888',
  fillIntensity: 0.8,
  // Light off the planet: it stands to the north of the station, low.
  shineColor: '#e8d8a8',
  shineIntensity: 0.6,
  shineFrom: [0, 20],
  meteors: true,
  bodies: [
    {
      // Titan: a small orange moon wrapped in haze.
      body: { family: 'rock', ground: '#d0a050', dark: '#9a7030', light: '#e8c070', pit: '#9a7030', night: '#0c0804', pits: 0, air: { color: '#f0c070', amount: 0.9, glow: 0.3 } },
      // West of north: at bearing 140 it stood 21 degrees from the sun and showed as a dark disc.
      bearing: -40,
      elevation: 32,
      radius: 0.8,
    },
    // Jupiter, the nearer neighbour and so the larger: far under Titan and left of the globe, well
    // clear of its limb, low enough to be in the driving camera's picture, which ends about 11 degrees up. No nearer north: the globe fills the
    // sky there, and is the whole of the picture as the rover arrives.
    { body: 'jupiter', bearing: -48, elevation: 5.8, radius: 3.0 },
    // Uranus, face-on in its thin rings (they reach twice its radius): low in the west, away from
    // the globe, in the picture of whoever drives that way.
    { body: 'uranus', bearing: -100, elevation: 6.3, radius: 2.4 },
  ],
  space: {
    family: 'gas',
    deep: '#8a6e3e',
    mid: '#c8ac70',
    bright: '#e8d6a2',
    pale: '#f6ecc8',
    night: '#0e0b06',
    rim: '#f0e2b8',
    bands: 7,
    turbulence: 0.25,
    streaks: 0.2,
    rings: { inner: 1.36, outer: 2.05, color: '#d8c8a0', gap: [1.47, 1.53], opacity: 0.8, open: 18 },
    axis: 26.7,
  },
};
