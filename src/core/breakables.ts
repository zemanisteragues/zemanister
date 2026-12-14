/**
 * Props that break when rammed.
 *
 * Whoever built a prop registers it with the two closures that know how it is drawn (see
 * BreakableDef); this service does the rest. Every fixed step, before the physics runs, it
 * looks where the rover's hull will be a step and a half from now. A prop in the way of a
 * hull moving at the prop's break speed or more gives way at once, before the two have
 * touched, so the rover is never stopped: the prop's colliders are switched off, its pieces
 * become loose bodies, struck as a real hit would strike them, and the rover pays the
 * designed share of its speed. The speed that counts is that of the hull where it meets the
 * prop (its own, plus what its yaw adds at a corner), from any side: nose on, a slide into it,
 * a landing on top of it. Should the look-ahead ever miss, the contact is caught one step
 * later, with the speed the rover had the step before, which it is then given back.
 *
 * Broken props come back out of sight (see `mayReturn`), and at once when the visitor changes
 * worlds, fast-travels or starts an activity where they lie.
 *
 * A prop may also be broken by hand (`BreakableHandle.break`), and QUIETLY: by something that
 * is not the visitor's doing (Earth's big wave over the deck chairs). A quiet break topples
 * the prop and brings it back by the same rules, but is not counted in `total` and sends no
 * 'prop:break': whoever breaks it makes its own noise.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { WORLDS, worldAt, zoneById } from '../config';
import { EDGE, edgeFall } from '../contract/edge';
import { TUNING } from '../vehicle/tuning';
import { createBreakFx, type BreakFx } from '../world/breakage';
import type { EventBus } from './events';
import type {
  BreakableDef,
  BreakableHandle,
  BreakablesApi,
  BreakHit,
  BreakKind,
  BreakPiece,
  DynamicHandle,
  GameContext,
  GameEvents,
  PhysicsApi,
  System,
  WorldId,
} from '../types';

export type BreakablesSystem = System &
  BreakablesApi & {
    /** Called once the context exists (the service is created before it, like `interactions`). */
    attach(ctx: GameContext): void;
    /** Props registered now, on one world or on all: for checks that a world left nothing behind. */
    registered(world?: WorldId): number;
  };

/** Speed (m/s) of the hull where it meets the prop at which each kind gives way. */
const BREAK_SPEED: Readonly<Record<BreakKind, number>> = { post: 4.5, sign: 4.5, cone: 1.5, rail: 6, panel: 6, mast: 9 };
/** Share of its speed the rover keeps. */
const CARRY: Readonly<Record<BreakKind, number>> = { post: 0.86, sign: 0.85, cone: 0.97, rail: 0.75, panel: 0.7, mast: 0.6 };
/** No prop gives way to a rover slower than this: below it the contacts are not worth reading. */
const SLOWEST = 1.5;

/** The hull's box when the rover does not say (see RoverApi.footprint). */
const FOOTPRINT = { halfWidth: 0.93, halfLength: 1.3, bottom: 0.36, top: 1.56 } as const;
/**
 * The box that is swept starts this far above the wheel bottoms, not at the hull's underside:
 * the wheels are rays, so a rover coming down on a rail or a cone would ride it like ground.
 */
const SWEEP_FROM = 0.1;
/** How far ahead the hull is looked for, in steps: contact is always at least half a step away when a prop gives way. */
const LOOK_AHEAD = 1.5;
/**
 * A prop whose top is no higher than this above the rover's wheel bottoms is under the rover,
 * not in front of it: the rover is coming down on it, or sits on it. It gives way at any
 * speed, or a slow landing would leave the rover perched on a rail with its wheels in the air.
 */
const UNDERFOOT = 0.55;
/** What is crushed underfoot is pushed out at least this fast, m/s. */
const CRUSH_SPEED = 2.5;
/** A hull this close to a prop has its contacts read on the next step (metres beyond the swept box). */
const NEAR = 0.6;
/** Edge of a cell of the spatial hash, metres. */
const CELL = 8;

/** A broken prop is put back once it has been down this long, … */
const RETURN_AFTER = 20;
/** … the rover is this far away, … */
const RETURN_CLEAR = 45;
/** … and its spot and its pieces are out of the camera's view, or this far from the camera. */
const RETURN_UNSEEN = 110;
/** Seconds between two looks at what may come back. */
const RETURN_EVERY = 0.5;
/** Props whose pieces may lie about at once; past that the oldest pieces are cleared away. */
const MAX_FALLEN = 30;
/** Starting an activity puts back what lies broken in its zone and this far around it. */
const ACTIVITY_MARGIN = 10;
/** A piece whose origin is this far under the ground has been pushed through it: it is removed. */
const SUNK = 0.1;
/**
 * A piece that has gone off a deck is dropped this far above its world's `fallY - 20`, where
 * the physics would fetch it home: fetched, a fallen pole stands upright on its prop's spot
 * again as a loose body. More than the fastest piece falls in one step.
 */
const FLOOR_MARGIN = 3;
/** The same for a piece thrown off the map: dropped this far short of where the physics fetches it (recallRadius + 12). */
const STRAY_MARGIN = 9;
/**
 * And on a world that ends in its own curve, where the physics fetches a loose body
 * `EDGE.loose` past the radius (the rover drives on out there and is carried round, and a
 * piece it had pushed along would be left lying on bare ground in plain view, on one side of
 * the carry only): a piece is dropped this far short of that. More than the fastest piece
 * flies in one step.
 */
const STRAY_SHORT = 3;
/**
 * A piece that has been all but still for this long is put to sleep. Left to themselves a
 * round shaft rocking on a facet, or a flag pole balanced on its cloth, stay awake for good.
 */
const SETTLE_AFTER = 2;
/** "All but still": linear and angular speed, squared (as for the kit's drums). */
const QUIET_LINEAR = 0.0225;
const QUIET_ANGULAR = 0.16;

