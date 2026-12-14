/**
 * The loose shelf, laid out: where every book of it stands, which of them are loose and in
 * which three, where each letter begins and ends, where the posts between letters are, and
 * where the two strands that lead to it lie. Arithmetic only: nothing here is drawn or moved
 * (shelf.ts draws from these lists, message.ts plays on them).
 *
 * THE SLOT is the lowest shelf of one wall (place.ts `LEDGE`): two stretches of 12.24 m, west
 * and east of the upright the wall's two halves share, 1.79 m clear.
 *
 * HOW A WORD IS WRITTEN. One unit `u` is one book's width. A letter of `n` dots and dashes
 * takes `4n + 1` units: a fixed book at either edge, `n` THREES of loose books, a fixed book
 * between two threes. Letters are parted by a slim post. The word is cut in two where that
 * makes `u` largest, one part to each stretch, and written west to east: the way the lane
 * runs from then to now, and left to right for whoever faces the wall. `u` is the largest that
 * fits both stretches, and 0.26 m at most; a word that would need books thinner than 0.20 m
 * (the thinnest shelves.ts stands) does not fit, and is not written at all. What a stretch has
 * left past its last letter is plain books behind one more post (or, too narrow for a book,
 * the post alone, as wide as what is left).
 *
 *   a fixed book   as every book here: `u` less a hair thick, 0.62 to 0.97 of the clear height,
 *                  its page edge 0.08 to 0.46 m behind the face, paper and cloth by number
 *                  from the kit's two palettes (shelves.ts `PAPER`, `CLOTH`).
 *   a loose book   as wide; all of one height (0.9 of the clear height); its page edge 0.02 m
 *                  behind the face, a hand proud of its neighbours, until its letter is set:
 *                  then it draws back to `back`, among the others.
 *
 * THE SAME ON EVERY VISIT: the heights and depths come from one seeded generator (`rng` of
 * place.ts), so what the browser keeps of the shelf (one digit a three) always means the same
 * books.
 *
 * A SHELF WITH NO WORD (`plainLayout`): the slot stocked as any shelf of this bookcase, every
 * book fixed, no three, no letter, no strand. The two patterns that leave the slot empty
 * (grid.ts `Pattern.ledge`) are then never seen with a hole in them.
 *
 * RULES IT KEEPS: pure (it reads place.ts's table and nothing else of the game); it cannot
 * throw; a word that does not fit gives null, never a shelf that is cut off.
 *
 * DEBUG: none of its own. `debug.message.unit`, `.letters` and `.threes` of the tesseract's
 * system are these lists; scripts/message.mjs checks the widest step between two threes.
 */
import { CASE, LANE, LEDGE, rng, sceneZ } from '../place';
import { CLOTH, PAPER, SLIM } from '../shelves';
import { codeOf } from './code';

/** A book's width when the word allows it, and the least a word may ask for: metres. */
const UNIT = { most: 0.26, least: 0.2 } as const;
/** The hair between two books, metres. */
const HAIR = 0.012;
/** A loose book: its height as a share of the clear height, how far behind the face its page edge stands, and how deep its pages are, metres. */
const LOOSE = { tall: 0.9, proud: 0.02, deep: 0.8 } as const;
/** The two strands that lead to the shelf: metres off the pillar's face and off the shelf's wall, over the floor, thick, and inside the lane's mouth where each begins. */
export const LURE = { off: 0.25, lift: 0.1, thick: 0.08, mouth: 0.5 } as const;
/** No plain stretch of the slot is wider than this without a post (shelves.ts divides a wide bay the same way). */
const PLAIN_BAY = CASE.bay + 0.4;

/** One three of loose books. */
export interface ShelfThree {
  /** Its span along the shelf, scene x, west and east: three units. */
  readonly x0: number;
  readonly x1: number;
  /** The letter it belongs to, which element of that letter's code it is (0 the first), and how many the letter has. */
  readonly letter: number;
  readonly nth: number;
  readonly of: number;
  /** What the code wants of it: 1 a dot (its middle book gone), 2 a dash (all three). */
  readonly want: 1 | 2;
  /** Its west book's index; the middle one is the next, the east one the one after. */
  readonly book: number;
}

/** One letter of the word as it stands on the shelf. */
export interface ShelfLetter {
  readonly letter: string;
  /** Its code, '.' and '-'. */
  readonly code: string;
  /** Its span along the shelf, scene x, and the middle of it: where its plate stands. */
  readonly x0: number;
  readonly x1: number;
  readonly plate: number;
  /** Its first three, and how many it has. */
  readonly three: number;
  readonly threes: number;
}

