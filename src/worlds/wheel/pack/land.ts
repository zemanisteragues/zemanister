/**
 * The Wheel's land: what stands on the meadow all the way round and reads from the far side
 * of the ring, 240 m overhead. Groves (one trunk under a crown of round lumps), cabins with
 * warm roofs, the Rise's two rails, the lap's eight gates of light, and the Long Pond.
 *
 * WHY WITH THE WORLD. The whole ring is in the picture from everywhere on it, so the far side
 * may never be bare: none of this waits for the rover to come near, none of it is tested for
 * the view or left to the far-cull, and all of it is four draw calls (and two more in the
 * shadow pass): the groves as one batch of instances, the cabins and the rails as one painted
 * mesh, the gates as one batch of self-lit instances, the pond as the water's own sheet.
 * Plants, beings and small things are grown by cell near the rover, as on any world.
 *
 * THE GATES are arches of light and have no collider: a gate is driven through, never into,
 * and nothing the lens's probe avoids may stand within RING.stand of an end, where one gate
 * does (30 m from the Meridian: an eighth of the ring from the next, whatever the first is
 * set to). The lap (pack/lap.ts) lights them; at rest they glow evenly.
 *
 * `discs` is the ground these stand on, for whoever else stands or grows something: a cabin's
 * footprint, a grove's trunk and the foot of each upright of a gate, each with a little room. (The strips of the pack's own, the
 * Rise and the glass walk, are in pack/layout.ts: they stand whether this is built or not.)
 *
 * RULES IT KEEPS. The kit's programs only (its paint, instanced and not; its glow, instanced
 * with a colour each). A grove is solid at its trunk and a cabin as one box, both drawn where
 * they are solid; fewer groves stand where detail is low, and only those that are drawn are
 * solid. The pond is poured before anything asks the fence. Nothing is allocated per frame.
 * `dispose` takes every mesh, geometry, collider and the pond. Reckoned, not seen.
 *
 * DEBUG: `window.__zemanister.systems['wheel:land'].debug`: `drawn` (`groves`, `cabins`,
 * `gates`, `pond`: which of them the picture's own pass drew in the last frame) and `counts`
 * (`groves`, `cabins`, `gates`, `colliders`, `triangles`).
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { RING } from '../../../contract/ring';
import type { FenceDisc } from '../../../world/life/fence';
import { glow } from '../../../world/materials';
import { Sculpt, paintMaterial } from '../../../world/props';
import type { GameContext, System } from '../../../types';
import { floorHeight } from '../ground';
import { GATES, LOOP, POND, RISE, at, gateSouth, loopEast } from '../places';
import { CABIN, CABINS, CX, CZ, GATE, GROVE, GROVES, LIGHT, RAILS, TONES, tierOf } from './layout';

/** One of the lap's gates: where it stands in the scene, and the loop road's unit direction northward there. */
export interface GateSpot {
  readonly x: number;
  readonly z: number;
  readonly tx: number;
  readonly tz: number;
}

export interface WheelLand extends System {
  /** The ground the cabins, the groves' trunks and the gates' uprights stand on, with a little room: what lamps, plants and beings keep off. */
  readonly discs: readonly FenceDisc[];
  readonly gates: {
    readonly spots: readonly GateSpot[];
    /** How brightly gate `index` glows: 1 is its resting glow. */
    light(index: number, level: number): void;
  };
  readonly debug: {
    readonly drawn: { readonly groves: boolean; readonly cabins: boolean; readonly gates: boolean; readonly pond: boolean };
    readonly counts: { readonly groves: number; readonly cabins: number; readonly gates: number; readonly colliders: number; readonly triangles: number };
  };
}

const POND_ID = 'wheel-pond';
/** The roofs, so that the cabins read from across the ring. */
const ROOFS: readonly string[] = ['#c8553a', '#d98a3a', '#b9483f', '#e0a84a', '#a65a3c'];
/** The crown's lumps: how far round the trunk each sits (radians), how far out and up (shares of the crown's reach), its size (a share of the reach) and its green. */
const LUMPS: readonly (readonly [number, number, number, number, string])[] = [
  [0, 0, 0.1, 0.7, '#4f8f42'],
  [0.4, 0.44, -0.18, 0.56, '#3f7a3a'],
  [2.5, 0.42, 0, 0.58, '#6aa24e'],
  [4.4, 0.46, -0.1, 0.54, '#447f3c'],
  [1.5, 0.3, 0.34, 0.5, '#86b85c'],
];

