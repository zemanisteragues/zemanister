/**
 * THE COLONY ROW: Mars as a place people have settled, beside the base the Mars ship sets down
 * at. Four habitats with lit windows in a row, a greenhouse dome at the row's end, two tanks,
 * two solar arrays and a few street lamps; behind them an older ship, set down for good and
 * lived in; and the settlers, suited and helmeted, who walk between the doors, the dome, the
 * tanks, the arrays and the old ship's stair.
 *
 * WHY. A world that only a rover visits reads as somewhere passed through. A row with lit
 * windows and nobody in it, beside a world's own people, reads as abandoned or as theirs: so
 * the row has people of its own, and they are plainly not the Canal folk.
 *
 * WHERE. On the bare, level disc the world's data keeps for it (`MARS_COLONY` in
 * worlds/mars/places.ts, which says why that ground and not the plain south of the pad). The
 * row is laid out in a frame of its own that looks at the pad from wherever that disc is, so
 * moving the disc turns the whole row with it: x is metres to the row's right as it looks at
 * the pad, z metres behind the row's middle (the street is at -z, the old ship at +z).
 *
 * HOW IT IS DRAWN. Everything that stands still is two meshes: one painted and vertex-coloured
 * (the kit's paint; it casts), one self-lit (windows, lamp heads, the old ship's beacon), in
 * the colours of Touchdown Base, so the row reads as the same hands' work. The settlers are
 * one people of the world's beings (`SETTLER`, listed in the pack beside the Canal folk): two
 * instanced meshes, no shadow. That is 5 draw calls where there are shadows and 4 where there
 * are none. Nothing here has a shader of its own, a texture, a letter or a number.
 *
 * WHAT IS SOLID. Every structure has a collider that is the shape drawn: a rover that meets a
 * vault, the dome, a tank or the old ship is stopped, and one that flies itself and comes down
 * on the row rests on what is drawn. The dome is a sheer skirt 1.6 m high (as a habitat's
 * sides are: nothing carries a rover up them) with its own round above it; the old ship is a
 * drum for its barrel and a hull of the ogive's own rings for its nose. Its flaps and the
 * struts of its legs are thin and have none. The pipe and the cable lie on the ground and are
 * driven over. A street lamp that is rammed snaps off its foot and falls dark, like a lamp of
 * the road's, and the breakables service puts it back.
 *
 * THE SETTLERS are a band of the beings kit (world/life/beings/band.ts): they have no
 * collider, step out of the rover's way and are never drawn inside its hull. Eight where the
 * detail is full, six on medium, four on low. They keep to the colony's disc. The world's
 * fence holds that disc as bare ground (a `clear` strip is nobody's), so the Canal folk's
 * roamers and every plant stay off it, and the settlers ask a keep-off of their own that lets
 * them onto it and nowhere else that is fenced.
 *
 * THE RULES IT KEEPS. Nothing about the owner. Nothing of anybody else's: the old ship is
 * this site's own low model with no name, number, mark or flag on it, and a settler has no
 * face, no likeness and nothing printed on the suit. Nothing moves but the settlers, who are
 * calmer under reduced motion by the kit's own rule; nothing is allocated per frame. It is a
 * place of Mars (the site `mars:colony`): its system sleeps with it and `dispose` takes
 * everything back.
 *
 * Reckoned, not driven: every measure of the plan, the colliders and the counts below.
 *
 * DEBUG: `window.__zemanister.systems['mars:colony'].debug`
 *   center, radius      the disc, scene coordinates (y: its ground)
 *   heading             the way the row looks: at the pad
 *   survey              metres from the disc's edge to the nearest road, zone, find and dust
 *                       devil and to the world's rim; how many finds and dust devils found
 *                       room on Mars; and `trespass`: what is on the disc or was crowded out
 *   built               what was stood up, by kind; `spots`: places a settler does something
 *   calls               draw calls: `row` (the two meshes), `casters` (the painted mesh once
 *                       more in the shadow pass: 0 on a tier that has none), `settlers`
 *                       (meshes with someone to draw)
 *   triangles           of the two meshes
 *   settlers            how many are alive; `stepped`, `dodging`: the band's last update
 *   where()             where each settler stands and what it is doing (allocates: a script's)
 *   lamps               the street lamps, each with its breakable handle
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG, PALETTE, WORLDS } from '../../config';
import type { GameContext, System } from '../../types';
import { carveBreakable } from '../breakage';
import type { Band, Beings, Herd, KeepOff, SpeciesDef, SpotDef, SpotKind } from '../life';
import type { Fence } from '../life/fence';
import { paintMaterial } from '../props';
import { distanceToRoad, roadPaths } from '../roads';
import type { Furniture } from '../scatter/furniture';
import { BASE, KIT, PAD } from './base/layout';
import { HALF_PI, hdr, Sculpt, TAU, type V3 } from './base/sculpt';
import { frameAt, type Frame } from './base/signage';
import type { MarsCensus } from './dressing';

/** The colony as a place of Mars: its site and install name, its label while it builds, and how far beyond its disc it sleeps. */
export const COLONY = { id: 'mars:colony', label: 'Raising the colony row', wake: 150 } as const;

/* ---------------------------------------------------------------- settlers */

/** The suit: white, with the base's own orange for the one band and the boots, and a dark visor. */
const SUIT = { white: '#f1ede4', shade: '#cfc8ba', pack: '#b9b2a6', glove: '#5d5a66', visor: '#1b1d2a' } as const;

/** Most settlers alive at once: the herd's size (the pack lists it in `createBeings`). */
export const SETTLER_CAPACITY = 8;

/**
 * A settler: a round suited body on two legs, a helmet with one dark visor where a face would
 * be, a pack on the back. No eyes, no likeness, nothing printed. It walks ('waddle' is the
 * kit's walking gait: the legs swing and the body rocks from foot to foot) and greets the rover.
 */
export const SETTLER: SpeciesDef = {
  id: 'mars:settler',
  name: 'Settlers',
  size: 1.1,
  body: { shape: 'blob', width: 0.72, depth: 0.6, patch: 0 },
  colors: { skin: SUIT.white, accent: BASE.color, limb: SUIT.shade },
  eyes: { count: 0 },
  limbs: { kind: 'legs', count: 2, length: 0.56, width: 0.22, splay: 0.05 },
  ornament: { kind: 'none' },
  gait: { kind: 'waddle', speed: 1.1 },
  manner: { react: 'wave' },
  extra(paint, _glow, { h, w, d, radiusAt, c }) {
    // The one band of colour, at the waist.
    paint.torus(radiusAt(0.36) * 1.03, h * 0.04, 4, 8, c.accent, { p: [0, h * 0.36, 0], r: [HALF_PI, 0, 0], s: [1, d / w, 1] });
    // The helmet and its collar, and the visor: a dark plate bulging from the helmet's front.
    paint.torus(h * 0.2, h * 0.035, 4, 8, SUIT.shade, { p: [0, h * 0.84, 0], r: [HALF_PI, 0, 0] });
    paint.ball(h * 0.23, 8, 5, SUIT.white, { p: [0, h * 0.98, 0] });
    paint.ball(h * 0.19, 8, 4, SUIT.visor, { p: [0, h * 0.99, -h * 0.085], s: [1.08, 0.78, 0.9] });
    // The pack on the back, and two arms that end in gloves.
    paint.box(w * 0.6, h * 0.44, h * 0.16, SUIT.pack, { p: [0, h * 0.56, radiusAt(0.56) * (d / w) + h * 0.05] });
    for (const side of [-1, 1]) {
      paint.beam([side * w * 0.47, h * 0.7, 0], [side * w * 0.6, h * 0.34, -h * 0.03], h * 0.13, h * 0.13, SUIT.white);
      paint.ball(h * 0.075, 6, 4, SUIT.glove, { p: [side * w * 0.6, h * 0.31, -h * 0.03] });
    }
  },
};

