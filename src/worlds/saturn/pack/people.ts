/**
 * The Ringkeepers and what they build: slender beings who skate the ice with long brooms,
 * sweeping ring dust, and fish through holes in it from small huts on runners.
 *
 * The people is the kit's Ringkeeper, changed here (the kit's own table is shared by eleven
 * worlds and read-only): a little taller, a scarf that streams when one skates, a bobble on
 * the cap, and colours that hold against pale ice in hard sunlight.
 *
 * Their things are kit-style props: one painted mesh and one self-lit mesh each, door
 * towards -Z.
 */
import * as THREE from 'three';
import { Sculpt, asProp, lit, painted } from '../../../world/props';
import type { SpeciesDef } from '../../../world/life';

const WARM = '#ffcf7a';
const FROST = '#e9e4d6';
const TIMBER = '#5b4a3c';
const DARK = '#2b2a33';
/** What they pull up through the ice: small bright things, the colour of the frost ferns' hearts. */
const CATCH = '#bfe9ff';

export const RINGKEEPER: SpeciesDef = {
  id: 'saturn:ringkeeper',
  name: 'Ringkeepers',
  size: 1.32,
  body: { shape: 'capsule', width: 0.34, patch: 0.52 },
  colors: { skin: '#34558c', belly: '#a9c8ee', accent: '#f2b84a', limb: '#243a60', eye: '#ffffff', pupil: '#14203a' },
  eyes: { count: 2, size: 0.062, height: 0.82, spread: 0.46 },
  limbs: { kind: 'legs', count: 2, length: 0.58, width: 0.07, splay: 0.08 },
  // The broom: held at the side, its head on the ice ahead.
  ornament: {
    kind: 'custom',
    sway: 0.5,
    mount: [0.27, 0.64, -0.05],
    build(paint, _glow, { h }) {
      paint.beam([0, h * 0.44, h * 0.12], [0, -1.1, -h * 0.5], 0.04, 0.04, '#7a6644');
      paint.box(h * 0.4, 0.15, 0.1, '#f2b84a', { p: [0, -1.13, -h * 0.52], r: [0.5, 0, 0] });
      paint.box(h * 0.42, 0.05, 0.11, '#b9822e', { p: [0, -1.05, -h * 0.5], r: [0.5, 0, 0] });
    },
  },
  // Gliding with legs that keep swinging: long skating strokes.
  gait: { kind: 'glide', hover: 0, speed: 2.4 },
  // They see a rover coming from across a gap, and wave.
  manner: { react: 'wave', notice: 30 },
  extra(paint, _glow, { h, radiusAt }) {
    // A woollen cap with a bobble, and a scarf wound once with its end down the back.
    paint.cyl(h * 0.05, radiusAt(0.93) * 1.5, h * 0.14, 6, '#f2b84a', { p: [0, h * 1.01, 0] });
    paint.ball(h * 0.045, 5, 4, '#fff3d6', { p: [0, h * 1.1, 0] });
    paint.torus(radiusAt(0.7) * 1.08, h * 0.03, 4, 8, '#d9534a', { p: [0, h * 0.72, 0], r: [Math.PI / 2, 0, 0] });
    paint.box(h * 0.07, h * 0.26, h * 0.025, '#d9534a', { p: [radiusAt(0.7) * 0.5, h * 0.58, radiusAt(0.7) * 1.02], r: [0.12, 0, 0.1] });
  },
};

/** Paint of the three huts of a camp: wall and trim. */
const HUT_TONES: readonly (readonly [string, string])[] = [
  ['#9a4f3f', '#f0dcae'],
  ['#3f6e7c', '#f0dcae'],
  ['#c2953c', '#5b4a3c'],
];

/**
 * A fishing hut: a plank cabin on two runners, so it can be pushed along the band, with a
 * frosted roof, a stove pipe, a lit door and a porthole. About 2.2 m square.
 */
