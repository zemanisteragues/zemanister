/**
 * What the terrain builds one world from: its entry in WORLDS, turned into the shape of its
 * field and the look of its surface.
 *
 * A field is laid out around its own centre (see field.ts), so everything the config declares
 * in scene coordinates is moved there here. The roads are the shared sampled paths (roads.ts)
 * moved, not sampled again: the terrain, the map and the places agree on every point of them.
 */
import { CONFIG, MOON_FOUNDING, type GroundPalette, type LandformDef, type WorldDef } from '../../config';
import type { WorldId } from '../../types';
import { roadPaths, sampleRoad, type RoadPath } from '../roads';
import { PLAIN_FACET, ZONE_FLAT_MARGIN, distanceOutside, type Disc, type FieldSpec, type RimStyle } from './field';
import { buildRelief } from './landforms';

/** How one world's ground is painted. Positions are the field's own. */
export interface SurfaceLook {
  readonly palette: GroundPalette;
  /** The discs and basins, for the pad and lake-bed shading. */
  readonly zones: readonly Disc[];
  readonly basins: readonly { readonly x: number; readonly z: number; readonly radius: number; readonly waterLevel: number }[];
  /** Height at which the rock of the rim reaches the colour of its peaks. */
  readonly peakHeight: number;
  /** Seed of the albedo patches and the grain. */
  readonly seed: number;
  /**
   * Steep open ground (cliffs, canyon walls) is painted as rock in level layers, this strongly
   * (0 … 1). 0 leaves steep ground as dust, as on the moon, where only the rim is rock.
   */
  readonly strata: number;
}

export interface WorldSpec {
  readonly field: FieldSpec;
  readonly look: SurfaceLook;
  /** The landforms that are built, as declared (scene coordinates). */
  readonly landforms: readonly LandformDef[];
}

const RIMS: Record<WorldId, RimStyle> = {
  // Jagged peaks. Under the home planet the range dips to a saddle, so the planet stands clear
  // of the rim on the drive north from the landing pad to Hangar Row: level for the planet's
  // own width as seen from the pad and from Hangar Row, then climbing back.
  moon: {
    stature: 0.45,
    ridges: 1,
    chip: 5,
    table: 0,
    saddle: { bearing: CONFIG.sky.planetBearing, halfWidth: 16, shoulder: 26, stature: 0.28 },
  },
  // Tableland: lower, flat-topped, in steps. Nothing in its sky needs a gap.
  mars: { stature: 0.3, ridges: 0.1, chip: 2.4, table: 4, saddle: null },
};

const LOOKS: Record<WorldId, { peakHeight: number; seed: number; strata: number }> = {
  moon: { peakHeight: 27, seed: 911, strata: 0 },
  mars: { peakHeight: 20, seed: 5309, strata: 0.3 },
};

function moved(paths: readonly RoadPath[], cx: number, cz: number): readonly RoadPath[] {
  if (cx === 0 && cz === 0) return paths;
  return paths.map((path) => ({
    id: path.id,
    width: path.width,
    length: path.length,
    points: path.points.map(([x, z]): [number, number] => [x - cx, z - cz]),
  }));
}

export function worldSpec(world: WorldDef): WorldSpec {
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

  // The moon's craters were laid out before the launch complex was built (see MOON_FOUNDING).
  const founding =
    world.id === 'moon'
      ? {
          discs: MOON_FOUNDING.discs.map(([x, z, radius]) => ({ x: x - cx, z: z - cz, radius })),
          roads: moved(MOON_FOUNDING.roads.map((road) => sampleRoad(road, 1)), cx, cz),
        }
      : undefined;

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
      relief,
      rim: RIMS[world.id],
    },
    look: {
      palette: world.ground,
      zones,
      basins: world.basins.map((basin) => ({
        x: basin.center[0] - cx,
        z: basin.center[1] - cz,
        radius: basin.radius,
        waterLevel: basin.waterLevel,
      })),
      ...LOOKS[world.id],
    },
    landforms: relief ? relief.built : [],
  };
}
