/**
 * Who lives on Venus: the Drifters, and their kilns.
 *
 * A Drifter is a balloon: a round banded body that floats a rover's height above the basalt on
 * a tether with a small weight at its end, and carries a lantern on a short line at its side.
 * They are potters of a kind. What they fire in their kilns is lanterns, and the settlement
 * is hung with them: strings run from a tall mast in the yard out to a ring of poles, and
 * that mast, lit, is what shows of the place from Cinder Rest.
 *
 * A kiln is a beehive of fired clay with a chimney, a fire mouth at the ground and, a
 * balloon's height up, the round port its owner floats in by.
 *
 * The ground is the world's `life.settlement`: south-west of the port, a lantern row away.
 */
import * as THREE from 'three';
import type { WorldHost } from '../../../types';
import { createBeings, declareSettlement, type Beings, type Settlement, type SpeciesDef } from '../../../world/life';
import type { Fence } from '../../../world/life/fence';
import { Sculpt, asProp, lit, painted } from '../../../world/props';
import { TONE, WORLD } from './layout';

const CLAY = '#6b4636';
const CLAY_DARK = '#4a2f27';
const CLAY_LIGHT = '#8a5a44';
const TAU = Math.PI * 2;

/** The people of Venus: the kit's Drifter, with a lantern of its own and deeper bands for this light. */
export const DRIFTERS: SpeciesDef = {
  id: 'venus:drifters',
  name: 'Drifters',
  size: 1.05,
  body: { shape: 'blob', width: 0.92, patch: 0 },
  colors: { skin: '#f6e2b4', accent: '#c8452a', limb: '#3a2c2a', belly: '#ffcf8a', glow: TONE.lantern },
  eyes: { count: 2, size: 0.115, height: 0.52, spread: 0.36 },
  limbs: { kind: 'tether', length: 1.5 },
  // The lantern each one carries: on a short line off its side, swinging as it drifts.
  ornament: {
    kind: 'custom',
    glow: true,
    sway: 0.7,
    trail: 0.5,
    size: 0.1,
    mount: [0.36, 0.3, 0.08],
    build(paint, glow, { h }) {
      paint.box(h * 0.02, h * 0.3, h * 0.02, '#3a2c2a', { p: [0, -h * 0.15, 0] });
      paint.cyl(h * 0.03, h * 0.1, h * 0.05, 5, '#c8452a', { p: [0, -h * 0.31, 0] });
      glow.cyl(h * 0.09, h * 0.075, h * 0.16, 5, TONE.lantern, { p: [0, -h * 0.415, 0] });
      paint.cyl(h * 0.085, h * 0.05, h * 0.035, 5, '#c8452a', { p: [0, -h * 0.51, 0] });
    },
  },
  gait: { kind: 'drift', hover: 1.5, speed: 0.8 },
  manner: { react: 'bob', notice: 24 },
  // The balloon's bands, and the knot it is tied off with.
  extra(paint, _glow, { h, radiusAt }) {
    for (const t of [0.28, 0.5, 0.74]) paint.torus(radiusAt(t) * 1.01, h * 0.03, 4, 8, '#c8452a', { p: [0, h * t, 0], r: [Math.PI / 2, 0, 0] });
    paint.cyl(h * 0.09, h * 0.03, h * 0.12, 5, '#8a2f1f', { p: [0, -h * 0.03, 0] });
  },
};

