/**
 * The rocket's three sections as geometry: a stout white stack on four engine pods.
 *
 *   bay    the cargo bay you drive into through a portal on the +Z side, the four engine pods on
 *          the diagonals and the legs that fold out of them
 *   tanks  the long plain middle: bands, raceways, a chequered collar
 *   nose   the cabin with its ring of windows, the shoulder and the orange nose with its beacon
 *
 * Each is sculpted in its own space (origin at the centre of its base) into one painted
 * geometry and one of lamps; the bay's moving parts (ramp, shutter, legs) are separate. The
 * geometry is built once per detail level and shared by the rocket and by every loose copy of
 * a section, so a copy set down on the stack cannot be told from the stack.
 */
import * as THREE from 'three';
import { PALETTE, ROCKET, type RocketStageId } from '../../config';
import { KIT_COLORS as C, Sculpt } from '../props';
import {
  APOTHEM,
  BAY,
  HALF_PI,
  LAMP,
  Lamps,
  POD_ANGLES,
  R,
  SIDES,
  STEP,
  TAU,
  WORK_LIGHT,
  around,
  band,
  cap,
  plate,
  rocketLod,
  shell,
  type V3,
} from './shared';

export interface SectionGeometry {
  body: THREE.BufferGeometry;
  lamps: THREE.BufferGeometry;
  /** The lights that blink, sculpted white: the nose's beacon. */
  strobe?: THREE.BufferGeometry;
  /** Bay only. */
  ramp?: THREE.BufferGeometry;
  rampLamps?: THREE.BufferGeometry;
  door?: THREE.BufferGeometry;
  /** One leg's fixed sleeve and its sliding rod with the foot, both hanging from the hinge. */
  legSleeve?: THREE.BufferGeometry;
  legRod?: THREE.BufferGeometry;
}

const cache = new Map<string, SectionGeometry>();

/** The shared geometry of one section at the current detail level. */
export function sectionGeometry(id: RocketStageId): SectionGeometry {
  const key = `${id}@${rocketLod()}`;
  let found = cache.get(key);
  if (!found) {
    const rich = rocketLod() >= 1;
    found = id === 'bay' ? sculptBay(rich) : id === 'tanks' ? sculptTanks(rich) : sculptNose(rich);
    cache.set(key, found);
  }
  return found;
}

/** Release the shared geometry. Safe at any time: whatever still shows is uploaded again. */
export function disposeSectionGeometry(): void {
  for (const set of cache.values()) for (const geometry of Object.values(set)) geometry?.dispose();
  cache.clear();
}

const JOINT = R + 0.07;

/**
 * Where two sections meet, each carries half of the joint: a trim ring that ends exactly on
 * the seam, closed by a plate so that a section standing or hanging by itself is solid.
 */
function joint(s: Sculpt, y: number, below: boolean): void {
  if (below) band(s, y - 0.22, y, C.trim, JOINT);
  else band(s, y, y + 0.22, C.trim, JOINT);
  cap(s, JOINT, y, C.trim, below);
}

/** The collar and latches on the deck a section offers the next one: they vanish inside it once it is set down. */
function dockingDeck(s: Sculpt, y: number): void {
  s.cyl(2.2, 2.3, 0.1, SIDES, C.shade, { p: [0, y + 0.05, 0] });
  for (let i = 0; i < 8; i++) s.box(0.5, 0.12, 0.3, C.orange, { p: around(i * (TAU / 8), 2.72, y + 0.06), r: [0, i * (TAU / 8), 0] });
}

/* --------------------------------------------------------------------- bay */

