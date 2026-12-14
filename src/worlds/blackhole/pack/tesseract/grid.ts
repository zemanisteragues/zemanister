/**
 * The tesseract's walls as a table: every piece of bookcase outside the lane's own corridor,
 * listed once with where it stands and which way it faces. Arithmetic only: nothing here is
 * drawn. shelves.ts stocks one case of each PATTERN, stacks.ts stands them on the UNITS near
 * the rover, dust.ts asks `inCorridor`.
 *
 *   a unit      one piece that is stocked and unstocked as a whole:
 *                - half a wall panel: one face of one run of corridor between two crossings,
 *                  halved along its run (11 to 13 m of bookcase);
 *                - an end wall: a face of a crossing on the lattice's boundary, where no
 *                  corridor leaves it;
 *                - a cage: the twelve beams round a crossing, where the cases of three
 *                  corridors meet.
 *   NOT here    the lane's own corridor: its five runs, the south faces and the floors of its
 *               six crossings, its west end, and their cages. Those are built once, with the
 *               lane (shelves.ts), and no unit stands where one of them does. Nor is there a
 *               wall east of the lane's last crossing: the lane runs on there, to the present.
 *
 * 1,256 half walls (16 of them with a window in them: place.ts `GALLERY`; and the two halves
 * of the loose shelf's wall, place.ts `LEDGE`, whose lowest shelf is left empty), 94 end walls
 * and 66 cages.
 *
 * A UNIT'S FRAME is the one shelves.ts lays every case in: the corner its shelves start from,
 * the way they run (`along`), the way a book stands up (`up`) and the way into the wall
 * (`into`), right-handed (along x up = into), so that one book and one winding serve every
 * wall and none is drawn inside out. The orientations are the ones the lane's own cases have:
 * a side wall's shelves run along its corridor with the books upright, a floor's and a
 * ceiling's run along the corridor too, and a shaft's run up it. Two walls that face each
 * other are stocked from the same pattern, turned half round: their shelves run opposite ways.
 */
import { CASE, CROSSING, GALLERY, HEIGHT, LANE, LEDGE, LEVELS, NODES, PITCH, ROWS, SPACE, levelH, rowU, sceneX, sceneZ } from './place';

/** A direction along one of the scene's axes. */
export type Dir = readonly [number, number, number];
export const EAST: Dir = [1, 0, 0];
export const WEST: Dir = [-1, 0, 0];
export const UP: Dir = [0, 1, 0];
export const DOWN: Dir = [0, -1, 0];
export const SOUTH: Dir = [0, 0, 1];
export const NORTH: Dir = [0, 0, -1];

/**
 * One pattern of bookcase. Every unit of one pattern is the same wall of the same room, as
 * every stretch of the lane's wall of one kind is: stocked with the same books in the same
 * places.
 */
export interface Pattern {
  /** Metres along its shelves, and across them. A cage has no shelves: 0 by 0. */
  readonly length: number;
  readonly height: number;
  /**
   * Half a wall panel carries on as its other half at one end: 'far' (it is the first half,
   * counted the way the shelves run) or 'near' (the second). There it ends in half an
   * upright instead of an end piece, and the two halves read as one case.
   */
  readonly joins: 'far' | 'near' | null;
  /** Its middle bay is a window (`OPENING`): the gallery's, and the one over the loose shelf. */
  readonly windowed: boolean;
  /** Twelve beams and nothing else. */
  readonly cage: boolean;
  /** Its lowest shelf is left empty the whole length: the loose shelf stands there (message.ts). */
  readonly ledge: boolean;
}

/** How long the bookcase of a run is, between the posts of the two crossings it joins: along the lane, across it, and up. */
const RUN = {
  along: PITCH.s - CROSSING - 2 * CASE.depth,
  across: PITCH.u - 2 * LANE.half - 2 * CASE.depth,
  up: PITCH.h - HEIGHT - 2 * CASE.depth,
} as const;
/** A corridor's width (the lane's), the length of a crossing, a corridor's height. */
const WIDE = 2 * LANE.half;

