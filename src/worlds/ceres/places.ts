/**
 * The places of Ceres: the one landing place and the five walks out of it, one to each exhibit
 * (see EXHIBITS in pack/layout.ts: the project yard, the hall of achievements, why this
 * subject, teams and leadership) and a short one east to the workshop (pack/workshop.ts: how
 * the site itself is built; its numbers are src/contract/workshop.ts). Its one activity is the
 * climb of the stair of rocks at the east and north rim (pack/hop.ts).
 */
import type { ActivityDef } from '../../types';
import type { ClearStrip, RoadDef } from '../../contract/ground';
import { WORKSHOP } from '../../contract/workshop';
import type { PadDef, ZoneDef } from '../../contract/world';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.ceres;

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'commons',
    world: 'ceres',
    kind: 'port',
    name: 'The Commons',
    subtitle: 'For the admissions reader',
    center: [CX, CZ + 62],
    radius: 28,
    spawn: { x: CX, z: CZ + 82, heading: 0 },
    color: '#bfe6ff',
    blurb: 'A small bright world with the whole application on it: projects you can switch on, a hall of achievements, why this subject, and the teams behind it. East of the pad, a workshop shows how the site itself is built.',
    short: 'Commons',
  },
];

/**
 * Where each exhibit stands (scene coordinates): the roads end here and the pack builds here.
 * The road to an exhibit is 'commons-<its key>': the pack reads the way in from its last leg.
 */
export const EXHIBIT_SPOTS = {
  projects: [CX - 62, CZ + 8],
  achievements: [CX - 24, CZ - 52],
  why: [CX + 36, CZ - 46],
  teams: [CX + 66, CZ + 12],
} as const satisfies Record<string, readonly [number, number]>;

/**
 * Where the workshop stands (pack/workshop.ts): the place that shows how the site is built.
 * It is no part of the application, so it is not among EXHIBIT_SPOTS: east of the pad, 44 m
 * from the spawn, its 13 m of ground ending 1.4 m short of where the edge begins to level.
 * (The spot itself is the contract's, `WORKSHOP.at`: pack/layout.ts makes its ground from that.)
 */
export const WORKSHOP_SPOT = [CX + WORKSHOP.at[0], CZ + WORKSHOP.at[1]] as const;

export const ROADS: readonly RoadDef[] = [
  { id: 'commons-projects', points: [[CX - 20, CZ + 44], [CX - 38, CZ + 30], [CX - 52, CZ + 16]], width: 5 },
  { id: 'commons-achievements', points: [[CX - 6, CZ + 34], [CX - 12, CZ + 4], [CX - 20, CZ - 38]], width: 5 },
  { id: 'commons-why', points: [[CX + 6, CZ + 34], [CX + 16, CZ + 2], [CX + 30, CZ - 32]], width: 5 },
  { id: 'commons-teams', points: [[CX + 20, CZ + 44], [CX + 40, CZ + 30], [CX + 56, CZ + 18]], width: 5 },
  // The workshop's walk ('commons-workshop'): pack/layout.ts reads the way in from its last point, and its studs are copper (pack.ts).
  { id: WORKSHOP.road, points: [[CX + 18, CZ + 72], [CX + 26, CZ + 76], [CX + 33, CZ + 78]], width: 5 },
];

/** The ground each exhibit has to itself round its spot, metres: levelled and kept bare, and everything of the exhibit stands inside it. */
export const EXHIBIT_RADIUS = 13;

export const CLEAR: readonly ClearStrip[] = [
  ...Object.entries(EXHIBIT_SPOTS).map(([id, at]) => ({ id: `ceres-exhibit-${id}`, from: at, to: at, halfWidth: EXHIBIT_RADIUS })),
  { id: 'ceres-workshop', from: WORKSHOP_SPOT, to: WORKSHOP_SPOT, halfWidth: EXHIBIT_RADIUS },
];

export const PAD: PadDef = { x: CX, z: CZ + 58 };

export const ACTIVITIES: readonly ActivityDef[] = [
  // A timed climb of the twelve rocks at the east and north rim, from the first crown to the Lookout.
  // DRIVEN (scripts/hop.mjs, group `climb`): a clean climb with hands off in the air took 54.1 s, with thrust held 45.4 and 45.3 s; a climb with two hops
  // made the wrong way 102.0 s (each cost about 28 s). Gold is thrust held all the way, silver any clean climb, bronze a climb with two slips.
  { id: 'ceres.hop', zone: 'commons', title: 'Asteroid hop', kind: 'time', runNoun: 'climb', medals: [48, 62, 110], roaming: true, ghost: { course: 1 } },
];