function sculptBay(rich: boolean): SectionGeometry {
  const s = new Sculpt();
  const l = new Lamps();
  const H = ROCKET.stages[0].height;
  const { bottom, floor, ceiling, door, portal, pod, nozzle, leg } = BAY;
  const facets = BAY.doorFacets;

  // Hull: open on the +Z side up to the top of the portal, whole above it.
  shell(s, R, bottom, portal.top, C.hull, facets);
  band(s, portal.top, H, C.hull);
  cap(s, R, bottom, C.trim, false);
  band(s, bottom, 0.66, C.trim, R + 0.07);
  band(s, portal.top + 0.04, portal.top + 0.2, C.trim, R + 0.06);
  band(s, 4.55, 5.35, C.orange, R + 0.03);
  band(s, 5.35, 5.47, C.trim, R + 0.05);
  joint(s, H, true);

  // The deck the next section sits on: seen only while the stack is unfinished.
  dockingDeck(s, H);

  // The portal: two cheeks, a lintel and a sill standing proud of the hull, flat-fronted.
  const depth = portal.front - portal.back;
  const midZ = (portal.front + portal.back) / 2;
  const cheek = portal.halfWidth - door.halfWidth;
  for (const side of [-1, 1]) {
    s.box(cheek, portal.top - bottom, depth, C.orange, { p: [side * (door.halfWidth + cheek / 2), (portal.top + bottom) / 2, midZ] });
    // Hazard blocks down the face of each cheek.
    for (let i = 0; i < 4; i++) {
      s.box(cheek + 0.02, 0.36, 0.04, C.trim, { p: [side * (door.halfWidth + cheek / 2), 1.05 + i * 0.72, portal.front + 0.005] });
    }
  }
  s.box(portal.halfWidth * 2, portal.top - door.top, depth, C.trim, { p: [0, (portal.top + door.top) / 2, midZ] });
  s.box(portal.halfWidth * 2, floor - bottom, portal.front - 2.55, C.trim, { p: [0, (floor + bottom) / 2, (portal.front + 2.55) / 2] });
  l.of(C.teal, 1.7).box(2.5, 0.1, 0.05, LAMP, { p: [0, (portal.top + door.top) / 2, portal.front + 0.02] });
  for (const side of [-1, 1]) l.of(C.yellow, 1.8).box(0.12, 0.12, 0.06, LAMP, { p: [side * 1.78, portal.top - 0.2, portal.front + 0.02] });

  // Inside: a dark floor with guide lines, and walls and ceiling that are never in the dark.
  const inner = R - 0.07;
  cap(s, inner, floor - 0.004, C.floor, true);
  shell(l.of(C.shade, 0.5), inner, floor, ceiling, LAMP, facets, true);
  cap(l.of(C.shade, 0.42), inner, ceiling, LAMP, false);
  shell(l.of(C.teal, 1.5), inner - 0.02, ceiling - 0.5, ceiling - 0.38, LAMP, facets, true);
  shell(l.of(C.orange, 0.9), inner - 0.02, floor + 0.02, floor + 0.3, LAMP, facets, true);
  for (const z of [-1.3, 0.9]) l.of(WORK_LIGHT, 1.5).box(2.6, 0.05, 0.3, LAMP, { p: [0, ceiling - 0.03, z] });
  for (const side of [-1, 1]) l.of(C.yellow, 1.25).box(0.1, 0.02, 4.6, LAMP, { p: [side * 1.15, floor + 0.012, 0.15] });
  l.of(C.teal, 1.3).sector(1.34, 1.46, 0, TAU, LAMP, floor + 0.012);
  if (rich) {
    // Lockers and a tie-down rail along the back wall.
    for (const x of [-1.5, 0, 1.5]) s.box(1.1, 1.5, 0.5, x === 0 ? C.orange : C.shade, { p: [x, floor + 0.75, -2.45] });
    s.box(4.4, 0.08, 0.08, C.trimLight, { p: [0, floor + 1.9, -2.6] });
  }

  // Engine pods on the diagonals: a foil-wrapped drum on a pylon, a bell underneath.
  for (const a of POD_ANGLES) {
    const at = (y: number): V3 => around(a, pod.ring, y);
    const turn: V3 = [0, a, 0];
    s.box(1.1, 3.3, 1.2, C.shade, { p: around(a, pod.ring - 0.75, 3.55), r: turn });
    s.cyl(pod.radius, pod.radius - 0.13, 0.3, 8, C.trim, { p: at(pod.bottom + 0.15), r: turn });
    s.cyl(pod.radius, pod.radius, pod.top - pod.bottom - 0.3, 8, C.hull, { p: at((pod.top + pod.bottom + 0.3) / 2), r: turn });
    s.cyl(pod.radius + 0.03, pod.radius + 0.03, 1.05, 8, C.foil, { p: at(pod.bottom + 0.85), r: turn });
    s.cyl(pod.radius + 0.05, pod.radius + 0.05, 0.14, 8, C.trim, { p: at(pod.bottom + 1.45), r: turn });
    s.cyl(pod.radius + 0.05, pod.radius + 0.05, 0.14, 8, C.trim, { p: at(pod.top - 0.07), r: turn });
    s.cyl(0.28, pod.radius, 1.2, 8, C.orange, { p: at(pod.top + 0.6), r: turn });
    s.cyl(0.1, 0.28, pod.tip - pod.top - 1.2, 8, C.trim, { p: at((pod.tip + pod.top + 1.2) / 2), r: turn });
    // The bell: outside, then the throat seen from below.
    s.lathe([[nozzle.radius, nozzle.y], [0.62, 1.02], [0.46, 1.3], [0.42, 1.5]], 10, C.trim, { p: at(0) });
    s.lathe([[0.38, 1.46], [0.56, 1.02], [nozzle.radius - 0.05, nozzle.y + 0.02]], 10, PALETTE.crater, { p: at(0) });
    // Hinge bracket for the leg, and a marker lamp on the shoulder.
    s.box(0.7, 0.5, 0.36, C.trim, { p: around(a, leg.hingeRing - 0.12, leg.hingeY), r: turn });
    l.of(C.teal, 1.7).box(0.36, 0.1, 0.06, LAMP, { p: around(a, pod.ring + pod.radius * Math.cos(Math.PI / 8) + 0.02, pod.top - 0.5), r: turn });
  }

  // Service panels and their status lights on the sides and the back.
  for (const i of [4, 8, 12]) {
    plate(s, i, 6.55, 1.0, 1.25, 0.08, C.shade);
    plate(l.of(C.teal, 1.6), i, 7.36, 0.6, 0.07, 0.05, LAMP);
    if (rich) {
      plate(s, i, 2.1, 0.9, 1.5, 0.07, C.shade);
      plate(s, i, 2.1, 0.5, 0.2, 0.12, C.trim);
    }
  }
  if (rich) {
    // Thruster blocks on the quarters, above the pods' pylons.
    for (const i of [2, 6, 10, 14]) {
      plate(s, i, 7.05, 0.5, 0.42, 0.26, C.trim);
      plate(s, i, 7.05, 0.2, 0.2, 0.42, C.trimLight);
    }
  }

  const body = s.build();
  const lamps = l.build();

  // The ramp, hanging from its hinge (the X axis): it runs up +Y when raised, deck towards -Z.
  const { length, halfWidth, thickness } = BAY.ramp;
  const ramp = new Sculpt();
  const rampLamps = new Lamps();
  ramp.box(halfWidth * 2, length, 0.04, C.trim, { p: [0, length / 2, 0.02] });
  ramp.box(halfWidth * 2, length, thickness - 0.04, C.hull, { p: [0, length / 2, 0.04 + (thickness - 0.04) / 2] });
  ramp.cyl(0.09, 0.09, halfWidth * 2 + 0.2, 8, C.trim, { p: [0, 0, thickness / 2], r: [0, 0, HALF_PI] });
  const cleats = rich ? 8 : 5;
  for (let i = 0; i < cleats; i++) {
    ramp.box(halfWidth * 2 - 0.6, 0.07, 0.03, C.trimLight, { p: [0, 0.3 + (i * (length - 0.6)) / (cleats - 1), -0.014] });
  }
  for (const side of [-1, 1]) {
    ramp.box(0.12, length, 0.16, C.orange, { p: [side * (halfWidth - 0.1), length / 2, -0.06] });
    rampLamps.of(C.teal, 1.7).box(0.05, length - 0.3, 0.03, LAMP, { p: [side * (halfWidth - 0.1), length / 2, -0.15] });
    // The mark on the hatch: a chevron pointing the way it opens.
    ramp.beam([side * 1.0, 2.05, thickness + 0.01], [0, 1.1, thickness + 0.01], 0.26, 0.04, C.orange);
    ramp.beam([side * 1.0, 1.45, thickness + 0.01], [0, 0.5, thickness + 0.01], 0.26, 0.04, C.trim);
  }
  ramp.box(halfWidth * 2 - 0.3, 0.12, 0.04, C.trim, { p: [0, length - 0.12, thickness + 0.01] });

  // The shutter at the inner end of the portal: slats, standing on its bottom edge.
  const shutter = new Sculpt();
  const doorHeight = door.top - floor;
  const slats = 6;
  for (let i = 0; i < slats; i++) {
    const h = doorHeight / slats;
    shutter.box(door.halfWidth * 2, h - 0.03, 0.1, i % 2 === 0 ? C.hull : C.shade, { p: [0, (i + 0.5) * h, 0] });
  }
  shutter.box(door.halfWidth * 2, 0.2, 0.14, C.orange, { p: [0, 0.1, 0] });
  shutter.box(1.3, 0.36, 0.13, C.trim, { p: [0, doorHeight * 0.62, 0.01] });
  shutter.box(1.1, 0.2, 0.14, C.glass, { p: [0, doorHeight * 0.62, 0.012] });

  // One leg, hanging straight down from its hinge; local +Z is outwards from the rocket.
  const sleeve = new Sculpt();
  sleeve.cyl(0.17, 0.17, 0.62, 8, C.trim, { p: [0, 0, 0], r: [0, 0, HALF_PI] });
  sleeve.box(0.36, leg.sleeve, 0.32, C.hull, { p: [0, -leg.sleeve / 2, 0] });
  sleeve.box(0.44, 0.7, 0.4, C.foil, { p: [0, -0.62, 0] });
  sleeve.box(0.44, 0.2, 0.4, C.trim, { p: [0, -leg.sleeve + 0.1, 0] });
  sleeve.prism([[0, -0.95], [0.16, -1.25], [0.16, -2.0], [0, -leg.sleeve + 0.25]], 0.12, C.trimLight, { p: [0, 0, 0.16], r: [0, -HALF_PI, 0] });
  const rod = new Sculpt();
  rod.box(0.22, leg.sleeve - 0.3, 0.2, C.trimLight, { p: [0, -(leg.sleeve + 0.3) / 2, 0] });
  // The foot is tipped so that it lies flat once the leg has swung out.
  rod.push({ p: [0, -leg.sleeve, 0], r: [leg.deploy, 0, 0] });
  rod.cyl(leg.padRadius - 0.07, leg.padRadius, leg.padHeight, 8, C.trim, {});
  rod.cyl(0.4, 0.4, 0.1, 8, C.shade, { p: [0, leg.padHeight / 2 + 0.04, 0] });
  rod.ball(0.2, 8, 5, C.trimLight, { p: [0, leg.padHeight / 2 + 0.12, 0] });
  rod.pop();

  return {
    body,
    lamps,
    ramp: ramp.build(),
    rampLamps: rampLamps.build(),
    door: shutter.build(),
    legSleeve: sleeve.build(),
    legRod: rod.build(),
  };
}

