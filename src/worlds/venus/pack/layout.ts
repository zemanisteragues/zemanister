/**
 * Venus laid out: where each thing of its pack stands, and the colours they share.
 *
 * Offsets are metres east and south of the world's centre unless they say "scene". The data
 * files beside the pack say where the ground is (the lake's bowl, the channels, the volcano);
 * this file says what the pack puts on it.
 *
 *   the port        Cinder Rest, on its zone's disc; a short road east to the lake
 *   the crossing    west shore to east shore of the lava lake over three islets and
 *                   fourteen slabs of crust: four legs that zigzag north, south, north
 *   the settlement  south-west of the port (life.ts)
 *   the arch        a basalt bridge over the west lava channel, north-west of the port
 *   the lookout     just under the south lip of the volcano's crater, which holds a pond of lava
 */
import { CENTERS } from '../../layout';
import { LAVA_LAKE, LANDFORMS } from '../ground';
import { LIFE } from '../life';

export const WORLD = 'venus' as const;
export const [CX, CZ] = CENTERS.venus;

/** Scene coordinates of a point given as metres east and south of the world's centre. */
export const scene = (east: number, south: number): { x: number; z: number } => ({ x: CX + east, z: CZ + south });

/** Heading (0 faces north, turning left grows it) that looks from one point at another. */
export const facing = (fromX: number, fromZ: number, toX: number, toZ: number): number => Math.atan2(-(toX - fromX), -(toZ - fromZ));

/* ----------------------------------------------------------------- colours */

export const TONE = {
  /** Basalt: the slabs, the islets, the arch, the kilns. */
  basalt: '#2b2428',
  basaltDark: '#1b161a',
  basaltLight: '#4c3d3a',
  /** Lava and everything lit by fire. */
  lava: '#ff6a1c',
  lavaHot: '#ffb040',
  ember: '#ff8a3c',
  /** The station's own paint: the place's colour and a heat-shield cream. */
  signal: '#ff7a2e',
  cream: '#f2e2c0',
  creamShade: '#c9b48a',
  /** Lantern light. */
  lantern: '#ffc46a',
} as const;

/* ------------------------------------------------------------------- lake */

/** The lava lake: the bowl of ground.ts, and where its shore really lies (measured: 41.75 to 42.75 m, 48 m where the east channel runs in). */
export const LAKE = {
  x: LAVA_LAKE.center[0],
  z: LAVA_LAKE.center[1],
  level: LAVA_LAKE.level,
  shore: 42.75,
  /** The body is poured wider than the bowl's rim so that its edge is never cut where the channel comes in. */
  radius: LAVA_LAKE.radius + 4,
} as const;

/* --------------------------------------------------------------- crossing */

/** One thing to stand on in the lake. `leg` is the stretch it belongs to (an islet ends its leg). */
export interface Stone {
  /** Scene coordinates of its middle. */
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly islet: boolean;
  readonly leg: number;
  /** Turn of its outline, radians: no two look alike. */
  readonly turn: number;
}

/** Tops above the lava, metres. */
export const SLAB_FREEBOARD = 0.3;
export const ISLET_FREEBOARD = 0.55;
export const ISLET_RADIUS = 6;

/**
 * The course in metres east and south of the lake's middle: the two waterlines and the three
 * islets between them, and for each leg the radius of every slab and the share each gap takes
 * of the lava between them (one more gap than slabs). Fourteen slabs 6 m across; the gaps
 * that follow are 5.3 m from the shore to the first slab (a hop with the run-up the start
 * gives), 4.0 m on the first leg (to learn on) and 4.2 to 4.3 m after it: a slab every 10 m,
 * which is what a hop with the throttle held carries (weather.ts). Every leg ends in a
 * hairpin, which is what the islets are for: they are 12 m across, room to turn a rover on.
 */
const WEST = bearingPoint(263, LAKE.shore - 0.75);
const EAST = bearingPoint(110, LAKE.shore);
const NODES: readonly (readonly [number, number])[] = [WEST, [-14, -25.4], [-4, 31], [20, -21], EAST];
const LEGS: readonly { radii: readonly number[]; gaps: readonly number[] }[] = [
  { radii: [3.0, 3.0, 3.0], gaps: [1.35, 1, 1, 1] },
  { radii: [3.0, 3.0, 3.0, 3.0], gaps: [1, 1, 1, 1, 1] },
  { radii: [3.0, 3.0, 3.0, 3.0], gaps: [1, 1, 1, 1, 1] },
  { radii: [3.0, 3.0, 3.0], gaps: [1, 1, 1, 1] },
];

function bearingPoint(bearing: number, radius: number): readonly [number, number] {
  const a = (bearing * Math.PI) / 180;
  return [Math.sin(a) * radius, -Math.cos(a) * radius];
}

