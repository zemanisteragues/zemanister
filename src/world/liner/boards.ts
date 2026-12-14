/**
 * Everything printed inside the Mars ship: six boards in ONE atlas and one draw call, and the
 * ship's clock on a small print of its own.
 *
 *   DESTINATION  crew deck    the world the trip is bound for, and its small picture
 *   ROUTE        crew deck    the worlds of the trip in the order they are met, the one in hand lit
 *   SHIP'S CLOCK crew deck    time since lift-off and the leg in words; printed again once a second
 *   IN VIEW      bridge       what is in the windows now
 *   DECK PLAN    bridge       the ship in section, its three decks named, "You are here"
 *   MANIFEST     cargo bay    1 ROVER, the hull number, STAMPS with the worlds the passport
 *                             holds, FROM and TO of the trip in hand (a dash when parked)
 *   the plaque   cargo bay    what this ship is shaped after, and that nothing of its maker's
 *                             is used: a homage
 *
 * WHY THE CLOCK IS APART. The atlas is some two thousand pixels wide; printing it again every
 * second would upload all of it every second. The clock is one small canvas (as the
 * tesseract's counter is), and the atlas is printed again only when a trip's words change.
 *
 * RULES. `PLAQUE_BODY` is the ONE string in which the ship's maker is named: the atlas, the
 * plaque's card (`PLAQUE_CARD`) and so its screen-reader line all take it from here, and the
 * name stands nowhere else in this package, in no identifier, no comment and no other string.
 * The MANIFEST prints exactly what is listed above and no other word: no person, no crew, no
 * owner, nothing from src/content.ts. The boards show world data, numbers and the words the
 * flight hands over (`ShipTrip`); nothing here makes up a sentence. `setTrip` may be called
 * every frame: it compares and prints only what differs, and allocates only then.
 *
 * DEBUG: `…flight.debug.ships.liner.boards` is `read`: what each board says, as words.
 */
import * as THREE from 'three';
import { FONTS, LINER, PALETTE, WORLDS } from '../../config';
import { passport } from '../../core/passport';
import { makeTextMaterial, makeTextPanelAtlas, makeTextPanelTexture, type PanelAtlas, type PanelTexture } from '../text';
import type { CardData, ShipTrip, WorldGlyph, WorldId } from '../../types';
import { BARREL_TOP, BOARDS, DECKS, HULL_NUMBER, R, SKIRT, TIP, boardCentre, hullRadius, type BoardId } from './shared';
import { BRASS } from './steel';

/** The plaque, word for word. The one place the ship's maker is named (see RULES above). */
export const PLAQUE_BODY =
  "This ship is this site's own model, shaped after the Mars spacecraft built by SpaceX, as a homage. The string of satellites that crosses the sky is after that company's satellite trains. Nothing of SpaceX's is used here, and this site is not affiliated with, sponsored by or endorsed by SpaceX.";
/** What the plaque shows on the HUD while a rover reads it: the same words. */
export const PLAQUE_CARD: CardData = { kicker: 'A homage', title: 'The Mars ship', body: PLAQUE_BODY, accent: BRASS };

/** The boards of the atlas, in the order of its cells. */
const CELLS: readonly Exclude<BoardId, 'clock'>[] = ['destination', 'route', 'view', 'plan', 'manifest', 'plaque'];
/** Pixels across an ordinary board's cell. */
const CELL_WIDTH = 560;
const DASH = '—';
const TAU = Math.PI * 2;
/** The inner edge of a ring habitat's band in its small picture, in the picture's radii: as the interface draws it (ui/planet.ts). */
const WHEEL_INNER = 0.66;

