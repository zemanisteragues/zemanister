/**
 * Everything around the observatory: the entrance totems, the orbit line, the viewing deck
 * that faces the home planet, the instrument garden, the hab ("home") and the odds and ends
 * that tie them together (lamps, cables, a few loose things by the door).
 */
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../../../config';
import { carveBreakable } from '../../breakage';
import {
  makeBall,
  makeCableRun,
  makeCanister,
  makeCrate,
  makeDish,
  makeFlag,
  makeHabitat,
  makeLampPost,
  makeRock,
  makeSolarArray,
  makeTank,
} from '../../props';
import type { PropSet } from '../../props';
import { CAP_HEIGHT, fitText, setFont, type Ctx2D, type TextAtlas } from './atlas';
import {
  C,
  DECK,
  DEG,
  HALF_PI,
  HILL,
  MOUND,
  ORBIT,
  PLANET_HEADING,
  TAU,
  ZONE,
  headingOf,
  polar,
  type Site,
} from './layout';
import { Sculpt, rangeSwitch, tint, type PlaceMaterials, type V3, type Xf } from './sculpt';

/** A local frame on the ground: front is -Z, like every kit prop. */
interface Frame {
  xf: Xf;
  heading: number;
  /** World [x, z] of a local point. */
  at(lx: number, lz: number): [number, number];
}

function frame(x: number, z: number, y: number, heading: number): Frame {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  return {
    xf: { p: [x, y, z], r: [0, heading, 0] },
    heading,
    at: (lx, lz) => [x + lx * cos + lz * sin, z - lx * sin + lz * cos],
  };
}

/* ------------------------------------------------------------------- lamps */

/**
 * A kit lamp post, merged into the place's meshes like everything else that stands still, and
 * still knocked down by a rover that rams it: the post is cut out of the merged meshes above
 * its foot for as long as it lies broken, its lantern dark, and its halo and its pool of light
 * go out with it. Standing whole it costs no draw call of its own.
 */
function standLamp(site: Site, at: { x: number; z: number }, opts: { height?: number; color?: string } = {}): void {
  const { batch, ctx } = site;
  const H = opts.height ?? 4.6;
  const placed = batch.place(makeLampPost(opts), at);
  const ground = ctx.terrain.heightAt(at.x, at.z);
  // Where the kit's post leaves its two-step foot, and the top of its finial.
  const foot = 0.34;
  const top = H + 0.4;
  const middle = (foot + top) / 2;
  batch.whenBuilt(() => {
    const solid = batch.mesh('solid');
    const glow = batch.mesh('glow');
    const pools = batch.mesh('additive');
    if (!solid || !glow || placed.colliders.length === 0) return;
    const pool = pools ? rangeSwitch(pools, placed.additive.start, placed.additive.count) : null;
    const lit = (on: boolean): void => {
      for (const node of placed.loose) node.visible = on;
      pool?.(on);
    };
    const R = ctx.rapier;
    /** An upright many-sided prism: a true cylinder on its side never quite stops rolling. */
    const prism = (radius: number, y0: number, y1: number, sides: number): RAPIER.ColliderDesc => {
      const points = new Float32Array(sides * 6);
      for (let i = 0; i < sides * 2; i++) {
        const a = ((i % sides) + 0.5) * ((Math.PI * 2) / sides);
        points.set([Math.sin(a) * radius, (i < sides ? y0 : y1) - middle, Math.cos(a) * radius], i * 3);
      }
      return R.ColliderDesc.convexHull(points) ?? R.ColliderDesc.cuboid(radius, (y1 - y0) / 2, radius).setTranslation(0, (y0 + y1) / 2 - middle, 0);
    };
    batch.keep(
      'lamp',
      at,
      carveBreakable(ctx, {
        kind: 'post',
        lit: true,
        meshes: [solid, glow],
        // Just wide enough for the hood, the widest part of it (an octagon 0.4 m across the
        // flats): nothing else of the place may reach into this box above the lamp's foot.
        region: { x: at.x, z: at.z, halfX: 0.41, halfZ: 0.41, y0: ground - 0.05, y1: ground + top },
        stumpTop: ground + foot,
        colliders: placed.colliders,
        mass: 14,
        // The shaft, and the hood that keeps the fallen head off the ground: the kit's own shapes.
        shapes: () => [prism(0.09, foot + 0.1, H - 0.45, 6), prism(0.4, H - 0.42, H + 0.06, 8)],
        onBreak: () => lit(false),
        onRestore: () => lit(true),
      }),
    );
  });
}

/* ---------------------------------------------------------------- entrance */

