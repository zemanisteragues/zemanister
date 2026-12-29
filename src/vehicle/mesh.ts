/**
 * The rover's procedural model. Everything is built from a handful of merged, vertex-coloured
 * geometries so the whole vehicle costs a few dozen draw calls and no texture memory.
 *
 * Every solid vertex is tagged with which of the rover's three paints its colour stands for, and the
 * gain it was baked with (`geometry.userData.paint`, contract/outfit.ts): an outfit repaints by
 * tag, and draws its pennant, lamps and lights inside the geometries built here (./outfit.ts),
 * so what the rover wears adds no mesh and no draw call. The finish stays with the part
 * (./finish.ts). The two plasma banks are instanced separately (./plasma.ts).
 *
 * Frame: origin at the chassis centre, forward -Z, right +X, up +Y (ground is at -rideHeight).
 */
import * as THREE from 'three';
import { PALETTE } from '../config';
import { PAINT, type PaintRole, type PaintTags } from '../contract/outfit';
import { SEAT } from '../contract/seat';
import { BEND_PARS, BEND_UNIFORM } from '../render/bend';
import type { RoverSetup } from '../types';
import { glow } from '../world/materials';
import { finishOf, PART, reflectJets, roverMaterial } from './finish';
import { EXHAUST, HEADLIGHTS, WHEEL_KITS } from './garage';
import { fitOutfit, type RigOutfit } from './outfit';
import { Plasma } from './plasma';
import { TUNING, WHEELS, WHEEL_REST_Y } from './tuning';

const P = PALETTE;
/** Which of the rover's three paints a colour stands for (contract/outfit.ts): what an outfit repaints. Every other colour is fixed. */
const ROLE: Readonly<Record<string, PaintRole>> = { [P.hull]: PAINT.hull, [P.hullShade]: PAINT.shade, [P.accent]: PAINT.accent };

type Point = readonly [number, number];

/** One cross-section of a loft: a closed outline in the XY plane, counter-clockwise seen from +Z. */
interface Section {
  z: number;
  points: readonly Point[];
}

const _matrix = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _vert = new THREE.Vector3();
const _color = new THREE.Color();
const _scale = new THREE.Vector3();
const UNIT = new THREE.Vector3(1, 1, 1);
const AXIS_X = new THREE.Vector3(1, 0, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

/** Accumulates painted triangles from simple primitives and bakes them into one geometry. */
class Sculpt {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  /** Roughness, metalness and two bytes reserved for spill from the jets (./finish). */
  private readonly finishes: number[] = [];
  /** Per vertex: which paint its colour stands for and the gain it was baked with (`PaintTags`, left on the geometry by `build`). */
  private readonly roles: number[] = [];
  private readonly gains: number[] = [];

  /** Append `geometry` (consumed) in one colour. `gain` above 1 gives HDR colours for unlit glow parts. */
  add(geometry: THREE.BufferGeometry, color: string, matrix?: THREE.Matrix4, gain = 1): this {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const position = flat.getAttribute('position');
    _color.set(color).multiplyScalar(gain);
    const role = ROLE[color] ?? PAINT.fixed;
    const [rough, metal] = finishOf(color);
    for (let i = 0; i < position.count; i++) {
      _vert.fromBufferAttribute(position, i);
      if (matrix) _vert.applyMatrix4(matrix);
      this.positions.push(_vert.x, _vert.y, _vert.z);
      this.colors.push(_color.r, _color.g, _color.b);
      this.finishes.push(rough * 255, metal * 255, 0, 0);
      this.roles.push(role);
      this.gains.push(gain);
    }
    flat.dispose();
    if (flat !== geometry) geometry.dispose();
    return this;
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string, rx = 0, ry = 0, rz = 0): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, place(x, y, z, rx, ry, rz));
  }

  /** Cylinder along +Y before rotation; `rTop` is the radius at its +Y end. */
  cyl(
    rTop: number,
    rBottom: number,
    height: number,
    sides: number,
    x: number,
    y: number,
    z: number,
    color: string,
    rx = 0,
    ry = 0,
    rz = 0,
    gain = 1,
  ): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, height, sides), color, place(x, y, z, rx, ry, rz), gain);
  }

  /** Rectangular bar from a to b. */
  beam(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    width: number,
    height: number,
    color: string,
  ): this {
    _dir.set(bx - ax, by - ay, bz - az);
    const length = _dir.length();
    _quat.setFromUnitVectors(AXIS_X, _dir.normalize());
    _pos.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    return this.add(new THREE.BoxGeometry(length, height, width), color, new THREE.Matrix4().compose(_pos, _quat, UNIT));
  }

  /**
   * Skin a run of sections. `bands` colours the strip that starts at each outline point;
   * `rows`, when given, colours each span between two sections instead.
   */
  loft(
    sections: readonly Section[],
    bands: string | readonly string[],
    caps: string | null = null,
    rows?: readonly string[],
  ): this {
    const count = sections[0].points.length;
    for (let s = 0; s < sections.length - 1; s++) {
      const a = sections[s];
      const b = sections[s + 1];
      for (let k = 0; k < count; k++) {
        const n = (k + 1) % count;
        const color = rows ? rows[s] : typeof bands === 'string' ? bands : bands[k];
        this.tri(a.points[k], a.z, a.points[n], a.z, b.points[n], b.z, color);
        this.tri(a.points[k], a.z, b.points[n], b.z, b.points[k], b.z, color);
      }
    }
    if (caps) {
      const capColor = caps;
      const first = sections[0];
      const last = sections[sections.length - 1];
      for (let k = 1; k < count - 1; k++) {
        this.tri(first.points[0], first.z, first.points[k + 1], first.z, first.points[k], first.z, capColor);
        this.tri(last.points[0], last.z, last.points[k], last.z, last.points[k + 1], last.z, capColor);
      }
    }
    return this;
  }

  /** Append another sculpt, transformed, keeping its colours and what they stand for. */
  merge(other: Sculpt, matrix: THREE.Matrix4): this {
    for (let i = 0; i < other.positions.length; i += 3) {
      _vert.set(other.positions[i], other.positions[i + 1], other.positions[i + 2]).applyMatrix4(matrix);
      this.positions.push(_vert.x, _vert.y, _vert.z);
      this.colors.push(other.colors[i], other.colors[i + 1], other.colors[i + 2]);
      const j = (i / 3) * 4;
      this.finishes.push(other.finishes[j], other.finishes[j + 1], 0, 0);
      this.roles.push(other.roles[i / 3]);
      this.gains.push(other.gains[i / 3]);
    }
    return this;
  }

  build(lit = true): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    if (lit) geometry.setAttribute('aFinish', new THREE.Uint8BufferAttribute(this.finishes, 4, true));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.userData.paint = { roles: Uint8Array.from(this.roles), gains: Float32Array.from(this.gains) } satisfies PaintTags;
    return geometry;
  }

  private tri(a: Point, az: number, b: Point, bz: number, c: Point, cz: number, color: string): void {
    _color.set(color);
    const role = ROLE[color] ?? PAINT.fixed;
    const [rough, metal] = finishOf(color);
    this.positions.push(a[0], a[1], az, b[0], b[1], bz, c[0], c[1], cz);
    for (let i = 0; i < 3; i++) {
      this.colors.push(_color.r, _color.g, _color.b);
      this.finishes.push(rough * 255, metal * 255, 0, 0);
      this.roles.push(role);
      this.gains.push(1);
    }
  }
}

