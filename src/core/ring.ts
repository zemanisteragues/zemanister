/**
 * The roll of the picture, worked out once a frame: whether the world on show is a ring, where
 * the roll's centre lies and how wide its level column is, and the numbers the shaders roll
 * and unroll the land by (src/render/bend.ts: slot 5 of the bend's uniform, and the shadow
 * pass's own array). What a ring is, and the arithmetic of its roll, is written down in
 * src/contract/ring.ts; this system is the writer of that module's `ROLL` (the three numbers
 * of it that a trip sinks and slides a ring by are written a second time, ahead of it: below).
 *
 * WHY THE CORE OWNS IT. As with the lean (src/core/lean.ts): a world's systems are updated
 * only while their world is shown, so a pack that wrote the uniform could never take its roll
 * away again, and the next world would be drawn rolled up. This system has its turn on every
 * frame whatever is shown and writes zeros unless a ring is the world IN THE PICTURE
 * (`ctx.worlds.shown`). With the radius 0 every shader hands back what it was given, bit for
 * bit, and `ROLL.active` is false: every helper of the contract then answers as on flat land.
 *
 * It runs after the rover and the camera, whose frame it reads, after the edge system
 * (src/core/edge.ts: floats 0 to 7) and the lean (floats 8 to 19); its own are 20 to 23. The
 * rig, which has its turn first, reads last frame's roll: a quarter of a metre of the centre
 * at full speed, which shows nowhere. (Not so of what a trip sinks and slides the ring by: a
 * ring sinks a third of a metre a frame under a climbing ship, and the rig keeps the lens
 * inside the bore by the floor. So world/space/handover.ts, which has its turn before the
 * rig's, writes `ROLL.floor`, `slide` and `middle` where it places a rolled ring's group; this
 * system writes the same three again here, and is the one writer of everything else.) Where the rover is put somewhere at once
 * ('rover:teleport', 'rover:respawn', 'world:change') the roll is measured again in that
 * event, before anything draws, and on 'rover:shift' the centre goes with the rover by the
 * vector itself, in the handler.
 *
 * THE CENTRE AND THE COLUMN are a function of where the rover is, never of who has it
 * (`ringCentre`): within RING.pad[0] metres of the pad's z along the ring the centre IS the
 * pad's z and the level column RING.craft wide, so that a ship, its lift and the rover on it
 * stand in one rigid column; from there to RING.pad[1] both ease to the rover's z and
 * RING.flat; beyond, the rover is the bottom of the ring. The function is continuous, so
 * nothing is eased in time, with reduced motion or without, and a placement lands on it.
 * Through a ship's trip (`ctx.flight.phase`) the pad's values hold: the ship stands on the
 * pad's place and never moves, so the pad's z is the middle of its column for all of the trip.
 * They hold too while no rover stands over the ring. The floor and the slide are `SUNK`
 * (src/contract/space.ts). A ring that a trip has SUNK is rolled from its floor as drawn. One
 * that a trip SLIDES along itself (the helm's drift and steer, up to 20 m) is not rolled round
 * a centre that slides with it: the centre stays the craft's own place and the LAND slides
 * through the roll under the ship, as it does under a rover that drives. (With the centre
 * slid, the ship stood up to 20 m off it: the far side of its hull, 6 m from its axis, left
 * the level column from a slide of 14 m and was drawn narrow.)
 *
 * WHAT IS IN VIEW. three leaves a thing out of the picture when its bounding sphere is out of
 * view, and the sphere is where the thing STANDS. On a ring nearly nothing is drawn where it
 * stands: the land 189 m ahead is a wall, the far side is overhead. So while a ring is on
 * show this system stands in for three's two tests of a view (`Frustum.intersectsSphere`,
 * which its tests of a mesh, of a batch of instances and of a sprite all come down to, and
 * `intersectsBox`, which the plants ask), chained on whatever stood there (the lean's, or
 * three's own):
 *  - for the picture's frustum the sphere is tested where it is DRAWN: its centre through
 *    `ringMap`, the shader's arithmetic, and its radius by the most the roll stretches a
 *    length (STRETCH; more for what reaches under the floor);
 *  - for a light's shadow frustum it is tested at its image nearest the roll's centre
 *    (`ringNear`): the shadow pass draws the strip unrolled, not rolled (and as it stands
 *    where the unroll is not in three's shaders);
 *  - a box is judged by the sphere round it: what the roll makes of a box is no box;
 *  - what is no part of the ring's picture is tested as it stands, as ever. That is whatever
 *    is asked through a frustum whose sides are parallel and that is no light's (the post
 *    chain draws its one triangle through such a view; the picture's is a perspective), and
 *    whatever stands outside the ring's own cell of the lattice (a world that is uploaded
 *    while the ring is still on show is drawn from above its own centre, a kilometre off).
 *    Tested rolled, either would be left out of a draw it belongs in.
 * The shadow frusta are found by walking the scene once whenever a ring comes into the
 * picture and on 'quality:change'. If three's lights no longer say which frustum is theirs,
 * the test is "drawn OR unrolled OR as it stands", which never leaves out a thing that is in
 * view ('either'). If a mesh and a sprite no longer come through that one test of a sphere,
 * three's tests are left alone, and instead nothing under the ring's own group is tested for
 * the view at all while it is on show ('plain': some dozens of draw calls more; said once).
 * While no ring is on show both tests are the functions that were there.
 *
 * RULES. Nothing is allocated per frame or per test (the tests are asked for every thing in
 * the picture, in every pass). Nothing here may throw. `dispose` zeroes slot 5, the shadow
 * pass's array and `ROLL`, and puts back each test that is still this module's. No pack and
 * no other system writes any of them. Reckoned, not driven.
 *
 * URL: `?ring=flat` keeps the radius at 0 (the strip is drawn level: for comparison).
 *
 * DEBUG: `window.__zemanister.systems.ring.debug`: `active`, `world`, `centre`, `source`,
 * `radius`, `length`, `flat`, `floor`, `slide`, `middle`, `wraps` and `last` (carries round a
 * ring), `uniform` and `shadow` (the two arrays), `unrolled`, `map(x, y, z)`, `rise(x, z)`,
 * `view`, `standing`, `shadows`, `set(on)`.
 */
