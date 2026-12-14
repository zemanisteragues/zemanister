/**
 * The notes on the rings, as numbers: where each one floats and where the board they come
 * home to stands. Pure: no engine code.
 *
 * THE NOTES float in the lanes of the bands, clear of everything that is already there:
 *  - never on the west side's main and inner bands, where the groove of "Play the ring" runs
 *    (the west side's notes are all on the outer band, which the groove never touches);
 *  - not on the raft or by its moorings, not in the Ringkeepers' camp or the lane past it,
 *    not at the ice works, not in front of the note board;
 *  - in the middle of a lane: the margins are the ice chunks' and the snowflake trees'.
 * The first floats in the lane just past the far end of the note board, in plain sight of
 * the raft: whoever drives through it has seen what a note is and where it goes. The rest
 * are spread evenly round the planet, anticlockwise from there, so a lap that sets off past
 * the board finds them in order: up the east side on the main, the outer and the inner band
 * in turn (the gaps are a hop wide; the raft bridges them), and back down the west side on
 * the outer band.
 *
 * THE BOARD stands on the main band just east of the raft, on its planet side, out of the
 * lane: a straight row along the band, read looking at the planet. Its place is laid out for
 * every note the content holds and filled from the raft's end as they come home.
 */
import { BANDS } from '../ground';
import { RAD, bearingOf, polar } from './layout';

export type NoteBand = keyof typeof BANDS;

export interface NoteSpot {
  x: number;
  z: number;
  /** Degrees clockwise from north, round the planet. */
  bearing: number;
  band: NoteBand;
}

/** Where a note floats on each band, metres from the planet's centre: the middle of its lane. */
const LANE: Record<NoteBand, number> = {
  inner: (BANDS.inner[0] + BANDS.inner[1]) / 2,
  // Between the inner edge and the strip the ice chunks keep to.
  main: 180,
  // Between the trees of the inner margin and the chunks of the outer one.
  outer: 215.8,
};

/** Two notes are never nearer than this, metres. */
const APART = 14;

/* ---------------------------------------------------------------- the board */

/** The kit's card boards in a row (world/dress/boards.ts): the title board, a card board, the gap after the title, the pitch of the cards. */
const ROW = { title: 4.6, card: 2.7, gap: 0.9, pitch: 4.3 } as const;
/** The boards stand this far from the planet's centre at the middle of the row, and their reader this far in front of them. */
const BOARD_RADIUS = 171.2;
const READER = 8;
/** Bearing of the row's end nearest the raft: eight metres past the raft's mooring on that edge. */
const BOARD_FROM = 166.5;

/** Width of a row of the title board and `cards` card boards, metres. */
function rowWidth(cards: number): number {
  return cards <= 0 ? ROW.title : ROW.title + ROW.gap + (cards - 1) * ROW.pitch + ROW.card;
}

export interface NoteBoardPlace {
  /** Where the reader stands and the way the reader looks (heading of types.ts): what `makeCardBoards` is given, with `layout: 'row'`. */
  at: { x: number; z: number };
  heading: number;
  radius: number;
  spacing: number;
}

/** The row's line for `total` notes: its middle, the unit vector along it (anticlockwise, the reader's right) and the one towards the planet. */
function rowLine(total: number): { mx: number; mz: number; tx: number; tz: number; fx: number; fz: number; width: number; bearing: number } {
  const width = rowWidth(total);
  // The row is a chord, square to the spoke through its middle: its raft end lies on BOARD_FROM.
  const bearing = BOARD_FROM - Math.atan(width / 2 / BOARD_RADIUS) / RAD;
  const [mx, mz] = polar(bearing, BOARD_RADIUS);
  const a = bearing * RAD;
  return { mx, mz, tx: -Math.cos(a), tz: -Math.sin(a), fx: -Math.sin(a), fz: Math.cos(a), width, bearing };
}

/**
 * Where the board stands when `shown` of the content's `total` notes are on it: the row
 * begins at the raft's end and grows away from it, so the boards that are up never move.
 */
export function noteBoardPlace(shown: number, total: number): NoteBoardPlace {
  const line = rowLine(Math.max(shown, total));
  const along = -line.width / 2 + rowWidth(shown) / 2;
  return {
    at: { x: line.mx + line.tx * along - line.fx * READER, z: line.mz + line.tz * along - line.fz * READER },
    heading: (180 - line.bearing) * RAD,
    radius: READER,
    spacing: ROW.pitch,
  };
}

