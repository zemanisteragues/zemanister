/**
 * What the Canal folk build, as props of the kit: houses cut into the foot of the rim, the
 * tall cairn that marks their village from across the plain, the small cairns they stack, the
 * dry stone channels they tend, their jars and their sitting stones.
 *
 * Everything is the world's own rock (the tones of `WORLDS.mars.ground`), laid in courses
 * like the strata of the rim behind it, with one warm light in doors, windows and lanterns
 * (`FOLK_TONES.light`): two materials in all, the kit's paint and one `glow`, so a whole
 * village merges into two meshes and compiles nothing.
 *
 * Fronts face -Z, as every prop's does.
 */
import * as THREE from 'three';
import { WORLDS } from '../../../config';
import { Sculpt, asProp, lit, painted, type ColliderSpec } from '../../../world/props';
import { FOLK_TONES } from './folk';

const GROUND = WORLDS.mars.ground;
/** Hewn faces, living rock, its shaded courses, and the ledges where dust lies in the light. */
const STONE = {
  face: GROUND.peak,
  rock: GROUND.rock,
  dark: GROUND.rockDark,
  ledge: GROUND.groundLight,
  bed: GROUND.crater,
  pale: GROUND.bed ?? GROUND.groundLight,
} as const;
const GLOW = 1.3;
const TAU = Math.PI * 2;

/** The front room of a house: what stands on the village's own ground. */
const HOUSE = { width: 4.4, depth: 2.3, height: 3.2 } as const;
/** The round footprint the settlement keeps for it. */
export const HOUSE_RADIUS = 2.4;

/** A block with four battered walls, standing on y = `at[1]`: its foot is `w` by `d`, its top narrower by `taper`. */
function block(s: Sculpt, w: number, d: number, h: number, taper: number, color: string, at: readonly [number, number, number], yaw = 0): void {
  const corner = w / 2 / Math.SQRT1_2;
  s.cyl(corner * taper, corner, h, 4, color, { p: [at[0], at[1] + h / 2, at[2]], r: [0, yaw, 0], s: [1, 1, d / w] });
}

/** A small pile of flat stones, the top one pale: the folk's mark. Stands on y = `y`. */
function stack(s: Sculpt, x: number, y: number, z: number, radius: number, stones: number, turn: number): number {
  let top = y;
  for (let i = 0; i < stones; i++) {
    const t = stones > 1 ? i / (stones - 1) : 0;
    const r = radius * (1 - 0.52 * t);
    const h = radius * (0.5 - 0.14 * t);
    const color = i === stones - 1 ? STONE.ledge : i % 2 === 0 ? STONE.rock : STONE.dark;
    s.cyl(r * 0.82, r, h, 6, color, {
      p: [x + Math.sin(turn + i * 2.3) * radius * 0.09, top + h / 2, z + Math.cos(turn + i * 1.7) * radius * 0.09],
      r: [0, turn + i * 0.8, 0],
      s: [1, 1, 0.84],
    });
    top += h * 0.94;
  }
  return top;
}

/**
 * A house of the Canal folk: a front room hewn square, with a lit door and windows, and
 * behind it the rock it is cut from, rising in courses for `back` metres to where it meets the
 * rim. `back` is measured by whoever stands the house (the rim is not straight).
 */
