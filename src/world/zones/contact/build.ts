/**
 * The comms array's hardware: consoles, signs, the mast, dish pedestals, relay hut, lamps,
 * entrance markers, cable runs and ground markings.
 *
 * Everything here is poured into three merged geometries (lit structures, lit ground markings,
 * self-lit lamps) plus two lists the animated parts are instanced from: the signal lights and
 * the dishes. Collision shapes are collected alongside, in the same coordinates. The still
 * parts of the kit props that stand in the array (the solar array, the plates of the beacon
 * pads) end up in the same three geometries: see `absorb`.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { PLINTH_HALF, STATION_BACK, type Layout, type Station } from './layout';
import { HALF_PI, Sculpt, Solids, TAU, fromFrame, hdr, type Frame, type V3 } from './sculpt';

const C = {
  hull: PALETTE.hull,
  shade: PALETTE.hullShade,
  trim: PALETTE.trim,
  trimLight: PALETTE.trimLight,
  foil: PALETTE.foil,
  orange: PALETTE.accent,
  teal: PALETTE.accent2,
  yellow: PALETTE.accent3,
  glass: PALETTE.glass,
} as const;

/* Self-lit colours. Teal needs more drive than orange to cross the bloom threshold. */
const LIT = {
  teal: hdr(C.teal, 1.7),
  orange: hdr(C.orange, 1.5),
  yellow: hdr(C.yellow, 1.9),
  glass: hdr(C.glass, 1.25),
} as const;

/** What a signal light is part of; decides how it behaves (see signal.ts). */
export const LIGHT = { dish: 0, trace: 1, rung: 2, ring: 3, strip: 4, bar: 5, beacon: 6 } as const;
export type LightKind = (typeof LIGHT)[keyof typeof LIGHT];

/** One box of the instanced signal-light mesh. */
export interface LightSpec {
  kind: LightKind;
  /** Station index (dish, trace, strip), ring index, bar index; -1 for a tracking dish. */
  owner: number;
  /** Trace: metres along the cable. Rung, ring, beacon: height above the mast's foot. */
  along: number;
  position: V3;
  rotationY: number;
  scale: V3;
}

/** A dish on its mount; the yoke and the head are instanced from these. */
export interface DishSpec {
  x: number;
  z: number;
  /** Height of the pitch axis. */
  pivot: number;
  /** Size relative to the 3.6 m dish the shared geometry is built at. */
  scale: number;
  /** Station it belongs to, or -1 for one of the big tracking dishes. */
  station: number;
}

/** A lantern as built, in the zone frame: where its light is, what it stands on and how high its cap is. */
export interface Lamp {
  x: number;
  y: number;
  z: number;
  /** Height of whatever it stands on (a joint post, the mast plinth), and of its cap. */
  foot: number;
  top: number;
}

/** A lantern in numbers: radius of the collider that stands for it, and the height of the little plinth that stays when it is knocked off. */
export const LANTERN = { radius: 0.12, plinth: 0.1, finial: 0.4 } as const;

export interface Build {
  structure: Sculpt;
  ground: Sculpt;
  glow: Sculpt;
  solids: Solids;
  lights: LightSpec[];
  dishes: DishSpec[];
  lamps: Lamp[];
  /** 0 low, 1 medium, 2 high: optional detail. */
  lod: 0 | 1 | 2;
}

export function createBuild(detail: number): Build {
  return {
    structure: new Sculpt(),
    ground: new Sculpt(),
    glow: new Sculpt(),
    solids: new Solids(),
    lights: [],
    dishes: [],
    lamps: [],
    lod: detail >= 0.9 ? 2 : detail >= 0.6 ? 1 : 0,
  };
}

/* ------------------------------------------------------- the kit's own parts */

const _into = new THREE.Matrix4();

/**
 * Whether a kit part can live in the merged meshes as it is: the kit's lit paint (the same
 * recipe as the array's own, `mat()` with per-vertex colour) or a plain lamp of one colour.
 * Anything with a texture, with transparency, with a decal offset or seen from both sides is
 * a draw call of its own for a reason, and stays one.
 */
function plain(material: THREE.Material | THREE.Material[]): material is THREE.MeshStandardMaterial | THREE.MeshBasicMaterial {
  if (Array.isArray(material) || material.transparent || material.polygonOffset || material.side !== THREE.FrontSide) return false;
  if (material instanceof THREE.MeshStandardMaterial) return material.vertexColors && !material.map;
  return material instanceof THREE.MeshBasicMaterial && !material.map && !material.vertexColors && !material.toneMapped;
}

/**
 * Pour the still parts of a kit prop into the array's own merged meshes and take them out of
 * the prop: a draw call less for each, and two less for a part that casts, which the shadow
 * pass draws again. Call it once the prop stands where it belongs (`PropSet.place`, `beacon`,
 * `beacons`) and before the three geometries are built. `toZone` turns world coordinates into
 * the zone frame.
 *
 * Every part goes where it is drawn as it was. A painted part that cast a shadow joins the
 * structures, which cast; one that did not (a pad's plate) joins the ground markings, which
 * do not; both receive, as before. A plain lamp joins the lamps with its material's colour
 * as its vertex colour, which is the same light. What the kit marks as live (`keepLive`: a
 * pad's ring and marker), what is hidden, its instanced batches and whatever `plain` turns
 * down (a pad's column and ripple) stay where they are, and so do the prop's colliders: only
 * meshes move.
 *
 * What does change: an absorbed part no longer leaves the picture by itself. Out of view or
 * far away it is drawn whenever the mesh it joined is, and those three always are (by
 * core/farcull.ts a pad's plate used to go at 120 m and the solar array at about 230 m on
 * the high tier. Reckoned, not driven).
 */
