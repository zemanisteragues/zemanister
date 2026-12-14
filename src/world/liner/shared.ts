/**
 * What every part of the Mars ship agrees on: its frame, its stations, where its openings,
 * flaps, legs, engines, lift and boards are, its detail level and the helpers its skin is
 * sculpted with.
 *
 * FRAME. The ship's origin is the centre of its pad on the ground, +Y up; the lift and the
 * cargo door are towards +Z (south, the lane). The hull is a 24-sided prism of radius 6 at its
 * corners with a flat facet facing +Z; facet `i` is centred `i * STEP` round from +Z towards
 * +X: facet 0 south, 6 east, 12 north, 18 west. Facets 19 … 23 and 0 … 5 are the steel side
 * (they face the lane and carry every window, the rails and the door); 6 … 18 are the heat
 * shield, which has no opening and no lamp.
 *
 * STATIONS (metres above the pad). 2.0 the skirt's lip and the plane the exhaust leaves from;
 * 4.4 the engine deck; twenty rings of 2.4 m to 50.0; the cargo bay's floor at 40.4, the crew
 * deck's at 45.2, the bridge's at 50.0 (src/worlds/liner.ts: LINER, which every number that
 * another package reads comes from); a tangent ogive of 18 m above 50.0, closed by a bulkhead
 * at 64.4, its tip at 68.0.
 *
 * WHY ONE FILE. The picture (hull.ts, rooms.ts, boards.ts), what is solid (solids.ts), what
 * moves (lifts.ts) and where a point aboard is (liner.ts) are built apart and must agree to
 * the centimetre: a window is a hole in the skin, a hole in the lining, a pane of glass and a
 * wall panel behind it, all from one row of `WINDOW_ROWS`.
 *
 * RULES. Pure numbers and helpers: nothing here touches the scene, the physics or the game
 * but `configureLiner`, which reads the detail level once. Nothing is named after what the
 * model is shaped after: the ship is 'liner' in every identifier and string. Reckoned, not
 * driven: the lift's, kerbs', rails' and buffer's measures.
 *
 * DEBUG: none of its own. The ship's is `window.__zemanister.systems.flight.debug.ships.liner`
 * (liner.ts).
 */
import { LINER } from '../../config';
import type { Sculpt } from '../props';
import type { GameContext, ShipAnchor } from '../../types';

export type V3 = readonly [number, number, number];

export const TAU = Math.PI * 2;
export const HALF_PI = Math.PI / 2;

export const SIDES: number = LINER.sides;
export const STEP = TAU / SIDES;
/** Radius of the barrel at its corners, and at the middle of a facet. */
export const R: number = LINER.radius;
export const APOTHEM = R * Math.cos(Math.PI / SIDES);
/** The rooms' lining: its corners and the middle of its facets. The skin is the 0.3 m between. */
export const INNER: number = LINER.inner;
export const INNER_APOTHEM = INNER * Math.cos(Math.PI / SIDES);
export const WALL = R - INNER;

/** Height of a ring of the barrel, how many there are, and the heights they run between. */
export const RING = 2.4;
export const RINGS = 20;
export const SKIRT: number = LINER.skirt;
export const BARREL_TOP = SKIRT + RING * RINGS;
/** The dark plate that closes the skirt over the engines. */
export const ENGINE_DECK = SKIRT + RING;
export const TIP: number = LINER.height;
export const BULKHEAD: number = LINER.bulkhead;
/** Floors of the cargo bay, the crew deck and the bridge. */
export const DECKS: readonly number[] = LINER.decks;
/** A deck's clear height and the slab over it (the bridge is open to the bulkhead). */
export const CLEAR: number = LINER.clear;
export const SLAB: number = LINER.slab;

const NOSE = TIP - BARREL_TOP;
/** Radius of the arc the nose is turned from: a tangent ogive that leaves the barrel without a shoulder. */
const OGIVE = (R * R + NOSE * NOSE) / (2 * R);
/** The blunt cap the nose ends in. */
export const TIP_RADIUS = 0.12;