export function makeCliffHouse(opts: { variant?: number; back?: number } = {}): THREE.Group {
  const v = opts.variant ?? 0;
  const W = HOUSE.width;
  const D = HOUSE.depth;
  const H = HOUSE.height + 0.22 * (v % 3);
  const L = Math.max(3, opts.back ?? 6);
  const s = new Sculpt();
  const l = new Sculpt();
  const solid: ColliderSpec[] = [{ shape: 'box', half: [W / 2, H / 2, D / 2], at: [0, H / 2, 0] }];

  // The front room, let into the ground so that no daylight shows under it on a slope.
  block(s, W, D, H + 0.5, 0.94, STONE.face, [0, -0.5, 0]);
  // A course line round it at shoulder height, and the roof's own slab.
  s.box(W * 0.985, 0.1, D * 0.985, STONE.rock, { p: [0, 1.62, 0] });
  s.box(W * 0.97, 0.16, D * 0.97, STONE.ledge, { p: [0, H + 0.03, 0] });

  // The door: two jambs and a lintel standing proud of the wall, and the light of the room.
  const front = -D / 2;
  for (const side of [-1, 1]) s.box(0.24, 2.1, 0.34, STONE.ledge, { p: [side * 0.6, 1.05, front - 0.06] });
  s.box(1.72, 0.3, 0.4, STONE.ledge, { p: [0, 2.25, front - 0.07] });
  s.box(1.0, 0.1, 0.3, STONE.dark, { p: [0, 2.45, front - 0.04] });
  l.box(0.96, 1.96, 0.06, '#ffffff', { p: [0, 1.0, front - 0.06] });
  // The doorstep: two slabs, worn.
  s.box(2.0, 0.24, 0.9, STONE.ledge, { p: [0, 0.0, front - 0.5] });
  s.box(1.3, 0.2, 0.5, STONE.face, { p: [0, -0.02, front - 1.05], r: [0, 0.06 * (v % 2 ? 1 : -1), 0] });

  // Windows: a small deep one each side, or on one side the family's cloth.
  const window = (x: number, y: number): void => {
    s.box(0.66, 0.8, 0.26, STONE.ledge, { p: [x, y, front + 0.03] });
    l.box(0.42, 0.56, 0.06, '#ffffff', { p: [x, y, front - 0.09] });
  };
  window(1.4, 2.2);
  if (v % 2 === 0) {
    window(-1.4, 2.2);
  } else {
    s.box(0.66, 0.06, 0.08, STONE.dark, { p: [-1.4, 2.62, front - 0.1] });
    s.box(0.5, 1.25, 0.04, FOLK_TONES.cloth, { p: [-1.4, 1.98, front - 0.1] });
    s.box(0.5, 0.12, 0.045, FOLK_TONES.cloak, { p: [-1.4, 1.5, front - 0.1] });
  }

  // Stones along the roof's front edge, and a small cairn on one corner.
  for (let i = -2; i <= 2; i++) {
    s.box(0.6, 0.24, 0.44, (i + v) % 2 === 0 ? STONE.rock : STONE.face, { p: [i * 0.84, H + 0.22, front + 0.42], r: [0, 0.07 * ((i * 3 + v) % 3 - 1), 0] });
  }
  stack(s, v % 2 === 0 ? 1.45 : -1.45, H + 0.1, 0.45, 0.34, 4, v * 1.3);

  // The rock it is cut from: courses that rise and widen towards the rim, a pale ledge on each.
  const steps = Math.max(2, Math.min(4, Math.round(L / 3.6)));
  const run = L / steps;
  for (let k = 0; k < steps; k++) {
    // No two houses step back at the same places: the ledges of a row do not line up.
    const jog = k === 0 ? 0 : (((v * 3 + k * 5) % 4) - 1.5) * 0.36;
    const length = run + 1.3;
    const z = D / 2 - 0.3 + k * run + length / 2 + jog;
    const w = W + 0.5 + 0.5 * k + ((v + k) % 2) * 0.3;
    const h = H + 0.55 + 1.15 * k + 0.16 * ((v + k) % 3);
    const shift = (((v * 7 + k * 3) % 5) - 2) * 0.11;
    const dark = (k + v) % 2 === 1;
    block(s, w, length, h + 1, 0.965, dark ? STONE.dark : STONE.rock, [shift, -1, z], 0.02 * (((v + k * 2) % 3) - 1));
    solid.push({ shape: 'box', half: [w / 2, h / 2, length / 2], at: [shift, h / 2, z] });
    // A course of the other stone half way up, as the rim's strata run, and the lit ledge on top.
    s.box(w * 0.995, 0.22, length * 0.995, dark ? STONE.rock : STONE.dark, { p: [shift, h * 0.56, z] });
    s.box(w * 0.93, 0.14, length * 0.93, dark ? STONE.face : STONE.ledge, { p: [shift, h + 0.03, z] });
  }

  const body = s.build();
  const glass = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(glass, FOLK_TONES.light, GLOW));
  return asProp(group, 'cliff-house', solid, { owned: [body, glass] });
}

/**
 * The great cairn: flat stones stacked in a tapering tower with a lantern under its cap
 * stone. It is what shows of the village from the mesa and from the road.
 */
export function makeCairnTower(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  const courses = 11;
  let y = -0.3;
  for (let i = 0; i < courses; i++) {
    const t = i / (courses - 1);
    const r = 1.28 - 0.78 * t;
    const h = 0.66 - 0.14 * t;
    s.cyl(r * 0.9, r, h, 7, i % 3 === 2 ? STONE.ledge : i % 2 === 0 ? STONE.rock : STONE.dark, {
      p: [Math.sin(i * 2.1) * 0.07, y + h / 2, Math.cos(i * 1.7) * 0.07],
      r: [0, i * 0.55, 0],
      s: [1, 1, 0.9],
    });
    y += h * 0.95;
  }
  // The lantern: four small stones for posts, the light between them, a cap and a finial.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    s.box(0.14, 0.62, 0.14, STONE.dark, { p: [Math.sin(a) * 0.36, y + 0.31, Math.cos(a) * 0.36], r: [0, a, 0] });
  }
  l.cyl(0.27, 0.27, 0.5, 6, '#ffffff', { p: [0, y + 0.31, 0] });
  s.cyl(0.4, 0.62, 0.22, 7, STONE.rock, { p: [0, y + 0.72, 0] });
  stack(s, 0, y + 0.82, 0, 0.3, 3, 0.6);
  // A cloth tied round it, half way up.
  s.torus(0.92, 0.07, 4, 9, FOLK_TONES.cloth, { p: [0, 2.72, 0], r: [Math.PI / 2, 0, 0] });

  const body = s.build();
  const lamp = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(lamp, FOLK_TONES.light, GLOW + 0.3));
  return asProp(group, 'cairn-tower', [{ shape: 'cylinder', halfHeight: (y + 0.9) / 2, radius: 1.15, at: [0, (y + 0.9) / 2, 0] }], { owned: [body, lamp] });
}
/** The round footprint of the great cairn. */
export const TOWER_RADIUS = 1.45;