/** Every book of the shelf, a list a field. */
export interface ShelfBooks {
  readonly count: number;
  /** The west edge of its pages, scene x, and how thick it is. */
  readonly x: Float64Array;
  readonly width: Float32Array;
  /** How tall it stands on the bottom board, how deep its pages are, and how far behind the face its page edge is at home. */
  readonly tall: Float32Array;
  readonly deep: Float32Array;
  readonly depth: Float32Array;
  /** A loose book: how far behind the face it draws back once its letter is set. */
  readonly back: Float32Array;
  /** The three it is of, or -1: a fixed book. */
  readonly three: Int16Array;
  /** Its paper and its cloth, by number in the kit's palettes, and how bright each is (about 1). */
  readonly paper: Uint8Array;
  readonly cloth: Uint8Array;
  readonly pageLevel: Float32Array;
  readonly coverLevel: Float32Array;
}

/** One strand that leads to the shelf: from (x, z0) at the lane along the pillar's foot to (x, z1) at the shelf's wall, then along that wall to (x1, z1), the first book. Scene coordinates. */
export interface Lure {
  readonly x: number;
  readonly z0: number;
  readonly z1: number;
  readonly x1: number;
}

export interface ShelfLayout {
  /** The word in capitals; '' for a shelf with none. */
  readonly word: string;
  /** A book's width, metres; 0 for a shelf with no word. */
  readonly unit: number;
  readonly books: ShelfBooks;
  readonly threes: readonly ShelfThree[];
  readonly letters: readonly ShelfLetter[];
  /** The posts: between two letters, and before a stretch's plain books. Scene x, west and east. */
  readonly posts: readonly (readonly [number, number])[];
  /** The pieces the room's light behind the slot is laid in: each stretch from end to end, cut at the middle of every post. Scene x, west and east. */
  readonly backs: readonly (readonly [number, number])[];
  /** The two strands, west and east; none for a shelf with no word. */
  readonly lures: readonly Lure[];
}

/** The slot's clear height, metres. */
const CLEAR = LEDGE.slot[1] - LEDGE.slot[0];

/** The lists a layout is collected in. */
interface Draft {
  x: number[];
  width: number[];
  tall: number[];
  deep: number[];
  depth: number[];
  back: number[];
  three: number[];
  paper: number[];
  cloth: number[];
  pageLevel: number[];
  coverLevel: number[];
  threes: ShelfThree[];
  letters: ShelfLetter[];
  posts: [number, number][];
  backs: [number, number][];
  random: () => number;
}

const draft = (seed: number): Draft => ({ x: [], width: [], tall: [], deep: [], depth: [], back: [], three: [], paper: [], cloth: [], pageLevel: [], coverLevel: [], threes: [], letters: [], posts: [], backs: [], random: rng(seed) });

/** One book in the cell from `x` on, `cell` wide; `three`: -1 a fixed one. Every book takes the same count of numbers from the generator, loose or fixed. */
function stand(d: Draft, x: number, cell: number, three: number): void {
  const r = d.random;
  const tall = CLEAR * (0.62 + 0.35 * r());
  const deep = 0.5 + 0.38 * r();
  const loose = three >= 0;
  d.x.push(x + HAIR / 2);
  d.width.push(cell - HAIR);
  d.tall.push(loose ? CLEAR * LOOSE.tall : tall);
  d.deep.push(loose ? LOOSE.deep : deep);
  // As shelves.ts stands a book: its page edge back from the face by what its pages are narrower than the shelf.
  d.depth.push(loose ? LOOSE.proud : CASE.depth - 0.04 - deep);
  d.back.push(0.12 + 0.2 * r());
  d.three.push(three);
  d.paper.push(Math.floor(r() * PAPER.length) % PAPER.length);
  d.cloth.push(Math.floor(r() * CLOTH.length) % CLOTH.length);
  d.pageLevel.push(0.86 + 0.24 * r());
  d.coverLevel.push(0.8 + 0.3 * r());
}

/** Plain books from `from` to `to`, all of one width: `least` or a little more, never less. */
function plain(d: Draft, from: number, to: number, least: number): void {
  const count = Math.max(1, Math.floor((to - from) / least + 1e-6));
  const cell = (to - from) / count;
  for (let i = 0; i < count; i++) stand(d, from + i * cell, cell, -1);
}

const finish = (d: Draft, word: string, unit: number, lures: readonly Lure[]): ShelfLayout => ({
  word,
  unit,
  books: {
    count: d.x.length,
    x: new Float64Array(d.x),
    width: new Float32Array(d.width),
    tall: new Float32Array(d.tall),
    deep: new Float32Array(d.deep),
    depth: new Float32Array(d.depth),
    back: new Float32Array(d.back),
    three: new Int16Array(d.three),
    paper: new Uint8Array(d.paper),
    cloth: new Uint8Array(d.cloth),
    pageLevel: new Float32Array(d.pageLevel),
    coverLevel: new Float32Array(d.coverLevel),
  },
  threes: d.threes,
  letters: d.letters,
  posts: d.posts,
  backs: d.backs,
  lures,
});