/** A kiln house. Its fire mouth and its port face -Z; every one has its chimney a little different. */
export function makeKiln(opts: { radius?: number; variant?: number } = {}): THREE.Group {
  const R = opts.radius ?? 2.3;
  const variant = opts.variant ?? 0;
  const H = R * 1.42;
  const s = new Sculpt();
  const fire = new Sculpt();
  const lamp = new Sculpt();
  // The beehive on a footing of basalt, with two courses of darker brick.
  s.cyl(R * 1.06, R * 1.12, 0.36, 9, TONE.basaltDark, { p: [0, 0.18, 0] });
  s.lathe([[R, 0.3], [R * 0.98, H * 0.36], [R * 0.84, H * 0.66], [R * 0.52, H * 0.9], [R * 0.2, H]], 9, CLAY);
  s.torus(R * 0.985, 0.07, 4, 9, CLAY_DARK, { p: [0, H * 0.36, 0], r: [Math.PI / 2, 0, Math.PI / 9] });
  s.torus(R * 0.85, 0.06, 4, 9, CLAY_DARK, { p: [0, H * 0.66, 0], r: [Math.PI / 2, 0, Math.PI / 9] });
  // The chimney: off the crown, leaning a little, with the fire's light in its mouth.
  const lean = ((variant % 3) - 1) * 0.07;
  const tall = 1.3 + 0.35 * (variant % 2);
  s.cyl(0.26, 0.4, tall, 6, CLAY_DARK, { p: [lean * tall * 0.5, H + tall / 2 - 0.12, 0.1], r: [0, 0, -lean] });
  s.cyl(0.36, 0.3, 0.14, 6, CLAY_LIGHT, { p: [lean * tall, H + tall - 0.1, 0.1], r: [0, 0, -lean] });
  fire.cyl(0.22, 0.22, 0.05, 6, '#ffffff', { p: [lean * tall, H + tall - 0.02, 0.1] });
  // The fire mouth at the ground, and the round port a balloon's height up.
  const front = -R * 0.97;
  s.box(0.95, 0.75, 0.3, CLAY_DARK, { p: [0, 0.62, front] });
  fire.box(0.62, 0.42, 0.06, '#ffffff', { p: [0, 0.6, front - 0.16] });
  const portY = H * 0.6;
  const portZ = -R * 0.9;
  s.torus(0.62, 0.11, 4, 8, CLAY_LIGHT, { p: [0, portY, portZ + 0.02], r: [0.2, 0, 0] });
  lamp.cyl(0.52, 0.52, 0.05, 8, '#ffffff', { p: [0, portY, portZ + 0.08], r: [Math.PI / 2 + 0.2, 0, 0] });
  // A lantern on a hook by the port.
  const side = variant % 2 === 0 ? 1 : -1;
  s.box(0.05, 0.05, 0.5, CLAY_DARK, { p: [side * 0.95, portY + 0.35, portZ - 0.1] });
  s.box(0.03, 0.22, 0.03, CLAY_DARK, { p: [side * 0.95, portY + 0.24, portZ - 0.33] });
  lamp.cyl(0.12, 0.1, 0.24, 5, '#ffffff', { p: [side * 0.95, portY + 0.02, portZ - 0.33] });
  const body = s.build();
  const glowing = fire.build();
  const lit2 = lamp.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(glowing, TONE.ember, 1.5), lit(lit2, TONE.lantern, 1.35));
  return asProp(group, 'kiln', [{ shape: 'cylinder', halfHeight: H / 2, radius: R * 0.96, at: [0, H / 2, 0] }], { owned: [body, glowing, lit2] });
}

/** A brazier: a bowl of coals on three legs. What a Drifter tends. */
export function makeBrazier(): THREE.Group {
  const s = new Sculpt();
  const fire = new Sculpt();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    s.beam([Math.sin(a) * 0.42, 0, Math.cos(a) * 0.42], [Math.sin(a) * 0.2, 0.62, Math.cos(a) * 0.2], 0.06, 0.06, TONE.basaltDark);
  }
  s.lathe([[0.16, 0.56], [0.46, 0.72], [0.52, 0.9]], 7, CLAY_DARK);
  fire.cyl(0.44, 0.3, 0.1, 7, '#ffffff', { p: [0, 0.86, 0] });
  const body = s.build();
  const coals = fire.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(coals, TONE.ember, 1.5));
  return asProp(group, 'brazier', [{ shape: 'cylinder', halfHeight: 0.46, radius: 0.5, at: [0, 0.46, 0] }], { owned: [body, coals] });
}