/**
 * Where the two totems stand, relative to the zone centre. They flank the road at the edge of
 * the disc, 8 m and more apart about its axis, outside the clear circle round the spawn point
 * and, seen from the spawn camera, just inside the frame. No arch joins them: a header there
 * would hang across the first view of the dome.
 */
const TOTEMS: readonly (readonly [number, number])[] = [
  [18.3, 7.8],
  [19.2, -4.9],
];
export const TOTEM_PX = { w: 1024, h: 150 } as const;
/** Height of the shaft's top above the ground. */
const TOTEM_TOP = 5.3;
const TOTEM_PLATE = { length: 4.7, width: (4.7 * TOTEM_PX.h) / TOTEM_PX.w } as const;

function drawTotem(g: Ctx2D, w: number, h: number): void {
  g.fillStyle = C.trim;
  g.fillRect(0, 0, w, h);
  const name = ZONE.name.toUpperCase();
  const sub = ZONE.subtitle.toUpperCase();
  const subPx = 36;
  setFont(g, 'mono', 600, subPx, 0.16);
  const subWidth = g.measureText(sub).width;
  const gap = 56;
  let px = 104;
  let nameWidth = 0;
  for (; ; px -= 4) {
    setFont(g, 'display', 700, px, 0.06);
    nameWidth = g.measureText(name).width;
    if (nameWidth + gap + subWidth <= w - 56 || px <= 44) break;
  }
  const x = Math.max(28, (w - (nameWidth + gap + subWidth)) / 2);
  g.fillStyle = C.hull;
  g.fillText(fitText(g, name, w - 56 - gap - subWidth), Math.round(x), Math.round(h / 2 + (CAP_HEIGHT * px) / 2));
  g.fillStyle = C.violet;
  g.fillRect(Math.round(x + nameWidth + gap / 2 - 10), Math.round(h / 2 - 3), 12, 6);
  setFont(g, 'mono', 600, subPx, 0.16);
  g.fillText(sub, Math.round(x + nameWidth + gap), Math.round(h / 2 + (CAP_HEIGHT * subPx) / 2));
}

export function buildEntrance(site: Site, atlas: TextAtlas): void {
  const { batch } = site;
  const s = batch.solid;
  const f = batch.flat;
  const g = batch.glow;
  // Faces whoever is coming in: against the heading the spawn point looks along.
  const heading = ZONE.spawn.heading + Math.PI;
  const normal: V3 = [-Math.sin(heading), 0, -Math.cos(heading)];
  const cell = atlas.cell(TOTEM_PX.w, TOTEM_PX.h, drawTotem);

  for (const [lx, lz] of TOTEMS) {
    const x = ZONE.center[0] + lx;
    const z = ZONE.center[1] + lz;
    const fr = frame(x, z, site.y, heading);
    s.push(fr.xf);
    f.push(fr.xf);
    g.push(fr.xf);
    s.box(1.44, 0.4, 1.44, C.trim, { p: [0, 0.2, 0] });
    f.box(1.18, 0.12, 1.18, C.hull, { p: [0, 0.46, 0] });
    const top = TOTEM_TOP;
    const mid = (top + 0.4) / 2 + 0.05;
    s.box(0.98, top - 0.4, 0.98, C.hull, { p: [0, (top + 0.4) / 2, 0] });
    for (const face of [-1, 1]) f.box(TOTEM_PLATE.width + 0.1, TOTEM_PLATE.length + 0.1, 0.06, C.trim, { p: [0, mid, face * 0.475] });
    for (const side of [-1, 1]) g.box(0.05, top - 1.5, 0.12, tint(C.violet, 1.6), { p: [side * 0.5, mid, 0] });
    s.box(1.12, 0.2, 1.12, C.trim, { p: [0, top + 0.1, 0] });
    s.box(0.76, 0.28, 0.76, C.violet, { p: [0, top + 0.34, 0] });
    f.box(0.08, 0.42, 0.08, C.trim, { p: [0, top + 0.69, 0] });
    // A little armillary on top: two orbits round a globe.
    const globe = top + 1.02;
    s.ball(0.18, 8, 5, C.hull, { p: [0, globe, 0] });
    g.torus(0.54, 0.036, 4, site.rich ? 20 : 12, tint(C.violet, 1.7), { p: [0, globe, 0], r: [1.2, 0, 0.35] });
    g.torus(0.4, 0.03, 4, site.rich ? 16 : 10, tint(C.violet, 1.7), { p: [0, globe, 0], r: [0.5, 0.8, -0.6] });
    s.pop();
    f.pop();
    g.pop();

    // The name runs up the shaft, on the face that meets the road and on the one seen leaving.
    for (const face of [1, -1]) {
      atlas.plate(
        cell,
        [x + normal[0] * 0.51 * face, site.y + (TOTEM_TOP + 0.4) / 2 + 0.05, z + normal[2] * 0.51 * face],
        [normal[0] * face, 0, normal[2] * face],
        [0, 1, 0],
        TOTEM_PLATE.length,
        TOTEM_PLATE.width,
      );
    }
    batch.box(x, site.y + TOTEM_TOP / 2 + 0.2, z, 0.72, TOTEM_TOP / 2 + 0.2, 0.72, heading);
  }
}