/* -------------------------------------------------------------------- plan */

/**
 * Where everything stands, in the row's own frame (see the header), metres. The four habitats
 * lie along z with their doors on the street; 7 m apart, which leaves 2 m between their walls
 * for a settler to walk through. Everything is inside 20 m of the middle: the disc is 22.
 */
const PLAN = {
  habitats: [-7.5, -0.5, 6.5, 13.5],
  /** The greenhouse dome, at the row's end; its door is on the street. */
  dome: { x: -15.5, z: 0 },
  /** The old ship, behind the gap between the second and third habitats; its stair comes down towards the row. */
  ship: { x: 3, z: 13.2 },
  tanks: [
    { x: -6.6, z: 9.4 },
    { x: -9.4, z: 11.2 },
  ],
  /** The arrays face the sun, whichever way the row looks. */
  arrays: [
    { x: 11, z: 12.4 },
    { x: 14.6, z: 8.8 },
  ],
  /** Street lamps: the first three on low detail, five on medium, all on high. */
  lamps: [
    { x: -4, z: -10.6 },
    { x: 3, z: -10.6 },
    { x: 10, z: -10.6 },
    { x: -12.2, z: -7.4 },
    { x: -2.6, z: 6.8 },
    { x: 9.4, z: 6.2 },
  ],
  /** Two crates across the street: somewhere to sit and look at the pad. */
  crates: { x: 6.5, z: -10.6 },
  /** The middle of the yard behind the row, between the habitats' far ends and the old ship. */
  yard: { x: 3, z: 7 },
} as const;

const ACCENT = BASE.color;
const LIE: V3 = [HALF_PI, 0, 0];
const HAB = { radius: 2.5, length: 8, base: 0.14 } as const;
const DOME = { radius: 3.6, base: 0.4 } as const;
const TANK = { radius: 1.25, height: 3.6 } as const;
const ARRAY = { width: 4.4, depth: 2.2, tilt: 0.9 } as const;
/** A street lamp: its post, the foot block that stays when it is knocked off, the column lifted out of the meshes when it falls, and its mass (a rover goes through it). */
const LAMP = { height: 2.4, foot: 0.12, reach: 0.3, mass: 6 } as const;
/**
 * The old ship: an earlier, smaller hull of the Mars ship's line. A twelve-sided barrel of
 * eight rings on a closed engine bay, a tangent ogive for a nose, four fixed flaps, four legs.
 * Its steel side (windows, hatch, stair) looks at the row; the other half is the dark shield.
 */
const SHIP = { radius: 3.2, skirt: 1.2, ring: 2.4, rings: 8, nose: 9.6, feet: 4.3, deck: 2.6, landing: 1.1, stair: 2.5 } as const;
const SHIP_BARREL = SHIP.skirt + SHIP.ring * SHIP.rings;
/** Where the old ship's steel half begins, turning from +z towards +x: a facet of it then looks straight down -z. Every corner of the hull is a twelfth of a turn on from here. */
const SHIP_STEEL = HALF_PI + Math.PI / 12;
/**
 * The nose's profile, [radius, height above the barrel]: a tangent ogive in seven rings. The
 * two lathes that draw it and the hull that makes it solid read these same pairs.
 */
const SHIP_OGIVE: readonly (readonly [number, number])[] = (() => {
  const rho = (SHIP.radius * SHIP.radius + SHIP.nose * SHIP.nose) / (2 * SHIP.radius);
  return [0, 2.4, 4.8, 6.6, 8.2, 9.2, SHIP.nose].map((y) => [Math.max(0.02, Math.sqrt(rho * rho - y * y) + SHIP.radius - rho), y] as const);
})();
/** The Mars ship's steel and shield, by value (its own files are another package's): the old ship is of the same make. */
const STEEL = { a: '#c5c9d8', b: '#b7bccd', seam: '#8589a3' } as const;
const TILE = { a: '#1c1b29', worn: '#3b3a52' } as const;
/** A find keeps this much ground round itself (the survey lander's claim, the largest). */
const FIND_BERTH = 9;
/** What the dressing strews when nothing is crowded out: three finds (dressing/finds.ts), three dust devils (dressing/weather.ts). */
const MARS_FINDS = 3;
const MARS_DEVILS = 3;

const _from = new THREE.Color();
const _to = new THREE.Color();