/** The struck point of a piece leaves a little faster than the hull that struck it, so the two part. */
const STRUCK = 1.06;
/** Fastest a piece is set spinning, rad/s. */
const MAX_SPIN = 9;
/**
 * Pieces are thrown clear of the rover's path, to the side they stood on (a prop struck dead
 * centre picks one): sideways at this share of the hit speed, dead centre and at the hull's edge.
 */
const SIDE_THROW = [0.09, 0.2] as const;
/**
 * A post or a sign goes aside at least this fast (m/s), short of `SIDE_MOST` of the hit speed.
 * Tapped at the speed it just gives way at, it would otherwise come down in front of the nose
 * and be ploughed along. A sign's plate is wider than the rover and leaves at about its pace:
 * it needs more, or it rides along over the roof.
 */
const SIDE_LEAST: Readonly<Record<BreakKind, number>> = { post: 2, sign: 3, cone: 0, rail: 0, panel: 0, mast: 0 };
const SIDE_MOST = 0.45;
/** A prop this far off the centre line, as a share of the hull's half width, has a side of its own. */
const OFF_CENTRE = 0.15;
/**
 * Something tall also leans that way as it goes (rad/s, at a crawl and flat out), so that its
 * top comes down beside the rover and not on it: a slow rover is still under a post it has
 * just struck when the post comes down.
 */
const LEAN = [2.4, 1.1] as const;
/** Height of a piece's middle above where it was struck at which it counts as tall, metres. */
const TALL = 1.5;
/**
 * A post or a panel that is not tall gets this share of the lean all the same. Struck through
 * its middle it leaves upright, and one that can stand (a tripod, a row of boards struck end
 * on) would then ride the bumper for as long as the rover drives. Less for what is broad
 * across the rover's path, which the lean would only spin in its own plane. (A cone is meant
 * to be punted as it stands.)
 */
const LEAN_LEAST: Readonly<Record<BreakKind, number>> = { post: 0.6, sign: 0, cone: 0, rail: 0, panel: 0.6, mast: 0 };
/**
 * A piece may ask to be driven through: `BreakPiece.hullFree`, in seconds (see
 * `CarveDef.hullFree` in world/breakage). For that long, and until the rover is this far (metres,
 * beyond the prop's own reach) from it, it does not touch the rover's hull.
 */
const HULL_CLEAR = 2.2;
/** Length of a rope that never comes taut, metres (see `shatter`). */
const SLACK = 1e6;

const STORE_KEY = 'zemanister.stats.v1';

/** An oriented box: centre, its three axes as rows, half sizes. */
interface Box {
  x: number;
  y: number;
  z: number;
  a: Float64Array;
  hx: number;
  hy: number;
  hz: number;
}

interface Entry {
  def: BreakableDef;
  handle: BreakableHandle;
  world: WorldId;
  /** Foot of the prop. */
  x: number;
  y: number;
  z: number;
  speed: number;
  carry: number;
  /** The upright box of the part that can be struck. */
  box: Box;
  /** One box per collider that could be measured; a hit must meet one of them as well. */
  boxes: Box[];
  /** Horizontal reach from the foot of everything above. */
  reach: number;
  /** Hash cells it is filed under. */
  cells: number[];
  pieces: DynamicHandle[];
  /** Seconds each piece has been all but still, in step with `pieces`. */
  quiet: number[];
  broken: boolean;
  brokenAt: number;
  /** The sweep that last looked at it. */
  stamp: number;
  /** -1 or 1, fixed for the prop: the side its pieces go to when it is struck dead centre. */
  coin: number;
  /** Forgotten: removed by its owner, or it had nothing to topple. */
  gone: boolean;
}

function makeBox(): Box {
  return { x: 0, y: 0, z: 0, a: new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), hx: 0, hy: 0, hz: 0 };
}

/** Write the local axes of an orientation into `a` as rows. */
function setAxes(a: Float64Array, q: { x: number; y: number; z: number; w: number }): void {
  const { x, y, z, w } = q;
  a[0] = 1 - 2 * (y * y + z * z);
  a[1] = 2 * (x * y + w * z);
  a[2] = 2 * (x * z - w * y);
  a[3] = 2 * (x * y - w * z);
  a[4] = 1 - 2 * (x * x + z * z);
  a[5] = 2 * (y * z + w * x);
  a[6] = 2 * (x * z + w * y);
  a[7] = 2 * (y * z - w * x);
  a[8] = 1 - 2 * (x * x + y * y);
}

const _r = new Float64Array(9);
const _ar = new Float64Array(9);
const _t = new Float64Array(3);
const _ae = new Float64Array(3);
const _be = new Float64Array(3);

/** Do two oriented boxes overlap? (Separating axes: the three of each box and their nine cross products.) */
function overlaps(a: Box, b: Box): boolean {
  const A = a.a;
  const B = b.a;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const dot = A[i * 3] * B[j * 3] + A[i * 3 + 1] * B[j * 3 + 1] + A[i * 3 + 2] * B[j * 3 + 2];
      _r[i * 3 + j] = dot;
      // The margin keeps near-parallel edges from producing a null axis that separates nothing.
      _ar[i * 3 + j] = Math.abs(dot) + 1e-6;
    }
  }
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  for (let i = 0; i < 3; i++) _t[i] = dx * A[i * 3] + dy * A[i * 3 + 1] + dz * A[i * 3 + 2];
  _ae[0] = a.hx;
  _ae[1] = a.hy;
  _ae[2] = a.hz;
  _be[0] = b.hx;
  _be[1] = b.hy;
  _be[2] = b.hz;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(_t[i]) > _ae[i] + _be[0] * _ar[i * 3] + _be[1] * _ar[i * 3 + 1] + _be[2] * _ar[i * 3 + 2]) return false;
  }
  for (let j = 0; j < 3; j++) {
    const reach = _ae[0] * _ar[j] + _ae[1] * _ar[3 + j] + _ae[2] * _ar[6 + j] + _be[j];
    if (Math.abs(_t[0] * _r[j] + _t[1] * _r[3 + j] + _t[2] * _r[6 + j]) > reach) return false;
  }
  for (let i = 0; i < 3; i++) {
    const i1 = (i + 1) % 3;
    const i2 = (i + 2) % 3;
    for (let j = 0; j < 3; j++) {
      const j1 = (j + 1) % 3;
      const j2 = (j + 2) % 3;
      const ra = _ae[i1] * _ar[i2 * 3 + j] + _ae[i2] * _ar[i1 * 3 + j];
      const rb = _be[j1] * _ar[i * 3 + j2] + _be[j2] * _ar[i * 3 + j1];
      if (Math.abs(_t[i2] * _r[i1 * 3 + j] - _t[i1] * _r[i2 * 3 + j]) > ra + rb) return false;
    }
  }
  return true;
}

