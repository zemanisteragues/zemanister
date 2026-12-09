/**
 * The launch tower: a striped lattice a little taller than the rocket, with a lift shaft up its
 * back, three decks, floodlights, blinking obstruction lights and a swing arm that reaches the
 * cabin's hatch.
 *
 * Origin at its own foot, front facing -Z (the kit's convention): the arm, swung in, reaches
 * `TOWER.reach` metres out along -Z at `TOWER.armY`. Stand the tower `TOWER.standoff` metres
 * from the rocket's axis with its front towards the rocket, on the rocket's -X side (where the
 * cabin's hatch is):
 *
 *   const tower = makeLaunchTower(ctx);
 *   props.place(tower, { x: pad.x - TOWER.standoff, z: pad.z, heading: -Math.PI / 2 });
 *
 * It is a prop of the kit (`PropSet.place` gives it its colliders, animates and disposes it).
 */
import * as THREE from 'three';
import { glow, HaloMaterial } from '../materials';
import { KIT_COLORS as C, Sculpt, asProp, keepLive, painted } from '../props';
import type { GameContext } from '../../types';
import {
  APOTHEM,
  LAMP,
  Lamps,
  STACK_HEIGHT,
  STAGE_BASE,
  WORK_LIGHT,
  clamp01,
  configureRocket,
  haloTexture,
  lampPaint,
  rocketLod,
  smooth,
} from './shared';

const HALF = 1.5;
const STANDOFF = 12.4;
const ARM_Y = STAGE_BASE[2] + 1.05;

export const TOWER = {
  /** Top of the lattice, and of the mast above it. */
  height: STACK_HEIGHT + 2.5,
  mastTop: STACK_HEIGHT + 6.5,
  /** Half the width of the lattice; the plinth is 0.7 m wider all round. */
  half: HALF,
  /** Distance from the rocket's axis to the tower's, for the arm to meet the hatch. */
  standoff: STANDOFF,
  /** Height of the arm's walkway: the sill of the cabin's hatch. */
  armY: ARM_Y,
  /** How far the swung-in arm reaches from the tower's axis, and how far it swings away (radians). */
  reach: STANDOFF - APOTHEM - 0.12,
  swing: 1.35,
} as const;

