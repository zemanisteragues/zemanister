/**
 * The ground of a world, as data: what the terrain (src/world/terrain*, roads.ts) builds a
 * world's surface from, and what the map, the dressing and the places read to find it.
 *
 * OWNER: the ground subsystem owns these types and the moon's and Mars's values. Every world
 * carries one `GroundDef`; it is spread into the world's `WorldDef` (see contract/world.ts),
 * so its members are read as `world.surface`, `world.landforms`, `world.fallY` and so on.
 *
 * RULES THAT HOLD ON EVERY WORLD
 *  - Positions are scene coordinates [x, z]; bearings are degrees clockwise from north (-Z).
 *  - Zone discs are level at y = 0, and every drive surface stays within about 20 m of y = 0.
 *  - The ground is single-valued: no deck above another. `heightAt` means the LOWEST solid
 *    surface at (x, z) and is always finite: NO_GROUND where there is none.
 *  - A world's whole ground lies inside its own nearest-centre cell (see `worldAt`), is at most
 *    900 m square and stays below 4096 m on both axes.
 *
 * Pure data and pure functions: nothing here needs WebGL, three or the physics engine.
 */

/**
 * Height that stands for "no ground here": off a deck, in a ring's gap, on a world whose
 * ground is not built. Finite on purpose: sums and differences of it stay numbers, where
 * -Infinity would turn into NaN in the rover's placement and from there into its body.
 * `terrain.surfaceAt` answers 'void' wherever `heightAt` answers this, and nowhere else: test
 * for ground with `surfaceAt(x, z) !== 'void'` or `heightAt(x, z) > NO_GROUND`.
 */
export const NO_GROUND = -1000;

/**
 * What the ground is made of at a point. The terrain only REPORTS it (see
 * `TerrainApi.surfaceAt` for which kind wins where); what a kind does is each reader's own:
 * the rover lays dust and tracks on it or not, the audio gives the wheels a sound for it, a
 * pack slows the rover on it or sends it home.
 *  - 'regolith': loose open ground (dust, tyre tracks). The default.
 *  - 'road': a packed track. 'pad': a zone's level disc.
 *  - 'sand': a beach and its sea bed, or a landform that says so. (Mars's dunes do not: they
 *    are 'regolith', as they were.) 'ice': a frozen plain or a ring of ice.
 *  - 'deck': a built platform (no dust, no tracks).
 *  - 'lava': glowing ground that harms (the hazard rule is the pack's, not the terrain's).
 *  - 'void': nothing to stand on; `heightAt` is NO_GROUND there.
 * The grip of the tyres does NOT follow the kind by itself: it is the world's `feel`, scaled
 * by `rover.setGrip` where a pack says so.
 */
export type SurfaceKind = 'regolith' | 'road' | 'pad' | 'sand' | 'ice' | 'deck' | 'lava' | 'void';

/** The colours the terrain paints a world's ground with. */
export interface GroundPalette {
  ground: string;
  groundDark: string;
  groundLight: string;
  crater: string;
  road: string;
  rock: string;
  rockDark: string;
  /** Tint of the highest rock. */
  peak: string;
  /** The sky's colour at the horizon: the far rim fades towards it. */
  horizon: string;
  /** Dune sand and dry river beds, where a world has them (also reachable as paint tints 'sand' and 'bed'). */
  sand?: string;
  bed?: string;
}

export interface RoadDef {
  id: string;
  /** Control points [x, z] on the ground plane; smooth them (e.g. Catmull-Rom) before use. */
  points: readonly (readonly [number, number])[];
  /** Full width of the packed track in metres. */
  width: number;
  /**
   * The last point joins the first: a loop with no kink at the seam. Do not repeat the first
   * point at the end. Default false.
   */
  closed?: boolean;
}

/**
 * Ground that must stay bare on a world: no crater, rock, lamp, sign, plant or dwelling. Each
 * is a strip from `from` to `to` [x, z], `halfWidth` either side (and that far past both ends),
 * so a strip whose two ends are the same point is a disc of that radius. An activity's course
 * outside its zone disc is declared here.
 */
