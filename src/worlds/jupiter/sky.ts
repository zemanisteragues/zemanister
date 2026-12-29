/**
 * The sky of Jupiter: pale butterscotch from the horizon up to a caramel zenith, a small sun,
 * four small moons, its two neighbours (Saturn with its rings, and Mars), and lightning. The
 * banded cloud sea below the horizon line and the Red Storm are built by the pack
 * (pack/weather.ts), not the sky. Six bodies: the cloud layer parts for exactly as many
 * (`CLEARINGS` in sky/bodies.ts).
 *
 * The light is soft: the sun is small and far, and what lies under the decks is bright cloud,
 * so nearly as much light comes up from below as down from the sky. With the first draft's
 * hard sun the cloud tops under the decks read as boulders with black bellies.
 */
import type { RockBodyDef, WorldSkyDef } from '../../contract/sky';

/** A small airless moon in `ground` over `dark`. */
function moon(ground: string, dark: string, light: string): RockBodyDef {
  return { family: 'rock', ground, dark, light, pit: dark, night: '#0a0806', pits: 0.6 };
}

export const SKY: WorldSkyDef = {
  atmosphere: {
    molecular: [0.175, 0.093, 0.038], aerosol: [0.18, 0.115, 0.065],
    forward: 0.57, sunlight: 2.35, amount: 0.37,
  },
  grade: { exposure: 0, contrast: 0.18, saturation: 1.035, temperature: 0.012 },
  // The zenith was nearly black-brown in the first draft; the brief asks for a pale sky.
  top: '#a5825a',
  mid: '#c9a878',
  horizon: '#d8bc8c',
  // Where the cloud sea has faded out, far off and far down: the haze over it, a shade deeper.
  below: '#c9a06a',
  sunGlow: '#fff0d8',
  sunCore: [2.2, 2.1, 1.9],
  sunRadius: 0.4,
  corona: 0.6,
  coronaSize: 0.6,
  sunGlare: 8,
  stars: 0.03,
  starCut: 2.6,
  fogNear: 70,
  fogFar: 800,
  sunColor: '#fff0d8',
  sunIntensity: 2.7,
  shadow: 0.72,
  fillSky: '#e2c8a2',
  fillGround: '#dcb07a',
  fillIntensity: 2.0,
  cloudCover: 0.3,
  cloudLit: '#e0d0b0',
  cloudShade: '#a88860',
  cloudStretch: 5,
  cloudDrift: [0.95, 0.05],
  // The sky flashes; the pack answers 'sky:flash' with the 'thunder' one-shot.
  lightning: true,
  bodies: [
    { body: moon('#d8c060', '#a08030', '#f0e090'), bearing: -62, elevation: 34, radius: 1.1, daylight: 0.6 },
    { body: moon('#d8d0c0', '#a89c88', '#f0ece0'), bearing: -30, elevation: 48, radius: 0.8, daylight: 0.6 },
    { body: moon('#9a9288', '#6a645c', '#c0b8ac'), bearing: 24, elevation: 40, radius: 1.0, daylight: 1 }, // on the sun's side: at 0.6 it was a dark disc in a tan sky
    { body: moon('#6e665e', '#48423c', '#94897c'), bearing: 58, elevation: 27, radius: 0.7, daylight: 1 },
    // Saturn: low in the north, left of the rocket and far under the moons, low enough to be in the driving camera's picture, which ends about 11 degrees up
    // (its rings reach about twice its radius). Lit as the two moons on this side of the sky are.
    { body: 'saturn', bearing: -19, elevation: 6.0, radius: 2.8, daylight: 0.45 },
    // Mars: low in the west, in the picture of whoever drives that way. (Mars is the nearer, but a
    // giant is a giant: Saturn is the larger.)
    { body: 'mars', bearing: -104, elevation: 6.8, radius: 1.8, daylight: 0.45 },
  ],
  space: {
    family: 'gas',
    deep: '#7a4a2a',
    mid: '#c08a54',
    bright: '#e8cfa0',
    pale: '#f6ead0',
    night: '#120a06',
    rim: '#f0d8b0',
    bands: 9,
    turbulence: 0.6,
    streaks: 0.5,
    storm: { color: '#c2452a', collar: '#7a3a22', size: 0.16, latitude: -0.35 },
    spin: 0.012,
  },
};
