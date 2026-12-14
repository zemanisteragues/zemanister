/**
 * What is solid about the Mars ship: every shape of it on ONE fixed rigid body.
 *
 *   outside   the hull below the decks as a drum, the bulkhead and the tip, the legs and their
 *             fairings, the rails and the buffer at their foot, the portal of the cargo door,
 *             the outer lift's platform with its kerbs, its lip (a ramp on the ground, a gate
 *             off it) and the shutter. Until the rooms are built, drums stand where they will be.
 *   inside    a wall panel behind every facet of every deck (so behind every window), four
 *             floor slabs a deck round the square well, the bulkhead, the well's posts, the
 *             freight platform and the furniture.
 *
 * WHY ONE BODY. The ship is put somewhere else with one call (`moveTo`: the carry), and the
 * helm's view from outside leaves the whole ship out of the lens's probe by naming one body.
 * A solid that moves (the two platforms, the lip, the shutter) is moved by
 * `setTranslationWrtParent` and `setRotationWrtParent` ONLY: `setTranslation` would write its
 * place in the world, and the next `moveTo` would put it back where it was built.
 *
 * RULES. Built from the numbers the picture is built from (shared.ts). Every wall and floor is
 * a shape the camera's probe counts (a cuboid whose middle half-extent is 0.4 m or more, a
 * drum or a hull), so the lens is only where a rover can be; kerbs, rails, posts and the gate
 * are slim enough that it takes them for rails, not walls. The gate is two bars, one on the
 * other, for that reason. Nothing is solid until `setSolid(true)`; nothing is allocated after
 * the build. This file moves what it is told to: when and how fast is lifts.ts.
 *
 * DEBUG: `…flight.debug.ships.liner.counts.solids` (how many shapes there are) and `.solid`.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { GameContext } from '../../types';
import {
  APOTHEM,
  BOARDS,
  BUFFER,
  BULKHEAD,
  DECKS,
  DOOR,
  HALF_PI,
  INNER,
  INNER_APOTHEM,
  LEG_LENGTH,
  LEG_SPLAY,
  LEGS,
  LIFT,
  R,
  RAIL,
  SIDES,
  SKIRT,
  SLAB,
  STEP,
  TIP,
  WALL,
  WELL,
  around,
  boardCentre,
  facetWidth,
  hullRadius,
  type BoardId,
  type V3,
} from './shared';

type Part = 'hull' | 'plug' | 'legs' | 'deck' | 'kerbs' | 'gate' | 'ramp' | 'shutter' | 'rooms';
/** What the outer lift's lip is to a rover: a ramp to the ground, a gate on the deck, or nothing (folded back, or the platform folded up). */
export type LipSolid = 'ramp' | 'gate' | 'none';

interface Solid {
  part: Part;
  collider: RAPIER.Collider;
  on: boolean;
}

export interface Solids {
  /** The one body. */
  readonly body: RAPIER.RigidBody;
  /** The build of each part, in slices: call each once, in order, and then `built`. */
  readonly outside: readonly (() => void)[];
  readonly inside: readonly (() => void)[];
  /** That part's shapes are all there: they take effect (the drums that stood for the rooms go). */
  built(part: 'outside' | 'inside'): void;
  moveTo(x: number, y: number, z: number): void;
  setSolid(on: boolean): void;
  setLegs(out: boolean): void;
  /** The outer platform: height of its deck's top above the base, how far it is unfolded (0 upright … 1 level), and what its lip is. */
  setPlatform(y: number, fold: number, lip: LipSolid): void;
  /** The shutter is all the way up; otherwise it closes the doorway. */
  setShutter(open: boolean): void;
  /** The freight platform: height of its top above the base. */
  setFreight(y: number): void;
  /** How many shapes there are. */
  readonly count: number;
  dispose(): void;
}

/**
 * Half the depth of what a rover may run into at speed, the gate and the shutter: 0.4 m of
 * solid where the picture has a plate a few centimetres thick, because a rover on boost
 * (22 m/s where a world names no more) moves 0.37 m in a step and must still find the stop on
 * the step after it has reached it; its body has continuous collision detection besides
 * (vehicle/rover.ts). (The gate's extra is outside the platform; the shutter's is in the
 * passage, either side of it.) Reckoned, not driven.
 */
const GATE_DEPTH = 0.2;
const STOP_DEPTH = 0.2;

