/**
 * The two ships and the rover's own flight, as the types their builders and the flight agree
 * on: what a ship is (a hull at the scene root on ONE fixed body, with rooms a rover drives
 * and floats in), where aboard a point is, what the boards aboard show, and what the flight
 * hands to and asks of the rover's own flight.
 *
 * WHY. The Moon lander (world/rocket), the Mars ship (world/liner), the space they fly in
 * (world/space), the trips (world/flight) and the rover's own flight (world/flight/solo) are
 * built apart and meet only here: `createFlight(ctx, kit)` is handed a `FlightKit` in
 * src/main.ts, and no builder reads another's files.
 *
 * RULES. Type imports only: nothing here runs. A ship moves only by `moveTo`, and with a rover
 * aboard only together with `RoverApi.shift` of the same vector; it never moves while it climbs
 * or lands (the world leaves in the picture: contract/space.ts) and it is never tilted. Every
 * solid of a ship hangs on its one fixed body. `locate` must not allocate. A trip is played:
 * the rover is never stowed. The ids are 'liner' (the Mars ship) and 'lander' (the Moon
 * lander); no maker, vehicle or network is named in any string or identifier.
 *
 * DEBUG: `ShipDebug` is each ship's, shown under the flight's
 * (`window.__zemanister.systems.flight.debug.ships`); `Solo.debug` is the rover's own flight's
 * (`…flight.debug.solo`).
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import type * as THREE from 'three';
import type { GameContext, System, Vec3Like } from '../types';
import type { PadEffects } from '../world/rocket/pad-effects';
import type { WorldId } from './ids';
import type { Space } from './space';

export type ShipId = 'liner' | 'lander';
export type FlightWay = 'ship' | 'rover';
/**
 * 0 shut or stowed … 1 open or out. 'ramp', 'mate': the lander's ramp (raised, it is the outer
 * hatch) and mating shutter. 'cargo': the liner's door shutter. 'gangway': the liner's outer
 * lift as hatch and bridge, 0 folded over the door, 1 level at the sill (in flight; parked,
 * the liner runs it as a lift itself). 'legs'.
 */
export type ShipPart = 'ramp' | 'mate' | 'cargo' | 'gangway' | 'legs';
/**
 * 'approach': where a rover waits outside. 'foot': the ramp's or the lift's foot. 'sill': the
 * door's threshold. 'well': the middle of the liner's lift shaft at the cargo deck. 'berth':
 * the pad in the liner's cargo bay where a rover parks for a trip and may choose where to.
 * 'helm': the helm pad. 'watch': the liner's viewing pad by the crew deck's glass. 'mate':
 * the mating hatch's threshold. 'gangway': the middle of the open gangway while docked.
 */
export type ShipAnchor = 'approach' | 'foot' | 'sill' | 'well' | 'berth' | 'helm' | 'watch' | 'mate' | 'gangway' | 'plaque' | 'nozzles' | 'middle' | 'top';
/** Where aboard a point is. One object, reused: read it, do not keep it. */
export interface ShipSpot {
  /**
   * 0 the lowest room (the lander has one; the liner: 0 cargo, 1 crew, 2 bridge); -1 on its
   * ramp (above 0.5 m), on its lift (once clamped, or raised) or on its gangway. A rover that
   * merely crosses the lift's lip on the ground is not aboard.
   */
  deck: number;
  /** That floor, scene y. */
  floor: number;
  name: string;
  /** The point is over the liner's lift shaft (within `LINER.well.half` of its axis). */
  well: boolean;
  /** The point is in a doorway: a door or a ramp that would shut through it waits. */
  portal: boolean;
  /** That deck has glass to look out of (the lander's cabin; the liner's crew deck and bridge). */
  glass: boolean;
  /** The chase view's rest there (CameraApi.setRest), as the ship is now: its parked rest or its flight rest (`setParked`). Null where it has none. */
  view: { distance: number; fov: number; pitch?: number } | null;
}
/**
 * What the boards aboard show; null when parked. Strings are made by the caller, once per
 * change. `route`: from, the worlds of the way in the order they are met, to. `leg`: the index
 * in `route` of the world next ahead (0, the world it stands on, until cut-off): that one is
 * lit on a ROUTE board and those before it are dimmed.
 */