/** A cairn as tall as one of the folk: what they stack, and what marks the way to them. */
export function makeCairn(variant = 0, size = 1): THREE.Group {
  const s = new Sculpt();
  const top = stack(s, 0, -0.12, 0, 0.62 * size, 5 + (variant % 2), variant * 1.9);
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'cairn', [{ shape: 'cylinder', halfHeight: top / 2, radius: 0.5 * size, at: [0, top / 2, 0] }], { owned: [body] });
}

/** Geometry of one trail cairn in the space of its foot, for a row of them merged into one mesh. */
export function sculptCairn(s: Sculpt, x: number, y: number, z: number, variant: number, size: number): number {
  return stack(s, x, y - 0.14, z, 0.62 * size, 5 + (variant % 2), variant * 1.9);
}

/**
 * A length of dry stone channel: two kerbs of set stones, a bed of darker ground with pale
 * pebbles, and an upright slab at one end for a sluice. Nothing solid: the rover drives over it.
 * It runs along X.
 */
export function makeChannel(variant = 0): THREE.Group {
  const s = new Sculpt();
  const LENGTH = 3.4;
  s.box(LENGTH, 0.1, 0.62, STONE.bed, { p: [0, 0.0, 0] });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x = -LENGTH / 2 + 0.3 + i * ((LENGTH - 0.6) / 5);
      s.box(0.56, 0.3, 0.26, (i + variant + (side > 0 ? 1 : 0)) % 2 === 0 ? STONE.rock : STONE.face, {
        p: [x, 0.05, side * 0.43],
        r: [0, 0.09 * (((i * 5 + variant) % 3) - 1), 0],
      });
    }
  }
  for (let i = 0; i < 5; i++) {
    s.box(0.14, 0.07, 0.12, STONE.pale, { p: [-1.3 + i * 0.62 + 0.1 * ((i + variant) % 2), 0.07, 0.16 * (((i * 3 + variant) % 3) - 1)], r: [0, i * 1.1, 0] });
  }
  s.box(0.1, 0.5, 0.74, STONE.ledge, { p: [LENGTH / 2 - 0.05, 0.2, 0] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'stone-channel', [], { owned: [body] });
}

/** Clay jars with dark rims: carried to and fro. */
export function makeJars(variant = 0): THREE.Group {
  const s = new Sculpt();
  const at: readonly (readonly [number, number, number])[] = variant % 2 === 0 ? [[-0.3, 0, 0.05], [0.32, 0, -0.06], [0.02, 0, 0.42]] : [[-0.26, 0, 0], [0.3, 0, 0.12]];
  at.forEach(([x, , z], i) => {
    const k = 1 - 0.14 * i;
    s.lathe([[0.16 * k, 0], [0.3 * k, 0.2 * k], [0.32 * k, 0.42 * k], [0.2 * k, 0.62 * k], [0.15 * k, 0.7 * k]], 7, i % 2 === 0 ? STONE.ledge : STONE.face, { p: [x, 0, z] });
    s.torus(0.16 * k, 0.035, 4, 7, FOLK_TONES.cloth, { p: [x, 0.7 * k, z], r: [Math.PI / 2, 0, 0] });
  });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'jars', [{ shape: 'cylinder', halfHeight: 0.33, radius: 0.55, at: [0, 0.33, 0.1] }], { owned: [body] });
}

/** A flat stone to sit on, with a smaller one for a foot rest. */
export function makeSeat(): THREE.Group {
  const s = new Sculpt();
  s.cyl(0.6, 0.72, 0.34, 7, STONE.rock, { p: [0, 0.14, 0], s: [1, 1, 0.78] });
  s.cyl(0.5, 0.6, 0.06, 7, STONE.ledge, { p: [0, 0.34, 0], s: [1, 1, 0.78] });
  s.cyl(0.24, 0.3, 0.2, 6, STONE.dark, { p: [0.1, 0.07, -0.72] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'stone-seat', [{ shape: 'cylinder', halfHeight: 0.18, radius: 0.64, at: [0, 0.18, 0] }], { owned: [body] });
}
