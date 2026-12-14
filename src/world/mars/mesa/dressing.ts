/**
 * Everything at High Table that is not the leap itself: the arch at the foot, the lights up
 * the ramp, the refill gate, the marks at the lip, the landing strip with its lines, numbers,
 * lamps and board, the marked way back round the mesa and the lookout on the top.
 *
 * What stands still is merged (one lit mesh, one mesh of ground paint, one of small lights);
 * the kit's lamps, cones and rails are instanced rows that still break one by one. Nothing here
 * can catch a rover on the runway: its edges are paint and studs a few centimetres high.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { PALETTE } from '../../../config';
import { glow, holo } from '../../materials';
import {
  StaticBatch,
  breakHandle,
  makeBarrier,
  makeBillboard,
  makeFlag,
  makeGateway,
  makeLampPost,
  makePylon,
  paintMaterial,
  painted,
  Sculpt,
  headingTo,
  type Placement,
  type PropSet,
} from '../../props';
import type { BreakableHandle, GameContext } from '../../../types';
import type { LeapBoard } from './board';
import { ARCH_Z, BOARD, FOOT_Z, GATE, HOP_FROM_Z, LIP_EAST, LIP_WEST, LIP_Z, LOOKOUT, ROAD_HALF, START, STRIP, TOP_Y, TRAP, WAY_BACK, X0, ZONE, stripZ, wayBack } from './layout';
import { Lights } from './lights';
import { makeGroundPaint, type GroundPaint } from './paint';

const HULL = PALETTE.hull;
const TRIM = PALETTE.trim;
const TRIM_LIGHT = PALETTE.trimLight;
/** Paint on the pale road and on the rust ground: off-white, so it never reads as a lamp. */
const LINE = '#d9d4e6';
const TEAL = PALETTE.accent2;
const SAND = PALETTE.sand;
/** Where the word LOOKOUT is painted: on the level top just past the ramp head. */
const LOOKOUT_TEXT_Z = -40.2;

export interface Dressing {
  readonly lights: Lights;
  /** Runway studs in pairs, from the foot to the lip. */
  readonly runway: readonly (readonly [number, number])[];
  readonly lip: readonly number[];
  readonly gate: readonly number[];
  /** Strip studs by the distance line they stand at. */
  readonly strip: readonly { distance: number; studs: readonly [number, number] }[];
  /** The light curtain of the refill gate; its opacity is the gate's glow. */
  readonly curtain: THREE.MeshBasicMaterial;
  /** The head of the lookout's scope: turn it about Y to aim it. */
  readonly scope: THREE.Object3D;
  /** Where the scope stands. */
  readonly scopeAt: { x: number; z: number };
  /** Every prop of ours that can be knocked over. */
  readonly breaks: readonly BreakableHandle[];
  dispose(): void;
}

