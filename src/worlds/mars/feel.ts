/**
 * How the rover drives on Mars (the Mars entry of the rover's WORLD_FEEL table). Half as heavy
 * again as the moon: a short, quick hop instead of a float, and tyres pressed harder into the
 * ground. The budget per unit of load comes down so that the extra weight makes the rover
 * surer (about a fifth more grip than on the moon), not glued: the tail still steps out on the
 * handbrake. A little more push keeps it eager on the climbs.
 */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  hopApex: 1.5,
  slip: 1.35,
  handbrakeSlip: 0.72,
  lateralAccel: 11.5,
  accel: 8,
  boostAccel: 11.5,
};
