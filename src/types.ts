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
 */
import type * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { EventBus } from './core/events';
import type { PortfolioContent } from './content';
import type { LandformDef, WorldDef } from './config';

/** A surface the rover can drive on. See WORLDS in config. */
export type WorldId = 'moon' | 'mars';

export type ZoneId =
  | 'landing'
  | 'projects'
  | 'about'
  | 'skills'
  | 'contact'
  | 'playground'
  // The activity places on the outer ring.
  | 'stadium'
  | 'lake'
  | 'circuit'
  | 'garden'
  | 'gym'
  // Where the rocket is built and flown from.
  | 'launch'
  // Mars.
  | 'base'
  | 'canyon'
  | 'mesa'
  | 'dunes';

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
}

export type InputDevice = 'keyboard' | 'touch' | 'gamepad';

export interface InputApi {
  /**
   * Live axes, updated every frame. Neutral (all zero/false) while the game has not
   * started, is paused, or `ctx.state.inputLocked` is set.
   */
  readonly state: Readonly<ControlState>;
  /** Device that produced the most recent input — the HUD shows matching hints. */
  readonly lastDevice: InputDevice;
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
   * transform; the object is re-parented to the scene and then follows the body every frame
   * (interpolated). Collider shapes are in the object's local space.
   *
   * The physics fetches such a body home by itself (to its spawn pose, asleep if it was created
   * asleep) when it has come to rest with its origin more than 0.15 m under the terrain, when
   * its origin is more than 0.75 m under at any speed, or when it is further than
   * `CONFIG.world.recallRadius + 12` m from the origin. A body whose spawn pose is itself under
   * the ground is exempt from the first two rules. A place only needs its own "carry it home"
   * rule for things that are merely out of reach.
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

export type SurfaceKind = 'regolith' | 'road' | 'pad';

/** One world's ground. Positions are scene coordinates throughout. */
export interface TerrainWorldApi {
  readonly world: WorldId;
  readonly center: { readonly x: number; readonly z: number };
  /** Edge length of this world's terrain square. */
  readonly size: number;
  /** Drivable radius from `center`. */
  readonly radius: number;
  heightAt(x: number, z: number): number;
  normalAt(x: number, z: number, target: THREE.Vector3): THREE.Vector3;
  surfaceAt(x: number, z: number): SurfaceKind;
  /** This world's crater bowls, largest first. */
  readonly craters: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
  readonly landforms: readonly LandformDef[];
}

/**
 * The ground of every world. `heightAt`, `normalAt` and `surfaceAt` answer for whichever world
 * lies under the point (the nearer one in the empty space between them), so code that places
 * things needs no world of its own. `size`, `radius` and `craters` are the MOON's, as they
 * always were; ask `of(world)` for another world's.
 */
export interface TerrainApi {
  /** Edge length of the moon's terrain square. */
  readonly size: number;
  /** The moon's drivable radius from the origin. */
  readonly radius: number;
  /** One world's ground. Falls back to the moon's if that world failed to build. */
  of(world: WorldId): TerrainWorldApi;
  /** Ground height at (x, z). Must agree with the physics collider to within a few centimetres. */
  heightAt(x: number, z: number): number;
  /** Unit surface normal at (x, z), written to and returned as `target`. */
  normalAt(x: number, z: number, target: THREE.Vector3): THREE.Vector3;
  /**
   * What the ground is made of at (x, z). Inside a basin (see BASINS in config) this is
   * 'regolith', bed and beach alike, although the basin lies inside a zone disc.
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

/** A look of the sky, the light and the haze: one per world, and one for the flight between them. */
export type SkyLookId = WorldId | 'space';

/**
 * A moon or planet drawn in the sky at infinity (it has no depth: everything draws over it).
 * It shows only as far as the look is space (`SKY_LOOKS[...].bodies`), and not before its
 * first `set`: it resolves out of the haze on the climb and dissolves into it on the way down.
 */
export interface SkyBody {
  /** `set` drives its quaternion so the same face stays towards the camera; `object.rotateZ()` rolls that face. */
  readonly object: THREE.Object3D;
  /** Where it hangs (a direction from the camera, any length) and how large: its angular radius in degrees. */
  set(direction: Vec3Like, angularRadiusDeg: number): void;
  visible: boolean;
  dispose(): void;
}

export interface SkyApi {
  /**
   * Show a look, or a blend of two: `t` 0 is `from`, 1 is `to` (default 1). Colours and light
   * levels blend, haze as a density, star brightness as a ratio; the home planet and the moons
   * of Mars fade, and only meteors switch half way. The sky follows 'world:change' by itself,
   * except while `ctx.worlds.travelling` is true: then whoever directs calls this each frame
   * (to cross-fade through 'space'), and the sky settles on the current world when travelling
   * ends. Cheap: uniforms and light properties only.
   */
  setLook(from: SkyLookId, to?: SkyLookId, t?: number): void;
  /**
   * Where the shadows are centred. null (the default) follows the rover. The point is kept and
   * read every frame, so a moving object's position can be passed once.
   */
  setFocus(point: Vec3Like | null): void;
  /** A world seen from space. The caller places it each frame and disposes it when done. */
  addBody(kind: WorldId): SkyBody;
}

export type SkySystem = System & SkyApi;

/* ------------------------------------------------------------------- water */

export interface WaterBodyDef {
  id: string;
  /** Centre of the (round) body on the ground plane. */
  x: number;
  z: number;
  radius: number;
  /** Height of the still surface. */
  level: number;
  /** Hex tint; defaults to the lake blue. */
  color?: string;
}

/**
 * Bodies of water. A place that owns a basin (see BASINS in config) fills it with `add`; the
 * rover floats and paddles wherever `levelAt` is above its hull, and loose props bob.
 */
export interface WaterApi {
  add(def: WaterBodyDef): { remove(): void };
  /**
   * Height of the still water surface above (x, z), or -Infinity outside every body. A body is a
   * disc at one level, so this is also finite over its beach, where the ground stands above the
   * water: compare with `terrain.heightAt` to know whether there is water over the ground.
   */
  levelAt(x: number, z: number): number;
  /**
   * How far the drawn surface stands above (or below) the still level at (x, z) right now, in
   * metres (a few centimetres of swell). Visual only: add it to `levelAt` for things that
   * ride the water, such as buoys. It is the swell as drawn: 0 outside every body of water, and
   * fading to 0 over the shallows (water under about 0.9 m).
   */
  swellAt(x: number, z: number): number;
  /** A ring of spray and ripples on the surface, with its sound. `strength` 0 … 1. No-op away from water. */
  splash(x: number, z: number, strength: number): void;
  /** One quiet ripple ring spreading to `radius` metres. `strength` 0 … 1. No-op away from water. */
  ripple(x: number, z: number, radius: number, strength: number): void;
  readonly bodies: readonly WaterBodyDef[];
}

export type WaterSystem = System & WaterApi;

/* ------------------------------------------------------------------- rover */

export interface RoverApi {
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
   * test for "not in the air".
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
   */
  teleport(x: number, z: number, heading?: number, surfaceY?: number): void;
  /** Return to the spawn of the current (or nearest) zone, upright and at rest. */
  respawn(): void;
  /** Top up the boost reserve by `amount` (0 … 1); with no argument, fill it. */
  refillBoost(amount?: number): void;
  /**
   * Hold the rover where it is (brakes on; driving, boost and hop ignored) until released. For
   * countdowns and set-pieces. Whoever holds it must release it, also when their run is cancelled.
   */
  setHeld(held: boolean): void;
  readonly held: boolean;
  /**
   * Put the rover away (inside the rocket): body off, mesh, dust, tracks and shadow hidden,
   * engine silent; reset, recall, `respawn()`, hop and auto-righting ignored. `speed` and
   * `velocity` read zero while stowed; `grounded` and `swimming` keep their last values.
   * Unstow after `teleport` to bring it back at rest exactly where it was put.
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
   * and calls `userData.dispose()` on it when done.
   */
  makeGhost(color?: string): THREE.Object3D;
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
   */
  setScripted(shot: CameraShot | null, opts?: { blend?: number }): void;
  readonly scripted: boolean;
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
  | 'hatch';

/** Sustained sounds steered frame by frame (see `AudioApi.loop`). */
export type LoopName = 'thrust' | 'crane';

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
   * `at` a world position (leave it out for "all around": the rocket the visitor rides in).
   * Left out, `tone` follows `level`; `at` is panned from the camera and faded by its distance
   * from the rover. A loop that is not fed for a quarter of a second fades out by itself, so a
   * cancelled flight can never leave the roar on; to cut one at once feed it level 0 for a few
   * frames. Works before the first user gesture and while muted.
   */
  loop(name: LoopName, level: number, opts?: { tone?: number; at?: Vec3Like }): void;
  /**
   * One musical note, in tune with the soundtrack. `degree` is a step of the outpost's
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
  /** Opened in a new tab on activate when no `onActivate` is given. */
  href?: string;
  onFocus?(): void;
  onBlur?(): void;
  /** Overrides the default activate behaviour (open `href`). */
  onActivate?(): void;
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
 * One run at a time. A place registers its activities when it is built, calls `start` (usually
 * from an interactable's `onActivate`), watches the rover itself, and calls `finish` or `cancel`.
 * The service keeps the clock and the personal bests (localStorage) and announces everything as
 * `activity:*` events; the HUD and the audio follow those, so a place never draws a timer itself.
 */
export interface ActivitiesApi {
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
   * the ground" lying on a slope. The service adds it to the scene and removes it again.
   */
  object: THREE.Object3D;
  /** Shapes in the object's local space. */
  colliders: RAPIER.ColliderDesc[];
  mass: number;
  /** What it sounds like when it lands. Default 'metal'. */
  impact?: ImpactKind;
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
  /** Break it now (tests, set-pieces). The hit defaults to a push from the rover's side at the default speed. */
  break(hit?: Partial<BreakHit>): void;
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
}

/* ------------------------------------------------------------------ worlds */

export interface WorldsApi {
  /** The world the rover is on. */
  readonly current: WorldDef;
  /** The world whose ground lies under (x, z): `worldAt` in config. */
  at(x: number, z: number): WorldDef;
  /** The visitor has landed there at least once (the moon: always). Kept between visits. */
  unlocked(id: WorldId): boolean;
  /**
   * Make `id` the current world. The rover's handling, the sky, the map and the sounds follow
   * through 'world:change'. Synchronous, and safe while the game is paused. `rover.teleport`
   * calls it when its target lies on another world: to change worlds, teleport the rover.
   */
  enter(id: WorldId): void;
  /**
   * The group a world's own things hang under (identity transform). The terrain puts each
   * world's tiles there; whatever a system installed for one world adds to the scene while it
   * is being built is moved there too. Only the shown world's group is drawn, and systems
   * installed for a world are not updated while the rover is on another.
   */
  root(id: WorldId): THREE.Group;
  /** Which world is drawn: normally the current one. The flight shows none in space. `enter` shows the new one. */
  readonly shown: WorldId | null;
  show(id: WorldId | null): void;
  /**
   * A flight between worlds is in the air (the flight sets it from lift-off to touchdown).
   * While it is true the sky leaves the look to the director, the audio keeps the bed hushed and
   * the engine and water silent, holds the arrival figure and zone chimes back, and the UI
   * refuses fast travel. Whoever sets it must clear it at touchdown, also when the flight is
   * skipped or cancelled.
   */
  travelling: boolean;
}

/* ------------------------------------------------------------------ flight */

export type FlightPhase = 'board' | 'countdown' | 'ascent' | 'space' | 'descent' | 'touchdown';

/**
 * The rocket and its flights. One rocket: it stands on the pad of the world the rover is on
 * (ROCKET.pads in config). On the moon it shows as many sections as have been stacked. Once
 * built it flies: the visitor drives up the ramp into the bay and launches from there.
 */
export interface FlightApi {
  /**
   * The world whose pad the rocket stands on. During a flight it is the world it left, until
   * touchdown. It follows the rover on a quick trip from the map ('rocket:pad' says so).
   */
  readonly at: WorldId;
  /** Sections standing on the moon pad, 0 … ROCKET.stages.length. Kept between visits. */
  readonly stages: number;
  /** All sections are stacked: the rocket can fly. */
  readonly built: boolean;
  /**
   * The next section now stands on the stack: show it on the rocket and remember it. The
   * launch complex calls this when its crane has set its travelling copy of the section down.
   */
  stack(): void;
  /** Tests, and "take it apart": set the count outright. */
  setStages(count: number): void;
  /** Boarding or a flight is in progress. */
  readonly busy: boolean;
  /**
   * Board and fly to the other world. Nothing happens while `busy` or before the rocket is
   * built. `skip` cuts the flight to a fade.
   */
  launch(opts?: { skip?: boolean }): void;
}

export type FlightSystem = System & FlightApi;

/* ----------------------------------------------------------------- quality */

export type QualityTier = 'low' | 'medium' | 'high';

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
  /** True when the tier was chosen by the user or a URL parameter (auto-tuning then stays off). */
  readonly pinned: boolean;
  set(tier: QualityTier, pinned?: boolean): void;
}

/* ------------------------------------------------------------------ render */

/** Optional post-processing chain. When present the game calls it instead of renderer.render. */
export interface RenderPipeline {
  render(dt: number): void;
  setSize(width: number, height: number, pixelRatio: number): void;
  dispose?(): void;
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

