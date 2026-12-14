/**
 * What is solid about the Moon lander, all of it on ONE fixed body: the hull as a ring of wall
 * panels with its two doorways left open, the cabin's floor and ceiling, the two portals, the
 * consoles, the legs, the lowered ramp with the unseen guides that flank it, the raised ramp
 * (the outer hatch) and the mating shutter.
 *
 *   const solid = makeLanderSolids(ctx);
 *   solid.moveTo(pad.x, 0, pad.z);    // the body goes, and everything on it
 *   solid.setRamp(t); solid.setMate(t); solid.setStages(n);
 *   solid.setEnabled(false);          // nothing of it is there to drive into
 *
 * WHY ONE BODY. A ship is moved with a rover inside it (a carry between a pad and open space).
 * Solids with no parent would each have to be moved by hand, and one moved by
 * `setTranslation` goes back to where it was built the next time the ship is put somewhere.
 * So every solid hangs on the body, and the two that move are moved RELATIVE TO IT
 * (`setTranslationWrtParent`, `setRotationWrtParent`): the hatch swings with the ramp's
 * picture, the shutter slides with its own.
 *
 * WHAT THE LENS TAKES FOR A WALL. The chase view is kept inside by every cuboid whose middle
 * half-extent is 0.4 m or more (core/camera/occlusion.ts): the wall panels, the portals'
 * cheeks, the hatch and the shutter are; the guides and the consoles are slimmer on purpose.
 * A window is glass only in the picture: its panel is whole.
 *
 * RULES. The ramp's deck (a wedge) and its guides are solid only once the ramp is all the way
 * down; until then the hatch is, wherever it has swung to. The doorways are flat stops when
 * shut: the hatch across the south one, the shutter across the north one. Whoever moves a
 * door keeps the rover clear of it (the lander's `set` refuses to shut one through a rover).
 * The legs are solid whenever the cabin is: only their rods move (0.4 m up into sleeves that
 * stay where they are, with their brackets and braces), so a leg is drawn whatever its rod
 * does, docked above the Moon too, and a rover that leaves the gangway there meets it. One
 * residue: with the rods drawn in, the solid strut and foot reach 0.4 m further along the
 * strut than the drawn foot. Reckoned, not driven.
 *
 * DEBUG: `active` (how many of its shapes are solid right now), shown as
 * `ShipDebug.counts.solids` and so in `window.__zemanister.systems.rocketlab.report()`.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { LANDER, ROCKET } from '../../config';
import type { GameContext } from '../../types';
import {
  CABIN,
  INNER_APOTHEM,
  LEG_ANGLES,
  LEG_LENGTH,
  LEG_SPLAY,
  R,
  RAMP_SLOPE,
  SIDES,
  STAGE_BASE,
  STEP,
  around,
  rampAngle,
  shutterLift,
  type V3,
} from './shared';

type Part = 'cabin' | 'ramp' | 'hatch' | 'shutter' | 'tanks' | 'nose';

interface Solid {
  part: Part;
  collider: RAPIER.Collider;
  on: boolean;
}

export interface LanderSolids {
  /** The one fixed body everything solid of the lander hangs on. */
  readonly body: RAPIER.RigidBody;
  /** Put the lander's origin here: the body goes, and every solid with it. */
  moveTo(x: number, y: number, z: number): void;
  /** All of it solid, or none of it. */
  setEnabled(on: boolean): void;
  /** Sections standing, 0 … 3. */
  setStages(count: number): void;
  /** The ramp, 0 raised … 1 down: the hatch swings with it, and gives way to the deck and its guides once it is all the way down. */
  setRamp(t: number): void;
  /** The mating shutter, 0 shut … 1 open: it slides up with its picture, and is gone once it is all the way up. */
  setMate(t: number): void;
  /** How many of the shapes on the body are solid right now. */
  readonly active: number;
  dispose(): void;
}

