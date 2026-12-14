/**
 * The Mars ship's two lifts, the cargo door's shutter and the outer platform's lip: when they
 * move, how fast, and what a rover on them may do.
 *
 * ONE RULE FOR BOTH LIFTS. A rover that comes to rest on a platform is clamped (held; drawn to
 * its marks if it stands askew). Rise and Sink move a platform; kept held, they move it twice
 * as fast. Thrust always drives: at a stop it frees the clamp and the rover drives off; while
 * a platform moves it does nothing.
 *
 * A PRESS IS NOT A HOLD. Rise or Sink hurries a platform only once it has been down for `HOLD`
 * seconds without a break. The press that asks for a ride is still down as the platform leaves:
 * counted as a hold from its first step, a press a fifth of a second long ran the freight
 * platform up to twice its speed and let it fall back to its own in one step (seen as a lurch,
 * and measured: its collider 0.080 m ahead of its picture on a ride whose step is 0.040 m). So
 * a press rides at the platform's own speed from end to end, and a control that is kept down
 * hurries it from `HOLD` on; let go, the platform sheds the extra speed as it takes speed up,
 * at `ACCEL`. Reckoned, not driven, by this file's own arithmetic stepped alone: a deck by a
 * press in 2.05 s, with Rise held from the stop in 1.23 s (1.13 s before the hold was asked
 * for); the outer lift down with Sink held from the sill in 4.38 s (4.32 s before). Those are
 * the collider's arrival. The picture, which is what scripts/ships.mjs times, comes to rest
 * one step later: 2.07, 1.25 and 4.40 s.
 *
 *   OUTER LIFT    a platform 4.0 by 3.8 m on two rails, from the ground to the cargo door's
 *                 sill 40.2 m up. Parked, it is where the rover is (down while the rover is on
 *                 the ground, at the sill while it is inside) and never comes down on a rover
 *                 under it: it waits. A rover that drives onto it and stops is taken to its
 *                 other end by itself at 5 m/s (10 with Rise or Sink held). Whenever it is off
 *                 the ground its lip stands up as a gate; on the ground the lip is its ramp.
 *                 At the sill it waits, gate up and shutter shut, until the rooms are built.
 *   FREIGHT LIFT  a platform that fills the 4 m well on the ship's axis at one deck at a time.
 *                 Parked, it follows the rover's deck; Rise or Sink sends it one deck (2.4 m/s;
 *                 4.8 held): the next deck that way, also from between two, where it stops
 *                 under a rover that came down the open well while it was on its way. After a
 *                 trip it takes a rover that stops on it down to the cargo deck by itself,
 *                 once. Afloat it parks at the cargo deck and the well is an open shaft. It
 *                 never moves into a rover that is in the well.
 *
 * A PLATFORM'S COLLIDER LEADS ITS PICTURE BY ONE STEP. This physics does not refresh what a
 * ray sees between steps: a collider moved in step N is found where it was until that step is
 * done. So in fixed step N the collider goes to y(N) while the mesh and the rover's `shift` go
 * to y(N-1): the wheels' rays find the floor exactly where the rover believes it is. Never
 * more than 0.2 m a step. (`debug.lifts.lead` is that gap: one step's travel while it moves.)
 *
 * IN A TRIP (`setParked(false)`) nothing here moves by itself. An outer platform nobody is
 * clamped on is level at the sill from the call in which the trip takes the ship (a ship that
 * comes in to dock shows with its gangway there, not riding up its rails); only one whose
 * clamp was just let go still rides up to it. The shutter and the platform's fold (the outer
 * hatch) are what `Ship.set` leaves them, the freight platform goes where `callLift` sends it,
 * nothing is clamped and the lip is folded back (docked, the platform is the open gangway).
 *
 * RULES. The rover is never placed: it is held and carried (`RoverApi.shift`), and whoever
 * else places it ('rover:teleport', 'rover:respawn') has it at once: the clamp lets go in that
 * call. A door or a platform never begins to shut or to fold through a rover. A readout with a
 * `say` for as long as a rover is clamped; its note names the two controls by the device in
 * hand. 'hatch' as a clamp takes or a door moves, the 'crane' loop while a platform runs.
 * Nothing is allocated per step or per frame; nothing here throws. Reckoned, not driven: every
 * speed, time and margin here.
 *
 * DEBUG: `…flight.debug.ships.liner.lifts`: `{ outer, freight, lead, clamped, gate }`.
 */