  /** Discrete input actions. Emitted synchronously from the DOM event handler. */
  'action:hop': void;
  'action:reset': void;
  'action:interact': void;
  'action:ping': void;
  'action:mute': void;
  'action:pause': void;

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
  'rover:respawn': void;
  /**
   * `rover.teleport` moved the rover (an activity putting it on its mark, fast travel). The
   * chase camera cuts to sit straight behind the new heading instead of swinging round.
   */
  'rover:teleport': void;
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
   * progress is abandoned.
   */
  'world:change': { from: WorldId; to: WorldId };
  /** The visitor landed on a world for the first time. */
  'world:unlock': { id: WorldId };

  /**
   * A breakable prop gave way. `speed` is the closing speed in m/s, `lit` says it carried a
   * lamp, `total` is the running count over all visits. The audio and the camera answer.
   */
  'prop:break': { kind: BreakKind; position: THREE.Vector3; speed: number; lit: boolean; total: number };
  'prop:restore': { kind: BreakKind; position: THREE.Vector3 };

  /** A section was stacked on the rocket (or the count was set): `count` now stand. */
  'rocket:stage': { count: number };
  /** The rocket now stands on this world's pad: it touched down there, or followed a quick trip. */
  'rocket:pad': { world: WorldId };
  /** The flight moved on to its next part. */
  'flight:phase': { phase: FlightPhase; from: WorldId; to: WorldId };

