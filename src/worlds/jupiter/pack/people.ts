/**
 * The Gasfarers and what they have built: who lives above Jupiter.
 *
 * Squat, wide beings in round diving suits who waddle, because everything here is heavy. They
 * farm the sky kelp for the gas in its bladders, and that gas holds up their decks and their
 * airships. Their homes are diving bells set down on the east deck; what stands between the
 * bells is their trade: racks of bladders drying, a pump, stacks of ballast, wide benches.
 *
 * Everything here is a kit-style prop (door or front towards -Z), built from the kit's paint
 * and glow, so a place built in the background draws with programs the world already has.
 */
import * as THREE from 'three';
import type { SpeciesDef } from '../../../world/life';
import { Sculpt, asProp, lit, painted } from '../../../world/props';
import { TONE } from './layout';

const TAU = Math.PI * 2;

/** The people of Jupiter. Copied from the kit's starting point and made heavier: wider, slower, with ballast on the belt. */
export const GASFARER: SpeciesDef = {
  id: 'jupiter:gasfarer',
  name: 'Gasfarers',
  size: 0.98,
  body: { shape: 'capsule', width: 1.24, depth: 1.06, patch: 0 },
  colors: { skin: '#e2903c', accent: '#4c3d30', limb: '#7c4f26', eye: '#fff1d0', pupil: '#2a2742', glow: '#ffe2a8' },
  // Whoever is inside looks out of the suit's one round window with both eyes.
  eyes: { count: 2, size: 0.085, height: 0.6, spread: 0.21 },
  limbs: { kind: 'legs', count: 2, length: 0.22, width: 0.2, splay: 0.26 },
  ornament: { kind: 'antenna', size: 0.22, glow: true, sway: 0.25 },
  gait: { kind: 'waddle', speed: 0.6 },
  manner: { react: 'wave', notice: 20 },
  extra(paint, _glow, { h, w, d, radiusAt }) {
    const front = -radiusAt(0.6) * (d / w);
    // The window's dark glass and its rim.
    paint.cyl(h * 0.25, h * 0.25, h * 0.03, 8, TONE.glass, { p: [0, h * 0.6, front * 0.975], r: [Math.PI / 2, 0, 0] });
    paint.torus(h * 0.27, h * 0.045, 4, 8, '#5a4630', { p: [0, h * 0.6, front * 0.96] });
    // The collar, and the air tank on the back.
    paint.torus(radiusAt(0.86) * 1.04, h * 0.05, 4, 8, TONE.brass, { p: [0, h * 0.86, 0], r: [Math.PI / 2, 0, 0], s: [1, d / w, 1] });
    paint.cyl(h * 0.16, h * 0.16, h * 0.5, 6, TONE.canvas, { p: [0, h * 0.5, d * 0.5] });
    // A belt of ballast: without it a Gasfarer would be the lightest thing on the deck.
    const waist = radiusAt(0.3);
    paint.torus(waist * 1.02, h * 0.04, 4, 8, '#4c3d30', { p: [0, h * 0.3, 0], r: [Math.PI / 2, 0, 0], s: [1, d / w, 1] });
    for (const a of [-0.9, -0.3, 0.3, 0.9]) {
      paint.box(h * 0.13, h * 0.15, h * 0.08, '#39404c', { p: [Math.sin(a) * waist * 1.04, h * 0.28, -Math.cos(a) * waist * 1.04 * (d / w)], r: [0, -a, 0] });
    }
  },
};

/**
 * A Gasfarer's home: a diving bell set down on short feet. Suit orange below a brass belt,
 * canvas above, a round hatch that glows from inside at the front, a porthole either side
 * and a valve on top.
 */
