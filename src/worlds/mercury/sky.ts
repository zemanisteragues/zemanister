/**
 * Mercury's sky: black, full of stars, and the biggest sun on the site (the sun's direction is
 * the same on every world; only its size is Mercury's). The light is the low, hard light of
 * the hour round sunrise: a sun strong enough to cut black shadows, over ground that the
 * world's 'night-side' paints dark west of the dawn line. The fill is kept up so that what
 * stands in those shadows (a signboard's far face, a tent's door) can still be read.
 *
 * Its two neighbours hang in the north-west and the west, across the sky from the sun: Venus
 * and the Earth, each more than half lit, their night sides dark against the stars.
 */
import type { WorldSkyDef } from '../../contract/sky';

export const SKY: WorldSkyDef = {
  grade: { exposure: -0.075, contrast: 0.22, saturation: 0.94, temperature: 0.017 },
  top: '#020203',
  mid: '#040404',
  horizon: '#16120e',
  sunGlow: '#ffd9a0',
  sunCore: [2.0, 1.9, 1.66],
  sunRadius: 5.4,
  warmth: 0.3,
  corona: 1,
  coronaSize: 1.2, // at 2.5 the glow turned the whole sun-side of a black sky tan
  sunGlare: 22,
  stars: 0.8,
  starFade: 0.05,
  fogNear: 500,
  fogFar: 1700,
  sunColor: '#fff3df',
  sunIntensity: 4.2,
  shadow: 1,
  fillSky: '#3a342c',
  fillGround: '#9a8a74',
  fillIntensity: 1.0,
  meteors: true,
  bodies: [
    // Venus, the nearer and so the larger: low in the north, left of the rocket as the rover
    // arrives, low enough to be in the driving camera's picture, which ends about 11 degrees up.
    { body: 'venus', bearing: -26, elevation: 6.6, radius: 2.2 },
    // The Earth: low in the west, in the picture of whoever drives that way. No further south, or
    // it would be less than half lit.
    { body: 'earth', bearing: -110, elevation: 6.8, radius: 1.8 },
  ],
  space: {
    family: 'rock',
    country: { offset: 23 }, // its own lie of the land, not the moon's
    ground: '#8c8378',
    dark: '#5a544c',
    light: '#b8ad9c',
    pit: '#3e3a35',
    night: '#060505',
    facetTilt: 0.42,
    pits: 1,
  },
};
