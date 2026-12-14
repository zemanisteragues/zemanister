/**
 * The moon's own: the Burrowers and their settlement.
 *
 * They live under the regolith, so what shows is little: low dust-coloured domes with a warm
 * round door, the mouths of their burrows (a rimmed hole a Burrower stands in up to its
 * middle, and ducks into when the rover comes close), beds of moonshrooms they tend, a
 * sieve, a few baskets, short warm lamps by the doors, and one tall periscope lamp that is
 * seen from the west ring road.
 *
 * The ground is the moon's `life.settlement`: free regolith by the western rim, 36 m off the
 * ring road between the gym and the lake, clear of every place, road, crater and the launch
 * complex.
 *
 * WHAT IT COSTS TO DRAW. The moon was at its limit of draw calls before anyone lived on it,
 * so the whole settlement is four: everything that stands still is baked by the settlement
 * helper into one painted mesh and one self-lit mesh (the burrows' own material: the warm
 * door glass and the teal gills and lamps are vertex colours of one mesh, where the kit's
 * `lit` would be a mesh per colour), and the Burrowers are drawn with their stub legs and
 * their lamp stalk baked into the body, which leaves a body mesh and their lamps. Where there
 * are shadows the painted mesh and the bodies cast: two more. That is why the lamps and the
 * periscope are furniture of the place here, not the helper's `lights` and `skyline`, each
 * of which is a mesh or two of its own.
 *
 * The moon's pack calls `declareMoonLife(host, fence)` once, from its `build`.
 */
import * as THREE from 'three';
import { PALETTE } from '../../config';
import type { GameContext, System, WorldHost } from '../../types';
import { Sculpt, asProp, painted } from '../props';
import { createBeings, type Beings } from './beings/beings';
import type { SpeciesDef } from './beings/species';
import { makeFence, type Fence } from './fence';
import { declareSettlement, type Settlement } from './settlement';

const DUST = '#aaa3c6';
const DUST_DARK = '#7f79a2';
const DUST_LIGHT = '#cfc9e4';
const WARM = PALETTE.accent3;
const TEAL = PALETTE.accent2;
const DARK = '#221f3a';

const TAU = Math.PI * 2;

/**
 * The Burrowers: shy, round and dust-coloured, with a miner's lamp on a stalk, which is what
 * shows of them from across the plain. They duck when the rover comes close, into their
 * burrow if they stand in one.
 */
export const MOON_BURROWER: SpeciesDef = {
  id: 'moon:burrower',
  name: 'Burrowers',
  size: 0.78,
  body: { shape: 'blob', width: 1.02, patch: 0.52 },
  colors: { skin: '#b7afd4', belly: '#dcd6ee', accent: '#35e0cf', limb: '#6b6690', glow: '#35e0cf' },
  eyes: { count: 2, size: 0.14, height: 0.64, spread: 0.4 },
  limbs: { kind: 'legs', count: 2, length: 0.2, width: 0.11, splay: 0.14 },
  ornament: { kind: 'antenna', size: 0.34, glow: true, sway: 0.7 },
  gait: { kind: 'waddle', speed: 1.1 },
  manner: { react: 'duck', notice: 26 },
};

/* ------------------------------------------------------------------ light */

/**
 * The one self-lit material of the burrows. Its colours are the vertices' own, brighter than
 * white where they should take the bloom, so door glass, gills and lamps of two colours bake
 * into a single mesh. The same kind of material as the lamps of the moon's places: no shader
 * program of its own.
 */
let light: THREE.MeshBasicMaterial | null = null;

function lightMaterial(): THREE.MeshBasicMaterial {
  light ??= new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  return light;
}

/** A self-lit mesh of the burrows from sculpted parts, `gain` times as bright as their colours. */
function glowing(parts: Sculpt, gain: number): { mesh: THREE.Mesh; geometry: THREE.BufferGeometry } {
  const geometry = parts.fade(() => gain).build();
  return { mesh: new THREE.Mesh(geometry, lightMaterial()), geometry };
}

/** Beyond this many metres the still parts of the burrows are not drawn: by detail, low to high. */
const SEEN_WITHIN = [120, 150, 170] as const;
/** They come back a little before the distance at which they went: no flicker on the line. */
const SEEN_AGAIN = 0.94;
/** A camera above this is looking at the whole map and sees everything (as core/farcull has it). */
const HIGH_VIEW = 70;