function place(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 {
  _quat.setFromEuler(_euler.set(rx, ry, rz));
  return _matrix.compose(_pos.set(x, y, z), _quat, UNIT);
}

function circle(radius: number, sides: number, phase = 0): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = phase + (i / sides) * Math.PI * 2;
    points.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
  }
  return points;
}

/* ---------------------------------------------------------------------------------- hull */

/** Fraction of the upper flank, from the belt line up, taken by the orange stripe. */
const STRIPE = 0.3;

/** Hull outline: belly, dark lower flank, stripe, white upper flank, deck. */
function tubSection(z: number, wb: number, wm: number, wt: number, yb: number, ym: number, yt: number): Section {
  const ws = wm + (wt - wm) * STRIPE;
  const ys = ym + (yt - ym) * STRIPE;
  return {
    z,
    points: [
      [-wb, yb],
      [wb, yb],
      [wm, ym],
      [ws, ys],
      [wt, yt],
      [-wt, yt],
      [-ws, ys],
      [-wm, ym],
    ],
  };
}

/**
 * Waisted fuselage: narrow over both axles so the suspension shows, wide amidships.
 * Columns: z, belly half-width, belt half-width, deck half-width, belly y, belt y, deck y.
 */
const TUB: readonly (readonly [number, number, number, number, number, number, number])[] = [
  [-1.22, 0.2, 0.27, 0.23, -0.16, -0.08, 0.08],
  [-0.98, 0.27, 0.35, 0.31, -0.3, -0.13, 0.21],
  [-0.44, 0.29, 0.38, 0.35, -0.34, -0.14, 0.28],
  [-0.24, 0.4, 0.57, 0.5, -0.34, -0.14, 0.28],
  [0.26, 0.4, 0.57, 0.5, -0.34, -0.14, 0.28],
  [0.46, 0.3, 0.4, 0.37, -0.34, -0.14, 0.28],
  [1.02, 0.28, 0.38, 0.35, -0.3, -0.12, 0.27],
  [1.2, 0.22, 0.3, 0.27, -0.14, -0.05, 0.2],
];

const DECK_Y = 0.28;

/**
 * Where the camera mast stands and the head pivots: the seat's own numbers (contract/seat.ts),
 * so that the view from the rover's eye (core/camera/seat.ts) stands where the head is built.
 */
const MAST = { x: SEAT.pivot.x, z: SEAT.pivot.z, top: SEAT.pivot.y };
const ANTENNA_BASE = new THREE.Vector3(-0.2, 0.3, 1.08);
const ANTENNA_SEGMENTS = 3;
const ANTENNA_SEGMENT_LENGTH = 0.45;

const SOLAR = { y: 0.62, z: 0.56, tilt: -0.24, width: 1.1, length: 0.82 };

/** Under-body hop thrusters (chassis space, at the nozzle mouths). */
const THRUSTERS: readonly (readonly [number, number, number])[] = [
  [-0.2, -0.45, -0.38],
  [0.2, -0.45, -0.38],
  [-0.2, -0.45, 0.4],
  [0.2, -0.45, 0.4],
];

/** Rear boost nozzles (chassis space, at the nozzle mouths). */
const BOOSTERS: readonly (readonly [number, number, number])[] = [
  [-0.17, -0.12, 1.3],
  [0.17, -0.12, 1.3],
];

/** Suspension pick-up points on the hull, per side sign. */
const ARM_PIVOT = { x: 0.27, y: -0.33 };
const ARM_HUB = { x: 0.56, drop: 0.06 };
const SHOCK_MOUNT = { front: 0.41, rear: 0.445, y: 0.17 };

/** One barrel in its own frame. Turn the loft back into the mouth to cut the throat. */
function nozzleBell(): Sculpt {
  const profile: Point[] = [
    [-0.15, 0.066], [-0.085, 0.07], [-0.026, 0.1], [-0.018, 0.108],
    [0, 0.108], [0, 0.085], [-0.07, 0.044],
  ];
  return new Sculpt().loft(
    profile.map(([z, radius]) => ({ z, points: circle(radius, 12) })),
    PART.graphite,
    PART.throat,
    [PART.graphite, P.trimLight, PART.steel, PART.graphite, PART.steel, PART.graphite],
  );
}

