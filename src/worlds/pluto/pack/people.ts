/**
 * The Lanternkeepers and their village: small round beings who carry lanterns and hop in slow
 * motion, and a ring of ice huts at the edge of the heart's west lobe, each with a lantern
 * hung over its door.
 *
 * Everything here is a kit-style prop (door towards -Z, colliders beside the visuals), drawn
 * with the kit's paint and its glow: the village is built in the background and brings no
 * program of its own.
 */
import * as THREE from 'three';
import { Sculpt, asProp, lit, painted } from '../../../world/props';
import type { SpeciesDef } from '../../../world/life';
import { FROST, ICE, ICE_DEEP, ICE_SHADE, IRON, TIMBER, TIMBER_LIGHT, WARM, WOOL } from './tones';

const TAU = Math.PI * 2;

/**
 * Pluto's people. Pale as the frost, so the cap and the lantern are what shows of them: a
 * red wool cap against the ice, a warm light against the dark highland.
 */
export const LANTERNKEEPER: SpeciesDef = {
  id: 'pluto:lanternkeeper',
  name: 'Lanternkeepers',
  size: 0.66,
  body: { shape: 'blob', width: 1.0, patch: 0.5 },
  colors: { skin: '#dce8f6', belly: FROST, accent: WOOL, limb: '#6f8fb4', glow: WARM },
  eyes: { count: 2, size: 0.11, height: 0.62 },
  limbs: { kind: 'legs', count: 2, length: 0.14, width: 0.12 },
  ornament: { kind: 'lantern', size: 0.78, glow: true, sway: 0.5 },
  // In this gravity a hop of theirs takes its time.
  gait: { kind: 'hop', hop: 0.8, speed: 0.9 },
  manner: { react: 'bob', notice: 24 },
  // A wool cap with a bobble, and a scarf wound once round.
  extra(paint, _glow, { h, radiusAt }) {
    paint.cyl(h * 0.07, radiusAt(0.86) * 1.1, h * 0.26, 7, WOOL, { p: [0, h * 0.99, 0] });
    paint.torus(radiusAt(0.86) * 1.08, h * 0.035, 4, 7, FROST, { p: [0, h * 0.88, 0], r: [Math.PI / 2, 0, 0] });
    paint.ball(h * 0.085, 5, 3, FROST, { p: [0, h * 1.15, 0] });
    paint.torus(radiusAt(0.5) * 1.02, h * 0.05, 4, 8, WOOL, { p: [0, h * 0.5, 0], r: [Math.PI / 2, 0, 0] });
  },
};

/** Points of a ring of `count` corners at height `y`, appended to `out`. */
function ring(out: number[], radius: number, y: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    out.push(Math.sin(a) * radius, y, Math.cos(a) * radius);
  }
}

/** A lantern: an iron cage with a warm glass, hung with its top at the origin. */
function lantern(paint: Sculpt, glass: Sculpt, x: number, y: number, z: number, size: number): void {
  paint.cyl(0.02 * size, 0.02 * size, 0.16 * size, 4, IRON, { p: [x, y - 0.08 * size, z] });
  paint.cyl(0.06 * size, 0.2 * size, 0.1 * size, 6, IRON, { p: [x, y - 0.2 * size, z] });
  glass.cyl(0.15 * size, 0.12 * size, 0.3 * size, 6, '#ffffff', { p: [x, y - 0.4 * size, z] });
  paint.cyl(0.17 * size, 0.17 * size, 0.04 * size, 6, IRON, { p: [x, y - 0.57 * size, z] });
}

/**
 * An ice hut: a dome of cut blocks, courses stepping in, with a low porch at the front (-Z),
 * a warm door, a round window either side and a lantern on a hooked pole over the door.
 */