/* ------------------------------------------------------------------- orbit */

/**
 * The orbit itself: a dashed line of light round the mound, broken where a pad sits on it,
 * with a short spur towards the deck. Every ninth dash is a chevron pointing the way the
 * timeline runs. Flat on the ground: nothing to drive into.
 */
export function buildOrbit(site: Site, pads: readonly { x: number; z: number; radius: number }[]): void {
  const g = site.batch.glow;
  const count = site.rich ? 72 : 45;
  const length = ((TAU * ORBIT) / count) * 0.62;
  const colour = tint(C.violet, 1.45);
  for (let i = 0; i < count; i++) {
    const deg = (i / count) * 360;
    const [x, z] = polar(ORBIT, deg);
    if (pads.some((pad) => Math.hypot(pad.x - x, pad.z - z) < pad.radius + length / 2)) continue;
    // Local +Z runs clockwise along the orbit.
    g.push({ p: [x, site.y + 0.02, z], r: [0, -deg * DEG, 0] });
    if (i % 9 === 4) {
      for (const side of [-1, 1]) g.box(0.1, 0.04, 0.5, colour, { p: [side * 0.13, 0, 0.06], r: [0, -side * 0.55, 0] });
    } else {
      g.box(0.1, 0.04, length, colour);
    }
    g.pop();
  }
  for (const radius of [ORBIT + 1.5, ORBIT + 2.7, ORBIT + 3.9]) {
    const [x, z] = polar(radius, DECK.deg);
    g.box(0.7, 0.04, 0.1, colour, { p: [x, site.y + 0.02, z], r: [0, -DECK.deg * DEG, 0] });
  }
}

/* -------------------------------------------------------------------- deck */

export const DECK_SIGN_PX = { w: 512, h: 150 } as const;
const DECK_SIGN = { w: 2.6, h: (2.6 * DECK_SIGN_PX.h) / DECK_SIGN_PX.w } as const;

/** The sign on the deck rail: an arrow up at the planet, and where the owner calls home. */
function drawDeckSign(g: Ctx2D, w: number, h: number, location: string): void {
  g.fillStyle = C.trim;
  g.fillRect(0, 0, w, h);
  // Arrow, pointing up and over the rail.
  const cx = 58;
  const cy = h / 2;
  g.fillStyle = C.violet;
  g.beginPath();
  g.arc(cx, cy, 36, 0, TAU);
  g.fill();
  g.strokeStyle = C.trim;
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(cx, cy + 17);
  g.lineTo(cx, cy - 17);
  g.moveTo(cx - 14, cy - 3);
  g.lineTo(cx, cy - 17);
  g.lineTo(cx + 14, cy - 3);
  g.stroke();

  const x0 = 116;
  const room = w - x0 - 22;
  setFont(g, 'mono', 600, 24, 0.16);
  g.fillStyle = C.violet;
  g.fillText('HOME', x0, 52);
  let px = 58;
  for (; ; px -= 4) {
    setFont(g, 'display', 700, px, -0.01);
    if (g.measureText(location).width <= room || px <= 30) break;
  }
  g.fillStyle = C.hull;
  g.fillText(fitText(g, location, room), x0, Math.round(72 + px * 0.74));
}

/**
 * The viewing deck: a low, open platform to park on, facing the home planet, with the "home"
 * sign at its corner. Returns where the "currently" pad goes and how high the deck is.
 */
