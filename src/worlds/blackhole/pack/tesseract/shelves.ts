/**
 * The tesseract's bookcases: every wall of every corridor is a bookcase seen from behind.
 * (The look follows the tesseract in the film Interstellar; nothing of the film itself is
 * here. A bookcase is a bookcase, and the room beyond it is only light.)
 *
 *   the case     uprights and shelves dividing a wall into bays, a metre deep behind the face
 *                of the wall. Nothing of it stands in a corridor.
 *   the books    standing with their page edges towards the corridor: blocks of pale paper of
 *                different heights, thicknesses and depths, cloth at their sides and tops. A
 *                few lean on their neighbour, a few are missing.
 *   the room     behind every bay a sheet of warm light: it shows in the slits between the
 *                books, over them, and where one is missing. Behind a window there is none
 *                of it: that room is windows.ts's to hang, lit or dark.
 *
 * It is the same wall over and over: the same room at every moment, laid out as a place. So
 * every stretch of wall of one kind (as long, with its windows in the same bays) is stocked
 * with the same books in the same places, and every crossing is the same crossing (`sameWall`).
 *
 * WHERE THEY STAND
 *   the lane     built here, once and whole (`Cases`): its two side walls from its first
 *                crossing to the present, the wall across its east end (the present), the
 *                wall across its west end, the south face of each of its six crossings, and
 *                the floor under its glass, crossings and all: REAL BOOKS, each an instance.
 *                Its ceiling: THE STAND-IN, a few blocks of paper to a bay (it is seen from
 *                six metres under it at the nearest). And the cages round its six crossings:
 *                twelve beams each, the corners where the cases of three corridors meet.
 *   the rest     every other wall and cage of the lattice is there only while the rover is
 *                near it (stacks.ts). What is made here for those is one PATTERN of each kind
 *                of piece there is (grid.ts `PATTERNS`), in the piece's own frame
 *                (`makeTemplates`): stacks.ts stands a pattern wherever a piece of it is due.
 *
 * HOW A CASE IS LAID ON A WALL. A `Wall` is a frame: `a` runs along the shelves, `b` across
 * them (the way a book stands up), `d` into the wall. The three are right-handed (a x b = d)
 * for every wall, so one book, one winding and one instanced geometry serve them all: a
 * mirrored instance would be drawn inside out. In a shaft the shelves run up it, as they run
 * along every other corridor: the strands follow the shelves.
 *
 * A PATTERN is the same case raised into a mould instead of into the lane's own lists. Every
 * face of wood and of the room's light is kept as one flat quad (a corner, two edges, and one
 * colour: the mean of what its corners would have had), every book as its matrix in the wall's
 * frame and its two colours. Nothing in it is darkened: stacks.ts lights what it stands by how
 * far it is from the rover. A pattern has its books twice, from one walk of one seed: the real
 * ones, and for a wall further off the same ones merged three at a time into blocks as wide as
 * the three and as tall as the tallest.
 *
 * COST. Nothing is lit by the world's lights: every colour is the one it shows, so that the
 * light can come from behind the books.
 *   one mesh     the lane's wood, stand-in books and room light, vertex-coloured and unlit
 *                (the kit's batch program; what is brighter than white blooms)
 *   two meshes   the lane's books: the kit's glow, instanced with a colour each: one of the
 *                page edges (two triangles a book), one of the tops and sides (six)
 * The number of the lane's books is capped (`ShelfSpec.cap`): past it a bay gets the stand-in.
 * The side walls and the present are raised first, then the end walls, then the floors, so
 * that it is the floors that go without, and after them the end walls; and an end wall or a
 * floor is stocked whole or not at all.
 */
import * as THREE from 'three';
import { WORLD_IDS } from '../../../../config';
import { glow } from '../../../../world/materials';
import { DOWN, EAST, NORTH, PATTERNS, SOUTH, UP, WEST, type Dir, type Pattern } from './grid';
import { CASE, CROSSING, HEIGHT, LANE, NODES, OPENING, PLAQUE, PRESENT, SPACE, UNDER, gloom, reach, rng, windowAt, windowSide } from './place';

/** One face of a corridor as a bookcase stands on it: where its corner is in the scene, and its three directions. */
interface Wall {
  ox: number;
  oy: number;
  oz: number;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  nx: number;
  ny: number;
  nz: number;
}

/**
 * The wall whose corner is at (s, u, h) in the lane's frame, with its shelves running `along`
 * and its depth going `into` it. The books stand up along `into` x `along`, which makes the
 * three right-handed.
 */
function wall(s: number, u: number, h: number, along: Dir, into: Dir): Wall {
  const [ax, ay, az] = along;
  const [nx, ny, nz] = into;
  return { ox: LANE.x + s, oy: LANE.y + h, oz: LANE.z + u, ax, ay, az, bx: ny * az - nz * ay, by: nz * ax - nx * az, bz: nx * ay - ny * ax, nx, ny, nz };
}

/** A pattern's own frame: its corner the origin, and x, y and z along its shelves, up its books and into its wall. */
const OWN: Wall = { ox: 0, oy: 0, oz: 0, ax: 1, ay: 0, az: 0, bx: 0, by: 1, bz: 0, nx: 0, ny: 0, nz: 1 };

/** A stretch of bookcase on a wall. */
interface Panel {
  wall: Wall;
  /** Metres along the shelves, and across them. */
  length: number;
  height: number;
  /** Where the uprights stand along it, from 0 to `length`. */
  bays: readonly number[];
  /** A compartment whose books and shelves are missing (a window): by bay and shelf. */
  open?: (bay: number, row: number) => boolean;
  /** Real books, as long as the cap allows; otherwise the stand-in. */
  books: boolean;
  /** Real books only if the cap allows a case as large as this one to be full of them: it is not to stand half real and half stand-in. */
  whole?: boolean;
  /** How bright the room behind it is: 1 as everywhere, more at the present. */
  light: number;
  /** The end at which it carries on as the other half of one wall (grid.ts `Pattern.joins`): half an upright there, not an end piece. */
  joins?: Pattern['joins'];
}

