/**
 * Deck pieces: the furniture of a world whose ground is decks (Jupiter, Saturn, Neptune, the
 * black hole). Kit props like any other, in the kit's palette and built from its paint and
 * glow, so they draw with programs every world already has:
 *
 *   makeRailing        a light two-bar rail with a toe board. Holds a rover that is gathering speed; rammed flat out it is knocked flat ('rail').
 *   makeKerb           a chunky edge kerb with a lit top. Holds a rover flat out; gives way only to one on boost.
 *   makeDeckLamp       a mast with a cantilevered down-light. Snaps above its foot ('post').
 *   makeBollard        a short lit post. Gives way like a post.
 *   makeGangway        deck plates between two side rails, for a strip the terrain built. Drawn floor, solid rails.
 *   makeMooringPost    a stout bitt with a cleat and a cap light; `makeTether` strings a line from it.
 *   makeEdgeLight      a flush marker light, no collider: drive over it.
 *   makeWindSock*      a pole with a striped sock that swings to the wind (* `{ object, update, setWind }`).
 *
 * THEY STAND ON DECKS THE TERRAIN BUILT. `PropSet.place` stands a prop at `terrain.heightAt`,
 * which over a void is 1000 m down: ask `onDeck(ctx, x, z, reach)` first, or take the spots
 * from `deckRim`, which only returns spots that have deck under them and nothing beyond.
 * Nothing here lays a collider in a deck's floor (the joint between two colliders stops a slow
 * body dead): every collider stands on the deck, from 3 cm up.
 *
 * WHERE THEY REPEAT, stand them with `PropSet.row`: one instanced batch per mesh of the piece
 * for a whole deck (two draw calls for a ring of lamps), each still solid and breakable by itself.
 *
 *   const spots = deckRim(ctx, [cx, cz], 34, { spacing: 3.2 });
 *   props.row(() => makeRailing({ length: 3 }), spots);
 *   props.row(() => makeDeckLamp({ color, halo: false, pool: false }), deckRim(ctx, [cx, cz], 34, { spacing: 16, inset: 1.6 }));
 *   props.row(() => makeEdgeLight({ color }), deckRim(ctx, [cx, cz], 34, { spacing: 4, inset: 0.3, along: true }), { collide: false });
 *
 * Railing, kerb, lamp, bollard, mooring post and wind sock run along X and face -Z, like the
 * kit's barrier: turned to `deckRim`'s heading their front looks in over the deck. The edge
 * light and the gangway run along Z (their heading is the line they mark, the way one drives).
 */
import * as THREE from 'three';
import { glow } from '../materials';
import {
  KIT_COLORS as C,
  Sculpt,
  asProp,
  breakable,
  headingTo,
  keepLive,
  kitLod,
  kitParts,
  kitSeg,
  kitStill,
  lit,
  makeCableRun,
  makeHalo,
  makeLightPool,
  painted,
  type ColliderSpec,
  type Placement,
} from '../props';
import type { GameContext, Vec3Like } from '../../types';

const TAU = Math.PI * 2;
/** What a lit part is swapped to when its lamp is broken: the same colour, all but out. */
const DARK = 0.1;
/**
 * The speed at which a railing gives way, m/s. A rail stands where a deck ends: it is there to
 * stop a rover that is not trying to go over. One that sets off nine metres from a rail with
 * the throttle held arrives at 9 to 11 m/s (measured on Saturn, Neptune and at the black
 * hole), so it holds up to this; a rover flat out on a world with the rover's own top speed
 * (14 m/s) breaks it, and so does any rover on boost. The service's 6 m/s for a rail is for
 * rails on open ground, where nothing is lost by going through.
 */
const RAIL_HOLDS = 12.5;
/**
 * The same for a kerb: over the rover's own top speed (14 m/s), under the boost of the slowest
 * world of decks (Jupiter, 18). Only a rover on boost shifts one.
 */
const KERB_HOLDS = 16;

