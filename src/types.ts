/**
 * The shared contract every module codes against.
 *
 * CONVENTIONS
 *  - Units: metres, seconds, radians. +Y is up, the ground is the XZ plane, "north" is -Z.
 *  - Heading: rotation about +Y. Heading 0 faces -Z; a positive heading turns LEFT
 *    (counter-clockwise seen from above). forward(h) = (-sin h, 0, -cos h).
 *  - Rover local axes: forward = -Z, right = +X, up = +Y.
 *  - A module is a factory `createX(ctx)` returning a `System`. Factories may be async.
 *    They must not throw, and must clean up after themselves in `dispose`.
 *  - Per-frame code must not allocate (reuse vectors) — this runs on phones too.
 *
 * WORLDS (v2: one for every id in WORLD_IDS)
 *  - World DATA is always loaded: `WORLDS[id]` (src/worlds/<id>/def.ts) holds everything other
 *    code needs before a world's own code exists. Its shape is `WorldDef` (contract/world.ts),
 *    one block per subsystem (contract/ground.ts, sky.ts, sound.ts, feel.ts, words.ts).
 *  - World CODE loads on arrival: a `WorldPack` (src/worlds/<id>/pack.ts), fetched by dynamic
 *    import and built through `ctx.worlds.load(id)`. Only the home world is built at boot.
 *  - NOTHING IS BUILT BEFORE IT IS NEEDED (contract/stream.ts): a pack declares its places as
 *    sites (`host.site`), built on arrival or in the background, nearest first; what fills the
 *    free ground is built by cell round the rover (`ctx.stream`). A site's systems sleep while
 *    the rover is far.
 *  - One scene, one physics world. A point's world is a fact about its position (`worldAt`).
 *    Only the shown world's group is drawn, so nothing may live at the scene root except the
 *    rover, the two ships and global effects.
 *  - This file holds types only. The run-time constants of the contract (WORLD_IDS, HOME_WORLD,
 *    NO_GROUND …) are exported by config and by the modules under src/contract.
 */
import type * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { EventBus } from './core/events';
import type { PortfolioContent } from './content';
import type { ChecklistPlace } from './contract/checklist';
import type { GhostSpec } from './contract/ghost';
import type { LandformDef, SurfaceKind } from './contract/ground';
import type { WorldId, ZoneId } from './contract/ids';
import type { FreshCrater } from './contract/meteors';
import type { RoverOutfit, RoverOutfitState } from './contract/outfit';
import type { CameraView } from './contract/seat';
import type { FlightWay, ShipId } from './contract/ship';
import type { SkyBodyDef } from './contract/sky';
import type { SiteDef, SiteHandle, SiteState, StreamApi } from './contract/stream';
import type { TourPhase } from './contract/tour';
import type { WorldDef } from './contract/world';

/**
 * `WorldId`: every world, a closed union derived from the one tuple WORLD_IDS (display order:
 * mercury, venus, earth, moon, wheel, mars, ceres, jupiter, saturn, uranus, neptune, pluto,
 * blackhole). `ZoneId`: every place; the moon's twelve, Mars's four and one landing place per
 * further world (commons, dawnline, cinder, shore, stormwatch, ringside, tiltyard, gale,
 * farpost, horizon, roundhouse). Both live in contract/ids.ts.
 */
export type { WorldId, ZoneId } from './contract/ids';
export type {
  BasinDef,
  ClearStrip,
  CraterFieldDef,
  CustomGround,
  FieldGround,
  FieldGroundDef,
  GroundCommon,
  GroundDef,
  GroundPalette,
  LandformDef,
  PlatformGround,
  PlatformGroundDef,
  PlatformShape,
  RimDef,
  RoadDef,
  SurfaceKind,
  TerrainPaint,
} from './contract/ground';
export type {
  GasBodyDef,
  HoleBodyDef,
  LumpBodyDef,
  RockBodyDef,
  SkyBodyDef,
  SkyColor,
  SkyFixtureDef,
  SkyLookDef,
  WorldSkyDef,
} from './contract/sky';
export type {
  BedBells,
  BedCrackle,
  BedDef,
  BedDrone,
  BedPad,
  BedRumble,
  BedThunder,
  BedWind,
  WorldSoundDef,
} from './contract/sound';
export type { WorldFeel } from './contract/feel';
export type {
  SiteDef,
  SiteHandle,
  SiteState,
  StreamApi,
  StreamBuild,
  StreamCell,
  StreamChunk,
  StreamFocus,
  StreamLayer,
  StreamStats,
} from './contract/stream';
export type { WorldLifeDef } from './contract/life';
export type { Copy, WorldGlyph, WorldWords } from './contract/words';
export type {
  FieldWorldDef,
  MapHints,
  PadDef,
  PlatformWorldDef,
  SpawnDef,
  ViewHints,
  WorldCore,
  WorldDef,
  ZoneDef,
} from './contract/world';
export type { GhostSpec } from './contract/ghost';
export type { Fitting, Livery, OutfitChoice, OutfitWorn, RoverOutfit, RoverOutfitState } from './contract/outfit';
export type {
  FlightKit,
  FlightWay,
  Lander,
  Ship,
  ShipAnchor,
  ShipDebug,
  ShipId,
  ShipPart,
  ShipSpot,
  ShipTrip,
  Solo,
  SoloHost,
} from './contract/ship';
export type { Passer, Space, SpaceDebug } from './contract/space';
export type { ChecklistGroupId, ChecklistPlace } from './contract/checklist';
export type { FreshCrater, ShowerDef } from './contract/meteors';
export type { CameraView } from './contract/seat';
export type { TourPhase, TourRun } from './contract/tour';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface QuatLike {
  x: number;
  y: number;
  z: number;
  w: number;
}

/* ------------------------------------------------------------------ systems */

export interface System {
  /** Runs once per fixed physics step, BEFORE the world steps. `dt` is always CONFIG.physics.fixedDt. */
  fixedUpdate?(dt: number): void;
  /** Runs once per rendered frame, after physics transforms were copied to their meshes. */
  update?(dt: number, elapsed: number): void;
  dispose?(): void;
}

/* ------------------------------------------------------------------- input */

/** Continuous driving axes. Discrete actions arrive as `action:*` events instead. */
export interface ControlState {
  /** -1 (full reverse) … +1 (full forward). */
  throttle: number;
  /** -1 (full right) … +1 (full left). */
  steer: number;
  /** Handbrake held. */
  brake: boolean;
  /** Boost held. */
  boost: boolean;
  /**
   * The hop control is held down (Space, a pad's A, the touch Hop button). The hop itself is
   * still the event 'action:hop', sent once per press; this is for whoever needs the hold: a
   * weightless rover rises while it is held (`RoverApi.setWeightless`). Nothing else reads it.
   */
  hop: boolean;
}

export type InputDevice = 'keyboard' | 'touch' | 'gamepad';

export interface InputApi {
  /** Read devices once per running frame, before any fixed steps use the axes. */
  sample(dt: number): void;
  /**
   * Live axes, updated every frame. Neutral (all zero/false) while the game has not
   * started, is paused, or `ctx.state.inputLocked` is set.
   */
  readonly state: Readonly<ControlState>;
  /** Device that produced the most recent input — the HUD shows matching hints. */
  readonly lastDevice: InputDevice;
  /**
   * What steers a view directly. `x`, `y`, `zoom`: a pad's right stick and triggers (x +1 is
   * right, y +1 is down, zoom +1 is the right trigger and -1 the left), for photo mode, for
   * the chase view's orbit while the rover is weightless or aboard a ship or on a world where
   * the look can be raised (`ViewHints.up`), and for the cockpit view's glance. Refreshed with
   * every poll of the pads, which goes on while the game is paused; all zero without a pad.
   * Not driving input: nothing gates it, whoever reads it decides when it counts.
   * `keys`: the keyboard's look keys (I up, K down, J left, L right) with the same signs,
   * ramped like the steering and zero while driving input is not live. Apart from the stick
   * because from the seat they mean different things: the stick is a place to look and
   * springs back, a key turns the gaze at a rate and leaves it there (core/camera/seat.ts).
   * The weightless chase view adds them to the stick.
   */
  readonly look: Readonly<{ x: number; y: number; zoom: number; keys: Readonly<{ x: number; y: number }> }>;
  /**
   * Tests/demos: values given here replace the real device values until cleared with null.
   * An override wins even while the game is not started, paused or `inputLocked`.
   */
  setOverride(override: Partial<ControlState> | null): void;
}

export type InputSystem = System & InputApi;

/* ----------------------------------------------------------------- physics */

export type ImpactKind = 'rover' | 'crate' | 'metal' | 'ball' | 'rock' | 'soft';

export interface StaticOptions {
  position?: Vec3Like;
  rotation?: QuatLike;
  friction?: number;
  restitution?: number;
}

export interface DynamicOptions {
  /** Total mass in kg, split evenly across the colliders. Default 10. */
  mass?: number;
  friction?: number;
  restitution?: number;
  linearDamping?: number;
  angularDamping?: number;
  /**
   * Start asleep so resting props cost nothing until touched. Default true. A body that starts
   * asleep stays exactly where it was created until something hits it, even on a slope.
   */
  startAsleep?: boolean;
  /** Continuous collision detection for small/fast things. Default false. */
  ccd?: boolean;
  /** If set, hard hits emit `physics:impact` with this kind (the audio system listens). */
  impact?: ImpactKind;
  /**
   * Floats where there is water (see `ctx.water`). Default true. False lets it sink: it still
   * splashes on entry and is slowed by the water, then sleeps on the bed.
   */
  buoyant?: boolean;
}

export interface DynamicHandle {
  readonly body: RAPIER.RigidBody;
  readonly object: THREE.Object3D;
  /**
   * Return the body to where it was created, at rest. It wakes for a moment to settle; pass
   * `{ asleep: true }` to put it back exactly on its spawn pose, asleep.
   */
  reset(opts?: { asleep?: boolean }): void;
  /** Call after moving the body by hand (teleport) so interpolation does not smear it. */
  snap(): void;
  /**
   * Call after moving the body by (dx, dy, dz) by hand where the move must not show (the rover
   * carried round its world, src/contract/edge.ts): the drawn pose is moved by the same vector
   * and stays between two steps as it was, where `snap` would jump it to the body.
   */
  shift(dx: number, dz: number, dy?: number): void;
}

export interface RayHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  collider: RAPIER.Collider;
}

export interface PhysicsApi {
  readonly world: RAPIER.World;
  readonly rapier: typeof RAPIER;
  /** Immovable collider. */
  addStatic(desc: RAPIER.ColliderDesc, opts?: StaticOptions): RAPIER.Collider;
  /** Immovable box, optionally rotated about Y. */
  addStaticBox(center: Vec3Like, halfExtents: Vec3Like, rotationY?: number): RAPIER.Collider;
  /** Immovable triangle-mesh collider matching `mesh` exactly (its world transform is baked in). */
  addStaticTrimesh(mesh: THREE.Mesh): RAPIER.Collider;
  /**
   * Dynamic body driven by the simulation. The body starts at the object's current WORLD
   * transform; the object is re-parented under the group of the world it stands on
   * (`ctx.worlds.root(worldAt(x, z).id)`, an identity transform, so nothing moves) and then
   * follows the body every frame (interpolated). It is therefore drawn only while that world is
   * shown. Collider shapes are in the object's local space.
   *
   * The physics fetches such a body home by itself (to its spawn pose, asleep if it was created
   * asleep) when it has come to rest with its origin more than 0.15 m under the terrain, when
   * its origin is more than 0.75 m under at any speed, when it is further than its world's
   * `recallRadius + 12` m from that world's centre (on a world that ends in its own curve:
   * `radius + EDGE.loose`, src/contract/edge.ts), or when it has fallen below its world's
   * `fallY - 20` (-40 on the moon and Mars: CONFIG.physics.killY). Over a void the terrain
   * answers NO_GROUND, so nothing is ever "under the ground" there: a body that goes off a deck
   * simply falls to that floor. A body whose spawn pose is itself under the ground is exempt
   * from the first two rules. A place only needs its own "carry it home" rule for things that
   * are merely out of reach.
   *
   * A place may call `body.sleep()` on such a body once it is calm. Should something awake be
   * leaning on it at that moment (the rover, a neighbour), the physics wakes it again, standing
   * still: forced asleep there it would sink through the ground.
   *
   * Worlds: the body gets the gravity of the world it is created on (a per-body gravity scale;
   * the physics world's own gravity vector stays the moon's), and "off the map" is measured
   * from that world's centre. A body you create yourself with rapier must do the same:
   * `body.setGravityScale(physics.gravityAt(x, z) / CONFIG.physics.gravity, true)`.
   */
  addDynamic(
    object: THREE.Object3D,
    colliders: RAPIER.ColliderDesc | RAPIER.ColliderDesc[],
    opts?: DynamicOptions,
  ): DynamicHandle;
  /** Have `object` follow a body you created yourself (interpolated each frame). */
  track(body: RAPIER.RigidBody, object: THREE.Object3D): DynamicHandle;
  /** Emit `physics:impact` when this collider is hit harder than `threshold` newtons. */
  watchImpacts(collider: RAPIER.Collider, kind: ImpactKind, threshold?: number): void;
  /**
   * Nearest solid collider along a ray (sensors are ignored). Allocates its result, so it is
   * for occasional queries; per-frame code should call `world.castRay` with its own Ray.
   */
  castRay(origin: Vec3Like, direction: Vec3Like, maxDistance: number, excludeBody?: RAPIER.RigidBody): RayHit | null;
  /** Remove a dynamic body and stop tracking it (the object stays in the scene). */
  remove(handle: DynamicHandle): void;
  /** Remove a collider created with `addStatic`, `addStaticBox` or `addStaticTrimesh`. */
  removeStatic(collider: RAPIER.Collider): void;
  /** Gravity (m/s², negative) of the world whose ground lies under (x, z). */
  gravityAt(x: number, z: number): number;
}

/* ----------------------------------------------------------------- terrain */

/**
 * `SurfaceKind` (contract/ground.ts): 'regolith' | 'road' | 'pad' | 'sand' | 'ice' | 'deck' |
 * 'lava' | 'void'. `NO_GROUND` (-1000, same module, also exported by config) is the height
 * that stands for "no ground here".
 */

