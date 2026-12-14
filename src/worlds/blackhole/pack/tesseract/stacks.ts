/**
 * The tesseract's stacks: the bookcases of every wall but the lane's own. There are 1,350
 * pieces of wall and 66 cages in the lattice (grid.ts), far too many to stand at once, and a
 * rover sees only the few round it: so they are stocked as it comes near and emptied behind
 * it, out of three pools of instances that never grow.
 *
 *   how near     by the distance from the rover to a piece's face: REAL BOOKS inside the
 *                first range, THE STAND-IN (the same books merged into blocks) out to the
 *                second, and beyond that nothing: out there a wall is its strands alone
 *                (strands.ts). A piece that is held stays three metres longer than it took
 *                to come, so that nothing flickers on the line.
 *   from where   a wall is taken up only when its front faces the rover: a bookcase is not
 *                seen through from behind, so one that faces away is of no use. But it is
 *                KEPT until the rover is 17 m behind its face. A rover that turns into a
 *                side corridor passes through the plane of the wall it leaves, and the chase
 *                camera, an arm's length behind it (13 m, a little more at speed), still looks
 *                at that wall from the front: emptied at once, it would vanish in full light.
 *                Kept, it is also what hides the cases beyond it from a lens that has not yet
 *                followed the rover round the corner. (Every face of every corridor is a
 *                wall or a beam of a cage, so a lens in a corridor whose near walls are all
 *                stocked sees no further than they are; and what is solid, place.ts `solids`,
 *                keeps the lens in the corridors.) A cage is beams, and wanted from all round.
 *   the lantern  what is stocked is lit by how far it is from the rover: full within ten
 *                metres, black at thirty-four, book by book. So a piece arrives black, and
 *                nothing is ever seen to appear. The lane is not lit this way: it is always lit.
 *
 * THE POOLS. Three instanced meshes of the kit's glow with a colour each, the program the
 * lane's books are drawn with (so nothing compiles when the first wall is stocked): the page
 * edges, the tops and sides, and one of flat quads for the wood and the room's light. Slots
 * are handed out in whole blocks (32 books, 16 quads), the lowest free block first; a mesh
 * draws up to the highest block in use, and a slot that is not in use holds a zero matrix,
 * which draws nothing. The pools hold what the busiest spot of the lattice wants, and little
 * more: so what the pieces want is shared out nearest first, and when it is more than there
 * is, the furthest get the stand-in for real books, or nothing. Out there they are all but
 * black (the lantern), and most of them are pieces that were only being kept past their line.
 *
 * THE WORK. Every 0.12 s, or when the rover has moved a metre, every piece is asked what it
 * should hold (1,416 boxes: arithmetic), and those that hold something else go on a list:
 * what is to be emptied or made coarser first (it makes the room), then what is to be
 * stocked, nearest first. Three pieces of the list are done each frame; `settle` does all of
 * it at once, for an arrival, and takes up as well every wall the rover is less than those
 * 17 m behind: wherever the lens then is, it has the walls it faces. Each frame an eighth of
 * each pool is lit again from where the rover is now. Only the blocks that were written are
 * sent to the card. Nothing here allocates once it is made, but the notes of which blocks to
 * send.
 */
import * as THREE from 'three';
import { glow } from '../../../../world/materials';
import type { Vec3Like } from '../../../../types';
import type { Unit } from './grid';
import { bookGeometry, type Books, type Template } from './shelves';

/** Slots to a block: books, and quads. */
const BOOKS = 32;
const QUADS = 16;
/** A piece that is held is kept this much further out than it is taken up, metres. */
const HOLD = 3;
/**
 * How far behind the face of a wall the rover may be, metres: for the wall to be taken up
 * (as good as in front of it), and for one that is held to be kept (the chase camera's arm
 * at rest is 13 m, and 16.5 m at full speed: core/camera.ts).
 */