function buildHull(): THREE.BufferGeometry {
  const s = new Sculpt();
  const T = P.trim;

  s.loft(
    TUB.map((row) => tubSection(...row)),
    [T, T, P.accent, P.hull, P.hullShade, P.hull, P.accent, T],
    P.hull,
  );
  // Nose: grille and a dark chin.
  s.box(0.3, 0.07, 0.03, 0, -0.01, -1.225, T);
  for (let i = -2; i <= 2; i++) s.box(0.016, 0.065, 0.015, i * 0.052, -0.01, -1.241, PART.steel);
  s.box(0.2, 0.03, 0.03, 0, -0.1, -1.225, P.trimLight);

  // Bull bar and rear bumper sit at the height the physics hull pushes things with.
  s.box(0.9, 0.11, 0.09, 0, -0.42, -1.28, T);
  s.beam(-0.16, -0.26, -1.12, -0.16, -0.42, -1.26, 0.07, 0.07, T);
  s.beam(0.16, -0.26, -1.12, 0.16, -0.42, -1.26, 0.07, 0.07, T);
  s.box(0.09, 0.07, 0.05, -0.32, -0.42, -1.335, P.accent);
  s.box(0.09, 0.07, 0.05, 0.32, -0.42, -1.335, P.accent);
  s.box(0.84, 0.1, 0.08, 0, -0.37, 1.27, T);
  s.beam(-0.2, -0.24, 1.12, -0.2, -0.37, 1.25, 0.07, 0.07, T);
  s.beam(0.2, -0.24, 1.12, 0.2, -0.37, 1.25, 0.07, 0.07, T);

  // Headlamp pods on the cheeks.
  for (const side of [-1, 1]) {
    s.cyl(0.088, 0.105, 0.17, 8, side * 0.36, -0.02, -1.05, T, Math.PI / 2);
    s.box(0.16, 0.07, 0.12, side * 0.28, -0.02, -1.0, T);
    // Lens bezels, tail-light housings and the tow points on the rear bumper.
    s.cyl(0.1, 0.1, 0.02, 8, side * 0.36, -0.02, -1.133, PART.steel, Math.PI / 2);
    s.box(0.2, 0.085, 0.05, side * 0.15, 0.1, 1.2, T);
    s.box(0.095, 0.086, 0.045, side * 0.333, -0.37, 1.313, P.accent);
    s.cyl(0.024, 0.024, 0.022, 6, side * 0.333, -0.37, 1.336, PART.steel, Math.PI / 2);
    // Recessed vents in the two hatches, set at the slope of the flank.
    const hatch = new Sculpt();
    hatch.box(0.022, 0.12, 0.33, 0, 0, 0, P.hullShade);
    hatch.box(0.012, 0.078, 0.25, side * 0.012, 0, 0, PART.throat);
    for (let i = -2; i <= 2; i++) {
      hatch.box(0.025, 0.08, 0.018, side * 0.018, 0, i * 0.045, PART.graphite, 0, side * 0.42);
    }
    s.merge(hatch, place(side * 0.524, 0.18, 0.01, 0, 0, side * 0.165));
  }

  // Camera mast.
  s.cyl(0.085, 0.105, 0.08, 8, MAST.x, 0.27, MAST.z, T);
  s.cyl(0.036, 0.046, 0.6, 8, MAST.x, 0.58, MAST.z, PART.steel);
  for (const y of [0.39, 0.78]) s.cyl(0.058, 0.058, 0.035, 8, MAST.x, y, MAST.z, P.accent);
  s.box(0.025, 0.56, 0.024, MAST.x, 0.585, MAST.z + 0.044, PART.graphite);
  s.cyl(0.068, 0.068, 0.07, 8, MAST.x, MAST.top - 0.035, MAST.z, T);

  // Straps over the foil box, and the instrument on top of it.
  for (const z of [-0.33, -0.09]) s.box(0.67, 0.345, 0.045, 0, DECK_Y + 0.168, z, T);
  s.box(0.26, 0.05, 0.18, 0.12, DECK_Y + 0.36, -0.21, T);

  // Solar deck frame and legs. The glass cells are fitted with the equipment below.
  const frame = new Sculpt();
  frame.box(SOLAR.width, 0.04, SOLAR.length, 0, 0, 0, P.hullShade);
  frame.box(SOLAR.width + 0.03, 0.05, 0.035, 0, 0, SOLAR.length / 2, T);
  frame.box(SOLAR.width + 0.03, 0.05, 0.035, 0, 0, -SOLAR.length / 2, T);
  for (const side of [-1, 1]) {
    const x = side * SOLAR.width / 2;
    frame.box(0.026, 0.06, SOLAR.length, x, 0, 0, PART.steel);
    // From the low chase view the array shows its underside and folding struts.
    frame.beam(side * 0.31, -0.035, 0.26, side * 0.51, -0.035, 0.38, 0.031, 0.032, PART.graphite);
    frame.cyl(0.035, 0.035, 0.092, 8, side * 0.3, -0.036, 0.29, PART.steel, 0, 0, Math.PI / 2);
    for (const z of [-0.35, 0.35]) {
      frame.box(0.068, 0.079, 0.087, x, 0, z, P.accent);
      frame.cyl(0.019, 0.019, 0.01, 6, x, 0.042, z, PART.graphite);
    }
  }
  frame.box(0.435, 0.032, 0.124, 0, -0.03, 0.27, PART.graphite);
  for (let i = -2; i <= 2; i++) frame.box(0.05, 0.021, 0.076, i * 0.077, -0.05, 0.27, PART.contact);
  s.merge(frame, place(0, SOLAR.y, SOLAR.z, SOLAR.tilt));
  for (const side of [-1, 1]) {
    s.beam(side * 0.27, DECK_Y - 0.02, 0.3, side * 0.3, 0.535, 0.26, 0.05, 0.05, T);
    s.beam(side * 0.27, DECK_Y - 0.02, 0.86, side * 0.3, 0.68, 0.86, 0.05, 0.05, T);
  }
  s.box(0.6, 0.04, 0.04, 0, 0.5, 0.86, T);

  // Antenna socket.
  s.cyl(0.04, 0.055, 0.1, 6, ANTENNA_BASE.x, ANTENNA_BASE.y - 0.05, ANTENNA_BASE.z, T);

  // Both banks are built about the same nozzle mouths the jet instances use.
  const bell = nozzleBell();
  for (const [x, y, z] of BOOSTERS) s.merge(bell, place(x, y, z));
  for (const [x, y, z] of THRUSTERS) s.merge(bell, place(x, y, z, Math.PI / 2));

  // Suspension pick-ups: lower pivot rails and shock towers.
  for (const wheel of WHEELS) {
    const mount = wheel.front ? SHOCK_MOUNT.front : SHOCK_MOUNT.rear;
    s.box(0.1, 0.09, 0.44, wheel.side * ARM_PIVOT.x, ARM_PIVOT.y - 0.01, wheel.z, T);
    s.box(0.13, 0.12, 0.13, wheel.side * (mount - 0.05), SHOCK_MOUNT.y, wheel.z, T);
  }
  addEquipment(s);
  return s.build();
}

