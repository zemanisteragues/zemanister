/**
 * Where things stand on the landing pad.
 *
 * The plan is drawn around the spawn point, because that is where every visitor starts: one
 * "lane" runs from the spawn to each road that leaves the disc, and everything solid is kept
 * out of those lanes and out of the line each road takes as it comes in. Lanes are read from
 * ROADS / ZONES, so the markers always point down the roads that are really there; the big
 * set-pieces sit in the wedges between them.
 */
import { ROADS, ZONES, zoneById, type ZoneDef } from '../../../config';

export const PAD = zoneById('landing');
export const SPAWN = PAD.spawn;
/** Nothing of ours may reach further out than this (the land beyond belongs to the scatter). */
export const LIMIT = PAD.radius - 1;

type XZ = readonly [number, number];

export interface Lane {
  /** The place this lane leads to. */
  zone: ZoneDef;
  /** Where its road meets the pad. */
  mouth: XZ;
  /** Unit vector from the spawn towards the mouth, and the right-hand side when driving out. */
  dir: XZ;
  right: XZ;
  /** Spawn to mouth, metres. */
  length: number;
  /** Heading (types.ts convention) of `dir`. */
  heading: number;
  /** Distance from the spawn at which the lane leaves our ground (LIMIT). */
  reach: number;
  /** Direction the road itself takes as it leaves the mouth, and its right-hand side. */
  roadDir: XZ;
  roadRight: XZ;
}