const BEHIND = { take: 0.5, keep: 17 } as const;
/** Pieces done in a frame. */
const PER_FRAME = 3;
/** The pieces are asked again this often, seconds, or when the rover has moved this far, metres. */
const ASK = { every: 0.12, moved: 1 } as const;
/** The lantern: everything within `full` metres of the rover is lit whole, nothing beyond `black`; between them it falls off by `curve`. (The loose shelf lights its own books by the same: message/shelf.ts.) */
export const LANTERN = { full: 10, black: 34, curve: 1.7 } as const;
/** This part of each pool is lit again every frame. */
const RELIGHT = 1 / 8;
/** More notes than this of what to send, and the whole buffer is sent instead (only if nothing has been drawn for a while). */
const NOTES = 600;

/**
 * By the detail level: how far real books and the stand-in reach, metres, and how many books
 * and quads the pools hold. A pool is the most there is to stock from any one spot of the
 * lattice with nothing kept past its line or from behind, and about a twentieth more, in
 * whole blocks. That most, tried on a grid of 1.25 m through every corridor with the patterns
 * as shelves.ts makes them: 12,384, 8,832 and 6,112 books (the middle storey, a little way
 * off a crossing) and 5,248, 5,248 and 4,480 quads. Books in the patterns are thicker at the
 * lower levels (build.ts), which is why fewer are needed there.
 */
function tier(detail: number): { real: number; coarse: number; books: number; quads: number } {
  if (detail >= 0.9) return { real: 24, coarse: 32, books: 12800, quads: 6400 };
  if (detail >= 0.6) return { real: 22, coarse: 32, books: 9216, quads: 6400 };
  return { real: 20, coarse: 30, books: 6400, quads: 5120 };
}

/** What stands stocked, as it is now. */
export interface StackCounts {
  /** The pieces of wall there are, and the cages. */
  readonly walls: number;
  readonly cages: number;
  /** Walls stocked with real books, and with the stand-in. */
  readonly real: number;
  readonly coarse: number;
  /** Book instances and quads in use, and the most there can be. */
  readonly books: number;
  readonly quads: number;
  readonly bookSlots: number;
  readonly quadSlots: number;
  /** Pieces on the list that have not had their turn. */
  readonly waiting: number;
}

export interface Stacks {
  /** The three pools. */
  readonly object: THREE.Group;
  readonly counts: StackCounts;
  /** Do everything that is due round `at` (scene coordinates) now. */
  settle(at: Readonly<Vec3Like>): void;
  /** Once a frame: ask if it is time, do a few pieces of the list, light part of the pools again. */
  update(dt: number, at: Readonly<Vec3Like>): void;
  dispose(): void;
}

/** One pool's blocks: which are taken, the lowest that may be free, one past the highest taken, and how many are free. */
interface Blocks {
  readonly used: Uint8Array;
  low: number;
  top: number;
  free: number;
}

const blocksOf = (count: number): Blocks => ({ used: new Uint8Array(count), low: 0, top: 0, free: count });

/** The lowest free block, taken. There must be one. */
function take(blocks: Blocks): number {
  let b = blocks.low;
  while (blocks.used[b]) b++;
  blocks.used[b] = 1;
  blocks.low = b + 1;
  blocks.free--;
  if (b >= blocks.top) blocks.top = b + 1;
  return b;
}

function give(blocks: Blocks, b: number): void {
  blocks.used[b] = 0;
  blocks.free++;
  if (b < blocks.low) blocks.low = b;
  while (blocks.top > 0 && !blocks.used[blocks.top - 1]) blocks.top--;
}

/** A buffer that is sent to the card a range at a time. */
interface Sent {
  readonly attribute: THREE.InstancedBufferAttribute;
  /** Too many ranges were noted without a draw: the whole of it goes at the next one. */
  whole: boolean;
}

