/**
 * Everything in the launch complex that never moves, sculpted into a handful of merged meshes:
 * the paint on the pad and the lanes, the three cradles, the crane's plinth and mast with the
 * frame of the status board, the floodlight masts and the tank farm in the west yard.
 *
 * All of it is in scene coordinates (the disc is level at y = 0). What is solid is reported as
 * plain shapes; launch.ts turns those into colliders.
 *
 * What follows the Moon lander is taken from its measures: the marks its four feet stand on
 * (LANDER.feet), the painting of it in front of the spawn (flat-topped, on four legs, a cell
 * per section), the box the rover waits in at the foot of its ramp, the mast's work lights at
 * the seams of its stack. Nothing is painted on the disc of the launch plate, which lies on
 * the ramp lane and is the flight's (layout.ts: LAUNCH_PLATE): the painting ends 2.5 m south
 * of it and the lane's two rails pass 0.55 m either side. Reckoned, not driven.
 */
import * as THREE from 'three';
import { LANDER, PALETTE, ROCKET } from '../../../config';
import { KIT_COLORS as C, Sculpt } from '../../props';
import { BERTHS, BOARD_BOX, BOARD_Z, CRADLE_RADIUS, CRADLE_TOP, CRANE, FLOODS, GLYPH, LANE, PAD, PAD_RADIUS, PLATE_RADIUS, RAMP_FOOT_Z, STACK, type Berth } from './layout';
import { flatPolygon, type Signals } from './signals';

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;
const _m = new THREE.Matrix4();
const _n = new THREE.Matrix4();

/** Heights of paint: plain, laid over other paint, and the lit shapes on top of both. All under 3 cm. */
export const PAINT_Y = 0.016;
export const OVER_Y = 0.021;
/**
 * Paint over paint that itself lies over paint, still under the lit shapes: a plate's dark bed
 * (over the hazard ring of its cradle) and the pad's foot marks (over the scorched heart).
 */
const BED_Y = 0.025;
export const LIT_Y = 0.029;

const WORK_LIGHT = '#fff1dc';

/** A solid shape, for the colliders. Boxes may be turned about Y. */
export type Solid =
  | { shape: 'box'; x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw?: number }
  | { shape: 'cylinder'; x: number; y: number; z: number; radius: number; halfHeight: number };

export interface Yard {
  /** Lit paint that casts shadows. */
  solid: Sculpt;
  /** Lit paint on the ground: no shadows of its own. */
  ground: Sculpt;
  /** Additive light cones, white vertices faded along their length. */
  beams: Sculpt;
  solids: Solid[];
}

type XZ = readonly [number, number];

/** A flat convex patch of paint. */
function patch(s: Sculpt, points: readonly XZ[], color: string, y: number): void {
  s.add(flatPolygon(points, y), color);
}

/** A straight stripe from a to b, `width` across. */
function stripe(s: Sculpt, ax: number, az: number, bx: number, bz: number, width: number, color: string, y: number): void {
  const dx = bx - ax;
  const dz = bz - az;
  const length = Math.hypot(dx, dz);
  if (length < 1e-4) return;
  const nx = (-dz / length) * (width / 2);
  const nz = (dx / length) * (width / 2);
  patch(
    s,
    [
      [ax + nx, az + nz],
      [bx + nx, bz + nz],
      [bx - nx, bz - nz],
      [ax - nx, az - nz],
    ],
    color,
    y,
  );
}

/** A flat ring (or part of one) round (x, z). Angle 0 is +X, a quarter turn is -Z. */
function ring(s: Sculpt, x: number, z: number, r0: number, r1: number, from: number, to: number, steps: number, color: string, y: number): void {
  const geometry = new THREE.RingGeometry(r0, r1, Math.max(1, steps), 1, from, to - from);
  geometry.rotateX(-HALF_PI);
  s.add(geometry, color, { p: [x, y, z] });
}

/* ---------------------------------------------------------------------- pad */

