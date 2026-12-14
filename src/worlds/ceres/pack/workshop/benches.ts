/**
 * The workshop's furniture: eight workbenches, what stands on and behind them, the two lamp
 * posts of the gate and the breaker's switch box, sculpted into a handful of meshes.
 *
 * A BENCH is a trestle table 2.4 x 0.9 m and 0.9 m high. On it, as its visitor sees it from
 * the pad: a screen 1.6 x 0.9 m leant back to be read, to the left; a switch box to the right
 * (a base plate, two posts and a lever arm 0.9 m long with a ball grip, which swings 35 degrees
 * either side of upright: NORMAL leans to the visitor's left, THROWN to the right; upright
 * while its part is still being warmed); a lamp at the right corner; and in front of the
 * screen the bench's own thing: collider shapes in outline, a cube of thin bars, a half
 * globe, a prism, a table map of the stream's cells. Behind three of them stands something
 * taller: the easel of "one frame, in order", the backboard the meters' instruments are on,
 * and the plinth the seed dial's rock and plant grow onto.
 *
 * COST, as the project yard does it. Everything painted (tables, switch boxes, the easel, the
 * backboard, the plinth, the breaker's box, the two gate lamps' posts) is ONE mesh. The eight
 * moving parts (six levers, the dial's knob, the rebuild's plunger) are ONE instanced mesh of
 * one handle, scaled for the knob and the plunger. Every lamp and trim, the two gate lanterns
 * and the map's tiles are ONE self-lit mesh whose vertex colours are rewritten only on a
 * change. The screens are ONE mesh over ONE atlas. The gate lamps are the kit's own lamp post
 * merged in (as the dressing merges its own): no draw call of theirs, two colliders each;
 * they do not break.
 *
 * ITS OWN PAINT. The painted meshes do not draw with the kit's shared paint but with ONE
 * clone of it: same program key, so no program and no draw call. The kit's paint is one
 * material for every painted mesh of every world, the ship on the pad and the rover's
 * companion included: flagged for wireframe it takes all of them to lines, and the benches
 * must stay solid to be read. `adoptPaint` hands the clone to the furniture's kit props (the
 * pads' plates, the bodies of the two boards and of the mast), and `keptMaterials` is every
 * material the furniture draws with: what the wireframe never flags (wire.ts).
 *
 * Where each thing lies on and behind a bench (the constants below) is reckoned, not driven.
 *
 * RULES IT KEEPS. Programs the world has drawn before only (the kit's paint, plain and
 * instanced; the kit's batch program; the text material). Nothing is written to a buffer
 * while nothing changes. `dispose` gives back every geometry, material, texture and collider;
 * the kit's cached geometries (the lamp post's) are only read.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { LeverId } from '../../../../contract/workshop';
import type { CardData, GameContext } from '../../../../types';
import { KIT_COLORS as C, Sculpt, addStaticColliders, asProp, kitSeg, makeLampPost, paintMaterial, type ColliderSpec } from '../../../../world/props';
import { hdrGain } from '../../../../world/scatter/shared';
import { makeTextMaterial, makeTextPanelAtlas } from '../../../../world/text';
import { COPPER } from '../layout';
import type { Footprint } from '../ushers';
import { CELL_COLORS, type CellMap, type CellState } from './cells';
import { BENCH_ORDER, GATE, LEVER_ORDER, SWITCH, type BenchId } from './plan';

/** A bench's table, in its own space: the front is -Z (towards its pad), the visitor's left is +X. */
const TABLE = { width: 2.4, depth: 0.9, top: 0.9 } as const;
/** The screen: its size, its middle, and how far it leans back. */
export const SCREEN = { width: 1.6, height: 0.9, x: 0.4, y: 1.42, z: 0.22, tilt: 0.55 } as const;
/** The switch box: where it stands on the table, and the height of the lever's pivot. */
const BOX = { x: -0.8, z: -0.18, pivot: 1.14 } as const;
/** The bench's lamp: at the table's front corner to the visitor's right. */
const LAMP = { x: -1.125, z: -0.37 } as const;
/** The strip of table in front of the screen, where a bench's own thing stands: its middle. */
const STRIP = { x: 0.3, z: -0.26 } as const;
/** The easel's board behind the frame's bench: its middle and its size. Over the top of the bench's own screen. */
export const EASEL = { y: 2.55, z: 0.7, width: 1.9, height: 1.34 } as const;
/** The backboard behind the meters' bench (meter.ts lays its instruments on its face). */
const BACKBOARD = { y: 2.5, z: 0.62, width: 2.5, height: 1.05 } as const;
/** The plinth behind the seed dial's bench, and where on it the rock and the plant stand (across). A rock of 0.8 m reaches up to 1.2 m from its middle: clear of the bench's screen. */
const PLINTH = { z: 1.9, width: 3.6, depth: 1.7, height: 0.3, rock: -0.9, plant: 1 } as const;
/** The cells' table map: a board tilted towards the visitor (low enough to leave the screen behind it to be read), a tile for each cell, and the half-width of the rover's dot. */
const MAP = { tile: 0.06, pitch: 0.07, tilt: 0.45, lift: 0.012, dot: 0.014 } as const;
/** The knob and the plunger are the lever's handle, scaled: this wide and this tall. */
const STUB = { across: 2.4, up: 0.2 } as const;
/** Where the plunger stands on the cells' bench: at its left end, by the rebuild's pad. Its travel, metres. */
const PLUNGER = { x: 1, y: 0.97, z: -0.25, travel: 0.05 } as const;
/** What a dark lamp is painted, and how far above its plain colour a lit one is driven (HDR: it blooms). */
const LAMP_DARK = new THREE.Color('#1b2130');
const LAMP_LIT = new THREE.Color(COPPER).multiplyScalar(hdrGain(COPPER, 1.5));
/** The gate lanterns, lit as the dressing lights its own lamps. */
const LANTERN = new THREE.Color(COPPER).multiplyScalar(hdrGain(COPPER, 1.55));
const DOT = new THREE.Color('#ffffff').multiplyScalar(1.4);

