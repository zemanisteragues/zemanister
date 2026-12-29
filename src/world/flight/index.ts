/**
 * The two ships and every trip between worlds.
 *
 * THE MOON LANDER stands on the home world's pad and is the only thing that lands there. It
 * shows as many sections as the launch complex has stacked (`stack()`); the count is kept
 * between visits. Once the third stands it opens: lights on, ramp down. THE MARS SHIP stands
 * on every other world's pad once the lander is complete. Whichever belongs there stands on
 * the world the rover is on (`at`); the other is not drawn and not solid, except docked.
 *
 * THREE WAYS BETWEEN THE WORLDS, and this file is where each begins:
 *  - BY SHIP. A pad aboard (the helm; in the Mars ship also the berth in the cargo bay) asks
 *    where to: 'flight:choose' goes to the interface, whose chooser answers with one
 *    'flight:chosen'. A world starts that world's load (`ctx.worlds.load`, the one call) and
 *    the trip (trip.ts), which is played; no world, and the rover stays where it is.
 *  - THE ROVER FLIES ITSELF (world/flight/solo, handed in as `kit.solo`): it asks the same
 *    question through this file (`SoloHost.ask`) and is begun with the answer. It does not
 *    wait for the lander. This file calls its `fixedUpdate` and `update`, every step and
 *    every frame: nothing else does.
 *  - THE QUICK TRIP from the map takes the rover alone: the ship that belongs there is
 *    standing on that world's pad when the rover arrives ('rocket:pad').
 *
 * WHAT IT KEEPS BETWEEN THE TRIPS.
 *  - WHICH SHIP STANDS WHERE (`settle`). An unbuilt lander stays on the home world, and only
 *    the home pad has anything on it. The Mars ship's outside is built in slices when the
 *    third section is stacked, at boot when a visit starts with the lander whole, and when a
 *    quick trip's curtain falls; a `settle` that finds it unfinished finishes it there and
 *    then. Its rooms are asked for when the rover first goes aboard it.
 *  - `clearPad`: a ship that comes to stand where a rover is parked moves the rover to its
 *    approach mark. The lander: its hull, its feet on the diagonals, its ramp's strip. The
 *    Mars ship: within 7.6 m of the axis, on the diagonals out to 9.2 m, and on the lift's
 *    strip out to 11.15 m.
 *  - `follow`: a parked ship stands where its pad is DRAWN. Only a ring is ever drawn off its
 *    place under a rover that flies itself (it draws away westward: world/space/handover.ts),
 *    and the ship on its pad goes with it, frame by frame, and comes back with it.
 *  - THE LANDER'S OPENING after the third section: a beat, then lights and the ramp over 1.8 s
 *    (the ramp waits until the rover is clear of its sweep), then one notice. And the rescue
 *    of a rover that has come to rest across the lowered ramp.
 *  - `aboard`, from `Ship.locate`, every fixed step. The step it first becomes a ship a run in
 *    progress is cancelled with 'Boarded the rocket' (the reason eleven activities compare:
 *    the interface shows it as "Went aboard"). A rover aboard is sheltered from its world.
 *  - THE PADS aboard, as interactables with `aboard: true`, each listed only on its deck.
 *    In flight the Mars ship also offers the helm throughout the cabin, giving way to the
 *    viewing pad and the plaque. After a landing no pad offers a destination until the rover
 *    has been off it once.
 *  - THE VIEWS: a room's rest aboard (aboard.ts), and from the ground near the ship a rest
 *    that looks up at it (portview.ts).
 *
 * THE FIXED STEP begins with the net, in a try/catch of its own: the rover is found, and a
 * trip puts one that is outside its ship back on a deck. Then the trip, the rover's push, the
 * two ships' own steps (lifts, what lies loose) and the rover's own flight, all before the
 * rover's step (src/main.ts installs the flight first).
 *
 * RULES. A trip is played: the rover is never stowed, no cinematic is begun, the HUD stays.
 * `busy` is true while the rover is aboard, a choice is pending or any trip is under way:
 * nobody else starts, pulls or takes the rover. `waiting` is true only while the trip under
 * way is held for its destination ALONE, for whoever keeps a clock over trips (the Grand
 * Tour): by rover, what the rover's own flight says (`Solo.waiting`); by ship, the frames in
 * which the cruise has run its own length, every world of the way has passed, nobody holds
 * the ship, and the destination is not ready: exactly the frames in which the trip counts its
 * patience (`debug.load.held` grows), read after the trip's frame. Not the countdown's last
 * beat (that is the world LEFT being built), not the rendezvous waiting for the Mars ship's
 * rooms, not the landing's wait for solid ground under the pad (WAITS.solid seconds at the
 * most, with the retro burn on), not a trip cut short behind its curtain. The ships, the space and the rover's flight
 * are built before `ctx.rover`, `ctx.cameraRig` and `ctx.audio` exist, and so is this: none
 * of them is touched in the factory's body. Every placement this file makes is flagged, so
 * that it is not taken for somebody else's. Nothing here throws out of `update` or
 * `fixedUpdate`: a part that does is logged once and left out of that step, and a trip that
 * does is ended on the pad. The two ships are "the Moon lander" and "the Mars ship" in every
 * word a visitor reads; no word here is about the owner.
 *
 * DEBUG (`window.__zemanister.systems.flight.debug`): `state { way, phase, leg, plan, t, pace,
 * from, to, at, ship, aboard, deck, helm, holding, tour }`; `load { reach, ready, share, sites,
 * held, waiting }` (`waiting`: `FlightApi.waiting` as it stands, a ship's or the rover's);
 * `picture { altitude, offX, offZ, ground, bent }` (`bent`: the largest drop the live
 * bend gives, reckoned from the uniform's own numbers at the rover, at each ship in play's
 * foot and top and, while its pass is on, at the string of satellites past the ship: 0
 * throughout a trip);
 * `landing { drift, off, speed, mark }`; `ships { lander, liner }`; `space`; `solo`; `dock`;
 * `portview`; `report` (the last ship's trip); `fly(to, way?, tour?)`; `rate` (settable: the
 * trip's clock, never through a wait); `hold(seconds)` (for that long nothing is ready);
 * `deny` (settable: the next load is treated as failed); `board(ship?, deck?)` (puts the
 * rover there; false if that ship does not stand here); `takeHelm(on)`; `anchor(ship, name)`
 * (one of a ship's anchors, scene coordinates); `end()`.
 */