export interface ClearStrip {
  id: string;
  from: readonly [number, number];
  to: readonly [number, number];
  halfWidth: number;
}

/**
 * A hollow the terrain digs into a zone disc after levelling it. The terrain only shapes the
 * ground; the zone that owns a basin fills it (see `ctx.water`). A sea round an island is NOT
 * a basin: it is dug by a 'shore' rim and filled by one ring-shaped water body.
 */
export interface BasinDef {
  id: string;
  /** Centre on the ground plane, metres: [x, z]. Must lie inside a zone disc, rim and all. */
  center: readonly [number, number];
  /** Where the basin meets the level ground of its zone. */
  radius: number;
  /** The floor is level out to this radius, then slopes up to the edge: a ramp all the way round. */
  floorRadius: number;
  /** Depth of the floor below the zone's level ground. */
  depth: number;
  /** Height of the water surface (the zone's level ground is at 0). */
  waterLevel: number;
}

/**
 * Distance from a basin's centre to its waterline: where the ramp (a smoothstep from the floor
 * up to the rim, as the terrain digs it) crosses the water level. The beach lies beyond it.
 */
export function basinShoreRadius(basin: BasinDef): number {
  // Height of the ramp above the floor, as a share of the depth, at the waterline.
  const rise = Math.min(1, Math.max(0, 1 + basin.waterLevel / basin.depth));
  // Invert smoothstep (3t^2 - 2t^3 = rise) by bisection; it is monotonic on 0 … 1.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2;
    if (t * t * (3 - 2 * t) < rise) lo = t;
    else hi = t;
  }
  return basin.floorRadius + (basin.radius - basin.floorRadius) * ((lo + hi) / 2);
}

/**
 * How a field world ends.
 *  - 'wall': the ground rises into a range just past the drivable radius. The foot of the wall
 *    is the same everywhere: it is what stops the rover. (No world ends in one today; the
 *    terrain still builds it.)
 *  - 'shore': an island. The ground falls to a beach and on to a level sea bed that runs to the
 *    edge of the grid; nothing stops the rover but the water and the recall radius. The sea
 *    itself is a water body the world's pack adds.
 *  - 'curve': a small planet. Seen from the plain the world falls away past the drivable
 *    radius, gently at first and ever faster, so the horizon is its own curve with open sky
 *    all round. The fall is in the picture, not in the ground: past the radius the ground
 *    itself is brought level (exactly level from `EDGE.level` metres on, at every bearing), and
 *    every vertex of the world is drawn lower than it stands. Nothing stops the rover and no
 *    signal fades: it drives out over the curve, which rolls with it, on round the world on
 *    level ground, and comes in over the opposite horizon still heading the way it was, in one
 *    unbroken drive. All of it, and the numbers, are in src/contract/edge.ts. Nothing may
 *    stand, grow or roam past the radius of such a world, and its grid must hold the ground
 *    the rover is carried round on (worlds/check.ts).
 */
export type RimDef =
  | {
      kind: 'wall';
      /** How tall the range stands above its first facet, as a share of the full-size shape. */
      stature: number;
      /** The jagged ridges stacked on the crest, as a share of the moon's: 0 leaves the crest bare. */
      ridges: number;
      /** Random lift of each facet, metres from lowest to highest: how rough the rock is. */
      chip: number;
      /** Height of one step of tableland behind the crest (0: none): a skyline of flat tops and short cliffs. */
      table: number;
      /**
       * A stretch where the range dips so that something in the sky stands clear of it: level for
       * `halfWidth` degrees either side of `bearing`, climbing back over the next `shoulder` degrees.
       */
      saddle: { bearing: number; halfWidth: number; shoulder: number; stature: number } | null;
    }
  | {
      kind: 'curve';
      /**
       * The curve as it is drawn, as the outpost sees it: metres a point `EDGE.fallRun` (18 m)
       * past the radius is drawn below where it stands. The drop grows with the square of the
       * distance past the radius and plunges beyond that (`worldDrop` in contract/edge.ts).
       * It shapes the picture alone: the ground itself is level out there.
       */
      fall: number;
    }
  | {
      kind: 'shore';
      /**
       * Still sea level. Below 0: the zone discs stand at 0. The terrain lifts the plain's own
       * hollows to 0.7 m above it; a bowl or channel you declare is not lifted.
       */
      level: number;
      /** Mean distance of the waterline from the centre, and how far bays and headlands move it. */
      coast: number;
      wander: number;
      /** Horizontal run of the beach down to the waterline, then of the bed down to `depth`. */
      beachRun: number;
      bedRun: number;
      /** Depth of the level sea bed below the sea level. */
      depth: number;
    };