const _matrix = new THREE.Matrix4();
const _local = new THREE.Matrix4();
const _at = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _size = new THREE.Vector3();
const _euler = new THREE.Euler();
const _color = new THREE.Color();
const _v = new THREE.Vector3();

/** Where something stands: scene coordinates, and the way its front faces (heading of types.ts). */
export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface FurniturePlan {
  benches: Readonly<Record<BenchId, Pose>>;
  /** The two lamp posts of the gate. */
  lamps: readonly Pose[];
  /** The breaker's switch box. */
  breaker: Pose;
  /** What each bench's screen prints (kicker, title and body). */
  cards: Readonly<Record<BenchId, CardData>>;
  /** Shed: the easel carries this card as a cell of the atlas, in place of a board of its own. */
  easel: CardData | null;
  /** Shed: the gate board is a frame of this mesh at `at` with this card as a cell of the atlas (`width` x `height` metres, its foot `clearance` over the ground). */
  gate: { at: Pose; card: CardData; width: number; height: number; clearance: number } | null;
  /** Tiles across the table map. */
  mapSide: number;
}

/** A lamp: one a bench, and the breaker's. */
export type LampId = BenchId | 'breaker';

export interface Benches extends CellMap {
  /** The workshop's own paint: a clone of the kit's. */
  readonly paint: THREE.MeshStandardMaterial;
  /** The workshop's self-lit material (the kit's batch program): the ribbons, the ruler and the instruments draw with it too. */
  readonly light: THREE.MeshBasicMaterial;
  readonly colliders: number;
  /** What stands on the ground, as the round footprints the Ushers walk round. */
  readonly footprints: readonly Footprint[];
  /** A bench's own space as a matrix. */
  frame(id: BenchId): THREE.Matrix4;
  /** The easel's board: where a board of its own goes (its middle, facing as the bench does). */
  readonly easel: THREE.Matrix4;
  /** Where the seed dial's rock and plant stand, on the plinth's top, and which way they face. */
  readonly rock: THREE.Vector3;
  readonly plant: THREE.Vector3;
  readonly specimenYaw: number;
  /** A lamp as lit as `level` says, 0 dark … 1 lit. */
  lamp(id: LampId, level: number): void;
  /** A lever where `swing` has it: -1 normal, 0 upright, 1 thrown. */
  lever(id: LeverId, swing: number): void;
  /** The dial's knob, turned by `turn` radians. */
  knob(turn: number): void;
  /** The rebuild's plunger, 0 up … 1 pressed. */
  plunger(press: number): void;
  /** Hand what was written since the last call to the GPU. */
  flush(): void;
  dispose(): void;
}

/** Hand the workshop's paint to every mesh under `root` that still carries the kit's shared one. Returns how many. */
export function adoptPaint(root: THREE.Object3D, paint: THREE.Material): number {
  const shared = paintMaterial();
  let handed = 0;
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh && mesh.material === shared) {
      mesh.material = paint;
      handed++;
    }
  });
  return handed;
}

/** Every material something under `root` draws with: what the wireframe must never flag. */
export function keptMaterials(root: THREE.Object3D): Set<THREE.Material> {
  const kept = new Set<THREE.Material>();
  root.traverse((node) => {
    const material = (node as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!material) return;
    if (Array.isArray(material)) for (const each of material) kept.add(each);
    else kept.add(material);
  });
  return kept;
}