/** Colour `a` with a share `t` of colour `b` mixed in, as a hex string. */
function blend(a: string, b: string, t: number): string {
  return `#${_from.set(a).lerp(_to.set(b), t).getHexString()}`;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/* ------------------------------------------------------------------ shapes */

/** One habitat in its own space: a rigid barrel vault lying along z, its door in the end wall at -z. */
function sculptHabitat(solid: Sculpt, lamps: Sculpt, rich: boolean, index: number): void {
  const r = HAB.radius;
  const L = HAB.length;
  const y0 = HAB.base;
  const n = rich ? 10 : 8;
  solid.box(r * 2 + 0.7, y0, L + 1, KIT.darkLight, { p: [0, y0 / 2, 0] });
  solid.wall(r, L, n, KIT.white, HALF_PI, Math.PI, { p: [0, y0, 0], r: LIE });
  // The end walls: half a disc each, cut to the vault's own facets.
  const outline: [number, number][] = [];
  for (let i = 0; i <= n; i++) outline.push([Math.cos((i / n) * Math.PI) * r, Math.sin((i / n) * Math.PI) * r]);
  for (const end of [-1, 1]) solid.prism(outline, 0.24, KIT.shade, { p: [0, y0, (end * L) / 2] });
  const ribs = rich ? 4 : 3;
  for (let i = 0; i < ribs; i++) {
    solid.wall(r + 0.06, 0.26, n, ACCENT, HALF_PI, Math.PI, { p: [0, y0, -L / 2 + 0.6 + (i * (L - 1.2)) / (ribs - 1)], r: LIE });
  }
  // Ridge strap, a vent (not in the same place on any two) and a whip aerial.
  const vent = [1.6, -0.4, 2.2, 0.6][index % 4];
  solid.box(0.42, 0.08, L * 0.8, KIT.shade, { p: [0, y0 + r + 0.01, 0] });
  solid.box(0.7, 0.34, 0.7, KIT.shade, { p: [0, y0 + r + 0.16, vent] });
  solid.box(0.82, 0.06, 0.82, KIT.dark, { p: [0, y0 + r + 0.36, vent] });
  solid.cyl(0.012, 0.03, 1.8, 4, KIT.dark, { p: [0, y0 + r + 0.9, -2.6] });
  // Portholes in the middle of a facet that looks up and out, on both flanks.
  const lean = ((n === 8 ? 1.5 : 2.5) * Math.PI) / n;
  const out = r * Math.cos(Math.PI / (2 * n));
  for (const side of [-1, 1]) {
    for (const z of rich ? [-2.4, 0.2, 2.8] : [-1.8, 2]) {
      const p: V3 = [side * Math.cos(lean) * out, y0 + Math.sin(lean) * out, z];
      const turn: V3 = [0, 0, -side * (HALF_PI - lean)];
      solid.cyl(0.44, 0.44, 0.12, 8, KIT.dark, { p, r: turn });
      lamps.cyl(0.31, 0.31, 0.16, 8, hdr(KIT.window, 1.45), { p, r: turn });
    }
  }
  // The street end: the door in its frame with a round window, a strip lamp over it, a lit window either side, a step.
  const zf = -L / 2 - 0.12;
  solid.box(1.5, 2, 0.2, ACCENT, { p: [0, y0 + 1, zf - 0.02] });
  solid.box(1.14, 1.7, 0.1, KIT.dark, { p: [0, y0 + 0.87, zf - 0.12] });
  solid.box(0.07, 0.34, 0.07, KIT.steel, { p: [-0.38, y0 + 0.9, zf - 0.19] });
  lamps.cyl(0.22, 0.22, 0.06, 8, hdr(KIT.window, 1.5), { p: [0, y0 + 1.3, zf - 0.17], r: LIE });
  lamps.box(0.8, 0.07, 0.08, hdr(KIT.window, 1.9), { p: [0, y0 + 1.86, zf - 0.14] });
  for (const side of [-1, 1]) {
    solid.box(0.8, 0.62, 0.08, KIT.dark, { p: [side * 1.42, y0 + 1.2, zf - 0.02] });
    lamps.box(0.6, 0.44, 0.08, hdr(KIT.window, 1.45), { p: [side * 1.42, y0 + 1.2, zf - 0.05] });
  }
  solid.box(1.9, 0.2, 1, KIT.dark, { p: [0, 0.1, zf - 0.6] });
  solid.box(1.7, 0.04, 0.86, KIT.steel, { p: [0, 0.22, zf - 0.6] });
  // The far end: the plant that keeps it breathing, and its one green lamp.
  solid.box(1.3, 1, 0.5, KIT.shade, { p: [0.5, y0 + 0.5, L / 2 + 0.36] });
  solid.box(1.34, 0.12, 0.54, ACCENT, { p: [0.5, y0 + 0.86, L / 2 + 0.36] });
  lamps.box(0.1, 0.1, 0.04, hdr('#8dffb5', 1.5), { p: [0.9, y0 + 0.6, L / 2 + 0.62] });
}

/** The greenhouse in its own space: an opaque cap over a band of panes lit from within, its vestibule and door at -z. */
function sculptDome(solid: Sculpt, lamps: Sculpt, rich: boolean): void {
  const D = DOME.radius;
  const d0 = DOME.base;
  const ribs = rich ? 10 : 8;
  const band = Math.PI / 3;
  // A sphere's corners stand half a facet off a cylinder's when the sides divide by four (the
  // eight of low detail): there the dome is turned onto the plinth's corners, not the plinth
  // onto the dome's, so a flat of both still faces the vestibule.
  const turn = ribs % 4 === 0 ? Math.PI / ribs : 0;
  solid.cyl(D + 0.2, D + 0.34, d0, ribs, KIT.dark, { p: [0, d0 / 2, 0] });
  solid.cyl(D + 0.12, D + 0.12, 0.16, ribs, ACCENT, { p: [0, d0 + 0.06, 0] });
  solid.dome(D, ribs, 2, KIT.white, turn, TAU, 0, band, { p: [0, d0, 0] });
  // The panes: the grow lights inside show through them, paler than the lights of the base's own
  // greenhouse and no brighter than white (a band this large would bloom like a sign).
  lamps.dome(D - 0.02, ribs, 1, hdr(blend(KIT.grow, KIT.window, 0.45), 0.92), turn, TAU, band, HALF_PI - band, { p: [0, d0, 0] });
  // The frame over the panes: a post on every corner and a hoop where the cap begins.
  const at = (i: number, polar: number): V3 => {
    const a = (i / ribs) * TAU + turn;
    return [Math.cos(a) * Math.sin(polar) * (D + 0.02), d0 + Math.cos(polar) * (D + 0.02), Math.sin(a) * Math.sin(polar) * (D + 0.02)];
  };
  for (let i = 0; i < ribs; i++) {
    solid.beam(at(i, HALF_PI), at(i, band), 0.1, 0.1, KIT.white);
    solid.beam(at(i, band), at(i + 1, band), 0.09, 0.09, KIT.white);
  }
  solid.cyl(0.34, 0.5, 0.24, 8, KIT.dark, { p: [0, d0 + D + 0.06, 0] });
  solid.box(2.3, 1.9, 0.9, KIT.white, { p: [0, 0.95, -D + 0.25] });
  solid.box(2.4, 0.16, 1, ACCENT, { p: [0, 1.94, -D + 0.25] });
  solid.box(1.14, 1.6, 0.08, KIT.dark, { p: [0, 0.85, -D - 0.21] });
  lamps.box(0.7, 0.07, 0.08, hdr(KIT.window, 1.9), { p: [0, 1.74, -D - 0.22] });
}

/** A tall tank in its own space, its level gauge at -z. */
function sculptTank(solid: Sculpt, lamps: Sculpt, rich: boolean): void {
  const tr = TANK.radius;
  const th = TANK.height;
  const n = rich ? 12 : 8;
  solid.cyl(tr + 0.12, tr + 0.2, 0.4, n, KIT.dark, { p: [0, 0.2, 0] });
  solid.cyl(tr, tr, th - 0.4, n, KIT.white, { p: [0, 0.4 + (th - 0.4) / 2, 0] });
  // The cap, turned half a facet: a sphere's corners stand that far off a cylinder's when the sides divide by four, as both counts here do.
  solid.ball(tr, n, 3, KIT.shade, { p: [0, th, 0], r: [0, Math.PI / n, 0], s: [1, 0.42, 1] }, 0, HALF_PI);
  solid.cyl(tr + 0.035, tr + 0.035, 0.5, n, ACCENT, { p: [0, th - 0.7, 0] });
  solid.cyl(tr + 0.05, tr + 0.05, 0.1, n, KIT.dark, { p: [0, 1.5, 0] });
  solid.cyl(0.2, 0.26, 0.3, 6, KIT.steel, { p: [0, th + tr * 0.42 + 0.1, 0] });
  lamps.box(0.12, 0.8, 0.06, hdr(PALETTE.accent2, 1.5), { p: [0, 2.1, -tr * Math.cos(Math.PI / n) - 0.02] });
}

/** A solar array in its own space, tilted towards -z. Its cells are `sealed`: the dust that settles on everything else would grey them out. */
function sculptArray(solid: Sculpt, lamps: Sculpt, sealed: [number, number][]): void {
  const W = ARRAY.width;
  const leg = W / 2 - 0.65;
  for (const side of [-1, 1]) {
    const x = side * leg;
    solid.beam([x, 0.06, -0.7], [x, 1.45, 0], 0.09, 0.09, KIT.steel);
    solid.beam([x, 0.06, 0.7], [x, 1.45, 0], 0.09, 0.09, KIT.steel);
    solid.box(0.5, 0.08, 0.5, KIT.dark, { p: [x, 0.04, -0.7] });
    solid.box(0.5, 0.08, 0.5, KIT.dark, { p: [x, 0.04, 0.7] });
  }
  solid.rod([-W / 2 + 0.1, 1.45, 0], [W / 2 - 0.1, 1.45, 0], 0.07, 6, KIT.steel);
  solid.push({ p: [0, 1.51, 0], r: [-ARRAY.tilt, 0, 0] });
  solid.box(W, 0.06, ARRAY.depth, KIT.white);
  // The cells, with a film of dust of their own drifted against the lower edge.
  const from = solid.vertices;
  const cells = W - 0.16;
  const strip = (ARRAY.depth - 0.16) / 3;
  [0.36, 0.15, 0.04].forEach((film, k) => {
    solid.box(cells, 0.07, strip, blend(KIT.panel, KIT.dust, film), { p: [0, 0.02, (k - 1) * strip] });
  });
  for (let i = 1; i < 4; i++) solid.box(0.045, 0.075, ARRAY.depth - 0.16, blend(KIT.panelLight, KIT.dust, 0.12), { p: [-cells / 2 + i * (cells / 4), 0.022, 0] });
  solid.box(cells, 0.075, 0.045, blend(KIT.panelLight, KIT.dust, 0.12), { p: [0, 0.022, 0] });
  sealed.push([from, solid.vertices]);
  solid.pop();
  solid.box(0.4, 0.3, 0.3, KIT.dark, { p: [leg, 1.25, 0.2] });
  lamps.box(0.08, 0.08, 0.04, hdr('#8dffb5', 1.5), { p: [leg, 1.25, 0.37] });
}

/** The old ship in its own space: its hatch, landing and stair at -z, the shield half at +z. */
function sculptShip(solid: Sculpt, lamps: Sculpt, rich: boolean): void {
  const R = SHIP.radius;
  const apothem = R * Math.cos(Math.PI / 12);
  const steel = SHIP_STEEL;
  const barrel = SHIP.ring * SHIP.rings;
  // The engine bay, closed in; the barrel, ring by ring on the steel side; the shield in one piece.
  solid.cyl(R - 0.2, R - 0.1, SHIP.skirt, 12, TILE.a, { p: [0, SHIP.skirt / 2, 0] });
  solid.cyl(R + 0.06, R + 0.06, 0.16, 12, STEEL.seam, { p: [0, SHIP.skirt + 0.08, 0] });
  for (let i = 0; i < SHIP.rings; i++) {
    solid.wall(R, SHIP.ring, 6, i % 2 === 0 ? STEEL.a : STEEL.b, steel, Math.PI, { p: [0, SHIP.skirt + SHIP.ring * (i + 0.5), 0] });
    if (rich && i > 0) solid.wall(R + 0.012, 0.07, 6, STEEL.seam, steel, Math.PI, { p: [0, SHIP.skirt + SHIP.ring * i, 0] });
  }
  solid.wall(R, barrel, 6, TILE.a, steel + Math.PI, Math.PI, { p: [0, SHIP.skirt + barrel / 2, 0] });
  // What is left of its livery: one faded band of the base's orange under the nose.
  if (rich) solid.wall(R + 0.014, 0.5, 6, blend(ACCENT, KIT.dust, 0.35), steel, Math.PI, { p: [0, SHIP_BARREL - 1, 0] });
  // The nose: a tangent ogive, in the same two halves.
  const profile = SHIP_OGIVE.map(([r, y]) => new THREE.Vector2(r, y));
  solid.add(new THREE.LatheGeometry(profile, 6, steel, Math.PI), STEEL.a, { p: [0, SHIP_BARREL, 0] });
  solid.add(new THREE.LatheGeometry(profile, 6, steel + Math.PI, Math.PI), TILE.a, { p: [0, SHIP_BARREL, 0] });
  solid.cyl(0.02, 0.05, 2.2, 4, KIT.dark, { p: [0, SHIP_BARREL + SHIP.nose + 1, 0] });
  lamps.ball(0.14, 6, 4, hdr('#ff5a4a', 1.8), { p: [0, SHIP_BARREL + SHIP.nose + 0.06, 0] });
  // The flaps, fixed where they were folded: two aft and two fore, on the seams between steel and shield.
  solid.push({ r: [0, Math.PI / 12, 0] });
  for (const side of [-1, 1]) {
    const mirror: V3 = [side, 1, 1];
    solid.prism([[0, 0], [2.6, 0.7], [2.6, 3.2], [0, 6]], 0.28, TILE.worn, { p: [side * (apothem - 0.05), SHIP.skirt + 0.6, 0], s: mirror });
    solid.prism([[0, 0], [1.7, 0.5], [1.7, 1.9], [0, 3.4]], 0.24, TILE.worn, { p: [side * (apothem - 0.13), SHIP_BARREL - 1.4, 0], s: mirror });
  }
  solid.pop();
  // Four legs on the diagonals, each on a pad.
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * HALF_PI;
    const fx = Math.sin(a) * SHIP.feet;
    const fz = Math.cos(a) * SHIP.feet;
    solid.beam([Math.sin(a) * (R - 0.1), SHIP.deck + 0.6, Math.cos(a) * (R - 0.1)], [fx, 0.14, fz], 0.28, 0.28, STEEL.seam);
    solid.cyl(0.6, 0.68, 0.14, 8, KIT.dark, { p: [fx, 0.07, fz] });
  }
  // Windows on the three facets that look at the row, deck by deck, and the glass of the nose.
  for (const y of rich ? [6, 9.6, 13.2, 16.8] : [9.6, 16.8]) {
    for (const facet of [-1, 0, 1]) {
      const turn: V3 = [0, Math.PI + (facet * Math.PI) / 6, 0];
      solid.push({ r: turn });
      solid.box(0.9, 0.62, 0.06, STEEL.seam, { p: [0, y, apothem + 0.01] });
      solid.pop();
      lamps.push({ r: turn });
      lamps.box(0.7, 0.42, 0.06, hdr(KIT.window, 1.45), { p: [0, y, apothem + 0.03] });
      lamps.pop();
    }
  }
  solid.push({ r: [0, Math.PI, 0] });
  solid.box(1.5, 1.1, 0.1, STEEL.seam, { p: [0, SHIP_BARREL + 2.6, 2.89], r: [-0.165, 0, 0] });
  solid.pop();
  lamps.push({ r: [0, Math.PI, 0] });
  lamps.box(1.3, 0.9, 0.06, hdr(KIT.window, 1.3), { p: [0, SHIP_BARREL + 2.6, 2.94], r: [-0.165, 0, 0] });
  lamps.pop();
  // The hatch, the landing outside it and the stair down to the yard.
  const deck = SHIP.deck;
  const z0 = -(apothem + SHIP.landing);
  const z1 = z0 - SHIP.stair;
  solid.box(1.5, 2.1, 0.16, ACCENT, { p: [0, deck + 1.05, -(apothem + 0.04)] });
  solid.box(1.14, 1.8, 0.1, KIT.dark, { p: [0, deck + 0.92, -(apothem + 0.12)] });
  lamps.cyl(0.22, 0.22, 0.06, 8, hdr(KIT.window, 1.5), { p: [0, deck + 1.35, -(apothem + 0.17)], r: LIE });
  lamps.box(0.8, 0.07, 0.08, hdr(KIT.window, 1.9), { p: [0, deck + 2, -(apothem + 0.14)] });
  solid.box(1.7, 0.1, SHIP.landing, KIT.steel, { p: [0, deck - 0.05, -(apothem + SHIP.landing / 2)] });
  for (const side of [-1, 1]) {
    const x = side * 0.75;
    solid.box(0.1, deck - 0.1, 0.1, KIT.steel, { p: [x, (deck - 0.1) / 2, z0 + 0.1] });
    solid.beam([x, deck - 0.1, z0], [x, 0.1, z1], 0.07, 0.24, KIT.steel);
    // The handrail: along the landing, then down beside the stair.
    solid.beam([x, deck, -apothem], [x, deck + 0.95, -apothem], 0.06, 0.06, KIT.steel);
    solid.beam([x, deck + 0.95, -apothem], [x, deck + 0.95, z0], 0.06, 0.06, KIT.steel);
    solid.beam([x, deck + 0.95, z0], [x, 1.05, z1], 0.06, 0.06, KIT.steel);
    solid.beam([x, 0.1, z1], [x, 1.05, z1], 0.06, 0.06, KIT.steel);
  }
  const treads = rich ? 8 : 5;
  for (let i = 1; i <= treads; i++) {
    const t = i / (treads + 1);
    solid.box(1.4, 0.05, 0.3, KIT.steel, { p: [0, deck - 0.05 - t * (deck - 0.15), z0 + t * (z1 - z0)] });
  }
}

