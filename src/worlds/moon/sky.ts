/**
 * The moon's sky: a violet dusk full of stars, a large low sun, and the Earth hanging a little
 * west of north. Moved here from the sky's own table of looks, value for value. Where the old
 * table computed a colour (a blend of two palette entries, a scaled white), the result is
 * written out as a linear triple so that not a pixel changes.
 *
 * Venus and Mars hang beyond the Earth, small beside it. Two and no more: nothing in the sky
 * is culled by the view, so each is one draw call in every picture taken on the moon, and the
 * moon's busiest view had three to spare.
 */
import type { WorldSkyDef } from '../../contract/sky';
import { HOME_PLANET } from '../layout';
import { PALETTE } from '../palette';

export const SKY: WorldSkyDef = {
  top: PALETTE.skyTop,
  mid: PALETTE.skyMid,
  // The same as the fog (and as the ground's `horizon`), so the far ground melts into the sky.
  horizon: PALETTE.skyHorizon,
  sunGlow: PALETTE.sunGlow,
  // (1, 0.94, 0.82) x 2.6. Far larger than a real sun: it has to read at a glance.
  sunCore: [2.6, 2.444, 2.132],
  sunRadius: 2.1,
  warmth: 0.2,
  corona: 1,
  // accent4 blended 35 % towards accent2, in linear light.
  bandHaze: [0.30912762526511706, 0.4313544007245369, 0.8683861370836586],
  bandHazeAmount: 0.075,
  stars: 1,
  starFade: 0.1,
  sphere: 0,
  // Nothing until the mid-ground is behind us, then the far rim sinks into the horizon colour.
  fogNear: 195,
  fogFar: 930,
  sunColor: '#fff1dc',
  sunIntensity: 4.5,
  shadow: 1,
  // Violet from above (accent4 blended 10 % towards glass), and from below the lavender the
  // sunlit ground throws back up at walls and undersides.
  fillSky: [0.4454403264880405, 0.3167208175335076, 1],
  fillGround: PALETTE.groundLight,
  fillIntensity: 1,
  // Light bounced off the home planet (accent2 blended half way to glass): gives the faces
  // turned away from the sun some shape.
  shineColor: [0.1911526856067544, 0.7761782336000578, 0.811980195833798],
  shineIntensity: 0.5,
  shineFrom: [HOME_PLANET.bearing, HOME_PLANET.elevation],
  // accent3 blended 45 % towards hull, in linear light.
  moteColor: [0.9458300785983248, 0.7354249543471978, 0.49936551837868337],
  motes: 1,
  meteors: true,
  // The Earth, where the fictional home planet hung: same bearing, elevation and size, so the
  // rim's saddle, the start screen's framing, the observatory and the dishes need no change.
  // Its lower limb sinks into the horizon haze as the planet's did.
  bodies: [
    {
      body: 'earth',
      bearing: HOME_PLANET.bearing,
      elevation: HOME_PLANET.elevation,
      radius: HOME_PLANET.angularRadius,
      sink: 0.5,
    },
    // Venus, the nearer neighbour and so the larger: low in the west-north-west, low enough to be in the driving camera's picture, which ends about 11 degrees up.
    // Not nearer north: the start screen is framed on the Earth with the title on that side, and
    // its picture reaches about 43 degrees left of north.
    { body: 'venus', bearing: -70, elevation: 6.6, radius: 2.0 },
    // Mars: low in the west-south-west, as far round as it still shows more than half a lit face.
    { body: 'mars', bearing: -122, elevation: 7.0, radius: 1.6 },
  ],
  // The moon from space, with the colours its from-space shader has today.
  space: {
    family: 'rock',
    ground: PALETTE.ground,
    dark: PALETTE.groundDark,
    light: PALETTE.groundLight,
    pit: PALETTE.crater,
    // skyTop blended 55 % towards skyMid, in linear light.
    night: [0.0038732067315652794, 0.0039024882475354205, 0.027919696199795837],
    facetTilt: 0.42,
    pits: 1,
  },
};