/** What must always read 0: meshes under `root` still on the kit's shared paint, and materials there whose `wireframe` is true. */
export function solidCheck(root: THREE.Object3D): { sharedPaint: number; wired: number } {
  const shared = paintMaterial();
  let sharedPaint = 0;
  const wired = new Set<THREE.Material>();
  root.traverse((node) => {
    const material = (node as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!material) return;
    for (const each of Array.isArray(material) ? material : [material]) {
      if (each === shared) sharedPaint++;
      if ((each as THREE.MeshBasicMaterial).wireframe === true) wired.add(each);
    }
  });
  return { sharedPaint, wired: wired.size };
}

/* ---------------------------------------------------------------- sculpting */

/** Twelve thin bars round a box of half-edge `half`. */
function barBox(s: Sculpt, x: number, y: number, z: number, half: number, bar: number, color: string): void {
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      s.box(2 * half + bar, bar, bar, color, { p: [x, y + a * half, z + b * half] });
      s.box(bar, 2 * half + bar, bar, color, { p: [x + a * half, y, z + b * half] });
      s.box(bar, bar, 2 * half + bar, color, { p: [x + a * half, y + b * half, z] });
    }
  }
}

/** The table, its trestles, and the framed dark glass on its two struts. */
function sculptTable(s: Sculpt): void {
  s.box(TABLE.width, 0.08, TABLE.depth, C.hull, { p: [0, TABLE.top - 0.04, 0] });
  s.box(TABLE.width - 0.12, 0.05, TABLE.depth - 0.12, C.trim, { p: [0, TABLE.top - 0.105, 0] });
  for (const side of [-1, 1]) {
    const x = side * 0.95;
    s.beam([x, 0, -0.36], [x, TABLE.top - 0.1, -0.1], 0.07, 0.07, C.trim);
    s.beam([x, 0, 0.36], [x, TABLE.top - 0.1, 0.1], 0.07, 0.07, C.trim);
    s.box(0.06, 0.05, 0.56, C.trimLight, { p: [x, 0.3, 0] });
  }
  s.box(1.9, 0.05, 0.05, C.trimLight, { p: [0, 0.3, 0] });
  for (const side of [-1, 1]) s.box(0.08, 0.42, 0.08, C.trim, { p: [SCREEN.x + side * 0.6, TABLE.top + 0.2, SCREEN.z - 0.08] });
  s.push({ p: [SCREEN.x, SCREEN.y, SCREEN.z], r: [SCREEN.tilt, 0, 0] });
  s.box(SCREEN.width + 0.2, SCREEN.height + 0.2, 0.1, C.hull, { p: [0, 0, 0.03] });
  s.box(SCREEN.width + 0.06, SCREEN.height + 0.06, 0.03, C.trim, { p: [0, 0, -0.035] });
  s.pop();
  // The lamp's socket, at the corner to the visitor's right, clear of the switch box.
  s.cyl(0.07, 0.08, 0.04, kitSeg(10, 8), C.trim, { p: [LAMP.x, TABLE.top + 0.02, LAMP.z] });
}

/** The switch box: a base plate and the two posts the lever swings between. */
function sculptSwitch(s: Sculpt): void {
  s.box(0.5, 0.06, 0.34, C.trim, { p: [BOX.x, TABLE.top + 0.03, BOX.z] });
  for (const side of [-1, 1]) s.box(0.05, BOX.pivot - TABLE.top - 0.02, 0.05, C.trimLight, { p: [BOX.x, (BOX.pivot + TABLE.top + 0.04) / 2, BOX.z + side * 0.075] });
  s.box(0.05, 0.05, 0.24, C.trim, { p: [BOX.x, BOX.pivot, BOX.z] });
}