/** Radius of the hull at its corners, `y` metres above the pad. */
export function hullRadius(y: number): number {
  if (y <= BARREL_TOP) return R;
  const h = Math.min(y - BARREL_TOP, NOSE);
  return Math.max(TIP_RADIUS, Math.sqrt(OGIVE * OGIVE - h * h) - (OGIVE - R));
}

/** A point `r` out from the axis at angle `a` (from +Z towards +X) and height `y`. */
export function around(a: number, r: number, y: number): V3 {
  return [Math.sin(a) * r, y, Math.cos(a) * r];
}

/** A point of facet `i`'s chord at height `y`: `t` 0 at its first corner, 1 at its second, on a hull of corner radius `r`. */
export function facetPoint(i: number, t: number, r: number, y: number): V3 {
  const a0 = (i - 0.5) * STEP;
  const a1 = (i + 0.5) * STEP;
  const x0 = Math.sin(a0) * r;
  const z0 = Math.cos(a0) * r;
  return [x0 + (Math.sin(a1) * r - x0) * t, y, z0 + (Math.cos(a1) * r - z0) * t];
}

/**
 * One facet of the skin between two heights, or a strip of it (`t0` … `t1` across the facet,
 * which may differ at the top: a frame of constant width on a hull that narrows). `inside`
 * turns the face towards the axis (the rooms' lining).
 */
export function facetQuad(
  s: Sculpt,
  i: number,
  y0: number,
  y1: number,
  r0: number,
  r1: number,
  color: string,
  inside = false,
  t0 = 0,
  t1 = 1,
  t0Top = t0,
  t1Top = t1,
): void {
  const a = facetPoint(i, t0, r0, y0);
  const b = facetPoint(i, t1, r0, y0);
  const c = facetPoint(i, t1Top, r1, y1);
  const d = facetPoint(i, t0Top, r1, y1);
  if (inside) s.quad(b, a, d, c, color);
  else s.quad(a, b, c, d, color);
}

/** Width of a facet of a hull of corner radius `r`. */
export function facetWidth(r: number): number {
  return 2 * r * Math.sin(Math.PI / SIDES);
}

/** The steel side: the facets that face the lane. */
export function isSteel(facet: number): boolean {
  return facet <= 5 || facet >= 19;
}

export function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

export function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}

/* ---------------------------------------------------------------- openings */

/**
 * The cargo door: a flat-fronted portal let into facets 23, 0 and 1. `z`: the shutter's plane;
 * `front`: the portal's face, where the outer lift's platform begins; `inner`: where the
 * passage meets the bay (the lining's corners either side of the three facets); `bottom`: the
 * underside of its sill.
 */
export const DOOR = {
  halfWidth: LINER.door.halfWidth as number,
  sill: DECKS[0],
  top: LINER.door.top as number,
  z: LINER.door.z as number,
  facets: [23, 0, 1] as readonly number[],
  portal: { halfWidth: 2.3, top: 43.8, bottom: DECKS[0] - SLAB, front: LINER.portal as number },
  inner: INNER * Math.cos(1.5 * STEP),
} as const;

/** One row of windows: between which heights, on which facets, on which deck, and the width of steel left either side of a pane. */
export interface WindowRow {
  y0: number;
  y1: number;
  facets: readonly number[];
  deck: number;
  frame: number;
}

/**
 * Every window of the ship: the crew deck's eleven across the whole steel side, then the four
 * rows of the canopy, which narrow with the nose into one tall shield of glass. A pane of the
 * crew deck is 1.25 m wide; a pane of the canopy fills its facet less a frame of 0.12 m.
 */
