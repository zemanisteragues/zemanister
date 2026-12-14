/**
 * The Sidlers and what they build.
 *
 * Crab-like beings who only walk sideways. Their houses are domes of ice blocks that lie on
 * their sides: what was the round floor stands up as the front wall, and the entrance tunnel
 * points at the sky, so the door faces up and its light shows from above. A ladder runs up
 * the wall to it. Round the yard: racks of curling stones they keep polished, trays of flat
 * pine seedlings, a hole or two cut through the ice to stand in. One long pole leans over the
 * whole place with lanterns hanging plumb from it: what shows of the settlement from afar.
 */
import * as THREE from 'three';
import type { SpeciesDef } from '../../../world/life';
import { Sculpt, asProp, lit, painted } from '../../../world/props';
import { ICE, MINT, MINT_BRIGHT, RUBBER, RUBBER_DARK, SIGNAL, WARM } from './tones';

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;

/** Shell, legs and claws: warm against the ice, so one is seen from across the Rink. */
const SHELL = '#e2683f';
const SHELL_DARK = '#8f3a2a';

/**
 * The Sidlers: a wide flat shell on six splayed legs, two eyes on stalks, a claw held out
 * either side of the face. They walk sideways and wave a claw at the rover.
 */
export const SIDLERS: SpeciesDef = {
  id: 'uranus:sidler',
  name: 'Sidlers',
  size: 0.62,
  body: { shape: 'disc', width: 1.85, depth: 1.3, patch: 0 },
  colors: { skin: SHELL, belly: '#ffd9bf', accent: MINT, limb: SHELL_DARK, glow: MINT_BRIGHT },
  eyes: { count: 2, size: 0.17, stalks: 0.62, height: 0.8, spread: 0.5, glow: true },
  limbs: { kind: 'legs', count: 6, length: 0.5, width: 0.07, splay: 0.62 },
  ornament: { kind: 'none' },
  gait: { kind: 'waddle', speed: 1.5, sideways: true },
  manner: { react: 'wave' },
  // Two claws held out in front, and a pale rim round the shell.
  extra(paint, _glow, { h, w, d }) {
    for (const side of [-1, 1]) {
      paint.beam([side * w * 0.36, h * 0.45, -d * 0.3], [side * w * 0.42, h * 0.55, -d * 0.72], h * 0.16, h * 0.16, SHELL_DARK);
      paint.box(h * 0.3, h * 0.3, h * 0.42, '#ffb48f', { p: [side * w * 0.43, h * 0.6, -d * 0.84] });
    }
    paint.torus(w * 0.49, h * 0.07, 4, 8, MINT, { p: [0, h * 0.5, 0], r: [HALF_PI, 0, 0], s: [1, d / w, 1] });
  },
};

/** Points of a ring of `count` corners in the plane z = `z`, centred at height `y`, appended to `out`. */
function wallRing(out: number[], radius: number, y: number, z: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    out.push(Math.cos(a) * radius, y + Math.sin(a) * radius, z);
  }
}

/**
 * A Sidler house: a dome of ice lying on its side. Its front (-Z) is the old floor, standing
 * up as a round wall with a ladder on it; the entrance tunnel comes out of the top and glows.
 */
