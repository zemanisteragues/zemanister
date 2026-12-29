/**
 * The tesseract's windows: time laid out along the lane, one world to a gap in the shelves.
 *
 *   the windows   one per world, in the worlds' own order (WORLD_IDS: outward from the sun, the
 *                 black hole last), three to each stretch of wall between two crossings, left
 *                 and right by turns; the lane has a slot fewer than there are worlds, so the
 *                 last two face each other across it (place.ts `windowAt`), the black hole's
 *                 own window opposite the one before it. Each is a bay of the lane's bookcase
 *                 whose books are missing
 *                 (shelves.ts leaves the opening): through it, set back behind the shelf, hangs
 *                 a panel with the world's small picture (`WorldDef.words.glyph`, drawn as the
 *                 interface draws it) over a card: the world's name, its chapter's title and
 *                 the chapter's opening line. The room at that moment. It is LIT when the
 *                 passport holds that world's stamp: the room behind the panel glows, a thread
 *                 of gold runs round the panel and its light lies on the glass. Otherwise the
 *                 room is dark, the panel is dimmed and says "Not yet visited" in place of the
 *                 opening line. The room is the back of the opening, a bookcase's depth behind
 *                 the face of the wall: opaque, and seen from the lane only (`roomsOf`).
 *   the present   in the wall across the lane's east end, the widest and brightest opening:
 *                 the headline of the Now page and the owner's one line for the middle of the
 *                 hole (`content.now.center`).
 *   the plaque    a plate under the glass beside where a rover arrives, which says what this
 *                 place is after. Its card is the one place the film is named.
 *
 * Driving past a window puts its card on the HUD (an interactable in the middle of the lane
 * abeam of it, as on the pier); using it opens the written page at that world's chapter. Two
 * windows that face each other share that middle, so each of the two has its prompt off it,
 * towards its own wall (`FACING`): the later one 3.0 m, the earlier 3.4 m. A rover on the
 * lane's exact middle is then nearer the later, which is the window of the world it is in;
 * a metre towards the other wall, nearer that one's.
 *
 *   the gallery   deeper in the lattice, three corridors of further gaps in the shelves
 *                 (place.ts `GALLERY` says where): what the owner has done, one entry to a
 *                 gap. The experience hangs in the corridor straight over the lane, the oldest
 *                 furthest west, as the lane itself runs from then to now; the skills two rows
 *                 north on the lane's level; the projects in the far top row. Each is a lit
 *                 room with one printed card in it, a thread of gold round the card and its
 *                 light on the corridor's floor; a gap the content has no entry for is a dark
 *                 room and nothing else. Drifting past one puts its card on the HUD; using it
 *                 does what the moon's project pads do: a project that has a page of its own
 *                 opens it, everything else opens the written portfolio. It is printed once,
 *                 when the place is built: nothing about it changes with the passport.
 *
 * EVERY WORD about the owner is the content's: the chapters' titles and intros, `content.now`,
 * and for the gallery `content.experience`, `content.skills` and `content.projects` as they
 * are written. A chapter or a Now page that is still a stand-in carries PLACEHOLDER_LABEL in
 * its kicker and in a tag, and is drawn as a card set aside, as the chapter boards draw it.
 * (The gallery's three lists carry no such flag, so there is nothing to mark; the only words
 * on its cards that are not the content's are two labels: "Skills", the page view's own
 * heading for that list, and "Year", as the moon's project boards label it.)
 *
 * COST. One texture for everything printed (the kit's panel atlas; the pictures are painted
 * into cells of the same canvas), one mesh for all the faces, one for the rooms behind them
 * (unlit, a colour per vertex: the kit's batch program, as the bookcases are drawn) and one
 * mesh of light for what the lit windows and the present throw: three draw calls. Nothing is
 * drawn until `dress`: once as the place is built, and again whenever the passport has changed
 * since (when a rover next arrives, or at once if one is inside). A `dress` that throws leaves
 * what was drawn before as it was; only the cards for the HUD are the new ones by then.
 * The gallery is the same three again, with an atlas of its own: one cell a card.
 */
import * as THREE from 'three';
import { PALETTE, PLACEHOLDER_LABEL, WORLDS, WORLD_IDS, arrivalFigure, chapterOf } from '../../../../config';
import { passport } from '../../../../core/passport';
import { chapterPrompt } from '../../../../world/dress';
import { makeTextMaterial, makeTextPanelAtlas, type PanelAtlas, type PanelAtlasCell } from '../../../../world/text';
import type { AudioSystem, CardData, GameContext, Interactable, WorldGlyph, WorldId } from '../../../../types';
import { ACCENT, LIGHT, WORLD } from '../layout';
import { CASE, GALLERY, HEIGHT, INSET, LANE, LightBuilder, OPENING, PLAQUE, PRESENT, openingSpan, sceneX, sceneZ, windowAt, windowSide, type Niche } from './place';

const TAU = Math.PI * 2;
/** A window's card and its picture, metres; both are twice as wide as high. */
export const CARD = { width: 6.4, height: 3.2 } as const;
export const GLYPH = { width: 3.6, height: 1.8 } as const;
/** The gap between the card and the picture over it. */
const GAP = 0.25;
/** The present's card, and how far over the sill of its opening it hangs. */
const NOW = { width: 8.4, height: 3.84, lift: 0.55 } as const;
/** What a window that is not lit is drawn in (a warm grey: nothing in here is the hole's violet), and how far its print is put out. */
const DIM = '#8a8275';
const SHADE = 'rgba(8, 6, 4, 0.62)';
/** The line of a window whose world's stamp is not in the passport. */
const UNVISITED = 'Not yet visited. This window lights when its stamp is in the passport.';
/** The plaque: its id, its brass, and what it says. Its text is the only place a visitor reads the film's name. */
export const PLAQUE_ID = 'blackhole:tesseract:plaque';
const BRASS = '#d9a441';
const PLAQUE_CARD: CardData = {
  title: 'The Tesseract',
  body: 'A homage to the tesseract in the film Interstellar. Each gap in the shelves looks onto one of the worlds.',
  accent: BRASS,
};
/** The light of a lit room, a room nobody has been to, and the thread round a lit room's panel. */
export const ROOM = '#ffb866';
export const DARK_ROOM = '#0d0c0e';
export const THREAD = '#ffd391';
const HEX = /^#[0-9a-f]{6}$/i;