/** How much of the lane is real. */
export interface ShelfSpec {
  /** The floor under the glass has real books (otherwise the stand-in). */
  floorBooks: boolean;
  /** The most books there may be. */
  cap: number;
  /** How thick a book is, against the usual: thicker books are fewer. */
  fat: number;
  /** Blocks to a metre of shelf in the stand-in. */
  grain: number;
}

export interface Shelves {
  /** The wood and the room's light, and the two meshes of books. */
  readonly object: THREE.Group;
  /** What was built: shelves of a bay with something on them, real books, stand-in blocks, triangles. */
  readonly count: { bays: number; books: number; blocks: number; triangles: number };
  dispose(): void;
}

/** The books of a pattern at one fineness: sixteen numbers of a matrix each, in the pattern's own frame, and the colour of each one's paper and cloth. */
export interface Books {
  readonly count: number;
  readonly matrices: Float32Array;
  readonly pages: Float32Array;
  readonly covers: Float32Array;
}

/** One pattern of bookcase (grid.ts `Pattern`), stocked: what stacks.ts stands on every unit of it. All of it in the pattern's own frame and at full colour. */
export interface Template {
  /** Its wood and its room light, a flat quad each: nine numbers (a corner, and the two edges that leave it, counter-clockwise from its front) and a colour. */
  readonly quads: number;
  readonly frames: Float32Array;
  readonly frameTints: Float32Array;
  /** Its real books, and the stand-in: the same books merged into blocks. A cage has neither. */
  readonly real: Books;
  readonly coarse: Books;
}

/** What a pattern is collected in while it is raised. */
interface Mould {
  frames: number[];
  frameTints: number[];
  matrices: number[];
  pages: number[];
  covers: number[];
  /** The stand-in, and how many books go into one block of it. */
  blockMatrices: number[];
  blockPages: number[];
  blockCovers: number[];
  merge: number;
  /** The block being gathered: how many books are in it, from where to where along the shelf, the shelf it stands on, its tallest, and the sums of their depths and colours. */
  held: number;
  from: number;
  to: number;
  foot: number;
  tall: number;
  deep: number;
  page: [number, number, number];
  cover: [number, number, number];
}

const tone = (hex: string): THREE.Color => new THREE.Color(hex);
/*
 * The colours of a case. Exported for the one shelf that is not stocked from here: the loose
 * shelf (message/shelf.ts) stands its own books, posts and room light in the slot two patterns
 * leave empty (`Pattern.ledge`), out of these, so that it is a shelf of this bookcase.
 */
/**
 * Wood: grey-brown. A little cool where it faces the corridor with its back to the light,
 * warm where the room's light falls along it.
 */
export const WOOD = { face: tone('#38332f'), post: tone('#2e2b2b'), top: tone('#3b342d'), under: tone('#232021'), lit: tone('#8a6436'), warm: tone('#5c4428') } as const;
/** Paper, as the page edges show in this light: cream, some yellowed, some gone grey. */
export const PAPER: readonly THREE.Color[] = ['#a39678', '#94876b', '#b0a283', '#857b64', '#9a8d73', '#8b867a', '#a89871', '#7d7667'].map(tone);
/** Faded cloth: the sides and tops of the books. */
export const CLOTH: readonly THREE.Color[] = ['#5a2f29', '#2c424b', '#3d4a35', '#66522b', '#42322b', '#484543', '#57402a', '#34383f'].map(tone);
/** The room beyond: tungsten amber to gold, brighter than white so that it glows through the slits. */
export const ROOM = tone('#ffb866');
export const ROOM_GOLD = tone('#ffcf8a');
export const ROOM_LEVEL = 1.15;
export const BRASS = tone('#8f6f38');

/** One book in this many is missing, and one in this many leans on the one before it. */
const MISSING = 0.06;
const LEANING = 0.05;
/** A divider inside a bay too wide for one shelf. (And the post between two letters of the loose shelf.) */
export const SLIM = 0.08;

/** Uprights from `from` to `to`, no bay wider than `CASE.bay`, appended after `from` itself. */
function split(from: number, to: number, out: number[]): void {
  const count = Math.max(1, Math.ceil((to - from) / CASE.bay - 1e-6));
  for (let i = 1; i <= count; i++) out.push(from + ((to - from) * i) / count);
}

/**
 * The stretches of the lane's walls: the bookcase between the posts of each two crossings,
 * and a last short one from the post of the last crossing to the present. [from, to] along it.
 */
function stretches(): [number, number][] {
  const post = CROSSING / 2 + CASE.depth;
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < NODES.length; k++) out.push([NODES[k] + post, NODES[k + 1] - post]);
  out.push([NODES[NODES.length - 1] + post, LANE.length]);
  return out;
}

/**
 * The unit book, in two parts: 0..1 along the shelf (x), up (y) and into the wall (z). Its
 * page edge, at z = 0 (two triangles), and its top and its two sides (six). Both carry
 * normals, which nothing reads: the parked program is the one for geometry that has them
 * (place.ts, WHAT IT DRAWS WITH). The caller owns the two.
 */
export function bookGeometry(): { page: THREE.BufferGeometry; cover: THREE.BufferGeometry } {
  const page = new THREE.BufferGeometry();
  page.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0], 3));
  page.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1], 3));
  page.setIndex([0, 1, 2, 0, 2, 3]);
  page.computeBoundingSphere();
  const cover = new THREE.BufferGeometry();
  cover.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1], 3),
  );
  cover.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0], 3),
  );
  cover.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]);
  cover.computeBoundingSphere();
  return { page, cover };
}

