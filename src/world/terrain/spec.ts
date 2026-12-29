/**
 * What the terrain builds one field world from: its entry in WORLDS, turned into the shape of
 * its field and the look of its surface.
 *
 * A field is laid out around its own centre (see field.ts), so everything the world's data
 * declares in scene coordinates is moved there here. The roads are the shared sampled paths
 * (roads.ts) moved, not sampled again: the terrain, the map and the places agree on every
 * point of them. So are the fresh craters a ground keeps from earlier visits (fresh.ts): read
 * here, once a build, for a world whose data says `craters.fresh`.
 */
import { WORLD_LIST, type FieldWorldDef, type GroundPalette, type LandformDef } from '../../config';
import { roadPaths, sampleRoad, type RoadPath } from '../roads';
import { PLAIN_FACET, ZONE_FLAT_MARGIN, distanceOutside, type Disc, type FieldSpec } from './field';
import { readFresh } from './fresh';
import { buildRelief } from './landforms';

/** How one world's ground is painted. Positions are the field's own. */
export interface SurfaceLook {
  readonly palette: GroundPalette;
  /** Plated apron at the home landing site or under the world's ship. */
  readonly apron: Disc;
  /** The discs, for the pad shading. */
  readonly zones: readonly Disc[];
  /**
   * The basins, for the lake-bed shading: wet and dark below `waterLevel`, a pale beach above
   * it. A NEGATIVE radius turns the circle inside out: everything outside it is shaded, which
   * is how the sea round an island is drawn (`sea` is then set).
   */
  readonly basins: readonly { readonly x: number; readonly z: number; readonly radius: number; readonly waterLevel: number }[];
  /** The world ends in a shore: the beach and the bed take the colours of sand and of the sea bed. */
  readonly sea: boolean;
  /** Height at which the rock of the rim reaches the colour of its peaks. */
  readonly peakHeight: number;
  /** Seed of the albedo patches and the grain. */
  readonly seed: number;
  /** Strength of the slope relief, from dry scree to deep runoff channels. */
  readonly erosion: number;
  /**
   * Steep open ground (cliffs, canyon walls) is painted as rock in level layers, this strongly
   * (0 … 1). 0 leaves steep ground as dust, as on the moon, where only the rim is rock.
   */
  readonly strata: number;
  /** Named colours the landforms paint with (TerrainPaint.tints). */
  readonly tints: Readonly<Record<string, string>>;
  /** Colour of glowing ground, or null where nothing glows. */
  readonly glow: string | null;
  /** How many discs and basins the one terrain shader loops over (see `terrainSlots`). */
  readonly zoneSlots: number;
  readonly basinSlots: number;
}

export interface WorldSpec {
  readonly field: FieldSpec;
  readonly look: SurfaceLook;
  /** The landforms that are built, as declared (scene coordinates). */
  readonly landforms: readonly LandformDef[];
}

let slots: { readonly zones: number; readonly basins: number } | null = null;

/**
 * Every field world's ground is drawn by one shader program, so the lists the shader loops
 * over have one length for all of them: the longest any field world needs. Counted from the
 * worlds' data, which is all there from the start, so the answer (and with it the program)
 * does not depend on which worlds have been built or in what order. A shore takes one basin
 * entry for its sea. Worked out on first use, not when the module loads: the data of a world
 * of decks has neither list.
 */
export function terrainSlots(): { readonly zones: number; readonly basins: number } {
  if (!slots) {
    let zones = 1;
    let basins = 1;
    for (const world of WORLD_LIST) {
      if (world.surface !== 'field') continue;
      zones = Math.max(zones, world.zones.length);
      basins = Math.max(basins, world.basins.length + (world.rim.kind === 'shore' ? 1 : 0));
    }
    slots = { zones, basins };
  }
  return slots;
}

function moved(paths: readonly RoadPath[], cx: number, cz: number): readonly RoadPath[] {
  if (cx === 0 && cz === 0) return paths;
  return paths.map((path) => ({
    id: path.id,
    width: path.width,
    length: path.length,
    points: path.points.map(([x, z]): [number, number] => [x - cx, z - cz]),
    closed: path.closed,
  }));
}

export function worldSpec(world: FieldWorldDef): WorldSpec {
  const [cx, cz] = world.center;
  const zones: Disc[] = world.zones.map((zone) => ({ x: zone.center[0] - cx, z: zone.center[1] - cz, radius: zone.radius }));
  const roads = moved(roadPaths(world.id), cx, cz);
  const cellSize = world.size / world.cells;

  const relief = buildRelief({
    landforms: world.landforms,
    clear: world.clear,
    center: world.center,
    radius: world.radius,
    roads: world.roads,
    paths: roads,
    outside: distanceOutside(zones),
    discMargin: ZONE_FLAT_MARGIN,
    seed: world.seed,
    facet: PLAIN_FACET * cellSize,
    half: world.size / 2,
  });

  // A crater field laid out against an earlier layout keeps its bowls where they were (see CraterFieldDef.founding).
  const first = world.craters.founding;
  const founding = first
    ? {
        discs: first.discs.map(([x, z, radius]) => ({ x: x - cx, z: z - cz, radius })),
        roads: moved(first.roads.map((road) => sampleRoad(road, 1)), cx, cz),
      }
    : undefined;

  const basins = world.basins.map((basin) => ({
    x: basin.center[0] - cx,
    z: basin.center[1] - cz,
    radius: basin.radius,
    waterLevel: basin.waterLevel,
  }));
  const rim = world.rim;
  // The sea: everything outside the circle the beaches start beyond.
  if (rim.kind === 'shore') basins.push({ x: 0, z: 0, radius: -(rim.coast - rim.wander - rim.beachRun), waterLevel: rim.level });
  const counts = terrainSlots();

  return {
    field: {
      cells: world.cells,
      size: world.size,
      radius: world.radius,
      rimFadeStart: world.rimFadeStart,
      rimEnd: world.rimEnd,
      seed: world.seed,
      zones,
      roads,
      basins: world.basins.map((basin) => ({
        x: basin.center[0] - cx,
        z: basin.center[1] - cz,
        radius: basin.radius,
        floorRadius: basin.floorRadius,
        depth: basin.depth,
      })),
      craters: { ...world.craters, founding },
      fresh: world.craters.fresh ? readFresh(world.id).map((c) => ({ x: c.x - cx, z: c.z - cz, radius: c.radius, depth: c.depth, rim: c.rim })) : [],
      relief,
      rim,
    },
    look: {
      palette: world.ground,
      apron: zones[world.zones.findIndex((zone) => zone.id === 'landing')] ??
        { x: world.pad.x - cx, z: world.pad.z - cz, radius: 12 },
      zones,
      basins,
      sea: rim.kind === 'shore',
      peakHeight: world.paint.peakHeight,
      seed: world.paint.seed,
      erosion: rim.kind === 'shore' ? 1 : world.sky.space.family === 'rock' && world.sky.space.air ? 0.9 : 0.52,
      strata: world.paint.strata,
      tints: world.paint.tints ?? {},
      glow: world.paint.glow ?? null,
      zoneSlots: counts.zones,
      basinSlots: counts.basins,
    },
    landforms: relief ? relief.built : [],
  };
}
