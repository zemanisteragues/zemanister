/**
 * How the rover drives on Venus: thick air.
 *
 * The air itself is the pack's (pushes on the rover through `ctx.rover.addPush`, see
 * pack/weather.ts): a drag of 0.9 of its speed a second on its wheels, and in the air a
 * stronger one (1.2) that the throttle paddles against. The numbers here are the engine that
 * works against the first, so the brief's speeds come out of the two together:
 *   top speed   where the engine's fading force meets the drag: 10.5 m/s, 15 on boost
 *   lifting     the drag and the rolling resistance stop it from top speed in about 5 m
 *   a hop       rises 3.1 m and floats down at 2.5 m/s, 2.1 s in all; it is steered by the
 *               wheel and carried by the throttle (about 10 m from a slow run-up)
 * (On the crust of the lava lake the pack's drag is 1.8: the rover is held to 6 m/s there.)
 * So `topSpeed` and `boostSpeed` are NOT the speeds reached: they are where the engine's force
 * has faded to nothing (it fades over the last 3.2 m/s), set so that it balances the drag at
 * the brief's speeds: 11.5 x (13.1 - 10.5) / 3.2 = 0.9 x 10.5, and 15.5 x (17.8 - 15) / 3.2 =
 * 0.9 x 15.
 */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  hopApex: 3,
  slip: 1.3,
  handbrakeSlip: 0.7,
  lateralAccel: 9,
  accel: 11.5,
  boostAccel: 15.5,
  topSpeed: 13.1,
  boostSpeed: 17.8,
  brake: 11,
  sink: 2.5,
  airSteer: 0.8,
};
