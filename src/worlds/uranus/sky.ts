/**
 * The sky of Uranus: a blank mint-cyan haze, a few pale clouds and a small pale sun. Seen from
 * the ground on high and low quality and left as the sky reader set it: it is what the brief asks.
 * The planet's thin rings, standing straight up out of the horizon and over the whole sky,
 * are not the sky's: the pack builds them as far geometry (pack/arch.ts), in this haze's
 * colour where they meet the horizon.
 *
 * That arch goes over the north-east, the east and the south-east. The two neighbours,
 * Saturn and Neptune, hang in the other half of the sky, which is also the half away from
 * the sun: day moons, their lit sides only, the few clouds parting round them.
 */
import type { WorldSkyDef } from '../../contract/sky';

export const SKY: WorldSkyDef = {
  atmosphere: {
    molecular: [0.055, 0.19, 0.21], aerosol: [0.065, 0.13, 0.135],
    forward: 0.61, sunlight: 2.25, amount: 0.43,
  },
  grade: { exposure: -0.03, contrast: 0.17, saturation: 1.04, temperature: -0.011 },
  top: '#2f6f78',
  mid: '#6fb0b0',
  horizon: '#bfe0d8',
  sunGlow: '#e0f6f6',
  sunCore: [1.8, 1.9, 1.9],
  sunRadius: 0.15,
  coronaSize: 0.4,
  sunGlare: 5,
  stars: 0.02,
  starCut: 3,
  fogNear: 50,
  fogFar: 600,
  sunColor: '#eafcff',
  sunIntensity: 2.6,
  shadow: 0.6,
  fillSky: '#a8e0e0',
  fillGround: '#6fb0b0',
  fillIntensity: 1.6,
  cloudCover: 0.15,
  cloudLit: '#d0e0dc',
  cloudShade: '#8fc0c0',
  cloudDrift: [-0.46, 0.16],
  bodies: [
    // Saturn, the nearer neighbour and so the larger: low in the north, left of the rocket and well
    // clear of the arch's near leg, low enough to be in the driving camera's picture, which ends about 11 degrees up.
    { body: 'saturn', bearing: -23, elevation: 5.8, radius: 3.0, daylight: 0.5 },
    // Neptune: low and due west, across the sky from the arch, deep blue on the mint.
    { body: 'neptune', bearing: -88, elevation: 6.3, radius: 2.4, daylight: 0.5 },
  ],
  space: {
    family: 'gas',
    deep: '#5fa8a8',
    mid: '#8fd0cc',
    bright: '#bfeee6',
    pale: '#e0faf4',
    night: '#061010',
    rim: '#d0f6f0',
    bands: 2,
    turbulence: 0.08,
    streaks: 0.05,
    // Thin and dark, and almost face-on: the planet lies on its side.
    rings: { inner: 1.6, outer: 2.0, color: '#9fc0c0', opacity: 0.35, open: 80 },
    axis: 97.8,
  },
};