export function makeBell(opts: { radius?: number; variant?: number } = {}): THREE.Group {
  const R = opts.radius ?? 1.9;
  const variant = opts.variant ?? 0;
  const H = R * 1.42;
  const s = new Sculpt();
  const l = new Sculpt();
  // Three stub feet and a dark skirt: nothing solid lies in the deck's own floor.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    s.box(R * 0.3, 0.2, R * 0.3, TONE.hullDark, { p: [Math.sin(a) * R * 0.8, 0.1, Math.cos(a) * R * 0.8], r: [0, a, 0] });
  }
  s.cyl(R * 0.98, R * 1.02, 0.18, 10, TONE.hullDark, { p: [0, 0.27, 0] });
  // The bell: orange below the belt, canvas above, a paler crown.
  s.lathe([[R, 0.36], [R * 1.03, H * 0.3], [R * 0.99, H * 0.5]], 10, variant % 2 === 0 ? TONE.suit : '#c9772e');
  s.lathe([[R * 0.99, H * 0.5], [R * 0.86, H * 0.74], [R * 0.56, H * 0.92], [R * 0.2, H * 0.995], [0, H]], 10, TONE.canvas);
  s.torus(R * 1.0, R * 0.055, 4, 10, TONE.brass, { p: [0, H * 0.5, 0], r: [Math.PI / 2, 0, 0] });
  // The valve on top, and its wheel.
  s.cyl(R * 0.1, R * 0.13, R * 0.24, 6, TONE.hullDark, { p: [0, H + R * 0.1, 0] });
  s.torus(R * 0.2, R * 0.035, 4, 8, TONE.brass, { p: [0, H + R * 0.25, 0], r: [Math.PI / 2, 0, 0] });
  // The hatch: a round frame standing proud of the hull, its glass lit from the room behind.
  const doorR = R * 0.36;
  const dz = -R * 1.0;
  const doorY = 0.36 + doorR * 1.25;
  s.cyl(doorR * 1.28, doorR * 1.36, R * 0.3, 8, TONE.hullDark, { p: [0, doorY, dz + R * 0.06], r: [Math.PI / 2, 0, 0] });
  s.torus(doorR * 1.16, doorR * 0.17, 4, 8, TONE.brass, { p: [0, doorY, dz - R * 0.1] });
  l.cyl(doorR, doorR, 0.04, 8, '#ffffff', { p: [0, doorY, dz - R * 0.105], r: [Math.PI / 2, 0, 0] });
  // A step up to it.
  s.box(doorR * 2.2, 0.12, R * 0.3, TONE.hullDark, { p: [0, 0.1, dz - R * 0.22] });
  // Portholes either side.
  for (const side of [-1, 1]) {
    const a = side * 1.25;
    const px = Math.sin(a) * R * 1.0;
    const pz = -Math.cos(a) * R * 1.0;
    s.cyl(R * 0.17, R * 0.17, 0.12, 6, TONE.hullDark, { p: [px, H * 0.36, pz], r: [Math.PI / 2, 0, a] });
    l.cyl(R * 0.115, R * 0.115, 0.15, 6, '#ffffff', { p: [px, H * 0.36, pz], r: [Math.PI / 2, 0, a] });
  }
  const body = s.build();
  const glass = l.build();
  const group = new THREE.Group();
  group.name = 'jupiter-bell';
  group.add(painted(body), lit(glass, TONE.lamp, 1.5));
  // From 3 cm up, like every collider that stands on a deck.
  return asProp(group, 'jupiter-bell', [{ shape: 'cylinder', halfHeight: H / 2 - 0.02, radius: R, at: [0, H / 2 + 0.02, 0] }], { owned: [body, glass] });
}

/** A rack of kelp bladders hung up to cure: what a Gasfarer tends. */
export function makeBladderRack(variant = 0): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  for (const x of [-0.8, 0.8]) {
    s.beam([x, 0.03, -0.32], [x, 1.5, 0], 0.07, 0.07, TONE.hullDark);
    s.beam([x, 0.03, 0.32], [x, 1.5, 0], 0.07, 0.07, TONE.hullDark);
  }
  s.box(1.8, 0.07, 0.07, TONE.brass, { p: [0, 1.5, 0] });
  for (let i = 0; i < 5; i++) {
    const x = -0.62 + i * 0.31;
    const drop = 0.28 + 0.12 * ((i * 7 + variant * 3) % 3);
    s.box(0.02, drop, 0.02, TONE.canvasShade, { p: [x, 1.5 - drop / 2, 0] });
    l.ball(0.13 + 0.03 * ((i + variant) % 2), 6, 4, '#ffffff', { p: [x, 1.5 - drop - 0.14, 0], s: [1, 1.3, 1] });
  }
  const body = s.build();
  const glowing = l.build();
  const group = new THREE.Group();
  group.name = 'jupiter-bladder-rack';
  group.add(painted(body), lit(glowing, '#ffd89a', 1.35));
  return asProp(group, 'jupiter-bladder-rack', [{ shape: 'box', half: [0.9, 0.74, 0.34], at: [0, 0.78, 0] }], { owned: [body, glowing] });
}

/** A hand pump with its tank and a dial: what a Gasfarer mends. */
export function makePump(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  s.box(1.1, 0.1, 0.8, TONE.hullDark, { p: [0, 0.08, 0] });
  s.cyl(0.34, 0.34, 0.8, 8, TONE.suit, { p: [-0.2, 0.53, 0] });
  s.cyl(0.36, 0.36, 0.06, 8, TONE.brass, { p: [-0.2, 0.62, 0] });
  s.ball(0.34, 8, 3, TONE.suit, { p: [-0.2, 0.93, 0] }, 0, Math.PI / 2);
  s.cyl(0.07, 0.09, 1.0, 6, TONE.hullDark, { p: [0.34, 0.63, 0] });
  // The long handle, at rest.
  s.beam([0.34, 1.1, 0], [0.34, 1.34, -0.72], 0.06, 0.06, TONE.brass);
  s.box(0.2, 0.06, 0.06, TONE.canvas, { p: [0.34, 1.36, -0.74] });
  s.cyl(0.11, 0.11, 0.05, 8, TONE.canvas, { p: [-0.2, 0.74, -0.35], r: [Math.PI / 2, 0, 0] });
  l.box(0.02, 0.07, 0.02, '#ffffff', { p: [-0.18, 0.76, -0.385], r: [0, 0, -0.6] });
  const body = s.build();
  const needle = l.build();
  const group = new THREE.Group();
  group.name = 'jupiter-pump';
  group.add(painted(body), lit(needle, TONE.lamp, 1.5));
  return asProp(group, 'jupiter-pump', [{ shape: 'box', half: [0.55, 0.6, 0.4], at: [0, 0.63, 0] }], { owned: [body, needle] });
}

