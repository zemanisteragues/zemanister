/**
 * The camp of the Dune Sea: the gate, and behind it the apron with the drop-off plate, the
 * sample lab, the drill rig, the field log and the canister depot; then the street furniture.
 *
 * Solid and unbreakable: gate, lab, rig, board, depot, solar array. On the apron they stand
 * north and south of the lane and west of the plate, clear of every way home from the field.
 * Breakable (the kit's own, put back by the service at every start): the lamp posts, the
 * cones, the rail fence beside the gate, the flag and the windsock.
 */
import * as THREE from 'three';
import { CONFIG, PALETTE, WORLDS } from '../../../config';
import { glow, holo } from '../../materials';
import {
  Sculpt,
  asProp,
  breakable,
  headingTo,
  keepLive,
  makeBarrier,
  makeBillboard,
  makeCanister,
  makeCone,
  makeCrate,
  makeFlag,
  makeGateway,
  makeHabitat,
  makeLampPost,
  makeSolarArray,
  paintMaterial,
  painted,
  type ColliderSpec,
  type PropSet,
} from '../../props';
import { makeGroundText } from '../../text';
import type { GameContext } from '../../../types';
import type { CampBatch } from './batch';
import { makeLogBoard, type LogBoard } from './board';
import { CAMP, EAST, GATE, PLATE, ZONE } from './layout';

/** What the plate's lights say: nothing on, a run is out in the field, or the finish is open. */
export type PlateState = 'idle' | 'out' | 'open';

