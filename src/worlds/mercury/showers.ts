/**
 * Mercury's meteor showers, as data: when they come, how many rocks, how large a crater, and
 * in what colours. What a shower is and does is src/world/meteors; this is Mercury's table.
 *
 * WHY THESE NUMBERS (reckoned, not driven).
 *  - `first`: a minute and a half to two minutes of FREE driving after every arrival (Mercury
 *    is reached by ship or by the rover's own flight, so its visitor has seen the game);
 *    `every`: four to six minutes after each shower.
 *  - Two big rocks and five small ones: the wedges between the rays are small.
 *  - `radius`: from Mercury's own smallest seeded crater (2.6 m) up to 3.4 m.
 *  - `dig`: six craters a visit at the most; after that the big rocks fall beyond the horizon.
 *    How many are KEPT between visits is the ground's (`craters.fresh.keep` in ./ground.ts).
 *  - The colours: the streaks the white the shooting stars are; the ring and its column the
 *    station's amber, so it reads as a light of this world; the ember a deeper orange.
 *
 * RULES. Pure: it imports the contract and the palette and nothing of the pack (the station's
 * amber is written out, not imported from places.ts), because src/worlds/check.ts reads it at
 * boot. No word about the owner.
 *
 * DEBUG: none of its own; `window.__zemanister.systems['mercury:meteors'].debug` is the shower's.
 */
import type { ShowerDef } from '../../contract/meteors';
import { PALETTE } from '../palette';

export const SHOWERS: ShowerDef = {
  world: 'mercury',
  first: [90, 120],
  every: [240, 360],
  big: 2,
  small: 5,
  radius: [2.6, 3.4],
  dig: 6,
  // The ring is Dawnline Station's amber (ZONES[0].color in ./places.ts).
  colors: { streak: PALETTE.hull, ring: '#ffb057', ember: '#ff6a1c' },
};