/**
 * The equipment box, finned heat sink and glazed solar cells share the hull's draw.
 * The foil is a subdivided box with its facets nudged so each one catches the sun differently.
 */
function addEquipment(s: Sculpt): void {
  const box = new THREE.BoxGeometry(0.64, 0.33, 0.44, 4, 2, 3);
  const position = box.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    _vert.fromBufferAttribute(position, i);
    // Hash on the position so the duplicated corner vertices of neighbouring faces move together.
    const h = Math.sin(_vert.x * 91.7 + _vert.y * 47.3 + _vert.z * 73.1) * 43758.5453;
    const jitter = (h - Math.floor(h) - 0.5) * 0.034;
    _dir.copy(_vert).normalize();
    position.setXYZ(i, _vert.x + _dir.x * jitter, _vert.y + _dir.y * jitter, _vert.z + _dir.z * jitter);
  }
  s.add(box, P.foil, place(0, DECK_Y + 0.165, -0.21));

  // Heat sink under the back of the array, with a jacketed lead running into the deck.
  s.box(0.315, 0.15, 0.12, 0.08, 0.345, 1.012, PART.graphite);
  for (let i = -3; i <= 3; i++) s.box(0.017, 0.163, 0.16, 0.08 + i * 0.042, 0.36, 1.033, PART.steel);
  s.beam(-0.068, 0.38, 1.03, -0.131, 0.38, 1.073, 0.032, 0.032, P.accent);
  s.beam(-0.131, 0.38, 1.073, -0.13, 0.24, 1.112, 0.032, 0.032, P.accent);
  s.cyl(0.034, 0.039, 0.06, 8, -0.13, 0.25, 1.112, PART.graphite);

  const cells = new Sculpt();
  const columns = 3;
  const rows = 2;
  const gap = 0.03;
  const w = (SOLAR.width - gap * (columns + 1)) / columns;
  const d = (SOLAR.length - 0.07 - gap * (rows + 1)) / rows;
  for (let c = 0; c < columns; c++) {
    for (let r = 0; r < rows; r++) {
      const x = (c - (columns - 1) / 2) * (w + gap);
      const z = (r - (rows - 1) / 2) * (d + gap);
      cells.box(w, 0.016, d, x, 0.026, z, PART.cell);
      // Each contact strip is a pair of triangles. Only its upper face is ever exposed.
      for (const offset of [-0.25, 0, 0.25]) {
        cells.add(new THREE.PlaneGeometry(w, 0.009), PART.contact, place(x, 0.036, z + offset * d, -Math.PI / 2));
      }
      cells.add(new THREE.PlaneGeometry(0.009, d), PART.contact, place(x, 0.037, z, -Math.PI / 2));
    }
  }
  s.merge(cells, place(0, SOLAR.y, SOLAR.z, SOLAR.tilt));
}

/** Unlit lamps fixed to the hull: headlights, status LEDs, running lights. Colours are HDR. */
function buildLamps(): THREE.BufferGeometry {
  const s = new Sculpt();
  for (const side of [-1, 1]) {
    s.cyl(0.078, 0.078, 0.03, 8, side * 0.36, -0.02, -1.135, P.accent3, Math.PI / 2, 0, 0, 2.6);
    s.add(new THREE.BoxGeometry(0.014, 0.03, 0.2), P.accent2, place(side * 0.538, 0.085, 0.01, 0, 0, side * 0.165), 2);
  }
  s.add(new THREE.BoxGeometry(0.05, 0.03, 0.05), P.accent2, place(0.19, DECK_Y + 0.385, -0.25), 2.2);
  s.add(new THREE.BoxGeometry(0.05, 0.03, 0.05), P.accent, place(0.06, DECK_Y + 0.385, -0.25), 2);
  return s.build(false);
}

function buildTailLights(): THREE.BufferGeometry {
  const s = new Sculpt();
  for (const side of [-1, 1]) s.box(0.16, 0.05, 0.03, side * 0.15, 0.1, 1.228, '#ffffff');
  return s.build(false);
}

/* ---------------------------------------------------------------------------------- head */

/** The eyes in the head's own frame. Their height is the seat's (contract/seat.ts): the lens of the cockpit view stands at it. */
const EYE = { x: 0.128, y: SEAT.up, z: -0.17 };

