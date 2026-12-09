/**
 * Where the two ring roads come in. Each ends on open ground outside the lap with the wall round
 * the track straight ahead, so the wall is left open where the road, carried straight on, meets
 * it: a rover that does not steer drives through the opening onto the track.
 *
 * Everything is worked out from the roads as config.ts has them, so the openings, the paint and
 * the fingerposts follow a road that is moved. A road that no longer points at the wall gets no
 * opening.
 */
import { ROAD_PATHS } from '../../roads';
import { AT, KERB_WIDTH, TRACK_HALF, poseAt, type TrackPose } from './layout';

/** The wall stands this far from the centre-line, on the driver's left. */
export const WALL_SIDE = -(TRACK_HALF + KERB_WIDTH + 0.5);
/**
 * One wall round the outside of the lap, from the east road to the west road by way of the
 * south rim: beyond it are the two roads in and the edge of the disc.
 */
export const WALL = { from: AT.eastLeg + 1.5, to: AT.westLoop - 1.5 } as const;

/** Width of an opening along the wall, post to post: room for a rover that arrives a little off line. */
const OPENING = 8;
/** The direction of arrival is taken over this much of the end of the road. */
const TANGENT_SPAN = 10;
/** A road that ends further than this from the wall is not pointing at it. */
const MAX_REACH = 30;

export interface Arrival {
  /** Where the road ends, and the unit direction it arrives in (world X / Z). */
  x: number;
  z: number;
  dx: number;
  dz: number;
  /** Metres from the end of the road, straight on, to the wall. */
  reach: number;
  /** Distance round the lap where that line meets the wall, and the stretch of wall left open. */
  s: number;
  from: number;
  to: number;
}

const _p: TrackPose = { x: 0, z: 0, tx: 0, tz: 1, k: 0 };

/** The end of the wall's opening: `width` metres of wall from `s`, towards `step`. */
function walk(s: number, width: number, step: number): number {
  poseAt(s, WALL_SIDE, _p);
  let x = _p.x;
  let z = _p.z;
  let left = width;
  let at = s;
  while (left > 0 && at + step > WALL.from + 3 && at + step < WALL.to - 3) {
    at += step;
    poseAt(at, WALL_SIDE, _p);
    left -= Math.hypot(_p.x - x, _p.z - z);
    x = _p.x;
    z = _p.z;
  }
  return at;
}

function arrival(id: string, end: 'first' | 'last'): Arrival | null {
  const path = ROAD_PATHS.find((road) => road.id === id);
  if (!path || path.points.length < 2) return null;
  const points = end === 'last' ? path.points : [...path.points].reverse();
  const [x, z] = points[points.length - 1];
  const [bx, bz] = points[Math.max(0, points.length - 1 - TANGENT_SPAN)];
  const length = Math.hypot(x - bx, z - bz);
  if (length < 1e-3) return null;
  const dx = (x - bx) / length;
  const dz = (z - bz) / length;

  // Along the wall until it changes sides of the line of arrival, ahead of the road.
  const step = 0.25;
  let before = NaN;
  for (let s = WALL.from; s <= WALL.to; s += step) {
    poseAt(s, WALL_SIDE, _p);
    const ahead = (_p.x - x) * dx + (_p.z - z) * dz;
    const side = (_p.x - x) * dz - (_p.z - z) * dx;
    if (ahead > 0 && ahead < MAX_REACH && before * side <= 0) {
      const at = s - (step * side) / (side - before || 1);
      return { x, z, dx, dz, reach: ahead, s: at, from: walk(at, OPENING / 2, -0.1), to: walk(at, OPENING / 2, 0.1) };
    }
    before = ahead > 0 && ahead < MAX_REACH ? side : NaN;
  }
  return null;
}

/** The openings in the wall, in the order the lap passes them. */
export const ARRIVALS: readonly Arrival[] = [arrival('ring-south-east', 'last'), arrival('ring-south-west', 'first')]
  .filter((entry): entry is Arrival => entry !== null)
  .sort((a, b) => a.s - b.s)
  // Two roads that meet the wall at the same place share the first one's opening.
  .filter((entry, i, all) => i === 0 || entry.from > all[i - 1].to + 3);
