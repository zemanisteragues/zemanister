/**
 * The Wheel's pack: its own numbers. The sizes of what it builds (the wall's bays, the
 * sunline, the outer skin, the glass walk's bars, the Rise's rails, the gates), where its
 * groves and cabins stand, what the floor's map holds, what its Turners roam, where the
 * Roundhouse's own things stand, and the floor under the tyres' grip.
 *
 * WHY HERE. The lie of the land that other code must agree on before the pack exists is data
 * (../places.ts). These are the pack's alone: several of its files read each of them, and a
 * number that two files must agree on is written once.
 *
 * RULES. Metres east and south of the Wheel's centre throughout (`at` of ../places.ts makes a
 * scene point of them). Whatever runs the length of the ring is cut into pieces no longer
 * than a bay: the picture rolls every VERTEX (render/bend.ts), so a long thing with a vertex
 * at each end only would be drawn as a chord through the ring. Nothing the lens's probe
 * avoids (a grove's trunk, a cabin) stands within RING.stand of an end, a wall excepted; no
 * Turner's patch within RING.herd of one. The groves are worked out once, when this module is
 * first read, by a rule that gives the same spots every time. Reckoned, not seen or driven.
 *
 * DEBUG: none of its own. `systems['wheel:ground'].debug.seamClear()` checks the three rules
 * about the Meridian against what was built.
 */
import { RING } from '../../../contract/ring';
import { CENTERS } from '../../layout';
import { CELL, LOOP, POND, PORT, RISE, SPUR, WALK, at, loopEast } from '../places';

export const WORLD = 'wheel';
export const [CX, CZ] = CENTERS.wheel;
/** Half the strip's length and half its width. */
export const END = RING.length / 2;
export const SIDE = RING.width / 2;

/** The warm light of the Wheel: its lamps, its gates, the lines along its walls. */
export const LIGHT = '#ffd27a';
/** What the Wheel is built of: the hull's pale skin and its shaded parts, dark trim, steel, and the white of the sunline. */
export const TONES = { hull: '#e9ecef', shade: '#b9c1cb', dark: '#5c6674', steel: '#8f99a6', sun: '#fff1d0' } as const;

/**
 * The floor's grid: cells across the strip, along one turn, and along each margin past an end
 * (the margins are collider only: what is seen there is the other end, by the picture).
 */
export const GRID = { across: Math.round(RING.width / CELL), turn: Math.round(RING.length / CELL), margin: Math.round(RING.margin / CELL) } as const;

/**
 * The floor's map (pack/ground.ts): texels along the ring and across it, a quarter of a cell
 * each (0.43 m). `mark`: metres at which its second channel is full (the distance to the
 * nearest stroke of a numeral).
 */
export const MAP = { along: 4 * GRID.turn, across: 4 * GRID.across, mark: 2 } as const;

/**
 * The block numerals painted on the floor every 30 degrees round from the Meridian ("000"),
 * each across the loop road and read by whoever drives north: a block is `width` by `height`
 * metres, its strokes `stroke` metres either side of their middle line. None is painted where
 * its number is `skip`: that one would lie on the landing place's disc, which is paint of its
 * own. `line`: half the width of the Meridian's own line across the strip.
 */
export const NUMERALS = { every: 30, width: 17, height: 10, stroke: 0.55, skip: 150, line: 0.4 } as const;

/**
 * The rim walls, one bay to two lattice steps (110 a wall): a parapet, an open window between
 * two piers, a lintel. Heights over the floor; `thick` outward from the wall's inner face,
 * which stands on the strip's edge. `strip`: the line of light on the lintel's inner face,
 * from and to these heights.
 */
export const BAY = { length: 2 * RING.lattice, count: RING.steps / 2, thick: 1.2, parapet: 3, window: 11, lintel: 14, pier: 1.3, strip: [12.9, 13.5] } as const;
/** The walls' colliders: one slab a wall, this thick, from this far under the floor up to RING.wall, the margins' length included. */
export const WALL = { thick: 2, below: 5 } as const;
/** The sunline, outboard of the east wall: its lower and upper edges, metres east of the middle line and over the floor. Canted in (its head nearer the land than its foot), so that it faces the land. */
export const SUNLINE = { foot: [SIDE + 7.75, 16], head: [SIDE + 1.4, 26] } as const;
/** The outer skin: how far under the floor it lies, how far the rims stand out, and its ribs (one every `every` of its RING.steps segments, this deep and this wide). */
export const SKIN = { under: 1.5, rim: BAY.thick, every: 5, deep: 0.7, wide: 0.5 } as const;
/** The bars of the glass walk's open panels: how many across a panel by tier (low, medium, high), and their width and depth. */
export const BARS = { count: [8, 12, 12], wide: 0.16, deep: 0.12 } as const;
/** The flush lights round the Meridian's "000": how many, and how far from its middle. */
export const STUDS = { count: 24, radius: 14 } as const;