function buildHead(): THREE.BufferGeometry {
  const s = new Sculpt();
  const halfW = 0.29;
  const y0 = 0.03;
  const y1 = 0.25;
  const c = 0.055;
  const outline = (scale: number): Point[] => {
    const w = halfW * scale;
    const mid = (y0 + y1) / 2;
    const h = ((y1 - y0) / 2) * scale;
    const k = c * scale;
    return [
      [-w + k, mid - h],
      [w - k, mid - h],
      [w, mid - h + k],
      [w, mid + h - k],
      [w - k, mid + h],
      [-w + k, mid + h],
      [-w, mid + h - k],
      [-w, mid - h + k],
    ];
  };
  s.loft(
    [
      { z: -0.15, points: outline(0.86) },
      { z: -0.115, points: outline(1) },
      { z: 0.115, points: outline(1) },
      { z: 0.15, points: outline(0.84) },
    ],
    P.hull,
    P.hull,
  );
  s.cyl(0.05, 0.05, 0.07, 6, 0, 0.01, 0, P.trim);
  // Face plate, eye sockets, pupils.
  s.box(0.46, 0.13, 0.02, 0, EYE.y, -0.156, P.trim);
  for (const side of [-1, 1]) {
    s.cyl(0.098, 0.098, 0.014, 10, side * EYE.x, EYE.y, EYE.z, PART.steel, Math.PI / 2);
    s.cyl(0.09, 0.09, 0.05, 10, side * EYE.x, EYE.y, EYE.z, P.trim, Math.PI / 2);
    s.cyl(0.026, 0.026, 0.02, 6, side * EYE.x, EYE.y, EYE.z - 0.032, P.trim, Math.PI / 2);
    s.box(0.035, 0.11, 0.15, side * 0.305, EYE.y, 0, P.accent);
  }
  // Camera service panel. The port and cooling slots face the chase camera.
  s.box(0.365, 0.113, 0.018, 0, EYE.y, 0.152, PART.graphite);
  for (let i = -1; i <= 1; i++) s.box(0.17, 0.016, 0.013, 0.052, EYE.y + 0.032 * i, 0.164, PART.steel);
  s.cyl(0.044, 0.044, 0.028, 8, -0.112, EYE.y, 0.163, P.accent, Math.PI / 2);
  s.cyl(0.029, 0.029, 0.013, 8, -0.112, EYE.y, 0.179, PART.throat, Math.PI / 2);
  // The tipped visor's forward corners must stay inside SEAT.skull.
  s.box(0.62, 0.03, 0.166, 0, 0.262, -0.09, P.trim, -0.1);
  // Little range-finder on the roof.
  s.cyl(0.018, 0.018, 0.1, 5, 0.18, 0.31, 0.05, P.trim);
  s.box(0.05, 0.035, 0.05, 0.18, 0.37, 0.05, P.accent);
  return s.build();
}

/** Both lenses in one mesh whose origin is at eye height, so scaling Y blinks them. */
function buildEyes(): THREE.BufferGeometry {
  const s = new Sculpt();
  for (const side of [-1, 1]) s.cyl(0.062, 0.062, 0.02, 10, side * EYE.x, 0, EYE.z - 0.021, '#ffffff', Math.PI / 2);
  return s.build(false);
}

/* -------------------------------------------------------------------------------- wheels */

const WHEEL_SIDES = 14;

function buildWheel(shape: RoverSetup['wheels'] = 'classic'): THREE.BufferGeometry {
  const kit = WHEEL_KITS[shape];
  const { radius, width } = TUNING.wheel;
  const half = width / 2;
  const tread = radius - 0.025;
  // Profile [axial, radius] from the hub cap on one side, over the tread, to the cap on the other.
  const profile: readonly Point[] = [
    [-half + 0.03, 0.001],
    [-half + 0.03, 0.1],
    [-half + 0.09, 0.12],
    [-half + 0.09, 0.26],
    [-half + 0.01, 0.3],
    [-half, tread - 0.025],
    [-half + 0.06, tread],
    [half - 0.06, tread],
    [half, tread - 0.025],
    [half - 0.01, 0.3],
    [half - 0.09, 0.26],
    [half - 0.09, 0.12],
    [half - 0.03, 0.1],
    [half - 0.03, 0.001],
  ];
  const tyre = PART.rubber;
  const rows = [
    P.accent,
    P.accent,
    P.hull,
    P.hullShade,
    tyre,
    tyre,
    tyre,
    tyre,
    tyre,
    P.hullShade,
    P.hull,
    P.accent,
    P.accent,
  ];
  const s = new Sculpt();
  s.loft(
    profile.map(([z, r]) => ({ z, points: circle(r, WHEEL_SIDES) })),
    tyre,
    null,
    rows,
  );
  // Staggered tread blocks, one per facet.
  for (let i = 0; i < WHEEL_SIDES; i++) {
    const angle = ((i + 0.5) / WHEEL_SIDES) * Math.PI * 2;
    const offset = (i % 2 === 0 ? -1 : 1) * (half - kit.tread / 2 - 0.01);
    const r = tread * Math.cos(Math.PI / WHEEL_SIDES) + 0.012;
    s.box(0.05, kit.pad, kit.tread, Math.cos(angle) * r, Math.sin(angle) * r, offset, PART.tread, 0, 0, angle);
  }
  // Spokes on both faces so the spin reads from any side.
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    for (const face of [-1, 1]) {
      s.box(0.13, kit.width, 0.02, Math.cos(angle) * 0.19, Math.sin(angle) * 0.19, face * (half - 0.085), kit.spoke, 0, 0, angle + kit.sweep);
    }
  }
  for (const face of [-1, 1]) {
    s.cyl(0.064, 0.064, 0.017, 10, 0, 0, face * (half - 0.026), PART.graphite, Math.PI / 2);
    s.cyl(0.043, 0.043, 0.024, 6, 0, 0, face * (half - 0.014), PART.steel, Math.PI / 2);
  }
  // The loft runs along Z; the axle is X.
  return new Sculpt().merge(s, place(0, 0, 0, 0, Math.PI / 2, 0)).build();
}

/** Keep the buffers the outfit paints. Only the pads and spokes differ between kits. */
function fitWheels(target: THREE.BufferGeometry, shape: RoverSetup['wheels']): void {
  const source = buildWheel(shape);
  for (const name of ['position', 'normal', 'aFinish']) {
    const attribute = target.getAttribute(name);
    attribute.array.set(source.getAttribute(name).array);
    attribute.needsUpdate = true;
  }
  const color = target.getAttribute('color');
  const fresh = source.getAttribute('color');
  const tags = target.userData.paint as PaintTags;
  for (let i = 0; i < color.count; i++) {
    if (tags.roles[i] === PAINT.fixed) color.setXYZ(i, fresh.getX(i), fresh.getY(i), fresh.getZ(i));
  }
  color.needsUpdate = true;
  target.computeBoundingSphere();
  source.dispose();
}