const box = (hx: number, hy: number, hz: number, at: readonly [number, number, number]): ColliderSpec => ({ shape: 'box', half: [hx, hy, hz], at });
const cyl = (halfHeight: number, radius: number, at: readonly [number, number, number]): ColliderSpec => ({ shape: 'cylinder', halfHeight, radius, at });

/** An upright many-sided prism between two heights: a shaft that falls over and must come to rest. */
function prism(radius: number, y0: number, y1: number, sides: number): ColliderSpec {
  const points: number[] = [];
  for (const y of [y0, y1]) {
    for (let i = 0; i < sides; i++) {
      const a = ((i + 0.5) / sides) * TAU;
      points.push(Math.sin(a) * radius, y, Math.cos(a) * radius);
    }
  }
  return { shape: 'hull', points };
}

/* ================================================================ placement */

/** There is deck under (x, z) and under everything within `reach` of it: something may stand there. */
export function onDeck(ctx: GameContext, x: number, z: number, reach = 0.4): boolean {
  const terrain = ctx.terrain;
  if (terrain.surfaceAt(x, z) === 'void') return false;
  if (reach <= 0) return true;
  return (
    terrain.surfaceAt(x + reach, z) !== 'void' &&
    terrain.surfaceAt(x - reach, z) !== 'void' &&
    terrain.surfaceAt(x, z + reach) !== 'void' &&
    terrain.surfaceAt(x, z - reach) !== 'void'
  );
}

export interface DeckRimOptions {
  /** Metres between two spots along the edge. Default 3.2 (a 3 m piece and a gap). */
  spacing?: number;
  /** How far inside the edge a spot stands. Default 0.45. */
  inset?: number;
  /** Only this part of the circle: bearings in degrees clockwise from north. Default all round. */
  from?: number;
  to?: number;
  /** The edge is the INNER edge of a ring: the void lies towards the centre. Default false. */
  inner?: boolean;
  /** Leave the edge open where something joins it within this many metres beyond (a strip, another deck). Default 1.5. */
  beyond?: number;
  /**
   * Turn each spot a quarter turn, so that a piece whose length is on Z lies along the edge:
   * the edge light (a railing, a kerb and a lamp have their length on X and want the default).
   * Default false.
   */
  along?: boolean;
}

/**
 * Spots along the circular edge of a deck (a disc's rim, either edge of a ring), each turned
 * so that a piece's front looks in over the deck. Only where there is deck under the spot and
 * nothing beyond the edge: where a road's strip or another deck joins, the edge is left open.
 * `center` and `radius` are the shape's own (WorldDef.shapes, a zone's disc). Only the middle
 * of a spot is asked for deck: keep `inset` larger than half the piece's depth, and for edge
 * lights ask for `along`, or they point out over the void.
 */
export function deckRim(ctx: GameContext, center: readonly [number, number], radius: number, opts: DeckRimOptions = {}): Placement[] {
  const spacing = opts.spacing ?? 3.2;
  const inset = opts.inset ?? 0.45;
  const beyond = opts.beyond ?? 1.5;
  const side = opts.inner ? -1 : 1;
  const at = radius - side * inset;
  const from = ((opts.from ?? 0) * Math.PI) / 180;
  const sweep = (((opts.to ?? (opts.from ?? 0) + 360) - (opts.from ?? 0)) * Math.PI) / 180;
  const count = Math.max(1, Math.floor((Math.abs(sweep) * at) / spacing));
  const whole = Math.abs(Math.abs(sweep) - TAU) < 1e-6;
  const spots: Placement[] = [];
  for (let i = 0; i < (whole ? count : count + 1); i++) {
    const bearing = from + (sweep * i) / count;
    const dx = Math.sin(bearing);
    const dz = -Math.cos(bearing);
    const x = center[0] + dx * at;
    const z = center[1] + dz * at;
    if (!onDeck(ctx, x, z, Math.min(0.3, inset * 0.6))) continue;
    // Open where the floor goes on past the edge.
    const out = radius + side * beyond;
    if (ctx.terrain.surfaceAt(center[0] + dx * out, center[1] + dz * out) !== 'void') continue;
    spots.push({ x, z, heading: headingTo(x, z, x - side * dx, z - side * dz) + (opts.along ? Math.PI / 2 : 0) });
  }
  return spots;
}

