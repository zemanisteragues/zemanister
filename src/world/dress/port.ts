/**
 * The standard port: the pad every world's rocket stands on, drawn the same way on every
 * world so that nine landing places read as one family and fit the one rocket.
 *
 *   host.site({ id: world.port }, async (site) => {
 *     await site.install('venus:port', 'Raising Cinder Station', (ctx) => {
 *       const port = makePort(ctx, 'venus');
 *       const boards = makeChapterBoards(ctx, 'venus', port.spots.boards);
 *       // … the pack's own buildings, on ground that `port.blocked(x, z, radius)` says is free
 *       return { update(dt, t) { port.update(dt, t); boards.update(dt, t); }, dispose() { boards.dispose(); port.dispose(); } };
 *     });
 *   });
 *
 * THE AGREEMENT it draws (PadDef in contract/world.ts): the pad's centre is WorldDef.pad at
 * y = 0, the boarding ramp comes down to +Z (south), the spawn stands due south of it, and
 * there is solid ground for 26 m all round. The flight draws the rocket, its ramp, its
 * exhaust and its smoke; the port draws the pad:
 *
 *   the deck      the touchdown ring and cross, a mark for each landing leg, chevrons down
 *                 the ramp's side, a hazard rim, all in the world's accent colour
 *   the blast ring  a scorched band just outside the pad, ticked every fifteen degrees
 *   the lane      from the foot of the ramp to the spawn, its two edges lit
 *   edge lights   flush studs round the rim and down the lane, one instanced mesh. They say
 *                 what the rocket is doing: a slow breath while the pad waits, a chase while
 *                 it comes down, steady while it stands, a flash as it leaves
 *   the board     ARRIVALS and the place's name, on both faces, west of the lane
 *   a beacon      a blinking mast (or a wind sock, on a world with air) north-east of the pad
 *   barriers      a short run of rails east and west, between the blast ring and the yard
 *
 * TWO VARIANTS. 'ground': paint on the regolith and scorch on the paint. 'deck': the same
 * markings on a dark plate with seams, the lane's edges as lit strips. On a world of decks
 * every stud, rail and post is asked for deck under it first: nothing hangs over a void.
 *
 * Paint and studs lie within three centimetres of the ground and have no collider: the rocket
 * stands here and the rover drives over all of it. Everything draws with programs the kit
 * already has (its paint, its glow, its text), about eight draw calls in all.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE, ROCKET, WORLDS } from '../../config';
import { glow } from '../materials';
import {
  KIT_COLORS as C,
  Sculpt,
  addStaticColliders,
  asProp,
  breakHandle,
  createPropSet,
  kitStill,
  makeBarrier,
  paintMaterial,
  painted,
  type ColliderSpec,
  type Placement,
} from '../props';
import { makeTextPanel } from '../text';
import type { BreakableHandle, GameContext, System, WorldId } from '../../types';
import { makeWindSock, onDeck } from './deck';
import { parkKit } from './swatch';

const TAU = Math.PI * 2;
/** Heights of paint above the ground: later layers lie a hair over earlier ones, never z-fighting. */
const Y_PLATE = 0.008;
const Y_PAINT = 0.014;
const Y_OVER = 0.02;
const Y_TOP = 0.026;
/** Half the width of the lane between its edges, and how far the ring round the pad stays open. */
const LANE_HALF = 5;
const RING = ROCKET.padRadius + 7;
/** Where the feet of the rocket's four legs come down: on the diagonals, this far from the axis; and its engines. */
const FOOT_RING = 7.4;
const ENGINE_RING = 4;
/** The blast ring, from the pad's edge outwards. */
const BLAST = [0.9, 2.4] as const;
const SCORCH = '#2a2420';

export type PadMode = 'waiting' | 'inbound' | 'standing' | 'leaving';

export interface PortOptions {
  /** 'ground' paints the regolith, 'deck' lays a plate. Default: by the world's `surface`. */
  variant?: 'ground' | 'deck';
  /** Colour of the markings. Default the world's accent (WorldDef.words.accent). */
  accent?: string;
  /** Colour of the edge lights while the pad waits. Default the accent. */
  lights?: string;
  /** The arrivals board. Default true. */
  board?: boolean;
  /** What stands north-east of the pad: a blinking mast, a wind sock, or nothing. Default 'beacon'. */
  marker?: 'beacon' | 'sock' | false;
  /** The rails east and west of the blast ring. Default true. */
  barriers?: boolean;
  /**
   * FOR REVIEW AIDS ONLY (the gallery): stand the port somewhere other than WorldDef.pad, at
   * another height, with its spawn elsewhere. A world's port never passes these.
   */
  at?: { x: number; z: number };
  y?: number;
  spawn?: { x: number; z: number };
}

