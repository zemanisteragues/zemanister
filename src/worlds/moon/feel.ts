/**
 * How the rover drives on the moon: the feel every other world is measured against.
 */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  hopApex: 2.2,
  slip: 1.75,
  handbrakeSlip: 1,
  lateralAccel: 10,
  accel: 7.2,
  boostAccel: 10.5,
};
