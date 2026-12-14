/**
 * The Kitefolk and where they live.
 *
 * Light beings with two sail wings, each on a line with a ring at its end: they hang in the
 * air like kites and lean into the wind. Their houses are small windmills in the lee of the
 * wall, on the deck east of the yard: a round tower with a warm door, and above the wall's
 * top a wheel of four sails that the gale turns. Between the houses stand what they work at:
 * racks of kites to mend, bollards to tie a line off on, a spool of line, and one tall mast
 * with a kite flying from it out over the roofs.
 *
 * A few live out on the pier, clipped to the rails, and two in the grove.
 */
import * as THREE from 'three';
import type { WorldHost } from '../../../types';
import { KITEFOLK } from '../../../world/life/beings/peoples';
import type { Beings } from '../../../world/life/beings/beings';
import type { SpeciesDef } from '../../../world/life/beings/species';
import { SETTLEMENT_WAKE, declareSettlement, type Settlement } from '../../../world/life/settlement';
import { Sculpt, asProp, keepLive, lit, painted, type PropLike } from '../../../world/props';
import { GALE } from '../course';
import { gustAt, type GustClock } from './air';
import { TONE } from './tones';

/** The colour of a sail: a kite's, a windmill's, a wing's. */
const SAIL = TONE.flag;

/**
 * Neptune's own people. The kit's starting point with colours that hold under this world's
 * blue dusk light (its yellow sails came out olive): white bodies, orange sails, dark lines.
 */
export const KITE: SpeciesDef = {
  ...KITEFOLK,
  size: 0.86,
  colors: { skin: '#fbfcff', belly: '#d2e2ff', accent: SAIL, limb: '#243560', pupil: '#17203c' },
  limbs: { kind: 'wings', length: 1.15, width: 0.86 },
  gait: { kind: 'drift', hover: 1.3, speed: 1.1 },
  manner: { react: 'wave', notice: 24 },
  extra(paint, _glow, { h }) {
    // Two streamers at the tail, and a band round the middle the line is tied to.
    for (const side of [-1, 1]) paint.box(h * 0.07, h * 0.035, h * 0.8, SAIL, { p: [side * h * 0.09, h * 0.26, h * 0.52], r: [0.32, side * 0.16, 0] });
    paint.torus(h * 0.27, h * 0.03, 4, 8, '#243560', { p: [0, h * 0.2, 0], r: [Math.PI / 2, 0, 0] });
  },
};

const ROOF = '#3f6fd8';
const WARM = TONE.signal;

/**
 * A windmill house: a round tower, door to the front (-Z), and on a post over its roof a wheel
 * of four sails that always faces the wind. The wheel is the one part that moves; the rest is
 * folded into the settlement's own mesh.
 */
export function makeWindmillHouse(clock: GustClock, at: { z: number }, opts: { variant?: number; still?: boolean } = {}): PropLike {
  const variant = opts.variant ?? 0;
  const R = 1.75;
  const H = 3.5 + (variant % 3) * 0.35;
  const s = new Sculpt();
  const l = new Sculpt();
  // The tower: a skirt, the wall, a collar under the roof.
  s.lathe([[R * 1.08, 0], [R * 1.08, 0.3], [R, 0.36], [R * 0.86, H], [0, H]], 8, TONE.ice);
  s.cyl(R * 1.1, R * 1.14, 0.3, 8, TONE.navy, { p: [0, 0.18, 0] });
  s.cyl(R * 0.9, R * 0.9, 0.22, 8, TONE.steel, { p: [0, H - 0.1, 0] });
  // The roof, and the post the head turns on.
  s.lathe([[R * 1.02, H], [R * 0.5, H + 0.75], [0.16, H + 1.15], [0, H + 1.2]], 8, ROOF);
  s.cyl(0.11, 0.14, 1.5, 6, TONE.navy, { p: [0, H + 1.7, 0] });
  // The door: a frame and the light of the room behind it.
  const dz = -R * 0.97;
  s.box(1.0, 1.7, 0.2, TONE.steel, { p: [0, 0.95, dz] });
  l.box(0.74, 1.4, 0.06, WARM, { p: [0, 0.92, dz - 0.1] });
  s.box(1.3, 0.1, 0.5, TONE.navy, { p: [0, 0.08, dz - 0.25] });
  // A round window either side, and one high up at the back.
  for (const a of [-0.95, 0.95, Math.PI]) {
    const y = a === Math.PI ? H * 0.72 : H * 0.6;
    const r = R * (1 - (0.14 * y) / H);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, -a, 'ZXY'));
    s.cyl(0.3, 0.3, 0.14, 6, TONE.steel, { p: [Math.sin(a) * r, y, -Math.cos(a) * r], q });
    l.cyl(0.2, 0.2, 0.18, 6, WARM, { p: [Math.sin(a) * r, y, -Math.cos(a) * r], q });
  }
  const body = s.build();
  const glass = l.build();

  // The wheel, upwind of the post on a short boss: one mesh, the only part of the house that moves.
  const hubY = H + 2.45;
  const w = new Sculpt();
  w.cyl(0.2, 0.2, 0.2, 6, TONE.navy, { r: [Math.PI / 2, 0, 0] });
  w.cyl(0.13, 0.17, 0.62, 6, TONE.steel, { p: [0, 0, 0.36], r: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 4; i++) {
    w.push({ r: [0, 0, (i / 4) * Math.PI * 2] });
    w.box(0.07, 2.0, 0.07, TONE.navy, { p: [0, 1.05, 0] });
    // A sail: a long kite of cloth, set a little askew so it catches the wind.
    w.prism([[0.04, 0.45], [0.62, 0.8], [0.5, 1.95], [0.04, 2.02]], 0.03, i % 2 === 0 ? TONE.ice : SAIL, { r: [0, 0.22, 0] });
    w.pop();
  }
  const wheelGeometry = w.build();

  const group = new THREE.Group();
  group.name = 'windmill-house';
  const head = keepLive(new THREE.Group());
  head.position.y = hubY;
  const wheel = painted(wheelGeometry);
  wheel.castShadow = false;
  wheel.position.z = -0.56;
  head.add(wheel);
  group.add(painted(body), lit(glass, WARM, 1.5), head);
  asProp(
    group,
    'windmill-house',
    [
      { shape: 'cylinder', halfHeight: H / 2 - 0.02, radius: R * 0.98, at: [0, H / 2 + 0.02, 0] },
      { shape: 'cylinder', halfHeight: 0.75, radius: 0.16, at: [0, H + 1.7, 0] },
    ],
    { owned: [body, glass, wheelGeometry] },
  );

  let faced = false;
  let turn = variant * 0.7;
  const pace = 0.85 + (variant % 4) * 0.1;
  return {
    object: group,
    update(dt) {
      if (!faced) {
        // Wherever the house looks, its wheel looks upwind (north).
        head.rotation.y = -group.rotation.y;
        faced = true;
      }
      // Above the wall the gale is whole: the wheel turns with it and races in a gust.
      const rate = opts.still ? 0.5 : pace * (2.2 + 5 * gustAt(clock, at.z) * (GALE.gust / 30));
      turn = (turn + rate * dt) % (Math.PI * 2);
      wheel.rotation.z = turn;
    },
  };
}

