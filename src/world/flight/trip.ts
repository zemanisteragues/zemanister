/**
 * A ship's trip between two worlds, PLAYED: the rover is the visitor's own for all of it, on
 * its wheels or afloat in a ship that never moves while it climbs or lands. This file is the
 * trip's clock and its legs; what the legs are and how long is plan.ts.
 *
 * HOW A TRIP GOES. The legs of the route in order (plan.ts LEGS), each by the trip's own clock:
 *   board      the doors close. Not ended while a door waits for a rover in its way: the
 *              draught nudges it, which on its wheels is weaker than its parking brake, so
 *              one that stays there DOORS.wait seconds is stood on its pad, as the net does.
 *   countdown  three counts; the last is held (WAITS.places at most) for the places of the
 *              world left, which is about to be looked down on.
 *   ascent     `Space.open`, then every frame `Space.sink(from, h, 'up')`: the WORLD sinks
 *              and slides in the picture, the ship stays. The burn presses the rover down.
 *   away       past the swap height the burn eases to WEIGHT.afloat; at its end CUT-OFF: the
 *              push is taken off and the rover is set afloat in the same fixed step.
 *   rendezvous, dock, transfer, undock   to and from the home world only: the other ship
 *              comes in, both doors open, the rover crosses by its own hand (dock.ts), the
 *              door shuts behind it and the ship left drifts off.
 *   burn, cruise, trim, swing, turn      open space: the worlds pass (stage.ts). The cruise
 *              lasts until the destination is loaded and every place on it is built, and for
 *              as long as the visitor holds it; a load that is not done WAITS.patience after
 *              the trip was ready for it ends the trip on the pad it left.
 *   arrive     the retro burn: the rover sinks to the deck and its weight comes back; then the
 *              burn presses it, building from half way through the leg to what the landing
 *              begins with, whole for its last tenth. From the step that carries the ship over
 *              the pad `Space.sink(to, swap height, 'down')`: no ground shows yet, but the
 *              landing has the sky (the globes that world's sky lists go to their places in it).
 *   descent    `Space.sink(to, h, 'down')`: the destination's ground comes up under the ship,
 *              and the burn eases from whole to a fifth of itself at the ground. The string
 *              of satellites that passed in the retro burn is put away as it begins.
 *   touchdown  `Space.close`, the thump, 'flight:phase' touchdown and 'rocket:pad'; the doors
 *              open; then `conclude`.
 *
 * THE CARRIES (the only times a ship moves with a rover in it): `Ship.moveTo` and
 * `rover.shift` by the same vector, in one fixed step, with no world on show, each in the
 * first step of a burn that shakes the view and sounds already. From the home pad to
 * SPACE.orbit at cut-off; pad to pad, and orbit to pad, in the first step of `arrive`; a pad
 * to the orbit in the first step of the trim burn. Where the vector crosses into another
 * world's cell, `ctx.worlds.enter(id, { carried: true })` follows it in the same step.
 *
 * WHAT IS ASKED OF A FIXED STEP. The clock and the picture run in `update` (a world that
 * sinks by fixed steps would judder); what moves bodies runs in `fixedUpdate`, before the
 * rover's. So `update` ASKS (`pending`: a cut-off, a carry) and the next fixed step does it;
 * the leg goes on once it has (`acted`). Nothing is lost in a frame that runs no step.
 *
 * THE LOAD. `ctx.worlds.load(to)` is called once, by whoever begins the trip, and handed to
 * `begin`. `Reach` then asks for every place of the destination (and of the world left) by
 * `SiteHandle.ensure`, nearest its pad first, and says how far that is. A stale answer does
 * nothing: every trip has a serial number.
 *
 * EVERY ENDING IS ONE `conclude(world, how)`, each step in its own try/catch: the helm and
 * the hold let go; the dock, the draughts and the burn put away; `Space.close`; the right
 * ship stood on that world's pad, parked, the other away; the rover, if it is not in that
 * ship, placed at its helm (the one teleport; never after a landing that was flown, never
 * when the visitor left by the reset key or somebody else placed the rover: those have put
 * it somewhere already. A trip ended from outside with the rover still afloat has not, and
 * its rover is stood at the helm like one cut short); the stream given back; the world
 * shown; 'flight:phase' touchdown once, 'rocket:pad', 'flight:trip'. A failed or timed-out
 * load, an exception and a scripted skip reach it through a short curtain (`cut`: white from
 * the engines while they burn, dark with reduced motion); the reset key and a placement by
 * somebody else at once (`leave`).
 *
 * THE NET (`net`, the first thing in the flight's fixed step): a rover found outside the ship
 * it rides for longer than NET.grace is put on that ship's nearest deck; docked, one at the
 * tether's end is set on the gangway.
 *
 * RULES. No cut-scene: `state.cinematic` is never set, no 'cine:*' but 'cine:fade' is sent,
 * the rover is never stowed and is held only at the helm. Nothing here throws out of `update`
 * or `fixedUpdate` on purpose; what does is caught by the flight, which ends the trip
 * (`fail`). Nothing is allocated per frame or per step. Reckoned, not driven.
 *
 * DEBUG: through the flight's (`window.__zemanister.systems.flight.debug`): `state` (leg,
 * plan, t, pace, from, to, helm, holding, tour), `load` (reach, ready, share, sites, held),
 * `picture` (altitude, ground), `landing`, `dock`, `report`, `rate` (settable).
 */
import * as THREE from 'three';
import { HOME_WORLD, LANDER, LINER, ROCKET, WORLDS } from '../../config';
import { swapHeight, type Space } from '../../contract/space';
import type { FlightPhase, GameContext, GameEvents, Lander, Ship, ShipTrip, SiteHandle, WorldId } from '../../types';
import type { PadEffects } from '../rocket/pad-effects';
import { TUNING } from '../../vehicle/tuning';
import type { Aboard } from './aboard';
import { makeDock, type DockDebug } from './dock';
import { makeHelm, type HelmDebug, type HelmFrame } from './helm';
import {
  CUT,
  FULL,
  LEGS,
  SHAKE,
  WAITS,
  WEIGHT,
  burnHurried,
  burnOf,
  clamp01,
  climbAt,
  climbRate,
  helmLeg,
  helmable,
  landAt,
  landingOf,
  lerp,
  paced,
  phaseOf,
  planOf,
  routeOf,
  smooth,
  type LandingCurve,
  type Leg,
  type Plan,
  type Route,
} from './plan';
import { NOTE, TITLE, makeReadout, type TripLines } from './readout';
import { makeStage } from './stage';
import { betterLanding, type FlightMemory } from './store';

/** The net: seconds a rover may be found outside the ship it rides before it is put back on a deck. */
const NET = { grace: 0.2 } as const;
/** A floating rover's middle above a deck it is led along, metres. */
const HOVER = TUNING.rideHeight + 0.2;
/** Where the draught nudges a rover that stands in the Mars ship's doorway: this far inside its sill, metres. */
const INSIDE = 3.2;
/** The engines, 0 … 1: as the climb settles, past the swap, in a burn afloat, in the retro burn, and down the landing. */
const THRUST = { away: 0.8, burn: 0.7, trim: 0.6, arrive: 0.7, land: 0.55 } as const;
/** Smoke rolls out along the ground while the ship is below this, metres; the trail is laid between these two. */
const SMOKE = { near: 45, trailFrom: 4, trailTo: 150, trailSpeed: 40, burst: 0.8 } as const;
/** The doors: the share of the touchdown after which they open, and of the undock over which they shut; and how long a rover may stand in their way at boarding before it is stood on its pad, seconds. */
const DOORS = { openAt: 0.28, openFor: 0.52, shut: 0.5, wait: 3 } as const;
/** The helm lets go by itself this long after touchdown, seconds. */
const HELM_OFF = 0.6;

/* ------------------------------------------------------------------ the load */