import * as THREE from 'three';
import { HOME_WORLD, LANDER, LINER, PALETTE, ROCKET, WORLDS, isWorldId, zoneById } from '../../config';
import { EDGE, roverDrop, worldDrop } from '../../contract/edge';
import { SUNK } from '../../contract/space';
import { BEND } from '../../render/bend';
import type { CardData, FlightKit, FlightLaunchOptions, FlightSystem, FlightWay, GameContext, Interactable, Ship, ShipAnchor, ShipId, Solo, SoloHost, WorldId } from '../../types';
import { TUNING } from '../../vehicle/tuning';
import { makeAboard } from './aboard';
import { makePortView } from './portview';
import { clampStages, readMemory, writeMemory, type Landing } from './store';
import { makeReach, makeTrip, type TripHost } from './trip';

/** After the last section is seated: a beat, then the lander opens over this long. */
const OPEN_BEAT = 1.2;
const OPEN_SECONDS = 1.8;
/** A rover that keeps the ramp from coming down is asked to move after this long. */
const BLOCKED_NOTICE = 1.6;
/**
 * What the lander's swinging ramp sweeps and, once it is down, the unseen guides either side
 * of it stand on, with room for the rover's own length: x either side, z from … to (the
 * lander's own space).
 */
const SWEEP = { half: LANDER.ramp.halfWidth + 2.5, near: 2.2, far: LANDER.ramp.foot + 2.2 } as const;
/**
 * A rover that comes to rest across the ramp (a hop on the way up) has no room to turn between
 * the guides. Once it has stood there this long it is set down just past the foot of the
 * ramp, turned as it was, as if it had slid off: on the flat it can drive.
 */
const ACROSS = { seconds: 1.6, clear: 1.9 } as const;
/**
 * Where a ship that comes to stand overlaps a parked rover, metres from the pad's centre: its
 * hull (with the rover's own half-length), its feet on the diagonals (within `spread` radians
 * of them), and the strip its ramp or its lift comes down on (half its width, and how far out).
 */
const FOOTPRINT: Readonly<Record<ShipId, { hull: number; feet: number; spread: number; strip: number; reach: number }>> = {
  lander: { hull: ROCKET.radius + 1.6, feet: LANDER.feet + 1.8, spread: 0.35, strip: LANDER.ramp.halfWidth + 1.1, reach: LANDER.ramp.foot + 1 },
  liner: { hull: LINER.radius + 1.6, feet: LINER.feet + 1.8, spread: 0.35, strip: LINER.lift.halfWidth + 1.1, reach: LINER.lift.lip },
};
/** A rover higher than this above the pad's ground is not parked on it (it is aboard, or in the air). */
const PARKED_BELOW = TUNING.rideHeight + 1.5;
/** A pad's prompt holds a little further out than its ring, and a rover this many radii off it has left it. */
const PAD = { slack: 1.2, left: 1.3 } as const;

const HELM_ID = 'flight:helm';
const BERTH_ID = 'flight:berth';
const WATCH_ID = 'flight:watch';

const SHIP_KICKER: Readonly<Record<ShipId, string>> = { lander: 'The Moon lander', liner: 'The Mars ship' };

/** What a pad that asks where to shows. It names where the ship stands, never where it goes: that is the chooser's. */
function chooseCard(world: WorldId, ship: ShipId, pad: 'helm' | 'berth', best: Landing | undefined): CardData {
  const here = WORLDS[world];
  const facts = [{ label: 'From', value: `${zoneById(here.port).name}, ${here.name}` }];
  if (pad === 'helm' && best) facts.push({ label: 'Best landing here', value: `${best.off.toFixed(1)} m off the centre, ${best.speed.toFixed(1)} m/s` });
  return {
    kicker: SHIP_KICKER[ship],
    title: 'Choose a destination',
    body:
      pad === 'berth'
        ? 'Park here for the trip. Once the doors close, you can take the helm from any deck.'
        : ship === 'lander'
          ? 'The lander takes the rover up to the Mars ship, which lands everywhere else. Use this pad again in flight to take the controls.'
          : 'The ship flies on to any world. For the Moon it meets the lander above it. You can take the helm from any deck in flight.',
    facts,
    accent: PALETTE.accent,
  };
}

/** The cards of a trip under way: the helm to take and to leave, the hold to ask for and to end. */
const TAKE_CARD: CardData = {
  kicker: 'Helm',
  title: 'Take the helm',
  body: 'Hold thrust to hurry the trip and the brake to ease it. Over a world the ship drifts off its line: steer against it and bring it down soft. Let go, and the ship lands itself.',
  accent: PALETTE.accent,
};
const LEAVE_CARD: CardData = {
  kicker: 'Helm',
  title: 'Leave the helm',
  body: 'The ship flies itself from here and comes down on the middle of the pad.',
  accent: PALETTE.accent,
};
const LINER_TAKE_CARD: CardData = {
  ...TAKE_CARD,
  body: 'Watch the ship from outside or fly from the bridge. Leave the helm anytime to explore the cabin.',
};
const LINER_LEAVE_CARD: CardData = {
  ...LEAVE_CARD,
  body: 'The ship flies itself while you roam. Use the central shaft to move between the three decks.',
};
const HOLD_CARD: CardData = {
  kicker: 'Viewing pad',
  title: 'Hold here',
  body: 'Keep the ship in open space and the worlds coming past the glass for as long as you like. It goes on by itself after a minute with nothing touched.',
  accent: PALETTE.accent2,
};
const GO_CARD: CardData = {
  kicker: 'Viewing pad',
  title: 'Go on',
  body: 'Let the ship go on to where it is bound.',
  accent: PALETTE.accent2,
};

