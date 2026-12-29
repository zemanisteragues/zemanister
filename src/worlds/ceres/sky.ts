/**
 * The sky of Ceres: black and full of stars, a small bright sun, the asteroid belt as a faint
 * band of light, and its two neighbours: Jupiter, large from here, and Mars. (Mars is the
 * nearer, but a giant is a giant: Jupiter is the larger of the two.)
 */
import type { WorldSkyDef } from '../../contract/sky';

export const SKY: WorldSkyDef = {
  grade: { exposure: 0.045, contrast: 0.17, saturation: 0.98, temperature: -0.007 },
  top: '#02040a',
  mid: '#050914',
  horizon: '#0b1220',
  rim: '#6fb4e6',
  rimAmount: 0.3,
  rimWidth: 0.012,
  sunGlow: '#e8f0ff',
  sunCore: [3, 3, 3],
  sunRadius: 0.3,
  corona: 0.8,
  coronaSize: 0.4,
  sunGlare: 3.5,
  stars: 1,
  // The asteroid belt: a faint band of light along the star band.
  bandHaze: '#9fb0d0',
  bandHazeAmount: 0.16,
  starFade: 0.04,
  fogNear: 420,
  fogFar: 1700,
  sunColor: '#f6f8ff',
  sunIntensity: 2.9,
  fillSky: '#44588a',
  fillGround: '#b4bcc8',
  fillIntensity: 0.9,
  meteors: true,
  bodies: [
    // Jupiter: low in the north, left of the ship on the pad as the rover arrives, low enough to be in the driving camera's picture, which ends about 11 degrees up.
    { body: 'jupiter', bearing: -16, elevation: 5.8, radius: 3.0 },
    // Mars: low in the west-south-west, in the picture of whoever drives that way, as far round as
    // it still shows more than half a lit face.
    { body: 'mars', bearing: -120, elevation: 6.6, radius: 2.0 },
  ],
  space: {
    family: 'rock',
    country: { offset: 91 },
    ground: '#8a8c96',
    dark: '#565862',
    light: '#c4c8d2',
    pit: '#3e404a',
    night: '#030304',
    pits: 0.8,
  },
};
