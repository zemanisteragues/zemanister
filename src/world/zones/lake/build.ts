/**
 * Everything the lake builds for itself, sculpted in the lake frame (frame.ts) and merged: the
 * start pier with its launch lip and timing gantry, the diving tower, the float out in the
 * lake, the turn markers, the pointer and painted trail to the dive, and the lamps round the
 * shore. One lit mesh, one mesh of fixed lights and three small meshes of signal lights that
 * change colour with the race.
 */
import * as THREE from 'three';
import { PALETTE } from '../../../config';
import { glow } from '../../materials';
import { KIT_COLORS, Sculpt, painted } from '../../props';
import type { ColliderSpec, PropMeta } from '../../props';
import { ARCH_Z, DIVE, ISLAND, LANES, LANE_HALF, LANE_WIDTH, PIER, TOWER, TURN_REACH, TURN_Z, WATER_LEVEL, facing } from './frame';

type V3 = readonly [number, number, number];

const C = KIT_COLORS;
const BLUE = PALETTE.water;
const GOLD = PALETTE.accent3;
const TAU = Math.PI * 2;

/** Height of the timing board's centre and its size: the screen itself is added by the zone. */
export const BOARD = { y: 5.4, z: PIER.front + 0.5, width: 11.6, height: 1.45, depth: 0.34 } as const;
/**
 * The turn markers: two spar buoys `reach` either side of the middle, each carrying a distance
 * board (centre `board` from the middle) high on its inner side. Like the ropes and the boom
 * they are not solid: nothing stands in open water that a swimmer could snag on.
 */
export const BANNER = { y: 3.4, z: TURN_Z - 0.6, width: 2.5, height: 1, reach: TURN_REACH, board: TURN_REACH - 0.3 - 1.25 } as const;
/**
 * The pointer to the long dive, hung off the left pylon of the entrance arch where the arrival
 * view has it: the dive's start lies just outside that view, and the board points straight at
 * it. `x`, `z` is the end bolted to the pylon; the board runs `length` from there along `yaw`
 * and hangs clear of anything the rover can reach.
 */
export const SIGN = { x: -7.5, y: 5, z: ARCH_Z + 0.55, yaw: 0.45, length: 3.1, height: 1, text: 1.25 } as const;
/** The chevrons painted from beside the arrival spot to the dive's start: the first one, and the step to the next. */
export const TRAIL = { x: -2.9, z: DIVE.pad + 0.2, pitch: 2.3, count: 5 } as const;
/**
 * The duck sits in the middle of the float, with a rover's length of deck all round it: off
 * to one side it turned the far side of the deck into a dead end.
 */
const DUCK = { x: ISLAND.x, y: ISLAND.top + 0.14, z: ISLAND.z } as const;
/** The card panel on the tower: size, height of its centre, and how far it stands off the tower's axis. */
export const PANEL = { width: 3.4, height: 1.9, y: 2.75, offset: 1.17 } as const;
/** Top of the tower's roof, where its flag stands. */
export const TOWER_TOP = 12.6;
/** Height of the gantry posts above the pier's side walls. */
const POST = 5.4;
/** Top of the gantry posts, where the beach flags stand. */
export const GANTRY_TOP = PIER.deck + 0.95 + POST;
/**
 * Ground lamps round the lake: local [x, z]. They stand back from the water, five metres or
 * more outside the basin's rim, so the shore itself stays clear, and out of the three ways in.
 */
const SHORE_LAMPS: readonly (readonly [number, number])[] = [
  [33.5, 8],
  [27, 21],
  [-33.5, 4.5],
  [-25, -23.5],
  [-20.6, 36],
];
/** Height of a shore lamp, and the top of the foot that stays standing when one is knocked over. */
const SHORE_LAMP_HEIGHT = 4.4;
const SHORE_LAMP_FOOT = 0.34;

/**
 * One shore lamp, for the zone to make solid and breakable: where it stands in the lake frame
 * (its foot is on the frame's y = 0), and its sizes. Its drawing is part of the merged meshes.
 */
export interface ShoreLamp {
  x: number;
  z: number;
  height: number;
  /** Top of the foot block, which is left behind as a stump. */
  foot: number;
}

