/**
 * The places of Jupiter: one landing place at the south end of the main deck, two bridges, a
 * balcony towards the storm, the ground the Spark stomp is played on and the deck the storm
 * radio is tuned on.
 */
import type { ActivityDef } from '../../types';
import type { ClearStrip, RoadDef } from '../../contract/ground';
import type { PadDef, ZoneDef } from '../../contract/world';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.jupiter;

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'stormwatch',
    world: 'jupiter',
    kind: 'port',
    name: 'Stormwatch Deck',
    subtitle: 'Heavy. Very.',
    // The south end of the main deck: its disc overlaps the main deck (see ground.ts) into one floor.
    center: [CX, CZ + 46],
    radius: 34,
    // South of the pad, facing the rocket, the main deck and, far off, the storm.
    spawn: { x: CX, z: CZ + 70, heading: 0 },
    color: '#ffb46a',
    blurb: 'Decks in the cloud tops of a giant, where everything weighs three times as much. Stomp the charge nodes as they pop up, before they fade, or tune the storm radio by ear on the listening deck.',
    short: 'Storm',
  },
];

/** Bridges and the balcony: on a world of decks every road is a strip of deck as wide as the road. */
export const ROADS: readonly RoadDef[] = [
  { id: 'bridge-east', points: [[CX + 40, CZ - 8], [CX + 64, CZ - 14], [CX + 88, CZ - 18]], width: 8 },
  { id: 'bridge-west', points: [[CX - 40, CZ - 14], [CX - 62, CZ - 23], [CX - 85, CZ - 30]], width: 8 },
  // The Eye Balcony: a pier reaching north towards the Red Storm.
  { id: 'eye-balcony', points: [[CX, CZ - 40], [CX, CZ - 76], [CX, CZ - 108]], width: 10 },
];

/**
 * The floor the Spark stomp is played on: the middle of the main deck, north of the pad. Its
 * charge nodes come up anywhere on it, so it is kept bare: no planter, no moss, no bystander.
 * It ends 7 m and more short of the main deck's kerb all the way round: a rover that has just
 * stomped a node at the floor's edge, flat out, still stops on the deck.
 */
export const STOMP_FLOOR = { center: [CX, CZ - 2] as const, radius: 35 } as const;

/**
 * The listening deck: a round deck of its own west of the port, where the storm radio is
 * tuned (pack/radio.ts). It is a shape of the ground (ground.ts) and joins the port's disc
 * along some twenty metres of rim, so the two are one floor. The port's own disc has no room
 * for it: the pad's ring, the lane, the chapter boards, the watch and the stomp's trail take
 * all of it, and the dial is 32 m of arc with a board for every station round its middle.
 * 8 m clear of the main deck, and west of the lines the flight films a landing along.
 */
export const RADIO_DECK = { center: [CX - 47, CZ + 54] as const, radius: 19 } as const;

export const CLEAR: readonly ClearStrip[] = [
  // Both ends on one point: a disc. A metre wider than the floor, so nothing leans in over its edge.
  { id: 'stomp-floor', from: STOMP_FLOOR.center, to: STOMP_FLOOR.center, halfWidth: STOMP_FLOOR.radius + 1 },
  // The whole of the listening deck: the dial is driven along and held still on, and the
  // boards of the playlist stand where there was none before. Its planters are spots at the
  // kerb (pack/rims.ts) and stay.
  { id: 'radio-floor', from: RADIO_DECK.center, to: RADIO_DECK.center, halfWidth: RADIO_DECK.radius },
];

/** 6 m north of the disc's centre: the deck is solid for 28 m round it. */
export const PAD: PadDef = { x: CX, z: CZ + 40 };

export const ACTIVITIES: readonly ActivityDef[] = [
  // 45 s on the main deck. The marks are measured with scripted drivers: see pack/stomp.ts.
  { id: 'jupiter.stomp', zone: 'stormwatch', title: 'Spark stomp', kind: 'score', unit: 'sparks', unitOne: 'spark', medals: [36, 24, 12], roaming: true },
  // Stations tuned in by ear, one after the other, before the signal fades. Roaming: its deck
  // lies beside the port's disc, not on it. The marks are reasoned, not measured, and nobody
  // has played it by hand: see pack/radio.ts.
  { id: 'jupiter.radio', zone: 'stormwatch', title: 'Storm radio', kind: 'score', unit: 'stations', unitOne: 'station', medals: [3, 2, 1], roaming: true },
];
