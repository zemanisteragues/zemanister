/**
 * Every world's DATA: always loaded, plain objects, importable without WebGL.
 *
 * One folder per world, src/worlds/<id>/: `def.ts` exports its `WorldDef`, composed from the
 * aspect files beside it (ground.ts, sky.ts, sound.ts, feel.ts, words.ts, life.ts, places.ts).
 * Each world's CODE is `pack.ts` in the same folder, fetched on arrival through WORLD_PACKS.
 *
 * NOTHING in a def or an aspect file may import config, three, the physics engine or any
 * system at run time (type-only imports are fine): config re-exports this module, the page
 * view reads it when there is no WebGL, and a cycle through config would hand someone an
 * undefined table. Shared constants live in the leaf modules here (palette.ts, layout.ts,
 * rocket.ts) and in src/contract.
 *
 * `pack.ts` (and whatever only it imports: a world's own `pack/` folder, the code under
 * src/world) is the exception, and the ONLY one: it is code, it may import anything, and so
 * nothing here may import it statically. It is reached through the dynamic imports of
 * WORLD_PACKS below, or, for the home world, from main.ts.
 */
import { HOME_WORLD, WORLD_IDS, type WorldId, type ZoneId } from '../contract/ids';
import type { FieldWorldDef, WorldDef, ZoneDef } from '../contract/world';
import type { ActivityDef, WorldPackTable } from '../types';
import { BLACKHOLE } from './blackhole/def';
import { CERES } from './ceres/def';
import { EARTH } from './earth/def';
import { JUPITER } from './jupiter/def';
import { LATTICE } from './layout';
import { MARS } from './mars/def';
import { MERCURY } from './mercury/def';
import { MOON } from './moon/def';
import { NEPTUNE } from './neptune/def';
import { PLUTO } from './pluto/def';
import { SATURN } from './saturn/def';
import { URANUS } from './uranus/def';
import { VENUS } from './venus/def';
import { WHEEL } from './wheel/def';

export { HOME_WORLD, WORLD_IDS, ZONE_IDS, isWorldId, isZoneId } from '../contract/ids';
export { CENTERS, HOME_PLANET, LATTICE, MAX_COORDINATE, MAX_GROUND, SUN } from './layout';

/**
 * Every world by id. Each entry keeps its own kind of ground in its type, so `WORLDS.mars.landforms`
 * and `WORLDS.saturn.shapes` need no narrowing; `WORLDS[id]` for any id is a `WorldDef`.
 */
export const WORLDS = {
  mercury: MERCURY,
  venus: VENUS,
  earth: EARTH,
  moon: MOON,
  wheel: WHEEL,
  mars: MARS,
  ceres: CERES,
  jupiter: JUPITER,
  saturn: SATURN,
  uranus: URANUS,
  neptune: NEPTUNE,
  pluto: PLUTO,
  blackhole: BLACKHOLE,
} as const satisfies Record<WorldId, WorldDef>;

/** Every world in DISPLAY order: outward from the sun, the Wheel after the Moon it keeps station by, the black hole last. Not "home first": see HOME_WORLD. */
export const WORLD_LIST: readonly WorldDef[] = WORLD_IDS.map((id) => WORLDS[id]);

export function worldById(id: WorldId): WorldDef {
  return WORLDS[id];
}

/** Half the edge of the square a world's ground lies in: half its grid, or its recall radius where it has no grid. */
export function worldHalfExtent(world: WorldDef): number {
  return world.surface === 'field' ? world.size / 2 : world.recallRadius;
}

const HOME: WorldDef = WORLDS[HOME_WORLD];
const HALF_CELL = LATTICE / 2;
let lastWorld: WorldDef = HOME;

/**
 * The world whose ground lies under (x, z): the one whose centre is nearest. Never null, and
 * it answers for every world whether its ground is built or not. NaN and infinity land on the
 * home world, as does a tie with it.
 *
 * Every centre stands on the 1000 m lattice, so a point less than 500 m from a centre on both
 * axes is nearest to that centre: the last answer is tried first on that test, which makes
 * the usual call (the same world as last time) cost two comparisons.
 */
export function worldAt(x: number, z: number): WorldDef {
  if (Math.abs(x - lastWorld.center[0]) < HALF_CELL && Math.abs(z - lastWorld.center[1]) < HALF_CELL) return lastWorld;
  let best = HOME;
  let bestDistance = (x - HOME.center[0]) * (x - HOME.center[0]) + (z - HOME.center[1]) * (z - HOME.center[1]);
  for (const world of WORLD_LIST) {
    const dx = x - world.center[0];
    const dz = z - world.center[1];
    const distance = dx * dx + dz * dz;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = world;
    }
  }
  lastWorld = best;
  return best;
}

/** Every place on every world, world by world in display order. */
export const ALL_ZONES: readonly ZoneDef[] = WORLD_LIST.flatMap((world) => world.zones);

const zonesById = new Map<ZoneId, ZoneDef>(ALL_ZONES.map((zone) => [zone.id, zone]));

/** A place on any world. */
export function zoneById(id: ZoneId): ZoneDef {
  const zone = zonesById.get(id);
  if (!zone) throw new Error(`Unknown zone: ${id}`);
  return zone;
}

/**
 * Every challenge on every world, world by world in display order. The activities service
 * registers all of these at boot, so records and medals show for worlds whose code is not loaded.
 */
export const ALL_ACTIVITIES: readonly ActivityDef[] = WORLD_LIST.flatMap((world) => world.activities);

/**
 * The lazy packs: how each world's code is fetched. The pack loader (`ctx.worlds.load`)
 * refuses a world that has no entry (with ?bare=1 it loads it as bare ground and sky
 * instead). The home world has no entry: its pack is imported statically by main.ts and built at boot.
 */
export const WORLD_PACKS: WorldPackTable = {
  mercury: () => import('./mercury/pack'),
  venus: () => import('./venus/pack'),
  earth: () => import('./earth/pack'),
  wheel: () => import('./wheel/pack'),
  mars: () => import('./mars/pack'),
  ceres: () => import('./ceres/pack'),
  jupiter: () => import('./jupiter/pack'),
  saturn: () => import('./saturn/pack'),
  uranus: () => import('./uranus/pack'),
  neptune: () => import('./neptune/pack'),
  pluto: () => import('./pluto/pack'),
  blackhole: () => import('./blackhole/pack'),
};
