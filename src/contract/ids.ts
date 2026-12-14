/**
 * The ids of every world and every place: the two closed sets the whole contract hangs on.
 *
 * A leaf module: it imports nothing, so the type modules in this folder, the data under
 * src/worlds and config can all read it without a cycle. `types.ts` re-exports the two types.
 *
 * Ids are global. `zoneById`, the map's caches, element ids in the UI and the records store
 * all key on the bare id, so no two worlds may share the id of a zone, an activity, a road, a
 * landform or basin, or a deck (`checkWorlds` in src/worlds/check.ts fails on a duplicate).
 * Name a thing after its world's place when in doubt ('now-pier', not 'pier').
 */

/** Every world, in DISPLAY order: outward from the sun, the Wheel at the Earth and Moon's L5, the black hole last. */
export const WORLD_IDS = [
  'mercury',
  'venus',
  'earth',
  'moon',
  'wheel',
  'mars',
  'ceres',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
  'blackhole',
] as const;

/** A world the rover can drive on. See WORLDS in src/worlds. */
export type WorldId = (typeof WORLD_IDS)[number];

/**
 * Where every visit starts, the one world that is built at boot, and the world NaN and
 * infinity resolve to. Never read `WORLD_LIST[0]` for this: the list is in display order.
 */
export const HOME_WORLD = 'moon' satisfies WorldId;

/** Every place. The moon's twelve and Mars's four as before, then one landing place per new world. */
export const ZONE_IDS = [
  // The moon: the portfolio places.
  'landing',
  'projects',
  'about',
  'skills',
  'contact',
  'playground',
  // The moon: the activity places on the outer ring.
  'stadium',
  'lake',
  'circuit',
  'garden',
  'gym',
  // The moon: where the rocket is built and flown from.
  'launch',
  // Mars.
  'base',
  'canyon',
  'mesa',
  'dunes',
  // The landing place of each further world (kind 'port'): mercury, venus, earth, jupiter,
  // saturn, uranus, neptune, pluto, blackhole.
  // Ceres: the world kept for the admissions reader.
  'commons',
  'dawnline',
  'cinder',
  'shore',
  'stormwatch',
  'ringside',
  'tiltyard',
  'gale',
  'farpost',
  'horizon',
  // The Wheel: its landing place.
  'roundhouse',
] as const;

export type ZoneId = (typeof ZONE_IDS)[number];

/** `value` is one of the world ids (for ids read from storage or a URL). */
export function isWorldId(value: unknown): value is WorldId {
  return typeof value === 'string' && (WORLD_IDS as readonly string[]).includes(value);
}

/** `value` is the id of a place on some world. */
export function isZoneId(value: unknown): value is ZoneId {
  return typeof value === 'string' && (ZONE_IDS as readonly string[]).includes(value);
}
