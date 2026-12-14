/**
 * The rover aboard a ship: where in it the rover is, the view of the room it is in, the
 * shelter from the worlds outside, what a burn does to it, the draught that leads it, and the
 * way back onto a deck.
 *
 * WHY. A trip is played with the rover on its own wheels in a ship that never moves while it
 * climbs or lands. So everything the visitor FEELS of a ship is something done to the rover
 * here: a burn is a push straight down that is marked as weight (`RoverPush.laden`: the engine
 * labours under it), the arc over a world's middle is a share of the picture's sideways
 * acceleration, weightlessness is the rover's own float with a slower set of numbers, and
 * where the visitor does nothing the ship leads the rover by a draught (a gentle push towards
 * a string of waypoints) instead of taking the controls away.
 *
 * WHAT IT KEEPS.
 *  - WHERE: `find` asks the ships (`Ship.locate`) once per fixed step. `ship` is the ship the
 *    rover is on or in; docked, a rover outside both stays aboard the ship it left (`kept`).
 *  - THE VIEW: the room's rest (`ShipSpot.view`) is given to the rig on a change of room,
 *    again after anything placed the rover (the rig clears the hint then), and taken back once
 *    on leaving. Never while the rover is not aboard: other places have hints of their own.
 *    While the helm has the view turn round the ship (`rig.subject`) the room's rest waits.
 *  - THE SHELTER: a one-step latch on the rover, set in every fixed step aboard. No world's
 *    own push reaches a rover in a hull; a rover that drives off is unsheltered a step later.
 *  - THE BURN: one push, (0, -a, 0) plus the surge, `laden`. On wheels it is whole. Afloat it
 *    is eased off as the rover's ray finds the deck (whole WEIGHT.easeFrom above its ride
 *    height, gone at it), or the float's own floor rule would hold the tyres 12 cm in the deck.
 *    It follows what is asked at WEIGHT.response a second; `burnOff` takes it off in one step
 *    (cut-off: never a push left on a rover that has just been set afloat). `burning` is the
 *    burn before the deck eases it: what presses on everything else aboard. The surge is under
 *    what a rover's parking brake holds, so one that stands does not slide: its antenna hangs
 *    with it instead (`whip`). The antenna goes by the sum of every push for as long as one
 *    with a `whip` is sampled, so this push is on the rover only while it presses or surges.
 *  - THE DRAUGHT: a second push, 3 m/s² with a lever of 1 m (it swings the nose the way it
 *    leads), towards the next of the waypoints it was given. Afloat it leads in three
 *    directions, on wheels along the deck only, and there it moves only a rover that rolls
 *    (the parking brake holds one that stands). A waypoint may be a SHAFT: it is reached on
 *    the level first and then along the vertical. On the way to the last one, and at it, it
 *    may turn a floating rover to a heading, and lets go once it is there and turned (`led`).
 *    The turn is a torque about the rover's own upright, at the rate the float turns at full
 *    stick (1.4 rad/s: a half turn in under three seconds), easing in over the last half
 *    radian. It needs no lever. (It was a breath of pull along the heading asked for, which
 *    has no lever on a nose that points dead away from it: a rover that crossed the gangway
 *    heading north arrived under glass that faces south, and stayed with its back to it.) A
 *    rover on its wheels is not turned: its tyres hold it.
 *  - IDLE: seconds since any control was touched (the draughts and a hold read it).
 *
 * RULES. Nothing of the rover, the rig or the audio is touched in the factory's body (the
 * flight is built before they are): pushes are added on first use. Nothing is allocated per
 * step or per frame. A push depends on nothing but what `fixed` stepped. Every placement made
 * here is flagged (`placing`) so that the flight does not take it for somebody else's. The
 * rover is never stowed and never held from here. Reckoned, not driven.
 *
 * DEBUG: `ship`, `deck`, `idle`, `push` (the burn as it presses now, m/s²), `clearance` and
 * `leading` show as `state` and `load` of the flight's
 * (`window.__zemanister.systems.flight.debug`); the push itself is `ctx.rover.push`.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { LINER } from '../../config';
import type { GameContext, RoverPush, Ship, ShipAnchor, ShipId, ShipSpot } from '../../types';
import { TUNING } from '../../vehicle/tuning';
import { FLOAT, WEIGHT, clamp01 } from './plan';

/** The rover's middle above what its wheels stand on, metres. */
const RIDE = TUNING.rideHeight;
/**
 * The draught: its pull (m/s²), the lever it swings the nose by (m), how near a waypoint counts
 * as reached (m); and the turn to a heading: the fastest it turns the nose (rad/s: the float's
 * own rate at full stick, plan.ts FLOAT), the rate it asks for each radian still to turn (1/s),
 * and how near the heading counts as turned (rad: 7 degrees).
 */