/** The Rise's rails, along both edges of its lane from foot to lip: how far inside the edge, how thick and how tall. */
export const RAILS = { inset: 0.4, thick: 0.4, tall: 1.1 } as const;

/** A gate of the lap: an arch of light across the loop road. Its span, its height, and the thickness of its bars. */
export const GATE = { span: 10, height: 3.6, bar: 0.22 } as const;

/** A cabin: its footprint, the height of its walls and of its ridge over them. Solid as one box. */
export const CABIN = { wide: 6, deep: 4.6, wall: 2.6, ridge: 1.6 } as const;
/** Where the fourteen cabins stand, and which way each faces (radians). */
export const CABINS: readonly { readonly east: number; readonly south: number; readonly heading: number }[] = [
  { east: -6, south: 150, heading: 0.4 },
  { east: -10, south: 170, heading: -0.3 },
  { east: 30, south: 215, heading: 1.2 },
  { east: 22, south: 234, heading: 0.9 },
  { east: 32, south: 252, heading: 1.5 },
  { east: 8, south: 322, heading: 0.2 },
  { east: -33, south: 104, heading: -1.2 },
  { east: -24, south: 8, heading: 0.6 },
  { east: -4, south: -122, heading: -0.5 },
  { east: 5, south: -140, heading: 0.3 },
  { east: -30, south: -150, heading: 1.1 },
  { east: -33, south: -182, heading: -0.8 },
  { east: -8, south: -258, heading: 0.5 },
  { east: 35, south: -318, heading: -1.4 },
];

/**
 * A grove: one trunk under a crown of round lumps, large enough to read from the far side of
 * the ring. `trunk`: its radius and height (the trunk alone is solid; it ends inside the
 * crown's middle lump, whose underside hangs 5.12 m up over it); `crown`: how far the lumps
 * reach from the trunk and how high the crown's middle stands; `lumps` by tier (low, medium,
 * high); `count` of groves by tier: the fewer are the first of the many.
 */
export const GROVE = { trunk: [0.45, 5.3], crown: [4.2, 7.2], lumps: [3, 5, 5], count: [36, 60, 90], apart: 13, reach: 5.5 } as const;

export interface GroveSpot {
  readonly east: number;
  readonly south: number;
  /** Scale of the whole grove, 0.85 … 1.25, and the turn about its trunk, radians. */
  readonly size: number;
  readonly turn: number;
}

function segmentGap(ax: number, az: number, bx: number, bz: number, x: number, z: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lengthSq = abx * abx + abz * abz;
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - ax) * abx + (z - az) * abz) / lengthSq)) : 0;
  return Math.hypot(x - ax - abx * t, z - az - abz * t);
}

/** Metres from a point to the loop road's centre-line, near enough for standing things by: the offset across, by the cosine of the road's slant there. */
export function loopGap(east: number, south: number): number {
  const slant = ((4 * Math.PI * LOOP.sway) / RING.length) * Math.cos((4 * Math.PI * south) / RING.length);
  return Math.abs(east - loopEast(south)) / Math.sqrt(1 + slant * slant);
}

/** The middle of the Rise's lane. */
export const LANE = (RISE.west + RISE.east) / 2;

/**
 * May something that reaches `reach` metres from its middle stand at a place of the meadow?
 * Not by a wall, not within RING.stand of an end, not on or by the landing place, a road, the
 * Rise with its approach and run-out, the pond or the glass walk.
 */
export function landFree(east: number, south: number, reach: number): boolean {
  if (Math.abs(east) > SIDE - reach - 1) return false;
  if (Math.abs(south) > END - RING.stand - reach) return false;
  if (Math.hypot(east - PORT.east, south - PORT.south) < PORT.radius + reach + 2) return false;
  if (loopGap(east, south) < LOOP.width / 2 + reach + 1.5) return false;
  for (let i = 0; i + 1 < SPUR.length; i++) {
    // (The spur is 5 m wide.)
    if (segmentGap(SPUR[i][0], SPUR[i][1], SPUR[i + 1][0], SPUR[i + 1][1], east, south) < 2.5 + reach + 1.5) return false;
  }
  if (segmentGap(LANE, RISE.approach, LANE, RISE.runout, east, south) < RISE.clear + reach + 1) return false;
  if (Math.hypot(east - POND.east, south - POND.south) < POND.shelf[1] + reach + 1) return false;
  if (east < WALK.east + reach + 2 && south > WALK.north - reach - 2 && south < WALK.south + reach + 2) return false;
  return true;
}

