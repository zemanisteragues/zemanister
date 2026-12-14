/**
 * What the dock is made of: the module that spins, and what stands still round it. dock.ts
 * says what happens here and plan.ts where everything is and how large; this file only builds.
 *
 * THE MODULE is one kinematic body and one drawn group that follows it (`buildModule`). The
 * body is turned about the vertical by whoever owns it, a step at a time; nothing else moves
 * it. Kit low-poly, and nobody's craft: a plate with a rim of studs, across it THE BAR with
 * a chevron at one end, a RAIL either side of the bar (the cradle a rover sinks into), and
 * under the plate a drum with two tanks on outriggers and a boom with a dish. Its colliders
 * are the plate, the drum, the two rails, the two tanks and the boom: what the picture shows
 * is what a hull meets, with all but no grip and a bounce.
 *
 *   the body    one painted mesh. The drum and what hangs off it are drawn tipped a few
 *               degrees, so that they wobble as the module turns (not with reduced motion:
 *               then they hang true); the collar, which a rover has to read, turns true.
 *   the lights  one self-lit mesh with a colour to every vertex: the bar and its chevron,
 *               which never change, and the caps along the rails' tops, which are repainted
 *               when the cradle has something to say (`lamp`): the world's accent while the
 *               rates are apart, warm white once they match, cool when all is lined up, and
 *               a flash of white for a failed touch.
 *   the studs   one instanced mesh, a colour each: the two at the bar's ends are lit, and
 *               THE PIP, three studs wide, is whichever lie under the rover's nose (`pip`).
 *
 * WHAT STANDS STILL (`buildSurround`) is one painted mesh, one mesh of light and two labels:
 * three buoys (a drum, a mast, a lamp and a streamer of light that points at the hole), the
 * hub the module turns on and the one stay that holds it to the station, THE STILL (a ring
 * of light at the collar's level, a curtain over it, and motes that hang in it where the
 * dust outside streams), the pad's mast, and a fingerpost. And THE LINE: a unit box of light
 * stretched, while a rover is reeled in, from the mast's top to the rover. The lamps are of
 * the mesh of light (additive, and bright enough to bloom), so that all the light here is
 * one draw call. The fingerpost is built here after the kit's own, pole and board in the
 * painted mesh, because the kit's is four draw calls and a shadow, and this place has ten to
 * spend on the lowest graphics: three for the module, four for what stands still, three for
 * the pad. The buoys, the hub, the stay, the mast and the fingerpost are solid.
 *
 * RULES IT KEEPS. Every program is one the kit has parked on this world (world/dress/
 * swatch.ts): the paint, self-lit with vertex colours, `glow` instanced with a colour each,
 * `holo` plain and with vertex colours, and text. Nothing casts a shadow; the painted meshes
 * receive. Nothing of the module stands above y = -0.5, so nothing of it leans (plan.ts).
 * Nothing here allocates once it is built. Each builder's `dispose` takes back all it made.
 *
 * No DEBUG of its own: `__zemanister.systems['blackhole:dock'].debug` counts what is drawn.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { GameContext } from '../../../../types';
import { glow, holo } from '../../../../world/materials';
import { KIT_COLORS as C, Sculpt, kitSeg, paintMaterial } from '../../../../world/props';
import { makeLabel } from '../../../../world/text';
import { ACCENT, COOL, LIGHT, STATION } from '../layout';
import { AXIS, BUOYS, HOLEWARD, MAST, MODULE, PAD, PLATE_Y, SIGN, STILL } from './plan';

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

/** What the caps along the rails say. */
export type Lamp = 'out' | 'matched' | 'go' | 'flash';
/** Their colours, bright enough to bloom. */
const LAMPS: Readonly<Record<Lamp, THREE.Color>> = {
  out: new THREE.Color(ACCENT).multiplyScalar(1.5),
  matched: new THREE.Color(LIGHT).multiplyScalar(1.7),
  go: new THREE.Color(COOL).multiplyScalar(1.9),
  flash: new THREE.Color('#ffffff').multiplyScalar(2.6),
};
/** The bar's own brightness, over its colour. */
const BAR_GAIN = 1.7;
/** The studs: round the rim, the two at the bar's ends, and the pip's middle and sides. */
const STUD = {
  rim: new THREE.Color(ACCENT).multiplyScalar(0.55),
  chevron: new THREE.Color(LIGHT).multiplyScalar(1.7),
  tail: new THREE.Color(LIGHT).multiplyScalar(0.9),
  pip: new THREE.Color(COOL).multiplyScalar(2.3),
  beside: new THREE.Color(COOL).multiplyScalar(1.1),
} as const;