const _closest = { x: 0, y: 0, z: 0 };

/** The point of `box` nearest to (x, y, z), written to `_closest`. */
function closestOn(box: Box, x: number, y: number, z: number): void {
  const a = box.a;
  const dx = x - box.x;
  const dy = y - box.y;
  const dz = z - box.z;
  const u = Math.min(box.hx, Math.max(-box.hx, dx * a[0] + dy * a[1] + dz * a[2]));
  const v = Math.min(box.hy, Math.max(-box.hy, dx * a[3] + dy * a[4] + dz * a[5]));
  const w = Math.min(box.hz, Math.max(-box.hz, dx * a[6] + dy * a[7] + dz * a[8]));
  _closest.x = box.x + u * a[0] + v * a[3] + w * a[6];
  _closest.y = box.y + u * a[1] + v * a[4] + w * a[7];
  _closest.z = box.z + u * a[2] + v * a[5] + w * a[8];
}

function readTotal(): number {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const stored = raw ? (JSON.parse(raw) as { knocked?: unknown }) : null;
    const knocked = stored?.knocked;
    return typeof knocked === 'number' && Number.isFinite(knocked) ? Math.max(0, Math.floor(knocked)) : 0;
  } catch {
    // Private browsing or a damaged entry: count this visit only.
    return 0;
  }
}

function writeTotal(knocked: number): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ knocked }));
  } catch {
    /* see readTotal */
  }
}

