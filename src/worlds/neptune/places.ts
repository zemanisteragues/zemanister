/**
 * The places of Neptune: one landing place, the Lee, and the pier that leaves it. The measures
 * of what stands on them (the wall, the gate, the fins, the Whistle) are in course.ts.
 *
 * The wind blows from the north, straight down the pier towards the Lee: +Z in scene axes.
 */
import type { ActivityDef } from '../../types';
import type { ClearStrip, RoadDef } from '../../contract/ground';
import type { PadDef, ZoneDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { PIER } from './course';

const [CX, CZ] = CENTERS.neptune;

export { PIER };

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'gale',
    world: 'neptune',
    kind: 'port',
    name: 'Gale Pier',
    subtitle: 'The wind never stops',
    // The Lee: the yard behind the windbreak wall, at the pier's downwind end. (The brief gives
    // it 44 m across; the rocket needs 26 m of solid deck round its pad, so it is 64.)
    center: [CX, CZ + 136],
    radius: 32,
    // South of the pad, facing the rocket and the whole length of the pier, into the wind.
    spawn: { x: CX, z: CZ + 158, heading: 0 },
    color: '#6f9cff',
    blurb: 'A pier in the deepest blue there is, in a gale that never drops. Dash upwind to the Whistle between gusts, then ride the wind home.',
    short: 'Pier',
  },
];

export const ROADS: readonly RoadDef[] = [
  // On a world of decks a road is a strip of deck as wide as the road: this one IS the pier.
  { id: 'pier', points: [PIER.from, [CX, CZ - 20], PIER.to], width: PIER.width },
];

export const CLEAR: readonly ClearStrip[] = [];

/** 4 m north of the yard's centre: the deck is solid for 28 m round it. */
export const PAD: PadDef = { x: CX, z: CZ + 132 };

export const ACTIVITIES: readonly ActivityDef[] = [
  // The clock runs from the mark outside the Gale Gate to the line before the Whistle's head, 230 m
  // upwind. The marks are measured with scripted drivers: see pack/dash.ts.
  { id: 'neptune.dash', zone: 'gale', title: 'Gust dash', kind: 'time', medals: [46, 62, 110], roaming: true, ghost: { course: 1 } },
];
