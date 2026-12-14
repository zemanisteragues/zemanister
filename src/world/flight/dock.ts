/**
 * The change of ships above the home world: where the Moon lander and the Mars ship dock, the
 * way the one that comes in arrives and the one that is left drifts off, the open gangway
 * between them with its tether, and the draught that leads a rover across when the visitor
 * does not.
 *
 * WHY. The lander is the only thing that lands on the home world and the Mars ship lands on
 * every other, so every trip to or from the home world changes ships, 400 m over its pad. The
 * crossing is the visitor's own: the rover floats over 3.8 m of open gangway with the home
 * world below and the Earth beside the ships, and may leave it to see both hulls whole.
 *
 * WHAT IS HERE.
 *  - THE PLACE. Axes parallel, the Mars ship north of the lander, its outer lift level at its
 *    sill as the gangway, the lander's mating hatch against its outer edge: the lander's base
 *    at SPACE.orbit over the home pad, the Mars ship's LINER.dock below and north of it.
 *  - THE RENDEZVOUS. The Mars ship comes in from the north, 300 m off, head-on in the
 *    lander's forward pane; the lander, when it is the one that comes, from the south and
 *    below, up past the Mars ship's south windows. Both ease in and stop at the place. The
 *    ship that is left drifts off the other way. (The trip moves them: neither has a rover in
 *    it, and neither is solid, while it moves.)
 *  - THE CROSSING is done when the rover has been inside the other ship's room for a second
 *    (the Mars ship: 1.5 m past its door, or on a deck above; the lander: in the cabin).
 *  - THE TETHER, not a cage. Free within SPACE.tether.free of the gangway's middle; beyond
 *    that a pull back of 0.5 /s² a metre (20 m/s² at most) and a line drawn from the rover to
 *    the gangway; at SPACE.tether.far the trip's net sets it back on the gangway (`fetch`).
 *  - THE DRAUGHT. `plan.draught` seconds after the dock, if no control has been touched, the
 *    ship draws the rover across by waypoints (aboard.ts leads; the points are made here);
 *    any control puts it off for 4 s. From the lander: the hatch, the gangway, the door, the
 *    cargo bay. From the Mars ship: the well (down it, from a deck above), the cargo deck, the
 *    door, the gangway, the cabin. A rover that is outside is led to the gangway first, and
 *    one the draught has not brought there in 15 s is set on it.
 *
 * RULES. Nothing of the rover or the rig is touched in the factory's body; the tether's push
 * and its line are made on first use. The line is one mesh of the kit's additive material (a
 * program the worlds have drawn already), four vertices rewritten in place: one draw call,
 * only while the tether pulls. Nothing is allocated per step or per frame. Reckoned, not
 * driven: the ways in and out, the waypoints and the tether's strength.
 *
 * DEBUG: `docked`, `crossed`, `drawing`, `tether { distance, left, pull, line }` show as
 * `dock` of the flight's (`window.__zemanister.systems.flight.debug`).
 */
import * as THREE from 'three';
import { HOME_WORLD, LINER, PALETTE, ROCKET } from '../../config';
import { SPACE } from '../../contract/space';
import type { GameContext, Ship } from '../../types';
import { TUNING } from '../../vehicle/tuning';
import { holo } from '../materials';
import type { Aboard } from './aboard';
import type { Plan, Route } from './plan';

/** A floating rover's middle above the deck it is led along, metres. */
const HOVER = TUNING.rideHeight + 0.2;
/** The way in: metres off at the start. The Mars ship from the north; the lander from the south and below. */
const APPROACH = { liner: 300, landerSouth: 260, landerBelow: 90 } as const;
/** The way off, metres: the lander south and down, the Mars ship north. */
const DRIFT = { landerSouth: 70, landerDown: 25, liner: 90 } as const;
/** The tether's pull per metre past its free reach, and the most, m/s². */
const TETHER = { gain: 0.5, max: 20, width: 0.07 } as const;
/** The draught: seconds a control puts it off, and seconds after which a rover it has not brought to the gangway is set there. */
const DRAUGHT = { off: 4, fetch: 15 } as const;
/** Seconds inside the other ship's room that make a crossing, and how far past the Mars ship's door that room begins. */
const CROSSED = { seconds: 1, past: 1.5 } as const;
/** Into the Mars ship: how far past its sill the draught leads, and where on the cargo deck it leads to on the way out. */
const INSIDE = { in: 3.2, out: 2.6 } as const;

export interface DockDebug {
  readonly docked: boolean;
  readonly crossed: boolean;
  readonly drawing: boolean;
  readonly tether: { distance: number; left: number; pull: number; line: boolean };
}