export function makeSideDome(opts: { radius?: number; variant?: number } = {}): THREE.Group {
  const R = opts.radius ?? 2.1;
  const variant = opts.variant ?? 0;
  const wall = -R * 0.5;
  const s = new Sculpt();
  const l = new Sculpt();
  // The dome: three courses of blocks, paler towards what used to be its top.
  const towardsBack = { p: [0, R, wall] as const, r: [HALF_PI, 0, 0] as const };
  s.ball(R, 10, 2, ICE.pale, towardsBack, 0, 0.56);
  s.ball(R, 10, 2, ICE.light, towardsBack, 0.56, 0.52);
  s.ball(R, 10, 2, ICE.mid, towardsBack, 1.08, HALF_PI - 1.08);
  // The old floor, now the front wall: a rim of footing blocks and a paler round inside it.
  s.cyl(R, R, 0.22, 10, ICE.shade, { p: [0, R, wall - 0.05], r: [HALF_PI, 0, 0] });
  s.cyl(R * 0.8, R * 0.8, 0.1, 10, ICE.light, { p: [0, R, wall - 0.2], r: [HALF_PI, 0, 0] });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + variant * 0.7;
    s.box(R * 0.2, R * 0.12, 0.08, ICE.mid, { p: [Math.cos(a) * R * 0.5, R + Math.sin(a) * R * 0.5, wall - 0.27], r: [0, 0, a] });
  }
  // The entrance tunnel, which used to lead in at ground level, now a chimney with the door in its top.
  const up = 0.62;
  const ty = R + Math.cos(up) * R;
  const tz = wall + Math.sin(up) * R;
  const tr = R * 0.3;
  s.cyl(tr * 1.08, tr * 1.25, R * 0.6, 8, ICE.light, { p: [0, ty + R * 0.02, tz] });
  s.torus(tr * 1.1, tr * 0.22, 4, 8, ICE.pale, { p: [0, ty + R * 0.32, tz], r: [HALF_PI, 0, 0] });
  l.cyl(tr * 0.86, tr * 0.86, 0.05, 8, '#ffffff', { p: [0, ty + R * 0.33, tz] });
  // A porthole or two in the wall, off centre.
  const holes = variant % 2 === 0 ? [[0.42, 0.25]] : [[-0.45, 0.1], [0.3, -0.4]];
  for (const [px, py] of holes) {
    s.torus(R * 0.15, R * 0.04, 4, 8, ICE.shade, { p: [px * R, R + py * R, wall - 0.26] });
    l.cyl(R * 0.12, R * 0.12, 0.05, 8, '#ffffff', { p: [px * R, R + py * R, wall - 0.25], r: [HALF_PI, 0, 0] });
  }
  // The ladder up the wall to the door, leaning a little: nothing here is square.
  const lx = -R * 0.12;
  const rails = 0.3;
  for (const side of [-1, 1]) s.beam([lx + side * rails - 0.25, 0, wall - 0.75], [lx + side * rails, R * 2.02, wall - 0.3], 0.07, 0.07, RUBBER);
  for (let i = 1; i <= 7; i++) {
    const t = i / 8;
    s.box(rails * 2 + 0.1, 0.05, 0.06, RUBBER_DARK, { p: [lx - 0.25 * (1 - t), R * 2.02 * t, wall - 0.75 + 0.45 * t] });
  }
  // Chocks, so that it does not roll.
  for (const side of [-1, 1]) s.box(R * 0.5, R * 0.34, R * 0.7, ICE.shade, { p: [side * R * 0.62, R * 0.1, 0], r: [0, 0, side * 0.5] });

  const body = s.build();
  const glass = l.build();
  const hull: number[] = [];
  wallRing(hull, R, R, wall - 0.15, 10);
  wallRing(hull, R * 0.72, R, wall + R * 0.7, 8);
  hull.push(0, R, wall + R);
  const group = new THREE.Group();
  group.add(painted(body), lit(glass, WARM, 1.5));
  return asProp(group, 'side-dome', [{ shape: 'hull', points: hull }], { owned: [body, glass] });
}

/** One curling stone, sculpted at (x, y, z): a low puck of ice-grey granite with a coloured cap and a bent handle. */
export function sculptStone(s: Sculpt, x: number, y: number, z: number, cap: string, scale = 1): void {
  const r = 0.34 * scale;
  s.cyl(r * 0.86, r, 0.1 * scale, 8, '#8a98a6', { p: [x, y + 0.05 * scale, z] });
  s.cyl(r, r, 0.1 * scale, 8, '#a9b6c2', { p: [x, y + 0.15 * scale, z] });
  s.cyl(r * 0.8, r * 0.98, 0.07 * scale, 8, cap, { p: [x, y + 0.235 * scale, z] });
  s.box(0.05 * scale, 0.12 * scale, 0.05 * scale, RUBBER_DARK, { p: [x, y + 0.32 * scale, z - r * 0.3] });
  s.box(0.06 * scale, 0.05 * scale, r * 0.9, RUBBER_DARK, { p: [x, y + 0.385 * scale, z + r * 0.1] });
}

/** A rack of curling stones: what a Sidler polishes. */
export function makeStoneRack(variant = 0): THREE.Group {
  const s = new Sculpt();
  for (const x of [-0.8, 0.8]) {
    s.box(0.1, 0.5, 0.7, RUBBER, { p: [x, 0.25, 0] });
  }
  s.box(1.8, 0.07, 0.8, ICE.shade, { p: [0, 0.5, 0], r: [0.12, 0, 0] });
  const caps = [SIGNAL, MINT, WARM];
  for (let i = 0; i < 3; i++) sculptStone(s, -0.58 + i * 0.58, 0.55, 0, caps[(i + variant) % 3], 0.8);
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'stone-rack', [{ shape: 'box', half: [0.95, 0.42, 0.45], at: [0, 0.42, 0] }], { owned: [body] });
}