/**
 * The doorway forgives a sloppy approach. Either side of the lowered ramp stands a guide that
 * nobody sees, from the door's jamb out to a little beyond the ramp's corner at its foot: a
 * rover that comes up off the centre line is turned in by it instead of meeting a cheek
 * square, and the ramp cannot be mounted from its side (which used to leave the rover across
 * the doorway, on top of a plate with nothing under it). Between the guides everything is
 * solid from the ground up to the deck, so a wheel beside the ramp's edge has something to
 * stand on until the guide has brought it in.
 *
 * `mouth` and `throat`: half the gap between the guides at the ramp's foot and at its lip. The
 * throat is 10 cm narrower than the door, because that is about how far the first panels of
 * the hull stand into the doorway behind the cheeks, where they caught a rover that came in
 * along one. The cheeks are solid out to the same line, so that guide, cheek and panel are one
 * smooth side with no corner to catch on, in either direction. `height`: how far the guides
 * stand above the deck, enough for the widest part of the rover's hull and slim enough that
 * the chase camera takes them for a rail, not a wall (core/camera/occlusion.ts).
 */
const GUIDE = { mouth: 2.2, throat: 1.5, height: 0.78, thickness: 0.12 } as const;
/** Half the thickness of a wall panel, and how far inside the picture's wall its inner face stands. */
const WALL = { half: 0.11, inset: 0.02 } as const;

const _rotation = new THREE.Quaternion();
const _tilt = new THREE.Quaternion();
const _euler = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

