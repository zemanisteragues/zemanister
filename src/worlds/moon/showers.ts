/**
 * The Moon's meteor showers, as data: when they come, how many rocks, how large a crater, and
 * in what colours. What a shower is and does is src/world/meteors; this is the Moon's table.
 *
 * WHY THESE NUMBERS (reckoned, not driven).
 *  - `first`: two minutes and more of FREE driving after every arrival, so never in the first
 *    minute of a visit, which starts here. `every`: five to seven minutes after each shower,
 *    rarer than Earth's wave: this one changes the ground.
 *  - Three big rocks and six small ones: about half a minute from the first streak to the
 *    last dust.
 *  - `radius`: from the Moon's own smallest seeded crater (3 m) up to 4.2 m, so a fresh bowl
 *    is one of the small craters the rover drives through already.
 *  - `dig`: twelve craters a visit at the most (four showers' worth); after that the big rocks
 *    fall beyond the horizon. How many are KEPT between visits is the ground's
 *    (`craters.fresh.keep` in ./ground.ts).
 *  - The colours are the Moon's own: the streaks the white its shooting stars are, the ring
 *    and its column the lamps' yellow, the ember the signal orange.
 *
 * RULES. Pure: it imports the contract and the palette and nothing of the pack, because
 * src/worlds/check.ts reads it at boot. No word about the owner.
 *
 * DEBUG: none of its own; `window.__zemanister.systems['moon:meteors'].debug` is the shower's.
 */
import type { ShowerDef } from '../../contract/meteors';
import { PALETTE } from '../palette';

export const SHOWERS: ShowerDef = {
  world: 'moon',
  first: [120, 160],
  every: [300, 420],
  big: 3,
  small: 6,
  radius: [3, 4.2],
  dig: 12,
  colors: { streak: PALETTE.hull, ring: PALETTE.accent3, ember: PALETTE.accent },
};
