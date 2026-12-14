/**
 * The loose shelf's print: the chart of dots and dashes in the window over the shelf, the
 * owner's card that takes its place when the word is spelled, and the letter on each brass
 * plate. The one part of the shelf that can be refused (a canvas that is not to be had):
 * `makeChart` throws then, and message.ts stands an inert shelf in place of this one.
 *
 *   the chart   "Dots and dashes": the alphabet in a grid of seven by four, each letter with
 *               its code drawn as round dots and long bars, the letters of the shelf's word
 *               picked out in gold, and along its foot a picture in place of a sentence: a row
 *               of books with a narrow slit under a dot and a wide slit under a bar. It is
 *               PAINTED in code into a blank cell of the atlas, twice as wide as an ordinary
 *               cell, so that a letter with its code has some hundred pixels even at the
 *               lowest detail. It names nothing: "Morse" is said nowhere on screen.
 *   the card    the owner's, printed by the kit as every card here is: its words are handed
 *               in by message.ts, which takes them from the content and from nowhere else.
 *   the plates  one over each letter of the word, standing on the edge of the shelf over the
 *               slot: the letter, dim brass until the letter is set and lit gold after. Two
 *               cells (dim, lit) for each letter the word has, painted in code.
 *
 * WHERE THEY HANG. In the opening over the shelf's west half, set back behind the face as the
 * gallery's cards are: a large panel a little over the sill (clear of the plates before it),
 * and over it a small one. Until the word is spelled the large panel is the chart and the
 * small one is not drawn; from then on the large one is the owner's card and the chart hangs
 * in the small one (`dress`).
 *
 * COST: one atlas (the chart 1,120 by 560 px at the highest detail, the card half that, the
 * plates a tenth), one mesh `tesseract-message-faces` in the kit's opaque text material: one
 * draw call, no program of its own. `dress` rewrites positions and texture coordinates in
 * place: nothing is printed again.
 *
 * RULES IT KEEPS: no word about the owner is made here; nothing of the film's is printed
 * (code.ts says what the alphabet is); `dispose` gives back the atlas, the geometry and the
 * material.
 *
 * DEBUG: none of its own. `debug.message.why === 'print'` of the tesseract's system says that
 * this file could not print and the shelf is inert; `debug.message.window` says what hangs.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../../../config';
import type { CardData, GameContext } from '../../../../../types';
import { makeTextMaterial, makeTextPanelAtlas, type PanelAtlasCell } from '../../../../../world/text';
import { CASE, INSET, LEDGE } from '../place';
import { CARD, GLYPH, ROOM, THREAD, cellWidthFor, face } from '../windows';
import { ALPHABET, codeOf } from './code';
import type { ShelfLayout } from './layout';
import { PANEL_LIFT, PLATE } from './shelf';

/** The chart's grid: letters across, and rows of them. */
const GRID = { across: 7, rows: 4 } as const;
/** The chart is drawn for a cell this many pixels across; everything on it is scaled from that. */
const DRAWN_FOR = 1120;
/** A plate's cell against an ordinary cell of the atlas, in width. */
const PLATE_CELL = 0.2;
/** A plate before its letter is set, and after: its ground, its rim, its letter. */
const DIM = { ground: '#2a2014', rim: '#6b5326', ink: '#a8884a' } as const;
const LIT = { ground: THREAD, rim: '#fff3d6', ink: '#1b1408' } as const;
/** The books of the chart's picture: paper as the shelves have it, by turns. */
const BOOK = ['#a39678', '#94876b', '#b0a283', '#857b64'] as const;

export interface Chart {
  /** The printed faces: one mesh. */
  readonly object: THREE.Mesh;
  /** `open`: the window is open, so the large panel shows the owner's card and the chart hangs in the small one. `set`: which letters' plates are lit, in the word's order. */
  dress(open: boolean, set: readonly boolean[]): void;
  dispose(): void;
}

/** Where a cell of an atlas lies on its canvas, in pixels. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One element of a code at (x, y), `r` its half height: a round dot, or a bar three dots long. Returns how wide it is. */
function mark(g: CanvasRenderingContext2D, dash: boolean, x: number, y: number, r: number): number {
  const wide = dash ? 6 * r : 2 * r;
  g.beginPath();
  g.arc(x + r, y, r, Math.PI / 2, Math.PI * 1.5);
  g.arc(x + wide - r, y, r, -Math.PI / 2, Math.PI / 2);
  g.closePath();
  g.fill();
  return wide;
}

