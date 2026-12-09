/**
 * The stadium's own frame and its measurements.
 *
 * Everything is laid out as the visitor sees it on arrival: the origin is the centre spot,
 * +X runs to the visitor's RIGHT along the length of the pitch, +Z runs BACK towards the road
 * in (the spawn point is at z = +35), +Y is up. A local heading of 0 faces -Z, into the place.
 */
import * as THREE from 'three';
import { zoneById } from '../../../config';

export const ZONE = zoneById('stadium');

/** World heading of the local -Z axis: the direction of arrival. */
export const YAW = ZONE.spawn.heading;
const COS = Math.cos(YAW);
const SIN = Math.sin(YAW);
const CX = ZONE.center[0];
const CZ = ZONE.center[1];

export function worldX(x: number, z: number): number {
  return CX + x * COS + z * SIN;
}

export function worldZ(x: number, z: number): number {
  return CZ - x * SIN + z * COS;
}

export function localX(wx: number, wz: number): number {
  return (wx - CX) * COS - (wz - CZ) * SIN;
}

export function localZ(wx: number, wz: number): number {
  return (wx - CX) * SIN + (wz - CZ) * COS;
}

/** A world-space direction or velocity, turned into the stadium frame. */
export function turnX(dx: number, dz: number): number {
  return dx * COS - dz * SIN;
}

export function turnZ(dx: number, dz: number): number {
  return dx * SIN + dz * COS;
}

/** The other way: a direction of the stadium frame, in world space. */
export function unturnX(x: number, z: number): number {
  return x * COS + z * SIN;
}

export function unturnZ(x: number, z: number): number {
  return -x * SIN + z * COS;
}

/** World heading (types.ts convention) of something facing a local heading. */
export function worldHeading(local: number): number {
  return YAW + local;
}

/** A group whose local space is the stadium frame. */
export function makeRoot(name: string): THREE.Group {
  const root = new THREE.Group();
  root.name = name;
  root.position.set(CX, 0, CZ);
  root.rotation.y = YAW;
  return root;
}

/** The pitch. Lengths in metres; `half*` are measured from the centre spot. */
export const PITCH = {
  halfLength: 23,
  halfWidth: 15,
  /** Where the boards stand: beyond the goal lines and beyond the touchlines. */
  boardX: 24.2,
  boardZ: 16.6,
  /** Bold enough to stay whole from the low chase camera half a pitch away. */
  line: 0.28,
  circle: 6,
  boxDepth: 11,
  boxHalf: 11,
  areaDepth: 4,
  areaHalf: 7.5,
  /** Penalty spot, from the goal line. */
  spot: 8.5,
  arc: 4.5,
} as const;

/** Clear opening of a goal mouth, and how deep the net runs at the bar and at the ground. */
export const GOAL = {
  half: 5,
  height: 3.8,
  depthTop: 1.7,
  depth: 3.2,
  post: 0.32,
} as const;

export const BOARD = { height: 1.1, thick: 0.3 } as const;

/** Openings in the boards for the rover: [from, to] along the run. */
export const GAPS = {
  /** In the near touchline, facing the gate. */
  entrance: [-4.6, 4.6],
  /** In each goal line, on the near side of the goal, where the ring roads come in. */
  end: [6, 14.4],
} as const;

/** Height of the light gates across those openings: the ball is turned back below this. */
export const GATE_TOP = 1.8;

export const BALL_RADIUS = 0.9;

/** Seen from above, is (x, z) on the playing surface inside the boards? */
export function insideBoards(x: number, z: number, margin = 0): boolean {
  return Math.abs(x) < PITCH.boardX - margin && Math.abs(z) < PITCH.boardZ - margin;
}