/** What stands on, and behind, each bench of its own. */
function sculptOwn(s: Sculpt, id: BenchId, mapSide: number): void {
  const top = TABLE.top;
  switch (id) {
    case 'shapes': {
      // A box, a ball and a wedge, in outline.
      barBox(s, STRIP.x + 0.42, top + 0.115, STRIP.z, 0.1, 0.014, C.trimLight);
      for (const r of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]] as const) s.torus(0.11, 0.008, 4, kitSeg(16, 8), C.trimLight, { p: [STRIP.x, top + 0.125, STRIP.z], r });
      const at = (x: number, y: number, z: number): [number, number, number] => [STRIP.x - 0.42 + x, top + 0.012 + y, STRIP.z + z];
      const low = [at(-0.1, 0, -0.09), at(-0.1, 0, 0.09), at(0.1, 0, -0.09), at(0.1, 0, 0.09)];
      const high = [at(0.1, 0.18, -0.09), at(0.1, 0.18, 0.09)];
      for (const [a, b] of [[low[0], low[1]], [low[2], low[3]], [low[0], low[2]], [low[1], low[3]], [high[0], high[1]], [low[2], high[0]], [low[3], high[1]], [low[0], high[0]], [low[1], high[1]]]) {
        s.beam(a, b, 0.014, 0.014, C.trimLight);
      }
      break;
    }
    case 'wire':
      // A cube of thin bars.
      barBox(s, STRIP.x, top + 0.16, STRIP.z, 0.14, 0.016, C.trimLight);
      break;
    case 'bend':
      // A half globe.
      s.cyl(0.21, 0.21, 0.02, kitSeg(14, 8), C.trim, { p: [STRIP.x, top + 0.01, STRIP.z] });
      s.ball(0.17, kitSeg(14, 8), 4, C.rock, { p: [STRIP.x, top + 0.02, STRIP.z] }, 0, Math.PI / 2);
      break;
    case 'post':
      // A prism, lying along the table.
      s.prism([[-0.11, 0], [0.11, 0], [0, 0.19]], 0.52, C.glass, { p: [STRIP.x, top, STRIP.z], r: [0, Math.PI / 2, 0] });
      break;
    case 'cells': {
      // The board of the table map, tilted towards the visitor; and the housing of the rebuild's plunger at the left end.
      const size = mapSide * MAP.pitch + 0.06;
      s.push({ p: [STRIP.x, top + 0.02 + (size / 2) * Math.sin(MAP.tilt), STRIP.z + 0.04], r: [-MAP.tilt, 0, 0] });
      s.box(size, 0.03, size, C.trim, { p: [0, -0.015, 0] });
      s.pop();
      s.box(size * 0.8, (size / 2) * Math.sin(MAP.tilt), 0.05, C.trimLight, { p: [STRIP.x, top + (size / 4) * Math.sin(MAP.tilt), STRIP.z + 0.1] });
      s.box(0.3, 0.07, 0.3, C.trim, { p: [PLUNGER.x, top + 0.035, PLUNGER.z] });
      break;
    }
    case 'seed':
      // The dial's plate on the table, and the plinth behind it.
      s.box(0.36, 0.05, 0.36, C.trim, { p: [BOX.x, top + 0.025, BOX.z] });
      s.box(PLINTH.width, PLINTH.height, PLINTH.depth, C.hull, { p: [0, PLINTH.height / 2, PLINTH.z] });
      s.box(PLINTH.width + 0.08, 0.06, PLINTH.depth + 0.08, C.trim, { p: [0, 0.03, PLINTH.z] });
      break;
    case 'frame': {
      // The easel: two legs, a strut behind, and the board's backing over the top of the screen.
      const foot = EASEL.y - EASEL.height / 2;
      for (const side of [-1, 1]) s.beam([side * 0.8, 0, EASEL.z + 0.22], [side * 0.62, EASEL.y + EASEL.height / 2, EASEL.z + 0.06], 0.08, 0.08, C.trim);
      s.beam([0, 0, EASEL.z + 0.95], [0, EASEL.y, EASEL.z + 0.08], 0.07, 0.07, C.trimLight);
      s.box(EASEL.width + 0.14, 0.06, 0.14, C.trim, { p: [0, foot - 0.03, EASEL.z - 0.02] });
      s.box(EASEL.width + 0.1, EASEL.height + 0.1, 0.05, C.hull, { p: [0, EASEL.y, EASEL.z + 0.025] });
      break;
    }
    case 'meter':
      // The backboard the instruments are on, on two posts.
      for (const side of [-1, 1]) s.box(0.09, BACKBOARD.y + BACKBOARD.height / 2, 0.09, C.trim, { p: [side * (BACKBOARD.width / 2 - 0.1), (BACKBOARD.y + BACKBOARD.height / 2) / 2, BACKBOARD.z + 0.07] });
      s.box(BACKBOARD.width, BACKBOARD.height, 0.05, C.trim, { p: [0, BACKBOARD.y, BACKBOARD.z] });
      s.box(BACKBOARD.width + 0.08, BACKBOARD.height + 0.08, 0.03, C.hull, { p: [0, BACKBOARD.y, BACKBOARD.z + 0.03] });
      break;
  }
}

/** What lights up on a bench: its lamp, a line round its screen, a line along the table's front. White: the colour is written per lamp. */
function sculptLamp(l: Sculpt): void {
  l.ball(0.06, kitSeg(10, 8), 4, '#ffffff', { p: [LAMP.x, TABLE.top + 0.04, LAMP.z] }, 0, Math.PI / 2);
  l.push({ p: [SCREEN.x, SCREEN.y, SCREEN.z], r: [SCREEN.tilt, 0, 0] });
  for (const edge of [-1, 1]) l.box(SCREEN.width + 0.14, 0.04, 0.03, '#ffffff', { p: [0, edge * (SCREEN.height / 2 + 0.07), -0.04] });
  for (const side of [-1, 1]) l.box(0.04, SCREEN.height + 0.18, 0.03, '#ffffff', { p: [side * (SCREEN.width / 2 + 0.07), 0, -0.04] });
  l.pop();
  l.box(1.9, 0.03, 0.03, '#ffffff', { p: [0, TABLE.top - 0.1, -TABLE.depth / 2 - 0.005] });
}

