/**
 * The measures of Gale Pier: where the wall, the gate, the fins and the Whistle stand, and how
 * the gale blows over them. Pure numbers, like every data file here: the pack builds from
 * them, and the life and the plants keep clear of them.
 *
 * The wind blows from the north, down the pier towards the Lee: +Z in scene axes. "Upwind" is
 * north, towards the Whistle.
 */
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.neptune;

/** The pier: 26 m wide, running 260 m dead upwind (north) from the Lee to the Whistle. */
export const PIER = { from: [CX, CZ + 110] as const, to: [CX, CZ - 150] as const, width: 26 } as const;

/** The Lee: the yard behind the wall (the port's disc). */
export const LEE = { x: CX, z: CZ + 136, radius: 32 } as const;
/** The deck the Kitefolk live on, joined to the Lee's east side. */
export const VILLAGE = { x: CX + 44, z: CZ + 140, radius: 16 } as const;
/** The Streamer Grove, joined to the Lee's west side: the one deck with free ground to plant. */
export const GROVE = { x: CX - 50, z: CZ + 140, radius: 22 } as const;
/** The head under the Whistle, at the pier's upwind end. */
export const HEAD = { x: CX, z: CZ - 156, radius: 16 } as const;

/**
 * The windbreak wall stands on the Lee's rim, `radius` from its centre, from the gate's posts
 * round to `sweep` degrees either side of north; a second arc keeps the village deck calm.
 */
export const WALL = { radius: 31, height: 5.2, thick: 0.8, sweep: 74 } as const;
/** The gate in the wall, where the pier comes in: its posts stand `half` metres either side of the centre line. */
export const GATE = { x: CX, z: LEE.z - Math.sqrt(WALL.radius * WALL.radius - 9 * 9), half: 9 } as const;

/**
 * The gale, as the rover feels it: a drag towards the wind's own speed,
 * push = k x exposure x (wind - velocity). `grounded` is the share felt on the wheels and
 * `lever` swings the nose downwind (see `RoverPush`). With the feel in feel.ts that gives
 * about 8 m/s upwind and 21 downwind on the open pier.
 */
export const GALE = {
  /** m/s towards +Z, between gusts. */
  speed: 12,
  /** What a gust adds to it, m/s. */
  gust: 44,
  k: 1,
  grounded: 0.4,
  lever: 0.12,
  /** Share of the gale that reaches the Lee and the village, a calm wedge, and the grove. */
  lee: 0.1,
  wedge: 0.08,
  grove: 0.4,
} as const;

/**
 * The gusts: one every `period` seconds, for ever, whether a dash is on or not. The Whistle
 * sounds, `warning` seconds later a front leaves `from` (the head's upwind rim) and runs down
 * the pier at `front` m/s; behind it the gust blows for `length` seconds at every point, the
 * last `fade` of them dying away.
 */
export const GUST = {
  period: 8.5,
  warning: 1.5,
  front: 90,
  length: 1.7,
  rise: 0.12,
  fade: 0.5,
  from: HEAD.z - HEAD.radius,
} as const;

/**
 * The eight windbreak fins, 28 m apart, staggered left and right. Each stands square to the
 * wind from near its rail to 1.2 m short of the centre line: a rover can thread the middle of
 * the pier in a straight line with a hand's breadth to spare, which is what the ride home
 * with the gale behind is about, and weaves a little to be safe. Behind each, downwind, lies
 * its calm wedge: as wide as the fin where it starts, `wedge` metres long, its point drawn
 * `tip` metres towards the middle of the pier so that a rover on the centre line has only a
 * few metres to duck into it.
 */
export const FIN = { half: 4.7, height: 3.4, thick: 0.5, wedge: 13, offset: 5.9, tip: 3.6 } as const;
export const FINS: readonly { x: number; z: number; side: -1 | 1; tipX: number }[] = Array.from({ length: 8 }, (_, k) => {
  const side = k % 2 === 0 ? -1 : 1;
  const x = CX + side * FIN.offset;
  return { x, z: CZ + 77 - k * 28, side, tipX: x - side * FIN.tip };
});

/** The Gust dash: from the mark outside the gate to the line before the Whistle's head, 230 m upwind. */
export const DASH = {
  /** Where the rover is put for the countdown, facing north. */
  start: { x: CX, z: CZ + 99, heading: 0 },
  /** The clock stops when the rover crosses this line going north. */
  finishZ: CZ - 131,
  /** The pad that starts it, in the mouth of the gate. */
  pad: { x: CX, z: GATE.z + 4.5 },
} as const;

/** The Whistle: the 30 m mast on the head, and the round shield that keeps its foot calm. */
export const WHISTLE = {
  x: HEAD.x,
  z: HEAD.z - 2,
  height: 30,
  /** The shield: an arc on the head's upwind side, this far from the head's centre, `sweep` degrees either side of north. */
  shield: { radius: 12.5, sweep: 52, height: 3.6 },
  /**
   * Its calm: as wide as the shield from the shield to `calm` metres downwind of the head's
   * centre, then a wedge that comes to a point `wedge` metres downwind of it, just short of
   * the finish line: whoever crosses the line rolls into still air.
   */
  calm: 6,
  wedge: 24,
} as const;