export interface DockModule {
  /** The drawn group: where the body is, every frame. */
  readonly object: THREE.Group;
  /** Colliders on the body. */
  readonly colliders: number;
  /** Where the body is to be when the coming step is over: `angle` radians about the vertical (the bar then points along that heading). */
  turnTo(angle: number): void;
  /** There at once, at rest, and drawn there: for a moment at which the view is cut anyway. */
  setAngle(angle: number): void;
  /** What the rails' caps say. Repaints only when that changes. */
  lamp(state: Lamp): void;
  /** The stud under the rover's nose, 0 … `MODULE.studs - 1` from the chevron round to the left; -1: no pip. Repaints only when it changes. */
  pip(index: number): void;
  dispose(): void;
}

export function buildModule(ctx: GameContext, still: boolean): DockModule {
  const M = MODULE;
  /** The drum's top, where the tipped part hangs from: under the plate and its neck. */
  const hang = -(M.thick + M.neck);
  const group = new THREE.Group();
  group.name = 'dock-module';
  group.position.set(AXIS.x, PLATE_Y, AXIS.z);

  /* ---------------------------------------------------------------- body */
  const sides = kitSeg(28, 14);
  const round = kitSeg(18, 10);
  const s = new Sculpt();
  // The collar: the plate, a pale band round its edge, a dark inlay with one fine ring.
  s.cyl(M.plate, M.plate, M.thick, sides, C.trim, { p: [0, -M.thick / 2, 0] });
  s.cyl(M.plate + 0.03, M.plate + 0.03, 0.12, sides, C.hull, { p: [0, -0.09, 0] }, true);
  s.sector(0, M.rim - 0.3, 0, TAU, '#1c1830', 0.006);
  s.sector(M.rim - 0.3, M.rim - 0.24, 0, TAU, C.trimLight, 0.006);
  // The rails, each with a cheek of the world's colour at either end. (The lit caps on top are the lights'.)
  const wall = M.rail.height - M.rail.cap;
  for (const side of [-1, 1]) {
    const x = side * (M.rail.inner + M.rail.width / 2);
    s.box(M.rail.width, wall, M.rail.length, C.hull, { p: [x, wall / 2, 0] });
    for (const end of [-1, 1]) s.box(M.rail.width + 0.04, wall - 0.12, 0.18, ACCENT, { p: [x, (wall - 0.12) / 2, end * (M.rail.length / 2 - 0.09)] });
  }
  s.cyl(1.0, 1.0, M.neck, 12, C.trim, { p: [0, -M.thick - M.neck / 2, 0] });
  // Under it, tipped about the tanks' axis: the drum, the tanks on their outriggers, the boom and its dish.
  s.push({ p: [0, hang, 0], r: [still ? 0 : M.wobble, 0, 0] });
  s.cyl(M.drum.radius, M.drum.radius * 0.9, M.drum.depth, round, C.shade, { p: [0, -M.drum.depth / 2, 0] });
  s.cyl(M.drum.radius + 0.05, M.drum.radius + 0.05, 0.24, round, C.trim, { p: [0, -0.34, 0] }, true);
  s.cyl(M.drum.radius * 0.94 + 0.05, M.drum.radius * 0.93 + 0.05, 0.16, round, ACCENT, { p: [0, -M.drum.depth + 0.5, 0] }, true);
  for (const side of [-1, 1]) {
    s.beam([side * (M.drum.radius - 0.3), -M.tank.drop, 0], [side * (M.tank.at - M.tank.radius + 0.15), -M.tank.drop, 0], 0.22, 0.22, C.trimLight);
    s.ball(M.tank.radius, 8, 6, C.hull, { p: [side * M.tank.at, -M.tank.drop, 0] });
    s.cyl(M.tank.radius * 0.72, M.tank.radius * 0.72, 0.1, 8, ACCENT, { p: [side * M.tank.at, -M.tank.drop + M.tank.radius * 0.7, 0] }, true);
  }
  s.beam([0, -M.boom.drop, -(M.drum.radius - 0.3)], [0, -M.boom.drop, -(M.boom.reach - 0.2)], 0.18, 0.18, C.trimLight);
  s.cyl(M.boom.half, 0.1, 0.18, 10, C.hull, { p: [0, -M.boom.drop, -(M.boom.reach - 0.11)], r: [-Math.PI / 2, 0, 0] });
  s.pop();
  const bodyGeometry = s.build();
  const body = new THREE.Mesh(bodyGeometry, paintMaterial());
  body.name = 'dock-module-body';
  body.receiveShadow = true;

  /* -------------------------------------------------------------- lights */
  // The bar, a little short of the rim at the chevron's end, and the chevron beyond it.
  const lit = new Sculpt();
  const head = -(M.rim - 0.9);
  lit.box(M.bar.width, 0.03, M.bar.length / 2 - head, LIGHT, { p: [0, 0.03, (M.bar.length / 2 + head) / 2] });
  lit.tri([-0.62, 0.045, head], [0.62, 0.045, head], [0, 0.045, head - 0.7], LIGHT);
  lit.fade(() => BAR_GAIN);
  const barGeometry = lit.build();
  const caps = new Sculpt();
  for (const side of [-1, 1]) caps.box(0.12, M.rail.cap, M.rail.length - 0.12, '#ffffff', { p: [side * (M.rail.inner + 0.06), M.rail.height - M.rail.cap / 2, 0] });
  const capGeometry = caps.build();
  /** The caps come after the bar: their vertices are the ones `lamp` repaints. */
  const capFrom = barGeometry.getAttribute('position').count;
  const capTo = capFrom + capGeometry.getAttribute('position').count;
  const lightGeometry = new Sculpt().merge(barGeometry).merge(capGeometry).build();
  barGeometry.dispose();
  capGeometry.dispose();
  const lightColors = lightGeometry.getAttribute('color') as THREE.BufferAttribute;
  // Self-lit with a colour to every vertex: the program the kit parks as its `batch`.
  const lightMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const lights = new THREE.Mesh(lightGeometry, lightMaterial);
  lights.name = 'dock-module-lights';

  let lamped: Lamp | null = null;
  const lamp = (state: Lamp): void => {
    if (state === lamped) return;
    lamped = state;
    const color = LAMPS[state];
    for (let i = capFrom; i < capTo; i++) lightColors.setXYZ(i, color.r, color.g, color.b);
    lightColors.needsUpdate = true;
  };
  lamp('out');

  /* --------------------------------------------------------------- studs */
  const studGeometry = new THREE.BoxGeometry(0.2, 0.07, 0.12);
  const studs = new THREE.InstancedMesh(studGeometry, glow('#ffffff', 1), M.studs);
  studs.name = 'dock-module-studs';
  /** A stud's colour when the pip is not on it. */
  const plain = (index: number): THREE.Color => (index === 0 ? STUD.chevron : index === M.studs / 2 ? STUD.tail : STUD.rim);
  {
    const matrix = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const turned = new THREE.Quaternion();
    const size = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < M.studs; i++) {
      // Stud i lies along the heading i / studs of a turn in the module's own frame: 0 at the chevron.
      const a = (i / M.studs) * TAU;
      at.set(-Math.sin(a) * M.rim, 0.035, -Math.cos(a) * M.rim);
      studs.setMatrixAt(i, matrix.compose(at, turned.setFromAxisAngle(UP, a), size));
      studs.setColorAt(i, plain(i));
    }
    studs.instanceMatrix.needsUpdate = true;
    if (studs.instanceColor) studs.instanceColor.needsUpdate = true;
    studs.computeBoundingSphere();
  }
  let pipAt = -1;
  /** Paint the three studs round `index` as the pip (`on`) or as they are without it. */
  const paint = (index: number, on: boolean): void => {
    for (let d = -1; d <= 1; d++) {
      const i = (index + d + M.studs) % M.studs;
      studs.setColorAt(i, on ? (d === 0 ? STUD.pip : STUD.beside) : plain(i));
    }
  };
  const pip = (index: number): void => {
    if (index === pipAt) return;
    if (pipAt >= 0) paint(pipAt, false);
    pipAt = index;
    if (pipAt >= 0) paint(pipAt, true);
    if (studs.instanceColor) studs.instanceColor.needsUpdate = true;
  };

  group.add(body, lights, studs);
  ctx.scene.add(group);

  /* ------------------------------------------------------- in the physics */
  const { RigidBodyDesc, ColliderDesc, CoefficientCombineRule } = ctx.rapier;
  const world = ctx.physics.world;
  const rigid = world.createRigidBody(RigidBodyDesc.kinematicPositionBased().setTranslation(AXIS.x, PLATE_Y, AXIS.z));
  let colliders = 0;
  // The bounce is the module's whatever the hull's own is: the larger of the two counts.
  const solid = (desc: RAPIER.ColliderDesc): void => {
    world.createCollider(desc.setFriction(M.friction).setRestitution(M.restitution).setRestitutionCombineRule(CoefficientCombineRule.Max), rigid);
    colliders++;
  };
  solid(ColliderDesc.cylinder(M.thick / 2, M.plate).setTranslation(0, -M.thick / 2, 0));
  solid(ColliderDesc.cylinder(M.drum.depth / 2, M.drum.radius).setTranslation(0, hang - M.drum.depth / 2, 0));
  for (const side of [-1, 1]) {
    solid(ColliderDesc.cuboid(M.rail.width / 2, M.rail.height / 2, M.rail.length / 2).setTranslation(side * (M.rail.inner + M.rail.width / 2), M.rail.height / 2, 0));
    solid(ColliderDesc.ball(M.tank.radius).setTranslation(side * M.tank.at, hang - M.tank.drop, 0));
  }
  // The boom, from the drum's side to the dish, taller by what its end is drawn off true (the tip).
  const reach = (M.boom.reach - M.drum.radius) / 2;
  solid(ColliderDesc.cuboid(M.boom.half, M.boom.half + M.boom.pad, reach).setTranslation(0, hang - M.boom.drop, -(M.drum.radius + reach)));
  const handle = ctx.physics.track(rigid, group);

  const turn = new THREE.Quaternion();
  return {
    object: group,
    colliders,
    turnTo(angle) {
      rigid.setNextKinematicRotation(turn.setFromAxisAngle(UP, angle));
    },
    setAngle(angle) {
      turn.setFromAxisAngle(UP, angle);
      rigid.setRotation(turn, true);
      // (Or the coming step would turn it back towards where it was last told to be.)
      rigid.setNextKinematicRotation(turn);
      handle.snap();
    },
    lamp,
    pip,
    dispose() {
      ctx.physics.remove(handle);
      group.removeFromParent();
      bodyGeometry.dispose();
      lightGeometry.dispose();
      lightMaterial.dispose();
      studGeometry.dispose();
      studs.dispose();
    },
  };
}

