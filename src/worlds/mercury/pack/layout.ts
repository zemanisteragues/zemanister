/**
 * Where things stand on Mercury, and the one angle everything on it is measured by.
 *
 * THE CLOCK ANGLE. The world is a sundial: the Gnomon stands on the central massif and the
 * dawn sweeps round it like a clock hand. Positions round the world are given as a clock
 * angle: radians clockwise (seen from above) from due south, so 0 is the dawn line through the
 * station, a quarter turn is due west (the night side), half a turn is due north. The Rim Run
 * is lapped in the direction the angle grows.
 */
import { CENTERS } from '../../layout';
import { COLD_TRAP } from '../ground';
import { DIAL_RADIUS, MIRROR_FIELD, RAY_LENGTH, RAY_STARTS, RIM_RUN_RADIUS, RIM_RUN_WIDTH, ZONES, rayAt } from '../places';

export const CX = CENTERS.mercury[0];
export const CZ = CENTERS.mercury[1];
export const TAU = Math.PI * 2;

/** The port's zone. */
export const STATION = ZONES[0];
/** The colour of the station, its lamps and the dawn's light. */
export const AMBER = STATION.color;
/** The cold, silver-blue light of the night side: the blooms, the Sunchasers' lamps, the ice. */
export const COLD = '#bfe4ff';
/**
 * The boards of a fingerpost here: dark, so that the kit letters them in a pale ink. The
 * lettering is self-lit and the board is not: half of every board on this world faces away
 * from a low sun, and dark letters on it could not be read.
 */
export const SIGN = { plain: '#2b303b', run: '#6b4210', cold: '#24405a' } as const;

/** Clock angle of (x, z). */
export function clockOf(x: number, z: number): number {
  return Math.atan2(CX - x, z - CZ);
}

/** The point at `radius` metres from the Gnomon on clock angle `angle`. */
export function atClock(angle: number, radius: number): [number, number] {
  return [CX - Math.sin(angle) * radius, CZ + Math.cos(angle) * radius];
}

/** Heading (types.ts: 0 faces north) of a rover lapping clockwise at clock angle `angle`. */
export function lapHeading(angle: number): number {
  // At the south point the lap runs west, which is a quarter turn to the left of north.
  return Math.PI / 2 - angle;
}

/** `angle` brought into -pi … pi. */
export function wrapAngle(angle: number): number {
  const turned = (angle + Math.PI) % TAU;
  return (turned < 0 ? turned + TAU : turned) - Math.PI;
}

/** Inside this radius the rover stands on the Gnomon's rock, which the dawn lights first. */
export const MASSIF_LIT = 43;

/**
 * The dawn run starts on the Rim Run, a little way into the night: the dawn wakes on the
 * dawn line, this far (as a clock angle) behind the rover's mark.
 */
export const HEAD_START = 0.13;
const startAt = atClock(HEAD_START, RIM_RUN_RADIUS);
export const START = { x: startAt[0], z: startAt[1], heading: lapHeading(HEAD_START) } as const;

/** The pad that starts the run: on the spur, between the station's gate and the Rim Run. */
export const START_PAD = { x: CX, z: CZ + 134 } as const;
/** The gate over the way out of the station, on the level disc. */
export const GATE = { x: CX, z: CZ + 126 } as const;

/** The twelve stones of the dial stand just outside it, a little past each hour: clear of where the rays come in. */
export const STONE_RING = DIAL_RADIUS + 1.6;
export function stoneAt(index: number): [number, number] {
  return atClock(((index + 0.2) / 12) * TAU, STONE_RING);
}

/**
 * The mouth of a ray, where it leaves the Rim Run: two lines of studs run in from the road's
 * inner edge to the ray's own stud line, one from `before` metres short of the mouth (the line
 * of a rover that turns in early) and one from `after` metres past it (one that turns in
 * late), and meet it `depth` metres down the ray. The ground between them is kept bare.
 * (No longer before it than this: the way-post to the cold trap stands 12 m short of a mouth.)
 */
export const MOUTH = { before: 9, after: 9, depth: 24 } as const;

/** The two lines of the mouth of the ray that leaves the Rim Run `start` degrees round from due south. */
export function mouthLines(start: number): { from: [number, number]; to: [number, number] }[] {
  const edge = RIM_RUN_RADIUS - RIM_RUN_WIDTH / 2 - 0.7;
  const at = (start * Math.PI) / 180;
  const to = rayAt(start, MOUTH.depth);
  // The first ray leaves just past the mark the run starts from: its line begins beyond the banners.
  const early = Math.max(at - MOUTH.before / edge, HEAD_START + 4 / edge);
  return [
    { from: atClock(early, edge), to },
    { from: atClock(at + MOUTH.after / edge, edge), to },
  ];
}

export { COLD_TRAP, DIAL_RADIUS, MIRROR_FIELD, RAY_LENGTH, RAY_STARTS, RIM_RUN_RADIUS, rayAt };
