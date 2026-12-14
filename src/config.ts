/**
 * Cross-module constants: art direction, world layout, simulation basics.
 *
 * Module-specific tunables (vehicle handling, camera feel, audio levels …) live inside
 * the module that owns them — keep this file for values several modules must agree on.
 *
 * SINCE THE ELEVEN WORLDS (v2). The worlds' data moved to src/worlds (one folder per world)
 * and its types to src/contract; this file re-exports all of it, so everything that imported
 * a name from here still can and gets the same thing. What is DEFINED here is only what is
 * not a world's: FONTS, CONFIG, ROCKET and a few lookups. Nothing under src/worlds or
 * src/contract may import this file at run time (type-only imports are fine): this file
 * imports them. (The packs under src/worlds/<id>/pack import it freely: they are fetched
 * later, by WORLD_PACKS.) ONE EXCEPTION: src/worlds/check.ts imports one number from
 * world/terrain/craters.ts, which reaches world/roads.ts and so this file: a ring of imports
 * (see check.ts's header). It holds while `./worlds` stays above `./worlds/check` in this
 * file's imports and neither roads.ts nor craters.ts reads at load anything DEFINED here
 * (CONFIG, FONTS, ROCKET): both are evaluated before this file's body.
 */
import type { BasinDef } from './contract/ground';
import type { WorldId } from './contract/ids';
import { STREAM } from './contract/stream';
import type { PadDef } from './contract/world';
import { WORLD_LIST } from './worlds';
import { HOME_PLANET, SUN } from './worlds/layout';
import { MOON_GRAVITY, MOON_RADIUS, MOON_RECALL_RADIUS, MOON_SIZE } from './worlds/moon/ground';
import { ROCKET_APRON, ROCKET_PAD_RADIUS, ROCKET_RADIUS, ROCKET_STAGES } from './worlds/rocket';

/* ------------------------------------------------------------------- colour */

/** The single source of truth for colour. Hex strings so they work in CSS, canvas and three. */
export { PALETTE } from './worlds/palette';
export type { PaletteKey } from './worlds/palette';

/** Font stacks (the variable fonts are bundled locally via @fontsource — no network requests). */
export const FONTS = {
  display: '"Space Grotesk Variable", system-ui, -apple-system, "Segoe UI", sans-serif',
  mono: '"JetBrains Mono Variable", ui-monospace, "SF Mono", Menlo, monospace',
  /** Bare family names for canvas `ctx.font` strings. */
  displayFamily: 'Space Grotesk Variable',
  monoFamily: 'JetBrains Mono Variable',
} as const;

/* -------------------------------------------------------------------- types */

export type {
  BasinDef,
  ClearStrip,
  CraterFieldDef,
  FieldGroundDef,
  GroundDef,
  GroundPalette,
  LandformDef,
  PlatformGroundDef,
  PlatformShape,
  RimDef,
  RoadDef,
  SurfaceKind,
  TerrainPaint,
} from './contract/ground';
export type { WorldId, ZoneId } from './contract/ids';
export type { WorldFeel } from './contract/feel';
export type { WorldLifeDef } from './contract/life';
export type { SkyBodyDef, SkyColor, SkyFixtureDef, SkyLookDef, WorldSkyDef } from './contract/sky';
export type { BedDef, WorldSoundDef } from './contract/sound';
export type { Copy, WorldGlyph, WorldWords } from './contract/words';
export type { FieldWorldDef, MapHints, PadDef, PlatformWorldDef, SpawnDef, ViewHints, WorldCore, WorldDef, ZoneDef } from './contract/world';

/* ------------------------------------------------------------------- worlds */

/**
 * The ids: WORLD_IDS (the eleven worlds in display order), HOME_WORLD ('moon'), ZONE_IDS.
 * The worlds: WORLDS by id, WORLD_LIST in display order, `worldById`, `worldAt` (the world
 * whose centre is nearest), ALL_ZONES and `zoneById`, ALL_ACTIVITIES, and WORLD_PACKS (the lazy
 * packs' importers).
 */
export {
  ALL_ACTIVITIES,
  ALL_ZONES,
  CENTERS,
  HOME_PLANET,
  HOME_WORLD,
  LATTICE,
  MAX_COORDINATE,
  MAX_GROUND,
  SUN,
  WORLDS,
  WORLD_IDS,
  WORLD_LIST,
  WORLD_PACKS,
  ZONE_IDS,
  isWorldId,
  isZoneId,
  worldAt,
  worldById,
  worldHalfExtent,
  zoneById,
} from './worlds';
export { checkWorlds } from './worlds/check';

/** The contract's pure helpers. */
export { NO_GROUND, basinShoreRadius, circleOutline, heartOutline } from './contract/ground';
export { arrivalFigure, bedRoot, chimeHome, zoneChime } from './contract/sound';
export { PLACEHOLDER_LABEL, chapterCards, chapterOf, copyText, nowCards } from './contract/words';
export { STREAM } from './contract/stream';