export function headingOf(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

const fromCentre = (x: number, z: number): number => Math.hypot(x - PAD.center[0], z - PAD.center[1]);

function nearestZone(x: number, z: number): ZoneDef | null {
  let best: ZoneDef | null = null;
  let bestGap = Infinity;
  for (const zone of ZONES) {
    if (zone.id === PAD.id) continue;
    const gap = Math.hypot(x - zone.center[0], z - zone.center[1]) - zone.radius;
    if (gap < bestGap) {
      bestGap = gap;
      best = zone;
    }
  }
  return best;
}

/** One lane per road that has an end on the pad, clockwise from north. */
export function findLanes(): Lane[] {
  const lanes: Lane[] = [];
  for (const road of ROADS) {
    const count = road.points.length;
    if (count < 2) continue;
    const firstGap = fromCentre(road.points[0][0], road.points[0][1]) - PAD.radius;
    const lastGap = fromCentre(road.points[count - 1][0], road.points[count - 1][1]) - PAD.radius;
    if (Math.min(firstGap, lastGap) > 3) continue;
    const starts = firstGap <= lastGap;
    const mouth = starts ? road.points[0] : road.points[count - 1];
    const next = starts ? road.points[1] : road.points[count - 2];
    const far = starts ? road.points[count - 1] : road.points[0];
    const zone = nearestZone(far[0], far[1]);
    if (!zone) continue;
    const dx = mouth[0] - SPAWN.x;
    const dz = mouth[1] - SPAWN.z;
    const length = Math.hypot(dx, dz);
    const run = Math.hypot(next[0] - mouth[0], next[1] - mouth[1]);
    if (length < 1 || run < 0.01) continue;
    const dir: XZ = [dx / length, dz / length];
    const roadDir: XZ = [(next[0] - mouth[0]) / run, (next[1] - mouth[1]) / run];
    // Walk out along the lane until it crosses our outer limit.
    let reach = 0;
    for (let t = 0; t <= length + 12; t += 0.25) {
      if (fromCentre(SPAWN.x + dir[0] * t, SPAWN.z + dir[1] * t) > LIMIT - 0.4) break;
      reach = t;
    }
    lanes.push({
      zone,
      mouth: [mouth[0], mouth[1]],
      dir,
      right: [-dir[1], dir[0]],
      length,
      heading: headingOf(dir[0], dir[1]),
      reach,
      roadDir,
      roadRight: [-roadDir[1], roadDir[0]],
    });
  }
  const bearing = (lane: Lane): number => (Math.atan2(lane.dir[0], -lane.dir[1]) + Math.PI * 2) % (Math.PI * 2);
  return lanes.sort((a, b) => bearing(a) - bearing(b));
}

/** A point `along` metres down a lane from the spawn and `across` metres to its right. */
export function onLane(lane: Lane, along: number, across = 0): [number, number] {
  return [SPAWN.x + lane.dir[0] * along + lane.right[0] * across, SPAWN.z + lane.dir[1] * along + lane.right[1] * across];
}

/** Distance from (x, z) to the lane's centre-line. */
function offLane(lane: Lane, x: number, z: number): number {
  return Math.abs((x - SPAWN.x) * lane.dir[1] - (z - SPAWN.z) * lane.dir[0]);
}

/**
 * A point beside a road mouth: `back` metres in from the mouth along the road's own line and
 * `offset` metres to one side of it. If that is too close to the lane from the spawn (road and
 * lane meet at an angle) or off our ground, it moves further out, then further in, until it fits.
 */
function besideMouth(lane: Lane, side: 1 | -1, back: number, offset: number, clearance: number, margin: number): [number, number] {
  let x = 0;
  let z = 0;
  for (let b = back; b <= back + 12; b += 0.4) {
    for (let o = offset; o <= offset + 5; o += 0.25) {
      x = lane.mouth[0] - lane.roadDir[0] * b + lane.roadRight[0] * o * side;
      z = lane.mouth[1] - lane.roadDir[1] * b + lane.roadRight[1] * o * side;
      if (fromCentre(x, z) + margin <= LIMIT && offLane(lane, x, z) >= clearance) return [x, z];
    }
  }
  return [x, z];
}

/** Half the width of an exit sign, metres. */
const SIGN_HALF_WIDTH = 1.9;
/** Every road mouth keeps this much clear either side of its centre-line. */
const CORRIDOR = 4;

/**
 * Which side of its road each exit sign stands on (+1 = right when driving out) and how far
 * back from the mouth. Hand-picked per destination so the signs clear the lander, the tanks
 * and the habitat; a road this table does not know gets the default.
 */
const SIGN_SPOTS: Partial<Record<string, { side: 1 | -1; back: number; offset: number }>> = {
  projects: { side: -1, back: 4.6, offset: 6.2 },
  about: { side: 1, back: 3.5, offset: 6.3 },
  // South of the solar array, which would otherwise stand between this sign and its readers.
  skills: { side: 1, back: 7.45, offset: 8.4 },
  contact: { side: -1, back: 3, offset: 7.9 },
  playground: { side: -1, back: 7.5, offset: 5.9 },
  // East of the south road, mirroring the contact sign in the wedge on the other side.
  circuit: { side: -1, back: 2.2, offset: 7 },
};

export interface SignSpot {
  x: number;
  z: number;
  /** Faces the spawn. */
  heading: number;
  /** +1 when the road mouth is on the reader's right, -1 on the left. */
  roadSide: 1 | -1;
}

export function signSpot(lane: Lane): SignSpot {
  const spot = SIGN_SPOTS[lane.zone.id] ?? { side: 1 as const, back: 4, offset: 6.2 };
  const [x, z] = besideMouth(lane, spot.side, spot.back, spot.offset, CORRIDOR + SIGN_HALF_WIDTH, SIGN_HALF_WIDTH + 0.3);
  // A reader at the spawn looks along (vx, vz); is the mouth to their right or their left?
  const vx = x - SPAWN.x;
  const vz = z - SPAWN.z;
  const rightward = (lane.mouth[0] - SPAWN.x) * -vz + (lane.mouth[1] - SPAWN.z) * vx;
  return { x, z, heading: headingOf(-vx, -vz), roadSide: rightward >= 0 ? 1 : -1 };
}

/** The two marker lights that flank a road mouth, outside the corridor. */
export function mouthLights(lane: Lane): [number, number][] {
  return [besideMouth(lane, -1, 0.8, CORRIDOR + 0.7, CORRIDOR + 0.6, 0.5), besideMouth(lane, 1, 0.8, CORRIDOR + 0.7, CORRIDOR + 0.6, 0.5)];
}

/* Hand-placed set-pieces (world x, z), composed for the view north from the spawn. */
export const SPOTS = {
  lander: { x: 12, z: -12.8 },
  habitat: { x: -18.5, z: 6.5 },
  tankA: { x: -12.6, z: -14.2 },
  tankB: { x: -9.9, z: -11.6 },
  dish: { x: -16.2, z: -11.2 },
  welcomePad: { x: -4.6, z: 0.6 },
  // Leave a gap between the hologram and the Projects sign from the starting camera.
  welcomeScreen: { x: -7.45, z: -2.7 },
  guidePad: { x: 4.6, z: 0.6 },
  guideBoard: { x: 6.3, z: -3.2 },
  solar: { x: 20.9, z: 0 },
  flag: { x: 15, z: -10.4 },
  // Its cloth hangs north of the pole: far enough south of the desk that the cloth does not hang
  // over the desk's corner (the box that cuts a broken banner loose must hold nothing of the desk).
  banner: { x: -15.3, z: 9.7 },
  // Close in front of the habitat, between the lanes to the west: the one wedge with no exit
  // sign behind it for the desk to hide. Any further out and it stands in the line the Contact
  // road takes as it comes in, where a rover that does not steer drives into its back.
  activities: { x: -14.6, z: 6.1 },
} as const;