export function buildDeck(site: Site, atlas: TextAtlas): { x: number; z: number; lift: number } {
  const { batch } = site;
  const s = batch.solid;
  const f = batch.flat;
  const g = batch.glow;
  const [x, z] = polar(DECK.radius, DECK.deg);
  const fr = frame(x, z, site.y, PLANET_HEADING);
  const hw = DECK.width / 2;
  const hl = DECK.depth / 2;
  const h = DECK.height;
  const b = DECK.bevel;

  s.push(fr.xf);
  f.push(fr.xf);
  g.push(fr.xf);

  // Slab with a bevelled edge the rover rolls up, like the kit's landing pad.
  f.quad([-hw + b, h, -hl + b], [hw - b, h, -hl + b], [hw - b, h, hl - b], [-hw + b, h, hl - b], C.floor, [0, 9, 0]);
  f.quad([-hw, 0, hl], [hw, 0, hl], [hw - b, h, hl - b], [-hw + b, h, hl - b], C.trim, [0, 2, 9]);
  f.quad([-hw, 0, -hl], [hw, 0, -hl], [hw - b, h, -hl + b], [-hw + b, h, -hl + b], C.trim, [0, 2, -9]);
  f.quad([hw, 0, -hl], [hw, 0, hl], [hw - b, h, hl - b], [hw - b, h, -hl + b], C.trim, [9, 2, 0]);
  f.quad([-hw, 0, -hl], [-hw, 0, hl], [-hw + b, h, hl - b], [-hw + b, h, -hl + b], C.trim, [-9, 2, 0]);
  const ix = hw - b - 0.22;
  const iz = hl - b - 0.22;
  for (const side of [-1, 1]) {
    f.box(ix * 2, 0.02, 0.09, C.hull, { p: [0, h + 0.01, side * iz] });
    f.box(0.09, 0.02, iz * 2, C.hull, { p: [side * ix, h + 0.01, 0] });
    g.box(0.09, 0.03, iz * 2 - 0.6, tint(C.violet, 1.6), { p: [side * (ix - 0.22), h + 0.015, 0] });
  }

  // The far edge is open, with only a low lit kerb: nothing stands on the deck but the "home"
  // sign, on one post at the corner, off the line a rover parks on. Two things were measured
  // here. A bench, a scope on its own stand and a lamp post left gaps about a rover wide, and
  // a rover that drove in askew wedged in them. And a rover set down across a rail (or a
  // bench along one) balances on it, level, wheels in the air, and cannot get off; whether a
  // hop can put it there was not established, but with nothing here a metre high it cannot.
  const rz = -iz + 0.1;
  f.box(ix * 2, 0.07, 0.14, C.trim, { p: [0, h + 0.035, rz] });
  g.box(ix * 2 - 0.4, 0.03, 0.07, tint(C.violet, 1.6), { p: [0, h + 0.075, rz] });
  // Like the timeline's signs, the board hangs clear of a rover's height, on a slim post.
  const signX = -ix + DECK_SIGN.w / 2 + 0.25;
  const under = h + 3.2;
  const sy = under + DECK_SIGN.h / 2 + 0.08;
  s.box(0.5, 0.14, 0.5, C.trim, { p: [signX, h + 0.07, rz] });
  s.box(0.16, under - h, 0.16, C.trim, { p: [signX, (under + h) / 2, rz] });
  s.box(DECK_SIGN.w + 0.2, DECK_SIGN.h + 0.16, 0.08, C.hull, { p: [signX, sy, rz] });
  f.box(DECK_SIGN.w + 0.06, DECK_SIGN.h + 0.06, 0.11, C.trim, { p: [signX, sy, rz] });
  g.box(DECK_SIGN.w * 0.92, 0.045, 0.05, tint(C.violet, 1.6), { p: [signX, under + 0.02, rz + 0.04] });

  s.pop();
  f.pop();
  g.pop();

  const location = site.ctx.content.owner.location;
  const cell = atlas.cell(DECK_SIGN_PX.w, DECK_SIGN_PX.h, (c, w, hh) => drawDeckSign(c, w, hh, location));
  // The board faces back across the deck, towards whoever has parked on it.
  const back: V3 = [Math.sin(PLANET_HEADING), 0, Math.cos(PLANET_HEADING)];
  const [sx, sz] = fr.at(signX, rz + 0.06);
  atlas.plate(cell, [sx, site.y + sy, sz], back, [back[2], 0, -back[0]], DECK_SIGN.w, DECK_SIGN.h);

  const hull: number[] = [];
  for (const [px, pz, py] of [
    [-hw, -hl, -0.02],
    [hw, -hl, -0.02],
    [hw, hl, -0.02],
    [-hw, hl, -0.02],
    [-hw + b, -hl + b, h],
    [hw - b, -hl + b, h],
    [hw - b, hl - b, h],
    [-hw + b, hl - b, h],
  ] as const) {
    const [wx, wz] = fr.at(px, pz);
    hull.push(wx, site.y + py, wz);
  }
  batch.hull(hull, 0.9);
  // Only the sign's post is solid; its board is out of reach above.
  const [gx, gz] = fr.at(signX, rz);
  batch.cylinder(gx, site.y + h, gz, 0.12, under - h);

  const [padX, padZ] = fr.at(0.75, 0.3);
  return { x: padX, z: padZ, lift: h };
}