/** Note that `count` numbers of the buffer from `start` have changed. */
function note(sent: Sent, start: number, count: number): void {
  const attribute = sent.attribute;
  attribute.needsUpdate = true;
  // three empties the list when it has sent it: an empty list means the card has everything up to now.
  if (sent.whole && attribute.updateRanges.length === 0) sent.whole = false;
  if (sent.whole) return;
  if (attribute.updateRanges.length >= NOTES) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, attribute.array.length);
    sent.whole = true;
    return;
  }
  attribute.addUpdateRange(start, count);
}

export function makeStacks(units: readonly Unit[], templates: readonly Template[], detail: number): Stacks {
  const { real: REAL, coarse: COARSE, books: bookSlots, quads: quadSlots } = tier(detail);
  const count = units.length;

  /* ------------------------------------------------------------ the pieces */
  /** Per piece: its face as a box, its frame (corner, along, up, into: twelve numbers), its pattern, whether it is a cage. */
  const box = new Float32Array(count * 6);
  const frame = new Float32Array(count * 12);
  const patternOf = new Uint8Array(count);
  const cage = new Uint8Array(count);
  let walls = 0;
  let cages = 0;
  /** The most blocks one piece can hold, of books and of quads. */
  let mostBooks = 1;
  let mostQuads = 1;
  for (let i = 0; i < count; i++) {
    const unit = units[i];
    box.set(unit.box, i * 6);
    frame.set(unit.corner, i * 12);
    frame.set(unit.along, i * 12 + 3);
    frame.set(unit.up, i * 12 + 6);
    frame.set(unit.into, i * 12 + 9);
    patternOf[i] = unit.pattern;
    cage[i] = unit.cage ? 1 : 0;
    if (unit.cage) cages++;
    else walls++;
  }
  for (const template of templates) {
    mostBooks = Math.max(mostBooks, Math.ceil(template.real.count / BOOKS));
    mostQuads = Math.max(mostQuads, Math.ceil(template.quads / QUADS));
  }
  /** What a piece holds: 0 nothing, 1 the stand-in (a cage: its beams), 2 real books. And what it was last found to want. */
  const held = new Uint8Array(count);
  const wanted = new Uint8Array(count);
  /** The blocks a piece holds, and how many. */
  const bookBlocks = new Int16Array(count * mostBooks);
  const bookCount = new Uint8Array(count);
  const quadBlocks = new Int16Array(count * mostQuads);
  const quadCount = new Uint8Array(count);
  /** Blocks a piece of each pattern needs: of real books, of the stand-in, of quads. */
  const realNeed = new Uint8Array(templates.length);
  const coarseNeed = new Uint8Array(templates.length);
  const quadNeed = new Uint8Array(templates.length);
  for (let k = 0; k < templates.length; k++) {
    realNeed[k] = Math.ceil(templates[k].real.count / BOOKS);
    coarseNeed[k] = Math.ceil(templates[k].coarse.count / BOOKS);
    quadNeed[k] = Math.ceil(templates[k].quads / QUADS);
  }

  /* -------------------------------------------------------------- the pools */
  const { page, cover } = bookGeometry();
  // The unit quad: from the origin along x and y, facing +z. (Normals, as everything here: place.ts, WHAT IT DRAWS WITH.)
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  quad.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  quad.computeBoundingSphere();
  const lit = glow('#ffffff', 1);
  const pool = (name: string, geometry: THREE.BufferGeometry, slots: number): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, lit, slots);
    mesh.name = name;
    // Its instances are wherever the rover is: no bounds are worth keeping.
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    (mesh.instanceMatrix.array as Float32Array).fill(0);
    // A colour each from the start: it is the program with one that is parked.
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(slots * 3), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    return mesh;
  };
  const pages = pool('tesseract-stack-pages', page, bookSlots);
  const covers = pool('tesseract-stack-covers', cover, bookSlots);
  const frames = pool('tesseract-stack-frames', quad, quadSlots);
  const group = new THREE.Group();
  group.name = 'tesseract-stacks';
  group.add(pages, covers, frames);

  const pageMatrix = pages.instanceMatrix.array as Float32Array;
  const coverMatrix = covers.instanceMatrix.array as Float32Array;
  const frameMatrix = frames.instanceMatrix.array as Float32Array;
  const pageColor = (pages.instanceColor as THREE.InstancedBufferAttribute).array as Float32Array;
  const coverColor = (covers.instanceColor as THREE.InstancedBufferAttribute).array as Float32Array;
  const frameColor = (frames.instanceColor as THREE.InstancedBufferAttribute).array as Float32Array;
  const sentPages: Sent = { attribute: pages.instanceMatrix, whole: false };
  const sentCovers: Sent = { attribute: covers.instanceMatrix, whole: false };
  const sentFrames: Sent = { attribute: frames.instanceMatrix, whole: false };
  const sentPageColor: Sent = { attribute: pages.instanceColor as THREE.InstancedBufferAttribute, whole: false };
  const sentCoverColor: Sent = { attribute: covers.instanceColor as THREE.InstancedBufferAttribute, whole: false };
  const sentFrameColor: Sent = { attribute: frames.instanceColor as THREE.InstancedBufferAttribute, whole: false };
  /** The colours at full light, kept here: what is on the card is these times the lantern. And where each quad's middle is. */
  const pageBase = new Float32Array(bookSlots * 3);
  const coverBase = new Float32Array(bookSlots * 3);
  const frameBase = new Float32Array(quadSlots * 3);
  const frameMiddle = new Float32Array(quadSlots * 3);
  const bookPool = blocksOf(bookSlots / BOOKS);
  const quadPool = blocksOf(quadSlots / QUADS);

  /** Where the rover is, as last told. */
  let px = 0;
  let py = 0;
  let pz = 0;
  /** What is in use: walls with real books and with the stand-in, book instances, quads. */
  let real = 0;
  let coarse = 0;
  let booksUsed = 0;
  let quadsUsed = 0;

  /** How much of its colour something at (x, y, z) shows, by how far it is from the rover. */
  const lantern = (x: number, y: number, z: number): number => {
    const dx = x - px;
    const dy = y - py;
    const dz = z - pz;
    const k = 1 - (Math.sqrt(dx * dx + dy * dy + dz * dz) - LANTERN.full) / (LANTERN.black - LANTERN.full);
    return k <= 0 ? 0 : k >= 1 ? 1 : Math.pow(k, LANTERN.curve);
  };

  const showCounts = (): void => {
    pages.count = covers.count = bookPool.top * BOOKS;
    frames.count = quadPool.top * QUADS;
  };

  /* ---------------------------------------------------- stocking one piece */
  /** Give back the books a piece holds: its blocks are zeroed, so that nothing of them is drawn. */
  const dropBooks = (i: number): void => {
    const n = bookCount[i];
    if (n === 0) return;
    for (let k = 0; k < n; k++) {
      const b = bookBlocks[i * mostBooks + k];
      const from = b * BOOKS * 16;
      pageMatrix.fill(0, from, from + BOOKS * 16);
      coverMatrix.fill(0, from, from + BOOKS * 16);
      note(sentPages, from, BOOKS * 16);
      note(sentCovers, from, BOOKS * 16);
      give(bookPool, b);
    }
    bookCount[i] = 0;
  };

  const dropQuads = (i: number): void => {
    const n = quadCount[i];
    if (n === 0) return;
    for (let k = 0; k < n; k++) {
      const b = quadBlocks[i * mostQuads + k];
      const from = b * QUADS * 16;
      frameMatrix.fill(0, from, from + QUADS * 16);
      note(sentFrames, from, QUADS * 16);
      give(quadPool, b);
    }
    quadCount[i] = 0;
    quadsUsed -= templates[patternOf[i]].quads;
  };

  /** Stand `books` on piece `i`, in blocks taken for it: each book's matrix is the piece's frame times the pattern's. There must be room. */
  const standBooks = (i: number, books: Books): void => {
    const f = i * 12;
    const cx = frame[f];
    const cy = frame[f + 1];
    const cz = frame[f + 2];
    const ax = frame[f + 3];
    const ay = frame[f + 4];
    const az = frame[f + 5];
    const bx = frame[f + 6];
    const by = frame[f + 7];
    const bz = frame[f + 8];
    const nx = frame[f + 9];
    const ny = frame[f + 10];
    const nz = frame[f + 11];
    const n = Math.ceil(books.count / BOOKS);
    for (let k = 0; k < n; k++) bookBlocks[i * mostBooks + k] = take(bookPool);
    bookCount[i] = n;
    const m = books.matrices;
    for (let k = 0; k < books.count; k++) {
      const slot = bookBlocks[i * mostBooks + (k >> 5)] * BOOKS + (k & 31);
      const o = slot * 16;
      const t = k * 16;
      // Its three edges, turned into the scene: each is so much along the shelf, up the book and into the wall.
      for (let c = 0; c < 12; c += 4) {
        const vx = m[t + c];
        const vy = m[t + c + 1];
        const vz = m[t + c + 2];
        pageMatrix[o + c] = coverMatrix[o + c] = ax * vx + bx * vy + nx * vz;
        pageMatrix[o + c + 1] = coverMatrix[o + c + 1] = ay * vx + by * vy + ny * vz;
        pageMatrix[o + c + 2] = coverMatrix[o + c + 2] = az * vx + bz * vy + nz * vz;
        pageMatrix[o + c + 3] = coverMatrix[o + c + 3] = 0;
      }
      // Its corner.
      const tx = m[t + 12];
      const ty = m[t + 13];
      const tz = m[t + 14];
      const x = cx + ax * tx + bx * ty + nx * tz;
      const y = cy + ay * tx + by * ty + ny * tz;
      const z = cz + az * tx + bz * ty + nz * tz;
      pageMatrix[o + 12] = coverMatrix[o + 12] = x;
      pageMatrix[o + 13] = coverMatrix[o + 13] = y;
      pageMatrix[o + 14] = coverMatrix[o + 14] = z;
      pageMatrix[o + 15] = coverMatrix[o + 15] = 1;
      const light = lantern(x, y, z);
      const s = slot * 3;
      const q = k * 3;
      for (let c = 0; c < 3; c++) {
        pageColor[s + c] = (pageBase[s + c] = books.pages[q + c]) * light;
        coverColor[s + c] = (coverBase[s + c] = books.covers[q + c]) * light;
      }
    }
    for (let k = 0; k < n; k++) {
      const b = bookBlocks[i * mostBooks + k];
      note(sentPages, b * BOOKS * 16, BOOKS * 16);
      note(sentCovers, b * BOOKS * 16, BOOKS * 16);
      note(sentPageColor, b * BOOKS * 3, BOOKS * 3);
      note(sentCoverColor, b * BOOKS * 3, BOOKS * 3);
    }
  };

  /** Lay the wood and the room's light of piece `i`, likewise. There must be room. */
  const layQuads = (i: number, template: Template): void => {
    const f = i * 12;
    const cx = frame[f];
    const cy = frame[f + 1];
    const cz = frame[f + 2];
    const ax = frame[f + 3];
    const ay = frame[f + 4];
    const az = frame[f + 5];
    const bx = frame[f + 6];
    const by = frame[f + 7];
    const bz = frame[f + 8];
    const nx = frame[f + 9];
    const ny = frame[f + 10];
    const nz = frame[f + 11];
    const n = Math.ceil(template.quads / QUADS);
    for (let k = 0; k < n; k++) quadBlocks[i * mostQuads + k] = take(quadPool);
    quadCount[i] = n;
    quadsUsed += template.quads;
    const m = template.frames;
    for (let k = 0; k < template.quads; k++) {
      const slot = quadBlocks[i * mostQuads + (k >> 4)] * QUADS + (k & 15);
      const o = slot * 16;
      const t = k * 9;
      // The unit quad's two edges become the quad's own; its corner, the quad's corner.
      const ux = ax * m[t + 3] + bx * m[t + 4] + nx * m[t + 5];
      const uy = ay * m[t + 3] + by * m[t + 4] + ny * m[t + 5];
      const uz = az * m[t + 3] + bz * m[t + 4] + nz * m[t + 5];
      const vx = ax * m[t + 6] + bx * m[t + 7] + nx * m[t + 8];
      const vy = ay * m[t + 6] + by * m[t + 7] + ny * m[t + 8];
      const vz = az * m[t + 6] + bz * m[t + 7] + nz * m[t + 8];
      const x = cx + ax * m[t] + bx * m[t + 1] + nx * m[t + 2];
      const y = cy + ay * m[t] + by * m[t + 1] + ny * m[t + 2];
      const z = cz + az * m[t] + bz * m[t + 1] + nz * m[t + 2];
      frameMatrix[o] = ux;
      frameMatrix[o + 1] = uy;
      frameMatrix[o + 2] = uz;
      frameMatrix[o + 3] = 0;
      frameMatrix[o + 4] = vx;
      frameMatrix[o + 5] = vy;
      frameMatrix[o + 6] = vz;
      frameMatrix[o + 7] = 0;
      // Its third axis is its front: nothing is drawn along it, but the matrix is a whole one.
      const wx = uy * vz - uz * vy;
      const wy = uz * vx - ux * vz;
      const wz = ux * vy - uy * vx;
      const w = Math.hypot(wx, wy, wz) || 1;
      frameMatrix[o + 8] = wx / w;
      frameMatrix[o + 9] = wy / w;
      frameMatrix[o + 10] = wz / w;
      frameMatrix[o + 11] = 0;
      frameMatrix[o + 12] = x;
      frameMatrix[o + 13] = y;
      frameMatrix[o + 14] = z;
      frameMatrix[o + 15] = 1;
      // A quad is lit by where its middle is.
      const s = slot * 3;
      const mx = (frameMiddle[s] = x + (ux + vx) / 2);
      const my = (frameMiddle[s + 1] = y + (uy + vy) / 2);
      const mz = (frameMiddle[s + 2] = z + (uz + vz) / 2);
      const light = lantern(mx, my, mz);
      for (let c = 0; c < 3; c++) frameColor[s + c] = (frameBase[s + c] = template.frameTints[k * 3 + c]) * light;
    }
    for (let k = 0; k < n; k++) {
      const b = quadBlocks[i * mostQuads + k];
      note(sentFrames, b * QUADS * 16, QUADS * 16);
      note(sentFrameColor, b * QUADS * 3, QUADS * 3);
    }
  };

  /** What piece `i` holds is counted out of, or into, the totals. */
  const tally = (i: number, sign: 1 | -1): void => {
    const h = held[i];
    if (h === 0 || cage[i]) return;
    const template = templates[patternOf[i]];
    if (h === 2) {
      real += sign;
      booksUsed += sign * template.real.count;
    } else {
      coarse += sign;
      booksUsed += sign * template.coarse.count;
    }
  };

  /**
   * Bring piece `i` to `want`. Its wood stays through a change of books. (`ask` has seen to it
   * that all that is wanted fits. A piece that does not fit all the same is left as it is:
   * it is asked again soon enough.)
   */
  const bring = (i: number, want: number): void => {
    const p = patternOf[i];
    const template = templates[p];
    if (want === 0) {
      tally(i, -1);
      dropBooks(i);
      dropQuads(i);
      held[i] = 0;
      return;
    }
    if (quadCount[i] === 0 && quadNeed[p] > quadPool.free) return;
    if (!cage[i] && want !== held[i] && (want === 2 ? realNeed[p] : coarseNeed[p]) > bookPool.free + bookCount[i]) return;
    if (quadCount[i] === 0) layQuads(i, template);
    if (cage[i]) {
      held[i] = 1;
      return;
    }
    if (want === held[i]) return;
    tally(i, -1);
    dropBooks(i);
    standBooks(i, want === 2 ? template.real : template.coarse);
    held[i] = want;
    tally(i, 1);
  };

  /* --------------------------------------------------------------- the list */
  /** The pieces to change, in the order they are to be done; how many; and how many are done. */
  const list = new Int16Array(count);
  let listed = 0;
  let done = 0;
  /** The pieces that want something, nearest first, and how far each is. */
  const near = new Int16Array(count);
  const nearAt = new Float32Array(count);

  /**
   * Ask every piece what it should hold with the rover at (px, py, pz), and list those that
   * hold something else. `take`: how far behind a wall's face the rover may be for the wall to
   * be taken up.
   */
  const ask = (take: number): void => {
    listed = 0;
    done = 0;
    let wanting = 0;
    for (let i = 0; i < count; i++) {
      const o = i * 6;
      const dx = px < box[o] ? box[o] - px : px > box[o + 3] ? px - box[o + 3] : 0;
      const dy = py < box[o + 1] ? box[o + 1] - py : py > box[o + 4] ? py - box[o + 4] : 0;
      const dz = pz < box[o + 2] ? box[o + 2] - pz : pz > box[o + 5] ? pz - box[o + 5] : 0;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const has = held[i];
      let want = 0;
      if (cage[i]) {
        if (d < COARSE + (has ? HOLD : 0)) want = 1;
      } else if (d < COARSE + (has ? HOLD : 0)) {
        // How far the rover is behind its face: taken up only from in front, kept a while from behind.
        const f = i * 12;
        if ((px - frame[f]) * frame[f + 9] + (py - frame[f + 1]) * frame[f + 10] + (pz - frame[f + 2]) * frame[f + 11] <= (has ? BEHIND.keep : take)) want = d < REAL + (has === 2 ? HOLD : 0) ? 2 : 1;
      }
      wanted[i] = want;
      if (want === 0) continue;
      // Into its place among those that want something, by how far it is.
      let k = wanting++;
      while (k > 0 && nearAt[k - 1] > d) {
        near[k] = near[k - 1];
        nearAt[k] = nearAt[k - 1];
        k--;
      }
      near[k] = i;
      nearAt[k] = d;
    }
    // What the pools hold is shared out nearest first. Where it runs out, a piece gets the
    // stand-in for real books, or nothing: those are the furthest, where the lantern is dim.
    let books = bookPool.used.length;
    let quads = quadPool.used.length;
    for (let k = 0; k < wanting; k++) {
      const i = near[k];
      const p = patternOf[i];
      let want = wanted[i];
      if (quadNeed[p] > quads) want = 0;
      else if (!cage[i]) {
        if (want === 2 && realNeed[p] > books) want = 1;
        if (want === 1 && coarseNeed[p] > books) want = 0;
      }
      wanted[i] = want;
      if (want === 0) continue;
      quads -= quadNeed[p];
      if (!cage[i]) books -= want === 2 ? realNeed[p] : coarseNeed[p];
    }
    // First what is to be emptied or made coarser, which makes the room; then what is to be stocked, nearest first.
    for (let i = 0; i < count; i++) {
      if (wanted[i] < held[i]) list[listed++] = i;
    }
    for (let k = 0; k < wanting; k++) {
      const i = near[k];
      if (wanted[i] > held[i]) list[listed++] = i;
    }
  };

  /** Do up to `most` pieces of the list. */
  const work = (most: number): void => {
    let n = 0;
    while (done < listed && n < most) {
      const i = list[done++];
      bring(i, wanted[i]);
      n++;
    }
    if (n > 0) showCounts();
  };

  /* --------------------------------------------------------------- the light */
  /** Where the lantern has got to in each pool: a block. */
  let bookCursor = 0;
  let quadCursor = 0;

  /** Light the books of `blocks` blocks again, from the cursor on, round and round what is in use. */
  const relightBooks = (blocks: number): void => {
    const top = bookPool.top;
    if (top === 0) return;
    const n = Math.min(blocks, top);
    if (bookCursor >= top) bookCursor = 0;
    for (let k = 0; k < n; k++) {
      const b = bookCursor;
      bookCursor = b + 1 >= top ? 0 : b + 1;
      if (!bookPool.used[b]) continue;
      const from = b * BOOKS;
      for (let slot = from; slot < from + BOOKS; slot++) {
        const o = slot * 16;
        // (A slot of the block that is not in use has no matrix and no colour: black times anything.)
        const light = lantern(pageMatrix[o + 12], pageMatrix[o + 13], pageMatrix[o + 14]);
        const s = slot * 3;
        pageColor[s] = pageBase[s] * light;
        pageColor[s + 1] = pageBase[s + 1] * light;
        pageColor[s + 2] = pageBase[s + 2] * light;
        coverColor[s] = coverBase[s] * light;
        coverColor[s + 1] = coverBase[s + 1] * light;
        coverColor[s + 2] = coverBase[s + 2] * light;
      }
      note(sentPageColor, from * 3, BOOKS * 3);
      note(sentCoverColor, from * 3, BOOKS * 3);
    }
  };

  const relightQuads = (blocks: number): void => {
    const top = quadPool.top;
    if (top === 0) return;
    const n = Math.min(blocks, top);
    if (quadCursor >= top) quadCursor = 0;
    for (let k = 0; k < n; k++) {
      const b = quadCursor;
      quadCursor = b + 1 >= top ? 0 : b + 1;
      if (!quadPool.used[b]) continue;
      const from = b * QUADS;
      for (let slot = from; slot < from + QUADS; slot++) {
        const s = slot * 3;
        const light = lantern(frameMiddle[s], frameMiddle[s + 1], frameMiddle[s + 2]);
        frameColor[s] = frameBase[s] * light;
        frameColor[s + 1] = frameBase[s + 1] * light;
        frameColor[s + 2] = frameBase[s + 2] * light;
      }
      note(sentFrameColor, from * 3, QUADS * 3);
    }
  };

  /** Where the pieces were last asked from, and how long ago. */
  let askedX = Infinity;
  let askedY = 0;
  let askedZ = 0;
  let since = 0;

  const stand = (at: Readonly<Vec3Like>): void => {
    px = at.x;
    py = at.y;
    pz = at.z;
  };

  const asked = (): void => {
    askedX = px;
    askedY = py;
    askedZ = pz;
    since = 0;
  };

  const counts: StackCounts = {
    walls,
    cages,
    get real() {
      return real;
    },
    get coarse() {
      return coarse;
    },
    get books() {
      return booksUsed;
    },
    get quads() {
      return quadsUsed;
    },
    bookSlots,
    quadSlots,
    get waiting() {
      return listed - done;
    },
  };

  return {
    object: group,
    counts,
    settle(at) {
      stand(at);
      ask(BEHIND.keep);
      asked();
      work(Infinity);
      // What was already there is lit from here too, all of it.
      relightBooks(bookPool.top);
      relightQuads(quadPool.top);
    },
    update(dt, at) {
      stand(at);
      since += dt;
      if (since >= ASK.every || Math.hypot(px - askedX, py - askedY, pz - askedZ) >= ASK.moved) {
        ask(BEHIND.take);
        asked();
      }
      work(PER_FRAME);
      relightBooks(Math.ceil(bookPool.used.length * RELIGHT));
      relightQuads(Math.ceil(quadPool.used.length * RELIGHT));
    },
    dispose() {
      group.removeFromParent();
      pages.dispose();
      covers.dispose();
      frames.dispose();
      page.dispose();
      cover.dispose();
      quad.dispose();
    },
  };
}