const fraction = (value: number): number => value - Math.floor(value);

/**
 * Where the groves stand: the first GROVE.count[2] places of one even sequence over the
 * meadow that are free (`landFree`), clear of every cabin and GROVE.apart from each other. A
 * tier that draws fewer draws the first of them, which are spread as evenly as all.
 */
function standGroves(): GroveSpot[] {
  const spots: GroveSpot[] = [];
  const most = GROVE.count[2];
  const span = END - RING.stand - GROVE.reach - 1.5;
  for (let n = 1; spots.length < most && n < 4000; n++) {
    const south = -span + 2 * span * fraction(n * 0.6180339887498949);
    const east = -35 + 70 * fraction(n * 0.7548776662466927 + 0.31);
    if (!landFree(east, south, GROVE.reach)) continue;
    if (CABINS.some((cabin) => Math.hypot(east - cabin.east, south - cabin.south) < 11)) continue;
    if (spots.some((spot) => Math.hypot(east - spot.east, south - spot.south) < GROVE.apart)) continue;
    spots.push({ east, south, size: 0.85 + 0.4 * fraction(n * 0.3819660112501051), turn: 2 * Math.PI * fraction(n * 0.5698402909980532) });
  }
  return spots;
}

export const GROVES: readonly GroveSpot[] = standGroves();

/**
 * The Turners: they roam round the strip's middle, each on a patch of its own in a cell whose
 * middle lies within `outer` of the centre. A patch lies at most `spread` further out (a
 * quarter of a cell, and the fence's search round it), so none is within RING.herd of an end
 * (`seamClear` holds it). How many, by tier (low, medium, high).
 */
export const TURNERS = { outer: 200, spread: 24, count: [3, 4, 6] } as const;

/** A band across the whole strip from `inside` metres inside an end out past the recall radius, as a strip of the fence. */
function endBand(side: 1 | -1, inside: number): { from: [number, number]; to: [number, number]; halfWidth: number } {
  const from = END - inside;
  const to = 431;
  const middle = side * ((from + to) / 2);
  return { from: at(-SIDE, middle), to: at(SIDE, middle), halfWidth: (to - from) / 2 };
}

/** The strips of the pack's own that everything keeps off: the Rise itself, between its approach and its run-out (which the world's data keeps bare), and the glass walk. */
const OWN_STRIPS = [
  { from: at(LANE, RISE.foot), to: at(LANE, RISE.lip), halfWidth: (RISE.east - RISE.west) / 2 + 2 },
  { from: at((WALK.west + WALK.east) / 2, WALK.north + (WALK.east - WALK.west) / 2), to: at((WALK.west + WALK.east) / 2, WALK.south - (WALK.east - WALK.west) / 2), halfWidth: (WALK.east - WALK.west) / 2 + 1.2 },
];
/**
 * Ground kept bare besides what the world's data fences: `life` for whatever grows or walks
 * (it may come up to RING.clear of an end, which the data's two seam bands hold); `dressing`
 * for the road's lamp posts, which the lens's probe avoids and which therefore keep
 * RING.stand from an end as well.
 */
export const STRIPS = { life: OWN_STRIPS, dressing: [...OWN_STRIPS, endBand(-1, RING.stand), endBand(1, RING.stand)] } as const;

/** The Weigh pad, in the Roundhouse's north-west yard: stand on it and the readout says what the rover weighs at rest. */
export const WEIGH = { east: -17, south: 44, radius: 2 } as const;
/** Where the reader of the Wheel's own board stands, the way it looks (west), and how far off the board stands. */
export const BOARD = { east: -17.5, south: 58, heading: Math.PI / 2, out: 5 } as const;
/** The lap's start pad, on the loop road where it enters the landing place's disc from the north. */
export const START = { east: 13.5, south: 37.5 } as const;

/**
 * The floor under the tyres' grip, m/s² sideways (pack/spin.ts): against the spin the rover
 * weighs next to nothing and its tyres would hold nothing, so their grip is scaled up until
 * they hold this much (as far as `RoverApi.setGrip` goes: three times). The loop road's own
 * bends ask 1.41 at 14 m/s. Reckoned, not driven.
 */
export const GRIP_FLOOR = 2;

/** Index of the quality tier: 0 low, 1 medium, 2 high. */
export function tierOf(detail: number): 0 | 1 | 2 {
  return detail >= 0.9 ? 2 : detail >= 0.6 ? 1 : 0;
}