/** How a field world's ground is painted, besides its palette. */
export interface TerrainPaint {
  /** Height at which the rock of the rim reaches the colour of its peaks. */
  peakHeight: number;
  /** Seed of the albedo patches and the grain. */
  seed: number;
  /**
   * Steep open ground (cliffs, canyon walls) is painted as rock in level layers, this strongly
   * (0 … 1). 0 leaves steep ground as dust, as on the moon, where only the rim is rock.
   */
  strata: number;
  /**
   * Named colours the landforms paint with ('ice', 'lava', 'basalt', 'grass' …). A landform's
   * `tint` is a key of this table; 'sand' and 'bed' fall back to the palette's.
   */
  tints?: Readonly<Record<string, string>>;
  /** Colour of glowing ground (lava), as emissive paint: never bloom-bright. Absent: nothing glows. */
  glow?: string;
}

/**
 * Shapes the terrain raises or digs on a field world besides its plain, craters, discs and
 * roads. Declared as data so the map, the dressing and the places can find them; the terrain
 * builds them and keeps craters off them. Heights are design values: read the real ground with
 * `terrain.heightAt`. Every landform's height fades to 0 within 12 m of a zone disc, so keep
 * anything steep at least that far from every disc.
 *
 * A closed union on purpose: each kind is code with physical limits, and an exhaustive switch
 * is what keeps a new kind from being built as something else.
 */