  /**
   * A cinematic. The director (the flight) sets `ctx.state.cinematic`, emits 'cine:begin', keeps
   * its own clock in `update`, and ends with 'cine:end'. The UI hides the HUD, shows letterbox
   * bars, the caption and a Skip button, allows no dialog, and sends 'cine:skip' for Enter,
   * Space, Escape or the button; the input does the same for the pad's hop, use and pause.
   * The UI sends 'cine:skip' only for a skippable cinematic, the input always: the director
   * ignores skips it does not allow, and treats two in a row as one. Set `state.cinematic`
   * before 'cine:begin' and clear it before 'cine:end'. 'cine:fade' is a command, not a
   * per-frame call.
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
   * Ask the UI for a short transient notice (top centre, under the run panel, a few seconds).
   * A notice sent while a cinematic is on is dropped, not queued.
   */
  'ui:notice': { text: string };
  /** Ask the UI to open its full-page view (the written portfolio). */
  'ui:page': void;

  'quality:change': { settings: QualitySettings };
  'audio:mute': { muted: boolean };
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
   * A cinematic is running (the flight sets it). The input is neutral, nothing is focused, no
   * dialog opens and the HUD is hidden; hop, use and pause presses become 'cine:skip'.
   */
  cinematic: boolean;
}

/**
 * Handed to every factory. The systems fill in as the world is built, in this order:
 * input → sky → terrain → water → scatter → flight → the moon's zones → Mars → rover →
 * cameraRig → audio. A factory may only rely on what was installed before it (at run time
 * everything is there). The UI is created first of all, so it must not touch `input`, `sky`,
 * `terrain`, `water`, `flight`, `rover`, `cameraRig` or `audio` before `ready`. A slot whose
 * system failed to build stays undefined: guard the optional ones (`ctx.flight?.`).
 */
export interface GameContext {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly events: EventBus<GameEvents>;
  readonly physics: PhysicsApi;
  /** Shorthand for `physics.rapier`. */
  readonly rapier: typeof RAPIER;
  readonly interactions: InteractionApi;
  readonly quality: QualityApi;
  /** Timed and scored challenges; available from the start, like `interactions`. */
  readonly activities: ActivitiesApi;
  /** The worlds and which one the rover is on; available from the start. */
  readonly worlds: WorldsApi;
  /** Props that break when rammed; available from the start. */
  readonly breakables: BreakablesApi;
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
}

export type SystemFactory<T extends System = System> = (ctx: GameContext) => T | Promise<T>;
