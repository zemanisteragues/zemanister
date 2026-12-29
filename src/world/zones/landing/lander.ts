/**
 * The cargo lander that brought the rover down: a squat foil-wrapped descent stage on four
 * splayed legs, a white cabin with a hatch and a porch, an orange nose and a tall antenna with
 * the pad's blinking beacon. The landmark of the landing pad, about 12.4 m to the beacon.
 *
 * Built in its own space: origin on the ground under the engine, hatch facing -Z.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { glow } from '../../materials';
import { HALF_PI, TAU, hdr, type Sculpt, type V3 } from './sculpt';

export const LANDER = {
  /** Radius of the circle the foot pads stand on. */
  footRadius: 3.3,
  /** Outer radius of the descent stage (what the rover bumps into). */
  bodyRadius: 2.3,
  /** Height of the beacon lamp. */
  beaconY: 12.15,
  /** Where the hull stencil goes: centre height and distance from the axis of the cabin facet. */
  stencilY: 6.05,
  cabinApothem: 1.75 * Math.cos(Math.PI / 8),
} as const;

/** Legs stand on the diagonals, so the hatch and its ladder have the front to themselves. */
export const LEG_ANGLES: readonly number[] = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];

export function sculptLander(solid: Sculpt, lamps: Sculpt, color: string, detail: number): void {
  const C = PALETTE;
  const rich = detail >= 0.6;
  const sides = 8;
  const around = (angle: number, r: number, y: number): V3 => [Math.sin(angle) * r, y, Math.cos(angle) * r];

  // Landing gear: a main strut with a foil-wrapped shock, two braces and a wide foot pad.
  for (const angle of LEG_ANGLES) {
    const foot = around(angle, LANDER.footRadius, 0.2);
    solid.cyl(0.62, 0.7, 0.16, 8, C.trim, { p: [foot[0], 0.08, foot[2]] });
    solid.cyl(0.4, 0.4, 0.1, 8, C.hullShade, { p: [foot[0], 0.2, foot[2]] });
    const knee = around(angle, 2.72, 1.35);
    solid.beam(foot, around(angle, 2.05, 2.75), 0.2, 0.2, C.hull);
    solid.beam(around(angle, 2.95, 0.86), knee, 0.3, 0.3, C.foil);
    for (const spread of [-0.34, 0.34]) solid.beam(foot, around(angle + spread, 2.1, 1.95), 0.1, 0.1, C.trimLight);
    lamps.box(0.16, 0.16, 0.16, hdr(color, 1.7), { p: around(angle, 2.6, 1.72) });
  }

  // Engine: a dark bell under the stage, with its throat showing.
  // (A lathe profile running inwards and upwards faces out; outwards and downwards faces in.)
  solid.lathe([[1.08, 0.5], [0.72, 1.25], [0.55, 1.8]], 10, C.trim);
  solid.lathe([[0.5, 1.75], [0.66, 1.22], [1.0, 0.52]], 10, C.crater);
  solid.cyl(0.62, 0.62, 0.18, 10, C.trimLight, { p: [0, 1.84, 0] });

  // Descent stage: an eight-sided drum in gold foil with equipment bays and propellant spheres.
  const R = LANDER.bodyRadius;
  const apothem = R * Math.cos(Math.PI / sides);
  solid.cyl(R - 0.1, R - 0.35, 0.3, sides, C.trim, { p: [0, 1.85, 0] });
  solid.cyl(R, R, 1.5, sides, C.foil, { p: [0, 2.75, 0] });
  solid.cyl(R + 0.06, R + 0.06, 0.14, sides, C.trim, { p: [0, 2.07, 0] });
  solid.cyl(R + 0.1, R + 0.1, 0.16, sides, C.trim, { p: [0, 3.58, 0] });
  for (let i = 0; i < 4; i++) {
    const angle = (i * TAU) / 4;
    // Bays on the facets between the legs (the front one is the cargo door).
    solid.box(1.15, 0.95, 0.1, i === 2 ? color : C.hullShade, { p: around(angle, apothem + 0.03, 2.78), r: [0, angle, 0] });
    solid.box(1.27, 0.1, 0.14, C.trim, { p: around(angle, apothem + 0.04, 3.3), r: [0, angle, 0] });
    lamps.box(0.3, 0.07, 0.05, hdr(C.accent2, 1.6), { p: around(angle, apothem + 0.1, 3.08), r: [0, angle, 0] });
    if (rich) solid.ball(0.5, 8, 5, C.hull, { p: around(angle + Math.PI / 4, apothem + 0.02, 2.62) });
  }

  // Deck, cabin, shoulder, nose.
  const Rc = 1.75;
  const cabin = LANDER.cabinApothem;
  solid.cyl(R - 0.25, R + 0.02, 0.12, sides, C.hullShade, { p: [0, 3.72, 0] });
  solid.cyl(Rc, Rc, 3.0, sides, C.hull, { p: [0, 5.28, 0] });
  solid.cyl(Rc + 0.04, Rc + 0.04, 0.16, sides, C.trim, { p: [0, 3.95, 0] });
  solid.cyl(Rc + 0.03, Rc + 0.03, 0.5, sides, color, { p: [0, 6.72, 0] });
  solid.cyl(Rc + 0.05, Rc + 0.05, 0.1, sides, C.trim, { p: [0, 6.42, 0] });
  solid.cyl(1.15, Rc, 0.9, sides, C.hullShade, { p: [0, 7.42, 0] });
  solid.cyl(1.15, 1.15, 0.95, sides, C.hull, { p: [0, 8.34, 0] });
  solid.cyl(1.2, 1.2, 0.12, sides, C.trim, { p: [0, 7.93, 0] });
  solid.cyl(0.5, 1.15, 0.85, sides, color, { p: [0, 9.24, 0] });
  solid.cyl(0.56, 0.56, 0.2, sides, C.trim, { p: [0, 9.76, 0] });
  solid.cyl(0.36, 0.42, 0.14, sides, C.hullShade, { p: [0, 9.93, 0] });

  if (rich) {
    // Service spines follow the cabin seams. Keep the hatch, windows and stencil clear.
    for (let i = 0; i < sides; i++) {
      const angle = ((i + 0.5) * TAU) / sides;
      solid.push({ r: [0, angle, 0] });
      solid.box(0.1, 2.3, 0.09, C.trimLight, { p: [0, 5.19, Rc] });
      for (const y of [4.21, 5.81, 6.23]) {
        solid.box(0.18, 0.1, 0.13, C.hullShade, { p: [0, y, Rc + 0.008] });
      }
      // Paired fuel pipes with a union at the shoulder, terminating below the nose.
      if (i % 2 === 0) {
        for (const x of [-0.09, 0.09]) {
          solid.beam([x, 6.95, 1.78], [x, 7.91, 1.17], 0.085, 0.085, C.trimLight);
          solid.cyl(0.05, 0.05, 0.81, 6, C.foil, { p: [x, 8.35, 1.17] });
        }
        solid.box(0.36, 0.16, 0.18, C.trim, { p: [0, 8.14, 1.17] });
      }
      solid.pop();
    }
  }

  // Antenna mast with a cross-arm; the beacon itself is a separate, animated mesh.
  solid.cyl(0.045, 0.08, 2.1, 6, C.trimLight, { p: [0, 11.02, 0] });
  solid.box(1.1, 0.05, 0.05, C.trimLight, { p: [0, 10.9, 0] });
  for (const side of [-1, 1]) solid.cyl(0.012, 0.025, 0.9, 4, C.trim, { p: [side * 0.55, 11.33, 0] });
  solid.cyl(0.12, 0.12, 0.1, 6, C.trim, { p: [0, LANDER.beaconY - 0.2, 0] });

  // Hatch, porch and ladder on the front (-Z).
  const zf = -cabin;
  solid.box(1.2, 1.72, 0.14, C.trim, { p: [0, 4.72, zf - 0.03] });
  solid.box(0.9, 1.42, 0.1, color, { p: [0, 4.66, zf - 0.08] });
  solid.box(0.07, 0.3, 0.06, C.trim, { p: [-0.3, 4.6, zf - 0.15] });
  lamps.cyl(0.19, 0.19, 0.05, 8, hdr(C.glass, 1.25), { p: [0, 5.0, zf - 0.13], r: [HALF_PI, 0, 0] });
  lamps.box(0.56, 0.08, 0.05, hdr(C.accent2, 1.6), { p: [0, 5.72, zf - 0.05] });
  solid.box(1.5, 0.1, 1.05, C.trim, { p: [0, 3.86, zf - 0.5] });
  for (const side of [-1, 1]) {
    solid.beam([side * 0.7, 3.9, zf - 0.08], [side * 0.7, 4.75, zf - 0.08], 0.05, 0.05, C.trimLight);
    solid.beam([side * 0.7, 4.75, zf - 0.08], [side * 0.7, 4.75, zf - 0.98], 0.05, 0.05, C.trimLight);
    solid.beam([side * 0.7, 3.9, zf - 0.98], [side * 0.7, 4.75, zf - 0.98], 0.05, 0.05, C.trimLight);
    // Ladder rails from the porch down past the stage to the ground.
    solid.beam([side * 0.26, 3.9, zf - 1.0], [side * 0.26, 0.25, zf - 1.85], 0.06, 0.06, C.trimLight);
  }
  const rungs = rich ? 9 : 5;
  for (let i = 0; i < rungs; i++) {
    const t = (i + 0.5) / rungs;
    solid.box(0.52, 0.05, 0.05, C.trimLight, { p: [0, 3.9 - t * 3.65, zf - 1.0 - t * 0.85] });
  }

  // Windows round the cabin (not over the hatch) and thruster quads under the shoulder.
  for (let i = 0; i < sides; i++) {
    const angle = (i * TAU) / sides;
    if (i === sides / 2) continue;
    if (i % 2 === 1) {
      solid.box(0.92, 0.66, 0.1, C.trim, { p: around(angle, cabin, 5.25), r: [0, angle, 0] });
      lamps.box(0.72, 0.46, 0.08, hdr(C.glass, 1.25), { p: around(angle, cabin + 0.03, 5.25), r: [0, angle, 0] });
    } else if (rich) {
      solid.box(0.34, 0.3, 0.3, C.trim, { p: around(angle, cabin + 0.12, 6.1), r: [0, angle, 0] });
      solid.beam(around(angle, cabin + 0.24, 6.1), around(angle, cabin + 0.46, 6.1), 0.16, 0.16, C.trimLight);
    }
  }

  // A small fixed dish on a boom at the back, tipped up towards the sky.
  if (rich) {
    const boom: V3 = [1.25, 8.05, 1.45];
    solid.beam([0.6, 7.7, 0.7], boom, 0.08, 0.08, C.trimLight);
    const tilt: V3 = [0.9, 0, -0.3];
    solid.lathe([[0.001, 0], [0.3, 0.04], [0.56, 0.16], [0.72, 0.34]], 10, C.hull, { p: boom, r: tilt });
    solid.lathe([[0.001, 0.02], [0.3, 0.06], [0.56, 0.18], [0.72, 0.36]], 10, C.hullShade, { p: boom, r: tilt }, true);
    lamps.ball(0.07, 6, 4, hdr(C.accent2, 1.7), { p: [boom[0] + 0.18, boom[1] + 0.35, boom[2] + 0.45] });
  }
}

