/**
 * Mercury's own: the Sunchasers and their caravan.
 *
 * Small mirror-plated beings on stilts who keep ahead of the dawn. They do not build: they
 * travel, and what stands on the night side west of the Gnomon is a caravan at rest. Parasol
 * tents on sleds, drawn up in two lines with a lane between them, each with its parasol
 * furled half way and its mirrors folded on its back; racks of mirrors being mended, a sled
 * of water casks, cold lamps, and one tall heliograph mast that shows from the Rim Run.
 *
 * The ground is the world's `life.settlement`: in the dark, inside the Rim Run, just past the
 * south-west scarp.
 */
import * as THREE from 'three';
import type { WorldHost } from '../../../types';
import { createBeings, declareSettlement, type Beings, type Settlement, type SpeciesDef } from '../../../world/life';
import type { Fence } from '../../../world/life/fence';
import { Sculpt, asProp, lit, painted } from '../../../world/props';
import { AMBER, COLD } from './layout';

const MIRROR = '#eef3f9';
const MIRROR_EDGE = '#aab6c4';
const CLOTH = '#4b4640';
const CLOTH_DARK = '#34302c';
const CLOTH_LIGHT = '#8a8177';
const WOOD = '#6d5f4e';
const IRON = '#3c3833';
const TAU = Math.PI * 2;

/** Mercury. Small mirror-plated beings on stilts who keep ahead of the dawn. */
export const SUNCHASER: SpeciesDef = {
  id: 'mercury:sunchaser',
  name: 'Sunchasers',
  size: 0.6,
  body: { shape: 'blob', width: 1.05, patch: 0.4 },
  colors: { skin: '#cfd8e3', belly: '#f1f5fa', accent: AMBER, limb: IRON, glow: AMBER },
  eyes: { count: 2, size: 0.13, height: 0.66, glow: true },
  // Stilts: nearly twice the body's height.
  limbs: { kind: 'legs', count: 2, length: 1.05, width: 0.055, splay: 0.1 },
  ornament: { kind: 'none' },
  gait: { kind: 'waddle', speed: 2.1 },
  manner: { react: 'bob', notice: 24 },
  // Three folded mirrors fanned out on the back, each with its amber hinge.
  extra(paint, _glow, { h, w, d }) {
    for (const k of [-1, 0, 1]) {
      paint.box(w * 0.46, h * 0.9, h * 0.035, MIRROR, { p: [k * w * 0.3, h * (0.88 - Math.abs(k) * 0.08), d * 0.42], r: [-0.42, k * 0.5, k * 0.16] });
      paint.box(w * 0.5, h * 0.07, h * 0.05, AMBER, { p: [k * w * 0.3, h * (0.44 - Math.abs(k) * 0.08), d * 0.24], r: [-0.42, k * 0.5, k * 0.16] });
    }
    // A plated brow over the eyes.
    paint.box(w * 0.62, h * 0.07, h * 0.16, MIRROR_EDGE, { p: [0, h * 0.84, -d * 0.36], r: [0.35, 0, 0] });
  },
};

/**
 * A parasol tent on its sled, door towards -Z. The parasol is the roof: silver on top to throw
 * the day back, furled a little differently on every tent; the mirrors ride folded on the back.
 */