/**
 * Upright, steering knuckle and a slim fender blade over the inboard shoulder of the tyre:
 * narrow enough that the tread stays in view from the chase camera.
 * Built for the right-hand side with its origin at the wheel centre, and symmetric front to
 * back, so the same part turned half a turn fits the left.
 */
function buildCarrier(): THREE.BufferGeometry {
  const s = new Sculpt();
  const half = TUNING.wheel.width / 2;
  const inner = -(half + 0.055);
  const guard = TUNING.wheel.radius + 0.07;
  const blade = 0.17;
  const bladeX = -(half - blade / 2 + 0.03);
  s.box(0.09, 0.2, 0.2, inner, -0.04, 0, P.trim);
  s.beam(inner, 0.02, 0, inner, guard - 0.02, 0, 0.06, 0.05, P.trim);
  s.box(0.1, 0.04, 0.07, (inner + bladeX) / 2, guard - 0.01, 0, P.trim);
  const step = 0.62;
  const chord = 2 * guard * Math.tan(step / 2) + 0.01;
  for (const k of [-1, 0, 1]) {
    const angle = k * step;
    s.box(blade, 0.032, chord, bladeX, Math.cos(angle) * guard, Math.sin(angle) * guard, P.hull, angle);
  }
  for (const end of [-1, 1]) {
    const lip = end * step * 1.5;
    s.box(blade + 0.02, 0.045, 0.05, bladeX, Math.cos(lip) * guard - 0.01, Math.sin(lip) * guard + end * 0.01, P.accent, lip);
  }
  return s.build();
}

const ARM_LENGTH = ARM_HUB.x - ARM_PIVOT.x;

/** Lower wishbone, right-hand: origin at the hull pivot, reaching ARM_LENGTH along +X. */
function buildArm(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.beam(0, 0, -0.17, ARM_LENGTH, 0, -0.05, 0.06, 0.05, P.trimLight);
  s.beam(0, 0, 0.17, ARM_LENGTH, 0, 0.05, 0.06, 0.05, P.trimLight);
  s.box(0.06, 0.06, 0.16, ARM_LENGTH, 0, 0, P.trim);
  return s.build();
}

/** Coil-over strut of unit length hanging from its origin. */
function buildShock(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.cyl(0.036, 0.036, 0.5, 6, 0, -0.25, 0, PART.steel);
  s.cyl(0.058, 0.058, 0.56, 6, 0, -0.7, 0, P.accent);
  for (const y of [-0.44, -0.93]) s.cyl(0.064, 0.064, 0.08, 6, 0, y, 0, PART.graphite);
  return s.build();
}

/** One whip segment standing on its origin; the last one carries the beacon. Unlit, HDR colours. */
function buildWhip(tip: boolean): THREE.BufferGeometry {
  const s = new Sculpt();
  const half = ANTENNA_SEGMENT_LENGTH / 2;
  s.cyl(0.011, 0.016, ANTENNA_SEGMENT_LENGTH, 5, 0, half, 0, P.hullShade, 0, 0, 0, 0.85);
  if (tip) s.add(new THREE.OctahedronGeometry(0.05), P.accent, place(0, ANTENNA_SEGMENT_LENGTH + 0.02, 0), 2);
  return s.build(false);
}

/* ----------------------------------------------------------------------------------- rig */

export interface RoverRig {
  customise(setup: Readonly<RoverSetup>): void;
  /** Follows the physics body. */
  root: THREE.Group;
  /** Sprung part: leans a little under acceleration. */
  body: THREE.Group;
  /** Stereo-camera head; yaw it to look around. */
  head: THREE.Group;
  /** Scale Y to blink. */
  eyes: THREE.Mesh;
  /** Antenna joints, base first. */
  antenna: THREE.Group[];
  /** Downward lift and rear propulsion, one instanced volume per nozzle. */
  thrusterFlare: Plasma;
  boostFlare: Plasma;
  /** Rover-owned material: set its colour to dim or brighten the tail lights. */
  tailLight: THREE.MeshBasicMaterial;
  /** What the passport's stamps earn (vehicle/outfit.ts): paint, pennant, lamps, lights, all inside geometries built here. */
  outfit: RigOutfit;
  /** Chassis-space positions of the hop nozzles and the boost nozzles. */
  thrusters: readonly (readonly [number, number, number])[];
  boosters: readonly (readonly [number, number, number])[];
  /**
   * Place wheel `i` and everything that hangs off it: `y` is the chassis-space height of the
   * wheel centre, `steer` its steering angle and `spin` how far it has rolled, in radians.
   */
  poseWheel(i: number, y: number, steer: number, spin: number): void;
  /** Upload the poses set since the last call. */
  commitWheels(): void;
  dispose(): void;
}