export interface DockSurround {
  readonly object: THREE.Group;
  /** Static colliders it stands on. */
  readonly colliders: number;
  /** THE LINE: drawn from the mast's top to `to` (scene coordinates), or put away with null. */
  reel(to: Readonly<THREE.Vector3> | null): void;
  dispose(): void;
}

/** `title`: what the fingerpost's board says. `motes`: the Still has its motes (medium and high graphics). */
export function buildSurround(ctx: GameContext, opts: { title: string; motes: boolean }): DockSurround {
  const M = MODULE;
  const round = kitSeg(12, 8);
  // First, the one thing here that can be refused (a canvas for the fingerpost's words): nothing is solid yet if it is.
  const label = makeLabel(opts.title, { height: 0.36, weight: 700, fontSize: 72 });
  // Built round the axis at the deck's level: every number here is small, whatever the scene's are.
  const group = new THREE.Group();
  group.name = 'dock-surround';
  group.position.set(AXIS.x, 0, AXIS.z);
  const mast = { x: MAST.x - AXIS.x, z: MAST.z - AXIS.z };
  const sign = { x: SIGN.x - AXIS.x, z: SIGN.z - AXIS.z };

  const statics: RAPIER.Collider[] = [];
  const { ColliderDesc } = ctx.rapier;
  /** A static collider at a place of this group's own. */
  const solid = (desc: RAPIER.ColliderDesc, x: number, y: number, z: number, rotation?: THREE.Quaternion): void => {
    statics.push(ctx.physics.addStatic(desc, { position: { x: AXIS.x + x, y, z: AXIS.z + z }, rotation }));
  };

  const s = new Sculpt();

  /* --------------------------------------------------------------- buoys */
  const BUOY = { top: 0.25, mast: 3, lamp: 3.5 } as const;
  const buoys = BUOYS.bearings.map((bearing) => {
    const a = (bearing * Math.PI) / 180;
    return { x: Math.sin(a) * BUOYS.radius, z: -Math.cos(a) * BUOYS.radius };
  });
  for (const buoy of buoys) {
    s.push({ p: [buoy.x, 0, buoy.z] });
    s.cyl(0.55, 0.62, 0.9, round, C.hull, { p: [0, BUOY.top - 0.45, 0] });
    s.cyl(0.66, 0.66, 0.16, round, ACCENT, { p: [0, BUOY.top - 0.3, 0] }, true);
    s.cyl(0.3, 0.36, 0.08, 8, C.trim, { p: [0, BUOY.top + 0.04, 0] });
    s.cyl(0.045, 0.07, BUOY.mast, 6, C.trimLight, { p: [0, BUOY.top + BUOY.mast / 2, 0] });
    s.cyl(0.13, 0.09, 0.1, 6, C.trim, { p: [0, BUOY.lamp - 0.22, 0] });
    s.pop();
    solid(ColliderDesc.cylinder(0.45, 0.6), buoy.x, BUOY.top - 0.45, buoy.z);
    solid(ColliderDesc.cylinder(BUOY.mast / 2, 0.08), buoy.x, BUOY.top + BUOY.mast / 2, buoy.z);
  }

  /* -------------------------------------------------- the hub and its stay */
  // The hub stands a hand under the drum (which wobbles over it); the stay runs from its side
  // up to the underside of the station's deck, just inboard of the rim.
  const hubTop = PLATE_Y - (M.thick + M.neck + M.drum.depth) - 0.12;
  s.cyl(0.9, 1.05, 0.6, round, C.trim, { p: [0, hubTop - 0.3, 0] });
  s.cyl(1.09, 1.09, 0.12, round, ACCENT, { p: [0, hubTop - 0.36, 0] }, true);
  solid(ColliderDesc.cylinder(0.3, 1.0), 0, hubTop - 0.3, 0);
  {
    const out = Math.hypot(STATION.x - AXIS.x, STATION.z - AXIS.z);
    const ux = (STATION.x - AXIS.x) / out;
    const uz = (STATION.z - AXIS.z) / out;
    /** Metres from the axis at which the stay meets the deck: 0.8 m inside the rim. */
    const far = out - STATION.radius + 0.8;
    const foot = new THREE.Vector3(ux * 0.8, hubTop - 0.3, uz * 0.8);
    const head = new THREE.Vector3(ux * far, -0.75, uz * far);
    s.beam([foot.x, foot.y, foot.z], [head.x, head.y, head.z], 0.34, 0.26, C.trimLight);
    s.box(0.9, 0.15, 0.9, C.trim, { p: [head.x, -0.675, head.z] });
    // Its collider lies as the beam is drawn: its length along the beam, by the turn `Sculpt.beam` gives it.
    const run = new THREE.Vector3().subVectors(head, foot);
    const length = run.length();
    const lie = new THREE.Quaternion().setFromUnitVectors(UP, run.divideScalar(length));
    solid(ColliderDesc.cuboid(0.17, length / 2, 0.13), (foot.x + head.x) / 2, (foot.y + head.y) / 2, (foot.z + head.z) / 2, lie);
  }

  /* --------------------------------------------------------- the pad's mast */
  s.box(0.44, 0.2, 0.44, C.trim, { p: [mast.x, 0.13, mast.z] });
  s.box(0.28, 0.1, 0.28, C.hull, { p: [mast.x, 0.28, mast.z] });
  s.cyl(0.05, 0.07, MAST.top - 0.33, 6, C.trimLight, { p: [mast.x, 0.33 + (MAST.top - 0.33) / 2, mast.z] });
  // The drum the line is wound on, under the lamp.
  s.cyl(0.17, 0.17, 0.24, 8, ACCENT, { p: [mast.x, MAST.top - 0.3, mast.z], r: [Math.PI / 2, 0, 0] });
  solid(ColliderDesc.cylinder(MAST.top / 2 - 0.02, 0.1), mast.x, MAST.top / 2 + 0.02, mast.z);
  solid(ColliderDesc.cuboid(0.22, 0.1, 0.22), mast.x, 0.13, mast.z);

  /* ------------------------------------------------------------ fingerpost */
  // The kit's fingerpost with one board (world/props.ts `makeSignpost`), to its measure.
  const POST = 3.06;
  const pointing = Math.atan2(-(PAD.x - SIGN.x), -(PAD.z - SIGN.z)) + Math.PI / 2;
  s.box(0.5, 0.22, 0.5, C.trim, { p: [sign.x, 0.11, sign.z] });
  s.box(0.32, 0.1, 0.32, C.hull, { p: [sign.x, 0.27, sign.z] });
  s.cyl(0.07, 0.085, POST - 0.22, 6, C.trimLight, { p: [sign.x, 0.22 + (POST - 0.22) / 2, sign.z] });
  s.cyl(0.11, 0.11, 0.08, 6, C.orange, { p: [sign.x, POST + 0.04, sign.z] });
  s.cyl(0.002, 0.085, 0.16, 6, C.orange, { p: [sign.x, POST + 0.16, sign.z] });
  s.push({ p: [sign.x, POST - 0.5, sign.z], r: [0, pointing, 0] });
  s.prism([[-0.45, -0.33], [1.82, -0.33], [2.25, 0], [1.82, 0.33], [-0.45, 0.33]], 0.06, C.trim);
  s.prism([[-0.39, -0.27], [1.79, -0.27], [2.14, 0], [1.79, 0.27], [-0.39, 0.27]], 0.1, ACCENT);
  s.box(0.24, 0.5, 0.2, C.trim);
  s.pop();
  solid(ColliderDesc.cylinder(POST / 2, 0.1), sign.x, POST / 2, sign.z);
  solid(ColliderDesc.cuboid(0.25, 0.11, 0.25), sign.x, 0.11, sign.z);
  // Its words, on both faces of the board.
  const fit = Math.min(1, 1.56 / label.width);
  label.object.scale.setScalar(fit);
  label.object.position.set(0.95, 0, -0.056);
  const back = new THREE.Mesh(label.object.geometry, label.material);
  back.name = 'label';
  back.scale.setScalar(fit);
  back.position.set(0.95, 0, 0.056);
  back.rotation.y = Math.PI;
  const board = new THREE.Group();
  board.name = 'dock-sign';
  board.position.set(sign.x, POST - 0.5, sign.z);
  board.rotation.y = pointing;
  board.add(label.object, back);

  const fixedGeometry = s.build();
  const fixed = new THREE.Mesh(fixedGeometry, paintMaterial());
  fixed.name = 'dock-fixed';
  fixed.receiveShadow = true;

  /* ------------------------------------------------------------- the light */
  // The Still, round the axis with y = 0 at the collar's top: a wash that comes up to the ring,
  // the ring, and the curtain over it going out towards its top. One turned outline, so that
  // the ring and the curtain's foot are the same polygon.
  const R = STILL.radius;
  const stillSculpt = new Sculpt();
  stillSculpt.lathe([[R - 1.6, 0], [R - 0.16, 0], [R, 0], [R, STILL.curtain * 0.35], [R, STILL.curtain]], kitSeg(32, 16), COOL);
  stillSculpt.fade((x, y, z) => (y > STILL.curtain * 0.5 ? 0 : y > 0.01 ? 0.4 : Math.hypot(x, z) > R - 0.5 ? 1.5 : 0));
  if (opts.motes) {
    // The motes: where the dust outside streams in, in here it hangs. Spread by the golden angle.
    const motes = new Sculpt();
    for (let i = 0; i < STILL.motes; i++) {
      const out = (R - 0.7) * Math.sqrt((i + 0.5) / STILL.motes);
      const a = i * 2.39996;
      motes.add(new THREE.OctahedronGeometry(0.045), LIGHT, { p: [Math.cos(a) * out, 0.5 + 3.4 * ((i * 0.618034) % 1), Math.sin(a) * out] });
    }
    const moteGeometry = motes.fade(() => 1.3).build();
    stillSculpt.merge(moteGeometry);
    moteGeometry.dispose();
  }
  const stillGeometry = stillSculpt.build();
  // A lamp, and the streamer a buoy's lamp trails towards the hole (along +X here), going out along its length.
  const lampGeometry = new Sculpt().add(new THREE.OctahedronGeometry(0.2), COOL).fade(() => 4).build();
  const STREAMER = 2.8;
  const streamerGeometry = new Sculpt()
    .tri([0, 0.14, 0], [0, -0.14, 0], [STREAMER, 0, 0], COOL)
    .tri([0, 0, 0.14], [0, 0, -0.14], [STREAMER, 0, 0], COOL)
    .fade((x) => 1.5 * (1 - x / STREAMER))
    .build();
  const light = new Sculpt();
  const put = new THREE.Matrix4();
  light.merge(stillGeometry, put.makeTranslation(0, PLATE_Y, 0));
  const holeward = new THREE.Matrix4().makeRotationY(Math.atan2(-HOLEWARD.z, HOLEWARD.x));
  for (const buoy of buoys) {
    light.merge(lampGeometry, put.makeTranslation(buoy.x, BUOY.lamp, buoy.z));
    light.merge(streamerGeometry, put.makeTranslation(buoy.x, BUOY.lamp, buoy.z).multiply(holeward));
  }
  light.merge(lampGeometry, put.makeTranslation(mast.x, MAST.top, mast.z));
  stillGeometry.dispose();
  lampGeometry.dispose();
  streamerGeometry.dispose();
  const glowGeometry = light.build();
  // Additive, a colour to every vertex: the program of the kit's pools of light.
  const glowMaterial = holo('#ffffff', 0.5).clone();
  glowMaterial.vertexColors = true;
  const glowing = new THREE.Mesh(glowGeometry, glowMaterial);
  glowing.name = 'dock-light';

  /* -------------------------------------------------------------- the line */
  const lineGeometry = new THREE.BoxGeometry(1, 1, 1);
  const line = new THREE.Mesh(lineGeometry, holo(COOL, 0.7));
  line.name = 'dock-line';
  line.visible = false;
  // Stretched every frame it shows: not the far-cull's to judge.
  line.userData.selfCulled = true;
  const from = new THREE.Vector3(mast.x, MAST.top, mast.z);
  const along = new THREE.Vector3();

  group.add(fixed, glowing, board, line);
  ctx.scene.add(group);

  return {
    object: group,
    colliders: statics.length,
    reel(to) {
      if (to === null) {
        line.visible = false;
        return;
      }
      along.set(to.x - AXIS.x - from.x, to.y - from.y, to.z - AXIS.z - from.z);
      const length = along.length();
      if (length < 1e-3) {
        line.visible = false;
        return;
      }
      line.position.copy(from).addScaledVector(along, 0.5);
      line.quaternion.setFromUnitVectors(UP, along.divideScalar(length));
      line.scale.set(0.05, length, 0.05);
      line.visible = true;
    },
    dispose() {
      for (const collider of statics) ctx.physics.removeStatic(collider);
      statics.length = 0;
      group.removeFromParent();
      fixedGeometry.dispose();
      glowGeometry.dispose();
      glowMaterial.dispose();
      lineGeometry.dispose();
      label.dispose();
    },
  };
}