/**
 * Builds the lane's bookcases, a few walls to a call (a slice of the place's build), and
 * hands them over as three meshes with `finish`. `makeTemplates` uses one of its own to raise
 * the patterns.
 */
export class Cases {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  /** The way the quad being put faces: every corner of it gets this normal. */
  private fx = 0;
  private fy = 1;
  private fz = 0;
  /** The books: sixteen numbers of a matrix each, and the colour of each one's paper and cloth. */
  private readonly matrices: number[] = [];
  private readonly pageTints: number[] = [];
  private readonly coverTints: number[] = [];
  /** What stocks the shelves. Begun again for every wall of one kind (`sameWall`), so that the same wall comes out the same. */
  private random = rng(120047);
  private readonly tint = new THREE.Color();
  private bays = 0;
  private blocks = 0;
  /** Set while a pattern is raised: everything goes into it, in the pattern's own frame and undarkened, and nothing into the lane's lists. */
  private mould: Mould | null = null;

  constructor(private readonly spec: ShelfSpec) {}

  /** Books so far: the lane's, or while a pattern is raised the pattern's. */
  private get books(): number {
    return (this.mould ? this.mould.matrices.length : this.matrices.length) / 16;
  }

  /**
   * The wall about to be raised is of kind `kind`: every wall of one kind is stocked with the
   * same books in the same places. It is the same wall of the same room, over and over.
   */
  private sameWall(kind: number): void {
    this.random = rng(120047 + kind);
  }

  /** How much paint is left at a point of the scene: less a little way outside the lane's corridor (place.ts `gloom`); all of it in a pattern. */
  private paint(x: number, y: number, z: number): number {
    return this.mould ? 1 : gloom(reach(x - LANE.x, z - LANE.z, y - LANE.y));
  }

  /* ------------------------------------------------------------- quads */
  /** One corner: the point (a, b, d) of a wall, in `c` times `k`, as dark as its distance from the lane makes it. */
  private corner(w: Wall, a: number, b: number, d: number, c: THREE.Color, k: number): void {
    const x = w.ox + w.ax * a + w.bx * b + w.nx * d;
    const y = w.oy + w.ay * a + w.by * b + w.ny * d;
    const z = w.oz + w.az * a + w.bz * b + w.nz * d;
    const g = k * this.paint(x, y, z);
    this.pos.push(x, y, z);
    this.nor.push(this.fx, this.fy, this.fz);
    this.col.push(c.r * g, c.g * g, c.b * g);
  }

  /** The quad about to be put faces `sign` times (x, y, z). */
  private facing(sign: number, x: number, y: number, z: number): void {
    this.fx = sign * x;
    this.fy = sign * y;
    this.fz = sign * z;
  }

  /**
   * The four corners just put are a quad, counter-clockwise from its front. One that came out
   * black is not kept. While a pattern is raised the quad goes into the mould instead: its
   * first corner, the edges to its second and its fourth, and the mean of its four colours.
   */
  private seal(): void {
    const n = this.col.length;
    const mould = this.mould;
    if (mould) {
      const p = this.pos;
      const c = this.col;
      const i = n - 12;
      mould.frames.push(p[i], p[i + 1], p[i + 2], p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2], p[i + 9] - p[i], p[i + 10] - p[i + 1], p[i + 11] - p[i + 2]);
      mould.frameTints.push((c[i] + c[i + 3] + c[i + 6] + c[i + 9]) / 4, (c[i + 1] + c[i + 4] + c[i + 7] + c[i + 10]) / 4, (c[i + 2] + c[i + 5] + c[i + 8] + c[i + 11]) / 4);
      this.col.length = this.pos.length = this.nor.length = i;
      return;
    }
    let lit = 0;
    for (let i = n - 12; i < n; i++) lit += this.col[i];
    if (lit < 0.006) {
      this.col.length = n - 12;
      this.pos.length = n - 12;
      this.nor.length = n - 12;
      return;
    }
    const base = n / 3 - 4;
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** A face turned to the corridor, `d` deep in the wall. */
  private front(w: Wall, a0: number, a1: number, b0: number, b1: number, d: number, c: THREE.Color, k: number): void {
    this.facing(-1, w.nx, w.ny, w.nz);
    this.corner(w, a0, b0, d, c, k);
    this.corner(w, a0, b1, d, c, k);
    this.corner(w, a1, b1, d, c, k);
    this.corner(w, a1, b0, d, c, k);
    this.seal();
  }

  /** A face turned away from the corridor (the far side of a beam). */
  private back(w: Wall, a0: number, a1: number, b0: number, b1: number, d: number, c: THREE.Color, k: number): void {
    this.facing(1, w.nx, w.ny, w.nz);
    this.corner(w, a0, b0, d, c, k);
    this.corner(w, a1, b0, d, c, k);
    this.corner(w, a1, b1, d, c, k);
    this.corner(w, a0, b1, d, c, k);
    this.seal();
  }

  /** A face turned the way the books stand up (the top of a shelf), `c0` at its near edge and `c1` deep in the wall. */
  private top(w: Wall, a0: number, a1: number, b: number, d0: number, d1: number, c0: THREE.Color, c1: THREE.Color, k = 1): void {
    this.facing(1, w.bx, w.by, w.bz);
    this.corner(w, a0, b, d0, c0, k);
    this.corner(w, a0, b, d1, c1, k);
    this.corner(w, a1, b, d1, c1, k);
    this.corner(w, a1, b, d0, c0, k);
    this.seal();
  }

