/**
 * The places of Saturn's rings: one landing place, the raft, and the activity that starts
 * beside it and runs half-way round the planet.
 */
import type { ActivityDef } from '../../types';
import type { ClearStrip, RoadDef } from '../../contract/ground';
import type { PadDef, ZoneDef } from '../../contract/world';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.saturn;

/** Mid-line of the main band, metres from the centre (see BANDS in ground.ts). */
const MAIN_BAND = 183;

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'ringside',
    world: 'saturn',
    kind: 'port',
    name: 'Ringside',
    subtitle: 'Drive the rings',
    // A raft on the south side of the main band. Its disc is wider than the band, so here (and
    // only here) both gaps are bridged and the three bands can be reached without a hop.
    center: [CX, CZ + MAIN_BAND],
    radius: 32,
    // South of the pad, facing the rocket and, beyond it, the planet.
    spawn: { x: CX, z: CZ + MAIN_BAND + 24, heading: 0 },
    color: '#f2d9a0',
    blurb: 'A raft on the rings, with the planet filling the sky ahead. The rings are a record and the rover is the needle: follow the groove and play the notes. A wormhole hangs off the rings to the south-east: drive in and come out at the black hole.',
    short: 'Rings',
  },
];

/** None: the bands themselves are the roads. */
export const ROADS: readonly RoadDef[] = [];

export const CLEAR: readonly ClearStrip[] = [];

/** 4 m north of the raft's centre: the deck is solid for 28 m round it. */
export const PAD: PadDef = { x: CX, z: CZ + MAIN_BAND - 4 };

/**
 * Marks for gold, silver and bronze, in notes of 32. Measured with scripted drivers on the
 * groove as built (pack/groove.ts, pack/record.ts), on high and on low quality:
 *   a clean line, boost whenever the light gets 9 m ahead, both hops at the bars      32 (five runs)
 *   an untidy line (up to 2.4 m off), no boost, both hops pressed 4 to 5 m early      29, 29
 *   the same, up to 3 m off the line                                                  30
 *   up to 3 m off, no boost, into the first gap (set back in the groove), then on     10
 *   the same, into both gaps                                                          12
 *   on the line but never hopping (into both gaps, set back twice)                    18
 *   full lock or none, a quarter of a second late, wandering 1 to 1.5 m, with boost   25, 26
 *   the same wandering 2 m and later still                                            19, 7, 0
 * So gold is a run with nothing dropped but one note: a steady line and both landings inside
 * their rings. (It needs no boost: a driver that holds the line is 10 m behind the light at
 * its furthest, and a note stays live for 14.) Silver is a whole run without a fall, or with
 * an untidy line. Bronze is most of the first stretch, before any gap: what a visitor who
 * has seen the light move once can do on the second go.
 */
const MEDALS: readonly [number, number, number] = [31, 25, 9];

export const ACTIVITIES: readonly ActivityDef[] = [
  // Score is notes played, of 32 (30 beads on the groove and the two landings).
  { id: 'saturn.record', zone: 'ringside', title: 'Play the ring', kind: 'score', unit: 'notes', unitOne: 'note', medals: MEDALS, roaming: true },
];
