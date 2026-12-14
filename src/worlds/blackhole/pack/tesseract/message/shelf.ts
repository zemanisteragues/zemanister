/**
 * The loose shelf as it is drawn and moved: every book of it, the wood round them, the room
 * behind them, and its own light. message.ts decides what stands how; this file puts it there.
 * Nothing here is solid and nothing is a body: a rover meets the face of the wall the shelf
 * stands in (place.ts `solids`), never a book.
 *
 * WHY IT IS ITS OWN. Every other wall's books are blocks of a pooled mesh, written when the
 * wall comes into range and zeroed behind the rover (stacks.ts): none can be told from
 * another, and none can move. The books of this one shelf must be addressed and moved one by
 * one, so the two patterns of its wall leave their lowest shelf empty (grid.ts
 * `Pattern.ledge`) and everything in that slot is drawn here, always: a hundred books.
 *
 *   wood     `tesseract-message-wood`: the posts between letters, the room's light behind each
 *            stretch of the slot, the sill under the opening over it (the pattern leaves that
 *            shelf out where both the slot and the window are open), the brass behind each
 *            letter's plate, and last the room behind the opening. Unlit, a colour per vertex:
 *            the kit's batch program, as the lane's wood. Colours are rewritten in place.
 *   books    `tesseract-message-pages` and `tesseract-message-covers`: two instanced meshes of
 *            the unit book (shelves.ts `bookGeometry`) in the kit's glow with a colour each,
 *            the program every book here is drawn with. Matrices and colours rewritten in place.
 *   light    `tesseract-message-light`, in the lattice's own additive material (borrowed, not
 *            owned): the gold in the slits of a letter that is set, each three's bar of the
 *            room's light on the corridor's floor, the lit edge of the shelf over the three
 *            that is aimed, the thread round the card in the window and the window's light on
 *            the floor, and the two strands that lead here from the lane. A fixed number of
 *            vertices; positions and colours are rewritten when something changes.
 * Four draw calls (the printed faces are chart.ts's fifth), no program of its own, no texture.
 *
 * THE LANTERN. The wood and the books are lit by how far they are from the rover, as the
 * stacks are (stacks.ts `LANTERN`), so the shelf arrives black with its wall. Three things
 * are not: a loose book never falls under `PALE.least` of its pale paper (the threes show
 * down the corridor as a row of ticks in the dark), the room behind the opening has its own
 * light, and light is light.
 *
 * HOW A BOOK GOES. `place(book, gone, drawn)`: `gone` 0 (at home) to 1 (through). It slides
 * back off the shelf and tips into the room, shrinking into the light, and at 1 it is not
 * drawn; coming back it takes the same way out of the light. `drawn` 0 to 1: a loose book
 * draws back among its neighbours and turns to ordinary paper (its letter is set). With
 * reduced motion a book does not slide or tip: it turns to the room's light where it stands
 * and is gone.
 *
 * AN INERT SHELF (a layout with no word, and `light` null): plain books, the posts, the room's
 * light behind them, the sill and a dark room behind the opening. No light of its own, no
 * plates: three draw calls, and the writers below do nothing.
 *
 * RULES IT KEEPS: nothing allocates after `makeShelf` returns; every geometry carries normals
 * (the parked programs are the ones for geometry that has them: place.ts, WHAT IT DRAWS
 * WITH); `dispose` gives back everything it made and nothing it borrowed.
 *
 * DEBUG: none of its own. `debug.message.counts` of the tesseract's system tallies what hangs
 * under `object`; `debug.message.threes[i].moving` says whether a three's books are on their way.
 */
import * as THREE from 'three';
import type { Vec3Like } from '../../../../../types';
import { glow } from '../../../../../world/materials';
import { CASE, INSET, LEDGE, LightBuilder, rng, smooth } from '../place';
import { BRASS, CLOTH, PAPER, ROOM as GLOW, ROOM_GOLD, ROOM_LEVEL, WOOD, bookGeometry } from '../shelves';
import { LANTERN } from '../stacks';
import { CARD, DARK_ROOM, ROOM, SPILL_LIFT, THREAD, buildRooms, room as hangRoom, thread, type RoomLight, type RoomSheets } from '../windows';
import { LURE, type ShelfLayout } from './layout';