  /** The other way: the underside of a shelf. */
  private under(w: Wall, a0: number, a1: number, b: number, d0: number, d1: number, c0: THREE.Color, c1: THREE.Color, k = 1): void {
    this.facing(-1, w.bx, w.by, w.bz);
    this.corner(w, a0, b, d0, c0, k);
    this.corner(w, a1, b, d0, c0, k);
    this.corner(w, a1, b, d1, c1, k);
    this.corner(w, a0, b, d1, c1, k);
    this.seal();
  }

  /** The side of an upright that looks back along the shelves (`towards` -1) or on along them (+1). */
  private side(w: Wall, towards: -1 | 1, a: number, b0: number, b1: number, d0: number, d1: number, c0: THREE.Color, c1: THREE.Color, k = 1): void {
    this.facing(towards, w.ax, w.ay, w.az);
    if (towards < 0) {
      this.corner(w, a, b0, d0, c0, k);
      this.corner(w, a, b0, d1, c1, k);
      this.corner(w, a, b1, d1, c1, k);
      this.corner(w, a, b1, d0, c0, k);
    } else {
      this.corner(w, a, b0, d0, c0, k);
      this.corner(w, a, b1, d0, c0, k);
      this.corner(w, a, b1, d1, c1, k);
      this.corner(w, a, b0, d1, c1, k);
    }
    this.seal();
  }

  /**
   * A beam of wood (or of `c`): a box given in the lane's frame, all six faces. While a
   * pattern is raised the box is given in the pattern's frame instead: east, up and south
   * from the middle of a crossing's floor (grid.ts gives a cage that frame).
   */
  private beam(s0: number, s1: number, u0: number, u1: number, h0: number, h1: number, c: THREE.Color = WOOD.post): void {
    // East, up and south: the scene's own axes.
    const w = this.mould ? { ...OWN, ox: s0, oy: h0, oz: u0 } : wall(s0, u0, h0, EAST, SOUTH);
    const a = s1 - s0;
    const b = h1 - h0;
    const d = u1 - u0;
    this.front(w, 0, a, 0, b, 0, c, 1);
    this.back(w, 0, a, 0, b, d, c, 1);
    this.top(w, 0, a, b, 0, d, c, c, 1.15);
    this.under(w, 0, a, 0, 0, d, c, c, 0.7);
    this.side(w, -1, 0, 0, b, 0, d, c, c, 0.85);
    this.side(w, 1, a, 0, b, 0, d, c, c, 0.85);
  }

  /* ------------------------------------------------------------- a case */
  /** One upright from `a0` to `a1`, over the shelves from `b0` to `b1`: its face, and the sides that a bay looks at. */
  private upright(w: Wall, a0: number, a1: number, b0: number, b1: number, before: boolean, after: boolean): void {
    this.front(w, a0, a1, b0, b1, 0, WOOD.face, 1);
    if (before) this.side(w, -1, a0, b0, b1, 0, CASE.depth, WOOD.under, WOOD.warm);
    if (after) this.side(w, 1, a1, b0, b1, 0, CASE.depth, WOOD.under, WOOD.warm);
  }