export function makeParasolTent(variant = 0): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  const R = 1.45;
  const deck = 0.5;
  const wall = 1.45;
  // The sled: two runners with turned-up noses, cross bars, a plank deck.
  for (const side of [-1, 1]) {
    const z = side * 1.05;
    s.box(4.1, 0.14, 0.2, IRON, { p: [0, 0.07, z] });
    s.box(0.7, 0.14, 0.2, IRON, { p: [2.28, 0.24, z], r: [0, 0, 0.55] });
    s.box(0.7, 0.14, 0.2, IRON, { p: [-2.28, 0.24, z], r: [0, 0, -0.55] });
    for (const x of [-1.3, 0, 1.3]) s.box(0.12, deck - 0.14, 0.12, WOOD, { p: [x, 0.14 + (deck - 0.14) / 2, z] });
  }
  s.box(3.7, 0.12, 2.5, WOOD, { p: [0, deck, 0] });
  // The tent: a drum of dark cloth, a paler band, a flap either side of the door.
  s.cyl(R * 0.92, R, wall, 8, CLOTH, { p: [0, deck + 0.06 + wall / 2, 0] });
  s.cyl(R * 0.94, R * 0.94, 0.16, 8, CLOTH_LIGHT, { p: [0, deck + wall * 0.72, 0] });
  for (const side of [-1, 1]) s.box(0.34, wall * 0.78, 0.08, CLOTH_DARK, { p: [side * 0.52, deck + 0.06 + wall * 0.39, -R * 0.93], r: [0, side * 0.3, 0] });
  l.box(0.62, wall * 0.66, 0.06, '#ffffff', { p: [0, deck + 0.08 + wall * 0.33, -R * 0.9] });
  // A step down to the ground.
  s.box(0.9, 0.12, 0.5, WOOD, { p: [0, 0.22, -1.55] });
  // The parasol: a mast through the roof, eight ribs, a shallow cone furled by `open`.
  const open = 0.72 + 0.28 * ((variant * 37) % 5) / 4;
  const top = deck + wall + 2.15;
  const reach = 2.55 * open;
  const drop = 0.55 + (1 - open) * 1.5;
  s.cyl(0.07, 0.09, top - deck, 6, IRON, { p: [0, deck + (top - deck) / 2, 0] });
  s.lathe([[reach, top - drop], [reach * 0.52, top - drop * 0.42], [0.1, top]], 8, MIRROR, { r: [0, variant * 0.4, 0] });
  // Its underside: seen from the ground, where the rover is.
  s.lathe([[0.1, top - 0.03], [reach * 0.52, top - drop * 0.42 - 0.03], [reach * 0.985, top - drop - 0.03]], 8, CLOTH_DARK, { r: [0, variant * 0.4, 0] }, true);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + variant * 0.4;
    s.beam([0, top - 0.02, 0], [Math.sin(a) * reach, top - drop, Math.cos(a) * reach], 0.05, 0.05, MIRROR_EDGE);
    s.box(0.12, 0.12, 0.12, AMBER, { p: [Math.sin(a) * reach, top - drop - 0.04, Math.cos(a) * reach] });
  }
  s.cyl(0.02, 0.14, 0.34, 6, AMBER, { p: [0, top + 0.17, 0] });
  // A cold lamp hung under the parasol, over the door.
  s.beam([0, top - drop * 0.42, -reach * 0.5], [0, deck + wall + 0.5, -reach * 0.5], 0.03, 0.03, IRON);
  l.cyl(0.13, 0.09, 0.26, 6, '#ffffff', { p: [0, deck + wall + 0.38, -reach * 0.5] });
  // The mirrors, folded and strapped to the back.
  for (const k of [-1, 0, 1]) {
    s.box(0.82, 1.5, 0.05, MIRROR, { p: [k * 0.5, deck + 0.86, R * 0.96 + Math.abs(k) * -0.12], r: [0.16, k * 0.36, 0] });
    s.box(0.86, 0.08, 0.07, AMBER, { p: [k * 0.5, deck + 0.14, R * 0.86 + Math.abs(k) * -0.12], r: [0.16, k * 0.36, 0] });
  }

  const body = s.build();
  const glass = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(glass, COLD, 1.35));
  return asProp(
    group,
    'parasol-tent',
    [
      { shape: 'box', half: [2.05, (deck + 0.06) / 2, 1.3], at: [0, (deck + 0.06) / 2, 0] },
      { shape: 'cylinder', halfHeight: wall / 2, radius: R, at: [0, deck + 0.06 + wall / 2, 0] },
    ],
    { owned: [body, glass] },
  );
}

/** A rack of mirrors set out to be mended: an A-frame with four panes leaning on it. */
export function makeMirrorRack(variant = 0): THREE.Group {
  const s = new Sculpt();
  for (const x of [-0.75, 0.75]) {
    s.beam([x, 0, -0.42], [x, 1.25, 0], 0.07, 0.07, WOOD);
    s.beam([x, 0, 0.42], [x, 1.25, 0], 0.07, 0.07, WOOD);
  }
  s.box(1.7, 0.07, 0.07, WOOD, { p: [0, 1.25, 0] });
  for (let i = 0; i < 4; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = -0.52 + (i >> 1) * 0.72 + (variant % 2) * 0.16;
    s.box(0.6, 1.12, 0.04, MIRROR, { p: [x, 0.6, side * 0.24], r: [side * -0.36, 0, 0] });
    s.box(0.64, 0.06, 0.06, AMBER, { p: [x, 0.06, side * 0.44], r: [side * -0.36, 0, 0] });
  }
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'mirror-rack', [{ shape: 'box', half: [0.9, 0.65, 0.5], at: [0, 0.65, 0] }], { owned: [body] });
}

/** A small sled of water casks: what is carried from tent to tent. */
export function makeCaskSled(variant = 0): THREE.Group {
  const s = new Sculpt();
  for (const z of [-0.36, 0.36]) {
    s.box(1.7, 0.1, 0.12, IRON, { p: [0, 0.05, z] });
    s.box(0.36, 0.1, 0.12, IRON, { p: [0.96, 0.15, z], r: [0, 0, 0.6] });
  }
  s.box(1.5, 0.08, 0.9, WOOD, { p: [0, 0.2, 0] });
  const casks: readonly (readonly [number, number])[] = variant % 2 === 0 ? [[-0.4, 0], [0.34, 0.08]] : [[-0.36, 0.06], [0.3, -0.1], [0, 0.5]];
  for (const [x, lift] of casks) {
    const y = lift > 0.3 ? 0.84 : 0.24;
    s.cyl(0.26, 0.26, 0.56, 7, CLOTH_LIGHT, { p: [x, y + 0.28, lift > 0.3 ? 0 : lift] });
    s.cyl(0.275, 0.275, 0.06, 7, IRON, { p: [x, y + 0.14, lift > 0.3 ? 0 : lift] });
    s.cyl(0.275, 0.275, 0.06, 7, IRON, { p: [x, y + 0.42, lift > 0.3 ? 0 : lift] });
  }
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'cask-sled', [{ shape: 'box', half: [0.85, 0.42, 0.5], at: [0, 0.42, 0] }], { owned: [body] });
}