import * as THREE from 'three';
import { LINER } from '../../config';
import { TUNING } from '../../vehicle/tuning';
import type { AudioSystem, GameContext, GameEvents, InputDevice, RoverSystem } from '../../types';
import { LIP } from './hull';
import type { LipSolid } from './solids';
import { BULKHEAD, DECKS, DOOR, HALF_PI, LIFT, R, WELL } from './shared';

/** What the lifts move, and what they ask of the ship. */
export interface LiftsLink {
  /** The ship's origin in the scene. */
  readonly origin: Readonly<THREE.Vector3>;
  /** The outer platform: its picture's height, its collider's, how far it is unfolded, its lip's angle and what the lip is to a rover. */
  outer(shown: number, at: number, fold: number, lip: number, solid: LipSolid): void;
  /** The freight platform: its picture's height and its collider's. */
  freight(shown: number, at: number): void;
  /** The shutter, 0 shut … 1 open. */
  shutter(t: number): void;
  /** The rooms are built. */
  insideReady(): boolean;
  /** A rover is on the outer lift: the rooms are wanted (the ride is the time to build them in). */
  wantInside(): void;
}

export interface Lifts {
  setParked(parked: boolean): void;
  readonly parked: boolean;
  /** In a trip: the shutter and the outer platform's fold. Shutting, either stays where it is while a rover is in its way. */
  set(part: 'cargo' | 'gangway', t: number): void;
  get(part: 'cargo' | 'gangway'): number;
  /** In a trip: the freight platform to that deck. */
  callLift(deck: number): void;
  /** Nothing presses on the decks (a trip's open space): the freight platform parks at the cargo deck. */
  setAfloat(afloat: boolean): void;
  /** Both platforms where a rover on the ground finds them, at once: for a ship that has just been stood on a pad, with nobody on it. */
  rest(): void;
  /** `present`: the ship is solid where it stands. A ship that is not (away, or still coming in to dock) has no rover on it, whatever stands where its platforms would be. */
  fixedUpdate(dt: number, present: boolean): void;
  update(dt: number): void;
  /** The pictures' heights above the ship's base. */
  readonly outer: number;
  readonly freight: number;
  /** How far the collider that moves is ahead of its picture, metres. */
  readonly lead: number;
  readonly clamped: 'outer' | 'freight' | null;
  /** The lip stands as a gate. */
  readonly gate: boolean;
  /** The outer platform is level at the sill. */
  readonly atSill: boolean;
  dispose(): void;
}

interface Platform {
  /** The collider's height (the deck's top above the ship's base), the picture's, and where it is going. */
  at: number;
  shown: number;
  goal: number;
  speed: number;
}

/** How quickly a platform takes up and sheds its speed, m/s², and the most it moves in a step. */
const ACCEL = 30;
const MAX_STEP = 0.2;
/**
 * Rise or Sink counts as kept held, and hurries a platform, once it has been down this long,
 * seconds: longer than a press (a tap is a tenth to a quarter of a second; scripts/ships.mjs
 * presses for a fifth), short enough that a hold from a stop costs a tenth of a second of the
 * ride. Reckoned, not driven.
 */