/* ------------------------------------------------------------------- tanks */

function sculptTanks(rich: boolean): SectionGeometry {
  const s = new Sculpt();
  const l = new Lamps();
  const H = ROCKET.stages[1].height;

  band(s, 0, H, C.hull);
  joint(s, 0, false);
  joint(s, H, true);
  dockingDeck(s, H);

  // Bands: a grey foot, the tank seams, the orange belt and a chequered collar under the cabin.
  band(s, 0.22, 1.0, C.shade, R + 0.02);
  band(s, 3.7, 3.82, C.trim, R + 0.04);
  band(s, 6.6, 6.72, C.trim, R + 0.04);
  band(s, 7.5, 8.7, C.orange, R + 0.03);
  band(s, 8.7, 8.82, C.trim, R + 0.05);
  shell(s, R + 0.03, 9.5, 10.3, (i) => (i % 2 === 0 ? C.trim : null));
  band(s, 10.3, 10.42, C.trim, R + 0.05);

  // Raceways down both flanks, a stripe down the front.
  for (const i of [4, 12]) {
    plate(s, i, 5.45, 0.42, 9.4, 0.18, C.trimLight);
    for (const y of [1.4, 4.6, 7.2, 9.9]) plate(s, i, y, 0.56, 0.16, 0.22, C.trim);
  }
  plate(s, 0, 4.3, 0.42, 5.2, 0.05, C.orange);
  plate(s, 0, 1.35, 0.42, 0.3, 0.05, C.trim);
  plate(s, 8, 4.3, 0.42, 5.2, 0.05, C.shade);

  // Running lights: tall teal bars on the quarters, short ones under the collar.
  for (const i of [2, 6, 10, 14]) {
    plate(l.of(C.teal, 1.7), i, 5.2, 0.12, 2.3, 0.06, LAMP);
    plate(s, i, 5.2, 0.3, 2.6, 0.04, C.trim);
    if (rich) {
      plate(s, i, 10.62, 0.5, 0.3, 0.24, C.trim);
      plate(s, i, 10.62, 0.2, 0.16, 0.4, C.trimLight);
    }
  }
  for (const i of [1, 15, 7, 9]) plate(l.of(C.yellow, 1.7), i, 9.2, 0.5, 0.08, 0.05, LAMP);

  return { body: s.build(), lamps: l.build() };
}

