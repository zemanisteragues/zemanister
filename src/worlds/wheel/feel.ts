/**
 * How the rover drives on the Wheel: Ceres, firmed up. The hop is 3.92 m/s up (1.6 m at rest),
 * which against the spin is a float of fifty metres and more (pack/spin.ts). The weight itself
 * is not here: it changes with the way the rover drives, and the spin's push says so step by
 * step. Reckoned, to be driven.
 */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  hopApex: 1.6,
  slip: 1.5,
  handbrakeSlip: 1,
  lateralAccel: 6,
  accel: 5.5,
  boostAccel: 8,
  brake: 7,
  airSteer: 0.25,
};
