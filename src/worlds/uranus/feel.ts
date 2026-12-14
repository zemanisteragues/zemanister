/**
 * How the rover drives on Uranus: ice. These are the ICE numbers; on rubber (the port's grip
 * mat and the walkway to the sheet) the pack calls `rover.setGrip(3)` every step.
 *
 * Measured on the Rink with scripted inputs:
 *  - `slip` 0.45 is 4.05 m/s² of sideways grip, 31 percent of the moon's 13.1.
 *  - `lateralAccel` 7.5 lets the steering ask for nearly twice that, so the nose comes round
 *    long before the path: at top speed and full lock the nose leads the path by 5 degrees
 *    after 1 s, 16 after 2 s and 44 after 3.5 s, and one flick of opposite lock catches it
 *    (no spin left 1.2 s later). At 5.5 it led by 3 degrees after 3.5 s: nobody would have
 *    called that ice. With `slip` 0.28 it spun out. On the mat the same 7.5 is well inside
 *    the tyres' 12 m/s², so there the rover turns on rails (no lead at all at 30 km/h): that
 *    difference is how the mat reads as a mat.
 *  - `handbrakeSlip` 0.05 leaves the locked rear tyres next to nothing: held with full lock
 *    from 36 km/h the rover swaps ends (189 degrees) in 3 s while sliding 24 m; from rest,
 *    with the throttle, it turns 279 degrees in 5 s. (At 0.25 it came round 165 degrees and
 *    stopped; at 0.4 only 80.) On the mat the same pull is a tidy half turn in 8 m.
 *  - `accel` 4.5 takes 2.8 s and 18 m to reach 43 km/h, the speed the long slide wants at the
 *    hack line; `brake` 3.5 stops from top speed (49 km/h) in 27 m.
 * The slip is below the 0.8 a world with ramps needs, which is why Uranus has none.
 */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  hopApex: 1.8,
  slip: 0.45,
  handbrakeSlip: 0.05,
  lateralAccel: 7.5,
  accel: 4.5,
  boostAccel: 6.5,
  brake: 3.5,
};