import * as THREE from 'three';
import { LATTICE, worldById } from '../config';
import { RING, ROLL, ringCentre, ringLength, ringMap, ringNear, ringRiseAt } from '../contract/ring';
import { SUNK } from '../contract/space';
import { BEND, BEND_SHADOW, bendReady, unrollReady } from '../render/bend';
import type { GameContext, System, WorldDef, WorldId } from '../types';

/**
 * The most the roll stretches a length of what stands on the land. Rolled whole it only
 * shortens (by `(radius - height) / radius`); in the blend between the level column and the
 * roll the land is sheared as well as stretched, and a length that lies aslant (up and along
 * the ring) is drawn the longest: with the column at its widest (RING.craft) by up to 1.20,
 * reckoned on the floor 65 m from the centre (1.12 along the ring alone; 1.13 with the 13.7 m
 * column of the spawn; 1.22 over the allowance for what reaches 10 m under the floor, where
 * the hull's skin is 1.5 m under it). A sphere taken this much larger holds everything that
 * is drawn of what stands inside it. It is enough only while the column is never wider than
 * RING.craft's 20 m: one of 24 m stretches 1.25 and would need 1.3. Reckoned, not driven.
 */
const STRETCH = 1.25;
/** Half the lattice the worlds stand on: what stands further than this from the ring's centre, on either axis, stands in another world's cell. */
const HALF_CELL = LATTICE / 2;
/** Two sides of a view are parallel (a view with no perspective) when their normals' dot product is under this. */
const PARALLEL = -0.999999;
/** How often what stands under the ring's group is gone through again where three's tests could not be replaced ('plain'), seconds. */
const LOOSEN_EVERY = 1;