/** A rack of kites being mended: two leaning frames with a kite on each. */
export function makeKiteRack(variant = 0): THREE.Group {
  const s = new Sculpt();
  for (const x of [-0.7, 0.7]) {
    s.beam([x, 0.03, -0.35], [x, 1.5, 0], 0.07, 0.07, TONE.navy);
    s.beam([x, 0.03, 0.35], [x, 1.5, 0], 0.07, 0.07, TONE.navy);
  }
  s.box(1.6, 0.07, 0.07, TONE.steel, { p: [0, 1.5, 0] });
  s.box(1.6, 0.05, 0.05, TONE.steel, { p: [0, 0.7, -0.19] });
  const tints = [SAIL, TONE.ice, '#ffc27a'];
  for (const [k, x] of [[0, -0.34], [1, 0.36]] as const) {
    const color = tints[(variant + k) % tints.length];
    // A diamond kite leaning on the rack, its spars showing.
    s.prism([[0, 0.12], [0.34, 0.86], [0, 1.42], [-0.34, 0.86]], 0.03, color, { p: [x, 0, -0.2], r: [0.24, 0, 0] });
    s.box(0.03, 1.3, 0.04, TONE.navy, { p: [x, 0.77, -0.16], r: [0.24, 0, 0] });
    s.box(0.68, 0.03, 0.04, TONE.navy, { p: [x, 0.86, -0.16], r: [0.24, 0, 0] });
  }
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'kite-rack', [{ shape: 'box', half: [0.85, 0.75, 0.4], at: [0, 0.78, 0] }], { owned: [body] });
}