export function buildRoverRig(): RoverRig {
  const owned: { dispose(): void }[] = [];
  const keep = <G extends { dispose(): void }>(resource: G): G => {
    owned.push(resource);
    return resource;
  };

  const thrusterFlare = keep(new Plasma(THRUSTERS, 'hop'));
  const boostFlare = keep(new Plasma(BOOSTERS, 'boost'));
  const paint = keep(roverMaterial(boostFlare, thrusterFlare));
  const lamp = keep(glow('#ffffff', 1).clone());
  lamp.vertexColors = true;
  const tailLight = keep(glow(P.danger, 1).clone());
  const lens = glow(P.accent2, 2.1);

  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, shadows: boolean): THREE.Mesh => {
    const part = new THREE.Mesh(keep(geometry), material);
    part.castShadow = shadows;
    part.receiveShadow = shadows;
    return part;
  };

  const root = new THREE.Group();
  root.name = 'rover';
  const body = new THREE.Group();
  root.add(body);
  const hullGeo = buildHull();
  reflectJets(hullGeo, BOOSTERS, 'boost');
  reflectJets(hullGeo, THRUSTERS, 'hop');
  const lampsGeo = buildLamps();
  const hull = mesh(hullGeo, paint, true);
  hull.name = 'rover-hull';
  const lamps = mesh(lampsGeo, lamp, false);
  lamps.name = 'rover-lamps';
  body.add(hull, lamps, mesh(buildTailLights(), tailLight, false), thrusterFlare.mesh, boostFlare.mesh);

  // Head.
  const head = new THREE.Group();
  head.position.set(MAST.x, MAST.top, MAST.z);
  const eyes = mesh(buildEyes(), lens, false);
  eyes.position.y = EYE.y;
  const headGeo = buildHead();
  const skull = mesh(headGeo, paint, true);
  skull.name = 'rover-head';
  skull.receiveShadow = false;
  head.add(skull, eyes);
  body.add(head);

  // Whip antenna: a chain of joints so it can bend.
  const antenna: THREE.Group[] = [];
  const whip = keep(buildWhip(false));
  const whipTip = keep(buildWhip(true));
  let parent: THREE.Object3D = body;
  for (let i = 0; i < ANTENNA_SEGMENTS; i++) {
    const joint = new THREE.Group();
    if (i === 0) joint.position.copy(ANTENNA_BASE);
    else joint.position.y = ANTENNA_SEGMENT_LENGTH;
    joint.add(new THREE.Mesh(i === ANTENNA_SEGMENTS - 1 ? whipTip : whip, lamp));
    parent.add(joint);
    antenna.push(joint);
    parent = joint;
  }

  // Running gear: four of everything, so four instanced meshes instead of sixteen draw calls.
  const instanced = (geometry: THREE.BufferGeometry, shadows: boolean): THREE.InstancedMesh => {
    const parts = new THREE.InstancedMesh(keep(geometry), paint, WHEELS.length);
    parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parts.castShadow = shadows;
    parts.receiveShadow = shadows;
    // Bounds would have to follow the suspension; the rover is on screen practically always.
    parts.frustumCulled = false;
    owned.push(parts);
    root.add(parts);
    return parts;
  };
  const wheelGeo = buildWheel();
  const wheels = instanced(wheelGeo, true);
  wheels.name = 'rover-wheels';
  let wheelKit: RoverSetup['wheels'] = 'classic';
  const carrierGeo = buildCarrier();
  const carriers = instanced(carrierGeo, false);
  const arms = instanced(buildArm(), false);
  const shockGeo = buildShock();
  const shocks = instanced(shockGeo, false);
  const pivots = WHEELS.map((def) => new THREE.Vector3(def.side * ARM_PIVOT.x, ARM_PIVOT.y, def.z));
  const mounts = WHEELS.map(
    (def) => new THREE.Vector3(def.side * (def.front ? SHOCK_MOUNT.front : SHOCK_MOUNT.rear), SHOCK_MOUNT.y, def.z),
  );

  function poseWheel(i: number, y: number, steer: number, spin: number): void {
    const def = WHEELS[i];
    // Left-hand parts are the right-hand ones turned half a turn about the vertical.
    const flip = def.side < 0 ? Math.PI : 0;

    // Rolling forward (-Z) turns the wheel backwards about +X.
    _quat.setFromEuler(_euler.set(-spin, steer, 0, 'YXZ'));
    wheels.setMatrixAt(i, _matrix.compose(_pos.set(def.x, y, def.z), _quat, UNIT));
    _quat.setFromEuler(_euler.set(0, steer + flip, 0, 'YXZ'));
    carriers.setMatrixAt(i, _matrix.compose(_pos, _quat, UNIT));

    // Wishbone from its hull pivot to the hub, stretched to reach.
    const pivot = pivots[i];
    const dy = y - ARM_HUB.drop - pivot.y;
    _quat.setFromEuler(_euler.set(0, flip, def.side * Math.atan2(dy, ARM_LENGTH), 'ZYX'));
    arms.setMatrixAt(i, _matrix.compose(pivot, _quat, _scale.set(Math.hypot(dy, ARM_LENGTH) / ARM_LENGTH, 1, 1)));

    // Shock from its tower down to a point most of the way out along the wishbone.
    const mount = mounts[i];
    _dir.set(pivot.x + def.side * ARM_LENGTH * 0.72, pivot.y + dy * 0.72, pivot.z).sub(mount);
    const length = _dir.length();
    _quat.setFromUnitVectors(DOWN, _dir.divideScalar(length));
    shocks.setMatrixAt(i, _matrix.compose(mount, _quat, _scale.set(1, length, 1)));
  }

  function commitWheels(): void {
    wheels.instanceMatrix.needsUpdate = true;
    carriers.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    shocks.instanceMatrix.needsUpdate = true;
  }

  for (let i = 0; i < WHEELS.length; i++) poseWheel(i, WHEEL_REST_Y, 0, 0);
  commitWheels();

  const outfit = fitOutfit({
    paint: [hullGeo, headGeo, wheelGeo, carrierGeo, shockGeo, lampsGeo, whip, whipTip],
    lamps: lampsGeo,
    tip: whipTip,
    tipJoint: antenna[ANTENNA_SEGMENTS - 1],
    segment: ANTENNA_SEGMENT_LENGTH,
    bar: { width: SOLAR.width, length: SOLAR.length, y: SOLAR.y, z: SOLAR.z, tilt: SOLAR.tilt },
    // The sill light's own place (buildLamps).
    strip: { x: 0.538, y: 0.085, z: 0.01, roll: 0.165 },
  });

  return {
    root,
    customise(setup) {
      if (wheelKit !== setup.wheels) {
        wheelKit = setup.wheels;
        fitWheels(wheelGeo, wheelKit);
      }
      // The paired nose lenses sit ahead of the grille. Leave the light bar, sills
      // and status LEDs to the outfit, even while its livery is changing.
      const position = lampsGeo.getAttribute('position');
      const lensColors = lampsGeo.getAttribute('color');
      _color.set(HEADLIGHTS[setup.headlights]).multiplyScalar(2.6);
      for (let i = 0; i < lensColors.count; i++) {
        if (position.getZ(i) < -1) lensColors.setXYZ(i, _color.r, _color.g, _color.b);
      }
      lensColors.needsUpdate = true;
      const exhaust = EXHAUST[setup.exhaust];
      boostFlare.setFuel(exhaust);
      thrusterFlare.setFuel(exhaust);
    },
    body,
    head,
    eyes,
    antenna,
    thrusterFlare,
    boostFlare,
    tailLight,
    outfit,
    thrusters: THRUSTERS,
    boosters: BOOSTERS,
    poseWheel,
    commitWheels,
    dispose() {
      root.removeFromParent();
      for (const resource of owned) resource.dispose();
    },
  };
}