export interface Dock {
  /** Where the two ships stand docked, written to both. */
  places(lander: THREE.Vector3, liner: THREE.Vector3): void;
  /** Where the ship that comes in is `u` (0 … 1) of the way: the Mars ship on 'out', the lander on 'home'. */
  approach(route: Route, u: number, out: THREE.Vector3): THREE.Vector3;
  /** Where the ship that is left is `u` of the way off: the lander on 'out', the Mars ship on 'home'. */
  drift(route: Route, u: number, out: THREE.Vector3): THREE.Vector3;
  /** The ships stand docked: the tether, the draught and the crossing are on from now. */
  open(route: Route, lander: Ship, liner: Ship, plan: Plan): void;
  /** No longer docked: the tether and the draught are off, the line is gone. */
  close(): void;
  readonly docked: boolean;
  /** One fixed step while docked (after `Aboard.find`). */
  fixed(dt: number): void;
  /** One frame: the tether's line. */
  update(): void;
  readonly crossed: boolean;
  /** The ship is drawing the rover across. */
  readonly drawing: boolean;
  /** Metres of tether left; -1 while the rover is within its free reach. */
  readonly left: number;
  /** The rover is at the tether's end. */
  readonly far: boolean;
  /** Set the rover on the gangway, afloat. */
  fetch(): void;
  readonly debug: DockDebug;
  dispose(): void;
}