/**
 * What the burrows need of the world, whether their site is awake or not.
 *
 * Their light: the material is parked on a hidden mesh under the world, so that the load
 * draws with it once and the burrows, built later in the background, bring nothing new to the
 * first frame they show in. This system owns the material.
 *
 * And their distance: baked into two meshes the place is some thirty metres across, which
 * the far-cull takes for a landmark and never hides, so from the landing pad its domes would
 * cost two draw calls and six thousand triangles for a dozen pixels. Here the still parts
 * go once a dome is too small to make out, at about the distance the far-cull would let a
 * single dome go. (The Burrowers are the far-cull's: it judges them one by one.)
 */
function tendBurrows(ctx: GameContext, id: string, center: readonly [number, number]): System {
  const parts = new Sculpt();
  parts.box(0.1, 0.1, 0.1, WARM);
  const geometry = parts.build();
  const swatch = new THREE.Mesh(geometry, lightMaterial());
  swatch.name = 'moon:burrow-light';
  swatch.visible = false;
  ctx.scene.add(swatch);

  /** Everything of the place that stands still: the group of its prop set, looked for once, when its site is built. */
  let still: THREE.Object3D | null = null;
  let looked = false;
  const look = (): void => {
    if (ctx.worlds.site(id)?.state !== 'ready') return;
    looked = true;
    still = ctx.scene.getObjectByName(`site:${id}`)?.children.find((child) => child.name === id) ?? null;
  };

  return {
    update() {
      if (!looked) look();
      if (!still) return;
      const detail = ctx.quality.settings.detail;
      const reach = SEEN_WITHIN[detail >= 0.9 ? 2 : detail >= 0.6 ? 1 : 0] * (still.visible ? 1 : SEEN_AGAIN);
      const eye = ctx.camera.position;
      still.visible = eye.y > HIGH_VIEW || Math.hypot(eye.x - center[0], eye.z - center[1]) < reach;
    },
    dispose() {
      swatch.removeFromParent();
      geometry.dispose();
      light?.dispose();
      light = null;
      still = null;
    },
  };
}

/* ------------------------------------------------------------------ props */

/** Points of a ring of `count` corners at height `y`, appended to `out`. */
function ring(out: number[], radius: number, y: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    out.push(Math.sin(a) * radius, y, Math.cos(a) * radius);
  }
}

/**
 * A burrow: the dome over a Burrower's home. Low, heaped with dust, with a round door at the
 * front (-Z) that glows from inside, a porthole either side and a vent pipe.
 */
export function makeBurrow(opts: { radius?: number; variant?: number } = {}): THREE.Group {
  const R = opts.radius ?? 2.2;
  const variant = opts.variant ?? 0;
  const H = R * 0.74;
  const s = new Sculpt();
  const l = new Sculpt();
  // The mound: a skirt of loose dust, the dome, a paler cap.
  s.lathe([[R * 1.12, 0], [R * 1.02, H * 0.14], [R * 0.9, H * 0.42], [R * 0.66, H * 0.74], [R * 0.34, H * 0.94], [0, H]], 9, DUST);
  s.lathe([[R * 0.36, H * 0.935], [R * 0.2, H * 1.0], [0, H * 1.02]], 9, DUST_LIGHT);
  s.torus(R * 1.08, R * 0.07, 4, 9, DUST_DARK, { p: [0, R * 0.04, 0], r: [Math.PI / 2, 0, 0] });
  // The door: a short tunnel with a round frame and the warm light of the room behind it.
  const doorR = R * 0.3;
  const dz = -R * 0.9;
  s.cyl(doorR * 1.25, doorR * 1.35, R * 0.5, 8, DUST_DARK, { p: [0, doorR * 1.05, dz + R * 0.1], r: [Math.PI / 2, 0, 0] });
  s.torus(doorR * 1.12, doorR * 0.2, 4, 8, DUST_LIGHT, { p: [0, doorR * 1.05, dz - R * 0.16] });
  l.cyl(doorR, doorR, 0.04, 8, WARM, { p: [0, doorR * 1.05, dz - R * 0.165], r: [Math.PI / 2, 0, 0] });
  s.box(doorR * 2.1, 0.06, R * 0.34, DUST_DARK, { p: [0, 0.03, dz - R * 0.3] });
  // Portholes, either side of the door.
  for (const side of [-1, 1]) {
    const a = side * 0.95;
    const px = Math.sin(a) * R * 0.8;
    const pz = -Math.cos(a) * R * 0.8;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5, -a, 0, 'YXZ'));
    s.cyl(R * 0.13, R * 0.13, 0.1, 6, DUST_DARK, { p: [px, H * 0.56, pz], q: q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))) });
    l.cyl(R * 0.09, R * 0.09, 0.12, 6, WARM, { p: [px, H * 0.56, pz], q: q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))) });
  }
  // The vent: a bent pipe at the back, every burrow's a little different.
  const vx = (variant % 2 === 0 ? 1 : -1) * R * 0.34;
  const vh = H * (0.5 + 0.12 * (variant % 3));
  s.cyl(0.11, 0.13, vh, 6, DUST_DARK, { p: [vx, H * 0.8 + vh / 2, R * 0.3] });
  s.cyl(0.17, 0.12, 0.1, 6, DARK, { p: [vx, H * 0.8 + vh + 0.05, R * 0.3] });

  const body = s.build();
  const glass = glowing(l, 1.5);
  const hull: number[] = [];
  ring(hull, R * 1.1, 0, 10);
  ring(hull, R * 0.9, H * 0.42, 10);
  ring(hull, R * 0.4, H * 0.92, 8);
  hull.push(0, H, 0);
  const group = new THREE.Group();
  group.add(painted(body), glass.mesh);
  return asProp(group, 'burrow', [{ shape: 'hull', points: hull }], { owned: [body, glass.geometry] });
}