export type LandformDef =
  | {
      kind: 'canyon';
      id: string;
      /** The road whose centre-line is the canyon's axis, and the control points it runs between. */
      road: string;
      from: number;
      to: number;
      /** Level floor, metres across. */
      floorWidth: number;
      /** Depth of the floor below the plain. */
      depth: number;
      /** Horizontal run of each wall, floor to lip. */
      wallRun: number;
      /** Length of the ramp down at each end. */
      mouth: number;
    }
  | {
      kind: 'mesa';
      id: string;
      center: readonly [number, number];
      /** Radius of the level top. */
      topRadius: number;
      height: number;
      /** Horizontal run of the cliff, foot to lip. */
      cliffRun: number;
      /** The one way up: a straight ramp leaving the top on `bearing` (degrees clockwise from north). */
      ramp: { bearing: number; length: number; width: number };
    }
  | {
      kind: 'dunes';
      id: string;
      center: readonly [number, number];
      radius: number;
      /** Crest to crest, metres. Crests run east-west. */
      wavelength: number;
      /** Trough to crest. */
      height: number;
    }
  | {
      kind: 'channel';
      id: string;
      /** Control points [x, z] of a dry river bed (or a lava flow); smooth them like a road. */
      points: readonly (readonly [number, number])[];
      floorWidth: number;
      depth: number;
      bankRun: number;
      /** The floor glows in the paint's `glow` colour and is 'lava' to `surfaceAt`. Default false. */
      glow?: boolean;
      /** Key of `TerrainPaint.tints` for the floor. Default 'bed'. */
      tint?: string;
    }
  | {
      /** A cone with a crater in its top (Venus). Flank slope = height / (radius - craterRadius): keep it at or under 0.35. */
      kind: 'volcano';
      id: string;
      center: readonly [number, number];
      /** Foot radius, and height of the crater lip above the plain. */
      radius: number;
      height: number;
      /** Radius of the lip, depth of the level floor below it, radius of that floor. */
      craterRadius: number;
      craterDepth: number;
      floorRadius: number;
      /** The notch in the lip a road enters by. */
      breach?: { bearing: number; width: number };
      /** Key of `TerrainPaint.tints` for the cone. Default: painted as rock. */
      tint?: string;
    }
  | {
      /** A line with a steep face on one side and a long back slope: a tilted block (Mercury's wrinkle ridges). */
      kind: 'scarp';
      id: string;
      points: readonly (readonly [number, number])[];
      /** The high side lies to the LEFT of the line's direction (first point to last). */
      height: number;
      /** Horizontal run of the face; level ground behind it; the run of the back slope down again. */
      faceRun: number;
      top: number;
      backRun: number;
      /** It dies out over this distance at both ends. */
      ends: number;
      /**
       * Where a road may cross the face: `at` metres along the line, `width` across, `length` down
       * the face (height / 0.34 or longer to be climbable). Without one a road meets a step.
       */
      ramps: readonly { at: number; width: number; length: number }[];
    }
  | {
      /** A broad shallow depression with a level floor; slope at or under 0.3. No zone disc inside it. */
      kind: 'bowl';
      id: string;
      center: readonly [number, number];
      radius: number;
      floorRadius: number;
      depth: number;
      /** Low ring ridges round it. Default 0. */
      rings?: number;
      /**
       * Key of `TerrainPaint.tints` for its floor: blue ice in a cold trap, the bed of a lava
       * lake. It is paint only (the map draws the bowl in it too, so a lake a pack fills shows
       * on the map of a world whose code is not loaded). Default: not tinted.
       */
      tint?: string;
    }
  | {
      /** Paint only: the ground on the side of the line through `center` that faces `bearing` is darker. */
      kind: 'shade';
      id: string;
      center: readonly [number, number];
      bearing: number;
      /** Width of the soft edge, metres (at least two paint texels, 3.4 m). */
      blend: number;
      /** 0 … 1: how much darker. */
      strength: number;
      /** Only within this distance of `center`. Default: the whole world. */
      radius?: number;
    }
  | {
      /** A smooth plain inside a closed outline, pressed level; no craters inside (Pluto's heart, an ice rink, a meadow). */
      kind: 'plain';
      id: string;
      /** Closed outline, first point not repeated; see `heartOutline` and `circleOutline`. */
      outline: readonly (readonly [number, number])[];
      /** Height of the floor against the ground around it (negative: sunk). 0: zone discs sit flush on it. */
      offset: number;
      /** Horizontal run of the bank between the floor and the ground around it. */
      bankRun: number;
      /** Key of `TerrainPaint.tints`. */
      tint: string;
      /** What `surfaceAt` answers on it. Default: the world's `openSurface`. */
      surface?: SurfaceKind;
      /** Size of the polygon pattern painted on it, metres (not finer than about 3.4). 0 or absent: none. */
      pattern?: number;
    }
  | {
      /**
       * Ridged rock under a round envelope, painted as the rim's rock. NOT A BARRIER: a rover
       * with speed runs some way up it (measured: 17 to 20 m up a 26 m massif at 19 m/s, and
       * over the shoulder of a low peak) and can drive back down. What must not be reached
       * stands on a solid base of its pack's own.
       */
      kind: 'massif';
      id: string;
      center: readonly [number, number];
      radius: number;
      height: number;
      /** The jagged ridges on it, as a share of the moon's rim. */
      ridges: number;
    };

/** The crater field of a field world: how many are tried, and their radii. */
export interface CraterFieldDef {
  count: number;
  minRadius: number;
  maxRadius: number;
  /** Bowls keep inside this radius. Default: the world's `radius`. (An island: inside its coast.) */
  within?: number;
  /**
   * The layout the bowls were first placed against, where that is not today's (the moon: see
   * MOON_FOUNDING). The sampler is one seeded stream, so placing craters against a changed
   * layout would move every one of them; it places them against THIS, then drops the few a
   * later disc or road blocks.
   */
  founding?: {
    readonly discs: readonly (readonly [number, number, number])[];
    readonly roads: readonly RoadDef[];
  };
  /**
   * This ground may be dug while the game runs (`TerrainWorldApi.dig`: a meteor's crater) and
   * keeps its newest `keep` fresh bowls in the visitor's browser (terrain/fresh.ts), dug into
   * the field when it is next built. Absent: the ground is as it was laid out, for good, and
   * nothing is kept in memory for digging.
   */
  fresh?: { readonly keep: number };
}