const DRAUGHT = { pull: 3, lever: 1, reach: 0.8, turn: 1.4, gain: 3, facing: 0.12 } as const;
/** A control counts as touched past this much of an axis. */
const TOUCH = 0.05;
/** How far down the rover's ray looks for a deck, metres below its ride height. */
const PROBE = 3;

export interface Aboard {
  /** The ship the rover is on or in; docked, also the ship it left while it is outside both. */
  readonly ship: ShipId | null;
  /** That ship's deck (ShipSpot.deck); -1 on a ramp, a lift, the gangway, and outside on the tether. */
  readonly deck: number;
  readonly glass: boolean;
  readonly well: boolean;
  readonly portal: boolean;
  /** Outside both ships, on the tether. */
  readonly outside: boolean;
  /** Seconds since any control was touched. */
  readonly idle: number;
  /** Metres the rover's middle is above its ride height over what lies under it, as the last step's ray found it; Infinity over nothing, or when nobody asked. */
  readonly clearance: number;
  /** The burn as it presses the rover now, m/s². */
  readonly push: number;
  /** The burn as the engines give it now, m/s²: before the deck eases it off a rover that floats. What presses on everything else aboard. */
  readonly burning: number;
  /** A placement of this module's own is being made ('rover:teleport' is not somebody else's). */
  readonly placing: boolean;
  /** Find the rover: in `first`, else in `second`; in neither, it stays aboard the last ship it was in if `kept`. Call once per fixed step. */
  find(first: Ship | null, second: Ship | null, kept: boolean): void;
  /** One fixed step: the shelter, the idle clock, the burn and the draught. After the trip's own step, before the rover's. */
  fixed(dt: number): void;
  /** Ask for a burn of `a` m/s² straight down (0: none). `afloat`: the rover floats, and the push is eased off at the deck. */
  burn(a: number, afloat: boolean): void;
  /** Take the burn off in this step. */
  burnOff(): void;
  /** The sideways push that goes with the picture's slide, m/s² (already a share of it). */
  surge(x: number, z: number): void;
  /** Set the rover afloat aboard (the float's own numbers for a ship), or give it its weight back. */
  float(on: boolean): void;
  /**
   * Lead the rover by the draught along `points[from … count - 1]` (kept, not copied; scene
   * coordinates of where its middle should be). `shaft`: the index of a waypoint reached on
   * the level first. `facing`: the heading a floating rover is turned to, on the way to the
   * last one and at it.
   */
  lead(points: readonly THREE.Vector3[], count: number, from?: number, shaft?: number, facing?: number): void;
  /** Let the draught go. */
  release(): void;
  readonly leading: boolean;
  /** The draught has brought the rover to its last waypoint (and turned it). */
  readonly led: boolean;
  /** Shake the view by `amount` (not with reduced motion). */
  shake(amount: number): void;
  /** One frame: the room's rest view. True on the frame it gives the rest back (whatever else had asked the rig for one lost it too, and asks again). */
  view(): boolean;
  /** Something placed the rover: the room's rest is given to the rig again. */
  placed(): void;
  /** Stand the rover on `deck` of `target`, at rest (a placement: it ends the float). */
  put(target: Ship, deck: number): void;
  /** Stand the rover at one of `target`'s anchors, facing `heading`. */
  putAt(target: Ship, anchor: ShipAnchor, heading: number): void;
  /** Put the rover back on the nearest deck of the ship it was last in. False if it was in none. */
  back(): boolean;
  /** The deck of `target` nearest to height `y`. */
  nearestDeck(target: Ship, y: number): number;
  dispose(): void;
}

