/**
 * The five-a-side pitch: a rectangle of sand in the trees east of the port, as plain numbers.
 * Read by the ground (the sand it is laid on, ground.ts), by the places (the ground kept bare
 * for it, places.ts) and by the pack (what stands on it and the game played there,
 * pack/football-pitch.ts and pack/football.ts). Scene coordinates; north is -Z.
 *
 * Pure data: the world's definition reads it at boot, long before the pack's code is fetched.
 */
import type { ClearStrip } from '../../contract/ground';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.earth;

/**
 * Where the pitch lies. It runs north-south: `halfLength` from its middle to a goal line and
 * `halfWidth` to a touchline; the sand goes on `behind` metres past the goal lines (the nets
 * stand on it) and `beside` metres past the touchlines.
 *
 * The sand's far corner is 100 m from the island's centre, inside the dry land (106 m), so
 * all of it is level ground. Its west edge is 14 m east of the port's disc and its north-west
 * corner 4 m south of the field wall beside the lookout track; the pasture and every road
 * are further off.
 */
export const PITCH = { x: CX + 58, z: CZ + 46, halfLength: 18, halfWidth: 11, behind: 5, beside: 3 } as const;

/** Half the sand, east-west and north-south. */
const SAND_X = PITCH.halfWidth + PITCH.beside;
const SAND_Z = PITCH.halfLength + PITCH.behind;

/** The sand's outline: the 'plain' the ground presses level and paints (ground.ts). */
export const PITCH_SAND: readonly (readonly [number, number])[] = [
  [PITCH.x - SAND_X, PITCH.z - SAND_Z],
  [PITCH.x + SAND_X, PITCH.z - SAND_Z],
  [PITCH.x + SAND_X, PITCH.z + SAND_Z],
  [PITCH.x - SAND_X, PITCH.z + SAND_Z],
];

/** Bands the bare ground is declared in, north to south. */
const BANDS = 4;

/**
 * The ground kept bare for it (places.ts): bands across the pitch, which together cover the
 * sand and six metres either side of it (the way in on the west, an open view of the sea on
 * the east). Across and not along: a strip reaches as far past its two ends as it is wide,
 * and to the fence its ends are round, so two long strips would either miss the sand's
 * corners or reach the lookout track and take its lamps.
 */
export const PITCH_CLEAR: readonly ClearStrip[] = Array.from({ length: BANDS }, (_, band) => {
  const half = SAND_Z / BANDS;
  const z = PITCH.z - SAND_Z + half * (2 * band + 1);
  return { id: `fives-pitch-${band}`, from: [PITCH.x - SAND_X, z], to: [PITCH.x + SAND_X, z], halfWidth: half + 0.5 };
});