/** One world's ground. Positions are scene coordinates throughout. */
export interface TerrainWorldApi {
  readonly world: WorldId;
  /** What it is made of: the world's `surface`. */
  readonly kind: 'field' | 'platforms' | 'custom';
  readonly center: { readonly x: number; readonly z: number };
  /** Edge length of the square this ground answers for (a field's grid; twice the recall radius otherwise). */
  readonly size: number;
  /** Drivable radius from `center`. */
  readonly radius: number;
  /**
   * Top of the floor at (x, z): the LOWEST solid surface anything can rest on there. Always
   * finite: NO_GROUND where there is none (off a deck, in a ring's gap).
   */
  heightAt(x: number, z: number): number;
  /** Unit normal of the surface itself (never a difference taken across an edge). +Y where there is no ground. */
  normalAt(x: number, z: number, target: THREE.Vector3): THREE.Vector3;
  /** 'void' where there is no ground. */
  surfaceAt(x: number, z: number): SurfaceKind;
  /** This world's crater bowls, largest first. Empty on a world without a height grid. */
  readonly craters: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
  /** The landforms that were built. Empty on a world without a height grid. */
  readonly landforms: readonly LandformDef[];
  /**
   * Fresh craters: the bowls dug into a field world's ground since it was laid out, those kept
   * from earlier visits first, newest last. A live list. Never part of `craters`, whose order
   * the seeded scatter is laid out from. Empty on a world without a height grid.
   */
  readonly fresh: readonly FreshCrater[];
  /**
   * Dig one fresh crater NOW. The height grid, the Rapier heightfield, the drawn tiles and the
   * paint change together inside this call: `heightAt`, `normalAt` and a ray (`physics.castRay`,
   * a wheel) answer for the new ground as it returns, the next frame draws it. The bowl is
   * kept in the visitor's browser with the world's newest (terrain/fresh.ts).
   * Present only on a field world whose data says `craters.fresh`.
   *  - CALL IT FROM A `fixedUpdate` (before the physics steps), never from `update`.
   *  - Returns false, and changes nothing, for a bowl that is not sane (FRESH.radius, depth,
   *    rim) or whose centre is within FRESH.edge of the world's radius, and if the collider's
   *    new shape cannot be made (the heights are put back).
   *  - THE CALLER answers for what stands there: nothing static within the reach (2.1 radii),
   *    no plant where the ground moves; what lies there with no collider (a pebble) is the
   *    caller's to move with the ground.
   *  - BODIES. The engine wakes every body that touches a ground whose shape changes. A body
   *    asleep within the bowl's reach and a metre is left awake (the ground moves under it).
   *    Every other body of this world that is ASLEEP WHEN THIS IS CALLED is held where it lies
   *    for the step of the dig (every axis locked: the engine wakes it and cannot move it) and,
   *    at the start of the next fixed step, given back the axes it had and put back to sleep,
   *    if it has not been set moving meanwhile. What sleeps within a few metres of a rover
   *    under way is left to the engine. So wake what you mean to throw BEFORE you dig.
   *  - It does not add to `craters`, tell the fence, or redraw the map.
   *  - Cost: a new shape for the world's one heightfield and one to four tiles cut again; a few
   *    milliseconds. Not for every frame.
   */
  dig?(crater: Readonly<FreshCrater>): boolean;
  /**
   * What the terrain DREW for this world, a group named 'terrain' under the world's own group:
   * the tiles of a field, or the default slabs of a world of decks. On a world of decks each
   * deck's slab is one child of it, named after the deck: a shape's `id`, 'zone:<zone id>' for
   * a zone's disc, 'road:<road id>' for a road's strip. A pack that draws a deck itself hides
   * that child (`visible = false`) or the whole group; the colliders and the lookups stay.
   * null for a 'custom' ground, which draws itself.
   */
  readonly object: THREE.Object3D | null;
}

/**
 * A pack's own ground, for a world whose `surface` is 'custom' (see `TerrainApi.provide`).
 * Scene coordinates. It must be single-valued (no deck above another), total and finite.
 */
export interface GroundProvider {
  /** The lowest solid surface at (x, z), or NO_GROUND. Never NaN or infinite. */
  heightAt(x: number, z: number): number;
  /** Default +Y. Must be exact: the surface's own normal, never a difference taken across an edge. */
  normalAt?(x: number, z: number, target: THREE.Vector3): THREE.Vector3;
  /** Default 'deck' where `heightAt` is above NO_GROUND, 'void' elsewhere. */
  surfaceAt?(x: number, z: number): SurfaceKind;
  dispose?(): void;
}

/**
 * The ground of every world. Only the home world's is there at boot; the others are built on
 * demand from their `WorldDef` (`ensure`), each under `ctx.worlds.root(world)`.
 *
 * `heightAt`, `normalAt` and `surfaceAt` answer for the world whose centre is nearest
 * (`worldAt` in config), BUILT OR NOT: over a world whose ground is not built they answer
 * NO_GROUND, +Y and 'void' (never another world's edge). So code that places things needs no
 * world of its own, but must place nothing on a world before `has(world)`.
 *
 * "Is there ground at (x, z)?" is `surfaceAt(x, z) !== 'void'` (or `heightAt(x, z) >
 * NO_GROUND`): the one test the rover, the camera, the physics and the scatter all use.
 *
 * `size`, `radius` and `craters` are the MOON's, as they always were; ask `of(world)` for
 * another world's.
 */
export interface TerrainApi {
  /** Edge length of the moon's terrain square. */
  readonly size: number;
  /** The moon's drivable radius from the origin. */
  readonly radius: number;
  /** This world's ground is built and solid. The home world: always. */
  has(world: WorldId): boolean;
  /**
   * One world's ground. THROWS if it is not built. (It used to answer with the moon's for a
   * world that had failed to build: with worlds built on demand that turned "not loaded yet"
   * into "built against the moon's heights" without a sound. Ask `has` first, or await `ensure`.)
   */
  of(world: WorldId): TerrainWorldApi;
  /**
   * Build the ground of `world` from its WorldDef if it is not there yet: tiles or slabs under
   * `ctx.worlds.root(world)`, textures on the GPU, collider in place. Both kinds are raised in
   * slices of a few milliseconds with `ctx.stream.breath()` between them, and the ground's
   * program is compiled before it resolves. Concurrent calls share one build; resolves at once
   * if it is built. REJECTS, leaving nothing behind, if it cannot be built, if the world is
   * 'custom' and nothing was provided (a later call tries again), or if `release` was called
   * while it was being raised. The lookups answer for a new ground at once; a ray
   * (`physics.castRay`) finds it from the physics step after this resolved.
   *
   * CALLER: `ctx.worlds.load(id)` alone. It starts this the moment it is called, in parallel
   * with the pack's import, awaits it before `pack.build`, and turns a rejection into its own
   * `false`. Nobody else needs to call it (the flight and the quick trip call `worlds.load` as
   * soon as the destination is known, which is what gives the ground its head start); whoever
   * does must handle the rejection.
   */
  ensure(world: WorldId): Promise<TerrainWorldApi>;
  /** The ground of a 'custom' world, supplied by its pack before anything is placed on it. */
  provide(world: WorldId, provider: GroundProvider): TerrainWorldApi;
  /**
   * Remove a world's ground. Only `ctx.worlds.unload` calls this, after the world's places are
   * gone (a ground and its places have one lifetime). The home world's cannot be released.
   */
  release(world: WorldId): void;
  /** Ground height at (x, z). Must agree with the physics collider to within a few centimetres. Always finite. */
  heightAt(x: number, z: number): number;
  /** Unit surface normal at (x, z), written to and returned as `target`. */
  normalAt(x: number, z: number, target: THREE.Vector3): THREE.Vector3;
  /**
   * What the ground is made of at (x, z). On a field world the first of these that applies:
   *  1. inside a basin (see BASINS in config): the open ground's kind, bed and beach alike,
   *     although the basin lies inside a zone disc ('regolith' on the moon, as always);
   *  2. on a zone's disc: 'pad';
   *  3. on a road: 'road';
   *  4. on a landform that names a surface (a 'plain' with `surface`; the floor of a glowing
   *     channel is 'lava'), and on the beach and the bed of a 'shore' rim ('sand');
   *  5. elsewhere: the world's `openSurface`, 'regolith' unless it says otherwise.
   * So a zone's disc on a world of ice is still 'pad' (a grip mat), and Mars's dunes, which
   * name no surface, are 'regolith' as they always were. On a world of decks: see
   * `PlatformShape`. 'void' wherever there is no ground.
   */
  surfaceAt(x: number, z: number): SurfaceKind;
  /**
   * The moon's crater bowls on the open ground, largest first. The ground is disturbed out to about
   * two radii from each centre; keep lamps and signposts clear of that, or decorate the lips.
   */
  readonly craters: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
}

export type TerrainSystem = System & TerrainApi;

/* --------------------------------------------------------------------- sky */

/**
 * A look of the sky, the light and the haze: one per world (its `WorldDef.sky`, complete at
 * boot), and 'space' for the flight between them. 'space' is not one look: it resolves to the
 * space NEAR the world at the other end of the blend (black, stars all round, that world's sun
 * size, sun colour and light levels); given alone, near the current world.
 */
export type SkyLookId = WorldId | 'space';

/**
 * A moon or planet drawn in the sky at infinity (it has no depth: everything draws over it).
 * It shows only as far as the look is space, and not before its first `set`: it resolves out
 * of the haze on the climb and dissolves into it on the way down. (The bodies a world's own
 * look lists, `WorldDef.sky.bodies`, are the sky's: nobody adds or places those.)
 */
export interface SkyBody {
  /**
   * `set` drives its quaternion so the same face stays towards the camera; `object.rotateZ()`
   * rolls that face. (Not a ring habitat's: it is stood afresh at every `set` and every frame
   * from where it hangs, `open` and its fixture's roll, or by its `axis` where one is given,
   * so a `rotateZ` on it does not last.)
   */
  readonly object: THREE.Object3D;
  /** Where it hangs (a direction from the camera, any length) and how large: its angular radius in degrees. */
  set(direction: Vec3Like, angularRadiusDeg: number): void;
  /**
   * Ringed bodies, the black hole and a ring habitat: degrees the ring plane (a habitat's own
   * plane) is opened towards the viewer, 0 edge-on to 90 face-on. Starts at the body's own
   * (`rings.open`, `HoleBodyDef.open`, `WheelBodyDef.open`); 0 and without effect on a body
   * with none.
   */
  open: number;
  /**
   * A ring habitat alone: the compass bearing, in degrees, of its LEVEL axis as it stands in
   * the scene. NaN, the default, means none: it stands by where it hangs and `open`, its axis
   * in the upright plane through the line of sight. While it is a number the ring stands with
   * its axis level along that bearing (the end nearer the eye towards it), and `open` and a
   * fixture's roll are not used: the ring as it really stands, seen from any side. CALLER:
   * world/space/globes.ts, for the ring a craft has just left or is coming down on. NaN and
   * without effect on any other body.
   */
  axis: number;
  visible: boolean;
  dispose(): void;
}

/** The lights as they are now. Live objects owned by the sky: read them, never keep or write them. */
export interface SkyLight {
  readonly sunColor: THREE.Color;
  readonly sunIntensity: number;
  /** Unit vector towards the second light (the look's `shineFrom`). */
  readonly shineDirection: THREE.Vector3;
  readonly shineColor: THREE.Color;
  readonly shineIntensity: number;
  readonly fogColor: THREE.Color;
}

/** The satellite train (world/sky/train.ts): a string of steady points in single file. Never named anywhere. */
export interface SkyTrain {
  /**
   * Ring it round a globe hung with `addBody` (Earth or Mars from space): call every frame with
   * what that body was last `set` to; null, or under 8 degrees, takes it away. Its passes over
   * the ground of a world that has one are the sky's own and need no call. Over the home world,
   * once the lander is complete (`ctx.flight.built`), it is ONE point, the ship that waits
   * above: also the sky's own.
   */
  ring(direction: Vec3Like | null, angularRadiusDeg?: number): void;
  /**
   * Tests: start now what the sky on show offers by itself: a ground pass, or over the home
   * world with the lander complete the crossing of the ship that waits (`debug.mode` says
   * which). False where it offers nothing, during a trip between worlds and while a ring is on.
   */
  pass(): boolean;
  readonly debug: { readonly mode: 'off' | 'pass' | 'ring' | 'ship'; readonly count: number; readonly lit: number; readonly phase: number };
}

export interface SkyApi {
  /**
   * Show a look, or a blend of two: `t` 0 is `from`, 1 is `to` (default 1). Colours and light
   * levels blend, haze as a density, star brightness as a ratio; the bodies of each look fade
   * with its weight, and only meteors and lightning switch half way. The sky follows
   * 'world:change' by itself, except while `ctx.worlds.travelling` is true: then whoever
   * directs calls this each frame (to cross-fade through 'space'), and the sky settles on the
   * current world when travelling ends. Cheap: uniforms and light properties only.
   */
  setLook(from: SkyLookId, to?: SkyLookId, t?: number): void;
  /** Blend a passing front over the current ground look. Zero restores the original light and fog. */
  setWeather(strength: number, haze: THREE.Color): void;
  /**
   * Where the shadows are centred. null (the default) follows the rover. The point is kept and
   * read every frame, so a moving object's position can be passed once.
   */
  setFocus(point: Vec3Like | null): void;
  /**
   * A world seen from space (`WORLDS[id].sky.space`), or any round body given as data. The
   * caller places it each frame and disposes it when done. A 'gas' or 'hole' body that was not
   * prepared compiles on its first draw: a hitch, never a wrong picture.
   */
  addBody(kind: WorldId | SkyBodyDef): SkyBody;
  /**
   * Build and compile, without drawing, what the sky needs for `world`: its body from space and
   * the bodies of its own sky (`compileAsync`; only the 'rock' family is compiled at boot).
   * Never rejects; resolves at once when there is nothing to do.
   *
   * CALLERS: `ctx.worlds.load(id)`, and the flight, for a world whose globe it is about to
   * hang. `worlds.load` starts this the moment it is called and awaits it with the rest of the
   * load, so a world that is `loaded` has its sky prepared; the quick trip only calls
   * `worlds.load`. A body that was never prepared still draws: it compiles on its first draw
   * (a hitch, never a wrong picture).
   */
  prepare(world: WorldId): Promise<void>;
  /**
   * Lightning: the fill light and the sky brighten by `strength` (0 … 1) and decay over
   * `seconds` (default 0.35). No light is added. Emits 'sky:flash'. Makes no sound: play the
   * 'thunder' one-shot yourself if it should have one. Ignored with reduced motion.
   */
  flash(strength: number, seconds?: number): void;
  /** The lights as they are now, for shaders that do their own lighting (water). */
  readonly light: SkyLight;
  /** The satellite train: its ring round a globe from space, and a pass for tests. */
  readonly train: SkyTrain;
}

export type SkySystem = System & SkyApi;

/* ------------------------------------------------------------------- water */

/** How a body of water (or of lava) is drawn. One shader for all: every field is a uniform. */
export interface WaterLook {
  shallow: string;
  deep: string;
  sheen: string;
  foam: string;
  /** Opacity over no depth and over deep water. Water: [0.34, 0.9]. Lava: [1, 1]. */
  alpha: readonly [number, number];
  /**
   * Added after the tone curve; the body is then held at 0.94 of its world's
   * `SkyLookDef.bloomThreshold`, so it glows and never blooms. A glowing body shows no glints
   * and its facets crust over in the sheen colour. Default none.
   */
  glow?: string;
  /** Scale of the swell's height, and of its clock. Default 1 and 1. */
  swell?: number;
  pace?: number;
  /** Largest facet, metres. Default 4; 8 for a body with `innerRadius` or `horizon`. A cap: facets follow the triangle budget below it. */
  maxSpacing?: number;
}

export interface WaterBodyDef {
  id: string;
  /** Centre of the (round) body on the ground plane. */
  x: number;
  z: number;
  radius: number;
  /** Height of the still surface. */
  level: number;
  /** Hex tint; defaults to the lake blue. Ignored when `look` is given. */
  color?: string;
  /** No water inside this radius: the island a sea lies round. Default 0 (a disc). */
  innerRadius?: number;
  /** Draw a plain skirt of deep water from `radius` out to this radius, so a sea reaches the haze. Default none. */
  horizon?: number;
  /** Its colours, glow and swell. Default: water in `color`. */
  look?: WaterLook;
  /**
   * False: the rover does not float here and loose props do not bob (lava). Whoever added the
   * body decides what happens to what goes in (the hazard rule is the pack's). Default true.
   */
  swimmable?: boolean;
  /** Surf at its shore, 0 a lake … 1 an ocean. Default 0. */
  surf?: number;
  /** What it sounds like: lapping and splashes ('water'), a low seethe ('lava'), or nothing. Default 'water'. */
  sound?: 'water' | 'lava' | 'none';
}

/** Something that lifts the surface of one body of water for a while: a wave (see `WaterApi.lift`). */
export interface WaterLift {
  /**
   * Metres the surface stands above its still level at (x, z) right now; never below it (the
   * body's own sheet is not redrawn: whoever lifts the water draws what rises). Asked several
   * times a fixed step and a frame: must not allocate, and reads nothing but its arguments
   * and state stepped in a `fixedUpdate`.
   */
  heightAt(x: number, z: number): number;
}

/**
 * Bodies of water. A place that owns a basin (see BASINS in config) fills it with `add`; the
 * rover floats and paddles wherever `levelAt` is above its hull, and loose props bob. A sea is
 * one ring-shaped body (`innerRadius`) added by its world's pack; a lava lake is a body with a
 * lava `look` that is not `swimmable`. The sheet hangs under the group of the world it lies on.
 */