/** What stops the rover at a bench. */
function benchShapes(id: BenchId): ColliderSpec[] {
  const shapes: ColliderSpec[] = [
    { shape: 'box', half: [TABLE.width / 2, TABLE.top / 2, TABLE.depth / 2], at: [0, TABLE.top / 2, 0] },
    { shape: 'box', half: [SCREEN.width / 2 + 0.1, SCREEN.height / 2 + 0.1, 0.06], at: [SCREEN.x, SCREEN.y, SCREEN.z], rot: [SCREEN.tilt, 0, 0] },
  ];
  if (id === 'seed') shapes.push({ shape: 'box', half: [PLINTH.width / 2, PLINTH.height / 2, PLINTH.depth / 2], at: [0, PLINTH.height / 2, PLINTH.z] });
  if (id === 'frame') shapes.push({ shape: 'box', half: [EASEL.width / 2 + 0.05, (EASEL.y + EASEL.height / 2) / 2, 0.14], at: [0, (EASEL.y + EASEL.height / 2) / 2, EASEL.z + 0.1] });
  if (id === 'meter') shapes.push({ shape: 'box', half: [BACKBOARD.width / 2, (BACKBOARD.y + BACKBOARD.height / 2) / 2, 0.08], at: [0, (BACKBOARD.y + BACKBOARD.height / 2) / 2, BACKBOARD.z + 0.04] });
  return shapes;
}

/* ------------------------------------------------------------------ building */

/**
 * Build the furniture under `parent` (the furniture's prop group), in three slices: the
 * sculpt, the meshes, the screens' atlas. `breath` is the slice point between them (the
 * site's own). Nothing of it is in the scene before the last slice is done.
 */