export function absorb(b: Build, prop: THREE.Object3D, toZone: THREE.Matrix4): void {
  prop.updateWorldMatrix(true, true);
  const taken: THREE.Mesh[] = [];
  const visit = (node: THREE.Object3D): void => {
    // Live, or hidden by whoever shows it again: it and everything under it is left alone.
    if (node.userData.live || !node.visible) return;
    if (node instanceof THREE.Mesh && !(node instanceof THREE.InstancedMesh) && plain(node.material)) taken.push(node);
    for (const child of node.children) visit(child);
  };
  visit(prop);
  for (const mesh of taken) {
    const material = mesh.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
    _into.multiplyMatrices(toZone, mesh.matrixWorld);
    if (material instanceof THREE.MeshStandardMaterial) (mesh.castShadow ? b.structure : b.ground).merge(mesh.geometry, null, _into);
    else b.glow.merge(mesh.geometry, material.color, _into);
    mesh.removeFromParent();
  }
}

/* ------------------------------------------------------------------ dishes */

/** The shared dish is built 3.6 m across; `scale` sizes each instance. */
const DISH_DIAMETER = 3.6;
/** Height of the pitch axis above the foot of the yoke, at scale 1. */
export const DISH_LIFT = 1.1;
const DISH_DEPTH = DISH_DIAMETER * 0.2;
const DISH_VERTEX = -0.18;
/** Where the feed sits on the dish axis (the dish opens towards -Z), at scale 1. */
export const DISH_FOCUS = DISH_VERTEX - (DISH_DIAMETER / 2) ** 2 / (4 * DISH_DEPTH);

export const STATION_DISH = { scale: 2.6 / DISH_DIAMETER, pivot: 5 } as const;
export const BIG_DISH = { scale: 5.6 / DISH_DIAMETER, pivot: 6.8 } as const;

/** The part that turns: a turntable and two arms carrying the pitch axis. Origin at its foot. */
export function buildDishYoke(): Sculpt {
  const s = new Sculpt();
  const half = 0.7;
  s.cyl(0.56, 0.56, 0.16, 8, C.trim, { p: [0, 0.08, 0] });
  s.box(half * 2 + 0.2, 0.22, 0.56, C.hull, { p: [0, 0.27, 0] });
  for (const side of [-1, 1]) {
    s.box(0.18, DISH_LIFT - 0.1, 0.46, C.hull, { p: [side * half, 0.38 + (DISH_LIFT - 0.1) / 2, 0] });
    s.cyl(0.14, 0.14, 0.1, 8, C.orange, { p: [side * (half + 0.13), DISH_LIFT, 0], r: [0, 0, HALF_PI] });
  }
  return s;
}

/** The part that tilts: bowl, rim, feed on three struts. Origin on the pitch axis, opening towards -Z. */
export function buildDishHead(lod: number): Sculpt {
  const s = new Sculpt();
  const R = DISH_DIAMETER / 2;
  const sides = lod === 2 ? 14 : lod === 1 ? 12 : 8;
  const rings = lod === 0 ? 3 : 5;
  const profile: [number, number][] = [];
  for (let i = 0; i <= rings; i++) {
    const r = Math.max(0.0005, (R * i) / rings);
    profile.push([r, DISH_DEPTH * (r / R) ** 2]);
  }
  s.lathe(profile, sides, C.hull, { p: [0, 0, DISH_VERTEX], r: [-HALF_PI, 0, 0] });
  s.lathe(profile, sides, C.shade, { p: [0, 0, DISH_VERTEX - 0.03], r: [-HALF_PI, 0, 0] }, true);
  s.torus(R, 0.065, 4, sides, C.orange, { p: [0, 0, DISH_VERTEX - DISH_DEPTH - 0.01] });
  s.box(1.18, 0.5, 0.46, C.shade, { p: [0, 0, 0.12] });
  s.box(0.6, 0.42, 0.34, C.trim, { p: [0, 0, 0.44] });
  s.cyl(0.2, 0.3, 0.3, 8, C.trim, { p: [0, 0, DISH_VERTEX + 0.06], r: [HALF_PI, 0, 0] });
  for (let i = 0; i < 3; i++) {
    const a = HALF_PI + (i * TAU) / 3;
    s.beam([Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9, DISH_VERTEX - DISH_DEPTH * 0.81], [0, 0, DISH_FOCUS], 0.06, 0.06, C.trimLight);
  }
  s.cyl(0.1, 0.17, 0.3, 6, C.orange, { p: [0, 0, DISH_FOCUS + 0.02], r: [HALF_PI, 0, 0] });
  return s;
}

function addDish(b: Build, x: number, z: number, size: { scale: number; pivot: number }, station: number): void {
  b.dishes.push({ x, z, pivot: size.pivot, scale: size.scale, station });
  // The feed lamp rides on the head; its place is set every frame.
  b.lights.push({ kind: LIGHT.dish, owner: station, along: 0, position: [x, size.pivot, z], rotationY: 0, scale: [0.22, 0.22, 0.22] });
  b.solids.ball(DISH_DIAMETER * 0.4 * size.scale, [x, size.pivot, z]);
}

/* ---------------------------------------------------------------- stations */

/** Height of the sign's lower edge: clear of the rover parked in front of it, seen from the chase camera. */
const SIGN_BASE = 1.55;
const CONSOLE_FRONT = -0.75;

/** Centre height of a station's screen. */
export function signCentre(layout: Layout): number {
  return SIGN_BASE + layout.signHeight / 2;
}