export interface WaterApi {
  add(def: WaterBodyDef): { remove(): void };
  /**
   * Height of the still surface of water a thing can FLOAT in above (x, z), or -Infinity:
   * outside every body, inside a body's `innerRadius`, and over a body that is not
   * `swimmable` (lava has no level here, which is what keeps the rover out of it: ask
   * `bodyAt` and read its `level`). A body is a disc or a ring at one level, so this is also
   * finite over its beach, where the ground stands above the water: compare with
   * `terrain.heightAt` to know whether there is water over the ground. To keep something off
   * EVERY liquid, lava included, test `bodyAt(x, z)` and its `level` instead.
   */
  levelAt(x: number, z: number): number;
  /** The body whose surface lies over (x, z), or null: ask it whether it is `swimmable`. */
  bodyAt(x: number, z: number): WaterBodyDef | null;
  /**
   * How far the drawn surface stands above (or below) the still level at (x, z) right now, in
   * metres (a few centimetres of swell). Visual only: add it to `levelAt` for things that
   * ride the water, such as buoys. It is the swell as drawn: 0 outside every body of water, and
   * fading to 0 over the shallows (water under about 0.9 m). It includes what lifts the body
   * (`lift`).
   */
  swellAt(x: number, z: number): number;
  /**
   * Lift the surface of body `id` until called again with null. One lift a body; a no-op for an
   * unknown id. The rover floats on the lifted surface, loose things bob on it, spray is thrown
   * at it, the camera keeps its lens over it and `swellAt` includes it. `levelAt` stays the
   * STILL level. Whoever sets it clears it in `dispose`; removing the body drops it.
   */
  lift(id: string, lift: WaterLift | null): void;
  /** The lift of the body over (x, z), metres; 0 where nothing is lifted. */
  liftAt(x: number, z: number): number;
  /** A ring of spray and ripples on the surface, with its sound. `strength` 0 … 1. No-op away from water. */
  splash(x: number, z: number, strength: number): void;
  /** One quiet ripple ring spreading to `radius` metres. `strength` 0 … 1. No-op away from water. */
  ripple(x: number, z: number, radius: number, strength: number): void;
  readonly bodies: readonly WaterBodyDef[];
}

export type WaterSystem = System & WaterApi;

/* ------------------------------------------------------------------- rover */

/**
 * Something that pushes the rover: a wind, a pull towards a point (see `RoverApi.addPush`).
 *
 * What to expect: on its wheels the rover's tyres cancel side slip up to their grip every
 * step, so a steady side push below that does nothing; a push is felt in the air, along the
 * heading, when it turns the nose (`lever`) or, where it says so, when it steers a coasting
 * rover (`steer`). Past the grip the tyres let go all at once: soften that with `setGrip` if
 * it should be gradual.
 */
export interface RoverPush {
  /**
   * The world it acts on. It is sampled only while that is the current world, and it comes
   * back by itself when the rover returns: a pack ALWAYS sets this to its own world, adds its
   * push once when it is built and removes it in `dispose`. Absent: it acts on every world.
   */
  readonly world?: WorldId;
  /**
   * The acceleration for this step, m/s² in scene axes (any direction, up included), written to
   * `out` (zeroed before the call). Called by the rover once per fixed step with its position
   * and velocity; never while the game is paused. It is also called, with a zero velocity,
   * for a spot the rover is about to be put back on after a fall: it must depend on nothing
   * but its arguments and state stepped elsewhere. Must not allocate. A wind that should feel
   * like air is a drag on the velocity it is given (`k * (wind - velocity)`), not a constant.
   */
  sample(position: Readonly<Vec3Like>, velocity: Readonly<Vec3Like>, out: Vec3Like): void;
  /** Share of it felt with two or more wheels on the ground, 0 … 1. Default 1. A wind: about 0.4. */
  grounded?: number;
  /**
   * Metres ahead of the centre of mass at which it acts: with a lever a wind turns the nose
   * downwind and a pull turns it inward. Default 0.
   */
  lever?: number;
  /**
   * How far it also bends the path of a COASTING rover on its wheels, as a share of the turn
   * a free-rolling body would make under it (1: the path curves as if the tyres did not hold
   * against it). The front wheels are turned towards it, a little, while the throttle is
   * released; under power, on the handbrake, held, at rest or in the air it does nothing.
   * Default 0.
   */
  steer?: number;
  /**
   * The rover's whip antenna hangs towards the SUM of all pushes, by this many radians per
   * m/s² (of the pushes sampled on a step, the largest `whip` counts). Default 0: the antenna
   * answers the chassis alone. (Only while the rover stands on its wheels or floats: in the
   * air, and weightless, the antenna answers the chassis alone whatever pushes.)
   */
  whip?: number;
  /**
   * This push is WEIGHT (a ship's burn): for as long as it presses the rover down on its
   * wheels the engine labours, its drive scaled by g / (g + what such pushes add). Default false.
   */
  laden?: boolean;
}

/** How a weightless rover moves (`RoverApi.setWeightless`). Every field has a default. */
export interface WeightlessSpec {
  /** Speed along the nose at full throttle, m/s. Default 8. */
  speed?: number;
  /** Speed astern at full reverse, m/s. Default 5. */
  reverse?: number;
  /** Speed up (hop held) and down (boost held), m/s. Default 6. */
  climb?: number;
  /** Yaw rate at full steer, rad/s. Default 1.4. */
  turn?: number;
  /** How quickly the velocity comes to what is asked, 1/s: let go at speed v, it drifts v / response metres. Default 1.6. */
  response?: number;
  /**
   * Spin. Above 0 the steering no longer SETS the yaw rate, it CHANGES it, by this many rad/s²
   * at full steer, and the rate is kept when the stick is let go (`turn` is then the fastest
   * it may be spun). The brake, or a hold, takes the spin off as it takes the way off. While
   * it is above 0 a push's `lever` turns nothing: a rover whose yaw is a kept spin is on no
   * vane. For a place where a rotation has to be matched (the black hole's dock). Default 0:
   * the steering sets the rate, and the nose stops as it is let go.
   */
  spin?: number;
}

/** The pit's mechanical and lighting choices, independent of the passport's paint. */
export interface RoverSetup {
  wheels: 'classic' | 'vanes' | 'rally';
  suspension: 'balanced' | 'soft' | 'firm';
  exhaust: 'ion' | 'ember' | 'violet';
  headlights: 'warm' | 'ice' | 'mint';
  cabin: 'standard' | 'survey' | 'night';
}

export interface RoverApi {
  /** Fit the garage choices without moving the rover or changing its livery. */
  setGarage(setup: Readonly<RoverSetup>): void;
  /** Expedition kit level (0–3) and remaining hull integrity (0–100). Timed runs keep the stock tune. */
  setExpedition(level: number, integrity: number): void;
  /** Hull plates still fitted and those tumbling clear of the rover. */
  readonly armour: { readonly fitted: number; readonly flying: number };
  /** Current stiffness per unit mass on the first wheel, read back from the controller. */
  readonly springRate: number;
  /** Visual root of the chassis. Follows the physics body. */
  readonly group: THREE.Object3D;
  readonly body: RAPIER.RigidBody;
  /** Interpolated world position of the chassis centre. Read-only — do not mutate. */
  readonly position: THREE.Vector3;
  readonly quaternion: THREE.Quaternion;
  /** World linear velocity, m/s. Read-only. */
  readonly velocity: THREE.Vector3;
  /** Unit world-space forward vector. Read-only. */
  readonly forward: THREE.Vector3;
  /** Heading in radians derived from `forward` (see conventions). */
  readonly heading: number;
  /** Signed speed along `forward`, m/s. */
  readonly speed: number;
  /**
   * At least two wheels touch the ground. False while afloat in deep water (and it can be true
   * in the shallows, where the hanging wheels reach the bed): `grounded || swimming` is the
   * test for "not in the air". (A weightless rover is neither, and is not in the air either:
   * see `setWeightless`.)
   */
  readonly grounded: boolean;
  /** Boost reserve, 0 … 1. */
  readonly boostEnergy: number;
  /** Afloat: the hull is in water deep enough to carry it (see `ctx.water`). */
  readonly swimming: boolean;
  /**
   * Place the rover on its wheels at (x, z), at rest: on open ground it is set down on the
   * slope as it lies; afloat where the water is deep enough. Pass `surfaceY` to stand it level
   * on something solid above the ground instead (the height of a deck or a float the place
   * built there). A point on another world also changes world: `ctx.worlds.enter` is called
   * after the body has moved and before 'rover:teleport'. Works while stowed.
   *
   * REFUSED, before anything moves (an error is logged), when the point lies on a world that
   * is not loaded (`ctx.worlds.loaded(worldAt(x, z).id)` is false): await `ctx.worlds.load`
   * first. Where there is no ground at (x, z) and no `surfaceY` is given (a void, a ring's
   * gap), the rover is stood on whatever solid thing lies under the point, and failing that
   * on the spawn of that world's `home`.
   */
  teleport(x: number, z: number, heading?: number, surfaceY?: number): void;
  /**
   * Return to the spawn of the current (or nearest) zone, upright and at rest: the visitor's
   * own reset. (A rover that FELL off its world is recalled as the world's `recall` says: to
   * that same spawn, or to where it last stood safely.) Called by a place, 'rover:respawn'
   * carries the cause 'recall'.
   */
  respawn(): void;
  /**
   * Treat the rover as having fallen off its world NOW: it is put back as the world's `recall`
   * says (where it last stood safely, or the nearest place), and 'rover:respawn' carries the
   * cause 'fall'. For a pack whose fall ends somewhere other than `fallY` (Saturn's cloud
   * tops). Ignored while stowed.
   */
  recall(): void;
  /** Top up the boost reserve by `amount` (0 … 1); with no argument, fill it. Re-arms a reserve that ran dry. */
  refillBoost(amount?: number): void;
  /**
   * Hold the rover where it is (brakes on; driving, boost and hop ignored) until released. For
   * countdowns and set-pieces. Whoever holds it must release it, also when their run is cancelled.
   * Expedition parking is separate so another hold can take over as the pilot returns.
   */
  setHeld(held: boolean, owner?: 'expedition'): void;
  readonly held: boolean;
  /**
   * Put the rover away (a set-piece that owns it, as the black hole's fall does: no trip
   * between worlds stows it): body off, mesh, dust, tracks and shadow hidden, engine silent;
   * reset, recall, `respawn()`, hop and auto-righting ignored. `speed` and `velocity` read
   * zero while stowed; `grounded` and `swimming` keep their last values. Unstow after
   * `teleport` to bring it back at rest exactly where it was put.
   */
  setStowed(stowed: boolean): void;
  readonly stowed: boolean;
  /**
   * The box the hull sweeps, in the rover's own axes, metres: half its width and length, and
   * the heights of its underside and top above the wheel bottoms. For "is the rover about to
   * hit this" tests.
   */
  readonly footprint: { readonly halfWidth: number; readonly halfLength: number; readonly bottom: number; readonly top: number };
  /**
   * A new translucent, non-colliding copy of the rover's body for replays ("ghosts"). The caller
   * adds it to the scene, sets its position and quaternion each frame (same origin as `group`)
   * and calls `userData.dispose()` on it when done. `userData.fade` is `{ value: number }`,
   * 0 … 1 and 1 at first: how much of it shows. `userData.tint(color)` recolours it. A ghost
   * wears no outfit.
   */
  makeGhost(color?: string): THREE.Object3D;
  /**
   * Dress the rover: its three paints, the pennant on the whip, the extra lamps, the ring of
   * lights (src/contract/outfit.ts). Colours and vertices of meshes the rig already draws are
   * rewritten: no mesh, material, program, draw call or shadow is added. The paint turns over
   * 0.6 s; `cut`, reduced motion, a paused game or a stowed rover changes it at once. The
   * object is read during the call and not kept. Works while stowed.
   */
  wear(outfit: Readonly<RoverOutfit>, opts?: { cut?: boolean }): void;
  /** What it wears and how that is drawn right now: one live object, read-only. */
  readonly outfit: Readonly<RoverOutfitState>;
  /**
   * Add something that pushes the rover until its handle is removed. All pushes are summed
   * once per fixed step (clamped to 40 m/s²) and applied before the vehicle is solved.
   *  - A held or stowed rover feels no push (countdowns stay put).
   *  - A rover parked on its brakes holds while the push along the ground is at most the park
   *    brake's strength (6 m/s² on the moon, growing with gravity); beyond that the hold lets go.
   *  - A push with a `world` is sampled only while the rover is on that world; nothing is ever
   *    dropped behind its owner's back, so a pack adds its push once and it is there again on
   *    every return. Whoever adds a push removes it in `dispose`.
   */
  addPush(push: RoverPush): { remove(): void };
  /**
   * Sum of all pushes on the last fixed step, m/s² in scene axes, before the share felt on
   * the wheels (`grounded`). Read-only (a wind arrow on the HUD, the audio's wind, dust
   * drift). Zero when there is none, and while the rover is held or stowed.
   */
  readonly push: THREE.Vector3;
  /**
   * Scale the tyres' grip (both the driving and the handbrake budget): 1 is the world's own
   * `feel`, below 1 is ice, above 1 a grip mat. Clamped to 0.2 … 3. It only stores a number,
   * so a pack may call it every fixed step with what the ground under the rover wants (the
   * simplest way to stay right after a teleport or a recall). Back to 1 on 'world:change',
   * so a world that never calls it is never left with another world's grip.
   */
  setGrip(scale: number): void;
  /**
   * Weightless, for a place with no ground under it (the black hole's tesseract). While set:
   *  - no gravity; the wheels are not solved (`grounded` and `swimming` are false; no hop, no
   *    boost, no brakes, no tracks, no landing); pitch and roll are locked level: it only yaws;
   *  - `throttle` thrusts along the nose, `steer` turns it, `hop` held rises and `boost` held
   *    sinks; let go, it drifts to rest within a few metres. `brake` held, or `setHeld(true)`,
   *    brings it to rest three times as fast;
   *  - SUSPENDED: `fallY`, the world's radius with its dwell, its signal and its recall
   *    radius, buried, stranded, wedged, righting, and the notes of where it last stood
   *    safely. WHOEVER SETS IT OWNS THE BOUNDS and sends a rover that leaves them home itself;
   *  - STILL HONOURED: setHeld, setStowed, pushes (`addPush`), teleport, respawn(), recall(),
   *    and the reset key (which respawns: a weightless rover cannot lie on its side).
   * IT ENDS BY ITSELF on anything that places the rover (teleport, respawn, recall, the reset
   * key) and on a 'world:change' that is not `carried`: the world's own gravity is back before
   * 'rover:teleport' or 'rover:respawn' is heard. Whoever wants it to go on sets it again from
   * that listener. null ends it. Set while it is set, only the numbers change. It may be set
   * while the rover is stowed. Every change of `weightless` emits 'rover:weightless'.
   */
  setWeightless(spec: WeightlessSpec | null): void;
  /** See `setWeightless`. */
  readonly weightless: boolean;
  /**
   * Move the rover by a vector with everything about it as it was: heading, speed, spin, the
   * wheels, weightlessness, a righting in progress. For whoever carries it: a lift's platform
   * under its wheels, a ship put somewhere else with the rover inside. The body moves, the
   * drawn pose moves by the same vector (no smear, no snap) and 'rover:shift' { dx, dz, dy,
   * by: 'carry' } is emitted at once, so the camera and whatever follows the rover move in the
   * same step and the picture does not change. NOT a placement: no 'rover:teleport', nothing
   * cuts, and the world is not changed (where the vector crosses into another world's cell,
   * call `ctx.worlds.enter(id, { carried: true })` after it). Call it from a `fixedUpdate`
   * that runs before the rover's. Ignored while stowed and for a vector that is no number.
   * Where it last stood safely is forgotten.
   */
  shift(dx: number, dy: number, dz: number): void;
  /**
   * Shelter the rover from the worlds FOR ITS NEXT STEP: a push that carries a `world` is not
   * sampled then (inside a hull no wind blows; in open space no world's own pull reaches).
   * Pushes without a world act as ever. A one-step latch: the rover forgets it as it samples
   * its pushes, so whoever wants it sets it in every fixed step, from a `fixedUpdate` that runs
   * before the rover's, and it ends by itself the step they stop. `false` takes it back at once.
   */
  setSheltered(sheltered: boolean): void;
  /** Set and not yet used: true between `setSheltered(true)` and the rover's next step. */
  readonly sheltered: boolean;
  /**
   * Wipe the tracks, dust, trail and foam it has laid (they hang in the scene, not under a
   * world: a ship is about to leave this ground in the picture).
   */
  clearTracks(): void;
  /**
   * Tell the head where to look, radians from the nose (yaw: positive to the left; pitch:
   * positive up), until released with null. The cockpit view looks through the head
   * (core/camera/seat.ts), and the head, and its shadow, turn where the visitor looks. While
   * set, the head does not look into the turn, at what is in focus or about itself. Only two
   * numbers are kept, not the object: call it every frame with what the view shows. null
   * gives the head back, from where it was left.
   */
  setGaze(gaze: { readonly yaw: number; readonly pitch: number } | null): void;
  /**
   * How the sprung body stands on its springs as last drawn, radians: `pitch` about its right
   * axis (positive: nose up, the squat under power; negative: the dive under brakes), `roll`
   * about its tail-ward axis (positive: right side up). At most 0.07 and 0.075 on wheels,
   * 0.13 of roll afloat, and 0 with reduced motion. The head hangs on that body: the cockpit
   * view takes both, so the eye rides where the head is drawn. One object, written every frame.
   */
  readonly sway: { readonly pitch: number; readonly roll: number };
}

