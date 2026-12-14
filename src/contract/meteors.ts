/**
 * Meteor showers and the craters they leave, as shapes and numbers: what a fresh crater is,
 * what the terrain will dig and the store will keep, where a bowl may lie, and a world's
 * showers as data.
 *
 * WHY. A rock that lands leaves a REAL crater: the terrain changes its own ground
 * (`TerrainWorldApi.dig`), keeps the newest bowls in the visitor's browser (terrain/fresh.ts)
 * and digs them again when the ground is next built. The terrain, that store, the showers
 * (src/world/meteors, with a table a world in src/worlds/<id>/showers.ts) and the checks on
 * the worlds' data (src/worlds/check.ts) must agree on what a sane bowl is and where one may
 * lie; types.ts re-exports `FreshCrater` and `ShowerDef`.
 *
 * RULES. A leaf module: one type import. A fresh bowl has the shape of the world's own seeded
 * craters (`freshShape` is their formula; `FRESH.reach` is their reach, and the checks hold the
 * two equal). A bowl that is not sane, or that today's layout has grown over, is refused or
 * dropped, never mended. The storage key begins with "zemanister.". The numbers are reckoned,
 * not driven.
 *
 * DEBUG: none of its own. A world's showers have theirs
 * (`window.__zemanister.systems['moon:meteors'].debug`, `['mercury:meteors'].debug`), and
 * `ctx.terrain.of(world).fresh` is the ground's own list.
 */
import type { WorldId } from './ids';

/** One bowl dug into a field world's ground after it was built: a meteor's crater. Scene coordinates, metres. */
export interface FreshCrater {
  x: number;
  z: number;
  radius: number;
  /** Depth of the bowl below the ground round it, and height of its lip above it. */
  depth: number;
  rim: number;
}

/** What the terrain, the store, the showers and the checks agree on about fresh craters. */
export const FRESH = {
  /** The ground changes out to this many radii: CRATER_REACH of terrain/craters.ts (worlds/check.ts holds the two equal). */
  reach: 2.1,
  /** The lip stands in and out by this share, on three lobes. */
  wobble: 0.06,
  /** What a bowl may be: radius, depth, lip, metres. Anything else is refused by `dig` and dropped by the store. */
  radius: [2.4, 5],
  depth: [0.3, 1.4],
  rim: [0.05, 0.5],
  /** A bowl's centre keeps this far inside its world's radius: where the ground is drawn fine (26 m) and the largest reach. */
  edge: 36,
  /**
   * The ground a bowl changes (`freshReach`) ends `berth` metres short of everything fenced (a
   * road, a bare strip, the pad's apron, the settlement's disc, what stands on the open ground),
   * and its centre keeps `discs` metres outside every place's disc. The showers pick their sites
   * by these; the store drops a kept bowl by them. (The fence was first a flat 14 m from the
   * centre: reckoned on the worlds' data, that and the room kept from the seeded craters left a
   * bowl 0.7 % of the Moon and 2.3 % of Mercury before a single boulder, pebble or plant was
   * asked, and on the first drive of every road no crater was dug.)
   */
  berth: 2,
  discs: 20,
  /** A landing leaves at most this many stones (the meteorite and what it throws out); a world's loose-stone mesh keeps `stones × keep` spare slots for them (a visit's worth where `keep` is 0). 0: none are left. */
  stones: 4,
  /** Add one when the rover or the grounds are retuned so that kept bowls should go. */
  epoch: 1,
  key: 'zemanister.craters.v1',
} as const;

/** How far from its centre a fresh bowl of `radius` changes the ground, metres: its reach, with the lip's wobble. */
export function freshReach(radius: number): number {
  return radius * FRESH.reach * (1 + FRESH.wobble);
}

/** Depth and lip of a fresh bowl, by the formula of the seeded ones (terrain/craters.ts). `roll` and `lip`: 0 … 1. */
export function freshShape(radius: number, roll: number, lip: number): { depth: number; rim: number } {
  const depth = radius * (0.27 - 0.007 * radius) * (0.85 + roll * 0.3);
  return { depth, rim: depth * (0.24 + lip * 0.08) };
}

/** A world's meteor showers, as data (src/worlds/<id>/showers.ts). Seconds are of FREE time. */
export interface ShowerDef {
  world: WorldId;
  /** The wait before the first shower of an arrival, and between showers: from, to. `first[0]` is at least 60. */
  first: readonly [number, number];
  every: readonly [number, number];
  /** Rocks in one shower: those that dig, and those that only flash. */
  big: number;
  small: number;
  /** Radius of a big one's crater: from, to. */
  radius: readonly [number, number];
  /** Craters dug in one visit at the most. (How many are kept is the ground's: `craters.fresh.keep`.) */
  dig: number;
  /** '#rrggbb': the streaks, the ring and column, the ember. */
  colors: { streak: string; ring: string; ember: string };
}
