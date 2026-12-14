/**
 * SHAPES: what the physics sees, drawn in the yard as lines.
 *
 * Three sets of line segments among the workshop's furniture, each the physics engine's own
 * outline of its colliders (`world.debugRender`), in colours of the workshop's:
 *
 *   fixed    teal    every collider that stands still within the yard and 2 m round it; and,
 *            violet  in the same set, the ground: the height grid under the wheels, drawn from
 *                    the very lookups the collider was made from, every cell with its diagonal
 *   rover    white   the rover's hull and deck box, and four straight lines for its wheels,
 *                    which are no colliders but rays cast down from the chassis
 *   movers   orange  the workshop's own crate and ball, and whatever else that can move has
 *                    come inside the box
 *
 * It is NOT the physics' own debug draw (`Physics.enableDebugDraw`), which draws every
 * collider of every loaded world, heightfields included, into two new buffers every frame.
 *
 * WHAT IS ASKED OF THE PHYSICS, AND WHEN. Once a second the broad phase is asked which
 * colliders reach into the box; only when that set (or the world's count of colliders) has
 * changed are the fixed ones outlined again, in one filtered call. The rover's outline is
 * taken once, when the lever is thrown, into the body's own frame; the object then follows
 * the rover and the physics is not asked again. The crate's and the ball's are taken once,
 * after the lines are built (`takeMover`: one call of the physics each, a step of the warm-up
 * each), and re-posed every frame from the drawn poses of their bodies: arithmetic on some
 * 150 vertices. Only a body that is not the workshop's own, inside the box
 * with the lever thrown, costs a filtered call ten times a second: the one place the workshop
 * allocates while running (the engine hands back fresh buffers).
 *
 * RULES IT KEEPS. Nothing here is built with the place: `build` is called by the warm-up or
 * at the lever's first throw, with the one line material (lines.ts). Buffers only grow. With
 * the outlines it is asked for the engine also hands back three short axes for the body asked
 * for and for every body that has no collider, wherever it stands (asked of the library alone,
 * at 0.21.0: not seen in the game): a segment that lies wholly outside the box, or reaches
 * away from the body it was asked for, is left out. `dispose` gives everything back.
 *
 * DEBUG: `stats` (through the workshop's `debug.shapes`): colliders outlined, movers, bodies
 * of others, vertices, ground cells, the milliseconds the last gather took, and how far the
 * rover's outline was taken from where the rover is drawn (it must be under 2 cm at rest).
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { WORLDS } from '../../../../config';
import type { DynamicHandle, GameContext } from '../../../../types';
import { SUSPENSION_TOP_Y, TUNING, WHEELS } from '../../../../vehicle/tuning';
import { KIT_COLORS as C } from '../../../../world/props';
import type { Ground } from '../layout';
import { LineBuffer } from './lines';
import { SHAPES } from './plan';

const WORLD = 'ceres';
/** The lines lie this far over the ground they outline, metres. */
const LIFT = 0.03;
/** A segment of the rover's outline further than this from its body's origin is not the rover's. */
const ROVER_REACH = 6;
/** A segment of a mover's outline further than this from its body's origin is not that mover's (the 1 m crate's far corner is 1.22 m from its own, which is the middle of its base; the ball's surface 1 m at the most). Reckoned, not driven. */
const MOVER_REACH = 1.5;

const TEAL = new THREE.Color(C.teal);
const VIOLET = new THREE.Color(C.violet).multiplyScalar(0.5);
const WHITE = new THREE.Color('#ffffff');
const ORANGE = new THREE.Color(C.orange);

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

export interface ShapesStats {
  built: boolean;
  fixed: number;
  movers: number;
  foreign: number;
  vertices: number;
  groundCells: number;
  gatherMs: number;
  roverError: number;
}

export interface Shapes {
  /** The three sets exist (shown or not) and the workshop's own movers' outlines are taken. */
  readonly built: boolean;
  /** Colliders the lines were last gathered from, the rover's and the ground's apart; -1 before the first gather. */
  readonly inReach: number;
  /** Make the three sets, hidden, with the line material, and lay the ground's lines. Once. */
  build(material: THREE.LineBasicMaterial): void;
  /** Take the outline of the next of the workshop's own movers (one call of the physics each). True once all are taken. */
  takeMover(): boolean;
  /** Show them, taking the rover's outline anew; or hide them. Nothing where they are not built. */
  show(on: boolean): void;
  /** Every frame while shown. */
  update(dt: number): void;
  readonly stats: Readonly<ShapesStats>;
  dispose(): void;
}

/**
 * `groundY`: the height of the yard's ground. `parent`: the furniture's group (identity, so
 * world coordinates are its own). `movers`: the workshop's own loose bodies, as they stand.
 */