export type RoverSystem = System & RoverApi;

/* ------------------------------------------------------------------ camera */

/** One scripted view. The rig keeps the object and reads it every frame: move it by writing to it. */
export interface CameraShot {
  position: Vec3Like;
  target: Vec3Like;
  /** Vertical field of view, degrees. Default: the game's. */
  fov?: number;
  /**
   * Roll about the view axis, radians. Default 0. Applied as `camera.rotateZ(roll)`: positive
   * rolls the camera anticlockwise, so the horizon tilts clockwise on screen.
   */
  roll?: number;
}

/** Photo mode's view: an orbit round the rover (see `CameraApi.setPhotoView`). Angles in radians. */
export interface PhotoView {
  /** Heading convention: 0 puts the camera south of the rover, looking north; it grows as the camera goes round to the east. */
  yaw: number;
  /** Elevation of the camera above the rover; below zero it looks up at it. */
  pitch: number;
  /** Metres from the rover. */
  distance: number;
  /** Vertical field of view, degrees. */
  fov: number;
  /** Roll about the view axis, as `CameraShot.roll`. */
  roll: number;
}

/**
 * Something other than the rover for the chase view to turn round (`CameraApi.setSubject`).
 * The rig keeps the object and reads it every frame: move it by writing to it.
 */
export interface CameraSubject {
  /** The point the view turns round, scene coordinates. */
  readonly position: Readonly<Vec3Like>;
  /** The way the resting view looks, heading convention (0: the lens stands south of it and looks north). */
  readonly heading: number;
  /** Metres from the lens to `position` at rest, before the visitor's zoom and the upright-screen scale. */
  readonly distance: number;
  /** How far below the middle of the picture `position` sits, as a share of the vertical field of view. Default 0. */
  readonly drop?: number;
  /** The subject's own solid body: its colliders are left out of the lens's probe (the pivot is inside them). */
  readonly body?: RAPIER.RigidBody | null;
  /**
   * Where the world in the picture stands off its physics (a ship climbing: the world's group
   * is sunk and slid, its colliders, its ground and its body are not). The rig makes its ground
   * lookups, its world-body test and its probe at `point - offset`. Read every frame. Default none.
   */
  readonly offset?: Readonly<Vec3Like>;
}

export interface CameraApi {
  /** Yaw of the current view direction on the ground plane (radians, heading convention). */
  readonly yaw: number;
  /** Add trauma (0 … 1) that decays into screen shake. Ignored when `ctx.reducedMotion`. */
  shake(amount: number): void;
  /**
   * Sweep from the establishing view down to the rover. Resolves when the follow camera takes
   * over. The rig starts this itself on the `start` event, so nobody else needs to call it;
   * a second call returns the sweep in flight, or resolves at once if the follow camera is active.
   */
  playIntro(): Promise<void>;
  /** Tests: pin the orbit angles (degrees) and distance around the rover. null restores normal behaviour. */
  setDebugView(view: { yaw: number; pitch: number; distance: number } | null): void;
  /** Tests: detach from the rover and look from `position` at `target`. null re-attaches. */
  setFreeView(view: { position: Vec3Like; target: Vec3Like } | null): void;
  /**
   * Cinematics: look through `shot` until released with null. Whoever directs writes the
   * shot's position, target, fov and roll in its own `update` (which runs before the rig's);
   * shake still applies; orbit and zoom input is ignored. `blend` seconds ease from the view
   * before (on entry) or to the chase view behind the rover (on release); 0 or reduced motion
   * cuts, and so does a blend between poses more than 160 m apart. A shot avoids nothing: keep
   * it out of the ground and of structures yourself, and never aim it straight up or down.
   * A trip between worlds is PLAYED (world/flight) and takes no scripted view: the black hole's
   * finale is the cinematic that is left, where it is still directed. The view of the pad
   * while a lander section is set down is not scripted either: it is a subject's
   * (`setSubject`), and the visitor's.
   */
  setScripted(shot: CameraShot | null, opts?: { blend?: number }): void;
  readonly scripted: boolean;
  /**
   * The picture is not the chase view round the rover: a free view (`setFreeView`), a
   * scripted one or a subject's (`setSubject`). The world is then drawn with its own curve and
   * without the rover's dome (src/core/edge.ts). Photo mode is not away: it turns round the
   * rover.
   */
  readonly away: boolean;
  /**
   * Photo mode: write the view as it stands into `out`, as an orbit round the rover (its field
   * of view as it is, no roll). Where a photo view starts: handed straight to `setPhotoView`,
   * the camera stays where it is and only turns to put the rover in the middle of the frame.
   */
  readOrbit(out: PhotoView): PhotoView;
  /**
   * Photo mode: hold the camera on a free orbit round the rover until released with null. The
   * game is paused meanwhile and nothing updates the rig, so the view is placed AT ONCE, on
   * every call: call it every frame while it is held. It keeps out of the ground and of the
   * world's body like every view, and of nothing else (structures do not push it in). The
   * first call remembers the camera as it stands: the next 0.45 s of calls ease from that pose
   * into the orbit (a cut with reduced motion), and null puts back exactly that pose, so the
   * chase view, a scripted shot or a test view goes on as if nothing had happened. Without a
   * rover there is nothing to orbit and the call does nothing.
   */
  setPhotoView(view: PhotoView | null): void;
  /**
   * Turn the chase view round `subject` instead of the rover (a ship while the visitor has its
   * helm; the lander's stack while a section is set down), until released with null.
   *  1. The view is the visitor's in everything: drag, wheel, pinch, zoom, a pad's right stick,
   *     the pitch of `setRest`, shake.
   *  2. The pivot is `subject.position` itself: no lift, no smoothing, no jump test, never lost;
   *     the lens may go under it. No lean, look-ahead, focus assist, clutter probe or raise-over.
   *     Ground, world body and structures are avoided as ever, at `point - subject.offset`,
   *     with `subject.body` left out.
   *  3. It rests behind `subject.heading` at the `setRest` pitch and returns 2.6 s after a drag.
   *  4. While set: 'rover:teleport' and 'rover:respawn' neither cut it nor clear the rest hint,
   *     'world:change' only takes on the new world's far plane and body, 'rover:shift' moves
   *     nothing of it.
   *  5. `away` is true; `scripted` stays false. The far-cull is not opened by its height.
   *  6. `blend` seconds ease from the view as it stands (a cut with reduced motion, or between
   *     poses further apart than 160 m and than 1.3 times the distance the subject's view
   *     rests at: as it stands when it is let go, zoomed all the way out when it is taken).
   *     null hands back to the chase view behind the rover over `blend`.
   *  7. A scripted or test view set meanwhile wins, and the subject's view resumes after it.
   */
  setSubject(subject: CameraSubject | null, opts?: { blend?: number }): void;
  readonly subject: CameraSubject | null;
  /** The visitor's zoom as the view now has it: 1 at rest, 0.5 all the way in, 2.3 all the way out. */
  readonly zoom: number;
  /**
   * A hint to the chase view, for a place that has something to show above or below the rover
   * (the black hole's fall) or that is a room (a ship's deck): where the view RESTS. `pitch` is
   * the elevation of the camera about the rover, radians (below zero the lens is under it,
   * looking up past it), held to what a drag may reach. The view eases to it when the visitor
   * is not dragging, exactly as it eases to its own rest, and a cut lands on it; a drag always
   * wins, and the view comes back to the hint afterwards at its usual pace. `distance`: metres
   * the lens rests from the rover before the visitor's zoom, in place of the rig's own 13 (a
   * room: 2.5 … 13). `fov`: the least vertical field of view, degrees (42 … 75), where a room
   * wants a wider lens. `lift`: degrees the resting look is raised above where it would point
   * (0 … 20): the rover sits lower in the picture and what stands tall ahead of it comes in.
   * All three ease over about half a second, a cut lands on them, and they go with the pitch.
   * They do not apply to a subject. null puts the rig's own rest back, and so does each field
   * that is left out. Nothing else changes: not the yaw. Cleared by the rig on a
   * 'world:change' that is not `carried` and whenever the rover is placed ('rover:teleport',
   * 'rover:respawn'; not while a subject is set): whoever wants it after a move it made itself
   * sets it again after the move.
   */
  setRest(rest: { pitch?: number; distance?: number; fov?: number; lift?: number } | null): void;
  /**
   * The visitor's view of the rover: from behind it (the chase view) or from its own eye, the
   * camera on its mast (the cockpit view: core/camera/seat.ts). The rig keeps the choice
   * between visits and changes it on 'action:view' and 'view:set'.
   */
  readonly view: CameraView;
  /**
   * The picture is from the rover's eye on this frame. False with `view` 'cockpit' while
   * something else has the camera (the start screen and its sweep, a scripted or test view,
   * a subject, photo mode), while the rover is put away, during a run that is played at the
   * bumper (`SEAT.outside`), and while the head cannot have the picture: the rover on its side
   * or roof, something solid in the head's place, the ground, the water or the world's body
   * over the eye (the view is out at the chase view until it can come back). From the seat the
   * picture is the rover's own: `away` stays false, the orbit input looks round and zooms the
   * lens, a `setRest` hint tilts the gaze's rest as it tilts the chase view's line of sight (a
   * room's hint does not) and widens the lens as it widens the chase view's (a room's does
   * not), shake and the boost's kick apply.
   */
  readonly seated: boolean;
  /** As 'view:set', for whoever has the rig in hand (tests). `cut`: no flight in or out. */
  setView(view: CameraView, opts?: { cut?: boolean }): void;
  /**
   * The resting view in force, as `setRest` last left it: the pitch in radians (null: the rig's
   * own), the distance in metres (the rig's own 13 where nobody asks), the least field of view
   * and the lift in degrees (0: none). The rig keeps ONE hint: whoever shares it with other
   * places (a port's view, where the black hole's finale sets its own) reads here whose it is
   * before replacing or clearing it. One object, reused: read it, do not keep it.
   */
  readonly rest: Readonly<{ pitch: number | null; distance: number; fov: number; lift: number }>;
}

export type CameraSystem = System & CameraApi;

/* ------------------------------------------------------------------- audio */

export type SfxName =
  | 'ui-hover'
  | 'ui-open'
  | 'ui-close'
  | 'zone'
  | 'focus'
  | 'ping'
  | 'hop'
  | 'land'
  | 'boost'
  | 'respawn'
  // Activities. The audio system plays the first six by itself from the `activity:*` events.
  | 'countdown'
  | 'go'
  | 'checkpoint'
  | 'finish'
  | 'record'
  | 'buzzer'
  // For the places to play.
  | 'score'
  | 'whistle'
  | 'collect'
  | 'splash'
  // A shot that the keeper stops, and one that goes wide (or any near miss).
  | 'save'
  | 'miss'
  // The rocket: ignition, a stage dropping away, the engine's dying tail, a heavy part seated,
  // a pneumatic door or ramp.
  | 'ignite'
  | 'stage'
  | 'cutoff'
  | 'latch'
  | 'hatch'
  // Thunder: for whoever draws a flash (`ctx.sky.flash`, 'sky:flash'). `volume` is its size,
  // `rate` is its distance: 1 a crack overhead, 0.5 and below the most distant roll. Refused
  // within 1.5 s of the last one. A bed's own scheduled thunder is the same sound.
  | 'thunder'
  // A rock from the sky landing (world/meteors): the thump the ground carries, a rumble, grit
  // raining back. `volume` is its size (1 a crater, 0.45 a pebble); `rate` below 1 is far off.
  | 'strike';

/**
 * Machines: a voice of their own, built on first use. 'dial' and 'carrier' are the two plain
 * tones of a radio that is tuned by ear (see `AudioApi.loop`).
 * 'roller': a wall of water coming in; `tone` 0 is its rumble at sea, 1 the hiss of it breaking.
 */
export type MachineLoop = 'thrust' | 'crane' | 'dial' | 'carrier' | 'roller';
/**
 * Weather: these have no voice of their own. They steer the layers of the world's bed (its
 * wind, its rumble and thunder, its drone) on top of the amount the world's data gives.
 */
export type WeatherLoop = 'wind' | 'storm' | 'drone';
/** Sustained sounds steered frame by frame (see `AudioApi.loop`). */
export type LoopName = MachineLoop | WeatherLoop;
/** How loud the generated score is, apart from the sound as a whole: 0 off, 1 low, 2 as it was mixed, 3 forward. */
export type MusicLevel = 0 | 1 | 2 | 3;

export interface AudioApi {
  readonly muted: boolean;
  setMuted(muted: boolean): void;
  /** Must be called from a user gesture; creates/resumes the AudioContext. Safe to call repeatedly. */
  unlock(): void;
  /**
   * `volume` and `rate` scale the level and the pitch. Two sounds read them differently: for
   * 'collect', `rate` is snapped to the nearest note of the scale (so a streak climbs in tune);
   * for 'splash', `volume` also sets the size of the splash. `at` is where it sounds from:
   * panned and faded with distance from the rover, as collisions are.
   */
  play(name: SfxName, opts?: { volume?: number; rate?: number; at?: Vec3Like }): void;
  /**
   * A sustained sound, steered per frame: call it once a frame for as long as it should be
   * heard. `level` 0 … 1 is loudness; `tone` 0 … 1 brightness (thrust: throttle; crane: speed);
   * `at` a world position (leave it out for "all around": the ship the visitor rides in).
   * Left out, `tone` follows `level`; `at` is panned from the camera and faded by its distance
   * from the rover. A loop that is not fed for a quarter of a second fades out by itself, so a
   * cancelled flight can never leave the roar on; to cut one at once feed it level 0 for a few
   * frames. Works before the first user gesture and while muted.
   *
   * The two tuning tones read `tone` as their PITCH instead: 0 … 1 is two octaves up from A3,
   * even by pitch (`tunerTone` in audio/shared.ts turns a frequency into it). 'carrier' is the
   * station's tone and 'dial' the set's own. Nothing else is done to them: sounding together
   * they beat against each other, slower the nearer their pitches, and that is the instrument.
   *
   * The weather loops steer the bed of the current world instead of sounding by themselves:
   *  - 'wind': `level` adds to the bed's wind; `tone` raises its pitch and quickens the gusts.
   *  - 'storm': `level` adds to the bed's rumble and shortens its thunder's rest; `tone` opens it.
   *  - 'drone': `level` adds to the bed's drone; `tone` sags its pitch and slows its beat.
   * Unfed for a quarter of a second, a layer falls back to the bed's own amount. Ignored while
   * `ctx.worlds.travelling` and while a quick trip is behind its curtain. A pushed layer never
   * exceeds 1.5 times its full strength, and a weather loop does nothing on a world whose bed
   * has no such layer. A pack's systems only update on their own world, so the steering lets
   * go by itself on leaving.
   */
  loop(name: LoopName, level: number, opts?: { tone?: number; at?: Vec3Like }): void;
  /**
   * One musical note, in tune with the bed and the score. `degree` is a step of the outpost's
   * pentatonic scale (13 = A4, +5 = one octave up; fractions are rounded). Notes overlap freely.
   * The 'bass' voice sounds one octave below the degree asked for (degree 5 is D2). Default
   * lengths: chime 3 s, pluck 0.7 s, pad 2.8 s, bass 2 s. Calls made in the same frame are timed
   * from the same instant, so `delay` lays out a figure exactly. Notes are refused while the
   * game is paused or muted, and those scheduled ahead are dropped on pause, mute or a hidden tab.
   */
  tone(
    degree: number,
    opts?: { volume?: number; duration?: number; voice?: 'chime' | 'pluck' | 'pad' | 'bass'; delay?: number },
  ): void;
  /**
   * A set-piece raises the score (audio/score.ts): `level` 0 … 1 joins what its energy follows.
   * FEED IT EVERY FRAME while it should hold, as a loop is fed; unfed it is let go within half
   * a second. Nothing where there is no score. CALLER: the black hole's finale (the share of
   * its lights that are up).
   */
  swell(level: number): void;
}