/** Units a letter of this code takes: its threes, a book between two of them, a book at either edge. */
const unitsFor = (code: string): number => 4 * code.length + 1;

/**
 * Where the word is cut and how wide a book then is: the cut that makes a book widest, and
 * that width (not yet held to `UNIT`). Null for a word of fewer than two letters.
 */
function cut(codes: readonly string[]): { at: number; unit: number } | null {
  const [west, east] = LEDGE.segments;
  let best: { at: number; unit: number } | null = null;
  for (let at = 1; at < codes.length; at++) {
    let before = 0;
    let after = 0;
    for (let i = 0; i < codes.length; i++) {
      if (i < at) before += unitsFor(codes[i]);
      else after += unitsFor(codes[i]);
    }
    const unit = Math.min((west[1] - west[0] - (at - 1) * SLIM) / before, (east[1] - east[0] - (codes.length - at - 1) * SLIM) / after);
    if (!best || unit > best.unit) best = { at, unit };
  }
  return best;
}

/**
 * The shelf with `word` written on it (capitals A to Z: code.ts `spell` has seen to that), or
 * null if the word does not fit at a book's least width.
 */
export function layoutOf(word: string): ShelfLayout | null {
  const codes: string[] = [];
  for (const letter of word) {
    const code = codeOf(letter);
    if (code === '') return null;
    codes.push(code);
  }
  const split = cut(codes);
  if (!split || split.unit < UNIT.least) return null;
  const unit = Math.min(UNIT.most, split.unit);
  const d = draft(120067);

  LEDGE.segments.forEach(([from, to], stretch) => {
    const first = stretch === 0 ? 0 : split.at;
    const last = stretch === 0 ? split.at : codes.length;
    let x = from;
    /** Where the piece of room light that is being laid began. */
    let lit = from;
    for (let i = first; i < last; i++) {
      const code = codes[i];
      const x0 = x;
      const three = d.threes.length;
      stand(d, x, unit, -1);
      x += unit;
      for (let nth = 0; nth < code.length; nth++) {
        if (nth > 0) {
          stand(d, x, unit, -1);
          x += unit;
        }
        const index = d.threes.length;
        d.threes.push({ x0: x, x1: x + 3 * unit, letter: i, nth, of: code.length, want: code[nth] === '-' ? 2 : 1, book: d.x.length });
        for (let k = 0; k < 3; k++) stand(d, x + k * unit, unit, index);
        x += 3 * unit;
      }
      stand(d, x, unit, -1);
      x += unit;
      d.letters.push({ letter: word[i], code, x0, x1: x, plate: (x0 + x) / 2, three, threes: code.length });
      if (i + 1 < last) {
        d.posts.push([x, x + SLIM]);
        d.backs.push([lit, x + SLIM / 2]);
        lit = x + SLIM / 2;
        x += SLIM;
      }
    }
    // What is left past the last letter: plain books behind a post, or the post alone.
    const rest = to - x;
    if (rest >= SLIM + UNIT.least) {
      d.posts.push([x, x + SLIM]);
      d.backs.push([lit, x + SLIM / 2]);
      lit = x + SLIM / 2;
      plain(d, x + SLIM, to, unit);
    } else if (rest > 0.001) {
      d.posts.push([x, to]);
    }
    d.backs.push([lit, to]);
  });

  // The two strands: each along the foot of the pillar between the lane and the shelf's row, in
  // the corridor across at either end of the run, from just inside the lane's mouth to the
  // shelf's wall, and along that wall to the first book. (For a shelf on the lane's own level,
  // north of it: where place.ts `MESSAGE` has it.)
  const lures: Lure[] = [];
  const z0 = sceneZ(-LANE.half - LURE.mouth);
  const z1 = LEDGE.z - LEDGE.side * LURE.off;
  lures.push({ x: LEDGE.x0 - CASE.depth - LURE.off, z0, z1, x1: LEDGE.segments[0][0] });
  lures.push({ x: LEDGE.x1 + CASE.depth + LURE.off, z0, z1, x1: LEDGE.segments[1][1] });
  return finish(d, word, unit, lures);
}

/** The slot stocked as any shelf of this bookcase: plain books between slim posts, and nothing to play. */
export function plainLayout(): ShelfLayout {
  const d = draft(120067);
  for (const [from, to] of LEDGE.segments) {
    const parts = Math.max(1, Math.ceil((to - from) / PLAIN_BAY));
    const span = (to - from) / parts;
    for (let k = 0; k < parts; k++) {
      const a0 = from + k * span + (k > 0 ? SLIM / 2 : 0);
      const a1 = from + (k + 1) * span - (k + 1 < parts ? SLIM / 2 : 0);
      if (k > 0) d.posts.push([a0 - SLIM, a0]);
      d.backs.push([from + k * span, from + (k + 1) * span]);
      plain(d, a0, a1, 0.3);
    }
  }
  return finish(d, '', 0, []);
}