/** How far a world is from being stood on and looked down on. One object, reused. */
export interface Reach {
  /**
   * Ask for every place of `world` (once it is loaded: nearest its pad first) and say how far
   * it is. `ready`: loaded, and every place ready or failed. `share`: 0 … 1 for a readout.
   */
  of(world: WorldId): { ready: boolean; share: number };
  /** The places of the world last asked about: how many, and how many are done. */
  readonly sites: { total: number; done: number };
  /** Tests: for `seconds` of the game's clock from now nothing is ready. */
  hold(seconds: number): void;
  /** The game's clock, for the hold. */
  tick(dt: number): void;
  dispose(): void;
}

export function makeReach(ctx: GameContext): Reach {
  const answer = { ready: false, share: 0 };
  const sites = { total: 0, done: 0 };
  /** Worlds whose places have been asked for, and how far each world's own load has got. */
  const asked = new Set<WorldId>();
  const progress: Partial<Record<WorldId, number>> = {};
  let held = 0;
  const off = ctx.events.on('world:load', ({ id, state, progress: share }) => {
    progress[id] = state === 'ready' ? 1 : state === 'failed' ? 0 : share;
  });

  /** Every place of a world, nearest its pad first. The loader builds the place asked for LAST first. */
  const ask = (world: WorldId, list: readonly SiteHandle[]): void => {
    const pad = WORLDS[world].pad;
    const far = (site: SiteHandle): number => Math.hypot(site.center[0] - pad.x, site.center[1] - pad.z) - site.radius;
    const order = list.filter((site) => site.state === 'waiting').sort((a, b) => far(a) - far(b));
    if (order.length === 0) return;
    // The nearest at once (it is begun there and then if nothing is being built), the rest from
    // the furthest in, and the nearest once more: if it was not begun, it is at the front again.
    void order[0].ensure();
    for (let i = order.length - 1; i >= 1; i--) void order[i].ensure();
    void order[0].ensure();
  };

  return {
    of(world) {
      if (!ctx.worlds.loaded(world)) {
        asked.delete(world);
        sites.total = sites.done = 0;
        answer.ready = false;
        answer.share = 0.5 * Math.min(1, progress[world] ?? 0);
        return answer;
      }
      const list = ctx.worlds.sites(world);
      if (!asked.has(world)) {
        asked.add(world);
        ask(world, list);
      }
      let done = 0;
      for (let i = 0; i < list.length; i++) if (list[i].state === 'ready' || list[i].state === 'failed') done++;
      sites.total = list.length;
      sites.done = done;
      answer.ready = done >= list.length && held <= 0;
      answer.share = answer.ready ? 1 : Math.min(0.99, list.length > 0 ? 0.5 + (0.5 * done) / list.length : 1);
      return answer;
    },
    sites,
    hold(seconds) {
      held = Math.max(0, seconds);
    },
    tick(dt) {
      if (held > 0) held = Math.max(0, held - dt);
    },
    dispose: off,
  };
}

/* ------------------------------------------------------------------ the trip */

/** What the trip asks of the flight system. */
export interface TripHost {
  readonly lander: Lander;
  readonly liner: Ship;
  readonly space: Space;
  readonly effects: PadEffects;
  readonly aboard: Aboard;
  readonly reach: Reach;
  readonly memory: FlightMemory;
  /** Keep `memory` between visits. */
  save(): void;
  /** Stand the ship that belongs there on `world`'s pad, parked and open, the other away. */
  settle(world: WorldId): void;
  /** A ship now stands on `world`'s pad for the rover: `at` follows it and 'rocket:pad' is said. */
  arrived(world: WorldId): void;
}

export interface TripOrder {
  /** Scripts only: cut to a short curtain and finish at the destination. */
  skip: boolean;
  /** The long way round: every other world passes. */
  tour: boolean;
  /** A played trip has landed there before: the shorter plan. */
  brief: boolean;
  /** `ctx.worlds.load(to)`, already begun. */
  loading: Promise<boolean>;
}

/** How a trip ends: flown to the ground, cut short at the destination, back on the pad it left, broken off where it is, or left by the visitor. */
type Ending = 'done' | 'skipped' | 'returned' | 'failed' | 'left';

/** The last ship's trip, for a check to read. */
export interface TripReport {
  from: WorldId;
  to: WorldId;
  seconds: number;
  /** A landing flown from the helm: metres off at 60 m, m/s at the ground, the mark, and the best kept for that world. -1 and '': not flown. */
  off: number;
  speed: number;
  mark: string;
  best: { off: number; speed: number } | null;
}

export interface TripDebug {
  readonly leg: Leg | null;
  readonly plan: string;
  readonly t: number;
  readonly pace: number;
  readonly from: WorldId;
  readonly to: WorldId;
  readonly tour: boolean;
  readonly altitude: number;
  readonly ground: boolean;
  readonly offX: number;
  readonly offZ: number;
  readonly reach: 'wait' | 'yes' | 'no';
  readonly ready: boolean;
  readonly share: number;
  readonly held: number;
  readonly afloat: boolean;
  readonly readout: { title: string; note: string; said: string };
  readonly stage: { route: readonly WorldId[]; passing: WorldId | null; passed: number; count: number };
  readonly landing: HelmDebug;
  readonly dock: DockDebug;
  readonly report: TripReport;
}

export interface Trip {
  /** A trip is under way (its curtain included; not the frames in which a cut trip's curtain lifts). */
  readonly active: boolean;
  readonly phase: FlightPhase | null;
  readonly leg: Leg | null;
  readonly helm: boolean;
  readonly holding: boolean;
  /** The two ships stand docked: a rover outside both is still aboard. */
  readonly docked: boolean;
  /** The ship the rover rides, and the other one while it is in play (coming in, docked, drifting off). */
  readonly ship: Ship | null;
  readonly other: Ship | null;
  /** The helm may be taken now, and the hold asked for. */
  readonly helmOffered: boolean;
  readonly watchOffered: boolean;
  /** A placement of the trip's own is being made. */
  readonly placing: boolean;
  /** Tests: the trip's clock runs this many times as fast (never through a wait). */
  rate: number;
  begin(from: WorldId, to: WorldId, order: TripOrder): void;
  /** The first thing in the flight's fixed step, after the rover has been found. */
  net(dt: number): void;
  fixedUpdate(dt: number): void;
  update(dt: number): void;
  /** Toggle between flying and exploring the cabin. */
  useHelm(): void;
  /** Take the helm (the rover is put on its pad if it is not there), or let it go. */
  takeHelm(on: boolean): void;
  /** Toggle the cruise hold from the viewing pad or the cabin. */
  useWatch(): void;
  /** The visitor left (the reset key), or somebody else placed the rover: the trip ends where the rover is, at once. */
  leave(): void;
  /** The rover was put back by its world (stranded, a fall): onto its ship's nearest deck, and the trip goes on. */
  restore(): void;
  /** Something threw: through the curtain to the pad of the world the rover is on. */
  fail(): void;
  readonly debug: TripDebug;
  dispose(): void;
}