/**
 * A deck of a 'platforms' world besides the implied ones. THE AGREEMENT between the terrain
 * (which builds the decks), the map (which draws them) and the world's pack (which dresses
 * them), all from this data and from nothing else:
 *  - IMPLIED DECKS. Every zone has a level disc at y = 0 of the zone's radius. Every road is
 *    a strip as wide as the road along its smoothed path (the shared `roadPaths` of
 *    world/roads.ts), with square ends at its first and last control point: lay a road's
 *    ends inside the decks it joins.
 *  - SOLID. The terrain makes each deck a solid collider `thickness` deep with its top at
 *    `y`, and exact lookups: `heightAt` is the top or NO_GROUND; `normalAt` is +Y (the
 *    strip's own slope on a ramp), never a difference across an edge; `surfaceAt` is 'pad' on
 *    a zone's disc, else 'road' on a strip, else the shape's `surface`, else 'void'. The solid
 *    outline of a circle is a polygon at most 2.5 cm outside the true circle, never inside.
 *    The top is solid from above; the walls and the underside start 5 cm under it. Do not lay
 *    box or cylinder colliders flush INTO a deck's floor: the joint catches slow bodies
 *    (things standing on a deck are fine).
 *  - DRAWN. The terrain also draws a plain default slab for each deck (see
 *    `TerrainWorldApi.object`: one child per deck, named after it), so a world is drivable
 *    before its art exists. A pack that draws a deck itself hides that slab, and its art is
 *    drawn ONLY: it adds no collider where the terrain already has one (kerbs, rails, fins
 *    and walls standing on a deck are the pack's own, as on any ground).
 *  - Decks may overlap and then form one floor; they must agree in height where they do.
 */
export type PlatformShape =
  | {
      kind: 'disc';
      id: string;
      center: readonly [number, number];
      radius: number;
      /** Height of the top. Default 0. Keep within 20 m of 0, and never over another deck. */
      y?: number;
      /** Default 'deck'. */
      surface?: SurfaceKind;
      /** Colour of the default slab and of the deck on the map. Default: the palette's `ground`. */
      color?: string;
    }
  | {
      /** A flat annulus: `inner` to `outer` metres from `center`. */
      kind: 'ring';
      id: string;
      center: readonly [number, number];
      inner: number;
      outer: number;
      y?: number;
      surface?: SurfaceKind;
      color?: string;
    };

/** What every ground has, whatever it is made of. */
export interface GroundCommon {
  /**
   * The colours of the ground. Every world has one, a world of decks too: the map, the kit's
   * rock tones and the sky's horizon take their colours from it.
   */
  ground: GroundPalette;
  /** Colour of the dust the wheels and the rocket's exhaust raise. ('deck' ground raises none.) */
  dust: string;
  /**
   * Below this height the rover has fallen off the world and is recalled (see `recall`). ONE
   * rule for everything else that falls: the physics fetches a loose body home, and the
   * breakables drop a break piece, below `fallY - 20` on the world it belongs to. -20 on the
   * moon and Mars (so that floor is -40 there: CONFIG.physics.killY, as it always was).
   * Between -20 and -35: below every drive surface, and near enough that a fall is short.
   */
  fallY: number;
  /**
   * Where a recalled rover goes: 'zone' is the spawn of the nearest zone; 'last-safe' is where
   * it last stood safely (wheels down, level, inside the radius, about 1.5 s before it left
   * the ground and at least 2.2 m from every edge): rings, piers, decks. So a strip narrower
   * than about 9 m holds few safe spots: only its middle counts.
   */
  recall: 'zone' | 'last-safe';
}