export type AudioSystem = System & AudioApi;

/* ------------------------------------------------------------ interactions */

export interface CardData {
  /** Small line above the title. */
  kicker?: string;
  title: string;
  body?: string;
  /** Extra short paragraphs or facts under the body. */
  facts?: { label: string; value: string }[];
  tags?: string[];
  /** First link is the primary action (opened by the interact key). */
  links?: { label: string; href: string }[];
  /** Hex accent colour. */
  accent?: string;
}

/**
 * Why the rover was put back. 'reset': the visitor's reset key. 'range': it went past its
 * world's reach (the signal ran out, or it crossed the recall radius). 'fall': it fell off its
 * world or went under the ground. 'stranded': it hung where it could not drive on.
 * 'recall': a place asked for it through `rover.respawn()`.
 */
export type RespawnCause = 'reset' | 'range' | 'fall' | 'stranded' | 'recall';

/* A chapter exhibit replaces the ordinary interaction click with one generated sound. */
export type InspectSound = 'camera' | 'buoys' | 'football' | 'dumbbell' | 'loop' | 'guitar' | 'turntable' | 'easel' | 'lens' | 'globe' | 'plant' | 'lantern';

/**
 * Something the rover can drive up to. While the rover is within `radius` (XZ distance)
 * the nearest interactable is "focused": the UI shows its card/prompt, and the interact
 * action activates it.
 */
export interface Interactable {
  id: string;
  /** World position of the trigger centre (Y is ignored for the distance test). */
  position: THREE.Vector3;
  radius: number;
  /** Verb phrase for the prompt, e.g. "Open project". */
  prompt: string;
  /** Shown by the UI while focused. */
  card?: CardData;
  inspectSound?: InspectSound;
  /** Optional local action in addition to the primary prompt, for tools at a stand. */
  secondary?: { label: string; activate(): void };
  /** Opened in a new tab on activate when no `onActivate` is given. */
  href?: string;
  onFocus?(): void;
  onBlur?(): void;
  /** Overrides the default activate behaviour (open `href`). */
  onActivate?(): void;
  /**
   * An offer that travels with the rover (a "Try again" that follows it after a run): it is
   * always the nearest thing there is, so it is focused only where the rover is at nothing
   * else. Without this a riding prompt takes the interact key from every pad, board and ship
   * for as long as it lasts.
   */
  yields?: boolean;
  /**
   * Offered only to a rover that is on or in a ship (`ctx.flight.aboard`); everything without
   * it is offered only to one that is not, and to none that flies itself. Prompts reach in
   * plan only: this is what keeps a deck's prompt from the ground under it.
   */
  aboard?: boolean;
}

export interface InteractionApi {
  add(item: Interactable): void;
  remove(id: string): void;
  readonly focused: Interactable | null;
  readonly all: readonly Interactable[];
}

/* -------------------------------------------------------------- activities */

export type Medal = 'gold' | 'silver' | 'bronze';

/** A timed or scored challenge that belongs to a place. */
export interface ActivityDef {
  id: string;
  zone: ZoneId;
  /** Shown on the HUD and in the records list, e.g. "Hot lap". */
  title: string;
  /** 'time': seconds, lower is better. 'score': a count, higher is better. */
  kind: 'time' | 'score';
  /** Word after a score, e.g. "goals". */
  unit?: string;
  /** The same word for a score of exactly 1, e.g. "goal". Defaults to `unit`. */
  unitOne?: string;
  /** What one go is called, e.g. "lap": the HUD says "Last lap" for a chained run. Default "run". */
  runNoun?: string;
  /** Decimal places shown for a score (default 0), e.g. 1 for a distance in metres. */
  decimals?: number;
  /** Marks for [gold, silver, bronze], in the activity's own unit. */
  medals?: readonly [number, number, number];
  /** Keep running when the rover leaves the zone (default: the run is cancelled). */
  roaming?: boolean;
  /**
   * Seconds a run lasts, for a scored run that its place ends on the clock (the black hole's
   * orbit): the run panel shows the time left beside the score. The service ends nothing by
   * it: the place finishes the run.
   */
  limit?: number;
  /**
   * The best run is kept and replayed as a ghost (src/core/ghosts.ts). Only for a run that is
   * a line driven against the clock on a course that is the same every time. Read from the
   * world's DATA by id, so a place that still registers its own definition need not repeat it.
   */
  ghost?: GhostSpec;
}

export interface ActivityRecord {
  best: number | null;
  last: number | null;
  plays: number;
  /** Medal earned by `best`. */
  medal: Medal | null;
}

/** The run in progress. Live: the service mutates it in place. */
export interface ActivityRun {
  readonly def: ActivityDef;
  phase: 'countdown' | 'running';
  /** Seconds left before the start; 0 once running. */
  countdown: number;
  /** Seconds since the start. Advances only while the game is unpaused. */
  time: number;
  score: number;
  /**
   * Line for the HUD, e.g. "Checkpoint 3 / 8". Up to about 60 characters (two rows on every
   * screen size; longer is cut with an ellipsis).
   */
  status: string;
}

export interface ActivityResult {
  id: string;
  value: number;
  /** Best before this run; null marks a first result. */
  previous: number | null;
  /**
   * True for a new best, and also for any first result. The HUD and the audio celebrate a first
   * result only when it earned a medal; a board that lights up on `improved` should do the same.
   */
  improved: boolean;
  medal: Medal | null;
}

/**
 * One run at a time. Every world's activities are registered at boot from its data
 * (`WorldDef.activities`), so records and medals show for worlds whose code is not loaded. A
 * place looks its definition up there, calls `start` (usually from an interactable's
 * `onActivate`), watches the rover itself, and calls `finish` or `cancel`.
 * The service keeps the clock and the personal bests (localStorage) and announces everything as
 * `activity:*` events; the HUD and the audio follow those, so a place never draws a timer itself.
 */
export interface ActivitiesApi {
  /** Add a definition, or replace the one with the same id (a place that still declares its own). */
  register(def: ActivityDef): void;
  readonly defs: readonly ActivityDef[];
  record(id: string): Readonly<ActivityRecord>;
  readonly current: Readonly<ActivityRun> | null;
  /**
   * Begin a run with a countdown (default 3 s; 0 starts at once). A run in progress is replaced:
   * it is cancelled with `restart: true`, which the HUD and the audio pass over quietly.
   *
   * Chained runs: a `finish` or `cancel` followed IN THE SAME STEP by a `start` of the same
   * activity with `countdown: 0` (a flying lap) is treated as one chain. The HUD keeps the
   * ended run in its line for 5 s under the new clock and shows no "GO"; the audio plays only
   * the fanfare or one buzz. Waiting a frame between the two calls loses that.
   *
   * While a countdown runs nothing is focused (`ctx.interactions.focused` is null), so no card
   * or prompt sits under the numerals and the interact key does nothing.
   */
  start(id: string, opts?: { countdown?: number }): void;
  setStatus(text: string): void;
  setScore(score: number): void;
  /** Penalty (positive) or bonus (negative) seconds on the running clock. */
  addTime(seconds: number): void;
  /** Announce an intermediate time. `delta` is seconds against the best run, if known. */
  split(label: string, delta?: number): void;
  /** End the run and record it. `value` defaults to the clock (time) or the score. Null if nothing was running. */
  finish(value?: number): ActivityResult | null;
  cancel(reason?: string): void;
  /**
   * Record a result that no run produced: an untimed collection kept as a score (things found
   * over a whole visit, such as the moon's bug hunt). It is kept like a finished run's (best,
   * last, one more play) and shows in the records and on the map like any other. Nothing counts
   * down, a run in progress is left alone, and NOTHING IS ANNOUNCED: no 'activity:finish' (the
   * HUD and the audio celebrate runs) and no 'activity:records' (the places take that for
   * "cleared"). Whoever reports it does its own celebrating.
   */
  report(id: string, value: number): ActivityResult;
  clearRecords(): void;
}

/** "1:07.42" for times, "7 goals" for scores: import `formatResult` from core/activities. */

/* -------------------------------------------------------------- breakables */

/** What a breakable prop is, for the sound and the effect of its break. */
export type BreakKind = 'post' | 'sign' | 'cone' | 'rail' | 'panel' | 'mast';

/** Where and how hard a prop was struck. */
export interface BreakHit {
  point: Vec3Like;
  /** Velocity of what struck it, m/s. */
  velocity: Vec3Like;
  /** Closing speed, m/s. */
  speed: number;
}

/** One piece a broken prop falls into. */
export interface BreakPiece {
  /**
   * Standing where the piece starts, in WORLD space (not parented to anything that moves),
   * with its origin near its middle: a piece whose origin is at its foot can end up "under
   * the ground" lying on a slope. The service adds it under the group of the world the prop
   * stands on and removes it again; a piece that falls below that world's `fallY - 20` (off a
   * deck) is dropped, not stood back up.
   */
  object: THREE.Object3D;
  /** Shapes in the object's local space. */
  colliders: RAPIER.ColliderDesc[];
  mass: number;
  /** What it sounds like when it lands. Default 'metal'. */
  impact?: ImpactKind;
  /**
   * Seconds for which the piece does not touch the rover's hull (its wheels still feel it):
   * the rover drives through it. For a piece too wide to be thrown clear of, like a row of
   * boards. Default 0.
   */
  hullFree?: number;
}

/**
 * A static prop the rover can knock over. Whoever built the prop knows how it is drawn (its
 * own meshes, a merged batch, an instance), so it supplies the two closures; the service does
 * everything else: sees the hit coming, switches the colliders off, turns the pieces into
 * loose bodies that topple, lets the rover keep most of its speed, announces 'prop:break',
 * and later, out of sight, removes the pieces and asks for the prop back.
 */
export interface BreakableDef {
  kind: BreakKind;
  /** Its foot on the ground, scene coordinates. */
  position: Vec3Like;
  /** Radius of the part the rover can strike, metres. */
  radius: number;
  /** Top of the solid part above the foot, and its bottom (default 0): a lantern 2 m up on a post is out of reach. */
  height: number;
  base?: number;
  /** The static colliders that stand for it while whole. The service disables and re-enables them. */
  colliders: readonly RAPIER.Collider[];
  /**
   * Speed (m/s) at which it gives way; slower, the rover just bumps it. Default by kind. What
   * counts is the speed of the hull where it meets the prop (travel plus spin, from any side),
   * so a fast scrape breaks it too. A prop under the rover (its top no more than 0.55 m above
   * the wheel bottoms) gives way at any speed, so a slow landing never leaves the rover perched.
   */
  speed?: number;
  /** Share of its speed the rover keeps, 0 … 1. Default by kind (a post about 0.85). */
  carry?: number;
  /** It carries a lamp: glass and sparks in the sound and the effect. */
  lit?: boolean;
  /**
   * Hide the whole prop and hand over the pieces that fall. Return an empty array to decline:
   * the prop stays whole and solid and is not asked again.
   */
  shatter(hit: BreakHit): BreakPiece[];
  /** Show the whole prop again (the service has removed the pieces). */
  restore(): void;
}

export interface BreakableHandle {
  readonly broken: boolean;
  /**
   * Break it now (tests, set-pieces). The hit defaults to a push from the rover's side at the
   * default speed. `quiet`: not the visitor's doing (a wave): not counted in `total`, and
   * 'prop:break' is not sent, so nothing shakes, sounds or is announced; whoever breaks it
   * makes its own noise.
   */
  break(hit?: Partial<BreakHit>, opts?: { quiet?: boolean }): void;
  /** Put it back now. */
  restore(): void;
  /** Forget it (its owner is being disposed). A broken one is restored first. */
  remove(): void;
}

export interface BreakablesApi {
  add(def: BreakableDef): BreakableHandle;
  /** Put every broken prop back at once. */
  restoreAll(): void;
  /** Props lying broken right now. */
  readonly broken: number;
  /** Props knocked over on all visits (kept in localStorage; cleared with the records). */
  readonly total: number;
  /**
   * Forget every prop registered on `world`: its pack is going away. `ctx.worlds.unload` calls
   * this FIRST, before it disposes the world's systems, because putting a broken prop back
   * writes into its owner's batches, which must still exist. Broken ones are put back, then
   * all are forgotten; a `remove()` on a forgotten handle is a no-op. Returns how many were
   * forgotten.
   */
  forget(world: WorldId): number;
}

/* ------------------------------------------------------------------ worlds */

/**
 * Where a world's code stands. 'unloaded': nothing of it exists but its data and its empty
 * group. 'loading': its pack is being fetched, its ground raised, its places built or its
 * programs compiled. 'ready': built and safe to enter. 'failed': the last attempt failed; the
 * next `load` tries again.
 */
export type WorldLoadState = 'unloaded' | 'loading' | 'ready' | 'failed';