/** A drying rack hung with lanterns waiting to be strung: what a Drifter mends. */
export function makeLanternRack(variant = 0): THREE.Group {
  const s = new Sculpt();
  const lamp = new Sculpt();
  for (const x of [-0.9, 0.9]) {
    s.box(0.3, 0.1, 0.5, TONE.basaltDark, { p: [x, 0.05, 0] });
    s.box(0.08, 2.0, 0.08, CLAY_DARK, { p: [x, 1.05, 0] });
  }
  s.box(2.0, 0.07, 0.07, CLAY_DARK, { p: [0, 2.0, 0] });
  const hung = 3 + (variant % 2);
  for (let i = 0; i < hung; i++) {
    const x = -0.62 + (1.24 * i) / (hung - 1);
    const drop = 0.28 + 0.14 * ((i + variant) % 3);
    s.box(0.02, drop, 0.02, CLAY_DARK, { p: [x, 1.97 - drop / 2, 0] });
    lamp.cyl(0.13, 0.1, 0.26, 5, '#ffffff', { p: [x, 1.84 - drop, 0] });
    s.cyl(0.05, 0.13, 0.06, 5, '#c8452a', { p: [x, 1.99 - drop, 0] });
  }
  const body = s.build();
  const lamps = lamp.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(lamps, TONE.lantern, 1.35));
  return asProp(group, 'lantern-rack', [{ shape: 'box', half: [1.0, 1.0, 0.2], at: [0, 1.0, 0] }], { owned: [body, lamps] });
}

/** Clay pots, fired and stacked: carried to and fro. */
export function makePots(variant = 0): THREE.Group {
  const s = new Sculpt();
  const at: readonly (readonly [number, number, number])[] = variant % 2 === 0 ? [[-0.3, 0, 0.05], [0.32, 0, -0.06], [0.02, 0.5, 0]] : [[-0.26, 0, 0], [0.3, 0, 0.1]];
  for (const [x, y, z] of at) {
    s.lathe([[0.16, y], [0.3, y + 0.2], [0.26, y + 0.42], [0.14, y + 0.5]], 7, CLAY, { p: [x, 0, z] });
    s.torus(0.15, 0.035, 4, 7, CLAY_LIGHT, { p: [x, y + 0.5, z], r: [Math.PI / 2, 0, 0] });
  }
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'pots', [{ shape: 'cylinder', halfHeight: 0.3, radius: 0.55, at: [0, 0.3, 0] }], { owned: [body] });
}

