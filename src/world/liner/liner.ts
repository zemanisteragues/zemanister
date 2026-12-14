/**
 * The Mars ship, as the flight is handed it: a `Ship` (contract/ship.ts) that stands on every
 * pad but the home world's, docks with the Moon lander above it, and has three decks a rover
 * drives into by a lift 40 m up its side.
 *
 *   const liner = makeLiner(ctx);              // nothing is built by the call
 *   await liner.ensure('outside');             // in slices, compiled before it resolves
 *   liner.moveTo(pad.x, 0, pad.z); liner.setSolid(true); liner.setShown(true, false);
 *   liner.fixedUpdate(dt); liner.update(dt, elapsed);
 *
 * WHAT IS BUILT WHEN. The outside (hull.ts, and what is solid of it) on the first
 * `ensure('outside')`. The inside (rooms.ts, boards.ts, some 157 solids, an atlas) is not
 * built for a visitor who never boards: on `ensure('inside')`, which the ship calls itself the
 * moment a rover is clamped on its outer lift (the ride up is the time it is built in; the
 * platform waits at the sill, shutter shut, until it is there). `finish(part)` does what is
 * left in one call, behind a curtain or for a script. Whichever way, a part first shows and
 * first takes weight when all of it is there, compiled.
 *
 * WHO DOES WHAT. hull.ts and rooms.ts are the picture, boards.ts what is printed, solids.ts
 * what is solid (ONE fixed body), lifts.ts what moves by itself. This file holds them together
 * and decides nothing about a trip: the flight poses it (`set`, `setPose`, `setThrust`,
 * `setLean`), moves it (`moveTo`: model, body and what lies loose, by the same vector), and
 * asks where a point aboard is (`locate`).
 *
 * AT THE GLASS. The crew deck's panes stand from 0.9 to 3.3 m over its floor, and the room's
 * rest (LINER.view: 7 m back, the rig's own 17 degrees up) has the lens 3.4 m over the floor:
 * from there every pane lies between 17 degrees and 1 degree UNDER eye level, where a sky
 * over a world is one flat colour (its haze) and a small world's ground, which ends 120 to 175
 * m from Mars's pad, is lower still. So a rover that has come up to that glass and looks out
 * of it is handed a rest of its own (`GLASS.view`: the lens nearer and lower, 2.25 m over the
 * floor): the panes then run from some 13 degrees under eye level to 10 over it, with the
 * haze low in them and the sky deepening above; in open space a world that passes has its
 * middle in them when it is at its largest (8 degrees up: world/flight/stage.ts). Only the
 * chase view, only on the crew deck's steel side, only with the nose turned outward:
 * `looksOut`. What this rest cannot show is the ground, parked or coming down: its sills lie
 * 12.6 degrees under the lens, and Mars's ground begins 16 to 20 degrees under it from the
 * pad, 32 to 42 from 60 m up. That is the rest's limit, not the room's. A nearer, steeper
 * rest (3 m back and 0.6 rad up, say: the rig takes 2.5 m and 72 degrees) has the lens 3.05 m
 * over the floor and the sills 21 to 28 degrees under it, and gives up the sky over the
 * horizon for that (the frame's top edge is then within a degree of level); the rover's own
 * eye (the cockpit view) on the viewing pad has the sill 55 degrees under it. Reckoned, not
 * driven.
 *
 * RULES. The hull never moves by itself and is never tilted. `locate` allocates nothing and
 * answers only for a ship that is solid: a rover on the grounded platform is aboard once it is
 * clamped, on the raised one always, in the rooms once they are built. The well's lamps run
 * upward while a trip is set and nothing presses on the decks (from the end of a burn to the
 * next: `ShipTrip` has no word for "the cruise", and that is what the cruise is). The
 * gangway's hoops of light show only where the ships dock: in a trip, level at the sill, high
 * over a pad. The plaque's card is offered only to a rover in the cargo bay. Nothing in
 * `update` or `fixedUpdate` throws or allocates; `dispose` undoes everything.
 *
 * DEBUG: `window.__zemanister.systems.flight.debug.ships.liner` is `ShipDebug` (built, solid,
 * parked, parts, lifts, loose, counts, `spotOn(deck)`) and besides it: `shown` (what is drawn),
 * `steel` and `setSteel('paint' | 'sheen')` (the two ways of drawing the steel, for a picture
 * of each), `merged` and `setMerged(on)` (the flaps and the legs as one mesh while it stands:
 * on below full detail, off at full detail as planned), `pose`, `weight`, `boards` (what each
 * board says, as words), and `glass { out, sheen }` (the rover is at the crew deck's glass and
 * looking out, so the rest handed is `GLASS.view`; how much of the panes' sheen is drawn,
 * 0 … 1: rooms.ts).
 */
