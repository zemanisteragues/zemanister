/**
 * How the rover drives on Neptune: a sure-footed rover with a higher top speed than the
 * moon's, because the gale takes it away again. What makes Neptune is not here: the gale is
 * a push the pack adds with `rover.addPush` (the numbers are GALE in course.ts): a drag
 * towards the speed of the air, 12 m/s towards +Z, of which the wheels feel four tenths.
 *
 * Measured on the pier with these values: 7.6 to 7.8 m/s upwind (the engine's 8 m/s² is what
 * the wind takes at 8), 11.6 on a boost from a standing start; 21.0 downwind, 30.0 on boost.
 * Behind the wall the air is still and the same rover reaches 21.5 in three seconds. On its
 * wheels it does not crab: the tyres hold a steady side wind. It is carried sideways in a
 * gust (which is past their grip) and in the air, where a standing hop comes down six metres
 * downwind with the nose swung round by some twenty-five degrees.
 */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  hopApex: 1.7,
  slip: 1.5,
  handbrakeSlip: 0.8,
  lateralAccel: 11,
  accel: 8,
  boostAccel: 12,
  topSpeed: 22.6,
  boostSpeed: 32,
  // A full reserve again by the time the next gust has passed: one boost a gust is the pier's rhythm.
  boostRefill: 2.2,
};