/* ----------------------------------------------------------------- the row */

export interface ColonyOptions {
  /** The disc the world's data keeps bare and level for the row (`MARS_COLONY`), scene coordinates. */
  center: readonly [number, number];
  radius: number;
  /** The world's beings, with `SETTLER` among their peoples. Null: the row stands with nobody home. */
  beings: Beings | null;
  /** The world's fence: where a settler may step out of the rover's way beyond the colony's own disc. */
  fence: Fence;
  /** What the dressing stood up and found room for, to measure the ground against. Null where it was not built. */
  census: MarsCensus | null;
  /** The slice point between pieces of the build (`breath` of the colony's site). */
  breath(): Promise<void>;
}

/** What stands round the colony's ground, measured once when it is built: metres from the disc's edge, negative on it. */
export interface ColonySurvey {
  /** To the painted edge of the nearest road, to the nearest zone's disc, and to the world's radius. */
  readonly road: number;
  readonly zone: number;
  readonly rim: number;
  /** To the nearest of the three finds, and to where the nearest dust devil's foot wanders. Null where the dressing was not built. */
  readonly find: number | null;
  readonly devil: number | null;
  /**
   * How many finds and dust devils found room on Mars with this disc kept bare (three of each
   * when nothing was crowded out: the dressing places them after reading the disc, so one that
   * lost its ground to it is not near it but missing). Null where the dressing was not built.
   */
  readonly finds: number | null;
  readonly devils: number | null;
  /** In words, what of that is on the colony's ground, reaches it or was crowded out. Empty on ground that is free. */
  readonly trespass: readonly string[];
}