/** One pad aboard as the interactions see it, and what it is listed as now (null: not listed). */
interface PadItem {
  readonly item: Interactable;
  readonly anchor: ShipAnchor;
  listed: string | null;
}

export function createFlight(ctx: GameContext, kit: FlightKit): FlightSystem & { readonly debug: unknown } {
  const total = ROCKET.stages.length;
  const events = ctx.events;
  const memory = readMemory();
  const { lander, liner, space, effects } = kit;

  // The two hulls hang in the scene itself: they fly between the worlds.
  for (const ship of [lander, liner]) if (!ship.object.parent) ctx.scene.add(ship.object);
  // The lander is part of the home world from the first frame (the launch complex shows its sections).
  lander.finish('inside');

  const aboard = makeAboard(ctx);
  const portview = makePortView(ctx);
  const reach = makeReach(ctx);

  let at: WorldId = HOME_WORLD;
  /** The world 'rocket:pad' last named (the home world, where it starts, needs no saying). */
  let said: WorldId = HOME_WORLD;
  let stages = -1;
  /** How far the lander's ramp is down, 0 … 1, and whether it should be. */
  let open = 0;
  let wantOpen = false;
  let openDelay = 0;
  /** Tell the visitor when it has opened (after the last section, not at the start of a visit). */
  let announce = false;
  let blockedFor = 0;
  let toldBlocked = false;
  /** Seconds the rover has stood still across the lowered ramp. */
  let acrossFor = 0;
  /** Just landed: no pad asks where to until the rover has been off it once. */
  let fresh = false;
  /** Look, next frame, whether the rover stands where a ship has just come to stand. */
  let padCheck = false;
  /** 'flight:choose' is out and unanswered, the world it was asked from, and the way it asked for. */
  let choosing = false;
  let asked: WorldId = HOME_WORLD;
  let askedWay: FlightWay = 'ship';
  /** The ship the rover was aboard a step ago. */
  let wasAboard: ShipId | null = null;
  /** A placement of this file's own is being made. */
  let placing = false;
  /** Tests: the next load is treated as failed. */
  let deny = false;
  /** A ship's cruise is held for its destination alone, as of the trip's last frame (`waiting`), and the patience it had counted by the frame before. */
  let cruiseWaits = false;
  let patience = 0;
  /** How far off its pad the parked ship was last stood, metres (`follow`): zero but over a ring that has drawn away under a rover that flies itself. */
  const stoodOff = { x: 0, y: 0, z: 0 };
  /** What each ship was last told to show (-1: not told since it was last stood somewhere). */
  const shown: Record<ShipId, number> = { lander: -1, liner: -1 };
  /** Parts of the flight that have thrown, by name: each is logged once. */
  const complained = new Set<string>();

  const point = new THREE.Vector3();
  const where = { x: 0, z: 0, y: 0 };

  const shipAt = (): Ship => (at === HOME_WORLD ? lander : liner);
  const whole = (): boolean => stages >= total;

  const complain = (what: string, err: unknown): void => {
    if (complained.has(what)) return;
    complained.add(what);
    console.error(`[zemanister] flight: ${what} threw`, err);
  };

  /* ------------------------------------------------------- which ship where */

  const setOpen = (value: number): void => {
    open = Math.min(1, Math.max(0, value));
    lander.set('ramp', open);
  };

  const sayPad = (): void => {
    if (said === at) return;
    said = at;
    events.emit('rocket:pad', { world: at });
  };

  /** A ship at rest on a pad: upright, engines out, legs down, solid, running itself. */
  const park = (ship: Ship, x: number, z: number): void => {
    // Parked before it is moved: a parked ship that is stood where no rover is has its platforms at once where a rover
    // on the ground finds them (`Ship.moveTo`). A trip that put it away in mid-air has left it as a trip has it.
    ship.setParked(true);
    ship.moveTo(x, 0, z);
    ship.setThrust(0, 0);
    ship.setLean(0, 0);
    ship.setGround(0);
    // The smoke's ground with it: a trip cut short in a climb or a landing left it where the world was sunk.
    effects.setGround(0);
    ship.set('legs', 1);
    ship.setPose?.('stand');
    ship.setTrip(null);
    ship.setSolid(true);
    // Drawn from here (a ship that is not drawn is not found by `locate`); what the picture shows of it is set again
    // every frame. Its rooms stay as they are for a rover that is in it (a landing ends here, and hidden rooms put
    // what lies loose back on its marks: in front of that rover, a moment after touchdown).
    const inside = aboard.ship === ship.id;
    ship.setShown(true, inside);
    shown[ship.id] = inside ? 3 : 1;
  };

  const away = (ship: Ship): void => {
    ship.setSolid(false);
    ship.setShown(false, false);
    ship.setThrust(0, 0);
    ship.setTrip(null);
  };

  /**
   * Stand the ship that belongs there on `world`'s pad, now, parked and open; the other is
   * away. Until the lander is complete only the home pad has anything on it.
   */
  const settle = (world: WorldId): void => {
    at = whole() ? world : HOME_WORLD;
    const pad = ROCKET.pads[at];
    shown.lander = shown.liner = -1;
    // On the pad itself: `follow` stands it off again in this frame where its world is drawn off its place.
    stoodOff.x = stoodOff.y = stoodOff.z = 0;
    if (at === HOME_WORLD) {
      away(liner);
      park(lander, pad.x, pad.z);
      lander.set('mate', 0);
      wantOpen = whole();
      openDelay = 0;
      announce = false;
      setOpen(wantOpen ? 1 : 0);
      lander.setLights(wantOpen);
    } else {
      away(lander);
      // Behind a curtain, or out of sight: what is not built of it yet is built here and now.
      if (!liner.debug.built.outside) liner.finish('outside');
      park(liner, pad.x, pad.z);
      liner.set('cargo', 1);
      liner.setLights(true);
    }
  };

  /** The rover's place relative to the pad a ship stands on; false if it is not on that world. */
  const roverAt = (out: { x: number; z: number; y: number }): boolean => {
    const rover = ctx.rover;
    if (!rover || rover.stowed || ctx.worlds.current.id !== at) return false;
    const pad = ROCKET.pads[at];
    out.x = rover.position.x - pad.x;
    out.z = rover.position.z - pad.z;
    out.y = rover.position.y;
    return true;
  };

  const rampClear = (): boolean => !roverAt(where) || !(Math.abs(where.x) < SWEEP.half && where.z > SWEEP.near && where.z < SWEEP.far);

  /**
   * A ship has just come to stand where the rover might be (a quick trip that ends on the pad,
   * a first section set down beside a parked rover): if the two overlap, the rover is moved to
   * the ship's approach mark.
   */
  const clearPad = (): void => {
    const rover = ctx.rover;
    if (!roverAt(where) || stages < 1 || rover.weightless || where.y > PARKED_BELOW) return;
    const ship = shipAt();
    // (Standing on the ramp or in the ship is not overlapping: that is where it boards.)
    if (ship.locate(rover.position) !== null) return;
    const print = FOOTPRINT[ship.id];
    const distance = Math.hypot(where.x, where.z);
    let overlaps = distance < print.hull;
    if (!overlaps && distance < print.feet) {
      // Further out only the four feet on the diagonals are in the way.
      const bearing = Math.abs(Math.atan2(where.x, where.z)) % (Math.PI / 2);
      overlaps = Math.abs(bearing - Math.PI / 4) < print.spread;
    }
    // And, south of the hull, what its ramp or its lift comes down on.
    if (!overlaps && whole()) overlaps = Math.abs(where.x) < print.strip && where.z > 0 && where.z < print.reach;
    if (!overlaps) return;
    ship.anchor('approach', point);
    placing = true;
    try {
      rover.teleport(point.x, point.z, 0);
    } finally {
      placing = false;
    }
  };

  const setCount = (count: number, first: boolean): void => {
    const next = clampStages(count);
    if (next === stages || trip.active) return;
    const before = stages;
    stages = next;
    lander.setStages(next);
    if (next >= total) {
      wantOpen = true;
      // Both ships fly from here: the Mars ship's outside is built in slices, out of sight.
      void liner.ensure('outside');
      if (first) {
        // A visit that starts with the lander whole finds it open.
        setOpen(1);
        lander.setLights(true);
      } else if (at !== ctx.worlds.current.id) {
        // Finished while the rover is on another world (only a test does that): the ship that
        // belongs there stands where the rover is, like any whole lander's.
        settle(ctx.worlds.current.id);
        sayPad();
        padCheck = true;
      } else {
        openDelay = OPEN_BEAT;
        announce = true;
        blockedFor = 0;
        toldBlocked = false;
      }
    } else {
      wantOpen = false;
      announce = false;
      setOpen(0);
      lander.setLights(false);
      // Only a whole lander's ship is ever away from the home world.
      if (at !== HOME_WORLD) {
        settle(HOME_WORLD);
        sayPad();
      }
    }
    if (first) return;
    if (before <= 0 && next > 0) padCheck = true;
    // (The count a visit starts with is not written back: ?rocket=3 is for that visit only.)
    memory.stages = next;
    writeMemory(memory);
    events.emit('rocket:stage', { count: next });
  };

  /* -------------------------------------------------------------- the trips */

  const host: TripHost = {
    lander,
    liner,
    space,
    effects,
    aboard,
    reach,
    memory,
    save: () => writeMemory(memory),
    settle,
    arrived(world) {
      // A landing: the pads ask where to again once the rover has been off them.
      if (trip.active) fresh = true;
      at = whole() ? world : HOME_WORLD;
      sayPad();
    },
  };
  const trip = makeTrip(ctx, host);

  /** Ask where to. Nothing of a trip begins before the answer. */
  const ask = (way: FlightWay): void => {
    if (choosing || trip.active || solo.active || ctx.state.transit || ctx.state.cinematic || !ctx.state.started) return;
    if (way === 'ship' && !whole()) return;
    // Before the question goes out: where the chooser cannot open, the answer comes back inside this call.
    choosing = true;
    askedWay = way;
    asked = way === 'ship' ? at : ctx.worlds.current.id;
    events.emit('flight:choose', { from: asked, way });
  };

  const soloHost: SoloHost = {
    space,
    effects,
    canOffer() {
      const rover = ctx.rover;
      return (
        ctx.state.started &&
        !ctx.state.transit &&
        !ctx.state.cinematic &&
        !choosing &&
        !trip.active &&
        !solo.active &&
        aboard.ship === null &&
        rover !== undefined &&
        !rover.stowed &&
        !rover.held &&
        !rover.weightless
      );
    },
    ask: () => ask('rover'),
    reach: (world) => reach.of(world),
    settle(world) {
      settle(world);
      sayPad();
    },
  };
  const solo: Solo = kit.solo(ctx, soloHost);

  /** The one call that builds a destination, or (a test's `deny`) a load that has failed. */
  const loadOf = (to: WorldId): Promise<boolean> => {
    if (!deny) return ctx.worlds.load(to);
    deny = false;
    // What the interface says of a load that fails: here nothing failed, so nobody else will.
    events.emit('ui:notice', { text: `${WORLDS[to].name} could not be reached. Check the connection.` });
    return Promise.resolve(false);
  };

  /** The rover stands on a pad of `ship` that asks where to: the helm, or the Mars ship's berth. */
  const onPad = (ship: Ship): boolean => {
    const rover = ctx.rover;
    if (aboard.ship !== ship.id || aboard.outside) return false;
    const near = (anchor: ShipAnchor, radius: number): boolean => {
      ship.anchor(anchor, point);
      return Math.hypot(rover.position.x - point.x, rover.position.z - point.z) <= radius * PAD.slack;
    };
    if (ship.id === 'lander') return aboard.deck === 0 && near('helm', LANDER.helm.radius);
    return (aboard.deck === 2 && near('helm', LINER.helm.radius)) || (aboard.deck === 0 && near('berth', LINER.berth.radius));
  };

  /* --------------------------------------------------------------- the pads */

  const pad = (id: string, anchor: ShipAnchor, onActivate: () => void): PadItem => ({
    item: { id, position: new THREE.Vector3(), radius: 1, prompt: '', aboard: true, onActivate },
    anchor,
    listed: null,
  });
  const helmPad = pad(HELM_ID, 'helm', () => (trip.active ? trip.useHelm() : ask('ship')));
  const berthPad = pad(BERTH_ID, 'berth', () => ask('ship'));
  const watchPad = pad(WATCH_ID, 'watch', () => trip.useWatch());
  const switchView = { label: 'Switch view', activate: () => events.emit('action:view') };
  const takeHelm = { label: TAKE_CARD.title, activate: () => trip.takeHelm(true) };
  const holdHere = { label: HOLD_CARD.title, activate: () => trip.useWatch() };
  const goOn = { label: GO_CARD.title, activate: () => trip.useWatch() };

  /** The cards of the pads that ask where to, by world: made the first time each is shown, and again when a landing there is bettered. */
  const cards: Partial<Record<WorldId, { best: Landing | undefined; helm: CardData | null; berth: CardData | null }>> = {};
  const cardFor = (world: WorldId, ship: ShipId, which: 'helm' | 'berth'): CardData => {
    const best = memory.landings[world];
    let kept = cards[world];
    if (!kept || kept.best !== best) kept = cards[world] = { best, helm: null, berth: null };
    return (kept[which] ??= chooseCard(world, ship, which, best));
  };

  /** List a pad as `key` (null: not at all) with that card and radius, where its ship has it now. */
  const list = (entry: PadItem, key: string | null, ship: Ship | null, radius: number, card: CardData | null, secondary?: Interactable['secondary']): void => {
    // (A card that has changed under the same name, another world's or a landing bettered, is listed afresh too: the interface reads it on focus.)
    if (key !== entry.listed || (key !== null && (entry.item.card !== card || entry.item.secondary !== secondary))) {
      if (entry.listed !== null) ctx.interactions.remove(entry.item.id);
      entry.listed = key;
      if (key !== null && card) {
        entry.item.radius = radius;
        entry.item.card = card;
        entry.item.prompt = card.title;
        entry.item.secondary = secondary;
        ctx.interactions.add(entry.item);
      }
    }
    if (entry.listed !== null && ship) {
      if (entry.item.yields) entry.item.position.copy(ctx.rover.position);
      else ship.anchor(entry.anchor, entry.item.position);
    }
  };

  /** Which pads the rover is offered, by the deck it is on: prompts reach in plan only. */
  const pads = (): void => {
    const rover = ctx.rover;
    const id = solo.active ? null : aboard.ship;
    const ship = id === null || aboard.outside ? null : id === 'lander' ? lander : liner;
    const deck = aboard.deck;
    const flying = trip.active;
    // After a landing: not until the rover has been off the pad it came down on.
    if (fresh && !flying && (!ship || !rover || !onPad(ship))) fresh = false;
    const choose = ship !== null && !flying && whole() && !fresh && !choosing && !ctx.state.transit && (ship.id !== 'lander' || open >= 1);

    const atHelm = ship !== null && deck === (ship.id === 'lander' ? 0 : 2);
    const helmRadius = ship?.id === 'lander' ? LANDER.helm.radius : LINER.helm.radius;
    // Crossing ends in the cargo bay, two decks below the bridge. Offer the helm as soon
    // as the liner takes over, keeping the local controls first wherever the rover goes.
    const cabin = ship === liner && trip.ship === liner && deck >= 0 && (trip.helm || trip.helmOffered);
    helmPad.item.yields = cabin;
    if (cabin) {
      const watch = trip.watchOffered ? (trip.holding ? goOn : holdHere) : undefined;
      if (trip.helm) list(helmPad, 'leave', liner, helmRadius, LINER_LEAVE_CARD, switchView);
      else list(helmPad, 'take', liner, helmRadius, LINER_TAKE_CARD, watch);
    } else if (atHelm && flying && (trip.helm || trip.helmOffered)) {
      list(helmPad, trip.helm ? 'leave' : 'take', ship, helmRadius, trip.helm ? LEAVE_CARD : TAKE_CARD);
    } else if (atHelm && choose && ship) list(helmPad, 'choose', ship, helmRadius, cardFor(at, ship.id, 'helm'));
    else list(helmPad, null, null, 0, null);

    if (ship?.id === 'liner' && deck === 0 && choose) list(berthPad, 'choose', ship, LINER.berth.radius, cardFor(at, 'liner', 'berth'));
    else list(berthPad, null, null, 0, null);

    if (ship === liner && deck === 1 && trip.watchOffered && !trip.helm) list(watchPad, trip.holding ? 'go' : 'hold', ship, LINER.watch.radius, trip.holding ? GO_CARD : HOLD_CARD, takeHelm);
    else list(watchPad, null, null, 0, null);
  };

  /* ------------------------------------------------------------ between trips */

  /** The lander on the home pad between trips: opening when it should, and the rover that lies across its ramp. */
  const stand = (dt: number): void => {
    if (padCheck) {
      padCheck = false;
      clearPad();
    }
    if (at !== HOME_WORLD) return;
    if (wantOpen && open < 1) {
      if (openDelay > 0) {
        openDelay -= dt;
        return;
      }
      // The ramp is not solid while it swings: it waits for the rover to be out of its way.
      if (!rampClear()) {
        blockedFor += dt;
        if (!toldBlocked && blockedFor > BLOCKED_NOTICE) {
          toldBlocked = true;
          events.emit('ui:notice', { text: 'The lander is ready. Move clear of the ramp so it can come down.' });
        }
        return;
      }
      if (open === 0) {
        lander.setLights(true);
        ctx.audio?.play('hatch', { at: lander.anchor('sill', point) });
      }
      setOpen(open + dt / OPEN_SECONDS);
      if (open >= 1 && announce) {
        announce = false;
        events.emit('ui:notice', { text: 'The lander is ready. The Mars ship is waiting above: drive up the ramp.' });
      }
    }
    // Standing still on the ramp's deck, more than half way round from the way up or down it.
    const rover = ctx.rover;
    const across =
      open >= 1 &&
      roverAt(where) &&
      !ctx.expedition?.hovering &&
      Math.abs(where.x) < LANDER.ramp.halfWidth &&
      where.z > LANDER.portal - 0.4 &&
      where.z < LANDER.ramp.foot &&
      Math.abs(Math.sin(rover.heading)) > 0.7 &&
      Math.abs(rover.speed) < 0.6;
    acrossFor = across ? acrossFor + dt : 0;
    if (acrossFor > ACROSS.seconds) {
      acrossFor = 0;
      const home = ROCKET.pads[at];
      placing = true;
      try {
        rover.teleport(home.x + where.x, home.z + LANDER.ramp.foot + ACROSS.clear, rover.heading);
      } finally {
        placing = false;
      }
    }
  };

  /** Tell a ship what to show, when that has changed. */
  const show = (ship: Ship, outside: boolean, inside: boolean): void => {
    const state = (outside ? 1 : 0) + (inside ? 2 : 0);
    if (shown[ship.id] === state) return;
    shown[ship.id] = state;
    ship.setShown(outside, inside);
  };

  /**
   * Between trips a ship is drawn while the world it stands on is the one in the picture (on
   * another world's pad it is a kilometre off and in plain sight across the void), and its
   * rooms only while the rover is on or in it. (A trip shows its own ships.)
   */
  const showShips = (): void => {
    if (trip.active) {
      shown.lander = shown.liner = -1;
      return;
    }
    const here = ctx.worlds.shown === at;
    const home = at === HOME_WORLD;
    const inside = solo.active ? null : aboard.ship;
    show(lander, home && here, home && here && inside === 'lander');
    show(liner, !home && here && whole(), !home && here && inside === 'liner');
  };

  /**
   * A parked ship stands where its pad is DRAWN. Under a rover that flies itself off a ring or
   * down onto one, the ring draws away westward in the picture (world/space/handover.ts,
   * `ringAway`; SUNK says how far) and the ship on its pad goes with it by the same vector:
   * left where it stood it would hang in the air beside the ring. Nothing can meet it on the
   * way: the ring draws away only from RING.rise metres up, over the ship's top, and is back
   * before the rover is. Every other world is never drawn off its place under a rover, and in
   * a ship's own trip it is the other way round (the ship stays and its world leaves): there
   * this does nothing. SUNK is the world on show's, so the ship goes by it only while that is
   * the world it stands on; while that world is out of the picture the ship is left where it
   * was last stood (it is hidden from the next frame, and in the frame of the swap it is still
   * drawn: put back on its pad there, it would flash under the rover), and it is stood by SUNK
   * again, which is then nought or the ring's, in the frame its world comes back. Reckoned,
   * not driven.
   */
  const follow = (): void => {
    if (trip.active || ctx.worlds.shown !== at) return;
    const x = SUNK[0];
    const y = SUNK[1];
    const z = SUNK[2];
    if (x === stoodOff.x && y === stoodOff.y && z === stoodOff.z) return;
    stoodOff.x = x;
    stoodOff.y = y;
    stoodOff.z = z;
    const pad = ROCKET.pads[at];
    shipAt().moveTo(pad.x + x, y, pad.z + z);
  };

  /** Find the rover: in the ship of the trip under way (docked, in either), or in the ship that stands where it is. */
  const locate = (): void => {
    if (solo.active) aboard.find(null, null, false);
    else if (trip.active) aboard.find(trip.ship, trip.docked ? trip.other : null, trip.docked);
    else aboard.find(whole() && ctx.worlds.current.id === at ? shipAt() : null, null, false);
  };

  /** A trip fell over: never a black screen, never a lost rover. It ends on the pad of the world the rover is on. */
  const fellOver = (err: unknown): void => {
    console.error('[zemanister] the trip fell over and was ended', err);
    try {
      trip.fail();
    } catch (again) {
      complain('ending a trip that fell over', again);
    }
  };

  // The lander on the home pad; ?rocket=2 stands that many sections for a test, whatever was kept from the last visit.
  settle(HOME_WORLD);
  const preset = ctx.params.get('rocket');
  setCount(preset !== null && preset !== '' && Number.isFinite(Number(preset)) ? Number(preset) : memory.stages, true);

  const unsubscribe = [
    events.on('world:change', ({ to, carried }) => {
      // A carry (a ship's, or the rover flying itself: each stands its own ship), or a placement of the flight's own.
      if (carried || placing || trip.placing || aboard.placing) return;
      // Somebody else moved the rover to another world in the middle of a trip: it ends where the rover now is.
      if (trip.active) trip.leave();
      // A quick trip: the ship that belongs there is standing when the rover arrives.
      if (whole() && at !== to) {
        settle(to);
        sayPad();
        padCheck = true;
      }
    }),
    events.on('rover:teleport', () => {
      portview.placed();
      if (placing || trip.placing || aboard.placing) return;
      aboard.placed();
      if (trip.active) trip.leave();
    }),
    events.on('rover:respawn', ({ cause }) => {
      portview.placed();
      aboard.placed();
      if (!trip.active) return;
      // The reset key is the visitor leaving. Anything else (stranded, a fall) is not: back on a deck, and the trip goes on.
      if (cause === 'reset') trip.leave();
      else trip.restore();
    }),
    events.on('flight:chosen', ({ from, to, tour }) => {
      // (An answer to a question this flight is no longer asking is nobody's.)
      if (!choosing || from !== asked) return;
      choosing = false;
      if (to !== null && isWorldId(to)) api.launch(to, { way: askedWay, tour: tour === true });
    }),
    events.on('ui:transit', ({ active }) => {
      if (!active) return;
      // A quick trip has the rover from here: no question stays open, and the Mars ship is wanted where it lands.
      choosing = false;
      if (whole()) void liner.ensure('outside');
    }),
  ];

  /** The live bend's drop at a point, from the uniform's own numbers, as contract/edge.ts `dropAt` reckons it. */
  const bentAt = (x: number, z: number): number => {
    const weight = BEND[2];
    const fall = BEND[7];
    let drop = 0;
    if (fall > 0 && weight < 1) drop = (1 - weight) * worldDrop(Math.hypot(x - BEND[4], z - BEND[5]) - BEND[6], fall);
    if (weight > 0) {
      const far = Math.hypot(x - BEND[0], z - BEND[1]);
      drop += weight * roverDrop(far) + BEND[3] * Math.max(0, far - EDGE.hinge);
    }
    return drop;
  };

  const debug = {
    get state() {
      return {
        way: api.way,
        phase: trip.phase,
        leg: trip.debug.leg,
        plan: trip.debug.plan,
        t: trip.debug.t,
        pace: trip.debug.pace,
        from: trip.debug.from,
        to: trip.debug.to,
        at,
        ship: api.ship,
        aboard: api.aboard,
        deck: aboard.ship === null ? null : aboard.deck,
        helm: trip.helm,
        holding: trip.holding,
        tour: trip.debug.tour,
        afloat: trip.debug.afloat,
        idle: aboard.idle,
        push: aboard.push,
        readout: trip.debug.readout,
        stage: trip.debug.stage,
      };
    },
    get load() {
      return { reach: trip.debug.reach, ready: trip.debug.ready, share: trip.debug.share, sites: { total: reach.sites.total, done: reach.sites.done }, held: trip.debug.held, waiting: api.waiting };
    },
    get picture() {
      const rover = ctx.rover;
      let bent = rover ? bentAt(rover.position.x, rover.position.z) : 0;
      const riding = trip.ship ?? (ctx.worlds.shown === at ? shipAt() : null);
      for (const ship of [riding, trip.other]) {
        if (!ship) continue;
        bent = Math.max(bent, bentAt(ship.position.x, ship.position.z));
        ship.anchor('top', point);
        bent = Math.max(bent, bentAt(point.x, point.z));
      }
      // The string of satellites flies 400 m off the ship's south side for as long as its pass is on: counted whether
      // it is drawn or not (it hides itself while a world is on show), so a pass that anybody leaves on over a world
      // that ends in its own curve shows here. The trip ends it as the landing begins.
      if (riding && space.debug.convoy !== null) bent = Math.max(bent, bentAt(riding.position.x, riding.position.z + 400));
      return { altitude: trip.debug.altitude, offX: trip.debug.offX, offZ: trip.debug.offZ, ground: trip.active ? trip.debug.ground : ctx.worlds.shown !== null, bent };
    },
    get landing() {
      return trip.debug.landing;
    },
    get ships() {
      return { lander: lander.debug, liner: liner.debug };
    },
    get space() {
      return space.debug;
    },
    get solo() {
      return solo.debug;
    },
    get dock() {
      return trip.debug.dock;
    },
    get portview() {
      return portview.debug;
    },
    get report() {
      return trip.debug.report;
    },
    fly(to: WorldId, way: FlightWay = 'ship', tour = false): void {
      api.launch(to, { way, tour });
    },
    get rate() {
      return trip.rate;
    },
    set rate(value: number) {
      trip.rate = value;
    },
    hold(seconds: number): void {
      reach.hold(seconds);
    },
    get deny() {
      return deny;
    },
    set deny(value: boolean) {
      deny = value === true;
    },
    board(id?: ShipId, deck?: number): boolean {
      const ship = trip.ship ?? shipAt();
      if (!ctx.rover || !whole() || solo.active || (id !== undefined && id !== ship.id) || (!trip.active && ctx.worlds.current.id !== at)) return false;
      ship.finish('inside');
      placing = true;
      try {
        aboard.put(ship, deck ?? (ship.id === 'lander' ? 0 : 2));
      } finally {
        placing = false;
      }
      return true;
    },
    takeHelm(on: boolean): void {
      trip.takeHelm(on);
    },
    anchor(id: ShipId, name: ShipAnchor): { x: number; y: number; z: number } {
      (id === 'lander' ? lander : liner).anchor(name, point);
      return { x: point.x, y: point.y, z: point.z };
    },
    end(): void {
      if (trip.active) trip.leave();
      if (solo.active) solo.abort();
    },
  };

  const api: FlightSystem & { readonly debug: unknown } = {
    get at() {
      return at;
    },
    get ship(): ShipId {
      return at === HOME_WORLD ? 'lander' : 'liner';
    },
    get stages() {
      return stages;
    },
    get built() {
      return whole();
    },
    get aboard() {
      return solo.active ? null : aboard.ship;
    },
    get busy() {
      return aboard.ship !== null || choosing || trip.active || solo.active;
    },
    get choosing() {
      return choosing;
    },
    get phase() {
      return trip.phase;
    },
    get way(): FlightWay | null {
      return trip.active ? 'ship' : solo.active ? 'rover' : null;
    },
    get helm() {
      return trip.helm;
    },
    get holding() {
      return trip.holding;
    },
    get waiting() {
      // (A trip that ended since its last frame waits for nothing.)
      return solo.active ? solo.waiting : cruiseWaits && trip.leg === 'cruise';
    },
    canFly: (to, way = 'ship') => !trip.active && !solo.active && (way === 'rover' ? to !== ctx.worlds.current.id : whole() && to !== at),
    flown: (to) => memory.sailed.has(to),
    stack: () => setCount(stages + 1, false),
    setStages: (count) => setCount(count, false),

    launch(first?: WorldId | FlightLaunchOptions, second?: FlightLaunchOptions) {
      const rover = ctx.rover;
      if (!rover || rover.stowed || !ctx.state.started || ctx.state.transit) return;
      const here = ctx.worlds.current.id;
      const named = typeof first === 'string';
      const opts = named ? second : first;
      // With no world named: what the call did when there were two, Mars from home and home from anywhere else.
      const to: WorldId = named ? first : here === HOME_WORLD ? 'mars' : HOME_WORLD;
      const way: FlightWay = opts?.way ?? 'ship';
      if (!isWorldId(to) || to === here || !api.canFly(to, way)) return;
      // Whoever calls this has answered the question, if one was open.
      choosing = false;
      if (way === 'rover') {
        // The rover's own flight, from where it stands. (It says itself when it cannot begin there.)
        solo.begin(here, to, loadOf(to));
        return;
      }
      // The ship stands where the rover is: make sure of it before boarding.
      if (at !== here) {
        settle(here);
        sayPad();
      }
      const ship = shipAt();
      // Called from somewhere else than one of its pads (a test, another system): the rooms are
      // built in this call if they are not, and the rover is stood at the helm.
      if (!onPad(ship)) {
        ship.finish('inside');
        placing = true;
        try {
          aboard.putAt(ship, 'helm', ship.id === 'lander' ? 0 : Math.PI);
        } finally {
          placing = false;
        }
        aboard.find(ship, null, false);
        wasAboard = aboard.ship;
      }
      if (ctx.activities.current) ctx.activities.cancel('Boarded the rocket');
      // The one call that builds the destination: its ground, its sky, its code and its places,
      // while the doors close and the ship climbs. The trip waits for it where it must.
      trip.begin(at, to, { skip: opts?.skip === true, tour: opts?.tour === true, brief: memory.sailed.has(to), loading: loadOf(to) });
    },

    fixedUpdate(dt) {
      // The net, first and by itself: the rover is found, and a trip puts one that is outside its ship back on a deck.
      try {
        locate();
        trip.net(dt);
      } catch (err) {
        complain('the net', err);
      }
      try {
        // Going aboard ends a run: nobody else has the rover from the step it is on a ship.
        const now = solo.active ? null : aboard.ship;
        if (now !== wasAboard) {
          if (now !== null && wasAboard === null) {
            if (ctx.activities.current) ctx.activities.cancel('Boarded the rocket');
            // The Mars ship's rooms are wanted from the moment the rover is on its lift.
            if (now === 'liner') void liner.ensure('inside');
          }
          wasAboard = now;
        }
        trip.fixedUpdate(dt);
      } catch (err) {
        fellOver(err);
      }
      try {
        aboard.fixed(dt);
      } catch (err) {
        complain('the rover aboard', err);
      }
      try {
        lander.fixedUpdate(dt);
      } catch (err) {
        complain('the lander', err);
      }
      try {
        liner.fixedUpdate(dt);
      } catch (err) {
        complain('the Mars ship', err);
      }
      try {
        solo.fixedUpdate?.(dt);
      } catch (err) {
        complain("the rover's own flight", err);
      }
    },

    update(dt, elapsed) {
      // This runs only while the game does: with the question out and no dialog holding the
      // game, nobody is going to answer it.
      if (choosing && !ctx.state.paused && !ctx.state.inputLocked) choosing = false;
      reach.tick(dt);
      try {
        trip.update(dt);
      } catch (err) {
        fellOver(err);
      }
      // `waiting`, by ship: the trip counts its patience only in a frame of the cruise that waits for the destination and for nothing else (see RULES in the header).
      const counted = trip.debug.held;
      cruiseWaits = trip.leg === 'cruise' && counted > patience;
      patience = counted;
      try {
        if (!trip.active) stand(dt);
        pads();
        showShips();
        const parked =
          whole() &&
          !trip.active &&
          !solo.active &&
          !choosing &&
          aboard.ship === null &&
          ctx.worlds.current.id === at &&
          ctx.worlds.shown === at &&
          !ctx.worlds.travelling &&
          !ctx.state.transit &&
          !ctx.state.cinematic;
        // The port's view first, the room's after it: each gives the rig's rest back once, and the
        // one that speaks last on a frame is the one whose place the rover is in.
        portview.update(parked ? shipAt() : null);
        if (aboard.view()) portview.placed();
      } catch (err) {
        complain('the ships between trips', err);
      }
      try {
        lander.update(dt, elapsed);
        liner.update(dt, elapsed);
        space.update(dt);
        effects.update(dt);
      } catch (err) {
        complain('the ships', err);
      }
      try {
        solo.update?.(dt, elapsed);
      } catch (err) {
        complain("the rover's own flight", err);
      }
      try {
        // After the rover's own flight, which is what draws a ring away in this frame.
        follow();
      } catch (err) {
        complain('the parked ship', err);
      }
    },

    dispose() {
      for (const off of unsubscribe) off();
      trip.dispose();
      solo.dispose?.();
      choosing = false;
      for (const entry of [helmPad, berthPad, watchPad]) {
        if (entry.listed !== null) ctx.interactions.remove(entry.item.id);
        entry.listed = null;
      }
      portview.dispose();
      aboard.dispose();
      reach.dispose();
      space.close();
      effects.dispose();
      for (const ship of [lander, liner]) {
        ship.dispose();
        ship.object.removeFromParent();
      }
    },

    debug,
  };
  return api;
}