const UP = new THREE.Vector3(0, 1, 0);
const ACROSS = new THREE.Vector3(1, 0, 0);
const _q = new THREE.Quaternion();
const _tilt = new THREE.Quaternion();
const _at = { x: 0, y: 0, z: 0 };

/** A polygon in the plan, cut to the side of a line where `sign` × its coordinate on `axis` is at least `limit`. */
function cut(points: readonly (readonly [number, number])[], axis: 0 | 1, sign: 1 | -1, limit: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const da = sign * a[axis] - limit;
    const db = sign * b[axis] - limit;
    if (da >= 0) out.push([a[0], a[1]]);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

export function makeSolids(ctx: GameContext, x: number, y: number, z: number): Solids {
  const { rapier } = ctx;
  const world = ctx.physics.world;
  const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(x, y, z));
  const solids: Solid[] = [];

  let solid = false;
  let outsideBuilt = false;
  let insideBuilt = false;
  let legsOut = true;
  let level = true;
  let lip: LipSolid = 'ramp';
  let shutterOpen = false;

  let deck: RAPIER.Collider | null = null;
  const kerbs: RAPIER.Collider[] = [];
  const gate: RAPIER.Collider[] = [];
  let ramp: RAPIER.Collider | null = null;
  /** Where the ramp's own origin is from the platform's outer edge at the deck's top: nothing for the wedge, its middle for the slab that stands in for it. */
  let rampDrop = 0;
  let rampOut = 0;
  let freight: RAPIER.Collider | null = null;
  let platformY = Number.NaN;
  let platformFold = Number.NaN;
  let freightY = Number.NaN;

  /** A shape on the body, at a place in the ship's own space; `turn` about +Y, then `tilt` about its own x. */
  const add = (part: Part, desc: RAPIER.ColliderDesc, at: V3, turn = 0, tilt = 0, friction = 0.6): RAPIER.Collider => {
    desc.setTranslation(at[0], at[1], at[2]);
    if (turn !== 0 || tilt !== 0) desc.setRotation(_q.setFromAxisAngle(UP, turn).multiply(_tilt.setFromAxisAngle(ACROSS, tilt)));
    desc.setFriction(friction);
    const collider = world.createCollider(desc, body);
    // Nothing is solid until the ship is.
    collider.setEnabled(false);
    solids.push({ part, collider, on: false });
    return collider;
  };
  const box = (hx: number, hy: number, hz: number): RAPIER.ColliderDesc => rapier.ColliderDesc.cuboid(hx, hy, hz);
  const drum = (halfHeight: number, radius: number): RAPIER.ColliderDesc => rapier.ColliderDesc.cylinder(halfHeight, radius);

  const wanted = (part: Part): boolean => {
    if (!solid || !outsideBuilt) return false;
    switch (part) {
      case 'hull':
      case 'deck':
        return true;
      case 'plug':
        return !insideBuilt;
      case 'legs':
        return legsOut;
      case 'kerbs':
        return level;
      case 'gate':
        return level && lip === 'gate';
      case 'ramp':
        return level && lip === 'ramp';
      case 'shutter':
        return !shutterOpen;
      case 'rooms':
        return insideBuilt;
    }
  };

  const apply = (): void => {
    for (let i = 0; i < solids.length; i++) {
      const one = solids[i];
      const on = wanted(one.part);
      if (on === one.on) continue;
      one.on = on;
      one.collider.setEnabled(on);
    }
  };

  const place = (collider: RAPIER.Collider, px: number, py: number, pz: number): void => {
    _at.x = px;
    _at.y = py;
    _at.z = pz;
    collider.setTranslationWrtParent(_at);
  };

  /** One wall panel behind facet `i` between two heights, leaning in with the nose where the hull narrows. */
  const panel = (part: Part, i: number, y0: number, y1: number): void => {
    const a = i * STEP;
    const r0 = hullRadius(y0);
    const r1 = hullRadius(y1);
    const k = Math.cos(Math.PI / SIDES);
    const lean = Math.atan2((r0 - r1) * k, y1 - y0);
    const middle = ((r0 + r1) / 2) * k - WALL / 2;
    add(part, box(facetWidth(r0) / 2 + 0.03, Math.hypot(y1 - y0, (r0 - r1) * k) / 2, WALL / 2), around(a, middle, (y0 + y1) / 2), a, -lean, 0.3);
  };

  /** Furniture standing against the wall of facet `i` on deck `d`: `w` across, `h` tall, `depth` deep. */
  const against = (i: number, d: number, w: number, h: number, depth: number): void => {
    const a = i * STEP;
    add('rooms', box(w / 2, h / 2, depth / 2), around(a, INNER_APOTHEM - depth / 2 - 0.02, DECKS[d] + h / 2), a, 0, 0.3);
  };

  const backing = (id: BoardId): void => {
    const board = BOARDS[id];
    const [, cy] = boardCentre(id);
    add('rooms', box(board.width / 2 + 0.07, board.height / 2 + 0.07, 0.15), around(board.angle, board.distance + 0.156, cy), board.angle, 0, 0.3);
  };

  const outside: (() => void)[] = [
    () => {
      // The hull below the decks; the bulkhead and the tip above them; drums where the rooms will be.
      const below = DOOR.portal.bottom;
      add('hull', drum((below - SKIRT) / 2, R), [0, (below + SKIRT) / 2, 0], 0, 0, 0.3);
      add('hull', drum(0.2, hullRadius(BULKHEAD)), [0, BULKHEAD + 0.2, 0]);
      add('hull', rapier.ColliderDesc.cone((TIP - BULKHEAD - 0.4) / 2, hullRadius(BULKHEAD + 0.4)), [0, (TIP + BULKHEAD + 0.4) / 2, 0], 0, 0, 0.3);
      add('plug', drum((DECKS[2] - below) / 2, R), [0, (DECKS[2] + below) / 2, 0], 0, 0, 0.3);
      const bands = 3;
      for (let n = 0; n < bands; n++) {
        const y0 = DECKS[2] + ((BULKHEAD - DECKS[2]) * n) / bands;
        const y1 = DECKS[2] + ((BULKHEAD - DECKS[2]) * (n + 1)) / bands;
        add('plug', drum((y1 - y0) / 2, hullRadius((y0 + y1) / 2)), [0, (y0 + y1) / 2, 0], 0, 0, 0.3);
      }

      // Legs: the strut from hinge to foot, the foot, and the fairing on the skirt.
      const fairing = LEGS.fairing;
      for (const a of LEGS.angles) {
        const out = LEGS.hinge.ring + (LEG_LENGTH / 2) * Math.sin(LEG_SPLAY);
        add('legs', box(0.18, LEG_LENGTH / 2, 0.16), around(a, out, LEGS.hinge.y - (LEG_LENGTH / 2) * Math.cos(LEG_SPLAY)), a, -LEG_SPLAY, 0.3);
        add('legs', drum(LEGS.foot.height / 2, LEGS.foot.radius), around(a, LEGS.foot.ring, LEGS.foot.height / 2));
        add('hull', box(fairing.width / 2, (fairing.y1 - fairing.y0) / 2, fairing.proud / 2), around(a, APOTHEM + fairing.proud / 2 - 0.05, (fairing.y1 + fairing.y0) / 2), a, 0, 0.3);
      }

      // The rails and the buffer across their foot.
      for (const side of [-1, 1]) {
        add('hull', box(RAIL.width / 2, (RAIL.top - RAIL.bottom) / 2, (RAIL.front - RAIL.back) / 2), [side * RAIL.x, (RAIL.top + RAIL.bottom) / 2, (RAIL.front + RAIL.back) / 2], 0, 0, 0.3);
      }
      add('hull', box(BUFFER.halfWidth, BUFFER.height / 2, (BUFFER.front - BUFFER.back) / 2), [0, BUFFER.height / 2, (BUFFER.front + BUFFER.back) / 2], 0, 0, 0.3);

      // The portal: two cheeks, a lintel and a sill, from the bay's lining out to its face.
      const portal = DOOR.portal;
      const depth = (portal.front - DOOR.inner) / 2;
      const midZ = (portal.front + DOOR.inner) / 2;
      const cheek = (portal.halfWidth - DOOR.halfWidth) / 2;
      for (const side of [-1, 1]) {
        add('hull', box(cheek, (portal.top - portal.bottom) / 2, depth), [side * (DOOR.halfWidth + cheek), (portal.top + portal.bottom) / 2, midZ], 0, 0, 0.3);
      }
      add('hull', box(portal.halfWidth, (portal.top - DOOR.top) / 2, depth), [0, (portal.top + DOOR.top) / 2, midZ]);
      add('hull', box(portal.halfWidth, (DOOR.sill - portal.bottom) / 2, depth), [0, (DOOR.sill + portal.bottom) / 2, midZ], 0, 0, 0.9);
    },
    () => {
      // The outer lift: its deck (the outer hatch when it is folded up), two kerbs, the gate its
      // lip makes off the ground (two bars, so that the lens takes it for a rail) and the ramp it makes on it.
      const { halfWidth, depth, thickness, kerb } = LIFT;
      deck = add('deck', box(halfWidth, thickness / 2, depth / 2), [0, LIFT.ground - thickness / 2, LIFT.from + depth / 2], 0, 0, 0.95);
      for (const side of [-1, 1]) {
        kerbs.push(add('kerbs', box(kerb.width / 2, kerb.height / 2, depth / 2), [side * (halfWidth - kerb.width / 2), LIFT.ground + kerb.height / 2, LIFT.from + depth / 2], 0, 0, 0.3));
      }
      for (const n of [1, 3]) gate.push(add('gate', box(halfWidth, LIFT.gate / 4, GATE_DEPTH), [0, LIFT.ground + (n * LIFT.gate) / 4, LIFT.to + GATE_DEPTH], 0, 0, 0.3));
      const run = Math.cos(LIFT.slope) * LIFT.lip;
      // prettier-ignore
      const wedge = rapier.ColliderDesc.convexHull(new Float32Array([
        -halfWidth, 0, 0,   halfWidth, 0, 0,
        -halfWidth, -LIFT.ground, 0,   halfWidth, -LIFT.ground, 0,
        -halfWidth, -LIFT.ground, run,   halfWidth, -LIFT.ground, run,
      ]));
      if (wedge) {
        ramp = add('ramp', wedge, [0, LIFT.ground, LIFT.to], 0, 0, 0.95);
      } else {
        // (Never seen: where no hull can be made, the plate itself as a slab.)
        rampDrop = LIFT.ground / 2;
        rampOut = run / 2;
        ramp = add('ramp', box(halfWidth, 0.03, LIFT.lip / 2), [0, LIFT.ground - rampDrop, LIFT.to + rampOut], 0, LIFT.slope, 0.95);
      }
      add('shutter', box(DOOR.halfWidth, (DOOR.top - DOOR.sill) / 2, STOP_DEPTH), [0, (DOOR.top + DOOR.sill) / 2, DOOR.z]);
    },
  ];

  const inside: (() => void)[] = [
    // The cargo bay and the crew deck: a panel behind every facet, the door's three left open below its lintel.
    () => {
      for (let i = 0; i < SIDES; i++) {
        if (DOOR.facets.includes(i)) panel('rooms', i, DOOR.portal.top, DECKS[1]);
        else panel('rooms', i, DOOR.portal.bottom, DECKS[1]);
        panel('rooms', i, DECKS[1], DECKS[2]);
      }
    },
    // The bridge: three bands of panels up the nose.
    () => {
      const bands = 3;
      for (let n = 0; n < bands; n++) {
        const y0 = DECKS[2] + ((BULKHEAD - DECKS[2]) * n) / bands;
        const y1 = DECKS[2] + ((BULKHEAD - DECKS[2]) * (n + 1)) / bands;
        for (let i = 0; i < SIDES; i++) panel('rooms', i, y0, y1);
      }
    },
    // The floors: four slabs a deck round the square well, each the shape of what it covers; the posts; the freight platform.
    () => {
      const outline: [number, number][] = [];
      for (let i = 0; i < SIDES; i++) outline.push([Math.sin((i + 0.5) * STEP) * (INNER + 0.12), Math.cos((i + 0.5) * STEP) * (INNER + 0.12)]);
      const h = WELL.half;
      const pieces: { plan: [number, number][]; spare: readonly [number, number, number, number] }[] = [
        { plan: cut(outline, 1, 1, h), spare: [4, 1.8, 0, 3.8] },
        { plan: cut(outline, 1, -1, h), spare: [4, 1.8, 0, -3.8] },
        { plan: cut(cut(cut(outline, 0, 1, h), 1, 1, -h), 1, -1, -h), spare: [1.8, 2, 3.8, 0] },
        { plan: cut(cut(cut(outline, 0, -1, h), 1, 1, -h), 1, -1, -h), spare: [1.8, 2, -3.8, 0] },
      ];
      for (const floor of DECKS) {
        for (const piece of pieces) {
          const points = new Float32Array(piece.plan.length * 6);
          piece.plan.forEach(([px, pz], n) => {
            points.set([px, 0, pz, px, -SLAB, pz], n * 6);
          });
          const hull = rapier.ColliderDesc.convexHull(points);
          // (Never seen: where no hull can be made, a plain slab inside the piece.)
          if (hull) add('rooms', hull, [0, floor, 0], 0, 0, 0.9);
          else add('rooms', box(piece.spare[0], SLAB / 2, piece.spare[1]), [piece.spare[2], floor - SLAB / 2, piece.spare[3]], 0, 0, 0.9);
        }
      }
      const post = WELL.half + 0.03;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('rooms', box(WELL.post / 2, (DECKS[2] - DECKS[0] + SLAB) / 2, WELL.post / 2), [sx * post, (DECKS[2] + DECKS[0] - SLAB) / 2, sz * post], 0, 0, 0.3);
      freight = add('rooms', box(WELL.platform, WELL.thickness / 2, WELL.platform), [0, DECKS[0] - WELL.thickness / 2, 0], 0, 0, 0.95);
    },
    // The furniture, as rooms.ts stands it.
    () => {
      add('rooms', box(0.55, 0.55, 1.75), [-4.75, DECKS[0] + 0.55, 0], 0, 0, 0.3);
      for (const i of [7, 8, 9]) against(i, 0, 1.1, 1.5, 0.5);
      for (const i of [6, 7, 17]) against(i, 1, 1.3, 2.9, 0.85);
      against(18, 1, 1.4, 0.9, 0.6);
      for (const i of [23, 0, 1]) against(i, 2, facetWidth(INNER) - 0.04, 0.9, 0.55);
      for (const i of [6, 18]) against(i, 2, 1.1, 1.5, 0.5);
      for (const id of ['destination', 'route', 'clock', 'plan', 'view', 'manifest', 'plaque'] as const) backing(id);
    },
  ];

  return {
    body,
    outside,
    inside,
    built(part) {
      if (part === 'outside') outsideBuilt = true;
      else insideBuilt = true;
      // What moved while it was not there yet is put where it is now.
      platformY = Number.NaN;
      freightY = Number.NaN;
      apply();
    },
    moveTo(nx, ny, nz) {
      _at.x = nx;
      _at.y = ny;
      _at.z = nz;
      body.setTranslation(_at, true);
    },
    setSolid(on) {
      if (on === solid) return;
      solid = on;
      apply();
    },
    setLegs(out) {
      if (out === legsOut) return;
      legsOut = out;
      apply();
    },
    setPlatform(py, fold, nextLip) {
      if (!deck || !ramp) return;
      if (py !== platformY || fold !== platformFold) {
        platformY = py;
        platformFold = fold;
        // Folded up it turns about the hinge on its inner edge: the deck's middle swings up and in.
        const angle = (1 - fold) * HALF_PI;
        const half = LIFT.depth / 2;
        const drop = LIFT.thickness / 2;
        place(deck, 0, py - drop * Math.cos(angle) + half * Math.sin(angle), LIFT.from + drop * Math.sin(angle) + half * Math.cos(angle));
        deck.setRotationWrtParent(_q.setFromAxisAngle(ACROSS, -angle));
        for (let i = 0; i < kerbs.length; i++) place(kerbs[i], (i === 0 ? -1 : 1) * (LIFT.halfWidth - LIFT.kerb.width / 2), py + LIFT.kerb.height / 2, LIFT.from + half);
        for (let i = 0; i < gate.length; i++) place(gate[i], 0, py + ((2 * i + 1) * LIFT.gate) / 4, LIFT.to + GATE_DEPTH);
        place(ramp, 0, py - rampDrop, LIFT.to + rampOut);
      }
      const flat = fold >= 0.999;
      if (flat === level && nextLip === lip) return;
      level = flat;
      lip = nextLip;
      apply();
    },
    setShutter(open) {
      if (open === shutterOpen) return;
      shutterOpen = open;
      apply();
    },
    setFreight(fy) {
      if (!freight || fy === freightY) return;
      freightY = fy;
      place(freight, 0, fy - WELL.thickness / 2, 0);
    },
    get count() {
      return solids.length;
    },
    dispose() {
      // Its shapes go with it.
      world.removeRigidBody(body);
      solids.length = 0;
    },
  };
}
