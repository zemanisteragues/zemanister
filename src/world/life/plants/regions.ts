/**
 * "Inside a landform by id": the footprint of a landform of a field world, or of a deck of a
 * world of decks, as a signed distance. Built from the world's data alone.
 */
import { WORLDS } from '../../../config';
import { roadStretch, sampleRoad } from '../../roads';
import type { LandformDef, PlatformShape, WorldId } from '../../../types';

/** A footprint: metres to its edge at (x, z), negative inside; and the box it lies in. */
export interface Region {
  readonly id: string;
  gap(x: number, z: number): number;
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

type Point = readonly [number, number];

function disc(id: string, center: Point, radius: number): Region {
  return {
    id,
    gap: (x, z) => Math.hypot(x - center[0], z - center[1]) - radius,
    x0: center[0] - radius,
    x1: center[0] + radius,
    z0: center[1] - radius,
    z1: center[1] + radius,
  };
}

function segmentDistance(a: Point, b: Point, x: number, z: number): number {
  const abx = b[0] - a[0];
  const abz = b[1] - a[1];
  const lengthSq = abx * abx + abz * abz;
  let t = lengthSq > 0 ? ((x - a[0]) * abx + (z - a[1]) * abz) / lengthSq : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(x - (a[0] + abx * t), z - (a[1] + abz * t));
}

function box(points: readonly Point[], pad: number): { x0: number; x1: number; z0: number; z1: number } {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const [x, z] of points) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return { x0: x0 - pad, x1: x1 + pad, z0: z0 - pad, z1: z1 + pad };
}

/** Everything within `halfWidth` of a line of points. */
function band(id: string, points: readonly Point[], halfWidth: number): Region {
  // Every third point of a metre-spaced line is plenty for a footprint.
  const line = points.length > 12 ? points.filter((_, i) => i % 3 === 0 || i === points.length - 1) : points;
  return {
    id,
    gap(x, z) {
      let best = Infinity;
      for (let i = 0; i + 1 < line.length; i++) {
        const d = segmentDistance(line[i], line[i + 1], x, z);
        if (d < best) best = d;
      }
      return best - halfWidth;
    },
    ...box(line, halfWidth),
  };
}

/** The inside of a closed outline. */
function polygon(id: string, outline: readonly Point[]): Region {
  return {
    id,
    gap(x, z) {
      let inside = false;
      let best = Infinity;
      for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
        const a = outline[i];
        const b = outline[j];
        if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
        const d = segmentDistance(a, b, x, z);
        if (d < best) best = d;
      }
      return inside ? -best : best;
    },
    ...box(outline, 0),
  };
}

function ofLandform(world: WorldId, form: LandformDef): Region {
  switch (form.kind) {
    case 'canyon':
      return band(form.id, roadStretch(world, form.road, form.from, form.to), form.floorWidth / 2);
    case 'mesa':
      return disc(form.id, form.center, form.topRadius);
    case 'dunes':
    case 'volcano':
    case 'bowl':
    case 'massif':
      return disc(form.id, form.center, form.radius);
    case 'channel':
      return band(form.id, sampleRoad({ id: form.id, points: form.points, width: form.floorWidth }, 1).points, form.floorWidth / 2);
    case 'scarp':
      return band(form.id, sampleRoad({ id: form.id, points: form.points, width: form.top }, 1).points, form.faceRun + form.top + form.backRun);
    case 'shade': {
      const turn = (form.bearing * Math.PI) / 180;
      const nx = Math.sin(turn);
      const nz = -Math.cos(turn);
      const radius = form.radius ?? Infinity;
      return {
        id: form.id,
        // Inside: on the side of the line that faces the bearing, and within the radius.
        gap: (x, z) => Math.max(-((x - form.center[0]) * nx + (z - form.center[1]) * nz), Math.hypot(x - form.center[0], z - form.center[1]) - radius),
        x0: form.center[0] - radius,
        x1: form.center[0] + radius,
        z0: form.center[1] - radius,
        z1: form.center[1] + radius,
      };
    }
    case 'plain':
      return polygon(form.id, form.outline);
  }
}

function ofShape(shape: PlatformShape): Region {
  if (shape.kind === 'disc') return disc(shape.id, shape.center, shape.radius);
  const [cx, cz] = shape.center;
  return {
    id: shape.id,
    gap(x, z) {
      const d = Math.hypot(x - cx, z - cz);
      return Math.max(shape.inner - d, d - shape.outer);
    },
    x0: cx - shape.outer,
    x1: cx + shape.outer,
    z0: cz - shape.outer,
    z1: cz + shape.outer,
  };
}

/** The footprints of a world's landforms (a field) or decks (platforms), by id. */
export function regionsOf(world: WorldId): Map<string, Region> {
  const def = WORLDS[world];
  const regions = new Map<string, Region>();
  if (def.surface === 'field') for (const form of def.landforms) regions.set(form.id, ofLandform(world, form));
  else if (def.surface === 'platforms') for (const shape of def.shapes) regions.set(shape.id, ofShape(shape));
  return regions;
}
