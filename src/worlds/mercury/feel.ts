/**
 * How the rover drives on Mercury: the fastest drive in the system. Strong grip and
 * acceleration so that the speed can be used, long braking, and a boost that refills quickly.
 *
 * As driven (scripted, on the Rim Run and on the dial): 18.8 to 19.1 m/s flat out, 28 m/s at
 * the top of a boost and 20 to 24 m/s with the boost held while the reserve drains and
 * refills; 24.4 m to stop from top speed (the rover's engineer); a 53 m circle held at top
 * speed with grip to spare, which is what the dawn run's last laps are driven on.
 */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  hopApex: 1.8,
  slip: 1.6,
  handbrakeSlip: 0.9,
  lateralAccel: 12,
  accel: 9.5,
  boostAccel: 13.5,
  topSpeed: 19,
  boostSpeed: 29,
  brake: 7,
  boostRefill: 1.6,
};