/** A hex colour scaled in brightness, for lights that share one material. */
function dim(hex: string, k: number): string {
  return `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;
}

export interface SignalLight {
  /** Colour and brightness (above about 1.3 it blooms). */
  set(color: string, intensity: number): void;
}

export interface LakeBuild {
  /** In the lake frame: give it the frame's transform. Carries its colliders as kit metadata. */
  object: THREE.Group;
  /** The two merged meshes: everything painted, and the lights that never change. */
  body: THREE.Mesh;
  fixed: THREE.Mesh;
  /**
   * The lamps round the shore. They are drawn in `body` and `fixed` but are NOT in the
   * object's collider list: the zone gives each its own colliders, so that it can break.
   */
  shoreLamps: readonly ShoreLamp[];
  /** The duck on the float, a mesh of its own so it can be squeezed. */
  duck: THREE.Mesh;
  /** Under the timing board, facing the start. */
  startLight: SignalLight;
  /** The touch pads on the start wall and the bar facing the water. */
  wallLight: SignalLight;
  /** The turn markers. */
  turnLight: SignalLight;
  dispose(): void;
}

export function buildLake(detail: number): LakeBuild {
  const rich = detail >= 0.6;
  const s = new Sculpt();
  /** Fixed lights: one material, the hue is in the vertex colours. */
  const l = new Sculpt();
  const startL = new Sculpt();
  const wallL = new Sculpt();
  const turnL = new Sculpt();
  const colliders: ColliderSpec[] = [];

  const lampWarm = dim(PALETTE.accent3, 1);
  const lampBlue = dim(BLUE, 1);
  const lampGlass = dim(PALETTE.glass, 0.62);

  /** Lamp post standing at height `y`; with `base` it stands on a foot block on the ground. */
  const lamp = (x: number, y: number, z: number, height: number, base: boolean): void => {
    if (base) {
      s.box(0.46, 0.24, 0.46, C.trim, { p: [x, y + 0.12, z] });
      s.box(0.3, 0.1, 0.3, C.hull, { p: [x, y + SHORE_LAMP_FOOT - 0.05, z] });
    }
    s.cyl(0.06, 0.085, height - 0.5, 6, C.trimLight, { p: [x, y + (height - 0.5) / 2, z] });
    s.cyl(0.11, 0.11, 0.14, 6, BLUE, { p: [x, y + 1.2, z] });
    s.cyl(0.14, 0.4, 0.17, 8, C.hull, { p: [x, y + height - 0.03, z] });
    s.cyl(0.43, 0.43, 0.045, 8, C.trim, { p: [x, y + height - 0.12, z] });
    l.cyl(0.21, 0.16, 0.25, 8, lampWarm, { p: [x, y + height - 0.27, z] });
  };

  /** Life ring: its hole looks along local z before `yaw`. */
  const lifeRing = (x: number, y: number, z: number, yaw: number): void => {
    s.push({ p: [x, y, z], r: [0, yaw, 0] });
    s.torus(0.4, 0.115, 6, rich ? 12 : 8, C.orange);
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      s.box(0.27, 0.2, 0.27, C.hull, { p: [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0], r: [0, 0, a] });
    }
    s.pop();
  };

  /* -------------------------------------------------------------- the pier */

  {
    const { front: F, back: K, half: HW, wall: T, deck: D, lipFoot, lipHeight } = PIER;
    const mid = (F + K) / 2;
    const length = K - F;
    const outer = HW + T;
    const lipTop = D + lipHeight;

    // Solid from under the bed to the deck: nothing can get beneath it.
    s.box(outer * 2, 2.6, length, C.trim, { p: [0, D - 0.05 - 1.3, mid] });
    s.box(HW * 2, 0.05, length, C.shade, { p: [0, D - 0.025, mid] });
    s.box(HW * 2, 0.02, 0.5, BLUE, { p: [0, D + 0.005, K - 0.25] });
    for (let i = 1; i < LANES; i++) s.box(0.12, 0.02, K - 0.9 - lipFoot, C.trim, { p: [-LANE_HALF + i * LANE_WIDTH, D + 0.005, (K - 0.9 + lipFoot) / 2] });
    colliders.push({ shape: 'box', half: [outer, 1.3, length / 2], at: [0, D - 1.3, mid] });

    // The launch lip: one wedge right across, so there is no gap between "blocks" to wedge in.
    const slope = (xa: number, xb: number, color: string): void => {
      s.quad([xa, D + 0.002, lipFoot], [xb, D + 0.002, lipFoot], [xb, lipTop, F + 0.2], [xa, lipTop, F + 0.2], color);
    };
    slope(-HW, -LANE_HALF - 0.1, BLUE);
    slope(LANE_HALF + 0.1, HW, BLUE);
    for (let i = 0; i <= LANES; i++) {
      const x = -LANE_HALF + i * LANE_WIDTH;
      slope(x - 0.1, x + 0.1, C.trim);
      if (i < LANES) slope(x + 0.1, x + LANE_WIDTH - 0.1, C.hull);
    }
    s.box(HW * 2, lipHeight + 0.3, 0.2, C.trim, { p: [0, D + (lipHeight - 0.3) / 2, F + 0.1] });
    const lip: number[] = [];
    for (const x of [-HW, HW]) lip.push(x, D, lipFoot, x, lipTop, F + 0.2, x, lipTop, F, x, D, F);
    colliders.push({ shape: 'hull', points: lip, friction: 0.95 });

    // The start wall, with a touch pad for each lane just above the water.
    s.box(outer * 2, 1.5 + lipHeight, 0.08, C.hull, { p: [0, D + lipHeight / 2 - 0.75, F - 0.04] });
    s.box(outer * 2, 0.16, 0.1, BLUE, { p: [0, lipTop - 0.08, F - 0.05] });
    for (let i = 0; i < LANES; i++) {
      const x = -LANE_HALF + (i + 0.5) * LANE_WIDTH;
      s.box(LANE_WIDTH - 0.6, 0.66, 0.05, C.trim, { p: [x, WATER_LEVEL + 0.45, F - 0.085] });
      wallL.box(LANE_WIDTH - 0.9, 0.42, 0.05, '#ffffff', { p: [x, WATER_LEVEL + 0.45, F - 0.11] });
    }

    // Side walls: too tall to mount, so the only way off the deck is the dive.
    for (const side of [-1, 1]) {
      const x = side * (HW + T / 2);
      s.box(T, 0.9, length, C.hull, { p: [x, D + 0.45, mid] });
      s.box(T + 0.12, 0.1, length + 0.12, C.trim, { p: [x, D + 0.95, mid] });
      s.box(T + 0.04, 0.2, length - 0.8, BLUE, { p: [x, D + 0.5, mid] });
      colliders.push({ shape: 'box', half: [T / 2, 0.5, length / 2], at: [x, D + 0.5, mid] });

      // Life rings on short posts along the wall top, facing outwards.
      for (const z of rich ? [F + 2.6, F + 5.6] : [F + 4.1]) {
        s.box(0.1, 0.9, 0.1, C.trim, { p: [x, D + 1.4, z] });
        lifeRing(x + side * 0.12, D + 1.62, z, Math.PI / 2);
      }
      lamp(x, D + 1, K - 0.5, 3.4, false);
      colliders.push({ shape: 'cylinder', halfHeight: 1.7, radius: 0.1, at: [x, D + 2.7, K - 0.5] });

      // Gantry post.
      const zg = BOARD.z;
      s.box(0.5, POST, 0.5, C.hull, { p: [x, D + 0.95 + POST / 2, zg] });
      s.box(0.56, 0.36, 0.56, BLUE, { p: [x, 3.2, zg] });
      s.box(0.7, 0.2, 0.7, C.trim, { p: [x, GANTRY_TOP - 0.1, zg] });
      colliders.push({ shape: 'box', half: [0.25, POST / 2, 0.25], at: [x, D + 0.95 + POST / 2, zg] });
    }

    // A rescue float racked on the outside of the right wall.
    {
      const x = outer + 0.2;
      const z = F + 4.2;
      const lie: V3 = [Math.PI / 2, 0, 0];
      s.cyl(0.15, 0.15, 0.9, 8, C.danger, { p: [x, 0.62, z], r: lie });
      s.cyl(0.158, 0.158, 0.22, 8, C.hull, { p: [x, 0.62, z], r: lie });
      s.cyl(0.03, 0.15, 0.3, 8, C.danger, { p: [x, 0.62, z + 0.6], r: lie });
      s.cyl(0.03, 0.15, 0.3, 8, C.danger, { p: [x, 0.62, z - 0.6], r: [-Math.PI / 2, 0, 0] });
      for (const dz of [-0.3, 0.3]) s.box(0.24, 0.07, 0.07, C.trim, { p: [x - 0.1, 0.45, z + dz] });
    }

    // The timing board over the start: frame here, the screen is the zone's.
    s.box(outer * 2 - 0.5, BOARD.height + 0.3, BOARD.depth, C.trim, { p: [0, BOARD.y, BOARD.z] });
    s.box(outer * 2 - 1.1, BOARD.height - 0.15, 0.04, C.hull, { p: [0, BOARD.y, BOARD.z - BOARD.depth / 2 - 0.01] });
    s.box(outer * 2 - 1.1, 0.16, 0.05, BLUE, { p: [0, BOARD.y - 0.42, BOARD.z - BOARD.depth / 2 - 0.02] });
    colliders.push({ shape: 'box', half: [outer - 0.25, BOARD.height / 2 + 0.15, BOARD.depth / 2], at: [0, BOARD.y, BOARD.z] });
    const bar = BOARD.y - BOARD.height / 2 - 0.21;
    startL.box(outer * 2 - 1.4, 0.12, 0.12, '#ffffff', { p: [0, bar, BOARD.z + 0.12] });
    wallL.box(outer * 2 - 1.4, 0.12, 0.12, '#ffffff', { p: [0, bar, BOARD.z - 0.12] });

    // A painted run from the arch to the deck.
    for (const side of [-1, 1]) s.quad([side * HW - 0.12, 0.03, K + 3.6], [side * HW + 0.12, 0.03, K + 3.6], [side * HW + 0.12, 0.03, K], [side * HW - 0.12, 0.03, K], BLUE);
  }

  /* ----------------------------------------------------------- dive ramp */

  // Chevrons on the ground leading up to the ramp.
  for (let i = 0; i < 2; i++) {
    const z = DIVE.foot + 1.3 + i * 1.3;
    const arm = 1.3;
    const thick = 0.42;
    const y = 0.03;
    s.quad([DIVE.x - arm, y, z + 0.6], [DIVE.x, y, z - 0.6 + thick], [DIVE.x, y, z - 0.6], [DIVE.x - arm, y, z + 0.6 - thick], BLUE);
    s.quad([DIVE.x + arm, y, z + 0.6], [DIVE.x + arm, y, z + 0.6 - thick], [DIVE.x, y, z - 0.6], [DIVE.x, y, z - 0.6 + thick], BLUE);
  }

  // A trail of chevrons from the arrival spot to the dive's start, and the board that points at
  // it. The trail begins close beside the arriving rover, where a narrow phone screen still has it.
  for (let i = 0; i < TRAIL.count; i++) {
    const x = TRAIL.x - i * TRAIL.pitch;
    const z = TRAIL.z;
    const arm = 0.9;
    const thick = 0.4;
    const y = 0.03;
    s.quad([x + 0.6, y, z + arm], [x - 0.6 + thick, y, z], [x - 0.6, y, z], [x + 0.6 - thick, y, z + arm], BLUE);
    s.quad([x + 0.6, y, z - arm], [x + 0.6 - thick, y, z - arm], [x - 0.6, y, z], [x - 0.6 + thick, y, z], BLUE);
  }
  {
    const { length, height } = SIGN;
    const point = 0.6;
    s.push({ p: [SIGN.x, SIGN.y, SIGN.z], r: [0, SIGN.yaw, 0] });
    l.push({ p: [SIGN.x, SIGN.y, SIGN.z], r: [0, SIGN.yaw, 0] });
    // The board is an arrow: its point is its far end.
    s.prism([[-(length - point), -height / 2], [0, -height / 2], [0, height / 2], [-(length - point), height / 2], [-length, 0]], 0.1, C.trim);
    s.box(0.5, 0.12, 0.12, C.hull, { p: [0.2, height / 2 - 0.2, 0] });
    s.box(0.5, 0.12, 0.12, C.hull, { p: [0.2, -height / 2 + 0.2, 0] });
    for (const dy of [-1, 1]) l.box(length - point - 0.1, 0.07, 0.14, lampBlue, { p: [-(length - point) / 2, dy * (height / 2 + 0.035), 0] });
    s.pop();
    l.pop();
  }

  /* ------------------------------------------------------------ the tower */

  {
    const yaw = facing(TOWER.x, TOWER.z, 0, 0);
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    /** A point of the tower (its front is its own -z) in the lake frame. */
    const at = (x: number, y: number, z: number): V3 => [TOWER.x + x * cos + z * sin, y, TOWER.z - x * sin + z * cos];
    const turn: V3 = [0, yaw, 0];

    s.push({ p: [TOWER.x, 0, TOWER.z], r: turn });
    l.push({ p: [TOWER.x, 0, TOWER.z], r: turn });
    s.cyl(2.5, 2.8, 0.6, 8, C.trim, { p: [0, 0.3, 0] });
    s.cyl(2.1, 2.3, 0.3, 8, C.hull, { p: [0, 0.75, 0] });
    colliders.push({ shape: 'cylinder', halfHeight: 0.45, radius: 2.75, at: [TOWER.x, 0.45, TOWER.z] });

    // Shaft: lake blue, with a white collar wherever a platform is bolted on.
    const shaftTop = TOWER_TOP - 1.9;
    const platforms: readonly (readonly [number, number])[] = [
      [3.9, 3],
      [6.4, 3.7],
      [8.9, 4.4],
    ];
    let from = 0.9;
    for (const [y] of platforms) {
      s.box(2, y - 0.3 - from, 2, BLUE, { p: [0, (from + y - 0.3) / 2, 0] });
      s.box(2.12, 0.6, 2.12, C.hull, { p: [0, y, 0] });
      from = y + 0.3;
    }
    s.box(2, shaftTop - from, 2, BLUE, { p: [0, (from + shaftTop) / 2, 0] });
    colliders.push({ shape: 'box', half: [1.06, (shaftTop - 0.9) / 2, 1.06], at: [TOWER.x, (shaftTop + 0.9) / 2, TOWER.z], rot: turn });

    // Diving platforms reaching out over the shore, longer the higher they are.
    for (const [y, reach] of platforms) {
      const tip = -(1 + reach);
      s.box(2.2, 0.22, reach, C.hull, { p: [0, y + 0.19, -(1 + reach / 2)] });
      s.box(2.3, 0.3, 0.3, BLUE, { p: [0, y + 0.19, tip] });
      for (const side of [-1, 1]) s.beam([side * 0.8, y - 1.7, -1], [side * 0.8, y + 0.05, -(1 + reach * 0.72)], 0.14, 0.14, C.trim);
      l.box(1.7, 0.1, 0.08, lampBlue, { p: [0, y + 0.19, tip - 0.17] });
      colliders.push({ shape: 'box', half: [1.1, 0.15, reach / 2], at: at(0, y + 0.19, -(1 + reach / 2)), rot: turn });
    }

    // Lifeguard cabin, lamp and roof.
    s.box(3.5, 0.2, 3.5, C.trim, { p: [0, shaftTop + 0.1, 0] });
    s.box(2.8, 1.5, 2.8, C.hull, { p: [0, shaftTop + 0.95, 0] });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) s.box(0.34, 1.5, 0.34, C.trim, { p: [sx * 1.3, shaftTop + 0.95, sz * 1.3] });
    l.box(2.86, 0.62, 2.86, lampGlass, { p: [0, shaftTop + 1.1, 0] });
    s.box(3.7, 0.22, 3.7, BLUE, { p: [0, TOWER_TOP - 0.11, 0] });
    s.cyl(0.42, 0.8, 0.36, 8, C.trim, { p: [0, TOWER_TOP + 0.18, 0] });
    l.ball(0.42, 8, 5, lampBlue, { p: [1.2, TOWER_TOP + 0.4, 1.2] });
    s.cyl(0.1, 0.1, 0.3, 6, C.trim, { p: [1.2, TOWER_TOP + 0.1, 1.2] });
    colliders.push({ shape: 'box', half: [1.75, 1.05, 1.75], at: [TOWER.x, shaftTop + 0.95, TOWER.z], rot: turn });

    // A backing plate on the side that looks at the arrival beach: the zone hangs its card there.
    s.box(0.12, PANEL.height + 0.24, PANEL.width + 0.24, C.trim, { p: [-1.1, PANEL.y, 0] });
    l.box(0.1, 0.08, PANEL.width, lampBlue, { p: [-1.2, PANEL.y + PANEL.height / 2 + 0.2, 0] });

    // Ladder up the back.
    for (const side of [-1, 1]) s.box(0.07, shaftTop - 0.9, 0.07, C.trimLight, { p: [side * 0.3, (shaftTop + 0.9) / 2, 1.07] });
    for (let y = 1.4; y < shaftTop - 0.2; y += rich ? 0.6 : 1.2) s.box(0.6, 0.05, 0.05, C.trimLight, { p: [0, y, 1.07] });
    s.pop();
    l.pop();
  }

  /* ------------------------------------------------------------ the float */

  {
    const { x, z, deck, rim, top, bottom } = ISLAND;
    const sides = 14;
    s.push({ p: [x, 0, z] });
    l.push({ p: [x, 0, z] });
    // A shallow cone: the skirt slopes under the water all the way round, so a swimming rover
    // runs aground on it and drives up, like a beach.
    s.cyl(deck, rim, top - bottom, sides, C.shade, { p: [0, (top + bottom) / 2, 0] });
    s.cyl(deck, deck, 0.05, sides, BLUE, { p: [0, top + 0.01, 0] });
    s.cyl(deck - 0.16, deck - 0.16, 0.05, sides, C.hull, { p: [0, top + 0.03, 0] });
    const pitch = Math.atan2(top - bottom, rim - deck);
    const reach = ((deck + rim) / 2) * Math.cos(Math.PI / sides);
    for (let k = 0; k < sides; k += 2) {
      s.push({ r: [0, (k * TAU) / sides, 0] });
      s.box(1.0, 0.05, 2.0, GOLD, { p: [0, (top + bottom) / 2 + 0.035, reach], r: [pitch, 0, 0] });
      s.pop();
    }
    for (let k = 0; k < sides; k++) {
      const a = ((k + 0.5) * TAU) / sides;
      l.cyl(0.09, 0.11, 0.08, 6, lampBlue, { p: [Math.sin(a) * (deck - 0.36), top + 0.09, Math.cos(a) * (deck - 0.36)] });
    }
    // The duck's plinth.
    s.cyl(1.05, 1.15, 0.14, 10, C.trim, { p: [0, top + 0.07, 0] });
    l.sector(0.88, 1.0, 0, TAU, lampWarm, top + 0.146);
    s.pop();
    l.pop();

    const hull: number[] = [];
    // What stops a rover at the duck: a collar round it at the height of the rover's nose and
    // up, widening towards the top. Nothing of it is down where the wheels feel for ground (a
    // rover that rammed a solid post stood its front wheels on it and stayed propped up), and
    // the overhang pushes a nose that comes in high back down onto the deck.
    const guard: number[] = [];
    for (let k = 0; k < sides; k++) {
      const a = (k * TAU) / sides;
      const sin = Math.sin(a);
      const cos = Math.cos(a);
      hull.push(x + sin * rim, bottom, z + cos * rim, x + sin * deck, top + 0.03, z + cos * deck);
      guard.push(DUCK.x + sin * 1.25, top + 0.8, DUCK.z + cos * 1.25, DUCK.x + sin * 2.1, top + 3.4, DUCK.z + cos * 2.1);
    }
    colliders.push(
      { shape: 'hull', points: hull, friction: 0.95 },
      { shape: 'cylinder', halfHeight: 0.07, radius: 1.1, at: [x, top + 0.07, DUCK.z] },
      { shape: 'hull', points: guard, friction: 0, restitution: 0 },
    );
  }

  /* ------------------------------------------------------ the turn markers */

  {
    const z = BANNER.z;
    const top = BANNER.y + BANNER.height / 2 + 1.25;
    for (const side of [-1, 1]) {
      const x = side * BANNER.reach;
      // Anchored spar buoys, standing in the water.
      s.cyl(0.14, 0.14, top - WATER_LEVEL + 0.9, 8, C.hull, { p: [x, (top + WATER_LEVEL - 0.9) / 2, z] });
      for (const y of [WATER_LEVEL + 1.7, WATER_LEVEL + 3.3]) s.cyl(0.17, 0.17, 0.5, 8, BLUE, { p: [x, y, z] });
      s.cyl(0.56, 0.56, 0.5, 10, C.orange, { p: [x, WATER_LEVEL + 0.05, z] });
      s.cyl(0.36, 0.56, 0.26, 10, C.hull, { p: [x, WATER_LEVEL + 0.43, z] });
      s.cyl(0.2, 0.2, 0.1, 8, C.trim, { p: [x, top + 0.05, z] });
      turnL.ball(0.27, 8, 5, '#ffffff', { p: [x, top + 0.34, z] });
    }
    // A line of pennants between them. The middle stays open, boards and pennants both: they
    // would hang between the chase camera and a rover parked on the float.
    const sag = 0.4;
    const line = (t: number): V3 => [(t * 2 - 1) * BANNER.reach, top - 0.15 - sag * 4 * t * (1 - t), z];
    const steps = rich ? 16 : 8;
    for (let i = 0; i < steps; i++) s.beam(line(i / steps), line((i + 1) / steps), 0.05, 0.05, C.trim);
    const flags = rich ? 14 : 8;
    const half = 0.3 / (BANNER.reach * 2);
    for (let i = 0; i < flags; i++) {
      const t = (i + 0.5) / flags;
      if (Math.abs(t * 2 - 1) * BANNER.reach < 4.6) continue;
      const a = line(t - half);
      const b = line(t + half);
      const tip: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.7, z];
      const tint = i % 2 === 0 ? BLUE : C.hull;
      s.tri(a, b, tip, tint);
      s.tri(b, a, tip, tint);
    }
    for (const side of [-1, 1]) {
      const x = side * BANNER.board;
      s.box(BANNER.width, BANNER.height, 0.08, C.trim, { p: [x, BANNER.y, z] });
      s.box(0.5, 0.1, 0.1, C.trim, { p: [side * (BANNER.reach - 0.2), BANNER.y, z] });
      for (const dy of [-1, 1]) turnL.box(BANNER.width + 0.1, 0.07, 0.12, '#ffffff', { p: [x, BANNER.y + dy * (BANNER.height / 2 + 0.035), z] });
    }
  }

  /* ----------------------------------------------------------- shore lamps */

  // Solid, but not through the list above: the zone makes their colliders (see ShoreLamp).
  const shoreLamps: ShoreLamp[] = [];
  for (const [x, z] of SHORE_LAMPS) {
    lamp(x, 0, z, SHORE_LAMP_HEIGHT, true);
    shoreLamps.push({ x, z, height: SHORE_LAMP_HEIGHT, foot: SHORE_LAMP_FOOT });
  }

  /* ----------------------------------------------------------------- duck */

  const d = new Sculpt();
  const around = rich ? 10 : 8;
  d.ball(1, around, 6, GOLD, { p: [0, 0.74, 0], s: [0.88, 0.74, 1.14] });
  d.cyl(0.02, 0.34, 0.62, 6, GOLD, { p: [0, 1.02, -1.02], r: [-0.9, 0, 0] });
  for (const side of [-1, 1]) d.ball(1, 8, 4, PALETTE.foil, { p: [side * 0.82, 0.8, -0.1], s: [0.16, 0.42, 0.72] });
  d.ball(0.56, around, 6, GOLD, { p: [0, 1.62, 0.62] });
  // A swim cap in the lake's colour.
  d.ball(0.6, around, 3, BLUE, { p: [0, 1.64, 0.6] }, 0, Math.PI * 0.4);
  d.box(0.52, 0.15, 0.44, C.orange, { p: [0, 1.5, 1.2] });
  d.box(0.4, 0.1, 0.36, C.orange, { p: [0, 1.62, 1.14] });
  for (const side of [-1, 1]) d.ball(0.09, 6, 4, C.trim, { p: [side * 0.3, 1.74, 1.06] });
  const duck = painted(d.build());
  duck.name = 'lake-duck';
  duck.position.set(DUCK.x, DUCK.y, DUCK.z);

  /* ----------------------------------------------------------- assembling */

  const object = new THREE.Group();
  object.name = 'lake-structures';
  object.userData.prop = { kind: 'lake-structures', colliders, owned: [] } satisfies PropMeta;

  const body = painted(s.build());
  const fixedMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  fixedMaterial.color.setScalar(1.75);
  const fixed = new THREE.Mesh(l.build(), fixedMaterial);
  object.add(body, fixed, duck);

  const owned: { dispose(): void }[] = [body.geometry, fixed.geometry, fixedMaterial, duck.geometry];
  const signal = (sculpt: Sculpt): SignalLight => {
    const material = glow('#ffffff', 1).clone();
    const mesh = new THREE.Mesh(sculpt.build(), material);
    object.add(mesh);
    owned.push(mesh.geometry, material);
    return {
      set(color, intensity) {
        material.color.set(color).multiplyScalar(intensity);
      },
    };
  };

  return {
    object,
    body,
    fixed,
    shoreLamps,
    duck,
    startLight: signal(startL),
    wallLight: signal(wallL),
    turnLight: signal(turnL),
    dispose() {
      for (const item of owned) item.dispose();
      object.removeFromParent();
    },
  };
}
