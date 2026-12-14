/**
 * How the rover drives on Jupiter: crushing weight. The hop is a 0.45 m stomp, it corners as
 * if bolted down and stops in a few metres. The engine is the moon's with hill assist rather
 * than a larger one, so the flat still feels like the rover while ramps stay climbable. Grip
 * per unit of load is cut to 0.9: at this weight that is still about 20 m/s².
 *
 * Measured on the decks (see the report of the world's builder): the hop comes out about
 * 6 cm over what is written here, as on every world, so 0.39 is written for 0.45.
 */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  hopApex: 0.39,
  slip: 0.9,
  handbrakeSlip: 0.6,
  lateralAccel: 14,
  accel: 7.2,
  boostAccel: 10.5,
  topSpeed: 12,
  boostSpeed: 18,
  brake: 16,
  // Half the slope's pull is the engine's: it climbs, slowly.
  hillAssist: 0.5,
};
