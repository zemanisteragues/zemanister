/**
 * The places of the Wheel and the lie of its land: the one landing place, the loop road that
 * goes once round, the Rise, the Long Pond, the glass walk, the knolls, the lap's gates, and
 * the ground that is kept bare.
 *
 * WHY HERE. The Wheel's ground is its pack's own ('custom': contract/ground.ts), so there is
 * no terrain data to read the land from. What other code must agree on before the pack exists
 * (where the road runs, where nothing may stand, where the gates are) is written here, as
 * plain numbers, and the pack builds exactly this (ground.ts turns it into heights).
 *
 * THE STRIP. As it stands the Wheel is a level strip RING.length long from north to south and
 * RING.width wide, centred on the world's centre; the picture rolls it up (contract/ring.ts).
 * Every number below is metres EAST and metres SOUTH of that centre (`at`), so north is
 * negative, and north is spinward: the floor turns that way. The two ends of the strip are
 * one line, the Meridian, 378.125 m north and south of the centre.
 *
 * RULES. Pure data and pure functions: no config, three or system import (worlds/index.ts).
 * Whatever lies on a line of the floor's grid (the Rise's lane, the glass walk) is written as
 * a whole number of cells, so that the grid, which is the collider, holds its edge exactly.
 * Nothing solid stands within RING.clear of an end and nothing the lens's probe avoids within
 * RING.stand; no knoll within 40 m of one (the land a trailing lens is over is level).
 * Reckoned, not driven.
 *
 * DEBUG: none of its own. The pack's ground has one
 * (`window.__zemanister.systems['wheel:ground'].debug`).
 */
import type { ClearStrip, RoadDef } from '../../contract/ground';
import { RING } from '../../contract/ring';
import type { PadDef, ZoneDef } from '../../contract/world';
import type { ActivityDef } from '../../types';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.wheel;
/** Half the strip's length: how far north and south of the centre the Meridian lies. */
const END = RING.length / 2;

/** One cell of the floor's grid, metres: half a lattice step, the field worlds' own cell. */
export const CELL = RING.lattice / 2;

/** A point of the Wheel as the scene has it: `east` and `south` metres from its centre. */
export function at(east: number, south: number): [number, number] {
  return [CX + east, CZ + south];
}

/**
 * The loop road: once round the ring in two meanders, 6 m wide. `sway`: how far east and west
 * of the middle line it swings; `points`: its control points, end to end. It meets itself
 * across the Meridian in place and in slope, passes 21 m east of the pad and 25 m east of the
 * spawn, east of the pond and west of the Rise. About 790 m of road for 756 of ring; its
 * tightest bends (radius 139 m) are 94.5 and 283.6 m north and south of the centre.
 */
export const LOOP = { id: 'wheel-loop', sway: 26, width: 6, points: 33 } as const;

/** Metres east of the middle line at which the loop road's centre-line runs, `south` metres south of the centre. Periodic in the ring's length. */
export function loopEast(south: number): number {
  return LOOP.sway * Math.sin((4 * Math.PI * south) / RING.length);
}

/** The spur from the south-east of the landing place's disc out to the loop road, 5 m wide: its control points, metres east and south. */
export const SPUR: readonly (readonly [number, number])[] = [[10, 86], [17, 92], [22.5, 96.5], [25.9, 100.5]];

/** The landing place: its disc, and how far south of the centre its pad and its spawn lie (the spawn 24 m south of the pad: the ship's lift, the launch plate and the Grand Tour's dial lie between). */
export const PORT = { east: 0, south: 60, radius: 28, pad: 56, spawn: 80 } as const;

/**
 * The Rise: a ramp 6 m high whose lip faces south, on the east side. Its lane lies on the
 * grid's lines, 8 and 19 cells east of the middle (13.75 and 32.66 m); it climbs from its foot,
 * 101 cells north of the centre (173.6 m), to its lip, 87 cells north (149.5 m): a slope of
 * 0.25. `approach`: where the loop road crosses the lane's middle, the place to leave the road
 * and hold straight south. `runout`: how far the open meadow beyond the lip is kept bare (150 m:
 * the longest float reckoned from the lip is 138 m). `clear`: half the width kept bare.
 */
export const RISE = { west: 8 * CELL, east: 19 * CELL, foot: -101 * CELL, lip: -87 * CELL, height: 6, approach: -256, runout: 0, clear: 9 } as const;

/**
 * The Long Pond, at the antipode of the spawn, so that water hangs over the port: the middle
 * of its bowl, the radius of its sheet, the depth of the bowl at its middle, the height of the
 * still water, and the two distances from the middle between which the bed rises to the
 * meadow (the waterline comes out 16.6 m from the middle).
 */
export const POND = { east: -12, south: -300, radius: 18, depth: 1.4, level: -0.5, shelf: [7, 23] } as const;

/**
 * The glass walk along the west wall: thirteen panels of four cells (6.875 m) square, from one
 * to five cells inside the wall and from 36 cells north of the centre to 16 south (89.4 m).
 * Every other one, the first and the last among them, is bars over nothing; the rest are plate.
 */
