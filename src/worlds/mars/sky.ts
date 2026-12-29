/**
 * The sky of Mars: a dusty day, tawny overhead and pale at the horizon, a small sun in a pale
 * glare, thin streaks of high ice cloud and two small moons low in the north.
 *
 * Its two neighbours hang above the moons: the Earth, blue against the dust, and Jupiter.
 * (The Earth is the nearer, but a giant is a giant: Jupiter is the larger of the two.)
 */
import type { WorldSkyDef } from '../../contract/sky';
import { HOME_PLANET } from '../layout';
import { PALETTE } from '../palette';

/** The two moons' colour: '#fff3e4' x 0.86, in linear light. */
const MOON_ROCK = [0.86, 0.7707916438998828, 0.6672071077488755] as const;

export const SKY: WorldSkyDef = {
  atmosphere: {
    molecular: [0.061, 0.027, 0.013], aerosol: [0.115, 0.061, 0.03],
    forward: 0.69, sunlight: 2.25, amount: 0.47,
  },
  grade: { exposure: 0.02, contrast: 0.19, saturation: 1.055, temperature: 0.014 },
  // A dusty day: tawny overhead, butterscotch a third of the way up, pale at the horizon.
  top: '#8a5a3c',
  mid: '#c08c5e',
  // What the terrain fades the far rim of Mars to (its ground's `horizon`): the sky and the haze meet it exactly.
  horizon: '#d9b38f',
  // The dust scatters the sunlight forward: a pale glare around a small sun, not an orange one.
  sunGlow: '#ffe9cf',
  // (1, 0.95, 0.86) x 2.3.
  sunCore: [2.3, 2.1849999999999996, 1.9779999999999998],
  sunRadius: 1.4,
  warmth: 0.05,
  corona: 0.5,
  // The moon's tint, at no strength: only a blend towards the moon's look ever shows it.
  bandHaze: [0.30912762526511706, 0.4313544007245369, 0.8683861370836586],
  bandHazeAmount: 0,
  // By day only the brightest few show, faintly, high up where the sky is darkest.
  stars: 0.014,
  starFade: 0.6,
  sphere: 0,
  // Dust in the air from close by: the far rim is all but gone.
  fogNear: 55,
  fogFar: 480,
  sunColor: '#fff0dc',
  sunIntensity: 3.6,
  // The dusty sky lights the shadows up.
  shadow: 0.86,
  cloudCover: 0.09,
  cloudShade: '#bc9276',
  cloudLit: '#fff0db',
  cloudStretch: 4,
  cloudScale: 1.5,
  cloudDrift: [0.8, 0.25],
  fillSky: '#e9b98e',
  fillGround: '#c0764c',
  fillIntensity: 1.2,
  // No planet here: a soft orange bounce off the dust, from the side away from the sun.
  shineColor: '#ffa46e',
  shineIntensity: 0.3,
  shineFrom: [HOME_PLANET.bearing, HOME_PLANET.elevation],
  // Pale dust against a pale sky ('#ffdcb8' x 0.3): kept low, or the motes read as sparks.
  moteColor: [0.3, 0.21470805015017164, 0.14379605492740205],
  motes: 1,
  meteors: false,
  // The two moons first: low in the north, so both are in the picture on the drive out of the base without tilting the camera.
  bodies: [
    { body: { family: 'lump', color: MOON_ROCK, stretch: [1.28, 0.9, 1.0], spin: 0.021, seed: 7 }, bearing: -8, elevation: 10.5, radius: 0.95, daylight: 1 },
    { body: { family: 'lump', color: MOON_ROCK, stretch: [1.0, 0.8, 1.2], spin: -0.034, seed: 19 }, bearing: 12, elevation: 7.5, radius: 0.5, daylight: 1 },
    // The Earth: left of the larger moon and well clear of it, on the drive out of the base,
    // low enough to be in the driving camera's picture, which ends about 11 degrees up. A day sky: its lit side only.
    { body: 'earth', bearing: -28, elevation: 6.6, radius: 2.0, daylight: 0.5 },
    // Jupiter: low in the west, in the picture of whoever drives that way.
    { body: 'jupiter', bearing: -94, elevation: 5.8, radius: 2.8, daylight: 0.5 },
  ],
  // Mars from space, with the colours and the features its from-space shader has today.
  space: {
    family: 'rock',
    ground: '#b4674a',
    dark: '#6a3828',
    light: '#d08a64',
    // Crater floors are the dark rock x 0.8.
    pit: [0.115302776678545, 0.031636988216423384, 0.016975208297073798],
    night: '#150b0c',
    facetTilt: 0.26,
    pits: 0.75,
    // The lie of its dark and pale country, as its from-space shader always had it.
    country: { scale: 1.9, offset: 3, dark: [0.36, 0.48], pale: [0.55, 0.66], paleAmount: 1 },
    sand: { color: PALETTE.sand, amount: 0.55 },
    canyon: 0.85,
    // hull blended 12 % towards sand, in linear light. The north cap is tipped towards the camera.
    caps: { color: [0.8690234620983249, 0.8106114879521222, 0.8641280036425694], north: 0.875, south: 0.94 },
    // Dusty air seen edge-on: the limb pales, most on the sunlit side.
    air: { color: '#d9b38f', amount: 0.75 },
  },
};
