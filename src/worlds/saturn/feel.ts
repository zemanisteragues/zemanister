/**
 * How the rover drives on Saturn's rings: light and loose.
 *
 * Measured on the main band (scripted, quiet runs): a hop is 3.04 m and 1.97 s of air, which
 * at 13.7 m/s carries the rover 27 m, enough for either gap from any speed above about 9 m/s.
 * 0 to 12 m/s in 2.0 s, 13.9 m/s flat out and 21.6 on boost; 15.5 m to stop from flat out
 * (ice: the moon's rover stops in about 10) and 42 m to coast down.
 *
 * Ice grains: the tyres hold 7.2 m/s² sideways (`slip` x gravity), less than the 8 the
 * steering may ask for, so with the wheel hard over at speed the rover runs wide (a 27 m
 * circle where firmer ground would give 24) instead of turning as asked. The first draft's
 * slip of 1.5 never let go at all.
 *
 * In the air it can be steered a good deal (the nose 40 degrees, the path 23, in one hop):
 * the inner band is twelve metres wide, and lining up with it before landing is the skill
 * the hops ask for.
 */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  hopApex: 3,
  slip: 1.2,
  handbrakeSlip: 0.85,
  lateralAccel: 8,
  accel: 6.5,
  boostAccel: 9.5,
  brake: 6,
  airSteer: 0.35,
};
