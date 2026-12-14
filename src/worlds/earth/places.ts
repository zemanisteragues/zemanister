/**
 * The places of Earth: one landing place on the island's south side, the roads that lead
 * from it, the Round-up on the meadow and the five-a-side pitch in the trees east of the port.
 *
 *            N
 *      woods    meadow    hill + lighthouse
 *   village ---- lane --+-- track ----/
 *                       |
 *                    the port     the pitch
 *                       |
 *                  beach and sea
 */
import type { ActivityDef } from '../../types';
import type { ClearStrip, RoadDef } from '../../contract/ground';
import type { PadDef, ZoneDef } from '../../contract/world';
import { CENTERS } from '../layout';
import { PITCH_CLEAR } from './pitch';

const [CX, CZ] = CENTERS.earth;

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'shore',
    world: 'earth',
    kind: 'port',
    name: 'Home Shore',
    subtitle: 'Home',
    // On the island's south side, between the meadow and the beach.
    center: [CX, CZ + 70],
    radius: 30,
    // South of the pad, facing the rocket and the meadow beyond it.
    spawn: { x: CX, z: CZ + 94, heading: 0 },
    color: '#5fb0ff',
    blurb: 'A green island in a blue sea, under the Moon. Round up the sheep on the meadow and bring them gently into the pen, or play five-a-side on the sand east of the port. Every few minutes a big wave rolls in from the south: sound the horn at the head of the beach to call one, then get up the sand, or paddle out and ride it.',
    short: 'Home',
  },
];

/**
 * Every road keeps outside the pasture the sheep run on (50 m round the meadow's middle),
 * except the stub that ends at the meadow's gate.
 */
export const ROADS: readonly RoadDef[] = [
  // From the port north to the gate of the meadow, where the Round-up starts.
  { id: 'shore-meadow', points: [[CX, CZ + 38], [CX, CZ + 27], [CX, CZ + 17]], width: 6 },
  // East round the pasture to the foot of the hill's ramp, and up it to the lookout. The last
  // two points lie on the ramp's own axis, so the track meets it straight.
  {
    id: 'lookout-track',
    points: [[CX + 3, CZ + 27], [CX + 26, CZ + 21], [CX + 44, CZ + 9], [CX + 51.6, CZ - 2.7], [CX + 53, CZ - 10.6], [CX + 57.9, CZ - 38.2]],
    width: 5,
  },
  // West through the woods to the fishing village on the beach.
  { id: 'village-lane', points: [[CX - 3, CZ + 27], [CX - 30, CZ + 26], [CX - 58, CZ + 14], [CX - 76, CZ + 3], [CX - 89, CZ - 3]], width: 5 },
  // South from the port to the sand.
  { id: 'beach-walk', points: [[CX, CZ + 100], [CX, CZ + 112], [CX, CZ + 123]], width: 5 },
];

/** The sand of the five-a-side pitch and the way onto it (pitch.ts): no tree, rock or walker there. */
export const CLEAR: readonly ClearStrip[] = PITCH_CLEAR;

export const PAD: PadDef = { x: CX, z: CZ + 66 };

export const ACTIVITIES: readonly ActivityDef[] = [
  /**
   * The clock stops when the last of the six sheep is in the pen. Marks for gold, silver and
   * bronze, seconds, from scripted drivers on this layout (pack/roundup.ts says how they drove):
   *   gently from behind (push at 3.4 to 5 m/s, 4 to 7 m back), nobody bolts and all six go
   *   in together, also with a keyboard's full-or-nothing controls      35.0 to 37.6 (ten runs)
   *   harder, one bolts and is fetched                                  37.5, 54.3, 61.5
   *   too hard, four bolt                            five of six penned when stopped at 132 s
   *   charging the flock at 11 m/s                                      none penned in 132 s
   * So gold is the clean, patient run with a little in hand; silver forgives one sheep that
   * got away; bronze is for bringing all six in, however often they bolted. No human has been
   * timed.
   */
  { id: 'earth.roundup', zone: 'shore', title: 'Round-up', kind: 'time', medals: [40, 60, 150], roaming: true },
  /**
   * Points in ninety seconds on the five-a-side pitch (pack/football.ts): a goal is 1, plus 1
   * for each of the three gates the ball was taken through on the way, so 4 for an attack
   * played right; then the attack goes the other way.
   *
   * THESE MARKS ARE REASONED, NOT MEASURED: nobody has played it, by hand or by script. From
   * the rover on this island's sand (feel.ts, pack/shoreline.ts: 9.0 m/s flat out, 12.4 on
   * boost) and the ball's close control (it follows a turn of up to 8 m/s²):
   *   the weave past three defenders is arcs of 4 to 5.5 m, so 5.5 to 6.5 m/s at the most:
   *   21 m of it from the spot to the shot                                    about 4 s
   *   the shot, from 9 m at 15 m/s, and the ball lying in the net             about 2 s
   *   turning round onto the next ball (half a circle of 3 m and some more)   about 3.5 s
   * A faultless attack is then some 9 to 10 s from ball to ball: nine or ten of them, 36 to
   * 40 points, is the ceiling. Gold is six faultless attacks (one every 15 s), or seven with
   * a gate missed here and there; silver is four; bronze is two, or three goals with a gate
   * or two between them. To be set again from real runs.
   */
  { id: 'earth.dribble', zone: 'shore', title: 'Beach five-a-side', kind: 'score', unit: 'points', unitOne: 'point', medals: [24, 15, 7], roaming: true },
  /** The big wave (pack/wave.ts): metres ridden on its face in one go, reported, never started. REASONED, NOT MEASURED: the straight line from the buoys to the sand is about 80 m. */
  { id: 'earth.wave', zone: 'shore', title: 'Wave ride', kind: 'score', unit: 'm', medals: [75, 50, 25], roaming: true },
];