const HOLD = 0.3;
/** A rover is at rest below this speed with the throttle below `STILL_THROTTLE`, for `REST` seconds. */
const STILL_SPEED = 0.35;
const STILL_THROTTLE = 0.1;
const REST = 0.3;
/** Thrust above this frees a clamp. */
const FREE_THROTTLE = 0.2;
/** How fast a clamp draws a rover that stands askew to its marks, m/s. */
const DRAW = 0.8;
/** Seconds the lip takes between two of its poses, the shutter to open and the platform to unfold. */
const LIP_SECONDS = 0.35;
const SHUTTER_SECONDS = 0.9;
const FOLD_SECONDS = 1.2;
const RIDE: number = TUNING.rideHeight;
/** How far a rover's middle must be inside a platform's edge to stand on it with all its wheels. */
const WHEELS = 0.9;

type Device = Record<InputDevice, string>;
const RISE: Device = { keyboard: 'Space', gamepad: 'A', touch: 'Hop' };
const SINK: Device = { keyboard: 'Shift', gamepad: 'RB', touch: 'Boost' };
const forDevice = (make: (rise: string, sink: string) => string): Device => ({
  keyboard: make(RISE.keyboard, SINK.keyboard),
  gamepad: make(RISE.gamepad, SINK.gamepad),
  touch: make(RISE.touch, SINK.touch),
});
/** The readout's notes, made once. */
const NOTE = {
  ground: forDevice((rise) => `${rise} goes up · thrust drives off`),
  sill: forDevice((_, sink) => `${sink} goes down · thrust drives in`),
  moving: forDevice((rise, sink) => `Hold ${rise} or ${sink} to go twice as fast`),
  freight: forDevice((rise, sink) => `${rise} up a deck · ${sink} down a deck · thrust drives off`),
  wait: 'Making the ship ready',
} as const;
const DECK_SAY: readonly string[] = LINER.names.map((name) => `Freight lift. ${name}.`);