export function makeIceHut(opts: { radius?: number; variant?: number } = {}): THREE.Group {
  const R = opts.radius ?? 2.2;
  const variant = opts.variant ?? 0;
  const H = R * 0.92;
  const s = new Sculpt();
  const l = new Sculpt();
  // The dome in four courses, each a little paler than the one below it.
  const courses: readonly (readonly [number, number, number, string])[] = [
    [1.0, 0.94, 0.3, ICE_SHADE],
    [0.94, 0.78, 0.27, ICE],
    [0.78, 0.52, 0.24, ICE_SHADE],
    [0.52, 0.16, 0.19, ICE],
  ];
  let y = 0;
  for (const [bottom, top, share, color] of courses) {
    const h = H * share;
    s.cyl(R * top, R * bottom, h, 9, color, { p: [0, y + h / 2, 0], r: [0, (variant * 0.4 + y) % 1, 0] });
    y += h;
  }
  s.cyl(R * 0.05, R * 0.17, H * 0.06, 7, FROST, { p: [0, y + H * 0.03, 0] });
  // The porch: a short tunnel of blocks with the door's light at its mouth.
  const pw = R * 0.62;
  const ph = R * 0.66;
  const pz = -R * 0.98;
  s.box(pw, ph, R * 0.56, ICE_SHADE, { p: [0, ph / 2, pz] });
  s.box(pw * 1.14, R * 0.1, R * 0.62, FROST, { p: [0, ph + R * 0.05, pz] });
  l.box(pw * 0.62, ph * 0.78, 0.05, '#ffffff', { p: [0, ph * 0.4, pz - R * 0.285] });
  s.box(pw * 0.9, 0.05, R * 0.3, ICE_DEEP, { p: [0, 0.025, pz - R * 0.42] });
  // Windows: a ring of darker ice with the room's light in it.
  for (const side of [-1, 1]) {
    const a = side * 1.05;
    const wx = Math.sin(a) * R * 0.88;
    const wz = -Math.cos(a) * R * 0.88;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - 0.35, -a, 0, 'YXZ'));
    s.cyl(R * 0.16, R * 0.16, 0.1, 7, ICE_DEEP, { p: [wx, H * 0.46, wz], q });
    l.cyl(R * 0.11, R * 0.11, 0.13, 7, '#ffffff', { p: [wx, H * 0.46, wz], q });
  }
  // The lantern pole: every hut's stands on its own side of the door.
  const side = variant % 2 === 0 ? 1 : -1;
  const px = side * (pw * 0.5 + 0.28);
  const top = ph + R * 0.75;
  s.cyl(0.04, 0.055, top, 5, TIMBER, { p: [px, top / 2, pz - R * 0.2] });
  s.beam([px, top, pz - R * 0.2], [px - side * 0.42, top + 0.12, pz - R * 0.34], 0.045, 0.045, TIMBER);
  lantern(s, l, px - side * 0.42, top + 0.1, pz - R * 0.34, 1);

  const body = s.build();
  const glass = l.build();
  const hull: number[] = [];
  ring(hull, R * 1.0, 0, 9);
  ring(hull, R * 0.92, H * 0.32, 9);
  ring(hull, R * 0.6, H * 0.74, 8);
  hull.push(0, H, 0);
  const group = new THREE.Group();
  group.add(painted(body), lit(glass, WARM, 1.5));
  return asProp(
    group,
    'ice-hut',
    [
      { shape: 'hull', points: hull },
      { shape: 'box', half: [pw / 2, ph / 2, R * 0.28], at: [0, ph / 2, pz] },
    ],
    { owned: [body, glass] },
  );
}

/** A rack of lanterns set out to be trimmed: what a Lanternkeeper tends. */
export function makeLanternRack(variant = 0): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  for (const x of [-0.8, 0.8]) {
    s.beam([x, 0, -0.24], [x, 1.5, 0], 0.07, 0.07, TIMBER);
    s.beam([x, 0, 0.24], [x, 1.5, 0], 0.07, 0.07, TIMBER);
  }
  s.box(1.8, 0.07, 0.07, TIMBER_LIGHT, { p: [0, 1.5, 0] });
  const hung = variant % 2 === 0 ? [-0.5, 0, 0.5] : [-0.38, 0.38];
  for (const x of hung) lantern(s, l, x, 1.47, 0, 0.82);
  const body = s.build();
  const glass = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(glass, WARM, 1.5));
  return asProp(group, 'lantern-rack', [{ shape: 'box', half: [0.9, 0.78, 0.26], at: [0, 0.78, 0] }], { owned: [body, glass] });
}