/* =================================================================== pieces */

/**
 * Deck railing: two posts, two bars and a toe board, 1.05 m tall. Runs along X, faces -Z.
 * `place` it. A rover flat out knocks it flat; slower, it holds (`speed`: the pace in m/s it
 * gives way at, default 12.5; raise it on a world whose rover is faster than most).
 */
export function makeRailing(opts: { length?: number; color?: string; speed?: number } = {}): THREE.Group {
  const length = opts.length ?? 3;
  const color = opts.color ?? C.orange;
  const { body } = kitParts(`deck-railing|${length}|${color}`, () => {
    const s = new Sculpt();
    for (const end of [-1, 1]) {
      const x = end * (length / 2 - 0.1);
      s.box(0.34, 0.05, 0.3, C.trim, { p: [x, 0.055, 0] });
      s.box(0.1, 1.0, 0.1, C.trim, { p: [x, 0.55, 0] });
      s.box(0.15, 0.06, 0.15, color, { p: [x, 1.07, 0] });
    }
    s.box(length - 0.2, 0.07, 0.09, C.hull, { p: [0, 0.98, 0] });
    s.box(length - 0.2, 0.05, 0.05, C.trimLight, { p: [0, 0.62, 0] });
    // The toe board: what stops a crate sliding off under the bars.
    s.box(length - 0.26, 0.2, 0.04, C.hull, { p: [0, 0.18, 0] });
    s.box(length * 0.3, 0.2, 0.05, color, { p: [0, 0.18, 0] });
    return { body: s.build() };
  });
  const group = new THREE.Group();
  group.name = 'deck-railing';
  group.add(painted(body));
  asProp(group, 'deck-railing', [box(length / 2, 0.52, 0.07, [0, 0.55, 0])], { body: { mass: 5 * length, friction: 0.7, restitution: 0.1, impact: 'metal' } });
  return breakable(group, { kind: 'rail', speed: opts.speed ?? RAIL_HOLDS });
}

/**
 * Edge kerb: a chunky block with hazard marks on both faces and a lit strip along its top,
 * 0.62 m tall. Runs along X, faces -Z. It holds a rover that is merely driving and gives way
 * only to one on boost, and then only shifts, its light gone out (`speed`: the pace in m/s it
 * gives way at, default 16; between your world's top speed and its boost).
 */