/** The chart, into the cell `at`: the title, the alphabet with its codes, the picture of the two slits. */
function paintChart(g: CanvasRenderingContext2D, at: Box, word: string): void {
  const u = at.w / DRAWN_FOR;
  const left = at.x + 44 * u;
  const wide = at.w - 88 * u;
  g.save();
  g.beginPath();
  g.rect(at.x, at.y, at.w, at.h);
  g.clip();
  g.fillStyle = PALETTE.uiBg;
  g.fillRect(at.x, at.y, at.w, at.h);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';

  // The title, and a rule under it.
  g.font = `600 ${Math.round(46 * u)}px ${FONTS.display}`;
  g.fillStyle = PALETTE.uiInk;
  g.fillText('Dots and dashes', left, at.y + 78 * u);
  g.fillStyle = THREAD;
  g.fillRect(left, at.y + 96 * u, wide, Math.max(1, 2 * u));

  // The alphabet: a letter, and its code beside it. The letters of the shelf's word are gold.
  const top = at.y + 122 * u;
  const cellW = wide / GRID.across;
  const cellH = (300 * u) / GRID.rows;
  // The longest code is three bars and a dot: it must fit beside its letter.
  const r = Math.min(cellH * 0.1, (cellW * 0.62) / 25);
  for (let i = 0; i < ALPHABET.length; i++) {
    const letter = ALPHABET[i];
    const x = left + (i % GRID.across) * cellW;
    const y = top + Math.floor(i / GRID.across) * cellH;
    const mine = word.includes(letter);
    g.font = `700 ${Math.round(40 * u)}px ${FONTS.display}`;
    g.fillStyle = mine ? THREAD : PALETTE.uiMuted;
    g.fillText(letter, x, y + cellH * 0.68);
    g.fillStyle = mine ? THREAD : PALETTE.uiInk;
    let px = x + cellW * 0.3;
    for (const element of codeOf(letter)) px += mark(g, element === '-', px, y + cellH * 0.5, r) + 1.6 * r;
  }

  // The picture: a row of books, one gone under a dot, three gone under a bar, the room's light in the slits.
  const books = 28;
  const bookW = wide / books;
  const foot = at.y + at.h - 34 * u;
  const tall = 62 * u;
  const dot = 7;
  const dash = 17;
  g.fillStyle = PALETTE.uiMuted;
  g.fillRect(left, foot, wide, Math.max(1, 3 * u));
  for (let i = 0; i < books; i++) {
    const x = left + i * bookW;
    const gone = i === dot || (i >= dash && i < dash + 3);
    if (gone) {
      g.fillStyle = ROOM;
      g.fillRect(x, foot - tall, bookW, tall);
      continue;
    }
    const high = tall * (0.72 + 0.07 * ((i * 7) % 5));
    g.fillStyle = BOOK[i % BOOK.length];
    g.fillRect(x + u, foot - high, bookW - 2 * u, high);
  }
  g.fillStyle = THREAD;
  const over = foot - tall - 16 * u;
  const big = 7 * u;
  mark(g, false, left + (dot + 0.5) * bookW - big, over, big);
  mark(g, true, left + (dash + 1.5) * bookW - 3 * big, over, big);
  g.restore();
}

/** One plate, into the cell `at`: its letter on brass, dim or lit. */
function paintPlate(g: CanvasRenderingContext2D, at: Box, letter: string, lit: boolean): void {
  const tone = lit ? LIT : DIM;
  const edge = Math.max(1, Math.round(at.w * 0.04));
  g.save();
  g.beginPath();
  g.rect(at.x, at.y, at.w, at.h);
  g.clip();
  g.fillStyle = tone.rim;
  g.fillRect(at.x, at.y, at.w, at.h);
  g.fillStyle = tone.ground;
  g.fillRect(at.x + edge, at.y + edge, at.w - 2 * edge, at.h - 2 * edge);
  g.font = `700 ${Math.round(at.h * 0.66)}px ${FONTS.display}`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillStyle = tone.ink;
  g.fillText(letter, at.x + at.w / 2, at.y + at.h * 0.74);
  g.restore();
}

/**
 * Print the chart, the card and the plates, and hang them: the chart in the large panel, the
 * plates dim. `card`: what the window shows once the word is spelled. Throws if it cannot be
 * printed; whatever it had made by then is given back first.
 */