/* --------------------------------------------------------------------------------- ghost */

/**
 * The whole rover at rest as one geometry (positions only): hull, deck gear, head and running
 * gear. Built once and shared by every ghost.
 */
export function buildGhostGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const append = (geometry: THREE.BufferGeometry, matrix: THREE.Matrix4 | null): void => {
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      _vert.fromBufferAttribute(position, i);
      if (matrix) _vert.applyMatrix4(matrix);
      positions.push(_vert.x, _vert.y, _vert.z);
    }
    geometry.dispose();
  };
  append(buildHull(), null);
  append(buildHead(), place(MAST.x, MAST.top, MAST.z));
  const wheel = buildWheel();
  const carrier = buildCarrier();
  for (const def of WHEELS) {
    append(wheel.clone(), place(def.x, WHEEL_REST_Y, def.z));
    append(carrier.clone(), place(def.x, WHEEL_REST_Y, def.z, 0, def.side < 0 ? Math.PI : 0, 0));
  }
  wheel.dispose();
  carrier.dispose();

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * The rover at rest as bare positions, three to a corner and three corners to a triangle, for a
 * check that asks whether a lens cuts it (core/camera/seat.ts, `debug.selfInView`): `body` in
 * the body's frame (hull, deck gear, lamps), `head` in the head's own (skull and eyes).
 * Allocates: never called in play.
 */
export function buildSelfPositions(): { body: Float32Array; head: Float32Array } {
  const body: number[] = [];
  const head: number[] = [];
  const append = (into: number[], geometry: THREE.BufferGeometry, lift: number): void => {
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) into.push(position.getX(i), position.getY(i) + lift, position.getZ(i));
    geometry.dispose();
  };
  append(body, buildHull(), 0);
  append(body, buildLamps(), 0);
  append(head, buildHead(), 0);
  // (The eyes' mesh hangs at eye height in the head: see `buildRoverRig`.)
  append(head, buildEyes(), EYE.y);
  return { body: Float32Array.from(body), head: Float32Array.from(head) };
}

const GHOST_VERTEX = /* glsl */ `
  varying vec3 vView;
  varying float vHeight;
  ${BEND_PARS}
  void main() {
    vHeight = position.y;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vView = mvPosition.xyz;
    // Drawn where the world it drives on is drawn (the bend); its facets are those of the ghost as it stands.
    gl_Position = projectionMatrix * zemanisterBent(mvPosition);
  }
`;

const GHOST_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uFade;
  varying vec3 vView;
  varying float vHeight;
  void main() {
    // Facets from the surface itself, brightest where they turn away from the eye: a hologram's rim.
    vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
    float rim = 1.0 - abs(dot(n, normalize(vView)));
    float lines = 0.86 + 0.14 * step(0.5, fract(vHeight * 14.0));
    gl_FragColor = vec4(uColor * (0.55 + 1.1 * rim * rim) * lines, (0.3 + 0.5 * rim) * uFade);
    #include <colorspace_fragment>
  }
`;

/**
 * A see-through copy of the rover for replays: `geometry` drawn twice, first into the depth
 * buffer alone so that only its nearest surfaces show, then tinted. No shadows, no physics.
 * `userData.dispose()` removes it and frees its materials (the geometry belongs to the caller).
 * `userData.fade` is `{ value }`, 0 … 1 and 1 at first: how much of it shows. `userData.tint(color)`
 * recolours it. A ghost wears no outfit.
 */
export function createGhost(geometry: THREE.BufferGeometry, color: string): THREE.Group {
  const fade = { value: 1 };
  const tint = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uFade: fade, zemanisterBend: BEND_UNIFORM },
    vertexShader: GHOST_VERTEX,
    fragmentShader: GHOST_FRAGMENT,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  // The same program as the tint, so both passes land on exactly the same depths. It is in the
  // see-through queue too: drawn with the solid world it would cut a hole in the sky behind it.
  // (Both are drawn in the picture, so both are bent, by the one array: a clone is handed a
  // typed array as it is. Neither is a shadow's depth material, which must not be: a ghost
  // casts no shadow.)
  const depth = tint.clone();
  depth.colorWrite = false;
  depth.depthWrite = true;

  const ghost = new THREE.Group();
  ghost.name = 'rover-ghost';
  const mask = new THREE.Mesh(geometry, depth);
  mask.renderOrder = 4;
  const shell = new THREE.Mesh(geometry, tint);
  shell.renderOrder = 5;
  ghost.add(mask, shell);
  ghost.userData.dispose = (): void => {
    ghost.removeFromParent();
    tint.dispose();
    depth.dispose();
  };
  // How much of it shows (0 … 1), and its colour, for whoever replays with it (core/ghosts.ts). Left alone, it looks as it always did.
  ghost.userData.fade = fade;
  ghost.userData.tint = (next: string): void => {
    (tint.uniforms.uColor.value as THREE.Color).set(next);
  };
  return ghost;
}