/* ------------------------------------------------------------------ garden */

/** Centre of the instrument plot relative to the zone centre: the quiet corner between the two roads. */
const GARDEN = { x: 14.2, z: -9.8, width: 6, length: 7 } as const;

/**
 * The instruments, as ONE tower in the plot's frame (+X away from the zone centre): a louvred
 * cabinet with the dish on its roof and the weather mast, its vane, cups and sensor heads above.
 *
 * It took four layouts to get here, each tested by driving at it from all round. The rover
 * drives into this plot (the kerb is no obstacle), and separate instruments caught it whatever
 * their arrangement:
 *  - slim fixed things (a tripod, a mast) pass between the front and rear wheels, and backing
 *    straight out then drags a wheel into them;
 *  - two stout things 1 to 3.5 m apart make a slot: nose on one, tail on the other;
 *  - a rail round the lot turns a bump into a pen, since a rover that hops in lands on the
 *    instruments with its wheels in the air and cannot hop back out;
 *  - and anything about a metre high can be hopped onto and sat on, wheels dangling.
 * One body has no gaps to enter; this one is stout, so it is simply bumped, taller than a hop
 * reaches, so it cannot be sat on, and stands 4.9 m and more from the totem and the lamps.
 * Everything else in the plot lies flat enough to drive over.
 */
const TOWER = { x: 1.3, z: -0.2, width: 1.7, height: 2.82 } as const;

export interface Garden {
  /** The spinning cups of the weather mast. */
  cups: THREE.Mesh;
  dispose(): void;
}