export interface LanderBeacon {
  object: THREE.Group;
  /** A few seconds of rapid flashing (the welcome beacon's salute). */
  salute(): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/** The blinking lamp on the antenna: a double flash every few seconds, with a soft halo. */
export function makeLanderBeacon(color: string, reducedMotion: boolean): LanderBeacon {
  const geometry = new THREE.SphereGeometry(0.2, 8, 5);
  const material = glow(color, 1).clone();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  if (g) {
    const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 64, 64);
  }
  const haloMap = new THREE.CanvasTexture(canvas);
  const flare = new THREE.SpriteMaterial({
    map: haloMap,
    color,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(flare);
  const object = new THREE.Group();
  object.name = 'lander-beacon';
  object.position.y = LANDER.beaconY;
  object.add(new THREE.Mesh(geometry, material), sprite);

  const tint = new THREE.Color(color);
  const setLevel = (level: number): void => {
    material.color.copy(tint).multiplyScalar(0.4 + level * 2.6);
    flare.opacity = 0.14 + level * 0.7;
    sprite.scale.setScalar(1.3 + level * 3);
  };
  setLevel(0.4);
  let saluting = 0;
  return {
    object,
    salute() {
      saluting = 2.4;
    },
    update(dt, elapsed) {
      saluting = Math.max(0, saluting - dt);
      if (reducedMotion) {
        setLevel(saluting > 0 ? 0.9 : 0.45 + 0.2 * Math.sin(elapsed * 0.8));
        return;
      }
      if (saluting > 0) {
        setLevel((saluting * 5) % 1 < 0.5 ? 1 : 0.1);
        return;
      }
      const t = (elapsed % 2.8) / 2.8;
      setLevel(t < 0.05 || (t > 0.11 && t < 0.16) ? 1 : 0);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      flare.dispose();
      haloMap.dispose();
    },
  };
}
