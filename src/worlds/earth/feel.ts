/**
 * How the rover drives on Earth: the heaviest rocky world. A hop under a metre, tyres that
 * bite (sharp turn-in, short braking), and a little help on the hill so it stays climbable.
 *
 * Measured on the island with these values (gravity -15): 13.9 m/s flat out on grass and 21.9
 * on boost; 7.3 m to stop from top speed; a hop of 0.9 m; the hill's ramp (slope 0.32) in
 * 3.9 s from rest at its foot. On the beach the pack adds a drag while the wheels are on sand
 * (pack/shoreline.ts): 9.0 m/s flat out there, 12.4 on boost.
 */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  // Comes out a few centimetres higher, as on every world: still under a metre.
  hopApex: 0.85,
  slip: 1.2,
  handbrakeSlip: 0.66,
  lateralAccel: 13,
  accel: 8.5,
  boostAccel: 12,
  brake: 13,
  hillAssist: 0.5,
};
