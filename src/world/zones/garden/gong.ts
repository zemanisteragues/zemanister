/**
 * The great gong at the end of the avenue. The rover rings it by driving into it: a deep note,
 * a shiver of the disc and a ring of light. The frame is a wall as far as physics is concerned;
 * the ringing is decided here from how fast the rover comes at it.
 */
import * as THREE from 'three';
import { holo } from '../../materials';
import { KIT_COLORS as C, Sculpt, painted } from '../../props';
import { AVENUE, GONG_AT, VIOLET, headingOf } from './layout';
import type { Garden, Instrument } from './shared';

export interface Gong extends Instrument {
  /** Ring it by hand; `strength` 0 … 1. */
  ring(strength: number): void;
  readonly rings: number;
  readonly spot: { x: number; z: number };
}

const HALF_PI = Math.PI / 2;
const RADIUS = 1.75;
const CENTRE_Y = 2.3;
const POST = 2.9;
const TOP = 5.2;
/** Half thickness of the wall the rover runs into. */
const WALL = 0.3;
/** The rover's centre is about 1.8 m from the gong's plane when its nose touches; ring a moment before. */
const TOUCH = 2.1;
/** Long enough that a rover bouncing off the frame does not ring it twice. */
const COOLDOWN = 1.2;

export function buildGong(g: Garden): Gong {
  const spot = AVENUE.point(GONG_AT);
  // The face looks back down the avenue, at whoever is coming.
  const nx = -AVENUE.ux;
  const nz = -AVENUE.uz;
  const heading = headingOf(nx, nz);
  const sides = g.rich ? 20 : 14;

  const s = g.statics.paint;
  s.push({ p: [spot.x, g.y, spot.z], r: [0, heading, 0] });
  for (const side of [-1, 1]) {
    const x = side * POST;
    s.box(0.84, 0.3, 0.84, C.trim, { p: [x, 0.15, 0] });
    s.box(0.34, TOP - 0.3, 0.34, C.hull, { p: [x, 0.3 + (TOP - 0.3) / 2, 0] });
    s.box(0.4, 0.3, 0.4, VIOLET, { p: [x, 1.5, 0] });
    s.box(0.4, 0.08, 0.4, C.trim, { p: [x, 1.69, 0] });
    // Cords from the beam down to the rim.
    s.beam([side * 0.95, TOP - 0.1, 0], [side * 0.95, CENTRE_Y + Math.sqrt(RADIUS * RADIUS - 0.95 * 0.95), 0], 0.05, 0.05, C.trim);
  }
  s.box(POST * 2 + 1.2, 0.36, 0.46, C.hull, { p: [0, TOP + 0.18, 0] });
  s.box(POST * 2 + 0.6, 0.1, 0.52, C.trim, { p: [0, TOP + 0.41, 0] });
  for (const side of [-1, 1]) s.box(0.3, 0.5, 0.52, C.trim, { p: [side * (POST + 0.6), TOP + 0.18, 0] });
  // The sill the rover's nose meets: as deep as the wall behind it.
  s.box(POST * 2 - 0.34, 0.42, WALL * 2, C.trim, { p: [0, 0.21, 0] });
  s.box(POST * 2 - 0.34, 0.05, WALL * 2 + 0.04, VIOLET, { p: [0, 0.445, 0] });
  s.pop();
  g.solidBox(spot.x, g.y + (TOP + 0.4) / 2, spot.z, POST + 0.2, (TOP + 0.4) / 2, WALL, heading);

  // The disc hangs in its own group so it can shiver.
  const holder = new THREE.Group();
  holder.position.set(spot.x, g.y + CENTRE_Y, spot.z);
  holder.rotation.y = heading;
  const disc = new THREE.Group();
  const lie = [HALF_PI, 0, 0] as const;
  const plateGeometry = new Sculpt()
    .cyl(RADIUS, RADIUS, 0.1, sides, C.foil, { r: lie })
    .torus(RADIUS, 0.1, 5, sides, C.trim)
    .cyl(1.18, 1.18, 0.15, sides, C.yellow, { r: lie })
    .cyl(1.05, 1.05, 0.17, sides, C.foil, { r: lie })
    .cyl(0.5, 0.66, 0.42, sides, C.trim, { r: lie })
    .build();
  const plate = painted(plateGeometry);
  const lampGeometry = new Sculpt()
    .cyl(0.32, 0.32, 0.46, sides, '#ffffff', { r: lie })
    .torus(1.42, 0.045, 4, sides, '#ffffff', { p: [0, 0, 0.09] })
    .torus(1.42, 0.045, 4, sides, '#ffffff', { p: [0, 0, -0.09] })
    .build();
  const lampMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const lampTint = new THREE.Color(VIOLET);
  lampMaterial.color.copy(lampTint).multiplyScalar(1.3);
  disc.add(plate, new THREE.Mesh(lampGeometry, lampMaterial));

  const waveGeometry = new THREE.RingGeometry(0.92, 1, 40, 1);
  const waveMaterial = holo(VIOLET, 1).clone();
  const wave = new THREE.Mesh(waveGeometry, waveMaterial);
  wave.visible = false;
  holder.add(disc, wave);
  g.group.add(holder);

  /** Seconds since the last ring; Infinity when it has died away. */
  let age = Infinity;
  let power = 0;
  let cooldown = 0;
  let armed = true;
  let rings = 0;

  const ring = (strength: number): void => {
    power = THREE.MathUtils.clamp(strength, 0.2, 1);
    age = 0;
    rings++;
    g.note(0, 'bass', { volume: 0.45 + 0.3 * power, duration: 3.6 });
    g.note(5, 'bass', { volume: 0.24 + 0.2 * power, duration: 2.8, delay: 0.03 });
    // Those two are felt on big speakers and all but lost on a phone's: the same note one and
    // two octaves up, quietly, is the gong a small speaker can play.
    g.note(10, 'bass', { volume: 0.14 + 0.12 * power, duration: 2.6, delay: 0.03 });
    g.note(15, 'bass', { volume: 0.08 + 0.06 * power, duration: 2.2, delay: 0.03 });
    g.note(10, 'pad', { volume: 0.3 * power, duration: 3.2, delay: 0.05 });
    g.ctx.cameraRig?.shake(0.2 * power);
  };

  return {
    spot,
    ring,
    get rings() {
      return rings;
    },
    fixedUpdate(dt, rover) {
      if (cooldown > 0) cooldown -= dt;
      const p = rover.position;
      const v = rover.velocity;
      const depth = (p.x - spot.x) * nx + (p.z - spot.z) * nz;
      const across = (p.x - spot.x) * -nz + (p.z - spot.z) * nx;
      // Speed towards the gong's plane, from either side.
      const closing = -(v.x * nx + v.z * nz) * Math.sign(depth);
      const touching = Math.abs(across) < POST + 0.6 && Math.abs(depth) < TOUCH && p.y - g.y < 3;
      if (closing < 0.3) armed = true;
      if (!touching || !armed || cooldown > 0 || closing < 1.2) return;
      armed = false;
      cooldown = COOLDOWN;
      ring((closing - 1) / 9);
    },
    update(dt) {
      if (age === Infinity) return;
      age += dt;
      const fade = Math.exp(-age / 1.3);
      if (!g.still) {
        disc.rotation.y = 0.1 * power * fade * Math.sin(age * 23);
        disc.rotation.x = 0.06 * power * fade * Math.sin(age * 17 + 1);
      }
      lampMaterial.color.copy(lampTint).multiplyScalar(1.3 + (g.still ? 0.7 : 1.5) * power * fade);
      const t = age / 1.1;
      wave.visible = t < 1;
      if (t < 1) {
        // With reduced motion the ring of light glows in place instead of racing outwards.
        wave.scale.setScalar(g.still ? RADIUS + 0.6 : RADIUS + 0.2 + (3.6 + 2.4 * power) * (1 - (1 - t) * (1 - t)));
        waveMaterial.opacity = (1 - t) * (g.still ? 0.45 : 0.85);
      }
      if (age > 6) {
        age = Infinity;
        disc.rotation.set(0, 0, 0);
        lampMaterial.color.copy(lampTint).multiplyScalar(1.3);
      }
    },
    dispose() {
      holder.removeFromParent();
      plateGeometry.dispose();
      lampGeometry.dispose();
      lampMaterial.dispose();
      waveGeometry.dispose();
      waveMaterial.dispose();
    },
  };
}