export const WINDOW_ROWS: readonly WindowRow[] = [
  { y0: 46.1, y1: 48.5, facets: [19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5], deck: 1, frame: (facetWidth(R) - 1.25) / 2 },
  { y0: 50.9, y1: 53.9, facets: [21, 22, 23, 0, 1, 2, 3], deck: 2, frame: 0.12 },
  { y0: 55.2, y1: 58.0, facets: [21, 22, 23, 0, 1, 2, 3], deck: 2, frame: 0.12 },
  { y0: 58.4, y1: 61.0, facets: [22, 23, 0, 1, 2], deck: 2, frame: 0.12 },
  { y0: 61.4, y1: 63.6, facets: [23, 0, 1], deck: 2, frame: 0.12 },
];

/** The row whose pane lies in facet `i` between `y0` and `y1`, if there is one. */
export function windowIn(i: number, y0: number, y1: number): WindowRow | null {
  for (const row of WINDOW_ROWS) if (y0 >= row.y0 - 1e-6 && y1 <= row.y1 + 1e-6 && row.facets.includes(i)) return row;
  return null;
}

/** The skin is left out here: the portal stands in it. */
export function inPortal(i: number, y0: number, y1: number): boolean {
  return DOOR.facets.includes(i) && y0 >= DOOR.portal.bottom - 1e-6 && y1 <= DOOR.portal.top + 1e-6;
}

/** The heat shield ends here on the nose; the cap above it is steel. */
export const SHIELD_TOP = 66.8;

/**
 * The heights the skin is cut at, bottom to top: every ring line, the edges of the portal and
 * of every row of windows, the bulkhead, the top of the heat shield and the tip. A window is
 * then a whole facet of one band, and a ring's colour is the colour of the band's middle.
 */
export const STATIONS: readonly number[] = (() => {
  const set = new Set<number>();
  const add = (y: number): void => {
    set.add(Math.round(y * 1000) / 1000);
  };
  for (let k = 0; k <= RINGS; k++) add(SKIRT + k * RING);
  add(DOOR.portal.bottom);
  add(DOOR.portal.top);
  for (const row of WINDOW_ROWS) {
    add(row.y0);
    add(row.y1);
  }
  add(BULKHEAD);
  add(SHIELD_TOP);
  add(TIP);
  return [...set].sort((a, b) => a - b);
})();

/** Which ring of the barrel (0 … 19) or band of the nose (20 …) a height lies in: what its colour goes by. */
export function ringAt(y: number): number {
  return Math.max(0, Math.floor((y - SKIRT) / RING + 1e-6));
}

/* ------------------------------------------------------------ moving parts */

/**
 * The outer lift: a platform on two rails up the steel side. `ground` and `sill`: the height
 * of its deck's top at its two ends. `lip`: the outer edge, a ramp of that length on the ground
 * and a gate standing on the deck off it (solid to `gate`; the plate itself is 2 cm longer).
 * `kerb`: the rail along each side, as high as the buffer: over the rover's belt (0.50 m up;
 * its belly is 0.36), so the hull meets it before a wheel's ray can climb it. Its middle
 * half-extent (0.35) stays under the lens probe's 0.4. Reckoned, not driven.
 */
export const LIFT = {
  halfWidth: LINER.lift.halfWidth as number,
  from: LINER.lift.from as number,
  to: LINER.lift.to as number,
  depth: LINER.lift.to - LINER.lift.from,
  thickness: 0.2,
  ground: 0.2,
  sill: DECKS[0],
  speed: LINER.lift.speed as number,
  hurry: LINER.lift.hurry as number,
  gate: LINER.lift.gate as number,
  lip: Math.hypot(LINER.lift.lip - LINER.lift.to, 0.2),
  slope: Math.atan2(0.2, LINER.lift.lip - LINER.lift.to),
  kerb: { height: 0.7, width: 0.12 },
} as const;