/** Cut blocks of ice stacked for the next hut, with the saw they were cut with: what is mended here. */
export function makeIceStack(variant = 0): THREE.Group {
  const s = new Sculpt();
  const rows: readonly (readonly [number, number, number, number])[] =
    variant % 2 === 0 ? [[-0.42, 0, -0.05, 0.1], [0.42, 0, 0.06, -0.08], [0, 0.42, 0, 0.3]] : [[-0.4, 0, 0, 0.2], [0.44, 0, 0.1, -0.15], [0.02, 0.42, 0.04, 0], [0.02, 0.84, 0, 0.5]];
  rows.forEach(([x, y, z, turn], i) => s.box(0.78, 0.42, 0.56, i % 2 === 0 ? ICE : ICE_SHADE, { p: [x, y + 0.21, z], r: [0, turn, 0] }));
  s.box(0.9, 0.2, 0.03, IRON, { p: [0.1, 0.46, -0.42], r: [0.5, 0.2, 0] });
  s.box(0.2, 0.12, 0.06, TIMBER_LIGHT, { p: [-0.42, 0.4, -0.4], r: [0.5, 0.2, 0] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'ice-stack', [{ shape: 'box', half: [0.85, 0.45, 0.4], at: [0, 0.45, 0] }], { owned: [body] });
}

/** A sled loaded with lamp oil and a lit lantern at its prow: carried to and fro. */
export function makeSled(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  for (const x of [-0.36, 0.36]) {
    s.box(0.06, 0.06, 1.5, TIMBER, { p: [x, 0.03, 0] });
    s.beam([x, 0.03, -0.75], [x, 0.3, -0.98], 0.06, 0.06, TIMBER);
  }
  s.box(0.86, 0.06, 1.2, TIMBER_LIGHT, { p: [0, 0.2, 0.05] });
  for (const [x, z] of [[-0.2, 0.2], [0.2, 0.26], [0, -0.16]] as const) {
    s.cyl(0.16, 0.18, 0.34, 6, ICE_DEEP, { p: [x, 0.4, z] });
    s.cyl(0.07, 0.1, 0.07, 6, FROST, { p: [x, 0.6, z] });
  }
  s.cyl(0.03, 0.03, 0.7, 4, TIMBER, { p: [0, 0.55, -0.6] });
  lantern(s, l, 0, 1.04, -0.6, 0.7);
  const body = s.build();
  const glass = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(glass, WARM, 1.5));
  return asProp(group, 'sled', [{ shape: 'box', half: [0.45, 0.32, 0.78], at: [0, 0.32, 0] }], { owned: [body, glass] });
}

/** A block of ice to sit on, worn smooth. */
export function makeIceSeat(): THREE.Group {
  const s = new Sculpt();
  s.cyl(0.56, 0.66, 0.32, 7, ICE_SHADE, { p: [0, 0.16, 0], s: [1, 1, 0.82] });
  s.cyl(0.46, 0.56, 0.06, 7, FROST, { p: [0, 0.35, 0], s: [1, 1, 0.82] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'ice-seat', [{ shape: 'cylinder', halfHeight: 0.19, radius: 0.6, at: [0, 0.19, 0] }], { owned: [body] });
}

/**
 * The great lantern: a tall leaning pole of lashed timbers with the village's biggest lamp
 * swung from its arm. It is what shows of the village from the pad and from the air.
 */
export function makeGreatLantern(opts: { height?: number } = {}): THREE.Group {
  const H = opts.height ?? 8.4;
  const s = new Sculpt();
  const l = new Sculpt();
  // A cairn of ice blocks holds the foot.
  s.cyl(0.7, 1.0, 0.5, 7, ICE_SHADE, { p: [0, 0.25, 0] });
  s.cyl(0.45, 0.68, 0.4, 7, ICE, { p: [0, 0.7, 0] });
  s.cyl(0.09, 0.15, H, 6, TIMBER, { p: [0, H / 2 + 0.5, 0] });
  for (const t of [0.3, 0.55, 0.8]) s.cyl(0.14, 0.14, 0.12, 6, TIMBER_LIGHT, { p: [0, 0.5 + H * t, 0] });
  // The arm reaches out to the front; a stay holds it up.
  const ay = 0.5 + H;
  s.beam([0, ay - 0.1, 0.25], [0, ay + 0.35, -1.5], 0.09, 0.09, TIMBER);
  s.beam([0, ay - 1.5, 0], [0, ay + 0.22, -1.05], 0.05, 0.05, TIMBER_LIGHT);
  // The lamp: an iron cage with a roof, and a glass the size of a Lanternkeeper.
  const lx = 0;
  const lz = -1.45;
  const ly = ay + 0.26;
  s.cyl(0.025, 0.025, 0.4, 4, IRON, { p: [lx, ly - 0.2, lz] });
  s.cyl(0.1, 0.52, 0.28, 7, IRON, { p: [lx, ly - 0.52, lz] });
  l.cyl(0.4, 0.3, 0.8, 7, '#ffffff', { p: [lx, ly - 1.06, lz] });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    s.box(0.035, 0.84, 0.035, IRON, { p: [lx + Math.sin(a) * 0.4, ly - 1.06, lz + Math.cos(a) * 0.4] });
  }
  s.cyl(0.44, 0.44, 0.06, 7, IRON, { p: [lx, ly - 1.5, lz] });
  const body = s.build();
  const glass = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(glass, WARM, 1.8));
  return asProp(
    group,
    'great-lantern',
    [
      { shape: 'cylinder', halfHeight: 0.45, radius: 0.95, at: [0, 0.45, 0] },
      { shape: 'cylinder', halfHeight: H / 2, radius: 0.16, at: [0, H / 2 + 0.5, 0] },
    ],
    { owned: [body, glass] },
  );
}
