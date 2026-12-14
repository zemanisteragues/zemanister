/**
 * The Mars ship, as the flight is handed it.
 *
 *   makeLiner(ctx)       the whole ship, a `Ship` (contract/ship.ts): the hull with its flaps,
 *                        legs, flames and outer lift, three decks a rover drives and floats
 *                        through, what is solid of it on one fixed body, its two lifts, its
 *                        boards, its plaque and what lies loose aboard. Nothing is built by the
 *                        call: `ensure('outside')`, `ensure('inside')` and `finish` build it.
 *   LINER_PLAQUE_BODY    the plaque's words: the one string in which its maker is named
 *
 * WHY ONE DOOR. `createFlight(ctx, kit)` is handed a `Ship` in src/main.ts and knows nothing
 * else of this folder. The ship's measures that anybody else reads are LINER
 * (src/worlds/liner.ts, through config), not this module's.
 *
 * RULES. Nothing here runs: it only names what the folder offers. The folder takes the
 * flames, the lamps' and the glass's materials and the loose things from the lander's
 * (world/rocket) and nothing from any other part of the flight (its panes are drawn with a
 * copy of that glass, whose strength is the ship's own: rooms.ts). The ship is 'liner' in every
 * identifier and string, "the Mars ship" wherever a visitor reads or hears it, Z-01 on its hull.
 *
 * DEBUG: `window.__zemanister.systems.flight.debug.ships.liner` (liner.ts says what it holds).
 */
export { makeLiner } from './liner';
export { PLAQUE_BODY as LINER_PLAQUE_BODY } from './boards';
