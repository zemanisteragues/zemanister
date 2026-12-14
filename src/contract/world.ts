/**
 * The definition of a world: everything other code needs to know about it BEFORE its own code
 * exists. World DATA is always loaded (src/worlds/<id>/def.ts, plain objects, importable
 * without WebGL); world CODE is fetched and built on arrival (src/worlds/<id>/pack.ts, see
 * `WorldPack` in types.ts).
 *
 * A `WorldDef` is the core below plus one block per subsystem, each owned by that subsystem:
 *
 *   ground   contract/ground.ts   GroundDef       SPREAD into the def: `world.surface`,
 *                                                 `world.landforms`, `world.ground` (the palette),
 *                                                 `world.fallY`, `world.recall` …
 *   sky      contract/sky.ts      WorldSkyDef     `world.sky` (the look, its bodies, `sky.space`)
 *   sound    contract/sound.ts    WorldSoundDef   `world.sound`
 *   feel     contract/feel.ts     WorldFeel       `world.feel`
 *   words    contract/words.ts    WorldWords      `world.words`
 *   life     contract/life.ts     WorldLifeDef    `world.life`
 *
 * The ground block is spread rather than nested because `world.ground` already is the palette
 * and `world.cells`, `world.landforms`, `world.basins` are read all over the moon's and Mars's
 * code: nested, every one of those would have needed an alias.
 */
import type { ActivityDef } from '../types';
import type { FieldGroundDef, ClearStrip, GroundDef, PlatformGroundDef, RoadDef } from './ground';
import type { WorldId, ZoneId } from './ids';
import type { WorldFeel } from './feel';
import type { WorldLifeDef } from './life';
import type { WorldSkyDef } from './sky';
import type { WorldSoundDef } from './sound';
import type { Copy, WorldWords } from './words';

/** Where the rover is put: on the ground at (x, z), facing `heading` (radians; 0 faces -Z, north). */
export interface SpawnDef {
  x: number;
  z: number;
  heading: number;
}

export interface ZoneDef {
  id: ZoneId;
  /** The world it stands on (see WORLDS). */
  world: WorldId;
  /** Place name shown in the world and on the HUD. */
  name: string;
  /** What the place holds. */
  subtitle: string;
  /**
   * 'portfolio': a place that shows the owner's work. 'activity': a place to play at.
   * 'port': where the rocket stands (the launch complex on the moon, the base on Mars, the one
   * landing place of every further world).
   */
  kind: 'portfolio' | 'activity' | 'port';
  /** Centre on the ground plane, metres: [x, z], in scene coordinates. North is -Z. */
  center: readonly [number, number];
  /**
   * Radius of the flattened, buildable disc. The disc is level at y = 0 on every world (on a
   * world of decks it IS a deck). On the moon nothing of a zone may sit outside its disc;
   * elsewhere a place's course may run out over the landforms or the decks, which it reaches
   * with `terrain.heightAt`. The whole disc lies inside the world's `radius`.
   */
  radius: number;
  /** Where the rover is placed when teleported/respawned here: on the disc. */
  spawn: SpawnDef;
  /** Signature colour used for the zone's beacons, signage and minimap dot. */
  color: string;
  /** One line on what the place holds: the map's note, screen readers, the page view. */
  blurb: Copy;
  /** One word for small map labels. Default: the first word of `subtitle`. */
  short?: string;
  /**
   * Its arrival chime, as scale degrees, only where the derived one will not do (see
   * `zoneChime` in contract/sound.ts).
   */
  chime?: readonly number[];
}

/**
 * Where the rocket stands on a world. THE AGREEMENT between the flight (which owns the one
 * rocket and stands it here) and every world's port (which builds round it):
 *  - This is the centre of the round pad, at y = 0, inside the port's disc with
 *    ROCKET.padRadius (10 m) to spare. The port keeps that disc clear of everything solid and
 *    draws the pad's own markings and lights; the flight draws the rocket, its ramp, its
 *    exhaust and its smoke.
 *  - The boarding ramp comes down on the +Z (south) side on every world. So a port keeps the
 *    ground south of the pad open, and its spawn stands due south of the pad, at least 16 m
 *    (22 m or more where the kit's standard port stands: its arrivals board keeps 6 m
 *    ahead of the spawn and must stay clear of the ring a rover drives round the rocket)
 *    from its centre, facing north (heading 0).
 *  - There is SOLID ground for ROCKET.apron (26 m) all round this point, level on the port's
 *    disc. A field world always has it; on a world of decks the decks must give it
 *    (`checkWorlds` tests it point by point). With that, the rocket, its plume and its pad
 *    smoke need no knowledge of decks.
 *  - 'rocket:pad' { world } says when the rocket stands here; `ctx.flight.at` says where it is.
 */
export interface PadDef {
  readonly x: number;
  readonly z: number;
}

/**
 * Hints for the map. The map canvas draws every world from its DATA, loaded or not, with no
 * per-world draw hook: a 'field' world from its landforms, basins and roads (the sea of a
 * 'shore' rim from the rim itself; a lake a pack fills from its bowl's `tint`), a 'platforms'
 * world from its zone discs, road strips and `shapes` in their `color`. These hints add what
 * the ground's data does not say.
 */
