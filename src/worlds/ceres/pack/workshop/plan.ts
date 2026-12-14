/**
 * The workshop's plan: where everything stands in the yard, the rule that keeps its pads
 * apart, every number the place is built to, and what each lever is called and says.
 *
 * Pure: numbers, tables and arithmetic, with nothing of three or of the game in it, so that
 * the layout can be reckoned (and checked) before anything is built.
 *
 * THE FRAME. Everything is laid out in the frame of whoever drives in (`spotOf` and `ringSpot`
 * in ../layout.ts): `across` metres to their right, `along` metres on past the yard's middle;
 * polar spots are a ring and an angle from straight on, positive to the right. The benches
 * stand on a ring facing the middle, each pad in front of its bench. One bench is placed by
 * the world and not by the table: the bend's pad lies on the bearing that points straight out
 * of the world (so nothing stands between the rover and the horizon), with its bench to the
 * pad's left and turned to it. That bearing is handed in (`layoutOf`); with the walk as the
 * world's places draw it, it is 60.6 degrees to the right of straight on. Reckoned, not driven.
 *
 * THE RULE OF THE PADS. Focus goes to the nearest pad, with a tenth of a reach of slack for
 * the one that has it (src/core/interactions.ts). So no two pads' centres may be nearer than
 * two pad radii and half a metre: a rover anywhere on one pad's disc then has that pad and no
 * other. `checkPads` tests it when the place is built and THROWS on a breach: the place is
 * then left out and the world goes on without it. As laid out the nearest two are 3.12 m
 * apart; a bench moved by a degree must be reckoned again.
 */
import { STREAM } from '../../../../contract/stream';
import type { LeverId } from '../../../../contract/workshop';

export const DEG = Math.PI / 180;

/** What has a table. `post` is the glow's bench. */
export type BenchId = LeverId | 'seed' | 'frame';
/** What has a pad. */
export type PadId = BenchId | 'rebuild' | 'breaker';

/** The benches round the ring, from the left of the way in to its right. */
export const BENCH_ORDER: readonly BenchId[] = ['frame', 'seed', 'shapes', 'wire', 'meter', 'bend', 'cells', 'post'];
export const PAD_ORDER: readonly PadId[] = [...BENCH_ORDER, 'rebuild', 'breaker'];
export const LEVER_ORDER: readonly LeverId[] = ['wire', 'shapes', 'meter', 'bend', 'cells', 'post'];
/** The order a trip puts them back in: the flags, the lines, the ribbons, the readout; the bend and the glow need nothing put back. */
export const TRIP_ORDER: readonly LeverId[] = ['wire', 'shapes', 'cells', 'meter', 'bend', 'post'];
/** How many things there are to try: the six levers and the seed dial. */
export const TRIES = LEVER_ORDER.length + 1;

export const YARD = {
  /** The benches stand on a ring of this radius; a pad lies this far in front of its bench. */
  ring: 8.6,
  padOut: 3.1,
  /** A pad's disc, and how far its prompt reaches. */
  padRadius: 1.25,
  reach: 2.2,
  /** No two pads' centres nearer than this: two pad radii and half a metre. */
  gap: 3,
  /** The yard's four levers fall this far from the middle (the yard's 13 m and 3: the furthest pad's edge is at 10.8), or this high over its ground (three hops). */
  leave: 16,
  height: 6,
  /** The warm-up starts once the rover has been inside the yard below this speed (m/s) for this long (s): a lap at boost never starts it. */
  stillSpeed: 4,
  stillSeconds: 0.5,
  /** The one notice that names the place comes after this many seconds of free driving on the world. */
  tell: 6,
} as const;

/** A lever: seconds its arm takes, seconds its lamp takes, how far the arm swings either side of upright, its length, and how fast a waiting lamp pulses (a second). */
export const SWITCH = { throwSeconds: 0.25, lampSeconds: 0.4, swing: 35 * DEG, arm: 0.9, pulse: 3 } as const;