export function makeChart(ctx: GameContext, layout: ShelfLayout, card: CardData): Chart {
  const cellWidth = cellWidthFor(ctx.quality.settings.detail);
  /** The letters the word has, each once, in the order they first stand. */
  const distinct: string[] = [];
  for (const { letter } of layout.letters) if (!distinct.includes(letter)) distinct.push(letter);

  // Everything printed, in one texture: the chart's blank cell, the card, and two cells a letter.
  const cells: PanelAtlasCell[] = [
    { card: { title: '' }, aspect: CARD.width / CARD.height, width: Math.round(cellWidth * 2) },
    { card, aspect: CARD.width / CARD.height, style: { accent: card.accent } },
  ];
  for (let i = 0; i < distinct.length * 2; i++) cells.push({ card: { title: '' }, aspect: PLATE.width / PLATE.height, width: Math.round(cellWidth * PLATE_CELL) });
  const atlas = makeTextPanelAtlas(cells, { cellWidth });
  let geometry: THREE.BufferGeometry | null = null;
  let material: THREE.Material | null = null;
  try {
    // The atlas's texture is its canvas: the chart and the plates are painted into their cells.
    const canvas = atlas.texture.image as HTMLCanvasElement;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('2D canvas is unavailable');
    const box = (cell: number): Box => {
      const uv = atlas.cells[cell];
      return {
        x: Math.round(uv.u0 * canvas.width - 0.5),
        y: Math.round((1 - uv.v1) * canvas.height - 0.5),
        w: Math.round((uv.u1 - uv.u0) * canvas.width + 1),
        h: Math.round((uv.v1 - uv.v0) * canvas.height + 1),
      };
    };
    paintChart(g, box(0), layout.word);
    distinct.forEach((letter, i) => {
      paintPlate(g, box(2 + 2 * i), letter, false);
      paintPlate(g, box(3 + 2 * i), letter, true);
    });
    atlas.texture.needsUpdate = true;

    // The faces: the large panel, the small one over it, and a plate a letter. Laid whole (the
    // bounds are taken from them as they are here), then dressed.
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const side = LEDGE.side;
    // In the south wall a face looks north, in the north wall south: at its corridor.
    const heading = side > 0 ? 0 : Math.PI;
    const niche = LEDGE.niche;
    const sill = LEDGE.y + niche.span[0] + PANEL_LIFT;
    const head = LEDGE.y + niche.span[1];
    const set = LEDGE.z + side * INSET;
    face(positions, normals, uvs, indices, niche.x, sill + CARD.height / 2, set, heading, CARD.width, CARD.height, atlas.cells[0]);
    // The small panel: in the middle of what is left over the large one.
    const smallY = (sill + CARD.height + head) / 2;
    face(positions, normals, uvs, indices, niche.x, smallY, set, heading, GLYPH.width, GLYPH.height, atlas.cells[0]);
    const plateY = LEDGE.y + LEDGE.slot[1] + CASE.board + PLATE.height / 2;
    for (const letter of layout.letters) {
      face(positions, normals, uvs, indices, letter.plate, plateY, LEDGE.z - side * PLATE.proud, heading, PLATE.width, PLATE.height, atlas.cells[2 + 2 * distinct.indexOf(letter.letter)]);
    }
    const built = new THREE.BufferGeometry();
    geometry = built;
    const position = new THREE.Float32BufferAttribute(positions, 3);
    const uv = new THREE.Float32BufferAttribute(uvs, 2);
    position.setUsage(THREE.DynamicDrawUsage);
    uv.setUsage(THREE.DynamicDrawUsage);
    built.setAttribute('position', position);
    built.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    built.setAttribute('uv', uv);
    built.setIndex(indices);
    built.computeBoundingSphere();
    const made = makeTextMaterial(atlas.texture, { transparent: false, decal: true });
    material = made;
    const mesh = new THREE.Mesh(built, made);
    mesh.name = 'tesseract-message-faces';

    const at = position.array as Float32Array;
    const map = uv.array as Float32Array;
    /** The small panel as it hangs: its four points (it is the second face). */
    const small = at.slice(12, 24);
    /** Face `index` shows cell `cell` of the atlas: its four points, in the order `face` lays them. */
    const show = (index: number, cell: number): void => {
      const { u0, v0, u1, v1 } = atlas.cells[cell];
      const o = index * 8;
      map[o] = u0;
      map[o + 1] = v0;
      map[o + 2] = u1;
      map[o + 3] = v0;
      map[o + 4] = u1;
      map[o + 5] = v1;
      map[o + 6] = u0;
      map[o + 7] = v1;
    };

    const dress = (open: boolean, lit: readonly boolean[]): void => {
      show(0, open ? 1 : 0);
      show(1, 0);
      // The small panel hangs only once the chart has moved up into it: until then it is no size at all.
      for (let i = 0; i < 12; i++) at[12 + i] = open ? small[i] : small[i % 3];
      layout.letters.forEach((letter, i) => show(2 + i, 2 + 2 * distinct.indexOf(letter.letter) + (lit[i] ? 1 : 0)));
      position.needsUpdate = true;
      uv.needsUpdate = true;
    };
    dress(false, []);

    return {
      object: mesh,
      dress,
      dispose() {
        mesh.removeFromParent();
        built.dispose();
        made.dispose();
        atlas.dispose();
      },
    };
  } catch (err) {
    geometry?.dispose();
    material?.dispose();
    atlas.dispose();
    throw err;
  }
}
