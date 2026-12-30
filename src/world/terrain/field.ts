/**
 * The shape of one world: a square grid of heights that both the mesh and the physics
 * heightfield are built from, plus the per-vertex paint weights the surface colours use.
 *
 * Layers, applied in this order so each one can rely on the ones before it:
 *   rolling plain and landforms → craters → level zone discs → basins → graded roads → rim
 *   (a wall, a shore falling to a sea bed, or the level ground of a world that ends in its
 *   own curve) → the fresh craters kept from earlier visits (`digBowl`: a meteor's bowl, dug
 *   last of all into exactly the ground it was dug into when it fell; contract/meteors.ts).
 *
 * The work is written as generators that yield every few rows (`buildFieldSteps`): whoever
 * drives them decides how much to do per frame, so a world can be raised behind a flight
 * without a hitch. `buildField` runs the same steps to the end in one go.
 *
 * A field knows nothing of where its world lies in the scene: every position in here is
 * measured from the field's own centre. Whoever builds one (see spec.ts) hands it the world's
 * discs, roads and landforms already moved there, and places the result.
 */
import type { RimDef, SurfaceKind } from '../../config';
import { EDGE, edgeLevel } from '../../contract/edge';
import { FRESH } from '../../contract/meteors';
import type { RoadPath } from '../roads';
import { CRATER_REACH, craterProfile, keepClear, placeCraters, type Crater, type CraterLayout } from './craters';
import type { Box, Relief } from './landforms';
import { clamp01, createNoise2D, createRandom, createZigzag, fbm, ridged, smoothstep, type Noise2D } from './noise';

/**
 * The square grid a field is laid on. Both worlds use a cell of 1.71875 m (660 m / 384,
 * 495 m / 288): exact in binary, with a vertex row on each axis.
 */
export interface Grid {
  readonly cells: number;
  readonly verts: number;
  readonly size: number;
  readonly half: number;
  readonly cellSize: number;
}