export function makeKerb(opts: { length?: number; color?: string; light?: string; speed?: number } = {}): THREE.Group {
  const length = opts.length ?? 3;
  const color = opts.color ?? C.orange;
  const light = opts.light ?? C.teal;
  const geo = kitParts(`deck-kerb|${length}|${color}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    const outline: [number, number][] = [[-0.26, 0.03], [0.26, 0.03], [0.26, 0.2], [0.16, 0.56], [-0.16, 0.56], [-0.26, 0.2]];
    s.prism(outline, length, C.hull, { r: [0, Math.PI / 2, 0] });
    s.box(length + 0.02, 0.05, 0.36, C.trim, { p: [0, 0.585, 0] });
    const marks = Math.max(2, Math.round(length / 0.75));
    const pitch = (length - 0.3) / marks;
    for (const face of [-1, 1]) {
      for (let i = 0; i < marks; i++) {
        s.box(pitch * 0.5, 0.22, 0.02, i % 2 === 0 ? color : C.trim, { p: [-(length - 0.3) / 2 + (i + 0.5) * pitch, 0.38, face * 0.215], r: [face * 0.27, 0, 0] });
      }
    }
    l.box(length - 0.3, 0.03, 0.1, '#ffffff', { p: [0, 0.622, 0] });
    return { body: s.build(), lamp: l.build() };
  });
  const group = new THREE.Group();
  group.name = 'deck-kerb';
  const strip = lit(geo.lamp, light, 1.6);
  group.add(painted(geo.body), strip);
  asProp(group, 'deck-kerb', [box(length / 2, 0.29, 0.24, [0, 0.32, 0])], { body: { mass: 22 * length, friction: 0.8, restitution: 0.05, impact: 'rock' } });
  return breakable(group, {
    kind: 'rail',
    speed: opts.speed ?? KERB_HOLDS,
    carry: 0.62,
    lit: true,
    onBreak() {
      strip.material = glow(light, DARK);
    },
    onRestore() {
      strip.material = glow(light, 1.6);
    },
  });
}

/**
 * Deck lamp: a square mast with an arm reaching out over the deck (towards -Z, its front) and
 * a down-light at its end. Default 3.6 m tall. `halo: false` and `pool: false` leave those out
 * (do, for `PropSet.row`). Rammed, it snaps above its foot plate and falls with its light out.
 */
export function makeDeckLamp(opts: { height?: number; color?: string; reach?: number; halo?: boolean; pool?: boolean } = {}): THREE.Group {
  const H = opts.height ?? 3.6;
  const reach = opts.reach ?? 1.1;
  const color = opts.color ?? C.teal;
  const geo = kitParts(`deck-lamp|${H}|${reach}`, () => {
    const foot = (s: Sculpt): Sculpt => {
      s.box(0.5, 0.06, 0.5, C.trim, { p: [0, 0.06, 0] });
      s.box(0.3, 0.16, 0.3, C.hull, { p: [0, 0.17, 0] });
      return s;
    };
    const pole = (s: Sculpt): Sculpt => {
      s.box(0.12, H - 0.25, 0.12, C.trimLight, { p: [0, 0.25 + (H - 0.25) / 2, 0] });
      s.box(0.18, 0.12, 0.18, C.orange, { p: [0, 1.15, 0] });
      // The arm, braced from below, and the hood at its end.
      s.beam([0, H - 0.08, 0.05], [0, H - 0.08, -reach - 0.12], 0.1, 0.1, C.trim);
      s.beam([0, H - 0.7, 0], [0, H - 0.13, -reach * 0.62], 0.06, 0.06, C.trimLight);
      s.box(0.46, 0.1, 0.5, C.hull, { p: [0, H - 0.17, -reach] });
      s.box(0.5, 0.04, 0.54, C.trim, { p: [0, H - 0.1, -reach] });
      return s;
    };
    const l = new Sculpt();
    l.box(0.34, 0.05, 0.38, '#ffffff', { p: [0, H - 0.245, -reach] });
    return { body: pole(foot(new Sculpt())).build(), lamp: l.build(), stump: foot(new Sculpt()).build(), pole: pole(new Sculpt()).build() };
  });
  const group = new THREE.Group();
  group.name = 'deck-lamp';
  const body = painted(geo.body);
  const lantern = lit(geo.lamp, color, 1.9);
  group.add(body, lantern);
  // The kit lamp's own halo and pool of light, under the hood.
  const extras: THREE.Object3D[] = [];
  if (opts.halo ?? true) {
    const glare = makeHalo(color, 1.3);
    glare.position.set(0, H - 0.3, -reach);
    group.add(glare);
    extras.push(glare);
  }
  if (opts.pool ?? kitLod() > 0) {
    const pool = makeLightPool(color, 2.4);
    pool.position.set(0, 0.04, -reach);
    group.add(pool);
    extras.push(pool);
  }
  let stump: THREE.Mesh | null = null;
  asProp(group, 'deck-lamp', [box(0.07, H / 2 - 0.1, 0.07, [0, H / 2 + 0.1, 0]), box(0.25, 0.1, 0.25, [0, 0.13, 0])]);
  return breakable(group, {
    kind: 'post',
    lit: true,
    mass: 13,
    // The mast, and the hood: what the fallen lamp comes to rest on at its far end.
    shapes: [prism(0.085, 0.3, H - 0.1, 4), box(0.23, 0.07, 0.25, [0, H - 0.15, -reach])],
    onBreak() {
      body.geometry = geo.pole;
      lantern.material = glow(color, DARK);
      for (const extra of extras) extra.visible = false;
      stump ??= painted(geo.stump);
      return stump;
    },
    onRestore() {
      body.geometry = geo.body;
      lantern.material = glow(color, 1.9);
      for (const extra of extras) extra.visible = true;
    },
  });
}

/**
 * Bollard: a stout post, 0.95 m, with a lit band under its cap. For the mouth of a gangway or
 * the corners of a yard. Gives way like a post, its band gone dark.
 */
export function makeBollard(opts: { height?: number; color?: string } = {}): THREE.Group {
  const H = opts.height ?? 0.95;
  const color = opts.color ?? C.yellow;
  const geo = kitParts(`deck-bollard|${H}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    s.cyl(0.26, 0.28, 0.06, 8, C.trim, { p: [0, 0.06, 0] });
    s.cyl(0.15, 0.18, H - 0.3, 8, C.hull, { p: [0, 0.09 + (H - 0.3) / 2, 0] });
    s.cyl(0.19, 0.19, 0.07, 8, C.orange, { p: [0, H * 0.45, 0] });
    s.cyl(0.2, 0.17, 0.09, 8, C.trim, { p: [0, H - 0.045, 0] });
    l.cyl(0.165, 0.165, 0.12, 8, '#ffffff', { p: [0, H - 0.15, 0] });
    return { body: s.build(), lamp: l.build() };
  });
  const group = new THREE.Group();
  group.name = 'deck-bollard';
  const band = lit(geo.lamp, color, 1.7);
  group.add(painted(geo.body), band);
  asProp(group, 'deck-bollard', [cyl(H / 2 - 0.02, 0.19, [0, H / 2 + 0.02, 0])]);
  return breakable(group, {
    kind: 'post',
    lit: true,
    mass: 11,
    shapes: [prism(0.19, 0.04, H, 8)],
    onBreak() {
      band.material = glow(color, DARK);
    },
    onRestore() {
      band.material = glow(color, 1.7);
    },
  });
}