/** Distance of the screen surface in front of the sign plane. */
export const SCREEN_PROUD = 0.078;

export function buildStation(b: Build, layout: Layout, station: Station): void {
  const { structure: s, glow, solids } = b;
  const frame = station.frame;
  const W = layout.consoleWidth;
  const ws = layout.signWidth;
  const hs = layout.signHeight;
  const cy = signCentre(layout);

  s.at(frame);
  glow.at(frame);

  // Console: a desk with a sloping control surface.
  const slope = Math.atan2(0.32, 0.8);
  s.box(W, 0.18, 0.94, C.trim, { p: [0, 0.09, -0.36] });
  s.prism([[-CONSOLE_FRONT, 0.18], [-CONSOLE_FRONT, 0.8], [-0.05, 1.12], [-0.05, 0.18]], W - 0.08, C.hull, { r: [0, HALF_PI, 0] });
  s.box(W - 0.5, 0.05, 0.62, C.trim, { p: [0, 0.988, -0.361], r: [-slope, 0, 0] });
  s.box(W - 0.7, 0.26, 0.05, C.trim, { p: [0, 0.42, CONSOLE_FRONT - 0.01] });
  s.box(W - 0.06, 0.07, 0.05, C.orange, { p: [0, 0.22, CONSOLE_FRONT - 0.012] });
  /** A point on the control surface: `across` metres along it, `up` metres up the slope from its middle. */
  const onDesk = (across: number, up: number): V3 => [across, 0.96 + up * Math.sin(slope) + 0.058, -0.35 + up * Math.cos(slope) - 0.022];
  const keys = Math.max(3, Math.round((W - 1.3) / 0.44));
  const keyPitch = (W - 1.3) / keys;
  for (let i = 0; i < keys; i++) {
    glow.box(keyPitch * 0.62, 0.03, 0.13, LIT.teal, { p: onDesk(-(W - 1.3) / 2 + (i + 0.5) * keyPitch, -0.14), r: [-slope, 0, 0] });
  }
  s.box(W * 0.34, 0.03, 0.16, C.trimLight, { p: onDesk(-W * 0.2, 0.13), r: [-slope, 0, 0] });
  glow.box(0.16, 0.03, 0.16, LIT.orange, { p: onDesk(W * 0.5 - 0.62, 0.13), r: [-slope, 0, 0] });
  b.lights.push({ kind: LIGHT.strip, owner: station.index, along: 0, position: fromFrameY(frame, 0, 0.66, CONSOLE_FRONT - 0.02), rotationY: frame.heading, scale: [W - 1.1, 0.07, 0.05] });

  // Cabinet behind the sign, carrying the dish.
  const cabinetZ = 1;
  s.box(2.5, 0.18, 1.86, C.trim, { p: [0, 0.09, cabinetZ] });
  s.box(2.3, 1.1, 1.7, C.shade, { p: [0, 0.73, cabinetZ] });
  s.box(2.4, 0.08, 1.8, C.trim, { p: [0, 1.32, cabinetZ] });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) s.box(0.05, 0.1, 1, C.trim, { p: [side * 1.16, 0.62 + i * 0.2, cabinetZ] });
    glow.box(0.14, 0.14, 0.04, LIT.teal, { p: [side * 0.72, 0.98, STATION_BACK - 0.03] });
  }
  s.box(0.5, 0.34, 0.16, C.foil, { p: [0, 0.4, STATION_BACK - 0.02] });
  const yokeBase = STATION_DISH.pivot - DISH_LIFT * STATION_DISH.scale;
  const columnFoot = 1.36;
  s.cyl(0.42, 0.5, 0.16, 8, C.trim, { p: [0, columnFoot + 0.08, cabinetZ] });
  s.cyl(0.2, 0.3, yokeBase - columnFoot, 8, C.hull, { p: [0, (yokeBase + columnFoot) / 2, cabinetZ] });
  s.cyl(0.34, 0.34, 0.14, 8, C.orange, { p: [0, columnFoot + (yokeBase - columnFoot) * 0.42, cabinetZ] });

  // Sign: a framed screen on two posts.
  for (const side of [-1, 1]) {
    s.box(0.2, SIGN_BASE - 0.9, 0.2, C.trim, { p: [side * (ws / 2 - 0.4), (SIGN_BASE + 0.9) / 2, 0.06] });
    s.beam([side * (ws / 2 - 0.5), cy - 0.1, 0.2], [side * 0.9, 1.36, 1.35], 0.09, 0.09, C.trimLight);
  }
  s.box(ws + 0.36, hs + 0.36, 0.2, C.hull, { p: [0, cy, 0.06] });
  s.box(ws + 0.1, hs + 0.1, 0.04, C.trim, { p: [0, cy, -0.05] });
  s.box(ws * 0.92, hs * 0.84, 0.05, C.shade, { p: [0, cy, 0.18] });
  for (const dy of [-0.3, 0.3]) s.box(ws + 0.2, 0.12, 0.08, C.trim, { p: [0, cy + dy * hs, 0.2] });
  b.lights.push({ kind: LIGHT.strip, owner: station.index, along: 0, position: fromFrameY(frame, 0, cy + hs / 2 + 0.115, -0.06), rotationY: frame.heading, scale: [ws + 0.36, 0.08, 0.05] });

  s.pop();
  glow.pop();

  solids.box(W / 2, 0.56, 0.47, [0, 0.56, -0.36], frame);
  solids.box(1.25, 0.68, 0.93, [0, 0.68, cabinetZ], frame);
  solids.box((ws + 0.36) / 2, (hs + 0.36) / 2, 0.11, [0, cy, 0.06], frame);
  solids.cyl((yokeBase - columnFoot) / 2, 0.3, [0, (yokeBase + columnFoot) / 2, cabinetZ], frame);
  const [dx, dz] = fromFrame(frame, 0, cabinetZ);
  addDish(b, dx, dz, STATION_DISH, station.index);
}