export interface Camp {
  readonly log: LogBoard;
  setPlate(state: PlateState): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

const TAU = Math.PI * 2;

/** Where the camp's pieces stand. */
const SPOT = {
  lab: { x: CAMP.x + 1, z: CAMP.z - 14.5 },
  rig: { x: CAMP.x + 9, z: CAMP.z - 19.2 },
  depot: { x: CAMP.x + 5.6, z: CAMP.z - 13 },
  board: { x: CAMP.x + 6, z: CAMP.z + 10 },
  solar: { x: CAMP.x - 11, z: CAMP.z + 10 },
  flag: { x: CAMP.x - 7.5, z: CAMP.z - 9.2 },
  windsock: { x: CAMP.x + 10.5, z: CAMP.z + 15.5 },
} as const;

/** The drill rig: a four-legged derrick, 9 m to the crown, with a core rack and a spoil heap. */
function sculptRig(s: Sculpt, lamp: (geometry: THREE.BufferGeometry, color: string, intensity: number, matrix?: THREE.Matrix4) => void, x: number, y: number, z: number, heading: number): void {
  const steel = PALETTE.trimLight;
  const top = 8.6;
  s.push({ p: [x, y, z], r: [0, heading, 0] });
  // Skids and the deck.
  for (const side of [-1, 1]) s.box(3.9, 0.26, 0.42, PALETTE.trim, { p: [0, 0.13, side * 1.5] });
  for (const side of [-1, 1]) s.box(0.3, 0.2, 3, PALETTE.trim, { p: [side * 1.5, 0.16, 0] });
  s.box(2.2, 0.1, 2.2, PALETTE.hullShade, { p: [0, 0.31, 0] });
  // Legs, lean to the crown.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.beam([sx * 1.5, 0.26, sz * 1.5], [sx * 0.42, top, sz * 0.42], 0.17, 0.17, steel);
  // Girts at three heights, and one cross brace on each face of the lowest bay.
  const half = (h: number): number => 1.5 - (1.08 * (h - 0.26)) / (top - 0.26);
  for (const h of [2.5, 4.7, 6.7]) {
    const r = half(h);
    for (const side of [-1, 1]) {
      s.box(2 * r, 0.11, 0.11, PALETTE.hull, { p: [0, h, side * r] });
      s.box(0.11, 0.11, 2 * r, PALETTE.hull, { p: [side * r, h, 0] });
    }
  }
  const low = half(0.5);
  const high = half(2.5);
  for (const side of [-1, 1]) {
    s.beam([-low, 0.5, side * low], [high, 2.5, side * high], 0.08, 0.08, PALETTE.accent);
    s.beam([side * low, 0.5, low], [side * high, 2.5, -high], 0.08, 0.08, PALETTE.accent);
  }
  // Crown, the hoist under it and the motor the string hangs from.
  s.box(1.3, 0.34, 1.3, PALETTE.hull, { p: [0, top + 0.17, 0] });
  s.box(1.5, 0.1, 1.5, PALETTE.trim, { p: [0, top + 0.39, 0] });
  s.cyl(0.03, 0.05, 1.5, 4, PALETTE.trim, { p: [0, top + 1.19, 0] });
  s.cyl(0.26, 0.26, 0.2, 8, PALETTE.trim, { p: [0, top - 0.3, 0], r: [Math.PI / 2, 0, 0] });
  s.box(0.05, 2.3, 0.05, PALETTE.trim, { p: [0.16, top - 1.5, 0] });
  s.box(0.05, 2.3, 0.05, PALETTE.trim, { p: [-0.16, top - 1.5, 0] });
  s.box(0.82, 0.74, 0.82, PALETTE.accent, { p: [0, top - 3.0, 0] });
  s.box(0.9, 0.1, 0.9, PALETTE.trim, { p: [0, top - 2.6, 0] });
  s.box(0.5, 0.3, 0.3, PALETTE.hull, { p: [0.55, top - 3.0, 0] });
  // Collar on the ground and the heap of spoil beside it.
  s.cyl(0.44, 0.52, 0.34, 8, PALETTE.trim, { p: [0, 0.5, 0] });
  s.cyl(0.2, 1.25, 0.55, 7, WORLDS.mars.ground.groundDark, { p: [2.9, 0.2, -1.2] });
  s.cyl(0.1, 0.8, 0.38, 6, WORLDS.mars.ground.ground, { p: [3.6, 0.14, -0.2] });
  // Core rack: a frame with drilled cores laid in it, rust and sand.
  s.push({ p: [-3.1, 0, 0.6], r: [0, 0.25, 0] });
  for (const side of [-1, 1]) {
    s.box(0.1, 1.1, 0.1, PALETTE.trim, { p: [side * 1.2, 0.55, -0.42] });
    s.box(0.1, 0.8, 0.1, PALETTE.trim, { p: [side * 1.2, 0.4, 0.42] });
    s.beam([side * 1.2, 1.05, -0.42], [side * 1.2, 0.75, 0.42], 0.08, 0.08, PALETTE.trim);
  }
  const cores = [WORLDS.mars.ground.rock, PALETTE.sand, WORLDS.mars.ground.groundDark, PALETTE.rust, WORLDS.mars.ground.groundLight];
  cores.forEach((tone, i) => {
    const t = (i + 0.5) / cores.length;
    s.cyl(0.085, 0.085, 2.3, 6, tone, { p: [0, 1.0 - 0.3 * t + 0.09, -0.36 + 0.72 * t], r: [0, 0, Math.PI / 2] });
  });
  s.pop();
  // Console with a lit screen, facing the lane.
  s.box(0.9, 1.05, 0.5, PALETTE.hull, { p: [-1.2, 0.52, 2.5] });
  s.box(0.96, 0.08, 0.56, PALETTE.trim, { p: [-1.2, 1.08, 2.5] });
  s.pop();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, heading);
  const place = (lx: number, ly: number, lz: number): THREE.Matrix4 => {
    const p = new THREE.Vector3(lx, ly, lz).applyQuaternion(q).add(new THREE.Vector3(x, y, z));
    return m.compose(p, q, new THREE.Vector3(1, 1, 1));
  };
  lamp(new THREE.BoxGeometry(0.6, 0.34, 0.03), PALETTE.accent2, 1.5, place(-1.2, 0.8, 2.765));
  lamp(new THREE.BoxGeometry(0.2, 0.2, 0.2), PALETTE.danger, 1.8, place(0, top + 2.0, 0));
}

