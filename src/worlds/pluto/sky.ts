/**
 * The sky of Pluto: the blackest sky, crowded with stars, the sun only the brightest one, and
 * a huge grey moon that never moves, hanging low over the ice mountains north of the heart.
 * Neptune, the next world inward, hangs beside it; and the one thing further out, far off
 * and small, is the black hole.
 */
import type { WorldSkyDef } from '../../contract/sky';

/**
 * Where the big moon hangs: low, a little west of north, over the row of ice mountains (see
 * ground.ts) as seen from the station and from the heart. (In the east, 32 degrees from the
 * sun, it was an almost wholly dark disc; here it is well lit and gibbous.)
 */
const CHARON = [-20, 17] as const;

export const SKY: WorldSkyDef = {
  atmosphere: {
    molecular: [0.00008, 0.00024, 0.00065], aerosol: [0.00008, 0.00018, 0.0004],
    forward: 0.72, sunlight: 1.08, amount: 0.17,
  },
  grade: { exposure: 0.07, contrast: 0.15, saturation: 0.95, temperature: -0.017 },
  top: '#010206',
  mid: '#03050c',
  horizon: '#0c1424',
  rim: '#3f6fb0',
  rimAmount: 0.35,
  rimWidth: 0.012,
  sunGlow: '#d0d8f0',
  sunCore: [3, 3, 3.1],
  // Floored at four pixels and made up for with the corona: a real disc here would be one pixel.
  sunRadius: 0.15,
  corona: 0.9,
  coronaSize: 0.45,
  sunGlare: 4,
  stars: 1,
  starFade: 0.04,
  fogNear: 420,
  fogFar: 1700,
  sunColor: '#f2f6ff',
  sunIntensity: 2.6,
  fillSky: '#3a4a78',
  fillGround: '#b8a898',
  fillIntensity: 0.8,
  // Light off the big moon.
  shineColor: '#b8b0a8',
  shineIntensity: 0.35,
  shineFrom: CHARON,
  meteors: true,
  bodies: [
    {
      // Grey, with a red-brown cap at its north pole.
      body: { family: 'rock', ground: '#8a8a8c', dark: '#58585c', light: '#b4b4b8', pit: '#3c3c40', night: '#030304', pits: 0.9, caps: { color: '#7a4a3c', north: 0.8, south: 2 } },
      bearing: CHARON[0],
      elevation: CHARON[1],
      radius: 8,
    },
    // Neptune: low, left of the big moon and well clear of it, low enough to be in the driving camera's picture, which ends about 11 degrees up.
    // (Right of the moon, towards the sun, it would be half dark, and beside the rocket.)
    // Under the moon's left limb and lower than the other neighbours hang, so that it is in the
    // picture as the rover arrives: the moon itself stands mostly above that picture.
    { body: 'neptune', bearing: -31, elevation: 4.5, radius: 2.2 },
    // The black hole, small and far: behind the rover as it arrives, in the south-south-west,
    // low, with only stars about it. `radius` is its shadow's; its disc reaches 6.3 of them, a
    // little over two degrees, which is the size it is seen at (a shadow that size would carry a
    // disc wider than the moon). It is its own light, so it may hang where a world would be dark.
    // Tipped a little, as a far disc would be.
    { body: 'blackhole', bearing: -150, elevation: 7.0, radius: 0.35, roll: 24 },
  ],
  space: {
    family: 'rock',
    country: { offset: 37 }, // its own lie of the land, not the moon's
    ground: '#9a7460',
    dark: '#5e4238',
    light: '#d8c8b4',
    pit: '#4a342c',
    night: '#030304',
    pits: 0.6,
    heart: { color: '#ece6dc', size: 0.42 },
  },
};
