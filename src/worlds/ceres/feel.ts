/** How the rover drives on Ceres: light, but tame enough to park in front of a board. (Pluto's values, firmed up; not yet measured.) */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  hopApex: 3.2,
  slip: 1.6,
  handbrakeSlip: 1,
  lateralAccel: 6,
  accel: 5,
  boostAccel: 7.5,
  brake: 6.5,
  airSteer: 0.3,
};
