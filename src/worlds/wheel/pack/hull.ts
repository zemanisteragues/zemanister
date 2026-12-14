/**
 * The Wheel's hull: what the ring is made of besides its floor. Two rim walls of open
 * windows, each a row of bays the whole way round; the two slabs that make them solid; the
 * sunline, the bright band outboard of the east wall that holds the sunlight on the land;
 * the line of light along each wall's lintel and the ring of flush lights round the
 * Meridian's "000"; the bars of the glass walk's open panels; and the outer skin, 1.5 m under
 * the floor, which is what is seen of the ring from outside.
 *
 * WHY EACH IS SHAPED AS IT IS. The whole ring is in the picture from everywhere on it, so
 * nothing here is tested for the view or left to the far-cull, and the lot is four draw calls
 * (one more for the bays in the shadow pass). The picture rolls every VERTEX round the ring
 * (render/bend.ts): whatever runs the length of the ring is cut into pieces no longer than a
 * bay, or it would be drawn as a chord. The windows are real openings: the stars go by behind
 * them, and the sun, which stands over the east wall, throws their pattern across the floor
 * in the shadow map. The walls are solid to RING.wall (over the highest float, under the line
 * of sight of a ship's outside view) and run the margins' length too, where the lens trails
 * past an end. The skin faces outward only, and is left open under the glass walk, so that
 * the stars show between the bars.
 *
 * RULES IT KEEPS. The kit's programs only (its paint, instanced and not; its self-lit vertex
 * colours): nothing is compiled for it. No light is added: the land is lit by the game's one
 * sun, whose direction is the same at every point of the strip. Nothing moves and nothing is
 * allocated after the build. `dispose` takes every mesh, geometry and collider it made (the
 * kit's paint is shared and stays). Reckoned, not seen.
 *
 * DEBUG: `window.__zemanister.systems['wheel:hull'].debug`: `bays` (instances of the wall),
 * `walls` (colliders), `panels` (open panels of the glass walk), and `triangles` of each of
 * the four meshes.
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { RING } from '../../../contract/ring';
import { Sculpt, paintMaterial } from '../../../world/props';
import type { GameContext, System } from '../../../types';
import { WALK, walkOpen } from '../places';
import { BARS, BAY, CX, CZ, END, LIGHT, SIDE, SKIN, STUDS, SUNLINE, TONES, WALL, tierOf } from './layout';

export interface WheelHull extends System {
  readonly debug: {
    readonly bays: number;
    readonly walls: number;
    readonly panels: number;
    readonly triangles: { readonly bays: number; readonly lights: number; readonly bars: number; readonly skin: number };
  };
}

/** How bright each self-lit part is drawn (above 1 it blooms): the sunline, the lintels' lines, the Meridian's studs. */
const GLOW = { sun: 2, line: 1.5, stud: 1.4 } as const;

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