export interface Boards {
  /** The faces. Hang it in the ship's group with the rooms. */
  readonly group: THREE.Group;
  /** The build, in slices: call each once, in order. */
  readonly steps: readonly (() => void)[];
  /** What the boards show; null when parked. */
  setTrip(trip: ShipTrip | null): void;
  /** What each board says, as words: for a test, without reading a canvas. */
  readonly read: Readonly<Record<BoardId, string>>;
  readonly calls: number;
  readonly triangles: number;
  dispose(): void;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Ctx = CanvasRenderingContext2D;

function font(g: Ctx, mono: boolean, weight: number, px: number): void {
  g.font = `${weight} ${px}px ${mono ? FONTS.mono : FONTS.display}`;
  g.textBaseline = 'alphabetic';
}

/** Greedy wrap of `text` to `width` in the font that is set. */
function wrap(g: Ctx, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The ground every board is printed on: the interface's dark panel with a wash of the accent
 * from its top right corner, an accent bar down its left edge and a kicker over it. Returns
 * where the print goes: its left and right edges, the first free line, the bottom, and the
 * design unit (the measures of a panel of 1024 by 576 scale by it).
 */
function ground(g: Ctx, at: Box, kicker: string, accent: string): { x0: number; x1: number; top: number; bottom: number; u: number } {
  const u = Math.sqrt(at.w * at.h) / 768;
  const pad = 46 * u;
  g.fillStyle = PALETTE.uiBg;
  g.fillRect(at.x, at.y, at.w, at.h);
  const wash = g.createRadialGradient(at.x + at.w, at.y, 0, at.x + at.w, at.y, Math.max(at.w, at.h) * 0.75);
  wash.addColorStop(0, `${accent}40`);
  wash.addColorStop(1, `${accent}00`);
  g.fillStyle = wash;
  g.fillRect(at.x, at.y, at.w, at.h);
  g.fillStyle = accent;
  g.fillRect(Math.round(at.x + pad), Math.round(at.y + pad), Math.max(2, Math.round(9 * u)), Math.round(at.h - 2 * pad));
  const x0 = at.x + pad + 34 * u;
  const px = 25 * u;
  font(g, true, 600, px);
  g.fillText(kicker.toUpperCase(), Math.round(x0), Math.round(at.y + pad + px * 0.86));
  return { x0, x1: at.x + at.w - pad, top: at.y + pad + px + 18 * u, bottom: at.y + at.h - pad, u };
}

/** One line as large as fits `width`, between `most` and `least` pixels. Returns the size it was set in. */
function headline(g: Ctx, text: string, x: number, baseline: (px: number) => number, width: number, most: number, least: number): number {
  let px = most;
  for (; px > least; px -= 4) {
    font(g, false, 700, px);
    if (g.measureText(text).width <= width) break;
  }
  font(g, false, 700, px);
  g.fillStyle = PALETTE.uiInk;
  g.fillText(text, Math.round(x), Math.round(baseline(px)), width);
  return px;
}

/** A world's small picture, as the interface draws it: a lit disc with its bands and patches and a shaded side, a ring behind and before it, the hole's dark disc and bright rim, or a ring habitat's tilted band with nothing in the middle. */
function picture(g: Ctx, cx: number, cy: number, radius: number, glyph: WorldGlyph): void {
  const wheel = glyph.wheel;
  if (wheel) {
    // A ring habitat: no disc. The far half of its band shows the land on its inner face, the near half the hull, and a thin bright line runs round the opening (as ui/planet.ts and the tesseract's `paintGlyph` draw it).
    const tip = Math.max(0.06, Math.sin((Math.min(Math.max(wheel.tilt, 0), 90) * Math.PI) / 180));
    const band = (near: boolean, color: string): void => {
      g.beginPath();
      g.ellipse(0, 0, 1, tip, 0, Math.PI, near ? 0 : TAU, near);
      g.lineTo(WHEEL_INNER, 0);
      g.ellipse(0, 0, WHEEL_INNER, WHEEL_INNER * tip, 0, near ? 0 : TAU, Math.PI, !near);
      g.closePath();
      g.fillStyle = color;
      g.fill();
    };
    g.save();
    g.translate(cx, cy);
    g.scale(radius, radius);
    band(false, wheel.land);
    band(true, wheel.rim);
    g.beginPath();
    g.ellipse(0, 0, WHEEL_INNER, WHEEL_INNER * tip, 0, 0, TAU);
    g.lineWidth = 0.08;
    g.strokeStyle = glyph.base;
    g.stroke();
    g.restore();
    return;
  }
  const ring = glyph.ring;
  const squash = ring ? Math.max(0.06, Math.sin((Math.min(Math.max(ring.tilt, 0), 90) * Math.PI) / 180)) : 0;
  const half = (near: boolean): void => {
    if (!ring) return;
    g.beginPath();
    g.ellipse(0, 0, ring.outer, ring.outer * squash, 0, Math.PI, near ? 0 : TAU, near);
    g.lineTo(ring.inner, 0);
    g.ellipse(0, 0, ring.inner, ring.inner * squash, 0, near ? 0 : TAU, Math.PI, !near);
    g.closePath();
    g.globalAlpha = near ? 0.92 : 0.6;
    g.fillStyle = ring.color;
    g.fill();
    g.globalAlpha = 1;
  };
  g.save();
  g.translate(cx, cy);
  g.scale(radius, radius);
  half(false);
  g.beginPath();
  g.arc(0, 0, 1, 0, TAU);
  if (glyph.hole) {
    g.fillStyle = glyph.base;
    g.fill();
    g.beginPath();
    g.arc(0, 0, 1.03, 0, TAU);
    g.lineWidth = 0.1;
    g.strokeStyle = glyph.hole.glow;
    g.stroke();
  } else {
    g.save();
    g.clip();
    g.fillStyle = glyph.base;
    g.fillRect(-1, -1, 2, 2);
    const bands = glyph.bands ?? [];
    bands.forEach((color, index) => {
      g.fillStyle = color;
      g.fillRect(-1, -1 + (2 * index) / bands.length, 2, 2 / bands.length + 0.01);
    });
    for (const patch of glyph.patches ?? []) {
      if (patch.points.length < 3) continue;
      g.beginPath();
      patch.points.forEach(([x, y], n) => (n === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
      g.closePath();
      g.fillStyle = patch.color;
      g.fill();
    }
    // The side away from the light: what is left of the disc outside a circle set towards the sun.
    g.beginPath();
    g.rect(-2, -2, 4, 4);
    g.moveTo(0.7, -0.26);
    g.arc(-0.34, -0.26, 1.04, 0, TAU);
    g.globalAlpha = 0.72;
    g.fillStyle = glyph.shade;
    g.fill('evenodd');
    g.globalAlpha = 1;
    g.restore();
  }
  half(true);
  g.restore();
}

const short = (world: WorldId): string => WORLDS[world].words.short;

export function makeBoards(): Boards {
  const group = new THREE.Group();
  group.name = 'liner-boards';
  const owned: { dispose(): void }[] = [];
  let calls = 0;
  let tris = 0;

  let atlas: PanelAtlas | null = null;
  let g: Ctx | null = null;
  let clock: PanelTexture | null = null;
  const clockCard: CardData = { kicker: "Ship's clock", title: DASH, accent: PALETTE.accent2 };

  /** The trip as last handed over (the object may be the flight's own, written to in place), and what of it is printed. */
  let trip: ShipTrip | null = null;
  const shown = { set: false, from: null as WorldId | null, to: null as WorldId | null, leg: -1, route: [] as WorldId[], inView: '', second: -1, words: '' };
  /** The passport changed: the manifest is printed again with the next `setTrip`, or at once when built. */
  let stampsStale = true;
  const forget = passport.onChange(() => {
    stampsStale = true;
    if (atlas) refresh();
  });

  const read: Record<BoardId, string> = { destination: DASH, route: DASH, clock: DASH, view: DASH, plan: '', manifest: '', plaque: PLAQUE_BODY };

  const cell = (id: Exclude<BoardId, 'clock'>): Box | null => {
    if (!atlas) return null;
    const uv = atlas.cells[CELLS.indexOf(id)];
    const canvas = atlas.texture.image as HTMLCanvasElement;
    return {
      x: Math.round(uv.u0 * canvas.width - 0.5),
      y: Math.round((1 - uv.v1) * canvas.height - 0.5),
      w: Math.round((uv.u1 - uv.u0) * canvas.width + 1),
      h: Math.round((uv.v1 - uv.v0) * canvas.height + 1),
    };
  };

  /** Print one cell: clipped to it, so that nothing runs into its neighbour. */
  const print = (id: Exclude<BoardId, 'clock'>, draw: (g: Ctx, at: Box) => void): void => {
    const at = cell(id);
    if (!g || !at || !atlas) return;
    g.save();
    g.beginPath();
    g.rect(at.x, at.y, at.w, at.h);
    g.clip();
    draw(g, at);
    g.restore();
    atlas.texture.needsUpdate = true;
  };

  const printDestination = (): void =>
    print('destination', (c, at) => {
      const accent = trip ? WORLDS[trip.to].words.accent : PALETTE.accent2;
      const { x0, x1, top, bottom, u } = ground(c, at, 'Destination', accent);
      const name = trip ? WORLDS[trip.to].name : DASH;
      read.destination = name;
      const radius = (bottom - top) * 0.36;
      const room = trip ? x1 - x0 - radius * 2.9 : x1 - x0;
      headline(c, name, x0, (px) => (top + bottom) / 2 + px * 0.35, room, 96 * u, 44 * u);
      if (trip) picture(c, x1 - radius * 1.35, (top + bottom) / 2, radius, WORLDS[trip.to].words.glyph);
    });

  /** The worlds of the trip in the order they are met: those behind are dim, the one in hand is lit. */
  const printRoute = (): void =>
    print('route', (c, at) => {
      const { x0, x1, top, bottom, u } = ground(c, at, 'Route', PALETTE.accent2);
      if (!trip || trip.route.length === 0) {
        read.route = DASH;
        headline(c, DASH, x0, (px) => (top + bottom) / 2 + px * 0.35, x1 - x0, 96 * u, 44 * u);
        return;
      }
      read.route = trip.route.map(short).join(' › ');
      // As large as lets every name on in three lines.
      const names = trip.route.map(short);
      let px = 58 * u;
      for (; px > 26 * u; px -= 4 * u) {
        font(c, false, 600, px);
        if (wrap(c, names.join(' › '), x1 - x0).length <= Math.max(1, Math.floor((bottom - top) / (px * 1.3)))) break;
      }
      font(c, false, 600, px);
      const gap = c.measureText(' › ').width;
      let x = x0;
      let y = top + px;
      names.forEach((name, index) => {
        const width = c.measureText(name).width;
        if (x > x0 && x + width > x1) {
          x = x0;
          y += px * 1.3;
        }
        c.fillStyle = index === trip?.leg ? PALETTE.accent2 : index < (trip?.leg ?? 0) ? `${PALETTE.uiMuted}99` : PALETTE.uiInk;
        c.fillText(name, Math.round(x), Math.round(y));
        x += width;
        if (index + 1 < names.length) {
          c.fillStyle = PALETTE.uiMuted;
          c.fillText(' › ', Math.round(x), Math.round(y));
          x += gap;
        }
      });
    });

  const printView = (): void =>
    print('view', (c, at) => {
      const { x0, x1, top, bottom, u } = ground(c, at, 'In view', PALETTE.accent3);
      const words = trip && trip.inView ? trip.inView : DASH;
      read.view = words;
      let px = 72 * u;
      let lines: string[] = [];
      for (; px > 26 * u; px -= 4 * u) {
        font(c, false, 700, px);
        lines = wrap(c, words, x1 - x0);
        if (lines.length * px * 1.2 <= bottom - top) break;
      }
      c.fillStyle = PALETTE.uiInk;
      lines.forEach((line, n) => c.fillText(line, Math.round(x0), Math.round(top + px * 0.9 + n * px * 1.2), x1 - x0));
    });

  /** The ship in section: its outline, its three decks named, and where this board hangs. */
  const printPlan = (): void =>
    print('plan', (c, at) => {
      const { x0, x1, top, bottom, u } = ground(c, at, 'Deck plan', PALETTE.accent2);
      const scale = (bottom - top) / (TIP + 2);
      const axis = x0 + R * scale + 8 * u;
      const up = (y: number): number => bottom - y * scale;
      c.beginPath();
      c.moveTo(axis - R * scale, up(SKIRT));
      c.lineTo(axis - R * scale, up(BARREL_TOP));
      for (let y = BARREL_TOP + 1; y <= TIP; y += 1) c.lineTo(axis - hullRadius(y) * scale, up(y));
      for (let y = TIP; y >= BARREL_TOP; y -= 1) c.lineTo(axis + hullRadius(y) * scale, up(y));
      c.lineTo(axis + R * scale, up(SKIRT));
      c.closePath();
      c.fillStyle = `${PALETTE.accent2}22`;
      c.fill();
      c.lineWidth = Math.max(1.5, 3 * u);
      c.strokeStyle = PALETTE.accent2;
      c.stroke();
      const px = 26 * u;
      font(c, false, 600, px);
      const names = LINER.names;
      for (let d = 0; d < DECKS.length; d++) {
        const y = up(DECKS[d]);
        c.beginPath();
        c.moveTo(axis - hullRadius(DECKS[d]) * scale, y);
        c.lineTo(axis + R * scale + 14 * u, y);
        c.stroke();
        c.fillStyle = PALETTE.uiInk;
        c.fillText(names[d], Math.round(axis + R * scale + 22 * u), Math.round(y + px * 0.34), x1 - (axis + R * scale + 22 * u));
      }
      // This board hangs on the bridge.
      const here = up(DECKS[2] + 2.3);
      c.beginPath();
      c.arc(axis, here, 7 * u, 0, TAU);
      c.fillStyle = PALETTE.accent3;
      c.fill();
      font(c, true, 600, 20 * u);
      c.fillText('YOU ARE HERE', Math.round(axis + R * scale + 22 * u), Math.round(here - 16 * u), x1 - (axis + R * scale + 22 * u));
      read.plan = `${names.join(' · ')} · You are here`;
    });

  /** The manifest, exactly: 1 ROVER, the hull number, STAMPS and the worlds held, FROM and TO. */
  const printManifest = (): void =>
    print('manifest', (c, at) => {
      const { x0, x1, top, bottom, u } = ground(c, at, 'Manifest', PALETTE.accent3);
      const stamps = passport.stamps.map(short);
      const from = trip ? short(trip.from) : DASH;
      const to = trip ? short(trip.to) : DASH;
      read.manifest = `MANIFEST · 1 ROVER · ${HULL_NUMBER} · STAMPS ${stamps.join(', ')} · FROM ${from} · TO ${to}`;
      const big = 44 * u;
      font(c, true, 700, big);
      c.fillStyle = PALETTE.uiInk;
      c.fillText('1 ROVER', Math.round(x0), Math.round(top + big * 0.9));
      c.fillStyle = PALETTE.uiMuted;
      c.fillText(HULL_NUMBER, Math.round(x1 - c.measureText(HULL_NUMBER).width), Math.round(top + big * 0.9));
      const label = 22 * u;
      let y = top + big * 0.9 + 46 * u;
      font(c, true, 600, label);
      c.fillStyle = PALETTE.accent3;
      c.fillText('STAMPS', Math.round(x0), Math.round(y));
      // The trip's two worlds stand on the last line; the stamps take what is left over them.
      const foot = bottom - 6 * u;
      let px = 32 * u;
      let lines: string[] = [];
      for (; px > 16 * u; px -= 3 * u) {
        font(c, false, 500, px);
        lines = wrap(c, stamps.join(' · '), x1 - x0);
        if (y + lines.length * px * 1.28 <= foot - 44 * u) break;
      }
      c.fillStyle = PALETTE.uiInk;
      lines.forEach((line, n) => c.fillText(line, Math.round(x0), Math.round(y + (n + 1) * px * 1.28), x1 - x0));
      y = foot;
      const value = 34 * u;
      let x = x0;
      for (const [word, world] of [['FROM', from], ['TO', to]] as const) {
        font(c, true, 600, label);
        c.fillStyle = PALETTE.accent3;
        c.fillText(word, Math.round(x), Math.round(y));
        x += c.measureText(word).width + 14 * u;
        font(c, false, 700, value);
        c.fillStyle = PALETTE.uiInk;
        c.fillText(world, Math.round(x), Math.round(y));
        x += c.measureText(world).width + 40 * u;
      }
    });

  /** The plaque: its kicker, its title and every word of its body, in the largest size that shows all of it. */
  const printPlaque = (): void =>
    print('plaque', (c, at) => {
      const { x0, x1, top, bottom, u } = ground(c, at, PLAQUE_CARD.kicker ?? '', BRASS);
      const title = headline(c, PLAQUE_CARD.title, x0, (px) => top + px * 0.86, x1 - x0, 64 * u, 36 * u);
      const from = top + title * 1.1 + 12 * u;
      let px = 34 * u;
      let lines: string[] = [];
      for (; px > 12 * u; px -= 2 * u) {
        font(c, false, 500, px);
        lines = wrap(c, PLAQUE_BODY, x1 - x0);
        if (from + lines.length * px * 1.34 <= bottom) break;
      }
      c.fillStyle = PALETTE.uiMuted;
      lines.forEach((line, n) => c.fillText(line, Math.round(x0), Math.round(from + px * 0.9 + n * px * 1.34)));
    });

  const printClock = (): void => {
    if (!clock) return;
    if (trip) {
      const second = Math.max(0, Math.floor(trip.seconds));
      clockCard.title = `${String(Math.floor(second / 60)).padStart(2, '0')}:${String(second % 60).padStart(2, '0')}`;
      clockCard.body = trip.words;
    } else {
      clockCard.title = DASH;
      clockCard.body = undefined;
    }
    clock.redraw(clockCard);
    read.clock = trip ? `${clockCard.title} · ${trip.words}` : DASH;
  };

  /** Print whatever differs from what the trip now says. Nothing is allocated while nothing differs. */
  function refresh(): void {
    if (!atlas) return;
    const now = trip;
    const to = now ? now.to : null;
    const from = now ? now.from : null;
    const leg = now ? now.leg : -1;
    let route = (now ? now.route.length : 0) !== shown.route.length;
    if (now && !route) for (let i = 0; i < now.route.length; i++) if (now.route[i] !== shown.route[i]) route = true;
    const inView = now ? now.inView : '';
    const second = now ? Math.max(0, Math.floor(now.seconds)) : -1;
    const words = now ? now.words : '';
    const first = !shown.set;
    if (first || to !== shown.to) printDestination();
    if (first || route || leg !== shown.leg) printRoute();
    if (first || inView !== shown.inView) printView();
    if (first || stampsStale || to !== shown.to || from !== shown.from) printManifest();
    if (first || second !== shown.second || words !== shown.words) printClock();
    if (route) {
      shown.route.length = 0;
      if (now) for (const world of now.route) shown.route.push(world);
    }
    shown.set = true;
    shown.to = to;
    shown.from = from;
    shown.leg = leg;
    shown.inView = inView;
    shown.second = second;
    shown.words = words;
    stampsStale = false;
  }

  const steps: (() => void)[] = [
    // The atlas and its six faces: one texture, one mesh.
    () => {
      atlas = makeTextPanelAtlas(
        CELLS.map((id) => ({ card: { title: '' }, aspect: BOARDS[id].width / BOARDS[id].height, width: id === 'plaque' ? Math.round(CELL_WIDTH * 1.35) : undefined })),
        { cellWidth: CELL_WIDTH },
      );
      g = (atlas.texture.image as HTMLCanvasElement).getContext('2d');
      const positions: number[] = [];
      const normals: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      CELLS.forEach((id, index) => {
        const board = BOARDS[id];
        const [cx, cy, cz] = boardCentre(id);
        const uv = atlas!.cells[index];
        // The reader stands inside and looks outward: the print's left edge is at the reader's left.
        const rx = -Math.cos(board.angle) * (board.width / 2);
        const rz = Math.sin(board.angle) * (board.width / 2);
        const hy = board.height / 2;
        const base = positions.length / 3;
        positions.push(cx - rx, cy - hy, cz - rz, cx + rx, cy - hy, cz + rz, cx + rx, cy + hy, cz + rz, cx - rx, cy + hy, cz - rz);
        for (let n = 0; n < 4; n++) normals.push(-Math.sin(board.angle), 0, -Math.cos(board.angle));
        uvs.push(uv.u0, uv.v0, uv.u1, uv.v0, uv.u1, uv.v1, uv.u0, uv.v1);
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geometry.setIndex(indices);
      geometry.computeBoundingSphere();
      const material = makeTextMaterial(atlas.texture, { transparent: false, decal: true });
      const faces = new THREE.Mesh(geometry, material);
      faces.name = 'liner-boards-faces';
      owned.push(geometry, material, atlas);
      calls++;
      tris += CELLS.length * 2;
      group.add(faces);
      printPlan();
      printPlaque();
    },
    // The clock, and everything a trip writes.
    () => {
      const board = BOARDS.clock;
      clock = makeTextPanelTexture(clockCard, { aspect: board.width / board.height, resolution: 512, accent: PALETTE.accent2 });
      const geometry = new THREE.PlaneGeometry(board.width, board.height);
      const material = makeTextMaterial(clock.texture, { transparent: false, decal: true });
      const face = new THREE.Mesh(geometry, material);
      face.name = 'liner-boards-clock';
      const [x, y, z] = boardCentre('clock');
      face.position.set(x, y, z);
      // A plane faces +Z: turned to look at the axis.
      face.rotation.y = board.angle + Math.PI;
      owned.push(geometry, material, clock);
      calls++;
      tris += 2;
      group.add(face);
      refresh();
    },
  ];

  return {
    group,
    steps,
    setTrip(next) {
      trip = next;
      if (clock) refresh();
    },
    read,
    get calls() {
      return calls;
    },
    get triangles() {
      return tris;
    },
    dispose() {
      forget();
      for (const item of owned) item.dispose();
      owned.length = 0;
      atlas = null;
      clock = null;
      g = null;
      group.removeFromParent();
    },
  };
}
