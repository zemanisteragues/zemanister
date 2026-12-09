/**
 * The park's own coordinate frame, so the layout reads the way a visitor sees it on arrival:
 * `f` metres INTO the park from its centre along the arrival direction, `r` metres to the RIGHT
 * of that. A bearing is an angle from the arrival direction, positive to the right.
 */
import { zoneById } from '../../../config';
import type { Placement } from '../../props';

export const ZONE = zoneById('playground');

const H0 = ZONE.spawn.heading;
const FX = -Math.sin(H0);
const FZ = -Math.cos(H0);
const RX = Math.cos(H0);
const RZ = -Math.sin(H0);

export const CENTER_X = ZONE.center[0];
export const CENTER_Z = ZONE.center[1];

/** Where the visitor arrives, in park coordinates. */
export const SPAWN_F = (ZONE.spawn.x - CENTER_X) * FX + (ZONE.spawn.z - CENTER_Z) * FZ;
export const SPAWN_R = (ZONE.spawn.x - CENTER_X) * RX + (ZONE.spawn.z - CENTER_Z) * RZ;

export function worldX(f: number, r: number): number {
  return CENTER_X + f * FX + r * RX;
}

export function worldZ(f: number, r: number): number {
  return CENTER_Z + f * FZ + r * RZ;
}

/** Heading (types.ts convention) of something travelling or facing along a bearing. */
export function headingOf(bearing: number): number {
  return H0 - bearing;
}

/** Placement at park coordinates, facing / travelling along `bearing`. */
export function spot(f: number, r: number, bearing = 0, extra: Partial<Placement> = {}): Placement {
  return { x: worldX(f, r), z: worldZ(f, r), heading: headingOf(bearing), ...extra };
}

/** A straight line through the park that things are laid out along (a run-up, a flight path). */
export interface Lane {
  /** Heading of something travelling along it. */
  readonly heading: number;
  /** World X / Z of the point `s` metres along, `side` metres to the right. */
  x(s: number, side?: number): number;
  z(s: number, side?: number): number;
  /** The same point in park coordinates. */
  f(s: number, side?: number): number;
  r(s: number, side?: number): number;
  /** Placement at that point, travelling along the lane (turned `turn` further to the right). */
  spot(s: number, side?: number, turn?: number, extra?: Partial<Placement>): Placement;
  /** Distance along the lane of a world position. */
  along(x: number, z: number): number;
  /** Signed distance to the right of the lane of a world position. */
  across(x: number, z: number): number;
}

export function makeLane(f0: number, r0: number, bearing: number): Lane {
  const cos = Math.cos(bearing);
  const sin = Math.sin(bearing);
  const f = (s: number, side = 0): number => f0 + s * cos - side * sin;
  const r = (s: number, side = 0): number => r0 + s * sin + side * cos;
  const dirX = FX * cos + RX * sin;
  const dirZ = FZ * cos + RZ * sin;
  const ox = worldX(f0, r0);
  const oz = worldZ(f0, r0);
  return {
    heading: headingOf(bearing),
    f,
    r,
    x: (s, side = 0) => worldX(f(s, side), r(s, side)),
    z: (s, side = 0) => worldZ(f(s, side), r(s, side)),
    spot: (s, side = 0, turn = 0, extra = {}) => spot(f(s, side), r(s, side), bearing + turn, extra),
    along: (x, z) => (x - ox) * dirX + (z - oz) * dirZ,
    // The right-hand normal of (dirX, dirZ) on the ground plane.
    across: (x, z) => (x - ox) * -dirZ + (z - oz) * dirX,
  };
}