/**
 * The mouth of a burrow: a hole with a packed rim. A Burrower stands in it and goes below when
 * the rover comes near. Nothing solid: the rover drives over it.
 */
export function makeBurrowMouth(): THREE.Group {
  const s = new Sculpt();
  s.torus(0.6, 0.14, 4, 9, DUST_DARK, { p: [0, 0.05, 0], r: [Math.PI / 2, 0, 0] });
  s.torus(0.72, 0.07, 4, 9, DUST_LIGHT, { p: [0, 0.02, 0], r: [Math.PI / 2, 0, 0] });
  s.cyl(0.55, 0.55, 0.02, 9, DARK, { p: [0, 0.06, 0] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'burrow-mouth', [], { owned: [body] });
}

/** A bed of moonshrooms: a low ring of stones round a few pale caps with glowing gills. */
export function makeShroomBed(variant = 0): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + variant;
    s.box(0.3, 0.16, 0.2, i % 2 === 0 ? DUST_DARK : DUST, { p: [Math.cos(a) * 0.82, 0.08, Math.sin(a) * 0.82], r: [0, -a, 0] });
  }
  s.cyl(0.8, 0.8, 0.05, 8, '#4f4a72', { p: [0, 0.025, 0] });
  const caps: readonly (readonly [number, number, number])[] = [[0, 0, 0.42], [0.36, 0.2, 0.3], [-0.3, 0.26, 0.26], [0.1, -0.4, 0.22], [-0.38, -0.2, 0.18]];
  for (const [x, z, h] of caps) {
    s.cyl(0.035, 0.05, h, 5, DUST_LIGHT, { p: [x, h / 2, z] });
    s.cyl(0.02, 0.16 + h * 0.2, 0.1, 6, '#e8e4f6', { p: [x, h + 0.04, z] });
    l.cyl(0.13 + h * 0.18, 0.13 + h * 0.18, 0.02, 6, TEAL, { p: [x, h - 0.015, z] });
  }
  const body = s.build();
  const gills = glowing(l, 1.3);
  const group = new THREE.Group();
  group.add(painted(body), gills.mesh);
  return asProp(group, 'shroom-bed', [{ shape: 'cylinder', halfHeight: 0.1, radius: 0.85, at: [0, 0.1, 0] }], { owned: [body, gills.geometry] });
}

