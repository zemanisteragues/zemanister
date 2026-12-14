/**
 * The ground of the Wheel: a band of meadow with a few low knolls, one ramp (the Rise) and one
 * pond, level on its landing place and for 40 m either side of the Meridian. Its colours, and
 * the land itself as two pure functions.
 *
 * WHY 'custom'. A field is a disc on a square grid and the decks have no rectangle and are
 * level; a strip 756 m by 82.5 m is neither. So the Wheel's pack lays its own grid (the field
 * worlds' own cell, 440 by 48 of them for one turn) and hands the ground over with
 * `ctx.terrain.provide` (pack/ground.ts). `floorHeight` is what that grid is sampled from and
 * `floorKind` what the land is made of under the paint, so that the checks and the pack read
 * one account of the land. The loop road is not in `floorKind`: a road is where the floor's
 * own map paints it, and the pack answers 'road' from that map, as a field does.
 *
 * RULES. Pure data and pure functions; no config, three or system import. `floorHeight` is
 * periodic in the ring's length (the far end is this end) and is defined for every x and z;
 * `floorKind` says 'void' east and west of the walls and beyond the margins past each end:
 * outside itself the Wheel is no ground at all, as off a deck. Every drive surface lies within
 * 6 m of y = 0. Reckoned, not driven.
 *
 * DEBUG: none of its own. The pack's ground has one
 * (`window.__zemanister.systems['wheel:ground'].debug`).
 */
import type { CustomGround, GroundCommon, SurfaceKind } from '../../contract/ground';
import { RING } from '../../contract/ring';
import { CENTERS } from '../layout';
import { KNOLLS, POND, PORT, RISE, WALK } from './places';

const [CX, CZ] = CENTERS.wheel;
const END = RING.length / 2;
/** A grid line that lies on an edge of the Rise's lane or of the glass walk counts as on it, whatever the last bit of a sum says. Metres. */
const HAIR = 1e-6;

export const GROUND: GroundCommon & CustomGround = {
  surface: 'custom',
  ground: {
    // Meadow. Each of the three stands off the hull of the Wheel's paint (contract/outfit.ts: worlds/check.ts holds it).
    ground: '#5f8a4c',
    groundDark: '#3f6a3a',
    groundLight: '#8fb060',
    crater: '#3a5a34',
    road: '#d9cfae',
    rock: '#8a8f86',
    rockDark: '#5a5f58',
    peak: '#c9d6a0',
    horizon: '#04070f',
  },
  // Dry grass and pollen.
  dust: '#a8b58a',
  fallY: -25,
  recall: 'zone',
};

/** `south` moved by whole lengths into the strip. */
function along(south: number): number {
  return south - RING.length * Math.round(south / RING.length);
}

function smooth(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Height of the Wheel's land at a point of the scene, metres over its floor: the knolls, the
 * Rise and the pond's bowl; 0 everywhere else. The same one length further on.
 */
export function floorHeight(x: number, z: number): number {
  const east = x - CX;
  const south = along(z - CZ);
  let height = 0;
  for (const knoll of KNOLLS) {
    const from = Math.hypot(east - knoll.east, south - knoll.south);
    if (from < knoll.radius) height += knoll.height * 0.5 * (1 + Math.cos((Math.PI * from) / knoll.radius));
  }
  // The Rise: a plane from its foot up to its lip, and nothing beyond the lip or beside the lane.
  if (east >= RISE.west - HAIR && east <= RISE.east + HAIR && south > RISE.foot && south <= RISE.lip + HAIR) {
    height = (RISE.height * (south - RISE.foot)) / (RISE.lip - RISE.foot);
  }
  const fromPond = Math.hypot(east - POND.east, south - POND.south);
  if (fromPond < POND.shelf[1]) height -= POND.depth * (1 - smooth(POND.shelf[0], POND.shelf[1], fromPond));
  return height;
}

/**
 * What the Wheel's land is at a point of the scene, under the paint: 'void' outside the walls
 * and beyond the margins, 'pad' on the landing place's disc, 'deck' on the glass walk, open
 * meadow ('regolith': dust and tracks) elsewhere. A road is the pack's to say (see the header).
 */
export function floorKind(x: number, z: number): SurfaceKind {
  const east = x - CX;
  // Written so that a number that is none is 'void' too.
  if (!(Math.abs(east) <= RING.width / 2) || !(Math.abs(z - CZ) <= END + RING.margin)) return 'void';
  const south = along(z - CZ);
  if (Math.hypot(east - PORT.east, south - PORT.south) <= PORT.radius) return 'pad';
  if (east >= WALK.west - HAIR && east <= WALK.east + HAIR && south >= WALK.north - HAIR && south <= WALK.south + HAIR) return 'deck';
  return 'regolith';
}