/**
 * Gangway: deck plates between two stringers with a low rail on each side, to lay over a
 * strip the terrain built (hide the strip's own slab: `terrain.of(world).object` has it by
 * name). Centred on its origin and running along Z; `heading` is the direction of travel. The
 * floor is drawn only, 4 cm up (the terrain's strip is what the wheels ride); the rails are solid.
 */
export function makeGangway(opts: { length?: number; width?: number; color?: string; light?: string } = {}): THREE.Group {
  const length = opts.length ?? 8;
  const width = opts.width ?? 3.6;
  const color = opts.color ?? C.orange;
  const geo = kitParts(`deck-gangway|${length}|${width}|${color}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    const plates = Math.max(2, Math.round(length / 1.6));
    const pitch = length / plates;
    for (let i = 0; i < plates; i++) {
      s.box(width - 0.36, 0.04, pitch - 0.06, i % 2 === 0 ? C.trimLight : C.shade, { p: [0, 0.02, -length / 2 + (i + 0.5) * pitch] });
    }
    for (const end of [-1, 1]) s.box(width - 0.36, 0.045, 0.3, color, { p: [0, 0.0225, end * (length / 2 - 0.15)] });
    for (const side of [-1, 1]) {
      const x = side * (width / 2 - 0.09);
      s.box(0.18, 0.16, length, C.trim, { p: [x, 0.08, 0] });
      const posts = Math.max(2, Math.round(length / 2.4) + 1);
      for (let i = 0; i < posts; i++) s.box(0.08, 0.72, 0.08, C.trim, { p: [x, 0.52, -length / 2 + 0.1 + ((length - 0.2) * i) / (posts - 1)] });
      s.box(0.07, 0.07, length, C.hull, { p: [x, 0.88, 0] });
      s.box(0.04, 0.04, length - 0.2, C.trimLight, { p: [x, 0.52, 0] });
      l.box(0.05, 0.03, length - 0.5, '#ffffff', { p: [x - side * 0.12, 0.165, 0] });
    }
    return { body: s.build(), lamp: l.build() };
  });
  const group = new THREE.Group();
  group.name = 'deck-gangway';
  const floor = painted(geo.body);
  group.add(floor, lit(geo.lamp, opts.light ?? C.teal, 1.6));
  // Each rail stands on the stringer, clear of the floor.
  return asProp(group, 'deck-gangway', [box(0.09, 0.44, length / 2, [width / 2 - 0.09, 0.48, 0]), box(0.09, 0.44, length / 2, [-(width / 2 - 0.09), 0.48, 0])]);
}

/**
 * Mooring post: a squat bitt with a cross-bar to take a line and a small cap light. Solid: it
 * is what things are tied to. `makeTether` strings the line.
 */
export function makeMooringPost(opts: { height?: number; color?: string } = {}): THREE.Group {
  const H = opts.height ?? 1.2;
  const color = opts.color ?? C.teal;
  const geo = kitParts(`deck-mooring|${H}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    const sides = kitSeg(12, 8);
    s.cyl(0.42, 0.46, 0.08, sides, C.trim, { p: [0, 0.07, 0] });
    s.cyl(0.2, 0.26, H - 0.2, sides, C.hull, { p: [0, 0.11 + (H - 0.2) / 2, 0] });
    s.cyl(0.3, 0.22, 0.14, sides, C.trim, { p: [0, H - 0.07, 0] });
    s.box(0.9, 0.12, 0.14, C.trim, { p: [0, H * 0.62, 0] });
    for (const end of [-1, 1]) s.box(0.08, 0.2, 0.18, C.orange, { p: [end * 0.45, H * 0.62, 0] });
    l.cyl(0.1, 0.13, 0.07, 6, '#ffffff', { p: [0, H + 0.035, 0] });
    return { body: s.build(), lamp: l.build() };
  });
  const group = new THREE.Group();
  group.name = 'deck-mooring';
  group.add(painted(geo.body), lit(geo.lamp, color, 1.6));
  return asProp(group, 'deck-mooring', [cyl(H / 2 - 0.02, 0.27, [0, H / 2 + 0.02, 0]), box(0.47, 0.08, 0.09, [0, H * 0.62, 0])]);
}