/** The string the rig turns: a pipe with a few flights welded on, so that the turning shows. */
function drillString(): THREE.BufferGeometry {
  const s = new Sculpt();
  s.cyl(0.085, 0.085, 5, 6, PALETTE.hullShade, { p: [0, 2.9, 0] });
  for (let i = 0; i < 7; i++) {
    const a = i * 1.1;
    s.box(0.34, 0.05, 0.1, PALETTE.accent3, { p: [Math.cos(a) * 0.14, 0.9 + i * 0.6, Math.sin(a) * 0.14], r: [0, -a, 0.35] });
  }
  s.cyl(0.16, 0.12, 0.3, 6, PALETTE.trim, { p: [0, 5.3, 0] });
  return s.build();
}

/** A windsock on a pole: one mesh, turned as a whole about the pole. Its sock points along local +X. */
function windsock(): THREE.BufferGeometry {
  const s = new Sculpt();
  const H = 6.4;
  s.cyl(0.26, 0.3, 0.16, 8, PALETTE.trim, { p: [0, 0.08, 0] });
  s.cyl(0.05, 0.07, H, 6, PALETTE.hull, { p: [0, H / 2, 0] });
  s.cyl(0.09, 0.09, 0.1, 6, PALETTE.accent, { p: [0, 1.3, 0] });
  s.torus(0.38, 0.03, 4, 10, PALETTE.trim, { p: [0.12, H - 0.25, 0], r: [0, Math.PI / 2, 0] });
  // Five bands, each a little thinner and hanging a little lower than the last.
  let x = 0.14;
  let y = H - 0.25;
  for (let i = 0; i < 5; i++) {
    const droop = 0.1 + i * 0.09;
    const r0 = 0.36 - i * 0.05;
    const length = 0.56;
    const cx = x + (Math.cos(droop) * length) / 2;
    const cy = y - (Math.sin(droop) * length) / 2;
    s.cyl(r0 - 0.05, r0, length, 8, i % 2 === 0 ? PALETTE.accent : PALETTE.hull, { p: [cx, cy, 0], r: [0, 0, -Math.PI / 2 - droop] });
    x += Math.cos(droop) * length;
    y -= Math.sin(droop) * length;
  }
  return s.build();
}

