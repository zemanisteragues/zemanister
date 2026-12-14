/**
 * Whose ground is whose on Mars. The dressing has the open ground and the verges of the three
 * roads out of the base; everything else belongs to a place: the discs, the canyon and the
 * road through it, the mesa with its runway and the strip rovers land on beyond its lip, the
 * dune sea. The fence is that rule as a number: metres to the nearest ground that is somebody
 * else's, negative on it. Every figure comes from config (zones, roads, landforms, clear
 * strips); the margins are the ones the builders agreed on.
 *
 * `fenced` wraps a scatter `Site` so that the scatter's own layers (wayfinding, stones) treat
 * that ground the way they treat a zone disc, without knowing about it.
 */
import { WORLDS, type RoadDef } from '../../../config';
import { controlSample, roadPaths } from '../../roads';
import { ZONE_MARGIN, type Ground, type Site } from '../../scatter/shared';

/** The roads the dressing lights, studs and signs. The other roads of Mars are courses: their places dress them. */
export const DRESSED_ROADS: readonly string[] = ['base-canyon', 'base-mesa', 'base-dunes'];

/** Nothing of the dressing stands this close to a zone disc. */
const ZONE_KEEP = 8;
/** Either side of a canyon's road, from the road's start to the control point after the canyon's far mouth; and of the rest of that road. */
const CANYON_KEEP = 24;
const CANYON_ROAD_KEEP = 10;
/** Beyond the foot of a mesa's cliff: with High Table's 30 m top and 4 m cliff run, 48 m from its centre. */
const MESA_APRON = 14;
/** Either side of any other road that is a course (the runway up the mesa). */
const COURSE_KEEP = 12;
/** Round a strip that must stay bare (where rovers come down). */
const CLEAR_KEEP = 8;
/** Beyond the last ripple of a dune field: with the Dune Sea's 62 m radius, 66 m from its centre. */
const DUNE_APRON = 4;
/**
 * Lanes a place marks out across open ground, as offsets from the world's centre: High Table's
 * drive back from the landing strip round the mesa's west side to its foot. Kept bare this far
 * either side of the line.
 */
const LANES: readonly { id: string; from: readonly [number, number]; to: readonly [number, number]; half: number }[] = [
  { id: 'High Table way back', from: [78.5, -15.7], to: [89.5, 44], half: 4.5 },
];

/**
 * The scatter leaves a stone out when its nominal radius reaches bare ground, but a kit rock
 * of radius 1 has corners as far as 1.5 from its middle. For the largest boulder (2.3) that is
 * this much more, and the fence is not to be leant over.
 */
const OVERHANG = 1.2;

/** A line of points with the box round it, for a quick "nowhere near". */
interface Line {
  points: readonly (readonly [number, number])[];
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

function lineOf(points: readonly (readonly [number, number])[]): Line {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const [x, z] of points) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  return { points, x0, x1, z0, z1 };
}

function segmentDistanceSq(ax: number, az: number, bx: number, bz: number, x: number, z: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lengthSq = abx * abx + abz * abz;
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - ax) * abx + (z - az) * abz) / lengthSq)) : 0;
  const dx = x - (ax + abx * t);
  const dz = z - (az + abz * t);
  return dx * dx + dz * dz;
}

