/**
 * The sky of Venus: a thick amber overcast with no sun disc and no stars, haze from 10 m to
 * 170 m, and silent lightning that lights the whole ceiling now and then (the pack shows the
 * volcano's summit through the haze for the length of each stroke: pack/weather.ts).
 *
 * The cloud's two tones are kept close: further apart the ceiling read as three-tone blotches.
 *
 * Its two neighbours, the Earth and Mercury, are seen through the cloud. The layer
 * drifts slowly enough to part round every body of its sky
 * (sky/clouds.ts), so each hangs in a ragged clearing of its own, some 25 degrees across, on
 * the amber of the sky behind. As in any day sky only their lit sides show.
 */
import type { WorldSkyDef } from '../../contract/sky';

export const SKY: WorldSkyDef = {
  atmosphere: {
    molecular: [0.32, 0.19, 0.036], aerosol: [0.32, 0.18, 0.05],
    forward: 0.36, sunlight: 2.05, amount: 0.33,
  },
  grade: { exposure: -0.065, contrast: 0.17, saturation: 0.96, temperature: 0.019 },
  top: '#9c7a2a',
  mid: '#c39a3a',
  horizon: '#dcc06a',
  sunGlow: '#ffe2a0',
  sunCore: [1.2, 1.05, 0.7],
  // No disc: a broad smudge of glare where the sun is.
  sunRadius: 0,
  warmth: 0.35,
  corona: 0.5,
  coronaSize: 7,
  stars: 0,
  fogNear: 10,
  fogFar: 170,
  sunColor: '#ffd48a',
  sunIntensity: 1.3,
  shadow: 0.2,
  fillSky: '#f0cf7a',
  fillGround: '#b0702e',
  fillIntensity: 2.1,
  // The lava's glow on whatever faces it.
  shineColor: '#ff8a3a',
  shineIntensity: 0.35,
  moteColor: '#d8b070',
  motes: 1,
  cloudCover: 0.6,
  cloudLit: '#d6b862',
  cloudShade: '#bb9a48',
  cloudDrift: [0.42, -0.2],
  // Silent: nobody answers 'sky:flash' with thunder here.
  lightning: true,
  bloomStrength: 0.6,
  bodies: [
    // The Earth, the nearer and so the larger: low in the north, left of the rocket and of the
    // volcano behind it, low enough to be in the driving camera's picture, which ends about 11 degrees up.
    { body: 'earth', bearing: -21, elevation: 6.6, radius: 2.2, daylight: 0.5 },
    // Mercury: in the west-north-west, where the sky is furthest from the sun's glare (122 degrees)
    // and a small grey world is lit the most.
    // Low, as the Earth is: in the picture of whoever drives west.
    { body: 'mercury', bearing: -76, elevation: 7.0, radius: 1.5, daylight: 0.5 },
  ],
  space: {
    family: 'rock',
    ground: '#c9a04a',
    dark: '#8a6a2e',
    light: '#e6c878',
    pit: '#6a5022',
    night: '#1a1206',
    pits: 0,
    clouds: { color: '#f0dc9a', cover: 0.9 },
    air: { color: '#f2d890', amount: 0.9, glow: 0.3 },
  },
};