/** A tie-ring: a low stone with an iron ring, where a Drifter moors to rest. */
export function makeTieRing(): THREE.Group {
  const s = new Sculpt();
  s.cyl(0.4, 0.52, 0.34, 7, TONE.basalt, { p: [0, 0.17, 0] });
  s.torus(0.2, 0.04, 4, 8, TONE.basaltLight, { p: [0, 0.5, 0] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'tie-ring', [{ shape: 'cylinder', halfHeight: 0.2, radius: 0.5, at: [0, 0.2, 0] }], { owned: [body] });
}

/** Bearings (degrees clockwise from north, as the mast stands) of the poles the lantern strings run out to. */
const POLE_BEARINGS: readonly number[] = [33, 93, 150, 196, 243, 290, 336];
const POLE_RING = 7.1;
const POLE_HEIGHT = 3.5;

/**
 * The lantern mast: a tall pole in the middle of the yard with strings of lanterns running
 * out to a ring of shorter poles. Lit, and tall enough to show over the kilns from the port.
 */
export function makeLanternMast(opts: { height?: number } = {}): THREE.Group {
  const H = opts.height ?? 9.5;
  const s = new Sculpt();
  const lamp = new Sculpt();
  s.cyl(0.7, 0.9, 0.5, 8, TONE.basaltDark, { p: [0, 0.25, 0] });
  s.cyl(0.11, 0.2, H - 0.5, 6, CLAY_DARK, { p: [0, 0.5 + (H - 0.5) / 2, 0] });
  s.cyl(0.3, 0.16, 0.2, 6, '#c8452a', { p: [0, H - 0.15, 0] });
  lamp.cyl(0.34, 0.26, 0.7, 6, '#ffffff', { p: [0, H + 0.3, 0] });
  s.cyl(0.02, 0.4, 0.24, 6, '#c8452a', { p: [0, H + 0.77, 0] });
  const poles: number[][] = [];
  POLE_BEARINGS.forEach((bearing, index) => {
    const a = (bearing * Math.PI) / 180;
    const px = Math.sin(a) * POLE_RING;
    const pz = -Math.cos(a) * POLE_RING;
    poles.push([px, pz]);
    s.cyl(0.22, 0.3, 0.3, 6, TONE.basaltDark, { p: [px, 0.15, pz] });
    s.cyl(0.05, 0.08, POLE_HEIGHT - 0.3, 5, CLAY_DARK, { p: [px, 0.3 + (POLE_HEIGHT - 0.3) / 2, pz] });
    // The string, in sagging spans, with a lantern hung at every joint but the ends.
    const spans = 6;
    let last: [number, number, number] = [0, H - 0.4, 0];
    for (let i = 1; i <= spans; i++) {
      const t = i / spans;
      const sag = 1.5 * Math.sin(Math.PI * t) * (1 - 0.35 * t);
      const point: [number, number, number] = [px * t, H - 0.4 + (POLE_HEIGHT - (H - 0.4)) * t - sag, pz * t];
      s.beam(last, point, 0.035, 0.035, '#3a2c2a');
      if (i < spans) {
        const size = 0.17 + 0.05 * ((i + index) % 2);
        s.box(0.02, 0.16, 0.02, '#3a2c2a', { p: [point[0], point[1] - 0.08, point[2]] });
        lamp.cyl(size, size * 0.8, size * 1.7, 5, '#ffffff', { p: [point[0], point[1] - 0.16 - size * 0.85, point[2]] });
        s.cyl(size * 0.3, size * 1.02, size * 0.4, 5, '#c8452a', { p: [point[0], point[1] - 0.16 + size * 0.1, point[2]] });
      }
      last = point;
    }
  });
  const body = s.build();
  const lamps = lamp.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(lamps, TONE.lantern, 1.4));
  return asProp(
    group,
    'lantern-mast',
    [
      { shape: 'cylinder', halfHeight: H / 2, radius: 0.24, at: [0, H / 2, 0] },
      ...poles.map(([px, pz]) => ({ shape: 'cylinder' as const, halfHeight: POLE_HEIGHT / 2, radius: 0.12, at: [px, POLE_HEIGHT / 2, pz] as const })),
    ],
    { owned: [body, lamps] },
  );
}

/** The gap in the ring of kilns faces Cinder Rest, where visitors come from. */
const PORT_BEARING = 63;

/**
 * The Drifters and their settlement: the beings with the world (one install), the settlement
 * as a site, and its lantern mast with the world (one more install).
 */
export async function declareDrifters(host: WorldHost, fence: Fence): Promise<{ beings: Beings | null; settlement: Settlement }> {
  const beings = await host.install('venus:beings', 'Waking the Drifters', (ctx) => createBeings(ctx, WORLD, { fence, species: [{ def: DRIFTERS, capacity: 22 }] }));
  const settlement = declareSettlement(host, {
    beings,
    fence,
    label: 'Firing the kilns',
    layout: { kind: 'ring', at: 0.68, open: { bearing: PORT_BEARING, width: 78 } },
    dwellings: [
      { make: (i) => makeKiln({ radius: 2.3, variant: i }), count: 4, radius: 2.55, door: 3.5 },
      { make: (i) => makeKiln({ radius: 1.8, variant: i + 1 }), count: 2, radius: 2.05, door: 2.9 },
    ],
    furniture: [
      { make: () => makeBrazier(), count: 2, radius: 0.7, spot: 'tend', where: 'doors' },
      { make: (i) => makeLanternRack(i), count: 2, radius: 1.1, spot: 'mend', where: 'rim' },
      { make: (i) => makePots(i), count: 2, radius: 0.7, spot: 'carry', where: 'doors' },
      { make: () => makeTieRing(), count: 2, radius: 0.6, spot: 'rest', where: 'rim' },
    ],
    people: [{ species: DRIFTERS, count: 13 }],
    roam: { species: DRIFTERS, count: 2, inner: 30, outer: 110 },
    skyline: [{ make: () => makeLanternMast(), radius: 1.2 }],
  });
  await host.install('venus:lantern-mast', 'Stringing the lanterns', settlement.skyline);
  return { beings, settlement };
}