export function buildDressing(ctx: GameContext, props: PropSet, board: LeapBoard): Dressing {
  const detail = ctx.quality.settings.detail;
  const rich = detail >= 0.6;
  const full = detail >= 0.9;
  const color = ZONE.color;
  const heightAt = (x: number, z: number): number => ctx.terrain.heightAt(x, z);
  /** Level ground to stand something on: no step or slope under its foot. */
  const level = (x: number, z: number, y: number, reach = 0.7): boolean => {
    for (const [dx, dz] of [[0, 0], [reach, 0], [-reach, 0], [0, reach], [0, -reach]] as const) {
      if (Math.abs(heightAt(x + dx, z + dz) - y) > 0.22) return false;
    }
    return true;
  };

  const batch = new StaticBatch(props.group, 'mesa-static');
  const colliders: RAPIER.Collider[] = [];
  const breaks: BreakableHandle[] = [];

  /* ------------------------------------------------------------ the kit */

  // The arch at the foot of the ramp carries the name of the place.
  batch.bake(props.place(makeGateway({ label: ZONE.name, sublabel: ZONE.subtitle, color, span: 11, height: 5.5 }), { x: X0, z: ARCH_Z, heading: 0 }));

  // The board across the far end of the strip, read from the lip.
  const screen = makeBillboard({ width: BOARD.width, height: BOARD.height, clearance: BOARD.clearance, color, texture: board.texture });
  props.place(screen, { x: BOARD.x, z: BOARD.z, heading: Math.PI });
  // Its down-lights glow a shade brighter than its frame and the arch's strips: one glow for all
  // three is one draw call fewer, and nobody can tell.
  const trimGlow = glow(color, 1.7);
  screen.object.traverse((node) => {
    if (node instanceof THREE.Mesh && node.material instanceof THREE.MeshBasicMaterial && !node.material.map && node.material !== trimGlow) node.material = trimGlow;
  });
  batch.bake(screen.object);

  // Lamp posts: round the foot, either side of the gate, down both sides of the strip and at
  // the lookout. One row: two draw calls for all of them, and each still breaks by itself.
  const lampSpots: Placement[] = [];
  const lamp = (x: number, z: number, y = 0): void => {
    if (level(x, z, y)) lampSpots.push({ x, z });
  };
  for (const side of [-1, 1]) {
    lamp(X0 + side * 12, FOOT_Z - 10);
    if (rich) lamp(X0 + side * 12, FOOT_Z + 10);
    lamp(X0 + side * (GATE.half + 0.3), GATE.z, TOP_Y);
    for (let d = 5; d <= 55; d += rich ? 10 : 20) lamp(X0 + side * (STRIP.half + 1.2), stripZ(d));
  }
  lamp(LOOKOUT.x + 5.6, LOOKOUT.z + 2.6, TOP_Y);
  const lamps = props.row(() => makeLampPost({ height: 3.6, color, pool: false, halo: false }), lampSpots);
  breaks.push(...lamps.handles);

  // Pennants either side of the lip: what to aim between, seen from the ramp head on.
  if (rich) {
    for (const side of [-1, 1]) {
      const x = X0 + side * 8.5;
      const z = LIP_Z + 2.4;
      if (!level(x, z, TOP_Y)) continue;
      const flag = props.place(makeFlag({ height: 5, color, style: 'flag' }), { x, z, heading: side < 0 ? Math.PI : 0 });
      // Two more passes through the shadow map for a pole's shadow on the bare top: not worth it.
      flag.object.traverse((node) => {
        node.castShadow = false;
      });
      const handle = breakHandle(flag);
      if (handle) breaks.push(handle);
    }
  }

  /* ------------------------------------------------------- our own parts */

  const paintBatch = batch.sculpt(paintMaterial());
  const lights = new Lights();
  const paint: GroundPaint = makeGroundPaint(heightAt, { name: 'mesa-paint' });

  // Studs down both edges of the runway, from the arch to the lip: the lights up the ramp.
  const runway: [number, number][] = [];
  const studStep = full ? 4 : rich ? 6 : 8;
  for (let z = ARCH_Z - 4.5; z > LIP_Z + 1.2; z -= studStep) {
    const pair: number[] = [];
    for (const side of [-1, 1]) {
      const x = X0 + side * (ROAD_HALF + 0.6);
      const near = heightAt(x, z + 0.3);
      const far = heightAt(x, z - 0.3);
      pair.push(lights.stud(x, (near + far) / 2, z, 0.18, 0.06, 0.62, 0, far - near));
    }
    runway.push([pair[0], pair[1]]);
  }
  // The edges of the road, as paint.
  for (const side of [-1, 1]) paint.band(X0 + side * ROAD_HALF, ARCH_Z - 2, X0 + side * ROAD_HALF, LIP_Z + 0.25, 0.14, TRIM);

  // The start: a line under the rover's nose.
  paint.band(X0 - ROAD_HALF, START.z - 2.1, X0 + ROAD_HALF, START.z - 2.1, 0.4, LINE);

  // Chevrons up the ramp.
  for (const z of [10, -2, -14]) paint.chevron(X0, z, 0, 5.2, 2.2, 0.5, TRIM);

  // The refill gate: a bar of lights across the runway, a curtain of light over it, its name beyond it.
  const gate: number[] = [];
  for (let dx = -GATE.half + 0.9; dx <= GATE.half - 0.9; dx += 1.15) {
    gate.push(lights.stud(X0 + dx, heightAt(X0 + dx, GATE.z), GATE.z, 0.7, 0.05, 0.22));
  }
  paint.text('BOOST', { x: X0, z: GATE.z - 4.2, heading: 0, length: 2, squeeze: 0.6, color: TRIM });
  const sheet = new Sculpt();
  const sheetTop = 2.4;
  sheet.quad([X0 - GATE.half, TOP_Y + 0.06, GATE.z], [X0 + GATE.half, TOP_Y + 0.06, GATE.z], [X0 + GATE.half, TOP_Y + sheetTop, GATE.z], [X0 - GATE.half, TOP_Y + sheetTop, GATE.z], '#ffffff');
  sheet.quad([X0 - GATE.half, TOP_Y + 0.06, GATE.z], [X0 + GATE.half, TOP_Y + 0.06, GATE.z], [X0 + GATE.half, TOP_Y + 0.5, GATE.z], [X0 - GATE.half, TOP_Y + 0.5, GATE.z], '#ffffff');
  sheet.fade((_x, y) => (1 - (y - TOP_Y) / sheetTop) ** 2);
  const curtainGeometry = sheet.build();
  const curtain = holo(TEAL, 0.14).clone();
  curtain.vertexColors = true;
  const curtainMesh = new THREE.Mesh(curtainGeometry, curtain);
  curtainMesh.name = 'mesa-gate';
  props.group.add(curtainMesh);

  // Where to hop: three chevrons in the last metres before the lip, and the word before them.
  paint.text('HOP', { x: X0, z: HOP_FROM_Z + 4.6, heading: 0, length: 2, squeeze: 0.6, color: TRIM });
  for (const z of [HOP_FROM_Z, HOP_FROM_Z - 1.9, HOP_FROM_Z - 3.8]) paint.chevron(X0, z, 0, 6.4, 1.5, 0.55, color);

  // Reflectors along the lip, so the edge shows from anywhere on the top.
  const lip: number[] = [];
  for (let x = LIP_WEST + 0.6; x <= LIP_EAST - 0.4; x += rich ? 1.5 : 3) {
    const z = LIP_Z + 0.5;
    if (Math.abs(heightAt(x, z) - TOP_Y) > 0.2) continue;
    lip.push(lights.stud(x, heightAt(x, z), z, 0.55, 0.07, 0.2));
  }

  // The landing strip: its two edges, a line every five metres, a number at every ten.
  const stripNear = LIP_Z - 3.9;
  const stripFar = stripZ(STRIP.last) - 4.5;
  for (const side of [-1, 1]) paint.band(X0 + side * STRIP.half, stripNear, X0 + side * STRIP.half, stripFar, 0.22, LINE);
  const strip: { distance: number; studs: [number, number] }[] = [];
  for (let d = STRIP.first; d <= STRIP.last; d += STRIP.step) {
    const z = stripZ(d);
    const ten = d % 10 === 0;
    paint.band(X0 - STRIP.half, z, X0 + STRIP.half, z, ten ? 0.4 : 0.18, LINE);
    if (ten) for (const side of [-1, 1]) paint.text(String(d), { x: X0 + side * (STRIP.half - 2.9), z: z + 2.7, heading: 0, length: 2.1, squeeze: 0.62, color: LINE });
    const pair: number[] = [];
    for (const side of [-1, 1]) {
      const x = X0 + side * (STRIP.half + 0.45);
      pair.push(lights.stud(x, heightAt(x, z), z, 0.42, 0.07, 0.42));
    }
    strip.push({ distance: d, studs: [pair[0], pair[1]] });
  }

  // The sand trap at the far end: raked rows of pale sand, and its name in front of it.
  for (let d = TRAP.from; d < TRAP.to - 0.4; d += rich ? 1 : 2) paint.band(X0 - STRIP.half + 0.3, stripZ(d), X0 + STRIP.half - 0.3, stripZ(d), rich ? 0.42 : 0.7, SAND);
  paint.text('SAND TRAP', { x: X0 + 6.5, z: stripZ(TRAP.from - 1.6), heading: 0, length: 1.3, squeeze: 0.62, color: SAND });

  // The way back: off the west side of the strip and round the mesa. Its name beside the
  // strip, chevrons on the ground, cones on the outside of the bend.
  const turn = (degrees: number): number => (degrees * Math.PI) / 180 + Math.PI / 2;
  paint.text('WAY BACK', { x: X0 - STRIP.half - 3.6, z: stripZ(12.5), heading: Math.PI / 2, length: 1.5, squeeze: 0.62, color: LINE });
  const coneSpots: Placement[] = [];
  const last = wayBack(WAY_BACK.to);
  // Where the marks hand over to the open ground: the west side of the foot disc, where the road comes in.
  const home = { x: X0 - 15.5, z: FOOT_Z - 5 };
  const homeward = headingTo(last.x, last.z, home.x, home.z);
  const stride = rich ? 9.5 : 19;
  for (let a = WAY_BACK.from; a <= WAY_BACK.to + 0.01; a += stride) {
    const at = wayBack(a);
    // Over the last 19 degrees the marks swing from the bend round to the line across the open ground.
    const swing = THREE.MathUtils.clamp((a - (WAY_BACK.to - 19)) / 19, 0, 1);
    const heading = turn(a) + Math.atan2(Math.sin(homeward - turn(a)), Math.cos(homeward - turn(a))) * swing;
    if (Math.abs(heightAt(at.x, at.z)) < 0.6) paint.chevron(at.x, at.z, heading, 2.6, 1.3, 0.42, LINE);
    // Cones stand well clear of the line, on the outside; none round the shoulder, where there is no room.
    const cone = wayBack(a + stride / 2, 2.5);
    if (a + stride / 2 <= 100 && level(cone.x, cone.z, heightAt(cone.x, cone.z), 0.4)) coneSpots.push({ x: cone.x, z: cone.z });
  }
  // And one more there, on the foot disc's side of the gap, pointing at the start pad.
  paint.chevron(home.x, home.z, headingTo(home.x, home.z, START.x, START.z), 2.6, 1.3, 0.42, LINE);
  const cones = props.row(() => makePylon({ color: PALETTE.accent }), coneSpots);
  breaks.push(...cones.handles);

  // The lookout, on the south-west corner of the top: a rail along its two edges, a scope on a
  // post in the corner, and beside the runway past the ramp head a word and an arrow that point the way.
  paint.text('LOOKOUT', { x: X0 - 9.6, z: LOOKOUT_TEXT_Z, heading: 0, length: 1.15, squeeze: 0.62, color: TRIM });
  paint.chevron(X0 - 14.6, LOOKOUT_TEXT_Z, Math.PI / 2, 1.9, 1, 0.34, TRIM);
  const onTop = (x: number, z: number): boolean => heightAt(x, z) > TOP_Y - 0.12;
  /** How far the level top reaches from the lookout's pad in a direction. */
  const reach = (dx: number, dz: number): number => {
    let t = 0;
    while (t < 12 && onTop(LOOKOUT.x + dx * (t + 0.25), LOOKOUT.z + dz * (t + 0.25))) t += 0.25;
    return t;
  };
  // The rails stand a metre in from the south and the west edge.
  const railZ = LOOKOUT.z + reach(0, 1) - 1;
  const railX = LOOKOUT.x - reach(-1, 0) + 1;
  const railSpots: Placement[] = [];
  const rail = (x: number, z: number, heading: number): void => {
    const ax = Math.cos(heading) * 1.4;
    const az = -Math.sin(heading) * 1.4;
    if (onTop(x, z) && onTop(x + ax, z + az) && onTop(x - ax, z - az)) railSpots.push({ x, z, heading });
  };
  for (let i = 0; i < 3; i++) rail(railX + 1.5 + i * 3.1, railZ, Math.PI);
  rail(railX, railZ - 1.75, Math.PI / 2);
  const rails = props.row(() => makeBarrier({ length: 3, style: 'rail' }), railSpots);
  breaks.push(...rails.handles);

  const scopeAt = { x: railX + 1.15, z: railZ - 1.15 };
  const scopeY = heightAt(scopeAt.x, scopeAt.z);
  const pivot = 1.42;
  paintBatch.cyl(0.46, 0.52, 0.14, 8, TRIM, { p: [scopeAt.x, scopeY + 0.07, scopeAt.z] });
  paintBatch.cyl(0.11, 0.15, pivot - 0.3, 8, HULL, { p: [scopeAt.x, scopeY + 0.14 + (pivot - 0.3) / 2, scopeAt.z] });
  paintBatch.cyl(0.17, 0.17, 0.1, 8, color, { p: [scopeAt.x, scopeY + pivot - 0.2, scopeAt.z] });
  colliders.push(ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(0.85, 0.4), { position: { x: scopeAt.x, y: scopeY + 0.85, z: scopeAt.z }, friction: 0.6 }));
  // The head looks along -Z, like every prop with a front.
  const head = new Sculpt();
  const lie: [number, number, number] = [Math.PI / 2, 0, 0];
  head.box(0.34, 0.22, 0.3, TRIM_LIGHT, { p: [0, -0.06, 0] });
  head.cyl(0.15, 0.15, 1.25, 10, HULL, { p: [0, 0.14, -0.2], r: lie });
  head.cyl(0.2, 0.2, 0.34, 10, TRIM, { p: [0, 0.14, -0.74], r: lie });
  head.cyl(0.17, 0.17, 0.02, 10, PALETTE.glass, { p: [0, 0.14, -0.915], r: lie });
  head.cyl(0.07, 0.09, 0.22, 8, TRIM, { p: [0, 0.14, 0.52], r: lie });
  head.cyl(0.17, 0.17, 0.08, 10, color, { p: [0, 0.14, 0.2], r: lie });
  const scopeGeometry = head.build();
  const scope = painted(scopeGeometry);
  scope.name = 'mesa-scope';
  scope.castShadow = false;
  scope.position.set(scopeAt.x, scopeY + pivot, scopeAt.z);
  props.group.add(scope);

  batch.build();
  const paintMesh = paint.build(props.group);
  if (paintMesh) paintMesh.renderOrder = 0;
  const lightMesh = lights.build('mesa-lights');
  props.group.add(lightMesh);

  // A tint for the lip: it never changes.
  const lipTint = new THREE.Color(PALETTE.accent);
  for (const handle of lip) lights.set(handle, lipTint, 1.5);
  lights.flush();

  return {
    lights,
    runway,
    lip,
    gate,
    strip,
    curtain,
    scope,
    scopeAt,
    breaks,
    dispose() {
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      batch.dispose();
      paint.dispose();
      lightMesh.removeFromParent();
      lights.dispose();
      curtainMesh.removeFromParent();
      curtainGeometry.dispose();
      curtain.dispose();
      scope.removeFromParent();
      scopeGeometry.dispose();
    },
  };
}