export interface ColonyDebug {
  readonly center: Readonly<{ x: number; y: number; z: number }>;
  readonly radius: number;
  readonly heading: number;
  readonly survey: ColonySurvey;
  readonly built: Readonly<{ habitats: number; domes: number; tanks: number; arrays: number; lamps: number; ships: number; spots: number }>;
  readonly calls: Readonly<{ row: number; casters: number; settlers: number }>;
  readonly triangles: number;
  readonly settlers: number;
  readonly stepped: number;
  readonly dodging: number;
  where(): { x: number; y: number; z: number; state: string }[];
  readonly lamps: readonly Furniture[];
}

export type ColonySystem = System & { readonly debug: ColonyDebug };

/** Measure the disc against what the world's data and the dressing hold (see `ColonySurvey`). */
function survey(center: readonly [number, number], radius: number, census: MarsCensus | null): ColonySurvey {
  const world = WORLDS.mars;
  const [cx, cz] = center;
  const trespass: string[] = [];
  let road = Infinity;
  for (const path of roadPaths('mars')) {
    const gap = distanceToRoad(path, cx, cz) - path.width / 2 - radius;
    if (gap < road) road = gap;
    if (gap < 0) trespass.push(`the road "${path.id}" crosses it`);
  }
  let zone = Infinity;
  for (const place of world.zones) {
    const gap = Math.hypot(place.center[0] - cx, place.center[1] - cz) - place.radius - radius;
    if (gap < zone) zone = gap;
    if (gap < 0) trespass.push(`it overlaps the disc of "${place.id}"`);
  }
  const rim = world.radius - Math.hypot(world.center[0] - cx, world.center[1] - cz) - radius;
  if (rim < 0) trespass.push('it reaches past the radius of Mars');
  let find: number | null = null;
  let devil: number | null = null;
  if (census) {
    if (census.finds.length < MARS_FINDS) trespass.push(`only ${census.finds.length} of the ${MARS_FINDS} finds found room`);
    if (census.devils.length < MARS_DEVILS) trespass.push(`only ${census.devils.length} of the ${MARS_DEVILS} dust devils found room`);
    for (const item of census.finds) {
      const gap = Math.hypot(item.x - cx, item.z - cz) - radius;
      if (find === null || gap < find) find = gap;
      if (gap < FIND_BERTH) trespass.push(`the find "${item.id}" stands ${gap < 0 ? 'on it' : 'against it'}`);
    }
    for (const item of census.devils) {
      const gap = Math.hypot(item.home.x - cx, item.home.z - cz) - item.reach - radius;
      if (devil === null || gap < devil) devil = gap;
      if (gap < 0) trespass.push(`a dust devil wanders ${(-gap).toFixed(0)} m onto it`);
    }
  }
  return { road, zone, rim, find, devil, finds: census ? census.finds.length : null, devils: census ? census.devils.length : null, trespass };
}

/**
 * Build the row. Installed inside the colony's own site (the pack declares it `eager`: it
 * stands in view of the port), so it sleeps with the site. Rejects only if it could not be
 * built at all, having taken back what it had made; the world then goes on without it.
 */