export function makeFishingHut(variant = 0): THREE.Group {
  const [wall, trim] = HUT_TONES[variant % HUT_TONES.length];
  const s = new Sculpt();
  const l = new Sculpt();
  const W = 2.1;
  const D = 2.2;
  const H = 1.9;
  const base = 0.24;
  // Runners, turned up at the front.
  for (const x of [-W * 0.38, W * 0.38]) {
    s.box(0.14, 0.12, D + 0.5, TIMBER, { p: [x, 0.09, 0.05] });
    s.box(0.14, 0.12, 0.42, TIMBER, { p: [x, 0.2, -D / 2 - 0.34], r: [0.6, 0, 0] });
    s.box(0.1, base - 0.1, 0.1, DARK, { p: [x, 0.19, -D * 0.3] });
    s.box(0.1, base - 0.1, 0.1, DARK, { p: [x, 0.19, D * 0.3] });
  }
  // The cabin: walls, corner posts, a frosted roof with one slope.
  s.box(W, H, D, wall, { p: [0, base + H / 2, 0] });
  for (const x of [-W / 2, W / 2]) for (const z of [-D / 2, D / 2]) s.box(0.12, H + 0.04, 0.12, trim, { p: [x, base + H / 2, z] });
  s.box(W + 0.36, 0.14, D + 0.5, FROST, { p: [0, base + H + 0.2, 0.02], r: [0.16, 0, 0] });
  s.box(W + 0.2, 0.1, D + 0.3, trim, { p: [0, base + H + 0.09, 0.02], r: [0.16, 0, 0] });
  // The stove pipe, at a different corner on each hut.
  const px = (variant % 2 === 0 ? 1 : -1) * W * 0.28;
  s.cyl(0.09, 0.09, 0.9, 6, DARK, { p: [px, base + H + 0.55, D * 0.22] });
  s.cyl(0.15, 0.1, 0.12, 6, DARK, { p: [px, base + H + 1.04, D * 0.22] });
  // The door, its step, and the light inside.
  s.box(0.82, 1.42, 0.08, trim, { p: [-0.2, base + 0.73, -D / 2 - 0.03] });
  l.box(0.62, 1.2, 0.06, WARM, { p: [-0.2, base + 0.71, -D / 2 - 0.06] });
  s.box(0.9, 0.08, 0.4, TIMBER, { p: [-0.2, base - 0.02, -D / 2 - 0.26] });
  s.cyl(0.24, 0.24, 0.07, 8, trim, { p: [0.62, base + 1.25, -D / 2 - 0.03], r: [Math.PI / 2, 0, 0] });
  l.cyl(0.17, 0.17, 0.08, 8, WARM, { p: [0.62, base + 1.25, -D / 2 - 0.045], r: [Math.PI / 2, 0, 0] });

  const body = s.build();
  const glass = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(glass, WARM, 1.45));
  return asProp(group, 'fishing-hut', [{ shape: 'box', half: [W / 2 + 0.05, (H + base) / 2, D / 2 + 0.05], at: [0, (H + base) / 2 + 0.03, 0] }], { owned: [body, glass] });
}

/**
 * A fishing hole: a dark round hole with a rim of chipped ice, a tripod over it and a line
 * down through it with a bright float. A Ringkeeper stands beside it and tends the line.
 */
export function makeFishingHole(variant = 0): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  s.cyl(0.52, 0.52, 0.02, 9, '#141722', { p: [0, 0.035, 0] });
  s.torus(0.58, 0.09, 4, 9, FROST, { p: [0, 0.06, 0], r: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 5; i++) {
    const a = variant + i * 1.31;
    s.box(0.2, 0.12, 0.14, i % 2 === 0 ? '#f8f4ea' : '#cfd9e2', { p: [Math.cos(a) * 0.82, 0.07, Math.sin(a) * 0.82], r: [0, a, 0.3] });
  }
  const top: [number, number, number] = [0, 1.45, 0];
  for (let i = 0; i < 3; i++) {
    const a = variant + (i / 3) * Math.PI * 2;
    s.beam([Math.cos(a) * 0.78, 0.04, Math.sin(a) * 0.78], top, 0.05, 0.05, TIMBER);
  }
  s.cyl(0.07, 0.07, 0.1, 6, DARK, { p: [0, 1.47, 0] });
  s.beam([0, 1.42, 0], [0, 0.05, 0], 0.015, 0.015, '#d8cfb8');
  l.ball(0.07, 5, 4, CATCH, { p: [0, 0.34, 0] });
  const body = s.build();
  const float = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(float, CATCH, 1.5));
  return asProp(group, 'fishing-hole', [{ shape: 'cylinder', halfHeight: 0.7, radius: 0.3, at: [0, 0.74, 0] }], { owned: [body, float] });
}

