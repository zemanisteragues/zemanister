/**
 * Where everything in the launch complex stands, in scene coordinates (the disc is level at
 * y = 0), and the heights the crane works at.
 *
 *            north (-Z)
 *                 top cradle (3)
 *     tower   PAD   crane mast     tank cradle (2)
 *                 ramp          cabin cradle (1)
 *              launch plate
 *   ------------ through lane, z = -204 ------------
 *                 spawn
 *
 * WHY. The yard is cut to the Moon lander that is stacked here: 16 m in three sections (the
 * crew cabin with its engines and legs, the tank, the tank's dome with the top deck), on four
 * feet 5 m from the pad's axis, its ramp 4 m long. Every measure that follows the lander is
 * taken from its own (LANDER and ROCKET in config, STAGE_BASE and STACK_HEIGHT of the rocket
 * module) or says which of its numbers it quotes; the crane keeps the height it had for a
 * taller stack.
 *
 * RULES. The pad disc belongs to the lander: only paint lies on it. The lane from the spawn to
 * the ramp (10 m wide on x = 0) and the lane between the two ends of the ring road stay bare.
 * The launch plate of a rover that flies itself (world/flight/solo) lies on the ramp lane and
 * is another's: nothing of this place is painted or lit on its disc (LAUNCH_PLATE). West of the
 * ramp lane nothing stands taller than a rail: the lander is looked at from there. The
 * section ids ('bay', 'tanks', 'nose') are the saved game's and stay. Reckoned, not driven:
 * the heights below are from the lander's measures, none has been seen in a browser.
 *
 * DEBUG: none of its own. The berths show as `berths` on the launch complex's
 * (`window.__zemanister.systems['zone:launch'].debug`).
 */
import { LANDER, ROCKET, zoneById, type RocketStageId } from '../../../config';
import { SPACE } from '../../../contract/space';
import { STACK_HEIGHT, STAGE_BASE } from '../../rocket';

export const ZONE = zoneById('launch');
export const CENTER = { x: ZONE.center[0], z: ZONE.center[1] } as const;
export const PAD = ROCKET.pads.moon;
export const PAD_RADIUS = ROCKET.padRadius;
export const SPAWN = ZONE.spawn;

/** The through lane: the straight line between the two ends of the ring road, and half its kept-clear width. */
export const LANE = { z: -204, half: 4, west: -25, east: 25 } as const;
/** The lane from the spawn to the foot of the ramp: half its kept-clear width. */
export const RAMP_LANE_HALF = 5;
/** Where the rover waits to board, and where the ramp meets the ground (the lander's own measures: 10.6 and 7.2 m south of the pad's centre). */
export const BOARD_Z = PAD.z + LANDER.approach;
export const RAMP_FOOT_Z = PAD.z + LANDER.ramp.foot;
/** The box painted round that waiting place: half its width and half its length. */
export const BOARD_BOX = { halfWidth: 1.55, halfLength: 1.75 } as const;
/**
 * The launch plate of a rover that flies itself: on the ramp lane, 16.6 m south of the pad's
 * centre, 1.6 m in radius (contract/space.ts). It is built, lit and worked by the flight; this
 * place only keeps its own paint and lights off that disc.
 */
export const LAUNCH_PLATE = { x: PAD.x, z: PAD.z + SPACE.plate.z, radius: SPACE.plate.radius } as const;
/** The stack as the yard's lights are set to it: the height of each seam a section is set down on, and of the top. */
export const STACK = { seams: [STAGE_BASE[1], STAGE_BASE[2]], top: STACK_HEIGHT } as const;

/* -------------------------------------------------------------------- crane */

export const CRANE = {
  /** Foot of the mast. */
  x: PAD.x + 13.2,
  z: PAD.z,
  /** Half the width of the lattice, and of the plinth it stands on. */
  half: 1.05,
  plinth: 2.2,
  /** Top of the lattice, where the head turns. */
  mastTop: 37.4,
  /**
   * Underside of the jib's bottom chords, and the point the ropes leave the trolley from. The
   * crane keeps the height it was raised to for a stack of 31 m: over the lander's 16 m the
   * ropes are simply long.
   */
  jibY: 39,
  ropeY: 38.3,
  /** Reach of the jib from the mast's axis to its tip, and of the counter-jib behind it. */
  jib: 15,
  tail: 6.8,
  /** Top of the cat-head: the highest point of the place. */
  apex: 45,
  /** The lifting frame: its ring hangs this far under the hook point. */
  sling: 5.1,
  ringRadius: 2.5,
  /** Where the status board hangs on the mast's south face: its centre, and its size. */
  board: { y: 12.4, width: 6.4, height: 3.6 },
} as const;

