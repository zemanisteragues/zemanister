/**
 * What is solid about the rocket while it stands: the hull as a ring of wall panels with the
 * doorway left open, the bay's floor and ceiling, the portal, the engine pods, the legs, the
 * lowered ramp, and whichever of hatch and shutter is shut.
 *
 *   const solid = makeRocketColliders(ctx);
 *   solid.attach(padPosition);        // where rocket.object stands
 *   solid.sync(rocket);               // whenever stages, ramp, door or legs have changed (or every frame)
 *   solid.setEnabled(false);          // lift-off: the rocket is no longer there to drive into
 *
 * The ramp is only solid once it is all the way down, and the doorway only clear once the
 * shutter is all the way up: whoever animates them keeps the rover clear in between.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { ROCKET } from '../../config';
import type { GameContext, Vec3Like } from '../../types';
import {
  APOTHEM,
  BAY,
  LEG_FOOT_RING,
  POD_ANGLES,
  R,
  RAMP_SLOPE,
  SIDES,
  STAGE_BASE,
  STEP,
  around,
  type V3,
} from './shared';

type Part = 'bay' | 'ramp' | 'hatch' | 'door' | 'legs' | 'tanks' | 'nose';

interface Solid {
  part: Part;
  collider: RAPIER.Collider;
  /** Where it sits in the rocket's own space. */
  position: THREE.Vector3;
  rotation: THREE.Quaternion;
  on: boolean;
}

export interface RocketColliders {
  /** Stand them where the rocket's origin is. `heading` turns the rocket about +Y (0: ramp towards +Z). */
  attach(position: Vec3Like, heading?: number): void;
  /** All of them on or off. Off for as long as the rocket is anywhere but standing where they were attached. */
  setEnabled(on: boolean): void;
  readonly enabled: boolean;
  /** Sections standing, 0 … 3. */
  setStages(count: number): void;
  /** The ramp is all the way down (drivable); otherwise the raised hatch closes the portal. */
  setRamp(down: boolean): void;
  /** The shutter is all the way up; otherwise it blocks the back of the portal. */
  setDoor(open: boolean): void;
  /** The legs stand out from the pods. */
  setLegs(out: boolean): void;
  /** Take all four from the rocket as it is now. Cheap: nothing happens unless something changed. */
  sync(rocket: { readonly stages: number; readonly ramp: number; readonly door: number; readonly legs: number }): void;
  /** How many shapes are solid right now. */
  readonly active: number;
  dispose(): void;
}

const _position = new THREE.Vector3();
const _rotation = new THREE.Quaternion();
const _heading = new THREE.Quaternion();
const _euler = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

