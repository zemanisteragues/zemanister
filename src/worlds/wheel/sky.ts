/**
 * The sky of the Wheel: black, with stars all the way round, and the whole of it wheeling
 * about the ring's east-west axis once in 31 seconds, because the Wheel turns and its sky does
 * not. Stars, star band, the Earth, the Moon and the sun's disc go round as one, behind the
 * land overhead and under the floor; the LIGHT on the land holds still (the sunline's mirrors
 * hold it there). The Wheel stands at the Earth and Moon's trailing point, so those two hang
 * in it. Hung where they are at turn 0.
 *
 * WHY THE FOG IS OUT OF REACH. The picture rolls the strip, but a shader of its own (water,
 * plants, dust) reckons its fog depth from where a thing STANDS, and a thing on the far sheet
 * stands one length away while it is drawn beside the rover: any fog nearer than the ring is
 * long would end in a line at the Meridian. The values are those of open space
 * (world/sky/looks.ts); worlds/check.ts holds them. `turn` is minus RING.spin: the floor moves
 * north, so the stars under the floor stream south (worlds/check.ts holds that too).
 *
 * From outside, the Wheel is its own kind of body (`family: 'wheel'`): an open band, land
 * inside and hull outside, lit by the same sun, turning. It is what the ring is handed over
 * to as a craft leaves, and what hangs small in Earth's sky.
 *
 * Reckoned, not seen.
 */
import { RING } from '../../contract/ring';
import type { WorldSkyDef } from '../../contract/sky';

export const SKY: WorldSkyDef = {
  grade: { exposure: 0, contrast: 0.17, saturation: 1.025, temperature: 0.003 },
  top: '#010207',
  mid: '#02040b',
  horizon: '#04070f',
  sunGlow: '#fff0d6',
  sunCore: [3, 2.9, 2.7],
  sunRadius: 0.4,
  corona: 0.8,
  coronaSize: 0.5,
  sunGlare: 6,
  bandHaze: '#3a4a7a',
  bandHazeAmount: 0.25,
  stars: 1,
  sphere: 1,
  turn: -RING.spin,
  fogNear: 1e5,
  fogFar: 2e5,
  sunColor: '#fff4e2',
  sunIntensity: 3.6,
  // The fill from above is light off the land overhead; from below, off the meadow.
  fillSky: '#7a9a84',
  fillGround: '#7f9a62',
  fillIntensity: 1.1,
  bodies: [
    // The Earth, large in the north-west: the Wheel keeps station a sixth of the Moon's orbit behind the Moon.
    { body: 'earth', bearing: -40, elevation: 34, radius: 7 },
    // The Moon, as far off from here as the Earth is and a quarter its width: lower and further west.
    { body: 'moon', bearing: -86, elevation: 20, radius: 1.8 },
  ],
  space: {
    family: 'wheel',
    hull: '#d6dade',
    land: '#5f8a4c',
    light: [2.2, 1.9, 1.3],
    night: '#04060a',
    width: RING.width / RING.radius,
    open: 60,
    spin: RING.spin,
  },
};