/**
 * A line from one point to another with a little slack: a mooring post to whatever it holds.
 * Points are in the space of the group's parent (scene coordinates under a world's group).
 * No collider.
 */
export function makeTether(from: Vec3Like, to: Vec3Like, opts: { sag?: number; color?: string } = {}): THREE.Group {
  const sag = opts.sag ?? Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) * 0.06;
  return makeCableRun([from, to], { radius: 0.035, sag, color: opts.color ?? C.trimLight });
}

/**
 * Edge light: a flush marker, 9 cm proud, with one lit bar. No collider: the rover drives
 * over it. Runs along Z (its heading is the direction of the line it marks). For a pad's rim,
 * a lane or a deck's edge; stand many with `PropSet.row(make, spots, { collide: false })`.
 */
export function makeEdgeLight(opts: { color?: string; length?: number } = {}): THREE.Group {
  const length = opts.length ?? 0.9;
  const geo = kitParts(`deck-edge-light|${length}`, () => {
    const s = new Sculpt();
    const l = new Sculpt();
    s.box(0.26, 0.07, length, C.trim, { p: [0, 0.035, 0] });
    for (const end of [-1, 1]) s.box(0.3, 0.085, 0.1, C.hull, { p: [0, 0.0425, end * (length / 2 - 0.05)] });
    l.box(0.12, 0.025, length - 0.3, '#ffffff', { p: [0, 0.08, 0] });
    return { body: s.build(), lamp: l.build() };
  });
  const group = new THREE.Group();
  group.name = 'deck-edge-light';
  const seat = painted(geo.body);
  seat.castShadow = false;
  group.add(seat, lit(geo.lamp, opts.color ?? C.teal, 1.7));
  return asProp(group, 'deck-edge-light');
}

export interface WindSock {
  object: THREE.Group;
  /** The heading the wind blows TOWARDS (types.ts convention) and how hard, 0 limp … 1 straight out. */
  setWind(heading: number, strength?: number): void;
  update(dt: number, elapsed: number): void;
}