export function makeLifts(ctx: GameContext, link: LiftsLink): Lifts {
  const outer: Platform = { at: LIFT.ground, shown: LIFT.ground, goal: LIFT.ground, speed: 0 };
  const freight: Platform = { at: DECKS[0], shown: DECKS[0], goal: DECKS[0], speed: 0 };
  let parked = true;
  /** The outer platform's fold (1 level) and the shutter (1 open), and what a trip set them to. */
  let fold = 1;
  let foldSet = 1;
  let shutter = 0;
  let shutterSet = 0;
  let lip: number = LIP.ramp;
  let afloat = false;

  let clamp: 'outer' | 'freight' | null = null;
  /** The clamp has drawn the rover onto its marks. */
  let seated = false;
  /** The outer platform is to go to its other end as soon as the rover is seated and the gate is up. */
  let send = false;
  /** Rise (+1) or Sink (-1) was pressed at a stop and has not been answered yet (the rover was still being seated). */
  let asked = 0;
  /** Seconds the rover has stood still on a platform. */
  let still = 0;
  /** The rover has been off the platform since it was last clamped there: a clamp now is a new arrival. */
  let arrived = true;
  /** After a trip: the freight platform takes a rover that stops on it down to the cargo deck, once. */
  let deliver = false;
  let hopWas = false;
  let boostWas = false;
  /** Seconds Rise or Sink has been down without a break (see `HOLD`). */
  let kept = 0;
  /** What the sounds last heard. */
  let ran = false;
  let shutterWas = 0;

  const at = new THREE.Vector3();
  /** Where the 'crane' loop sounds from and how fast it runs: one object, fed every frame a platform moves. */
  const running = { tone: 0, at };
  const readout: GameEvents['ui:readout'] & { cells: { label: string; value: string }[] } = {
    id: 'liner:lift',
    title: 'Outer lift',
    cells: [{ label: 'To', value: 'Cargo door' }],
    note: '',
    say: '',
  };

  /** The rover, where it is from the ship's base, and the half-extents of its hull along x and z. */
  const rover = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  let px = 0;
  let py = 0;
  let pz = 0;
  let ex = 0;
  let ez = 0;
  /** The top of its hull above its wheels' bottoms. */
  let roof = 0;
  const locate = (r: RoverSystem): void => {
    px = r.position.x - link.origin.x;
    py = r.position.y - link.origin.y;
    pz = r.position.z - link.origin.z;
    // Heading 0 faces -Z: the hull's length lies along z.
    const c = Math.abs(Math.cos(r.heading));
    const s = Math.abs(Math.sin(r.heading));
    ex = s * r.footprint.halfLength + c * r.footprint.halfWidth;
    ez = c * r.footprint.halfLength + s * r.footprint.halfWidth;
    roof = r.footprint.top;
  };

  /** The rover stands on that platform with all its wheels (its picture's height: that is where the rover rides). */
  const onOuter = (): boolean =>
    fold >= 0.999 && Math.abs(px) <= LIFT.halfWidth - WHEELS && pz >= LIFT.from + WHEELS && pz <= LIFT.to - WHEELS && Math.abs(py - RIDE - outer.shown) < 0.5;
  const onFreight = (): boolean =>
    Math.abs(px) <= WELL.platform - WHEELS && Math.abs(pz) <= WELL.platform - WHEELS && Math.abs(py - RIDE - freight.shown) < 0.5;
  /** The rover is on the outer platform or over any part of it, lip included, at its level or above: the platform stays where it is. */
  const overOuter = (): boolean =>
    Math.abs(px) < LIFT.halfWidth + ex && pz > LIFT.from - ez - 0.2 && pz < LINER.lift.lip + ez + 0.3 && py - RIDE > outer.shown - 0.6 && py - RIDE < outer.shown + 4;
  /** The rover is in the hull at the height of the decks, or in the door's passage. */
  const inside = (): boolean =>
    py > DECKS[0] - 0.4 && py < BULKHEAD && (px * px + pz * pz < R * R || (Math.abs(px) < DOOR.halfWidth + 0.3 && pz > 0 && pz < LIFT.from));
  const deckOf = (): number => (py < DECKS[1] - 0.3 ? 0 : py < DECKS[2] - 0.3 ? 1 : 2);
  /** The rover is in the doorway: the shutter does not come down through it. */
  const inDoorway = (): boolean =>
    Math.abs(px) < DOOR.halfWidth + 0.4 && pz > DOOR.z - ez - 0.3 && pz < DOOR.z + ez + 0.3 && py > DOOR.sill - 0.3 && py < DOOR.top + 0.6;
  /** The rover is where the outer platform folds up: on it, or across its hinge. */
  const inFold = (): boolean =>
    Math.abs(px) < LIFT.halfWidth + ex && pz > LIFT.from - ez - 0.2 && pz < LIFT.to + ez + 0.4 && py > LIFT.sill - 0.6 && py < LIFT.sill + LIFT.depth + 1;

  const audio = (): AudioSystem | undefined => ctx.audio as AudioSystem | undefined;
  const sound = (y: number, z: number): void => {
    audio()?.play('hatch', { volume: 0.5, at: at.set(link.origin.x, link.origin.y + y, link.origin.z + z) });
  };

  /** Let the clamp go. Only a hold this file took is released. */
  const drop = (): void => {
    if (clamp === null) return;
    clamp = null;
    seated = false;
    send = false;
    asked = 0;
    still = 0;
    const r = rover();
    if (r && r.held) r.setHeld(false);
  };

  /** Draw a clamped rover onto the platform's marks: until its hull is inside the edges. True once it is. */
  const seat = (r: RoverSystem, dt: number): boolean => {
    let dx = 0;
    let dz = 0;
    if (clamp === 'outer') {
      const half = LIFT.halfWidth - LIFT.kerb.width - 0.03 - ex;
      dx = Math.min(half, Math.max(-half, px)) - px;
      dz = Math.min(LIFT.to - 0.03 - ez, Math.max(LIFT.from + 0.03 + ez, pz)) - pz;
    } else {
      const halfX = WELL.platform - 0.03 - ex;
      const halfZ = WELL.platform - 0.03 - ez;
      dx = Math.min(halfX, Math.max(-halfX, px)) - px;
      dz = Math.min(halfZ, Math.max(-halfZ, pz)) - pz;
    }
    const far = Math.hypot(dx, dz);
    if (far < 0.004) return true;
    const k = Math.min(1, (DRAW * dt) / far);
    r.shift(dx * k, 0, dz * k);
    return false;
  };

  /**
   * One step of a platform: its picture catches up with where its collider went last step
   * (returned: what whoever rides it is carried by), then the collider goes on towards its
   * goal, no further than `stop` (a rover in its way) and no faster than `top`: a platform
   * that runs faster than that (a hurry that has just been let go) comes down to it at `ACCEL`.
   */
  const advance = (p: Platform, dt: number, top: number, stop: number): number => {
    const carried = p.at - p.shown;
    p.shown = p.at;
    const way = Math.sign(p.goal - p.at);
    const left = Math.abs(p.goal - p.at);
    const room = Math.min(left, Math.max(0, way > 0 ? stop - p.at : p.at - stop));
    if (way === 0 || room < 1e-4) {
      if (left < 1e-4) p.at = p.goal;
      p.speed = 0;
      return carried;
    }
    // It slows as it comes to its goal, or to whatever is in its way; and sheds what it has over `top` no faster than it took it up.
    p.speed = Math.min(Math.max(top, p.speed - ACCEL * dt), p.speed + ACCEL * dt, Math.sqrt(2 * ACCEL * room) + 0.05);
    const step = Math.min(room, p.speed * dt, MAX_STEP);
    p.at = left - step < 1e-4 ? p.goal : p.at + way * step;
    return carried;
  };

  /** How far the freight platform may go this step without moving into a rover that is in the well. */
  const freightStop = (): number => {
    const up = freight.goal > freight.at;
    if (clamp === 'freight' || Math.abs(px) >= WELL.half + ex || Math.abs(pz) >= WELL.half + ez) return up ? Infinity : -Infinity;
    const bottom = py - RIDE - 0.15;
    const head = py - RIDE + roof + 0.15;
    // A rover that stands on it is not lifted (it is not clamped), and one above it is met from below.
    if (up) return bottom < freight.at + 0.3 ? freight.at : bottom;
    return head <= freight.at - WELL.thickness ? head + WELL.thickness : -Infinity;
  };

  const fixedUpdate = (dt: number, present: boolean): void => {
    const r = rover();
    const input = ctx.input?.state;
    const there = present && r !== undefined && !r.stowed;
    if (there) locate(r);
    const hop = input?.hop === true;
    const boost = input?.boost === true;
    const rise = hop && !hopWas;
    const sink = boost && !boostWas;
    hopWas = hop;
    boostWas = boost;
    // Kept held: a press, however it falls across the steps, is not (see A PRESS IS NOT A HOLD).
    kept = hop || boost ? kept + dt : 0;
    const hurried = kept > HOLD;
    const throttle = input ? Math.abs(input.throttle) : 0;
    const ready = link.insideReady();

    // A clamp whose rover is gone (placed elsewhere, put away, set afloat) lets go and the platform stops.
    if (clamp !== null && (!there || r.weightless || !parked || !(clamp === 'outer' ? onOuter() : onFreight()))) {
      (clamp === 'outer' ? outer : freight).goal = (clamp === 'outer' ? outer : freight).at;
      drop();
    }

    const outerStill = outer.at === outer.goal && outer.shown === outer.at;
    const freightStill = freight.at === freight.goal && freight.shown === freight.at;
    const standsOuter = there && onOuter();
    const standsFreight = there && onFreight();
    if (!standsOuter && !standsFreight) arrived = true;

    /* -------------------------------------------------------- the clamp */
    if (parked && there && clamp === null) {
      const calm = (standsOuter || standsFreight) && !r.weightless && !r.held && throttle < STILL_THROTTLE && r.velocity.lengthSq() < STILL_SPEED * STILL_SPEED && !ctx.state.transit && !ctx.state.cinematic;
      still = calm ? still + dt : 0;
      if (still >= REST && ((standsOuter && outerStill) || (standsFreight && freightStill))) {
        clamp = standsOuter ? 'outer' : 'freight';
        seated = false;
        still = 0;
        r.setHeld(true);
        sound(clamp === 'outer' ? outer.shown : freight.shown, clamp === 'outer' ? (LIFT.from + LIFT.to) / 2 : 0);
        if (clamp === 'outer') {
          // The ride up is the time the rooms are built in.
          link.wantInside();
          // A rover that has just driven on is taken to the other end; one that only stopped again where it was let go is not.
          send = arrived;
        } else if (deliver && freight.at > DECKS[0] + 0.01) {
          freight.goal = DECKS[0];
          deliver = false;
        }
        arrived = false;
      }
    }
    if (clamp !== null && r) {
      if (!seated) seated = seat(r, dt);
      const p = clamp === 'outer' ? outer : freight;
      const resting = clamp === 'outer' ? outerStill : freightStill;
      // A press at a stop asks for a ride (kept until the rover is seated); on the way a control only hurries, and only once it is kept held.
      if (resting && (rise || sink)) asked = rise ? 1 : -1;
      if (resting && seated) {
        const up = outer.at >= LIFT.sill - 0.001;
        // Thrust is tested first: a press of Rise or Sink in the same step loses to it.
        if (clamp === 'outer') {
          // At the sill it waits for the rooms; on the ground for the lip to be down.
          const open = up ? ready && shutter >= 0.999 : lip >= LIP.ramp - 0.001;
          if (!send && throttle > FREE_THROTTLE && open) {
            drop();
          } else if (send || asked === (up ? -1 : 1)) {
            p.goal = up ? LIFT.ground : LIFT.sill;
          }
          send = false;
        } else if (throttle > FREE_THROTTLE) {
          drop();
        } else if (asked !== 0) {
          const d = nextDeck(asked);
          if (d >= 0) p.goal = DECKS[d];
        }
        asked = 0;
      }
    }

    /* ---------------------------------------- where the platforms want to be */
    if (parked) {
      if (clamp !== 'outer') outer.goal = there && overOuter() ? outer.at : there && inside() ? LIFT.sill : LIFT.ground;
      if (clamp !== 'freight') freight.goal = standsFreight ? freight.at : there && inside() ? DECKS[deckOf()] : DECKS[0];
      if (!there || (!inside() && !standsOuter)) deliver = false;
      foldSet = 1;
      shutterSet = ready && outer.at >= LIFT.sill - 0.001 && outer.shown >= LIFT.sill - 0.001 && fold >= 0.999 ? 1 : 0;
    } else {
      outer.goal = LIFT.sill;
    }

    /* ------------------------------------------------- the lip, the fold, the shutter */
    const leaving = outer.goal > LIFT.ground + 0.02 || outer.at > LIFT.ground + 0.02;
    const lipWant = !parked || fold < 0.999 ? LIP.stowed : leaving ? LIP.gate : LIP.ramp;
    const turn = (HALF_PI / LIP_SECONDS) * dt;
    lip = lip < lipWant ? Math.min(lipWant, lip + turn) : Math.max(lipWant, lip - turn);
    if (parked) {
      // Parked it unfolds by itself (nobody is 40 m up in its way); it folds only for a trip.
      fold = Math.min(1, fold + dt / FOLD_SECONDS);
      const way = shutterSet > shutter ? 1 : -1;
      // The shutter never begins to come down through a rover.
      if (shutter !== shutterSet && !(way < 0 && there && inDoorway())) {
        shutter = way > 0 ? Math.min(1, shutter + dt / SHUTTER_SECONDS) : Math.max(0, shutter - dt / SHUTTER_SECONDS);
      }
    } else {
      // It folds only at the sill (a trip that begins while it is still on its way up waits for it), and never through a rover.
      if (outer.at >= LIFT.sill - 0.001 && !(foldSet < fold && there && inFold())) fold = foldSet;
      if (!(shutterSet < shutter && there && inDoorway())) shutter = shutterSet;
    }
    if ((shutter > 0 && shutterWas === 0) || (shutter < 1 && shutterWas === 1)) {
      if (parked) sound(DOOR.sill + 1.4, DOOR.z);
    }
    shutterWas = shutter;

    /* ------------------------------------------------------------ the platforms */
    // The outer platform does not leave the ground before its gate is up and its rover seated, does
    // not come down on a rover under it, and does not run while it is folded.
    const under = there && !standsOuter && Math.abs(px) < LIFT.halfWidth + ex + 0.3 && pz > LIFT.from - ez - 0.3 && pz < LINER.lift.lip + ez + 0.3 && py - RIDE < outer.at;
    const held = (fold < 0.999 && outer.at >= LIFT.sill - 0.001) || (clamp === 'outer' && !seated) || (outer.goal > outer.at && outer.at <= LIFT.ground + 0.001 && lip > LIP.gate + 0.01) || (outer.goal < outer.at && under);
    const fast = clamp === 'outer' && hurried ? LIFT.hurry : 1;
    const outerBy = advance(outer, dt, LIFT.speed * fast, held ? outer.at : outer.goal > outer.at ? Infinity : -Infinity);
    const quick = clamp === 'freight' && hurried ? WELL.hurry : 1;
    const freightBy = advance(freight, dt, WELL.speed * quick, clamp === 'freight' && !seated ? freight.at : there ? freightStop() : freight.goal > freight.at ? Infinity : -Infinity);
    if (r && clamp === 'outer' && outerBy !== 0) r.shift(0, outerBy, 0);
    if (r && clamp === 'freight' && freightBy !== 0) r.shift(0, freightBy, 0);

    const solid: LipSolid = !parked || fold < 0.999 ? 'none' : lip >= LIP.ramp - 0.001 ? 'ramp' : 'gate';
    link.outer(outer.shown, outer.at, fold, lip, solid);
    link.freight(freight.shown, freight.at);
    link.shutter(shutter);

    const runs = outer.at !== outer.shown || freight.at !== freight.shown;
    if (runs !== ran) {
      ran = runs;
      sound(outer.at !== outer.shown ? outer.shown : freight.shown, outer.at !== outer.shown ? (LIFT.from + LIFT.to) / 2 : 0);
    }
  };

  /** The deck the freight platform is at, or was last at. */
  function deckOfFreight(): number {
    let best = 0;
    for (let d = 1; d < DECKS.length; d++) if (Math.abs(DECKS[d] - freight.at) < Math.abs(DECKS[best] - freight.at)) best = d;
    return best;
  }

  /**
   * The deck a press of Rise (+1) or Sink (-1) sends the freight platform to: the next one that
   * way from where it stands; -1 where there is none. From a deck that is one deck. From between
   * two (it was stopped there under a rover that came down the open well) it is the rest of the
   * way to the next: by the nearest deck's number a press there went a deck and a part, past a
   * deck, or less than a part.
   */
  function nextDeck(way: number): number {
    if (way > 0) {
      for (let d = 0; d < DECKS.length; d++) if (DECKS[d] > freight.at + 0.01) return d;
    } else {
      for (let d = DECKS.length - 1; d >= 0; d--) if (DECKS[d] < freight.at - 0.01) return d;
    }
    return -1;
  }

  const drops = [ctx.events.on('rover:teleport', drop), ctx.events.on('rover:respawn', drop)];

  return {
    setParked(next) {
      if (next === parked) return;
      parked = next;
      if (!parked) {
        // A platform nobody is clamped on is not where a trip wants it if it is below the sill (parked, it waits on the ground while no rover is inside).
        const up = clamp === null && outer.at < LIFT.sill - 0.001;
        drop();
        // What the trip finds is what stands: it sets them from here.
        foldSet = fold;
        shutterSet = shutter;
        if (up) {
          // Level at the sill at once, its lip folded back, in the picture too: a ship that comes in to dock is drawn from this call on.
          outer.at = outer.shown = outer.goal = LIFT.sill;
          outer.speed = 0;
          lip = LIP.stowed;
          link.outer(outer.shown, outer.at, fold, lip, 'none');
        }
      } else {
        deliver = true;
        afloat = false;
      }
    },
    get parked() {
      return parked;
    },
    set(part, t) {
      const value = Math.min(1, Math.max(0, t));
      if (part === 'cargo') shutterSet = value;
      else foldSet = value;
    },
    get(part) {
      return part === 'cargo' ? shutter : fold;
    },
    callLift(deck) {
      if (parked) return;
      freight.goal = DECKS[Math.min(DECKS.length - 1, Math.max(0, Math.round(deck)))];
    },
    setAfloat(next) {
      if (next === afloat) return;
      afloat = next;
      if (afloat && !parked) freight.goal = DECKS[0];
    },
    rest() {
      drop();
      outer.at = outer.shown = outer.goal = LIFT.ground;
      freight.at = freight.shown = freight.goal = DECKS[0];
      outer.speed = freight.speed = 0;
      fold = foldSet = 1;
      shutter = shutterSet = 0;
      lip = LIP.ramp;
      link.outer(outer.shown, outer.at, fold, lip, 'ramp');
      link.freight(freight.shown, freight.at);
      link.shutter(shutter);
    },
    fixedUpdate,
    update() {
      const sounds = audio();
      if (sounds && ran) {
        const moving = outer.at !== outer.shown ? outer : freight;
        at.set(link.origin.x, link.origin.y + moving.shown, link.origin.z + (moving === outer ? (LIFT.from + LIFT.to) / 2 : 0));
        running.tone = Math.min(1, moving.speed / (LIFT.speed * LIFT.hurry));
        sounds.loop('crane', 0.5, running);
      }
      if (clamp === null) return;
      const device = ctx.input?.lastDevice ?? 'keyboard';
      const cell = readout.cells[0];
      if (clamp === 'outer') {
        const up = outer.goal >= LIFT.sill - 0.001;
        const moving = outer.at !== outer.goal || outer.shown !== outer.at;
        readout.title = 'Outer lift';
        cell.label = moving ? 'To' : 'At';
        cell.value = up ? 'Cargo door' : 'Ground';
        readout.note = moving ? NOTE.moving[device] : up ? (link.insideReady() ? NOTE.sill[device] : NOTE.wait) : NOTE.ground[device];
        readout.say = moving ? (up ? 'Outer lift. Going up to the cargo door.' : 'Outer lift. Going down to the ground.') : up ? 'Outer lift. At the cargo door.' : 'Outer lift. On the ground.';
      } else {
        const d = deckOfFreight();
        readout.title = 'Freight lift';
        cell.label = 'Deck';
        cell.value = LINER.names[d];
        readout.note = freight.at !== freight.goal ? NOTE.moving[device] : NOTE.freight[device];
        readout.say = DECK_SAY[d];
      }
      ctx.events.emit('ui:readout', readout);
    },
    get outer() {
      return outer.shown;
    },
    get freight() {
      return freight.shown;
    },
    get lead() {
      return Math.max(Math.abs(outer.at - outer.shown), Math.abs(freight.at - freight.shown));
    },
    get clamped() {
      return clamp;
    },
    get gate() {
      return parked && fold >= 0.999 && lip < LIP.ramp - 0.001;
    },
    get atSill() {
      return fold >= 0.999 && outer.shown >= LIFT.sill - 0.001;
    },
    dispose() {
      drop();
      for (const off of drops) off();
    },
  };
}
