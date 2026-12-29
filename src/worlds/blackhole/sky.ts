/**
 * The sky of the black hole, from the sky reader's starting values; the lights were tuned on
 * the built world:
 * black, stars all round, no sun disc; the light comes from the disc below; the stars near the
 * hole are smeared into arcs.
 *
 * Two things differ from the sky reader's sketch, because the brief makes the hole real
 * geometry at the world's centre with the station due south of it:
 *  - no 'hole' body hangs in this sky (it would be a second hole); the stars bend round the
 *    world's centre as the camera sees it (`lens` with `lensRadius`);
 *  - the hole is therefore NOT on the sun's bearing, so the sun's shadows do not point away
 *    from it. The sun is kept weak with faint shadows, and most light comes up from the disc.
 *
 * The last two worlds before it hang here, small: Neptune and Pluto, in the north-west and
 * the west. The hole and the arch over it stand due north on the horizon: 10 degrees to
 * either side and as high from the station, 22 from the Safe Line. Neptune, the nearer of the
 * two to the hole, is 39 degrees from its middle: 27 clear of it from the station and 15 from
 * the Safe Line. The sky has no sun to see, but the bodies are lit from where the sun stands
 * on every world (SUN), so they hang across the sky from it like every other neighbour.
 */
import type { WorldSkyDef } from '../../contract/sky';

export const SKY: WorldSkyDef = {
  grade: { exposure: -0.06, contrast: 0.2, saturation: 1.04, temperature: 0 },
  top: '#020309',
  mid: '#020309',
  horizon: '#020309',
  sunGlow: '#ffb46a',
  sunCore: [1, 0.7, 0.4],
  sunRadius: 0,
  corona: 0,
  stars: 0.9,
  sphere: 1,
  fog: '#050308',
  fogNear: 600,
  fogFar: 1700,
  // No sun to see; what is left of it as a light is weak and pale, enough to give things a
  // lit side and a faint shadow on the station's deck.
  sunColor: '#ffd9b4',
  sunIntensity: 1.1,
  shadow: 0.35,
  fillSky: '#241640',
  // The disc's glow from below: warm, and pale enough that a white hull still reads as white.
  fillGround: [1.0, 0.62, 0.36],
  fillIntensity: 2.1,
  // The hot inner disc, from the north and low: the hole's side as seen from the station and the pier.
  shineColor: '#ffe2b8',
  shineIntensity: 0.7,
  shineFrom: [0, 10],
  bloomStrength: 1.1,
  lens: 1,
  lensRadius: 30,
  bodies: [
    // Neptune: left of the hole as the rover arrives, low enough to be in the driving camera's picture, which ends about 11 degrees up. Nearer
    // the hole the arch grows to meet it and then hides it, as it would.
    { body: 'neptune', bearing: -30, elevation: 6.3, radius: 2.4 },
    // Pluto: low in the west-north-west, for whoever turns from the hole. (Pluto is the nearer, but
    // a giant is a giant: Neptune is the larger.)
    { body: 'pluto', bearing: -75, elevation: 7.0, radius: 1.3 },
  ],
  // From space, and in the flight's approach: the shadow, a thin white-gold ring, the disc arched over the top.
  space: {
    family: 'hole',
    ring: [3.0, 2.6, 1.9],
    // Signal orange (the first draft's read as cream).
    hot: [2.3, 1.15, 0.45],
    cool: '#6a3fb0',
    inner: 1.13,
    outer: 6.3,
    open: 12,
    beaming: 0.6,
  },
};