/**
 * The moon's own lists, under the names they always had: most modules only want the moon's.
 * ZONES: its twelve places. ROADS: its packed-regolith tracks. BASINS: the hollows the terrain
 * digs into its zone discs. MOON_FOUNDING: the layout its crater field was first laid out against.
 */
export { ROADS, ZONES } from './worlds/moon/places';
export { BASINS, MOON_FOUNDING } from './worlds/moon/ground';

/**
 * Mars's own lists, under the names they always had. MARS_X: scene x of its centre.
 * MARS_ZONES, MARS_ROADS, MARS_CLEAR: its places, its tracks, its bare strip. MARS_LANDFORMS:
 * its canyon, mesa, dune sea and dry river bed.
 */
export { MARS_CLEAR, MARS_ROADS, MARS_X, MARS_ZONES } from './worlds/mars/places';
export { MARS_LANDFORMS } from './worlds/mars/ground';

/** A basin of any world, by id. */
export function basinById(id: string): BasinDef {
  for (const world of WORLD_LIST) {
    if (world.surface !== 'field') continue;
    const basin = world.basins.find((b) => b.id === id);
    if (basin) return basin;
  }
  throw new Error(`Unknown basin: ${id}`);
}

/* ---------------------------------------------------------------- constants */

export const CONFIG = {
  /** The MOON's ground (every world's own numbers are in its WorldDef). */
  world: {
    /** Edge length of the terrain square, centred on the origin. */
    size: MOON_SIZE,
    /**
     * Drivable radius. Beyond it the ground is level and bare and the world is drawn falling
     * away in its own curve: the rover drives out over it and is carried round (contract/edge.ts).
     */
    radius: MOON_RADIUS,
    /**
     * The distance every world declares past which its rover is recalled. A world that ends
     * in its own curve, as the moon does, does not use it: its rover is carried round instead.
     */
    recallRadius: MOON_RECALL_RADIUS,
  },
  /**
   * Where the two things in the moon's sky hang. Bearings are degrees clockwise from north
   * (-Z), elevations degrees above the horizon. The sky draws them, the lighting follows the
   * sun and the camera frames the start screen on the planet (the moon ends in its own curve:
   * there is no rim for it to stand clear of). The sun stands in the same place on every world (SUN).
   */
  sky: {
    /** East-south-east and low, so shadows run long across a northbound view. */
    sunBearing: SUN.bearing,
    sunElevation: SUN.elevation,
    /** A little west of north, so the home planet hangs over the road out of the landing pad. */
    planetBearing: HOME_PLANET.bearing,
    planetElevation: HOME_PLANET.elevation,
    /** Angular radius of the home planet, degrees. */
    planetAngularRadius: HOME_PLANET.angularRadius,
  },
  physics: {
    /** Fixed simulation step, seconds. */
    fixedDt: 1 / 60,
    /** Max fixed steps per rendered frame before time is dropped. */
    maxSubSteps: 4,
    /** Low gravity (m/s²): floaty hops, but still drivable. The physics world's own; the moon's. */
    gravity: MOON_GRAVITY,
    /**
     * Anything dynamic falling below this height is returned to where it started. The MOON's
     * (and Mars's): on every world the floor is that world's `fallY - 20`, which is this number
     * wherever `fallY` is -20.
     */
    killY: -40,
  },
  camera: {
    fov: 42,
    near: 0.2,
    far: 1800,
  },
  /** Background building: cell size, frame budgets, reach per quality tier (contract/stream.ts). */
  stream: STREAM,
} as const;

/* ------------------------------------------------------------------- rocket */

/**
 * The Moon lander's pad, hull and sections (the name is kept: the launch complex, the ports
 * and the checks are cut to it). The Mars ship: LINER.
 */
export const ROCKET = {
  /**
   * Where a ship stands on each world (the lander on the home world, the Mars ship on every
   * other): the centre of its pad on the ground (y = 0, inside the port's disc). The ramp or
   * the lift comes down on the +Z (south) side of the pad. An ALIAS: each entry is that
   * world's `WorldDef.pad`.
   */
  pads: Object.fromEntries(WORLD_LIST.map((world) => [world.id, world.pad])) as Readonly<Record<WorldId, PadDef>>,
  /** Radius of the round pad it stands on. The places keep this disc clear. */
  padRadius: ROCKET_PAD_RADIUS,
  /** Radius of the hull. */
  radius: ROCKET_RADIUS,
  /** Radius of level, solid ground a port keeps round its pad centre. */
  apron: ROCKET_APRON,
  /** The sections the visitor stacks on the moon pad, bottom first, with their heights. */
  stages: ROCKET_STAGES,
} as const;

export type RocketStageId = (typeof ROCKET.stages)[number]['id'];

/** Each ship's own measures, in its own space: the Moon lander's and the Mars ship's. */
export { LANDER } from './worlds/rocket';
export { LINER } from './worlds/liner';
