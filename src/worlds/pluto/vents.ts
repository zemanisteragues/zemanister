/**
 * The geyser vents of the heart: where they are and when each one rests. Data for the pack
 * (which draws them and lets them throw the rover) and for `CLEAR` in places.ts.
 *
 * WHERE. Eleven vents on a triangular lattice 40 m apart, its rows running north from the
 * station: the vent by the station, two more dead ahead of it, and the six round the middle
 * one; two more stand in each lobe, a little off the lattice so that none is further than
 * 44 m from its neighbours. Each stands at least 17 m inside the heart's edge.
 *
 * WHEN. A vent blows, sinks, lies quiet, rises and blows again, round and round (CYCLE). Away
 * from a run each is at its own point of that cycle, evenly spread, so most of the field is
 * always up. A run begins with all of them blowing; from the first throw each one first sinks
 * at its `rest` (seconds after that throw) and keeps its cycle from there, the same way every
 * run, so a route can be learned.
 *  - No vent rests in the first twelve seconds: the two dead ahead of the station are there
 *    for any rover that simply keeps straight on, fast or slow.
 *  - The cycle is three throws long, and the rests are set so that a rover going round the
 *    six vents about the middle one at an even pace (a throw every 5.2 s), either way round,
 *    finds each of them blowing, lap after lap, with about two and a half seconds to spare
 *    either side. Whoever is quicker or slower than that for long has to look ahead and pick
 *    another plume.
 */
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.pluto;

export interface VentDef {
  /** Unique among the vents. */
  readonly id: string;
  /** Scene coordinates [x, z]. */
  readonly at: readonly [number, number];
  /** Seconds after the first throw of a run at which it first sinks. */
  readonly rest: number;
}

/** Edge of the lattice, metres, and the distance between two of its rows. */
const STEP = 40;
const ROW = (STEP * Math.sqrt(3)) / 2;

export const VENTS: readonly VentDef[] = [
  { id: 'post', at: [CX, CZ + 30], rest: 20.6 },
  { id: 'middle', at: [CX, CZ - 10], rest: 23.6 },
  { id: 'north', at: [CX, CZ - 50], rest: 20.6 },
  { id: 'east-near', at: [CX + ROW, CZ + 10], rest: 12.9 },
  { id: 'east-far', at: [CX + ROW, CZ - 30], rest: 12.9 },
  { id: 'east-lobe', at: [CX + 2 * ROW, CZ + 30], rest: 13.5 },
  { id: 'east-post', at: [CX + 36, CZ + 54], rest: 24.1 },
  { id: 'west-near', at: [CX - ROW, CZ + 10], rest: 12.9 },
  { id: 'west-far', at: [CX - ROW, CZ - 30], rest: 12.9 },
  { id: 'west-lobe', at: [CX - 2 * ROW, CZ + 30], rest: 13.5 },
  { id: 'west-post', at: [CX - 36, CZ + 54], rest: 24.1 },
];

/** A vent's cycle, seconds: it blows, sinks, lies quiet and rises again. */
export const CYCLE = { period: 15.6, sink: 2, quiet: 2.5, rise: 1 } as const;

/**
 * The plume, as the rover feels it. Inside `radius` of a blowing vent the rover is carried
 * towards the speed of the gas (`grip`, 1/s, is how firmly), which is `speed` at the vent and
 * falls away evenly to nothing at `height`. A rover driving through at the ground is thrown
 * about 18 m up. The gas reaches well above that on purpose: a rover that arrives high (it
 * came fast, or the last vent was near) is still lifted enough to make the next one, where a
 * plume that stopped at 18 m handed out a strong throw and a weak one in turn, and the weak
 * one fell short at the first bend (measured: 0 m, 11.9 m, then 2.2 m up at three vents in a
 * row). Sideways the gas brings the rover's path round to its nose (`shove`, 1/s) and its
 * speed to `carry`: a slower rover up to it, so that a throw always reaches the next vent (40 m
 * in under five seconds) and goes where the driver has turned to, and a faster one down to it
 * (`slow`, 1/s, on top of the shove). The speed of a throw cannot be changed in the air, and
 * the turns between the vents and the rests of the cycle are laid out for this one: thrown at
 * the 12 m/s of a full run-up, a keyboard driver who made the round of the six at `carry` made
 * no second bend, and nothing told them why.
 */
export const PLUME = { radius: 6.5, height: 40, speed: 11.5, grip: 3, carry: 8.5, shove: 1.5, slow: 2.5 } as const;

/** Bare ground kept round each vent, metres: nothing grows or stands where the rover is thrown from. */
export const VENT_CLEAR = 8;