/** One window as it stands: whose it is, and whether it is lit. */
export interface WindowState {
  id: WorldId;
  lit: boolean;
}

export interface Windows {
  /** The rooms, the faces and what the lit ones throw. Empty until `dress`. */
  readonly object: THREE.Group;
  /**
   * One per world, in the worlds' order: its card on the HUD while the rover is abeam of its
   * window. NOT listed here: whoever owns the place lists them while a rover is in it.
   */
  readonly items: readonly Interactable[];
  /** The plaque's card on the HUD while the rover is beside it. Not listed here either. */
  readonly plaque: Interactable;
  /** The present's card: also the card of the pad that leads back. */
  readonly now: CardData;
  /**
   * Where each window's card comes up, for a test: its world, the middle of the lane abeam of
   * it (of two windows that face each other: `FACING` metres off that middle, towards its own
   * wall), and the side it is on.
   */
  readonly spots: readonly { id: WorldId; x: number; z: number; side: 'north' | 'south' }[];
  /** What the windows showed when they were last dressed. */
  readonly state: readonly WindowState[];
  /** Draw everything as the passport stands now. */
  dress(): void;
  dispose(): void;
}

/** Where window `index` hangs: metres along the lane, and its side (-1 north, the traveller's left; +1 south). */
const along = windowAt;
const sideOf = windowSide;
/**
 * Two windows that face each other across the lane (place.ts `windowAt` holds a window past
 * the last slot on the last slot): how far off the lane's middle each has its prompt, towards
 * its own wall, metres. The later of the two is the nearer to the middle. (With both as far
 * off, a rover on the middle was as near the one as the other, and the first listed kept it.)
 */
const FACING = { later: 3.0, earlier: 3.4 } as const;
/** How far across the lane window `index` has its prompt, metres (south positive): 0, the lane's middle, unless another window shares its place along the lane. */
function promptAcross(index: number): number {
  for (let other = 0; other < WORLD_IDS.length; other++) {
    if (other !== index && along(other) === along(index)) return sideOf(index) * (index > other ? FACING.later : FACING.earlier);
  }
  return 0;
}

/** Only a well-formed colour reaches the canvas. */
const hex = (value: string | undefined): string => (value !== undefined && HEX.test(value) ? value : '#8a88a0');

/** How flat a plane tilted `tilt` degrees to the eye is drawn (0 edge-on, 90 face-on), as the interface has it (ui/planet.ts): never so flat that it is lost. */
const flatness = (tilt: number): number => Math.max(0.06, Math.sin((Math.min(Math.max(tilt, 0), 90) * Math.PI) / 180));
/** The inner edge of a ring habitat's band, in the radii of its outer edge: the interface's own number (ui/planet.ts `WHEEL_INNER`). */
const WHEEL_INNER = 0.66;

/**
 * A glyph's ring as it is drawn, clamped as the interface clamps it (ui/planet.ts): its inner
 * and outer edge in body radii, and how flat its tilt lays it (1: a circle, seen face-on).
 */
function ringShape(glyph: WorldGlyph): { inner: number; outer: number; squash: number } | null {
  const ring = glyph.ring;
  if (!ring) return null;
  const squash = flatness(ring.tilt);
  const inner = Math.max(1.02, Math.min(ring.inner, ring.outer));
  const outer = Math.max(inner + 0.05, ring.outer);
  return { inner, outer, squash };
}

/**
 * The body's radius for a picture in a cell `w` by `h` pixels: three eighths of the cell's
 * height, or less where the ring would not fit. The interface lets a ring reach out of its
 * box; a cell of the atlas is clipped (its neighbours are other windows), and a ring that
 * stands nearly face-on (Uranus's) reaches as far up and down as it does to the sides: there
 * the whole picture is drawn smaller rather than cut off flat. A ring habitat IS its band:
 * the band's outer edge is where a body's limb would be, and whatever else the glyph names
 * (a ring round it) is not drawn, as the interface does not draw it.
 */
function glyphRadius(glyph: WorldGlyph, w: number, h: number): number {
  const body = h * 0.375;
  if (glyph.wheel) return body;
  const shape = ringShape(glyph);
  if (!shape) return body;
  return Math.min(body, (h * 0.47) / (shape.outer * shape.squash), (w * 0.47) / shape.outer);
}

/**
 * Half of a tilted band from `inner` to `outer` round the origin, in the units `g` is scaled
 * to: the far half arches over the middle, the near half lies across it.
 */
function bandHalf(g: CanvasRenderingContext2D, inner: number, outer: number, squash: number, near: boolean, color: string, opacity: number): void {
  g.beginPath();
  g.ellipse(0, 0, outer, outer * squash, 0, Math.PI, near ? 0 : TAU, near);
  g.lineTo(inner, 0);
  g.ellipse(0, 0, inner, inner * squash, 0, near ? 0 : TAU, Math.PI, !near);
  g.closePath();
  g.globalAlpha = opacity;
  g.fillStyle = color;
  g.fill();
  g.globalAlpha = 1;
}