function fromFrameY(frame: Frame, lx: number, y: number, lz: number): V3 {
  const [x, z] = fromFrame(frame, lx, lz);
  return [x, y, z];
}

/** Height of a joint post's cap. */
export const POST_TOP = 1.46;

/** The pilaster that closes the bank between two consoles, and caps its ends. */
export function buildPost(b: Build, layout: Layout, frame: Frame, bare: boolean): void {
  const { structure: s, glow, solids } = b;
  const w = layout.postWidth;
  s.at(frame);
  s.box(w + 0.06, 0.2, 1.3, C.trim, { p: [0, 0.1, -0.3] });
  s.box(w, 1.16, 1.14, C.hull, { p: [0, 0.78, -0.3] });
  s.box(w + 0.03, 0.18, 1.17, C.orange, { p: [0, 1.08, -0.3] });
  s.box(w + 0.05, 0.1, 1.2, C.trim, { p: [0, 1.41, -0.3] });
  s.box(w * 0.5, 0.5, 0.04, C.shade, { p: [0, 0.6, -0.88] });
  s.pop();
  // A marker light on top, unless a lamp stands there.
  if (!bare) {
    glow.at(frame);
    glow.box(Math.min(0.3, w - 0.12), 0.07, 0.3, LIT.teal, { p: [0, POST_TOP + 0.03, -0.3] });
    glow.pop();
  }
  solids.box(w / 2 + 0.03, POST_TOP / 2, 0.62, [0, POST_TOP / 2, -0.3], frame);
}

/* -------------------------------------------------------------------- mast */

export const MAST = {
  /** Height of the warning beacon. */
  height: 14.9,
  /**
   * Top of the plinth. Bumper height on purpose: a rover arriving down the aisle at speed stops
   * square against it, where a lower step would let it ride up and hang there nose in the air.
   */
  foot: 0.9,
  /** Where the lattice ends and the stalk begins. */
  top: 13.4,
  /** The three hoops that give the mast its outline, growing towards the top. */
  rings: [
    { y: 8.4, radius: 1.25 },
    { y: 10.5, radius: 1.95 },
    { y: 12.6, radius: 2.65 },
  ],
} as const;

const RING_SEGMENTS = 16;

/** Half the width of the lattice at height `y`. */
function mastHalf(y: number): number {
  return 0.95 + ((0.22 - 0.95) * (y - MAST.foot)) / (MAST.top - MAST.foot);
}