export interface WorldsApi {
  /** The world the rover is on. */
  readonly current: WorldDef;
  /** The world whose ground lies under (x, z): `worldAt` in config. */
  at(x: number, z: number): WorldDef;
  /**
   * The visitor has landed there at least once (the home world: always; a world whose def is
   * `open`, the black hole: always). Kept between visits. A world can be unlocked and not
   * loaded (visited in an earlier session): check `loaded` before going there.
   */
  unlocked(id: WorldId): boolean;
  /** Available as a quick-trip destination, including temporary local map access. */
  canQuickTravel(id: WorldId): boolean;
  /**
   * Make `id` the current world. The rover's handling, the sky, the map and the sounds follow
   * through 'world:change'. Synchronous, and safe while the game is paused. `rover.teleport`
   * calls it when its target lies on another world: to change worlds, teleport the rover.
   * REFUSED (an error is logged, nothing changes) while `loaded(id)` is false; so is a
   * `rover.teleport` onto such a world. Await `load(id)` first. `carried`: the rover was not
   * placed there, it was carried or flew (see `RoverApi.shift`): the world is NOT shown
   * (world/space shows it when the picture is ready), and 'world:change' says `carried`, on
   * which nothing cuts and the float is kept.
   */
  enter(id: WorldId, opts?: { carried?: boolean }): void;
  /** Where the world's code stands. The home world: always 'ready'. */
  state(id: WorldId): WorldLoadState;
  /** `state(id) === 'ready'`: its ground, places and dressing exist and it is safe to enter. */
  loaded(id: WorldId): boolean;
  /** Some world is being loaded right now. The frame-time watchdogs (quality tier, MSAA) stand down while it is true and for 2 s after. */
  readonly loading: boolean;
  /**
   * Build a world the first time it is needed. THE ONE CALL for whoever wants to go to a world:
   * the flight makes it on 'flight:chosen', the UI's quick trip when its curtain falls, the
   * `?zone=` hook at boot. It starts three things at once, in parallel: the pack's import
   * (WORLD_PACKS), the world's ground (`ctx.terrain.ensure(id)`; not for a 'custom' world,
   * whose pack provides its ground in `build`) and its sky (`ctx.sky.prepare(id)`). When the
   * code and the ground are there it runs `pack.build(host)`, compiles what the pack drew
   * (`RenderPipeline.prewarm`, which compiles against the output state the scene is really
   * drawn with) and uploads it in slices, a few of the group's children per frame, before it
   * calls the world ready.
   *
   * Resolves true when `enter` may be called; FALSE if the pack could not be fetched or its
   * ground could not be raised (state 'failed'; nothing was built, so a later call simply
   * tries again). A place that fails to build does NOT fail the load: `host.install` logs it
   * and records it among the game's failures, and the world is ready without it, as at boot.
   * NEVER rejects. Idempotent: resolves true at once for a ready world, and concurrent calls
   * for one world share one promise. One world BUILDS at a time; a second waits its turn (its
   * import and its ground do not wait). Works while the game is paused. Announces itself with
   * 'world:load' (the UI shows the wait and reports a failure by itself: callers show
   * nothing). 'ready' means: the ground, the sky, what the pack installed for the whole world,
   * its `eager` sites and its port are built. Its other sites build afterwards (see `site`).
   * Every visited world's ground and built places stay in memory; a world the rover leaves is
   * parked (its streamed cells are released, its sites sleep).
   */
  load(id: WorldId, opts?: { onProgress?(progress: number, label: string): void }): Promise<boolean>;
  /**
   * Fetch the pack's code and build nothing: the chooser calls it when a destination is
   * focused, so that a fetch that fails (offline, a chunk renamed by a new deploy) shows
   * before the countdown. Resolves true when the code is in hand (at once for a loaded world
   * and for the home world), false when the fetch failed; a later `prefetch` or `load` tries
   * again. Never rejects, never throws, emits no event and does not change `state`.
   */
  prefetch(id: WorldId): Promise<boolean>;
  /**
   * A place of a loaded world, by its site id (a zone's id, or the name its pack gave it).
   * Null for a world that is not loaded and for an id no pack declared. Whoever sends the
   * rover to a place behind a curtain awaits `site(id)?.ensure()` and `ctx.stream.warm()`
   * before lifting it; `rover.teleport` itself never waits (the ground is there; the place
   * jumps the queue).
   */
  site(id: string): SiteHandle | null;
  /** The declared places of a world, in the order its pack declared them. Empty until it is loaded. */
  sites(world: WorldId): readonly SiteHandle[];
  /**
   * DEBUG ONLY. Tear a world down (`breakables.forget`, then its systems in reverse order,
   * then `terrain.release`) and report what was left behind (a census of colliders, bodies,
   * geometries, textures and children of its group). False, and nothing happens, for the
   * home world, the current or shown world, the world a ship stands on (`flight.at`), while
   * `flight.busy` (the rover aboard a ship, a destination being chosen, or a trip under way),
   * during a load, or while a place of it is still being built. Nothing unloads a world
   * automatically.
   */
  unload(id: WorldId): boolean;
  /**
   * The group a world's own things hang under (identity transform); one exists for every
   * world from the start, empty until the world is loaded. The terrain puts each world's
   * ground there, the physics parents loose bodies under the group of the world they stand
   * on, and a world's systems are built against a context whose `scene` IS this group. Only
   * the shown world's group is drawn. A world's systems get `update` while their world is
   * SHOWN and `fixedUpdate` while it is CURRENT (so an arriving world moves during the
   * descent, before the rover stands on it).
   */
  root(id: WorldId): THREE.Group;
  /**
   * Which world is drawn: normally the current one. None is in open space. `enter` shows the
   * new one, unless it is `carried`. During a trip between worlds only world/space calls
   * `show`, from `sink` and `above`: nobody else, and nobody writes a root's `visible`.
   */
  readonly shown: WorldId | null;
  show(id: WorldId | null): void;
  /**
   * A trip between worlds is in the air: a ship's from lift-off to touchdown, the rover's own
   * flight from wheels up to wheels down. While it is true the sky leaves the look to whoever
   * flies (world/space), the audio keeps the bed hushed and the water silent, holds the
   * arrival figure and zone chimes back, and the UI refuses fast travel during a ship's trip
   * (the map ends a rover's own flight). world/space sets it (`Space.open`) and clears it
   * (`Space.close`), which every way out of a trip goes through.
   */
  travelling: boolean;
}

/**
 * What a world's pack builds with. `ctx` is the game's context with ONE difference: its
 * `scene` is the world's own group (`ctx.worlds.root(world.id)`), so whatever a system adds
 * to "the scene" hangs under its world and is drawn only while that world is shown. Use
 * `ctx.scene` only to add, attach and remove; fog, background and traversals of the whole
 * scene are not there.
 */
export interface WorldHost {
  readonly ctx: GameContext;
  readonly world: WorldDef;
  /**
   * Build one system of this world, as `Game.install` does at boot: waits first (a world-level
   * install for a frame, an install inside a site's build for `ctx.stream.breath`, the home
   * pack at boot for a paint if the last one is more than 24 ms old, so the loading card
   * repaints), honours `?skip=name`, logs and records a factory that throws
   * (and resolves null) instead of failing the pack, and reports progress as 'world:load'
   * (the home world's pack, built at boot behind the loading screen, reports 'load:progress'
   * instead; no other pack ever does). The system is spliced into the update order just
   * before the rover, after the systems of worlds loaded earlier, exactly where the boot-time
   * world systems run. `name` is unique across worlds: prefix it with the world's id
   * ('venus:lake').
   */
  install<T extends System>(name: string, label: string, factory: SystemFactory<T>): Promise<T | null>;
  /**
   * Declare one place of this world and how to build it (see `SiteDef` in contract/stream.ts
   * for the agreement). The core calls `build` when the place is needed: before the curtain
   * lifts for an `eager` site and for the one the rover arrives at, otherwise afterwards, in
   * the background, nearest first. `build` gets a host of its own: systems installed through
   * it belong to the site and sleep with it, and its `breath` is the slice point between
   * pieces of work. Call `site` only from `WorldPack.build`, before it returns; the order of
   * the calls is the order the sites' systems update in, whenever each is built.
   */
  site(def: SiteDef, build: (host: WorldHost) => void | Promise<void>): SiteHandle;
  /**
   * Resolves when the background has time (`ctx.stream.breath`): at once behind a curtain
   * with budget left, in a later frame while the visitor drives. Await it between pieces of
   * work so that no piece takes longer than about 4 ms. `label` names the work that follows.
   */
  breath(label?: string): Promise<void>;
}

/**
 * A world's code: the default export of src/worlds/<id>/pack.ts, fetched by dynamic import
 * the first time the visitor goes there (the home world's is imported statically).
 *
 * When `build` runs, the world's ground already exists (`ctx.terrain.has(world.id)`), unless
 * its surface is 'custom': then `build` calls `ctx.terrain.provide` before it places anything.
 * `build` installs what belongs to the whole world through `host.install` (its weather, its
 * sea, its dressing layers), in the order they must update, and DECLARES its places through
 * `host.site`: it does not build a place itself. Keep each step short (about 4 ms where it
 * can be sliced, with `await host.breath()` between pieces): a flight is animating meanwhile.
 * What fills free ground (plants, roaming beings, rock fields) is registered as layers of
 * `ctx.stream` and built by cell round the rover, never all at once. Rules for what it builds:
 *  - Everything hangs under the world's group (it does, through `host.ctx.scene`). Nothing at
 *    the scene root, no lights, no fog, no tone-mapping changes.
 *  - Its activities are in the world's data: look them up, do not declare them.
 *  - Events are global and a pack's listeners outlive the visit: a listener checks
 *    `ctx.worlds.current.id` (or `shown`) before it acts, and `update` only runs while its
 *    world is shown, `fixedUpdate` while it is current.
 *  - What it adds to shared services it tags with its world or removes in `dispose`: a
 *    `RoverPush` carries `world`, water bodies and interactables are removed, notes scheduled
 *    ahead with `audio.tone` are its own to cancel.
 *  - The words of its landing place come from the content, never from the pack: the chapter
 *    (`chapterCards` in contract/words.ts) and, at the black hole, `content.now`.
 *  - Every system disposes what it made, shared kit materials excepted (never dispose a
 *    cached material).
 */
export interface WorldPack {
  /**
   * Number of `host.install` calls made before the world is ready: `build`'s own plus those
   * of its `eager` sites and of its port. The denominator of the load's progress; installs of
   * sites built later do not count.
   */
  readonly steps: number;
  build(host: WorldHost): Promise<void>;
}

/** Imports one world's pack. Rejects when the chunk cannot be fetched. */
export type WorldPackImporter = () => Promise<{ default: WorldPack }>;
/** The lazy packs, by world (WORLD_PACKS in src/worlds). A world without an entry cannot be loaded yet. */
export type WorldPackTable = Partial<Record<WorldId, WorldPackImporter>>;

/* ------------------------------------------------------------------ flight */

export type FlightPhase = 'board' | 'countdown' | 'ascent' | 'space' | 'descent' | 'touchdown';

export interface FlightLaunchOptions {
  /**
   * For scripts and tests only (no control of the visitor's reaches it): cut the trip to a
   * short curtain. The destination still has to load behind it.
   */
  skip?: boolean;
  /** Default 'ship'. 'rover': the rover's own flight, from where it stands. */
  way?: FlightWay;
  /** By ship: the long way round. Every other world passes the windows once. */
  tour?: boolean;
}

/**
 * The two ships and every trip between worlds. THE MOON LANDER stands on the home world's pad
 * and is the only thing that lands there; the visitor stacks its three sections. THE MARS SHIP
 * stands on every other world's pad. Above the home world the two dock and the rover crosses.
 * A trip is PLAYED: the rover is never stowed, `state.cinematic` is never set, no 'cine:*' but
 * 'cine:fade' is sent, the HUD stays. A ship never moves while it climbs or lands: the world
 * leaves in the picture (world/space).
 *
 * BY SHIP: a pad aboard asks where to ('flight:choose' → one 'flight:chosen'), then
 * 'flight:phase' runs board, countdown, ascent, space, descent, touchdown, exactly once each,
 * 'touchdown' also when a trip is cut short (`to` is then where the rover is). THE ROVER'S OWN
 * FLIGHT: the launch plate asks the same question with `way: 'rover'`; it sends no
 * 'flight:phase'. Both send 'flight:trip' at their two ends.
 *
 * LOADING: `ctx.worlds.load(to)` once, at the answer, and then `ensure()` on every place of
 * that world. Open space lasts until the destination can be stood on and all of it is built.
 * A load that resolves false, or is not done 45 s after the trip was ready for it, ends a
 * ship's trip on the pad it left ('touchdown' with `to` equal to `from`) and turns a flying
 * rover back; the UI alone reports a failed load.
 */
export interface FlightApi {
  /**
   * The world whose pad a ship stands on for the rover: the world the rover is on. During a
   * ship's trip, the world it left until touchdown ('rocket:pad' follows 'touchdown'). Before
   * the lander is complete only the home world's pad has anything on it.
   */
  readonly at: WorldId;
  /** The ship that stands on `at`'s pad: the lander on the home world, the liner anywhere else. */
  readonly ship: ShipId;
  /** Lander sections standing on the home pad, 0 … ROCKET.stages.length. Kept between visits. */
  readonly stages: number;
  /**
   * All sections are stacked: both ships fly. (The rover's own flight does not wait for it:
   * the rover may fly itself from the first minute.)
   */
  readonly built: boolean;
  /**
   * The next section now stands on the stack: show it on the lander and remember it. The
   * launch complex calls this when its crane has set its travelling copy of the section down.
   */
  stack(): void;
  /** Tests, and "take it apart": set the count outright. */
  setStages(count: number): void;
  /**
   * The ship the rover is on or in (its ramp, lift, gangway, rooms, or outside it on the tether
   * while docked), parked or in flight; null on the ground and while it flies itself.
   */
  readonly aboard: ShipId | null;
  /**
   * The rover is aboard a ship, a choice of destination is pending, or a trip is under way (a
   * ship's or the rover's own): nobody else starts, pulls or takes the rover.
   */
  readonly busy: boolean;
  /** 'flight:choose' was sent and its 'flight:chosen' has not arrived yet. */
  readonly choosing: boolean;
  /** The part of a SHIP's trip that is on, as 'flight:phase' last said; null when none is. */
  readonly phase: FlightPhase | null;
  /** How the trip under way is made; null when none is. Set before a trip cancels a run. */
  readonly way: FlightWay | null;
  /** The visitor has the ship's controls ('flight:helm'). */
  readonly helm: boolean;
  /** The ship is held in open space at the visitor's wish (the viewing pad). */
  readonly holding: boolean;
  /**
   * The trip under way is being held for its destination ALONE: a ship's cruise that has run
   * its own length and waits for the world to be built, a rover that flies itself held above a
   * world that cannot yet be stood on or over ground that is still building. False at every
   * other time. For whoever keeps a clock over trips (the Grand Tour): a cold page must not
   * cost what a warm one does not.
   */
  readonly waiting: boolean;
  /**
   * A trip to `to` could begin now: no trip is under way, `to` is not the rover's world and,
   * by ship (the default `way`), the lander is complete. The rover's own flight (`way`
   * 'rover') does not wait for the lander.
   */
  canFly(to: WorldId, way?: FlightWay): boolean;
  /**
   * A played ship's trip has landed on `to` before: the next one there is the shorter one.
   * Kept between visits (the directed flights of older visits do not count).
   */
  flown(to: WorldId): boolean;
  /**
   * Begin a trip to `to`. By ship, a rover that is not on one of its pads is put at the helm
   * first (the rooms are built in that call if they are not). Opens no chooser. Nothing
   * happens where `canFly` is false.
   */
  launch(to: WorldId, opts?: FlightLaunchOptions): void;
  /** @deprecated Mars from the home world, the home world from anywhere else. */
  launch(opts?: FlightLaunchOptions): void;
}

export type FlightSystem = System & FlightApi;

/* ----------------------------------------------------------------- quality */

export type QualityTier = 'low' | 'medium' | 'high';
export type Sharpness = 0 | 1 | 2;

export interface QualitySettings {
  tier: QualityTier;
  /** Device pixel ratio actually used by the renderer. */
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  bloom: boolean;
  /** Multiplier for particle counts and other optional detail, 0 … 1. */
  detail: number;
}

export interface QualityApi {
  /** Live settings object; mutated in place when the tier changes. */
  readonly settings: Readonly<QualitySettings>;
  /** A chosen tier is never changed automatically. Pixel scaling is independent. */
  readonly pinned: boolean;
  readonly adaptive: boolean;
  readonly sharpness: Sharpness;
  setSharpness(value: Sharpness): void;
  readonly scale: number;
  readonly pressure: boolean;
  setAdaptive(on: boolean): void;
  /** What the frame watchdog leaves of the stream's reach: STREAM.minReach … 1. */
  readonly reach: number;
  set(tier: QualityTier, pinned?: boolean): void;
}

/* ------------------------------------------------------------------ render */

/** Optional post-processing chain. When present the game calls it instead of renderer.render. */
export interface RenderPipeline {
  render(dt: number): void;
  setSize(width: number, height: number, pixelRatio: number): void;
  /**
   * Compile, without drawing, every program the objects under `root` need (hidden ones too),
   * EXACTLY as this chain will draw them: three keys a program by the output colour space and
   * tone mapping in force, which differ between the screen and a render target, so programs
   * compiled against the wrong one are never used and the real ones still stall the first
   * frame. Call it between frames. Never rejects. It links programs only: vertex buffers and
   * textures upload on first draw, which is why the pack loader follows it with a sliced
   * upload draw. The pack loader (`ctx.worlds.load`) calls this, and falls back to
   * `renderer.compileAsync(root, camera, scene)` where a chain has none.
   */
  prewarm?(root: THREE.Object3D): Promise<void>;
  dispose?(): void;
}

