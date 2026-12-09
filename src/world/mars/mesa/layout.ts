/**
 * Where everything at High Table stands, in scene coordinates.
 *
 * The course runs due north on the line x = X0: the foot disc and its start mark, the arch, the
 * ramp (z = +19 up to z = -25), the level top (from z = -42), the refill gate, the hop marks and
 * the sheer north lip. North of the lip lies the landing strip, measured in metres from the lip.
 * South is +Z, so "further along the course" is a SMALLER z.
 */
import { MARS_CLEAR, MARS_LANDFORMS, zoneById } from '../../../config';

export const ZONE = zoneById('mesa');
export const LEAP_ID = 'mesa.leap';

/** The runway's axis. */
export const X0 = ZONE.center[0];
export const FOOT_Z = ZONE.center[1];

const mesa = MARS_LANDFORMS.find((form) => form.kind === 'mesa');
/** Centre of the mesa and the height of its level top. */
export const MESA_X = mesa?.kind === 'mesa' ? mesa.center[0] : X0;
export const MESA_Z = mesa?.kind === 'mesa' ? mesa.center[1] : -55;
export const TOP_Y = mesa?.kind === 'mesa' ? mesa.height : 15;

/**
 * The straight north lip, as the terrain builds it: the last level ground is at z = -85.94 and
 * one sheer facet drops 15 m from there. Distances are measured from this line.
 */
export const LIP_Z = -85.94;
/** The lip is straight and full height between these x. */
export const LIP_WEST = X0 - 13;
export const LIP_EAST = X0 + 25;

/** Where the rover waits for the start, facing north. */
export const START = { x: X0, z: 43, heading: 0 } as const;
/** The arch over the road, at the north edge of the foot disc. */
export const ARCH_Z = 31.5;

/** The ramp: its foot, its head, and where the top is level. The road is 8 m wide, the ramp level over 16. */
export const RAMP_FOOT_Z = 19;
export const RAMP_HEAD_Z = -25;
export const TOP_FROM_Z = -42;
export const ROAD_HALF = 4;

/** The boost refill gate across the runway on the level top. */
export const GATE = { z: -46, half: 6.4 } as const;
/** Where a hop still carries over the lip at full boost and beats the gold mark: the painted hop marks. */
export const HOP_FROM_Z = -80;

const strip = MARS_CLEAR.find((clear) => clear.id === 'leap-landing');
/** The landing strip: a landing counts within `half` metres of the axis. Level from 9 m to 64 m out. */
export const STRIP = {
  half: strip?.halfWidth ?? 17,
  /** Distance lines, metres from the lip. */
  first: 5,
  last: 60,
  step: 5,
} as const;

/** The results board across the far end of the strip, facing the lip. */
export const BOARD = { x: X0, z: -153, width: 10, height: 5, clearance: 2.4 } as const;

/** The lookout on the south-west corner of the top, well away from the runway. */
export const LOOKOUT = { x: X0 - 23, z: -34.5 } as const;

/** The marked way round the west side of the mesa, from the strip back towards the foot: an arc about the mesa's centre. */
export const WAY_BACK = { radius: 47, from: 24, to: 150 } as const;

/** Scene z of the point `metres` north of the lip. */
export function stripZ(metres: number): number {
  return LIP_Z - metres;
}

/** A point on the way back: `degrees` round from north towards the west. */
export function wayBack(degrees: number, radius: number = WAY_BACK.radius): { x: number; z: number } {
  const a = (degrees * Math.PI) / 180;
  return { x: MESA_X - radius * Math.sin(a), z: MESA_Z - radius * Math.cos(a) };
}