export function createShapes(ctx: GameContext, place: Ground, groundY: number, parent: THREE.Object3D, movers: () => readonly DynamicHandle[]): Shapes {
  const world = ctx.physics.world;
  const R = ctx.rapier;
  const HEIGHTFIELD = R.ShapeType.HeightField;
  const FIXED_ONLY = R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_KINEMATIC;
  const MOVING_ONLY = R.QueryFilterFlags.EXCLUDE_FIXED;
  const middle = { x: place.x, y: groundY + SHAPES.box.y / 2, z: place.z };
  const stats: ShapesStats = { built: false, fixed: 0, movers: 0, foreign: 0, vertices: 0, groundCells: 0, gatherMs: 0, roverError: 0 };

  let fixedLines: LineBuffer | null = null;
  let roverLines: LineBuffer | null = null;
  let moverLines: LineBuffer | null = null;
  let shown = false;
  let inReach = -1;

  /** The fixed colliders in the box, by handle: as outlined, and as the gather under way finds them. */
  let fixedSet = new Set<number>();
  let fixedNext = new Set<number>();
  let fixedSum = 0;
  let fixedNextSum = 0;
  /** Colliders of bodies that are neither the rover's nor the workshop's own. */
  let foreignSet = new Set<number>();
  let foreignNext = new Set<number>();
  let moving = 0;
  let colliderCount = -1;
  let gatherClock: number = SHAPES.gather;
  let foreignClock = 0;

  /** The ground's segments: three a cell (two edges and the diagonal), made once. */
  let groundSegments = new Float32Array(0);
  /** The workshop's own movers: each one's outline in its body's frame, and where it starts in the movers' set. */
  const own: { handle: DynamicHandle; local: Float32Array; first: number }[] = [];
  let ownVertices = 0;

  const roverHandle = (): number => ctx.rover?.body.handle ?? -1;
  const isOwn = (handle: number): boolean => {
    for (let i = 0; i < own.length; i++) if (own[i].handle.body.handle === handle) return true;
    return false;
  };
  const outside = (x: number, z: number): boolean => Math.abs(x - place.x) > SHAPES.box.x + 1 || Math.abs(z - place.z) > SHAPES.box.z + 1;

  const add = (collider: RAPIER.Collider): boolean => {
    if (collider.shapeType() === HEIGHTFIELD) return true;
    const body = collider.parent();
    if (body === null || body.isFixed()) {
      fixedNext.add(collider.handle);
      fixedNextSum += collider.handle;
    } else if (body.handle !== roverHandle()) {
      moving++;
      if (!isOwn(body.handle)) foreignNext.add(collider.handle);
    }
    return true;
  };
  const keepFixed = (collider: RAPIER.Collider): boolean => fixedSet.has(collider.handle);
  const keepForeign = (collider: RAPIER.Collider): boolean => foreignSet.has(collider.handle);
  const keepRover = (collider: RAPIER.Collider): boolean => collider.parent()?.handle === roverHandle();

  /** The ground within the box's reach of the yard's middle: the grid's own nodes, the diagonal from (x0, z1) to (x1, z0). */
  function layGround(): void {
    const def = WORLDS[WORLD];
    if (def.surface !== 'field' || !ctx.terrain.has(WORLD)) return;
    const ground = ctx.terrain.of(WORLD);
    const cell = def.size / def.cells;
    const x0 = def.center[0] - def.size / 2;
    const z0 = def.center[1] - def.size / 2;
    const reach = SHAPES.box.x;
    const segments: number[] = [];
    const node = (ix: number, iz: number): void => {
      const x = x0 + ix * cell;
      const z = z0 + iz * cell;
      segments.push(x, ground.heightAt(x, z) + LIFT, z);
    };
    let cells = 0;
    const from = (origin: number, at: number): number => Math.max(0, Math.floor((at - reach - origin) / cell));
    const to = (origin: number, at: number): number => Math.min(def.cells - 1, Math.floor((at + reach - origin) / cell));
    for (let iz = from(z0, place.z); iz <= to(z0, place.z); iz++) {
      for (let ix = from(x0, place.x); ix <= to(x0, place.x); ix++) {
        if (Math.hypot(x0 + (ix + 0.5) * cell - place.x, z0 + (iz + 0.5) * cell - place.z) > reach) continue;
        cells++;
        node(ix, iz);
        node(ix + 1, iz);
        node(ix, iz);
        node(ix, iz + 1);
        node(ix, iz + 1);
        node(ix + 1, iz);
      }
    }
    groundSegments = Float32Array.from(segments);
    stats.groundCells = cells;
  }

  /** Outline the fixed colliders of the set again, and lay the ground after them. */
  function drawFixed(): void {
    if (!fixedLines) return;
    const { vertices } = world.debugRender(FIXED_ONLY, keepFixed);
    fixedLines.clear();
    fixedLines.reserve((vertices.length + groundSegments.length) / 3);
    for (let i = 0; i + 5 < vertices.length; i += 6) {
      if (outside(vertices[i], vertices[i + 2]) && outside(vertices[i + 3], vertices[i + 5])) continue;
      fixedLines.push(vertices[i], vertices[i + 1], vertices[i + 2], TEAL);
      fixedLines.push(vertices[i + 3], vertices[i + 4], vertices[i + 5], TEAL);
    }
    for (let i = 0; i < groundSegments.length; i += 3) fixedLines.push(groundSegments[i], groundSegments[i + 1], groundSegments[i + 2], VIOLET);
    fixedLines.commit();
  }

  /** Which colliders reach into the box now; the fixed ones are outlined again only if they are not the ones outlined. */
  function gather(): void {
    const started = performance.now();
    fixedNext.clear();
    foreignNext.clear();
    fixedNextSum = 0;
    moving = 0;
    world.collidersWithAabbIntersectingAabb(middle, SHAPES.box, add);
    const count = world.colliders.len();
    const changed = fixedNext.size !== fixedSet.size || fixedNextSum !== fixedSum || count !== colliderCount;
    const spare = fixedSet;
    fixedSet = fixedNext;
    fixedNext = spare;
    fixedSum = fixedNextSum;
    const idle = foreignSet;
    foreignSet = foreignNext;
    foreignNext = idle;
    colliderCount = count;
    if (changed) drawFixed();
    inReach = fixedSet.size + moving;
    stats.fixed = fixedSet.size;
    stats.foreign = foreignSet.size;
    stats.gatherMs = performance.now() - started;
  }

  /** The rover's hull and deck box in its body's own frame, and a straight line for each wheel's ray. */
  function drawRover(): void {
    const rover = ctx.rover;
    if (!roverLines || !rover) return;
    const at = rover.body.translation();
    const turn = rover.body.rotation();
    _q.set(turn.x, turn.y, turn.z, turn.w).invert();
    const { vertices } = world.debugRender(undefined, keepRover);
    roverLines.clear();
    roverLines.reserve(vertices.length / 3 + WHEELS.length * 2);
    for (let i = 0; i + 5 < vertices.length; i += 6) {
      const ax = vertices[i] - at.x;
      const ay = vertices[i + 1] - at.y;
      const az = vertices[i + 2] - at.z;
      const bx = vertices[i + 3] - at.x;
      const by = vertices[i + 4] - at.y;
      const bz = vertices[i + 5] - at.z;
      if (ax * ax + ay * ay + az * az > ROVER_REACH * ROVER_REACH || bx * bx + by * by + bz * bz > ROVER_REACH * ROVER_REACH) continue;
      _v.set(ax, ay, az).applyQuaternion(_q);
      roverLines.push(_v.x, _v.y, _v.z, WHITE);
      _v.set(bx, by, bz).applyQuaternion(_q);
      roverLines.push(_v.x, _v.y, _v.z, WHITE);
    }
    // The wheels: rays from the suspension's hard points, as long as the spring at rest and the wheel under it.
    const ray = TUNING.suspension.restLength + TUNING.wheel.radius;
    for (const wheel of WHEELS) {
      roverLines.push(wheel.x, SUSPENSION_TOP_Y, wheel.z, WHITE);
      roverLines.push(wheel.x, SUSPENSION_TOP_Y - ray, wheel.z, WHITE);
    }
    roverLines.commit();
    stats.roverError = Math.hypot(rover.position.x - at.x, rover.position.y - at.y, rover.position.z - at.z);
  }

  /** The next of the workshop's own loose bodies: its outline, once, in its body's frame. True once every one is taken. */
  function takeMover(): boolean {
    if (!moverLines) return true;
    const all = movers();
    if (own.length < all.length) {
      const handle = all[own.length];
      const id = handle.body.handle;
      const at = handle.body.translation();
      const turn = handle.body.rotation();
      _q.set(turn.x, turn.y, turn.z, turn.w).invert();
      const { vertices } = world.debugRender(undefined, (collider) => collider.parent()?.handle === id);
      // Segment by segment, as the rover's: one that reaches away from this body (the axes of a body that has no collider) would ride with it.
      const local = new Float32Array(vertices.length);
      let kept = 0;
      for (let i = 0; i + 5 < vertices.length; i += 6) {
        const ax = vertices[i] - at.x;
        const ay = vertices[i + 1] - at.y;
        const az = vertices[i + 2] - at.z;
        const bx = vertices[i + 3] - at.x;
        const by = vertices[i + 4] - at.y;
        const bz = vertices[i + 5] - at.z;
        if (ax * ax + ay * ay + az * az > MOVER_REACH * MOVER_REACH || bx * bx + by * by + bz * bz > MOVER_REACH * MOVER_REACH) continue;
        _v.set(ax, ay, az).applyQuaternion(_q);
        local[kept++] = _v.x;
        local[kept++] = _v.y;
        local[kept++] = _v.z;
        _v.set(bx, by, bz).applyQuaternion(_q);
        local[kept++] = _v.x;
        local[kept++] = _v.y;
        local[kept++] = _v.z;
      }
      own.push({ handle, local: local.subarray(0, kept), first: ownVertices });
      // Its vertices follow those of the ones taken before; `pose` puts them where the body is drawn.
      moverLines.count = ownVertices;
      ownVertices += kept / 3;
      moverLines.reserve(Math.max(2, ownVertices));
      for (let i = 0; i < kept / 3; i++) moverLines.push(0, 0, 0, ORANGE);
      stats.movers = own.length;
    }
    if (own.length < all.length) return false;
    stats.built = true;
    return true;
  }

  /** Put each of the workshop's own movers' outlines where its body is drawn. */
  function pose(): void {
    if (!moverLines) return;
    for (let m = 0; m < own.length; m++) {
      const { handle, local, first } = own[m];
      const object = handle.object;
      for (let i = 0; i + 2 < local.length; i += 3) {
        _v.set(local[i], local[i + 1], local[i + 2]).applyQuaternion(object.quaternion).add(object.position);
        moverLines.move(first + i / 3, _v.x, _v.y, _v.z);
      }
    }
  }

  /** Bodies of others inside the box: outlined after the workshop's own, in one filtered call. */
  function drawForeign(): void {
    if (!moverLines) return;
    moverLines.count = ownVertices;
    if (foreignSet.size > 0) {
      const { vertices } = world.debugRender(MOVING_ONLY, keepForeign);
      moverLines.reserve(ownVertices + vertices.length / 3);
      for (let i = 0; i + 5 < vertices.length; i += 6) {
        if (outside(vertices[i], vertices[i + 2]) && outside(vertices[i + 3], vertices[i + 5])) continue;
        moverLines.push(vertices[i], vertices[i + 1], vertices[i + 2], ORANGE);
        moverLines.push(vertices[i + 3], vertices[i + 4], vertices[i + 5], ORANGE);
      }
    }
    moverLines.commit();
  }

  const count = (): number => (fixedLines?.count ?? 0) + (roverLines?.count ?? 0) + (moverLines?.count ?? 0);

  return {
    get built() {
      return stats.built;
    },
    get inReach() {
      return inReach;
    },
    build(material) {
      if (fixedLines) return;
      fixedLines = new LineBuffer(material, 'ceres-workshop-shapes-fixed', 2048);
      roverLines = new LineBuffer(material, 'ceres-workshop-shapes-rover', 256);
      moverLines = new LineBuffer(material, 'ceres-workshop-shapes-movers', 256);
      parent.add(fixedLines.object, roverLines.object, moverLines.object);
      layGround();
      // Built once the workshop's own movers are taken too (`takeMover`): at once where there are none.
      stats.built = movers().length === 0;
    },
    takeMover,
    show(on) {
      if (!fixedLines || !roverLines || !moverLines || on === shown) return;
      shown = on;
      if (on) {
        drawRover();
        // Outlined afresh: what stood here when the lines were last shown may have gone.
        colliderCount = -1;
        gather();
        gatherClock = 0;
        foreignClock = 0;
        pose();
        drawForeign();
        const rover = ctx.rover;
        if (rover) {
          roverLines.object.position.copy(rover.position);
          roverLines.object.quaternion.copy(rover.quaternion);
        }
      }
      fixedLines.object.visible = on;
      roverLines.object.visible = on && roverLines.count > 0;
      moverLines.object.visible = on && moverLines.count > 0;
      stats.vertices = on ? count() : 0;
    },
    update(dt) {
      if (!shown || !fixedLines || !roverLines || !moverLines) return;
      gatherClock += dt;
      if (gatherClock >= SHAPES.gather) {
        gatherClock = 0;
        gather();
      }
      const rover = ctx.rover;
      if (rover) {
        roverLines.object.position.copy(rover.position);
        roverLines.object.quaternion.copy(rover.quaternion);
      }
      pose();
      foreignClock += dt;
      if ((foreignSet.size > 0 || moverLines.count > ownVertices) && foreignClock >= SHAPES.foreign) {
        foreignClock = 0;
        drawForeign();
      } else {
        moverLines.commit(false);
      }
      moverLines.object.visible = moverLines.count > 0;
      stats.vertices = count();
    },
    stats,
    dispose() {
      fixedLines?.dispose();
      roverLines?.dispose();
      moverLines?.dispose();
      fixedLines = roverLines = moverLines = null;
      own.length = 0;
      stats.built = false;
      shown = false;
    },
  };
}