export async function createBenches(ctx: GameContext, parent: THREE.Object3D, plan: FurniturePlan, breath: (label?: string) => Promise<void>): Promise<Benches> {
  const detail = ctx.quality.settings.detail;
  const solid = new Sculpt();
  const lights = new Sculpt();
  const colliders: RAPIER.Collider[] = [];
  const footprints: Footprint[] = [];
  const frames = {} as Record<BenchId, THREE.Matrix4>;
  /** Where each lamp's vertices lie in the self-lit mesh: the first, and how many. */
  const lampAt = {} as Record<LampId, { from: number; count: number }>;
  let lit = 0;

  /** Sculpt a piece of the self-lit mesh by itself, so that where it lies in the shared mesh is known. */
  const piece = (pose: Pose, sculpt: (l: Sculpt) => void): { from: number; count: number } => {
    const own = new Sculpt().push({ p: [pose.x, pose.y, pose.z], r: [0, pose.yaw, 0] });
    sculpt(own);
    const geometry = own.build();
    const count = geometry.getAttribute('position').count;
    lights.merge(geometry);
    geometry.dispose();
    const from = lit;
    lit += count;
    return { from, count };
  };
  const stand = (pose: Pose, kind: string, shapes: ColliderSpec[]): void => {
    const body = asProp(new THREE.Object3D(), kind, shapes);
    body.position.set(pose.x, pose.y, pose.z);
    body.rotation.y = pose.yaw;
    colliders.push(...addStaticColliders(ctx, body));
  };

  /* ---------------------------------------------------------- the benches */
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const face = new THREE.Matrix4();
  const normal = new THREE.Vector3();
  /** A screen: a quad a hair in front of its dark glass, the left edge of its card at +X (it is read from -Z). */
  const screen = (matrix: THREE.Matrix4, width: number, height: number, lift: number): void => {
    normal.set(0, 0, -1).transformDirection(matrix);
    for (const [cx, cy] of [[1, -1], [-1, -1], [-1, 1], [1, 1]] as const) {
      _v.set((cx * width) / 2, (cy * height) / 2, -lift).applyMatrix4(matrix);
      positions.push(_v.x, _v.y, _v.z);
      normals.push(normal.x, normal.y, normal.z);
    }
  };

  for (const id of BENCH_ORDER) {
    const pose = plan.benches[id];
    const frame = new THREE.Matrix4().makeRotationY(pose.yaw).setPosition(pose.x, pose.y, pose.z);
    frames[id] = frame;
    solid.push({ p: [pose.x, pose.y, pose.z], r: [0, pose.yaw, 0] });
    sculptTable(solid);
    if (LEVER_ORDER.includes(id as LeverId)) sculptSwitch(solid);
    sculptOwn(solid, id, plan.mapSide);
    solid.pop();
    lampAt[id] = piece(pose, sculptLamp);
    face.makeRotationX(SCREEN.tilt).setPosition(SCREEN.x, SCREEN.y, SCREEN.z).premultiply(frame);
    screen(face, SCREEN.width, SCREEN.height, 0.056);
    stand(pose, 'workshop-bench', benchShapes(id));
    footprints.push([pose.x, pose.z, 1.7]);
  }
  // Behind two of them the ground is taken too: the easel's strut and the plinth.
  const behind = (id: BenchId, back: number, radius: number): void => {
    _v.set(0, 0, back).applyMatrix4(frames[id]);
    footprints.push([_v.x, _v.z, radius]);
  };
  behind('frame', EASEL.z + 0.6, 1.3);
  behind('seed', PLINTH.z, 2.1);

  /* --------------------------------------- the breaker's box and the gate */
  const box = plan.breaker;
  solid.push({ p: [box.x, box.y, box.z], r: [0, box.yaw, 0] });
  solid.box(0.1, 1.05, 0.1, C.trim, { p: [0, 0.525, 0] });
  solid.box(0.44, 0.56, 0.2, C.hull, { p: [0, 1.3, 0] });
  solid.box(0.3, 0.36, 0.03, C.trim, { p: [0, 1.3, -0.11] });
  solid.box(0.06, 0.2, 0.06, C.orange, { p: [0, 1.3, -0.14] });
  solid.pop();
  lampAt.breaker = piece(box, (l) => l.ball(0.07, kitSeg(10, 8), 4, '#ffffff', { p: [0, 1.58, 0] }, 0, Math.PI / 2));
  stand(box, 'workshop-breaker', [{ shape: 'box', half: [0.22, 0.8, 0.12], at: [0, 0.8, 0] }]);
  footprints.push([box.x, box.z, 0.6]);

  // The gate's two lamps: the kit's own post, its two geometries merged in. They stand; they do not break.
  const template = makeLampPost({ height: GATE.lamps.height, pool: false, halo: false });
  const [postPart, lanternPart] = template.children as THREE.Mesh[];
  const lanternFrom = lit;
  for (const lamp of plan.lamps) {
    _matrix.makeRotationY(lamp.yaw).setPosition(lamp.x, lamp.y - 0.03, lamp.z);
    solid.merge(postPart.geometry, _matrix);
    lights.merge(lanternPart.geometry, _matrix);
    lit += lanternPart.geometry.getAttribute('position').count;
    stand(lamp, 'workshop-lamp', [
      { shape: 'cylinder', halfHeight: GATE.lamps.height / 2, radius: 0.12, at: [0, GATE.lamps.height / 2, 0] },
      { shape: 'box', half: [0.23, 0.12, 0.23], at: [0, 0.12, 0] },
    ]);
    footprints.push([lamp.x, lamp.z, 0.5]);
  }
  const lanternCount = lit - lanternFrom;

  // The gate board, where the kit's is shed: a frame of this mesh on two legs.
  const gate = plan.gate;
  if (gate) {
    const { at, width, height, clearance } = gate;
    const middle = clearance + height / 2;
    solid.push({ p: [at.x, at.y, at.z], r: [0, at.yaw, 0] });
    for (const side of [-1, 1]) solid.box(0.24, middle, 0.24, C.trim, { p: [side * width * 0.3, middle / 2, 0.2] });
    solid.box(width + 0.4, height + 0.4, 0.18, C.hull, { p: [0, middle, 0] });
    solid.box(width + 0.12, height + 0.12, 0.04, C.trim, { p: [0, middle, -0.1] });
    solid.pop();
    stand(at, 'workshop-gate-board', [{ shape: 'box', half: [width / 2 + 0.2, middle / 2 + height / 4 + 0.1, 0.14], at: [0, middle / 2 + height / 4 + 0.1, 0.05] }]);
    face.makeRotationY(at.yaw).setPosition(at.x, at.y, at.z);
    _local.makeTranslation(0, middle, 0);
    face.multiply(_local);
    screen(face, width, height, 0.125);
  }

  /* --------------------------------------------------------- the table map */
  const mapFrame = new THREE.Matrix4();
  {
    const size = plan.mapSide * MAP.pitch + 0.06;
    _local.makeRotationX(-MAP.tilt).setPosition(STRIP.x, TABLE.top + 0.02 + (size / 2) * Math.sin(MAP.tilt), STRIP.z + 0.04);
    mapFrame.multiplyMatrices(frames.cells, _local);
  }
  const half = (plan.mapSide * MAP.pitch) / 2;
  const tiles = new Sculpt();
  for (let iz = 0; iz < plan.mapSide; iz++) {
    for (let ix = 0; ix < plan.mapSide; ix++) {
      // As the land lies: the bench stands south of the yard's middle and its visitor looks
      // south, so east is to their left (+X on the board) and south at its far edge (+Z). A
      // bench moved to the north side must turn the board back.
      const x = -half + (ix + 0.5) * MAP.pitch;
      const z = -half + (iz + 0.5) * MAP.pitch;
      const t = MAP.tile / 2;
      tiles.quad([x - t, MAP.lift, z - t], [x - t, MAP.lift, z + t], [x + t, MAP.lift, z + t], [x + t, MAP.lift, z - t], '#ffffff');
    }
  }
  tiles.quad([0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], '#ffffff');
  const tileGeometry = tiles.build();
  const tileFrom = lit;
  lights.merge(tileGeometry, mapFrame);
  lit += tileGeometry.getAttribute('position').count;
  tileGeometry.dispose();
  const dotFrom = tileFrom + plan.mapSide * plan.mapSide * 4;

  /* ----------------------------------------------------------- the meshes */
  // The easel's board: a cell of the atlas where a board of its own is shed.
  const easel = new THREE.Matrix4().makeTranslation(0, EASEL.y, EASEL.z).premultiply(frames.frame);
  if (plan.easel) screen(easel, EASEL.width, EASEL.height, 0.012);
  await breath('ceres:workshop meshes');

  const paint = paintMaterial().clone();
  const solidGeometry = solid.build();
  const solidMesh = new THREE.Mesh(solidGeometry, paint);
  solidMesh.name = 'ceres-workshop-benches';
  solidMesh.castShadow = true;
  solidMesh.receiveShadow = true;

  const lightGeometry = lights.build();
  // The kit's batch program: self-lit, the colour in the vertices.
  const light = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const lightColors = lightGeometry.getAttribute('color') as THREE.BufferAttribute;
  const lightPositions = lightGeometry.getAttribute('position') as THREE.BufferAttribute;
  const lightMesh = new THREE.Mesh(lightGeometry, light);
  lightMesh.name = 'ceres-workshop-lights';
  for (let v = lanternFrom; v < lanternFrom + lanternCount; v++) lightColors.setXYZ(v, LANTERN.r, LANTERN.g, LANTERN.b);
  await breath('ceres:workshop screens');

  // One texture for every screen.
  const cellWidth = detail >= 0.9 ? 640 : detail >= 0.6 ? 512 : 400;
  const printed = (card: CardData): CardData => ({ kicker: card.kicker, title: card.title, body: card.body, tags: card.tags, accent: card.accent });
  const atlas = makeTextPanelAtlas(
    [
      ...BENCH_ORDER.map((id) => ({ card: printed(plan.cards[id]), aspect: SCREEN.width / SCREEN.height })),
      ...(gate ? [{ card: gate.card, aspect: gate.width / gate.height, width: Math.round(cellWidth * 1.5) }] : []),
      ...(plan.easel ? [{ card: plan.easel, aspect: EASEL.width / EASEL.height, width: Math.round(cellWidth * 1.4) }] : []),
    ],
    { cellWidth },
  );
  for (const cell of atlas.cells) uvs.push(cell.u0, cell.v0, cell.u1, cell.v0, cell.u1, cell.v1, cell.u0, cell.v1);
  const screens = positions.length / 12;
  const order: number[] = [];
  for (let i = 0; i < screens; i++) order.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  const faceGeometry = new THREE.BufferGeometry();
  faceGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  faceGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  faceGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  faceGeometry.setIndex(order);
  faceGeometry.computeBoundingSphere();
  const faceMaterial = makeTextMaterial(atlas.texture, { transparent: false, decal: true });
  const faces = new THREE.Mesh(faceGeometry, faceMaterial);
  faces.name = 'ceres-workshop-screens';

  // The moving parts: one handle (a rod with a ball grip and a pointer on it), eight times.
  const handle = new Sculpt();
  handle.cyl(0.028, 0.034, 0.86, 6, C.trimLight, { p: [0, 0.43, 0] });
  handle.ball(0.085, kitSeg(10, 8), 5, C.orange, { p: [0, SWITCH.arm, 0] });
  handle.box(0.03, 0.03, 0.1, C.hull, { p: [0, SWITCH.arm, -0.085] });
  const handleGeometry = handle.build();
  const parts = new THREE.InstancedMesh(handleGeometry, paint, LEVER_ORDER.length + 2);
  parts.name = 'ceres-workshop-levers';
  parts.castShadow = true;
  parts.receiveShadow = true;
  const KNOB = LEVER_ORDER.length;
  const PLUNGE = LEVER_ORDER.length + 1;

  let partsMoved = false;
  let colorsChanged = false;
  let positionsChanged = false;
  const lampLevel = new Map<LampId, number>();

  const place = (index: number, id: BenchId, x: number, y: number, z: number, rx: number, ry: number, rz: number, across: number, up: number): void => {
    _local.compose(_at.set(x, y, z), _turn.setFromEuler(_euler.set(rx, ry, rz)), _size.set(across, up, across));
    parts.setMatrixAt(index, _matrix.multiplyMatrices(frames[id], _local));
    partsMoved = true;
  };

  const benches: Benches = {
    paint,
    light,
    colliders: colliders.length,
    footprints,
    frame: (id) => frames[id],
    easel,
    rock: new THREE.Vector3(PLINTH.rock, PLINTH.height - 0.04, PLINTH.z).applyMatrix4(frames.seed),
    plant: new THREE.Vector3(PLINTH.plant, PLINTH.height, PLINTH.z).applyMatrix4(frames.seed),
    specimenYaw: plan.benches.seed.yaw,
    side: plan.mapSide,
    lamp(id, level) {
      const k = Math.min(1, Math.max(0, level));
      const before = lampLevel.get(id);
      if (before !== undefined && Math.abs(before - k) < 0.004) return;
      lampLevel.set(id, k);
      const at = lampAt[id];
      _color.copy(LAMP_DARK).lerp(LAMP_LIT, k * k * (3 - 2 * k));
      for (let v = at.from; v < at.from + at.count; v++) lightColors.setXYZ(v, _color.r, _color.g, _color.b);
      colorsChanged = true;
    },
    lever(id, swing) {
      place(LEVER_ORDER.indexOf(id), id, BOX.x, BOX.pivot, BOX.z, 0, 0, swing * SWITCH.swing, 1, 1);
    },
    knob(turn) {
      place(KNOB, 'seed', BOX.x, TABLE.top + 0.05, BOX.z, 0, turn, 0, STUB.across, STUB.up);
    },
    plunger(press) {
      place(PLUNGE, 'cells', PLUNGER.x, PLUNGER.y - PLUNGER.travel * Math.min(1, Math.max(0, press)), PLUNGER.z, 0, 0, 0, STUB.across, STUB.up);
    },
    tile(index, state: CellState) {
      const color = CELL_COLORS[state];
      for (let v = tileFrom + index * 4; v < tileFrom + index * 4 + 4; v++) lightColors.setXYZ(v, color.r, color.g, color.b);
      colorsChanged = true;
    },
    dot(east, south, on) {
      // East to the visitor's left, south away from them: as the tiles lie.
      const x = Math.min(1, Math.max(-1, east)) * half;
      const z = Math.min(1, Math.max(-1, south)) * half;
      const r = on ? MAP.dot : 0;
      const corners = [[-r, -r], [-r, r], [r, r], [r, -r]] as const;
      for (let k = 0; k < 4; k++) {
        _v.set(x + corners[k][0], MAP.lift * 2, z + corners[k][1]).applyMatrix4(mapFrame);
        lightPositions.setXYZ(dotFrom + k, _v.x, _v.y, _v.z);
        lightColors.setXYZ(dotFrom + k, DOT.r, DOT.g, DOT.b);
      }
      positionsChanged = true;
      colorsChanged = true;
    },
    flush() {
      if (partsMoved) parts.instanceMatrix.needsUpdate = true;
      if (colorsChanged) lightColors.needsUpdate = true;
      if (positionsChanged) lightPositions.needsUpdate = true;
      partsMoved = colorsChanged = positionsChanged = false;
    },
    dispose() {
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      for (const mesh of [solidMesh, lightMesh, faces, parts]) mesh.removeFromParent();
      parts.dispose();
      solidGeometry.dispose();
      lightGeometry.dispose();
      faceGeometry.dispose();
      handleGeometry.dispose();
      paint.dispose();
      light.dispose();
      faceMaterial.dispose();
      atlas.dispose();
    },
  };

  // Everything at rest: levers normal, lamps dark, the map dark and its dot away.
  for (const id of LEVER_ORDER) benches.lever(id, -1);
  benches.knob(0);
  benches.plunger(0);
  for (const id of BENCH_ORDER) benches.lamp(id, 0);
  benches.lamp('breaker', 0);
  for (let i = 0; i < plan.mapSide * plan.mapSide; i++) benches.tile(i, 0);
  benches.dot(0, 0, false);
  // Bounds are taken once, with the parts where they stand: a lever's swing stays inside them with a metre to spare.
  parts.instanceMatrix.needsUpdate = true;
  parts.computeBoundingSphere();
  if (parts.boundingSphere) parts.boundingSphere.radius += 1;
  benches.flush();
  parent.add(solidMesh, parts, lightMesh, faces);
  return benches;
}