const PATTERN_LIST: Pattern[] = [];
function pattern(length: number, height: number, joins: Pattern['joins'], windowed = false, cage = false, ledge = false): number {
  PATTERN_LIST.push({ length, height, joins, windowed, cage, ledge });
  return PATTERN_LIST.length - 1;
}
/** The two halves of a panel `run` long and `height` across its shelves: [first, second]. */
const halves = (run: number, height: number): readonly [number, number] => [pattern(run / 2, height, 'far'), pattern(run / 2, height, 'near')];

/** Which pattern each kind of unit is stocked from: indices into `PATTERNS`. */
const KIND = {
  /** A corridor along the lane: its two side walls; its floor and its ceiling. */
  alongSide: halves(RUN.along, HEIGHT),
  alongFlat: halves(RUN.along, WIDE),
  /** A corridor across: all four of its faces are as wide. */
  across: halves(RUN.across, CROSSING),
  /** A shaft: the two walls across the lane's direction, and the two in the faces of the lane's own. */
  upWide: halves(RUN.up, WIDE),
  upNarrow: halves(RUN.up, CROSSING),
  /** End walls: west and east of a crossing, south and north of it, under and over it. */
  endAlong: pattern(WIDE, HEIGHT, null),
  endAcross: pattern(CROSSING, HEIGHT, null),
  endFlat: pattern(CROSSING, WIDE, null),
  /** A side wall's second half with a window in it. (place.ts `GALLERY` cuts them in second halves only.) */
  windowed: pattern(RUN.along / 2, HEIGHT, 'near', true),
  cage: pattern(0, 0, null, false, true),
  /**
   * The two halves of the wall the loose shelf stands at the foot of: the first, and the second
   * with the opening. LAST, after `cage`: a pattern's index is its seed (shelves.ts), so one
   * put in before another would restock every wall after it.
   */
  ledge: pattern(RUN.along / 2, HEIGHT, 'far', false, false, true),
  ledgeWindowed: pattern(RUN.along / 2, HEIGHT, 'near', true, false, true),
} as const;

/** Every pattern there is: seventeen. */
export const PATTERNS: readonly Pattern[] = PATTERN_LIST;

/** One piece of the lattice that is stocked and unstocked as a whole. */
export interface Unit {
  /** What it is stocked from: an index into `PATTERNS`. */
  readonly pattern: number;
  /** A cage: wanted from every side, where a wall is wanted only from in front. */
  readonly cage: boolean;
  /** Its frame, in scene coordinates (see the header). A cage's corner is the middle of its crossing's floor. */
  readonly corner: Dir;
  readonly along: Dir;
  readonly up: Dir;
  readonly into: Dir;
  /** Its face as a box in scene coordinates, [x0, y0, z0, x1, y1, z1]: what its distance from the rover is measured to. A cage's is its crossing, beams and all. */
  readonly box: readonly [number, number, number, number, number, number];
}

/** `into` x `along`: the way a book stands up on that wall. */
const cross = (n: Dir, a: Dir): Dir => [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];

let table: readonly Unit[] | null = null;