export function makeLanderSolids(ctx: GameContext): LanderSolids {
  const { rapier } = ctx;
  const world = ctx.physics.world;
  const body = world.createRigidBody(rapier.RigidBodyDesc.fixed());
  const solids: Solid[] = [];

  /** One shape on the body, at `at` in the lander's own space. */
  const add = (part: Part, desc: RAPIER.ColliderDesc, at: V3, rot?: THREE.Quaternion, friction = 0.6): RAPIER.Collider => {
    desc.setTranslation(at[0], at[1], at[2]).setFriction(friction);
    if (rot) desc.setRotation({ x: rot.x, y: rot.y, z: rot.z, w: rot.w });
    const collider = world.createCollider(desc, body);
    solids.push({ part, collider, on: true });
    return collider;
  };
  const box = (hx: number, hy: number, hz: number): RAPIER.ColliderDesc => rapier.ColliderDesc.cuboid(hx, hy, hz);
  const drum = (halfHeight: number, radius: number): RAPIER.ColliderDesc => rapier.ColliderDesc.cylinder(halfHeight, radius);
  const about = (axis: THREE.Vector3, angle: number): THREE.Quaternion => _rotation.setFromAxisAngle(axis, angle);

  const { floor, ceiling, door, mate, portal: front, ramp } = LANDER;
  const { bottom, portal, leg } = CABIN;
  const hatch = CABIN.mate;
  const desk = CABIN.console;
  const top = ROCKET.stages[0].height;

  // Floor, and the sills of the two doorways: what the rover stands on inside.
  add('cabin', drum((floor - bottom) / 2, R - 0.05), [0, (floor + bottom) / 2, 0], undefined, 0.9);
  add('cabin', box(portal.halfWidth, (floor - bottom) / 2, (front - 2.4) / 2), [0, (floor + bottom) / 2, (front + 2.4) / 2], undefined, 0.9);
  add('cabin', box(hatch.halfWidth, (floor - bottom) / 2, (front - 2.4) / 2), [0, (floor + bottom) / 2, -(front + 2.4) / 2], undefined, 0.9);

  // The hull round the cabin, facet by facet, open where the two doorways are. A panel's inner
  // face stands 2 cm inside the picture's wall. The mating doorway is wider than its three
  // facets, so the panel either side of it stops where the doorway's side is.
  const wallAt = INNER_APOTHEM - WALL.inset + WALL.half;
  const wallHalf = (ceiling + 0.1 - bottom) / 2;
  const span = R * Math.sin(Math.PI / SIDES) + 0.03;
  for (let i = 0; i < SIDES; i++) {
    if (CABIN.doorFacets.includes(i) || CABIN.mateFacets.includes(i)) continue;
    const a = i * STEP;
    let u0 = -span;
    let u1 = span;
    const beside = CABIN.mateFacets.includes(i + 1) ? 1 : CABIN.mateFacets.includes(i - 1) ? -1 : 0;
    if (beside !== 0) {
      // Where the plane of the doorway's side crosses the panel's inner face, metres along the facet.
      const cut = (beside * mate.halfWidth - Math.sin(a) * (wallAt - WALL.half)) / Math.cos(a);
      if (beside > 0) u1 = Math.min(u1, cut);
      else u0 = Math.max(u0, cut);
    }
    const mid = (u0 + u1) / 2;
    add(
      'cabin',
      box((u1 - u0) / 2, wallHalf, WALL.half),
      [Math.sin(a) * wallAt + Math.cos(a) * mid, bottom + wallHalf, Math.cos(a) * wallAt - Math.sin(a) * mid],
      about(UP, a),
      0.3,
    );
  }
  // The ramp's portal: cheeks (solid in as far as the guides' throat) and lintel.
  const depth = (front - portal.back) / 2;
  const midZ = (front + portal.back) / 2;
  const cheek = (portal.halfWidth - GUIDE.throat) / 2;
  const cheekHalf = (portal.top - bottom) / 2;
  for (const side of [-1, 1]) add('cabin', box(cheek, cheekHalf, depth), [side * (GUIDE.throat + cheek), bottom + cheekHalf, midZ], undefined, 0.3);
  add('cabin', box(portal.halfWidth, (portal.top - door.top) / 2, depth), [0, (portal.top + door.top) / 2, midZ]);
  // The mating portal: posts and lintel round a doorway 3.6 m wide.
  const hatchDepth = (front - hatch.back) / 2;
  const hatchZ = -(front + hatch.back) / 2;
  const post = (hatch.halfWidth - mate.halfWidth) / 2;
  const postHalf = (hatch.top - bottom) / 2;
  for (const side of [-1, 1]) add('cabin', box(post, postHalf, hatchDepth), [side * (mate.halfWidth + post), bottom + postHalf, hatchZ], undefined, 0.3);
  add('cabin', box(hatch.halfWidth, (hatch.top - mate.top) / 2, hatchDepth), [0, (hatch.top + mate.top) / 2, hatchZ]);
  // Ceiling of the cabin and the rest of the section above it, as one drum.
  add('cabin', drum((top - ceiling) / 2, R), [0, (top + ceiling) / 2, 0]);
  // The consoles against the east and the west wall.
  for (const side of [-1, 1]) {
    add('cabin', box(desk.depth / 2, desk.height / 2, desk.width / 2), [side * (INNER_APOTHEM - desk.depth / 2 - 0.01), floor + desk.height / 2, 0], undefined, 0.3);
  }

  // Legs: the strut from the hull to the foot, and the foot pad, both where they are with the
  // rods out. They are part of the cabin's solids: the sleeves, brackets and braces are drawn
  // whatever the rods do, so the legs are solid whatever the rods do.
  for (const a of LEG_ANGLES) {
    const out = leg.ring + (LEG_LENGTH / 2) * Math.sin(LEG_SPLAY);
    const y = leg.y - (LEG_LENGTH / 2) * Math.cos(LEG_SPLAY);
    // Turned to the leg's bearing, then splayed out: the same order the model uses.
    about(UP, a).multiply(_tilt.setFromEuler(_euler.set(-LEG_SPLAY, 0, 0)));
    add('cabin', box(0.2, LEG_LENGTH / 2, 0.2), around(a, out, y), _rotation, 0.3);
    add('cabin', drum(leg.padHeight / 2, LANDER.footPad), around(a, LANDER.feet, leg.padHeight / 2));
  }

  // The lowered ramp: a wedge whose top face is the deck, from the lip of the cabin to the
  // ground, as wide as the door at the lip and as the guides' mouth at the foot.
  const run = ramp.length * Math.cos(RAMP_SLOPE);
  const foot = front + run;
  const under = -0.3;
  // prettier-ignore
  const wedge = rapier.ColliderDesc.convexHull(new Float32Array([
    -door.halfWidth, floor, front,   door.halfWidth, floor, front,
    -door.halfWidth, under, front,   door.halfWidth, under, front,
    -GUIDE.mouth, 0, foot,   GUIDE.mouth, 0, foot,
    -GUIDE.mouth, under, foot,   GUIDE.mouth, under, foot,
  ]));
  if (wedge) {
    add('ramp', wedge, [0, 0, 0], undefined, 0.95);
  } else {
    // (Never seen: the plain slab under the deck that is drawn.)
    const slab = box(ramp.halfWidth, CABIN.ramp.thickness / 2, ramp.length / 2);
    add(
      'ramp',
      slab,
      [0, floor / 2 - (CABIN.ramp.thickness / 2) * Math.cos(RAMP_SLOPE), front + run / 2 - (CABIN.ramp.thickness / 2) * Math.sin(RAMP_SLOPE)],
      about(X_AXIS, RAMP_SLOPE),
      0.95,
    );
  }
  // The guides: a bar along each edge of the wedge, standing on the deck.
  const flare = GUIDE.mouth - GUIDE.throat;
  const guideLength = Math.hypot(flare, ramp.length);
  const guideSlope = Math.asin(floor / guideLength);
  for (const side of [-1, 1]) {
    const yaw = Math.atan2(side * flare, run);
    // Half the bar's height up from the deck, half its thickness out from the edge.
    const up = (GUIDE.height / 2) * Math.cos(guideSlope);
    const lean = (GUIDE.height / 2) * Math.sin(guideSlope);
    const out = side * (GUIDE.thickness / 2);
    // Turned along the edge, then tipped down the slope: the same order the legs use.
    about(UP, yaw).multiply(_tilt.setFromEuler(_euler.set(guideSlope, 0, 0)));
    add(
      'ramp',
      box(GUIDE.thickness / 2, GUIDE.height / 2, guideLength / 2),
      [
        side * (GUIDE.throat + flare / 2) + Math.sin(yaw) * lean + Math.cos(yaw) * out,
        floor / 2 + up,
        front + run / 2 + Math.cos(yaw) * lean - Math.sin(yaw) * out,
      ],
      _rotation,
      0.3,
    );
  }
  // The raised ramp shuts the ramp's portal, and swings with it; the shutter shuts the mating
  // portal, and slides up with it. Both are flat stops across their doorways.
  const hatchSolid = add('hatch', box(ramp.halfWidth, ramp.length / 2, CABIN.ramp.thickness / 2 + 0.03), [0, floor + ramp.length / 2, front + CABIN.ramp.thickness / 2]);
  const shutterSolid = add('shutter', box(mate.halfWidth, hatch.travel / 2, 0.07), [0, floor + hatch.travel / 2, -hatch.shutter]);

  // The sections above: nothing drives into them, but a loose prop or a leaping rover might.
  add('tanks', drum(ROCKET.stages[1].height / 2, R), [0, STAGE_BASE[1] + ROCKET.stages[1].height / 2, 0]);
  // The dome: its foot and first shoulder, then the second shoulder up to the top deck.
  add('nose', drum(0.65, R), [0, STAGE_BASE[2] + 0.65, 0]);
  add('nose', drum(0.8, 2.3), [0, STAGE_BASE[2] + 2.1, 0]);

  let enabled = true;
  let stages: number = ROCKET.stages.length;
  let rampAt = 0;
  let mateAt = 0;
  let active = 0;
  const place = { x: 0, y: 0, z: 0 };

  const wanted = (part: Part): boolean => {
    if (!enabled || stages < 1) return false;
    switch (part) {
      case 'cabin':
        return true;
      case 'ramp':
        return rampAt >= 0.999;
      case 'hatch':
        return rampAt < 0.999;
      case 'shutter':
        return mateAt < 0.999;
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
  apply();

  return {
    body,
    moveTo(x, y, z) {
      place.x = x;
      place.y = y;
      place.z = z;
      body.setTranslation(place, true);
    },
    setEnabled(on) {
      if (on === enabled) return;
      enabled = on;
      apply();
    },
    setStages(count) {
      const next = Math.min(ROCKET.stages.length, Math.max(0, Math.round(count)));
      if (next === stages) return;
      stages = next;
      apply();
    },
    setRamp(t) {
      if (t === rampAt) return;
      rampAt = t;
      // Hinged on the portal's lip: the slab's middle swings round it, as the picture does.
      const angle = rampAngle(t);
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const half = ramp.length / 2;
      const off = CABIN.ramp.thickness / 2;
      place.x = 0;
      place.y = floor + half * c - off * s;
      place.z = front + half * s + off * c;
      hatchSolid.setTranslationWrtParent(place);
      hatchSolid.setRotationWrtParent(about(X_AXIS, angle));
      apply();
    },
    setMate(t) {
      if (t === mateAt) return;
      mateAt = t;
      place.x = 0;
      place.y = floor + hatch.travel / 2 + shutterLift(t);
      place.z = -hatch.shutter;
      shutterSolid.setTranslationWrtParent(place);
      apply();
    },
    get active() {
      return active;
    },
    dispose() {
      world.removeRigidBody(body);
      solids.length = 0;
      active = 0;
    },
  };
}