type SphereTest = (this: THREE.Frustum, sphere: THREE.Sphere) => boolean;
type BoxTest = (this: THREE.Frustum, box: THREE.Box3) => boolean;
/**
 * How a view is tested while a ring is on show: 'mapped', a light's frustum unrolled and the
 * picture's rolled; 'either', drawn or unrolled or as it stands (three does not say which
 * frustum is a light's); 'plain', three's tests untouched (a mesh or a sprite does not come
 * through the one test of a sphere).
 */
type ViewMode = 'mapped' | 'either' | 'plain';

/** What stood in three's two tests when this module's took their place, and what they chain on. three's own until then. */
let sphereBefore: SphereTest = THREE.Frustum.prototype.intersectsSphere;
let boxBefore: BoxTest = THREE.Frustum.prototype.intersectsBox;
/** This module's two tests stand in three's place. */
let standing = false;
let mode: ViewMode = 'plain';
/** The frusta of the lights that cast shadows: tested unrolled. */
const shadowFrusta = new Set<THREE.Frustum>();
/** The scene z of the middle of the ring that is rolled (its x is `ROLL.middle`): its cell of the lattice lies round the two. */
let ringZ = 0;
const _sphere = new THREE.Sphere();
const _round = new THREE.Sphere();
const _drawn = { y: 0, z: 0 };

/** three's test of a sphere against a view, on a ring (see WHAT IS IN VIEW). The sphere is the caller's: it is left as it is. */
function ringSphere(this: THREE.Frustum, sphere: THREE.Sphere): boolean {
  if (!ROLL.active) return sphereBefore.call(this, sphere);
  const center = sphere.center;
  const radius = sphere.radius;
  if (shadowFrusta.has(this)) {
    // A light's: the shadow pass draws every caster at its image nearest the roll's centre, or as it stands where the unroll is not in.
    if (!unrollReady()) return sphereBefore.call(this, sphere);
    _sphere.center.set(center.x, center.y, ringNear(center.z, ROLL.centre));
    _sphere.radius = radius;
    return sphereBefore.call(this, _sphere);
  }
  // No part of the ring's picture: a view without perspective (the post chain's), or a thing in another world's cell.
  const planes = this.planes;
  if (mode === 'mapped' && planes[0].normal.dot(planes[1].normal) < PARALLEL) return sphereBefore.call(this, sphere);
  if (Math.abs(center.x - ROLL.middle) > HALF_CELL || Math.abs(center.z - ringZ) > HALF_CELL) return sphereBefore.call(this, sphere);
  // Where it is drawn. What reaches under the floor is drawn longer along the ring than it is.
  ringMap(center.y, center.z, _drawn);
  const under = radius - (center.y - ROLL.floor);
  _sphere.center.set(center.x, _drawn.y, _drawn.z);
  _sphere.radius = radius * STRETCH * (under > 0 ? 1 + under / RING.radius : 1);
  if (sphereBefore.call(this, _sphere)) return true;
  if (mode !== 'either') return false;
  // Which frustum is a light's cannot be told: unrolled, or as it stands, will do as well.
  _sphere.center.set(center.x, center.y, ringNear(center.z, ROLL.centre));
  _sphere.radius = radius;
  return sphereBefore.call(this, _sphere) || sphereBefore.call(this, sphere);
}