/** The angle of each bench on the ring, degrees from straight on. (The bend's is not here: see `layoutOf`.) */
const BENCH_ANGLE: Readonly<Record<Exclude<BenchId, 'bend'>, number>> = { frame: -118, seed: -84, shapes: -50, wire: -17, meter: 17, cells: 96, post: 129 };
/** The bend: its pad's ring, and how far to the pad's left (degrees on the same ring) its bench stands. */
const BEND = { ring: 9.5, left: 16.9 } as const;
/** The rebuild pad, beside the left end of the cells' bench where its plunger is: degrees, ring. */
const REBUILD = { angle: 80, ring: 9.5 } as const;
/** By the gate, to the right of whoever arrives: the gate board (and the breaker's box on it), the breaker's pad on the yard's side of it, and the mast across the way in. Radians, ring. */
export const GATE = {
  board: { angle: Math.PI - 0.55, ring: 10.2 },
  pad: { angle: Math.PI - 0.42, ring: 7.6 },
  mast: { angle: -(Math.PI - 0.55), ring: 10.4, height: 9 },
  /** The two lamp posts the walk ends between: this far to either side of the way in and this far short of the middle (12.3 m from it, inside the 13 m disc); as tall as the dressing's own. */
  lamps: { across: 4, short: 11.6, height: 4.6 },
} as const;

export interface Spot {
  across: number;
  along: number;
}
/** A bench: where it stands, and the point it is turned to. */
export interface BenchSpot extends Spot {
  faceAcross: number;
  faceAlong: number;
}
export interface Layout {
  benches: Record<BenchId, BenchSpot>;
  pads: Record<PadId, Spot>;
}

const polar = (ring: number, angle: number): Spot => ({ across: Math.sin(angle) * ring, along: Math.cos(angle) * ring });

/**
 * Where the benches and the ten pads lie, in the yard's frame. `outward`: the bearing that
 * points straight out of the world from the yard's middle, radians from straight on.
 */
export function layoutOf(outward: number): Layout {
  const benches = {} as Record<BenchId, BenchSpot>;
  const pads = {} as Record<PadId, Spot>;
  for (const id of BENCH_ORDER) {
    if (id === 'bend') continue;
    const angle = BENCH_ANGLE[id] * DEG;
    benches[id] = { ...polar(YARD.ring, angle), faceAcross: 0, faceAlong: 0 };
    pads[id] = polar(YARD.ring - YARD.padOut, angle);
  }
  // The bend: the pad on the outward bearing, open ground between it and the rim; the bench beside it.
  const bendPad = polar(BEND.ring, outward);
  pads.bend = bendPad;
  benches.bend = { ...polar(BEND.ring, outward - BEND.left * DEG), faceAcross: bendPad.across, faceAlong: bendPad.along };
  pads.rebuild = polar(REBUILD.ring, REBUILD.angle * DEG);
  pads.breaker = polar(GATE.pad.ring, GATE.pad.angle);
  return { benches, pads };
}

/** The least distance between two pads' centres. THROWS where it is under the rule (see the header). */
export function checkPads(pads: Readonly<Record<PadId, Spot>>): number {
  let least = Infinity;
  let pair = '';
  for (let a = 0; a < PAD_ORDER.length; a++) {
    for (let b = a + 1; b < PAD_ORDER.length; b++) {
      const one = pads[PAD_ORDER[a]];
      const two = pads[PAD_ORDER[b]];
      const distance = Math.hypot(one.across - two.across, one.along - two.along);
      if (distance < least) {
        least = distance;
        pair = `${PAD_ORDER[a]} and ${PAD_ORDER[b]}`;
      }
    }
  }
  if (!(least >= YARD.gap)) throw new Error(`the workshop's pads ${pair} stand ${least.toFixed(2)} m apart: under the ${YARD.gap} m that keeps two pads from one spot`);
  return least;
}

/**
 * What is shed where a tier's views stand over their budget (`ctx.quality.settings.detail`
 * under the number sheds it; 0: never), in this order: the crate and the ball; the frame's
 * board (the easel then carries a cell of the screens' atlas); the gate board (a cell of the
 * atlas in a frame of the bench mesh, the count then read on the breaker's card). The mast is
 * never shed: it is what every pointer names. Built, and switched off: the views are measured
 * before anything is taken away.
 */
export const SHED = { toys: 0, board: 0, gate: 0 } as const;

/** The collider lines: half extents of the box they are gathered in (the yard and 2 m round it), and how often fixed and foreign bodies are asked for, seconds. */
export const SHAPES = { box: { x: 15, y: 8, z: 15 }, gather: 1, foreign: 0.1 } as const;