/** A heightfield disc: the moon, Mars, Mercury, Venus, Earth, Uranus, Pluto, Ceres. */
export interface FieldGround {
  surface: 'field';
  /** Terrain grid: cells along one edge (a multiple of 48) and the edge length in metres. size / cells is 1.71875 on every world. */
  cells: number;
  size: number;
  /**
   * The rim (the sea bed; the ground far down a world's curve) fades out into nothing between
   * these distances from the centre, and nothing is drawn past `rimEnd`. On a world that ends
   * in its own curve `rimEnd` is also how far the far side is drawn: at least 22 m beyond
   * where the rover is carried round (`radius + EDGE.reach`, see worlds/check.ts).
   */
  rimFadeStart: number;
  rimEnd: number;
  rim: RimDef;
  paint: TerrainPaint;
  basins: readonly BasinDef[];
  landforms: readonly LandformDef[];
  craters: CraterFieldDef;
  /** What the open ground is, where no landform, disc or road says otherwise. Default 'regolith'. */
  openSurface?: SurfaceKind;
}

/** Decks declared as data: Jupiter, Saturn's rings, Neptune, the black hole. */
export interface PlatformGround {
  surface: 'platforms';
  /** Decks besides the implied ones (a disc per zone, a strip per road). */
  shapes: readonly PlatformShape[];
  /** Thickness of the slabs, metres. */
  thickness: number;
  /**
   * Height of each road's control points, by road id, for ramps between decks. Default 0
   * everywhere. Heights run straight between control points, by distance along the smoothed
   * path. Keep a strip level with a deck until it is clear of it: where a rising strip
   * overlaps a deck, `heightAt` answers the lower and the wheels ride the higher.
   */
  roadHeights?: Readonly<Record<string, readonly number[]>>;
}

/** The escape hatch: the world's pack supplies the ground through `ctx.terrain.provide`. */
export interface CustomGround {
  surface: 'custom';
}

/** One world's ground block. Discriminated on `surface`. */
export type GroundDef = GroundCommon & (FieldGround | PlatformGround | CustomGround);
export type FieldGroundDef = GroundCommon & FieldGround;
export type PlatformGroundDef = GroundCommon & PlatformGround;

/** The parametric heart, in units where it is 32 wide: +y is the side of the notch. */
function heartPoint(t: number): [number, number] {
  const s = Math.sin(t);
  return [16 * s * s * s, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)];
}

/**
 * A heart-shaped closed outline for a 'plain' landform, `size` metres across at its widest and
 * centred (by its bounding box) on `center`. The notch between the two lobes points towards
 * `bearing` (degrees clockwise from north; default 0: notch north, point south). `points`
 * vertices (default 48), starting in the notch.
 */
export function heartOutline(
  center: readonly [number, number],
  size: number,
  bearing = 0,
  points = 48,
): [number, number][] {
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < 360; i++) {
    const y = heartPoint((i / 360) * Math.PI * 2)[1];
    if (y < low) low = y;
    if (y > high) high = y;
  }
  const middle = (low + high) / 2;
  const scale = size / 32;
  const turn = (bearing * Math.PI) / 180;
  const sin = Math.sin(turn);
  const cos = Math.cos(turn);
  const outline: [number, number][] = [];
  for (let i = 0; i < points; i++) {
    const [hx, hy] = heartPoint((i / points) * Math.PI * 2);
    const right = hx * scale;
    const up = (hy - middle) * scale;
    // "Up" is the bearing's direction (sin, -cos) on the ground plane; "right" is a quarter turn clockwise from it.
    outline.push([center[0] + cos * right + sin * up, center[1] + sin * right - cos * up]);
  }
  return outline;
}

/** A round closed outline for a 'plain' landform: `points` vertices (default 32) on a circle. */
export function circleOutline(center: readonly [number, number], radius: number, points = 32): [number, number][] {
  const outline: [number, number][] = [];
  for (let i = 0; i < points; i++) {
    const angle = (i / points) * Math.PI * 2;
    outline.push([center[0] + Math.sin(angle) * radius, center[1] - Math.cos(angle) * radius]);
  }
  return outline;
}