/* ------------------------------------------------------------------- photo */

/** What a capture reports: the picture as it would be saved, without saving it. */
export interface PhotoShot {
  /** The picture's size in pixels: the canvas's own, plus `strip` rows under it when the frame is on. */
  width: number;
  height: number;
  /** Size of the encoded PNG. */
  bytes: number;
  /** The file name a save would give it: `zemanister-<world>-<yyyymmdd-hhmmss>.png`. */
  name: string;
  /** Height of the caption strip under the picture, pixels; 0 with the frame off. */
  strip: number;
}

/** Photo mode (ui/photo.ts), for the debug API and for tests. */
export interface PhotoApi {
  /** Photo mode is on: `state.photo`. */
  readonly on: boolean;
  /**
   * Enter photo mode. False, and nothing happens, where it may not open: before the start, over
   * a dialog or the page view, during a cinematic, a flight or a quick trip, with the rover
   * put away.
   */
  open(): boolean;
  /** Leave it: the camera, the HUD, the pause and the picture's settings go back to what they were. */
  close(): void;
  /**
   * Render one frame as it stands and encode it as a save would, without downloading or sharing
   * anything. Works with photo mode off too (the frame toggle is then as it was last left: on,
   * to begin with).
   */
  capture(): Promise<PhotoShot>;
}

/* ------------------------------------------------------------------ events */

export interface GameEvents extends Record<string, unknown> {
  /** Loading progress 0 … 1 with a short human label. */
  'load:progress': { progress: number; label: string };
  /** World is built and the first frames have rendered. */
  ready: void;
  /** The visitor chose to start (a user gesture — audio may be unlocked now). */
  start: void;
  pause: { paused: boolean };
  resize: { width: number; height: number };
  'expedition:scene': void;
  'sky:eclipse': { phase?: number; seconds?: number };

  /** Discrete input actions. Emitted synchronously from the DOM event handler. */
  'action:hop': void;
  'action:reset': void;
  'action:interact': void;
  'action:ping': void;
  'action:mute': void;
  'action:pause': void;
  /**
   * The photo key or button (C, a pad's right stick pressed). Like pause and mute it is sent
   * whatever owns the screen: the UI opens photo mode where it may, and leaves it if it is on.
   */
  'action:photo': void;
  /**
   * The view key or button (V, a pad's d-pad up). Sent only while driving input is live: not
   * in a dialog, in photo mode, during a cinematic or behind a curtain. LISTENER: the camera
   * rig, which goes to its other view of the rover (at a ship's helm the helm hears it
   * instead, and goes to its other view: world/flight/helm.ts).
   */
  'action:view': void;

  'zone:enter': { id: ZoneId };
  'zone:leave': { id: ZoneId };

  'interact:focus': { item: Interactable };
  'interact:blur': { item: Interactable };
  'interact:activate': { item: Interactable };

  /**
   * A watched collider was hit hard; `force` is in newtons. `collider` is the watched one and `otherCollider` what it
   * hit (both set by the physics; compare them with your own bodies' colliders to know which
   * thing was struck). When BOTH colliders are watched (the rover against a watched prop) either
   * one can arrive as `collider`, so compare both fields with your own. Each watched collider
   * has its own 90 ms cooldown: a hull that reports all the time (pushing a sled) does not
   * swallow another body's hit. A place may also emit this itself for a hit it stages by hand,
   * such as a kick applied just before the bodies touch; the audio answers either way.
   */
  'physics:impact': {
    kind: ImpactKind;
    other: ImpactKind | 'ground';
    force: number;
    position: THREE.Vector3;
    collider?: RAPIER.Collider;
    otherCollider?: RAPIER.Collider;
  };

  /** Also emitted for the leap out of the water while swimming (`rover.swimming` tells them apart). */
  'rover:hop': void;
  /** Wheels back on the ground. Not emitted for a landing in water: that is a `water:splash`. */
  'rover:land': { speed: number };
  'rover:boost': { active: boolean };
  /**
   * The rover was put back at rest: at a place's spawn, or where it last stood safely. `cause`
   * says why (see RespawnCause). The rover answers the reset key from inside 'action:reset',
   * so a listener registered after the rover's hears this BEFORE its own 'action:reset': read
   * the cause here instead of keeping a "reset was pressed" flag.
   */
  'rover:respawn': { cause: RespawnCause };
  /**
   * `rover.teleport` moved the rover (an activity putting it on its mark, fast travel). The
   * chase camera cuts to sit straight behind the new heading instead of swinging round.
   */
  'rover:teleport': void;
  /**
   * The rover's body has just been moved by (dx, dy, dz), scene axes, with its heading, speed
   * and spin as they were, where the move must not show. `by` says which: 'edge', carried round
   * a world that ends in its own curve (src/contract/edge.ts: a run ends, a ghost's recording
   * is dropped, a carry is counted); 'carry', moved by a lift or with a ship (`RoverApi.shift`:
   * nothing ends: only places follow); 'ring', carried once round a ring (contract/ring.ts):
   * nothing ends, a lap crosses it. 'edge' and 'ring' are emitted inside the rover's fixed
   * step, after the body and `rover.position` have moved (the step's last act: its wheels were
   * solved where it stood) and before the physics steps, and their `dy` is 0; 'carry' at once,
   * from inside `RoverApi.shift`. WHOEVER KEEPS A PLACE IN THE
   * WORLD THAT FOLLOWS THE ROVER (the camera rig, the wheel effects, the companion) ADDS THE
   * VECTOR TO IT HERE, in the handler, not on its next update: then every one of them moves in
   * the same drawn frame and the picture does not change. Use the vector, not `rover.position`.
   * It is not a teleport: 'rover:teleport' is not emitted, nothing cuts, nothing is announced.
   * The payload object is reused: read it, do not keep it.
   */
  'rover:shift': { dx: number; dz: number; dy: number; by: 'edge' | 'carry' | 'ring' };
  /**
   * The visitor fast-travelled to a place from the map or the menu (the UI emits this just
   * before it moves the rover). A run in progress is abandoned, also when the place is the same.
   * The place may be on another world: the teleport that follows changes worlds ('world:change').
   */
  'rover:travel': { id: ZoneId };
  /**
   * Rover is beyond the drivable radius of its world; `amount` 0 … 1 until it is recalled. It grows with
   * distance and with the seconds spent out there. The payload object is reused: read
   * `amount`, do not keep the object.
   */
  'rover:signal': { amount: number };

  /**
   * The rover now stands on another world (`ctx.worlds.current` is already `to`). Emitted from
   * `ctx.worlds.enter`, after the rover's body was moved and before 'rover:teleport'. A run in
   * progress is abandoned. `carried`: the rover was not placed there, it rode in a ship or flew
   * (`WorldsApi.enter`): no 'rover:teleport' follows, nothing cuts, the float is kept, and the
   * new world is not shown yet.
   */
  'world:change': { from: WorldId; to: WorldId; carried?: boolean };
  /** The visitor landed on a world for the first time. */
  'world:unlock': { id: WorldId };
  /**
   * A world is being loaded (`ctx.worlds.load`). EMITTED by the pack loader (core) only:
   * first once with state 'loading' and progress 0, then after every step with progress
   * rising towards 1 and a short label, and last exactly once with state 'ready' (progress 1)
   * or 'failed'. Never for the home world at boot (that is 'load:progress'), and never
   * 'load:progress' for a lazy load. May arrive while the game is paused.
   * LISTENERS: the UI, and it alone speaks for a load. While its curtain is drawn (a quick
   * trip's, or the flight's 'cine:fade' at 0.99 or more) and a load has been running for more
   * than 300 ms, it writes 'Approaching <world>' with a progress bar on the curtain. On
   * 'failed' it shows the notice '<World> could not be reached. Check the connection.', or
   * '<World> is not built yet.' for a world with no entry in WORLD_PACKS (held until
   * 'cine:end' if a cinematic is on, since notices are dropped during one); a quick trip that
   * passes 20 s says '<World> is taking too long. Try again in a moment.' The flight and every other caller
   * of `load` therefore show and say nothing about loading. The frame-time watchdogs read
   * `ctx.worlds.loading` instead. The payload object is reused: read it, do not keep it.
   */
  'world:load': { id: WorldId; state: WorldLoadState; progress: number; label: string };
  /**
   * A place of a loaded world changed state: 'building' when the core starts on it, then
   * exactly one 'ready' or 'failed'. The core emits it. The map marks a place that is not
   * 'ready' as still waking; nobody else needs to listen. The payload is a fresh object each
   * time (unlike 'world:load', whose payload is reused).
   */
  'site:state': { world: WorldId; id: string; state: SiteState };

  /**
   * A breakable prop gave way. `speed` is the closing speed in m/s, `lit` says it carried a
   * lamp, `total` is the running count over all visits. The audio and the camera answer.
   */
  'prop:break': { kind: BreakKind; position: THREE.Vector3; speed: number; lit: boolean; total: number };
  'prop:restore': { kind: BreakKind; position: THREE.Vector3 };

  /** A section was stacked on the lander (or the count was set): `count` now stand. */
  'rocket:stage': { count: number };
  /**
   * A ship now stands on this world's pad: it touched down there, or it followed the rover
   * there (a quick trip, the rover's own flight).
   */
  'rocket:pad': { world: WorldId };
  /**
   * A SHIP's trip only (the rover's own flight sends none): it moved on to its next part.
   * 'touchdown' is also emitted once when a trip is cut short; `to` is then the world the
   * rover is on, which is the origin if the trip ended before the change of world. After it
   * the view is the chase view: a trip is played, and no scripted view is kept.
   * A trip whose destination failed to load ends with 'touchdown' and `to` equal to `from`.
   * `ctx.flight.at` changes with 'rocket:pad', which comes just after 'touchdown': inside a
   * 'touchdown' handler `at` is still the world it left, so read `to`.
   */
  'flight:phase': { phase: FlightPhase; from: WorldId; to: WorldId };
  /**
   * Ask the visitor where to. EMITTED by the flight: from a pad aboard a ship (`way` 'ship',
   * the default), or from the launch plate for the rover's own flight (`way` 'rover'); BEFORE
   * the trip begins (no `worlds.travelling` yet), at most one at a time. LISTENER: the UI,
   * which opens the destination chooser (a dialog: the game pauses) and answers with EXACTLY
   * ONE 'flight:chosen' for the same `from`. If the UI cannot open it (the page view is up),
   * it answers null at once. Should no answer have come and no dialog be open by the flight's
   * next `update` (nobody listened: the UI failed to build), the flight stands down as for
   * null.
   */
  'flight:choose': { from: WorldId; way?: FlightWay };
  /**
   * The answer to 'flight:choose'. EMITTED by the UI. With a world: after the chooser has
   * closed and the game has resumed. With null: after the chooser has closed; the game may
   * still be paused then (the page view, a dialog under it, a quick trip). `to` null: the
   * visitor backed out, by any way a dialog closes (Escape, the pad's B, the backdrop, the
   * page view, a quick trip from the map: the UI answers null BEFORE it moves the rover).
   * `tour`: by ship, the long way round was asked for. LISTENER: the flight. With a world it
   * calls `ctx.worlds.load(to)` and begins the trip; with null it stands down: the rover
   * stays where it is, free to drive off, with the prompt offered again. The UI offers only
   * worlds for which `ctx.flight.canFly(to, way)` is true, and has called
   * `ctx.worlds.prefetch` for the one in focus.
   */
  'flight:chosen': { from: WorldId; to: WorldId | null; tour?: boolean };
  /**
   * The visitor has a ship's controls (active), or has let go. EMITTED by the flight.
   * LISTENERS: the UI (hints), the touch pad (labels). `leg`: what the controls do now.
   */
  'flight:helm': { active: boolean; leg: 'up' | 'down' | 'space' };
  /**
   * A trip between worlds began (the doors closing; the rover's wheels up) or ended
   * (`arrived`: the rover is on `to`). EMITTED by the flight, by ship and by the rover's own
   * flight. LISTENERS: the UI (what waited for the end is said), the companion (its hello).
   */
  'flight:trip': { way: FlightWay; from: WorldId; to: WorldId; active: boolean; arrived: boolean };

  /**
   * A cinematic. Its director sets `ctx.state.cinematic`, emits 'cine:begin', keeps its own
   * clock in `update`, and ends with 'cine:end'. The UI hides the HUD, shows letterbox bars,
   * the caption and a Skip button, allows no dialog, and sends 'cine:skip' for Enter, Space,
   * Escape or the button; the input does the same for the pad's hop, use and pause. The UI
   * sends 'cine:skip' only for a skippable cinematic, the input always: the director ignores
   * skips it does not allow, and treats two in a row as one. Set `state.cinematic` before
   * 'cine:begin' and clear it before 'cine:end'. 'cine:fade' is a command, not a per-frame
   * call. A TRIP BETWEEN WORLDS IS PLAYED (world/flight) and sends none of these but
   * 'cine:fade': the black hole's finale is the cinematic that is left, where it is still
   * directed.
   */
  'cine:begin': { id: string; skippable: boolean };
  /** One line under the picture; an empty text clears it. */
  'cine:caption': { text: string; kicker?: string };
  /** Fade a full-screen curtain to `opacity` (0 … 1) over `seconds` (0 cuts). Default black. */
  'cine:fade': { opacity: number; seconds: number; color?: 'black' | 'white' };
  'cine:end': { id: string; skipped: boolean };
  'cine:skip': void;

  /** The rover started or stopped floating. */
  'rover:swim': { active: boolean };
  /** The rover became weightless, or stopped being (`RoverApi.setWeightless`). */
  'rover:weightless': { active: boolean };
  /** Something heavy hit the water (the rover, a ball). `strength` 0 … 1. */
  'water:splash': { x: number; z: number; strength: number };

  /** 3, 2, 1 as the seconds tick down, then 0 at the start. */
  'activity:countdown': { id: string; count: number };
  'activity:start': { id: string };
  'activity:split': { id: string; label: string; time: number; delta: number | null };
  'activity:finish': ActivityResult;
  /** `restart`: the run was replaced by a new `start` of an activity, not abandoned. */
  'activity:cancel': { id: string; reason: string; restart: boolean };
  /** The stored records changed other than through a finish (they were cleared). */
  'activity:records': void;
  /**
   * The Grand Tour (core/tour.ts): one clock from the first landing-place ring of lights the
   * rover drives onto until it has driven onto the ring of every world.
   * 'tour:order' ASKS for it. 'arm': the next ring the rover drives onto starts the clock.
   * 'disarm': an armed tour is called off. 'end': a running tour is abandoned. EMITTED by the
   * UI (the passport's Grand Tour panel), or by anything. LISTENER: the tour system alone; an
   * order that does not fit the phase it is in is ignored, but for 'arm' while a finished
   * tour's result is still shown, which puts that away and arms the next.
   */
  'tour:order': { order: 'arm' | 'disarm' | 'end' };
  /**
   * The tour changed phase (`tour.phase` in core/tour.ts is already the new one). `reason`:
   * why a tour ended without a result, in words for the visitor; '' otherwise. EMITTED by the
   * tour system. LISTENERS: the UI (the tour's strip, the passport's panel), anyone.
   */
  'tour:phase': { phase: TourPhase; reason: string };
  /**
   * A world was toured: the rover drove onto the ring at its landing place. `count` is 1 … the
   * number of worlds (1 is the start, `time` 0), `time` the clock at that moment, `delta` the
   * seconds against the best run's stop of the same count (null where no best is kept).
   * EMITTED by the tour system, in its fixed step. A fresh object each time.
   */
  'tour:stop': { world: WorldId; count: number; time: number; delta: number | null };
  /** Seconds were added to the tour's clock: the reset key. */
  'tour:penalty': { seconds: number; why: 'reset' };
  /**
   * The last stop: the tour is over and its time is kept. Shaped as an activity's result
   * (`improved` is true for a first result too). It follows the last 'tour:stop' in the same
   * step and comes before 'tour:phase' { phase: 'done' }.
   */
  'tour:finish': { value: number; previous: number | null; improved: boolean; medal: Medal | null };