function layCourse(): Stone[] {
  const stones: Stone[] = [];
  for (let leg = 0; leg < LEGS.length; leg++) {
    const [ax, az] = NODES[leg];
    const [bx, bz] = NODES[leg + 1];
    const length = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / length;
    const uz = (bz - az) / length;
    // A leg runs from the edge of the islet (or the waterline) it leaves to the edge of the one it reaches.
    const from = leg === 0 ? 0 : ISLET_RADIUS;
    const to = length - (leg === LEGS.length - 1 ? 0 : ISLET_RADIUS);
    const { radii, gaps } = LEGS[leg];
    const lava = to - from - radii.reduce((sum, r) => sum + r * 2, 0);
    const shares = gaps.reduce((sum, share) => sum + share, 0);
    let s = from;
    radii.forEach((radius, i) => {
      s += (lava * gaps[i]) / shares + radius;
      stones.push({ x: LAKE.x + ax + ux * s, z: LAKE.z + az + uz * s, radius, islet: false, leg, turn: leg * 1.7 + i * 2.3 });
      s += radius;
    });
    // An islet is turned so that its lamp (on its own -X side) stands at the rim furthest from the lake's middle.
    if (leg < LEGS.length - 1) stones.push({ x: LAKE.x + bx, z: LAKE.z + bz, radius: ISLET_RADIUS, islet: true, leg, turn: Math.atan2(bz, -bx) });
  }
  return stones;
}

/** Every slab and islet, in the order they are crossed. */
export const STONES: readonly Stone[] = layCourse();
export const LEG_COUNT = LEGS.length;

const lakePoint = ([east, south]: readonly [number, number], back: number, [toEast, toSouth]: readonly [number, number]): { x: number; z: number } => {
  const length = Math.hypot(toEast - east, toSouth - south);
  return { x: LAKE.x + east - ((toEast - east) / length) * back, z: LAKE.z + south - ((toSouth - south) / length) * back };
};

/** Where the run starts: on the west shore, a short run-up from the waterline, looking down the first leg. */
const startAt = lakePoint(NODES[0], 2.6, NODES[1]);
export const START = {
  ...startAt,
  heading: facing(startAt.x, startAt.z, STONES[0].x, STONES[0].z),
  /** The pad the run is started from: the end of the road from the port. */
  pad: scene(35.6, 63.2),
} as const;

/** Where it ends: dry ground on the east shore, beyond the last slab. */
const finishAt = lakePoint(NODES[4], -5.5, [NODES[4][0] * 2 - NODES[3][0], NODES[4][1] * 2 - NODES[3][1]]);
export const FINISH = {
  /** The waterline the last hop comes ashore at, and the middle of the ground beyond it. */
  shore: { x: LAKE.x + NODES[4][0], z: LAKE.z + NODES[4][1] },
  ...finishAt,
  /** The pad that sends the rover back to the start for another go. */
  again: lakePoint(NODES[4], -11, [NODES[4][0] * 2 - NODES[3][0], NODES[4][1] * 2 - NODES[3][1]]),
  /** A finish only counts within this distance of `shore`. */
  reach: 16,
} as const;

/* ------------------------------------------------------------------ extras */

const volcano = LANDFORMS.find((landform) => landform.id === 'cinder-cone');
const cone = volcano && volcano.kind === 'volcano' ? volcano : null;

/** The volcano: its middle, the radius of its lip and of the level floor of its crater. */
export const CONE = {
  x: cone ? cone.center[0] : CX - 20,
  z: cone ? cone.center[1] : CZ - 85,
  radius: cone ? cone.radius : 70,
  lip: cone ? cone.craterRadius : 18,
  floor: cone ? cone.floorRadius : 6,
} as const;

/** The lookout: on the cone's south flank a rover's length below the lip, where the climb from the port arrives. */
export const LOOKOUT = { x: CONE.x + 3, z: CONE.z + CONE.lip + 3 } as const;

/**
 * The arch: over the west channel at the middle of its course, where it runs straight
 * south-south-west. `heading` is that of someone driving over it east-south-eastwards, square
 * to the flow.
 */
export const ARCH = { ...scene(-80, 10), heading: facing(0, 0, 0.894, 0.447), length: 16, width: 5.2, rise: 1.7 } as const;

/** The middle of the settlement (life.ts), where its lantern mast stands: the signs point at it. */
export const VILLAGE_SIGN = { x: LIFE.settlement ? LIFE.settlement.center[0] : CX - 70, z: LIFE.settlement ? LIFE.settlement.center[1] : CZ + 100 } as const;

/* ------------------------------------------------------------------ trails */

/**
 * Ways kept clear through the groves, as lines between points (metres east and south of the
 * world's centre) and the half-width nothing grows or lies within: from the port north to the
 * foot of the volcano, from that trail west to the arch, and from the port to the kilns.
 */
export const TRAILS: readonly { from: readonly [number, number]; to: readonly [number, number]; halfWidth: number }[] = [
  { from: [-10, 36], to: [-17, -16], halfWidth: 4.5 },
  { from: [-13, 6], to: [-63, 15], halfWidth: 4 },
  { from: [-34, 86], to: [-56, 94], halfWidth: 4 },
];

/** Cairns that mark the first two, alternately left and right of the line: lanterns to follow through the haze. */
export const TRAIL_CAIRNS: readonly (readonly [number, number])[] = [
  [-7.2, 28],
  [-15.3, 12],
  [-9.4, -4],
  [-17.5, -20],
  [-11.6, -36],
  [-19.7, -52],
  [-26, 5.2],
  [-40, 14.2],
  [-54, 10.2],
];