/** The rails: either side of the door, from just over the ground to the portal's top, and the buffer across their foot. */
export const RAIL = { x: 1.95, width: 0.3, back: 5.6, front: 6.3, bottom: 0.3, top: DOOR.portal.top } as const;
export const BUFFER = { halfWidth: DOOR.portal.halfWidth, height: 0.7, back: 5.75, front: 6.3 } as const;

/** The freight lift: a square well on the ship's axis through the three decks, and the platform that fills it. */
export const WELL = {
  half: LINER.well.half as number,
  platform: LINER.well.platform as number,
  thickness: 0.25,
  speed: LINER.well.speed as number,
  hurry: LINER.well.hurry as number,
  post: 0.12,
} as const;

/** The flaps. Corners are (metres out from the hinge line, metres up along it); angles are radians folded towards +Z from spread flat. */
export const FLAPS = {
  aft: {
    y: 3.2,
    corners: [[0, 0], [6, 0], [6, 8], [0, 12.8]] as readonly (readonly [number, number])[],
    thickness: 0.44,
    fairing: { radius: 0.8, y0: 2.8, y1: 16.6, point: 1.2 },
  },
  forward: {
    /** The hinge is the chord from `base` to `top`, each (radius, height): it leans in with the nose. */
    base: [6, 50.7] as readonly [number, number],
    top: [3.83, 61.3] as readonly [number, number],
    corners: [[0, 0], [4.8, 0.5], [4.4, 6.6], [0, 10.8]] as readonly (readonly [number, number])[],
    thickness: 0.36,
    fairing: { radius: 0.7, point: 1.1 },
  },
} as const;

const DEG = Math.PI / 180;
export type FlapPose = 'stand' | 'climb' | 'brake' | 'touchdown';
/** Standing on a pad; tucked for the climb; spread wide on the way down; the aft pair folded as it sets down. */
export const POSES: Readonly<Record<FlapPose, { forward: number; aft: number }>> = {
  stand: { forward: 10 * DEG, aft: 35 * DEG },
  climb: { forward: 70 * DEG, aft: 70 * DEG },
  brake: { forward: 0, aft: 0 },
  touchdown: { forward: 0, aft: 60 * DEG },
};

/** Four legs on the diagonals, clear of the flaps and of the lift: a strut from a hinge in its fairing to a round foot on the pad's marks. */
export const LEGS = {
  angles: [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4] as readonly number[],
  hinge: { ring: 6.2, y: 7 },
  foot: { ring: LINER.feet as number, radius: 0.8, height: 0.2 },
  /** Stowed, the strut hangs straight down in its fairing, drawn this far up into it. */
  stow: 2,
  fairing: { width: 1.4, proud: 0.75, y0: 2.4, y1: 9, taper: 0.6 },
} as const;
/** The strut from hinge to foot as it stands, and how far it swings out to get there. */
export const LEG_LENGTH = Math.hypot(LEGS.foot.ring - LEGS.hinge.ring, LEGS.hinge.y - LEGS.foot.height / 2);
export const LEG_SPLAY = Math.atan2(LEGS.foot.ring - LEGS.hinge.ring, LEGS.hinge.y - LEGS.foot.height / 2);

/** Six engines, three small inside three large: where each bell's axis is, the radius of its exit and its length. Every exit is at the skirt's lip. */
export const ENGINES: readonly { x: number; z: number; radius: number; length: number }[] = [
  ...[0, 120, 240].map((deg) => ({ x: Math.sin(deg * DEG) * 1.4, z: Math.cos(deg * DEG) * 1.4, radius: 0.87, length: 2.2 })),
  ...[60, 180, 300].map((deg) => ({ x: Math.sin(deg * DEG) * 3.9, z: Math.cos(deg * DEG) * 3.9, radius: 1.55, length: 2.4 })),
];

/* ------------------------------------------------------------------ boards */

/** The ship's own number: on its hull once, and on its manifest. */
export const HULL_NUMBER = 'Z-01';

