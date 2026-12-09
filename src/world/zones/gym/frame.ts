/**
 * The gym's own coordinate frame, so the layout reads the way a visitor sees it on arrival:
 * `f` metres INTO the yard from its centre along the arrival direction, `r` metres to the RIGHT.
 *
 * Everything that never moves is modelled in a group turned to this frame, where a point (f, r)
 * at height y is the local position (r, y, -f).
 */
import { zoneById } from '../../../config';

export const ZONE = zoneById('gym');

/** Heading of someone driving in along the main road. */
export const H0 = ZONE.spawn.heading;
const FX = -Math.sin(H0);
const FZ = -Math.cos(H0);
const RX = Math.cos(H0);
const RZ = -Math.sin(H0);

export const CENTER_X = ZONE.center[0];
export const CENTER_Z = ZONE.center[1];

export function worldX(f: number, r: number): number {
  return CENTER_X + f * FX + r * RX;
}

export function worldZ(f: number, r: number): number {
  return CENTER_Z + f * FZ + r * RZ;
}

/** Distance into the yard of a world position. */
export function alongOf(x: number, z: number): number {
  return (x - CENTER_X) * FX + (z - CENTER_Z) * FZ;
}

/** Distance to the right of the arrival axis of a world position. */
export function acrossOf(x: number, z: number): number {
  return (x - CENTER_X) * RX + (z - CENTER_Z) * RZ;
}

/** Local position, in the frame group, of the point (f, r) at height y. */
export function at(f: number, r: number, y = 0): [number, number, number] {
  return [r, y, -f];
}

/* ------------------------------------------------------------------ layout */

/** Sled lane: runs straight into the yard on the left. Distances along it are `f`. */
export const LANE = {
  r: -14,
  half: 2.6,
  /** Where the sled's centre rests, and where its nose is then (the 0 m line). */
  home: -4,
  nose: 1.1,
  length: 20,
  /** Face of the buffer at the far end. */
  buffer: 19.4,
  /** Where the rover waits for the start. */
  mark: -10.5,
} as const;

/** Agility court: on the right, running the same way, with a crash pad to stop at beyond the last line. */
export const COURT = {
  r: 12,
  half: 3.2,
  /** The start line; the lines to touch are this far beyond it. */
  start: 2.5,
  lines: [5, 10, 15],
  /** Distance from the last line to the face of the crash pad. */
  overrun: 3.3,
} as const;

/** Jump boxes: a staircase of three, rising away from the visitor. */
export const BOXES = {
  r: -7.5,
  half: 2.1,
  from: 7.5,
  length: 4.5,
  heights: [1.0, 1.6, 2.1],
} as const;

/** The rig: a tall mast with two arms. Punch bags hang from the lower one. */
export const RIG = {
  f: 17,
  r: 1.5,
  height: 15.5,
  armY: 5.4,
  /** Distance of each bag from the mast along the arm. */
  bagReach: 3,
  bannerY: 7.9,
} as const;

/** The gateway: far enough from the arriving camera, and tall enough, to show the rig's banner under its header. */
export const GATE_F = -13.1;
export const BOARD = { f: 21.32, r: -12.5 } as const;
export const RACK = { f: -12.5, r: 18.6, length: 9 } as const;
/**
 * The trainer bot: just inside the gateway, in the lee of its right-hand post. Whatever could
 * run into it there would have met the post first, and it is out of the run-out behind the
 * shuttle's start line, where a rover that has just finished is still rolling.
 */
export const BOT = { f: -11, r: 6.4 } as const;