/** A letter's plate: how wide and how high it is, how far proud of the face it stands, and how far the brass behind it shows round it. Metres. */
export const PLATE = { width: 0.5, height: 0.44, proud: 0.02, rim: 0.03 } as const;
/** How far over the sill of its opening the window's large panel hangs, metres: clear of the plates that stand on the sill's edge before it. */
export const PANEL_LIFT = 0.68;
/** The pale paper of a loose book, and how much of it shows: by the lantern at most `near`, never under `least`; `aimed` while its three is aimed; and its cloth against its paper. */
const PALE = { tone: new THREE.Color('#fff0c8'), near: 1.25, least: 0.4, aimed: 1.9, cloth: 0.55 } as const;
/**
 * A book that goes: how far behind the face its foot slides (short of the room's light at the
 * back of the case, so that all of the way is seen), how far it tips there (radians: its top
 * goes through the light), and the share of the way it slides for; it tips over the same share,
 * counted from the end, shrinking to nothing and taking on the room's light as it does.
 */
const GONE = { depth: CASE.depth - 0.12, tip: 1.25, slide: 0.7 } as const;
/** The gold in a slit: how far behind the face it hangs, metres, and how bright. */
const SLIT = { depth: 0.06, level: 0.9 } as const;
/** A three's bar on the floor: how far from the face it is at full strength, where it ends, metres; and how bright while its letter is open and once it is set. */
const BAR = { full: 4.2, end: 5.8, open: 0.5, set: 0.7 } as const;
/** The lit edge: how far proud of the face it lies, metres, and how bright. */
const EDGE = { proud: 0.012, level: 1.6 } as const;
/** The room behind the opening: a lamp turned low, and lit (in its middle, at the middles of its edges, in its corners), as shares of the room's light. */
const LAMP = { low: [0.22, 0.14, 0.08], lit: [1.45, 0.9, 0.5] } as const;
/** What the lit room throws: the thread round its card and its light on the floor at the wall, as the gallery's rooms throw them; and how far short of the corridor's middle that light ends, metres. */
const THROWN = { thread: 0.5, spill: 0.16, short: 1.2 } as const;
/** The strands that lead here: how much of the pale paper's colour they show at the lane, and at the shelf. */
const LED = { from: 0.35, to: 0.9 } as const;

export interface Shelf {
  /** Everything of the shelf that is drawn here. */
  readonly object: THREE.Group;
  /** Light the wood and the books again from where the rover is (scene coordinates), and write every book's colour as it now stands. */
  relight(at: Readonly<Vec3Like>): void;
  /** Stand book `book`: `gone` 0 at home … 1 through into the room; `drawn` 0 proud … 1 drawn back among the others. Its colour follows at the next `relight`. */
  place(book: number, gone: number, drawn: number): void;
  /** The gold in three `three`'s slit: the slit reaches `half` metres either side of the three's middle, and shows `level` of the gold (0: none; over 1: a flare). */
  gold(three: number, half: number, level: number): void;
  /** Three `three`'s bar on the floor: as wide as its slit, at `level` (0 … 1, over 1 a flare), gold if its letter is `set`. */
  floor(three: number, half: number, level: number, set: boolean): void;
  /** The three that is aimed, or -1: its loose books brighten (at the next `relight`), and the edge of the shelf over it is lit. */
  aim(three: number): void;
  /** How far the room behind the opening is up: 0 a lamp turned low, 1 lit, with the thread round its card and its light on the floor. */
  room(level: number): void;
  dispose(): void;
}

/**
 * Build the shelf for `layout`. `light`: the lattice's additive material, or null for an inert
 * shelf. `still`: reduced motion. Throws only if three cannot make a buffer.
 */
