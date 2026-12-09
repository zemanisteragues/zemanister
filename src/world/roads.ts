/**
 * Smoothed road centre-lines, shared by the terrain (flattening, tinting), the scatter
 * module (lamps, markers) and the minimap so they all agree on where the roads are.
 */
import { ROADS, WORLDS, type RoadDef } from '../config';
import type { WorldId } from '../types';

export interface RoadPath {
  id: string;
  /** Full width in metres. */
  width: number;
  /** Dense centre-line samples [x, z], about `spacing` metres apart, from first to last control point. */
  points: [number, number][];
  /** Total length in metres. */
  length: number;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Catmull-Rom through the road's control points, resampled every ~`spacing` metres. */
export function sampleRoad(road: RoadDef, spacing = 1): RoadPath {
  const control = road.points;
  const points: [number, number][] = [];
  let length = 0;
  for (let i = 0; i < control.length - 1; i++) {
    const p0 = control[Math.max(0, i - 1)];
    const p1 = control[i];
    const p2 = control[i + 1];
    const p3 = control[Math.min(control.length - 1, i + 2)];
    const chord = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(1, Math.ceil(chord / spacing));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      points.push([catmullRom(p0[0], p1[0], p2[0], p3[0], t), catmullRom(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
  const last = control[control.length - 1];
  points.push([last[0], last[1]]);
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return { id: road.id, width: road.width, points, length };
}

/**
 * Index, in a road's sampled path, of its control point number `control`: the stretch of
 * centre-line between two control points runs between the two indices this gives for them.
 */
export function controlSample(road: RoadDef, control: number, spacing = 1): number {
  const last = Math.min(Math.max(control, 0), road.points.length - 1);
  let index = 0;
  for (let i = 0; i < last; i++) {
    const chord = Math.hypot(road.points[i + 1][0] - road.points[i][0], road.points[i + 1][1] - road.points[i][1]);
    index += Math.max(1, Math.ceil(chord / spacing));
  }
  return index;
}

/** Every road of the MOON, sampled at 1 m. */
export const ROAD_PATHS: readonly RoadPath[] = ROADS.map((road) => sampleRoad(road, 1));

const pathsByWorld = new Map<WorldId, readonly RoadPath[]>([['moon', ROAD_PATHS]]);

/** Every road of one world, sampled at 1 m (scene coordinates). Sampled once and shared. */
export function roadPaths(world: WorldId): readonly RoadPath[] {
  let paths = pathsByWorld.get(world);
  if (!paths) {
    paths = WORLDS[world].roads.map((road) => sampleRoad(road, 1));
    pathsByWorld.set(world, paths);
  }
  return paths;
}

/**
 * The stretch of a road's sampled centre-line between two of its control points (scene
 * coordinates, about a metre apart). A canyon's axis is such a stretch: see MARS_LANDFORMS.
 * Empty if the world has no road of that name.
 */
export function roadStretch(world: WorldId, id: string, from: number, to: number): readonly [number, number][] {
  const index = WORLDS[world].roads.findIndex((road) => road.id === id);
  if (index < 0) return [];
  const road = WORLDS[world].roads[index];
  return roadPaths(world)[index].points.slice(controlSample(road, from), controlSample(road, to) + 1);
}

/** Shortest distance from (x, z) to a road's centre-line. */
export function distanceToRoad(path: RoadPath, x: number, z: number): number {
  let best = Infinity;
  const pts = path.points;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const abx = bx - ax;
    const abz = bz - az;
    const lengthSq = abx * abx + abz * abz;
    const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - ax) * abx + (z - az) * abz) / lengthSq)) : 0;
    const dx = x - (ax + abx * t);
    const dz = z - (az + abz * t);
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