export function createBreakables(scene: THREE.Scene, physics: PhysicsApi, events: EventBus<GameEvents>): BreakablesSystem {
  const rapier = physics.rapier;
  const world = physics.world;
  let ctx: GameContext | null = null;
  let fx: BreakFx | null = null;

  const cells = new Map<number, Entry[]>();
  const byCollider = new Map<number, Entry>();
  /** Every registered prop by the world it stands on: what `forget` lets go of. */
  const byWorld = new Map<WorldId, Set<Entry>>();
  /** Broken props, oldest first; and those of them whose pieces still lie about. */
  const brokenList: Entry[] = [];
  const fallen: Entry[] = [];
  /** Pieces the rover is driving through: the joint that keeps each off its hull, when and how far away that ends. */
  const passes: { joint: RAPIER.ImpulseJoint; body: RAPIER.RigidBody; until: number; clear: number }[] = [];
  let total = readTotal();
  let time = 0;
  let sinceReturn = 0;
  let stamp = 0;

  // The rover as of this step and of the one before.
  const hull = makeBox();
  const p = { x: 0, y: 0, z: 0 };
  const q = { x: 0, y: 0, z: 0, w: 1 };
  const v = { x: 0, y: 0, z: 0 };
  const w = { x: 0, y: 0, z: 0 };
  const prevV = { x: 0, y: 0, z: 0 };
  const prevW = { x: 0, y: 0, z: 0 };
  let prevSpeed = 0;
  /** A whole prop stood within reach of the hull on the last step: its contacts are worth reading. */
  let near = false;

  // Hits found by a sweep, broken once the hash is no longer being walked.
  const struck: Entry[] = [];
  const struckAt: number[] = [];
  const touched: Entry[] = [];

  const scratch = { x: 0, y: 0, z: 0 };
  const lin = { x: 0, y: 0, z: 0 };
  const ang = { x: 0, y: 0, z: 0 };
  const frustum = new THREE.Frustum();
  const viewMatrix = new THREE.Matrix4();
  const sphere = new THREE.Sphere();
  const probe = new rapier.Cuboid(1, 1, 1);
  const probeAt = { x: 0, y: 0, z: 0 };
  const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };
  const ORIGIN = { x: 0, y: 0, z: 0 };

  const file = (entry: Entry): void => {
    const x0 = Math.floor((entry.x - entry.reach) / CELL);
    const x1 = Math.floor((entry.x + entry.reach) / CELL);
    const z0 = Math.floor((entry.z - entry.reach) / CELL);
    const z1 = Math.floor((entry.z + entry.reach) / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const key = (ix + 2048) * 4096 + iz + 2048;
        let list = cells.get(key);
        if (!list) {
          list = [];
          cells.set(key, list);
        }
        list.push(entry);
        entry.cells.push(key);
      }
    }
    for (const collider of entry.def.colliders) byCollider.set(collider.handle, entry);
    let list = byWorld.get(entry.world);
    if (!list) {
      list = new Set();
      byWorld.set(entry.world, list);
    }
    list.add(entry);
  };

  const unfile = (entry: Entry): void => {
    for (const key of entry.cells) {
      const list = cells.get(key);
      if (!list) continue;
      const i = list.indexOf(entry);
      if (i >= 0) list.splice(i, 1);
      if (list.length === 0) cells.delete(key);
    }
    entry.cells.length = 0;
    for (const collider of entry.def.colliders) {
      if (byCollider.get(collider.handle) === entry) byCollider.delete(collider.handle);
    }
    byWorld.get(entry.world)?.delete(entry);
    entry.gone = true;
  };

  /** The box of one static collider, or null for a shape that has none worth testing (the prop's own box then stands alone). */
  const boxOf = (collider: RAPIER.Collider): Box | null => {
    const box = makeBox();
    const at = collider.translation();
    const turn = collider.rotation();
    setAxes(box.a, turn);
    box.x = at.x;
    box.y = at.y;
    box.z = at.z;
    const Shape = rapier.ShapeType;
    switch (collider.shapeType()) {
      case Shape.Cuboid:
      case Shape.RoundCuboid: {
        const half = collider.halfExtents();
        if (!half) return null;
        box.hx = half.x;
        box.hy = half.y;
        box.hz = half.z;
        return box;
      }
      case Shape.Cylinder:
      case Shape.RoundCylinder:
      case Shape.Cone:
        box.hx = box.hz = collider.radius();
        box.hy = collider.halfHeight();
        return box;
      case Shape.Capsule:
        box.hx = box.hz = collider.radius();
        box.hy = collider.halfHeight() + collider.radius();
        return box;
      case Shape.Ball:
        box.hx = box.hy = box.hz = collider.radius();
        return box;
      case Shape.ConvexPolyhedron:
      case Shape.RoundConvexPolyhedron: {
        const points = collider.vertices();
        if (!points || points.length < 3) return null;
        let x0 = Infinity;
        let y0 = Infinity;
        let z0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        let z1 = -Infinity;
        for (let i = 0; i < points.length; i += 3) {
          x0 = Math.min(x0, points[i]);
          x1 = Math.max(x1, points[i]);
          y0 = Math.min(y0, points[i + 1]);
          y1 = Math.max(y1, points[i + 1]);
          z0 = Math.min(z0, points[i + 2]);
          z1 = Math.max(z1, points[i + 2]);
        }
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2;
        const cz = (z0 + z1) / 2;
        const a = box.a;
        box.x += cx * a[0] + cy * a[3] + cz * a[6];
        box.y += cx * a[1] + cy * a[4] + cz * a[7];
        box.z += cx * a[2] + cy * a[5] + cz * a[8];
        box.hx = (x1 - x0) / 2;
        box.hy = (y1 - y0) / 2;
        box.hz = (z1 - z0) / 2;
        return box;
      }
      default:
        return null;
    }
  };

  /* ---------------------------------------------------------------- pieces */

  const dropPiece = (piece: DynamicHandle): void => {
    physics.remove(piece);
    piece.object.removeFromParent();
  };

  const clearPieces = (entry: Entry): void => {
    for (const piece of entry.pieces) dropPiece(piece);
    entry.pieces.length = 0;
    entry.quiet.length = 0;
    const i = fallen.indexOf(entry);
    if (i >= 0) fallen.splice(i, 1);
  };

  /**
   * Set a new piece moving as the hit would: an impulse at the struck point along the hull's
   * velocity, sized so that point leaves a little faster than the hull. A post struck near its
   * foot has that end kicked on and turns over; a cone struck through its middle is punted.
   * What it gets besides depends on its `kind` (see `SIDE_LEAST`, `LEAN_LEAST`).
   */
  const kick = (body: RAPIER.RigidBody, hit: BreakHit, side: number, coin: number, kind: BreakKind): void => {
    let dx = hit.velocity.x;
    // Never down: a rover landing on a prop must not drive the pieces into the ground.
    let dy = Math.max(0, hit.velocity.y);
    let dz = hit.velocity.z;
    const length = Math.hypot(dx, dy, dz);
    if (length < 1e-3) {
      dx = 0;
      dy = 0;
      dz = -1;
    } else {
      dx /= length;
      dy /= length;
      dz /= length;
    }
    // The colliders were only just attached: without this the body has no mass yet.
    body.recomputeMassPropertiesFromColliders();
    const mass = body.mass();
    scratch.x = dx * mass;
    scratch.y = dy * mass;
    scratch.z = dz * mass;
    body.applyImpulseAtPoint(scratch, hit.point, true);
    body.velocityAtPoint(hit.point, scratch);
    const got = scratch.x * dx + scratch.y * dy + scratch.z * dz;
    body.linvel(lin);
    body.angvel(ang);
    if (Number.isFinite(got) && got > 1e-4) {
      const gain = (hit.speed * STRUCK) / got;
      lin.x *= gain;
      lin.y *= gain;
      lin.z *= gain;
      ang.x *= gain;
      ang.y *= gain;
      ang.z *= gain;
    } else {
      lin.x = dx * hit.speed * 0.5;
      lin.y = dy * hit.speed * 0.5;
      lin.z = dz * hit.speed * 0.5;
      ang.x = ang.y = ang.z = 0;
    }
    const spin = Math.hypot(ang.x, ang.y, ang.z);
    if (spin > MAX_SPIN) {
      ang.x *= MAX_SPIN / spin;
      ang.y *= MAX_SPIN / spin;
      ang.z *= MAX_SPIN / spin;
    }
    // Out of the rover's way, and a small pop off the ground.
    const flat = Math.hypot(dx, dz);
    if (flat > 1e-3) {
      const tx = dx / flat;
      const tz = dz / flat;
      const off = Math.abs(side);
      const to = off >= OFF_CENTRE ? Math.sign(side) : coin;
      const aside = to * Math.max(hit.speed * (SIDE_THROW[0] + (SIDE_THROW[1] - SIDE_THROW[0]) * off), Math.min(SIDE_LEAST[kind], hit.speed * SIDE_MOST));
      // The rover's right is travel x up.
      lin.x += -tz * aside;
      lin.z += tx * aside;
      body.worldCom(scratch);
      const tall = Math.min(1, Math.max(0, (scratch.y - hit.point.y) / TALL));
      // How hard the piece is to turn about the direction of travel, against the level line
      // across it: a row of boards struck end on rolls over, struck square it does not. (Read
      // at once: the matrix is a view of a buffer the next call into the physics reuses.)
      const inertia = body.effectiveAngularInertia();
      const along = inertia.m11 * tx * tx + 2 * inertia.m13 * tx * tz + inertia.m33 * tz * tz;
      const across = inertia.m11 * tz * tz - 2 * inertia.m13 * tx * tz + inertia.m33 * tx * tx;
      const slim = along > 1e-9 ? Math.min(1, across / along) : 1;
      const lean = to * Math.max(tall, LEAN_LEAST[kind] * slim) * (LEAN[0] + (LEAN[1] - LEAN[0]) * Math.min(1, hit.speed / 22));
      // About the direction of travel: the top goes over to that side.
      ang.x += tx * lean;
      ang.z += tz * lean;
    }
    lin.y += Math.min(2.2, 0.7 + hit.speed * 0.07);
    body.setLinvel(lin, true);
    body.setAngvel(ang, true);
  };

  /* ------------------------------------------------------------- the swap */

  /**
   * Break one prop. `side` is where it stood across the rover's path, -1 (left edge of the
   * hull) … +1. Returns false when it did not break (already down, or nothing to topple).
   * `quiet`: it was not the visitor who broke it (a wave: `BreakableHandle.break`). It goes
   * over and comes back like any other, but it is not counted among the props knocked over and
   * 'prop:break' is not sent, so nothing shakes, sounds or is announced.
   */
  const shatter = (entry: Entry, hit: BreakHit, side: number, quiet = false): boolean => {
    if (entry.broken || entry.gone) return false;
    const def = entry.def;
    for (const collider of def.colliders) if (collider.isValid()) collider.setEnabled(false);
    let pieces: BreakPiece[] = [];
    try {
      pieces = def.shatter(hit);
    } catch (err) {
      console.error('[zemanister] a breakable prop failed to shatter', err);
    }
    if (pieces.length === 0) {
      // Nothing to topple (its owner has merged it into a batch since, say): it stays whole
      // and solid, and is not asked again.
      for (const collider of def.colliders) if (collider.isValid()) collider.setEnabled(true);
      unfile(entry);
      return false;
    }
    entry.broken = true;
    entry.brokenAt = time;
    brokenList.push(entry);
    if (!quiet) {
      total++;
      writeTotal(total);
    }

    const root = ctx ? ctx.worlds.root(entry.world) : scene;
    for (const piece of pieces) {
      scene.add(piece.object);
      const handle = physics.addDynamic(piece.object, piece.colliders, {
        mass: piece.mass,
        impact: piece.impact ?? 'metal',
        startAsleep: false,
        ccd: true,
        friction: 0.6,
        restitution: 0.2,
        linearDamping: 0.08,
        angularDamping: 0.5,
      });
      // Drawn with its world, like the prop it came from (the group has no transform of its own).
      root.add(piece.object);
      kick(handle.body, hit, side, entry.coin, def.kind);
      entry.pieces.push(handle);
      entry.quiet.push(0);
      const free = piece.hullFree ?? 0;
      const chassis = ctx?.rover?.body;
      if (free > 0 && chassis) {
        // The physics lets two bodies pass through each other only by way of a joint between
        // them that says so: here a rope far too long ever to come taut.
        const joint = world.createImpulseJoint(rapier.JointData.rope(SLACK, ORIGIN, ORIGIN), handle.body, chassis, false);
        joint.setContactsEnabled(false);
        passes.push({ joint, body: handle.body, until: time + free, clear: entry.reach + HULL_CLEAR });
      }
    }
    fallen.push(entry);
    while (fallen.length > MAX_FALLEN) clearPieces(fallen[0]);

    if (fx) {
      const lamp = def.lit ? scratch : null;
      if (lamp) {
        lamp.x = entry.x;
        lamp.y = entry.y + Math.max(0.3, entry.box.hy * 2 + (def.base ?? 0) - 0.3);
        lamp.z = entry.z;
      }
      fx.burst(hit.point, hit.velocity, def.kind, lamp);
    }
    if (!quiet) {
      events.emit('prop:break', {
        kind: def.kind,
        position: new THREE.Vector3(entry.x, entry.y, entry.z),
        speed: hit.speed,
        lit: def.lit === true,
        total,
      });
    }
    return true;
  };

  const restore = (entry: Entry): void => {
    if (!entry.broken) return;
    clearPieces(entry);
    for (const collider of entry.def.colliders) if (collider.isValid()) collider.setEnabled(true);
    try {
      entry.def.restore();
    } catch (err) {
      console.error('[zemanister] a breakable prop failed to restore', err);
    }
    entry.broken = false;
    const i = brokenList.indexOf(entry);
    if (i >= 0) brokenList.splice(i, 1);
    events.emit('prop:restore', { kind: entry.def.kind, position: new THREE.Vector3(entry.x, entry.y, entry.z) });
  };

  /* -------------------------------------------------------- seeing the hit */

  /** Where `entry` stands across the rover's path, -1 … 1 (0 when there is no rover to ask). */
  const sideOf = (entry: Entry): number => {
    const across = (entry.x - p.x) * hull.a[0] + (entry.z - p.z) * hull.a[2];
    return Math.min(1, Math.max(-1, across / Math.max(0.1, hull.hx)));
  };

  /** Take the designed share of the rover's speed, in this same step. */
  const charge = (body: RAPIER.RigidBody, entry: Entry): void => {
    body.linvel(lin);
    const loss = body.mass() * (1 - entry.carry);
    scratch.x = -lin.x * loss;
    scratch.y = 0;
    scratch.z = -lin.z * loss;
    body.applyImpulse(scratch, true);
  };

  let pairWith: RAPIER.Collider | null = null;
  let touching = false;
  const noteManifold = (manifold: RAPIER.TempContactManifold): void => {
    for (let i = manifold.numContacts() - 1; i >= 0; i--) if (manifold.contactDist(i) < 0.02) touching = true;
  };
  const notePair = (other: RAPIER.Collider): void => {
    const entry = byCollider.get(other.handle);
    if (!entry || entry.broken || prevSpeed < entry.speed || touched.includes(entry) || !pairWith) return;
    touching = false;
    world.contactPair(pairWith, other, noteManifold);
    if (touching) touched.push(entry);
  };

  /**
   * What the look-ahead missed: the hull is against a prop that the rover was fast enough to
   * break a step ago. The contact has already cost the rover its speed, so the prop breaks
   * with the velocity recorded then, and the rover gets that velocity back, less its share.
   */
  const readContacts = (body: RAPIER.RigidBody): void => {
    touched.length = 0;
    for (let i = body.numColliders() - 1; i >= 0; i--) {
      pairWith = body.collider(i);
      world.contactPairsWith(pairWith, notePair);
    }
    pairWith = null;
    for (let i = 0; i < touched.length; i++) {
      const entry = touched[i];
      closestOn(entry.boxes[0] ?? entry.box, p.x, p.y, p.z);
      const hit: BreakHit = {
        point: { x: _closest.x, y: _closest.y, z: _closest.z },
        velocity: { x: prevV.x, y: prevV.y, z: prevV.z },
        speed: prevSpeed,
      };
      if (!shatter(entry, hit, sideOf(entry))) continue;
      body.linvel(lin);
      lin.x = prevV.x * entry.carry;
      lin.z = prevV.z * entry.carry;
      body.setLinvel(lin, true);
      body.setAngvel(prevW, true);
      prevV.x = lin.x;
      prevV.z = lin.z;
    }
    touched.length = 0;
  };

  const sweep = (body: RAPIER.RigidBody, dt: number): void => {
    const rover = ctx?.rover;
    const fp = rover?.footprint ?? FOOTPRINT;
    const ahead = LOOK_AHEAD * dt;
    const low = Math.min(SWEEP_FROM, fp.bottom);
    setAxes(hull.a, q);
    // Turned on by the yaw it will have gathered by then: the corners of a rover that is coming round.
    const turn = w.y * ahead;
    if (Math.abs(turn) > 1e-4) {
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      for (let row = 0; row < 9; row += 3) {
        const ax = hull.a[row];
        const az = hull.a[row + 2];
        hull.a[row] = ax * cos + az * sin;
        hull.a[row + 2] = az * cos - ax * sin;
      }
    }
    hull.hx = fp.halfWidth;
    hull.hy = (fp.top - low) / 2;
    hull.hz = fp.halfLength;
    // Middle of the box above the chassis origin, which rides `rideHeight` above the wheel bottoms.
    const lift = (fp.top + low) / 2 - TUNING.rideHeight;
    const nowX = p.x + hull.a[3] * lift;
    const nowY = p.y + hull.a[4] * lift;
    const nowZ = p.z + hull.a[5] * lift;
    hull.x = nowX + v.x * ahead;
    hull.y = nowY + v.y * ahead;
    hull.z = nowZ + v.z * ahead;
    const reach = Math.hypot(hull.hx, hull.hz) + Math.abs(hull.hy * hull.a[3]) + Math.abs(hull.hy * hull.a[5]);
    const underfoot = p.y - TUNING.rideHeight * hull.a[4] + UNDERFOOT;

    near = false;
    struck.length = 0;
    struckAt.length = 0;
    stamp++;
    const x0 = Math.floor((hull.x - reach - NEAR) / CELL);
    const x1 = Math.floor((hull.x + reach + NEAR) / CELL);
    const z0 = Math.floor((hull.z - reach - NEAR) / CELL);
    const z1 = Math.floor((hull.z + reach + NEAR) / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const list = cells.get((ix + 2048) * 4096 + iz + 2048);
        if (!list) continue;
        for (let n = 0; n < list.length; n++) {
          const entry = list[n];
          if (entry.stamp === stamp || entry.broken) continue;
          entry.stamp = stamp;
          const ex = entry.x - hull.x;
          const ez = entry.z - hull.z;
          const within = reach + entry.reach + NEAR;
          if (ex * ex + ez * ez > within * within) continue;
          near = true;
          if (!overlaps(hull, entry.box)) continue;
          let target: Box | null = entry.box;
          if (entry.boxes.length > 0) {
            target = null;
            for (let b = 0; b < entry.boxes.length && !target; b++) if (overlaps(hull, entry.boxes[b])) target = entry.boxes[b];
            if (!target) continue;
          }
          // Where the prop is struck: its point nearest the middle of the hull as it is now.
          closestOn(target, nowX, nowY, nowZ);
          const rx = _closest.x - p.x;
          const rz = _closest.z - p.z;
          // Velocity of the hull there: a spinning rover strikes with its corners. Its yaw
          // only: the nose of a rover rocking on its springs is not a blow.
          const vx = v.x + w.y * rz;
          const vy = v.y;
          const vz = v.z - w.y * rx;
          const speed = Math.hypot(vx, vy, vz);
          const crushed = entry.box.y + entry.box.hy < underfoot;
          if (speed < entry.speed && !crushed) continue;
          if (!crushed && vx * (_closest.x - nowX) + vy * (_closest.y - nowY) + vz * (_closest.z - nowZ) < 0) {
            // Heading away from the struck point. That is a rover backing off something it
            // stands against, unless the hull is not there yet: then it is coming down on it.
            const atX = hull.x;
            const atY = hull.y;
            const atZ = hull.z;
            hull.x = nowX;
            hull.y = nowY;
            hull.z = nowZ;
            const already = overlaps(hull, target);
            hull.x = atX;
            hull.y = atY;
            hull.z = atZ;
            if (already) continue;
          }
          struck.push(entry);
          struckAt.push(_closest.x, _closest.y, _closest.z, vx, vy, vz, crushed ? Math.max(speed, CRUSH_SPEED) : speed);
        }
      }
    }
    for (let i = 0; i < struck.length; i++) {
      const o = i * 7;
      const hit: BreakHit = {
        point: { x: struckAt[o], y: struckAt[o + 1], z: struckAt[o + 2] },
        velocity: { x: struckAt[o + 3], y: struckAt[o + 4], z: struckAt[o + 5] },
        speed: struckAt[o + 6],
      };
      if (shatter(struck[i], hit, sideOf(struck[i]))) charge(body, struck[i]);
    }
    struck.length = 0;
  };

  /* ---------------------------------------------------------- putting back */

  let frustumReady = false;

  /** Could the camera see a ball of `radius` at (x, y, z) on `on`? Far enough away counts as unseen. */
  const inView = (on: WorldId, x: number, y: number, z: number, radius: number): boolean => {
    if (!ctx || ctx.worlds.shown !== on) return false;
    const eye = ctx.camera.position;
    const limit = RETURN_UNSEEN + radius;
    if ((x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 > limit * limit) return false;
    if (!frustumReady) {
      frustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse));
      frustumReady = true;
    }
    sphere.center.set(x, y, z);
    sphere.radius = radius;
    return frustum.intersectsSphere(sphere);
  };

  let blocked = false;
  let blockedFor: Entry | null = null;
  const noteBlocker = (collider: RAPIER.Collider): boolean => {
    const body = collider.parent();
    if (!body || !blockedFor) return true;
    // Its own pieces lie where they fell: they go when it comes back.
    for (const piece of blockedFor.pieces) if (piece.body.handle === body.handle) return true;
    blocked = true;
    return false;
  };

  /** Is something loose (a crate, another prop's pole, the rover) in the space the prop stands in? */
  const occupied = (entry: Entry): boolean => {
    probe.halfExtents.x = entry.box.hx;
    probe.halfExtents.y = entry.box.hy;
    probe.halfExtents.z = entry.box.hz;
    probeAt.x = entry.box.x;
    probeAt.y = entry.box.y;
    probeAt.z = entry.box.z;
    blocked = false;
    blockedFor = entry;
    world.intersectionsWithShape(probeAt, UPRIGHT, probe, noteBlocker, rapier.QueryFilterFlags.EXCLUDE_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS);
    blockedFor = null;
    return blocked;
  };

  /**
   * A broken prop comes back when nobody can notice: it has been down a while, the rover is
   * well away, neither its spot nor its pieces are on screen, and nothing loose stands in its place.
   */
  const mayReturn = (entry: Entry): boolean => {
    if (time - entry.brokenAt < RETURN_AFTER) return false;
    const rover = ctx?.rover;
    if (rover && !rover.stowed) {
      const at = rover.position;
      if ((at.x - entry.x) ** 2 + (at.z - entry.z) ** 2 < RETURN_CLEAR * RETURN_CLEAR) return false;
    }
    const box = entry.box;
    if (inView(entry.world, box.x, box.y, box.z, Math.hypot(box.hx, box.hy) + 0.5)) return false;
    for (const piece of entry.pieces) {
      const at = piece.object.position;
      if (inView(entry.world, at.x, at.y, at.z, box.hy + 0.5)) return false;
    }
    return !occupied(entry);
  };

  const restoreAll = (): void => {
    for (const entry of [...brokenList]) restore(entry);
  };

  /**
   * Let go of every prop of a world. Broken ones are put back first, while the batches and
   * instances their owners restore into still exist; their owners' own `remove()` is then a no-op.
   */
  const forget = (id: WorldId): number => {
    const list = byWorld.get(id);
    if (!list || list.size === 0) return 0;
    const entries = [...list];
    for (const entry of entries) {
      restore(entry);
      unfile(entry);
    }
    byWorld.delete(id);
    return entries.length;
  };

  /* ------------------------------------------------------------------ api */

  const add = (def: BreakableDef): BreakableHandle => {
    const base = def.base ?? 0;
    const height = Math.max(base + 0.05, def.height);
    const box = makeBox();
    box.x = def.position.x;
    box.y = def.position.y + (base + height) / 2;
    box.z = def.position.z;
    box.hx = box.hz = Math.max(0.02, def.radius);
    box.hy = (height - base) / 2;
    const boxes: Box[] = [];
    let reach = def.radius * Math.SQRT2;
    for (const collider of def.colliders) {
      const measured = boxOf(collider);
      if (!measured) continue;
      boxes.push(measured);
      reach = Math.max(reach, Math.hypot(measured.x - box.x, measured.z - box.z) + Math.hypot(measured.hx, measured.hy, measured.hz));
    }
    const entry: Entry = {
      def,
      handle: null as unknown as BreakableHandle,
      world: worldAt(def.position.x, def.position.z).id,
      x: def.position.x,
      y: def.position.y,
      z: def.position.z,
      speed: def.speed ?? BREAK_SPEED[def.kind],
      carry: Math.min(1, Math.max(0, def.carry ?? CARRY[def.kind])),
      box,
      boxes,
      reach,
      cells: [],
      pieces: [],
      quiet: [],
      broken: false,
      brokenAt: 0,
      stamp: 0,
      coin: (Math.floor(def.position.x * 3.7) + Math.floor(def.position.z * 5.3)) % 2 === 0 ? 1 : -1,
      gone: false,
    };
    entry.handle = {
      get broken() {
        return entry.broken;
      },
      break(hit, opts) {
        // By default a push from where the rover is, at the speed the prop just gives way at.
        const rover = ctx?.rover;
        let dx = rover ? entry.x - rover.position.x : 0;
        let dz = rover ? entry.z - rover.position.z : -1;
        const length = Math.hypot(dx, dz);
        if (length < 1e-3) {
          dx = 0;
          dz = -1;
        } else {
          dx /= length;
          dz /= length;
        }
        const speed = hit?.speed ?? entry.speed;
        const lowest = entry.y + (def.base ?? 0);
        shatter(
          entry,
          {
            point: hit?.point ?? { x: entry.x, y: lowest + Math.min(0.7, entry.box.hy), z: entry.z },
            velocity: hit?.velocity ?? { x: dx * speed, y: 0, z: dz * speed },
            speed,
          },
          0,
          opts?.quiet === true,
        );
      },
      restore: () => restore(entry),
      remove() {
        if (entry.gone) return;
        restore(entry);
        unfile(entry);
      },
    };
    file(entry);
    return entry.handle;
  };

  return {
    attach(context) {
      ctx = context;
      fx = createBreakFx(context);
      // Arriving on another world, by rocket or from the map: nothing of the last trip is left lying.
      events.on('world:change', restoreAll);
      events.on('rover:travel', restoreAll);
      events.on('activity:start', ({ id }) => {
        // A run starts on an intact course.
        const def = context.activities.defs.find((item) => item.id === id);
        if (!def) return;
        const zone = zoneById(def.zone);
        const within = zone.radius + ACTIVITY_MARGIN;
        const rover = context.rover;
        for (const entry of [...brokenList]) {
          if ((entry.x - zone.center[0]) ** 2 + (entry.z - zone.center[1]) ** 2 > within * within) continue;
          // Not around the rover itself: it would be standing inside the prop.
          if (rover && (entry.x - rover.position.x) ** 2 + (entry.z - rover.position.z) ** 2 < (entry.reach + 2.2) ** 2) continue;
          restore(entry);
        }
      });
      events.on('activity:records', () => {
        // The count goes with the records: cleared when they are.
        if (!context.activities.defs.every((def) => context.activities.record(def.id).plays === 0)) return;
        total = 0;
        writeTotal(total);
      });
    },
    add,
    restoreAll,
    forget,
    registered(id) {
      if (id) return byWorld.get(id)?.size ?? 0;
      let count = 0;
      for (const list of byWorld.values()) count += list.size;
      return count;
    },
    get broken() {
      return brokenList.length;
    },
    get total() {
      return total;
    },
    fixedUpdate(dt) {
      time += dt;
      const rover = ctx?.rover;
      const body = rover?.body;
      const driving = body !== undefined && !rover?.stowed && body.isEnabled();
      if (body && driving) {
        body.translation(p);
        body.rotation(q);
        if (near && prevSpeed >= SLOWEST) readContacts(body);
        body.linvel(v);
        body.angvel(w);
        // Also at a standstill: the rover may be sitting on something.
        if (cells.size > 0) sweep(body, dt);
        else near = false;
        // As the physics is about to see it, whatever was taken from it above included.
        body.linvel(prevV);
        body.angvel(prevW);
        prevSpeed = Math.hypot(prevV.x, prevV.y, prevV.z);
      } else {
        prevSpeed = 0;
        near = false;
      }

      // What the rover drove through takes up with its hull again, once its time is up and the
      // rover has left it behind: let go with the hull still inside it, the two would be
      // thrown apart. (A piece that has been removed took its joint with it.)
      for (let i = passes.length - 1; i >= 0; i--) {
        const pass = passes[i];
        if (pass.joint.isValid()) {
          if (time < pass.until) continue;
          if (driving) {
            pass.body.translation(scratch);
            if ((scratch.x - p.x) ** 2 + (scratch.z - p.z) ** 2 < pass.clear * pass.clear) continue;
          }
          world.removeImpulseJoint(pass.joint, false);
        }
        passes.splice(i, 1);
      }

      // The pieces that are still moving. One pushed through the ground, fallen off a deck or
      // thrown off the map is removed (the physics would stand it back up where it fell from);
      // one that has come to rest is put to sleep.
      const terrain = ctx?.terrain;
      for (let i = 0; i < fallen.length; i++) {
        const pieces = fallen[i].pieces;
        const quiet = fallen[i].quiet;
        const home = WORLDS[fallen[i].world];
        const floor = home.fallY - 20 + FLOOR_MARGIN;
        const edge = edgeFall(home) !== null ? home.radius + EDGE.loose - STRAY_SHORT : home.recallRadius + STRAY_MARGIN;
        for (let k = pieces.length - 1; k >= 0; k--) {
          const piece = pieces[k].body;
          if (piece.isSleeping()) continue;
          piece.translation(scratch);
          const gone =
            scratch.y < floor ||
            (scratch.x - home.center[0]) ** 2 + (scratch.z - home.center[1]) ** 2 > edge * edge ||
            (terrain !== undefined && scratch.y < terrain.heightAt(scratch.x, scratch.z) - SUNK);
          if (gone) {
            dropPiece(pieces[k]);
            pieces.splice(k, 1);
            quiet.splice(k, 1);
            continue;
          }
          piece.linvel(lin);
          piece.angvel(ang);
          const still = lin.x * lin.x + lin.y * lin.y + lin.z * lin.z < QUIET_LINEAR && ang.x * ang.x + ang.y * ang.y + ang.z * ang.z < QUIET_ANGULAR;
          quiet[k] = still ? quiet[k] + dt : 0;
          if (quiet[k] > SETTLE_AFTER) {
            piece.sleep();
            quiet[k] = 0;
          }
        }
      }

      sinceReturn += dt;
      if (sinceReturn >= RETURN_EVERY && brokenList.length > 0) {
        sinceReturn = 0;
        frustumReady = false;
        for (let i = brokenList.length - 1; i >= 0; i--) {
          const entry = brokenList[i];
          if (mayReturn(entry)) restore(entry);
        }
      }
    },
    update(dt) {
      fx?.update(dt);
    },
    dispose() {
      restoreAll();
      passes.length = 0;
      fx?.dispose();
      fx = null;
    },
  };
}
