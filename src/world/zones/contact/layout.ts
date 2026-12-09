/**
 * Where everything in the comms array stands.
 *
 * All coordinates are in the zone's own frame: origin at the zone centre, -Z running from the
 * entrance through the centre (so the visitor arrives travelling along -Z, at z = +spawn
 * distance), +X to the arriving visitor's right. One rotation of the root group then puts the
 * whole place the right way round in the world.
 *
 * The stations stand on an arc centred on the spawn point, so every sign squarely faces the
 * visitor who has just arrived, with the mast rising behind the middle of the arc.
 */
import type { ZoneDef } from '../../../config';
import { fromFrame, type Frame } from './sculpt';

/** Radius of the station arc about the spawn point, metres. */
const ARC_RADIUS = 16.5;
/** Half the angle the arc may span: what the arrival camera still shows without cropping a sign. */
const ARC_HALF_ANGLE = (53 * Math.PI) / 180;
/** Widest a station gets, console and joint post together. */
const PITCH_MAX = 5.8;
/** Clear way through the middle of an even bank, on to the mast. */
const AISLE = 7.2;
/** Clear way either side of the middle station of an odd bank. */
const GAP = 5.5;
/** Below this pitch the ways through are given up and the bank closes into one run. */
const PITCH_MIN_OPEN = 4.4;
/** How far in front of its sign a station's beacon pad lies. */
const PAD_SETBACK = 3.4;
const SIGN_WIDTH_MAX = 4;
const SIGN_ASPECT = 16 / 9;

/** Depth of a station behind its sign plane: the cabinet the dish stands on ends here. */
export const STATION_BACK = 1.9;
/** Half the side of the mast plinth. */
export const PLINTH_HALF = 2.1;
/** Spacing of the cable lanes where they run side by side up to the mast. */
const LANE_PITCH = 0.42;

export interface Station {
  index: number;
  /** Sign centre on the ground; the front (-Z) faces the spawn point. */
  frame: Frame;
  /** Beacon pad centre. */
  pad: readonly [number, number];
  /** Cable run from the cabinet to the mast plinth, as [x, z] corners. */
  cable: readonly (readonly [number, number])[];
  /** Length of that run, metres. */
  cableLength: number;
}

export interface Layout {
  /** World heading of the zone frame. */
  heading: number;
  /** Distance from the centre to the spawn point; the spawn is at (0, spawnZ). */
  spawnZ: number;
  stations: Station[];
  /** The bank leaves the axis open: from the entrance the view runs straight through to the mast. */
  aisle: boolean;
  /** Joint posts closing the bank between and beside the consoles. */
  posts: Frame[];
  consoleWidth: number;
  postWidth: number;
  signWidth: number;
  signHeight: number;
  padRadius: number;
  /** Trigger radius of a station's interactable. */
  focusRadius: number;
  mast: Frame;
  bigDishes: readonly (readonly [number, number])[];
  hut: Frame;
  solar: readonly [number, number];
  /** The joint posts that carry a lamp: the ends of the bank and the sides of every way through it. */
  lampPosts: Frame[];
  nameSlab: Frame;
  signalBars: Frame;
  hello: readonly [number, number];
  /** Cable runs without traffic: big dishes, hut and solar array to the mast. */
  feeders: readonly (readonly (readonly [number, number])[])[];
}

/**
 * Arc-length positions of `count` stations along the bank; 0 is the axis, negative is the
 * visitor's left. `aisle` tells whether the axis itself is left open.
 */
function spread(count: number): { offsets: number[]; pitch: number; aisle: boolean } {
  const arc = 2 * ARC_RADIUS * ARC_HALF_ANGLE;
  if (count <= 1) return { offsets: count === 1 ? [0] : [], pitch: PITCH_MAX, aisle: count < 1 };
  const even = count % 2 === 0;
  const open = Math.min(PITCH_MAX, (arc - (even ? AISLE : 2 * GAP)) / count);
  const offsets: number[] = [];
  if (open >= PITCH_MIN_OPEN) {
    if (even) {
      for (let k = 0; k < count / 2; k++) {
        const o = AISLE / 2 + (k + 0.5) * open;
        offsets.push(-o, o);
      }
    } else {
      offsets.push(0);
      for (let k = 0; k < (count - 1) / 2; k++) {
        const o = open + GAP + k * open;
        offsets.push(-o, o);
      }
    }
    return { offsets: offsets.sort((a, b) => a - b), pitch: open, aisle: even };
  }
  const pitch = Math.min(PITCH_MAX, arc / count);
  for (let i = 0; i < count; i++) offsets.push((i - (count - 1) / 2) * pitch);
  return { offsets, pitch, aisle: false };
}

