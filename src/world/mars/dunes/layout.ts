/**
 * Where everything of the Dune Sea stands. Scene coordinates throughout (Mars is centred on
 * MARS_X, 0); heading 0 faces north (-Z), +X is east.
 *
 * THE GROUND AS BUILT. The dune field of the config is a disc of 62 m round (3118, 118), but
 * the rim of Mars cuts it: the drivable radius is 187 m and the dune centre lies 167 m out, so
 * what a rover can use is the north-western half of the disc. Samples keep inside 176 m. In
 * that half the crests run east-west:
 *
 *   crest A   z = 82 … 88    x 3072 … 3150   1.1 … 1.9 m   the long ridge, rideable end to end
 *   trough    z = 94 … 100   x 3090 … 3132
 *   crest B   z = 106 … 110  x 3084 … 3138   0.5 … 1.8 m   strong at both ends, low in the middle
 *   trough    z = 116 … 124  x 3100 … 3120   down to -1.2 m, the deepest
 *   crest C   z = 138 … 140  x 3084 … 3104   up to 2.2 m, the tallest
 *
 * THE CAMP stands on the level disc west of the field. The visitor arrives (and is put down)
 * at its west side facing east, with the gate that names the place straight ahead. Through
 * the gate lies the apron: the drop-off plate at its east end, the sample lab and the drill
 * rig to the north, the field log and the canister depot to the south. Nothing solid stands
 * east of the plate, so a rover comes home onto it from anywhere in the field, and one that
 * comes home too fast has the apron and the gate opening to stop in.
 */
import { MARS_LANDFORMS, MARS_X, WORLDS, zoneById } from '../../../config';

export const ZONE = zoneById('dunes');
export const CAMP = { x: ZONE.center[0], z: ZONE.center[1], radius: ZONE.radius } as const;

const dunes = MARS_LANDFORMS.find((form) => form.kind === 'dunes');
/** The dune field as declared: centre and radius. */
export const FIELD = dunes && dunes.kind === 'dunes' ? { x: dunes.center[0], z: dunes.center[1], radius: dunes.radius } : { x: MARS_X + 118, z: 118, radius: 62 };

/**
 * Samples stay this close to the centre of Mars, 11 m inside the drivable radius (as placed the
 * farthest is 171 m out): room to overshoot one before the signal warning starts at 187 m.
 */
export const SAMPLE_REACH = 176;
export const MARS_CENTER = { x: WORLDS.mars.center[0], z: WORLDS.mars.center[1] } as const;

/** East, out through the gate. */
export const EAST = -Math.PI / 2;

/**
 * The drop-off plate: the start mark and the finish. Flat paint, no collider. It lies 13.7 m
 * east of the gate: the chase camera sits 12.4 m behind a rover on its mark, and must be past
 * the gate's header to see the dunes.
 */
export const PLATE = { x: CAMP.x + 11.2, z: CAMP.z, radius: 4.2, heading: EAST } as const;

/** The gate: across the lane between the arrival point and the apron, `span` metres clear. */
export const GATE = { x: CAMP.x - 2.5, z: CAMP.z, span: 13, height: 5.8 } as const;

export interface SampleSpot {
  x: number;
  z: number;
  /** What the canister stands on, for the notes and the tests. */
  on: 'crest' | 'trough';
}

/**
 * The nine samples, numbered the way the fast route takes them: a clockwise sweep that goes
 * out along the west edge, rides crest A eastwards to the far end, and comes home through the
 * deep trough and over crest C. The same loop the other way round is as fast.
 *
 * The obvious route is the nearest beacon every time: 1 2 4 5 7 8 9, and only then the two it
 * passed by, 3 in the north-west corner and 6 at the far east end, with the whole field to
 * cross twice: 374 m of straight lines against 237 m. Measured (see MEDALS in dunes.ts):
 * 33.7 s against 21.2 s for the same driver.
 */
export const SAMPLES: readonly SampleSpot[] = [
  { x: MARS_X + 84, z: 116, on: 'trough' },
  { x: MARS_X + 82, z: 95, on: 'trough' },
  { x: MARS_X + 80, z: 72, on: 'trough' },
  { x: MARS_X + 100, z: 86, on: 'crest' },
  { x: MARS_X + 120, z: 88, on: 'crest' },
  { x: MARS_X + 148, z: 86, on: 'crest' },
  { x: MARS_X + 131, z: 110, on: 'crest' },
  { x: MARS_X + 114, z: 120, on: 'trough' },
  { x: MARS_X + 96, z: 140, on: 'crest' },
];

/** The rover's centre this close to a canister takes it: the hull need only clip the ring. */
export const COLLECT_RADIUS = 3;
/** Radius of the ring painted round each canister. */
export const RING_RADIUS = 2.1;
/** Height of a beacon's beam above its canister. The crests are 2 m at most. */
export const BEAM_HEIGHT = 15;

/**
 * Survey poles: thin breakable masts that mark the crest lines so the field reads from the
 * camp. `crest` ones are moved along z onto the top of the ridge they stand by when built.
 * None stands within 6 m of a leg of the loop.
 */
export const POLES: readonly { x: number; z: number; crest: boolean }[] = [
  { x: MARS_X + 72, z: 84, crest: true },
  { x: MARS_X + 91, z: 110, crest: true },
  { x: MARS_X + 119, z: 110, crest: true },
  { x: MARS_X + 104, z: 140.5, crest: true },
  { x: MARS_X + 80, z: 143.5, crest: true },
  { x: MARS_X + 112, z: 63, crest: false },
  { x: MARS_X + 142, z: 68, crest: false },
];

/**
 * Landmarks with colliders. They stand at the edges of the field and in the one pocket no leg
 * of the loop comes near, at least 12 m from every canister and 9 m from every leg of the
 * loop, and clear of where a rover that has just taken a canister swings round for the next.
 * Two places were tried and given up after scripted drivers ran into them: east of sample 6
 * (rovers come off the end of crest A at full speed and turn there), and the trough south of
 * crest A between samples 4 and 5 (a rover that crosses the crest at an angle lands on its
 * steep south face and slides down it).
 */
export const ROCKS: readonly { x: number; z: number; size: number; seed: number; pile?: boolean }[] = [
  { x: MARS_X + 70, z: 99, size: 1.1, seed: 3 },
  { x: MARS_X + 128, z: 70, size: 1.3, seed: 1 },
  { x: MARS_X + 104, z: 60, size: 0.9, seed: 9 },
  { x: MARS_X + 122, z: 134, size: 1.2, seed: 5, pile: true },
  { x: MARS_X + 70, z: 150, size: 1.4, seed: 11 },
  { x: MARS_X + 95.5, z: 99.5, size: 0.8, seed: 4 },
];

/** The old survey gear, half buried on the north slope of crest B where no leg of the loop passes. */
export const WRECK = { x: MARS_X + 93, z: 103 } as const;

/** Metres from (x, z) to the centre of Mars. */
export function reach(x: number, z: number): number {
  return Math.hypot(x - MARS_CENTER.x, z - MARS_CENTER.z);
}