export function makeDock(ctx: GameContext, aboard: Aboard): Dock {
  let docked = false;
  let route: Route = 'out';
  let liner: Ship | null = null;
  let draughtAfter = 6;

  /** Seconds since the dock; a control has been touched since; seconds inside the other ship; seconds the draught has been fetching a rover that is outside. */
  let since = 0;
  let touched = false;
  let insideFor = 0;
  let crossed = false;
  let drawing = false;
  let fetching = 0;

  /** The tether: metres from the gangway's middle, the pull of this step, and whether its line shows. */
  let distance = 0;
  let pull = 0;
  let pullX = 0;
  let pullY = 0;
  let pullZ = 0;
  let tetherPush: { remove(): void } | null = null;
  let line: THREE.Mesh | null = null;

  const gangway = new THREE.Vector3();
  const anchor = new THREE.Vector3();
  /** The draught's waypoints: out (hatch, gangway, door, cargo bay); home (well, cargo deck, door, gangway, cabin). */
  const wayOut = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const wayHome = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const landerAt = new THREE.Vector3();
  const linerAt = new THREE.Vector3();
  const along = new THREE.Vector3();
  const toEye = new THREE.Vector3();
  const side = new THREE.Vector3();

  const places = (landerOut: THREE.Vector3, linerOut: THREE.Vector3): void => {
    const pad = ROCKET.pads[HOME_WORLD];
    landerOut.set(pad.x, SPACE.orbit, pad.z);
    linerOut.set(pad.x, SPACE.orbit - LINER.dock.y, pad.z - LINER.dock.z);
  };

  /** A waypoint over one of a ship's anchors, `dz` along the ship's z from it. */
  const over = (ship: Ship, name: 'gangway' | 'sill' | 'mate' | 'helm' | 'well', out: THREE.Vector3, dz = 0): void => {
    ship.anchor(name, anchor);
    out.set(anchor.x, anchor.y + HOVER, anchor.z + dz);
  };

  /** Which waypoint the draught begins at, by where the rover is. */
  const startAt = (): number => {
    const rover = ctx.rover;
    const z = rover.position.z;
    if (aboard.outside) return route === 'out' ? 1 : 3;
    if (route === 'out') {
      if (aboard.ship === 'lander') return z > wayOut[0].z + 0.3 ? 0 : 1;
      return aboard.deck < 0 ? 2 : 3;
    }
    if (aboard.ship === 'lander') return 4;
    if (aboard.deck < 0) return 4;
    if (aboard.deck > 0) return 0;
    return z < wayHome[1].z - 0.3 ? 1 : 2;
  };

  const fetch = (): void => {
    if (!liner) return;
    // Facing the ship it is bound for: north to the Mars ship, south to the lander.
    aboard.putAt(liner, 'gangway', route === 'out' ? 0 : Math.PI);
    aboard.float(true);
    fetching = 0;
  };

  const hideLine = (): void => {
    if (line) line.visible = false;
  };

  return {
    places,

    approach(way, u, out) {
      places(landerAt, linerAt);
      // Fast from far off, and at rest at the place.
      const left = (1 - u) * (1 - u);
      if (way === 'home') return out.set(landerAt.x, landerAt.y - APPROACH.landerBelow * left, landerAt.z + APPROACH.landerSouth * left);
      return out.set(linerAt.x, linerAt.y, linerAt.z - APPROACH.liner * left);
    },

    drift(way, u, out) {
      places(landerAt, linerAt);
      const off = u * u;
      if (way === 'home') return out.set(linerAt.x, linerAt.y, linerAt.z - DRIFT.liner * off);
      return out.set(landerAt.x, landerAt.y - DRIFT.landerDown * off, landerAt.z + DRIFT.landerSouth * off);
    },

    open(way, landerShip, linerShip, plan) {
      docked = true;
      route = way;
      liner = linerShip;
      draughtAfter = plan.draught;
      since = 0;
      touched = false;
      insideFor = 0;
      crossed = false;
      drawing = false;
      fetching = 0;
      distance = 0;
      pull = pullX = pullY = pullZ = 0;
      linerShip.anchor('gangway', gangway);
      gangway.y += HOVER;
      over(landerShip, 'mate', wayOut[0]);
      wayOut[1].copy(gangway);
      over(linerShip, 'sill', wayOut[2]);
      over(linerShip, 'sill', wayOut[3], -INSIDE.in);
      over(linerShip, 'well', wayHome[0]);
      over(linerShip, 'sill', wayHome[1], -INSIDE.out);
      over(linerShip, 'sill', wayHome[2]);
      wayHome[3].copy(gangway);
      over(landerShip, 'helm', wayHome[4]);
    },

    close() {
      if (drawing) aboard.release();
      docked = false;
      drawing = false;
      pull = pullX = pullY = pullZ = 0;
      hideLine();
    },

    get docked() {
      return docked;
    },

    fixed(dt) {
      const rover = ctx.rover;
      if (!docked || !rover || !liner) return;
      since += dt;
      const p = rover.position;

      // The crossing: inside the other ship's room for a second.
      const inside =
        !aboard.outside &&
        (route === 'out'
          ? aboard.ship === 'liner' && (aboard.deck > 0 || (aboard.deck === 0 && p.z - liner.position.z < LINER.door.z - CROSSED.past))
          : aboard.ship === 'lander' && aboard.deck === 0 && !aboard.portal);
      insideFor = inside ? insideFor + dt : 0;
      if (insideFor >= CROSSED.seconds) crossed = true;

      // The tether: free near the gangway, drawn back beyond that.
      const dx = gangway.x - p.x;
      const dy = gangway.y - p.y;
      const dz = gangway.z - p.z;
      distance = Math.hypot(dx, dy, dz);
      const beyond = distance - SPACE.tether.free;
      pull = beyond > 0 ? Math.min(TETHER.max, TETHER.gain * beyond) : 0;
      if (pull > 0) {
        const k = pull / distance;
        pullX = dx * k;
        pullY = dy * k;
        pullZ = dz * k;
        tetherPush ??= rover.addPush({
          sample(_position, _velocity, out) {
            out.x = pullX;
            out.y = pullY;
            out.z = pullZ;
          },
        });
      } else {
        pullX = pullY = pullZ = 0;
      }

      // The draught: after a while untouched; any control puts it off.
      if (aboard.idle < since - dt) touched = true;
      const quiet = Math.min(aboard.idle, since);
      const want = !crossed && quiet >= (touched ? DRAUGHT.off : draughtAfter);
      if (want && !drawing) {
        drawing = true;
        fetching = 0;
        const start = startAt();
        if (route === 'out') aboard.lead(wayOut, wayOut.length, start);
        else aboard.lead(wayHome, wayHome.length, start, 0);
      } else if (!want && drawing) {
        drawing = false;
        aboard.release();
      }
      if (drawing && aboard.outside) {
        fetching += dt;
        if (fetching > DRAUGHT.fetch) fetch();
      } else {
        fetching = 0;
      }
    },

    update() {
      const rover = ctx.rover;
      if (!docked || pull <= 0 || !rover) {
        hideLine();
        return;
      }
      if (!line) {
        const geometry = new THREE.BufferGeometry();
        const positions = new THREE.BufferAttribute(new Float32Array(12), 3);
        positions.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('position', positions);
        geometry.setIndex([0, 1, 2, 2, 1, 3]);
        line = new THREE.Mesh(geometry, holo(PALETTE.accent2, 0.6));
        line.name = 'flight-tether';
        // Rewritten every frame in scene coordinates: no bound would be right.
        line.frustumCulled = false;
        line.castShadow = false;
        ctx.scene.add(line);
      }
      // A ribbon from the rover to the gangway, turned to face the lens.
      const p = rover.position;
      along.subVectors(gangway, p);
      toEye.subVectors(ctx.camera.position, p);
      side.crossVectors(along, toEye);
      if (side.lengthSq() < 1e-8) side.set(0, 1, 0);
      side.setLength(TETHER.width / 2);
      const positions = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      positions.setXYZ(0, p.x - side.x, p.y - side.y, p.z - side.z);
      positions.setXYZ(1, p.x + side.x, p.y + side.y, p.z + side.z);
      positions.setXYZ(2, gangway.x - side.x, gangway.y - side.y, gangway.z - side.z);
      positions.setXYZ(3, gangway.x + side.x, gangway.y + side.y, gangway.z + side.z);
      positions.needsUpdate = true;
      line.visible = true;
    },

    get crossed() {
      return crossed;
    },
    get drawing() {
      return drawing;
    },
    get left() {
      return pull > 0 ? Math.max(0, SPACE.tether.far - distance) : -1;
    },
    get far() {
      return docked && distance >= SPACE.tether.far;
    },
    fetch,

    debug: {
      get docked() {
        return docked;
      },
      get crossed() {
        return crossed;
      },
      get drawing() {
        return drawing;
      },
      get tether() {
        return { distance, left: pull > 0 ? Math.max(0, SPACE.tether.far - distance) : -1, pull, line: line !== null && line.visible };
      },
    },

    dispose() {
      tetherPush?.remove();
      tetherPush = null;
      if (line) {
        line.removeFromParent();
        line.geometry.dispose();
        line = null;
      }
      liner = null;
    },
  };
}