export function buildGarden(site: Site, materials: PlaceMaterials): Garden {
  const { batch, rich } = site;
  const s = batch.solid;
  const f = batch.flat;
  const g = batch.glow;
  const gx = ZONE.center[0] + GARDEN.x;
  const gz = ZONE.center[1] + GARDEN.z;
  // Local +X points away from the zone centre, so the plot sits square to the disc edge.
  const fr = frame(gx, gz, site.y, Math.atan2(-GARDEN.z, GARDEN.x));
  const hw = GARDEN.width / 2;
  const hl = GARDEN.length / 2;
  const teal = tint(C.teal, 1.7);
  const { x: tx, z: tz, width: tw, height: th } = TOWER;
  const half = tw / 2;

  s.push(fr.xf);
  f.push(fr.xf);
  g.push(fr.xf);

  // The plot: raked regolith inside a low kerb, a light at each corner.
  const raked = tint(C.groundDark);
  f.quad([-hw, 0.015, -hl], [hw, 0.015, -hl], [hw, 0.015, hl], [-hw, 0.015, hl], [raked[0] * 1.12, raked[1] * 1.12, raked[2] * 1.12], [0, 9, 0]);
  for (const side of [-1, 1]) {
    f.box(GARDEN.width + 0.16, 0.1, 0.16, C.hull, { p: [0, 0.05, side * hl] });
    f.box(0.16, 0.1, GARDEN.length + 0.16, C.hull, { p: [side * hw, 0.05, 0] });
    for (const end of [-1, 1]) {
      f.box(0.3, 0.16, 0.3, C.trim, { p: [side * hw, 0.08, end * hl] });
      g.box(0.14, 0.05, 0.14, teal, { p: [side * hw, 0.185, end * hl] });
    }
  }

  // Probes set flush in the ground, each cabled to the tower. Low enough to drive over.
  const probes: readonly (readonly [number, number])[] = [
    [-1.9, -2.2],
    [-2.1, 1.3],
    [-0.5, 2.5],
  ];
  for (const [px, pz] of probes) {
    f.cyl(0.34, 0.38, 0.05, 8, C.trim, { p: [px, 0.04, pz] });
    g.cyl(0.13, 0.13, 0.03, 6, teal, { p: [px, 0.075, pz] });
  }

  // The tower: plinth, louvred cabinet, hatch on the orbit side, roof.
  s.box(tw + 0.24, 0.2, tw + 0.24, C.trim, { p: [tx, 0.1, tz] });
  s.box(tw, th - 0.32, tw, C.hull, { p: [tx, 0.2 + (th - 0.32) / 2, tz] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    f.box(0.14, th - 0.32, 0.14, C.trim, { p: [tx + sx * (half - 0.03), 0.2 + (th - 0.32) / 2, tz + sz * (half - 0.03)] });
  }
  for (let i = 0; i < 5; i++) {
    for (const side of [-1, 1]) f.box(tw - 0.36, 0.06, 0.07, C.shade, { p: [tx, 1.05 + i * 0.17, tz + side * (half + 0.015)], r: [side * 0.5, 0, 0] });
  }
  f.box(tw + 0.02, 0.2, tw + 0.02, C.violet, { p: [tx, th - 0.6, tz] });
  f.box(0.05, 1.5, 0.84, C.shade, { p: [tx - half - 0.01, 1.05, tz] });
  f.box(0.06, 0.26, 0.06, C.trim, { p: [tx - half - 0.04, 1.05, tz + 0.3] });
  for (const dz of [-0.16, 0.16]) g.box(0.03, 0.1, 0.12, teal, { p: [tx - half - 0.035, 1.6, tz + dz] });
  s.box(tw + 0.26, 0.12, tw + 0.26, C.trim, { p: [tx, th - 0.06, tz] });

  // On the roof, out of any rover's reach: a foil radome, and the weather mast with its small
  // panel, two sensor heads, a vane and the spinning cups.
  s.ball(0.34, 8, 3, C.foil, { p: [tx + 0.48, th, tz + 0.5] }, 0, HALF_PI);
  const mx = tx - 0.5;
  const mz = tz + 0.5;
  s.cyl(0.05, 0.085, 4.5, 6, C.trimLight, { p: [mx, th + 2.25, mz] });
  for (const [bx, bz] of [
    [0.55, 0],
    [0, -0.55],
    [-0.3, 0.3],
  ]) f.beam([mx, th + 1.5, mz], [mx + bx, th + 0.02, mz + bz], 0.03, 0.03, C.trim);
  s.box(0.8, 0.05, 0.55, C.trim, { p: [mx, th + 1.75, mz + 0.3], r: [0.6, 0, 0] });
  f.box(0.88, 0.03, 0.63, C.hull, { p: [mx, th + 1.73, mz + 0.31], r: [0.6, 0, 0] });
  for (const [y, sx] of [
    [th + 0.95, -1],
    [th + 2.55, 1],
  ]) {
    f.box(0.5, 0.05, 0.05, C.trimLight, { p: [mx + sx * 0.25, y, mz] });
    s.box(0.3, 0.24, 0.26, C.hull, { p: [mx + sx * 0.55, y, mz] });
    f.box(0.34, 0.05, 0.3, C.trim, { p: [mx + sx * 0.55, y + 0.145, mz] });
    g.ball(0.07, 6, 4, teal, { p: [mx + sx * 0.55, y, mz - 0.15] });
  }
  const arm = th + 3.75;
  f.box(1.8, 0.07, 0.07, C.trimLight, { p: [mx, arm, mz] });
  f.box(0.06, 0.34, 0.06, C.trimLight, { p: [mx - 0.85, arm + 0.17, mz] });
  s.box(0.9, 0.05, 0.05, C.orange, { p: [mx - 0.85, arm + 0.35, mz] });
  f.box(0.3, 0.3, 0.04, C.orange, { p: [mx - 0.47, arm + 0.35, mz] });
  f.box(0.06, 0.34, 0.06, C.trimLight, { p: [mx + 0.85, arm + 0.17, mz] });
  g.ball(0.08, 6, 4, teal, { p: [mx, th + 4.58, mz] });

  s.pop();
  f.pop();
  g.pop();

  // A little dish on the roof, listening towards home.
  const dish = makeDish({ diameter: 2.6, color: C.violet, idle: false });
  dish.aim(0, 0.42);
  dish.update(100, 0);
  // Its plinth (0.51 m across the corners at this scale) stands clear of the radome and the mast's stays.
  const [dx, dz] = fr.at(tx + 0.14, tz - 0.32);
  batch.place(dish, { x: dx, z: dz, y: th, heading: PLANET_HEADING, scale: 0.6 }, { collide: false });

  // One stout box, from the ground to the roof. What stands on the roof needs none.
  const [twx, twz] = fr.at(tx, tz);
  batch.box(twx, site.y + th / 2, twz, half + 0.06, th / 2, half + 0.06, fr.heading);

  const [lx, lz] = fr.at(-hw - 0.5, -hl - 0.5);
  standLamp(site, { x: lx, z: lz }, { height: 3.2, color: C.teal });

  // Cables on the ground: from each probe to the tower, and the feed across the orbit to the mound.
  if (rich) {
    for (const [px, pz] of probes) {
      const run: V3[] = [
        [px + 0.3, 0.05, pz],
        [(px + tx - half) / 2, 0.05, (pz + tz) / 2 + 0.3],
        [tx - half - 0.1, 0.05, tz + (pz > tz ? 0.5 : -0.5)],
      ];
      batch.bake(makeCableRun(run.map(([cx, cy, cz]) => { const [wx, wz] = fr.at(cx, cz); return { x: wx, y: site.y + cy, z: wz }; }), { radius: 0.04, couplings: false }), false);
    }
  }
  const [jx, jz] = fr.at(tx - half - 0.15, tz);
  const [fx, fz] = polar(12.6, -47);
  const [ex, ez] = polar(MOUND.wall + 0.3, -41);
  batch.bake(
    makeCableRun([
      { x: jx, y: site.y + 0.06, z: jz },
      { x: (jx + fx) / 2 + 0.6, y: site.y + 0.06, z: (jz + fz) / 2 },
      { x: fx, y: site.y + 0.06, z: fz },
      { x: ex, y: site.y + 0.06, z: ez },
    ]),
    false,
  );

  // The cups turn on their own: three arms on a hub.
  const cups = new Sculpt();
  cups.cyl(0.05, 0.05, 0.14, 6, C.trim);
  for (let i = 0; i < 3; i++) {
    const a = (i * TAU) / 3;
    cups.push({ r: [0, a, 0] });
    cups.box(0.4, 0.03, 0.03, C.trimLight, { p: [0.2, 0, 0] });
    cups.ball(0.11, 6, 3, C.hull, { p: [0.42, 0, 0], r: [HALF_PI, 0, 0] }, 0, HALF_PI);
    cups.pop();
  }
  const geometry = cups.build();
  const mesh = new THREE.Mesh(geometry, materials.paint);
  mesh.name = 'weather-cups';
  const [vx, vz] = fr.at(mx + 0.85, mz);
  mesh.position.set(vx, site.y + arm + 0.4, vz);
  batch.group.add(mesh);
  return {
    cups: mesh,
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
    },
  };
}