/** The lander's pad: paint only, nothing proud of the ground by more than three centimetres. */
function paintPad(g: Sculpt, signals: Signals, rich: boolean, lights: { studs: number }): void {
  const { x, z } = PAD;
  const around = rich ? 64 : 40;
  ring(g, x, z, 0, PAD_RADIUS - 0.1, 0, TAU, around, C.floor, PAINT_Y);
  ring(g, x, z, PAD_RADIUS - 0.45, PAD_RADIUS - 0.1, 0, TAU, around, C.hull, OVER_Y);
  // Hazard blocks, left open where the ramp comes down (south).
  const blocks = rich ? 56 : 36;
  const pitch = TAU / blocks;
  for (let i = 0; i < blocks; i++) {
    const mid = (i + 0.5) * pitch;
    // South is +Z: three quarters of a turn in the ring's own angle.
    const fromSouth = Math.abs(Math.atan2(Math.sin(mid - 1.5 * Math.PI), Math.cos(mid - 1.5 * Math.PI)));
    if (fromSouth < 0.3) continue;
    ring(g, x, z, 8.55, 9.2, mid - pitch * 0.34, mid + pitch * 0.34, 2, i % 2 === 0 ? C.orange : C.trim, OVER_Y);
  }
  // Where the engines burn: a scorched heart with streaks thrown outwards.
  ring(g, x, z, 0, 4.3, 0, TAU, rich ? 32 : 20, PALETTE.crater, OVER_Y);
  const streaks = rich ? 16 : 8;
  for (let i = 0; i < streaks; i++) {
    const a = (i / streaks) * TAU + (i % 2) * 0.13;
    const reach = 5.6 + ((i * 7) % 5) * 0.34;
    const dx = Math.cos(a);
    const dz = -Math.sin(a);
    const w = 0.42;
    patch(
      g,
      [
        [x + dx * 4.1 - dz * w, z + dz * 4.1 + dx * w],
        [x + dx * 4.1 + dz * w, z + dz * 4.1 - dx * w],
        [x + dx * reach, z + dz * reach],
      ],
      PALETTE.crater,
      OVER_Y,
    );
  }
  // The four marks the lander's feet stand on, on the diagonals, 5 m from the pad's centre:
  // they reach in over the rim of the scorched heart and over its streaks, so they lie a
  // layer above both.
  for (let q = 0; q < 4; q++) {
    const a = Math.PI / 4 + q * HALF_PI;
    const fx = x + Math.cos(a) * LANDER.feet;
    const fz = z + Math.sin(a) * LANDER.feet;
    ring(g, fx, fz, 0.78, 0.98, 0, TAU, 12, C.hull, BED_Y);
    ring(g, fx, fz, 0, 0.78, 0, TAU, 12, C.trim, BED_Y);
  }
  // Studs round the rim: they flash when a section is seated and show the state of the pad.
  const studs = rich ? 24 : 16;
  for (let i = 0; i < studs; i++) {
    const a = ((i + 0.5) / studs) * TAU;
    signals.arc(lights.studs, x + Math.cos(a) * 9.78, LIT_Y, z + Math.sin(a) * 9.78, 0, 0.17, 0, TAU, 6);
  }
}

/* -------------------------------------------------------------------- lanes */

function paintLanes(g: Sculpt): void {
  // The through lane: dashed edges from one end of the ring road to the other, open at the crossing.
  for (const side of [-1, 1]) {
    const z = LANE.z + side * 3.1;
    for (let x = LANE.west + 1; x < LANE.east - 1; x += 3.2) {
      if (Math.abs(x + 0.8) < 3.4) continue;
      stripe(g, x, z, x + 1.6, z, 0.22, C.hull, PAINT_Y);
    }
  }
  // The way up to the ramp: two rails of paint and the box the rover lines up in.
  for (const side of [-1, 1]) stripe(g, PAD.x + side * 2.25, RAMP_FOOT_Z + 0.2, PAD.x + side * 2.25, -209.6, 0.2, C.hull, OVER_Y);
  const bx = BOARD_BOX.halfWidth;
  const bz0 = BOARD_Z - BOARD_BOX.halfLength;
  const bz1 = BOARD_Z + BOARD_BOX.halfLength;
  for (const [ax, az, cx, cz] of [
    [-bx, bz0, bx, bz0],
    [-bx, bz1, bx, bz1],
    [-bx, bz0, -bx, bz1],
    [bx, bz0, bx, bz1],
  ] as const) {
    stripe(g, PAD.x + ax, az, PAD.x + cx, cz, 0.16, C.orange, LIT_Y - 0.002);
  }
}