/** Every unit of the lattice. Made at the first call, and the same list ever after. */
export function units(): readonly Unit[] {
  if (table) return table;
  const out: Unit[] = [];

  /** One piece of wall: its corner at (s, u, h) in the lane's frame, `length` along its shelves and `height` across them. */
  const piece = (kind: number, s: number, u: number, h: number, along: Dir, into: Dir, length: number, height: number): Unit => {
    const up = cross(into, along);
    const x = sceneX(s);
    const y = LANE.y + h;
    const z = sceneZ(u);
    const x1 = x + along[0] * length + up[0] * height;
    const y1 = y + along[1] * length + up[1] * height;
    const z1 = z + along[2] * length + up[2] * height;
    const unit: Unit = { pattern: kind, cage: false, corner: [x, y, z], along, up, into, box: [Math.min(x, x1), Math.min(y, y1), Math.min(z, z1), Math.max(x, x1), Math.max(y, y1), Math.max(z, z1)] };
    out.push(unit);
    return unit;
  };

  /** One face of a run, as two halves: the first from its corner, the second from half way along its shelves. */
  const panel = (kinds: readonly [number, number], s: number, u: number, h: number, along: Dir, into: Dir, run: number, height: number): void => {
    const half = run / 2;
    piece(kinds[0], s, u, h, along, into, half, height);
    piece(kinds[1], s + along[0] * half, u + along[2] * half, h + along[1] * half, along, into, half, height);
  };

  /**
   * A side wall of a corridor along the lane: as `panel`, but a half with one of the gallery's
   * niches in its face is the windowed one, and the two halves of the loose shelf's wall are
   * the two that leave their lowest shelf empty.
   */
  const side = (s: number, u: number, h: number, along: Dir, into: Dir): void => {
    const half = RUN.along / 2;
    for (let n = 0; n < 2; n++) {
      const unit = piece(KIND.alongSide[n], s + along[0] * half * n, u, h, along, into, half, HEIGHT);
      const [x0, y0, z0, x1] = unit.box;
      if (x0 > LEDGE.x0 - 0.01 && x1 < LEDGE.x1 + 0.01 && Math.abs(y0 - LEDGE.y) < 0.01 && Math.abs(z0 - LEDGE.z) < 0.01) {
        out[out.length - 1] = { ...unit, pattern: n === 1 ? KIND.ledgeWindowed : KIND.ledge };
        continue;
      }
      if (!GALLERY.some((niche) => niche.x > x0 && niche.x < x1 && Math.abs(niche.y - y0) < 0.01 && Math.abs(niche.z - z0) < 0.01)) continue;
      // There is one windowed pattern, and it is a second half's.
      if (n !== 1) throw new Error('tesseract: a niche of the gallery lies in the first half of its wall');
      out[out.length - 1] = { ...unit, pattern: KIND.windowed };
    }
  };

  const half = CROSSING / 2;
  const D = CASE.depth;

  // The corridors along the lane, every run but the lane's own: two side walls, floor, ceiling.
  for (let k = 0; k < LEVELS; k++) {
    for (let j = 0; j < ROWS; j++) {
      if (j === 0 && k === 0) continue;
      const u = rowU(j);
      const floor = levelH(k);
      for (let i = 0; i + 1 < NODES.length; i++) {
        const from = NODES[i] + half + D;
        // The south wall's shelves run east; the north wall's run west, from its east end.
        side(from, u + LANE.half, floor, EAST, SOUTH);
        side(from + RUN.along, u - LANE.half, floor, WEST, NORTH);
        panel(KIND.alongFlat, from, u - LANE.half, floor, EAST, DOWN, RUN.along, WIDE);
        panel(KIND.alongFlat, from, u + LANE.half, floor + HEIGHT, EAST, UP, RUN.along, WIDE);
      }
    }
  }

  // The corridors across, between each two rows: their shelves run along them, north to south
  // on the west wall, the ceiling and the floor, south to north on the east wall.
  for (let k = 0; k < LEVELS; k++) {
    const floor = levelH(k);
    for (let j = 0; j + 1 < ROWS; j++) {
      const north = rowU(j + 1) + LANE.half + D;
      const south = rowU(j) - LANE.half - D;
      for (const node of NODES) {
        const west = node - half;
        const east = node + half;
        panel(KIND.across, west, north, floor, SOUTH, WEST, RUN.across, HEIGHT);
        panel(KIND.across, east, south, floor, NORTH, EAST, RUN.across, HEIGHT);
        panel(KIND.across, west, north, floor + HEIGHT, SOUTH, UP, RUN.across, CROSSING);
        panel(KIND.across, east, north, floor, SOUTH, DOWN, RUN.across, CROSSING);
      }
    }
  }

  // The shafts, between each two storeys: four walls, their shelves running up.
  for (let k = 0; k + 1 < LEVELS; k++) {
    const foot = levelH(k) + HEIGHT + D;
    for (let j = 0; j < ROWS; j++) {
      const u = rowU(j);
      for (const node of NODES) {
        const west = node - half;
        const east = node + half;
        panel(KIND.upWide, west, u + LANE.half, foot, UP, WEST, RUN.up, WIDE);
        panel(KIND.upWide, east, u - LANE.half, foot, UP, EAST, RUN.up, WIDE);
        panel(KIND.upNarrow, west, u - LANE.half, foot, UP, NORTH, RUN.up, CROSSING);
        panel(KIND.upNarrow, east, u + LANE.half, foot, UP, SOUTH, RUN.up, CROSSING);
      }
    }
  }

  // The end walls and the cages, crossing by crossing.
  const lastNode = NODES.length - 1;
  for (let k = 0; k < LEVELS; k++) {
    const floor = levelH(k);
    for (let j = 0; j < ROWS; j++) {
      const u = rowU(j);
      /** One of the lane's own crossings: its south face, its floor, its west end and its cage are the lane's. */
      const lane = j === 0 && k === 0;
      for (let i = 0; i <= lastNode; i++) {
        const west = NODES[i] - half;
        const east = NODES[i] + half;
        if (i === 0 && !lane) piece(KIND.endAlong, west, u - LANE.half, floor, SOUTH, WEST, WIDE, HEIGHT);
        // (East of its last crossing the lane runs on.)
        if (i === lastNode && !lane) piece(KIND.endAlong, east, u + LANE.half, floor, NORTH, EAST, WIDE, HEIGHT);
        if (j === 0 && !lane) piece(KIND.endAcross, west, u + LANE.half, floor, EAST, SOUTH, CROSSING, HEIGHT);
        if (j === ROWS - 1) piece(KIND.endAcross, east, u - LANE.half, floor, WEST, NORTH, CROSSING, HEIGHT);
        if (k === 0 && !lane) piece(KIND.endFlat, west, u - LANE.half, floor, EAST, DOWN, CROSSING, WIDE);
        if (k === LEVELS - 1) piece(KIND.endFlat, west, u + LANE.half, floor + HEIGHT, EAST, UP, CROSSING, WIDE);
        if (lane) continue;
        // The cage, in the frame shelves.ts builds a beam in: east, up, south, from the middle of the crossing's floor.
        const x = sceneX(NODES[i]);
        const y = LANE.y + floor;
        const z = sceneZ(u);
        out.push({
          pattern: KIND.cage,
          cage: true,
          corner: [x, y, z],
          along: EAST,
          up: UP,
          into: SOUTH,
          box: [x - half - D, y - D, z - LANE.half - D, x + half + D, y + HEIGHT + D, z + LANE.half + D],
        });
      }
    }
  }

  table = out;
  return out;
}