/** A level, buildable disc. */
export interface Disc {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** A hollow dug into a disc (BasinDef in config). */
export interface Basin {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly floorRadius: number;
  readonly depth: number;
}

/** A rim that is a wall (RimDef in contract/ground.ts): the foot of the wall is the same everywhere, it is what stops the rover. */
type WallRim = Extract<RimDef, { kind: 'wall' }>;
/** A rim that is a shore: the ground falls to a beach and on to a level sea bed. */
type ShoreRim = Extract<RimDef, { kind: 'shore' }>;

export interface FieldSpec {
  /** Grid cells per side (a multiple of 48, see the tiles in surface.ts) and the edge length in metres. */
  readonly cells: number;
  readonly size: number;
  /**
   * Drivable radius. The foot of a wall stands just past it; on a world that ends in its own
   * curve the ground is brought level past it (see `levelEdge`).
   */
  readonly radius: number;
  /** Past `rimFadeStart` the rim sinks and (in the surface colours) fades; past `rimEnd` nothing is drawn. */
  readonly rimFadeStart: number;
  readonly rimEnd: number;
  readonly seed: number;
  readonly zones: readonly Disc[];
  readonly roads: readonly RoadPath[];
  readonly basins: readonly Basin[];
  readonly craters: {
    readonly count: number;
    readonly minRadius: number;
    readonly maxRadius: number;
    /** Bowls keep inside this radius of the centre. Default: `radius`. */
    readonly within?: number;
    /**
     * The layout the bowls are placed against, if not the current one. The sampler is one
     * seeded stream, so a disc or road added later would move every bowl; placed against the
     * founding layout they stay put, and only those the current layout blocks are dropped.
     */
    readonly founding?: { readonly discs: readonly Disc[]; readonly roads: readonly RoadPath[] };
  };
  /**
   * The fresh craters kept from earlier visits (terrain/fresh.ts), in the field's own space,
   * oldest first: dug when every other layer is in place. Empty on a ground that keeps none.
   */
  readonly fresh: readonly Crater[];
  readonly relief: Relief | null;
  /**
   * How the field ends (RimDef). A wall's `stature`: the chase camera sits low and looks
   * slightly down, so its frame ends about 13° above the horizon, and the zones reach to within
   * 25 to 50 m of the wall: at full size the range would fill the frame from every zone and
   * leave no sky in the driving view.
   */
  readonly rim: RimDef;
}

/**
 * Zone discs stay level a little past their radius: a triangle straddling the edge
 * interpolates towards its outer vertices, so the level part has to cover them too.
 */
export const ZONE_FLAT_MARGIN = 2.5;
const ZONE_BLEND = 10;
/** Same reasoning as ZONE_FLAT_MARGIN, across the painted edge of a road. */
const ROAD_FLAT_MARGIN = 1.3;
const ROAD_SHOULDER = 5;
/** Road heights are averaged over this many metres either side, twice, to iron out bumps. */
const ROAD_GRADE_WINDOW = 9;
/**
 * A road takes this long to come down to disc level. Far longer than ZONE_BLEND: the open
 * ground may dip sharply at the edge of a disc, the track arriving there should not.
 */
const ROAD_RAMP = 26;

/**
 * The grid is fine (1.7 m) because roads, discs and craters need it, but a smooth function
 * drawn with facets that small just looks smooth. So the open ground and the mountains are
 * sampled on a coarser lattice and filled in flat between its points: several grid
 * triangles share one plane and read as a single chunky facet. Lattice triangles are
 * split along the same diagonal as the grid, so their creases fall exactly on grid edges.
 */
export const PLAIN_FACET = 2;
/** Random lift per lattice point, so neighbouring ground facets catch the sun differently. */
const PLAIN_JITTER = 0.07;

/**
 * The rim uses the same lattice trick with facets that grow with distance up the wall:
 * [metres past the foot, facet size in grid cells]. Small at the foot so the wall starts
 * where it should, bigger above so the range reads as chunky rock from afar.
 */
const RIM_FACETS: readonly (readonly [number, number])[] = [
  [0, 2],
  [12, 4],
];
/**
 * The wall has no foot slope: its first facet already stands this tall, and the face
 * above keeps climbing at WALL_SLOPE (about 68°). In this gravity the rover carries
 * enough speed to coast 12 m up a slope, 30 m with boost, so anything it could ride onto
 * would carry it past the recall radius; a face this abrupt it simply runs into.
 *
 * The step is this tall because of the folds: where two faces of a fold meet, the crease
 * between them is less steep than either face. With a 6 m step that crease could be a 51°
 * ramp, and a boosted rover rode one 9 m up the wall, to within a metre of the recall
 * radius; at 10 m the crease is 64° at its gentlest, too steep to carry speed up.
 */
const WALL_STEP = 10;
const WALL_SLOPE = 2.5;
/** The crest of the range is measured from this height, whatever the step: the skyline's own datum. */
const CREST_BASE = 6;
/** The lowest stretches of the range still top their first facet by this much. */
const CREST_MARGIN = 1.5;
/** Dust lies against the foot of the wall: the rock colour comes in over this height. */
const DUST_SKIRT = 6;
/**
 * Every grid cell is split along the same diagonal, so a slope that faces along that
 * diagonal comes out as a comb of thin pleats. Where the ring wall would face that way
 * (its north-east and south-west arcs) it is folded into buttresses instead, whose faces
 * look along the grid axes. The big folds turn only on diagonals of the coarsest rim
 * lattice, so every nose and groove line lands exactly on grid edges.
 */
const buttressUnit = (grid: Grid): number => (RIM_FACETS[RIM_FACETS.length - 1][1] * grid.size) / grid.cells / Math.SQRT2;
/**
 * The foot of the wall has its own, shallower folds, turning on diagonals of the foot
 * lattice (half a buttress unit, 2.4 m). This is how many of those they may set the foot
 * back: three puts the deepest groove 12 m past the drivable radius, 2 m short of the
 * recall radius.
 */
const FOOT_FOLD_UNITS = 3;
/** Elsewhere the wall gets gullies and spurs from plain noise: this many metres in or out. */
const GULLY_DEPTH = 10;
/**
 * The outer places reach to within 16 m of the wall. At full stature the range would fill
 * the frame behind them and hang over anyone driving there, so it dips behind every zone
 * that comes within BACKDROP_REACH of the drivable radius: all the way down to
 * BACKDROP_STATURE for a zone within BACKDROP_NEAR, less for one further off. The dip is
 * level across the zone's own width as seen from the centre and climbs back over the next
 * BACKDROP_SHOULDER degrees, so the peaks stand either side of the place and frame it.
 */
const BACKDROP_REACH = 50;
const BACKDROP_NEAR = 18;
const BACKDROP_STATURE = 0.2;
const BACKDROP_SHOULDER = 14;
/**
 * Tableland (RimStyle.table): the first table stands about this far behind the foot of the
 * wall, the second this much further back, and each rises over TABLE_RUN.
 */
const TABLE_BACK = 15;
const TABLE_APART = 11;
const TABLE_RUN = 3;

/**
 * A road that starts or ends on another road (a fork) takes that road's height at the join,
 * and eases back to its own profile over this many metres.
 */
const FORK_BLEND = 30;

/**
 * Lake beds are not graded: soft hummocks up to this many metres high, a few rover lengths across.
 * They cover the level floor and die out over the first metres of the ramp, well under the
 * waterline, so the ramp keeps its even slope and the shoreline stays a circle.
 */
const BED_RELIEF = 0.2;
const BED_RELIEF_SCALE = 7;
const BED_RELIEF_REACH = 5;

/**
 * A shore. The waterline wanders with the bearing: its distance from the centre is worked out
 * for this many bearings and read from there. The top of the beach keeps the land's own shape
 * for a while, and inland hollows are lifted to stand this far above the sea: the shader draws
 * the waterline from the height alone, and would paint a hollow near the coast as wet.
 */
const SHORE_BEARINGS = 720;
const SHORE_CLEARANCE = 0.7;
const SHORE_SOFT = 0.3;
/** The beach is sand from this share of its run downwards, and to `surfaceAt` all the way out. */
const BEACH_SAND = 0.25;
/** Sand covers this much of the ground's colour on the beach; the bed's own colour comes in below the waterline. */
const BEACH_COVER = 0.95;
const SEA_BED_COVER = 0.85;

/** What `kinds` holds per vertex: 0 for ground no landform names, otherwise the place of its kind in this list, plus one. */
export const NAMED_KINDS: readonly SurfaceKind[] = ['regolith', 'road', 'pad', 'sand', 'ice', 'deck', 'lava', 'void'];
/** The glow map says 'lava' from this value up (of 255): half-way down the dimming edge of a flow. */
export const GLOW_LAVA = 128;

/** Texels of the road map per grid cell: 0.86 m each. The surface shader and `surfaceAt` sample it. */
const TRACK_TEXELS_PER_CELL = 2;
/** The road map stores distance-to-centre-line / half-width, from 0 up to this value. */
export const TRACK_RANGE = 2;
/**
 * The road map is painted from chords of up to this many path samples, as long as the
 * samples a chord skips lie within CHORD_TOLERANCE of it (one step of the map's 8 bits):
 * a quarter of the work on the straights, and corners keep every sample.
 */
const CHORD_SAMPLES = 4;
const CHORD_TOLERANCE = 0.03;

/** One colour laid over the ground (see ReliefTint in landforms.ts), as weights per vertex. */
export interface FieldTint {
  readonly key: string;
  readonly crestLit: boolean;
  readonly strength: number;
  readonly pattern: number;
  readonly weights: Float32Array;
}

export interface TerrainField {
  readonly cells: number;
  readonly verts: number;
  readonly size: number;
  readonly cellSize: number;
  /** Past `rimFadeStart` metres from the centre the rim fades; past `rimEnd` nothing is drawn. */
  readonly rimFadeStart: number;
  readonly rimEnd: number;
  /** Vertex heights, row-major: index = iz * verts + ix, with x and z ascending. */
  readonly heights: Float32Array;
  /** 0 … 1 per vertex: how deep inside a crater bowl. */
  readonly craterFloor: Float32Array;
  /** 0 … 1 per vertex: on a crater lip or its ejecta. */
  readonly craterRim: Float32Array;
  /** 0 … 1 per vertex: 0 on the drivable plain, 1 on the rim mountains. */
  readonly mountain: Float32Array;
  /**
   * The colours laid over the ground besides its own, in the order they are painted: dune sand,
   * the silt of a bed, ice, lava, grass, a beach. One weight (0 … 1) per vertex each. A layer
   * nothing reaches is left out, so a world with none has an empty list.
   */
  readonly tints: readonly FieldTint[];
  /** 0 … 1 per vertex: how much darker the paint is (a shade). Null on a world without. */
  readonly shade: Float32Array | null;
  /** Per vertex: the kind of ground a landform or a shore names there (see NAMED_KINDS). Null on a world where none does. */
  readonly kinds: Uint8Array | null;
  /** `trackResolution`² bytes like `trackMap`: 255 where the ground glows. Null on a world where nothing does. */
  readonly glowMap: Uint8Array | null;
  /** A shore's sea: its still level, and the radius inside which the land is dry whatever its height. Null on a world without a shore. */
  readonly sea: { readonly level: number; readonly dry: number } | null;
  /**
   * A world that ends in its own curve (contract/edge.ts): its drivable radius, past which
   * the ground is brought level, and the `fall` of its rim, which the picture is bent by
   * (the surface needs both: what it draws past the radius is drawn lower than it stands).
   * Null on a world with another kind of edge.
   */
  readonly edge: { readonly radius: number; readonly fall: number } | null;
  /** `trackResolution`² bytes, row-major like `heights`; see TRACK_RANGE. */
  readonly trackMap: Uint8Array;
  readonly trackResolution: number;
  readonly craters: readonly Crater[];
  /**
   * The fresh craters dug into `heights` at the build (`FieldSpec.fresh`), the field's own
   * space. Not in `craters`, and neither `craterFloor` nor `craterRim` knows them: the surface
   * stains them (`stainBowl`), as it does one that is dug while the game runs.
   */
  readonly fresh: readonly Crater[];
  /** Ground tall or deep enough to throw a shadow worth drawing (canyons, mesas). */
  readonly casters: readonly Box[];
}

/**
 * What a build is doing right now, for whoever times its slices (terrain.ts names the stage
 * its longest slice ended in). One build runs at a time between two breaths, so one word is enough.
 */
export const building = { stage: '' };

/** Runs a build written in steps to its end, in one go. */
export function finish<T>(steps: Generator<void, T, void>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

export function buildField(spec: FieldSpec): TerrainField {
  return finish(buildFieldSteps(spec));
}

/** `buildField` in pieces of well under a millisecond each: it yields between them. */
export function* buildFieldSteps(spec: FieldSpec): Generator<void, TerrainField, void> {
  const grid: Grid = {
    cells: spec.cells,
    verts: spec.cells + 1,
    size: spec.size,
    half: spec.size / 2,
    cellSize: spec.size / spec.cells,
  };
  const { verts, half, cellSize } = grid;
  const count = verts * verts;
  const heights = new Float32Array(count);
  const craterFloor = new Float32Array(count);
  const craterRim = new Float32Array(count);
  const mountain = new Float32Array(count);

  const outside = distanceOutside(spec.zones);
  const relief = spec.relief;
  const rim = spec.rim;
  building.stage = 'landforms';
  if (relief) yield* relief.prepare();

  building.stage = 'plain';
  const rollNoise = createNoise2D(spec.seed);
  // Broad swells with a little mid-scale life on top. The factor undoes how rarely fbm
  // gets near ±1: the realised range inside the basin is about ±1.5 m.
  const swells = (x: number, z: number): number => fbm(rollNoise, x / 84, z / 84, 3, 2.2, 0.42) * 1.9;
  // On an island no hollow of the plain may lie under the sea: they are lifted, softly, to stand clear of it.
  const lowest = rim.kind === 'shore' ? rim.level + SHORE_CLEARANCE : 0;
  const rolling =
    rim.kind === 'shore'
      ? (x: number, z: number): number => lowest + SHORE_SOFT * Math.log(1 + Math.exp((swells(x, z) - lowest) / SHORE_SOFT))
      : swells;
  // Landforms press the swells flat where they want level ground, and add their own shape.
  const plainAt = relief ? (x: number, z: number): number => rolling(x, z) * (1 - relief.level(x, z)) : rolling;
  const groundAt = relief ? (x: number, z: number): number => plainAt(x, z) + relief.height(x, z) : rolling;

  const jitter = createRandom(spec.seed + 6);
  const lattice = yield* sampleLatticeSteps(grid, PLAIN_FACET, (x, z) => groundAt(x, z) + (jitter() - 0.5) * 2 * PLAIN_JITTER);
  const plain = latticeLookup(grid, lattice, PLAIN_FACET);
  let i = 0;
  for (let iz = 0; iz < verts; iz++) {
    for (let ix = 0; ix < verts; ix++) heights[i++] = plain(ix, iz);
    if ((iz & 31) === 31) yield;
  }
  yield;

  building.stage = 'craters';
  const layout: CraterLayout = {
    discs: spec.zones,
    roads: spec.roads,
    discMargin: ZONE_FLAT_MARGIN + ZONE_BLEND,
    roadMargin: ROAD_FLAT_MARGIN + ROAD_SHOULDER,
    blocked: relief ? relief.blocksCrater : undefined,
  };
  const bowls = {
    radius: spec.craters.within ?? spec.radius,
    count: spec.craters.count,
    minRadius: spec.craters.minRadius,
    maxRadius: spec.craters.maxRadius,
  };
  const founding = spec.craters.founding;
  const craters = founding
    ? keepClear(yield* placeCraters(spec.seed + 1, bowls, { ...layout, discs: founding.discs, roads: founding.roads }), layout)
    : yield* placeCraters(spec.seed + 1, bowls, layout);
  yield;

  yield* digCraters(heights, craterFloor, craterRim, craters, createNoise2D(spec.seed + 2), grid);
  building.stage = 'discs and roads';
  levelZones(heights, grid, spec.zones);
  if (spec.basins.length > 0) digBasins(heights, grid, spec.basins, createNoise2D(spec.seed + 10));
  yield;
  const lines = closeForks(spec.roads, outside);
  yield;
  yield* gradeRoads(heights, grid, lines, outside, plainAt, relief);

  building.stage = 'rim';
  const tints: FieldTint[] = [];
  let kinds: Uint8Array | null = null;
  let sea: TerrainField['sea'] = null;
  let edge: TerrainField['edge'] = null;
  if (rim.kind === 'wall') {
    yield* raiseRim(heights, mountain, grid, spec, rim);
  } else if (rim.kind === 'curve') {
    yield* levelEdge(heights, grid, spec.radius);
    edge = { radius: spec.radius, fall: rim.fall };
  } else {
    kinds = new Uint8Array(count);
    yield* lowerShore(heights, kinds, tints, grid, spec, rim);
    sea = { level: rim.level, dry: rim.coast - rim.wander - rim.beachRun };
  }

  // The heights are final here (discs, roads and the rim have been applied): a kept bowl is dug
  // into exactly the ground it was dug into when it fell, by the code that dug it then.
  building.stage = 'fresh craters';
  const scratch: BowlWindow = { ix0: 0, iz0: 0, ix1: 0, iz1: 0 };
  for (const bowl of spec.fresh) digBowl(heights, bowl, grid, 1, scratch);
  yield;

  building.stage = 'paint weights';
  let shade: Float32Array | null = null;
  let glowMap: Uint8Array | null = null;
  const trackResolution = spec.cells * TRACK_TEXELS_PER_CELL;
  const trackMap = yield* paintTrackMap(grid.size, trackResolution, lines, relief);
  if (relief) {
    // The landforms' own colours go on before a beach's: sand lies over whatever reaches the shore.
    const layers: FieldTint[] = [];
    for (const tint of relief.tints) {
      const weights = new Float32Array(count);
      let any = false;
      i = 0;
      for (let iz = 0; iz < verts; iz++) {
        const z = iz * cellSize - half;
        for (let ix = 0; ix < verts; ix++, i++) {
          const x = ix * cellSize - half;
          if ((weights[i] = tint.weight(x, z)) > 0) any = true;
        }
        if ((iz & 3) === 3) yield;
      }
      if (any) layers.push({ key: tint.key, crestLit: tint.crestLit, strength: tint.strength, pattern: tint.pattern, weights });
    }
    tints.unshift(...layers);

    if (relief.rock) {
      // Bare rock is painted as the rim's is: it joins the same weight.
      i = 0;
      for (let iz = 0; iz < verts; iz++) {
        const z = iz * cellSize - half;
        for (let ix = 0; ix < verts; ix++, i++) {
          const rock = relief.rock(ix * cellSize - half, z);
          if (rock > mountain[i]) mountain[i] = rock;
        }
        if ((iz & 3) === 3) yield;
      }
    }
    if (relief.shade) {
      const shadeAt = new Float32Array(count);
      let any = false;
      i = 0;
      for (let iz = 0; iz < verts; iz++) {
        const z = iz * cellSize - half;
        for (let ix = 0; ix < verts; ix++, i++) {
          if ((shadeAt[i] = relief.shade(ix * cellSize - half, z)) > 0) any = true;
        }
        if ((iz & 7) === 7) yield;
      }
      if (any) shade = shadeAt;
    }
    if (relief.surface) {
      const named = kinds ?? new Uint8Array(count);
      let any = kinds !== null;
      i = 0;
      for (let iz = 0; iz < verts; iz++) {
        const z = iz * cellSize - half;
        for (let ix = 0; ix < verts; ix++, i++) {
          const kind = relief.surface(ix * cellSize - half, z);
          // A beach that reaches a named plain is still a beach.
          if (kind && named[i] === 0) {
            named[i] = NAMED_KINDS.indexOf(kind) + 1;
            any = true;
          }
        }
        if ((iz & 7) === 7) yield;
      }
      if (any) kinds = named;
    }
    if (relief.glow) {
      const texel = grid.size / trackResolution;
      const map = new Uint8Array(trackResolution * trackResolution);
      /** Map value a little past the painted edge of a track. */
      const packed = Math.round((255 / TRACK_RANGE) * 1.15);
      let any = false;
      i = 0;
      for (let row = 0; row < trackResolution; row++) {
        const z = (row + 0.5) * texel - half;
        for (let col = 0; col < trackResolution; col++, i++) {
          const x = (col + 0.5) * texel - half;
          const glow = relief.glow(x, z);
          // A road or a disc laid across a flow covers it: nothing glows through packed ground.
          if (glow > 0 && trackMap[i] > packed && outside(x, z) > 0.5) {
            map[i] = Math.round(clamp01(glow) * 255);
            any = true;
          }
        }
        if ((row & 7) === 7) yield;
      }
      if (any) glowMap = map;
    }
  }
  yield;

  return {
    cells: grid.cells,
    verts,
    size: grid.size,
    cellSize,
    rimFadeStart: spec.rimFadeStart,
    rimEnd: spec.rimEnd,
    heights,
    craterFloor,
    craterRim,
    mountain,
    tints,
    shade,
    kinds,
    glowMap,
    sea,
    edge,
    trackMap,
    trackResolution,
    craters,
    fresh: spec.fresh,
    casters: relief ? relief.casters : [],
  };
}

/** Samples `source` at every `step`-th grid vertex, in row order. */
export function sampleLattice(grid: Grid, step: number, source: (x: number, z: number) => number): Float32Array {
  const { half, cellSize } = grid;
  const verts = grid.cells / step + 1;
  const values = new Float32Array(verts * verts);
  let i = 0;
  for (let lz = 0; lz < verts; lz++) {
    const z = lz * step * cellSize - half;
    for (let lx = 0; lx < verts; lx++) values[i++] = source(lx * step * cellSize - half, z);
  }
  return values;
}

/** `sampleLattice` in pieces: it yields every few rows. */
export function* sampleLatticeSteps(grid: Grid, step: number, source: (x: number, z: number) => number): Generator<void, Float32Array, void> {
  const { half, cellSize } = grid;
  const verts = grid.cells / step + 1;
  const values = new Float32Array(verts * verts);
  let i = 0;
  for (let lz = 0; lz < verts; lz++) {
    const z = lz * step * cellSize - half;
    for (let lx = 0; lx < verts; lx++) values[i++] = source(lx * step * cellSize - half, z);
    if ((lz & 3) === 3) yield;
  }
  return values;
}

/** Gives any grid vertex its value on the flat lattice triangle it falls in. */
export function latticeLookup(grid: Grid, values: Float32Array, step: number): (ix: number, iz: number) => number {
  const cells = grid.cells / step;
  const verts = cells + 1;
  return (ix, iz) => {
    const lx = Math.min((ix / step) | 0, cells - 1);
    const lz = Math.min((iz / step) | 0, cells - 1);
    const fx = ix / step - lx;
    const fz = iz / step - lz;
    const index = lz * verts + lx;
    const v10 = values[index + 1];
    const v01 = values[index + verts];
    // Same diagonal as the grid cells (and Rapier): from (x0, z1) to (x1, z0).
    if (fx + fz <= 1) {
      const v00 = values[index];
      return v00 + (v10 - v00) * fx + (v01 - v00) * fz;
    }
    const v11 = values[index + verts + 1];
    return v11 + (v01 - v11) * (1 - fx) + (v10 - v11) * (1 - fz);
  };
}

/** Distance from (x, z) to the edge of the nearest zone disc; negative inside one. */
export function distanceOutside(zones: readonly Disc[]): (x: number, z: number) => number {
  return (x, z) => {
    let nearest = Infinity;
    for (const zone of zones) {
      const dx = x - zone.x;
      const dz = z - zone.z;
      const reach = nearest + zone.radius;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
      nearest = Math.min(nearest, Math.hypot(dx, dz) - zone.radius);
    }
    return nearest;
  };
}

function* digCraters(
  heights: Float32Array,
  floor: Float32Array,
  rim: Float32Array,
  craters: readonly Crater[],
  shapeNoise: Noise2D,
  grid: Grid,
): Generator<void, void, void> {
  const { verts, half, cellSize } = grid;
  let dug = 0;
  for (const crater of craters) {
    if ((++dug & 3) === 0) yield;
    // The outline wobbles by up to 8 %, so the splat has to reach that much further.
    const reach = crater.radius * CRATER_REACH * 1.08;
    const ix0 = Math.max(0, Math.ceil((crater.x - reach + half) / cellSize));
    const ix1 = Math.min(verts - 1, Math.floor((crater.x + reach + half) / cellSize));
    const iz0 = Math.max(0, Math.ceil((crater.z - reach + half) / cellSize));
    const iz1 = Math.min(verts - 1, Math.floor((crater.z + reach + half) / cellSize));
    for (let iz = iz0; iz <= iz1; iz++) {
      const dz = iz * cellSize - half - crater.z;
      for (let ix = ix0; ix <= ix1; ix++) {
        const dx = ix * cellSize - half - crater.x;
        const distance = Math.hypot(dx, dz);
        if (distance >= reach) continue;
        // Noise looked up by direction (not position) keeps the lip a closed, lumpy ring.
        const inv = distance > 1e-6 ? 1.3 / distance : 0;
        const wobble = 1 + 0.08 * shapeNoise(crater.x + dx * inv, crater.z + dz * inv);
        const t = distance / (crater.radius * wobble);
        if (t >= CRATER_REACH) continue;
        const index = iz * verts + ix;
        heights[index] += craterProfile(crater, t);
        if (t < 1) {
          floor[index] = Math.max(floor[index], 1 - t * t);
          rim[index] = Math.max(rim[index], t * t * t * t);
        } else {
          rim[index] = Math.max(rim[index], 1 - smoothstep(1, 1.9, t));
        }
      }
    }
  }
}

/** The grid vertices a bowl touched: inclusive. */
export interface BowlWindow {
  ix0: number;
  iz0: number;
  ix1: number;
  iz1: number;
}

/** The grid vertices a fresh bowl can reach (its reach, and the most its lip stands out), written to `out`. */
export function bowlWindow(bowl: Readonly<Crater>, grid: Grid, out: BowlWindow): BowlWindow {
  const { verts, half, cellSize } = grid;
  const reach = bowl.radius * CRATER_REACH * (1 + FRESH.wobble);
  out.ix0 = Math.max(0, Math.ceil((bowl.x - reach + half) / cellSize));
  out.ix1 = Math.min(verts - 1, Math.floor((bowl.x + reach + half) / cellSize));
  out.iz0 = Math.max(0, Math.ceil((bowl.z - reach + half) / cellSize));
  out.iz1 = Math.min(verts - 1, Math.floor((bowl.z + reach + half) / cellSize));
  return out;
}

/**
 * How far out of a fresh bowl a point lies, in the bowl's radii (1 on its lip), `dx` and `dz`
 * metres from its centre: the lip stands in and out by FRESH.wobble on three lobes, turned by
 * the bowl's own place, so that it is the same bowl whenever it is dug.
 */
export function bowlT(bowl: Readonly<Crater>, dx: number, dz: number): number {
  return Math.hypot(dx, dz) / (bowl.radius * (1 + FRESH.wobble * Math.sin(3 * Math.atan2(dz, dx) + (bowl.x * 0.37 + bowl.z * 0.61))));
}

/**
 * Dig one fresh bowl (contract/meteors.ts) into `heights`, in the field's own space: the
 * profile of the seeded craters with a lip that wobbles (`bowlT`). `sign` -1 takes it out
 * again (a dig that failed). Writes the window it touched to `out`.
 */
export function digBowl(heights: Float32Array, bowl: Readonly<Crater>, grid: Grid, sign: 1 | -1, out: BowlWindow): BowlWindow {
  const { verts, half, cellSize } = grid;
  bowlWindow(bowl, grid, out);
  for (let iz = out.iz0; iz <= out.iz1; iz++) {
    const dz = iz * cellSize - half - bowl.z;
    for (let ix = out.ix0; ix <= out.ix1; ix++) {
      const t = bowlT(bowl, ix * cellSize - half - bowl.x, dz);
      if (t < CRATER_REACH) heights[iz * verts + ix] += sign * craterProfile(bowl, t);
    }
  }
  return out;
}

/**
 * `values` along a road with everything short ironed out. Along a loop, whose last sample is
 * its first again, the window runs on round the seam, so the loop has no kink there.
 */
function ironed(values: Float32Array, closed = false): Float32Array {
  const count = values.length;
  if (closed && count > 2) {
    const ring = count - 1;
    const reach = Math.min(ROAD_GRADE_WINDOW, (ring - 1) >> 1);
    let profile: Float32Array = values;
    let scratch: Float32Array = new Float32Array(count);
    for (let pass = 0; pass < 2; pass++) {
      for (let p = 0; p < ring; p++) {
        let sum = 0;
        for (let q = p - reach; q <= p + reach; q++) sum += profile[((q % ring) + ring) % ring];
        scratch[p] = sum / (2 * reach + 1);
      }
      scratch[ring] = scratch[0];
      const swap = profile;
      profile = scratch;
      scratch = swap;
    }
    return profile;
  }
  let profile: Float32Array = values;
  // Samples are about a metre apart, so the window is in samples. Two box passes make a
  // triangular kernel: no kinks where the window slides past a bump.
  let scratch: Float32Array = new Float32Array(count);
  for (let pass = 0; pass < 2; pass++) {
    for (let p = 0; p < count; p++) {
      let sum = 0;
      let samples = 0;
      const from = Math.max(0, p - ROAD_GRADE_WINDOW);
      const to = Math.min(count - 1, p + ROAD_GRADE_WINDOW);
      for (let q = from; q <= to; q++) {
        sum += profile[q];
        samples++;
      }
      scratch[p] = sum / samples;
    }
    const swap = profile;
    profile = scratch;
    scratch = swap;
  }
  return profile;
}

/**
 * Height along a road's centre-line: the ground it crosses with everything short ironed
 * out, easing down to the level of the zone discs as it nears them.
 *
 * The swells of the plain and the landforms are ironed apart. The plain may dip sharply at
 * the edge of a disc, so its share comes down over ROAD_RAMP. A landform is already level at
 * a disc, and a ramp that starts a few metres from one must keep its slope: that share is
 * only held to the landforms' own, short, fade.
 */
function roadProfile(
  path: RoadLine,
  outside: (x: number, z: number) => number,
  plainAt: (x: number, z: number) => number,
  relief: Relief | null,
): Float32Array {
  const points = path.points;
  const count = points.length;
  const sampled = new Float32Array(count);
  for (let p = 0; p < count; p++) sampled[p] = plainAt(points[p][0], points[p][1]);
  const profile = ironed(sampled, path.closed);
  for (let p = 0; p < count; p++) {
    profile[p] *= smoothstep(ZONE_FLAT_MARGIN, ZONE_FLAT_MARGIN + ROAD_RAMP, outside(points[p][0], points[p][1]));
  }
  if (relief) {
    const shaped = new Float32Array(count);
    for (let p = 0; p < count; p++) shaped[p] = relief.height(points[p][0], points[p][1]);
    const lifted = ironed(shaped, path.closed);
    for (let p = 0; p < count; p++) {
      profile[p] += lifted[p] * smoothstep(ZONE_FLAT_MARGIN, ZONE_FLAT_MARGIN + ZONE_BLEND, outside(points[p][0], points[p][1]));
    }
  }
  return profile;
}

/** A road centre-line as the terrain grades and paints it: the shared path, plus any fork stubs. */
interface RoadLine {
  width: number;
  length: number;
  points: readonly (readonly [number, number])[];
  /** Ends of this road that lie on another road: which end, and where along that road's shared path. */
  forks: readonly { atEnd: boolean; road: number; segment: number; t: number }[];
  /** Points added in front of the shared path (0 or 1): the offset from its indices to `points`. */
  lead: number;
  /** A loop: its last point is its first again, and it has no ends to fork from. */
  closed: boolean;
}

/**
 * The roads with their forks closed. A road that starts or ends on another road is drawn
 * from wherever its last control point happens to lie inside that road's width; here it
 * is carried on to the other road's centre-line, so the two meet as one clean junction
 * instead of a round stub poking into a kerb.
 */
function closeForks(paths: readonly RoadPath[], outside: (x: number, z: number) => number): RoadLine[] {
  return paths.map((path, road) => {
    const points: (readonly [number, number])[] = path.points.slice();
    const forks: { atEnd: boolean; road: number; segment: number; t: number }[] = [];
    let length = path.length;
    let lead = 0;
    if (path.closed) return { width: path.width, length, points, forks, lead, closed: true };
    for (const atEnd of [false, true]) {
      const [x, z] = atEnd ? path.points[path.points.length - 1] : path.points[0];
      if (outside(x, z) <= ZONE_FLAT_MARGIN) continue;
      let nearest = Infinity;
      let fork = -1;
      let segment = 0;
      let along = 0;
      let meetX = 0;
      let meetZ = 0;
      for (let o = 0; o < paths.length; o++) {
        if (o === road) continue;
        const other = paths[o];
        const within = (path.width + other.width) / 2;
        for (let s = 0; s < other.points.length - 1; s++) {
          const [ax, az] = other.points[s];
          const abx = other.points[s + 1][0] - ax;
          const abz = other.points[s + 1][1] - az;
          const lengthSq = abx * abx + abz * abz;
          const t = lengthSq > 0 ? clamp01(((x - ax) * abx + (z - az) * abz) / lengthSq) : 0;
          const distance = Math.hypot(x - (ax + abx * t), z - (az + abz * t));
          if (distance >= within || distance >= nearest) continue;
          nearest = distance;
          fork = o;
          segment = s;
          along = t;
          meetX = ax + abx * t;
          meetZ = az + abz * t;
        }
      }
      if (fork < 0) continue;
      forks.push({ atEnd, road: fork, segment, t: along });
      // Nothing to add when the end is as good as on the centre-line already.
      if (nearest < 0.25) continue;
      length += nearest;
      if (atEnd) {
        points.push([meetX, meetZ]);
      } else {
        points.unshift([meetX, meetZ]);
        lead = 1;
      }
    }
    return { width: path.width, length, points, forks, lead, closed: false };
  });
}

/**
 * Where a road starts or ends on another road, the two were smoothed separately and would
 * meet at different heights: a lip across the fork. The joining road is shifted to the other
 * road's height at the join, and the shift fades out along its length.
 */
function joinForks(lines: readonly RoadLine[], profiles: Float32Array[]): void {
  // All measured before any is applied, so the result does not depend on the order of the list.
  const shifts: { profile: Float32Array; spacing: number; atEnd: boolean; offset: number }[] = [];
  lines.forEach((line, road) => {
    const profile = profiles[road];
    for (const fork of line.forks) {
      const other = profiles[fork.road];
      const at = fork.segment + lines[fork.road].lead;
      const height = other[at] + (other[at + 1] - other[at]) * fork.t;
      shifts.push({
        profile,
        spacing: line.length / (profile.length - 1),
        atEnd: fork.atEnd,
        offset: height - profile[fork.atEnd ? profile.length - 1 : 0],
      });
    }
  });
  for (const { profile, spacing, atEnd, offset } of shifts) {
    for (let p = 0; p < profile.length; p++) {
      const along = (atEnd ? profile.length - 1 - p : p) * spacing;
      if (along < FORK_BLEND) profile[p] += offset * (1 - smoothstep(0, FORK_BLEND, along));
    }
  }
}

/**
 * Press every road into the ground: level across its width, following the smoothed
 * profile along its length, with shoulders easing back into the regolith.
 *
 * Each 1 m road segment only visits the vertices in its own bounding box, so the cost
 * is a few hundred small splats instead of (vertices × segments) distance tests.
 */
function* gradeRoads(
  heights: Float32Array,
  grid: Grid,
  lines: readonly RoadLine[],
  outside: (x: number, z: number) => number,
  plainAt: (x: number, z: number) => number,
  relief: Relief | null,
): Generator<void, void, void> {
  const { verts, half, cellSize } = grid;
  const count = heights.length;
  const influence = ROAD_FLAT_MARGIN + ROAD_SHOULDER;
  const profiles: Float32Array[] = [];
  for (const line of lines) {
    profiles.push(roadProfile(line, outside, plainAt, relief));
    yield;
  }
  joinForks(lines, profiles);

  // Across all roads: distance past the nearest painted edge, and the weighted heights wanted.
  const beyondEdge = new Float32Array(count).fill(Infinity);
  const weightSum = new Float32Array(count);
  const targetSum = new Float32Array(count);
  // For the road in hand: the same distance, the height at its nearest point, the vertices it reached.
  const roadEdge = new Float32Array(count).fill(Infinity);
  const roadTarget = new Float32Array(count);
  const reached = new Int32Array(count);
  yield;

  for (let road = 0; road < lines.length; road++) {
    const path = lines[road];
    const halfWidth = path.width / 2;
    const reach = halfWidth + influence;
    const profile = profiles[road];
    const points = path.points;
    let reachedCount = 0;
    for (let s = 0; s < points.length - 1; s++) {
      // A long road (a loop round a whole world) is too much for one piece of work.
      if ((s & 63) === 63) yield;
      const ax = points[s][0];
      const az = points[s][1];
      const abx = points[s + 1][0] - ax;
      const abz = points[s + 1][1] - az;
      const lengthSq = abx * abx + abz * abz;
      const ix0 = Math.max(0, Math.ceil((Math.min(ax, ax + abx) - reach + half) / cellSize));
      const ix1 = Math.min(verts - 1, Math.floor((Math.max(ax, ax + abx) + reach + half) / cellSize));
      const iz0 = Math.max(0, Math.ceil((Math.min(az, az + abz) - reach + half) / cellSize));
      const iz1 = Math.min(verts - 1, Math.floor((Math.max(az, az + abz) + reach + half) / cellSize));
      for (let iz = iz0; iz <= iz1; iz++) {
        const z = iz * cellSize - half;
        for (let ix = ix0; ix <= ix1; ix++) {
          const x = ix * cellSize - half;
          const t = lengthSq > 0 ? clamp01(((x - ax) * abx + (z - az) * abz) / lengthSq) : 0;
          const distance = Math.hypot(x - (ax + abx * t), z - (az + abz * t)) - halfWidth;
          if (distance >= influence) continue;
          const index = iz * verts + ix;
          if (roadEdge[index] === Infinity) reached[reachedCount++] = index;
          if (distance < roadEdge[index]) {
            roadEdge[index] = distance;
            roadTarget[index] = profile[s] + (profile[s + 1] - profile[s]) * t;
          }
        }
      }
    }
    // Where two roads are in reach (a fork) the ground takes a blend of what each wants,
    // leaning hard towards the nearer one: no step where "the nearer road" changes over.
    for (let r = 0; r < reachedCount; r++) {
      const index = reached[r];
      const distance = roadEdge[index];
      const closeness = 1 - Math.max(0, distance) / influence;
      const weight = closeness * closeness * closeness;
      weightSum[index] += weight;
      targetSum[index] += weight * roadTarget[index];
      if (distance < beyondEdge[index]) beyondEdge[index] = distance;
      roadEdge[index] = Infinity;
    }
    yield;
  }

  for (let index = 0; index < count; index++) {
    if ((index & 32767) === 32767) yield;
    if (beyondEdge[index] >= influence) continue;
    // A road that meets a disc at a slant has shoulder vertices on the disc whose nearest
    // centre-line point is still a little way out; the disc stays exactly level regardless.
    const x = (index % verts) * cellSize - half;
    const z = Math.floor(index / verts) * cellSize - half;
    if (outside(x, z) <= ZONE_FLAT_MARGIN) continue;
    // A road that runs out to a lip ends there: the face below it is not a shoulder.
    if (relief && relief.ungraded(x, z)) continue;
    const weight = 1 - smoothstep(ROAD_FLAT_MARGIN, influence, beyondEdge[index]);
    heights[index] += (targetSum[index] / weightSum[index] - heights[index]) * weight;
  }
}

function levelZones(heights: Float32Array, grid: Grid, zones: readonly Disc[]): void {
  const { verts, half, cellSize } = grid;
  for (const zone of zones) {
    const reach = zone.radius + ZONE_FLAT_MARGIN + ZONE_BLEND;
    const ix0 = Math.max(0, Math.ceil((zone.x - reach + half) / cellSize));
    const ix1 = Math.min(verts - 1, Math.floor((zone.x + reach + half) / cellSize));
    const iz0 = Math.max(0, Math.ceil((zone.z - reach + half) / cellSize));
    const iz1 = Math.min(verts - 1, Math.floor((zone.z + reach + half) / cellSize));
    for (let iz = iz0; iz <= iz1; iz++) {
      const dz = iz * cellSize - half - zone.z;
      for (let ix = ix0; ix <= ix1; ix++) {
        const dx = ix * cellSize - half - zone.x;
        const outside = Math.hypot(dx, dz) - zone.radius;
        if (outside >= ZONE_FLAT_MARGIN + ZONE_BLEND) continue;
        const keep = smoothstep(ZONE_FLAT_MARGIN, ZONE_FLAT_MARGIN + ZONE_BLEND, outside);
        // `keep` is exactly 0 on the disc; the explicit 0 avoids leaving a -0 or a denormal behind.
        heights[iz * verts + ix] = keep > 0 ? heights[iz * verts + ix] * keep : 0;
      }
    }
  }
}

/**
 * Hollow out the basins (BASINS in config): a floor, then a straight ramp up to the level ground of
 * the zone around it, eased at both ends so there is no crease to catch a wheel on.
 */
function digBasins(heights: Float32Array, grid: Grid, basins: readonly Basin[], bedNoise: Noise2D): void {
  const { verts, half, cellSize } = grid;
  for (const basin of basins) {
    const cx = basin.x;
    const cz = basin.z;
    const ix0 = Math.max(0, Math.ceil((cx - basin.radius + half) / cellSize));
    const ix1 = Math.min(verts - 1, Math.floor((cx + basin.radius + half) / cellSize));
    const iz0 = Math.max(0, Math.ceil((cz - basin.radius + half) / cellSize));
    const iz1 = Math.min(verts - 1, Math.floor((cz + basin.radius + half) / cellSize));
    for (let iz = iz0; iz <= iz1; iz++) {
      const z = iz * cellSize - half;
      for (let ix = ix0; ix <= ix1; ix++) {
        const x = ix * cellSize - half;
        const distance = Math.hypot(x - cx, z - cz);
        if (distance >= basin.radius) continue;
        const down = 1 - smoothstep(basin.floorRadius, basin.radius, distance);
        const bed = 1 - smoothstep(basin.floorRadius - BED_RELIEF_REACH, basin.floorRadius + BED_RELIEF_REACH, distance);
        const relief = bed > 0 ? bed * BED_RELIEF * fbm(bedNoise, x / BED_RELIEF_SCALE, z / BED_RELIEF_SCALE, 2) : 0;
        heights[iz * verts + ix] -= basin.depth * down - relief;
      }
    }
  }
}

/**
 * The wall of the world: a rock face too abrupt for the rover to ride up (see WALL_STEP),
 * rolling over into a crest with jagged ridges, or level tables, stacked on top further out.
 */
function* raiseRim(heights: Float32Array, mountain: Float32Array, grid: Grid, spec: FieldSpec, style: WallRim): Generator<void, void, void> {
  const { half, cellSize } = grid;
  const seed = spec.seed;
  const ringNoise = createNoise2D(seed + 3);
  const peakNoise = createNoise2D(seed + 4);
  const gullyNoise = createNoise2D(seed + 7);
  const chipRandom = createRandom(seed + 5);
  const unit = buttressUnit(grid);
  const buttress = createZigzag(createRandom(seed + 8), unit, half * Math.SQRT2, -2, 2);
  const footFold = createZigzag(createRandom(seed + 9), unit / 2, half * Math.SQRT2, 0, FOOT_FOLD_UNITS);
  const radius = spec.radius;

  // Unit vector on the ground towards the middle of the saddle (north is -Z), and the cosines of its angles.
  const saddle = style.saddle;
  const saddleBearing = saddle ? (saddle.bearing * Math.PI) / 180 : 0;
  const saddleX = Math.sin(saddleBearing);
  const saddleZ = -Math.cos(saddleBearing);
  const saddleInner = saddle ? Math.cos((saddle.halfWidth * Math.PI) / 180) : 1;
  const saddleOuter = saddle ? Math.cos(((saddle.halfWidth + saddle.shoulder) * Math.PI) / 180) : 1;
  // The same for each zone near the wall: its direction, the cosines of its dip's angles, its depth.
  const backdrops: { x: number; z: number; inner: number; outer: number; depth: number }[] = [];
  for (const zone of spec.zones) {
    const distance = Math.hypot(zone.x, zone.z);
    const gap = radius - distance - zone.radius;
    const depth = (style.stature - BACKDROP_STATURE) * (1 - smoothstep(BACKDROP_NEAR, BACKDROP_REACH, gap));
    if (depth <= 0) continue;
    const halfWidth = Math.asin(zone.radius / distance);
    backdrops.push({
      x: zone.x / distance,
      z: zone.z / distance,
      inner: Math.cos(halfWidth),
      outer: Math.cos(halfWidth + (BACKDROP_SHOULDER * Math.PI) / 180),
      depth,
    });
  }

  const step = RIM_FACETS[0][1];
  const cells = grid.cells / step;
  const verts = cells + 1;
  const spacing = step * cellSize;
  const rise = new Float32Array(verts * verts);
  const facet = new Uint8Array(verts * verts);
  /**
   * A lattice point only rises if it is more than one lattice diagonal past the radius:
   * every point it shares a triangle with is then outside the radius too, so no facet can
   * tilt up from inside the drivable area.
   */
  const foot = radius + spacing * Math.SQRT2;

  let i = 0;
  for (let lz = 0; lz < verts; lz++) {
    if ((lz & 1) === 1) yield;
    const z = lz * spacing - half;
    for (let lx = 0; lx < verts; lx++, i++) {
      const x = lx * spacing - half;
      // Drawn for every point, in or out, so the sequence never depends on the shape.
      const chip = (chipRandom() - 0.5) * style.chip;
      const distance = Math.hypot(x, z);
      if (distance <= foot || distance >= spec.rimEnd) continue;

      // Where the wall would face along the split diagonal, a zigzag of slope ±1 along the
      // main diagonal turns it into faces that look straight along x or z. The foot can
      // only afford a shallow one (it must stay clear of the recall radius); higher up
      // the big folds take over.
      const cx = x / distance;
      const cz = z / distance;
      const diagonal = smoothstep(0.6, 0.92, Math.abs(cx - cz) * Math.SQRT1_2);
      const along = (x + z) * Math.SQRT1_2;
      const setback = diagonal * footFold(along);
      const past = distance - foot - setback;
      if (past <= 0) continue;
      for (const [from, size] of RIM_FACETS) if (past >= from) facet[i] = size;

      // Spurs and gullies: the face is pushed in or out by shifting "how far up the wall
      // are we" — with the buttress folds, or with plain noise where the diagonal is not
      // an issue. Both fade in above the foot, which therefore stays where it is.
      const carve = smoothstep(0, 12, past);
      const shift =
        setback +
        diagonal * buttress(along) +
        (1 - diagonal) * GULLY_DEPTH * fbm(gullyNoise, x / 30, z / 30, 2, 2.1, 0.45);
      const climb = Math.max(0, past + carve * shift);

      let lowered = saddle ? (style.stature - saddle.stature) * smoothstep(saddleOuter, saddleInner, cx * saddleX + cz * saddleZ) : 0;
      for (const backdrop of backdrops) {
        const dip = smoothstep(backdrop.outer, backdrop.inner, cx * backdrop.x + cz * backdrop.z);
        lowered = Math.max(lowered, backdrop.depth * dip);
      }
      const stature = style.stature - lowered;
      // Sampling on a circle makes the crest vary with direction only, and wrap seamlessly.
      let swell = ringNoise(cx * 3.1 - 7, cz * 3.1 + 19);
      // Tableland keeps to a few set heights: stretches of level skyline with a step between them.
      if (style.table > 0) swell = Math.round(swell * 1.5) / 1.5;
      const crest = Math.max(CREST_BASE + (30 + 7 * swell) * stature, WALL_STEP + CREST_MARGIN);
      // Straight up the face, then rolling over into the crest without a hard edge.
      const u = (climb * WALL_SLOPE) / (crest - WALL_STEP);
      const shape = u < 0.75 ? u : 0.75 + 0.25 * (1 - Math.exp((0.75 - u) * 4));
      const wall = WALL_STEP + (crest - WALL_STEP) * shape;
      const ridges = smoothstep(8, 30, climb) * (24 + 14 * smoothstep(26, 48, climb)) * stature * style.ridges;
      let lift = wall + ridges * ridged(peakNoise, x / 88, z / 88, 3) + chip * carve;
      if (style.table > 0) {
        // Which stretch of the range stands how tall changes slowly along it; where each
        // table starts wanders, so their cliffs are not rings around the world.
        const tall = peakNoise(x / 85 + 40, z / 85 - 23);
        const back = TABLE_BACK + 5 * fbm(gullyNoise, x / 47 + 31, z / 47 - 12, 2);
        if (tall > -0.3) lift += style.table * smoothstep(back, back + TABLE_RUN, climb);
        if (tall > 0.25) lift += style.table * smoothstep(back + TABLE_APART, back + TABLE_APART + TABLE_RUN, climb);
      }
      rise[i] = lift * (1 - smoothstep(spec.rimFadeStart + 6, spec.rimEnd, distance));
    }
  }

  // Merge small facets into big ones, coarsest first: a lattice point that wants a bigger
  // facet than its own level takes the value its coarser triangle already has there, which
  // makes the triangles around it coplanar. The ground under the range is merged with it
  // (the heights are summed for the merge and parted again after), so a big facet is one
  // true plane and the surface can draw it as a single triangle.
  yield;
  const ground = new Float32Array(verts * verts);
  for (let lz = 0, g = 0; lz < verts; lz++) {
    for (let lx = 0; lx < verts; lx++, g++) {
      ground[g] = heights[lz * step * grid.verts + lx * step];
      rise[g] += ground[g];
    }
  }
  const coarsest = RIM_FACETS[RIM_FACETS.length - 1][1];
  for (let span = coarsest / step; span >= 2; span /= 2) {
    const h = span / 2;
    for (let lz = 0; lz < verts; lz += h) {
      const oddZ = ((lz / h) & 1) === 1;
      for (let lx = 0; lx < verts; lx += h) {
        const oddX = ((lx / h) & 1) === 1;
        const index = lz * verts + lx;
        if ((!oddX && !oddZ) || facet[index] < span * step) continue;
        const across = h;
        const along = h * verts;
        if (oddX && oddZ) rise[index] = (rise[index + across - along] + rise[index - across + along]) / 2;
        else if (oddX) rise[index] = (rise[index - across] + rise[index + across]) / 2;
        else rise[index] = (rise[index - along] + rise[index + along]) / 2;
      }
    }
  }

  for (let g = 0; g < rise.length; g++) rise[g] -= ground[g];
  yield;

  const facets = latticeLookup(grid, rise, step);
  for (let iz = 0; iz < grid.verts; iz++) {
    if ((iz & 31) === 31) yield;
    for (let ix = 0; ix < grid.verts; ix++) {
      const lift = facets(ix, iz);
      if (lift <= 0) continue;
      const index = iz * grid.verts + ix;
      heights[index] += lift;
      mountain[index] = smoothstep(0, DUST_SKIRT, lift);
    }
  }
}

/**
 * The edge of a small planet (contract/edge.ts). The world ends in its own curve, but the
 * curve is in the picture, not in the ground: past the drivable radius the ground is brought
 * level. Whatever relief is there (swells, the skirt of a crater, the blend of a disc, the end
 * of a landform) dies away between `EDGE.blendFrom` (a few metres INSIDE the radius) and
 * `EDGE.level` metres past it, and from there to the edge of the grid every vertex stands at
 * exactly 0, at every bearing. So the ground under the rover is the same ground wherever it is
 * out there, and there is nothing to launch it.
 *
 * The blend is long and starts inside the radius on purpose (see EDGE.blendFrom): the last
 * metres of the plain lose some of their relief to it, and nothing else inside the radius is
 * touched. What stands there is stood on the ground as this leaves it. Nothing here draws from
 * a seeded stream.
 *
 * Nothing here stops the rover either: it drives on and is carried round (the rover's limits).
 */
function* levelEdge(heights: Float32Array, grid: Grid, radius: number): Generator<void, void, void> {
  const { verts, half, cellSize } = grid;
  const from = radius + EDGE.blendFrom;
  const fromSq = from < 0 ? -1 : from * from;
  const levelSq = (radius + EDGE.level) ** 2;
  for (let iz = 0; iz < verts; iz++) {
    if ((iz & 31) === 31) yield;
    const z = iz * cellSize - half;
    for (let ix = 0; ix < verts; ix++) {
      // Only the narrow blend around the rim needs an actual distance.
      const x = ix * cellSize - half;
      const distanceSq = x * x + z * z;
      if (distanceSq <= fromSq) continue;
      const keep = distanceSq < levelSq ? 1 - edgeLevel(Math.hypot(x, z) - radius) : 0;
      // As on a disc: the explicit 0 leaves no -0 and no denormal behind. Level means level.
      const index = iz * verts + ix;
      heights[index] = keep > 0 ? heights[index] * keep : 0;
    }
  }
}

/**
 * The edge of an island: past the top of its beach the ground comes down to the sea level at
 * the waterline and on to a level bed, which runs to the edge of the grid. The waterline
 * wanders with the bearing, in bays and headlands. Nothing here stops the rover: the water
 * and the recall radius do.
 */
function* lowerShore(
  heights: Float32Array,
  kinds: Uint8Array,
  tints: FieldTint[],
  grid: Grid,
  spec: FieldSpec,
  shore: ShoreRim,
): Generator<void, void, void> {
  const { verts, half, cellSize } = grid;
  const count = verts * verts;
  const coastNoise = createNoise2D(spec.seed + 3);
  // Sampled on a circle, so the coast varies with direction only and closes on itself.
  const waterline = new Float32Array(SHORE_BEARINGS + 1);
  for (let b = 0; b < SHORE_BEARINGS; b++) {
    const angle = (b / SHORE_BEARINGS) * Math.PI * 2;
    const cx = Math.cos(angle);
    const cz = Math.sin(angle);
    const wander = 0.75 * coastNoise(cx * 1.3 - 7, cz * 1.3 + 19) + 0.25 * coastNoise(cx * 3.4 + 11, cz * 3.4 - 5);
    waterline[b] = shore.coast + shore.wander * Math.min(1, Math.max(-1, wander * 1.4));
  }
  waterline[SHORE_BEARINGS] = waterline[0];
  const beachRun = Math.max(shore.beachRun, 1);
  const bedRun = Math.max(shore.bedRun, 1);
  const nearest = shore.coast - shore.wander - beachRun;
  const sand = new Float32Array(count);
  const bed = new Float32Array(count);
  const sandKind = NAMED_KINDS.indexOf('sand') + 1;
  yield;

  for (let iz = 0; iz < verts; iz++) {
    if ((iz & 7) === 7) yield;
    const z = iz * cellSize - half;
    for (let ix = 0; ix < verts; ix++) {
      const x = ix * cellSize - half;
      const distance = Math.hypot(x, z);
      if (distance <= nearest) continue;
      const turn = (Math.atan2(z, x) / (Math.PI * 2) + 1) % 1;
      const at = turn * SHORE_BEARINGS;
      const b = Math.min(at | 0, SHORE_BEARINGS - 1);
      const line = waterline[b] + (waterline[b + 1] - waterline[b]) * (at - b);
      const down = (distance - (line - beachRun)) / beachRun;
      if (down <= 0) continue;
      const index = iz * verts + ix;
      if (down < 1) {
        // The beach: the land's own shape dies away over its upper half as it slopes to the waterline.
        heights[index] = heights[index] * (1 - smoothstep(0, 0.6, down)) + shore.level * down;
      } else {
        const out = (distance - line) / bedRun;
        heights[index] = shore.level - shore.depth * smoothstep(0, 1, out);
        bed[index] = smoothstep(0.05, 0.7, out);
      }
      sand[index] = smoothstep(0, BEACH_SAND, down);
      if (down >= BEACH_SAND * 0.5) kinds[index] = sandKind;
    }
  }
  tints.push({ key: 'sand', crestLit: false, strength: BEACH_COVER, pattern: 0, weights: sand });
  tints.push({ key: 'bed', crestLit: false, strength: SEA_BED_COVER, pattern: 0, weights: bed });
}

/** True if every sample between `from` and `to` lies within CHORD_TOLERANCE of the straight line joining them. */
function alongChord(points: readonly (readonly [number, number])[], from: number, to: number): boolean {
  const [ax, az] = points[from];
  const abx = points[to][0] - ax;
  const abz = points[to][1] - az;
  const length = Math.hypot(abx, abz);
  for (let p = from + 1; p < to; p++) {
    if (Math.abs((points[p][0] - ax) * abz - (points[p][1] - az) * abx) > CHORD_TOLERANCE * length) return false;
  }
  return true;
}

function* paintTrackMap(size: number, resolution: number, lines: readonly RoadLine[], relief: Relief | null): Generator<void, Uint8Array, void> {
  const texel = size / resolution;
  const half = size / 2;
  const map = new Uint8Array(resolution * resolution).fill(255);

  for (const path of lines) {
    yield;
    const halfWidth = path.width / 2;
    const reach = halfWidth * TRACK_RANGE;
    const points = path.points;
    const last = points.length - 1;
    let chords = 0;
    for (let s = 0, e = 1; s < last; s = e, e = s + 1) {
      if ((++chords & 15) === 0) yield;
      while (e < last && e - s < CHORD_SAMPLES && alongChord(points, s, e + 1)) e++;
      const ax = points[s][0];
      const az = points[s][1];
      const abx = points[e][0] - ax;
      const abz = points[e][1] - az;
      const lengthSq = abx * abx + abz * abz;
      // Texel centres sit at (index + 0.5) * texel - half.
      const c0 = Math.max(0, Math.floor((Math.min(ax, ax + abx) - reach + half) / texel));
      const c1 = Math.min(resolution - 1, Math.ceil((Math.max(ax, ax + abx) + reach + half) / texel));
      const r0 = Math.max(0, Math.floor((Math.min(az, az + abz) - reach + half) / texel));
      const r1 = Math.min(resolution - 1, Math.ceil((Math.max(az, az + abz) + reach + half) / texel));
      for (let row = r0; row <= r1; row++) {
        const z = (row + 0.5) * texel - half;
        for (let col = c0; col <= c1; col++) {
          const x = (col + 0.5) * texel - half;
          const t = lengthSq > 0 ? clamp01(((x - ax) * abx + (z - az) * abz) / lengthSq) : 0;
          const distance = Math.hypot(x - (ax + abx * t), z - (az + abz * t));
          const value = Math.round((distance / reach) * 255);
          const index = row * resolution + col;
          // The round end of a track that runs out to a lip would be painted down the face below it.
          if (value < map[index] && !(relief && relief.ungraded(x, z))) map[index] = value;
        }
      }
    }
  }
  return map;
}