/**
 * The lander painted in front of the spawn, its top deck to the north: a dark bed for its
 * three lit cells, flat-topped with the dome's shoulders cut, standing on four legs.
 */
function paintGlyph(g: Sculpt, signals: Signals, cells: readonly number[]): void {
  const { x, half } = GLYPH;
  let z = GLYPH.z0;
  const bed = half + 0.24;
  const total = GLYPH.cells.reduce((sum, length) => sum + length + 0.3, 0);
  const foot = z + 0.3;
  const top = z - total + 0.06;
  const cut = 0.44;
  patch(g, [[x - bed, foot], [x + bed, foot], [x + bed, top + cut], [x + bed - cut, top], [x - bed + cut, top], [x - bed, top + cut]], C.trim, OVER_Y);
  // Four legs: it is a lander, not a column. The near pair stands out as far as the feet do
  // (5 m, to the painting's scale); the pair behind shows under the hull, between them. The
  // ground they stand on is drawn 0.45 m under the hull, more than to scale, so that they read.
  const reach = (LANDER.feet * half) / ROCKET.radius;
  const ground = foot + 0.45;
  for (const side of [-1, 1]) {
    stripe(g, x + side * bed, foot - 1.0, x + side * reach, ground - 0.05, 0.2, C.trim, OVER_Y);
    stripe(g, x + side * (reach - 0.26), ground, x + side * (reach + 0.26), ground, 0.14, C.trim, OVER_Y);
    stripe(g, x + side * 0.55, foot - 0.02, x + side * 0.66, ground - 0.05, 0.16, C.trim, OVER_Y);
    stripe(g, x + side * 0.46, ground, x + side * 0.86, ground, 0.14, C.trim, OVER_Y);
  }
  GLYPH.cells.forEach((length, i) => {
    const z0 = z - 0.12;
    const z1 = z - length;
    if (i < GLYPH.cells.length - 1) {
      signals.flat(cells[i], [[x - half, z0], [x + half, z0], [x + half, z1], [x - half, z1]], LIT_Y);
    } else {
      // The top: the dome's shoulders under a flat deck.
      const shoulder = cut - 0.1;
      signals.flat(cells[i], [[x - half, z0], [x + half, z0], [x + half, z1 + shoulder], [x + half - shoulder, z1], [x - half + shoulder, z1], [x - half, z1 + shoulder]], LIT_Y);
    }
    z -= length + 0.3;
  });
}

/* ------------------------------------------------------------------ cradles */