export function makeAboard(ctx: GameContext): Aboard {
  let ship: ShipId | null = null;
  let deck = -1;
  let glass = false;
  let well = false;
  let portal = false;
  let outside = false;
  let view: ShipSpot['view'] = null;
  /** The ship the rover was last found in, and how high it was then. */
  let last: Ship | null = null;
  let lastY = 0;

  let idle = 0;

  /** The burn: asked, as it is now, whether the rover floats under it, and how much of it the deck leaves. */
  let burnWant = 0;
  let burnNow = 0;
  let burnAfloat = false;
  let ease = 1;
  let clearance = Infinity;
  let surgeX = 0;
  let surgeZ = 0;
  /** The burn's push, made once, and its place on the rover while it presses or surges (null: it is off). */
  const burnPush: RoverPush = {
    laden: true,
    whip: WEIGHT.surge.whip,
    sample(_position, _velocity, out) {
      out.x = surgeX;
      out.y = -burnNow * ease;
      out.z = surgeZ;
    },
  };
  let burnOn: { remove(): void } | null = null;
  let ray: RAPIER.Ray | null = null;

  /** The draught: its waypoints, which is next, and the pull of this step. */
  let points: readonly THREE.Vector3[] = [];
  let count = 0;
  let at = 0;
  let shaft = -1;
  let facing = NaN;
  let led = false;
  let pullX = 0;
  let pullY = 0;
  let pullZ = 0;
  let draughtPush: { remove(): void } | null = null;

  /** The rest the rig was last given, whether one is on, and whether it must be given again. */
  let rested: ShipSpot['view'] = null;
  let resting = false;
  let dirty = false;
  let placing = false;

  const point = new THREE.Vector3();
  /** The draught's turn of this step, as a torque impulse. */
  const spin = new THREE.Vector3();

  /** The rover's ray straight down: metres its middle is above its ride height over what lies under it. */
  const probe = (): number => {
    const rover = ctx.rover;
    ray ??= new ctx.rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    ray.origin.x = rover.position.x;
    ray.origin.y = rover.position.y;
    ray.origin.z = rover.position.z;
    const hit = ctx.physics.world.castRay(ray, RIDE + PROBE, true, ctx.rapier.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, rover.body);
    return hit ? hit.timeOfImpact - RIDE : Infinity;
  };

  const place = (target: Ship, x: number, y: number, z: number, heading: number): void => {
    const rover = ctx.rover;
    if (!rover) return;
    // The deck there, as the ship itself says it (a point a little above the floor is in the room).
    point.set(x, y + 0.4, z);
    const floor = target.locate(point)?.floor ?? y;
    placing = true;
    try {
      rover.teleport(x, z, heading, floor);
    } finally {
      placing = false;
    }
    dirty = true;
  };

  const nearestDeck = (target: Ship, y: number): number => {
    if (target.id === 'lander') return 0;
    let best = 0;
    let gap = Infinity;
    for (let i = 0; i < LINER.decks.length; i++) {
      const off = Math.abs(y - (target.position.y + LINER.decks[i] + RIDE));
      if (off < gap) {
        gap = off;
        best = i;
      }
    }
    return best;
  };

  const put = (target: Ship, onDeck: number): void => {
    const spot = target.debug.spotOn(onDeck);
    place(target, spot.x, spot.y, spot.z, spot.heading);
  };

  return {
    get ship() {
      return ship;
    },
    get deck() {
      return deck;
    },
    get glass() {
      return glass;
    },
    get well() {
      return well;
    },
    get portal() {
      return portal;
    },
    get outside() {
      return outside;
    },
    get idle() {
      return idle;
    },
    get clearance() {
      return clearance;
    },
    get push() {
      return burnNow * ease;
    },
    get burning() {
      return burnNow;
    },
    get placing() {
      return placing;
    },

    find(first, second, kept) {
      const rover = ctx.rover;
      let found: Ship | null = null;
      let spot: ShipSpot | null = null;
      if (rover && !rover.stowed) {
        if (first) {
          spot = first.locate(rover.position);
          if (spot) found = first;
        }
        if (!spot && second) {
          spot = second.locate(rover.position);
          if (spot) found = second;
        }
      }
      if (found && spot) {
        ship = found.id;
        deck = spot.deck;
        glass = spot.glass;
        well = spot.well;
        portal = spot.portal;
        view = spot.view;
        outside = false;
        last = found;
        lastY = rover.position.y;
      } else if (kept && last && rover && !rover.stowed) {
        // Outside both hulls, on the tether: still aboard the ship it left, in no room.
        ship = last.id;
        deck = -1;
        glass = well = portal = false;
        view = null;
        outside = true;
      } else {
        ship = null;
        deck = -1;
        glass = well = portal = outside = false;
        view = null;
      }
    },

    fixed(dt) {
      const rover = ctx.rover;
      if (!rover) return;
      const input = ctx.input?.state;
      const touched = input !== undefined && (Math.abs(input.throttle) > TOUCH || Math.abs(input.steer) > TOUCH || input.brake || input.boost || input.hop);
      idle = touched ? 0 : idle + dt;

      if (ship !== null) rover.setSheltered(true);

      // The burn comes to what is asked; afloat, the deck under the rover takes it off again.
      burnNow += (burnWant - burnNow) * (1 - Math.exp(-WEIGHT.response * dt));
      if (burnWant === 0 && burnNow < 0.02) burnNow = 0;
      // On the rover only while it presses or surges: its `whip` would otherwise count for every wind the rover meets afterwards.
      const pressing = burnNow > 0 || surgeX !== 0 || surgeZ !== 0;
      if (pressing && !burnOn) {
        burnOn = rover.addPush(burnPush);
      } else if (!pressing && burnOn) {
        burnOn.remove();
        burnOn = null;
      }
      if (burnAfloat && (burnNow > 0 || burnWant > 0)) {
        clearance = probe();
        ease = clamp01(clearance / WEIGHT.easeFrom);
      } else {
        clearance = Infinity;
        ease = 1;
      }

      // The draught: towards the next waypoint; on the way to the last one and at it, round to the heading asked for; then nothing.
      pullX = pullY = pullZ = 0;
      if (count > 0 && !led) {
        const target = points[at];
        const p = rover.position;
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const level = Math.hypot(dx, dz);
        // A shaft is reached on the level first; on wheels the draught leads along the deck only.
        const dy = !rover.weightless || (at === shaft && level > DRAUGHT.reach) ? 0 : target.y - p.y;
        const far = Math.hypot(level, dy);
        const last = at >= count - 1;
        // How far round the nose still has to come, radians, the way a yaw goes (0: this is not the last waypoint, no
        // heading is asked for, or the rover is on its wheels, where its tyres hold it).
        const off = last && rover.weightless && Number.isFinite(facing) ? Math.atan2(Math.sin(facing - rover.heading), Math.cos(facing - rover.heading)) : 0;
        if (far < DRAUGHT.reach) {
          if (!last) at++;
          else if (Math.abs(off) <= DRAUGHT.facing) led = true;
        } else {
          const k = DRAUGHT.pull / far;
          pullX = dx * k;
          pullY = dy * k;
          pullZ = dz * k;
        }
        if (off !== 0 && !led) {
          // Round to the heading, by a torque about the upright: what balances, at the rate wanted, the float's own
          // hold on the yaw (which brings a rover nobody steers to no turn at all). A nose that points dead away from
          // the heading is turned like any other: no lever is asked to find a grip on it.
          const rate = Math.max(-DRAUGHT.turn, Math.min(DRAUGHT.turn, off * DRAUGHT.gain));
          spin.set(0, rate * TUNING.weightless.yawResponse * TUNING.inertia.y * dt, 0);
          rover.body.applyTorqueImpulse(spin, true);
        }
        draughtPush ??= rover.addPush({
          lever: DRAUGHT.lever,
          sample(_position, _velocity, out) {
            out.x = pullX;
            out.y = pullY;
            out.z = pullZ;
          },
        });
      }
    },

    burn(a, afloat) {
      burnWant = Math.max(0, a);
      burnAfloat = afloat;
    },
    burnOff() {
      burnWant = 0;
      burnNow = 0;
      burnAfloat = false;
      ease = 1;
      clearance = Infinity;
      surgeX = surgeZ = 0;
    },
    surge(x, z) {
      surgeX = x;
      surgeZ = z;
    },

    float(on) {
      const rover = ctx.rover;
      if (!rover) return;
      if (on) {
        if (!rover.weightless) rover.setWeightless(FLOAT);
      } else if (rover.weightless) {
        rover.setWeightless(null);
      }
    },

    lead(way, n, from = 0, shaftAt = -1, heading = NaN) {
      points = way;
      count = Math.min(n, way.length);
      at = Math.min(Math.max(0, from), Math.max(0, count - 1));
      shaft = shaftAt;
      facing = heading;
      led = false;
    },
    release() {
      count = 0;
      led = false;
      pullX = pullY = pullZ = 0;
    },
    get leading() {
      return count > 0 && !led;
    },
    get led() {
      return led;
    },

    shake(amount) {
      if (!ctx.reducedMotion && amount > 0) ctx.cameraRig?.shake(amount);
    },

    view() {
      const rig = ctx.cameraRig;
      if (!rig) return false;
      if (ship === null) {
        dirty = false;
        if (!resting) return false;
        resting = false;
        rested = null;
        rig.setRest(null);
        return true;
      }
      // The helm's view turns round the ship and has rests of its own: the room's waits for it.
      if (rig.subject) {
        dirty = true;
        return false;
      }
      if (view !== rested || dirty || !resting) {
        rested = view;
        resting = true;
        dirty = false;
        rig.setRest(view);
      }
      return false;
    },
    placed() {
      dirty = true;
    },

    put,
    putAt(target, anchor, heading) {
      target.anchor(anchor, point);
      place(target, point.x, point.y, point.z, heading);
    },
    back() {
      if (!last) return false;
      put(last, nearestDeck(last, lastY));
      return true;
    },
    nearestDeck,

    dispose() {
      burnOn?.remove();
      draughtPush?.remove();
      burnOn = draughtPush = null;
      if (resting) ctx.cameraRig?.setRest(null);
      resting = false;
    },
  };
}