/** A cold lamp in a bowl: where they sit in the dark. */
export function makeColdBowl(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  s.lathe([[0.2, 0], [0.56, 0.1], [0.66, 0.34], [0.58, 0.4], [0.44, 0.3], [0, 0.26]], 7, IRON);
  l.cyl(0.3, 0.38, 0.1, 7, '#ffffff', { p: [0, 0.33, 0] });
  const body = s.build();
  const glass = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(glass, COLD, 1.4));
  return asProp(group, 'cold-bowl', [{ shape: 'cylinder', halfHeight: 0.2, radius: 0.62, at: [0, 0.2, 0] }], { owned: [body, glass] });
}

/**
 * The heliograph: a tall mast with three mirror vanes and a cold lamp, by which one caravan
 * signals the next. It is what shows of the caravan from the Rim Run.
 */
export function makeHeliograph(opts: { height?: number } = {}): THREE.Group {
  const H = opts.height ?? 9.5;
  const s = new Sculpt();
  const l = new Sculpt();
  s.cyl(0.5, 0.8, 0.5, 6, IRON, { p: [0, 0.25, 0] });
  s.cyl(0.1, 0.16, H, 6, MIRROR_EDGE, { p: [0, 0.5 + H / 2, 0] });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    const y = H * (0.62 + i * 0.1);
    s.beam([0, y, 0], [Math.sin(a) * 1.25, y + 0.3, Math.cos(a) * 1.25], 0.05, 0.05, IRON);
    s.box(1.1, 0.8, 0.04, MIRROR, { p: [Math.sin(a) * 1.35, y + 0.42, Math.cos(a) * 1.35], r: [0.3, a, 0] });
    s.box(1.14, 0.06, 0.06, AMBER, { p: [Math.sin(a) * 1.35, y + 0.02, Math.cos(a) * 1.35], r: [0.3, a, 0] });
  }
  for (let y = 1.2; y < H * 0.55; y += 0.55) s.box(0.46, 0.04, 0.04, IRON, { p: [0, y, -0.16] });
  l.cyl(0.2, 0.26, 0.42, 6, '#ffffff', { p: [0, H + 0.74, 0] });
  s.cyl(0.03, 0.3, 0.26, 6, IRON, { p: [0, H + 1.08, 0] });
  const body = s.build();
  const lamp = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(lamp, COLD, 1.7));
  return asProp(
    group,
    'heliograph',
    [
      { shape: 'cylinder', halfHeight: 0.25, radius: 0.8, at: [0, 0.25, 0] },
      { shape: 'cylinder', halfHeight: H / 2, radius: 0.2, at: [0, 0.5 + H / 2, 0] },
    ],
    { owned: [body, lamp] },
  );
}

/** The caravan stands in two lines along the Rim Run, noses north-west: ready to move off ahead of the dawn. */
const CARAVAN_BEARING = 328;

/**
 * Mercury's beings and their caravan: installs the beings with the world (one step), declares
 * the caravan as a site, and installs its heliograph with the world (one more step).
 */
export async function declareCaravan(host: WorldHost, fence: Fence): Promise<{ beings: Beings | null; settlement: Settlement }> {
  const beings = await host.install('mercury:beings', 'Waking the Sunchasers', (ctx) => createBeings(ctx, 'mercury', { fence, species: [{ def: SUNCHASER, capacity: 20 }] }));
  const settlement = declareSettlement(host, {
    beings,
    fence,
    id: 'mercury:caravan',
    label: 'Drawing up the caravan',
    layout: { kind: 'row', bearing: CARAVAN_BEARING },
    dwellings: [{ make: (i) => makeParasolTent(i), count: 5, radius: 2.3, door: 2.9 }],
    furniture: [
      // The lane between the two lines is narrow: one rack and one bowl in it, the rest round the edge.
      { make: () => makeMirrorRack(0), count: 1, radius: 1.0, spot: 'mend' },
      { make: () => makeMirrorRack(1), count: 1, radius: 1.0, spot: 'mend', where: 'rim' },
      { make: (i) => makeCaskSled(i), count: 2, radius: 0.95, spot: 'carry', where: 'rim' },
      { make: () => makeColdBowl(), count: 1, radius: 0.7, spot: 'rest' },
      { make: () => makeColdBowl(), count: 1, radius: 0.7, spot: 'rest', where: 'rim' },
    ],
    lights: { color: COLD, count: 4, height: 1.5 },
    people: [{ species: SUNCHASER, count: 13 }],
    roam: { species: SUNCHASER, count: 2, inner: 24, outer: 85 },
    // On the edge nearest the Rim Run.
    skyline: [{ make: () => makeHeliograph(), radius: 1.0, offset: [-11.2, 7] }],
  });
  await host.install('mercury:heliograph', 'Raising the heliograph', settlement.skyline);
  return { beings, settlement };
}