import * as THREE from 'three';
import { LINER, WORLDS, arrivalFigure, worldAt } from '../../config';
import { SPACE } from '../../contract/space';
import { prewarmRoot } from '../../render/prewarm';
import type { AudioSystem, GameContext, Interactable, RoverSystem, Ship, ShipAnchor, ShipDebug, ShipPart, ShipSpot, ShipTrip, SkySystem, Vec3Like } from '../../types';
import { PLAQUE_CARD, makeBoards, type Boards } from './boards';
import { makeHull, type Hull } from './hull';
import { makeLifts } from './lifts';
import { makeRooms, type Rooms } from './rooms';
import { ANCHORS, BULKHEAD, DECKS, DOOR, LIFT, POSES, STEP, WALL, WELL, clamp01, configureLiner, hullRadius, type FlapPose } from './shared';
import { makeSolids, type Solids } from './solids';
import type { SteelWay } from './steel';

/** One part's build: its slices, how far it has got, and the promise of whoever asked first. */
interface Stage {
  steps: (() => void)[];
  next: number;
  begun: boolean;
  done: boolean;
  running: Promise<void> | null;
}

/** How fast a flap swings to its pose, rad/s: the 70° of a tuck in about a second and a half. */
const FLAP_RATE = 0.85;
const PLAQUE_ID = 'liner:plaque';
/** A rover further than this from the ship's axis is not on it or under it: the lift's lip ends 11.15 m out. */
const CLEAR_OF = 12;
const HEADING = { north: 0, south: Math.PI, east: -Math.PI / 2 } as const;
/**
 * At the crew deck's glass (see AT THE GLASS in the header). A rover whose middle is `reach`
 * metres or more from the axis (nosed up to the lining it is 4.35; the viewing pad's middle is
 * 4.3), on the steel side (within `arc` radians of due south round the axis: the eleven panes),
 * with its nose within 45 degrees of straight outward (`facing`, a cosine) is looking out; it
 * goes on looking out until it is nearer the axis than `leave` or turned more than 66 degrees
 * away (`turned`), so the view does not flip at a line. `view`: the rest it is handed, as
 * CameraApi.setRest takes it (metres, degrees, radians).
 */
const GLASS = { reach: 3.5, leave: 3.1, arc: 5.5 * STEP, facing: 0.7, turned: 0.4, view: { distance: 4.5, fov: 54, pitch: 0.2 } } as const;