function triangleCount(geometry: THREE.BufferGeometry): number {
  const index = geometry.getIndex();
  return (index ? index.count : geometry.getAttribute('position').count) / 3;
}

/** A whole-ring mesh: never tested for the view (it is in it from everywhere), never the far-cull's. */
function wholeRing<T extends THREE.Object3D>(object: T, name: string): T {
  object.name = name;
  object.frustumCulled = false;
  object.userData.selfCulled = true;
  object.matrixAutoUpdate = false;
  object.updateMatrix();
  return object;
}

export async function createLand(ctx: GameContext, breath: (label?: string) => Promise<void>): Promise<WheelLand> {
  const tier = tierOf(ctx.quality.settings.detail);
  const root = new THREE.Group();
  root.name = 'wheel-land';
  root.userData.selfCulled = true;
  root.position.set(CX, 0, CZ);
  root.updateMatrix();
  const owned: THREE.BufferGeometry[] = [];
  const colliders: RAPIER.Collider[] = [];
  /** Height of the land, metres east and south of the centre. */
  const ground = (east: number, south: number): number => floorHeight(CX + east, CZ + south);

  /* ------------------------------------------------------------- the pond */
  // Poured first: the fence reads the water there is when it is first asked.
  const pond = ctx.water.add({ id: POND_ID, x: CX + POND.east, z: CZ + POND.south, radius: POND.radius, level: POND.level, color: '#4f9fc0' });

  /* ----------------------------------------------------------- the groves */
  const shape = new Sculpt();
  const [trunkRadius, trunkHeight] = GROVE.trunk;
  const [crownReach, crownHeight] = GROVE.crown;
  shape.cyl(trunkRadius * 0.8, trunkRadius, trunkHeight, 6, '#6b4a34', { p: [0, trunkHeight / 2, 0] }, true);
  for (const [turn, out, up, size, color] of LUMPS.slice(0, GROVE.lumps[tier])) {
    shape.add(new THREE.IcosahedronGeometry(crownReach * size, 0), color, { p: [Math.sin(turn) * crownReach * out, crownHeight + crownReach * up, Math.cos(turn) * crownReach * out] });
  }
  const groveGeometry = shape.build();
  owned.push(groveGeometry);
  const stood = GROVES.slice(0, GROVE.count[tier]);
  const groves = new THREE.InstancedMesh(groveGeometry, paintMaterial(), stood.length);
  {
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    stood.forEach((spot, index) => {
      const y = ground(spot.east, spot.south);
      quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, spot.turn);
      groves.setMatrixAt(index, matrix.compose(position.set(spot.east, y - 0.05, spot.south), quaternion, scale.setScalar(spot.size)));
      // Solid at the trunk.
      const halfHeight = (trunkHeight * spot.size) / 2;
      colliders.push(ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(halfHeight, trunkRadius * spot.size + 0.05), { position: { x: CX + spot.east, y: y + halfHeight, z: CZ + spot.south } }));
    });
  }
  groves.instanceMatrix.needsUpdate = true;
  groves.castShadow = true;
  groves.receiveShadow = true;
  root.add(wholeRing(groves, 'wheel-groves'));
  await breath('wheel: the cabins');

  /* ------------------------------------------------ the cabins and the rails */
  const built = new Sculpt();
  CABINS.forEach((cabin, index) => {
    const y = ground(cabin.east, cabin.south);
    built.push({ p: [cabin.east, y, cabin.south], r: [0, cabin.heading, 0] });
    built.box(CABIN.wide, CABIN.wall, CABIN.deep, '#e6dfd0', { p: [0, CABIN.wall / 2, 0] });
    // A pitched roof, its ridge along the cabin's width; a door in the front (-Z) and a chimney.
    built.prism([[-CABIN.deep / 2 - 0.4, CABIN.wall], [CABIN.deep / 2 + 0.4, CABIN.wall], [0, CABIN.wall + CABIN.ridge]], CABIN.wide + 0.6, ROOFS[index % ROOFS.length], { r: [0, Math.PI / 2, 0] });
    built.box(1.1, 1.9, 0.12, TONES.dark, { p: [0.6, 0.95, -CABIN.deep / 2 - 0.02] });
    built.box(0.6, 1.2, 0.6, TONES.steel, { p: [-CABIN.wide * 0.28, CABIN.wall + CABIN.ridge * 0.7, 0.4] });
    built.pop();
    // Solid as one box, up to half way up its roof.
    const tall = CABIN.wall + CABIN.ridge / 2;
    colliders.push(ctx.physics.addStaticBox({ x: CX + cabin.east, y: y + tall / 2, z: CZ + cabin.south }, { x: CABIN.wide / 2, y: tall / 2, z: CABIN.deep / 2 }, cabin.heading));
  });
  // The Rise's rails: a low wall up each edge of its lane, from foot to lip, so that the climb cannot be driven off sideways.
  const run = RISE.lip - RISE.foot;
  const slope = Math.atan2(RISE.height, run);
  const railLength = Math.hypot(run, RISE.height);
  // Drawn in pieces no longer than a step of the lattice (seven, of two cells each, as the Rise stands): the picture rolls
  // every vertex, and one box from foot to lip would be drawn as a chord, half a metre off the ramp at its middle.
  const pieces = Math.ceil(run / RING.lattice);
  // Turned about the east-west axis so that the rail's length climbs southward with the ramp.
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -slope);
  for (const east of [RISE.west + RAILS.inset, RISE.east - RAILS.inset]) {
    // Its middle line, half its height above the ramp, square to the ramp's own surface.
    const lift = (RAILS.tall / 2) * Math.cos(slope);
    const lean = (RAILS.tall / 2) * Math.sin(slope);
    for (let k = 0; k < pieces; k++) {
      const a = k / pieces;
      const b = (k + 1) / pieces;
      built.beam([east, RISE.height * a + lift, RISE.foot + run * a - lean], [east, RISE.height * b + lift, RISE.foot + run * b - lean], RAILS.thick, RAILS.tall, TONES.shade);
    }
    // Solid as one cuboid: the physics has the level strip, where the rail is straight.
    colliders.push(
      ctx.physics.addStatic(ctx.rapier.ColliderDesc.cuboid(RAILS.thick / 2, RAILS.tall / 2, railLength / 2), {
        position: { x: CX + east, y: RISE.height / 2 + lift, z: CZ + (RISE.foot + RISE.lip) / 2 - lean },
        rotation: { x: tilt.x, y: tilt.y, z: tilt.z, w: tilt.w },
      }),
    );
  }
  const builtGeometry = built.build();
  owned.push(builtGeometry);
  const cabins = new THREE.Mesh(builtGeometry, paintMaterial());
  cabins.castShadow = true;
  cabins.receiveShadow = true;
  root.add(wholeRing(cabins, 'wheel-cabins'));
  await breath('wheel: the gates');

  /* ------------------------------------------------------------ the gates */
  // An arch of light: two uprights and a bar over the road, in the local x; thin along the road.
  const arch = new Sculpt();
  for (const side of [-1, 1]) arch.box(GATE.bar, GATE.height, GATE.bar, '#ffffff', { p: [(side * GATE.span) / 2, GATE.height / 2, 0] });
  arch.box(GATE.span + GATE.bar, GATE.bar, GATE.bar, '#ffffff', { p: [0, GATE.height, 0] });
  const archGeometry = arch.build();
  owned.push(archGeometry);
  // The kit's glow, instanced with a colour each (dress/swatch.ts): the lap dims and brightens a gate by its colour.
  const gateMesh = new THREE.InstancedMesh(archGeometry, glow('#ffffff', 1), GATES.count);
  const gateLight = new THREE.Color(LIGHT);
  const gateColor = new THREE.Color();
  const spots: GateSpot[] = [];
  {
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);
    for (let index = 0; index < GATES.count; index++) {
      const south = gateSouth(index);
      const east = loopEast(south);
      // The road's slant there (metres east for a metre south), and its unit direction northward.
      const slant = ((4 * Math.PI * LOOP.sway) / RING.length) * Math.cos((4 * Math.PI * south) / RING.length);
      const length = Math.hypot(slant, 1);
      const tx = -slant / length;
      const tz = -1 / length;
      spots.push({ x: CX + east, z: CZ + south, tx, tz });
      // The arch's own x across the road: square to its direction.
      quaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(-tx, -tz));
      gateMesh.setMatrixAt(index, matrix.compose(position.set(east, ground(east, south), south), quaternion, scale));
      gateMesh.setColorAt(index, gateColor.copy(gateLight));
    }
  }
  gateMesh.instanceMatrix.needsUpdate = true;
  root.add(wholeRing(gateMesh, 'wheel-gates'));

  ctx.scene.add(root);

  /* ---------------------------------------------------------------- discs */
  const discs: FenceDisc[] = [
    ...CABINS.map((cabin) => ({ center: at(cabin.east, cabin.south), radius: Math.hypot(CABIN.wide, CABIN.deep) / 2 + 1 })),
    ...stood.map((spot) => ({ center: at(spot.east, spot.south), radius: trunkRadius * spot.size + 2 })),
    // The foot of each upright of a gate: a lamp post beside the road would stand in it.
    ...spots.flatMap((gate) => [-1, 1].map((side) => ({ center: [gate.x - gate.tz * side * (GATE.span / 2), gate.z + gate.tx * side * (GATE.span / 2)] as const, radius: 1.6 }))),
  ];

  /* ---------------------------------------------------------------- debug */
  /** What the picture's own pass has drawn since the last update, and what it drew in the frame before. */
  const drawing = { groves: false, cabins: false, gates: false, pond: false };
  const drawn = { groves: false, cabins: false, gates: false, pond: false };
  groves.onBeforeRender = () => {
    drawing.groves = true;
  };
  cabins.onBeforeRender = () => {
    drawing.cabins = true;
  };
  gateMesh.onBeforeRender = () => {
    drawing.gates = true;
  };
  /** The pond's sheet is the water's own mesh: found under the world's group once it has been built (looked for over the first frames only). */
  let sheet: THREE.Object3D | null = null;
  let seeking = 600;
  const notePond = (): void => {
    drawing.pond = true;
  };
  const counts = {
    groves: stood.length,
    cabins: CABINS.length,
    gates: GATES.count,
    colliders: colliders.length,
    triangles: triangleCount(groveGeometry) * stood.length + triangleCount(builtGeometry) + triangleCount(archGeometry) * GATES.count,
  };

  return {
    discs,
    gates: {
      spots,
      light(index, level) {
        if (!(index >= 0 && index < GATES.count)) return;
        gateMesh.setColorAt(index, gateColor.copy(gateLight).multiplyScalar(level));
        if (gateMesh.instanceColor) gateMesh.instanceColor.needsUpdate = true;
      },
    },
    update() {
      drawn.groves = drawing.groves;
      drawn.cabins = drawing.cabins;
      drawn.gates = drawing.gates;
      drawn.pond = drawing.pond;
      drawing.groves = drawing.cabins = drawing.gates = drawing.pond = false;
      if (sheet === null && seeking > 0) {
        seeking--;
        sheet = ctx.scene.getObjectByName(`water:${POND_ID}`) ?? null;
        if (sheet) sheet.onBeforeRender = notePond;
      }
    },
    dispose() {
      if (sheet && sheet.onBeforeRender === notePond) sheet.onBeforeRender = THREE.Object3D.prototype.onBeforeRender;
      sheet = null;
      pond.remove();
      root.removeFromParent();
      groves.dispose();
      gateMesh.dispose();
      for (const geometry of owned) geometry.dispose();
      owned.length = 0;
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
    },
    debug: { drawn, counts },
  };
}
