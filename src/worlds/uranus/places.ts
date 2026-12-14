/**
 * The places of Uranus: the Tiltyard (the port, on its grip mat) and the curling sheet on the
 * Rink, with the measures the long slide is played by.
 */
import type { ActivityDef } from '../../types';
import type { ClearStrip, RoadDef } from '../../contract/ground';
import type { PadDef, ZoneDef } from '../../contract/world';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.uranus;

/**
 * The curling sheet on the Rink. It runs north along the world's meridian: a lane 14 m wide
 * from the push-off (the rubber end of the walkway) to the back line, 110 m in all, with the
 * house (the target rings) at its far end.
 */
export const SHEET = {
  x: CX,
  /** South end of the lane, where the walkway meets it. */
  south: CZ + 55,
  /** Where a stone starts: on the rubber, so the push-off has grip. */
  start: CZ + 53,
  /** The hack line: past it the engine is cut and the rover is the stone. */
  hack: CZ + 22,
  /** The pin, 66 m on from the hack line. */
  pin: CZ - 44,
  /** Back line: a stone past it has gone through the house. */
  north: CZ - 55,
  /** Half the width of the lane. */
  half: 7,
  /**
   * A sliding stone is off the sheet this far from the lane's middle: a metre beyond the
   * house's widest ring, past which nothing scores. Nothing solid stands nearer the lane than
   * a rover's length beyond this.
   */
  off: 11,
  /** Radii of the rings round the pin, metres, and what a stone resting inside each is worth. */
  rings: [1.5, 4, 7, 10] as const,
  points: [50, 30, 20, 10] as const,
  /** Stones in a run. */
  stones: 3,
} as const;

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'tiltyard',
    world: 'uranus',
    kind: 'port',
    name: 'The Tiltyard',
    subtitle: 'Go sideways',
    // South of the Rink. Its disc is the grip mat: the one place on Uranus where the tyres hold.
    center: [CX, CZ + 105],
    radius: 30,
    // South of the pad, facing the rocket and the Rink beyond it.
    spawn: { x: CX, z: CZ + 129, heading: 0 },
    color: '#7fe6dc',
    blurb: 'A world of ice lying on its side, where the rover goes wherever it was already going. You are the curling stone: slide down the sheet and stop on the target.',
    short: 'Ice',
    chime: [16, 21, 18], // up an octave, back a fifth: every other port's chime rises (and the derived one is Mercury's)
  },
];

export const ROADS: readonly RoadDef[] = [
  // The rubber walkway from the grip mat's north edge to the push-off of the curling sheet.
  { id: 'yard-rink', points: [[CX, CZ + 73], [CX, CZ + 62], [CX, SHEET.start - 3]], width: 8 },
];

export const CLEAR: readonly ClearStrip[] = [
  // The curling sheet, the house at its far end (10 m rings) and the room either side: nothing grows or stands here.
  { id: 'curling-sheet', from: [CX, SHEET.south], to: [CX, SHEET.north], halfWidth: 12 },
];

export const PAD: PadDef = { x: CX, z: CZ + 101 };

/**
 * Marks for gold, silver and bronze, points (150 at most). From scripted throws on this sheet;
 * the runs are written out in the pack's curl.ts. Bronze is two stones in the house, silver
 * three stones thrown by the dial, gold one on the button and two beside it.
 */
export const CURL_MEDALS: readonly [number, number, number] = [110, 80, 40];

export const ACTIVITIES: readonly ActivityDef[] = [
  // Three stones a run, at most 150 points.
  { id: 'uranus.curl', zone: 'tiltyard', title: 'The long slide', kind: 'score', unit: 'points', unitOne: 'point', runNoun: 'end', medals: CURL_MEDALS, roaming: true },
];
