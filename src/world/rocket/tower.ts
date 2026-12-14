/**
 * The launch tower: a striped lattice a little taller than the Moon lander, with a lift shaft
 * up its back, three decks, floodlights, blinking obstruction lights and a swing arm that
 * reaches the service hatch in the lander's top section.
 *
 * WHY ITS HEIGHTS ARE DERIVED. The tower stands beside whatever is stacked on the pad, so
 * everything of it that has a height follows the stack's own (STACK_HEIGHT, STAGE_BASE). For
 * the lander's 16 m: a lattice of 18.5 m in five bays with a mast to 22.5 m, the arm 13.25 m
 * up, the low deck 5.1 m up, bands round the lift shaft at 4, 8 and 12 m, and three pairs of
 * floodlights at 3.2, 7.5 and 16.4 m (the top pair between the arm's rails and the top deck).
 * Reckoned, not driven.
 *
 * Origin at its own foot, front facing -Z (the kit's convention): the arm, swung in, reaches
 * `TOWER.reach` metres out along -Z at `TOWER.armY`. Stand the tower `TOWER.standoff` metres
 * from the lander's axis with its front towards the lander, on the lander's -X side (where the
 * service hatch is):
 *
 *   const tower = makeLaunchTower(ctx);
 *   props.place(tower, { x: pad.x - TOWER.standoff, z: pad.z, heading: -Math.PI / 2 });
 *
 * RULES. It is a prop of the kit (`PropSet.place` gives it its colliders, animates and
 * disposes it); it never moves but for its arm. Nothing of it is nearer the pad's axis than
 * 10.2 m but that arm and, over the lander's top, the hammerhead on its head (8.4 m, 19.4 m up).
 *
 * DEBUG: none of its own. How far its arm is across shows as `arm` on the launch complex's
 * (`window.__zemanister.systems['zone:launch'].debug`).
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
/** The arm's walkway: at the sill of the service hatch, 1.05 m up the top section (13.25 m). */
const ARM_Y = STAGE_BASE[2] + 1.05;
/** Top of the lattice: 2.5 m over the stack (18.5 m). */
const HEIGHT = STACK_HEIGHT + 2.5;
/** The lattice's bays: as many as come nearest the 3.3 m they always were (five of 3.58 m for 18.5 m). */
const LEVELS = Math.max(4, Math.round((HEIGHT - 0.6) / 3.3));
/** The low deck, about a third of the way up the stack (5.1 m: level with the top of the cabin). */
const LOW_DECK = STACK_HEIGHT * 0.32;
/** The bands round the lift shaft: at each quarter of the stack (4, 8 and 12 m). */
const SHAFT_BANDS: readonly number[] = [0.25, 0.5, 0.75].map((share) => STACK_HEIGHT * share);
/**
 * The three pairs of floodlights on the front: low on the stack, half way up it, and between
 * the arm's rails and the top deck (3.2, 7.5 and 16.4 m), clear of the decks and of the arm.
 */
const FLOOD_Y: readonly number[] = [STACK_HEIGHT * 0.2, STACK_HEIGHT * 0.47, (ARM_Y + 1.1 + HEIGHT) / 2];

export const TOWER = {
  /** Top of the lattice, and of the mast above it. */
  height: HEIGHT,
  mastTop: STACK_HEIGHT + 6.5,
  /** Half the width of the lattice; the plinth is 0.7 m wider all round. */
  half: HALF,
  /** Distance from the lander's axis to the tower's, for the arm to meet the hatch. */
  standoff: STANDOFF,
  /** Height of the arm's walkway: the sill of the service hatch. */
  armY: ARM_Y,
  /**
   * How far the swung-in arm reaches from the tower's axis (it ends 0.12 m short of the hull's
   * skin: 0.2 m short of the door of the service hatch, whose dormer stands a little inside
   * that), and how far it swings away (radians).
   */
  reach: STANDOFF - APOTHEM - 0.12,
  swing: 1.35,
} as const;

export interface LaunchTower {
  /** Origin at the foot, front (and the swung-in arm) towards -Z. */
  readonly object: THREE.Group;
  /** The service arm: 0 swung away, 1 across to the lander. */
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
  // orange and white so it stands apart from the lander at a distance.
  const bay = (H - 0.6) / LEVELS;
  for (let n = 0; n < LEVELS; n++) {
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
  for (const y of SHAFT_BANDS) s.box(1.34, 0.3, 1.14, C.trim, { p: [0, y, HALF - 0.75] });
  l.of(C.teal, 1.6).box(0.12, H - 4, 0.06, LAMP, { p: [0, H / 2, HALF - 1.32] });

  // Decks with rails: one low, one at the arm, one on top.
  for (const y of [LOW_DECK, ARM_Y, H]) {
    s.box(HALF * 2 + 0.7, 0.14, HALF * 2 + 0.7, C.trim, { p: [0, y - 0.07, 0] });
    if (!rich && y !== H) continue;
    for (const side of [-1, 1]) {
      s.box(HALF * 2 + 0.7, 0.07, 0.07, C.yellow, { p: [0, y + 1.0, side * (HALF + 0.32)] });
      // The front rail is left open where the arm leaves the deck.
      if (!(y === ARM_Y && side === -1)) s.box(0.07, 0.07, HALF * 2 + 0.7, C.yellow, { p: [side * (HALF + 0.32), y + 1.0, 0] });
    }
  }

  // Head: a short hammerhead towards the lander, a mast, and the lights.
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
  // Floodlights on the front, tipped towards the lander.
  for (const y of FLOOD_Y) {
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
      // Out of step with the lander's own beacon, so the two never read as one light.
      const t = ((elapsed + 1.1) % 2.4) / 2.4;
      setLevel(t < 0.22 ? 1 : 0);
    },
    dispose() {
      object.removeFromParent();
      for (const item of [body, lamps, blinkGeometry, armBody, armLamps, blinkMaterial, flare]) item.dispose();
    },
  };
}
