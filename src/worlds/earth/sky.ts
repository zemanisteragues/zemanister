/**
 * The sky of Earth: a blue day sky with one layer of fat white clouds, and the Moon pale in
 * the daylight. (The one tiny light blinking on it, the outpost, is the pack's: see
 * pack/shoreline.ts.) The clouds drift slowly and part around the Moon
 * to keep its light visible. They part around the two neighbours as
 * well, Venus and Mars, which are day moons too: smaller than the Moon, lit sides only. And
 * round the Wheel, the ring station that keeps station by the Moon, hung small beside it.
 */
import type { WorldSkyDef } from '../../contract/sky';

export const SKY: WorldSkyDef = {
  atmosphere: {
    molecular: [0.032, 0.105, 0.29], aerosol: [0.018, 0.017, 0.016],
    forward: 0.76, sunlight: 2.85, amount: 0.66,
  },
  grade: { exposure: -0.055, contrast: 0.21, saturation: 1.09, temperature: -0.006 },
  top: '#1f5fbf',
  mid: '#4f93df',
  horizon: '#b4d6e0',
  sunGlow: '#fff2d8',
  sunCore: [2.4, 2.3, 2.1],
  sunRadius: 2.1,
  warmth: 0.1,
  corona: 0.45,
  stars: 0,
  fogNear: 38,
  fogFar: 580,
  sunColor: '#fff4e2',
  sunIntensity: 4.2,
  shadow: 0.9,
  fillSky: '#a8c8ff',
  fillGround: '#7f9a62',
  fillIntensity: 1.3,
  cloudCover: 0.42,
  cloudLit: '#fff5e9',
  cloudShade: '#8299b9',
  cloudDrift: [1.35, 0.45],
  // Bright sky: holograms over it must not wash to white.
  bloomThreshold: 1.05,
  bloomStrength: 0.7,
  bodies: [
    // The Moon, high in the north-west, away from the sun: only its lit side shows against the blue.
    { body: 'moon', bearing: -50, elevation: 38, radius: 2.4, daylight: 1 },
    // Venus, the nearer neighbour and so the larger: low in the north, left of the rocket and far
    // under the Moon, low enough to be in the driving camera's picture, which ends about 11 degrees up.
    { body: 'venus', bearing: -17, elevation: 6.6, radius: 2.0, daylight: 0.5 },
    // Mars: low in the west, in the picture of whoever drives that way, as far south as it still
    // shows more than half a lit face.
    { body: 'mars', bearing: -116, elevation: 7.0, radius: 1.6, daylight: 0.5 },
    // The Wheel, small, west of the Moon and a little under it: it keeps station a sixth of the
    // Moon's orbit behind the Moon. A ring opened towards the island, its lit side only.
    { body: 'wheel', bearing: -74, elevation: 29, radius: 0.9, daylight: 1 },
  ],
  // The Earth from space, and in the Moon's sky.
  space: {
    family: 'rock',
    country: { offset: 12 }, // its own continents, not the moon's
    ground: '#4f8a48',
    dark: '#2f5a34',
    light: '#c8b98a',
    pit: '#3a6038',
    night: '#04060c',
    pits: 0,
    sea: { level: 0.55, deep: '#123a7a', shallow: '#2f7fc0' },
    clouds: { color: '#e0e4e8', cover: 0.45 },
    caps: { color: '#e0e4e8', north: 0.9, south: 0.86 },
    air: { color: '#72bcff', amount: 0.87, glow: 0.72 },
    // One turn in about twenty minutes, as the home planet in the Moon's sky turned.
    spin: 0.0052,
  },
};