export async function createHull(ctx: GameContext, breath: (label?: string) => Promise<void>): Promise<WheelHull> {
  const tier = tierOf(ctx.quality.settings.detail);
  const root = new THREE.Group();
  root.name = 'wheel-hull';
  root.userData.selfCulled = true;
  root.position.set(CX, 0, CZ);
  root.updateMatrix();
  const owned: THREE.BufferGeometry[] = [];
  const colliders: RAPIER.Collider[] = [];

  /* ------------------------------------------------------------- the bays */
  // One bay, standing on the wall's inner face: +x outward, its length along z. A pier stands
  // on each joint between two bays (each bay brings the one at its north end).
  const bay = new Sculpt();
  const half = BAY.thick / 2;
  bay.box(BAY.thick, BAY.parapet, BAY.length, TONES.hull, { p: [half, BAY.parapet / 2, 0] });
  bay.box(BAY.thick, BAY.lintel - BAY.window, BAY.length, TONES.hull, { p: [half, (BAY.window + BAY.lintel) / 2, 0] });
  bay.box(BAY.thick * 0.8, BAY.window - BAY.parapet, BAY.pier, TONES.shade, { p: [half, (BAY.parapet + BAY.window) / 2, -BAY.length / 2] });
  // Where there is detail to spare: a coping on the parapet and a cap on the lintel.
  if (tier >= 1) bay.box(BAY.thick + 0.3, 0.25, BAY.length, TONES.dark, { p: [half, BAY.parapet + 0.125, 0] });
  if (tier >= 2) bay.box(BAY.thick + 0.4, 0.3, BAY.length, TONES.dark, { p: [half, BAY.lintel + 0.15, 0] });
  const bayGeometry = bay.build();
  owned.push(bayGeometry);
  const bays = new THREE.InstancedMesh(bayGeometry, paintMaterial(), BAY.count * 2);
  {
    const matrix = new THREE.Matrix4();
    const turned = new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.PI);
    const upright = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);
    for (let k = 0; k < BAY.count; k++) {
      const south = -END + (k + 0.5) * BAY.length;
      bays.setMatrixAt(k * 2, matrix.compose(position.set(SIDE, 0, south), upright, scale));
      // The west wall's bays are the east wall's turned round: their piers then stand on the south joint, which is the next bay's north.
      bays.setMatrixAt(k * 2 + 1, matrix.compose(position.set(-SIDE, 0, south), turned, scale));
    }
  }
  bays.instanceMatrix.needsUpdate = true;
  bays.castShadow = true;
  bays.receiveShadow = true;
  root.add(wholeRing(bays, 'wheel-bays'));

  // The slabs that make the walls solid, the margins' length included.
  for (const side of [-1, 1]) {
    colliders.push(
      ctx.physics.addStaticBox(
        { x: CX + side * (SIDE + WALL.thick / 2), y: (RING.wall - WALL.below) / 2, z: CZ },
        { x: WALL.thick / 2, y: (RING.wall + WALL.below) / 2, z: END + RING.margin },
      ),
    );
  }
  await breath('wheel: the lights');

  /* ----------------------------------------------------------- the lights */
  // One self-lit mesh: the sunline, the lines of light on the two lintels, the Meridian's studs.
  const lights = new Sculpt();
  const [footX, footY] = SUNLINE.foot;
  const [headX, headY] = SUNLINE.head;
  for (let s = 0; s < RING.steps; s++) {
    const z0 = -END + s * RING.lattice;
    const z1 = z0 + RING.lattice;
    // Its bright face looks west and down, at the land; its back is dark.
    lights.quad([footX, footY, z0], [footX, footY, z1], [headX, headY, z1], [headX, headY, z0], TONES.sun);
    lights.quad([footX + 0.05, footY, z1], [footX + 0.05, footY, z0], [headX + 0.05, headY, z0], [headX + 0.05, headY, z1], '#14171c');
    if ((s & 31) === 31) await breath('wheel: the lights');
  }
  await breath('wheel: the lights');
  const inner = SIDE - 0.04;
  for (let k = 0; k < BAY.count; k++) {
    const z0 = -END + k * BAY.length;
    const z1 = z0 + BAY.length;
    // Each faces the land between the walls.
    lights.quad([inner, BAY.strip[0], z0], [inner, BAY.strip[0], z1], [inner, BAY.strip[1], z1], [inner, BAY.strip[1], z0], LIGHT);
    lights.quad([-inner, BAY.strip[0], z1], [-inner, BAY.strip[0], z0], [-inner, BAY.strip[1], z0], [-inner, BAY.strip[1], z1], LIGHT);
    if ((k & 31) === 31) await breath('wheel: the lights');
  }
  // The ring of flush lights round the Meridian's numerals. Half of it lies past the south
  // end, which is the north end: each stud is stood inside the strip, and the picture closes the ring.
  for (let n = 0; n < STUDS.count; n++) {
    const angle = ((n + 0.5) / STUDS.count) * Math.PI * 2;
    const beyond = Math.cos(angle) * STUDS.radius;
    lights.cyl(0.3, 0.3, 0.02, 6, LIGHT, { p: [Math.sin(angle) * STUDS.radius, 0.05, beyond < 0 ? END + beyond : -END + beyond] });
  }
  lights.fade((_x, y) => (y >= footY ? GLOW.sun : y > 1 ? GLOW.line : GLOW.stud));
  const lightGeometry = lights.build();
  owned.push(lightGeometry);
  // The kit's self-lit vertex colours (dress/swatch.ts: 'batch'). Pulled towards the eye a
  // little, for the studs, which lie a hand over the floor.
  const lightMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  root.add(wholeRing(new THREE.Mesh(lightGeometry, lightMaterial), 'wheel-lights'));
  await breath('wheel: the glass walk');

  /* ------------------------------------------------------- the glass walk */
  // The bars of one open panel: across the way a rover drives along the walk, between two rails, their tops level with the floor.
  const grille = new Sculpt();
  const count = BARS.count[tier];
  for (let n = 0; n < count; n++) {
    grille.box(WALK.panel, BARS.deep, BARS.wide, TONES.steel, { p: [0, -BARS.deep / 2, ((n + 0.5) / count - 0.5) * WALK.panel] });
  }
  for (const side of [-1, 1]) grille.box(BARS.wide, BARS.deep + 0.04, WALK.panel, TONES.dark, { p: [side * (WALK.panel / 2 - BARS.wide / 2), -(BARS.deep + 0.04) / 2, 0] });
  const grilleGeometry = grille.build();
  owned.push(grilleGeometry);
  const panels = Math.round((WALK.south - WALK.north) / WALK.panel);
  const open: number[] = [];
  for (let panel = 0; panel < panels; panel++) if (walkOpen(panel)) open.push(panel);
  const bars = new THREE.InstancedMesh(grilleGeometry, paintMaterial(), open.length);
  {
    const matrix = new THREE.Matrix4();
    open.forEach((panel, at) => bars.setMatrixAt(at, matrix.makeTranslation((WALK.west + WALK.east) / 2, 0, WALK.north + (panel + 0.5) * WALK.panel)));
  }
  bars.instanceMatrix.needsUpdate = true;
  bars.receiveShadow = true;
  root.add(wholeRing(bars, 'wheel-glass-walk'));
  await breath('wheel: the outer skin');

  /* --------------------------------------------------------- the outer skin */
  // Seen from outside and from below only: every face looks away from the land. Open under the glass walk.
  const skin = new Sculpt();
  const rim = SIDE + SKIN.rim;
  const under = -SKIN.under;
  for (let s = 0; s < RING.steps; s++) {
    const z0 = -END + s * RING.lattice;
    const z1 = z0 + RING.lattice;
    if ((s & 31) === 31) await breath('wheel: the outer skin');
    const overWalk = z0 >= WALK.north - 1e-6 && z1 <= WALK.south + 1e-6;
    const west = overWalk ? WALK.east : -rim;
    // The plate, facing down: west of the glass walk's inner edge (not under the walk), and east of it.
    if (!overWalk) skin.quad([-rim, under, z0], [WALK.east, under, z0], [WALK.east, under, z1], [-rim, under, z1], TONES.shade);
    skin.quad([WALK.east, under, z0], [rim, under, z0], [rim, under, z1], [WALK.east, under, z1], TONES.shade);
    // The two rims, from the plate up to the feet of the walls.
    skin.quad([rim, under, z0], [rim, 0, z0], [rim, 0, z1], [rim, under, z1], TONES.hull);
    skin.quad([-rim, under, z1], [-rim, 0, z1], [-rim, 0, z0], [-rim, under, z0], TONES.hull);
    if (s % SKIN.every !== 0) continue;
    // A rib across the hull, hanging under the plate: its underside and its two faces along the ring.
    const r0 = z0 - SKIN.wide / 2;
    const r1 = z0 + SKIN.wide / 2;
    const low = under - SKIN.deep;
    skin.quad([west, low, r0], [rim, low, r0], [rim, low, r1], [west, low, r1], TONES.dark);
    skin.quad([west, under, r0], [rim, under, r0], [rim, low, r0], [west, low, r0], TONES.dark);
    skin.quad([west, low, r1], [rim, low, r1], [rim, under, r1], [west, under, r1], TONES.dark);
  }
  const skinGeometry = skin.build();
  owned.push(skinGeometry);
  root.add(wholeRing(new THREE.Mesh(skinGeometry, paintMaterial()), 'wheel-skin'));

  ctx.scene.add(root);
  const debug = {
    bays: BAY.count * 2,
    walls: colliders.length,
    panels: open.length,
    triangles: {
      bays: triangleCount(bayGeometry) * BAY.count * 2,
      lights: triangleCount(lightGeometry),
      bars: triangleCount(grilleGeometry) * open.length,
      skin: triangleCount(skinGeometry),
    },
  };

  return {
    debug,
    dispose() {
      root.removeFromParent();
      bays.dispose();
      bars.dispose();
      for (const geometry of owned) geometry.dispose();
      owned.length = 0;
      lightMaterial.dispose();
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
    },
  };
}
