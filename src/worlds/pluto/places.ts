/** The places of Pluto: the one landing place, its two tracks, the bare ground of the vents and the activity. */
import type { ActivityDef } from '../../types';
import type { ClearStrip, RoadDef } from '../../contract/ground';
import type { PadDef, ZoneDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { VENTS, VENT_CLEAR } from './vents';

const [CX, CZ] = CENTERS.pluto;

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'farpost',
    world: 'pluto',
    kind: 'port',
    name: 'Far Post',
    subtitle: 'Barely any gravity',
    // In the notch of the heart, which opens to the south (see HEART in ground.ts): the plain
    // spreads out to the north of the station.
    center: [CX, CZ + 88],
    radius: 28,
    // South of the pad, facing the rocket and the heart beyond it.
    spawn: { x: CX, z: CZ + 110, heading: 0 },
    color: '#ffd6a8',
    // (Not "the last post": that is the lantern at the far rim, which the signs here point to.)
    blurb: 'A lantern-lit post at the edge of a pale heart of ice under the blackest sky. Ride the geysers and stay off the ground for as long as you can.',
    short: 'Post',
  },
];

export const ROADS: readonly RoadDef[] = [
  // From the station's north edge out onto the heart, towards the first vent.
  { id: 'post-heart', points: [[CX, CZ + 58], [CX, CZ + 50], [CX, CZ + 40]], width: 6 },
  // From the station's west side round the foot of the west lobe to the Lanternkeepers'
  // village: it keeps 10 m and more off the ice, and stops short of the village's own ground.
  { id: 'post-village', points: [[CX - 27, CZ + 95], [CX - 50, CZ + 102], [CX - 72, CZ + 98], [CX - 90, CZ + 86], [CX - 101, CZ + 73]], width: 5 },
];

/** The ground round each vent: where the rover is thrown from, and where it comes down. */
export const CLEAR: readonly ClearStrip[] = VENTS.map((vent) => ({ id: `pluto-vent-${vent.id}`, from: vent.at, to: vent.at, halfWidth: VENT_CLEAR }));

export const PAD: PadDef = { x: CX, z: CZ + 84 };

export const ACTIVITIES: readonly ActivityDef[] = [
  // Score is seconds aloft, capped at 60. One plume gives about 6.4 s and each further one
  // about 5.3 s more, whatever the run-up (the plume sets the pace of a throw). Measured with
  // scripted drivers: straight on from the start and hands off, 15.8 to 16.4 s (three
  // plumes); three bends made, 22.7 s (four plumes); twice round the six vents about the
  // middle one, the full 60. With on/off steering keys and a fifth of a second of reaction:
  // pointing the nose at the next plume and no more, 12 s (one bend); leading the turn with
  // slow hands, 31 s (five plumes); leading it well, 49 to 60 s. So bronze is any run straight
  // on, silver needs bends made, gold more than a lap.
  { id: 'pluto.hang', zone: 'farpost', title: 'Hang time', kind: 'score', unit: 's', decimals: 1, medals: [40, 20, 10], roaming: true },
];