export interface LaunchTower {
  /** Origin at the foot, front (and the swung-in arm) towards -Z. */
  readonly object: THREE.Group;
  /** The service arm: 0 swung away, 1 across to the rocket. */
  readonly arm: number;
  setArm(t: number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export function makeLaunchTower(ctx: GameContext): LaunchTower {
  configureRocket(ctx);
  const rich = rocketLod() >= 1;
  const gentle = ctx.reducedMotion;
  const s = new Sculpt();
  const l = new Lamps();
  const blink = new Sculpt();
  const H = TOWER.height;

  // Plinth.
  s.box(HALF * 2 + 1.4, 0.5, HALF * 2 + 1.4, C.trim, { p: [0, 0.25, 0] });
  s.box(HALF * 2 + 0.8, 0.14, HALF * 2 + 0.8, C.shade, { p: [0, 0.57, 0] });

  // Lattice: four columns, a ring of beams at every level and a zig-zag of braces, striped in
  // orange and white so it stands apart from the rocket at a distance.
  const levels = 10;
  const bay = (H - 0.6) / levels;
  for (let n = 0; n < levels; n++) {
    const y0 = 0.6 + n * bay;
    const y1 = y0 + bay;
    const tint = n % 2 === 0 ? C.orange : C.hull;
    for (const [x, z] of [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]] as const) {
      s.box(0.28, bay, 0.28, tint, { p: [x, (y0 + y1) / 2, z] });
    }
    for (const side of [-1, 1]) {
      s.box(HALF * 2, 0.16, 0.16, C.trimLight, { p: [0, y1, side * HALF] });
      s.box(0.16, 0.16, HALF * 2, C.trimLight, { p: [side * HALF, y1, 0] });
      const flip = n % 2 === 0 ? 1 : -1;
      s.beam([-HALF * flip, y0, side * HALF], [HALF * flip, y1, side * HALF], 0.12, 0.12, C.trimLight);
      s.beam([side * HALF, y0, -HALF * flip], [side * HALF, y1, HALF * flip], 0.12, 0.12, C.trimLight);
    }
  }
  // Lift shaft up the back, so the tower has a solid core to read by.
  s.box(1.3, H - 0.6, 1.1, C.shade, { p: [0, (H + 0.6) / 2, HALF - 0.75] });
  s.box(1.34, 1.2, 1.14, C.trim, { p: [0, H - 0.6, HALF - 0.75] });
  for (const y of [8, 16, 24]) s.box(1.34, 0.3, 1.14, C.trim, { p: [0, y, HALF - 0.75] });
  l.of(C.teal, 1.6).box(0.12, H - 4, 0.06, LAMP, { p: [0, H / 2, HALF - 1.32] });

  // Decks with rails: one low, one at the arm, one on top.
  for (const y of [9.8, ARM_Y, H]) {
    s.box(HALF * 2 + 0.7, 0.14, HALF * 2 + 0.7, C.trim, { p: [0, y - 0.07, 0] });
    if (!rich && y !== H) continue;
    for (const side of [-1, 1]) {
      s.box(HALF * 2 + 0.7, 0.07, 0.07, C.yellow, { p: [0, y + 1.0, side * (HALF + 0.32)] });
      // The front rail is left open where the arm leaves the deck.
      if (!(y === ARM_Y && side === -1)) s.box(0.07, 0.07, HALF * 2 + 0.7, C.yellow, { p: [side * (HALF + 0.32), y + 1.0, 0] });
    }
  }

  // Head: a short hammerhead towards the rocket, a mast, and the lights.
  s.box(0.5, 0.5, 5.2, C.orange, { p: [0, H + 0.9, -1.4] });
  s.box(0.7, 0.9, 0.7, C.trim, { p: [0, H + 0.6, 0.4] });
  s.beam([0, H + 1.1, 0.6], [0, H + 2.4, -3.6], 0.1, 0.1, C.trimLight);
  s.cyl(0.06, 0.14, TOWER.mastTop - H - 1, 6, C.trimLight, { p: [0, (TOWER.mastTop + H + 1) / 2, 0.4] });
  s.box(0.18, 1.0, 0.18, C.trim, { p: [0, H + 0.2, -3.8] });
  blink.ball(0.2, 8, 5, LAMP, { p: [0, TOWER.mastTop + 0.1, 0.4] });
  for (const [x, z] of [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]] as const) {
    blink.box(0.22, 0.22, 0.22, LAMP, { p: [x, H + 0.2, z] });
    blink.box(0.2, 0.2, 0.2, LAMP, { p: [x * 1.08, H * 0.5, z * 1.08] });
  }
  // Floodlights on the front, tipped towards the rocket.
  for (const y of [6.2, 14.6, 27.2]) {
    for (const side of [-1, 1]) {
      s.box(0.62, 0.46, 0.34, C.trim, { p: [side * 0.8, y, -HALF - 0.2], r: [0.25, 0, 0] });
      l.of(WORK_LIGHT, 1.9).box(0.48, 0.32, 0.06, LAMP, { p: [side * 0.8, y - 0.045, -HALF - 0.375], r: [0.25, 0, 0] });
    }
  }

