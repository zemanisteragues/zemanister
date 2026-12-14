/**
 * The Moon lander, as parts for the flight and the launch complex to direct, and what the Mars
 * ship's builder borrows from it. (The folder and the ROCKET_ names are kept: the launch
 * complex, the ports and the checks are cut to them.)
 *
 *   makeLander(ctx)           the whole lander, a `Lander` (contract/ship.ts): three sections, the
 *                             ramp, the mating shutter, the legs, the flames, what is solid of it
 *                             on one fixed body, its boards, its plaque and its loose crate
 *   makeSection(id)           one loose section, for the crane
 *   createPadEffects(ctx)     smoke and dust at a pad, and the trail of a burn
 *   makeLaunchTower(ctx)      the service tower with its swing arm
 *   makePlume(nozzles)        a ship's flames, from its nozzles as data
 *   makeLoose(ctx, parent, things)   what lies loose aboard a ship
 *   LANDER_PLAQUE_BODY        the plaque's words: the one string in which its maker is named
 *   Lamps, lampPaint, glassPaint, …  the lamps' and the glass's one material each, and the small helpers
 *
 * WHY ONE DOOR. The flight is handed a `Lander` and knows nothing else of this folder; the
 * launch complex takes sections and the tower; the Mars ship's builder takes the flames, the
 * lamps and the loose things. Nobody reaches past this file.
 *
 * RULES. Nothing here runs: it only names what the folder offers. The lander's own measures
 * are LANDER (src/worlds/rocket.ts, through config), not this module's.
 *
 * DEBUG: `?rocketlab=1` (lab.ts) stands a lander and its tower on the moon pad, as
 * `window.__zemanister.systems.rocketlab`; the flight's own is under
 * `window.__zemanister.systems.flight.debug.ships.lander`.
 */
export { makeLander, makeSection, LANDER_PLAQUE_BODY } from './rocket';
export type { RocketSection } from './rocket';
export { createPadEffects } from './pad-effects';
export type { PadBurstOptions, PadEffects, PadTrailOptions } from './pad-effects';
export { makeLaunchTower, TOWER } from './tower';
export type { LaunchTower } from './tower';
export { makePlume } from './plume';
export type { Plume, PlumeNozzle } from './plume';
export { makeLoose } from './loose';
export type { Loose, LooseKind, LooseOptions, LooseThing } from './loose';
export { LAMP, Lamps, STACK_HEIGHT, STAGE_BASE, WORK_LIGHT, glassPaint, haloTexture, lampPaint } from './shared';