/**
 * Is the point (s, u, h) of the lane's frame in a corridor, a crossing or a shaft, and `pad`
 * metres clear of every wall of it? What is not corridor is solid (place.ts `solids`).
 */
export function inCorridor(s: number, u: number, h: number, pad: number): boolean {
  if (s < SPACE.west + pad || u < SPACE.north + pad || u > SPACE.south - pad || h < SPACE.bottom + pad || h > SPACE.top - pad) return false;
  const row = Math.min(ROWS - 1, Math.max(0, Math.round(-u / PITCH.u)));
  const level = Math.min(LEVELS - 1, Math.max(0, Math.floor(h / PITCH.h)));
  const node = Math.min(NODES.length - 1, Math.max(0, Math.round((s - NODES[0]) / PITCH.s)));
  /** Within the section of a corridor along the lane, across it and up; within the length of a crossing. */
  const abeam = Math.abs(u - rowU(row)) <= LANE.half - pad;
  const over = h - levelH(level);
  const storey = over >= pad && over <= HEIGHT - pad;
  const crossing = Math.abs(s - NODES[node]) <= CROSSING / 2 - pad;
  // A corridor along the lane (the lane alone runs on to the present), one across, or a shaft.
  if (abeam && storey && s <= (row === 0 && level === 0 ? LANE.length : SPACE.east) - pad) return true;
  return crossing && (storey || abeam);
}