/** Ballast: flat blocks with a brass grip, stacked. What a Gasfarer carries about. */
export function makeBallast(variant = 0): THREE.Group {
  const s = new Sculpt();
  const stacks: readonly (readonly [number, number, number])[] = variant % 2 === 0 ? [[-0.3, 0, 3], [0.36, 0.08, 2]] : [[0, 0, 4], [0.62, -0.1, 1]];
  for (const [x, z, count] of stacks) {
    for (let i = 0; i < count; i++) {
      s.box(0.56, 0.16, 0.42, i % 2 === 0 ? '#39404c' : '#454d5a', { p: [x, 0.11 + i * 0.17, z], r: [0, (i * 0.13 + variant) % 0.3, 0] });
      s.box(0.2, 0.05, 0.06, TONE.brass, { p: [x, 0.2 + i * 0.17, z - 0.2] });
    }
  }
  const body = s.build();
  const group = new THREE.Group();
  group.name = 'jupiter-ballast';
  group.add(painted(body));
  return asProp(group, 'jupiter-ballast', [{ shape: 'box', half: [0.62, 0.36, 0.3], at: [0.1, 0.39, 0] }], { owned: [body] });
}

/** A bench as wide as its sitters. */
export function makeBench(): THREE.Group {
  const s = new Sculpt();
  for (const x of [-0.7, 0.7]) s.box(0.14, 0.34, 0.5, TONE.hullDark, { p: [x, 0.2, 0] });
  s.box(1.8, 0.09, 0.62, TONE.canvas, { p: [0, 0.42, 0] });
  s.box(1.8, 0.05, 0.1, TONE.brass, { p: [0, 0.4, -0.3] });
  const body = s.build();
  const group = new THREE.Group();
  group.name = 'jupiter-bench';
  group.add(painted(body));
  return asProp(group, 'jupiter-bench', [{ shape: 'box', half: [0.9, 0.2, 0.31], at: [0, 0.25, 0] }], { owned: [body] });
}

/** Height of the mooring mast's ring, where an airship's nose is made fast. */
export const MAST_HEIGHT = 10.5;

/**
 * The mooring mast: a braced lattice with a ring at its head and a lamp. It is what shows of
 * the Gasfarers' moorings from the port; the airship made fast to it is one of the world's
 * airships (airships.ts).
 */
export function makeMooringMast(): THREE.Group {
  const H = MAST_HEIGHT;
  const s = new Sculpt();
  const l = new Sculpt();
  s.cyl(0.9, 1.0, 0.22, 8, TONE.hullDark, { p: [0, 0.14, 0] });
  // Three legs that lean in to a slim head, tied by rings.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    s.beam([Math.sin(a) * 0.78, 0.25, Math.cos(a) * 0.78], [Math.sin(a) * 0.16, H - 0.6, Math.cos(a) * 0.16], 0.11, 0.11, '#4a5466');
  }
  for (const t of [0.22, 0.46, 0.7]) s.torus(0.78 - 0.62 * t + 0.05, 0.04, 4, 6, TONE.brass, { p: [0, 0.25 + (H - 0.85) * t, 0], r: [Math.PI / 2, 0, 0] });
  s.cyl(0.14, 0.2, 0.7, 6, TONE.suit, { p: [0, H - 0.3, 0] });
  // The ring a nose cone is drawn into, and the lamp over it.
  s.torus(0.34, 0.06, 4, 8, TONE.brass, { p: [0, H, -0.36] });
  s.cyl(0.05, 0.05, 0.5, 5, TONE.hullDark, { p: [0, H + 0.3, 0] });
  l.cyl(0.14, 0.11, 0.2, 6, '#ffffff', { p: [0, H + 0.62, 0] });
  // Rungs up one leg.
  for (let y = 0.9; y < H - 1.2; y += 0.55) {
    const k = 1 - (y - 0.25) / (H - 0.85);
    s.box(0.34, 0.04, 0.04, TONE.canvas, { p: [0, y, 0.16 + 0.62 * k + 0.03] });
  }
  const body = s.build();
  const lamp = l.build();
  const group = new THREE.Group();
  group.name = 'jupiter-mooring-mast';
  group.add(painted(body), lit(lamp, TONE.lamp, 1.8));
  return asProp(
    group,
    'jupiter-mooring-mast',
    [
      { shape: 'cylinder', halfHeight: 0.12, radius: 1.0, at: [0, 0.15, 0] },
      { shape: 'cylinder', halfHeight: H / 2 - 0.15, radius: 0.5, at: [0, H / 2 + 0.15, 0] },
    ],
    { owned: [body, lamp] },
  );
}
