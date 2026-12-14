/**
 * How the rover drives on Pluto: feather-light. Measured with these values: the ordinary hop
 * goes 5 m up and lasts 3.3 s; pull-away is gentle (10 m/s in 2.3 s, top speed in 3.8 s and
 * 29 m); brakes from top speed take 23 m; a circle at full lock and full throttle is 72 m
 * across and holds (the steering asks for 5.5 m/s² of the 6.1 the tyres have); boost reaches
 * 17.5 m/s before it runs out. Every crest launches. Coasting and the air are below.
 */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  hopApex: 5,
  slip: 1.75,
  handbrakeSlip: 1,
  lateralAccel: 5.5,
  accel: 4.5,
  boostAccel: 7,
  brake: 5,
  // Enough to steer for the next plume: from one vent to the next but one of the ring is a
  // 60 degree bend in one throw of five seconds. (At 0.35 a scripted driver made the first
  // such bend and fell short at the second; at 0.3 it made none.) A hop with the wheel held
  // hard over the whole way swings the nose through 110 degrees; a tap moves it a few.
  airSteer: 0.5,
};

/**
 * What the feel above cannot say and the pack adds as pushes (pack/air.ts).
 *  - `glide` (1/s): off its wheels the rover keeps the speed it left the ground with, along
 *    its nose. Steering in the air turns the nose and sheds the sideways speed; without this
 *    the speed along the old path is simply lost (a 60 degree turn in one throw left 0.8 of
 *    8 m/s), and no plume off the straight line can be reached.
 *  - `slide` (m/s²): on the ice of the heart a rolling rover is carried on a little, so that
 *    it coasts about a hundred metres from top speed, as the brief asks (70 m without it:
 *    engine braking is the rover's own and follows the weight). Not below `slideFrom` m/s:
 *    a rover that has all but stopped stops.
 */
export const AIR = { glide: 4, slide: 0.4, slideFrom: 1.5 } as const;