  /**
   * The last bug of the moon's bug hunt was filed: all `total` of them. EMITTED once, by the
   * hunt (world/zones/bughunt), at the moment it happens; not again on a later visit (ask
   * `bugSummary()` in its store.ts for what is kept). LISTENERS: anyone.
   */
  'bughunt:complete': { total: number };

  /**
   * Ask the UI for a short transient notice (top centre, under the run panel, a few seconds).
   * A notice sent while a cinematic is on is dropped, not queued.
   */
  'ui:notice': { text: string };
  /**
   * A standing readout at the head of the HUD's top-centre column: a title, one or two
   * labelled values and a line under them. FEED IT EVERY FRAME while it should show: the UI
   * writes to the page only where a string differs from what is there. Unfed for 0.5 s of
   * running game time it goes by itself, so a system that stops cannot leave it up;
   * `cells: []` takes it away at once. One readout at a time: another `id` replaces it. The
   * payload may be one object, reused. Dropped before the game has started; hidden with the
   * HUD during a cinematic and in photo mode; it does not time out while the game is paused.
   */
  'ui:readout': {
    id: string;
    title: string;
    /** `fine`: a tail to the value that changes faster than it does, drawn smaller. */
    cells: readonly { label: string; value: string; fine?: string }[];
    /** One short line under the cells. */
    note?: string;
    /** Spoken by a screen reader when the readout first shows and whenever it differs from what was last spoken: change it rarely (once a minute). An empty `say` forgets what was last spoken, so the same line is spoken again when it comes back. */
    say?: string;
  };
  /**
   * The reader's checklist on the college link (src/contract/checklist.ts): what the HUD's small
   * marker points at. FED EVERY FRAME, as 'ui:readout' is, by Ceres's pack (pack/checklist.ts)
   * while the rover is on Ceres, started and free (no cinematic, no curtain, not stowed, not
   * weightless, no ship has it and it is not flying itself). Unfed for 0.5 s of running game time
   * the marker goes by itself: it is never seen on an ordinary visit (nobody feeds it), on another
   * world, aboard a ship or in flight. The COUNTS are not in it: the UI reads them from the
   * `checklist` store (core/checklist.ts). The payload and its `places` are one object each,
   * reused and written in place: read them, do not keep them.
   */
  'ui:checklist': {
    /** The world the places are on. */
    world: WorldId;
    /** One more whenever `places` changed (a place was told or moved): the maps draw their marks again then. */
    stamp: number;
    /** Every group that counts and has a place, in reading order. A group that waits as a placeholder is not in it: it gets no ring and is never pointed at. */
    places: readonly Readonly<ChecklistPlace>[];
    /** Index in `places` of the nearest group that holds something unseen; -1 when nothing is left. */
    next: number;
    /** The rover stands on that group's own ground: the pointer is then at ONE CARD, the nearest pad of the group whose item is unseen. */
    here: boolean;
    /**
     * Metres to what is pointed at. Not `here`: to the group's middle, to the nearest five. `here`:
     * to that pad, to the nearest one and never under 1; 0 while that pad has the focus (its card,
     * or its switch, is on the HUD). -1 where no distance can be said: past the world's edge, or on
     * a group's ground whose pads are not stood. The marker shows a distance and its arrow only
     * while this is above 0.
     */
    metres: number;
    /** Where that (the group's middle, or that pad) lies on the screen: sixteenths of a turn clockwise from straight ahead of the view, 0 … 15. Says nothing while `metres` is not above 0. */
    turn: number;
    /** The card on the HUD: -1 it is no item of the checklist; 0 … 1 how far through its reading time; 1 it is seen. */
    reading: number;
  };
  /**
   * A bracket on something far off (a rover's own flight: its destination's globe). FEED IT
   * EVERY FRAME while it should show, as 'ui:readout' is fed; unfed for 0.5 s it goes. `x`, `y`:
   * where it is in the picture, -1 … 1 on both axes (y up); `inside` false: it is out of the
   * picture, and `x`, `y` then give the direction to it from the middle as the screen has it,
   * right and up in equal measure (not on the picture's -1 … 1 axes, which its shape
   * stretches), for an arrow at the edge. The payload may be one object, reused. LISTENER: the
   * HUD.
   */
  'ui:mark': { label: string; fine: string; x: number; y: number; inside: boolean };
  /** Ask the UI to open its full-page view (the written portfolio). */
  'ui:page': void;
  'ui:tool': { id: string; detail?: string };
  'lab:enter': void;
  /** The practice desk plays on the UI bus while the drive is paused. */
  'music:play': { midi: number; delay?: number } | { scratch: number };
  /**
   * Ask the UI to open its full-page view at one world's chapter (the black hole: the Now
   * section), scrolled so that its heading is at the top. What a chapter board's "read more"
   * sends, so that the visitor lands on what the board was about.
   */
  'ui:chapter': { world: WorldId };
  /**
   * Menu input from the pad. EMITTED by the input, only while `state.inputLocked` (a dialog
   * owns the keyboard) and also while the game is paused: the d-pad and the left stick past
   * half way as 'ui:nav' (one axis at a time, repeating after 380 ms and then every 130 ms), A
   * as 'ui:accept', B as 'ui:back'. LISTENER: the UI, which moves the focus inside the open
   * dialog, presses the focused control, or steps back one level. Never sent during a
   * cinematic (the pad's buttons are 'cine:skip' then). dx +1 is right, dy +1 is down (screen
   * axes). The keyboard's arrows and WASD send 'ui:nav' too, unless the UI cancelled the
   * keydown or the focused control has arrow keys of its own; `ctx.input.lastDevice` says
   * which device it was.
   */
  'ui:nav': { dx: -1 | 0 | 1; dy: -1 | 0 | 1 };
  'ui:accept': void;
  'ui:back': void;
  /**
   * Ask the UI for a quick trip to a place, as its map does (a signpost in the world offering
   * the black hole). EMITTED by anything; LISTENER: the UI alone, which refuses it silently
   * when travel is not allowed (a cinematic, a flight in the air, a transit under way, a world
   * that is not unlocked).
   *
   * A quick trip to ANOTHER world goes through a curtain, in this order: the UI sets
   * `state.transit`, pauses the game and locks the input; fades its curtain to black
   * (0.25 s); awaits `ctx.worlds.load(world)` (which also raises the ground and prepares the
   * sky), then `ctx.worlds.site(zoneId)?.ensure()` and `ctx.stream.warm({ world, x, z })`,
   * showing 'Approaching <world>' if that takes longer than 300 ms; emits 'rover:travel';
   * calls `rover.teleport` (which emits 'world:change' and 'rover:teleport'); RESUMES THE GAME
   * with the input still locked (two frames, so the camera, the sky and the sound find the
   * new place under the curtain); fades back (0.4 s); clears `state.transit`. If the load
   * resolves false or takes more than 20 s, the rover stays where it was, the curtain lifts
   * and the UI's notice says so. A trip within one world is immediate when the place is
   * built; to a place that is not built yet it goes through the same curtain.
   */
  'ui:travel': { id: ZoneId };
  /**
   * A quick trip behind a curtain (to another world, or to a place of this one that is not
   * built yet: then `from` equals `to`) began (`active` true, the curtain is about to fall) or ended
   * (`active` false, the curtain has lifted; `arrived` says whether the rover is on `to`).
   * EMITTED by the UI, in step with `state.transit`. LISTENERS: whoever must hold something
   * back meanwhile (the flight refuses boarding, the audio may hold the arrival figure).
   */
  'ui:transit': { from: WorldId; to: WorldId; active: boolean; arrived: boolean };

  /**
   * The sky flashed (lightning). EMITTED by the sky for every flash: those it schedules itself
   * under a look with `lightning`, and each `ctx.sky.flash`. Silent by itself. LISTENERS: a
   * world's pack that wants thunder with its lightning plays the 'thunder' one-shot from here
   * (Jupiter); a world that wants silent lightning does nothing (Venus). The event is global,
   * like every event: a pack answers it only while the rover is on its own world.
   */
  'sky:flash': { strength: number };

  'quality:change': { settings: QualitySettings };
  'audio:mute': { muted: boolean };
  /**
   * The score: generated music under the bed (audio/score.ts), with a level of its own.
   * 'music:set' ASKS for a level. EMITTED by the UI (the pause menu's Music control), or by
   * anything. LISTENER: the audio alone, which keeps the choice between visits
   * ('zemanister.music.v1'; `?music=0..3` sets it for one visit) and answers with
   * 'music:change': the level as it stands, EMITTED on 'ready' and after every change.
   * LISTENER: the UI, whose control shows it; where it never comes (no audio system) the UI
   * offers none. Muting the sound silences the music with it and leaves the level alone.
   * Nothing is ever signalled by the music alone.
   */
  'music:set': { level: MusicLevel };
  'music:change': { level: MusicLevel };

  /**
   * The companion, the creature that travels with the rover (world/companion.ts).
   * 'companion:show' ASKS for it to come along (`shown` true) or to stay home. EMITTED by the UI
   * (the pause menu's switch), or by anything. LISTENER: the companion alone, which keeps the
   * choice between visits and answers with 'companion:change'.
   * 'companion:change' is its setting as it stands. EMITTED by the companion: once when it is
   * built, and after every change. LISTENER: the UI, whose switch shows it; where it never
   * comes (the companion failed to build, `?skip=companion`), the UI offers no switch.
   */
  'companion:show': { shown: boolean };
  'companion:change': { shown: boolean };

  /**
   * The ghosts of the visitor's best runs (core/ghosts.ts). 'ghost:show' ASKS for them to be
   * drawn (`shown` true) or not. EMITTED by the UI (the pause menu's switch), or by anything.
   * LISTENER: the ghost system alone, which keeps the choice between visits and answers with
   * 'ghost:change': its setting as it stands, EMITTED once when it is built and after every
   * change. LISTENER: the UI, whose switch shows it; where it never comes the UI offers none.
   */
  'ghost:show': { shown: boolean };
  'ghost:change': { shown: boolean };

  /**
   * The view of the rover (core/camera/seat.ts). 'view:set' ASKS for one. EMITTED by the UI
   * (the HUD's view button, the pause menu's View row), or by anything; it may arrive while
   * the game is paused. LISTENER: the camera rig alone, which keeps the choice between visits
   * and answers with 'view:change': the choice as it stands, and whether the picture is from
   * the seat. EMITTED by the rig once when it is built; then at the end of its update on any
   * frame where the choice or `seated` is not what the last one said (so a press of V in open
   * driving is ONE event with `seated` true, and one that the picture cannot follow says
   * `seated` false); and at once for a change of the choice that arrives while the game is
   * paused (`seated` is then what the standing picture is). A fresh payload each time: it is
   * rare. LISTENERS: the UI (its button, the inside of the head, the pause menu's row, the
   * notice, what a screen reader is told), and anyone.
   */
  'view:set': { view: CameraView };
  'view:change': { view: CameraView; seated: boolean };
}

/* ----------------------------------------------------------------- context */

export interface GameState {
  /** The visitor pressed start. */
  started: boolean;
  paused: boolean;
  /** Set by the UI while a dialog owns the keyboard. */
  inputLocked: boolean;
  /** Zone the rover is currently inside, if any. */
  zone: ZoneId | null;
  /**
   * A cinematic is running (its director sets it: the black hole's finale, where it is still
   * directed). The input is neutral, nothing is focused, no dialog opens and the HUD is hidden;
   * hop, use and pause presses become 'cine:skip'. A trip between worlds is PLAYED
   * (world/flight) and never sets it.
   */
  cinematic: boolean;
  /**
   * A quick trip between worlds is behind its curtain (the UI sets it before the curtain falls
   * and clears it when it has lifted; see 'ui:travel'). The input is locked for its whole
   * length, and the game is paused until the rover has been moved (it runs under the curtain
   * from then on): nothing opens a dialog, starts a cinematic, goes aboard a ship or moves the
   * rover meanwhile, and 'action:pause' is ignored.
   */
  transit: boolean;
  /**
   * Photo mode is on (the UI sets it; see ui/photo.ts). The game is paused and the input locked
   * as for a dialog, the HUD is away and the camera is a free orbit round the rover
   * (`CameraApi.setPhotoView`). Nothing is updated meanwhile but the far-cull, which the game
   * keeps running so that what is drawn far off goes by where the camera now is.
   */
  photo: boolean;
  /**
   * A place is showing the engine's own workings (the workshop on Ceres: wireframe, collider
   * lines, the post chain stood aside). Frames then say nothing about the machine: the
   * watchdogs that give up quality (`Game.measure`, the post chain's) do not judge them.
   * Written by that place alone, true only while the rover stands in it with one of the
   * switches that change the picture thrown; the game clears it on 'world:change'.
   */
  inspecting: boolean;
}

/**
 * Handed to every factory. The systems fill in as the world is built, in this order:
 * input → sky → terrain → water → flight → the home world's pack (scatter, the moon's
 * zones) → rover → cameraRig → audio. A factory may only rely on what was installed before it
 * (at run time everything is there). The UI is created first of all, so it must not touch
 * `input`, `sky`, `terrain`, `water`, `flight`, `rover`, `cameraRig` or `audio` before
 * `ready`. A slot whose system failed to build stays undefined: guard the optional ones
 * (`ctx.flight?.`).
 *
 * The systems of every other world arrive later, when that world is first loaded
 * (`ctx.worlds.load`). They are built against a context of their own (`WorldHost.ctx`) and
 * run in the update order just before the rover, so a place's `update` still comes before the
 * camera's, the interactions' and the far-cull's.
 */
export interface GameContext {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  /**
   * The scene. For a world's own systems (built through `WorldHost`) this is that world's
   * group standing in for it, so that `scene.add` lands under the world: there, use it only
   * to add, attach and remove (its fog and background are not the scene's, and traversing it
   * walks one world). Global systems get the real scene.
   */
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly events: EventBus<GameEvents>;
  readonly physics: PhysicsApi;
  /** Shorthand for `physics.rapier`. */
  readonly rapier: typeof RAPIER;
  readonly interactions: InteractionApi;
  readonly quality: QualityApi;
  /** Live field equipment and the optional interior scene, installed after the rover. */
  expedition?: {
    readonly active: boolean;
    readonly inside: boolean;
    readonly hovering: boolean;
    readonly landing: boolean;
    readonly webgpu: boolean;
    readonly canvas: HTMLCanvasElement;
    render(): void;
  };
  readonly performance: {
    visible: boolean;
    read(): ReturnType<import('./core/performance').FrameHistory['read']>;
  };
  /** Timed and scored challenges; available from the start, like `interactions`. */
  readonly activities: ActivitiesApi;
  /** The worlds and which one the rover is on; available from the start. */
  readonly worlds: WorldsApi;
  /** Props that break when rammed; available from the start. */
  readonly breakables: BreakablesApi;
  /** Background building by cell and by place, inside one frame budget; available from the start. */
  readonly stream: StreamApi;
  readonly content: PortfolioContent;
  readonly state: GameState;
  /** URL query parameters (`?debug=1` etc.). */
  readonly params: URLSearchParams;
  readonly debug: boolean;
  /** Primary input is touch (coarse pointer). */
  readonly isTouch: boolean;
  /** Visitor asked for reduced motion: no shake, no sweeping camera moves, gentler effects. */
  readonly reducedMotion: boolean;

  input: InputSystem;
  sky: SkySystem;
  terrain: TerrainSystem;
  water: WaterSystem;
  flight: FlightSystem;
  rover: RoverSystem;
  cameraRig: CameraSystem;
  audio: AudioSystem;
  /** Photo mode. The UI installs it when it is built, which is first of all: absent only without a UI. */
  photo?: PhotoApi;
}

export type SystemFactory<T extends System = System> = (ctx: GameContext) => T | Promise<T>;
