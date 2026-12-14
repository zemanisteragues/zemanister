/**
 * The life kit, beings' half: what a world's pack imports to give its world inhabitants and a
 * settlement. (The plants' half is './plants'; the fence both share is './fence'.)
 *
 * A WORLD'S LIFE IN ITS PACK (see beings/sample-pack.ts for one that runs, and moon.ts for the
 * moon's own, which the moon's pack imports from there):
 *
 *   const fence = makeFence(host.ctx, 'venus');                       // one per world: hand it to the plants too
 *   const folk = await host.install('venus:beings', 'Waking the Drifters',
 *     (ctx) => createBeings(ctx, 'venus', { fence, species: [DRIFTER] }));   // with the world: one install step
 *   const village = declareSettlement(host, {                         // a site: built on arrival or in the background
 *     beings: folk,
 *     layout: { kind: 'ring', open: { bearing: 40, width: 80 } },
 *     dwellings: [{ make: () => makeKiln(), count: 6, radius: 2.4 }],
 *     furniture: [{ make: () => makeLanternRack(), count: 2, radius: 0.8, spot: 'tend' }],
 *     lights: { color: '#ffb36a' },
 *     people: [{ species: DRIFTER, count: 12 }],
 *     roam: true,
 *     skyline: [{ make: () => makeChimney(), radius: 1.2 }],
 *   });
 *   await host.install('venus:skyline', 'Raising the chimney', village.skyline);   // with the world: one more step
 */
export { createBeings } from './beings/beings';
export type { BandSpec, Beings, BeingsOptions, BeingsStats, RoamOptions, SpeciesEntry } from './beings/beings';
export type { Band, BandCensus, BandOptions, BandStats, SpotDef, SpotKind } from './beings/band';
export { ACT } from './beings/herd';
export type { Herd, Pose } from './beings/herd';
export { buildSpecies, shade } from './beings/parts';
export type { BuiltSpecies } from './beings/parts';
export {
  BURROWER,
  CANAL_FOLK,
  DRIFTER,
  GASFARER,
  HOLIDAY_MAKERS,
  KITEFOLK,
  LANTERNKEEPER,
  PEOPLES,
  RINGKEEPER,
  SIDLER,
  SUNCHASER,
  WATCHER,
  holidayMaker,
} from './beings/peoples';
export type { BodyShape, GaitKind, LimbKind, OrnamentKind, PartKit, Reaction, SpeciesColors, SpeciesDef } from './beings/species';
export { createKeepOff } from './keepoff';
export type { KeepOff } from './keepoff';
export { SETTLEMENT_WAKE, declareSettlement } from './settlement';
export type { DwellingSpec, FurnitureSpec, Settlement, SettlementLayout, SettlementSpec, SettlementSystem, SkylineSpec } from './settlement';