/** A dust sieve on a trestle: what a Burrower mends. */
export function makeSieve(): THREE.Group {
  const s = new Sculpt();
  for (const x of [-0.5, 0.5]) {
    s.beam([x, 0, -0.3], [x, 0.7, 0], 0.07, 0.07, DUST_DARK);
    s.beam([x, 0, 0.3], [x, 0.7, 0], 0.07, 0.07, DUST_DARK);
  }
  s.box(1.2, 0.06, 0.7, '#4a4670', { p: [0, 0.76, 0], r: [0.22, 0, 0] });
  s.box(1.26, 0.1, 0.06, DUST_LIGHT, { p: [0, 0.84, -0.33], r: [0.22, 0, 0] });
  s.box(1.26, 0.1, 0.06, DUST_LIGHT, { p: [0, 0.69, 0.33], r: [0.22, 0, 0] });
  s.lathe([[0, 0], [0.5, 0], [0.3, 0.2], [0, 0.26]], 7, DUST_LIGHT, { p: [0, 0, 0.75] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'sieve', [{ shape: 'box', half: [0.62, 0.42, 0.4], at: [0, 0.42, 0] }], { owned: [body] });
}

/** Baskets of sifted dust: carried to and fro. */
export function makeBaskets(variant = 0): THREE.Group {
  const s = new Sculpt();
  const at: readonly (readonly [number, number, number])[] = variant % 2 === 0 ? [[-0.32, 0, 0], [0.34, 0, 0.1], [0, 0.42, 0.04]] : [[-0.26, 0, 0.1], [0.3, 0, -0.08]];
  for (const [x, y, z] of at) {
    s.cyl(0.3, 0.24, 0.42, 7, '#6b6690', { p: [x, y + 0.21, z] });
    s.cyl(0.31, 0.31, 0.05, 7, DUST_LIGHT, { p: [x, y + 0.42, z] });
    s.cyl(0.24, 0.24, 0.02, 7, DUST, { p: [x, y + 0.44, z] });
  }
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'baskets', [{ shape: 'cylinder', halfHeight: 0.3, radius: 0.6, at: [0, 0.3, 0] }], { owned: [body] });
}