/* -------------------------------------------------------------------- home */

/**
 * The hab stands outside the orbit in the south-west, its door towards whoever comes round.
 * The ground in front of the door is kept free of posts: a lamp stood there once, and a rover
 * that drove up to the steps backed straight into it (steps ahead, post behind, a slot barely
 * its own length). The lit door and windows are light enough, and the flag flies from the roof.
 */
const HOME = { radius: 18.6, deg: 138, habRadius: 1.7 } as const;

export function buildHome(site: Site, props: PropSet): void {
  const { batch, rich } = site;
  const f = batch.flat;
  const [x, z] = polar(HOME.radius, HOME.deg);
  const at = HOME.deg * DEG;
  // Front towards the oncoming (clockwise) traffic on the orbit.
  const heading = headingOf(Math.sin(at), -Math.cos(at));
  const fr = frame(x, z, site.y, heading);
  // Which of the hab's flanks looks at the mound.
  const [ix, iz] = fr.at(1, 0);
  const inner = Math.hypot(ix - HILL.x, iz - HILL.z) < Math.hypot(x - HILL.x, z - HILL.z) ? 1 : -1;

  batch.place(makeHabitat({ length: 6.5, radius: HOME.habRadius, windows: 2, color: C.violet }), { x, z, heading });

  // The owner's colours, flown from the roof, where nothing can reach the staff (so it has no
  // collider). The roof is the kit habitat's spine: its axis height plus the apothem of its
  // 12-sided (at low detail 8-sided) hull.
  const roof = HOME.habRadius + 0.3 + HOME.habRadius * Math.cos(Math.PI / (rich ? 12 : 8)) + 0.1;
  const flag = makeFlag({ label: site.ctx.content.owner.initials, color: C.violet, height: 2.5 });
  flag.object.traverse((node) => {
    // Lit from its printed side the kit's cloth shadows itself in a stipple (its normals face
    // the other way, so the shadow bias pushes into the cloth); it is too thin to need shadows.
    if (node instanceof THREE.Mesh && (node.material as THREE.MeshStandardMaterial).map) node.receiveShadow = false;
  });
  const [px, pz] = fr.at(0, -1.5);
  batch.place(flag, { x: px, z: pz, y: roof, heading }, { collide: false });

  // Water tank behind the hab, plumbed in.
  const [tx, tz] = fr.at(-inner * 0.4, 5.3);
  batch.place(makeTank({ radius: 1, height: 2.9, color: C.violet }), { x: tx, z: tz, heading: heading + Math.PI });
  f.push(fr.xf);
  f.beam([-inner * 0.4, 1.1, 4.3], [-inner * 0.4, 1.1, 3.3], 0.14, 0.14, C.trimLight);
  f.pop();

  // Things left by the door.
  props.spawn(makeCrate({ size: 'medium', tone: 'hull' }), { ...xz(fr.at(inner * 2.3, -3.1)), heading: heading + 0.3 });
  props.spawn(makeCrate({ size: 'small', tone: 'orange' }), { ...xz(fr.at(inner * 3.3, -2.5)), heading: heading - 0.4 });
  props.spawn(makeBall({ radius: 0.45, color: C.violet, color2: C.hull }), xz(fr.at(inner * 0.8, -7.2)));
  if (rich) props.spawn(makeCanister({ color: C.violet }), xz(fr.at(inner * 2.1, 3.6)));

  // Power: a small array out in the sun on the south edge, cabled round to the hab. Two panels,
  // and as far out as the disc allows: facing the sun here it stands end-on to the orbit, and
  // with three panels its inner leg was close enough that a rover which bumped a timeline
  // post and backed straight off reversed into it.
  const sun = CONFIG.sky.sunBearing * DEG;
  const ax = ZONE.center[0] + 2.3;
  const az = ZONE.center[1] + 20.4;
  batch.place(makeSolarArray({ panels: 2 }), { x: ax, z: az, heading: headingOf(Math.sin(sun), -Math.cos(sun)) });
  if (rich) {
    const [hx, hz] = fr.at(-inner * 1.9, -2.2);
    const run: [number, number][] = [
      [ax - 1.9, az + 0.4],
      [ZONE.center[0] - 4, ZONE.center[1] + 21],
      [ZONE.center[0] - 8.5, ZONE.center[1] + 19.2],
      [hx, hz],
    ];
    batch.bake(makeCableRun(run.map(([cx, cz]) => ({ x: cx, y: site.y + 0.06, z: cz }))), false);
    // And the hab's own feed across the orbit to the observatory.
    const [fx, fz] = fr.at(inner * 1.9, 1.2);
    const [mx, mz] = polar(MOUND.wall + 0.3, HOME.deg + 6);
    const [kx, kz] = polar(ORBIT + 1.6, HOME.deg + 3);
    batch.bake(
      makeCableRun([
        { x: fx, y: site.y + 0.06, z: fz },
        { x: kx, y: site.y + 0.06, z: kz },
        { x: mx, y: site.y + 0.06, z: mz },
      ]),
      false,
    );
  }
}