/** Distance from (x, z) to a line, or `limit` if it is further than that. */
function lineDistance(line: Line, x: number, z: number, limit: number): number {
  if (x < line.x0 - limit || x > line.x1 + limit || z < line.z0 - limit || z > line.z1 + limit) return limit;
  let best = limit * limit;
  const pts = line.points;
  if (pts.length === 1) best = Math.min(best, (x - pts[0][0]) ** 2 + (z - pts[0][1]) ** 2);
  for (let i = 0; i < pts.length - 1; i++) {
    const d = segmentDistanceSq(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], x, z);
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** One piece of ground that is not the dressing's, as "how far outside it is this point". */
export interface Keep {
  /** What it is, e.g. 'zone canyon + 8 m'. */
  id: string;
  /** Metres from (x, z) to its edge; negative inside. Capped far away, where it no longer matters. */
  gap(x: number, z: number): number;
}

export interface Fence {
  /** Every piece of ground the dressing keeps off. */
  readonly keeps: readonly Keep[];
  /** Metres from (x, z) to the nearest of them; negative on one. */
  gap(x: number, z: number): number;
  /** Metres from (x, z) to the nearest of the world's dry river beds; a large number where there is none. */
  bedGap(x: number, z: number): number;
}

/** Past this a keep stops being measured exactly: nothing asks for more room than this. */
const FAR = 90;

export function createFence(world: 'mars' = 'mars'): Fence {
  const def = WORLDS[world];
  const paths = roadPaths(world);
  const keeps: Keep[] = [];

  for (const zone of def.zones) {
    const reach = zone.radius + ZONE_KEEP;
    keeps.push({ id: `zone ${zone.id} + ${ZONE_KEEP} m`, gap: (x, z) => Math.hypot(x - zone.center[0], z - zone.center[1]) - reach });
  }

  /** The stretch of a road's centre-line between two of its control points, kept off by `keep` metres from its painted edge. */
  const corridor = (id: string, road: RoadDef, index: number, from: number, to: number, keep: number): void => {
    if (to <= from) return;
    const points = paths[index].points.slice(controlSample(road, from), controlSample(road, to) + 1);
    if (points.length === 0) return;
    const line = lineOf(points);
    const reach = keep + road.width / 2;
    keeps.push({ id, gap: (x, z) => lineDistance(line, x, z, reach + FAR) - reach });
  };

  const courses = new Set<string>();
  for (const landform of def.landforms) {
    if (landform.kind === 'canyon') {
      const index = def.roads.findIndex((road) => road.id === landform.road);
      if (index < 0) continue;
      const road = def.roads[index];
      const last = road.points.length - 1;
      const far = Math.min(landform.to + 1, last);
      courses.add(road.id);
      corridor(`${landform.id}: ${road.id} to its far mouth + ${CANYON_KEEP} m`, road, index, 0, far, CANYON_KEEP);
      corridor(`${road.id} beyond the canyon + ${CANYON_ROAD_KEEP} m`, road, index, far, last, CANYON_ROAD_KEEP);
    } else if (landform.kind === 'mesa') {
      const reach = landform.topRadius + landform.cliffRun + MESA_APRON;
      keeps.push({ id: `${landform.id} + ${reach} m from its centre`, gap: (x, z) => Math.hypot(x - landform.center[0], z - landform.center[1]) - reach });
    } else if (landform.kind === 'dunes') {
      const reach = landform.radius + DUNE_APRON;
      keeps.push({ id: `${landform.id} + ${reach} m from its centre`, gap: (x, z) => Math.hypot(x - landform.center[0], z - landform.center[1]) - reach });
    }
  }
  // Any other road the dressing does not dress is a course too.
  def.roads.forEach((road, index) => {
    if (DRESSED_ROADS.includes(road.id) || courses.has(road.id)) return;
    corridor(`${road.id} + ${COURSE_KEEP} m`, road, index, 0, road.points.length - 1, COURSE_KEEP);
  });

  for (const strip of def.clear) {
    const line = lineOf([strip.from, strip.to]);
    const reach = strip.halfWidth + CLEAR_KEEP;
    keeps.push({ id: `clear strip ${strip.id} + ${CLEAR_KEEP} m`, gap: (x, z) => lineDistance(line, x, z, reach + FAR) - reach });
  }

  for (const lane of LANES) {
    const [cx, cz] = def.center;
    const line = lineOf([
      [cx + lane.from[0], cz + lane.from[1]],
      [cx + lane.to[0], cz + lane.to[1]],
    ]);
    keeps.push({ id: `lane ${lane.id} + ${lane.half} m`, gap: (x, z) => lineDistance(line, x, z, lane.half + FAR) - lane.half });
  }

  const beds: { line: Line; half: number }[] = [];
  for (const landform of def.landforms) {
    if (landform.kind === 'channel') beds.push({ line: lineOf(landform.points), half: landform.floorWidth / 2 });
  }

  return {
    keeps,
    gap(x, z) {
      let nearest = Infinity;
      for (let i = 0; i < keeps.length; i++) {
        const gap = keeps[i].gap(x, z);
        if (gap < nearest) nearest = gap;
      }
      return nearest;
    },
    bedGap(x, z) {
      let nearest = FAR;
      for (let i = 0; i < beds.length; i++) {
        const gap = lineDistance(beds[i].line, x, z, FAR + beds[i].half) - beds[i].half;
        if (gap < nearest) nearest = gap;
      }
      return nearest;
    },
  };
}

/**
 * `site` as the scatter's layers should see it on Mars: the fence counts as zone ground (so
 * lamps, studs, signs and trails stop short of it exactly as they stop short of a disc), and
 * as ground that must stay bare (so a stone drawn onto it is left out without moving the
 * rest), with a margin for the corners of a rock. `ground` is what the layers are laid out on: the same world with only the roads the
 * dressing dresses. Road distances still answer for every road of the world, and claims are
 * shared with `site`.
 */
export function fenced(site: Site, ground: Ground, fence: Fence): Site {
  return {
    ...site,
    ground,
    zoneGap: (x, z) => fence.gap(x, z) + ZONE_MARGIN,
    clearGap: (x, z) => Math.min(site.clearGap(x, z), fence.gap(x, z) - OVERHANG),
  };
}