export function makeTrip(ctx: GameContext, host: TripHost): Trip {
  const { lander, liner, space, effects, aboard, reach, memory } = host;
  const events = ctx.events;
  const readout = makeReadout(ctx);
  const stage = makeStage(ctx, space);
  const helm = makeHelm(ctx, aboard);
  const dock = makeDock(ctx, aboard);

  /** run: the legs. cut: behind the curtain of a trip cut short. settle: over, its curtain lifting. */
  type Mode = 'idle' | 'run' | 'cut' | 'settle';
  let mode: Mode = 'idle';
  let route: Route = 'across';
  let legs: readonly Leg[] = LEGS.across;
  let legAt = 0;
  let leg: Leg = 'board';
  let phase: FlightPhase | null = null;
  let plan: Plan = FULL;
  let from: WorldId = HOME_WORLD;
  let to: WorldId = HOME_WORLD;
  let tour = false;
  /** Seconds into the leg on the trip's own clock, where that stood a frame ago (the leg's first frame sees every beat at or before its clock), seconds since the doors began to close, and the test's rate. */
  let t = 0;
  let prev = -1;
  let fresh = true;
  let elapsed = 0;
  let rate = 1;
  /** The ship the rover rides, and the other one while it is in play. */
  let ship: Ship = lander;
  let other: Ship | null = null;
  let lines: TripLines | null = null;

  /** The picture: the swap height of the world under the ship, how far that world has sunk, whether it shows, and the landing's curve. */
  let hs = 200;
  let altitude = 0;
  let ground = true;
  let curve: LandingCurve | null = null;
  let thrust = 0;

  /** The load: this trip's number, what its promise said, seconds the trip has waited for it, and whether that ran out. */
  let serial = 0;
  let reached: 'wait' | 'yes' | 'no' = 'wait';
  let ready = false;
  let share = 0;
  let held = 0;
  let overdue = false;
  /** The Mars ship's rooms are built (a trip that docks waits for them). */
  let rooms = false;
  /** Seconds the count's last beat has been held for the places below; seconds the landing has waited for solid ground. */
  let placesFor = 0;
  let solidFor = 0;
  /** The stream builds round the destination's pad instead of the rover: ours to give back. */
  let focused = false;
  const padFocus = { world: HOME_WORLD as WorldId, x: 0, z: 0 };

  /** What the next fixed step is asked to do, and whether this leg's has been done. */
  let pending: 'cut' | 'trim' | 'arrive' | null = null;
  let acted = false;
  /** The rover floats (from cut-off until its weight is back); seconds into getting it back. */
  let afloat = false;
  let backFor = 0;
  /** The ship is held in open space at the visitor's wish, and for how long it has been. */
  let holding = false;
  let holdFor = 0;
  /** The draught is nudging a rover out of a doorway, and for how long the rover has stood in the doors' way at boarding; it is carrying an idle one up to the glass. */
  let nudging = false;
  let blockedFor = 0;
  let lifting = false;
  let outsideFor = 0;
  let placing = false;
  /** 'flight:phase' touchdown has been said for this trip. */
  let landed = false;

  /** A trip cut short: how it ends, its clock, the ground round the far pad (0 not asked, 1 building, 2 there), and its curtain. */
  let ending: Ending = 'skipped';
  let cutClock = 0;
  let round: 0 | 1 | 2 = 0;
  let settleFrames = 0;
  let settleClock = 0;
  let settled = false;
  let curtain = false;

  const report: TripReport = { from: HOME_WORLD, to: HOME_WORLD, seconds: 0, off: -1, speed: -1, mark: '', best: null };
  const boards: ShipTrip = { from: HOME_WORLD, to: HOME_WORLD, route: [], leg: 0, seconds: -1, words: '', inView: '' };

  const point = new THREE.Vector3();
  const nozzle = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const landerAt = new THREE.Vector3();
  const linerAt = new THREE.Vector3();
  /** The draught's own waypoints: one for a nudge out of a doorway, three for the way up to the glass. */
  const nudge = [new THREE.Vector3()];
  const wayUp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  // Rewritten every frame, so that smoke, the roar and the curtain allocate nothing.
  const rolling = { color: '', strength: 0 };
  const trailing = { strength: 0, velocity, ground: 0 };
  const roar = { tone: 0 };
  const fadeOrder: GameEvents['cine:fade'] = { opacity: 0, seconds: 0, color: 'black' };
  const helmFrame: HelmFrame = { ship: lander, world: HOME_WORLD, leg: 'up', paced: false, sliding: false, altitude: 0, hs: 200, plan: FULL };

  /* ------------------------------------------------------------- helpers */

  const gravityOf = (world: WorldId): number => Math.abs(WORLDS[world].gravity);
  /** True on the one frame the leg's clock crosses `at`. */
  const hit = (at: number): boolean => prev < at && t >= at;

  const fade = (opacity: number, seconds: number, color: 'black' | 'white' = 'black'): void => {
    fadeOrder.opacity = opacity;
    fadeOrder.seconds = seconds;
    fadeOrder.color = color;
    events.emit('cine:fade', fadeOrder);
  };

  const engines = (level: number, vacuum: number): void => {
    thrust = level;
    ship.setThrust(level, vacuum);
    if (level > 0.01) {
      roar.tone = 0.35 + 0.65 * Math.min(1, level);
      ctx.audio?.loop('thrust', 0.25 + 0.75 * Math.min(1, level), roar);
    }
  };

  /** Smoke for a ship `altitude` above the ground in the picture; `speed`: how fast it climbs, m/s. */
  const smoke = (dust: string, level: number, speed: number, dt: number): void => {
    const near = 1 - smooth(altitude / SMOKE.near);
    if (near > 0.01) {
      point.set(ship.position.x, -altitude, ship.position.z);
      rolling.color = dust;
      rolling.strength = level * near;
      effects.stream(point, dt, rolling);
    }
    if (altitude > SMOKE.trailFrom && altitude < SMOKE.trailTo) {
      // The ship stands still and the world leaves: what it lays is left behind downward.
      velocity.set(0, -Math.min(SMOKE.trailSpeed, Math.max(0, speed)), 0);
      trailing.strength = level;
      trailing.ground = -altitude;
      effects.trail(ship.anchor('nozzles', nozzle), dt, trailing);
    }
  };

  const burst = (world: WorldId): void => {
    point.set(ship.position.x, 0, ship.position.z);
    effects.burst(point, { color: WORLDS[world].dust, strength: SMOKE.burst });
  };

  /** The burn of a climb or a landing over `world`, m/s²: a quarter more at a hurried pace. */
  const burnFor = (world: WorldId): number => {
    const g = gravityOf(world);
    return helm.pace > WEIGHT.hurry.above ? burnHurried(g) : burnOf(g);
  };

  /** The rover feels a share of the picture's sideways acceleration. */
  const feelSurge = (dt: number): void => {
    const surge = space.surge;
    let x = surge.x * WEIGHT.surge.share;
    let z = surge.z * WEIGHT.surge.share;
    const size = Math.hypot(x, z);
    if (size > WEIGHT.surge.max) {
      x *= WEIGHT.surge.max / size;
      z *= WEIGHT.surge.max / size;
    }
    aboard.surge(x, z);
    // A rover that stands still is held against a push this small by its parking brake, and one held at the helm samples none: the view shakes with the slide, so that it is felt either way.
    aboard.shake(SHAKE.surge * Math.min(size, WEIGHT.surge.max) * dt);
  };

  /** Once the world left is out of the picture and the destination is loaded: the stream builds round its pad. */
  const focus = (): void => {
    if (focused || ground || reached !== 'yes' || ctx.worlds.current.id === to) return;
    const pad = ROCKET.pads[to];
    padFocus.world = to;
    padFocus.x = pad.x;
    padFocus.z = pad.z;
    ctx.stream.setFocus(padFocus);
    focused = true;
  };

  const releaseFocus = (): void => {
    if (!focused) return;
    focused = false;
    ctx.stream.setFocus(null);
  };

  /** How far the destination is: asked every frame of a trip. */
  const measure = (): void => {
    const answer = reach.of(to);
    ready = reached === 'yes' && answer.ready;
    share = reached === 'no' ? 0 : answer.share;
  };

  const releaseLead = (): void => {
    if (!nudging && !lifting) return;
    nudging = lifting = false;
    aboard.release();
  };

  /** The draught towards the inside of the ship the rover rides: for a rover in a doorway a door waits for. */
  const nudgeIn = (on: boolean): void => {
    if (on === nudging) return;
    nudging = on;
    if (!on) {
      aboard.release();
      return;
    }
    if (ship.id === 'lander') {
      ship.anchor('helm', nudge[0]);
    } else {
      ship.anchor('sill', nudge[0]);
      nudge[0].z -= INSIDE;
    }
    nudge[0].y += HOVER;
    aboard.lead(nudge, 1);
  };

  /** A rover is in the way of a door of the ship it rides: in the doorway, on the ramp or the gangway, or not in that ship. */
  const inTheWay = (): boolean => aboard.portal || aboard.deck < 0 || aboard.ship !== ship.id;

  /** Move a ship with the rover in it, by one vector, in this fixed step. */
  const carry = (target: Ship, x: number, y: number, z: number): void => {
    const dx = x - target.position.x;
    const dy = y - target.position.y;
    const dz = z - target.position.z;
    target.moveTo(x, y, z);
    ctx.rover.shift(dx, dy, dz);
  };

  /** What `update` asked of this fixed step. */
  const perform = (act: 'cut' | 'trim' | 'arrive'): void => {
    const audio = ctx.audio;
    if (act === 'cut') {
      // Cut-off: the push off and the float on in the same step (never an upward push on wheels).
      aboard.burnOff();
      aboard.float(true);
      afloat = true;
      audio?.play('cutoff');
      // From the home pad the lander is carried up to where the two ships dock.
      if (route === 'out') {
        dock.places(landerAt, linerAt);
        carry(ship, landerAt.x, landerAt.y, landerAt.z);
      }
      return;
    }
    if (act === 'trim') {
      // The short burn that brings the home world in: the Mars ship is carried over its pad, to where the lander will meet it.
      dock.places(landerAt, linerAt);
      carry(ship, linerAt.x, linerAt.y, linerAt.z);
      if (ctx.worlds.current.id !== to) ctx.worlds.enter(to, { carried: true });
      audio?.play('ignite', { volume: 0.6 });
      aboard.shake(SHAKE.ignite * 0.6);
      return;
    }
    // The retro burn: the ship is carried to the destination's pad, where the world will come up under it.
    const pad = ROCKET.pads[to];
    carry(ship, pad.x, 0, pad.z);
    if (ctx.worlds.current.id !== to) ctx.worlds.enter(to, { carried: true });
    // The stream follows the rover again: it stands over the pad now.
    releaseFocus();
    audio?.play('ignite');
    aboard.shake(SHAKE.ignite);
  };

  /** What the boards aboard show: told when a word or the whole second changes. */
  const tellBoards = (): void => {
    const second = Math.floor(elapsed);
    const passing = stage.passing;
    const inView = passing ? WORLDS[passing].name : phase === 'space' ? WORLDS[to].name : '';
    const index = afloat || leg === 'arrive' || leg === 'descent' || leg === 'touchdown' ? stage.ahead : 0;
    if (second === boards.seconds && readout.title === boards.words && inView === boards.inView && index === boards.leg) return;
    boards.seconds = second;
    boards.words = readout.title;
    boards.inView = inView;
    boards.leg = index;
    ship.setTrip(boards);
    other?.setTrip(boards);
  };

  /* ------------------------------------------------------------- the legs */

  /** Begin a leg: what happens once, at its start. */
  const enter = (next: Leg): void => {
    leg = next;
    t = 0;
    prev = -1;
    fresh = true;
    acted = false;
    releaseLead();
    const audio = ctx.audio;
    switch (next) {
      case 'board':
        blockedFor = 0;
        ship.setParked(false);
        ship.setShown(true, true);
        audio?.play('hatch', { at: ship.anchor('sill', point) });
        break;
      case 'countdown':
        placesFor = 0;
        break;
      case 'ascent':
        // Off the pad: the worlds are between owners, and what the wheels laid stays behind.
        space.open();
        ctx.rover?.clearTracks();
        audio?.play('ignite');
        burst(from);
        aboard.shake(SHAKE.ignite);
        ship.setPose?.('climb');
        break;
      case 'away':
        effects.clear();
        ship.set('legs', 0);
        ship.setGround(-1e5);
        stage.enter('away');
        break;
      case 'rendezvous': {
        // The other ship comes in: drawn, lit, not solid until it stands at the dock.
        const coming = route === 'out' ? liner : lander;
        other = coming;
        coming.setParked(false);
        coming.setSolid(false);
        coming.setShown(true, false);
        coming.setLights(true);
        coming.setThrust(0, 1);
        coming.setLean(0, 0);
        coming.set('legs', 0);
        if (coming.id === 'liner') {
          coming.set('cargo', 0);
          coming.set('gangway', 1);
          coming.setPose?.('climb');
        } else {
          coming.set('ramp', 0);
          coming.set('mate', 0);
        }
        coming.moveTo(dock.approach(route, 0, point).x, point.y, point.z);
        break;
      }
      case 'dock': {
        // At the place, to the millimetre; then solid, a knock, and the doors.
        dock.places(landerAt, linerAt);
        if (other) {
          const at = other.id === 'lander' ? landerAt : linerAt;
          other.moveTo(at.x, at.y, at.z);
          other.setSolid(true);
          other.setShown(true, true);
        }
        liner.set('gangway', 1);
        helm.release();
        audio?.play('latch');
        audio?.play('hatch');
        aboard.shake(SHAKE.latch);
        dock.open(route, lander, liner, plan);
        break;
      }
      case 'undock':
        audio?.play('hatch');
        break;
      case 'burn':
        stage.enter('burn');
        audio?.play('ignite', { volume: 0.7 });
        aboard.shake(SHAKE.ignite * 0.7);
        break;
      case 'cruise':
        held = 0;
        stage.enter('cruise');
        break;
      case 'trim':
        pending = 'trim';
        break;
      case 'swing':
        stage.enter('swing');
        break;
      case 'turn':
        stage.enter('turn');
        break;
      case 'arrive':
        // From here the picture is the destination's: its swap height, its pad, its gravity.
        hs = swapHeight(WORLDS[to].radius);
        altitude = hs;
        backFor = 0;
        solidFor = 0;
        pending = 'arrive';
        ship.setPose?.('brake');
        stage.enter('arrive');
        break;
      case 'descent':
        curve = landingOf(hs, plan.descent);
        helm.beginLanding(to);
        // The string of satellites has passed with the retro burn: its pass ends here, before the ground comes up. (No
        // leg of the landing stages anything, so nobody else would end it: left on, it was hidden by its own rule the
        // moment a world showed, but still counted as flying its line, 279 m past the rim of Mars, all the way down.)
        space.convoy(null);
        break;
      case 'touchdown': {
        // Down. The world is the visitor's again: the sky, the sounds and the map follow.
        const flown = helm.endLanding();
        space.close();
        if (ctx.worlds.shown !== to) ctx.worlds.show(to);
        altitude = 0;
        ground = true;
        engines(THRUST.land, 0);
        ship.setGround(0);
        effects.setGround(0);
        ship.setLean(0, 0);
        ship.set('legs', 1);
        ship.setPose?.('touchdown');
        aboard.burnOff();
        burst(to);
        audio?.play('cutoff');
        audio?.play('land', { volume: 1, rate: flown?.hard ? 0.5 : 0.6 });
        aboard.shake(flown?.hard ? SHAKE.hard : SHAKE.land);
        releaseFocus();
        // A played trip has landed here: the next one is the shorter one. A landing that was flown is kept if it is the best.
        memory.sailed.add(to);
        if (flown) {
          if (betterLanding(flown.landing, memory.landings[to])) memory.landings[to] = flown.landing;
          report.off = flown.landing.off;
          report.speed = flown.landing.speed;
          report.mark = flown.mark;
          events.emit('ui:notice', { text: `Landing: ${flown.mark}.` });
        }
        report.best = memory.landings[to] ?? null;
        report.seconds = elapsed;
        host.save();
        break;
      }
      default:
        break;
    }
    const said = phaseOf(next);
    if (said !== phase) {
      phase = said;
      if (said === 'touchdown') landed = true;
      events.emit('flight:phase', { phase: said, from, to });
      // 'rocket:pad' follows 'touchdown': the ship stands on the new pad from here.
      if (said === 'touchdown') host.arrived(to);
    }
  };

  const advance = (): void => {
    legAt++;
    enter(legs[legAt]);
  };

  /** One frame of the leg that is on. `dt`: the game's seconds; `step`: the trip's own (the helm's pace, the test's rate). */
  const run = (dt: number, step: number): void => {
    const say = lines ? lines.say : null;
    if (!say || !lines) return;
    const loading = ready ? NOTE.none : lines.loading[Math.round(clamp01(share) * 100)];
    prev = fresh ? -1 : t;
    fresh = false;
    switch (leg) {
      case 'board': {
        // The doors do not begin, and do not go on, with a rover in their way: the leg waits.
        const blocked = inTheWay();
        if (!blocked) t += dt;
        const shut = smooth(t / plan.board);
        if (ship.id === 'lander') {
          ship.set('ramp', 1 - shut);
        } else {
          ship.set('gangway', 1 - shut);
          ship.set('cargo', 1 - smooth((t - 0.25 * plan.board) / (0.75 * plan.board)));
        }
        readout.words(TITLE.doors, loading, say.board);
        readout.bound(-1);
        if (t >= plan.board && !blocked) advance();
        break;
      }

      case 'countdown': {
        const beats = 3 * plan.tick;
        t = Math.min(beats, t + step);
        for (let count = 0; count < 3; count++) if (hit(count * plan.tick)) ctx.audio?.play('countdown');
        let note: string = helm.active ? loading : NOTE.helm;
        if (t >= beats) {
          // The last beat holds for the places of the world about to be looked down on.
          if (reach.of(from).ready || placesFor >= WAITS.places) {
            advance();
            break;
          }
          placesFor += dt;
          note = NOTE.places;
        }
        readout.words(TITLE.count[Math.min(2, Math.floor(t / plan.tick))], note, say.countdown);
        readout.bound(-1);
        break;
      }

      case 'ascent': {
        t += step;
        const u = clamp01(t / plan.ascent);
        altitude = climbAt(u, hs);
        ground = space.sink(from, altitude, 'up', helm.offX, helm.offZ);
        const level = smooth(t / 0.7) * (1 - 0.2 * smooth((t - 3) / 3));
        engines(level * helm.flame, smooth((altitude - 110) / 170));
        ship.setGround(-altitude);
        effects.setGround(-altitude);
        ship.set('legs', 1 - smooth((altitude - 18) / 50));
        smoke(WORLDS[from].dust, level, climbRate(u, hs, plan.ascent), dt);
        aboard.shake(SHAKE.thrust * level * dt * lerp(1, SHAKE.thin, altitude / hs));
        aboard.burn(burnFor(from), false);
        feelSurge(dt);
        const g = gravityOf(from);
        readout.words(TITLE.climb, loading, say.ascent);
        readout.height(altitude, (g + aboard.push) / g);
        if (t >= plan.ascent) advance();
        break;
      }

      case 'away': {
        t = Math.min(plan.away, t + step);
        const u = t / plan.away;
        altitude = hs;
        ground = false;
        stage.frame('away', u, step, share);
        if (!acted) {
          engines(THRUST.away * helm.flame, 1);
          aboard.shake(SHAKE.thrust * THRUST.away * dt * SHAKE.thin);
          // Past the swap the burn eases off, until the engines cut.
          aboard.burn(lerp(burnOf(gravityOf(from)), WEIGHT.afloat, smooth(u * 2)), false);
          aboard.surge(0, 0);
          if (t >= plan.away) pending = 'cut';
        } else {
          engines(0, 1);
          advance();
          break;
        }
        readout.words(TITLE.space, route === 'out' ? NOTE.shipAhead : loading, say.away);
        if (helm.active) readout.pace(share, helm.pace);
        else readout.bound(share);
        break;
      }

      case 'rendezvous': {
        t = Math.min(plan.rendezvous, t + step);
        const u = t / plan.rendezvous;
        const coming = other;
        if (coming) {
          dock.approach(route, u, point);
          coming.moveTo(point.x, point.y, point.z);
        }
        // Coming to the home world the Mars ship puts its lift out as the gangway while the lander comes up.
        if (route === 'home') liner.set('gangway', smooth(u * 2));
        stage.frame('rendezvous', u, step, share);
        const waiting = t >= plan.rendezvous && !rooms;
        readout.words(TITLE.space, waiting ? NOTE.rooms : route === 'out' ? NOTE.shipAhead : NOTE.landerAhead, say.rendezvous);
        if (helm.active) readout.pace(share, helm.pace);
        else readout.bound(share);
        if (t >= plan.rendezvous && rooms) advance();
        break;
      }

      case 'dock': {
        t += dt;
        const open = smooth(t / (0.7 * plan.dock));
        lander.set('mate', open);
        liner.set('cargo', open);
        stage.frame('dock', 1, dt, share);
        readout.words(TITLE.docked, NOTE.none, say.cross);
        readout.bound(share);
        if (t >= plan.dock) advance();
        break;
      }

      case 'transfer': {
        t += dt;
        stage.frame('transfer', 1, dt, share);
        const left = dock.left;
        readout.words(
          TITLE.docked,
          left >= 0 ? readout.tether(left) : dock.drawing ? NOTE.drawn : route === 'out' ? NOTE.crossOut : NOTE.crossHome,
          dock.drawing ? say.drawn : say.cross,
        );
        readout.bound(share);
        if (dock.crossed) {
          // The rover is in the other ship: that is the one it rides from here.
          dock.close();
          const behind = ship;
          if (other) ship = other;
          other = behind;
          advance();
        }
        break;
      }

      case 'undock': {
        // The door shuts behind the rover (and waits for one that is in its way); then the ship left drifts off.
        const blocked = inTheWay();
        if (!blocked) t = Math.min(plan.undock, t + step);
        const u = t / plan.undock;
        const shut = smooth(u / DOORS.shut);
        lander.set('mate', 1 - shut);
        liner.set('cargo', 1 - shut);
        const off = clamp01((u - DOORS.shut) / (1 - DOORS.shut));
        if (other && shut >= 1) {
          other.setSolid(false);
          dock.drift(route, off, point);
          other.moveTo(point.x, point.y, point.z);
        }
        if (route === 'out') liner.set('gangway', 1 - smooth(off));
        stage.frame('undock', 1, step, share);
        readout.words(TITLE.space, loading, say.cruise);
        readout.bound(share);
        if (t >= plan.undock && !blocked) {
          if (other) {
            other.setShown(false, false);
            other.setLights(false);
            other.setTrip(null);
            other = null;
          }
          advance();
        }
        break;
      }

      case 'burn': {
        t += step;
        const u = clamp01(t / plan.burn);
        stage.frame('burn', u, step, share);
        engines(THRUST.burn * smooth(t / 0.5) * (1 - smooth((t - (plan.burn - 0.5)) / 0.5)) * helm.flame, 1);
        aboard.shake(SHAKE.thrust * thrust * dt * SHAKE.thin);
        // Afloat, the burn sinks the rover (and what lies loose) to the deck; then all float again.
        aboard.burn(WEIGHT.afloat, true);
        readout.words(TITLE.space, loading, say.cruise);
        if (helm.active) readout.pace(share, helm.pace);
        else readout.bound(share);
        if (t >= plan.burn) {
          aboard.burn(0, true);
          engines(0, 1);
          ctx.audio?.play('cutoff');
          advance();
        }
        break;
      }

      case 'cruise': {
        // A hold lets go by itself WAITS.hold after it was taken or after the last control was touched, whichever is later (using the pad is no control).
        if (holding) {
          holdFor += dt;
          if (Math.min(aboard.idle, holdFor) >= WAITS.hold) holding = false;
        }
        if (!holding) t += step;
        const passed = stage.pass(holding ? dt : step, aboard.glass, holding);
        stage.frame('cruise', clamp01(t / plan.cruise), step, share);
        focus();
        // (How far the destination is built stands in the cell, beside its name.)
        if (holding) readout.words(TITLE.holding, NOTE.hold, say.holding);
        else readout.words(TITLE.space, helm.active ? NOTE.none : NOTE.windows, say.cruise);
        if (helm.active) readout.pace(share, helm.pace);
        else readout.bound(share);
        if (t >= plan.cruise && passed && !holding) {
          if (ready) {
            advance();
          } else {
            // Ready for the destination, and it is not there yet: this is the wait that may run out.
            held += dt;
            if (held > WAITS.patience) {
              overdue = true;
              cut('returned');
            }
          }
        }
        break;
      }

      case 'trim': {
        if (acted) t += step;
        stage.frame('trim', clamp01(t / plan.trim), step, share);
        engines(THRUST.trim * helm.flame, 1);
        aboard.burn(WEIGHT.afloat, true);
        readout.words(TITLE.space, NOTE.none, say.cruise);
        readout.bound(share);
        if (t >= plan.trim) {
          aboard.burn(0, true);
          engines(0, 1);
          ctx.audio?.play('cutoff');
          advance();
        }
        break;
      }

      case 'swing':
      case 'turn': {
        t += step;
        stage.frame(leg, clamp01(t / plan.turn), step, share);
        readout.words(TITLE.space, NOTE.none, say.cruise);
        if (helm.active) readout.pace(share, helm.pace);
        else readout.bound(share);
        if (t >= plan.turn) advance();
        break;
      }

      case 'arrive': {
        // (The leg's clock starts with the step that carries the ship over the pad.)
        if (acted) t = Math.min(plan.arrive, t + step);
        const u = t / plan.arrive;
        altitude = hs;
        // The landing has the sky from the step that carried the ship over the pad: every globe the destination's own
        // sky lists goes to its place in that sky while the burn lasts (a swing there can take a second and a half,
        // and the looks begin to blend a second into the descent, sooner when it is hurried). At the swap height no
        // ground shows and nothing is moved; the destination's own globe stays where the stage hangs it.
        if (acted) space.sink(to, hs, 'down');
        stage.frame('arrive', u, step, 1);
        engines(THRUST.arrive * smooth(t / 0.7) * helm.flame, 1);
        aboard.shake(SHAKE.thrust * thrust * dt * SHAKE.thin);
        ship.set('legs', smooth(u / 0.6));
        // On its wheels again, the retro burn presses the rover: between WEIGHT.builds.from and .to of the leg it
        // comes to what the landing begins with, and is whole for the leg's last tenth, so that the landing's burn
        // is whole at its first frame and eases from there. (A push follows what is asked at WEIGHT.response a
        // second: asked for only as the landing began, it had eased off before it was ever whole, 12.1 of Mars's
        // 13.8 m/s² at its most.)
        if (acted && !afloat) aboard.burn(burnFor(to) * smooth((u - WEIGHT.builds.from) / (WEIGHT.builds.to - WEIGHT.builds.from)), false);
        readout.words(TITLE.landing, afloat ? NOTE.none : NOTE.weight, say.arrive);
        if (helm.active) readout.pace(-1, helm.pace);
        else readout.bound(-1);
        if (t >= plan.arrive && acted && !afloat) {
          // The landing begins on solid ground: the cells under the pad are built round the rover, which stands over it now.
          const pad = ROCKET.pads[to];
          if (ctx.stream.solid(pad.x, pad.z) || solidFor >= WAITS.solid) advance();
          else solidFor += dt;
        }
        break;
      }

      case 'descent': {
        if (!curve) break;
        t += step;
        altitude = landAt(t, curve);
        ground = space.sink(to, altitude, 'down', helm.offX, helm.offZ);
        const down = 1 - altitude / hs;
        const level = THRUST.land + (1 - THRUST.land) * smooth((down - 0.2) / 0.5);
        engines(level * helm.flame, smooth((altitude - 110) / 170));
        ship.setGround(-altitude);
        effects.setGround(-altitude);
        ship.set('legs', 1);
        smoke(WORLDS[to].dust, level, 0, dt);
        aboard.shake(SHAKE.thrust * level * dt * lerp(1, SHAKE.thin, altitude / hs));
        // Pressed down by the burn, easing to a fifth of it at the ground.
        aboard.burn(burnFor(to) * lerp(WEIGHT.landed, 1, altitude / hs), false);
        feelSurge(dt);
        const g = gravityOf(to);
        readout.words(TITLE.landing, helm.guiding ? NOTE.guide : NOTE.none, say.descent);
        readout.height(altitude, (g + aboard.push) / g);
        if (altitude <= 0) advance();
        break;
      }

      case 'touchdown': {
        t += dt;
        const u = t / plan.touchdown;
        engines(THRUST.land * (1 - smooth(t / 0.6)), 0);
        if (hit(DOORS.openAt * plan.touchdown)) ctx.audio?.play('hatch', { at: ship.anchor('sill', point) });
        const open = smooth((u - DOORS.openAt) / DOORS.openFor);
        if (ship.id === 'lander') {
          ship.set('ramp', open);
        } else {
          ship.set('cargo', open);
          ship.set('gangway', open);
        }
        if (helm.active && t >= HELM_OFF) helm.release();
        readout.words(TITLE.down, NOTE.none, say.touchdown);
        readout.bound(-1);
        if (t >= plan.touchdown) finish(to, 'done');
        break;
      }
    }
  };

  /* -------------------------------------------------------------- endings */

  /** One step of `conclude`: whatever goes wrong in it, the steps after it still run. */
  const attempt = (what: string, step: () => void): void => {
    try {
      step();
    } catch (err) {
      console.error(`[zemanister] flight: could not ${what}`, err);
    }
  };

  // The steps of `conclude`, made once: they read `endWorld` and `endHow`.
  let endWorld: WorldId = HOME_WORLD;
  let endHow: Ending = 'done';
  const endSteps: readonly (readonly [string, () => void])[] = [
    [
      'let the helm and the hold go',
      () => {
        holding = false;
        helm.release();
        helm.reset();
      },
    ],
    [
      'put the dock, the draught and the burn away',
      () => {
        dock.close();
        nudging = lifting = false;
        aboard.release();
        aboard.burnOff();
        pending = null;
      },
    ],
    [
      'give the sky back',
      () => {
        stage.end();
        space.close();
        // (After a landing the dust of the touchdown is still rolling out: it stays.)
        if (endHow !== 'done') effects.clear();
      },
    ],
    [
      'stand the ship on its pad',
      () => {
        lander.setTrip(null);
        liner.setTrip(null);
        host.settle(endWorld);
      },
    ],
    [
      'see to the rover',
      () => {
        const rover = ctx.rover;
        // A visitor who left has been placed already (the reset key, somebody else's placement:
        // the float ended there). One still afloat was ended from outside with no placement
        // (`debug.end()`, `dispose`): its ship has just gone to the pad, and it is stood at the
        // helm like the rover of any trip cut short, not left adrift where the ship was.
        if (!rover || (endHow === 'left' && !rover.weightless)) return;
        if (endHow !== 'done') {
          // A trip cut short: the rover belongs at the helm of the ship on that pad, on its wheels.
          const target = endWorld === HOME_WORLD ? lander : liner;
          if (rover.weightless || target.locate(rover.position) === null) {
            target.finish('inside');
            placing = true;
            try {
              aboard.putAt(target, 'helm', target.id === 'lander' ? 0 : Math.PI);
            } finally {
              placing = false;
            }
          }
        }
        // (A placement has ended the float already; after a landing it ended at the retro burn.)
        if (rover.weightless) rover.setWeightless(null);
        afloat = false;
      },
    ],
    [
      // After the rover is where it ends: the stream follows it again from there, and draws all it holds.
      'give the stream back',
      () => {
        releaseFocus();
        ctx.stream.setShare(1);
      },
    ],
    [
      'show the world',
      () => {
        if (ctx.worlds.shown !== endWorld) ctx.worlds.show(endWorld);
      },
    ],
    [
      'say where the ship stands',
      () => {
        readout.clear();
        if (!landed) {
          landed = true;
          events.emit('flight:phase', { phase: 'touchdown', from, to: endWorld });
        }
        phase = null;
        // (A trip flown to the ground has said so at touchdown; saying it again changes nothing.)
        host.arrived(endWorld);
        events.emit('flight:trip', { way: 'ship', from, to, active: false, arrived: ctx.worlds.current.id === to });
      },
    ],
  ];

  /** Everything in its exact final state, with the ship (and, unless the visitor left, the rover) on `world`. */
  const conclude = (world: WorldId, how: Ending): void => {
    endWorld = world;
    endHow = how;
    // (Whatever of this trip is still to resolve is nobody's from here.)
    serial++;
    for (const [what, step] of endSteps) attempt(what, step);
  };

  /** End with no curtain: a landing flown to the ground, or the visitor gone. */
  function finish(world: WorldId, how: Ending): void {
    conclude(world, how);
    if (curtain) {
      curtain = false;
      fade(0, CUT.lift);
    }
    mode = 'idle';
  }

  /** Draw the curtain and end behind it: at the destination (a skip), on the pad the ship left (its destination cannot be reached), or where the rover is. */
  function cut(how: 'skipped' | 'returned' | 'failed'): void {
    if (mode !== 'run') return;
    mode = 'cut';
    ending = how;
    cutClock = 0;
    round = 0;
    holding = false;
    helm.release();
    readout.clear();
    curtain = true;
    // White from the engines while they burn; else dark, and always dark with reduced motion (no white on the curtain there).
    fade(1, CUT.fade, thrust > 0.05 && !ctx.reducedMotion ? 'white' : 'black');
  }

  /** A trip that was cut to its destination may land there: the world is loaded, its port built and the ground round the pad there. */
  const farPadReady = (): boolean => {
    if (reached !== 'yes') return false;
    if (round === 0) {
      round = 1;
      const pad = ROCKET.pads[to];
      padFocus.world = to;
      padFocus.x = pad.x;
      padFocus.z = pad.z;
      ctx.stream.setFocus(padFocus);
      focused = true;
      const trip = serial;
      const done = (): void => {
        if (trip === serial && round === 1) round = 2;
      };
      const port = ctx.worlds.site(WORLDS[to].port);
      Promise.all([ctx.stream.warm(), port ? port.ensure() : true]).then(done, done);
      return false;
    }
    return round === 2;
  };

  /* ----------------------------------------------------------------- api */

  const trip: Trip = {
    get active() {
      return mode === 'run' || mode === 'cut';
    },
    get phase() {
      return mode === 'run' || mode === 'cut' ? phase : null;
    },
    get leg() {
      return mode === 'run' ? leg : null;
    },
    get helm() {
      return helm.active;
    },
    get holding() {
      return holding;
    },
    get docked() {
      return dock.docked;
    },
    get ship() {
      return mode === 'run' || mode === 'cut' ? ship : null;
    },
    get other() {
      return mode === 'run' ? other : null;
    },
    get helmOffered() {
      return mode === 'run' && helmable(leg);
    },
    get watchOffered() {
      return mode === 'run' && leg === 'cruise';
    },
    get placing() {
      return placing;
    },
    get rate() {
      return rate;
    },
    set rate(value: number) {
      rate = Number.isFinite(value) && value > 0 ? value : 1;
    },

    begin(origin, destination, order) {
      if (mode === 'run' || mode === 'cut') return;
      if (mode === 'settle' && curtain) {
        curtain = false;
        fade(0, 0);
      }
      from = origin;
      to = destination;
      route = routeOf(from, to);
      legs = LEGS[route];
      legAt = 0;
      plan = planOf(ctx.reducedMotion, order.brief);
      tour = order.tour;
      ship = from === HOME_WORLD ? lander : liner;
      other = null;
      hs = swapHeight(WORLDS[from].radius);
      altitude = 0;
      ground = true;
      curve = null;
      thrust = 0;
      elapsed = 0;
      held = 0;
      overdue = false;
      ready = false;
      share = 0;
      placesFor = 0;
      solidFor = 0;
      focused = false;
      pending = null;
      acted = false;
      afloat = false;
      backFor = 0;
      holding = false;
      holdFor = 0;
      nudging = lifting = false;
      blockedFor = 0;
      outsideFor = 0;
      landed = false;
      round = 0;
      phase = null;
      report.from = from;
      report.to = to;
      report.seconds = 0;
      report.off = report.speed = -1;
      report.mark = '';
      report.best = memory.landings[to] ?? null;
      helm.reset();
      lines = readout.begin(route, from, to, ship.id);
      stage.begin(route, from, to, plan, tour);
      boards.from = from;
      boards.to = to;
      boards.route = stage.route;
      boards.leg = 0;
      boards.seconds = -1;
      boards.words = '';
      boards.inView = '';

      // The destination: built already, or on its way. A load never rejects; should one, it has failed.
      const number = ++serial;
      reached = ctx.worlds.loaded(to) ? 'yes' : 'wait';
      const loaded = (ok: boolean): void => {
        if (number === serial) reached = ok ? 'yes' : 'no';
      };
      order.loading.then(loaded, () => loaded(false));
      // A trip that docks wants the Mars ship's rooms: asked for at the answer, waited for at the rendezvous.
      rooms = route !== 'out';
      if (route === 'out') {
        const built = (): void => {
          if (number === serial) rooms = true;
        };
        liner.ensure('inside').then(built, built);
      }
      // The world about to be looked down on: every place of it is asked for now.
      reach.of(from);

      mode = 'run';
      events.emit('flight:trip', { way: 'ship', from, to, active: true, arrived: false });
      enter('board');
      if (order.skip) cut('skipped');
    },

    net(dt) {
      const rover = ctx.rover;
      if (mode !== 'run' || !rover || rover.stowed) return;
      if (dock.docked) {
        // Outside on the tether is aboard; at its end the rover is set back on the gangway.
        outsideFor = 0;
        if (dock.far) {
          placing = true;
          try {
            dock.fetch();
          } finally {
            placing = false;
          }
        }
        return;
      }
      // (Down, with the doors opening, a rover that drives out has arrived.)
      if (aboard.ship === ship.id || leg === 'touchdown') {
        outsideFor = 0;
        return;
      }
      outsideFor += dt;
      if (outsideFor < NET.grace) return;
      outsideFor = 0;
      placing = true;
      try {
        aboard.put(ship, aboard.nearestDeck(ship, rover.position.y));
      } finally {
        placing = false;
      }
    },

    fixedUpdate(dt) {
      const rover = ctx.rover;
      if (mode !== 'run' || !rover) return;
      if (pending) {
        const act = pending;
        pending = null;
        perform(act);
        acted = true;
      }
      // A placement ends the float: whoever was put back on a deck in open space floats again.
      if (afloat && !rover.weightless) aboard.float(true);

      switch (leg) {
        case 'board': {
          const blocked = inTheWay() && aboard.ship !== null;
          nudgeIn(blocked);
          // Boarding, the rover is on its wheels, where the draught is weaker than its parking brake: one that
          // stays in the doors' way is stood on its pad, as the net stands one that is outside. Reckoned, not driven.
          blockedFor = blocked ? blockedFor + dt : 0;
          if (blockedFor >= DOORS.wait) {
            blockedFor = 0;
            placing = true;
            try {
              aboard.put(ship, ship.id === 'lander' ? 0 : aboard.nearestDeck(ship, rover.position.y));
            } finally {
              placing = false;
            }
          }
          break;
        }
        case 'undock':
          nudgeIn(inTheWay() && aboard.ship !== null);
          break;
        case 'transfer':
          dock.fixed(dt);
          break;
        case 'cruise': {
          // A rover nobody steers is carried up the well to the crew deck's glass and turned south; any control ends it.
          if (lifting && (aboard.idle < dt * 1.5 || aboard.led || helm.active)) {
            lifting = false;
            aboard.release();
          } else if (!lifting && !helm.active && afloat && ship.id === 'liner' && aboard.ship === 'liner' && aboard.deck === 0 && aboard.idle >= WAITS.idle) {
            lifting = true;
            ship.anchor('well', wayUp[0]);
            wayUp[1].copy(wayUp[0]);
            wayUp[0].y += HOVER;
            wayUp[1].y = ship.position.y + LINER.decks[1] + HOVER + 0.3;
            ship.anchor('watch', wayUp[2]);
            wayUp[2].y += HOVER;
            aboard.lead(wayUp, wayUp.length, 0, 0, Math.PI);
          }
          break;
        }
        case 'arrive':
          if (acted && afloat) {
            // Weight back: the push comes on, the rover sinks to the deck, and once its ray finds it the springs take over.
            backFor += dt;
            aboard.burn(WEIGHT.afloat * clamp01(backFor / WEIGHT.back.ramp), true);
            // Over the open well there is no deck to sink to: the freight platform is called up under it.
            if (aboard.well && aboard.deck >= 0) ship.callLift?.(aboard.deck);
            if (aboard.clearance <= WEIGHT.back.near || backFor >= WEIGHT.back.limit) {
              aboard.float(false);
              aboard.burnOff();
              afloat = false;
            }
          }
          break;
        default:
          break;
      }

      // On its wheels again, the rover has the freight lift's well beside it, an open shaft through the decks while
      // it floated: the platform closes it at the rover's deck. (`callLift` only names a deck, and the platform
      // never moves into a rover that is in the well.)
      if (!afloat && ship.id === 'liner' && aboard.ship === 'liner' && aboard.deck >= 0 && (leg === 'arrive' || leg === 'descent' || leg === 'touchdown')) ship.callLift?.(aboard.deck);

      // What lies loose aboard is pressed to the decks by the same weight, and drifts when there is none. Afloat
      // that is the burn as the engines give it: what the deck eases off the rover's own push is the rover's alone.
      const weight = afloat ? aboard.burning : Math.abs(ctx.worlds.current.gravity) + aboard.push;
      ship.setWeight(weight);
      other?.setWeight(weight);
    },

    update(dt) {
      if (mode === 'idle') return;
      if (mode === 'settle') {
        // The finished scene is drawn behind the curtain first: what it must compile, it compiles there.
        settleClock += dt;
        if (++settleFrames >= CUT.frames && (settled || settleClock > CUT.limit)) {
          mode = 'idle';
          if (curtain) {
            curtain = false;
            fade(0, CUT.lift);
          }
          if (overdue) {
            overdue = false;
            // Not a failed load (the interface speaks for those): one that never ended.
            events.emit('ui:notice', { text: `${WORLDS[to].name} is taking too long. Try again in a moment.` });
          }
        }
        return;
      }
      if (mode === 'cut') {
        // Hold the picture as it is while the curtain comes down, then finish behind it.
        cutClock += dt;
        if (cutClock < CUT.wait) return;
        if (ending === 'skipped') {
          if (reached === 'no') {
            ending = 'returned';
          } else if (!farPadReady()) {
            // Behind the curtain until the destination is built: nothing of it may be entered before.
            held += dt;
            if (held <= WAITS.patience) return;
            overdue = true;
            ending = 'returned';
          }
        }
        conclude(ending === 'skipped' ? to : ending === 'returned' ? from : ctx.worlds.current.id, ending);
        mode = 'settle';
        settleFrames = 0;
        settleClock = 0;
        settled = false;
        // What grows round the rover where it now stands.
        const number = serial;
        const back = (): void => {
          if (number === serial) settled = true;
        };
        ctx.stream.warm().then(back, back);
        return;
      }

      // A destination that cannot be reached: the ship ends on the pad it left, wherever it has got to.
      if (reached === 'no') {
        cut('returned');
        return;
      }
      elapsed += dt;
      measure();
      const moving = paced(leg);
      helmFrame.ship = ship;
      helmFrame.world = ctx.worlds.current.id;
      helmFrame.leg = helmLeg(leg);
      helmFrame.paced = moving;
      helmFrame.sliding = ground && (leg === 'ascent' || leg === 'descent');
      helmFrame.altitude = altitude;
      helmFrame.hs = hs;
      helmFrame.plan = plan;
      helm.update(dt, helmFrame);
      run(dt, moving ? dt * helm.pace * rate : dt);
      if (mode !== 'run') return;
      dock.update();
      readout.send();
      tellBoards();
    },

    useHelm() {
      trip.takeHelm(!helm.active);
    },

    takeHelm(on) {
      if (!on) {
        helm.release();
        return;
      }
      const rover = ctx.rover;
      if (mode !== 'run' || helm.active || !helmable(leg) || !rover) return;
      // Taking control ends a sightseeing hold and any automatic trip up the shaft.
      holding = false;
      releaseLead();
      // The liner offers its helm on all three decks. Check the deck as well as the
      // distance so a rover just beneath the bridge ceiling lands on the right floor.
      ship.anchor('helm', point);
      const radius = (ship.id === 'lander' ? LANDER.helm.radius : LINER.helm.radius) * 1.2;
      if (aboard.ship !== ship.id || (ship === liner && aboard.deck !== 2) || Math.hypot(rover.position.x - point.x, rover.position.z - point.z) > radius || Math.abs(rover.position.y - point.y) > 2.5) {
        placing = true;
        try {
          aboard.putAt(ship, 'helm', ship.id === 'lander' && route !== 'home' ? 0 : Math.PI);
        } finally {
          placing = false;
        }
      }
      helm.take(ship, ctx.worlds.current.id, helmLeg(leg));
    },

    useWatch() {
      if (mode !== 'run' || leg !== 'cruise') return;
      holding = !holding;
      holdFor = 0;
    },

    leave() {
      if (mode === 'idle') return;
      if (mode === 'settle') {
        mode = 'idle';
        if (curtain) {
          curtain = false;
          fade(0, CUT.lift);
        }
        return;
      }
      finish(ctx.worlds.current.id, 'left');
    },

    restore() {
      if (mode !== 'run') return;
      placing = true;
      try {
        if (!aboard.back()) aboard.putAt(ship, 'helm', Math.PI);
      } finally {
        placing = false;
      }
      // (Afloat, the next fixed step sets it floating again.)
    },

    fail() {
      if (mode === 'run') cut('failed');
      else if (mode === 'cut') {
        // It fell over behind its own curtain: ended where the rover is, at once.
        finish(ctx.worlds.current.id, 'failed');
      }
    },

    debug: {
      get leg() {
        return mode === 'run' ? leg : null;
      },
      get plan() {
        return plan.name;
      },
      get t() {
        return t;
      },
      get pace() {
        return helm.pace;
      },
      get from() {
        return from;
      },
      get to() {
        return to;
      },
      get tour() {
        return tour;
      },
      get altitude() {
        return altitude;
      },
      get ground() {
        return ground;
      },
      get offX() {
        return helm.offX;
      },
      get offZ() {
        return helm.offZ;
      },
      get reach() {
        return reached;
      },
      get ready() {
        return ready;
      },
      get share() {
        return share;
      },
      get held() {
        return held;
      },
      get afloat() {
        return afloat;
      },
      get readout() {
        return { title: readout.title, note: readout.note, said: readout.said };
      },
      get stage() {
        return { route: stage.route, passing: stage.passing, passed: stage.passed, count: stage.count };
      },
      landing: helm.debug,
      dock: dock.debug,
      report,
    },

    dispose() {
      trip.leave();
      helm.dispose();
      dock.dispose();
      readout.clear();
    },
  };
  return trip;
}