/** A place round the pad where a pack may stand something of its own. */
export interface PortSpot {
  x: number;
  z: number;
  /** The way something there should face to look at the pad. */
  heading: number;
  /** Radius of free, level ground round it, metres (0: taken or off the ground on this world). */
  room: number;
}

export interface Port extends System {
  readonly world: WorldId;
  /** Everything it drew, under `ctx.scene`. */
  readonly object: THREE.Group;
  readonly variant: 'ground' | 'deck';
  /** The pad: its centre, the height of its surface and its radius. */
  readonly pad: { readonly x: number; readonly y: number; readonly z: number; readonly radius: number };
  /**
   * Free ground round the pad, clear of the ring a rover drives round the rocket on and of
   * the lane: yards east and west and in the four corners. `boards` is where the chapter
   * boards go by default: pass it to `makeChapterBoards` as it is.
   */
  readonly spots: {
    readonly west: PortSpot;
    readonly east: PortSpot;
    readonly northWest: PortSpot;
    readonly northEast: PortSpot;
    readonly southWest: PortSpot;
    readonly southEast: PortSpot;
    readonly boards: { at: { x: number; z: number }; heading: number };
  };
  /**
   * Why something solid of `radius` may not stand at (x, z): the name of what it would reach
   * into ('pad', 'ring round the pad', 'lane', 'arrivals board', 'beacon', 'barriers', 'no
   * ground', 'beyond the level ground'), or null if the spot is free.
   */
  blocked(x: number, z: number, radius?: number): string | null;
  /** The edge lights. They follow the flight by themselves; a pack may add a flourish. */
  readonly lights: {
    readonly mode: PadMode;
    setMode(mode: PadMode): void;
    /** Run a crest down the lane for `seconds`: 'out' leads away from the ramp, 'home' towards it. */
    lead(way: 'out' | 'home', seconds: number): void;
    /** Flare every stud once. */
    salute(): void;
  };
  /** The rails and the wind sock: what breaks when rammed. */
  readonly breakables: readonly BreakableHandle[];
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** Deterministic 0 … 1 from an integer: the scorch must look the same on every visit. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** A flat polygon facing up at height `y`, from [x, z] corners in either order. */
function flat(s: Sculpt, points: readonly (readonly [number, number])[], color: string, y: number): void {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[(i + 1) % points.length];
    area += ax * bz - bx * az;
  }
  // Seen from above with +Z towards the viewer, a positive area runs clockwise: turn it round.
  const order = area > 0 ? [...points].reverse() : points;
  const geometry = new THREE.BufferGeometry();
  const positions: number[] = [];
  for (const [x, z] of order) positions.push(x, y, z);
  const index: number[] = [];
  for (let i = 1; i + 1 < order.length; i++) index.push(0, i, i + 1);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(order.flatMap(() => [0, 1, 0]), 3));
  geometry.setIndex(index);
  s.add(geometry, color);
}

/** A ring sector between two bearings (radians clockwise from north), in `pieces` flat facets. */
function arc(s: Sculpt, r0: number, r1: number, from: number, to: number, color: string, y: number, pieces: number): void {
  const count = Math.max(1, Math.round(pieces));
  for (let i = 0; i < count; i++) {
    const a = from + ((to - from) * i) / count;
    const b = from + ((to - from) * (i + 1)) / count;
    flat(
      s,
      [
        [Math.sin(a) * r0, -Math.cos(a) * r0],
        [Math.sin(a) * r1, -Math.cos(a) * r1],
        [Math.sin(b) * r1, -Math.cos(b) * r1],
        [Math.sin(b) * r0, -Math.cos(b) * r0],
      ],
      color,
      y,
    );
  }
}

/** A straight band `width` wide from (x0, z0) to (x1, z1). */
function stripe(s: Sculpt, x0: number, z0: number, x1: number, z1: number, width: number, color: string, y: number): void {
  const length = Math.hypot(x1 - x0, z1 - z0) || 1;
  const nx = (-(z1 - z0) / length) * (width / 2);
  const nz = ((x1 - x0) / length) * (width / 2);
  flat(
    s,
    [
      [x0 - nx, z0 - nz],
      [x0 + nx, z0 + nz],
      [x1 + nx, z1 + nz],
      [x1 - nx, z1 - nz],
    ],
    color,
    y,
  );
}

const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