/** A tray of flat pine seedlings, every one lying the same way: what a Sidler tends. */
export function makePineTray(variant = 0): THREE.Group {
  const s = new Sculpt();
  s.box(1.7, 0.26, 1.1, ICE.shade, { p: [0, 0.13, 0] });
  s.box(1.5, 0.05, 0.9, '#3d6470', { p: [0, 0.27, 0] });
  for (let i = 0; i < 5; i++) {
    const x = -0.56 + (i % 3) * 0.56 + (i > 2 ? 0.28 : 0);
    const z = i > 2 ? 0.24 : -0.2;
    const len = 0.42 + 0.08 * ((i + variant) % 3);
    // A seedling: a little cone on its side, tip towards +X.
    s.cyl(0.01, 0.13, len, 5, i % 2 === 0 ? '#2fa9bd' : '#62cbd6', { p: [x, 0.36, z], r: [0, 0, -HALF_PI] });
    s.cyl(0.01, 0.09, len * 0.6, 5, '#a8f2f0', { p: [x + len * 0.24, 0.37, z], r: [0, 0, -HALF_PI] });
  }
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'pine-tray', [{ shape: 'box', half: [0.85, 0.2, 0.55], at: [0, 0.2, 0] }], { owned: [body] });
}

/** A hole cut through the ice, with the sawn block set beside it. Nothing solid: the rover drives over it. */
export function makeIceHole(): THREE.Group {
  const s = new Sculpt();
  s.torus(0.7, 0.12, 4, 9, ICE.pale, { p: [0, 0.04, 0], r: [HALF_PI, 0, 0] });
  s.cyl(0.64, 0.64, 0.02, 9, '#1f5a74', { p: [0, 0.05, 0] });
  s.box(0.5, 0.3, 0.4, ICE.light, { p: [0.95, 0.15, 0.3], r: [0, 0.5, 0] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'ice-hole', [], { owned: [body] });
}

/**
 * The leaning pole: a long mast propped at an angle over the settlement, with lanterns hung
 * along it. The pole leans; the lanterns hang plumb. Its foot is at the origin and it leans
 * towards -Z (place it with the heading of the tilt).
 */
export function makeLeaningPole(opts: { length?: number; lean?: number } = {}): THREE.Group {
  const L = opts.length ?? 11;
  const lean = opts.lean ?? 0.42;
  const s = new Sculpt();
  const l = new Sculpt();
  const tipY = Math.cos(lean) * L;
  const tipZ = -Math.sin(lean) * L;
  // A footing of ice blocks, the pole, and a prop under its middle.
  s.cyl(0.7, 0.95, 0.5, 7, ICE.shade, { p: [0, 0.25, 0] });
  s.cyl(0.5, 0.7, 0.3, 7, ICE.light, { p: [0, 0.65, 0] });
  s.beam([0, 0.6, 0], [0, tipY, tipZ], 0.2, 0.2, RUBBER);
  s.beam([0, 0.6, 0], [0, tipY * 0.33, tipZ * 0.33], 0.28, 0.28, RUBBER_DARK);
  s.beam([0, 0, tipZ * 0.62], [0, tipY * 0.5, tipZ * 0.5], 0.14, 0.14, RUBBER_DARK);
  s.box(0.5, 0.16, 0.5, ICE.shade, { p: [0, 0.08, tipZ * 0.62] });
  // Lanterns: each on its own line, straight down.
  const count = 4;
  for (let i = 0; i < count; i++) {
    const t = 0.45 + (i / (count - 1)) * 0.55;
    const y = tipY * t;
    const z = tipZ * t;
    const drop = 0.7 + 0.25 * (i % 2);
    s.box(0.03, drop, 0.03, RUBBER_DARK, { p: [0, y - drop / 2, z] });
    s.cyl(0.2, 0.14, 0.08, 6, RUBBER, { p: [0, y - drop, z] });
    l.cyl(0.16, 0.2, 0.34, 6, '#ffffff', { p: [0, y - drop - 0.2, z] });
    s.cyl(0.1, 0.2, 0.06, 6, RUBBER, { p: [0, y - drop - 0.4, z] });
  }
  l.ball(0.22, 6, 4, '#ffffff', { p: [0, tipY + 0.1, tipZ] });
  const body = s.build();
  const lamps = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(lamps, WARM, 1.8));
  return asProp(
    group,
    'leaning-pole',
    [
      { shape: 'cylinder', halfHeight: 0.4, radius: 0.9, at: [0, 0.4, 0] },
      { shape: 'box', half: [0.14, L / 2, 0.14], at: [0, tipY / 2, tipZ / 2], rot: [-lean, 0, 0] },
    ],
    { owned: [body, lamps] },
  );
}