/** three's test of a box against a view, on a ring: by the sphere round the box. */
function ringBox(this: THREE.Frustum, box: THREE.Box3): boolean {
  if (!ROLL.active || box.isEmpty()) return boxBefore.call(this, box);
  const min = box.min;
  const max = box.max;
  _round.center.set((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  _round.radius = Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2;
  return ringSphere.call(this, _round);
}

/**
 * Do a mesh and a sprite still come through three's one test of a sphere against a view, and
 * do its lights say which frustum is theirs? Asked once, as the renderer asks, with a test
 * that only counts (the lean proves the same: src/core/lean.ts `widenView`).
 */
function proveView(): ViewMode {
  const proto = THREE.Frustum.prototype;
  const stood: SphereTest = proto.intersectsSphere;
  let through = 0;
  const geometry = new THREE.BufferGeometry();
  geometry.boundingSphere = new THREE.Sphere();
  try {
    proto.intersectsSphere = () => {
      through++;
      return true;
    };
    const view = new THREE.Frustum();
    new THREE.Mesh(geometry).intersectsFrustum(view);
    new THREE.Sprite().intersectsFrustum(view);
  } catch {
    through = 0;
  } finally {
    proto.intersectsSphere = stood;
  }
  if (through !== 2) {
    console.error('[zemanister] the roll was not put into the test of what is in view: three is not shaped as expected, and on a ring nothing of its land is tested for the view');
    return 'plain';
  }
  return typeof (THREE.LightShadow.prototype as { getFrustum?: unknown }).getFrustum === 'function' ? 'mapped' : 'either';
}

/** A light that casts shadows gives its frustum to `shadowFrusta`. */
function noteLight(node: THREE.Object3D): void {
  const light = node as { isLight?: boolean; shadow?: { getFrustum?(): THREE.Frustum } };
  if (light.isLight === true && light.shadow && typeof light.shadow.getFrustum === 'function') shadowFrusta.add(light.shadow.getFrustum());
}

/** Put this module's two tests in three's place, chained on what stands there. Nothing in 'plain'. */
function ringView(): void {
  if (standing || mode === 'plain') return;
  const proto = THREE.Frustum.prototype;
  sphereBefore = proto.intersectsSphere;
  boxBefore = proto.intersectsBox;
  proto.intersectsSphere = ringSphere;
  proto.intersectsBox = ringBox;
  standing = true;
}

/** Each test that is still this module's is what it replaced again. (What they chained on is kept: a caller that held on to one still gets an answer.) */
function plainView(): void {
  if (!standing) return;
  const proto = THREE.Frustum.prototype;
  if (proto.intersectsSphere === ringSphere) proto.intersectsSphere = sphereBefore;
  if (proto.intersectsBox === ringBox) proto.intersectsBox = boxBefore;
  standing = false;
}

export interface RingSystem extends System {
  readonly debug: {
    /** A ring is rolled in the picture right now (the contract's `ROLL.active`). */
    readonly active: boolean;
    /** The ring that is the world on show, rolled or not; null where the world on show is no ring, or none is. */
    readonly world: WorldId | null;
    /** The roll's centre, scene z: the craft's own place, whatever a trip slides the land by (`slide` is not in it). And what it was taken from: 'pad' while it IS the pad's z (within RING.pad[0] of it, through a ship's trip, with no rover over the ring), 'rover' otherwise. */
    readonly centre: number;
    readonly source: 'rover' | 'pad';
    /** The radius in force (0: nothing is rolled), the ring's length, the level column's half-width. */
    readonly radius: number;
    readonly length: number;
    readonly flat: number;
    /** Where a trip has the ring drawn off its own place: its floor's scene y, its slide along z, and the scene x of its middle line. */
    readonly floor: number;
    readonly slide: number;
    readonly middle: number;
    /** Carries round a ring since the page was opened, and the last one's move along z. */
    readonly wraps: number;
    readonly last: { readonly dz: number };
    /** The bend's array itself (render/bend.ts `BEND`: this system's floats are 20 to 23) and the shadow pass's (`BEND_SHADOW`). */
    readonly uniform: Float32Array;
    readonly shadow: Float32Array;
    /** The unroll is in three's shaders (`unrollReady`): false, shadows end at the Meridian. */
    readonly unrolled: boolean;
    /** Where the picture draws a point of the scene; the point itself while nothing is rolled. Allocates: for checks. */
    map(x: number, y: number, z: number): { x: number; y: number; z: number };
    /** Metres the drawn floor stands over the flat one at a place of the world (`ringRiseAt`). */
    rise(x: number, z: number): number;
    /** How a view is tested on a ring (see WHAT IS IN VIEW), whether this system's tests stand in three's place right now, and how many frusta are tested unrolled. */
    readonly view: ViewMode;
    readonly standing: boolean;
    readonly shadows: number;
    /** false: nothing is rolled, whatever is shown. true: a ring on show is rolled, whatever the URL says. null: back to its own (`?ring=flat`, or rolled). */
    set(on: boolean | null): void;
  };
}

export function createRing(ctx: GameContext): RingSystem {
  /** ?ring=flat: the strip is drawn level. */
  const flatAsked = ctx.params.get('ring') === 'flat';
  /** `debug.set`. */
  let forced: boolean | null = null;
  /** The ring on show, rolled or not. */
  let shownRing: WorldDef | null = null;
  /** The ring that is rolled in the picture. */
  let rolled: WorldDef | null = null;
  /** The centre goes by the rover: it stands over the ring and no ship's trip is under way. */
  let tracking = false;
  /** The rover's z the centre was last worked out from, as the world stands. */
  let roverZ = 0;
  let source: 'rover' | 'pad' = 'pad';
  let wraps = 0;
  const last = { dz: 0 };
  const found = { centre: 0, flat: RING.flat as number };
  /** 'plain': what was taken out of three's test of the view, to be put back, and the seconds since the ring's group was last gone through. */
  const loosened: THREE.Object3D[] = [];
  let sinceLoosen = LOOSEN_EVERY;

  mode = proveView();

  const loosen = (node: THREE.Object3D): void => {
    if (!node.frustumCulled) return;
    node.frustumCulled = false;
    loosened.push(node);
  };
  const tighten = (): void => {
    for (let i = 0; i < loosened.length; i++) loosened[i].frustumCulled = true;
    loosened.length = 0;
    sinceLoosen = LOOSEN_EVERY;
  };

  const collect = (): void => {
    shadowFrusta.clear();
    if (mode === 'mapped') ctx.scene.traverse(noteLight);
  };

  /** Nothing is rolled: the uniform's four floats, the shadow pass's array and the contract's state, as they are before a ring is shown. */
  const rest = (): void => {
    BEND.fill(0, 20, 24);
    BEND_SHADOW.fill(0);
    ROLL.active = false;
    ROLL.centre = 0;
    ROLL.flat = RING.flat;
    ROLL.floor = 0;
    ROLL.slide = 0;
    ROLL.middle = 0;
    source = 'pad';
    if (rolled !== null) {
      rolled = null;
      plainView();
      tighten();
    }
  };

  /** Write the roll of `ring` from where the centre was last taken. */
  const write = (ring: WorldDef): void => {
    if (tracking) {
      ringCentre(roverZ, ring.pad.z, found);
    } else {
      found.centre = ring.pad.z;
      found.flat = RING.craft;
    }
    // The centre is the craft's own place in the scene: the rover's z, or the ship's, which
    // stands on the pad's place and never moves. A trip that slides the ring along itself
    // (SUNK's z: the helm) slides the LAND through the roll, and the ship stays the middle of
    // its level column. (Under a rover that flies itself a ring is slid in x only: SUNK's z
    // is 0 whenever the centre goes by the rover.) The floor is where the trip has it DRAWN
    // (SUNK's y); all of SUNK is zero at every other time.
    const centre = found.centre;
    ROLL.active = true;
    ROLL.centre = centre;
    ROLL.flat = found.flat;
    ROLL.floor = SUNK[1];
    ROLL.slide = SUNK[2];
    ROLL.middle = ring.center[0] + SUNK[0];
    ringZ = ring.center[1] + SUNK[2];
    BEND[20] = centre;
    BEND[21] = RING.radius;
    BEND[22] = SUNK[1];
    BEND[23] = found.flat;
    // Read only by the depth programs, and only where the unroll is in three's shaders.
    if (unrollReady()) {
      BEND_SHADOW[20] = centre;
      BEND_SHADOW[21] = -RING.radius;
    }
    source = found.flat === RING.craft ? 'pad' : 'rover';
  };

  const measure = (): void => {
    // The world in the picture: during a trip that is not always the one the rover is on, and in open space it is none.
    const id = ctx.worlds.shown;
    const world = id === null ? null : worldById(id);
    // (A world with no entry in the table is no ring: nothing here may throw.)
    shownRing = world && ringLength(world) > 0 ? world : null;
    const ring = shownRing !== null && bendReady() && (forced ?? !flatAsked) ? shownRing : null;
    if (ring === null) {
      rest();
      return;
    }
    if (rolled !== ring) {
      rolled = ring;
      collect();
      ringView();
    }
    // By the rover, wherever it stands over this ring: on its wheels, in the air, or flying
    // itself. Not through a ship's trip, where the pad's values hold from the lift to the lift.
    const rover = ctx.rover;
    tracking = false;
    if (rover && ctx.flight?.phase == null) {
      const p = rover.position;
      if (ctx.worlds.at(p.x, p.z) === ring) {
        tracking = true;
        roverZ = p.z;
      }
    }
    write(ring);
  };

  const offs = [
    ctx.events.on('rover:shift', ({ dz, by }) => {
      if (by === 'ring') {
        wraps++;
        last.dz = dz;
      }
      // The centre goes with the rover in the same step, whoever moved it, by the vector and
      // not by `rover.position`: nothing drawn before this system's next turn may find the
      // roll where the rover was. (Carried round, that is one length: the picture's period.)
      if (rolled !== null && tracking) {
        roverZ += dz;
        write(rolled);
      }
    }),
    // Put somewhere at once (a reset, a recall, a quick trip, another world): measured there
    // and then, so that the rig, which has its turn before this system's, places the lens over
    // the land as it will be drawn.
    ctx.events.on('rover:teleport', measure),
    ctx.events.on('rover:respawn', measure),
    ctx.events.on('world:change', measure),
    // A tier may switch the sun's shadow on or off: its frustum is looked up again.
    ctx.events.on('quality:change', () => {
      if (rolled !== null) collect();
    }),
  ];

  return {
    update(dt) {
      measure();
      if (rolled === null || mode !== 'plain') return;
      // three's tests could not be replaced: what stands under the ring's group is not tested for the view while it is on show.
      sinceLoosen += dt;
      if (sinceLoosen < LOOSEN_EVERY) return;
      sinceLoosen = 0;
      ctx.worlds.root(rolled.id).traverse(loosen);
    },
    dispose() {
      for (const off of offs) off();
      rest();
      shadowFrusta.clear();
      shownRing = null;
    },
    debug: {
      get active() {
        return ROLL.active;
      },
      get world() {
        return shownRing === null ? null : shownRing.id;
      },
      get centre() {
        return ROLL.centre;
      },
      get source() {
        return source;
      },
      get radius() {
        return BEND[21];
      },
      length: RING.length,
      get flat() {
        return ROLL.flat;
      },
      get floor() {
        return ROLL.floor;
      },
      get slide() {
        return ROLL.slide;
      },
      get middle() {
        return ROLL.middle;
      },
      get wraps() {
        return wraps;
      },
      last,
      uniform: BEND,
      shadow: BEND_SHADOW,
      get unrolled() {
        return unrollReady();
      },
      map(x, y, z) {
        const out = { y, z };
        if (ROLL.active) ringMap(y, z, out);
        return { x, y: out.y, z: out.z };
      },
      rise(x, z) {
        return ringRiseAt(x, z);
      },
      get view() {
        return mode;
      },
      get standing() {
        return standing;
      },
      get shadows() {
        return shadowFrusta.size;
      },
      set(on) {
        forced = on;
        measure();
      },
    },
  };
}