/* -------------------------------------------------------------------- nose */

/** Height of the beacon lamp above the base of the nose section. */
export const NOSE_BEACON_Y = ROCKET.stages[2].height - 0.16;

function sculptNose(rich: boolean): SectionGeometry {
  const s = new Sculpt();
  const l = new Lamps();
  const H = ROCKET.stages[2].height;

  // Cabin.
  band(s, 0, 4.4, C.hull);
  joint(s, 0, false);
  band(s, 0.9, 1.02, C.trim, R + 0.04);
  band(s, 3.55, 4.25, C.orange, R + 0.03);
  band(s, 4.25, 4.45, C.trim, R + 0.06);
  // Windows all round; the wide one in front, a hatch facing the tower's arm on the -X side.
  for (let i = 0; i < SIDES; i++) {
    if (i === 12) {
      plate(s, i, 2.0, 1.02, 1.9, 0.07, C.trim);
      plate(s, i, 2.0, 0.8, 1.66, 0.1, C.orange);
      plate(l.of(C.glass, 1.25), i, 2.45, 0.34, 0.34, 0.13, LAMP);
      plate(l.of(C.teal, 1.7), i, 3.12, 0.7, 0.07, 0.05, LAMP);
      continue;
    }
    const front = i === 0;
    if (i % 2 === 1 && !front) continue;
    const w = front ? 1.0 : 0.76;
    const h = front ? 0.86 : 0.6;
    plate(s, i, 2.35, w + 0.18, h + 0.18, 0.07, C.trim);
    plate(l.of(C.glass, 1.25), i, 2.35, w, h, 0.1, LAMP);
  }
  shell(l.of(C.teal, 1.6), R + 0.065, 4.3, 4.38, LAMP);

  // Shoulder, cone and tip.
  band(s, 4.45, 7.4, C.hull, R, 2.25);
  band(s, 7.4, 7.56, C.trim, 2.3, 2.24);
  band(s, 7.56, 9.9, C.hull, 2.22, 1.15);
  band(s, 9.9, 11.0, C.orange, 1.15, 0.42);
  band(s, 11.0, 11.4, C.trim, 0.42, 0.14);
  s.cyl(0.14, 0.14, 0.02, SIDES, C.trim, { p: [0, 11.4, 0] });
  s.cyl(0.035, 0.06, H - 0.22 - 11.4, 6, C.trimLight, { p: [0, (H - 0.22 + 11.4) / 2, 0] });
  // Four strakes down the shoulder give the nose an edge to catch the light.
  for (let q = 0; q < 4; q++) {
    // Sculpted facing +Z and turned into place, so the blade stands square to the hull.
    s.push({ r: [0, Math.PI / 4 + q * HALF_PI, 0] });
    s.beam([0, 4.5, R - 0.02], [0, 7.35, 2.3], 0.16, 0.5, C.shade);
    if (rich) s.beam([0, 7.6, 2.24], [0, 9.85, 1.2], 0.12, 0.3, C.shade);
    s.pop();
  }
  if (rich) {
    // A small dish on the back of the shoulder.
    const boom = around(Math.PI, 3.0, 6.3);
    s.beam(around(Math.PI, 2.5, 6.0), boom, 0.1, 0.1, C.trimLight);
    s.lathe([[0.001, 0], [0.3, 0.05], [0.6, 0.2]], 10, C.hull, { p: boom, r: [-0.9, 0, 0] });
    s.lathe([[0.001, 0.02], [0.3, 0.07], [0.6, 0.22]], 10, C.shade, { p: boom, r: [-0.9, 0, 0] }, true);
  }

  const strobe = new Sculpt();
  strobe.ball(0.16, 8, 5, LAMP, { p: [0, NOSE_BEACON_Y, 0] });
  for (const side of [-1, 1]) strobe.box(0.1, 0.2, 0.3, LAMP, { p: [side * (APOTHEM + 0.07), 4.0, 0] });

  return { body: s.build(), lamps: l.build(), strobe: strobe.build() };
}