/**
 * Wind sock: a pole with a hoop and a striped sock that swings round to the wind and lifts
 * with its strength. Default 5.5 m, a light wind towards the east. Still when reduced motion
 * is on (it then just hangs where the wind points). Rammed, the pole snaps like a flag's.
 */
export function makeWindSock(opts: { height?: number; color?: string; heading?: number; strength?: number } = {}): WindSock {
  const H = opts.height ?? 5.5;
  const color = opts.color ?? C.orange;
  const L = 2.1;
  const geo = kitParts(`deck-windsock|${H}|${color}`, () => {
    const s = new Sculpt();
    s.box(0.44, 0.06, 0.44, C.trim, { p: [0, 0.06, 0] });
    s.box(0.28, 0.14, 0.28, C.hull, { p: [0, 0.16, 0] });
    s.cyl(0.045, 0.065, H - 0.23, 6, C.hull, { p: [0, 0.23 + (H - 0.23) / 2, 0] });
    s.cyl(0.09, 0.09, 0.1, 6, C.orange, { p: [0, H - 0.5, 0] });
    s.ball(0.09, 6, 4, C.trim, { p: [0, H + 0.06, 0] });
    // The sock, along +X from its hoop: five bands that narrow, alternate colours, open at the end.
    const sock = new Sculpt();
    const sides = kitSeg(10, 6);
    sock.torus(0.34, 0.03, 4, sides, C.trim, { r: [0, Math.PI / 2, 0] });
    sock.box(0.36, 0.04, 0.04, C.trim, { p: [-0.16, 0, 0] });
    const bands = 5;
    for (let i = 0; i < bands; i++) {
      const r0 = 0.32 - (0.18 * i) / bands;
      const r1 = 0.32 - (0.18 * (i + 1)) / bands;
      const xf = { p: [(i + 0.5) * (L / bands), 0, 0], r: [0, 0, -Math.PI / 2] } as const;
      sock.cyl(r1, r0, L / bands, sides, i % 2 === 0 ? color : C.hull, xf, true);
      // Its inside, a shade darker: the far end is open and the sock is seen down its length.
      sock.add(new THREE.CylinderGeometry(r1 - 0.005, r0 - 0.005, L / bands, sides, 1, true, Math.PI / sides), i % 2 === 0 ? C.trim : C.shade, xf, true);
    }
    return { body: s.build(), sock: sock.build() };
  });
  const group = new THREE.Group();
  group.name = 'deck-windsock';
  const sock = keepLive(new THREE.Group());
  sock.position.set(0, H - 0.5, 0);
  const cloth = painted(geo.sock);
  cloth.position.x = 0.36;
  sock.add(cloth);
  group.add(painted(geo.body), sock);
  asProp(group, 'deck-windsock', [cyl(H / 2 - 0.02, 0.07, [0, H / 2 + 0.02, 0]), box(0.22, 0.08, 0.22, [0, 0.11, 0])]);
  breakable(group, { kind: 'post', mass: 8, shapes: [prism(0.07, 0.3, H, 6), box(L / 2, 0.2, 0.2, [0.36 + L / 2, H - 0.5, 0])] });

  let heading = opts.heading ?? -Math.PI / 2;
  let strength = THREE.MathUtils.clamp(opts.strength ?? 0.6, 0, 1);
  const phase = (H * 5.3) % TAU;
  // The sock's +X is turned to the way the wind blows: forward(heading) = (-sin, 0, -cos).
  const pose = (elapsed: number, flutter: number): void => {
    sock.rotation.set(0, heading + Math.PI / 2 + Math.sin(elapsed * 1.7 + phase) * 0.12 * flutter, -(1 - strength) * 1.15 + Math.sin(elapsed * 4.3 + phase) * 0.07 * flutter * strength, 'YZX');
  };
  pose(0, 0);
  return {
    object: group,
    setWind(next, hard = strength) {
      heading = next;
      strength = THREE.MathUtils.clamp(hard, 0, 1);
      pose(0, 0);
    },
    update(_dt, elapsed) {
      if (!kitStill()) pose(elapsed, 1);
    },
  };
}
