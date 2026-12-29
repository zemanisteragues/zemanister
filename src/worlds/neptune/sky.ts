/**
 * The sky of Neptune: the deepest blue on the site, lit like dusk, the sun only the brightest
 * star, and long white streak clouds tearing past the same way always (down the pier, +Z).
 * Under the decks the dome is the planet's own dark blue, so the pier reads against it from
 * above and a look over a rail is a look down.
 *
 * Triton hangs here, and the two neighbours, Uranus and Pluto. The cloud does not part for
 * them: a layer on the move parts for nothing (sky/clouds.ts), so the streaks cross them and
 * they show between one streak and the next, as Triton does. (It stands still for a visitor
 * who asked for reduced motion, and parts round all three.)
 */
import type { WorldSkyDef } from '../../contract/sky';

export const SKY: WorldSkyDef = {
  atmosphere: {
    molecular: [0.011, 0.06, 0.235], aerosol: [0.01, 0.024, 0.053],
    forward: 0.69, sunlight: 1.65, amount: 0.44,
  },
  grade: { exposure: 0.035, contrast: 0.18, saturation: 1.08, temperature: -0.014 },
  top: '#0b1f6a',
  mid: '#1f4fb0',
  horizon: '#7fa8e0',
  // Under the decks: the planet's own blue, far darker than the haze on the horizon.
  below: '#16348f',
  sunGlow: '#d8e0f0',
  sunCore: [2.0, 2.1, 2.3],
  sunRadius: 0.15,
  coronaSize: 0.35,
  sunGlare: 4,
  stars: 0.04,
  starCut: 3,
  fogNear: 45,
  fogFar: 520,
  sunColor: '#e8f0ff',
  sunIntensity: 2.4,
  shadow: 0.6,
  fillSky: '#6f98e0',
  fillGround: '#2f5fb0',
  fillIntensity: 1.7,
  cloudCover: 0.3,
  cloudLit: '#d0d8e0',
  cloudShade: '#7f98c8',
  cloudStretch: 4, // at 7 the streaks read as straight-edged slabs overhead
  cloudDrift: [0, 16],
  // Ice needles on the wind.
  moteColor: '#c8d8f0',
  motes: 1,
  moteDrift: [0.4, 0.1, 3],
  bodies: [
    {
      // Triton: a small pale moon.
      body: { family: 'rock', ground: '#c8b8b0', dark: '#8f8480', light: '#e6dcd6', pit: '#8f8480', night: '#04050c', pits: 0.4, caps: { color: '#e0c8c0', north: 2, south: 0.3 } },
      bearing: -40,
      elevation: 30,
      radius: 1.6,
      daylight: 0.5,
    },
    // Uranus, face-on in its thin rings (they reach twice its radius): low in the north, left of
    // the rocket and down the pier, far under Triton, low enough to be in the driving camera's picture, which ends about 11 degrees up. Lit as Triton is.
    { body: 'uranus', bearing: -20, elevation: 6.3, radius: 2.6, daylight: 0.4 },
    // Pluto: low in the west for whoever turns round, where the dusk is furthest from the sun (126
    // degrees). (Pluto may be the nearer, but a giant is a giant: Uranus is the larger.)
    { body: 'pluto', bearing: -78, elevation: 7.0, radius: 1.5, daylight: 0.4 },
  ],
  space: {
    family: 'gas',
    deep: '#12308a',
    mid: '#2f5fd0',
    bright: '#6f98f0',
    pale: '#cfe0ff',
    night: '#03061a',
    rim: '#8fb4ff',
    bands: 4,
    turbulence: 0.4,
    streaks: 0.7,
    storm: { color: '#0c1f5c', collar: '#dfe8ff', size: 0.12, latitude: -0.3 },
    axis: 28.3,
  },
};