export interface MapHints {
  /** Metres from the centre to the edge of the whole-world map. Default `radius` x 1.13. (A world that ends in its own curve is shown at least as far as it is driven: see src/ui/map.ts.) */
  extent?: number;
  /** Metres from the rover to the edge of the minimap. Default 150. */
  viewRadius?: number;
  /** What stands in the middle of the world and is no ground (Saturn's globe, the hole): a disc of this radius at the centre. */
  body?: { kind: 'planet' | 'hole'; radius: number; color: string };
  /** Stripes behind a world of decks (cloud bands far below), top to bottom. */
  backdrop?: readonly string[];
}

/** Hints for the camera. */
export interface ViewHints {
  /** Far plane while on this world, metres. Default CONFIG.camera.far. */
  far?: number;
  /** Bearing the start-screen and establishing views keep in shot, degrees clockwise from north. Default HOME_PLANET.bearing. */
  featureBearing?: number;
  /**
   * Degrees the chase camera's resting view turns towards the world's centre while the rover
   * drives ACROSS the direction to it (full when the centre is abeam, none when it is dead
   * ahead or astern). For a world whose feature stands at its centre and whose roads go round
   * it (Saturn's rings): without it the planet is never in the chase view on a lap. Eased in
   * and out, never while the visitor drags the view. Held to half the picture's width (34
   * degrees on 16:9, 15 on an upright phone), and applied at rest as well as at speed.
   * Default 0.
   */
  lean?: number;
  /** Degrees above level the chase view rests at on this world, in place of the rig's own (a ring, where the land ahead fills the upper picture: 9). The zoom tips it as ever. Default: the rig's. */
  pitch?: number;
  /** Degrees the visitor may raise the look above the rover on this world by lowering the view past its floor: a drag up, the stick up, key I (a ring, where the land goes over the rover's head: 80). 0 … 85. Default 0: the view stops at its floor. */
  up?: number;
}

/** What every world has, whatever its ground. */
export interface WorldCore {
  id: WorldId;
  /** Display name, with its article where it has one: 'The Moon', 'Mars', 'The Black Hole'. */
  name: string;
  /** Centre in scene coordinates: [x, z]. On the 1000 m lattice (CENTERS in src/worlds/layout.ts). */
  center: readonly [number, number];
  /**
   * How far from the centre the rover may go: past it the rover's signal fades, and at
   * `recallRadius` it is recalled. On a walled field the rim rises just beyond it. On an
   * island ('shore' rim) it lies out in the sea, past the coast: the edge of the water the
   * rover may swim in. Every deck of a platform world and every zone disc lies inside it.
   */
  radius: number;
  /** Past this distance from the centre the rover is recalled. */
  recallRadius: number;
  /** m/s², negative. Bodies get it through a per-body gravity scale (see PhysicsApi). -3.5 … -22. */
  gravity: number;
  /** Seed of the terrain and of everything laid out from it. Unique per world. */
  seed: number;
  /** Its places. Every further world has exactly one, of kind 'port'; its activity roams. */
  zones: readonly ZoneDef[];
  /** Packed tracks (on a platform world: strips of deck). Closed loops are allowed (`closed`). */
  roads: readonly RoadDef[];
  /** Ground that must stay bare. */
  clear: readonly ClearStrip[];
  /** Where the rocket stands (replaces ROCKET.pads, which stays as an alias built from these). */
  pad: PadDef;
  /**
   * Every challenge of its places. Registered at boot from here, so records and medals show
   * for a world whose code is not loaded; a place looks its definition up instead of
   * declaring it (registering it again replaces it by id, which is harmless).
   */
  activities: readonly ActivityDef[];
  /** The zone a lost rover is sent to when no other is nearer, and where a quick trip arrives. */
  home: ZoneId;
  /**
   * The zone the rocket stands in: the world's landing place. The chapter about the owner that
   * is read there is `content.chapters[id]` (see "chapters" in contract/words.ts).
   */
  port: ZoneId;
  /**
   * On the map from the first visit and reachable by quick trip without the rocket (the black
   * hole): `ctx.worlds.unlocked(id)` is true from the start. Default false.
   */
  open?: boolean;
  map?: MapHints;
  view?: ViewHints;

  sky: WorldSkyDef;
  sound: WorldSoundDef;
  feel: WorldFeel;
  words: WorldWords;
  /** Who lives here and what grows here: every world looks inhabited. */
  life: WorldLifeDef;
}

/**
 * A surface the rover can drive on. Every world lives in the one scene and the one physics
 * world, each around its own centre, in plain scene coordinates. Narrow on `surface` before
 * reading what only one kind of ground has (`cells`, `landforms`, `shapes` …).
 */
export type WorldDef = WorldCore & GroundDef;
/** A world whose ground is a heightfield disc. */
export type FieldWorldDef = WorldCore & FieldGroundDef;
/** A world whose ground is decks declared as data. */
export type PlatformWorldDef = WorldCore & PlatformGroundDef;