export function makeShelf(layout: ShelfLayout, light: THREE.Material | null, still: boolean): Shelf {
  const B = layout.books;
  const side = LEDGE.side;
  /** Scene z `d` metres behind the face of the wall (less than 0: out in the corridor). */
  const zAt = (d: number): number => LEDGE.z + side * d;
  /** The slot, in scene y: the top of the bottom board and the underside of the shelf over it; and that shelf's top. */
  const y0 = LEDGE.y + LEDGE.slot[0];
  const y1 = LEDGE.y + LEDGE.slot[1];
  const y2 = y1 + CASE.board;
  const niche = LEDGE.niche;
  const group = new THREE.Group();
  group.name = 'tesseract-message';
  const owned: { dispose(): void }[] = [];

  /* ---------------------------------------------------------------- the wood */
  const positions: number[] = [];
  const normals: number[] = [];
  const tints: number[] = [];
  const indices: number[] = [];
  type P = readonly [number, number, number];
  /** A quad through four corners in order round it, each with its colour times `k`, turned to face (nx, ny, nz). */
  const quad = (c: readonly [P, P, P, P], nx: number, ny: number, nz: number, colors: readonly [THREE.Color, THREE.Color, THREE.Color, THREE.Color], k = 1): void => {
    const ax = c[1][0] - c[0][0];
    const ay = c[1][1] - c[0][1];
    const az = c[1][2] - c[0][2];
    const bx = c[2][0] - c[0][0];
    const by = c[2][1] - c[0][1];
    const bz = c[2][2] - c[0][2];
    const flip = (ay * bz - az * by) * nx + (az * bx - ax * bz) * ny + (ax * by - ay * bx) * nz < 0;
    const base = positions.length / 3;
    for (let i = 0; i < 4; i++) {
      const n = flip ? 3 - i : i;
      positions.push(c[n][0], c[n][1], c[n][2]);
      normals.push(nx, ny, nz);
      tints.push(colors[n].r * k, colors[n].g * k, colors[n].b * k);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const random = rng(120071);
  const tint = new THREE.Color();

  // The posts: a face to the corridor, and the two sides a book beside it looks at.
  for (const [x0, x1] of layout.posts) {
    quad([[x0, y0, zAt(0)], [x0, y1, zAt(0)], [x1, y1, zAt(0)], [x1, y0, zAt(0)]], 0, 0, -side, [WOOD.face, WOOD.face, WOOD.face, WOOD.face]);
    quad([[x0, y0, zAt(0)], [x0, y0, zAt(CASE.depth)], [x0, y1, zAt(CASE.depth)], [x0, y1, zAt(0)]], -1, 0, 0, [WOOD.under, WOOD.warm, WOOD.warm, WOOD.under]);
    quad([[x1, y0, zAt(0)], [x1, y0, zAt(CASE.depth)], [x1, y1, zAt(CASE.depth)], [x1, y1, zAt(0)]], 1, 0, 0, [WOOD.under, WOOD.warm, WOOD.warm, WOOD.under]);
  }
  // The room's light behind the slot, a piece to a letter: what shows in a slit, over the books and where one has gone.
  for (const [x0, x1] of layout.backs) {
    tint.copy(GLOW).lerp(ROOM_GOLD, random());
    quad([[x0, y0, zAt(CASE.depth)], [x0, y1, zAt(CASE.depth)], [x1, y1, zAt(CASE.depth)], [x1, y0, zAt(CASE.depth)]], 0, 0, -side, [tint, tint, tint, tint], ROOM_LEVEL * (0.72 + 0.5 * random()));
  }
  // The sill under the opening, in three lengths (a long quad is lit at its corners alone): its edge, its top, its underside.
  for (let n = 0; n < 3; n++) {
    const x0 = niche.x - niche.width / 2 + (niche.width * n) / 3;
    const x1 = niche.x - niche.width / 2 + (niche.width * (n + 1)) / 3;
    quad([[x0, y1, zAt(0)], [x0, y2, zAt(0)], [x1, y2, zAt(0)], [x1, y1, zAt(0)]], 0, 0, -side, [WOOD.face, WOOD.face, WOOD.face, WOOD.face]);
    quad([[x0, y2, zAt(0)], [x0, y2, zAt(CASE.depth)], [x1, y2, zAt(CASE.depth)], [x1, y2, zAt(0)]], 0, 1, 0, [WOOD.top, WOOD.lit, WOOD.lit, WOOD.top]);
    quad([[x0, y1, zAt(0)], [x0, y1, zAt(CASE.depth)], [x1, y1, zAt(CASE.depth)], [x1, y1, zAt(0)]], 0, -1, 0, [WOOD.under, WOOD.warm, WOOD.warm, WOOD.under]);
  }
  // The brass behind each letter's plate, standing on the edge of the shelf over the slot.
  for (const letter of layout.letters) {
    const x0 = letter.plate - PLATE.width / 2 - PLATE.rim;
    const x1 = letter.plate + PLATE.width / 2 + PLATE.rim;
    const z = zAt(-PLATE.proud / 2);
    quad([[x0, y2, z], [x0, y2 + PLATE.height + PLATE.rim, z], [x1, y2 + PLATE.height + PLATE.rim, z], [x1, y2, z]], 0, 0, -side, [BRASS, BRASS, BRASS, BRASS], 0.9);
  }
  /** Everything before this vertex is lit by the lantern; the room behind the opening, from here on, has its own light. */
  const lanterned = positions.length / 3;
  // The room behind the opening: the back of it, a bookcase's depth behind the face, as the gallery's rooms hang.
  const sheets: RoomSheets = { positions, normals, colors: tints, indices };
  const lamp: RoomLight = { middle: new THREE.Color(), edge: new THREE.Color(), rim: new THREE.Color() };
  if (light) {
    lamp.middle.set(ROOM).multiplyScalar(LAMP.low[0]);
    lamp.edge.set(ROOM).multiplyScalar(LAMP.low[1]);
    lamp.rim.set(ROOM).multiplyScalar(LAMP.low[2]);
  } else {
    lamp.middle.set(DARK_ROOM);
    lamp.edge.set(DARK_ROOM);
    lamp.rim.set(DARK_ROOM);
  }
  const lap = CASE.board / 2;
  hangRoom(sheets, lamp, 'z', zAt(CASE.depth), 0, -side, niche.x - niche.width / 2, niche.x + niche.width / 2, LEDGE.y + niche.span[0] - lap, LEDGE.y + niche.span[1] + lap);

  const woodGeometry = buildRooms(sheets);
  const woodColor = woodGeometry.getAttribute('color') as THREE.BufferAttribute;
  woodColor.setUsage(THREE.DynamicDrawUsage);
  const woodTint = woodColor.array as Float32Array;
  /** The wood's colours at full light, and where each of its points is. */
  const woodBase = new Float32Array(tints);
  const woodAt = new Float32Array(positions);
  // Unlit, a colour per vertex, not tone-mapped, one-sided: what the bookcases are drawn with.
  const woodMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const wood = new THREE.Mesh(woodGeometry, woodMaterial);
  wood.name = 'tesseract-message-wood';
  group.add(wood);
  owned.push(woodGeometry, woodMaterial);

  /* --------------------------------------------------------------- the books */
  const count = B.count;
  const { page, cover } = bookGeometry();
  owned.push(page, cover);
  const lit = glow('#ffffff', 1);
  /** Round the whole run and a little more: a book that goes stays inside it. */
  const around = new THREE.Sphere(new THREE.Vector3((LEDGE.x0 + LEDGE.x1) / 2, LEDGE.y + 1, LEDGE.z), (LEDGE.x1 - LEDGE.x0) / 2 + 3);
  const instanced = (name: string, part: THREE.BufferGeometry): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(part, lit, Math.max(1, count));
    mesh.name = name;
    mesh.count = count;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    (mesh.instanceMatrix.array as Float32Array).fill(0);
    // A colour each from the start: it is the program with one that is parked.
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 3), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.boundingSphere = around.clone();
    group.add(mesh);
    owned.push(mesh);
    return mesh;
  };
  const pages = instanced('tesseract-message-pages', page);
  const covers = instanced('tesseract-message-covers', cover);
  const pageMatrix = pages.instanceMatrix.array as Float32Array;
  const coverMatrix = covers.instanceMatrix.array as Float32Array;
  const pageColor = (pages.instanceColor as THREE.InstancedBufferAttribute).array as Float32Array;
  const coverColor = (covers.instanceColor as THREE.InstancedBufferAttribute).array as Float32Array;
  /** Every book's paper and cloth at full light. */
  const paper = new Float32Array(count * 3);
  const cloth = new Float32Array(count * 3);
  for (let b = 0; b < count; b++) {
    const p = PAPER[B.paper[b]];
    const c = CLOTH[B.cloth[b]];
    paper[b * 3] = p.r * B.pageLevel[b];
    paper[b * 3 + 1] = p.g * B.pageLevel[b];
    paper[b * 3 + 2] = p.b * B.pageLevel[b];
    cloth[b * 3] = c.r * B.coverLevel[b];
    cloth[b * 3 + 1] = c.g * B.coverLevel[b];
    cloth[b * 3 + 2] = c.b * B.coverLevel[b];
  }
  /** How far each loose book has drawn back, and how far each book's colour has gone over to the room's light. */
  const drawnOf = new Float32Array(count);
  const fadeOf = new Float32Array(count);
  /** The three that is aimed, or -1. */
  let aimed = -1;

  const place = (b: number, gone: number, drawn: number): void => {
    const o = b * 16;
    drawnOf[b] = drawn;
    if (gone >= 1) {
      // Through: not drawn at all (photo mode's orbit can stand behind the wall).
      pageMatrix.fill(0, o, o + 16);
      coverMatrix.fill(0, o, o + 16);
      fadeOf[b] = 0;
    } else {
      const loose = B.three[b] >= 0;
      const home = loose ? B.depth[b] + (B.back[b] - B.depth[b]) * drawn : B.depth[b];
      // Sliding back, then tipping into the room and shrinking as it tips; with reduced motion it stands where it is.
      const tipped = still ? 0 : smooth((gone - (1 - GONE.slide)) / GONE.slide);
      const d = still ? home : home + (GONE.depth - home) * smooth(gone / GONE.slide);
      const turn = GONE.tip * tipped;
      const left = 1 - tipped;
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      const thick = B.width[b];
      const tall = B.tall[b] * left;
      const deep = B.deep[b] * left;
      // The unit book (0..1 along the shelf, up, and into the wall) set in the scene: its shelf
      // runs the way (side, 0, 0), its wall lies the way (0, 0, side), which is right-handed
      // for either wall. Tipping turns its height towards the wall about its foot.
      pageMatrix[o] = coverMatrix[o] = side * thick;
      pageMatrix[o + 1] = coverMatrix[o + 1] = 0;
      pageMatrix[o + 2] = coverMatrix[o + 2] = 0;
      pageMatrix[o + 3] = coverMatrix[o + 3] = 0;
      pageMatrix[o + 4] = coverMatrix[o + 4] = 0;
      pageMatrix[o + 5] = coverMatrix[o + 5] = cos * tall;
      pageMatrix[o + 6] = coverMatrix[o + 6] = side * sin * tall;
      pageMatrix[o + 7] = coverMatrix[o + 7] = 0;
      pageMatrix[o + 8] = coverMatrix[o + 8] = 0;
      pageMatrix[o + 9] = coverMatrix[o + 9] = -sin * deep;
      pageMatrix[o + 10] = coverMatrix[o + 10] = side * cos * deep;
      pageMatrix[o + 11] = coverMatrix[o + 11] = 0;
      pageMatrix[o + 12] = coverMatrix[o + 12] = side < 0 ? B.x[b] + thick : B.x[b];
      pageMatrix[o + 13] = coverMatrix[o + 13] = y0;
      pageMatrix[o + 14] = coverMatrix[o + 14] = zAt(d);
      pageMatrix[o + 15] = coverMatrix[o + 15] = 1;
      fadeOf[b] = still ? gone : tipped;
    }
    pages.instanceMatrix.needsUpdate = true;
    covers.instanceMatrix.needsUpdate = true;
  };
  for (let b = 0; b < count; b++) place(b, 0, 0);

  /* --------------------------------------------------------------- the light */
  const threes = layout.threes;
  let lightGeometry: THREE.BufferGeometry | null = null;
  let lightAt: Float32Array | null = null;
  let lightTint: Float32Array | null = null;
  let lightPosition: THREE.BufferAttribute | null = null;
  let lightColor: THREE.BufferAttribute | null = null;
  /** Where each part begins in the light's points: the slits (four a three), the bars (eight a three), the lit edge, the window's light on the floor, and (to the end) the thread round the card. */
  let slitAt = 0;
  let barAt = 0;
  let edgeAt = 0;
  let spillAt = 0;
  let threadAt = 0;
  /** The floor's light lies this high, and the middle of each three. */
  const floorY = LEDGE.y + SPILL_LIFT;
  const middle = (k: number): number => (threes[k].x0 + threes[k].x1) / 2;
  if (light) {
    const built = new LightBuilder();
    const none = new THREE.Color(0, 0, 0);
    const dark = [none, none, none, none];
    /** Points laid so far: a sheet is four, a thread eight (place.ts `LightBuilder`). */
    let points = 0;
    // The gold in the slits: a sheet a three, a little behind the face, as high as the slot.
    slitAt = points;
    for (let k = 0; k < threes.length; k++) {
      const x = middle(k);
      built.sheet([[x, y0, zAt(SLIT.depth)], [x, y0, zAt(SLIT.depth)], [x, y1, zAt(SLIT.depth)], [x, y1, zAt(SLIT.depth)]], dark);
      points += 4;
    }
    // The bars on the floor: from the face at full strength, then fading to nothing.
    barAt = points;
    for (let k = 0; k < threes.length; k++) {
      const x = middle(k);
      built.sheet([[x, floorY, zAt(0)], [x, floorY, zAt(0)], [x, floorY, zAt(-BAR.full)], [x, floorY, zAt(-BAR.full)]], dark);
      built.sheet([[x, floorY, zAt(-BAR.full)], [x, floorY, zAt(-BAR.full)], [x, floorY, zAt(-BAR.end)], [x, floorY, zAt(-BAR.end)]], dark);
      points += 8;
    }
    // The lit edge: the face of the board over the three that is aimed.
    edgeAt = points;
    const mid = (LEDGE.x0 + LEDGE.x1) / 2;
    built.sheet([[mid, y1, zAt(-EDGE.proud)], [mid, y1, zAt(-EDGE.proud)], [mid, y2, zAt(-EDGE.proud)], [mid, y2, zAt(-EDGE.proud)]], dark);
    points += 4;
    // The window's light on the floor: dark until the room comes up.
    spillAt = points;
    const reach = LEDGE.mid + side * THROWN.short;
    built.sheet([[niche.x - niche.width / 2, floorY, zAt(0)], [niche.x + niche.width / 2, floorY, zAt(0)], [niche.x + niche.width / 2, floorY, reach], [niche.x - niche.width / 2, floorY, reach]], dark);
    points += 4;
    // The two strands that lead here, each in two threads: brighter the way they lead. They are laid once and never rewritten.
    const y = LEDGE.y + LURE.lift;
    for (const lure of layout.lures) {
      const first = Math.abs(lure.z1 - lure.z0);
      const second = Math.abs(lure.x1 - lure.x);
      const turn = LED.from + (LED.to - LED.from) * (first / (first + second));
      const { r, g, b } = PALE.tone;
      built.thread(2, lure.x, y, lure.z0, lure.x, y, lure.z1, LURE.thick, r * LED.from, g * LED.from, b * LED.from, r * turn, g * turn, b * turn);
      built.thread(0, lure.x, y, lure.z1, lure.x1, y, lure.z1, LURE.thick, r * turn, g * turn, b * turn, r * LED.to, g * LED.to, b * LED.to);
      points += 16;
    }
    // LAST, the thread round the card in the window, as the gallery's cards have it: dark until
    // the room comes up. Everything from here to the end of the light is that thread, however
    // many points windows.ts lays it in.
    threadAt = points;
    const sill = LEDGE.y + niche.span[0] + PANEL_LIFT;
    thread(built, none, 'z', zAt(INSET - 0.03), niche.x - CARD.width / 2 - 0.1, niche.x + CARD.width / 2 + 0.1, sill - 0.1, sill + CARD.height + 0.1, []);
    lightGeometry = built.build();
    lightPosition = lightGeometry.getAttribute('position') as THREE.BufferAttribute;
    lightColor = lightGeometry.getAttribute('color') as THREE.BufferAttribute;
    lightPosition.setUsage(THREE.DynamicDrawUsage);
    lightColor.setUsage(THREE.DynamicDrawUsage);
    lightAt = lightPosition.array as Float32Array;
    lightTint = lightColor.array as Float32Array;
    // Its points move: one sphere round all it can ever show, from the lane's mouth to the shelf.
    const z0 = layout.lures.length > 0 ? layout.lures[0].z0 : LEDGE.mid;
    lightGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(mid, LEDGE.y + 1, (z0 + LEDGE.z) / 2), Math.hypot((LEDGE.x1 - LEDGE.x0) / 2 + 3, (z0 - LEDGE.z) / 2 + 3) + 2);
    const beams = new THREE.Mesh(lightGeometry, light);
    beams.name = 'tesseract-message-light';
    group.add(beams);
    owned.push(lightGeometry);
  }

  /** A sheet's four points from `at`: `x0` for the first and the last, `x1` for the two between (the order every sheet above was laid in). */
  const span = (at: number, x0: number, x1: number): void => {
    if (!lightAt || !lightPosition) return;
    lightAt[at * 3] = lightAt[(at + 3) * 3] = x0;
    lightAt[(at + 1) * 3] = lightAt[(at + 2) * 3] = x1;
    lightPosition.needsUpdate = true;
  };
  /** `points` points from `at` in one colour. */
  const paint = (at: number, points: number, r: number, g: number, b: number): void => {
    if (!lightTint || !lightColor) return;
    for (let i = at * 3; i < (at + points) * 3; i += 3) {
      lightTint[i] = r;
      lightTint[i + 1] = g;
      lightTint[i + 2] = b;
    }
    lightColor.needsUpdate = true;
  };
  /** The gold of a thread and of a letter that is set, and the room's own light. */
  const golden = new THREE.Color(THREAD);
  const warm = new THREE.Color(ROOM);

  /** How much of the room's light point (i, j) of the room behind the opening shows with the room `level` up: its nine points are three rows of three, as `hangRoom` lays them, the middle one the brightest. */
  const lampAt = (i: number, j: number, level: number): number => {
    const part = i === 1 && j === 1 ? 0 : i === 1 || j === 1 ? 1 : 2;
    return LAMP.low[part] + (LAMP.lit[part] - LAMP.low[part]) * level;
  };

  /** How much of its colour something that far from the rover shows: the stacks' lantern. */
  const lantern = (dx: number, dy: number, dz: number): number => {
    const k = 1 - (Math.sqrt(dx * dx + dy * dy + dz * dz) - LANTERN.full) / (LANTERN.black - LANTERN.full);
    return k <= 0 ? 0 : k >= 1 ? 1 : Math.pow(k, LANTERN.curve);
  };
  /** The room's light as a book that goes takes it on. */
  const glowR = GLOW.r * ROOM_LEVEL;
  const glowG = GLOW.g * ROOM_LEVEL;
  const glowB = GLOW.b * ROOM_LEVEL;

  return {
    object: group,

    relight(at) {
      for (let v = 0; v < lanterned; v++) {
        const o = v * 3;
        const k = lantern(woodAt[o] - at.x, woodAt[o + 1] - at.y, woodAt[o + 2] - at.z);
        woodTint[o] = woodBase[o] * k;
        woodTint[o + 1] = woodBase[o + 1] * k;
        woodTint[o + 2] = woodBase[o + 2] * k;
      }
      woodColor.needsUpdate = true;
      for (let b = 0; b < count; b++) {
        const o = b * 3;
        const k = lantern(B.x[b] + B.width[b] / 2 - at.x, y0 + B.tall[b] / 2 - at.y, LEDGE.z - at.z);
        let pr = paper[o] * k;
        let pg = paper[o + 1] * k;
        let pb = paper[o + 2] * k;
        let cr = cloth[o] * k;
        let cg = cloth[o + 1] * k;
        let cb = cloth[o + 2] * k;
        const three = B.three[b];
        if (three >= 0) {
          // A loose book: pale, and never dark; drawn back among the others it is ordinary paper.
          const proud = 1 - drawnOf[b];
          const pale = three === aimed ? PALE.aimed : Math.max(PALE.near * k, PALE.least);
          pr += (PALE.tone.r * pale - pr) * proud;
          pg += (PALE.tone.g * pale - pg) * proud;
          pb += (PALE.tone.b * pale - pb) * proud;
          cr += (PALE.tone.r * pale * PALE.cloth - cr) * proud;
          cg += (PALE.tone.g * pale * PALE.cloth - cg) * proud;
          cb += (PALE.tone.b * pale * PALE.cloth - cb) * proud;
        }
        const fade = fadeOf[b];
        if (fade > 0) {
          // On its way into the room: it takes on the room's light.
          pr += (glowR * k - pr) * fade;
          pg += (glowG * k - pg) * fade;
          pb += (glowB * k - pb) * fade;
          cr += (glowR * k - cr) * fade;
          cg += (glowG * k - cg) * fade;
          cb += (glowB * k - cb) * fade;
        }
        pageColor[o] = pr;
        pageColor[o + 1] = pg;
        pageColor[o + 2] = pb;
        coverColor[o] = cr;
        coverColor[o + 1] = cg;
        coverColor[o + 2] = cb;
      }
      (pages.instanceColor as THREE.InstancedBufferAttribute).needsUpdate = true;
      (covers.instanceColor as THREE.InstancedBufferAttribute).needsUpdate = true;
    },

    place,

    gold(three, half, level) {
      if (three < 0 || three >= threes.length) return;
      const x = middle(three);
      const at = slitAt + three * 4;
      span(at, x - half, x + half);
      const k = SLIT.level * level;
      paint(at, 4, golden.r * k, golden.g * k, golden.b * k);
    },

    floor(three, half, level, set) {
      if (three < 0 || three >= threes.length || !lightTint) return;
      const x = middle(three);
      const at = barAt + three * 8;
      span(at, x - half, x + half);
      span(at + 4, x - half, x + half);
      const tone = set ? golden : warm;
      const k = (set ? BAR.set : BAR.open) * level;
      // Full from the face to where it begins to fade; nothing at its far edge.
      paint(at, 6, tone.r * k, tone.g * k, tone.b * k);
      paint(at + 6, 2, 0, 0, 0);
    },

    aim(three) {
      aimed = three >= 0 && three < threes.length ? three : -1;
      if (aimed < 0) {
        paint(edgeAt, 4, 0, 0, 0);
        return;
      }
      span(edgeAt, threes[aimed].x0, threes[aimed].x1);
      paint(edgeAt, 4, golden.r * EDGE.level, golden.g * EDGE.level, golden.b * EDGE.level);
    },

    room(level) {
      if (!lightTint) return;
      const up = Math.min(1, Math.max(0, level));
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i < 3; i++) {
          const o = (lanterned + i + 3 * j) * 3;
          const k = lampAt(i, j, up);
          woodTint[o] = warm.r * k;
          woodTint[o + 1] = warm.g * k;
          woodTint[o + 2] = warm.b * k;
        }
      }
      woodColor.needsUpdate = true;
      const strand = THROWN.thread * up;
      paint(threadAt, lightTint.length / 3 - threadAt, golden.r * strand, golden.g * strand, golden.b * strand);
      const spill = THROWN.spill * up;
      paint(spillAt, 2, warm.r * spill, warm.g * spill, warm.b * spill);
    },

    dispose() {
      group.removeFromParent();
      for (const item of owned) item.dispose();
      owned.length = 0;
    },
  };
}