export function buildMast(b: Build, layout: Layout): void {
  const { structure: s, glow, solids, lights } = b;
  const { x, z } = layout.mast;
  s.push({ p: [x, 0, z] });
  glow.push({ p: [x, 0, z] });

  // Plinth, with the junction the cable lanes run into on its entrance side.
  const P = PLINTH_HALF;
  s.box(P * 2, MAST.foot, P * 2, C.trim, { p: [0, MAST.foot / 2, 0] });
  s.box(P * 2 - 0.5, 0.06, P * 2 - 0.5, C.shade, { p: [0, MAST.foot + 0.03, 0] });
  s.box(P * 2 - 0.3, 0.4, 0.22, C.hull, { p: [0, 0.28, P + 0.1] });
  s.box(P * 2 - 0.3, 0.08, 0.24, C.orange, { p: [0, 0.52, P + 0.1] });
  s.box(P * 2 + 0.04, 0.12, P * 2 + 0.04, C.orange, { p: [0, MAST.foot - 0.16, 0] });
  for (const side of [-1, 1]) {
    s.box(0.22, 0.34, 0.7, C.foil, { p: [side * (P + 0.1), 0.24, 0] });
    s.box(0.22, 0.34, 0.5, C.foil, { p: [side * (P + 0.1), 0.24, -1] });
    for (const end of [-1, 1]) s.box(0.5, 0.22, 0.5, C.hull, { p: [side * 0.95, MAST.foot + 0.11, end * 0.95] });
  }
  for (let i = -3; i <= 3; i++) glow.box(0.16, 0.1, 0.04, LIT.teal, { p: [i * 0.5, 0.27, P + 0.22] });

  // Lattice.
  const bays = 8;
  const bay = (MAST.top - MAST.foot) / bays;
  const corners: readonly (readonly [number, number])[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  for (let i = 0; i < bays; i++) {
    const ya = MAST.foot + i * bay;
    const yb = ya + bay;
    const wa = mastHalf(ya);
    const wb = mastHalf(yb);
    const tint = i % 2 === 0 ? C.hull : C.orange;
    for (let c = 0; c < 4; c++) {
      const [cx, cz] = corners[c];
      const [nx, nz] = corners[(c + 1) % 4];
      s.beam([cx * wa, ya, cz * wa], [cx * wb, yb, cz * wb], 0.11, 0.11, tint);
      s.beam([cx * wb, yb, cz * wb], [nx * wb, yb, nz * wb], 0.07, 0.07, C.trimLight);
      if (i % 2 === 0 || b.lod === 2) s.beam([cx * wa, ya, cz * wa], [nx * wb, yb, nz * wb], 0.055, 0.055, C.trimLight);
      if (i % 2 === 1 || b.lod === 2) s.beam([nx * wa, ya, nz * wa], [cx * wb, yb, cz * wb], 0.055, 0.055, C.trimLight);
    }
  }

  // Service platform with two drum antennas.
  const yp = MAST.foot + 3 * bay;
  const wp = mastHalf(yp);
  s.box(wp * 2 + 1, 0.09, wp * 2 + 1, C.trim, { p: [0, yp, 0] });
  for (const [cx, cz] of corners) s.box(0.06, 0.7, 0.06, C.trimLight, { p: [cx * (wp + 0.45), yp + 0.35, cz * (wp + 0.45)] });
  for (const side of [-1, 1]) {
    s.box(wp * 2 + 0.96, 0.06, 0.06, C.hull, { p: [0, yp + 0.7, side * (wp + 0.45)] });
    s.box(0.06, 0.06, wp * 2 + 0.96, C.hull, { p: [side * (wp + 0.45), yp + 0.7, 0] });
    s.cyl(0.46, 0.46, 0.22, 10, C.hull, { p: [side * (wp + 0.75), yp + 1.5, 0], r: [0, 0, HALF_PI] });
    s.cyl(0.33, 0.33, 0.06, 10, C.trim, { p: [side * (wp + 0.88), yp + 1.5, 0], r: [0, 0, HALF_PI] });
    s.box(0.5, 0.09, 0.09, C.trimLight, { p: [side * (wp + 0.4), yp + 1.5, 0] });
  }

  // Hoops: each hangs off the corners on four spokes and is drawn by the signal lights.
  MAST.rings.forEach((ring, j) => {
    const w = mastHalf(ring.y);
    const reach = ring.radius * Math.cos(Math.PI / RING_SEGMENTS);
    for (const [cx, cz] of corners) {
      const d = reach * Math.SQRT1_2;
      s.beam([cx * w, ring.y, cz * w], [cx * d, ring.y, cz * d], 0.07, 0.07, C.trimLight);
      s.beam([cx * mastHalf(ring.y - 0.9), ring.y - 0.9, cz * mastHalf(ring.y - 0.9)], [cx * d * 0.82, ring.y - 0.04, cz * d * 0.82], 0.05, 0.05, C.trimLight);
      s.box(0.26, 0.26, 0.26, C.hull, { p: [cx * d, ring.y, cz * d], r: [0, Math.PI / 4, 0] });
    }
    const length = 2 * ring.radius * Math.sin(Math.PI / RING_SEGMENTS) * 1.02;
    for (let k = 0; k < RING_SEGMENTS; k++) {
      const a = ((k + 0.5) / RING_SEGMENTS) * TAU;
      lights.push({
        kind: LIGHT.ring,
        owner: j,
        along: ring.y,
        position: [x + Math.cos(a) * reach, ring.y, z + Math.sin(a) * reach],
        rotationY: HALF_PI - a,
        scale: [length, 0.19, 0.19],
      });
    }
  });

  // Stalk, whips and the warning beacon.
  s.cyl(0.06, 0.1, 1.24, 6, C.trimLight, { p: [0, MAST.top + 0.6, 0] });
  s.cyl(0.16, 0.16, 0.12, 6, C.trim, { p: [0, MAST.height - 0.26, 0] });
  s.cyl(0.012, 0.025, 1.7, 4, C.trim, { p: [0.2, MAST.top + 0.8, 0.2] });
  s.cyl(0.012, 0.025, 1.2, 4, C.trim, { p: [-0.2, MAST.top + 0.55, -0.2] });
  lights.push({ kind: LIGHT.beacon, owner: 0, along: MAST.height, position: [x, MAST.height, z], rotationY: Math.PI / 4, scale: [0.36, 0.36, 0.36] });

  // The ladder of light: rungs up every face, lit in turn when a signal climbs the mast.
  const spacing = b.lod === 2 ? 0.42 : b.lod === 1 ? 0.56 : 0.78;
  const faces: readonly (readonly [number, number])[] = b.lod === 0 ? [[0, 1], [0, -1]] : [[0, 1], [0, -1], [1, 0], [-1, 0]];
  for (let y = MAST.foot + 0.7; y < MAST.top - 0.3; y += spacing) {
    const w = mastHalf(y);
    for (const [fx, fz] of faces) {
      lights.push({
        kind: LIGHT.rung,
        owner: 0,
        along: y,
        position: [x + fx * (w + 0.035), y, z + fz * (w + 0.035)],
        rotationY: fx === 0 ? 0 : HALF_PI,
        scale: [w * 1.44, 0.1, 0.05],
      });
    }
  }

  s.pop();
  glow.pop();

  // A lantern on every corner of the plinth lights the foot of the mast.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) buildLamp(b, x + sx * (P - 0.3), z + sz * (P - 0.3), MAST.foot, 3.4);

  const hull: number[] = [];
  for (const [y, w] of [[MAST.foot, 1.06], [MAST.top, 0.28]] as const) for (const [cx, cz] of corners) hull.push(x + cx * w, y, z + cz * w);
  solids.hull(hull);
  solids.box(P, MAST.foot / 2, P, [x, MAST.foot / 2, z]);
}

/* ------------------------------------------------------- the rest of the yard */

/** Pedestal of one of the big tracking dishes. */
export function buildBigDish(b: Build, x: number, z: number): void {
  const { structure: s, glow, solids } = b;
  const yokeBase = BIG_DISH.pivot - DISH_LIFT * BIG_DISH.scale;
  // The service side faces the middle of the yard.
  const side = x > 0 ? -1 : 1;
  s.push({ p: [x, 0, z] });
  s.cyl(1.5, 1.65, 0.4, 8, C.trim, { p: [0, 0.2, 0] });
  s.cyl(1.2, 1.2, 0.1, 8, C.shade, { p: [0, 0.45, 0] });
  s.cyl(0.42, 0.62, yokeBase - 0.4, 8, C.hull, { p: [0, 0.4 + (yokeBase - 0.4) / 2, 0] });
  s.cyl(0.66, 0.66, 0.22, 8, C.orange, { p: [0, 2.3, 0] });
  s.cyl(0.62, 0.5, 0.24, 8, C.trim, { p: [0, yokeBase - 0.12, 0] });
  s.box(0.8, 1.05, 0.9, C.shade, { p: [side * 1.02, 0.92, 0] });
  s.box(0.9, 0.08, 1, C.trim, { p: [side * 1.02, 1.48, 0] });
  // Ladder up the far side of the column.
  for (const rail of [-1, 1]) s.box(0.05, yokeBase - 0.9, 0.05, C.trimLight, { p: [-side * 0.66, 0.5 + (yokeBase - 0.9) / 2, rail * 0.2] });
  for (let y = 0.9; y < yokeBase - 0.5; y += 0.45) s.box(0.045, 0.045, 0.4, C.trimLight, { p: [-side * 0.66, y, 0] });
  s.pop();
  glow.push({ p: [x, 0, z] });
  for (const dz of [-0.2, 0.2]) glow.box(0.04, 0.14, 0.14, LIT.teal, { p: [side * 1.435, 1.1, dz] });
  glow.pop();

  solids.cyl(0.2, 1.65, [x, 0.2, z]);
  solids.cyl((yokeBase - 0.4) / 2, 0.62, [x, 0.4 + (yokeBase - 0.4) / 2, z]);
  solids.box(0.42, 0.55, 0.47, [x + side * 1.02, 0.95, z]);
  addDish(b, x, z, BIG_DISH, -1);
}

/** Relay hut: a small equipment shelter with a door, a lit window and a roof full of gear. */
export function buildHut(b: Build, frame: Frame): void {
  const { structure: s, glow, solids } = b;
  s.at(frame);
  glow.at(frame);
  const w = 3.5;
  const d = 2.7;
  const h = 2.1;
  s.box(w + 0.3, 0.25, d + 0.3, C.trim, { p: [0, 0.125, 0] });
  s.box(w, h, d, C.hull, { p: [0, 0.25 + h / 2, 0] });
  s.box(w + 0.04, 0.24, d + 0.04, C.orange, { p: [0, 0.25 + h - 0.3, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.box(0.18, h, 0.18, C.trim, { p: [sx * (w / 2 - 0.05), 0.25 + h / 2, sz * (d / 2 - 0.05)] });
  s.box(w + 0.2, 0.16, d + 0.2, C.trim, { p: [0, 0.33 + h, 0] });
  s.box(w - 0.6, 0.2, d - 0.6, C.shade, { p: [0, 0.51 + h, 0] });

  // Front: door, step, window.
  const front = -d / 2;
  s.box(1.2, 1.8, 0.1, C.trim, { p: [-0.75, 1.15, front - 0.02] });
  s.box(0.94, 1.56, 0.08, C.orange, { p: [-0.75, 1.09, front - 0.06] });
  s.box(0.07, 0.28, 0.06, C.trim, { p: [-0.44, 1.05, front - 0.12] });
  s.box(1.4, 0.12, 0.6, C.trim, { p: [-0.75, 0.06, front - 0.4] });
  glow.box(0.4, 0.3, 0.05, LIT.glass, { p: [-0.75, 1.56, front - 0.09] });
  glow.box(0.6, 0.07, 0.05, LIT.teal, { p: [-0.75, 2.12, front - 0.04] });
  s.box(1.24, 0.8, 0.08, C.trim, { p: [0.85, 1.5, front - 0.02] });
  glow.box(1.02, 0.58, 0.06, LIT.glass, { p: [0.85, 1.5, front - 0.05] });

  // Flank: louvres and a junction box. Back: a pipe run.
  for (let i = 0; i < 4; i++) s.box(0.06, 0.09, 1.4, C.trim, { p: [w / 2 + 0.02, 0.9 + i * 0.2, 0.2] });
  s.box(0.3, 0.6, 0.7, C.foil, { p: [-w / 2 - 0.14, 0.75, -0.5] });
  s.box(0.18, 0.18, d - 0.4, C.trimLight, { p: [-w / 2 - 0.1, 1.9, 0] });

  // Roof: a fixed dish, a vent and a whip.
  const roof = 0.61 + h;
  s.box(0.8, 0.3, 0.8, C.shade, { p: [0.9, roof + 0.15, 0.45] });
  s.box(0.9, 0.06, 0.9, C.trim, { p: [0.9, roof + 0.33, 0.45] });
  s.cyl(0.07, 0.09, 0.5, 6, C.trimLight, { p: [-0.8, roof + 0.25, 0.3] });
  const bowl: [number, number][] = [[0.0005, 0], [0.3, 0.05], [0.55, 0.2]];
  s.push({ p: [-0.8, roof + 0.55, 0.3], r: [-0.9, 0, 0] });
  s.lathe(bowl, 8, C.hull, undefined);
  s.lathe(bowl, 8, C.shade, { p: [0, 0.02, 0] }, true);
  s.cyl(0.03, 0.03, 0.36, 4, C.trimLight, { p: [0, 0.2, 0] });
  s.pop();
  s.cyl(0.012, 0.03, 1.6, 4, C.trim, { p: [1.3, roof + 0.8, -0.9] });
  glow.box(0.14, 0.1, 0.14, LIT.orange, { p: [-1.3, roof + 0.05, -0.9] });
  s.pop();
  glow.pop();
  solids.box(w / 2 + 0.1, (h + 0.6) / 2, d / 2 + 0.1, [0, (h + 0.6) / 2, 0], frame);
}

/**
 * A lantern in the kit's pattern, standing on something that is already solid (a joint post, a
 * corner of the mast plinth) rather than on a post of its own: the yard is busy enough without
 * more things to steer round. `foot` is the height it stands on, `top` the height of its cap.
 * It leaves no collision shape in `solids`: the zone makes one collider per lantern from
 * `b.lamps`, so that a rover that reaches one (off a hop, or by ramming what it stands on flat
 * out) can knock it off.
 */
export function buildLamp(b: Build, x: number, z: number, foot: number, top: number): void {
  const { structure: s, glow } = b;
  s.push({ p: [x, 0, z] });
  s.box(0.3, LANTERN.plinth, 0.3, C.hull, { p: [0, foot + LANTERN.plinth / 2, 0] });
  s.cyl(0.06, 0.085, top - foot - 0.5, 6, C.trimLight, { p: [0, foot + (top - foot - 0.5) / 2, 0] });
  s.cyl(0.105, 0.105, 0.14, 6, C.orange, { p: [0, foot + (top - foot) * 0.3, 0] });
  s.cyl(0.13, 0.09, 0.14, 8, C.trim, { p: [0, top - 0.43, 0] });
  s.cyl(0.14, 0.4, 0.17, 8, C.hull, { p: [0, top - 0.025, 0] });
  s.cyl(0.43, 0.43, 0.045, 8, C.trim, { p: [0, top - 0.115, 0] });
  s.cyl(0.015, 0.03, 0.32, 4, C.trim, { p: [0, top + 0.21, 0] });
  s.pop();
  glow.cyl(0.21, 0.16, 0.25, 8, LIT.yellow, { p: [x, top - 0.26, z] });
  b.lamps.push({ x, y: top - 0.26, z, foot, top });
}

export const NAME_SLAB = { width: 4, height: 1.7, depth: 0.5, faceWidth: 3.7, faceHeight: 1.34, centre: 1.15 } as const;

/** Entrance, left: the slab that carries the place name on both faces. */
export function buildNameSlab(b: Build, frame: Frame): void {
  const { structure: s, glow, solids } = b;
  const { width: w, height: h, depth: d } = NAME_SLAB;
  s.at(frame);
  glow.at(frame);
  s.box(w + 0.3, 0.3, d + 0.4, C.trim, { p: [0, 0.15, 0] });
  s.box(w, h, d, C.hull, { p: [0, NAME_SLAB.centre, 0] });
  s.box(w + 0.1, 0.1, d + 0.1, C.trim, { p: [0, 0.3 + h + 0.05, 0] });
  for (const face of [-1, 1]) {
    s.box(NAME_SLAB.faceWidth + 0.08, NAME_SLAB.faceHeight + 0.08, 0.04, C.trim, { p: [0, NAME_SLAB.centre, face * (d / 2 + 0.005)] });
    glow.box(w - 0.3, 0.07, 0.05, LIT.orange, { p: [0, 0.3 + h - 0.09, face * (d / 2 + 0.01)] });
  }
  s.cyl(0.05, 0.07, 0.5, 6, C.trimLight, { p: [w / 2 - 0.4, 0.3 + h + 0.35, 0] });
  glow.box(0.16, 0.16, 0.16, LIT.orange, { p: [w / 2 - 0.4, 0.3 + h + 0.66, 0], r: [0, Math.PI / 4, 0] });
  s.pop();
  glow.pop();
  solids.box(w / 2 + 0.15, (h + 0.4) / 2, d / 2 + 0.2, [0, (h + 0.4) / 2, 0], frame);
}

export const SIGNAL_BARS = 4;

/** Entrance, right: four rising bars, the universal sign for "you have signal". */
export function buildSignalBars(b: Build, frame: Frame): void {
  const { structure: s, solids, lights } = b;
  s.at(frame);
  s.box(4.5, 0.14, 1, C.trim, { p: [0, 0.07, 0] });
  for (let k = 0; k < SIGNAL_BARS; k++) {
    // Rising towards the visitor's right, which is -X of something that faces them.
    const x = 1.65 - k * 1.1;
    const h = 0.9 + k * 0.62;
    s.box(0.8, h, 0.6, C.hull, { p: [x, 0.14 + h / 2, 0] });
    s.box(0.86, 0.1, 0.66, C.trim, { p: [x, 0.14 + h + 0.05, 0] });
    s.box(0.84, 0.16, 0.64, C.trim, { p: [x, 0.22, 0] });
    // Each face is a column of light segments, like the level meter it is.
    const segments = Math.max(1, Math.round((h - 0.56) / 0.3));
    const pitch = (h - 0.56) / segments;
    for (const face of [-1, 1]) {
      s.box(0.62, h - 0.42, 0.04, C.trim, { p: [x, 0.14 + h / 2 + 0.06, face * 0.305] });
      const [lx, lz] = fromFrame(frame, x, face * 0.33);
      for (let i = 0; i < segments; i++) {
        lights.push({ kind: LIGHT.bar, owner: k, along: 0, position: [lx, 0.48 + (i + 0.5) * pitch, lz], rotationY: frame.heading, scale: [0.46, pitch * 0.6, 0.04] });
      }
    }
    solids.box(0.42, (h + 0.24) / 2, 0.33, [x, (h + 0.24) / 2, 0], frame);
  }
  s.pop();
}

/** Metres between the light studs on a station's cable. */
const STUD_PITCH = [2.1, 1.5, 1.2] as const;

function layCable(b: Build, path: readonly (readonly [number, number])[]): void {
  for (let i = 1; i < path.length; i++) b.ground.strip(path[i - 1][0], path[i - 1][1], path[i][0], path[i][1], 0.2, 0.06, C.trim);
  for (let i = 1; i < path.length - 1; i++) b.ground.box(0.34, 0.09, 0.34, C.orange, { p: [path[i][0], 0.045, path[i][1]], r: [0, Math.PI / 4, 0] });
}

/** Cable runs: the stations' (with light studs a signal travels along) and the quiet feeders. */
export function buildCables(b: Build, layout: Layout): void {
  const pitch = STUD_PITCH[b.lod];
  for (const station of layout.stations) {
    const path = station.cable;
    layCable(b, path);
    let walked = 0;
    let next = 0.9;
    for (let i = 1; i < path.length; i++) {
      const [x0, z0] = path[i - 1];
      const [x1, z1] = path[i];
      const length = Math.hypot(x1 - x0, z1 - z0);
      for (; next <= walked + length; next += pitch) {
        const t = (next - walked) / length;
        b.lights.push({
          kind: LIGHT.trace,
          owner: station.index,
          along: next,
          position: [x0 + (x1 - x0) * t, 0.07, z0 + (z1 - z0) * t],
          rotationY: Math.atan2(x1 - x0, z1 - z0),
          scale: [0.1, 0.04, 0.42],
        });
      }
      walked += length;
    }
  }
  for (const feeder of layout.feeders) layCable(b, feeder);
}

/** Painted and inlaid ground: parking bays, the entrance threshold and strips, the ring round the mast. */
export function buildGroundMarks(b: Build, layout: Layout): void {
  const { ground, glow } = b;

  // Bay dividers run from every joint post straight at the spawn point: they mark where to
  // pull up, and from the entrance they are the lines that lead the eye to each console.
  const reach = 3.4 + layout.padRadius + 0.5;
  for (const post of layout.posts) {
    ground.at(post);
    ground.box(0.12, 0.03, reach - 1.05, C.trim, { p: [0, 0.015, -(1.05 + reach) / 2] });
    ground.box(0.34, 0.04, 0.34, C.orange, { p: [0, 0.02, -reach], r: [0, Math.PI / 4, 0] });
    ground.pop();
  }

  // Entrance: a hazard threshold across the way in and a light strip down either side.
  const zIn = layout.spawnZ + 0.9;
  const zOut = layout.spawnZ - 5.6;
  const edge = 4.6;
  const tiles = 16;
  for (let i = 0; i < tiles; i++) {
    ground.box((edge * 2) / tiles, 0.03, 0.5, i % 2 === 0 ? C.orange : C.trim, { p: [-edge + ((i + 0.5) * edge * 2) / tiles, 0.015, zIn] });
  }
  for (const side of [-1, 1]) {
    ground.strip(side * edge, zIn - 0.4, side * edge, zOut, 0.24, 0.07, C.trim);
    ground.box(0.3, 0.09, 0.14, C.hull, { p: [side * edge, 0.045, zOut] });
    const run = zIn - 0.4 - zOut - 0.4;
    const dashes = 8;
    for (let i = 0; i < dashes; i++) {
      glow.box(0.11, 0.03, (run / dashes) * 0.62, LIT.teal, { p: [side * edge, 0.082, zOut + 0.2 + ((i + 0.5) * run) / dashes] });
    }
  }

  // Keep-clear ring round the mast.
  const dashes = 28;
  ground.push({ p: [layout.mast.x, 0, layout.mast.z] });
  for (let i = 0; i < dashes; i++) {
    const from = (i / dashes) * TAU;
    ground.sector(4.55, 4.85, from, from + (TAU / dashes) * 0.62, i % 2 === 0 ? C.orange : C.trim, 0.022, 2);
  }
  ground.pop();
}

/** How bright a pool is at (x, z): brightest under the nearest lamp that is lit, gone at the rim. */
function poolLevel(lamps: readonly Lamp[], radius: number, x: number, z: number, out?: readonly boolean[]): number {
  let nearest = Infinity;
  for (let i = 0; i < lamps.length; i++) {
    if (out?.[i]) continue;
    nearest = Math.min(nearest, Math.hypot(x - lamps[i].x, z - lamps[i].z));
  }
  return (1 - Math.min(1, nearest / radius)) ** 2;
}

/** Soft pools of lamplight on the ground, one additive mesh for all of them. */
export function buildPools(lamps: readonly Lamp[], radius: number): Sculpt {
  const s = new Sculpt();
  for (const lamp of lamps) {
    s.push({ p: [lamp.x, 0, lamp.z], s: [radius, 1, radius] });
    s.sector(0, 0.4, 0, TAU, C.yellow, 0.045, 16).sector(0.4, 1, 0, TAU, C.yellow, 0.045, 16);
    s.pop();
  }
  s.fade((x, _y, z) => poolLevel(lamps, radius, x, z));
  return s;
}

const _pool = new THREE.Color();

/**
 * Shade the built pools again for the lamps that are still lit (`out[i]` marks lamp `i` as
 * knocked off): the ground round a lamp that is out goes dark, except where a neighbour's
 * light reaches. Called when a lantern breaks or is put back, never per frame.
 */
export function shadePools(geometry: THREE.BufferGeometry, lamps: readonly Lamp[], radius: number, out: readonly boolean[]): void {
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color') as THREE.BufferAttribute;
  _pool.set(C.yellow);
  for (let i = 0; i < position.count; i++) {
    const level = poolLevel(lamps, radius, position.getX(i), position.getZ(i), out);
    color.setXYZ(i, _pool.r * level, _pool.g * level, _pool.b * level);
  }
  color.needsUpdate = true;
}
