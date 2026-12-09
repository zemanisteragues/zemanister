/**
 * Where everything in the launch complex stands, in scene coordinates (the disc is level at
 * y = 0), and the heights the crane works at.
 *
 *            north (-Z)
 *                 nose cradle (3)
 *     tower   PAD   crane mast     tanks cradle (2)
 *                 ramp          bay cradle (1)
 *   ------------ through lane, z = -204 ------------
 *                 spawn
 *
 * The pad disc belongs to the rocket: only paint lies on it. The lane from the spawn to the
 * ramp (10 m wide on x = 0) and the lane between the two ends of the ring road stay bare.
 * West of the ramp lane nothing stands taller than a rail: the flight's ground cameras look
 * at the rocket from there.
 */
import { ROCKET, zoneById, type RocketStageId } from '../../../config';
import { STAGE_BASE } from '../../rocket';

export const ZONE = zoneById('launch');
export const CENTER = { x: ZONE.center[0], z: ZONE.center[1] } as const;
export const PAD = ROCKET.pads.moon;
export const PAD_RADIUS = ROCKET.padRadius;
export const SPAWN = ZONE.spawn;

/** The through lane: the straight line between the two ends of the ring road, and half its kept-clear width. */
export const LANE = { z: -204, half: 4, west: -25, east: 25 } as const;
/** The lane from the spawn to the foot of the ramp: half its kept-clear width. */
export const RAMP_LANE_HALF = 5;
/** Where the rover waits to board, and where the ramp meets the ground (from the rocket's anchors). */
export const BOARD_Z = PAD.z + 9.56;
export const RAMP_FOOT_Z = PAD.z + 6.16;

/* -------------------------------------------------------------------- crane */

export const CRANE = {
  /** Foot of the mast. */
  x: PAD.x + 13.2,
  z: PAD.z,
  /** Half the width of the lattice, and of the plinth it stands on. */
  half: 1.05,
  plinth: 2.2,
  /** Top of the lattice, where the head turns. */
  mastTop: 35.4,
  /** Underside of the jib's bottom chords, and the point the ropes leave the trolley from. */
  jibY: 37,
  ropeY: 36.3,
  /** Reach of the jib from the mast's axis to its tip, and of the counter-jib behind it. */
  jib: 15,
  tail: 6.8,
  /** Top of the cat-head: the highest point of the place. */
  apex: 43,
  /** The lifting frame: its ring hangs this far under the hook point. */
  sling: 5.1,
  ringRadius: 2.5,
  /** Where the status board hangs on the mast's south face: its centre, and its size. */
  board: { y: 12.4, width: 6.4, height: 3.6 },
} as const;

/** Heading from the mast towards (x, z), unwrapped so that every place the hook goes lies on one continuous arc. */
export function slewTo(x: number, z: number): number {
  const a = Math.atan2(-(x - CRANE.x), -(z - CRANE.z));
  // The cut lies to the north-east, between the nose cradle and the tanks cradle: the jib never crosses it.
  return a < -0.5 ? a + Math.PI * 2 : a;
}

export function reachTo(x: number, z: number): number {
  return Math.hypot(x - CRANE.x, z - CRANE.z);
}

/* ----------------------------------------------------------------- sections */

export interface Berth {
  id: RocketStageId;
  index: number;
  /** Shown on the ground by the cradle. */
  label: string;
  /** Centre of the cradle. */
  x: number;
  z: number;
  /** How the section is turned while it waits (it is carried round to 0 on the way to the pad). */
  yaw: number;
  /** Height of the section's base on the cradle, and when it stands on the stack. */
  rest: number;
  seat: number;
  height: number;
  /** Nothing else stands within this distance of the cradle's centre. */
  keep: number;
  /** Height of the lifting ring above the section's base when it is clamped on. */
  ring: number;
  /** The plate that works the crane. */
  plate: { x: number; z: number };
  /** Lowest the base may be while the section travels sideways, and the height it is carried at. */
  travel: number;
  carry: number;
}

/** Top of every cradle's saddles. */
export const CRADLE_TOP = 1;
export const CRADLE_RADIUS = 3.3;
export const PLATE_RADIUS = 2.3;

const SE = Math.PI / 4;

function berth(
  index: number,
  label: string,
  x: number,
  z: number,
  yaw: number,
  rest: number,
  keep: number,
  ring: number,
  plate: readonly [number, number],
  travel: number,
  carry: number,
): Berth {
  const stage = ROCKET.stages[index];
  return { id: stage.id, index, label, x, z, yaw, rest, seat: STAGE_BASE[index], height: stage.height, keep, ring, plate: { x: plate[0], z: plate[1] }, travel, carry };
}

/**
 * The three sections, bottom first. Each waits on the far side of the crane from the pad, with
 * its plate on its own far side: from the plate the visitor looks past the section at the pad.
 * The bay hangs 0.4 m into its cradle (its hull begins above its engine bells).
 */
export const BERTHS: readonly Berth[] = [
  berth(0, 'CARGO BAY', PAD.x + 13.5, PAD.z + 10, SE, CRADLE_TOP - 0.4, 5.6, 8.1, [PAD.x + 19.1, PAD.z + 15.6], 3.6, 6.5),
  berth(1, 'TANKS', PAD.x + 24, PAD.z + 2, 0, CRADLE_TOP, 3.7, 11.1, [PAD.x + 25, PAD.z + 8.1], 5, STAGE_BASE[1] + 2.6),
  berth(2, 'NOSE', PAD.x + 12.5, PAD.z - 11.3, SE, CRADLE_TOP, 3.7, 7.5, [PAD.x + 17.15, PAD.z - 7.2], 5, STAGE_BASE[2] + 1.6),
];

/** Hook height (the top of the lifting frame) for a section whose base is at `base`. */
export function hookFor(b: Berth, base: number): number {
  return base + b.ring + CRANE.sling;
}

/** The hook waits this far above a section before it is clamped on. */
export const HOVER = 3;
/** An empty lifting frame travels with its hook at least this high: its ring then clears every waiting section. */
export const TRAVEL_EMPTY = 21;
/** Where the crane rests once the rocket is built: jib to the east-south-east, away from the pad. */
export const PARK = { slew: 4.2, reach: 8, hook: 30 } as const;

export const PAD_SLEW = slewTo(PAD.x, PAD.z);
export const PAD_REACH = reachTo(PAD.x, PAD.z);

/* ------------------------------------------------------------------ dressing */

/** The first thing a visitor reads: a rocket painted on the lane in front of the spawn, one cell per section. */
export const GLYPH = { x: 0, z0: SPAWN.z - 2.6, half: 1.15, cells: [2.1, 2.9, 3.1] } as const;
/** The point at which the place explains itself (the visitor arrives standing on it). */
export const INFO = { x: SPAWN.x, z: SPAWN.z - 1.5, radius: 3.6 } as const;

/** Tall floodlight masts, their heads turned to the pad: [x, z, height]. West of the pad and behind it. */
export const FLOODS: readonly (readonly [number, number, number])[] = [
  [PAD.x - 17.4, PAD.z + 7.4, 11],
  [PAD.x - 9.6, PAD.z - 11.4, 11],
];

/** Distance of (x, z) from the centre of the disc. */
export function fromCenter(x: number, z: number): number {
  return Math.hypot(x - CENTER.x, z - CENTER.z);
}