export function buildCamp(ctx: GameContext, props: PropSet, batch: CampBatch): Camp {
  const color = ZONE.color;
  const detail = ctx.quality.settings.detail;
  const rich = detail >= 0.6;
  const still = ctx.reducedMotion;
  const groundY = ctx.terrain.heightAt(PLATE.x, PLATE.z);
  const owned: { dispose(): void }[] = [];
  const lamp = batch.lamp.bind(batch);

  /* ------------------------------------------------------------- the plate */

  const flat = batch.flat;
  flat.push({ p: [PLATE.x, groundY, PLATE.z] });
  flat.sector(0, PLATE.radius, 0, TAU, PALETTE.trim, 0.012);
  flat.sector(2.05, 2.25, 0, TAU, PALETTE.hull, 0.024);
  flat.sector(PLATE.radius - 0.62, PLATE.radius - 0.5, 0, TAU, PALETTE.hull, 0.024);
  // Hazard dashes round the rim.
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * TAU;
    flat.box(0.7, 0.012, 0.26, PALETTE.accent, { p: [Math.cos(a) * (PLATE.radius - 0.2), 0.022, Math.sin(a) * (PLATE.radius - 0.2)], r: [0, -a + Math.PI / 2, 0] });
  }
  flat.pop();

  // What changes with the run: the rim light and four arrows pointing in, and the column over the open finish.
  const lights = new Sculpt();
  lights.sector(PLATE.radius - 0.42, PLATE.radius - 0.3, 0, TAU, '#ffffff', 0.05);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * TAU) / 4;
    const point = (r: number, turn: number): [number, number, number] => [Math.sin(a + turn) * r, 0.04, Math.cos(a + turn) * r];
    lights.tri(point(2.45, 0), point(3.3, -0.2), point(3.3, 0.2), '#ffffff');
  }
  const lightGeometry = lights.build();
  const lightMaterial = glow(color, 1).clone();
  const lightMesh = keepLive(new THREE.Mesh(lightGeometry, lightMaterial));
  lightMesh.name = 'dune-plate-lights';
  lightMesh.position.set(PLATE.x, groundY, PLATE.z);
  props.group.add(lightMesh);

  const column = new Sculpt();
  const COLUMN = 15;
  column.cyl(PLATE.radius - 0.36, PLATE.radius - 0.36, COLUMN, rich ? 24 : 16, '#ffffff', { p: [0, COLUMN / 2 + 0.06, 0] }, true);
  column.fade((_x, h) => (1 - h / (COLUMN + 0.06)) ** 2);
  const columnGeometry = column.build();
  const columnMaterial = holo(color, 0.16).clone();
  columnMaterial.vertexColors = true;
  const columnMesh = keepLive(new THREE.Mesh(columnGeometry, columnMaterial));
  columnMesh.name = 'dune-plate-column';
  columnMesh.position.copy(lightMesh.position);
  columnMesh.visible = false;
  props.group.add(columnMesh);
  owned.push(lightGeometry, lightMaterial, columnGeometry, columnMaterial);

  const paint = makeGroundText(PALETTE.hull, { lift: 0.05, name: 'dune-plate-text' });
  // Each read by whoever drives over it: out through the gate, or home onto the plate.
  paint.add('START', { x: PLATE.x - 2.95, z: PLATE.z, heading: EAST, length: 0.62 });
  paint.add('DROP-OFF', { x: PLATE.x + 2.95, z: PLATE.z, heading: -EAST, length: 0.62 });
  const paintMesh = paint.build(props.group);
  if (paintMesh) paintMesh.position.y = groundY;

  /* -------------------------------------------------------- solid buildings */

  const gate = props.place(makeGateway({ label: ZONE.name, sublabel: ZONE.subtitle, color, span: GATE.span, height: GATE.height }), { x: GATE.x, z: GATE.z, heading: EAST });
  batch.take(gate);

  const lab = props.place(makeHabitat({ length: 6, radius: 1.8, windows: 2, color, label: 'SAMPLE LAB' }), {
    ...SPOT.lab,
    // Its door opens onto the apron.
    heading: headingTo(SPOT.lab.x, SPOT.lab.z, CAMP.x + 6, CAMP.z - 2),
  });
  batch.take(lab);

  // The rig is a landmark, and solid: one box round its legs.
  // It stands just off the level disc: set on the lowest of its four feet, so that none hangs in the air.
  const rigHeading = 0.2;
  let rigY = Infinity;
  for (const dx of [-1.9, 1.9]) for (const dz of [-1.7, 1.7]) rigY = Math.min(rigY, ctx.terrain.heightAt(SPOT.rig.x + dx, SPOT.rig.z + dz));
  rigY -= 0.03;
  sculptRig(batch.solid, lamp, SPOT.rig.x, rigY, SPOT.rig.z, rigHeading);
  const rigShapes: ColliderSpec[] = [
    { shape: 'box', half: [1.95, 1.6, 1.75], at: [0, 1.6, 0] },
    { shape: 'box', half: [1.35, 0.6, 0.55], at: [-3.1, 0.6, 0.6], rot: [0, 0.25, 0] },
    { shape: 'box', half: [0.5, 0.56, 0.3], at: [-1.2, 0.56, 2.5] },
  ];
  const stringGeometry = drillString();
  const string = keepLive(painted(stringGeometry));
  string.name = 'dune-drill';
  // Inside the derrick its shadow is lost among the legs': not worth a second draw.
  string.castShadow = false;
  owned.push(stringGeometry);
  const rig = asProp(new THREE.Group(), 'drill-rig', rigShapes);
  rig.add(string);
  props.place(rig, { ...SPOT.rig, heading: rigHeading, y: rigY - ctx.terrain.heightAt(SPOT.rig.x, SPOT.rig.z) });

  const log = makeLogBoard(color);
  const board = props.place(makeBillboard({ width: 5, height: 2.8125, clearance: 1.45, color, texture: log.texture }), {
    ...SPOT.board,
    // Turned to whoever drives in through the gate.
    heading: headingTo(SPOT.board.x, SPOT.board.z, GATE.x, GATE.z),
  });
  batch.take(board);

  batch.take(props.place(makeSolarArray({ panels: 2 }), { ...SPOT.solar, heading: (-CONFIG.sky.sunBearing * Math.PI) / 180 }));

  // The depot: crates, and canisters like the ones waiting out in the dunes.
  const depot = (prop: THREE.Object3D, dx: number, dz: number, heading = 0, y = 0): void => {
    batch.take(props.place(prop, { x: SPOT.depot.x + dx, z: SPOT.depot.z + dz, heading, y }));
  };
  depot(makeCrate({ size: 'large', tone: 'hull' }), 0, 0, 0.12);
  depot(makeCrate({ size: 'medium', tone: 'teal' }), 1.5, 0.2, -0.2);
  depot(makeCrate({ size: 'small', tone: 'orange' }), 0.1, 0.05, 0.5, 1.4);
  // Canisters stood in front of the crates, on the apron's side.
  const rows = rich ? 2 : 1;
  for (let i = 0; i < 3; i++) for (let j = 0; j < rows; j++) depot(makeCanister({ color }), -0.6 + i * 0.72, 1.35 + j * 0.72, i * 0.9 + j);
  depot(makeCanister({ color }), 1.45, 0.25, 0.4, 1);

  /* ------------------------------------------------------ street furniture */

  // Lamp posts at the gate and along the apron: one instanced row.
  const lamps = props.row(
    () => makeLampPost({ height: 4, color, pool: false, halo: false }),
    [
      { x: GATE.x - 2, z: GATE.z - 6.8 },
      { x: GATE.x - 2, z: GATE.z + 6.8 },
      { x: PLATE.x - 6.2, z: PLATE.z - 6.2 },
      // Past the east end of the field log: nothing stands between the gate and its screen.
      { x: SPOT.board.x + 3.4, z: SPOT.board.z - 2.6 },
    ],
  );

  // Cones at the corners of the plate and half way down the apron.
  const cones = [
    { x: PLATE.x - 3.6, z: PLATE.z - 4.5 },
    { x: PLATE.x - 3.6, z: PLATE.z + 4.5 },
    { x: PLATE.x + 3.6, z: PLATE.z - 4.5 },
    { x: PLATE.x + 3.6, z: PLATE.z + 4.5 },
    { x: GATE.x + 4, z: GATE.z - 6 },
    { x: GATE.x + 4, z: GATE.z + 6 },
  ];
  const pylons = props.row(() => makeCone({ color: PALETTE.accent }), cones);

  // A light fence carries the line of the gate north and south.
  const pylon = GATE.span / 2 + 1.5;
  const rails = [
    { x: GATE.x, z: GATE.z - pylon - 1.75, heading: Math.PI / 2 },
    { x: GATE.x, z: GATE.z + pylon + 1.75, heading: Math.PI / 2 },
    { x: GATE.x, z: GATE.z + pylon + 4.95, heading: Math.PI / 2 },
  ];
  const fence = props.row(() => makeBarrier({ style: 'rail', length: 3 }), rails);

  const flag = props.place(makeFlag({ height: 5, color, label: ctx.content.owner.initials }), { ...SPOT.flag, heading: 0 });
  // The staff throws a shadow, the cloth does not (one draw call less in the shadow pass).
  flag.object.traverse((node) => {
    if (node instanceof THREE.Mesh && node.material !== paintMaterial()) node.castShadow = false;
  });

  // The windsock swings about its pole; lying broken it keeps still.
  const sockGeometry = windsock();
  owned.push(sockGeometry);
  let sockDown = false;
  const sock = asProp(new THREE.Group(), 'windsock', [
    { shape: 'cylinder', halfHeight: 3.2, radius: 0.09, at: [0, 3.2, 0] },
    { shape: 'cylinder', halfHeight: 0.08, radius: 0.3, at: [0, 0.08, 0] },
  ]);
  sock.add(keepLive(painted(sockGeometry)));
  breakable(sock, {
    kind: 'post',
    mass: 11,
    radius: 0.3,
    height: 6.4,
    shapes: [
      { shape: 'box', half: [0.07, 3.2, 0.07], at: [0, 3.2, 0] },
      { shape: 'box', half: [1.3, 0.3, 0.3], at: [1.4, 5.7, 0] },
    ],
    onBreak: () => {
      sockDown = true;
    },
    onRestore: () => {
      sockDown = false;
    },
  });
  /** Downwind: the sock points east-south-east, out over the dunes. */
  const SOCK_HEADING = -0.35;
  props.place(sock, { ...SPOT.windsock, heading: SOCK_HEADING });

  // The low sun puts these five rows and posts in the shadow pass even at Touchdown
  // Base, behind the camera. On medium keep their shadows within half the chase shadow
  // span (55 m). The buildings still cast at all distances. Only switch at the boundary.
  const smallCasters: THREE.Object3D[] = [];
  for (const object of [lamps.object, pylons.object, fence.object, flag.object, sock]) {
    object.traverse((node) => {
      if (node.castShadow) smallCasters.push(node);
    });
  }
  let shadows = true;

  /* ------------------------------------------------------------------ state */

  const tint = new THREE.Color(color);
  const dim = new THREE.Color(PALETTE.trimLight);
  let plate: PlateState = 'idle';
  const setPlate = (state: PlateState): void => {
    plate = state;
    columnMesh.visible = state === 'open';
  };

  return {
    log,
    setPlate,
    update(_dt, elapsed) {
      const eye = ctx.camera.position;
      const range = shadows ? 55 : 50;
      const near = ctx.quality.settings.tier !== 'medium' || (eye.x - CAMP.x) ** 2 + (eye.z - CAMP.z) ** 2 <= range * range;
      if (near !== shadows) {
        shadows = near;
        for (let i = 0; i < smallCasters.length; i++) smallCasters[i].castShadow = near;
      }
      const beat = still ? 0.5 : 0.5 + 0.5 * Math.sin(elapsed * (plate === 'open' ? 6 : 2));
      if (plate === 'open') {
        lightMaterial.color.copy(tint).multiplyScalar(1.7 + 0.9 * beat);
        columnMaterial.opacity = 0.17 + 0.12 * beat;
      } else if (plate === 'out') {
        lightMaterial.color.copy(dim).multiplyScalar(0.7);
      } else {
        lightMaterial.color.copy(tint).multiplyScalar(1.05 + 0.3 * beat);
      }
      if (!still) {
        string.rotation.y = elapsed * 1.6;
        if (!sockDown) sock.rotation.y = SOCK_HEADING + 0.3 * Math.sin(elapsed * 0.43) + 0.08 * Math.sin(elapsed * 1.9);
      }
    },
    dispose() {
      paint.dispose();
      lightMesh.removeFromParent();
      columnMesh.removeFromParent();
      for (const item of owned) item.dispose();
      log.dispose();
    },
  };
}