/** A bollard to tie a line off on, with a coil hung over it. */
export function makeTieBollard(): THREE.Group {
  const s = new Sculpt();
  s.cyl(0.3, 0.34, 0.1, 8, TONE.navy, { p: [0, 0.08, 0] });
  s.cyl(0.16, 0.2, 0.8, 8, TONE.ice, { p: [0, 0.5, 0] });
  s.cyl(0.24, 0.18, 0.12, 8, TONE.blue, { p: [0, 0.94, 0] });
  s.torus(0.26, 0.05, 4, 8, SAIL, { p: [0, 0.62, 0], r: [Math.PI / 2 - 0.25, 0, 0] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'tie-bollard', [{ shape: 'cylinder', halfHeight: 0.48, radius: 0.22, at: [0, 0.5, 0] }], { owned: [body] });
}

/**
 * The kite mast: a tall pole in the yard with a big kite flying from its top, out over the
 * roofs and downwind. It is what shows of the village from the pad before the houses are
 * built. Its front (-Z) is upwind: stand it unturned.
 */
export function makeKiteMast(): THREE.Group {
  const H = 8.5;
  const s = new Sculpt();
  s.cyl(0.42, 0.48, 0.14, 8, TONE.navy, { p: [0, 0.1, 0] });
  s.cyl(0.09, 0.14, H, 6, TONE.ice, { p: [0, 0.17 + H / 2, 0] });
  s.cyl(0.16, 0.16, 0.3, 6, TONE.blue, { p: [0, H * 0.55, 0] });
  // The line, and the kite at its end: a diamond tilted into the wind, two long tails.
  const kite: [number, number, number] = [0, H + 3.4, 4.6];
  s.beam([0, H + 0.1, 0], kite, 0.035, 0.035, TONE.navy);
  s.push({ p: kite, r: [-0.75, 0, 0] });
  s.prism([[0, -1.3], [0.95, 0], [0, 0.9], [-0.95, 0]], 0.04, SAIL);
  s.box(0.05, 2.2, 0.06, TONE.navy, { p: [0, -0.2, 0.03] });
  s.box(1.9, 0.05, 0.06, TONE.navy, { p: [0, 0, 0.03] });
  s.pop();
  for (const side of [-1, 1]) s.beam([kite[0] + side * 0.1, kite[1] - 0.9, kite[2] + 0.9], [kite[0] + side * 0.5, kite[1] - 1.5, kite[2] + 3.6], 0.12, 0.03, TONE.ice);
  const body = s.build();
  const group = new THREE.Group();
  const mesh = painted(body);
  mesh.castShadow = false;
  group.add(mesh);
  return asProp(group, 'kite-mast', [{ shape: 'cylinder', halfHeight: H / 2, radius: 0.16, at: [0, H / 2 + 0.17, 0] }], { owned: [body] });
}

/** A spool of line on a low cradle: what gets carried about. */
export function makeLineSpool(): THREE.Group {
  const s = new Sculpt();
  for (const x of [-0.42, 0.42]) {
    s.cyl(0.5, 0.5, 0.08, 10, TONE.steel, { p: [x, 0.56, 0], r: [0, 0, Math.PI / 2] });
    s.box(0.1, 0.5, 0.7, TONE.navy, { p: [x, 0.27, 0] });
  }
  s.cyl(0.36, 0.36, 0.76, 10, TONE.ice, { p: [0, 0.56, 0], r: [0, 0, Math.PI / 2] });
  s.cyl(0.37, 0.37, 0.2, 10, SAIL, { p: [0.1, 0.56, 0], r: [0, 0, Math.PI / 2] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'line-spool', [{ shape: 'box', half: [0.5, 0.5, 0.5], at: [0, 0.53, 0] }], { owned: [body] });
}

/** A low bench to rest on. */
export function makeBench(): THREE.Group {
  const s = new Sculpt();
  s.box(1.5, 0.1, 0.5, TONE.ice, { p: [0, 0.46, 0] });
  for (const x of [-0.6, 0.6]) s.box(0.12, 0.42, 0.44, TONE.navy, { p: [x, 0.24, 0] });
  const body = s.build();
  const group = new THREE.Group();
  group.add(painted(body));
  return asProp(group, 'bench', [{ shape: 'box', half: [0.75, 0.24, 0.25], at: [0, 0.27, 0] }], { owned: [body] });
}

/**
 * Declare the village: five windmill houses along the wall's foot, doors to the yard. Call
 * from the pack's build, before the plants. `settlement.skyline` is installed by the pack.
 *
 * The site is EAGER: the houses stand 45 m east of the pad, and the flight picks its ground
 * cameras when the load resolves, so everything tall east of the pad has to stand by then.
 * The helper declares its own site without that choice, so it is handed a host that cannot
 * declare one (which it allows for) and the site is declared here, building through it.
 */
export function declareVillage(host: WorldHost, beings: Beings | null, clock: GustClock): Settlement {
  const still = host.ctx.reducedMotion;
  const z = host.world.life.settlement?.center[1] ?? 0;
  const label = 'Raising the windmill houses';
  const siteless = { ctx: host.ctx, world: host.world, install: host.install.bind(host), breath: host.breath.bind(host) } as WorldHost;
  const village = declareSettlement(siteless, {
    beings,
    label,
    // Under the wall, which runs round the north of the deck.
    layout: { kind: 'edge', bearing: 0, arc: 170 },
    dwellings: [{ make: (i) => makeWindmillHouse(clock, { z }, { variant: i, still }), count: 5, radius: 2.0, door: 2.9 }],
    furniture: [
      { make: (i) => makeKiteRack(i), count: 2, radius: 0.95, spot: 'mend' },
      { make: () => makeTieBollard(), count: 1, radius: 0.45, spot: 'tend' },
      { make: () => makeLineSpool(), count: 1, radius: 0.7, spot: 'carry', where: 'rim' },
      { make: () => makeBench(), count: 1, radius: 0.85, spot: 'rest' },
    ],
    lights: { color: WARM, count: 4, height: 1.4 },
    people: [{ species: KITE, count: 10 }],
    skyline: [{ make: () => makeKiteMast(), radius: 0.7, offset: [-1.5, 2.5], heading: 0 }],
  });
  host.site({ id: village.id, center: village.center, radius: village.radius, eager: true, wake: SETTLEMENT_WAKE, label }, async (site) => {
    await village.build(site);
  });
  return village;
}