export interface ShipTrip { from: WorldId; to: WorldId; route: readonly WorldId[]; leg: number; seconds: number; words: string; inView: string }
export interface ShipDebug {
  readonly built: { outside: boolean; inside: boolean };
  readonly solid: boolean;
  readonly parked: boolean;
  readonly parts: Readonly<Record<ShipPart, number>>;
  /**
   * The liner's lifts: height of each platform's PICTURE above the ship's base, how far its
   * collider is from that (one step's travel while it moves, 0 at rest), whether a rover is
   * clamped, whether the outer lift's gate is up.
   */
  readonly lifts: { outer: number; freight: number; lead: number; clamped: boolean; gate: boolean } | null;
  /** What lies loose aboard: how many, and how many of them rest on a deck. */
  readonly loose: { count: number; resting: number };
  readonly counts: { calls: number; casters: number; inside: number; triangles: number; solids: number };
  /** A point to put a rover on, on `deck` (scene coordinates). */
  spotOn(deck: number): { x: number; y: number; z: number; heading: number };
}
export interface Ship {
  readonly id: ShipId;
  /** At the scene root, `userData.selfCulled`. Origin: the centre of its base on the ground; +Y up; boarding side +Z. Never tilted. */
  readonly object: THREE.Group;
  /** The ONE fixed body everything solid of it hangs on; null until built. A solid that moves is moved by `setTranslationWrtParent` / `setRotationWrtParent` only. */
  readonly body: RAPIER.RigidBody | null;
  /** Build what is missing ('inside' includes 'outside'), in slices (`ctx.stream.breath`), compiled before it resolves. Never rejects; shared while under way. */
  ensure(part: 'outside' | 'inside'): Promise<void>;
  /** Finish that part now, in this call (behind a curtain, or for a script): a hitch, never in a played frame. */
  finish(part: 'outside' | 'inside'): void;
  /** Put its origin here: model, body and what lies loose aboard, by the same vector. One body: cheap. */
  moveTo(x: number, y: number, z: number): void;
  readonly position: Readonly<THREE.Vector3>;
  setSolid(on: boolean): void;
  /** Drawn or not; the rooms only with `inside` (and only once built). Hidden, what lies loose is put back on its marks. */
  setShown(outside: boolean, inside: boolean): void;
  /**
   * Standing on a pad between trips (it runs its own lifts for a rover that comes to it;
   * `locate().view` is the parked rest), or in a trip (parts stay as `set` leaves them, lifts
   * move only when called; the flight rest).
   */
  setParked(parked: boolean): void;
  /** A door, a ramp or a shutter never begins to shut through a rover: while `locate` finds it in that doorway the part stays where it is, and `get` says so. */
  set(part: ShipPart, t: number): void;
  get(part: ShipPart): number;
  /** `level` 0 … 1; `vacuum` 0 … 1 opens the flames as with no air. */
  setThrust(level: number, vacuum?: number): void;
  /** The flames lean, radians about the ship's x and z, at most 0.14 (drawn only: the hull never leans). */
  setLean(x: number, z: number): void;
  /** Scene y of the ground the exhaust strikes (it sinks with the world). */
  setGround(y: number): void;
  setLights(on: boolean): void;
  /**
   * What presses the loose things aboard onto the decks, m/s²: the world's gravity plus a
   * burn's push; 0 sets them adrift (a slow spin, a little drag). Call every fixed step of a
   * trip; parked, the ship uses the gravity of the world it stands on.
   */
  setWeight(g: number): void;
  /** The liner's flaps. */
  setPose?(pose: 'stand' | 'climb' | 'brake' | 'touchdown'): void;
  /** The liner's freight platform to that deck (in a trip; parked it follows the rover). It never moves towards a footprint the rover is in. */
  callLift?(deck: number): void;
  anchor(name: ShipAnchor, out: THREE.Vector3): THREE.Vector3;
  /** Null when the point is not on or in the ship. Must not allocate. */
  locate(point: Readonly<Vec3Like>): ShipSpot | null;
  setTrip(trip: ShipTrip | null): void;
  /** Lifts and clamps (the collider one step ahead of the picture and of the rover's shift), the loose things: before the rover's step. */
  fixedUpdate(dt: number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
  readonly debug: ShipDebug;
}
export interface Lander extends Ship { readonly stages: number; setStages(count: number): void }

/** What the rover's own flight asks of the flight system. */
export interface SoloHost {
  readonly space: Space;
  readonly effects: PadEffects;
  /** Nothing has the rover and the game runs. It does not wait for the lander: the rover may fly itself from the first minute. */
  canOffer(): boolean;
  /** Ask where to ('flight:choose' with way 'rover'); the answer comes back as `Solo.begin`. */
  ask(): void;
  /**
   * Ask for every place of `world` (the same call a ship's trip makes), and say how far it is:
   * `ready` once it is loaded and every site is ready or failed; `share` 0 … 1 for the readout.
   * One object, reused.
   */
  reach(world: WorldId): { ready: boolean; share: number };
  /** Stand the ship that belongs there on `world`'s pad, now. */
  settle(world: WorldId): void;
}
/** `fixedUpdate` and `update` are called by the flight system (world/flight/index.ts) every step and every frame, active or not: nothing else calls them. */
export interface Solo extends System {
  readonly active: boolean;
  /** Held above a world that cannot yet be stood on, or over ground that is still building: what `FlightApi.waiting` answers for a rover that flies itself. */
  readonly waiting: boolean;
  /** False when it cannot begin where the rover stands. `loading` is `ctx.worlds.load(to)`. */
  begin(from: WorldId, to: WorldId, loading: Promise<boolean>): boolean;
  /** End it where the rover is, now. */
  abort(): void;
  readonly debug: unknown;
}
/** What `createFlight(ctx, kit)` is given (composed in src/main.ts). */
export interface FlightKit {
  lander: Lander;
  liner: Ship;
  space: Space;
  effects: PadEffects;
  solo(ctx: GameContext, host: SoloHost): Solo;
}