  /** Stand a bookcase on a stretch of wall. */
  private raise(p: Panel): void {
    const w = p.wall;
    const rows = Math.max(1, Math.round(p.height / CASE.row));
    const pitch = p.height / rows;
    const n = p.bays.length - 1;
    const isOpen = (i: number, j: number): boolean => p.open !== undefined && i >= 0 && i < n && j >= 0 && j < rows && p.open(i, j);
    const T = CASE.board;
    const D = CASE.depth;
    /** Shelf `j` lies from `low(j)` to `high(j)`: the outer two wholly inside the case. */
    const low = (j: number): number => (j === 0 ? 0 : j === rows ? p.height - T : j * pitch - T / 2);
    const high = (j: number): number => low(j) + T;
    /**
     * Upright `i` stands from `left(i)` to `right(i)`: the end pieces wholly inside the case
     * too. Where the case carries on as the other half of one wall, its last upright is half
     * of the one the two halves share.
     */
    const first = p.joins === 'near' ? CASE.upright / 2 : CASE.end;
    const last = p.joins === 'far' ? CASE.upright / 2 : CASE.end;
    const left = (i: number): number => (i === 0 ? 0 : i === n ? p.length - last : p.bays[i] - CASE.upright / 2);
    const right = (i: number): number => (i === 0 ? first : i === n ? p.length : p.bays[i] + CASE.upright / 2);
    /** Its books are real. (A whole case is reckoned at sixteen books a shelf of a bay, as one shelf is below: more than it ever holds.) */
    const real = p.books && (!p.whole || this.books + n * rows * 16 <= this.spec.cap);

    // The compartments: the room's light behind each, and what stands in it.
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < rows; j++) {
        // A window: nothing stands in it, and the room behind it is hung by windows.ts.
        if (isOpen(i, j)) continue;
        const x0 = right(i);
        const x1 = left(i + 1);
        const y0 = high(j);
        const y1 = low(j + 1);
        // A bay too wide for one shelf (the shelves over and under a window) is divided.
        const parts = Math.max(1, Math.ceil((x1 - x0) / (CASE.bay + 0.4)));
        const span = (x1 - x0) / parts;
        /** Something was stood on this shelf (out where paint is black, nothing is). */
        let stocked = false;
        for (let k = 0; k < parts; k++) {
          const a0 = x0 + k * span + (k > 0 ? SLIM / 2 : 0);
          const a1 = x0 + (k + 1) * span - (k + 1 < parts ? SLIM / 2 : 0);
          if (k > 0) this.upright(w, a0 - SLIM, a0, y0, y1, true, true);
          this.tint.copy(ROOM).lerp(ROOM_GOLD, this.random());
          this.front(w, a0, a1, y0, y1, D, this.tint, ROOM_LEVEL * p.light * (0.72 + 0.5 * this.random()));
          // (Room under the cap for one more shelf of them: a shelf is seldom more than a dozen.)
          if (real && this.books + 16 <= this.spec.cap) {
            this.stock(w, a0, a1, y0, y1);
            stocked = true;
          } else if (this.standIn(w, a0, a1, y0, y1)) {
            stocked = true;
          }
        }
        if (stocked) this.bays++;
      }
    }

    // The shelves: each runs on from bay to bay, and stops where a window has taken it out.
    for (let j = 0; j <= rows; j++) {
      let from = -1;
      for (let i = 0; i <= n; i++) {
        const there = i < n && !(isOpen(i, j - 1) && isOpen(i, j));
        if (there && from < 0) from = i;
        if (there || from < 0) continue;
        const a0 = p.bays[from];
        const a1 = p.bays[i];
        this.front(w, a0, a1, low(j), high(j), 0, WOOD.face, 1);
        if (j < rows) this.top(w, a0, a1, high(j), 0, D, WOOD.top, WOOD.lit);
        if (j > 0) this.under(w, a0, a1, low(j), 0, D, WOOD.under, WOOD.warm);
        from = -1;
      }
    }

    // The uprights, likewise up the shelves.
    for (let i = 0; i <= n; i++) {
      let from = -1;
      for (let j = 0; j <= rows; j++) {
        const there = j < rows && !(isOpen(i - 1, j) && isOpen(i, j));
        if (there && from < 0) from = j;
        if (there || from < 0) continue;
        this.upright(w, left(i), right(i), from * pitch, j * pitch, i > 0, i < n);
        from = -1;
      }
    }
  }

  /** Real books on one shelf of one bay, from `x0` to `x1` along it and `y0` to `y1` between the boards. */
  private stock(w: Wall, x0: number, x1: number, y0: number, y1: number): void {
    const r = this.random;
    const clear = y1 - y0;
    let x = x0 + 0.01 + r() * 0.05;
    /** There is a book to lean on. */
    let stood = false;
    for (;;) {
      const room = x1 - 0.01 - x;
      if (room < 0.16) break;
      const thick = Math.min(room, (0.2 + 0.4 * r() * r()) * this.spec.fat);
      // One that is not there: a slit of the room's light as wide as it was.
      if (r() < MISSING) {
        x += thick + 0.03;
        stood = false;
        this.block();
        continue;
      }
      let tall = clear * (0.62 + 0.35 * r());
      // Its page edge stands back from the face of the case by what its pages are narrower than the shelf.
      const deep = 0.5 + 0.38 * r();
      let lean = 0;
      let width = thick;
      if (stood && r() < LEANING) {
        const angle = 0.1 + 0.15 * r();
        const leant = tall * Math.sin(angle) + thick * Math.cos(angle);
        if (leant <= room) {
          lean = angle;
          width = leant;
          // Its far corner is lifted off the shelf: it must still go under the next one.
          tall = Math.min(tall, (clear - 0.02 - thick * Math.sin(angle)) / Math.cos(angle));
        }
      }
      // Leaning, it turns about its near bottom corner, which stands where its top was to be.
      this.book(w, x + (lean > 0 ? tall * Math.sin(lean) : 0), y0, CASE.depth - 0.04 - deep, thick, tall, deep, lean);
      // In a pattern it also goes into the block of the stand-in: as far along the shelf as it reaches, and as high.
      this.gather(x, x + width, y0, lean > 0 ? tall * Math.cos(lean) + thick * Math.sin(lean) : tall, deep);
      x += width + (r() < 0.22 ? 0.03 + 0.07 * r() : 0.004);
      stood = true;
    }
    this.block();
  }

  /** One book: `thick` along the shelf from (a, b), `tall`, its page edge `d` deep in the wall and its pages `deep`; leaning by `lean`. */
  private book(w: Wall, a: number, b: number, d: number, thick: number, tall: number, deep: number, lean: number): void {
    const c = Math.cos(lean);
    const s = Math.sin(lean);
    const x = w.ox + w.ax * a + w.bx * b + w.nx * d;
    const y = w.oy + w.ay * a + w.by * b + w.ny * d;
    const z = w.oz + w.az * a + w.bz * b + w.nz * d;
    const mould = this.mould;
    // The unit book (0..1 along the shelf, up, and into the wall) set on the wall: its three edges and its corner.
    (mould ? mould.matrices : this.matrices).push(
      (w.ax * c + w.bx * s) * thick, (w.ay * c + w.by * s) * thick, (w.az * c + w.bz * s) * thick, 0,
      (w.bx * c - w.ax * s) * tall, (w.by * c - w.ay * s) * tall, (w.bz * c - w.az * s) * tall, 0,
      w.nx * deep, w.ny * deep, w.nz * deep, 0,
      x, y, z, 1,
    );
    const r = this.random;
    const g = this.paint(x, y, z);
    const paper = PAPER[Math.floor(r() * PAPER.length) % PAPER.length];
    const cloth = CLOTH[Math.floor(r() * CLOTH.length) % CLOTH.length];
    const page = g * (0.86 + 0.24 * r());
    const cover = g * (0.8 + 0.3 * r());
    (mould ? mould.pages : this.pageTints).push(paper.r * page, paper.g * page, paper.b * page);
    (mould ? mould.covers : this.coverTints).push(cloth.r * cover, cloth.g * cover, cloth.b * cover);
  }

  /**
   * The book just stood in a pattern, from `from` to `to` along its shelf and `tall` over it,
   * joins the block of the stand-in that is being gathered; a block that is full is closed.
   * Outside a pattern: nothing.
   */
  private gather(from: number, to: number, foot: number, tall: number, deep: number): void {
    const mould = this.mould;
    if (!mould) return;
    if (mould.held === 0) {
      mould.from = from;
      mould.foot = foot;
      mould.tall = 0;
      mould.deep = 0;
      mould.page[0] = mould.page[1] = mould.page[2] = 0;
      mould.cover[0] = mould.cover[1] = mould.cover[2] = 0;
    }
    mould.held++;
    mould.to = to;
    mould.tall = Math.max(mould.tall, tall);
    mould.deep += deep;
    const at = mould.pages.length - 3;
    for (let k = 0; k < 3; k++) {
      mould.page[k] += mould.pages[at + k];
      mould.cover[k] += mould.covers[at + k];
    }
    if (mould.held >= mould.merge) this.block();
  }

  /**
   * Close the block of the stand-in that is being gathered, if there is one: an upright book
   * as wide as all that went into it and as tall as the tallest, its page edge as deep as
   * theirs are on average, in the mean of their colours. A gap where a book is missing closes
   * one too, so the slit of light stays where it was.
   */
  private block(): void {
    const mould = this.mould;
    if (!mould || mould.held === 0) return;
    const n = mould.held;
    const deep = mould.deep / n;
    mould.blockMatrices.push(mould.to - mould.from, 0, 0, 0, 0, mould.tall, 0, 0, 0, 0, deep, 0, mould.from, mould.foot, CASE.depth - 0.04 - deep, 1);
    mould.blockPages.push(mould.page[0] / n, mould.page[1] / n, mould.page[2] / n);
    mould.blockCovers.push(mould.cover[0] / n, mould.cover[1] / n, mould.cover[2] / n);
    mould.held = 0;
  }

  /**
   * The lane's stand-in on one shelf of one bay: a few blocks of paper of different heights,
   * each with its top. (A pattern has no use for it: its stand-in is made of its own books.)
   * False: it is black there, and nothing was stood.
   */
  private standIn(w: Wall, x0: number, x1: number, y0: number, y1: number): boolean {
    const r = this.random;
    const mx = w.ox + w.ax * (x0 + x1) * 0.5 + w.bx * (y0 + y1) * 0.5;
    const my = w.oy + w.ay * (x0 + x1) * 0.5 + w.by * (y0 + y1) * 0.5;
    const mz = w.oz + w.az * (x0 + x1) * 0.5 + w.bz * (y0 + y1) * 0.5;
    const g = this.paint(mx, my, mz);
    if (g < 0.02) return false;
    const count = Math.max(1, Math.round((x1 - x0) * this.spec.grain * (0.35 + 0.65 * g)));
    const width = (x1 - x0) / count;
    const face = 0.22;
    /** A block that is not dim is closed: its top, and its side where it stands over the one beside it (or the light behind would show past it). */
    const closed = g > 0.3;
    let before = 0;
    let clothBefore = CLOTH[0];
    for (let k = 0; k < count; k++) {
      const tall = (y1 - y0) * (0.62 + 0.33 * r());
      const a0 = x0 + k * width;
      const paper = PAPER[Math.floor(r() * PAPER.length) % PAPER.length];
      const cloth = CLOTH[Math.floor(r() * CLOTH.length) % CLOTH.length];
      this.front(w, a0, a0 + width, y0, y0 + tall, face, paper, 0.8 + 0.22 * r());
      if (closed) {
        this.top(w, a0, a0 + width, y0 + tall, face, CASE.depth, cloth, cloth, 0.9);
        if (k > 0 && tall > before) this.side(w, -1, a0, y0 + before, y0 + tall, face, CASE.depth, cloth, cloth, 0.75);
        else if (k > 0 && tall < before) this.side(w, 1, a0, y0 + tall, y0 + before, face, CASE.depth, clothBefore, clothBefore, 0.75);
      }
      before = tall;
      clothBefore = cloth;
    }
    this.blocks += count;
    return true;
  }

  /* ------------------------------------------------------------ the lane */
  /** The bays of one side wall of the lane from `p0` to `p1`: where its uprights stand, and which bays are windows. */
  private sideBays(p0: number, p1: number, side: -1 | 1): { edges: number[]; gaps: boolean[] } {
    const edges = [p0];
    const gaps: boolean[] = [];
    let at = p0;
    for (let index = 0; index < WORLD_IDS.length; index++) {
      if (windowSide(index) !== side) continue;
      const from = windowAt(index) - OPENING.width / 2;
      const to = windowAt(index) + OPENING.width / 2;
      if (from < p0 - 1e-6 || to > p1 + 1e-6) continue;
      if (from - at > 0.05) {
        const before = edges.length;
        split(at, from, edges);
        for (let k = before; k < edges.length; k++) gaps.push(false);
      }
      edges.push(to);
      gaps.push(true);
      at = to;
    }
    if (p1 - at > 0.05) {
      const before = edges.length;
      split(at, p1, edges);
      for (let k = before; k < edges.length; k++) gaps.push(false);
    }
    return { edges, gaps };
  }

  /** The stretches of the lane's walls, from west to east: how many there are. */
  static get stretches(): number {
    return stretches().length;
  }

  /**
   * The lane's two side walls along stretch `index`, with the windows' openings in them; and
   * with the last stretch the wall of the present, across the lane's east end.
   */
  walls(index: number): void {
    const all = stretches();
    const stretch = all[index];
    if (stretch === undefined) return;
    const [p0, p1] = stretch;
    const height = HEIGHT + UNDER;
    const inWindow = (row: number): boolean => row >= OPENING.rows[0] && row <= OPENING.rows[1];
    for (const side of [-1, 1] as const) {
      const { edges, gaps } = this.sideBays(p0, p1, side);
      // Its kind: how long it is and where its windows are. (The two arrangements a stretch has by itself, a window at
      // either end or one in the middle, read the same from either end. A third does not: the north wall that has, beside
      // the window in its middle, the one the lane had no slot for at its east end. It is the only wall of its kind.)
      let kind = Math.round((p1 - p0) * 10);
      for (const gap of gaps) kind = kind * 2 + (gap ? 1 : 0);
      this.sameWall(kind);
      if (side > 0) {
        // The south wall: its shelves run east.
        this.raise({ wall: wall(p0, LANE.half, -UNDER, EAST, SOUTH), length: p1 - p0, height, bays: edges.map((edge) => edge - p0), open: (bay, row) => gaps[bay] && inWindow(row), books: true, light: 1 });
      } else {
        // The north wall: they run west, so its bays are counted from its east end.
        const last = gaps.length - 1;
        this.raise({ wall: wall(p1, -LANE.half, -UNDER, WEST, NORTH), length: p1 - p0, height, bays: edges.map((edge) => p1 - edge).reverse(), open: (bay, row) => gaps[last - bay] && inWindow(row), books: true, light: 1 });
      }
    }
    if (index + 1 < all.length) return;
    // The present: across the lane, its shelves running north, the brightest room behind it.
    this.sameWall(1);
    const margin = LANE.half - PRESENT.width / 2;
    this.raise({
      wall: wall(LANE.length, LANE.half, -UNDER, NORTH, EAST),
      length: 2 * LANE.half,
      height,
      bays: [0, margin, 2 * LANE.half - margin, 2 * LANE.half],
      open: (bay, row) => bay === 1 && row >= PRESENT.rows[0] && row <= PRESENT.rows[1],
      books: true,
      // Brighter, but short of where amber clips to white.
      light: 1.45,
    });
  }

  /**
   * Where the lane's corridor ends without a way on: the south face of each of its six
   * crossings (the lattice has no row south of the lane), between the posts of the cage, and
   * the wall across its west end. Cases like the lane's side walls; one that the cap would
   * leave half stocked gets the stand-in throughout.
   */
  ends(): void {
    const height = HEIGHT + UNDER;
    const half = CROSSING / 2;
    const bays = [0];
    split(0, CROSSING, bays);
    for (const node of NODES) {
      // Every crossing is the same crossing.
      this.sameWall(4);
      this.raise({ wall: wall(node - half, LANE.half, -UNDER, EAST, SOUTH), length: CROSSING, height, bays, books: true, whole: true, light: 1 });
    }
    // The west end: across the lane, its shelves running south.
    const across = [0];
    split(0, 2 * LANE.half, across);
    this.sameWall(5);
    this.raise({ wall: wall(SPACE.west, -LANE.half, -UNDER, SOUTH, WEST), length: 2 * LANE.half, height, bays: across, books: true, whole: true, light: 1 });
  }

  /**
   * The bookcase under the lane's glass, its shelves running along the lane: under every
   * stretch, or (`crossings`) under every crossing, between the beams of its cage.
   */
  floor(crossings: boolean): void {
    const lay = (p0: number, p1: number): void => {
      const bays = [0];
      split(0, p1 - p0, bays);
      this.sameWall(20000 + Math.round((p1 - p0) * 10));
      this.raise({ wall: wall(p0, -LANE.half, -UNDER, EAST, DOWN), length: p1 - p0, height: 2 * LANE.half, bays, books: this.spec.floorBooks, whole: true, light: 1 });
    };
    if (crossings) for (const node of NODES) lay(node - CROSSING / 2, node + CROSSING / 2);
    else for (const [p0, p1] of stretches()) lay(p0, p1);
  }

  /** The one over it: the stand-in (it is seen from six metres under it at the nearest, and mostly far down the lane). Over a crossing there is none: the shaft goes up there. */
  ceiling(): void {
    for (const [p0, p1] of stretches()) {
      const bays = [0];
      split(0, p1 - p0, bays);
      this.sameWall(30000 + Math.round((p1 - p0) * 10));
      this.raise({ wall: wall(p0, LANE.half, HEIGHT, EAST, UP), length: p1 - p0, height: 2 * LANE.half, bays, books: false, light: 1 });
    }
  }

  /** The crossings in the lane, in order: how many there are. */
  static get crossings(): number {
    return NODES.length;
  }

  /** Crossing `index` of the lane: its cage of twelve beams. (What leaves it to the north and upwards is stacks.ts's.) */
  crossing(index: number): void {
    const c = NODES[index];
    if (c === undefined) return;
    this.cage(c, 0, -UNDER, HEIGHT);
  }

  /**
   * The cage round the crossing whose middle is at (c, u), from `floor` to `ceiling`: four
   * posts, and a beam along every edge of its floor and of its ceiling. They stand where the
   * cases of the corridors that meet there would run into each other.
   */
  private cage(c: number, u: number, floor: number, ceiling: number): void {
    const D = CASE.depth;
    const west = c - CROSSING / 2;
    const east = c + CROSSING / 2;
    const north = u - LANE.half;
    const south = u + LANE.half;
    for (const [s0, s1] of [[west - D, west], [east, east + D]] as const) {
      for (const [u0, u1] of [[north - D, north], [south, south + D]] as const) this.beam(s0, s1, u0, u1, floor - D, ceiling + D);
      this.beam(s0, s1, north, south, ceiling, ceiling + D);
      this.beam(s0, s1, north, south, floor - D, floor);
    }
    for (const [u0, u1] of [[north - D, north], [south, south + D]] as const) {
      this.beam(west, east, u0, u1, ceiling, ceiling + D);
      this.beam(west, east, u0, u1, floor - D, floor);
    }
  }

  /** The rim of the plaque: brass round the plate under the glass (windows.ts prints the plate). */
  plaque(): void {
    const rim = 0.09;
    const s0 = PLAQUE.s - PLAQUE.depth / 2;
    const s1 = PLAQUE.s + PLAQUE.depth / 2;
    const u0 = PLAQUE.u - PLAQUE.width / 2;
    const u1 = PLAQUE.u + PLAQUE.width / 2;
    const h0 = -UNDER;
    const h1 = PLAQUE.h + 0.012;
    this.beam(s0 - rim, s1 + rim, u0 - rim, u0, h0, h1, BRASS);
    this.beam(s0 - rim, s1 + rim, u1, u1 + rim, h0, h1, BRASS);
    this.beam(s0 - rim, s0, u0, u1, h0, h1, BRASS);
    this.beam(s1, s1 + rim, u0, u1, h0, h1, BRASS);
  }

  /* ------------------------------------------------------------ the patterns */
  /**
   * Raise pattern `index` of grid.ts into a mould and hand it over. `merge`: how many books
   * go into one block of its stand-in. Every pattern has a seed of its own, so every unit of
   * it is the same wall.
   */
  template(index: number, merge: number): Template {
    const pattern = PATTERNS[index];
    const mould: Mould = {
      frames: [],
      frameTints: [],
      matrices: [],
      pages: [],
      covers: [],
      blockMatrices: [],
      blockPages: [],
      blockCovers: [],
      merge: Math.max(1, merge),
      held: 0,
      from: 0,
      to: 0,
      foot: 0,
      tall: 0,
      deep: 0,
      page: [0, 0, 0],
      cover: [0, 0, 0],
    };
    this.mould = mould;
    try {
      this.sameWall(40000 + index);
      if (pattern.cage) {
        // As every crossing's: on its floor, with no glass to stand under.
        this.cage(0, 0, 0, HEIGHT);
      } else if (pattern.windowed) {
        // The gallery's: one bay as wide as a window in the middle, open over the same shelves as the lane's.
        // (A ledge: and its lowest shelf open the whole length, as below.)
        const margin = (pattern.length - OPENING.width) / 2;
        this.raise({
          wall: OWN,
          length: pattern.length,
          height: pattern.height,
          bays: [0, margin, pattern.length - margin, pattern.length],
          open: (bay, row) => (pattern.ledge && row === 0) || (bay === 1 && row >= OPENING.rows[0] && row <= OPENING.rows[1]),
          books: true,
          light: 1,
          joins: pattern.joins,
        });
      } else {
        // A ledge's lowest shelf is open the whole length: nothing is stood in it and no room is
        // lit behind it (the loose shelf stands there, message/shelf.ts). `raise` then keeps the
        // bottom board and the shelf over the slot, stops the inner uprights at the slot's top
        // and stands the two end pieces whole. (Across a ledge's window both the slot and the
        // window are open, so the shelf between them is left out too: the loose shelf lays that
        // sill itself.)
        const bays = [0];
        split(0, pattern.length, bays);
        this.raise({ wall: OWN, length: pattern.length, height: pattern.height, bays, open: pattern.ledge ? (_bay, row) => row === 0 : undefined, books: true, light: 1, joins: pattern.joins });
      }
    } finally {
      this.mould = null;
    }
    return {
      quads: mould.frames.length / 9,
      frames: new Float32Array(mould.frames),
      frameTints: new Float32Array(mould.frameTints),
      real: { count: mould.matrices.length / 16, matrices: new Float32Array(mould.matrices), pages: new Float32Array(mould.pages), covers: new Float32Array(mould.covers) },
      coarse: { count: mould.blockMatrices.length / 16, matrices: new Float32Array(mould.blockMatrices), pages: new Float32Array(mould.blockPages), covers: new Float32Array(mould.blockCovers) },
    };
  }

  /* ------------------------------------------------------------- handing over */
  finish(): Shelves {
    const group = new THREE.Group();
    group.name = 'tesseract-cases';
    const owned: { dispose(): void }[] = [];

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    // Nothing here is lit, so nothing reads the normals: but the parked program is the one for
    // geometry that has them (place.ts, WHAT IT DRAWS WITH).
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geometry.setIndex(this.idx);
    geometry.computeBoundingSphere();
    // Unlit, a colour per vertex, not tone-mapped: the kit's batch program.
    const paint = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const solid = new THREE.Mesh(geometry, paint);
    solid.name = 'tesseract-shelves';
    group.add(solid);
    owned.push(geometry, paint);

    const count = this.matrices.length / 16;
    let triangles = this.idx.length / 3;
    if (count > 0) {
      const { page, cover } = bookGeometry();
      const lit = glow('#ffffff', 1);
      const instanced = (name: string, part: THREE.BufferGeometry, tints: number[]): void => {
        const mesh = new THREE.InstancedMesh(part, lit, count);
        mesh.name = name;
        mesh.instanceMatrix.array.set(this.matrices);
        // They never move.
        mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(tints), 3);
        mesh.computeBoundingSphere();
        group.add(mesh);
        owned.push(part, mesh);
      };
      instanced('tesseract-pages', page, this.pageTints);
      instanced('tesseract-covers', cover, this.coverTints);
      triangles += count * 8;
    }

    const made = { bays: this.bays, books: count, blocks: this.blocks, triangles };
    // The lists have done their work.
    this.pos.length = this.nor.length = this.col.length = this.idx.length = 0;
    this.matrices.length = this.pageTints.length = this.coverTints.length = 0;
    return {
      object: group,
      count: made,
      dispose() {
        group.removeFromParent();
        for (const item of owned) item.dispose();
        owned.length = 0;
      },
    };
  }
}

/**
 * Every pattern of grid.ts, stocked: one `Template` each, in `PATTERNS`' order. `fat`: how
 * thick their books are against the usual (thicker books are fewer); `merge`: how many of
 * them go into one block of the stand-in.
 */
export function makeTemplates(fat: number, merge: number): Template[] {
  const cases = new Cases({ floorBooks: true, cap: Infinity, fat, grain: 1 });
  return PATTERNS.map((_pattern, index) => cases.template(index, merge));
}