  // The arm, hinged on the middle of the tower's front: a railed walkway with a hooded end.
  const a = new Sculpt();
  const al = new Lamps();
  const length = TOWER.reach - HALF;
  a.box(1.5, 0.14, length, C.trim, { p: [0, -0.07, -length / 2] });
  for (const side of [-1, 1]) {
    a.box(0.08, 0.08, length, C.yellow, { p: [side * 0.71, 1.05, -length / 2] });
    a.box(0.1, 0.1, length, C.orange, { p: [side * 0.71, -0.5, -length / 2] });
    const posts = rich ? 6 : 3;
    for (let i = 0; i <= posts; i++) {
      const z = -(i / posts) * (length - 0.2) - 0.1;
      a.box(0.07, 1.6, 0.07, C.trimLight, { p: [side * 0.71, 0.28, z] });
      if (i < posts) {
        const next = -((i + 1) / posts) * (length - 0.2) - 0.1;
        a.beam([side * 0.71, -0.5, z], [side * 0.71, 0, next], 0.06, 0.06, C.trimLight);
      }
    }
    al.of(C.teal, 1.6).box(0.04, 0.04, length - 0.4, LAMP, { p: [side * 0.71, 1.12, -length / 2] });
  }
  // The hood that seals against the hatch, and the umbilicals slung under the walkway.
  a.box(1.9, 0.16, 1.2, C.hull, { p: [0, 2.25, -length + 0.6] });
  for (const side of [-1, 1]) a.box(0.16, 2.3, 1.2, C.hull, { p: [side * 0.87, 1.1, -length + 0.6] });
  a.box(1.9, 0.3, 0.14, C.orange, { p: [0, 2.3, -length + 0.07] });
  al.of(WORK_LIGHT, 1.7).box(1.2, 0.06, 0.5, LAMP, { p: [0, 2.14, -length + 0.6] });
  for (const side of [-1, 1]) {
    a.beam([side * 0.3, -0.55, -0.4], [side * 0.3, -1.25, -length * 0.55], 0.1, 0.1, C.trim);
    a.beam([side * 0.3, -1.25, -length * 0.55], [side * 0.3, -0.6, -length + 0.3], 0.1, 0.1, C.trim);
  }

  const body = s.build();
  const lamps = l.build();
  const blinkGeometry = blink.build();
  const armBody = a.build();
  const armLamps = al.build();

  const object = new THREE.Group();
  // A landmark throughout: its small parts are not to drop out at a distance.
  object.userData.selfCulled = true;
  const tint = new THREE.Color(C.danger);
  const blinkMaterial = glow(C.danger, 1).clone();
  const flare = new HaloMaterial({
    map: haloTexture(),
    color: C.danger,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const halo = new THREE.Sprite(flare);
  halo.position.set(0, TOWER.mastTop + 0.1, 0.4);
  // The pivot stands on the tower's axis so that the swung-in arm runs straight out of the front.
  const pivot = keepLive(new THREE.Group());
  pivot.position.set(0, ARM_Y, -HALF);
  pivot.add(painted(armBody), new THREE.Mesh(armLamps, lampPaint()));
  object.add(painted(body), new THREE.Mesh(lamps, lampPaint()), new THREE.Mesh(blinkGeometry, blinkMaterial), halo, pivot);
  asProp(
    object,
    'launch-tower',
    [
      { shape: 'box', half: [HALF + 0.7, 0.32, HALF + 0.7], at: [0, 0.32, 0] },
      { shape: 'box', half: [HALF + 0.14, H / 2, HALF + 0.14], at: [0, H / 2, 0] },
    ],
    { owned: [body, lamps, blinkGeometry, armBody, armLamps, blinkMaterial, flare] },
  );
  object.name = 'launch-tower';

  let arm = 0;
  const setArm = (t: number): void => {
    arm = clamp01(t);
    pivot.rotation.y = (1 - smooth(arm)) * TOWER.swing;
  };
  setArm(0);
  const setLevel = (level: number): void => {
    blinkMaterial.color.copy(tint).multiplyScalar(0.35 + level * 2.4);
    flare.opacity = 0.12 + level * 0.65;
    halo.scale.setScalar(1.6 + level * 3.6);
  };
  setLevel(0.4);

  return {
    object,
    get arm() {
      return arm;
    },
    setArm,
    update(_dt, elapsed) {
      if (gentle) {
        setLevel(0.45 + 0.25 * Math.sin(elapsed * 0.9 + 1.3));
        return;
      }
      // Out of step with the rocket's own beacon, so the two never read as one light.
      const t = ((elapsed + 1.1) % 2.4) / 2.4;
      setLevel(t < 0.22 ? 1 : 0);
    },
    dispose() {
      object.removeFromParent();
      for (const item of [body, lamps, blinkGeometry, armBody, armLamps, blinkMaterial, flare]) item.dispose();
    },
  };
}