function xz(point: [number, number]): { x: number; z: number } {
  return { x: point[0], z: point[1] };
}

/* ------------------------------------------------------------------- rocks */

/** Lamps along the way, and the rocks that were here before the outpost was. */
export function buildSurroundings(site: Site, props: PropSet): void {
  const { batch, rich } = site;

  // At the foot of the stairs, tucked into the corner they make with the mound wall, so that
  // it is part of that corner instead of a post standing a little way off it (its hood just
  // clear of the side of the stairs, so that the box a broken lamp is cut out with holds
  // nothing of them). And one where the north road leaves, out in the open on its own.
  const [ax, az] = polar(9.3, 8);
  standLamp(site, { x: ax, z: az });
  standLamp(site, { x: ZONE.center[0] + 11.8, z: ZONE.center[1] - 16.2 });

  if (!rich) return;
  // No fixed rocks on the driving ground. A wheel climbs a small one; a pile of them (the
  // kit's boulders stood here) is climbed and sat on, wheels in the air; and one beside a
  // lamp post makes the same trap as two posts. The one out in the open west is loose, so the
  // worst it can do is be pushed along.
  const [dx, dz] = polar(19.6, 222);
  props.spawn(makeRock({ size: 0.55, seed: 8 }), { x: dx, z: dz, heading: 2 });

  // Stones on the mound's slope. Out of reach, so they need no colliders.
  const slope = (radius: number): number =>
    MOUND.wallHeight + 0.08 + ((MOUND.wall - 0.2 - radius) / (MOUND.wall - 0.2 - MOUND.top)) * (MOUND.height - MOUND.wallHeight - 0.08);
  for (const [radius, deg, size, seed] of [
    [7.6, 58, 0.42, 1],
    [7.1, 74, 0.26, 4],
    [7.5, 151, 0.36, 6],
    [7.3, 212, 0.48, 9],
    [7.7, 286, 0.3, 11],
    [7.2, 331, 0.34, 7],
  ] as const) {
    const [rx, rz] = polar(radius, deg);
    batch.place(makeRock({ size, seed }), { x: rx, z: rz, y: slope(radius) - 0.05, heading: deg }, { collide: false });
  }
}