function sculptCradle(s: Sculpt, g: Sculpt, b: Berth, rich: boolean): Solid {
  const sides = rich ? 16 : 12;
  // An apron of dark paint with a hazard ring: keep clear, something heavy stands here.
  ring(g, b.x, b.z, 0, b.keep + 0.5, 0, TAU, rich ? 40 : 24, C.floor, PAINT_Y);
  const blocks = rich ? 32 : 20;
  const pitch = TAU / blocks;
  for (let i = 0; i < blocks; i += 2) ring(g, b.x, b.z, b.keep + 0.12, b.keep + 0.5, i * pitch, (i + 1) * pitch, 2, C.yellow, OVER_Y);

  s.push({ p: [b.x, 0, b.z], r: [0, b.yaw, 0] });
  s.cyl(CRADLE_RADIUS, CRADLE_RADIUS + 0.12, 0.44, sides, C.trim, { p: [0, 0.22, 0] });
  s.cyl(CRADLE_RADIUS - 0.25, CRADLE_RADIUS - 0.25, 0.08, sides, C.shade, { p: [0, 0.47, 0] });
  // A boss in the middle, but not under the cabin: its three bells hang there, down to 1 cm over the deck.
  if (b.id !== 'bay') s.cyl(1.5, 1.7, 0.2, sides, C.trimLight, { p: [0, 0.6, 0] });
  // Saddles the section's rim rests on, with an orange cap, and a brace behind each.
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * (TAU / 8);
    const sx = Math.sin(a);
    const cz = Math.cos(a);
    s.box(0.62, CRADLE_TOP - 0.56, 0.5, C.yellow, { p: [sx * 2.92, 0.5 + (CRADLE_TOP - 0.56) / 2, cz * 2.92], r: [0, a, 0] });
    s.box(0.7, 0.1, 0.58, C.orange, { p: [sx * 2.92, CRADLE_TOP - 0.05, cz * 2.92], r: [0, a, 0] });
    if (rich) s.beam([sx * 1.7, 0.6, cz * 1.7], [sx * 2.7, CRADLE_TOP - 0.2, cz * 2.7], 0.12, 0.12, C.trimLight);
  }
  // Tie-down lugs round the rim.
  for (let i = 0; i < 4; i++) {
    const a = i * HALF_PI;
    s.box(0.5, 0.26, 0.9, C.hull, { p: [Math.sin(a) * (CRADLE_RADIUS + 0.02), 0.3, Math.cos(a) * (CRADLE_RADIUS + 0.02)], r: [0, a, 0] });
  }
  s.pop();
  return { shape: 'cylinder', x: b.x, y: CRADLE_TOP / 2, z: b.z, radius: CRADLE_RADIUS + 0.06, halfHeight: CRADLE_TOP / 2 };
}

/** The dark bed of a plate. Its lit ring, numeral and lock are separate lights (see plates.ts). */
function paintPlateBed(g: Sculpt, b: Berth, rich: boolean): void {
  ring(g, b.plate.x, b.plate.z, 0, PLATE_RADIUS, 0, TAU, rich ? 32 : 20, C.trim, BED_Y);
  ring(g, b.plate.x, b.plate.z, PLATE_RADIUS, PLATE_RADIUS + 0.14, 0, TAU, rich ? 32 : 20, C.hull, BED_Y);
}

/* -------------------------------------------------------------------- crane */

/**
 * The crane's plinth and mast, the bracket and frame of the status board on its south face,
 * and the work lights it carries. The head that turns is built in crane.ts.
 *
 * Solid: the plinth, the mast, and the board's frame, as a slab the size of the frame (a rover
 * that flies itself would otherwise pass through the board, and so would the lens). The slab
 * stands on none of the sight lines from the three plates' resting views to the pad.
 * Reckoned, not driven.
 */