/** Heading from the mast towards (x, z), unwrapped so that every place the hook goes lies on one continuous arc. */
export function slewTo(x: number, z: number): number {
  const a = Math.atan2(-(x - CRANE.x), -(z - CRANE.z));
  // The cut lies to the north-east, between the top's cradle and the tank's: the jib never crosses it.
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
 * How far the cabin section hangs into its cradle. Its hull begins 0.8 m above its base (the
 * thrust plate its three bells hang from: CABIN.bottom, world/rocket/shared.ts), and that rim
 * is what rests on the saddles, 2 cm proud of them. The bells hang in the middle of the cradle.
 */
const CABIN_SUNK = 0.78;
/**
 * How far the cabin's legs reach from its axis: they stand out from the hull whether their
 * rods are drawn in or out (the feet's ring and a foot pad: 5.55 m).
 */
export const FEET_REACH = LANDER.feet + LANDER.footPad;
/** The lifting ring lies this far above the deck a section offers the next one. */
const ON_DECK = 0.1;
/**
 * Round the top section the ring sits on the dome's upper shoulder: the top deck is narrower
 * than the ring (1.5 m of 2.5). 2.45 m above that section's base the frame's shoes bear on the
 * slope (they reach 9 cm into it) and the ring passes 11 cm over the service hatch's dormer,
 * which ends 2.25 m up (world/rocket/model.ts).
 */
const ON_DOME = 2.45;

/**
 * The three sections, bottom first. Each waits on the far side of the crane from the pad, with
 * its plate on its own far side: from the plate the visitor looks past the section at the pad.
 *
 * `keep`: the cabin's is its feet's reach (5.55 m) and a hand's breadth; the others' the hull
 * and half a metre. `travel` and `carry`: the cabin is swung across no lower than 3.6 m (under
 * its path stands nothing taller than the rover: launch/furniture.ts) and carried 6.5 m up; its
 * legs' rods come out on the way down and are out 0.3 m above the pad. The tank and the top
 * are carried 2.6 and 2.2 m over the seam they are set down on (7.8 and 14.4 m).
 */
export const BERTHS: readonly Berth[] = [
  berth(0, 'CABIN', PAD.x + 13.5, PAD.z + 10, SE, CRADLE_TOP - CABIN_SUNK, FEET_REACH + 0.05, ROCKET.stages[0].height + ON_DECK, [PAD.x + 19.1, PAD.z + 15.6], 3.6, 6.5),
  berth(1, 'TANK', PAD.x + 24, PAD.z + 2, 0, CRADLE_TOP, 3.7, ROCKET.stages[1].height + ON_DECK, [PAD.x + 25, PAD.z + 8.1], 5, STAGE_BASE[1] + 2.6),
  berth(2, 'TOP', PAD.x + 12.5, PAD.z - 11.3, SE, CRADLE_TOP, 3.7, ON_DOME, [PAD.x + 17.15, PAD.z - 7.2], 5, STAGE_BASE[2] + 2.2),
];

/** Hook height (the top of the lifting frame) for a section whose base is at `base`. */
export function hookFor(b: Berth, base: number): number {
  return base + b.ring + CRANE.sling;
}

/** The hook waits this far above a section before it is clamped on. */
export const HOVER = 3;
/**
 * Over the cabin it waits higher. That cradle lies on the line from the spawn to the status
 * board, and from the usual height the frame's slings hung across the board's headline for a
 * visitor who had built nothing yet: the one who most needs to read it. From 9 m the ring
 * itself is 14.5 m up, over the top of the board as the spawn sees it (13 m there).
 */
export const HOVER_BAY = 9;

export function hoverOver(b: Berth): number {
  return b.id === 'bay' ? HOVER_BAY : HOVER;
}
/**
 * An empty lifting frame travels with its hook at least this high: its ring, 5.1 m under the
 * hook, is then 9.9 m up and clears every waiting section, the tallest of which, the tank,
 * tops out 8.1 m up on its cradle.
 */
export const TRAVEL_EMPTY = 15;
/** The hook can go no higher than this under the trolley. */
export const HOOK_MAX = CRANE.ropeY - 1.4;
/**
 * Before an empty frame moves sideways it rises this far: round the top section its ring sits
 * 1.35 m below the tip of the beacon on the top deck's mast, and has to come off over it.
 */
export const RING_CLEAR = 2;
/**
 * Where the crane rests once the lander is built: jib to the south, square to the line from the
 * mast to the pad, so that neither it nor the counter-jib is near the lander when it flies.
 */
export const PARK = { slew: Math.PI + 0.25, reach: 8, hook: 30 } as const;

export const PAD_SLEW = slewTo(PAD.x, PAD.z);
export const PAD_REACH = reachTo(PAD.x, PAD.z);

/* ------------------------------------------------------------------ dressing */

/**
 * The first thing a visitor reads: the lander painted on the lane in front of the spawn, one
 * cell per section, to the lander's own shape (its hull 1.15 m across the half for 3.1 m, so
 * 0.37 m to the metre: cells of 1.9, 2.6 and 1.4 m for sections of 5.2, 7 and 3.8 m). `z0` is
 * its foot; with its bed it ends 20.7 m south of the pad's centre, 2.5 m short of the launch
 * plate.
 */
export const GLYPH = { x: 0, z0: SPAWN.z - 2.6, half: 1.15, cells: [1.9, 2.6, 1.4] } as const;
/** The point at which the place explains itself (the visitor arrives standing on it). */
export const INFO = { x: SPAWN.x, z: SPAWN.z - 1.5, radius: 3.6 } as const;

/** Tall floodlight masts, their heads turned to the pad: [x, z, height]. West of the pad and behind it. */
export const FLOODS: readonly (readonly [number, number, number])[] = [
  [PAD.x - 19.5, PAD.z + 6.5, 11],
  [PAD.x - 9.6, PAD.z - 11.4, 11],
];

/** Distance of (x, z) from the centre of the disc. */
export function fromCenter(x: number, z: number): number {
  return Math.hypot(x - CENTER.x, z - CENTER.z);
}
