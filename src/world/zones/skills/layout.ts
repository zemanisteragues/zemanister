/**
 * Where things stand in the Crystal Field.
 *
 * Everything is laid out in a frame tied to the main entrance: `f` metres further into the disc
 * than its centre (along the line from the entrance to the centre) and `l` metres to the right
 * of that line. The formations stand in two wings that open towards the entrance like a
 * horseshoe, each on its own bearing as seen from the arrival point, all turned to face the
 * forecourt just inside the entrance, with the monolith in the middle.
 */
import type { ZoneDef } from '../../../config';
import { headingTo } from '../../props';
import { ROAD_PATHS } from '../../roads';
import { FOOTPRINT } from './formation';

export interface Spot {
  x: number;
  z: number;
}

export interface RoadEnd extends Spot {
  /** Unit direction of travel for someone driving in. */
  dx: number;
  dz: number;
  /** Full width of the road. */
  width: number;
}

/** A strip that has to stay clear of solid things: `half` metres either side of a segment. */
export interface Corridor {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  half: number;
}

export interface FieldFrame {
  zone: ZoneDef;
  /** Where the main road meets the disc, and the other roads that end here. */
  entrance: RoadEnd;
  others: RoadEnd[];
  /** Zone-frame point to world coordinates. */
  at(f: number, l: number): Spot;
  /** Heading of someone driving in along the frame's axis. */
  inward: number;
  monolith: Spot;
  /** The forecourt: what every formation faces. */
  focus: Spot;
  corridors: Corridor[];
}

export interface FormationSpot extends Spot {
  heading: number;
}

/**
 * Slots as [f, l]: two arcs round the monolith, S on the right of the avenue (south, as the
 * zone is configured) and N on the left. a, b, c run from behind the monolith towards the
 * entrance at 8.7 m intervals; m sits between a and b for a wing that holds only two, so those
 * stand 11 m apart; d is the extra place for a seventh and eighth group.
 */
const SLOTS = {
  Sa: [18.9, 7.5],
  Sb: [12.5, 13.4],
  Sc: [5.2, 18.2],
  Sd: [-5.3, 18.1],
  Sm: [14.4, 12],
  Na: [18.9, -7.5],
  Nb: [12.5, -13.4],
  Nc: [5.2, -18.2],
  Nd: [-11.5, -12.2],
  Nm: [14.4, -12],
} as const;

type SlotId = keyof typeof SLOTS;

/** Which slots a given number of groups takes, listed left to right as seen on arrival. */
const LAYOUTS: readonly (readonly SlotId[])[] = [
  [],
  ['Sb'],
  ['Nb', 'Sb'],
  ['Nc', 'Nm', 'Sb'],
  ['Nc', 'Nm', 'Sm', 'Sc'],
  ['Nc', 'Nb', 'Na', 'Sm', 'Sc'],
  ['Nc', 'Nb', 'Na', 'Sa', 'Sb', 'Sc'],
  ['Nc', 'Nb', 'Na', 'Sa', 'Sb', 'Sc', 'Sd'],
  ['Nd', 'Nc', 'Nb', 'Na', 'Sa', 'Sb', 'Sc', 'Sd'],
];

export const MAX_FORMATIONS = LAYOUTS.length - 1;

/** Metres of clear run kept straight ahead of every road where it enters the disc. */
export const RUN_IN = 12;

function roadEnds(zone: ZoneDef): RoadEnd[] {
  const ends: RoadEnd[] = [];
  const [cx, cz] = zone.center;
  for (const path of ROAD_PATHS) {
    const points = path.points;
    if (points.length < 2) continue;
    for (const last of [true, false]) {
      const end = points[last ? points.length - 1 : 0];
      const before = points[last ? points.length - 2 : 1];
      if (Math.hypot(end[0] - cx, end[1] - cz) > zone.radius + 4) continue;
      const length = Math.hypot(end[0] - before[0], end[1] - before[1]) || 1;
      ends.push({ x: end[0], z: end[1], dx: (end[0] - before[0]) / length, dz: (end[1] - before[1]) / length, width: path.width });
    }
  }
  return ends;
}

export function distanceToCorridor(corridor: Corridor, x: number, z: number): number {
  const abx = corridor.bx - corridor.ax;
  const abz = corridor.bz - corridor.az;
  const lengthSq = abx * abx + abz * abz;
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - corridor.ax) * abx + (z - corridor.az) * abz) / lengthSq)) : 0;
  return Math.hypot(x - (corridor.ax + abx * t), z - (corridor.az + abz * t));
}