/** A flat stone to sit on. */
export function makeSittingStone(): THREE.Group {
  const s = new Sculpt();
  s.cyl(0.62, 0.74, 0.3, 7, DUST_DARK, { p: [0, 0.15, 0], s: [1, 1, 0.8] });
  s.cyl(0.5, 0.62, 0.06, 7, DUST, { p: [0, 0.33, 0], s: [1, 1, 0.8] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'sitting-stone', [{ shape: 'cylinder', halfHeight: 0.18, radius: 0.66, at: [0, 0.18, 0] }], { owned: [body] });
}

/** A short lamp post with a warm head, as stands by a burrow's door. */
export function makeBurrowLamp(opts: { height?: number } = {}): THREE.Group {
  const H = opts.height ?? 1.3;
  const s = new Sculpt();
  const l = new Sculpt();
  s.box(0.24, 0.12, 0.24, '#2a2742', { p: [0, 0.06, 0] });
  s.box(0.08, H, 0.08, '#4a4670', { p: [0, H / 2, 0] });
  s.cyl(0.26, 0.05, 0.1, 6, '#2a2742', { p: [0, H + 0.25, 0] });
  l.cyl(0.13, 0.1, 0.24, 6, WARM, { p: [0, H + 0.1, 0] });
  const body = s.build();
  const head = glowing(l, 1.7);
  const group = new THREE.Group();
  group.add(painted(body), head.mesh);
  return asProp(group, 'burrow-lamp', [{ shape: 'cylinder', halfHeight: H / 2, radius: 0.09, at: [0, H / 2, 0] }], { owned: [body, head.geometry] });
}

/**
 * The periscope: a tall jointed pipe with a hooded lamp, by which the Burrowers look out
 * without coming up. It is what shows of the settlement from the ring road.
 */
export function makePeriscope(opts: { height?: number } = {}): THREE.Group {
  const H = opts.height ?? 7.2;
  const s = new Sculpt();
  const l = new Sculpt();
  s.lathe([[0.95, 0], [0.8, 0.22], [0.42, 0.5], [0.2, 0.62], [0, 0.64]], 8, DUST);
  s.cyl(0.13, 0.17, H * 0.5, 6, DUST_DARK, { p: [0, 0.5 + H * 0.25, 0] });
  s.cyl(0.2, 0.2, 0.16, 6, DUST_LIGHT, { p: [0, 0.5 + H * 0.5, 0] });
  s.cyl(0.1, 0.13, H * 0.42, 6, DUST_DARK, { p: [0, 0.5 + H * 0.71, 0] });
  // The head: a hood looking out over the road, with the lamp under it.
  s.box(0.5, 0.36, 0.62, DUST_DARK, { p: [0, H + 0.08, -0.12] });
  s.box(0.6, 0.07, 0.8, DUST_LIGHT, { p: [0, H + 0.3, -0.16] });
  l.box(0.36, 0.22, 0.06, TEAL, { p: [0, H + 0.08, -0.45] });
  l.cyl(0.07, 0.07, 0.07, 6, TEAL, { p: [0, 0.5 + H * 0.5 + 0.14, 0] });
  // Rungs up the lower pipe.
  for (let y = 1; y < H * 0.5; y += 0.5) s.box(0.5, 0.04, 0.04, DUST_LIGHT, { p: [0, y + 0.5, -0.17] });
  const body = s.build();
  const lamp = glowing(l, 1.7);
  const group = new THREE.Group();
  group.add(painted(body), lamp.mesh);
  return asProp(
    group,
    'periscope',
    [
      { shape: 'cylinder', halfHeight: 0.32, radius: 0.9, at: [0, 0.32, 0] },
      { shape: 'cylinder', halfHeight: H / 2, radius: 0.18, at: [0, H / 2 + 0.5, 0] },
    ],
    { owned: [body, lamp.geometry] },
  );
}

/* ------------------------------------------------------------- settlement */

/** The site of the settlement. */
const BURROWS = 'moon:burrows';
/** The gap in the ring of burrows faces the west ring road, where visitors come from. */
const ROAD_BEARING = 117;

/** `host.install` calls `declareMoonLife` makes with the world: what tends the burrows from afar, and the beings. */
export const MOON_LIFE_STEPS = 2;

/**
 * The moon's beings and their settlement. Installs what tends the burrows and the beings with
 * the world (two steps) and declares the settlement as a site, built in the background in slices.
 * `fence` is the moon's (the one the plants use); one is made if none is given.
 */
export async function declareMoonLife(host: WorldHost, fence?: Fence): Promise<{ beings: Beings | null; settlement: Settlement }> {
  const shared = fence ?? makeFence(host.ctx, 'moon');
  const detail = host.ctx.quality.settings.detail;
  // Thinned as the helper thins its own lamps.
  const lamps = detail >= 0.9 ? 4 : detail >= 0.6 ? 3 : 2;
  const ground = host.world.life.settlement;
  await host.install('moon:burrows-far', 'Trimming the lamps', (ctx) => tendBurrows(ctx, BURROWS, ground?.center ?? host.world.center));
  const beings = await host.install('moon:beings', 'Waking the Burrowers', (ctx) =>
    // Twelve at home and two abroad; legs and lamp stalk baked into the body.
    createBeings(ctx, 'moon', { fence: shared, species: [{ def: MOON_BURROWER, capacity: 16, merged: true }] }),
  );
  const settlement = declareSettlement(host, {
    beings,
    fence: shared,
    id: BURROWS,
    label: 'Digging out the burrows',
    layout: { kind: 'ring', at: 0.68, open: { bearing: ROAD_BEARING, width: 84 } },
    dwellings: [
      { make: (i) => makeBurrow({ radius: 2.3, variant: i }), count: 4, radius: 2.6, door: 3.4 },
      { make: (i) => makeBurrow({ radius: 1.7, variant: i + 1 }), count: 2, radius: 2.0, door: 2.7 },
    ],
    furniture: [
      // First, while the yard is empty: it stands near the middle, and everything else finds room round it.
      { make: () => makePeriscope(), count: 1, radius: 1.1, spot: 'gaze' },
      // As many as find room between the domes of this ring.
      { make: () => makeBurrowMouth(), count: 4, radius: 0.75, spot: 'burrow', where: 'doors', solid: false },
      { make: (i) => makeShroomBed(i * 1.3), count: 2, radius: 0.95, spot: 'tend' },
      { make: () => makeSieve(), count: 1, radius: 0.9, spot: 'mend' },
      { make: (i) => makeBaskets(i), count: 2, radius: 0.7, spot: 'carry', where: 'rim' },
      { make: () => makeSittingStone(), count: 2, radius: 0.8, spot: 'rest' },
      { make: () => makeBurrowLamp(), count: lamps, radius: 0.3, spot: null, where: 'doors' },
    ],
    people: [{ species: MOON_BURROWER, count: 12 }],
    // Two out in the open, except at low detail: one roamer a hundred metres off keeps the
    // whole people in the picture from the gym to the lake, two draw calls the moon has not
    // got to spare there.
    roam: detail >= 0.6 ? { species: MOON_BURROWER, count: 2, inner: 30, outer: 100 } : undefined,
  });
  return { beings, settlement };
}