export function makeLiner(ctx: GameContext): Ship {
  configureLiner(ctx);
  const object = new THREE.Group();
  object.name = 'liner';
  // A landmark, whatever the far-cull would make of a part this size: all of it or none of it.
  object.userData.selfCulled = true;
  object.visible = false;
  ctx.scene.add(object);
  const position = object.position;

  let hull: Hull | null = null;
  let solids: Solids | null = null;
  let rooms: Rooms | null = null;
  let boards: Boards | null = null;
  let inside: THREE.Group | null = null;
  const outsideStage: Stage = { steps: [], next: 0, begun: false, done: false, running: null };
  const insideStage: Stage = { steps: [], next: 0, begun: false, done: false, running: null };

  /** What the flight has asked for; what shows and is solid also waits for the part to be there. */
  let wantOutside = false;
  let wantInside = false;
  let solid = false;
  let roomsShown = false;
  let legs = 1;
  let lights = true;
  let thrust = 0;
  let vacuum = 0;
  let ground = 0;
  /** What presses on the decks, m/s²: the world's own gravity while parked, what the trip says otherwise. */
  let weight = 0;
  let pose: FlapPose = 'stand';
  const flaps = { forward: POSES.stand.forward, aft: POSES.stand.aft };
  let trip: ShipTrip | null = null;
  let plaqueOffered = false;
  /** The rover is at the crew deck's glass and looking out of it (`looksOut`, asked once a fixed step). */
  let lookingOut = false;

  const lifts = makeLifts(ctx, {
    origin: position,
    outer(shown, at, fold, lip, lipSolid) {
      hull?.setPlatform(shown, fold, lip);
      solids?.setPlatform(at, fold, lipSolid);
    },
    freight(shown, at) {
      rooms?.setFreight(shown);
      solids?.setFreight(at);
    },
    shutter(t) {
      hull?.setShutter(t);
      solids?.setShutter(t >= 0.999);
    },
    insideReady: () => insideStage.done,
    wantInside: () => void ensure('inside'),
  });

  const plaque: Interactable = {
    id: PLAQUE_ID,
    position: new THREE.Vector3(),
    radius: 1.6,
    prompt: 'Sound a note',
    card: PLAQUE_CARD,
    aboard: true,
    // Nothing to open: one note of the figure a landing on Mars plays, low.
    onActivate: () => (ctx.audio as AudioSystem | undefined)?.tone(arrivalFigure(WORLDS.mars.sound).notes[0], { voice: 'pad', volume: 0.3, duration: 2.6 }),
  };
  const placePlaque = (): void => {
    plaque.position.set(position.x + ANCHORS.plaque[0], position.y + ANCHORS.plaque[1], position.z + ANCHORS.plaque[2]);
  };

  /** What is drawn, and what follows from it: the plugs in the windows, the loose things, the plaque's card. */
  const applyShown = (): void => {
    object.visible = wantOutside && outsideStage.done;
    const next = object.visible && wantInside && insideStage.done;
    if (inside) inside.visible = next;
    const loose = rooms?.loose;
    if (loose) {
      loose.setEnabled(next && solid);
      // Hidden, what lies loose goes back to its marks.
      if (roomsShown && !next) loose.home();
    }
    roomsShown = next;
    if (!next && plaqueOffered) {
      plaqueOffered = false;
      ctx.interactions.remove(PLAQUE_ID);
    }
  };

  /** A part is all there: it takes effect. */
  const conclude = (part: 'outside' | 'inside'): void => {
    const stage = part === 'outside' ? outsideStage : insideStage;
    if (stage.done) return;
    stage.done = true;
    solids?.built(part);
    if (part === 'outside' && hull) {
      hull.setLegs(legs);
      hull.setFlaps(flaps.forward, flaps.aft);
      hull.setLights(lights);
      hull.setThrust(thrust, vacuum);
      hull.steel.setWorld(worldAt(position.x, position.z).id);
      solids?.setLegs(legs >= 0.5);
    }
    if (part === 'inside') boards?.setTrip(trip);
    applyShown();
  };

  /** Make the builders of a part and line up its slices: once. */
  const begin = (part: 'outside' | 'inside'): void => {
    const stage = part === 'outside' ? outsideStage : insideStage;
    if (stage.begun) return;
    stage.begun = true;
    if (part === 'outside') {
      hull = makeHull();
      solids = makeSolids(ctx, position.x, position.y, position.z);
      solids.setSolid(solid);
      object.add(hull.group);
      stage.steps = [...hull.steps, ...solids.outside];
      return;
    }
    rooms = makeRooms(ctx);
    boards = makeBoards();
    inside = new THREE.Group();
    inside.name = 'liner-inside';
    inside.visible = false;
    inside.add(rooms.group, boards.group);
    object.add(inside);
    stage.steps = [...rooms.steps, ...boards.steps, ...(solids ? solids.inside : [])];
  };

  /** One slice. A slice that throws is logged and left out: the ship is built without it. */
  const step = (stage: Stage): void => {
    const work = stage.steps[stage.next];
    stage.next++;
    try {
      work();
    } catch (err) {
      console.error('[zemanister] the Mars ship: a part could not be built', err);
    }
  };

  const run = async (part: 'outside' | 'inside'): Promise<void> => {
    try {
      if (part === 'inside') await ensure('outside');
      const stage = part === 'outside' ? outsideStage : insideStage;
      begin(part);
      while (stage.next < stage.steps.length) {
        await ctx.stream.breath('liner');
        // `finish` may have done the rest meanwhile.
        if (stage.next < stage.steps.length) step(stage);
      }
      if (stage.done) return;
      const root = part === 'outside' ? hull?.group : inside;
      if (root) await prewarmRoot(ctx, root);
      conclude(part);
    } catch (err) {
      console.error('[zemanister] the Mars ship could not be built', err);
    }
  };

  function ensure(part: 'outside' | 'inside'): Promise<void> {
    const stage = part === 'outside' ? outsideStage : insideStage;
    if (stage.done) return Promise.resolve();
    stage.running ??= run(part);
    return stage.running;
  }

  const finish = (part: 'outside' | 'inside'): void => {
    if (part === 'inside') finish('outside');
    const stage = part === 'outside' ? outsideStage : insideStage;
    if (stage.done) return;
    begin(part);
    while (stage.next < stage.steps.length) step(stage);
    // Its programs link as they can: this is the hitch a curtain is for.
    const root = part === 'outside' ? hull?.group : inside;
    if (root) void prewarmRoot(ctx, root);
    conclude(part);
  };

  /* ------------------------------------------------------------------ locate */

  const spot: ShipSpot = { deck: 0, floor: 0, name: '', well: false, portal: false, glass: false, view: null };

  const locate = (point: Readonly<Vec3Like>): ShipSpot | null => {
    if (!solid || !outsideStage.done) return null;
    const x = point.x - position.x;
    const y = point.y - position.y;
    const z = point.z - position.z;
    if (insideStage.done && y > DECKS[0] - 0.3 && y < BULKHEAD) {
      const deck = y < DECKS[1] - 0.3 ? 0 : y < DECKS[2] - 0.3 ? 1 : 2;
      const reach = hullRadius(y) - WALL + 0.15;
      // The door's passage belongs to the cargo bay.
      const passage = deck === 0 && Math.abs(x) < DOOR.halfWidth + 0.25 && z > 0 && z <= DOOR.portal.front && y < DOOR.top + 0.4;
      if (x * x + z * z < reach * reach || passage) {
        spot.deck = deck;
        spot.floor = position.y + DECKS[deck];
        spot.name = LINER.names[deck];
        spot.well = Math.abs(x - LINER.well.x) <= WELL.half && Math.abs(z - LINER.well.z) <= WELL.half;
        // The shutter comes down across the passage: a rover within its own length of it is in the doorway.
        spot.portal = deck === 0 && Math.abs(x) < DOOR.halfWidth + 0.4 && z > DOOR.z - 1.6;
        spot.glass = deck > 0;
        // (The rest is the rover's: whoever asks for another point's spot reads its floor.)
        spot.view = deck === 1 && lookingOut ? GLASS.view : lifts.parked ? LINER.view[deck] : LINER.flightView[deck];
        return spot;
      }
    }
    // The outer lift: aboard once clamped, or raised, or as the gangway of a trip. Crossing its lip on the ground is not.
    const platform = lifts.outer;
    if (Math.abs(x) <= LIFT.halfWidth + 0.1 && z > LIFT.from - 0.05 && z <= LIFT.to + 0.15 && y > platform - 0.3 && y < platform + 3.6) {
      if (lifts.get('gangway') < 0.999) return null;
      if (lifts.parked && lifts.clamped !== 'outer' && platform <= LIFT.ground + 0.05) return null;
      spot.deck = -1;
      spot.floor = position.y + platform;
      spot.name = lifts.parked ? 'Outer lift' : 'Gangway';
      spot.well = false;
      // At the sill it is where the outer hatch folds up and the shutter's doorway begins.
      spot.portal = lifts.atSill;
      spot.glass = false;
      spot.view = lifts.parked ? LINER.liftView : null;
      return spot;
    }
    return null;
  };

  /**
   * Is the rover at the crew deck's glass and looking out of it (GLASS)? On that deck, in the
   * rooms as they stand, on the steel side, within reach of the panes, its nose turned outward;
   * and, once it is, until it has backed off or turned away by a margin.
   */
  const looksOut = (): boolean => {
    const rover = ctx.rover as RoverSystem | undefined;
    if (!rover || rover.stowed || !solid || !insideStage.done) return false;
    const x = rover.position.x - position.x;
    const y = rover.position.y - position.y;
    const z = rover.position.z - position.z;
    if (y <= DECKS[1] - 0.3 || y >= DECKS[2] - 0.3) return false;
    const off = Math.hypot(x, z);
    // In the rooms: the reach `locate` knows them by.
    if (off >= hullRadius(y) - WALL + 0.15) return false;
    // (Round the axis from +Z, as the facets are counted.)
    if (off < (lookingOut ? GLASS.leave : GLASS.reach) || Math.abs(Math.atan2(x, z)) > GLASS.arc) return false;
    return (rover.forward.x * x + rover.forward.z * z) / off > (lookingOut ? GLASS.turned : GLASS.facing);
  };

  /* ------------------------------------------------------------------- debug */

  const builtView = { outside: false, inside: false };
  const partsView: Record<ShipPart, number> = { ramp: 0, mate: 0, cargo: 0, gangway: 1, legs: 1 };
  const liftsView = { outer: 0, freight: 0, lead: 0, clamped: false, gate: false };
  const looseView = { count: 0, resting: 0 };
  const countsView = { calls: 0, casters: 0, inside: 0, triangles: 0, solids: 0 };
  const shownView = { outside: false, inside: false };
  const glassView = { out: false, sheen: 1 };

  const debug: ShipDebug & {
    readonly shown: { outside: boolean; inside: boolean };
    readonly glass: { out: boolean; sheen: number };
    readonly steel: SteelWay | null;
    setSteel(way: SteelWay): void;
    readonly merged: boolean;
    setMerged(on: boolean): void;
    readonly pose: FlapPose;
    readonly weight: number;
    readonly boards: Boards['read'] | null;
  } = {
    get built() {
      builtView.outside = outsideStage.done;
      builtView.inside = insideStage.done;
      return builtView;
    },
    get solid() {
      return solid && outsideStage.done;
    },
    get parked() {
      return lifts.parked;
    },
    get parts() {
      partsView.cargo = lifts.get('cargo');
      partsView.gangway = lifts.get('gangway');
      partsView.legs = legs;
      return partsView;
    },
    get lifts() {
      liftsView.outer = lifts.outer;
      liftsView.freight = lifts.freight;
      liftsView.lead = lifts.lead;
      liftsView.clamped = lifts.clamped !== null;
      liftsView.gate = lifts.gate;
      return liftsView;
    },
    get loose() {
      looseView.count = rooms?.loose?.count ?? 0;
      looseView.resting = rooms?.loose?.resting ?? 0;
      return looseView;
    },
    get counts() {
      countsView.calls = hull?.calls ?? 0;
      // The hull alone casts.
      countsView.casters = outsideStage.done ? 1 : 0;
      countsView.inside = (rooms?.calls ?? 0) + (boards?.calls ?? 0);
      countsView.triangles = Math.round((hull?.triangles ?? 0) + (rooms?.triangles ?? 0) + (boards?.triangles ?? 0));
      countsView.solids = solids?.count ?? 0;
      return countsView;
    },
    spotOn(deck) {
      // The berth (parked across the ship), the viewing pad and the helm (both facing the glass); anything else: the outer platform.
      const at = deck === 0 ? ANCHORS.berth : deck === 1 ? ANCHORS.watch : deck === 2 ? ANCHORS.helm : null;
      if (!at) return { x: position.x, y: position.y + lifts.outer, z: position.z + (LIFT.from + LIFT.to) / 2, heading: HEADING.north };
      return { x: position.x + at[0], y: position.y + at[1], z: position.z + at[2], heading: deck === 0 ? HEADING.east : HEADING.south };
    },
    get shown() {
      shownView.outside = object.visible;
      shownView.inside = roomsShown;
      return shownView;
    },
    get steel() {
      return hull ? hull.steel.way : null;
    },
    setSteel(way) {
      hull?.steel.setWay(way);
    },
    get merged() {
      return hull ? hull.merged : false;
    },
    setMerged(on) {
      hull?.setMerged(on);
    },
    get pose() {
      return pose;
    },
    get weight() {
      return weight;
    },
    get boards() {
      return boards ? boards.read : null;
    },
    get glass() {
      glassView.out = lookingOut;
      glassView.sheen = rooms ? rooms.sheen : 1;
      return glassView;
    },
  };

  /** The rover is on the ship, under it or at its lift's foot: the platforms are not put anywhere at once while it is. */
  const roverNear = (): boolean => {
    const rover = ctx.rover as RoverSystem | undefined;
    return rover !== undefined && Math.hypot(rover.position.x - position.x, rover.position.z - position.z) < CLEAR_OF && rover.position.y > position.y - 2 && rover.position.y < position.y + LINER.height + 2;
  };

  return {
    id: 'liner',
    object,
    get body() {
      return solids ? solids.body : null;
    },
    ensure,
    finish,
    moveTo(x, y, z) {
      if (!Number.isFinite(x + y + z)) return;
      const dx = x - position.x;
      const dy = y - position.y;
      const dz = z - position.z;
      position.set(x, y, z);
      solids?.moveTo(x, y, z);
      // After the group has moved: what lies loose finds its way back to the ship's space through it.
      rooms?.loose?.shift(dx, dy, dz);
      hull?.steel.setWorld(worldAt(x, z).id);
      placePlaque();
      // Stood on a pad with no rover on it or near it: its platforms are at once where a rover on the ground finds them.
      if (lifts.parked && !roverNear()) lifts.rest();
    },
    position,
    setSolid(on) {
      if (on === solid) return;
      solid = on;
      solids?.setSolid(on);
      applyShown();
    },
    setShown(outside, withRooms) {
      wantOutside = outside;
      wantInside = withRooms;
      applyShown();
    },
    setParked(parked) {
      const was = lifts.parked;
      lifts.setParked(parked);
      // A ship that comes out of a trip with nobody near is rested here (the flight parks it, then moves it; `moveTo` rests it again where it is stood).
      if (parked && !was && !roverNear()) lifts.rest();
    },
    set(part, t) {
      if (part === 'legs') {
        legs = clamp01(t);
        hull?.setLegs(legs);
        solids?.setLegs(legs >= 0.5);
      } else if (part === 'cargo' || part === 'gangway') {
        lifts.set(part, t);
      }
    },
    get(part) {
      return part === 'legs' ? legs : part === 'cargo' || part === 'gangway' ? lifts.get(part) : 0;
    },
    setThrust(level, vac = vacuum) {
      thrust = clamp01(level);
      vacuum = clamp01(vac);
      hull?.setThrust(thrust, vacuum);
    },
    setLean(x, z) {
      hull?.setLean(x, z);
    },
    setGround(y) {
      ground = y;
    },
    setLights(on) {
      lights = on;
      hull?.setLights(on);
    },
    setWeight(g) {
      if (lifts.parked) return;
      weight = Number.isFinite(g) ? Math.max(0, g) : 0;
      lifts.setAfloat(weight === 0);
    },
    setPose(next) {
      pose = next;
    },
    callLift(deck) {
      lifts.callLift(deck);
    },
    anchor(name: ShipAnchor, out) {
      const at = ANCHORS[name];
      return out.set(position.x + at[0], position.y + at[1], position.z + at[2]);
    },
    locate,
    setTrip(next) {
      trip = next;
      if (insideStage.done) boards?.setTrip(next);
    },
    fixedUpdate(dt) {
      if (!outsideStage.done) return;
      // Parked, what presses on the decks is the gravity of the world it stands on.
      if (lifts.parked) weight = Math.abs(ctx.physics.gravityAt(position.x, position.z));
      lifts.fixedUpdate(dt, solid);
      // For the next asking of where the rover is: the rest it is handed at the crew deck's glass.
      lookingOut = looksOut();
      const loose = rooms?.loose;
      if (loose && roomsShown) {
        loose.setWeight(weight);
        loose.fixedUpdate(dt);
      }
    },
    update(dt, elapsed) {
      if (!hull || !outsideStage.done) return;
      // The flaps swing to their pose.
      const want = POSES[pose];
      const turn = FLAP_RATE * dt;
      if (flaps.forward !== want.forward || flaps.aft !== want.aft) {
        flaps.forward = flaps.forward < want.forward ? Math.min(want.forward, flaps.forward + turn) : Math.max(want.forward, flaps.forward - turn);
        flaps.aft = flaps.aft < want.aft ? Math.min(want.aft, flaps.aft + turn) : Math.max(want.aft, flaps.aft - turn);
        hull.setFlaps(flaps.forward, flaps.aft);
      }
      // The window plugs stand in for the rooms while those are not drawn; the aft flaps' tip lamps burn where they stand on a pad.
      const stands = pose === 'stand' && flaps.aft === POSES.stand.aft && flaps.forward === POSES.stand.forward;
      hull.setLamps(!roomsShown, stands);
      hull.setStanding(stands && legs === 1 && lifts.parked);
      // The gangway's hoops of light: only where the ships dock.
      hull.setHoops(!lifts.parked && lifts.atSill && position.y > SPACE.orbit / 2);
      hull.update(elapsed, position.y + LINER.skirt - ground);
      lifts.update(dt);
      if (!rooms || !roomsShown) return;
      rooms.runLamps(trip !== null && !lifts.parked && weight === 0, elapsed);
      // The panes' sheen gives way to a bright sky: the haze as it stands is the brightest part of one but for the warm side under the sun, and black in space.
      const haze = (ctx.sky as SkySystem | undefined)?.light.fogColor;
      if (haze) rooms.setOutside(haze);
      rooms.loose?.update();
      // The plaque's card, for a rover in the cargo bay.
      const rover = ctx.rover as RoverSystem | undefined;
      const here = rover ? locate(rover.position) : null;
      const offer = here !== null && here.deck === 0;
      if (offer !== plaqueOffered) {
        plaqueOffered = offer;
        if (offer) {
          placePlaque();
          ctx.interactions.add(plaque);
        } else {
          ctx.interactions.remove(PLAQUE_ID);
        }
      }
    },
    dispose() {
      if (plaqueOffered) ctx.interactions.remove(PLAQUE_ID);
      plaqueOffered = false;
      lifts.dispose();
      rooms?.dispose();
      boards?.dispose();
      hull?.dispose();
      solids?.dispose();
      rooms = null;
      boards = null;
      hull = null;
      solids = null;
      inside = null;
      object.removeFromParent();
    },
    debug,
  };
}