export function createFieldFrame(zone: ZoneDef): FieldFrame {
  const [cx, cz] = zone.center;
  const ends = roadEnds(zone);
  // The main entrance is the road that ends at the spawn point; without roads, the spawn side.
  ends.sort((a, b) => Math.hypot(a.x - zone.spawn.x, a.z - zone.spawn.z) - Math.hypot(b.x - zone.spawn.x, b.z - zone.spawn.z));
  let entrance = ends[0];
  if (!entrance) {
    const length = Math.hypot(cx - zone.spawn.x, cz - zone.spawn.z) || 1;
    const dx = (cx - zone.spawn.x) / length;
    const dz = (cz - zone.spawn.z) / length;
    entrance = { x: cx - dx * (zone.radius - 2), z: cz - dz * (zone.radius - 2), dx, dz, width: 6 };
  }
  const span = Math.hypot(cx - entrance.x, cz - entrance.z) || 1;
  const ex = (cx - entrance.x) / span;
  const ez = (cz - entrance.z) / span;
  const at = (f: number, l: number): Spot => ({ x: cx + f * ex - l * ez, z: cz + f * ez + l * ex });

  const monolith = at(2, 0);
  const focus = at(-12, 0);
  const stop = at(-5, 0);
  // The avenue from the entrance to the monolith, and straight on from every road as it
  // arrives (a road rarely points at the centre): whoever drives in without steering stays clear.
  const corridors: Corridor[] = [
    { ax: entrance.x - ex * 3, az: entrance.z - ez * 3, bx: focus.x, bz: focus.z, half: 4.6 },
    { ax: focus.x, az: focus.z, bx: stop.x, bz: stop.z, half: 4.2 },
  ];
  const others = ends.slice(1);
  for (const end of ends) {
    corridors.push({ ax: end.x - end.dx * 3, az: end.z - end.dz * 3, bx: end.x + end.dx * RUN_IN, bz: end.z + end.dz * RUN_IN, half: 4.2 });
  }

  return { zone, entrance, others, at, inward: headingTo(entrance.x, entrance.z, cx, cz), monolith, focus, corridors };
}

/**
 * Push a point out of the corridors, away from the spawn point and the monolith and back inside
 * the disc. `reach` is the radius the thing at that point occupies.
 */
export function settle(frame: FieldFrame, spot: Spot, reach: number): Spot {
  const { zone } = frame;
  const [cx, cz] = zone.center;
  let { x, z } = spot;
  const away = (px: number, pz: number, need: number): void => {
    const d = Math.hypot(x - px, z - pz);
    if (d >= need) return;
    // Straight out from the obstacle; from dead centre, towards the middle of the disc.
    const ux = d > 1e-3 ? (x - px) / d : cx - px;
    const uz = d > 1e-3 ? (z - pz) / d : cz - pz;
    const norm = Math.hypot(ux, uz) || 1;
    x += (ux / norm) * (need - d + 0.05);
    z += (uz / norm) * (need - d + 0.05);
  };
  for (let pass = 0; pass < 10; pass++) {
    for (const corridor of frame.corridors) {
      const abx = corridor.bx - corridor.ax;
      const abz = corridor.bz - corridor.az;
      const lengthSq = abx * abx + abz * abz || 1;
      const t = Math.min(1, Math.max(0, ((x - corridor.ax) * abx + (z - corridor.az) * abz) / lengthSq));
      away(corridor.ax + abx * t, corridor.az + abz * t, corridor.half + reach);
    }
    away(zone.spawn.x, zone.spawn.z, 5 + reach);
    away(frame.monolith.x, frame.monolith.z, 6.5 + reach);
    const out = Math.hypot(x - cx, z - cz);
    const limit = zone.radius - 1 - reach;
    if (out > limit) {
      x = cx + ((x - cx) / out) * limit;
      z = cz + ((z - cz) / out) * limit;
    }
  }
  return { x, z };
}

/** True when a flat or loose thing at (x, z) keeps out of the driving lines and the spawn circle. */
export function isClear(frame: FieldFrame, x: number, z: number, margin: number): boolean {
  const { zone } = frame;
  if (Math.hypot(x - zone.center[0], z - zone.center[1]) > zone.radius - 1 - margin) return false;
  if (Math.hypot(x - zone.spawn.x, z - zone.spawn.z) < 5 + margin) return false;
  for (const corridor of frame.corridors) if (distanceToCorridor(corridor, x, z) < corridor.half * 0.6 + margin) return false;
  return true;
}

/** Positions and facings for `count` formations (at most MAX_FORMATIONS), left to right as seen on arrival. */
export function formationSpots(frame: FieldFrame, count: number): FormationSpot[] {
  const slots = LAYOUTS[Math.min(MAX_FORMATIONS, Math.max(0, count))];
  return slots.map((id) => {
    const [f, l] = SLOTS[id];
    const spot = settle(frame, frame.at(f, l), FOOTPRINT);
    return { x: spot.x, z: spot.z, heading: headingTo(spot.x, spot.z, frame.focus.x, frame.focus.z) };
  });
}