export function makeRocketColliders(ctx: GameContext): RocketColliders {
  const { rapier, physics } = ctx;
  const solids: Solid[] = [];

  const add = (part: Part, desc: RAPIER.ColliderDesc, at: V3, rot?: V3, friction = 0.6): void => {
    const position = new THREE.Vector3(at[0], at[1], at[2]);
    const rotation = new THREE.Quaternion();
    if (rot) rotation.setFromEuler(_euler.set(rot[0], rot[1], rot[2]));
    const collider = physics.addStatic(desc, { position, rotation, friction });
    // Nothing is solid until it has been stood somewhere.
    collider.setEnabled(false);
    solids.push({ part, collider, position, rotation, on: false });
  };
  const box = (hx: number, hy: number, hz: number): RAPIER.ColliderDesc => rapier.ColliderDesc.cuboid(hx, hy, hz);
  const drum = (halfHeight: number, radius: number): RAPIER.ColliderDesc => rapier.ColliderDesc.cylinder(halfHeight, radius);

  const { bottom, floor, ceiling, door, portal, pod, nozzle, leg, ramp } = BAY;
  const bayTop = ROCKET.stages[0].height;

  // Floor and sill: what the rover stands on inside.
  add('bay', drum((floor - bottom) / 2, R - 0.05), [0, (floor + bottom) / 2, 0], undefined, 0.9);
  add('bay', box(portal.halfWidth, (floor - bottom) / 2, (portal.front - 2.4) / 2), [0, (floor + bottom) / 2, (portal.front + 2.4) / 2], undefined, 0.9);
  // The hull round the bay, facet by facet, open where the portal is.
  const wallHalf = (portal.top - bottom) / 2;
  for (let i = 0; i < SIDES; i++) {
    if (BAY.doorFacets.includes(i)) continue;
    const a = i * STEP;
    add('bay', box(R * Math.sin(Math.PI / SIDES) + 0.03, wallHalf, 0.14), around(a, APOTHEM - 0.14, bottom + wallHalf), [0, a, 0], 0.3);
  }
  // Portal: cheeks and lintel.
  const depth = (portal.front - portal.back) / 2;
  const midZ = (portal.front + portal.back) / 2;
  const cheek = (portal.halfWidth - door.halfWidth) / 2;
  for (const side of [-1, 1]) add('bay', box(cheek, wallHalf, depth), [side * (door.halfWidth + cheek), bottom + wallHalf, midZ], undefined, 0.3);
  add('bay', box(portal.halfWidth, (portal.top - door.top) / 2, depth), [0, (portal.top + door.top) / 2, midZ]);
  // Ceiling of the bay and the rest of the section above it, as one drum.
  add('bay', drum((bayTop - ceiling) / 2, R), [0, (bayTop + ceiling) / 2, 0]);
  // Engine pods.
  for (const a of POD_ANGLES) add('bay', drum((pod.tip - nozzle.y) / 2, pod.radius + 0.03), around(a, pod.ring, (pod.tip + nozzle.y) / 2), undefined, 0.3);

  // Legs: the strut from hinge to foot, and the foot pad.
  const strut = leg.sleeve + leg.reach;
  for (const a of POD_ANGLES) {
    const out = leg.hingeRing + (strut / 2) * Math.sin(leg.deploy);
    const y = leg.hingeY - (strut / 2) * Math.cos(leg.deploy);
    const solid = solids.length;
    add('legs', box(0.2, strut / 2, 0.2), around(a, out, y), undefined, 0.3);
    // Turned to the pod's bearing, then swung out: the same order the model uses.
    solids[solid].rotation.setFromAxisAngle(UP, a).multiply(_rotation.setFromEuler(_euler.set(-leg.deploy, 0, 0)));
    add('legs', drum(leg.padHeight / 2, leg.padRadius), around(a, LEG_FOOT_RING, leg.padHeight / 2));
  }

  // The lowered ramp: a slab whose top face is the deck, from the lip of the bay to the ground.
  const run = ramp.length * Math.cos(RAMP_SLOPE);
  add(
    'ramp',
    box(ramp.halfWidth, ramp.thickness / 2, ramp.length / 2),
    [0, floor / 2 - (ramp.thickness / 2) * Math.cos(RAMP_SLOPE), portal.front + run / 2 - (ramp.thickness / 2) * Math.sin(RAMP_SLOPE)],
    [RAMP_SLOPE, 0, 0],
    0.95,
  );
  // The raised ramp shuts the portal's mouth; the shutter shuts its inner end.
  add('hatch', box(ramp.halfWidth, ramp.length / 2, ramp.thickness / 2 + 0.03), [0, floor + ramp.length / 2, portal.front + ramp.thickness / 2]);
  add('door', box(door.halfWidth, (door.top - floor) / 2, 0.09), [0, (door.top + floor) / 2, door.z]);

  // The sections above: nothing drives into them, but a loose prop or a leaping rover might.
  add('tanks', drum(ROCKET.stages[1].height / 2, R), [0, STAGE_BASE[1] + ROCKET.stages[1].height / 2, 0]);
  add('nose', drum(2.2, R), [0, STAGE_BASE[2] + 2.2, 0]);
  add('nose', drum(2.75, 2.3), [0, STAGE_BASE[2] + 7.15, 0]);

  let attached = false;
  let enabled = true;
  let stages: number = ROCKET.stages.length;
  let rampDown = false;
  let doorOpen = false;
  let legsOut = true;
  let active = 0;

  const wanted = (part: Part): boolean => {
    if (!attached || !enabled || stages < 1) return false;
    switch (part) {
      case 'bay':
        return true;
      case 'ramp':
        return rampDown;
      case 'hatch':
        return !rampDown;
      case 'door':
        return !doorOpen;
      case 'legs':
        return legsOut;
      case 'tanks':
        return stages >= 2;
      case 'nose':
        return stages >= 3;
    }
  };

  const apply = (): void => {
    active = 0;
    for (let i = 0; i < solids.length; i++) {
      const solid = solids[i];
      const on = wanted(solid.part);
      if (on) active++;
      if (on === solid.on) continue;
      solid.on = on;
      solid.collider.setEnabled(on);
    }
  };

  return {
    attach(position, heading = 0) {
      _heading.setFromAxisAngle(UP, heading);
      for (let i = 0; i < solids.length; i++) {
        const solid = solids[i];
        _position.copy(solid.position).applyQuaternion(_heading);
        _position.set(_position.x + position.x, _position.y + position.y, _position.z + position.z);
        _rotation.copy(_heading).multiply(solid.rotation);
        solid.collider.setTranslation(_position);
        solid.collider.setRotation(_rotation);
      }
      attached = true;
      apply();
    },
    setEnabled(on) {
      if (on === enabled) return;
      enabled = on;
      apply();
    },
    get enabled() {
      return enabled;
    },
    setStages(count) {
      const next = Math.min(ROCKET.stages.length, Math.max(0, Math.round(count)));
      if (next === stages) return;
      stages = next;
      apply();
    },
    setRamp(down) {
      if (down === rampDown) return;
      rampDown = down;
      apply();
    },
    setDoor(open) {
      if (open === doorOpen) return;
      doorOpen = open;
      apply();
    },
    setLegs(out) {
      if (out === legsOut) return;
      legsOut = out;
      apply();
    },
    sync(rocket) {
      const nextStages = Math.min(ROCKET.stages.length, Math.max(0, Math.round(rocket.stages)));
      const nextRamp = rocket.ramp >= 0.999;
      const nextDoor = rocket.door >= 0.999;
      const nextLegs = rocket.legs >= 0.5;
      if (nextStages === stages && nextRamp === rampDown && nextDoor === doorOpen && nextLegs === legsOut) return;
      stages = nextStages;
      rampDown = nextRamp;
      doorOpen = nextDoor;
      legsOut = nextLegs;
      apply();
    },
    get active() {
      return active;
    },
    dispose() {
      for (const solid of solids) physics.removeStatic(solid.collider);
      solids.length = 0;
      active = 0;
    },
  };
}