export const WALK = { west: -23 * CELL, east: -19 * CELL, north: -36 * CELL, south: 16 * CELL, panel: 4 * CELL } as const;

/** Is panel `index` of the glass walk (0 the northernmost) one of bars over nothing? */
export function walkOpen(index: number): boolean {
  return index % 2 === 0;
}

/**
 * The knolls: cosine bells, where they stand, how wide and how high. None within 40 m of an
 * end, 12 m of the port's disc or 9 m of the loop road's line (a light rover is thrown by any
 * crest: the road is the way that can be driven fast), none on the Rise's approach or run-out.
 */
export const KNOLLS: readonly { readonly east: number; readonly south: number; readonly radius: number; readonly height: number }[] = [
  { east: -1, south: -94.5, radius: 13, height: 1.6 },
  { east: -22, south: -215, radius: 13, height: 2 },
  { east: -12, south: 124, radius: 14, height: 1.8 },
  { east: -26, south: 189, radius: 13, height: 1.4 },
  { east: 15, south: 285, radius: 14, height: 2 },
];

/**
 * The lap's gates: eight, an eighth of the ring apart, each across the loop road. The first
 * stands 30 m south of the centre, just north of the port's disc: it is the start and the
 * finish. Counted northward (spinward) from it.
 */
export const GATES = { count: 8, first: 30, step: RING.length / 8 } as const;

/** Metres south of the centre at which gate `index` stands (0 the start; 1 the next one north), within the strip. */
export function gateSouth(index: number): number {
  const south = GATES.first - index * GATES.step;
  return south < -END ? south + RING.length : south;
}

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'roundhouse',
    world: 'wheel',
    kind: 'port',
    name: 'The Roundhouse',
    subtitle: 'Landing place of the Wheel',
    center: at(PORT.east, PORT.south),
    radius: PORT.radius,
    spawn: { x: CX, z: CZ + PORT.spawn, heading: 0 },
    color: '#ffd27a',
    blurb: 'A band of meadow rolled into a ring that turns to make its own weight: a road that goes once round, a ramp to float from, and a pond that hangs over the landing place.',
    short: 'Roundhouse',
  },
];

export const ROADS: readonly RoadDef[] = [
  {
    id: LOOP.id,
    points: Array.from({ length: LOOP.points }, (_unused, index) => {
      const south = -END + (index * RING.length) / (LOOP.points - 1);
      return at(loopEast(south), south);
    }),
    width: LOOP.width,
  },
  { id: 'roundhouse-loop', points: SPUR.map(([east, south]) => at(east, south)), width: 5 },
];

/** A band across the whole strip from RING.clear inside an end out past the recall radius: nothing stands or grows at the Meridian, on a margin (which is the other end, by the picture) or on the sliver beyond it. */
function seamBand(id: string, side: 1 | -1): ClearStrip {
  const from = END - RING.clear;
  const to = 431;
  const middle = side * ((from + to) / 2);
  return { id, from: at(-RING.width / 2, middle), to: at(RING.width / 2, middle), halfWidth: (to - from) / 2 };
}

/** The middle of the Rise's lane. */
const LANE = (RISE.west + RISE.east) / 2;

export const CLEAR: readonly ClearStrip[] = [
  seamBand('wheel-seam-north', -1),
  seamBand('wheel-seam-south', 1),
  { id: 'wheel-approach', from: at(LANE, RISE.approach), to: at(LANE, RISE.foot), halfWidth: RISE.clear },
  { id: 'wheel-runout', from: at(LANE, RISE.lip), to: at(LANE, RISE.runout), halfWidth: RISE.clear },
];

export const PAD: PadDef = { x: CX, z: CZ + PORT.pad };

/**
 * THE MARKS, FROM DRIVEN RUNS (scripts/ring.mjs, group `runs`). The lap's (60, 66, 80 s): on
 * the road's middle a lap northward took 60.15 s and southward 63.77 s with no boost, and
 * 59.25 s northward with boost held wherever the road runs straight; so gold asks for the
 * boost or a tidier line than the middle, silver for a clean lap either way, bronze for a lap.
 * The float's (83, 63, 38 m): a hop at 14 m/s floated 47.0 m, a hop as a boost comes to its
 * speed 74.2 m, the Rise with the boost begun 24 m before its foot 90.2 m; gold is 0.92 of the
 * Rise's, silver 0.7 of it, bronze 0.8 of a plain hop's. No ghost on the lap: a recorded
 * run's samples jump one length at the carry. Driven by a script, not by a hand.
 */
export const ACTIVITIES: readonly ActivityDef[] = [
  { id: 'wheel.lap', zone: 'roundhouse', title: 'Once round', kind: 'time', runNoun: 'lap', medals: [60, 66, 80], roaming: true },
  { id: 'wheel.float', zone: 'roundhouse', title: 'Long float', kind: 'score', unit: 'm', medals: [83, 63, 38], roaming: true },
];