/** The ground the board takes for `total` notes, as a strip to keep bare: the boards, their pads and the reader's line. */
export function noteBoardStrip(total: number): { from: readonly [number, number]; to: readonly [number, number]; halfWidth: number } {
  const line = rowLine(total);
  const half = line.width / 2;
  // The middle of the strip lies between the boards and the reader.
  const out = READER / 2 - 0.4;
  const x = line.mx - line.fx * out;
  const z = line.mz - line.fz * out;
  return { from: [x - line.tx * half, z - line.tz * half], to: [x + line.tx * half, z + line.tz * half], halfWidth: READER / 2 + 1.4 };
}

/** The first note floats this many degrees round the ring past the far end of the board. */
const FIRST_PAST = 7;

/** Bearing of the row's far end, for `total` notes. */
function boardTo(total: number): number {
  const line = rowLine(total);
  return line.bearing - Math.atan(line.width / 2 / BOARD_RADIUS) / RAD;
}

/** Metres from (x, z) to the board's ground for `total` notes: 0 or less on it. */
function boardGap(x: number, z: number, total: number): number {
  const strip = noteBoardStrip(total);
  const dx = strip.to[0] - strip.from[0];
  const dz = strip.to[1] - strip.from[1];
  const t = Math.min(1, Math.max(0, ((x - strip.from[0]) * dx + (z - strip.from[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (strip.from[0] + dx * t), z - (strip.from[1] + dz * t)) - strip.halfWidth;
}

/* ---------------------------------------------------------------- the notes */

/**
 * The stretches of each lane a note may float in, as bearings [from, to]. East of the planet
 * (bearings 0 … 180) all three bands; west of it the outer band alone. Kept out: the raft and
 * its moorings (round 180), the camp and its lane (round 354), the ice works (97, main band).
 */
const FREE: Record<NoteBand, readonly (readonly [number, number])[]> = {
  inner: [[14, 166]],
  main: [
    [14, 86],
    [108, 164],
  ],
  outer: [
    [16, 164],
    [196, 332],
  ],
};

/** May a note float in this lane at this bearing, with `total` notes' worth of board to keep clear of? */
function lane(band: NoteBand, bearing: number, total: number): { x: number; z: number } | null {
  if (!FREE[band].some(([from, to]) => bearing >= from && bearing <= to)) return null;
  const [x, z] = polar(bearing, LANE[band]);
  // In front of the note board a note would be read as part of it.
  return boardGap(x, z, total) < 6 ? null : { x, z };
}

/** Where each of `count` notes floats, in the content's order. The same for the same count, always. */
export function noteSpots(count: number): NoteSpot[] {
  const total = Math.max(0, Math.floor(count));
  const spots: NoteSpot[] = [];
  const east: readonly NoteBand[] = ['main', 'outer', 'inner'];
  let turn = 0;
  const first = boardTo(total) - FIRST_PAST;
  for (let i = 0; i < total; i++) {
    // The first just past the board; the rest evenly round the planet, anticlockwise from it.
    const wanted = (((first - (i / total) * 360) % 360) + 360) % 360;
    let placed: NoteSpot | null = null;
    // The wanted bearing first, then a little to either side of it, further each time.
    for (let step = 0; step <= 40 && !placed; step++) {
      for (const side of step === 0 ? [0] : [1, -1]) {
        const bearing = (((wanted + side * step * 2) % 360) + 360) % 360;
        const bands: readonly NoteBand[] = bearing <= 180 ? [east[turn % 3], east[(turn + 1) % 3], east[(turn + 2) % 3]] : ['outer'];
        for (const band of bands) {
          const at = lane(band, bearing, total);
          if (!at || spots.some((other) => Math.hypot(other.x - at.x, other.z - at.z) < APART)) continue;
          placed = { x: at.x, z: at.z, bearing, band };
          break;
        }
        if (placed) break;
      }
    }
    // Never reached with the lanes as they are (there are 160 degrees of free outer band to
    // either side of anything); should a change to them leave no room, the note still floats
    // somewhere it can be reached: over the main band east of the planet.
    if (!placed) {
      const [x, z] = polar(20 + i * 3, LANE.main);
      placed = { x, z, bearing: bearingOf(x, z), band: 'main' };
    }
    if (placed.bearing <= 180) turn++;
    spots.push(placed);
  }
  return spots;
}

/** The ground the notes and their board take, for the pack's fence: nothing grows or lies under a note or along the board. */
export function notesKeep(count: number): { discs: { center: readonly [number, number]; radius: number }[]; strips: { from: readonly [number, number]; to: readonly [number, number]; halfWidth: number }[] } {
  return {
    discs: noteSpots(count).map((spot) => ({ center: [spot.x, spot.z] as const, radius: 2.4 })),
    strips: [noteBoardStrip(count)],
  };
}
