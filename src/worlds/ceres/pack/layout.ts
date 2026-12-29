/**
 * Where the pack's own places stand, in scene coordinates: the four exhibits at the ends of
 * the walks, each with the way a visitor comes into it, and the colours they are built in.
 *
 * AN EXHIBIT'S OWN GROUND is the disc of EXHIBIT_RADIUS round its spot (levelled and kept bare
 * by the world's `clear` strips, kept free of lamps, rocks, plants and roamers by KEEP in
 * pack.ts). Everything of an exhibit is laid out in the frame of whoever drives in: `along`
 * metres further on the way they came, `across` metres to their right (`spotOf`), so the four
 * are built the same way whichever way their walks happen to arrive.
 *
 * THE WORKSHOP (pack/workshop.ts) is a piece of ground of the same kind and is laid out the
 * same way, but it is no exhibit: it is no part of the application, so it is not in EXHIBITS,
 * EXHIBIT_LIST or BETWEEN, and whatever walks the application's exhibits does not see it. Its
 * spot is its own number (WORKSHOP.at in src/contract/workshop.ts), not the world's places'.
 */
import { WORKSHOP } from '../../../contract/workshop';
import { CENTERS } from '../../layout';
import { EXHIBIT_RADIUS, EXHIBIT_SPOTS, ROADS, ZONES } from '../places';

const [CX, CZ] = CENTERS.ceres;

/** The world's own light: the lamps of the walks, the pad's studs, the yard's pads and the Ushers' badges. */
export const LIGHT = '#bfe6ff';
/** Salt, the pale stone of the flats the exhibits stand on: what the hall is cut from, and its shaded side. */
export const SALT = '#eef4fa';
export const SALT_SHADE = '#c3cedb';
/** A tint for each exhibit that is read, so that the three tell apart by their light as well as by their shape. */
export const GOLD = '#ffd58a';
export const VIOLET = '#cdbcff';
export const MINT = '#9fe6c6';
/** The workshop's light: the one warm colour on this world. */
export const COPPER = '#ff9a5c';

export type ExhibitId = keyof typeof EXHIBIT_SPOTS;

/** A piece of ground of the pack's own with a way in: all that `spotOf`, `ringSpot` and the Ushers ask of a place. */
export interface Ground {
  /** Its site, and the name its one system is installed under: unique across worlds. */
  readonly site: string;
  /** What it is called on a sign. */
  readonly name: string;
  /** The same in full, for its site: the loading card and the debug overlay. */
  readonly label: string;
  /** Its middle, and the radius of the ground it has to itself. */
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Where its walk ends: the way in. */
  readonly gate: { readonly x: number; readonly z: number };
  /** The way a visitor is heading as the walk brings them in (heading of types.ts: 0 looks north). */
  readonly heading: number;
  /** The colour of its pads, its trims and its cards. */
  readonly accent: string;
}

export interface Exhibit extends Ground {
  readonly id: ExhibitId;
}

/** A piece of ground at `at`, entered where the road `road` ends. */
function ground(at: readonly [number, number], road: string, site: string, name: string, label: string, accent: string): Ground {
  const [x, z] = at;
  const walk = ROADS.find((candidate) => candidate.id === road);
  // A place whose walk was taken away is still entered from the side the Commons lies on.
  const [gx, gz] = walk ? walk.points[walk.points.length - 1] : ZONES[0].center;
  return { site, name, label, x, z, radius: EXHIBIT_RADIUS, gate: { x: gx, z: gz }, heading: Math.atan2(-(x - gx), -(z - gz)), accent };
}

function exhibit(id: ExhibitId, name: string, label: string, accent: string): Exhibit {
  return { id, ...ground(EXHIBIT_SPOTS[id], `commons-${id}`, `ceres:${id}`, name, label, accent) };
}

export const EXHIBITS: Readonly<Record<ExhibitId, Exhibit>> = {
  projects: exhibit('projects', 'Project yard', 'The project yard', LIGHT),
  achievements: exhibit('achievements', 'Achievements', 'The hall of achievements', GOLD),
  why: exhibit('why', 'Engineering', 'Engineering in practice', VIOLET),
  teams: exhibit('teams', 'Teams', 'Teams and leadership', MINT),
};

export const EXHIBIT_LIST: readonly Exhibit[] = Object.values(EXHIBITS);

/**
 * The workshop's ground: east of the pad, at the end of its own short walk. Its spot is
 * WORKSHOP.at (metres east and south of the world's centre), which the world's places make
 * the walk and the bare ground from as well.
 */
export const WORKSHOP_GROUND: Ground = ground([CX + WORKSHOP.at[0], CZ + WORKSHOP.at[1]], WORKSHOP.road, WORKSHOP.site, 'Workshop', 'The workshop', COPPER);

/**
 * The open ground between the four exhibits, where the Ushers who mind none of them keep: a
 * point in the middle of the four and how far from it their patches may lie, metres.
 */
export const BETWEEN = {
  center: [
    EXHIBIT_LIST.reduce((sum, item) => sum + item.x, 0) / EXHIBIT_LIST.length,
    EXHIBIT_LIST.reduce((sum, item) => sum + item.z, 0) / EXHIBIT_LIST.length,
  ] as const,
  reach: 62,
} as const;

/** A point of a place's ground: `across` metres to the right of whoever drives in, `along` metres past its middle on the way they came. */
export function spotOf(place: Ground, across: number, along: number): { x: number; z: number } {
  const sin = Math.sin(place.heading);
  const cos = Math.cos(place.heading);
  // Forward is (-sin, -cos), right is (cos, -sin): the heading convention of types.ts.
  return { x: place.x + cos * across - sin * along, z: place.z - sin * across - cos * along };
}

/**
 * The same in polar form, for things that stand in a ring: `radius` metres from the point
 * (`across`, `along`), at `angle` radians from straight on, positive to the right.
 */
export function ringSpot(place: Ground, radius: number, angle: number, across = 0, along = 0): { x: number; z: number } {
  return spotOf(place, across + Math.sin(angle) * radius, along + Math.cos(angle) * radius);
}