/** The meters: seconds between writes of the readout (the costliest frame of each), the scope, the gauges, and how long they stand back for another feeder of the HUD's one readout. */
export const METER = {
  write: 0.25,
  /** Bars across the scope, milliseconds at full height, and the two lines across it. */
  bars: 120,
  full: 50,
  lines: [1000 / 60, 1000 / 30],
  /** A gauge's full scale, as a share of the budget, and the share from which it is yellow. */
  scale: 1.25,
  warn: 0.85,
  yield: 0.6,
  /** With reduced motion the scope takes this many samples a second (the mean of the frames between). */
  calm: 10,
} as const;

/** The cells' ribbons: metres wide, inside the cell's edge, between samples and over the ground; cells laid in one step; seconds between two rebuilds; milliseconds between two updates past which a rebuild's count of frames is given up (a pause, a hidden tab: some fifteen frames at sixty a second; reckoned, not driven). */
export const RIBBON = { width: 0.22, inset: 0.4, step: 2, lift: 0.06, batch: 4, cooldown: 5, gap: 250 } as const;

/** The bend's ruler: from this far past the pad to this far from the world's centre (the drawn ground ends 2 m further out); its width and its height over the ground; a tick every so many metres from `from` out, their width, and the width of the one at the radius. (A vertex every half ground cell: ruler.ts takes the cell from the world.) */
export const RULER = { start: 2, end: 160, width: 0.3, lift: 0.06, tick: 10, from: 120, tickWidth: 1.2, radiusWidth: 2.4 } as const;

/** The wireframe's warm-up: triangles of index drawn in one step (a larger geometry by itself), and geometries at the most; seconds between two walks of the picture while the lever is thrown. */
export const WIRE = { indexStep: 20_000, indexMost: 24, pass: 1 } as const;

/** The seed dial: seeds run 0 … `most`, then 0; the rock's size; seconds the two take to grow. */
export const SEED = { most: 999, rock: 0.8, grow: 0.5 } as const;

export interface LeverDef {
  /** What it switches, as its bench is headed. */
  title: string;
  /** 'yard': it falls when the rover leaves the yard (it changes the picture itself). 'world': it goes with the rover anywhere on the world's ground. */
  leash: 'yard' | 'world';
  /** The pad's prompt with the lever normal, and with it thrown. */
  on: string;
  off: string;
  /** What is said when it is thrown, and when it is put back by hand. */
  thrown: string;
  back: string;
  /** What the leaving notice calls it. */
  noun: string;
}

export const LEVERS: Readonly<Record<LeverId, LeverDef>> = {
  wire: {
    title: 'Wireframe',
    leash: 'yard',
    on: 'Switch wireframe on',
    off: 'Switch wireframe off',
    thrown: 'Wireframe on: every triangle as three lines.',
    back: 'Wireframe off: the world is drawn solid.',
    noun: 'wireframe',
  },
  shapes: {
    title: 'Shapes',
    leash: 'yard',
    on: 'Switch the physics shapes on',
    off: 'Switch the physics shapes off',
    thrown: 'Physics shapes on: every collider in outline.',
    back: 'Physics shapes off.',
    noun: 'shapes',
  },
  meter: {
    title: 'Meters',
    leash: 'world',
    on: 'Switch the meters on',
    off: 'Switch the meters off',
    thrown: 'Meters on: what a frame costs is on the HUD.',
    back: 'Meters off.',
    noun: 'the meters',
  },
  bend: {
    title: 'Bend',
    leash: 'yard',
    on: 'Switch the planet bend off',
    off: 'Switch the planet bend on',
    thrown: 'Planet bend off: the world is drawn flat.',
    back: 'Planet bend on: the world curves again.',
    noun: 'bend',
  },
  cells: {
    title: 'Cells',
    leash: 'world',
    on: 'Switch the cells on',
    off: 'Switch the cells off',
    thrown: `Cells on: the ${STREAM.cell} m cells the land is built by are drawn on it.`,
    back: 'Cells off.',
    noun: 'the cells',
  },
  post: {
    title: 'Glow',
    leash: 'yard',
    on: 'Switch the glow off',
    off: 'Switch the glow on',
    thrown: 'Glow off: the scene is drawn straight to the canvas.',
    back: 'Glow on.',
    noun: 'glow',
  },
};