export async function createColony(ctx: GameContext, opts: ColonyOptions): Promise<ColonySystem> {
  const detail = ctx.quality.settings.detail;
  const rich = detail >= 0.6;
  const full = detail >= 0.9;
  const rapier = ctx.rapier;
  const terrain = ctx.terrain;
  const [cx, cz] = opts.center;
  const radius = opts.radius;
  const ground = terrain.heightAt(cx, cz);
  /** The row looks at the pad. */
  const heading = Math.atan2(-(PAD.x - cx), -(PAD.z - cz));
  const plan = frameAt(cx, cz, heading);

  const solid = new Sculpt();
  const lamps = new Sculpt();
  /** Vertex ranges of `solid` that no dust settles on (the arrays' cells), in the order they were sculpted. */
  const sealed: [number, number][] = [];
  const colliders: RAPIER.Collider[] = [];
  /** Round footprints the settlers walk round: x, z, radius triples. */
  const claims: number[] = [];
  const spots: SpotDef[] = [];
  const lampsAt: { x: number; y: number; z: number; collider: RAPIER.Collider }[] = [];
  const breaks: Furniture[] = [];
  /** The dark twins of the lamps' self-lit material, made by the first break: let go with the place. */
  const dark = new Set<THREE.Material>();
  const built = { habitats: 0, domes: 0, tanks: 0, arrays: 0, lamps: 0, ships: 0, spots: 0 };

  const group = new THREE.Group();
  group.name = 'mars-colony';
  const lampMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  let solidGeometry: THREE.BufferGeometry | null = null;
  let lampGeometry: THREE.BufferGeometry | null = null;
  let band: Band | null = null;
  /** The settlers' herd, once they are mustered: its meshes are what `debug.calls.settlers` counts. */
  let herd: Herd | null = null;
  let gone = false;

  const dispose = (): void => {
    if (gone) return;
    gone = true;
    band?.dispose();
    band = null;
    // A fallen lamp is put back first, while the meshes it returns to still exist.
    for (const lamp of breaks) lamp.handle.remove();
    breaks.length = 0;
    for (const collider of colliders) ctx.physics.removeStatic(collider);
    colliders.length = 0;
    for (const material of dark) material.dispose();
    dark.clear();
    group.removeFromParent();
    solidGeometry?.dispose();
    lampGeometry?.dispose();
    lampMaterial.dispose();
  };

  /** Something standing at (x, z) of the plan, turned `turn` from the way the row looks: its frame, with `y` its ground. */
  const stand = (x: number, z: number, turn: number, build: () => void): Frame & { y: number } => {
    const at = plan.point(x, 0, z);
    const frame = frameAt(at[0], at[2], heading + turn);
    const y = terrain.heightAt(frame.x, frame.z);
    solid.pushAt(frame.x, frame.z, frame.heading, y);
    lamps.pushAt(frame.x, frame.z, frame.heading, y);
    build();
    solid.pop();
    lamps.pop();
    return { ...frame, y };
  };
  /** An immovable box in a frame: its middle and half sizes in the frame's own space. */
  const box = (frame: Frame & { y: number }, middle: V3, half: V3): void => {
    const p = frame.point(middle[0], 0, middle[2]);
    colliders.push(ctx.physics.addStaticBox({ x: p[0], y: frame.y + middle[1], z: p[2] }, { x: half[0], y: half[1], z: half[2] }, frame.heading));
  };
  /** An immovable upright drum in a frame, standing on the ground from `foot` up. */
  const drum = (frame: Frame & { y: number }, x: number, z: number, foot: number, height: number, r: number): void => {
    const p = frame.point(x, 0, z);
    colliders.push(ctx.physics.addStatic(rapier.ColliderDesc.cylinder(height / 2, r), { position: { x: p[0], y: frame.y + foot + height / 2, z: p[2] }, friction: 0.8 }));
  };
  /** Reserve a round footprint, given in a frame's own space. */
  const claim = (frame: Frame, x: number, z: number, r: number): void => {
    const p = frame.point(x, 0, z);
    claims.push(p[0], p[2], r);
  };
  /** A place where a settler does something, in the plan's frame, facing a point of the plan. */
  const spot = (x: number, z: number, kind: SpotKind, faceX: number, faceZ: number): SpotDef => {
    const p = plan.point(x, 0, z);
    const face = plan.point(faceX, 0, faceZ);
    return { x: p[0], z: p[2], kind, faceAt: [face[0], face[2]] };
  };
  /** Where whoever mends an array stands, one per array. */
  const mending: SpotDef[] = [];

  try {
    /* -------------------------------------------------------- the habitats */
    PLAN.habitats.forEach((x, index) => {
      const frame = stand(x, 0, 0, () => sculptHabitat(solid, lamps, rich, index));
      // Sheer sides: a rover that meets the vault is stopped, never carried up it. Then the step and the plant at the far end.
      box(frame, [0, 0.8, 0], [HAB.radius * 0.97, 0.8, HAB.length / 2 + 0.2]);
      box(frame, [0, 2.1, 0], [HAB.radius * 0.64, 0.5, HAB.length / 2]);
      box(frame, [0, 0.12, -HAB.length / 2 - 0.72], [0.95, 0.12, 0.5]);
      box(frame, [0.5, 0.6, HAB.length / 2 + 0.36], [0.67, 0.6, 0.27]);
      for (const z of [-2.7, 0, 2.7]) claim(frame, 0, z, HAB.radius + 0.05);
      built.habitats++;
    });
    await opts.breath();

    /* ---------------------------------------- the dome, the tanks, the arrays */
    const dome = stand(PLAN.dome.x, PLAN.dome.z, 0, () => sculptDome(solid, lamps, rich));
    // A sheer skirt as high as a habitat's sheer sides (1.6 m) stops a rover on its wheels and
    // never carries it up; above the skirt the dome is its own round, so a rover that flies
    // itself and comes down on the glass rests on the glass. Reckoned, not driven.
    drum(dome, 0, 0, 0, 1.6, DOME.radius + 0.28);
    colliders.push(ctx.physics.addStatic(rapier.ColliderDesc.ball(DOME.radius), { position: { x: dome.x, y: dome.y + DOME.base, z: dome.z }, friction: 0.8 }));
    box(dome, [0, 0.95, -DOME.radius + 0.1], [1.15, 0.95, 0.7]);
    claim(dome, 0, 0, DOME.radius + 0.4);
    built.domes++;

    for (const at of PLAN.tanks) {
      const frame = stand(at.x, at.z, 0, () => sculptTank(solid, lamps, rich));
      drum(frame, 0, 0, 0, TANK.height + 0.5, TANK.radius + 0.15);
      claim(frame, 0, 0, TANK.radius + 0.35);
      built.tanks++;
    }

    // Facing the sun: a prop's front is -Z, a bearing runs clockwise from north.
    const sunward = (-CONFIG.sky.sunBearing * Math.PI) / 180;
    for (const at of PLAN.arrays) {
      const frame = stand(at.x, at.z, sunward - heading, () => sculptArray(solid, lamps, sealed));
      box(frame, [0, 1.2, 0], [ARRAY.width / 2 + 0.05, 1.2, 0.9]);
      claim(frame, 0, 0, ARRAY.width / 2 + 0.4);
      built.arrays++;
      // Whoever mends it stands on the yard's side of it, clear of its footprint whichever way the sun has turned it.
      const towards = Math.hypot(PLAN.yard.x - at.x, PLAN.yard.z - at.z) || 1;
      const reach = ARRAY.width / 2 + 1.25;
      mending.push(spot(at.x + ((PLAN.yard.x - at.x) / towards) * reach, at.z + ((PLAN.yard.z - at.z) / towards) * reach, 'mend', at.x, at.z));
    }

    // The crates across the street, and what lies on the ground: the pipe from the tanks to
    // the old ship and the cable from the arrays to the row. Driven over, like the base's hose.
    const crates = stand(PLAN.crates.x, PLAN.crates.z, 0.2, () => {
      solid.box(0.9, 0.9, 0.9, KIT.white, { p: [0.45, 0.45, 0] });
      solid.box(0.94, 0.12, 0.94, ACCENT, { p: [0.45, 0.62, 0] });
      solid.box(0.7, 0.7, 0.7, KIT.darkLight, { p: [-0.5, 0.35, 0.1], r: [0, 0.4, 0] });
    });
    box(crates, [0, 0.45, 0.02], [0.95, 0.45, 0.5]);
    claim(crates, 0, 0, 1.05);
    stand(0, 0, 0, () => {
      const run = (points: readonly (readonly [number, number])[], r: number, color: string): void => {
        for (let i = 0; i + 1 < points.length; i++) {
          solid.rod([points[i][0], r + 0.01, points[i][1]], [points[i + 1][0], r + 0.01, points[i + 1][1]], r, 5, color);
          solid.ball(r * 1.3, 5, 3, color, { p: [points[i + 1][0], r + 0.02, points[i + 1][1]] });
        }
      };
      run([[PLAN.tanks[0].x + 1.2, PLAN.tanks[0].z + 0.6], [-2.2, 11.2], [PLAN.ship.x - 2.9, PLAN.ship.z - 0.6]], 0.065, KIT.steel);
      run([[PLAN.arrays[0].x - 0.6, PLAN.arrays[0].z - 1.2], [8.1, 7.4], [PLAN.habitats[2] + 0.6, HAB.length / 2 + 0.7]], 0.04, KIT.dark);
    });
    await opts.breath();

    /* ------------------------------------------------------------ the old ship */
    const shipFrom = solid.vertices;
    const ship = stand(PLAN.ship.x, PLAN.ship.z, 0, () => sculptShip(solid, lamps, rich));
    const shipTo = solid.vertices;
    const apothem = SHIP.radius * Math.cos(Math.PI / 12);
    drum(ship, 0, 0, 0, SHIP_BARREL, SHIP.radius);
    // The nose, solid as it is drawn: a hull of the ogive's own rings on top of the barrel's
    // drum, so a rover that flies itself and comes down on the old ship rests on the steel and
    // not inside it. The tip's ring is 2 cm wide: one point on the axis stands for it. Where
    // the hull cannot be made, a cone of the nose's height: this rapier reckons a hull only as
    // its collider is made and throws there (the null its typing promises never comes), and
    // a nose must not cost the row. Reckoned, not driven.
    const nose: number[] = [];
    for (const [r, y] of SHIP_OGIVE) {
      const reach = r > 0.05 ? r : 0;
      const corners = reach > 0 ? 12 : 1;
      for (let k = 0; k < corners; k++) {
        const a = SHIP_STEEL + (k * Math.PI) / 6;
        nose.push(Math.sin(a) * reach, y - SHIP.nose / 2, Math.cos(a) * reach);
      }
    }
    const noseAt = {
      position: { x: ship.x, y: ship.y + SHIP_BARREL + SHIP.nose / 2, z: ship.z },
      rotation: { x: 0, y: Math.sin(ship.heading / 2), z: 0, w: Math.cos(ship.heading / 2) },
      friction: 0.8,
    };
    const cone = (): RAPIER.ColliderDesc => rapier.ColliderDesc.cone(SHIP.nose / 2, SHIP.radius);
    try {
      colliders.push(ctx.physics.addStatic(rapier.ColliderDesc.convexHull(new Float32Array(nose)) ?? cone(), noseAt));
    } catch (err) {
      console.error("[zemanister] mars: the old ship's nose is a cone, its hull could not be made", err);
      colliders.push(ctx.physics.addStatic(cone(), noseAt));
    }
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + k * HALF_PI;
      drum(ship, Math.sin(a) * SHIP.feet, Math.cos(a) * SHIP.feet, 0, 0.5, 0.66);
    }
    // The landing, and the stair as three blocks that step down: it stops a rover, as it is drawn to.
    box(ship, [0, SHIP.deck / 2, -(apothem + SHIP.landing / 2)], [0.85, SHIP.deck / 2, SHIP.landing / 2]);
    for (let k = 0; k < 3; k++) {
      const top = SHIP.deck * (1 - (k + 0.5) / 3);
      box(ship, [0, top / 2, -(apothem + SHIP.landing + (SHIP.stair * (k + 0.5)) / 3)], [0.76, top / 2, SHIP.stair / 6]);
    }
    claim(ship, 0, 0, SHIP.feet + 0.5);
    claim(ship, 0, -(apothem + SHIP.landing + SHIP.stair / 2), 1.2);
    built.ships++;
    await opts.breath();

    /* --------------------------------------------------------------- the lamps */
    const lampCount = full ? PLAN.lamps.length : rich ? 5 : 3;
    for (let i = 0; i < lampCount; i++) {
      const at = plan.point(PLAN.lamps[i].x, 0, PLAN.lamps[i].z);
      const x = at[0];
      const z = at[2];
      const y = terrain.heightAt(x, z);
      const H = LAMP.height;
      solid.box(0.24, LAMP.foot, 0.24, KIT.dark, { p: [x, y + LAMP.foot / 2, z] });
      solid.box(0.08, H, 0.08, KIT.darkLight, { p: [x, y + H / 2, z] });
      solid.cyl(0.26, 0.05, 0.1, 6, KIT.dark, { p: [x, y + H + 0.25, z] });
      // Brighter than white, so the heads take the bloom as the road's lamps do.
      lamps.cyl(0.13, 0.1, 0.24, 6, hdr(KIT.window, 1.7), { p: [x, y + H + 0.1, z] });
      const collider = ctx.physics.addStatic(rapier.ColliderDesc.cylinder(H / 2, 0.09), { position: { x, y: y + H / 2, z } });
      colliders.push(collider);
      lampsAt.push({ x, y, z, collider });
      claims.push(x, z, 0.3);
      built.lamps++;
    }

    /* ---------------------------------------------------------------- the dust */
    // Years of storms have laid dust half way up the old ship. Then everything, as at the
    // base: thick near the ground, a film on anything that faces up, a trace everywhere else.
    solid.dust(KIT.dust, (_x, y) => 0.1 + 0.32 * (1 - clamp01((y - ground) / 14)), [
      [0, shipFrom],
      [shipTo, solid.vertices],
    ]);
    solid.dust(
      KIT.dust,
      (_x, y, _z, ny) => {
        const low = 1 - clamp01((y - ground) / 1.5);
        return 0.07 + 0.42 * low * low + 0.2 * Math.max(0, ny);
      },
      sealed,
    );

    /* -------------------------------------------------------------- the meshes */
    const paint = paintMaterial();
    solidGeometry = solid.build();
    lampGeometry = lamps.build();
    const row = new THREE.Mesh(solidGeometry, paint);
    row.name = 'colony-row';
    row.castShadow = true;
    row.receiveShadow = true;
    const lights = new THREE.Mesh(lampGeometry, lampMaterial);
    lights.name = 'colony-lamps';
    group.add(row, lights);
    ctx.scene.add(group);

    // Rammed, a lamp gives way as the road's lamps do: it is a column of the two meshes,
    // lifted out of them the first time it is struck and written back when the service
    // returns it (same materials, so nothing new is drawn or compiled).
    const top = LAMP.height + 0.35;
    const middle = (LAMP.foot + top) / 2;
    for (const lamp of lampsAt) {
      const handle = carveBreakable(ctx, {
        kind: 'post',
        lit: true,
        meshes: [row, lights],
        region: { x: lamp.x, z: lamp.z, halfX: LAMP.reach, halfZ: LAMP.reach, y0: lamp.y - 0.05, y1: lamp.y + top },
        stumpTop: lamp.y + LAMP.foot,
        colliders: [lamp.collider],
        radius: 0.14,
        height: top,
        mass: LAMP.mass,
        // The post, and the head and hood it comes to rest on at its far end.
        shapes: () => [
          rapier.ColliderDesc.cylinder((LAMP.height - LAMP.foot) / 2, 0.05).setTranslation(0, (LAMP.foot + LAMP.height) / 2 - middle, 0),
          rapier.ColliderDesc.cylinder(0.16, 0.2).setTranslation(0, LAMP.height + 0.14 - middle, 0),
        ],
        onBreak(twin) {
          twin.traverse((node) => {
            const material = (node as THREE.Mesh).material;
            if (material instanceof THREE.Material && material !== paint && material !== lampMaterial) dark.add(material);
          });
        },
      });
      breaks.push({ kind: 'post', x: lamp.x, y: lamp.y, z: lamp.z, handle });
    }

    /* -------------------------------------------------------------- the settlers */
    // Where things are done, in the order settlers are mustered: on low detail the four who
    // are there stand at a door, at the dome, at the old ship's stair and out on the street.
    // On a doorstep a settler looks out over the street; whoever gazes or rests looks at the pad.
    const [first, second, third, fourth] = PLAN.habitats;
    const doorstep = -HAB.length / 2 - 2.3;
    const pad = -Math.hypot(PAD.x - cx, PAD.z - cz);
    const door = (x: number): SpotDef => spot(x, doorstep, 'idle', x, doorstep - 4);
    spots.push(
      door(second),
      spot(PLAN.dome.x, -DOME.radius - 2.4, 'tend', PLAN.dome.x, PLAN.dome.z),
      spot(PLAN.ship.x, PLAN.ship.z - apothem - SHIP.landing - SHIP.stair - 1, 'carry', PLAN.ship.x, PLAN.ship.z),
      spot(-0.6, -13.6, 'gaze', 0, pad),
      mending[0],
      door(fourth),
      spot(PLAN.tanks[0].x - 1.2, PLAN.tanks[0].z - 2.2, 'carry', PLAN.tanks[0].x, PLAN.tanks[0].z),
      spot(PLAN.crates.x, PLAN.crates.z + 1.9, 'rest', PLAN.crates.x, pad),
      door(first),
      door(third),
      spot(12.6, -12.6, 'gaze', 0, pad),
      mending[1],
      spot(PLAN.dome.x, DOME.radius + 2, 'tend', PLAN.dome.x, PLAN.dome.z),
      spot(PLAN.yard.x - 5.4, PLAN.yard.z + 2, 'idle', PLAN.ship.x, PLAN.ship.z),
    );
    built.spots = spots.length;

    if (opts.beings) {
      const fence = opts.fence;
      const claimGap = (x: number, z: number): number => {
        let nearest = Infinity;
        for (let i = 0; i < claims.length; i += 3) {
          const gap = Math.hypot(x - claims[i], z - claims[i + 1]) - claims[i + 2];
          if (gap < nearest) nearest = gap;
        }
        return nearest;
      };
      // The disc is the colony's own (bare and level by the world's data); beyond it, the world's fence.
      const free = (x: number, z: number, margin = 0): boolean => Math.hypot(x - cx, z - cz) + margin <= radius || fence.clear(x, z, margin);
      const keepOff: KeepOff = {
        fence,
        free,
        open: (x, z, margin = 0) => claimGap(x, z) >= margin && free(x, z, margin),
        claimGap,
        claim(x, z, r) {
          claims.push(x, z, r);
        },
        claims,
      };
      try {
        herd = opts.beings.herd(SETTLER);
        band = opts.beings.band({
          members: [{ species: SETTLER, count: full ? SETTLER_CAPACITY : rich ? 6 : 4 }],
          keepOff,
          center: opts.center,
          radius,
          spots,
          seed: (WORLDS.mars.seed ^ 0x5e771e) >>> 0,
          wake: COLONY.wake,
        });
      } catch (err) {
        // A people the world's beings were not given: the row stands, with nobody home.
        console.error('[zemanister] mars: the settlers could not be mustered', err);
      }
    }
  } catch (err) {
    dispose();
    throw err;
  }

  const found = survey(opts.center, radius, opts.census);
  if (ctx.debug) for (const line of found.trespass) console.warn(`[zemanister] mars: the colony's ground is not free: ${line}`);

  const triangles = ((solidGeometry?.getIndex()?.count ?? 0) + (lampGeometry?.getIndex()?.count ?? 0)) / 3;
  const center = { x: cx, y: ground, z: cz };
  const calls = {
    row: 2,
    // The painted mesh is drawn once more where there is a shadow pass; the tier can step down while the row stands.
    get casters(): number {
      return ctx.quality.settings.shadows ? 1 : 0;
    },
    get settlers(): number {
      let count = 0;
      if (herd) for (const mesh of herd.meshes) if (mesh.visible && mesh.count > 0) count++;
      return count;
    },
  };
  const debug: ColonyDebug = {
    center,
    radius,
    heading,
    survey: found,
    built,
    calls,
    triangles,
    get settlers() {
      return band?.stats.members ?? 0;
    },
    get stepped() {
      return band?.stats.stepped ?? 0;
    },
    get dodging() {
      return band?.stats.dodging ?? 0;
    },
    where() {
      return (band?.census() ?? []).map((one) => ({ x: one.x, y: terrain.heightAt(one.x, one.z) + one.rise, z: one.z, state: one.state }));
    },
    lamps: breaks,
  };

  return {
    debug,
    update(dt, elapsed) {
      band?.update(dt, elapsed);
    },
    dispose,
  };
}