/**
 * Draw `world`'s port. Call it inside the port's site (the site whose id is `world.port`), so
 * that it is built before the world is ready. Coordinates are scene coordinates throughout.
 */
export function makePort(ctx: GameContext, world: WorldId, opts: PortOptions = {}): Port {
  const def = WORLDS[world];
  const zone = def.zones.find((candidate) => candidate.id === def.port) ?? def.zones[0];
  const variant = opts.variant ?? (def.surface === 'platforms' ? 'deck' : 'ground');
  const deck = variant === 'deck';
  const accent = opts.accent ?? def.words.accent;
  const padX = opts.at?.x ?? def.pad.x;
  const padZ = opts.at?.z ?? def.pad.z;
  const y0 = opts.y ?? 0;
  const R = ROCKET.padRadius;
  const spawnZ = (opts.spawn?.z ?? (opts.at ? padZ + 24 : zone.spawn.z)) - padZ;
  const detail = ctx.quality.settings.detail;
  const rich = detail >= 0.6;
  const still = ctx.reducedMotion;
  const swatch = parkKit(ctx);

  const props = createPropSet(ctx, `${world}-port`);
  const group = props.group;
  // In pad space: x east, z south, the pad's centre at the origin.
  const frame = new THREE.Group();
  frame.position.set(padX, y0, padZ);
  group.add(frame);

  /** Ground under a point of pad space, with `reach` to spare. A review aid's slab is not the terrain: taken as given. */
  const solid = (x: number, z: number, reach: number): boolean => opts.at !== undefined || onDeck(ctx, padX + x, padZ + z, reach);
  /** `Placement.y` for a kit prop at a scene point: a review aid's slab stands above the terrain. */
  const lift = (x: number, z: number): number => (opts.y === undefined ? 0 : opts.y - ctx.terrain.heightAt(x, z));

  /* ----------------------------------------------------------------- paint */
  const paint = new Sculpt();
  const glowing = new Sculpt();
  const dark = C.trim;
  const pale = C.hull;
  // The lane, as z from the pad's centre: from just off the pad to the spawn.
  const laneFrom = R + 1.3;
  const laneTo = Math.max(laneFrom + 4, spawnZ - 0.6);
  const linesTo = Math.max(laneFrom + 2, laneTo - 6);
  /** Half the angle the lane takes out of a ring of radius `r`, at the south. */
  const mouth = (r: number): number => Math.asin(Math.min(0.99, (LANE_HALF + 0.6) / r));

  if (deck) {
    // A plate under everything: the pad reads as built, whatever colour the deck below is.
    const plate = `#${new THREE.Color(C.floor).lerp(new THREE.Color(C.trim), 0.45).getHexString()}`;
    arc(paint, 0, R + BLAST[1], 0, TAU, plate, Y_PLATE, rich ? 48 : 32);
    stripe(paint, 0, R + BLAST[1] - 0.2, 0, laneTo, LANE_HALF * 2 + 1.2, plate, Y_PLATE);
    const seams = rich ? 12 : 8;
    for (let i = 0; i < seams; i++) {
      const b = ((i + 0.5) / seams) * TAU;
      stripe(paint, Math.sin(b) * 1.2, -Math.cos(b) * 1.2, Math.sin(b) * (R - 1.1), -Math.cos(b) * (R - 1.1), 0.07, dark, Y_PAINT);
    }
    arc(paint, R * 0.33, R * 0.33 + 0.07, 0, TAU, dark, Y_PAINT, 32);
    const joints = Math.max(2, Math.round((laneTo - laneFrom) / 3.2));
    for (let i = 1; i < joints; i++) {
      const z = laneFrom + ((laneTo - laneFrom) * i) / joints;
      stripe(paint, -LANE_HALF, z, LANE_HALF, z, 0.07, dark, Y_PAINT);
    }
  }

  // Rim: a pale line, and hazard blocks inside it. The south is left open for the ramp.
  const gap = 0.36;
  arc(paint, R - 0.42, R - 0.12, Math.PI + gap, Math.PI * 3 - gap, pale, Y_PAINT, rich ? 56 : 36);
  const blocks = detail >= 0.9 ? 56 : rich ? 40 : 28;
  for (let i = 0; i < blocks; i++) {
    const mid = ((i + 0.5) / blocks) * TAU;
    if (Math.abs(Math.atan2(Math.sin(mid - Math.PI), Math.cos(mid - Math.PI))) < gap) continue;
    arc(paint, R - 1.02, R - 0.56, mid - Math.PI / blocks, mid + Math.PI / blocks, i % 2 === 0 ? accent : dark, Y_PAINT, 1);
  }

  // Touchdown ring and cross: three arms and, to the south, the way out.
  arc(paint, 5.5, 5.72, 0, TAU, pale, Y_PAINT, rich ? 48 : 32);
  for (const bearing of [0, Math.PI / 2, -Math.PI / 2]) {
    const dx = Math.sin(bearing);
    const dz = -Math.cos(bearing);
    stripe(paint, dx * 2.5, dz * 2.5, dx * 8.1, dz * 8.1, 0.8, pale, Y_PAINT);
  }
  for (let i = 0; i < 3; i++) {
    // Chevrons pointing down the ramp's side of the pad.
    const z = 6.2 + i * 1.15;
    for (const side of [-1, 1]) {
      flat(
        paint,
        [
          [0, z + 0.9],
          [side * 1.5, z],
          [side * 1.5, z - 0.5],
          [0, z + 0.4],
        ],
        accent,
        Y_OVER,
      );
    }
  }

  // A ring for each foot.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    paint.push({ p: [Math.sin(a) * FOOT_RING, 0, -Math.cos(a) * FOOT_RING] });
    arc(paint, 0.78, 0.98, 0, TAU, accent, Y_OVER, rich ? 16 : 10);
    arc(paint, 0, 0.2, 0, TAU, pale, Y_OVER, 6);
    paint.pop();
  }

  // The blast ring: a scorched band outside the pad, ticked in the accent, open at the lane.
  const ringMouth = mouth(R + BLAST[0]);
  arc(paint, R + BLAST[0], R + BLAST[1], Math.PI + ringMouth, Math.PI * 3 - ringMouth, deck ? dark : SCORCH, Y_PAINT, rich ? 56 : 36);
  for (let i = 0; i < 24; i++) {
    const b = (i / 24) * TAU;
    if (Math.abs(Math.atan2(Math.sin(b - Math.PI), Math.cos(b - Math.PI))) < ringMouth + 0.05) continue;
    arc(paint, R + BLAST[0] + 0.35, R + BLAST[1] - 0.35, b - 0.012, b + 0.012, i % 6 === 0 ? pale : accent, Y_OVER, 1);
  }

  // Scorch: burnt over the paint, so it goes on last. A ragged patch under the stack, a blast
  // mark under each engine and streaks thrown outwards between the legs.
  const points = rich ? 20 : 12;
  for (let i = 0; i < points; i++) {
    const a0 = (i / points) * TAU;
    const a1 = ((i + 1) / points) * TAU;
    const r0 = 2.5 + hash(i) * 1.5;
    const r1 = 2.5 + hash((i + 1) % points) * 1.5;
    flat(
      paint,
      [
        [0, 0],
        [Math.sin(a0) * r0, -Math.cos(a0) * r0],
        [Math.sin(a1) * r1, -Math.cos(a1) * r1],
      ],
      SCORCH,
      Y_TOP,
    );
  }
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const dx = Math.sin(a);
    const dz = -Math.cos(a);
    paint.push({ p: [dx * ENGINE_RING, 0, dz * ENGINE_RING] });
    arc(paint, 0, 1.25, 0, TAU, '#1c1614', Y_TOP + 0.002, rich ? 12 : 8);
    paint.pop();
    // The plume of each engine runs out along its diagonal, past the foot.
    const reach = 8.6 + hash(i + 40) * 0.9;
    flat(
      paint,
      [
        [dx * 4.6 - dz * 0.75, dz * 4.6 + dx * 0.75],
        [dx * 4.6 + dz * 0.75, dz * 4.6 - dx * 0.75],
        [dx * reach, dz * reach],
      ],
      SCORCH,
      Y_TOP,
    );
  }
  const streaks = detail >= 0.9 ? 16 : rich ? 10 : 6;
  for (let i = 0; i < streaks; i++) {
    const a = (i / streaks) * TAU + 0.21 + hash(i + 9) * 0.2;
    const dx = Math.sin(a);
    const dz = -Math.cos(a);
    const reach = 5.2 + hash(i + 17) * 3.1;
    const w = 0.22 + hash(i + 3) * 0.2;
    flat(
      paint,
      [
        [dx * 3.2 - dz * w, dz * 3.2 + dx * w],
        [dx * 3.2 + dz * w, dz * 3.2 - dx * w],
        [dx * reach, dz * reach],
      ],
      SCORCH,
      Y_TOP,
    );
  }

  // The lane: its two edges (painted lines on the ground, lit strips on a deck), and a hazard
  // band where the ramp ends.
  for (const side of [-1, 1]) {
    if (deck) glowing.box(0.1, 0.03, linesTo - laneFrom, '#ffffff', { p: [side * LANE_HALF, 0.02, (laneFrom + linesTo) / 2] });
    else stripe(paint, side * LANE_HALF, laneFrom, side * LANE_HALF, linesTo, 0.16, pale, Y_PAINT);
  }
  const bands = 16;
  const pitch = (LANE_HALF * 2) / bands;
  for (let i = 0; i < bands; i++) {
    const x = -LANE_HALF + (i + 0.5) * pitch;
    stripe(paint, x, laneFrom - 0.28, x, laneFrom + 0.28, pitch, i % 2 === 0 ? accent : dark, Y_OVER);
  }

  /* ----------------------------------------------------------------- studs */
  const rim = detail >= 0.9 ? 24 : rich ? 18 : 12;
  const rows = rich ? 6 : 3;
  const beacon = (opts.marker ?? 'beacon') === 'beacon';
  // North-east of the pad, outside the ring: where the mast or the sock stands.
  const markerAt = { x: Math.sin(Math.PI / 4) * (RING + 2.6), z: -Math.cos(Math.PI / 4) * (RING + 2.6) };
  const markerOn = opts.marker !== false && solid(markerAt.x, markerAt.z, 0.6);
  const MAST = 6.5;
  const studGeometry = new THREE.CylinderGeometry(0.15, 0.19, 0.016, 6);
  // Pulled towards the camera a little further than the paint they sit on, which is itself
  // pulled: seen from low and far, their dark seats would otherwise be drawn over them.
  const studMaterial = glow('#ffffff', 1).clone();
  studMaterial.polygonOffset = true;
  studMaterial.polygonOffsetFactor = -5;
  studMaterial.polygonOffsetUnits = -10;
  const studs = new THREE.InstancedMesh(studGeometry, studMaterial, rim + rows * 2 + 1);
  studs.name = `${world}-port-lights`;
  let next = 0;
  const stud = (x: number, z: number, across: number, up: number, yAt = Y_TOP + 0.009): number => {
    studs.setMatrixAt(next, _matrix.compose(_position.set(x, yAt, z), _quaternion.identity(), _scale.set(across, up, across)));
    return next++;
  };
  const seat = (x: number, z: number, radius: number): void => {
    paint.push({ p: [x, 0, z] });
    arc(paint, 0, radius, 0, TAU, dark, Y_TOP, 6);
    paint.pop();
  };
  /** Per stud: where it sits in the chase round the rim (0 … 1), or -1 for one that was left out. */
  const rimAt: number[] = [];
  for (let i = 0; i < rim; i++) {
    const a = ((i + 0.5) / rim) * TAU;
    const x = Math.sin(a) * (R + 0.5);
    const z = -Math.cos(a) * (R + 0.5);
    if (!solid(x, z, 0.3)) continue;
    seat(x, z, 0.42);
    stud(x, z, 1.5, 1);
    rimAt.push(i / rim);
  }
  const laneStuds = next;
  const rowAt: number[] = [];
  for (let row = 0; row < rows; row++) {
    const z = laneFrom + 1.2 + ((laneTo - 0.4 - laneFrom - 1.2) * row) / Math.max(1, rows - 1);
    for (const side of [-1, 1]) {
      const x = side * (LANE_HALF + 0.42);
      if (!solid(x, z, 0.3)) continue;
      seat(x, z, 0.34);
      stud(x, z, 1.2, 1);
      rowAt.push(row / rows);
    }
  }
  // The lamp on top of the beacon mast is the same stud, drawn taller.
  const beaconIndex = beacon && markerOn ? stud(markerAt.x, markerAt.z, 1.5, 16, MAST + 0.14) : -1;
  studs.count = next;
  studs.instanceMatrix.needsUpdate = true;
  studs.computeBoundingSphere();

  /* ------------------------------------------------------------ structures */
  const structures = new Sculpt();
  const colliders: RAPIER.Collider[] = [];
  const stand = (x: number, z: number, heading: number, shapes: ColliderSpec[]): void => {
    const post = asProp(new THREE.Object3D(), 'port-structure', shapes);
    post.position.set(padX + x, y0, padZ + z);
    post.rotation.y = heading;
    colliders.push(...addStaticColliders(ctx, post));
  };

  // The arrivals board: west of the lane, clear of the ring, read from the ramp and from the spawn.
  const boardAt = { x: -(LANE_HALF + 4.6), z: Math.min(RING + 0.6, Math.max(R + 4, spawnZ - 6)) };
  const BOARD = { width: 4.2, height: 1.6, clear: 1.35 } as const;
  const boardOn = (opts.board ?? true) && solid(boardAt.x, boardAt.z, BOARD.width / 2);
  let boardText: ReturnType<typeof makeTextPanel> | null = null;
  if (boardOn) {
    const cy = BOARD.clear + BOARD.height / 2;
    structures.push({ p: [boardAt.x, 0, boardAt.z] });
    for (const side of [-1, 1]) {
      const x = side * BOARD.width * 0.32;
      structures.box(0.7, 0.14, 0.7, C.trim, { p: [x, 0.07, 0] });
      structures.box(0.4, 0.1, 0.4, C.hull, { p: [x, 0.19, 0] });
      structures.box(0.16, cy, 0.16, C.trim, { p: [x, cy / 2 + 0.1, 0] });
    }
    structures.box(BOARD.width + 0.3, BOARD.height + 0.3, 0.14, C.hull, { p: [0, cy, 0] });
    structures.box(BOARD.width * 0.5, 0.12, 0.2, accent, { p: [0, cy + BOARD.height / 2 + 0.2, 0] });
    for (const face of [-1, 1]) glowing.box(BOARD.width + 0.12, 0.05, 0.03, '#ffffff', { p: [boardAt.x, cy - BOARD.height / 2 - 0.085, boardAt.z + face * 0.085] });
    structures.pop();
    // The place's own name and what it holds, from the world's data.
    boardText = makeTextPanel(
      { kicker: `Arrivals · ${def.words.short}`, title: zone.name, body: zone.subtitle, accent },
      { width: BOARD.width, height: BOARD.height, theme: 'dark', accent, resolution: detail >= 0.9 ? 768 : 512, doubleSided: true },
    );
    // Its front looks north, at whoever comes down the ramp; its back is what the spawn sees.
    boardText.object.position.set(boardAt.x, cy, boardAt.z - 0.074);
    for (const child of boardText.object.children) child.position.z = 0.148;
    frame.add(boardText.object);
    stand(boardAt.x, boardAt.z, 0, [
      // From 3 cm up: on a deck nothing solid lies in the floor.
      { shape: 'box', half: [0.35, 0.06, 0.35], at: [-BOARD.width * 0.32, 0.09, 0] },
      { shape: 'box', half: [0.35, 0.06, 0.35], at: [BOARD.width * 0.32, 0.09, 0] },
      { shape: 'box', half: [0.08, cy / 2 - 0.02, 0.08], at: [-BOARD.width * 0.32, cy / 2 + 0.02, 0] },
      { shape: 'box', half: [0.08, cy / 2 - 0.02, 0.08], at: [BOARD.width * 0.32, cy / 2 + 0.02, 0] },
      { shape: 'box', half: [BOARD.width / 2 + 0.15, BOARD.height / 2 + 0.15, 0.08], at: [0, cy, 0] },
    ]);
  }

  // The beacon: a slim banded mast. Its lamp is a stud of the edge lights.
  if (beacon && markerOn) {
    structures.push({ p: [markerAt.x, 0, markerAt.z] });
    structures.box(0.6, 0.2, 0.6, C.trim, { p: [0, 0.1, 0] });
    structures.box(0.36, 0.1, 0.36, C.hull, { p: [0, 0.25, 0] });
    structures.cyl(0.05, 0.1, MAST - 0.3, 6, C.shade, { p: [0, 0.3 + (MAST - 0.3) / 2, 0] });
    for (const [at, tint] of [[0.3, accent], [0.55, C.hull], [0.8, accent]] as const) structures.cyl(0.11, 0.12, 0.34, 6, tint, { p: [0, MAST * at, 0] });
    structures.box(0.9, 0.06, 0.06, C.trim, { p: [0, MAST - 0.5, 0] });
    structures.pop();
    stand(markerAt.x, markerAt.z, 0, [
      { shape: 'cylinder', halfHeight: MAST / 2 - 0.02, radius: 0.14, at: [0, MAST / 2 + 0.02, 0] },
      { shape: 'box', half: [0.3, 0.085, 0.3], at: [0, 0.115, 0] },
    ]);
  }

  // Pulled towards the eye further than a deck's own slab is (the terrain pulls a zone's disc
  // by 2 and 4, so that it lies over the ring it is set in): from the air, where the rocket
  // comes down, a centimetre of height alone would lose to that.
  const paintMaterialFlat = paintMaterial().clone();
  paintMaterialFlat.polygonOffset = true;
  paintMaterialFlat.polygonOffsetFactor = -3;
  paintMaterialFlat.polygonOffsetUnits = -6;
  const paintGeometry = paint.build();
  const painting = new THREE.Mesh(paintGeometry, paintMaterialFlat);
  painting.name = `${world}-port-paint`;
  painting.receiveShadow = true;
  const structureGeometry = structures.build();
  const glowGeometry = glowing.build();
  frame.add(painting, studs);
  if (structures.triangles > 0) {
    const built = painted(structureGeometry);
    built.name = `${world}-port-structures`;
    frame.add(built);
  }
  const stripMaterial = glow(accent, 1.5).clone();
  stripMaterial.polygonOffset = true;
  stripMaterial.polygonOffsetFactor = -3;
  stripMaterial.polygonOffsetUnits = -6;
  if (glowing.triangles > 0) {
    const strips = new THREE.Mesh(glowGeometry, stripMaterial);
    strips.name = `${world}-port-strips`;
    frame.add(strips);
  }

  /* -------------------------------------------------- barriers and the sock */
  const breakables: BreakableHandle[] = [];
  const railAt = R + BLAST[1] + 0.35;
  const rails: Placement[] = [];
  if (opts.barriers ?? true) {
    for (const middle of [Math.PI / 2, -Math.PI / 2]) {
      for (const step of [-1, 0, 1]) {
        const b = middle + step * (3.25 / railAt);
        const x = Math.sin(b) * railAt;
        const z = -Math.cos(b) * railAt;
        // Its length runs along the ring.
        if (solid(x, z, 1.5)) rails.push({ x: padX + x, z: padZ + z, y: lift(padX + x, padZ + z), heading: -b });
      }
    }
    if (rails.length > 0) breakables.push(...props.row(() => makeBarrier({ length: 3, style: 'rail' }), rails).handles);
  }
  if (opts.marker === 'sock' && markerOn) {
    const sock = makeWindSock({ color: accent });
    props.place(sock, { x: padX + markerAt.x, z: padZ + markerAt.z, y: lift(padX + markerAt.x, padZ + markerAt.z) });
    const handle = breakHandle(sock);
    if (handle) breakables.push(handle);
  }

  /* ---------------------------------------------------------------- spots */
  const level = zone.radius - 1.5;
  const blocked = (x: number, z: number, radius = 0): string | null => {
    const dx = x - padX;
    const dz = z - padZ;
    const fromPad = Math.hypot(dx, dz);
    if (fromPad - radius < RING) return fromPad - radius < R ? 'pad' : 'ring round the pad';
    if (Math.abs(dx) - radius < LANE_HALF + 0.6 && dz > 0 && dz - radius < laneTo + 3) return 'lane';
    if (!opts.at && Math.hypot(x - zone.center[0], z - zone.center[1]) + radius > level) return 'beyond the level ground';
    if (!solid(dx, dz, radius)) return 'no ground';
    if (boardOn && Math.hypot(dx - boardAt.x, dz - boardAt.z) - radius < BOARD.width / 2 + 0.8) return 'arrivals board';
    if (markerOn && Math.hypot(dx - markerAt.x, dz - markerAt.z) - radius < 1.2) return opts.marker === 'sock' ? 'wind sock' : 'beacon';
    for (const rail of rails) if (Math.hypot(x - rail.x, z - rail.z) - radius < 1.7) return 'barriers';
    return null;
  };
  const spot = (east: number, south: number): PortSpot => {
    const x = padX + east;
    const z = padZ + south;
    let room = 0;
    while (room < 12 && blocked(x, z, room + 0.5) === null) room += 0.5;
    return { x, z, heading: Math.atan2(east, south), room: blocked(x, z, 0) === null ? room : 0 };
  };
  const yard = RING + 4.5;
  const diagonal = (RING + 4.5) * Math.SQRT1_2;
  const spots: Port['spots'] = {
    west: spot(-yard, 0),
    east: spot(yard, 0),
    northWest: spot(-diagonal, -diagonal),
    northEast: spot(diagonal - 3.4, -diagonal - 3.4),
    southWest: spot(-(LANE_HALF + 9), RING + 6),
    southEast: spot(LANE_HALF + 9, RING + 6),
    // East of the lane, looking east: the boards stand on an arc beyond, clear of the ring.
    boards: { at: { x: padX + LANE_HALF + 3.2, z: padZ + RING + 4 }, heading: -Math.PI / 2 },
  };

  /* --------------------------------------------------------------- lights */
  const waiting = new THREE.Color(opts.lights ?? accent);
  const bright = new THREE.Color('#ffffff');
  const standing = waiting.clone().lerp(bright, 0.6);
  const red = new THREE.Color(PALETTE.danger);
  let mode: PadMode = ctx.flight?.at === world ? 'standing' : 'waiting';
  let leadWay: 'out' | 'home' = 'out';
  let leadLeft = 0;
  let flare = 0;
  const set = (index: number, tint: THREE.Color, level2: number): void => {
    studs.setColorAt(index, _color.copy(tint).multiplyScalar(level2));
  };
  // Every instance needs a colour before the first frame, or the attribute would not exist.
  for (let i = 0; i < next; i++) set(i, waiting, 0.6);

  const follow = (): PadMode => (ctx.flight?.at === world ? 'standing' : 'waiting');
  const offs = opts.at
    ? []
    : [
        ctx.events.on('flight:phase', ({ phase, from, to }) => {
          if (to === world) {
            if (phase === 'space' || phase === 'descent') mode = 'inbound';
            else if (phase === 'touchdown') {
              mode = 'standing';
              // Lead the way out along the lane.
              leadWay = 'out';
              leadLeft = 10;
            }
          } else if (from === world) {
            if (phase === 'countdown' || phase === 'ascent') mode = 'leaving';
            else if (phase === 'space') mode = 'waiting';
          }
        }),
        ctx.events.on('rocket:pad', (event) => {
          mode = event.world === world ? 'standing' : 'waiting';
        }),
        ctx.events.on('world:change', ({ to }) => {
          if (to === world && !ctx.flight?.busy) mode = follow();
        }),
      ];

  return {
    world,
    object: group,
    variant,
    pad: { x: padX, y: y0, z: padZ, radius: R },
    spots,
    blocked,
    lights: {
      get mode() {
        return mode;
      },
      setMode(nextMode) {
        mode = nextMode;
      },
      lead(way, seconds) {
        leadWay = way;
        leadLeft = seconds;
      },
      salute() {
        flare = 1;
      },
    },
    breakables,
    update(dt, elapsed) {
      props.update(dt, elapsed);
      const calm = still || kitStill();
      flare = Math.max(0, flare - dt * 1.4);
      leadLeft = Math.max(0, leadLeft - dt);
      const boost = flare * flare * 1.6;
      for (let i = 0; i < laneStuds; i++) {
        const at = rimAt[i];
        let level2: number;
        let tint = waiting;
        if (mode === 'standing') {
          level2 = 1.25;
          tint = standing;
        } else if (mode === 'inbound') {
          // A bright crest runs round the rim, twice a second, over a strong base.
          const phase = (((elapsed * 1.9 - at) % 1) + 1) % 1;
          level2 = calm ? 1.7 : 0.55 + 2.3 * Math.max(0, 1 - phase * 3);
          tint = bright;
        } else if (mode === 'leaving') {
          level2 = calm ? 1.7 : Math.sin(elapsed * 9) > 0 ? 2.2 : 0.3;
          tint = bright;
        } else {
          level2 = calm ? 0.8 : 0.72 + 0.34 * Math.sin(elapsed * 1.3 - at * TAU);
        }
        set(i, tint, level2 + boost);
      }
      for (let i = laneStuds; i < laneStuds + rowAt.length; i++) {
        let level2 = mode === 'standing' ? 1 : 0.7;
        if (leadLeft > 0 && !calm) {
          const along = leadWay === 'out' ? rowAt[i - laneStuds] : 1 - rowAt[i - laneStuds];
          const phase = (((elapsed * 1.25 - along) % 1) + 1) % 1;
          level2 = 0.5 + 2.1 * Math.max(0, 1 - phase * 3.2) * Math.min(1, leadLeft);
        } else if (leadLeft > 0) {
          level2 = 1.5;
        }
        set(i, waiting, level2 + boost);
      }
      if (beaconIndex >= 0) {
        // Two short flashes every few seconds, like any tall thing.
        const beat = (elapsed % 2.6) / 2.6;
        set(beaconIndex, red, calm ? 0.9 + 0.5 * Math.sin(elapsed * 1.2) : beat < 0.05 || (beat > 0.11 && beat < 0.16) ? 2.6 : 0.12);
      }
      if (studs.instanceColor) studs.instanceColor.needsUpdate = true;
    },
    dispose() {
      for (const off of offs) off();
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      breakables.length = 0;
      boardText?.dispose();
      props.dispose();
      studs.dispose();
      studGeometry.dispose();
      studMaterial.dispose();
      paintGeometry.dispose();
      paintMaterialFlat.dispose();
      stripMaterial.dispose();
      structureGeometry.dispose();
      glowGeometry.dispose();
      swatch.dispose();
    },
  };
}