function lengthOf(path: readonly (readonly [number, number])[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return total;
}

export function planLayout(zone: ZoneDef, count: number): Layout {
  const dx = zone.center[0] - zone.spawn.x;
  const dz = zone.center[1] - zone.spawn.z;
  const spawnZ = Math.hypot(dx, dz);
  // forward(heading) = (-sin, -cos) must run from the spawn to the centre.
  const heading = Math.atan2(-dx, -dz);

  const { offsets, pitch, aisle } = spread(count);
  const signWidth = Math.min(SIGN_WIDTH_MAX, pitch - 0.52);
  const consoleWidth = Math.min(pitch - 0.4, signWidth + 0.9);
  const postWidth = pitch - consoleWidth;
  const padPitch = (pitch * (ARC_RADIUS - PAD_SETBACK)) / ARC_RADIUS;
  const padRadius = Math.min(1.5, padPitch / 2 - 0.2);

  const frameAt = (offset: number): Frame => {
    const phi = offset / ARC_RADIUS;
    return { x: ARC_RADIUS * Math.sin(phi), z: spawnZ - ARC_RADIUS * Math.cos(phi), heading: Math.PI - phi };
  };

  const mast: Frame = { x: 0, z: -13.5, heading: Math.PI };
  // The cables meet the plinth on its entrance side, a little way in so their ends are hidden.
  const plinthFront = mast.z + PLINTH_HALF - 0.08;

  const frames = offsets.map(frameAt);
  const cables: [number, number][][] = frames.map(() => []);
  for (const side of [-1, 0, 1]) {
    // Inner stations take the inner lanes, so no run ever has to cross another.
    const members = frames
      .map((frame, index) => ({ index, out: fromFrame(frame, 0, STATION_BACK + 1.2) }))
      .filter(({ out }) => (Math.abs(out[0]) < 0.5 ? 0 : Math.sign(out[0])) === side)
      .sort((p, q) => Math.abs(p.out[0]) - Math.abs(q.out[0]));
    let previous = -Infinity;
    members.forEach(({ index, out }, k) => {
      const start = fromFrame(frames[index], 0, STATION_BACK - 0.1);
      if (side === 0) {
        cables[index] = [start, out, [0, plinthFront]];
        return;
      }
      const lane = 0.45 + k * LANE_PITCH;
      const reach = Math.abs(out[0]);
      // Work along the axis: `along` grows from the entrance towards the mast.
      const along = -out[1];
      const limit = -plinthFront - 0.6 + lane;
      const sum = Math.min(limit, Math.max(along + reach + 0.5, previous + 0.6));
      previous = sum;
      cables[index] = [
        start,
        out,
        [side * reach, -(sum - reach)],
        [side * lane, -(sum - lane)],
        [side * lane, plinthFront],
      ];
    });
  }

  const stations: Station[] = frames.map((frame, index) => ({
    index,
    frame,
    pad: fromFrame(frame, 0, -PAD_SETBACK),
    cable: cables[index],
    cableLength: lengthOf(cables[index]),
  }));

  const edges = new Set<number>();
  for (const offset of offsets) {
    edges.add(Math.round((offset - pitch / 2) * 1000));
    edges.add(Math.round((offset + pitch / 2) * 1000));
  }
  const sorted = [...edges].sort((a, b) => a - b);
  const posts = sorted.map((edge) => frameAt(edge / 1000));
  // A post has a console on one side only where the run it belongs to ends.
  const lampPosts = posts.filter((_, i) => {
    const before = i > 0 ? sorted[i] - sorted[i - 1] : Infinity;
    const after = i < sorted.length - 1 ? sorted[i + 1] - sorted[i] : Infinity;
    return before > pitch * 1000 + 100 || after > pitch * 1000 + 100;
  });

  const side = mast.z;
  const feeders: [number, number][][] = [];
  for (const sign of [-1, 1]) {
    feeders.push([
      [sign * 13, -4.5],
      [sign * 11.2, -4.5],
      [sign * (PLINTH_HALF + 0.1), side],
    ]);
  }
  feeders.push([
    [7.9, -15.4],
    [7, -14.5],
    [PLINTH_HALF - 0.05, -14.5],
  ]);
  feeders.push([
    [-6.6, -15.4],
    [-5.7, -14.5],
    [-(PLINTH_HALF - 0.05), -14.5],
  ]);

  return {
    heading,
    spawnZ,
    stations,
    aisle,
    posts,
    consoleWidth,
    postWidth,
    signWidth,
    signHeight: signWidth / SIGN_ASPECT,
    padRadius,
    focusRadius: padRadius + 1,
    mast,
    bigDishes: [
      [-13, -4.5],
      [13, -4.5],
    ],
    hut: { x: 9.6, z: -16.5, heading: 1.9 },
    solar: [-8.6, -16],
    lampPosts,
    // Either side of the way in: clear of the 5 m circle round the spawn point, inside the disc.
    nameSlab: { x: -7.3, z: spawnZ - 1, heading: Math.PI },
    signalBars: { x: 7.4, z: spawnZ - 1, heading: Math.PI },
    hello: [0, spawnZ - 8.7],
    feeders,
  };
}
