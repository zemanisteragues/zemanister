/**
 * How the rover drives at the black hole: an ordinary, sure-footed rover (the brief's "gravity
 * about -10 and ordinary grip"). What makes this world is not here: the pull towards the
 * centre is two pushes the pack adds. The hole's own law (`rover.addPush` in pack/hole.ts,
 * with a lever so the nose wants to turn inward) is the inverse square: 2.2 m/s² at the Safe
 * Line, 6.1 at 60 m, 10.9 at 45 m, which is more than full boost. By itself it would leave
 * 0.5 at the station, which a rover does not notice; so outside 92 m, where the law has
 * fallen to 2.6, the tide keeps a floor under it (pack/tide.ts): 2.6 there, 2.45 at the
 * station, 2.4 at the world's rim. From 92 m in the tide adds nothing, and the pull is the
 * law to the last digit.
 *
 * Driven by script with these values, under the law alone: 14 m/s flat out and 22 on boost.
 * Coasting with the throttle released the rover sheds 3.2 m/s², so the pull is the stronger
 * of the two inside about 83 m from the centre: a rover that rolls to a stop outside that
 * stays there, one that is still rolling inside it is drawn in. At rest its brakes hold it
 * down to 52 m. A full turn begun 30 m past the Safe Line still comes out, one begun at 33 m
 * does not; the tyres hold a line across the pull down to 35 m from the centre. All of that
 * lies inside 92 m, where the tide changes nothing.
 *
 * Reckoned with the tide's floor, not driven. The floor is three quarters of what a coasting
 * rover sheds, so out here a coast towards the hole sheds 0.75 m/s² and one away from it
 * 5.65; and it is under a third of the full drive (8 m/s², 11.5 on boost) and under half of
 * full reverse (5.5), so at full throttle the rover goes where it is driven.
 *
 *   a coast towards the hole   from the pad, let go at 2 m/s the rover rolls 2.5 m and at
 *                              5 m/s 17 m, at 10 m/s 71 m and at 12 m/s 106 m, to within
 *                              3 m of the Safe Line. Let go at 12.8 m/s or more it never
 *                              stops: it is carried down the pier, over the line and in
 *                              (and flat out towards the hole it does 15.5). The nearer the
 *                              hole, the less it takes: 10.7 m/s at the gate, 5.5 at the
 *                              pier's head, 4.0 at the line. (Under the law alone 14 m/s
 *                              from the pad rolled 38 m, and it took 22 to be carried in.)
 *   a coast away from it       from the pad at 14 m/s: 17 m (27 under the law alone)
 *   a coast across the pull    curves towards the hole as it slows (the tide's push steers a
 *                              coasting rover: `RoverPush.steer`)
 *   a hop on the station       1.16 s in the air: it comes down 1.7 m nearer the hole and
 *                              moving 2.9 m/s that way. Nose to the hole it rolls on 5 m
 *                              before its brakes take it; side on, the tyres scrub that off
 *                              and its nose has swung some 15 degrees towards the hole (the
 *                              pushes' lever, with nothing but the air to steady it)
 *   under power on the station flat out 13.0 m/s away from the hole and 15.5 towards it
 *                              (21.3 and 23.5 on boost). From rest it gets away at 5.5 m/s².
 *                              Any throttle (over 2%) takes the parking brake off, so a light
 *                              one (a trigger, the touch stick) lets the rover go: nose away
 *                              from the hole it is drawn backwards under 31% of the drive,
 *                              and nose to the hole, backing away, it is drawn forwards under
 *                              45% of reverse. Past 0.8 m/s the wrong way the brake takes the
 *                              drive's place, 9.5 m/s² times the throttle: from 26% it holds
 *                              the rover to that crawl, under 26% the rover gathers speed
 *                              towards the hole. With no throttle at all it stays parked
 *   parked                     the brakes hold 8 m/s² and the floor is 2.6 at its most: they
 *                              hold everywhere outside 52 m, as before
 *
 * The brake still stops the rover anywhere out here, and the fall is the way into the
 * tesseract.
 *
 * THE DIVE feels the floor on its way in. From its mark, 106 m out, to 92 m (the 6 m up to
 * the Safe Line and the outer 8 m of the course) the pull is 2.6 where the law gives 1.96 at
 * the mark, 2.2 at the line and 2.6 at 92 m. Reckoned with a rover that is a point whose
 * tyres hold: it crosses the line at 11.3 m/s where it crossed at 11.0; a full turn begun 3 m
 * past the line comes out 0.2 m deeper, one begun 8 or 14 m past it 0.1 m, one begun 20 m
 * past it or more no different; a pass is as deep as its chord, as it was. So the runs of
 * pack/dive.ts and the medals in places.ts stand, to well under a metre. They were driven
 * under the law alone, and are to be driven again.
 *
 * THE ORBIT (pack/orbit.ts) drives on 0.3 of this slip for the minute of a run, without the
 * pulls' lever, and with its boost pushing the chassis itself (6 m/s²: on slick tyres the
 * wheels cannot deliver it). The tyres then hold 4.5 m/s² sideways, and it is going round that
 * keeps the rover out. Outside a run nothing here is changed. From a replica, not driven.
 */
import type { WorldFeel } from '../../contract/feel';

export const FEEL: WorldFeel = {
  hopApex: 1.7,
  slip: 1.5,
  handbrakeSlip: 0.8,
  lateralAccel: 11,
  accel: 8,
  boostAccel: 11.5,
};