/** The drying rack: two posts and a line with the day's catch hung on it, small and bright. */
export function makeCatchRack(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  for (const x of [-0.95, 0.95]) {
    s.box(0.34, 0.08, 0.34, DARK, { p: [x, 0.07, 0] });
    s.cyl(0.045, 0.055, 1.5, 6, TIMBER, { p: [x, 0.86, 0] });
  }
  s.beam([-0.95, 1.56, 0], [0.95, 1.56, 0], 0.03, 0.03, '#d8cfb8');
  for (let i = 0; i < 6; i++) {
    const x = -0.75 + i * 0.3;
    const drop = 0.2 + (i % 3) * 0.07;
    s.beam([x, 1.56, 0], [x, 1.56 - drop, 0], 0.012, 0.012, '#d8cfb8');
    // A little kite of light on each line.
    l.cyl(0.002, 0.075, 0.13, 4, CATCH, { p: [x, 1.5 - drop, 0] });
    l.cyl(0.075, 0.002, 0.07, 4, CATCH, { p: [x, 1.4 - drop, 0] });
  }
  const body = s.build();
  const catchOf = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(catchOf, CATCH, 1.35));
  return asProp(group, 'catch-rack', [{ shape: 'box', half: [1.05, 0.8, 0.14], at: [0, 0.83, 0] }], { owned: [body, catchOf] });
}

/** A sled with a few cut blocks of ice on it: what leaves the ice works. */
export function makeIceSled(variant = 0): THREE.Group {
  const s = new Sculpt();
  for (const x of [-0.42, 0.42]) {
    s.box(0.09, 0.09, 1.7, TIMBER, { p: [x, 0.08, 0] });
    s.box(0.09, 0.09, 0.3, TIMBER, { p: [x, 0.16, -0.95], r: [0.6, 0, 0] });
  }
  s.box(1.0, 0.07, 1.3, '#7a6644', { p: [0, 0.2, 0.05] });
  const blocks: readonly (readonly [number, number, number])[] = variant % 2 === 0 ? [[-0.22, 0.44, -0.2], [0.24, 0.44, 0.1], [0, 0.86, 0]] : [[0, 0.44, 0], [0.05, 0.86, 0.02]];
  for (const [x, y, z] of blocks) s.box(0.44, 0.4, 0.44, '#dbe9f4', { p: [x, y, z], r: [0, x * 0.6, 0] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'ice-sled', [{ shape: 'box', half: [0.55, 0.5, 0.9], at: [0, 0.53, 0] }], { owned: [body] });
}

/**
 * The camp's lantern: a tall leaning pole with a warm lamp and a pennant, by which the camp
 * is found from across the ring.
 */
export function makeCampLantern(opts: { height?: number } = {}): THREE.Group {
  const H = opts.height ?? 8.5;
  const s = new Sculpt();
  const l = new Sculpt();
  s.cyl(0.5, 0.6, 0.3, 7, '#cfd9e2', { p: [0, 0.18, 0] });
  s.cyl(0.07, 0.12, H, 6, TIMBER, { p: [0, 0.3 + H / 2, 0] });
  for (const y of [0.34, 0.62]) s.cyl(0.13, 0.13, 0.12, 6, '#f2b84a', { p: [0, 0.3 + H * y, 0] });
  // The arm and the lamp that hangs from it.
  s.beam([0, H * 0.96, 0], [0, H * 1.0, -1.1], 0.06, 0.06, TIMBER);
  s.beam([0, H * 1.0, -1.05], [0, H * 0.93, -1.05], 0.02, 0.02, '#d8cfb8');
  s.cyl(0.2, 0.26, 0.08, 6, DARK, { p: [0, H * 0.93, -1.05] });
  l.cyl(0.19, 0.13, 0.36, 6, WARM, { p: [0, H * 0.93 - 0.22, -1.05] });
  s.cyl(0.1, 0.14, 0.06, 6, DARK, { p: [0, H * 0.93 - 0.43, -1.05] });
  // The pennant: two long tails, stiff in no wind.
  s.tri([0, H + 0.36, 0.04], [0, H + 0.02, 0.04], [0, H + 0.24, 1.5], '#d9534a');
  s.tri([0, H + 0.02, -0.04], [0, H + 0.36, -0.04], [0, H + 0.24, 1.5], '#d9534a');
  l.ball(0.09, 5, 4, WARM, { p: [0, H + 0.4, 0] });
  const body = s.build();
  const lamp = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(lamp, WARM, 1.7));
  return asProp(
    group,
    'camp-lantern',
    [
      { shape: 'cylinder', halfHeight: 0.14, radius: 0.55, at: [0, 0.18, 0] },
      { shape: 'cylinder', halfHeight: H / 2, radius: 0.13, at: [0, 0.34 + H / 2, 0] },
    ],
    { owned: [body, lamp] },
  );
}