/**
 * A world's small picture, as the interface draws it (ui/planet.ts), on a canvas: a lit disc
 * with a shaded side, cloud bands and flat patches, a ring passing behind and in front, for
 * the black hole a dark disc with a bright rim, or for a ring habitat a tilted band with
 * nothing in the middle. `radius` is the body's, in pixels.
 */
function paintGlyph(g: CanvasRenderingContext2D, cx: number, cy: number, radius: number, glyph: WorldGlyph): void {
  const wheel = glyph.wheel;
  if (wheel) {
    // No disc: the far half of the band shows the land on its inner face, the near half the
    // hull, and a thin bright line runs round the opening, in the glyph's lit colour.
    const tip = flatness(wheel.tilt);
    g.save();
    g.translate(cx, cy);
    g.scale(radius, radius);
    bandHalf(g, WHEEL_INNER, 1, tip, false, hex(wheel.land), 1);
    bandHalf(g, WHEEL_INNER, 1, tip, true, hex(wheel.rim), 1);
    g.beginPath();
    g.ellipse(0, 0, WHEEL_INNER, WHEEL_INNER * tip, 0, 0, TAU);
    g.lineWidth = 0.08;
    g.strokeStyle = hex(glyph.base);
    g.stroke();
    g.restore();
    return;
  }
  const ring = glyph.ring;
  const shape = ringShape(glyph);
  const squash = shape ? shape.squash : 0;
  const inner = shape ? shape.inner : 0;
  const outer = shape ? shape.outer : 0;
  /** Half of the ring's band: the far half arches over the body, the near half lies across it. */
  const half = (near: boolean, opacity: number): void => {
    if (ring) bandHalf(g, inner, outer, squash, near, hex(ring.color), opacity);
  };

  g.save();
  g.translate(cx, cy);
  g.scale(radius, radius);
  half(false, glyph.hole ? 0.75 : 0.6);
  if (glyph.hole) {
    // Nothing is lit: a dark disc, and the light bent round its edge.
    g.beginPath();
    g.arc(0, 0, 1, 0, TAU);
    g.fillStyle = hex(glyph.base);
    g.fill();
    g.beginPath();
    g.arc(0, 0, 1.03, 0, TAU);
    g.lineWidth = 0.1;
    g.strokeStyle = hex(glyph.hole.glow);
    g.stroke();
  } else {
    g.save();
    g.beginPath();
    g.arc(0, 0, 1, 0, TAU);
    g.clip();
    g.fillStyle = hex(glyph.base);
    g.fillRect(-1, -1, 2, 2);
    const bands = glyph.bands ?? [];
    bands.forEach((color, index) => {
      g.fillStyle = hex(color);
      g.fillRect(-1, -1 + (2 * index) / bands.length, 2, 2 / bands.length + 0.01);
    });
    for (const patch of glyph.patches ?? []) {
      if (patch.points.length < 3) continue;
      g.beginPath();
      patch.points.forEach(([x, y], n) => (n === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
      g.closePath();
      g.fillStyle = hex(patch.color);
      g.fill();
    }
    // The side away from the light: what is left of the disc outside a circle set towards the sun.
    g.beginPath();
    g.rect(-2, -2, 4, 4);
    g.moveTo(0.7, -0.26);
    g.arc(-0.34, -0.26, 1.04, 0, TAU);
    g.globalAlpha = 0.72;
    g.fillStyle = hex(glyph.shade);
    g.fill('evenodd');
    g.globalAlpha = 1;
    g.restore();
  }
  half(true, glyph.hole ? 1 : 0.92);
  g.restore();
}

/** A quad `w` by `h` that faces the way `heading` looks (types.ts: 0 looks north), with the atlas cell `uv` on it, appended to the arrays. */
export function face(positions: number[], normals: number[], uvs: number[], indices: number[], x: number, y: number, z: number, heading: number, w: number, h: number, uv: { u0: number; v0: number; u1: number; v1: number }): void {
  const base = positions.length / 3;
  // The reader's right, seen from in front of it; the texture's left edge is at the reader's left.
  const rx = -Math.cos(heading);
  const rz = Math.sin(heading);
  const corners: readonly [number, number, number, number][] = [
    [-w / 2, -h / 2, uv.u0, uv.v0],
    [w / 2, -h / 2, uv.u1, uv.v0],
    [w / 2, h / 2, uv.u1, uv.v1],
    [-w / 2, h / 2, uv.u0, uv.v1],
  ];
  for (const [across, up, u, v] of corners) {
    positions.push(x + rx * across, y + up, z + rz * across);
    normals.push(-Math.sin(heading), 0, -Math.cos(heading));
    uvs.push(u, v);
  }
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/**
 * A quad `w` across the lane by `d` along it, lying flat and facing up, read by a traveller
 * who heads east: the top of its print to the east, its left edge to the north.
 */
function flat(positions: number[], normals: number[], uvs: number[], indices: number[], x: number, y: number, z: number, w: number, d: number, uv: { u0: number; v0: number; u1: number; v1: number }): void {
  const base = positions.length / 3;
  const corners: readonly [number, number, number, number][] = [
    [-w / 2, -d / 2, uv.u0, uv.v0],
    [w / 2, -d / 2, uv.u1, uv.v0],
    [w / 2, d / 2, uv.u1, uv.v1],
    [-w / 2, d / 2, uv.u0, uv.v1],
  ];
  for (const [across, up, u, v] of corners) {
    positions.push(x + up, y, z + across);
    normals.push(0, 1, 0);
    uvs.push(u, v);
  }
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** What one mesh of rooms is collected in: its points, their normals, a colour each, and its triangles. */
export interface RoomSheets {
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
}
/** How a room is lit: in its middle, at the middles of its edges, and in its corners. */
export interface RoomLight {
  middle: THREE.Color;
  edge: THREE.Color;
  rim: THREE.Color;
}

/**
 * One room: a sheet in the plane `fixed` of `axis` (the scene's x or z), from `a0` to `a1`
 * along the other and from `y0` to `y1`, turned to face (nx, 0, nz). Nine points, the
 * middle one the brightest, and four quarters, each cut from the middle to its corner.
 */
export function room(sheets: RoomSheets, light: RoomLight, axis: 'x' | 'z', fixed: number, nx: number, nz: number, a0: number, a1: number, y0: number, y1: number): void {
  const { positions, normals, colors, indices } = sheets;
  const base = positions.length / 3;
  for (let j = 0; j < 3; j++) {
    const y = j === 0 ? y0 : j === 1 ? (y0 + y1) / 2 : y1;
    for (let i = 0; i < 3; i++) {
      const a = i === 0 ? a0 : i === 1 ? (a0 + a1) / 2 : a1;
      const color = i === 1 && j === 1 ? light.middle : i === 1 || j === 1 ? light.edge : light.rim;
      if (axis === 'z') positions.push(a, y, fixed);
      else positions.push(fixed, y, a);
      normals.push(nx, 0, nz);
      colors.push(color.r, color.g, color.b);
    }
  }
  const centre = base + 4;
  /** The triangle of the middle and two more points, wound so that its front is the room's. */
  const turned = (p: number, q: number): void => {
    const ax = positions[p * 3] - positions[centre * 3];
    const ay = positions[p * 3 + 1] - positions[centre * 3 + 1];
    const az = positions[p * 3 + 2] - positions[centre * 3 + 2];
    const bx = positions[q * 3] - positions[centre * 3];
    const by = positions[q * 3 + 1] - positions[centre * 3 + 1];
    const bz = positions[q * 3 + 2] - positions[centre * 3 + 2];
    if ((ay * bz - az * by) * nx + (ax * by - ay * bx) * nz > 0) indices.push(centre, p, q);
    else indices.push(centre, q, p);
  };
  for (const [i, j] of [[0, 0], [2, 0], [2, 2], [0, 2]]) {
    const corner = base + i + 3 * j;
    turned(base + i + 3, corner);
    turned(corner, base + 1 + 3 * j);
  }
}

/** The rooms collected in `sheets`, as one geometry. */
export function buildRooms(sheets: RoomSheets): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(sheets.positions, 3));
  // Nothing reads the normals: the parked program is the one for geometry that has them
  // (place.ts, WHAT IT DRAWS WITH).
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(sheets.normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(sheets.colors, 3));
  geometry.setIndex(sheets.indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/** How thick the thread round a panel is, metres. */
const THREAD_WIDTH = 0.06;

/** A thread of `tint` round a panel from (a0, y0) to (a1, y1) in the plane `fixed` of `axis` (the scene's x or z), with rails at the heights `rails`. */
export function thread(built: LightBuilder, tint: THREE.Color, axis: 'x' | 'z', fixed: number, a0: number, a1: number, y0: number, y1: number, rails: readonly number[]): void {
  const { r, g, b } = tint;
  for (const y of [y0, ...rails, y1]) {
    if (axis === 'z') built.strand(a0, y, fixed, a1, y, fixed, THREAD_WIDTH, r, g, b, r, g, b);
    else built.strand(fixed, y, a0, fixed, y, a1, THREAD_WIDTH, r, g, b, r, g, b);
  }
  for (const a of [a0, a1]) {
    if (axis === 'z') built.strand(a, y0, fixed, a, y1, fixed, THREAD_WIDTH, r, g, b, r, g, b);
    else built.strand(fixed, y0, a, fixed, y1, a, THREAD_WIDTH, r, g, b, r, g, b);
  }
}

/** Pixels across an ordinary cell of the printed atlases, by the detail level. */
export const cellWidthFor = (detail: number): number => (detail >= 0.9 ? 560 : detail >= 0.6 ? 448 : 352);

export function makeWindows(ctx: GameContext, light: THREE.Material): Windows {
  const content = ctx.content;
  const now = content.now;
  const cellWidth = cellWidthFor(ctx.quality.settings.detail);
  const group = new THREE.Group();
  group.name = 'tesseract-windows';

  // Where things hang in an opening: the card and the picture over it in the middle of a
  // window's, the present's card a little over its sill.
  const [windowLow, windowHigh] = openingSpan(OPENING.rows);
  const sill = windowLow + (windowHigh - windowLow - CARD.height - GAP - GLYPH.height) / 2;
  const [presentLow, presentHigh] = openingSpan(PRESENT.rows);
  const nowSill = presentLow + NOW.lift;

  /** The card of one world's window, and whether its words are a stand-in. */
  const cardOf = (id: WorldId, lit: boolean): { card: CardData; placeholder: boolean } => {
    const world = WORLDS[id];
    const chapter = chapterOf(content, id);
    // The black hole's chapter is the Now page: its headline is the opening line.
    const own = id === WORLD;
    const placeholder = own ? now.placeholder : chapter.placeholder;
    return {
      placeholder,
      card: {
        kicker: placeholder ? `${PLACEHOLDER_LABEL} · ${world.name}` : world.name,
        title: chapter.title,
        body: !lit ? UNVISITED : own ? now.headline : chapter.intro,
        tags: [lit ? 'Visited' : 'Not yet visited'],
        accent: lit ? world.words.accent : DIM,
      },
    };
  };
  const chapterTitle = content.chapters[WORLD].title;
  const nowCard: CardData = {
    kicker: now.placeholder ? `${PLACEHOLDER_LABEL} · ${chapterTitle}` : chapterTitle,
    title: now.headline,
    body: now.center,
    tags: ['The present'],
    accent: ACCENT,
  };

  // In the middle of the lane abeam of its window; of two that face each other, each off that middle towards its own wall (`FACING`).
  const spots = WORLD_IDS.map((id, index) => ({ id, x: sceneX(along(index)), z: sceneZ(promptAcross(index)), side: sideOf(index) < 0 ? ('north' as const) : ('south' as const) }));
  const items: Interactable[] = WORLD_IDS.map((id, index) => ({
    id: `blackhole:tesseract:${id}`,
    position: new THREE.Vector3(spots[index].x, LANE.y, spots[index].z),
    // A little more than half the lane's width: driving past is enough, along either wall. It
    // overlaps the next window's, where the nearer of the two has the HUD; the middle of a
    // crossing, the plaque and the pad of the present are clear of all of them. (Of two that
    // face each other, each still reaches its own wall, and neither the wall across.)
    radius: 7.2,
    prompt: chapterPrompt(ctx, id),
    card: cardOf(id, passport.has(id)).card,
    onActivate: () => ctx.events.emit('ui:chapter', { world: id }),
  }));
  // The plaque is read from beside it, on the lane's side: where a rover arrives is within its reach.
  const note = arrivalFigure(WORLDS[WORLD].sound).notes[0];
  const plaque: Interactable = {
    id: PLAQUE_ID,
    position: new THREE.Vector3(sceneX(PLAQUE.s), LANE.y, sceneZ(PLAQUE.u - 1.6)),
    radius: 3.3,
    prompt: 'Sound a note',
    card: PLAQUE_CARD,
    // Nothing to open: one note of the world's own figure, low.
    onActivate: () => (ctx.audio as AudioSystem | undefined)?.tone(note, { voice: 'pad', volume: 0.3, duration: 2.6 }),
  };

  let state: WindowState[] = WORLD_IDS.map((id) => ({ id, lit: passport.has(id) }));
  let atlas: PanelAtlas | null = null;
  let faceGeometry: THREE.BufferGeometry | null = null;
  let frameGeometry: THREE.BufferGeometry | null = null;
  let roomGeometry: THREE.BufferGeometry | null = null;
  const faceMaterial = makeTextMaterial(null, { transparent: false, decal: true });
  const faces = new THREE.Mesh(new THREE.BufferGeometry(), faceMaterial);
  faces.name = 'tesseract-window-faces';
  const frames = new THREE.Mesh(faces.geometry, light);
  frames.name = 'tesseract-window-frames';
  const blank = faces.geometry;
  // Unlit, a colour per vertex, not tone-mapped, one-sided: what the bookcases are drawn with.
  const roomMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const rooms = new THREE.Mesh(blank, roomMaterial);
  rooms.name = 'tesseract-window-rooms';

  /**
   * The rooms behind the openings: the back of each, a bookcase's depth behind the face of its
   * wall and as large as the bay that is missing (shelves.ts leaves it open). Lit: tungsten
   * amber, brightest in its middle and brighter there than white, so that it blooms. Not lit:
   * all but black. They are opaque and face the lane only. Drawn as light (added, and seen
   * from both sides) a room filled the whole picture of a lens that had got behind its wall.
   */
  const roomsOf = (shown: readonly WindowState[]): THREE.BufferGeometry => {
    const sheets: RoomSheets = { positions: [], normals: [], colors: [], indices: [] };
    const glow: RoomLight = { middle: new THREE.Color(), edge: new THREE.Color(), rim: new THREE.Color() };

    // An opening is clear from the top of its sill to the underside of its head; the room
    // behind it reaches to the middle of both boards, as the bay that is missing does.
    const lap = CASE.board / 2;
    shown.forEach(({ lit }, index) => {
      const side = sideOf(index);
      const s = along(index);
      if (lit) {
        glow.middle.set(ROOM).multiplyScalar(1.45);
        glow.edge.set(ROOM).multiplyScalar(0.9);
        glow.rim.set(ROOM).multiplyScalar(0.5);
      } else {
        glow.middle.set(DARK_ROOM);
        glow.edge.copy(glow.middle);
        glow.rim.copy(glow.middle);
      }
      // On the south wall it looks north, on the north wall south: at the lane.
      room(sheets, glow, 'z', sceneZ(side * (LANE.half + CASE.depth)), 0, -side, sceneX(s - OPENING.width / 2), sceneX(s + OPENING.width / 2), LANE.y + windowLow - lap, LANE.y + windowHigh + lap);
    });
    // The present: the brightest room of all, behind its card. It looks west.
    glow.middle.set(ROOM).multiplyScalar(2.5);
    glow.edge.set(ROOM).multiplyScalar(1.6);
    glow.rim.set(ROOM).multiplyScalar(0.95);
    room(sheets, glow, 'x', sceneX(LANE.length + CASE.depth), -1, 0, sceneZ(-PRESENT.width / 2), sceneZ(PRESENT.width / 2), LANE.y + presentLow - lap, LANE.y + presentHigh + lap);
    return buildRooms(sheets);
  };

  /** What the lit windows and the present throw: a thread round the panel, and the room's light on the glass. */
  const frame = (shown: readonly WindowState[]): THREE.BufferGeometry => {
    const built = new LightBuilder();
    const tint = new THREE.Color();
    const none = new THREE.Color(0, 0, 0);
    const spill = new THREE.Color();

    shown.forEach(({ lit }, index) => {
      // A room nobody has been to is dark, and nothing is thrown.
      if (!lit) return;
      const side = sideOf(index);
      const s = along(index);
      tint.set(THREAD).multiplyScalar(0.5);
      const z = sceneZ(side * (LANE.half + INSET - 0.03));
      const top = sill + CARD.height + GAP + GLYPH.height;
      thread(built, tint, 'z', z, sceneX(s - CARD.width / 2 - 0.1), sceneX(s + CARD.width / 2 + 0.1), LANE.y + sill - 0.1, LANE.y + top + 0.1, [LANE.y + sill + CARD.height + GAP / 2]);
      // What it throws on the glass: from the wall to short of the lane's middle.
      spill.set(ROOM).multiplyScalar(0.16);
      const y = LANE.y + 0.012;
      const x0 = sceneX(s - OPENING.width / 2);
      const x1 = sceneX(s + OPENING.width / 2);
      const wall = sceneZ(side * LANE.half);
      const reach = sceneZ(side * 1.2);
      built.sheet([[x0, y, wall], [x1, y, wall], [x1, y, reach], [x0, y, reach]], [spill, spill, none, none]);
    });

    // The present: round its card a thread of the warm white everything here that is light is
    // made of, its end of the lane aglow from the glass up, and its light on the glass before it.
    tint.set(LIGHT).multiplyScalar(0.6);
    thread(built, tint, 'x', sceneX(LANE.length + INSET - 0.03), sceneZ(-NOW.width / 2 - 0.12), sceneZ(NOW.width / 2 + 0.12), LANE.y + nowSill - 0.12, LANE.y + nowSill + NOW.height + 0.12, []);
    spill.set(ACCENT).multiplyScalar(0.1);
    const north = sceneZ(-LANE.half);
    const south = sceneZ(LANE.half);
    const end = sceneX(LANE.length - 0.04);
    built.sheet([[end, LANE.y, north], [end, LANE.y, south], [end, LANE.y + HEIGHT, south], [end, LANE.y + HEIGHT, north]], [spill, spill, none, none]);
    spill.set(ACCENT).multiplyScalar(0.2);
    const y = LANE.y + 0.012;
    built.sheet([[sceneX(LANE.length), y, north], [sceneX(LANE.length), y, south], [sceneX(LANE.length - 9), y, south], [sceneX(LANE.length - 9), y, north]], [spill, spill, none, none]);
    return built.build();
  };

  const dress = (): void => {
    state = WORLD_IDS.map((id) => ({ id, lit: passport.has(id) }));
    const cards = state.map(({ id, lit }) => cardOf(id, lit));
    cards.forEach(({ card }, index) => {
      items[index].card = card;
    });

    // Everything printed, in one texture: a card for each world, a cell for each picture, the present, the plaque.
    const cells: PanelAtlasCell[] = [
      ...cards.map(({ card, placeholder }) => ({
        card,
        aspect: CARD.width / CARD.height,
        style: { accent: card.accent, tag: placeholder ? PLACEHOLDER_LABEL : undefined, draft: placeholder },
      })),
      // A picture is printed half as wide as a card (it hangs a little over half as wide, and is flat colour). At 0.6 of a
      // card, once the Wheel had its window, the atlas held them all on high only by shrinking every cell, the cards too,
      // by a sixth; at 0.5 every card is printed at full size. (Reckoned from the atlas's own packing, not run: 1,988 of its 2,048 px.)
      ...state.map(() => ({ card: { title: '' }, aspect: GLYPH.width / GLYPH.height, width: Math.round(cellWidth * 0.5) })),
      {
        card: nowCard,
        aspect: NOW.width / NOW.height,
        width: Math.round(cellWidth * 1.5),
        style: { accent: ACCENT, tag: now.placeholder ? PLACEHOLDER_LABEL : undefined, draft: now.placeholder },
      },
      { card: PLAQUE_CARD, aspect: PLAQUE.width / PLAQUE.depth, width: Math.round(cellWidth * 0.8), style: { accent: BRASS } },
    ];
    const next = makeTextPanelAtlas(cells, { cellWidth });
    // The atlas's texture is its canvas: the pictures are painted into their cells, and the
    // windows that are not lit are put out, picture and print alike.
    const canvas = next.texture.image as HTMLCanvasElement;
    const g = canvas.getContext('2d');
    const box = (cell: number): { x: number; y: number; w: number; h: number } => {
      const uv = next.cells[cell];
      return {
        x: Math.round(uv.u0 * canvas.width - 0.5),
        y: Math.round((1 - uv.v1) * canvas.height - 0.5),
        w: Math.round((uv.u1 - uv.u0) * canvas.width + 1),
        h: Math.round((uv.v1 - uv.v0) * canvas.height + 1),
      };
    };
    if (g) {
      state.forEach(({ id, lit }, index) => {
        const at = box(state.length + index);
        g.save();
        g.beginPath();
        g.rect(at.x, at.y, at.w, at.h);
        g.clip();
        g.fillStyle = PALETTE.uiBg;
        g.fillRect(at.x, at.y, at.w, at.h);
        // The body fills three quarters of the cell's height, unless its ring needs the room:
        // a flat ring reaches out to either side, an upright one as far above and below.
        const glyph = WORLDS[id].words.glyph;
        paintGlyph(g, at.x + at.w / 2, at.y + at.h / 2, glyphRadius(glyph, at.w, at.h), glyph);
        g.restore();
        if (lit) return;
        g.fillStyle = SHADE;
        g.fillRect(at.x, at.y, at.w, at.h);
        const card = box(index);
        g.fillRect(card.x, card.y, card.w, card.h);
      });
      next.texture.needsUpdate = true;
    }

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    state.forEach((_window, index) => {
      const side = sideOf(index);
      const x = sceneX(along(index));
      const z = sceneZ(side * (LANE.half + INSET));
      // On the south face it looks north, on the north face south: at the lane.
      const heading = side > 0 ? 0 : Math.PI;
      face(positions, normals, uvs, indices, x, LANE.y + sill + CARD.height / 2, z, heading, CARD.width, CARD.height, next.cells[index]);
      face(positions, normals, uvs, indices, x, LANE.y + sill + CARD.height + GAP + GLYPH.height / 2, z, heading, GLYPH.width, GLYPH.height, next.cells[state.length + index]);
    });
    // The present looks west, at whoever comes down the lane.
    face(positions, normals, uvs, indices, sceneX(LANE.length + INSET), LANE.y + nowSill + NOW.height / 2, sceneZ(0), Math.PI / 2, NOW.width, NOW.height, next.cells[2 * state.length]);
    // The plaque lies under the glass, to be read on the way in.
    flat(positions, normals, uvs, indices, sceneX(PLAQUE.s), LANE.y + PLAQUE.h, sceneZ(PLAQUE.u), PLAQUE.width, PLAQUE.depth, next.cells[2 * state.length + 1]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    const roomed = roomsOf(state);
    const framed = frame(state);

    // The new set in, the old one out.
    faceMaterial.map = next.texture;
    faces.geometry = geometry;
    rooms.geometry = roomed;
    frames.geometry = framed;
    if (!atlas) {
      // The first time: the material has gone from no texture to one.
      faceMaterial.needsUpdate = true;
      group.add(rooms, faces, frames);
    }
    atlas?.dispose();
    faceGeometry?.dispose();
    roomGeometry?.dispose();
    frameGeometry?.dispose();
    atlas = next;
    faceGeometry = geometry;
    roomGeometry = roomed;
    frameGeometry = framed;
  };

  return {
    object: group,
    items,
    plaque,
    now: nowCard,
    spots,
    get state() {
      return state;
    },
    dress,
    dispose() {
      group.removeFromParent();
      atlas?.dispose();
      faceGeometry?.dispose();
      roomGeometry?.dispose();
      frameGeometry?.dispose();
      blank.dispose();
      faceMaterial.dispose();
      roomMaterial.dispose();
      atlas = null;
      faceGeometry = roomGeometry = frameGeometry = null;
    },
  };
}

/** How far a niche's prompt reaches from the middle of its corridor: abeam of its opening, and short of the next one's (12.5 m on). */
const NICHE_REACH = 6.2;
/** What the moon's pads say (world/zones/projects.ts): a project with a page of its own, and everything else. */
const OPEN_PROMPT = 'Open project';
export const READ_PROMPT = 'Read the full story';
/** How far over a corridor's floor a niche's light lies on it. */
export const SPILL_LIFT = 0.02;

/** One niche of the gallery that has something to show. */
export interface GalleryItem {
  readonly kind: Niche['kind'];
  /** Which niche of its kind it hangs in: 0 is the furthest west. */
  readonly index: number;
  /** The level its corridor is on: whoever lists the prompt lists it only while the rover is on that level (a prompt reaches in plan only). */
  readonly level: number;
  /** Its card on the HUD while the rover is abeam of it, in the middle of its corridor at the floor. NOT listed here. */
  readonly item: Interactable;
}

export interface Gallery {
  /** The rooms, the printed cards and what the lit rooms throw. Whole from the start: it never changes. */
  readonly object: THREE.Group;
  /** One per niche that has an entry, in the order of `GALLERY`. Not listed here: whoever owns the place lists them, a level at a time. */
  readonly items: readonly GalleryItem[];
  dispose(): void;
}

/**
 * The gallery: what hangs in the niches of `GALLERY`, printed and drawn once. A print that
 * cannot be made throws, as the windows' first print does, and whoever builds the place gives
 * the build up; what was made by then is given back first.
 */
export function makeGallery(ctx: GameContext, light: THREE.Material): Gallery {
  const content = ctx.content;
  const group = new THREE.Group();
  group.name = 'tesseract-gallery';

  /** How many niches there are for each list. */
  const count = { experience: 0, skill: 0, project: 0 };
  for (const niche of GALLERY) count[niche.kind]++;
  // The file has the newest experience first. The lane runs from then to now, and so does the
  // corridor over it: the oldest hangs furthest west. Where the file has more than there are
  // niches for, the newest are the ones hung, so that the corridor still ends at the present:
  // what is left out is the end of the file, as it is for the skills and the projects.
  const experience = content.experience.slice(0, count.experience).reverse();
  const page = (): void => ctx.events.emit('ui:page');
  /** What hangs in one niche, or null where the content has no entry for it. */
  const hung = (niche: Niche): { id: string; card: CardData; href?: string } | null => {
    if (niche.kind === 'project') {
      const project = content.projects[niche.index];
      if (!project) return null;
      return {
        id: `blackhole:tesseract:project:${project.id}`,
        card: { kicker: project.kicker, title: project.title, body: project.summary, facts: [{ label: 'Timeline', value: project.year }], tags: project.tags, links: project.links, accent: project.accent },
        href: project.links[0]?.href,
      };
    }
    if (niche.kind === 'skill') {
      const skills = content.skills[niche.index];
      if (!skills) return null;
      return { id: `blackhole:tesseract:skill:${niche.index}`, card: { kicker: 'Skills', title: skills.title, tags: skills.items, accent: ACCENT } };
    }
    const past = experience[niche.index];
    if (!past) return null;
    return { id: `blackhole:tesseract:experience:${niche.index}`, card: { kicker: past.period, title: past.title, body: past.note, tags: [past.org], accent: ACCENT } };
  };

  const items: GalleryItem[] = [];
  /** The niches that show something, with their cards: one cell of the atlas each, in this order. */
  const shown: { niche: Niche; card: CardData }[] = [];
  for (const niche of GALLERY) {
    const entry = hung(niche);
    if (!entry) continue;
    shown.push({ niche, card: entry.card });
    items.push({
      kind: niche.kind,
      index: niche.index,
      level: niche.level,
      item: {
        id: entry.id,
        position: new THREE.Vector3(niche.spot.x, niche.y, niche.spot.z),
        radius: NICHE_REACH,
        prompt: entry.href ? OPEN_PROMPT : READ_PROMPT,
        card: entry.card,
        href: entry.href,
        // An entry with no page of its own still answers: it opens the written portfolio.
        onActivate: entry.href ? undefined : page,
      },
    });
  }
  // More in a list than there are niches for it: the end of the file is on the written page
  // only, and whoever lays the lattice out should know. The count is the file's own
  // (`experience` above is already cut to its niches).
  const lists: [string, number, number][] = [
    ['experience', content.experience.length, count.experience],
    ['skills', content.skills.length, count.skill],
    ['projects', content.projects.length, count.project],
  ];
  for (const [list, entries, spaces] of lists) {
    if (entries > spaces) console.warn(`[zemanister] the tesseract's gallery has ${spaces} niches for ${entries} entries of ${list}: the last ${entries - spaces} in the file are not hung`);
  }

  let atlas: PanelAtlas | null = null;
  let faceGeometry: THREE.BufferGeometry | null = null;
  let roomsGeometry: THREE.BufferGeometry | null = null;
  let frameGeometry: THREE.BufferGeometry | null = null;
  let faceMaterial: THREE.Material | null = null;
  let roomMaterial: THREE.Material | null = null;
  const dispose = (): void => {
    group.removeFromParent();
    atlas?.dispose();
    faceGeometry?.dispose();
    roomsGeometry?.dispose();
    frameGeometry?.dispose();
    faceMaterial?.dispose();
    roomMaterial?.dispose();
    atlas = null;
    faceGeometry = roomsGeometry = frameGeometry = null;
    faceMaterial = roomMaterial = null;
  };

  try {
    // The rooms: one behind every niche, lit as a lit window's is where something hangs, all but black where nothing does.
    const sheets: RoomSheets = { positions: [], normals: [], colors: [], indices: [] };
    const glow: RoomLight = { middle: new THREE.Color(), edge: new THREE.Color(), rim: new THREE.Color() };
    const lap = CASE.board / 2;
    const lit = new Set(shown.map(({ niche }) => niche));
    for (const niche of GALLERY) {
      if (lit.has(niche)) {
        glow.middle.set(ROOM).multiplyScalar(1.45);
        glow.edge.set(ROOM).multiplyScalar(0.9);
        glow.rim.set(ROOM).multiplyScalar(0.5);
      } else {
        glow.middle.set(DARK_ROOM);
        glow.edge.copy(glow.middle);
        glow.rim.copy(glow.middle);
      }
      // In the south wall it looks north, in the north wall south: at its corridor.
      room(sheets, glow, 'z', niche.z + niche.side * CASE.depth, 0, -niche.side, niche.x - niche.width / 2, niche.x + niche.width / 2, niche.y + niche.span[0] - lap, niche.y + niche.span[1] + lap);
    }
    roomsGeometry = buildRooms(sheets);
    // Unlit, a colour per vertex, not tone-mapped, one-sided: what the windows' rooms and the bookcases are drawn with.
    roomMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const rooms = new THREE.Mesh(roomsGeometry, roomMaterial);
    rooms.name = 'tesseract-gallery-rooms';
    group.add(rooms);

    if (shown.length > 0) {
      // Everything printed, in one texture: a cell a card, as large as a window's.
      atlas = makeTextPanelAtlas(
        shown.map(({ card }) => ({ card, aspect: CARD.width / CARD.height, style: { accent: card.accent } })),
        { cellWidth: cellWidthFor(ctx.quality.settings.detail) },
      );
      const cells = atlas.cells;

      // The cards: each alone in the middle of its opening, set back behind the face of its wall.
      const positions: number[] = [];
      const normals: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      const built = new LightBuilder();
      const tint = new THREE.Color(THREAD).multiplyScalar(0.5);
      const spill = new THREE.Color(ROOM).multiplyScalar(0.16);
      const none = new THREE.Color(0, 0, 0);
      shown.forEach(({ niche }, cell) => {
        const middle = niche.y + (niche.span[0] + niche.span[1]) / 2;
        face(positions, normals, uvs, indices, niche.x, middle, niche.z + niche.side * INSET, niche.side > 0 ? 0 : Math.PI, CARD.width, CARD.height, cells[cell]);
        // What its room throws: a thread round the card, and its light on the floor from the wall to short of the corridor's middle.
        thread(built, tint, 'z', niche.z + niche.side * (INSET - 0.03), niche.x - CARD.width / 2 - 0.1, niche.x + CARD.width / 2 + 0.1, middle - CARD.height / 2 - 0.1, middle + CARD.height / 2 + 0.1, []);
        const y = niche.y + SPILL_LIFT;
        const x0 = niche.x - niche.width / 2;
        const x1 = niche.x + niche.width / 2;
        const reach = niche.spot.z + niche.side * 1.2;
        built.sheet([[x0, y, niche.z], [x1, y, niche.z], [x1, y, reach], [x0, y, reach]], [spill, spill, none, none]);
      });
      faceGeometry = new THREE.BufferGeometry();
      faceGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      faceGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      faceGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      faceGeometry.setIndex(indices);
      faceGeometry.computeBoundingSphere();
      faceMaterial = makeTextMaterial(atlas.texture, { transparent: false, decal: true });
      const faces = new THREE.Mesh(faceGeometry, faceMaterial);
      faces.name = 'tesseract-gallery-faces';
      frameGeometry = built.build();
      // The light is the lattice's own material: shared, and not this gallery's to dispose of.
      const frames = new THREE.Mesh(frameGeometry, light);
      frames.name = 'tesseract-gallery-frames';
      group.add(faces, frames);
    }
  } catch (err) {
    dispose();
    throw err;
  }

  return { object: group, items, dispose };
}