export type BoardId = 'destination' | 'route' | 'clock' | 'view' | 'plan' | 'manifest' | 'plaque';

/**
 * Where each board hangs: its deck, the bearing of the wall it is on (from +Z towards +X), how
 * far its face is from the axis, its size, and the height of its middle above its deck. The
 * face looks at the axis.
 */
export const BOARDS: Readonly<Record<BoardId, { deck: number; angle: number; distance: number; width: number; height: number; lift: number }>> = {
  destination: { deck: 1, angle: 140 * DEG, distance: 5.33, width: 3.2, height: 1.6, lift: 1.9 },
  route: { deck: 1, angle: 180 * DEG, distance: 5.33, width: 3.2, height: 1.6, lift: 1.9 },
  clock: { deck: 1, angle: 220 * DEG, distance: 5.33, width: 3.2, height: 1.6, lift: 1.9 },
  plan: { deck: 2, angle: 180 * DEG, distance: 5.2, width: 2, height: 2.8, lift: 2.3 },
  view: { deck: 2, angle: 207 * DEG, distance: 5.2, width: 2.4, height: 1.2, lift: 2 },
  manifest: { deck: 0, angle: 75 * DEG, distance: 5.33, width: 2.4, height: 1.5, lift: 1.95 },
  plaque: { deck: 0, angle: 2.5 * STEP, distance: 5.33, width: 2, height: 1.25, lift: 1.55 },
};

/** The middle of a board's face, in the ship's space. */
export function boardCentre(id: BoardId): V3 {
  const board = BOARDS[id];
  return around(board.angle, board.distance, DECKS[board.deck] + board.lift);
}

/* ----------------------------------------------------------------- anchors */

/** Named points in the ship's own space; `Ship.anchor` gives any of them in scene coordinates. */
export const ANCHORS: Readonly<Record<ShipAnchor, V3>> = {
  /** Where a rover waits outside, on the lane, facing the ship. */
  approach: [0, 0, LINER.approach],
  /** Where the lift's lip meets the ground. */
  foot: [0, 0, LINER.lift.lip],
  /** The cargo door's threshold, at the portal's face. */
  sill: [0, DECKS[0], LINER.portal],
  /** The middle of the freight lift's shaft at the cargo deck. */
  well: [LINER.well.x, DECKS[0], LINER.well.z],
  berth: [LINER.berth.x, DECKS[0], LINER.berth.z],
  helm: [LINER.helm.x, DECKS[2], LINER.helm.z],
  watch: [LINER.watch.x, DECKS[1], LINER.watch.z],
  /** The gangway's outer edge: where the lander's mating hatch meets it. */
  mate: [0, DECKS[0], LINER.lift.to],
  gangway: [0, DECKS[0], (LINER.lift.from + LINER.lift.to) / 2],
  /** Where the plaque is read from: 1.3 m in from it. */
  plaque: [Math.sin(BOARDS.plaque.angle) * 4, DECKS[0], Math.cos(BOARDS.plaque.angle) * 4],
  nozzles: [0, SKIRT, 0],
  middle: [0, LINER.subject.middle, 0],
  top: [0, TIP, 0],
};

/* ------------------------------------------------------------------ detail */

const KIT = {
  /** 0 low, 1 medium, 2 high: picks optional trim. The hull keeps its 24 sides throughout. */
  lod: 2 as 0 | 1 | 2,
  still: false,
};

/** Take detail level and motion preference from the game. `makeLiner` calls it. */
export function configureLiner(ctx: GameContext): void {
  const detail = ctx.quality.settings.detail;
  KIT.lod = detail >= 0.9 ? 2 : detail >= 0.6 ? 1 : 0;
  KIT.still = ctx.reducedMotion;
}

export function linerLod(): 0 | 1 | 2 {
  return KIT.lod;
}

/** The visitor asked for reduced motion: lights breathe where they would flash. */
export function linerStill(): boolean {
  return KIT.still;
}