function sculptMast(s: Sculpt, g: Sculpt, signals: Signals, rich: boolean, lights: { board: number }): Solid[] {
  const { x, z, half, plinth, mastTop } = CRANE;
  const Y = C.yellow;

  // Hazard square on the ground round the plinth.
  const q = plinth + 0.9;
  for (const [ax, az, bx, bz] of [
    [-q, -q, q, -q],
    [q, -q, q, q],
    [q, q, -q, q],
    [-q, q, -q, -q],
  ] as const) {
    stripe(g, x + ax, z + az, x + bx, z + bz, 0.34, C.orange, PAINT_Y);
  }

  s.push({ p: [x, 0, z] });
  s.box(plinth * 2, 0.7, plinth * 2, C.trim, { p: [0, 0.35, 0] });
  s.box(plinth * 2 - 0.5, 0.16, plinth * 2 - 0.5, C.shade, { p: [0, 0.78, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.box(0.7, 0.5, 0.7, Y, { p: [sx * (half + 0.1), 1.05, sz * (half + 0.1)] });

  // The lattice: four columns, a ring of beams at every level and one diagonal per face.
  const levels = 12;
  const y0 = 0.86;
  const bay = (mastTop - y0) / levels;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.box(0.3, mastTop - y0, 0.3, Y, { p: [sx * half, (mastTop + y0) / 2, sz * half] });
  for (let n = 0; n < levels; n++) {
    const a = y0 + n * bay;
    const b = a + bay;
    const flip = n % 2 === 0 ? 1 : -1;
    for (const side of [-1, 1]) {
      s.box(half * 2, 0.16, 0.16, C.trim, { p: [0, b, side * half] });
      s.box(0.16, 0.16, half * 2, C.trim, { p: [side * half, b, 0] });
      s.beam([-half * flip, a, side * half], [half * flip, b, side * half], 0.13, 0.13, Y);
      if (rich || side === 1) s.beam([side * half, a, -half * flip], [side * half, b, half * flip], 0.13, 0.13, Y);
    }
  }
  // A ladder shaft up the middle gives the lattice a core to read by from far away.
  s.box(0.78, mastTop - y0, 0.78, C.trimLight, { p: [0, (mastTop + y0) / 2, 0] });
  for (const y of [9, 18, 27]) s.box(half * 2 + 0.5, 0.14, half * 2 + 0.5, C.trim, { p: [0, y, 0] });

  // The status board: a frame hung off the south face on two brackets. The screen is its own mesh.
  const { y: by, width: bw, height: bh } = CRANE.board;
  const face = half + 0.75;
  for (const side of [-1, 1]) {
    s.box(0.2, 0.2, 0.75, C.trim, { p: [side * 0.8, by + bh * 0.3, half + 0.36] });
    s.box(0.2, 0.2, 0.75, C.trim, { p: [side * 0.8, by - bh * 0.3, half + 0.36] });
    s.beam([side * 0.8, by - bh * 0.3 - 1.6, half], [side * 0.8, by - bh * 0.3, half + 0.7], 0.12, 0.12, C.trimLight);
  }
  s.box(bw + 0.5, bh + 0.5, 0.26, C.hull, { p: [0, by, face] });
  s.box(bw + 0.16, bh + 0.16, 0.05, C.trim, { p: [0, by, face + 0.135] });
  s.box(bw + 0.7, 0.14, 0.7, C.trim, { p: [0, by + bh / 2 + 0.32, face + 0.16] });
  // The lit border of the board changes colour with the state of the pad.
  const edge = face + 0.15;
  signals.box(lights.board, bw + 0.22, 0.07, 0.04, x, by + bh / 2 + 0.085, z + edge);
  signals.box(lights.board, bw + 0.22, 0.07, 0.04, x, by - bh / 2 - 0.085, z + edge);
  for (const side of [-1, 1]) signals.box(lights.board, 0.07, bh + 0.24, 0.04, x + side * (bw / 2 + 0.085), by, z + edge);
  // Down-lights under the hood.
  const lamps = rich ? 4 : 2;
  for (let i = 0; i < lamps; i++) {
    signals.box(null, 0.5, 0.04, 0.22, x - bw / 2 + ((i + 0.5) * bw) / lamps, by + bh / 2 + 0.24, z + face + 0.32, 0, WORK_LIGHT, 1.8);
  }

  // Work lights on the mast. Towards the pad (west): one a little under each seam a section is
  // set down on and one under the top of the stack (4.6, 11.6 and 15.6 m up). Towards the yard
  // (south and east): where they were, under and over the board and over the tank's cradle.
  for (const [ly, dx, dz] of [
    [STACK.seams[0] - 0.6, -1, 0],
    [STACK.seams[1] - 0.6, -1, 0],
    [STACK.top - 0.4, -1, 0],
    [7.4, 0, 1],
    [22.5, 0, 1],
    [20.5, 1, 0],
  ] as const) {
    const yaw = Math.atan2(dx, dz);
    for (const off of [-0.5, 0.5]) {
      const px = dx * (half + 0.32) + dz * off;
      const pz = dz * (half + 0.32) - dx * off;
      s.box(0.62, 0.46, 0.34, C.trim, { p: [px, ly, pz], r: [0, yaw, 0] });
      signals.box(null, 0.48, 0.32, 0.06, x + px + dx * 0.18, ly, z + pz + dz * 0.18, yaw, WORK_LIGHT, 1.9);
    }
  }
  // Marker strips up the corners: what shows the mast at night from across the map.
  for (const sx of [-1, 1]) signals.box(null, 0.08, mastTop - 6, 0.08, x + sx * (half + 0.2), (mastTop + 6) / 2, z + half + 0.2, 0, C.yellow, 1.5);
  s.pop();

  return [
    { shape: 'box', x, y: 0.43, z, hx: plinth, hy: 0.43, hz: plinth },
    { shape: 'box', x, y: mastTop / 2, z, hx: half + 0.2, hy: mastTop / 2, hz: half + 0.2 },
    { shape: 'box', x, y: by, z: z + face, hx: bw / 2 + 0.25, hy: bh / 2 + 0.25, hz: 0.13 },
  ];
}

/* -------------------------------------------------------------- floodlights */

/** A floodlight mast with its head turned towards the pad, and the cone of light it throws. */
function sculptFlood(s: Sculpt, signals: Signals, beams: Sculpt | null, x: number, z: number, height: number, rich: boolean): Solid[] {
  const yaw = Math.atan2(PAD.x - x, PAD.z - z);
  const dx = Math.sin(yaw);
  const dz = Math.cos(yaw);
  s.push({ p: [x, 0, z], r: [0, yaw, 0] });
  s.box(1.0, 0.3, 1.0, C.trim, { p: [0, 0.15, 0] });
  s.box(0.6, 0.16, 0.6, C.hull, { p: [0, 0.38, 0] });
  s.cyl(0.11, 0.17, height - 0.46, 6, C.trimLight, { p: [0, 0.46 + (height - 0.46) / 2, 0] });
  s.cyl(0.2, 0.2, 0.16, 6, C.orange, { p: [0, 1.5, 0] });
  if (rich) s.beam([0, 0.46, -0.4], [0, 2.6, -0.08], 0.08, 0.08, C.trimLight);
  // The head: a crossbar with four lamps tipped down at the pad.
  s.box(2.7, 0.16, 0.16, C.trim, { p: [0, height, 0] });
  s.box(0.2, 0.9, 0.2, C.trim, { p: [0, height - 0.4, 0] });
  for (let i = 0; i < 4; i++) {
    const lx = -1.05 + i * 0.7;
    s.box(0.56, 0.44, 0.32, C.trim, { p: [lx, height + 0.02, 0.2], r: [0.5, 0, 0] });
  }
  s.pop();
  for (let i = 0; i < 4; i++) {
    // The face of each lamp, tipped with its housing.
    _m.makeRotationY(yaw).setPosition(x, 0, z);
    _m.multiply(_n.makeRotationX(0.5).setPosition(-1.05 + i * 0.7, height + 0.02, 0.2));
    _m.multiply(_n.makeTranslation(0, 0, 0.17));
    signals.add(new THREE.BoxGeometry(0.44, 0.32, 0.05), _m, null, WORK_LIGHT, 2);
  }
  if (beams) {
    // One soft cone from the head to the foot of the lander: built point-up, then laid along the beam.
    const from = new THREE.Vector3(x + dx * 0.4, height - 0.1, z + dz * 0.4);
    const to = new THREE.Vector3(PAD.x - dx * 4, 0.4, PAD.z - dz * 4);
    const length = from.distanceTo(to);
    const cone = new THREE.ConeGeometry(2.8, length, 10, 1, true);
    cone.translate(0, -length / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.sub(from).normalize());
    beams.add(cone, '#ffffff', new THREE.Matrix4().compose(from, q, new THREE.Vector3(1, 1, 1)));
  }
  return [
    { shape: 'box', x, y: 0.23, z, hx: 0.5, hy: 0.23, hz: 0.5, yaw },
    { shape: 'cylinder', x, y: height / 2, z, radius: 0.2, halfHeight: height / 2 },
  ];
}

/* ---------------------------------------------------------------- west yard */

/** The tank farm and the pad office on the far side of the tower: bulk for the skyline, out of every camera's way. */
function sculptWestYard(s: Sculpt, g: Sculpt, signals: Signals, rich: boolean): Solid[] {
  const solids: Solid[] = [];
  const sides = rich ? 14 : 10;

  // Two tall propellant tanks on a shared slab.
  const tx = PAD.x - 22.4;
  for (const tz of [PAD.z + 4.6, PAD.z - 0.8]) {
    const r = 1.9;
    const h = 7.2;
    s.push({ p: [tx, 0, tz] });
    s.cyl(r + 0.25, r + 0.35, 0.3, sides, C.trim, { p: [0, 0.15, 0] });
    s.cyl(r, r, h - 1.1, sides, C.hull, { p: [0, 0.3 + (h - 1.1) / 2, 0] });
    s.cyl(r + 0.04, r + 0.04, 0.7, sides, C.orange, { p: [0, h - 2.1, 0] });
    for (const y of [1.6, 3.4, h - 1.0]) s.cyl(r + 0.06, r + 0.06, 0.1, sides, C.trim, { p: [0, y, 0] });
    s.ball(r, sides, 3, C.shade, { p: [0, h - 0.8, 0], s: [1, 0.5, 1] }, 0, HALF_PI);
    s.cyl(0.24, 0.3, 0.3, 6, C.trim, { p: [0, h + 0.25, 0] });
    // Ladder and feed pipe on the side facing the pad.
    for (const side of [-1, 1]) s.box(0.05, h - 1.4, 0.05, C.trimLight, { p: [r + 0.12, 0.3 + (h - 1.4) / 2, side * 0.22] });
    if (rich) for (let y = 0.7; y < h - 1.2; y += 0.5) s.box(0.045, 0.045, 0.44, C.trimLight, { p: [r + 0.12, y, 0] });
    s.cyl(0.11, 0.11, h * 0.6, 6, C.foil, { p: [r * 0.72, 0.3 + h * 0.3, -r * 0.82] });
    s.pop();
    signals.box(null, 0.06, h * 0.36, 0.14, tx + r + 0.03, 0.3 + h * 0.42, tz + 0.7, 0, C.teal, 1.6);
    solids.push({ shape: 'cylinder', x: tx, y: h / 2, z: tz, radius: r + 0.12, halfHeight: h / 2 });
  }
  // A pipe between the two and a pump skid in front of them.
  s.box(0.24, 0.24, 5.6, C.trimLight, { p: [tx + 1.2, 2.3, PAD.z + 1.9] });
  s.box(1.6, 0.9, 2.2, C.shade, { p: [tx + 3.4, 0.45, PAD.z + 1.9] });
  s.box(1.7, 0.12, 2.3, C.trim, { p: [tx + 3.4, 0.96, PAD.z + 1.9] });
  s.cyl(0.3, 0.3, 0.7, 8, C.orange, { p: [tx + 3.4, 1.35, PAD.z + 1.4] });
  s.beam([tx + 1.9, 2.3, PAD.z + 1.9], [tx + 3.0, 1.0, PAD.z + 1.9], 0.2, 0.2, C.trimLight);
  solids.push({ shape: 'box', x: tx + 3.4, y: 0.5, z: PAD.z + 1.9, hx: 0.85, hy: 0.5, hz: 1.15 });
  ring(g, tx + 0.6, PAD.z + 1.9, 0, 6.2, 0, TAU, rich ? 28 : 16, C.floor, PAINT_Y);

  // A sphere on four legs behind them.
  const sx = PAD.x - 20.6;
  const sz = PAD.z - 5.4;
  const sr = 2.3;
  s.push({ p: [sx, 0, sz] });
  s.ball(sr, sides, rich ? 8 : 6, C.hull, { p: [0, sr + 1.3, 0] });
  s.cyl(sr + 0.05, sr + 0.05, 0.28, sides, C.orange, { p: [0, sr + 1.3, 0] });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * HALF_PI;
    s.beam([Math.sin(a) * 1.9, 0, Math.cos(a) * 1.9], [Math.sin(a) * 1.5, sr + 0.9, Math.cos(a) * 1.5], 0.2, 0.2, C.trim);
  }
  s.cyl(0.2, 0.26, 0.4, 6, C.trim, { p: [0, 2 * sr + 1.45, 0] });
  s.pop();
  solids.push({ shape: 'cylinder', x: sx, y: (2 * sr + 1.3) / 2, z: sz, radius: sr * 0.92, halfHeight: (2 * sr + 1.3) / 2 });

  // The pad office: a hut with a lit window band looking at the pad.
  const ox = PAD.x - 22;
  const oz = PAD.z + 12.4;
  s.push({ p: [ox, 0, oz] });
  s.box(5.2, 0.24, 3.8, C.trim, { p: [0, 0.12, 0] });
  s.box(4.8, 2.5, 3.4, C.hull, { p: [0, 1.49, 0] });
  s.box(5.2, 0.22, 3.8, C.trim, { p: [0, 2.85, 0] });
  s.box(4.9, 0.5, 0.06, C.orange, { p: [0, 0.6, 1.72] });
  s.box(1.0, 1.9, 0.08, C.shade, { p: [-1.5, 1.19, 1.72] });
  s.box(0.9, 0.5, 0.9, C.shade, { p: [1.4, 3.2, -0.6] });
  s.cyl(0.03, 0.05, 2.4, 5, C.trimLight, { p: [-1.9, 4.1, -1.2] });
  s.pop();
  signals.box(null, 2.5, 0.7, 0.05, ox + 0.7, 1.75, oz + 1.73, 0, C.glass, 1.2);
  signals.box(null, 0.05, 0.7, 2.2, ox + 2.43, 1.75, oz, 0, C.glass, 1.2);
  signals.box(null, 0.5, 0.08, 0.05, ox - 1.5, 2.3, oz + 1.74, 0, C.teal, 1.7);
  solids.push({ shape: 'box', x: ox, y: 1.5, z: oz, hx: 2.6, hy: 1.5, hz: 1.9 });
  return solids;
}

/* ------------------------------------------------------------------- build */

/** The lights of the yard that change: handles made on `signals` before the yard is sculpted. */
export interface YardLights {
  studs: number;
  board: number;
  /** The three cells of the lander painted in front of the spawn. */
  cells: number[];
}

/** Sculpt the whole yard. Lamps and lights go into `signals`, which the caller builds afterwards. */
export function sculptYard(detail: number, signals: Signals, lights: YardLights): Yard {
  const rich = detail >= 0.6;
  const full = detail >= 0.9;
  const solid = new Sculpt();
  const ground = new Sculpt();
  const beams = new Sculpt();
  const solids: Solid[] = [];

  paintPad(ground, signals, rich, lights);
  paintLanes(ground);
  paintGlyph(ground, signals, lights.cells);
  for (const b of BERTHS) {
    solids.push(sculptCradle(solid, ground, b, rich));
    paintPlateBed(ground, b, rich);
  }
  solids.push(...sculptMast(solid, ground, signals, rich, lights));
  for (const [x, z, height] of FLOODS) solids.push(...sculptFlood(solid, signals, full ? beams : null, x, z, height, rich));
  solids.push(...sculptWestYard(solid, ground, signals, rich));

  // Light cones fade from the lamp to nothing at the ground.
  if (beams.triangles > 0) {
    const top = Math.max(...FLOODS.map(([, , h]) => h));
    beams.fade((_x, y) => 0.5 * Math.min(1, Math.max(0, y / top)) ** 1.6);
  }
  return { solid, ground, beams, solids };
}
