/**
 * The comms array's signage, drawn on canvas: one screen per transmitter station (a plain glyph
 * for the kind of channel, its label and its handle) and the name board at the entrance. Also
 * here: the second face of a sign that is read from both sides (`faceBothWays`).
 *
 * The glyphs are deliberately generic (an envelope, code brackets, people, a page, a globe, a
 * speech bubble): they say what kind of channel a station is without borrowing anybody's logo.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';
import { makeTextMaterial } from '../../text';

export type Glyph = 'mail' | 'code' | 'people' | 'document' | 'globe' | 'chat' | 'link' | 'signal';

const GLYPH_BY_ICON: Record<string, Glyph> = {
  mail: 'mail',
  github: 'code',
  linkedin: 'people',
  x: 'chat',
  web: 'globe',
  resume: 'document',
};

/** The glyph for a contact entry's `icon`; anything unknown reads as a plain link. */
export function glyphFor(icon: string): Glyph {
  return GLYPH_BY_ICON[icon] ?? 'link';
}

type Ctx2D = CanvasRenderingContext2D;

/** Capital height of both bundled faces as a fraction of the font size. */
const CAP_HEIGHT = 0.7;

function rgba(hex: string, a: number): string {
  const n = Number.parseInt(hex.replace('#', '').slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function setFont(g: Ctx2D, mono: boolean, weight: number, px: number, trackingEm = 0): void {
  g.font = `${weight} ${px}px ${mono ? FONTS.mono : FONTS.display}`;
  if ('letterSpacing' in g) g.letterSpacing = `${(trackingEm * px).toFixed(2)}px`;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
}

/** Width of `text` without the tracking canvas adds after the last glyph. */
function widthOf(g: Ctx2D, text: string, trackingPx = 0): number {
  return Math.max(0, g.measureText(text).width - (text.length > 0 ? trackingPx : 0));
}

function roundRect(g: Ctx2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + radius, y);
  g.arcTo(x + w, y, x + w, y + h, radius);
  g.arcTo(x + w, y + h, x, y + h, radius);
  g.arcTo(x, y + h, x, y, radius);
  g.arcTo(x, y, x + w, y, radius);
  g.closePath();
}

/** Shorten `text` to `maxWidth`, keeping both ends: the start and the end of a handle are what identify it. */
function fitMiddle(g: Ctx2D, text: string, maxWidth: number): string {
  if (widthOf(g, text) <= maxWidth) return text;
  let keep = text.length - 1;
  while (keep > 2) {
    const head = Math.ceil(keep * 0.6);
    const candidate = `${text.slice(0, head).trimEnd()}…${text.slice(text.length - (keep - head)).trimStart()}`;
    if (widthOf(g, candidate) <= maxWidth) return candidate;
    keep--;
  }
  return `${text.slice(0, 1)}…`;
}

function fitEnd(g: Ctx2D, text: string, maxWidth: number): string {
  if (widthOf(g, text) <= maxWidth) return text;
  let cut = text.length;
  while (cut > 1 && widthOf(g, `${text.slice(0, cut).trimEnd()}…`) > maxWidth) cut--;
  return `${text.slice(0, cut).trimEnd()}…`;
}

/** Greedy wrap into at most two lines; the second takes whatever is left (and is trimmed to fit). */
function wrapTwo(g: Ctx2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  let first = '';
  let i = 0;
  for (; i < words.length; i++) {
    const candidate = first ? `${first} ${words[i]}` : words[i];
    if (first && widthOf(g, candidate) > maxWidth) break;
    first = candidate;
  }
  const rest = words.slice(i).join(' ');
  return rest ? [fitEnd(g, first, maxWidth), fitEnd(g, rest, maxWidth)] : [fitEnd(g, first, maxWidth)];
}

/**
 * Draw a glyph centred on (cx, cy) inside a square of `size`. Strokes use `ink`, the small
 * secondary marks `accent`.
 */
export function drawGlyph(g: Ctx2D, glyph: Glyph, cx: number, cy: number, size: number, ink: string, accent: string): void {
  const s = size;
  g.save();
  g.translate(cx, cy);
  g.lineWidth = s * 0.075;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = ink;
  g.fillStyle = ink;
  switch (glyph) {
    case 'mail': {
      roundRect(g, -0.44 * s, -0.3 * s, 0.88 * s, 0.6 * s, 0.07 * s);
      g.stroke();
      g.beginPath();
      g.moveTo(-0.4 * s, -0.24 * s);
      g.lineTo(0, 0.06 * s);
      g.lineTo(0.4 * s, -0.24 * s);
      g.stroke();
      break;
    }
    case 'code': {
      for (const side of [-1, 1]) {
        g.beginPath();
        g.moveTo(side * 0.22 * s, -0.27 * s);
        g.lineTo(side * 0.46 * s, 0);
        g.lineTo(side * 0.22 * s, 0.27 * s);
        g.stroke();
      }
      g.strokeStyle = accent;
      g.beginPath();
      g.moveTo(0.09 * s, -0.36 * s);
      g.lineTo(-0.09 * s, 0.36 * s);
      g.stroke();
      break;
    }
    case 'people': {
      // The one behind first, so the one in front overlaps it.
      g.strokeStyle = accent;
      g.beginPath();
      g.arc(0.2 * s, -0.2 * s, 0.13 * s, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(0.2 * s, 0.4 * s, 0.27 * s, -Math.PI * 0.62, 0);
      g.stroke();
      g.strokeStyle = ink;
      g.beginPath();
      g.arc(-0.12 * s, -0.16 * s, 0.17 * s, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(-0.12 * s, 0.42 * s, 0.33 * s, Math.PI, Math.PI * 2);
      g.stroke();
      break;
    }
    case 'document': {
      g.beginPath();
      g.moveTo(-0.31 * s, -0.43 * s);
      g.lineTo(0.1 * s, -0.43 * s);
      g.lineTo(0.31 * s, -0.22 * s);
      g.lineTo(0.31 * s, 0.43 * s);
      g.lineTo(-0.31 * s, 0.43 * s);
      g.closePath();
      g.stroke();
      g.beginPath();
      g.moveTo(0.1 * s, -0.43 * s);
      g.lineTo(0.1 * s, -0.22 * s);
      g.lineTo(0.31 * s, -0.22 * s);
      g.stroke();
      g.strokeStyle = accent;
      for (const [y, half] of [[-0.02, 0.16], [0.13, 0.16], [0.28, 0.08]] as const) {
        g.beginPath();
        g.moveTo(-0.16 * s, y * s);
        g.lineTo((-0.16 + half * 2) * s, y * s);
        g.stroke();
      }
      break;
    }
    case 'globe': {
      g.beginPath();
      g.arc(0, 0, 0.42 * s, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.ellipse(0, 0, 0.18 * s, 0.42 * s, 0, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = accent;
      g.beginPath();
      g.moveTo(-0.42 * s, 0);
      g.lineTo(0.42 * s, 0);
      g.stroke();
      break;
    }
    case 'chat': {
      const r = 0.14 * s;
      g.beginPath();
      g.moveTo(-0.3 * s, -0.34 * s);
      g.arcTo(0.44 * s, -0.34 * s, 0.44 * s, 0.2 * s, r);
      g.arcTo(0.44 * s, 0.2 * s, -0.1 * s, 0.2 * s, r);
      g.lineTo(-0.1 * s, 0.2 * s);
      g.lineTo(-0.3 * s, 0.42 * s);
      g.lineTo(-0.3 * s, 0.2 * s);
      g.arcTo(-0.44 * s, 0.2 * s, -0.44 * s, -0.34 * s, r);
      g.arcTo(-0.44 * s, -0.34 * s, 0.44 * s, -0.34 * s, r);
      g.closePath();
      g.stroke();
      g.fillStyle = accent;
      for (const x of [-0.2, 0, 0.2]) {
        g.beginPath();
        g.arc(x * s, -0.07 * s, 0.05 * s, 0, Math.PI * 2);
        g.fill();
      }
      break;
    }
    case 'link': {
      g.rotate(-Math.PI / 4);
      roundRect(g, -0.46 * s, -0.14 * s, 0.52 * s, 0.28 * s, 0.14 * s);
      g.stroke();
      g.strokeStyle = accent;
      roundRect(g, -0.06 * s, -0.14 * s, 0.52 * s, 0.28 * s, 0.14 * s);
      g.stroke();
      break;
    }
    case 'signal': {
      g.beginPath();
      g.arc(0, 0, 0.08 * s, 0, Math.PI * 2);
      g.fill();
      for (const side of [0, Math.PI]) {
        g.strokeStyle = ink;
        g.beginPath();
        g.arc(0, 0, 0.24 * s, side - 0.85, side + 0.85);
        g.stroke();
        g.strokeStyle = accent;
        g.beginPath();
        g.arc(0, 0, 0.42 * s, side - 0.85, side + 0.85);
        g.stroke();
      }
      break;
    }
  }
  g.restore();
}

function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function canvasOf(width: number, height: number): { canvas: HTMLCanvasElement; g: Ctx2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.round(width));
  canvas.height = Math.max(2, Math.round(height));
  const g = canvas.getContext('2d');
  if (!g) throw new Error('2D canvas is unavailable');
  return { canvas, g };
}

/** The dark screen every board here shares: UI background with a wash of the accent from one corner. */
function drawBackdrop(g: Ctx2D, W: number, H: number, accent: string, u: number): void {
  g.fillStyle = PALETTE.uiBg;
  g.fillRect(0, 0, W, H);
  const wash = g.createRadialGradient(W, 0, 0, W, 0, Math.max(W, H) * 0.8);
  wash.addColorStop(0, rgba(accent, 0.3));
  wash.addColorStop(1, rgba(accent, 0));
  g.fillStyle = wash;
  g.fillRect(0, 0, W, H);
  g.lineWidth = 3 * u;
  g.strokeStyle = rgba(accent, 0.45);
  roundRect(g, 13 * u, 13 * u, W - 26 * u, H - 26 * u, 18 * u);
  g.stroke();
}

export interface StationSign {
  glyph: Glyph;
  label: string;
  handle: string;
  /** Small line over the label, e.g. "CH 01". */
  kicker: string;
  /** Call to action in the pill, e.g. "Open ↗". */
  action: string;
}

/* Design units: a 1024 × 576 screen. */
const SIGN = {
  tile: 372,
  tileX: 54,
  textX: 478,
  textRight: 968,
  labelMax: 150,
  labelMin: 92,
  labelWrap: 80,
  handleMax: 46,
  handleMin: 31,
} as const;

/** Largest size at which `label` fits the text column on one line (design units, unclamped below). */
function labelFit(g: Ctx2D, label: string): number {
  setFont(g, false, 700, 100, -0.015);
  const width = widthOf(g, label, -1.5);
  // A little under the exact fit: text does not scale to the last pixel, and a label that
  // misses by a hair must not drop to the two-line size.
  return Math.min(SIGN.labelMax, ((SIGN.textRight - SIGN.textX) / Math.max(1, width)) * 98);
}

function drawStationSign(g: Ctx2D, W: number, H: number, sign: StationSign, accent: string, labelSize: number): void {
  const u = W / 1024;
  drawBackdrop(g, W, H, accent, u);

  // Glyph tile.
  const tile = SIGN.tile * u;
  const tx = SIGN.tileX * u;
  const ty = (H - tile) / 2;
  g.fillStyle = rgba(accent, 0.13);
  roundRect(g, tx, ty, tile, tile, 46 * u);
  g.fill();
  g.lineWidth = 6 * u;
  g.strokeStyle = accent;
  roundRect(g, tx, ty, tile, tile, 46 * u);
  g.stroke();
  drawGlyph(g, sign.glyph, tx + tile / 2, ty + tile / 2, tile * 0.68, PALETTE.uiInk, accent);

  const x0 = SIGN.textX * u;
  const room = (SIGN.textRight - SIGN.textX) * u;

  // Label: one line at the shared size if it fits, else smaller, else two lines.
  let labelPx = Math.min(labelSize, SIGN.labelMax) * u;
  setFont(g, false, 700, labelPx, -0.015);
  let lines = [sign.label];
  if (widthOf(g, sign.label, -0.015 * labelPx) > room) {
    labelPx = Math.max(SIGN.labelMin * u, labelPx * (room / widthOf(g, sign.label, -0.015 * labelPx)) * 0.98);
    setFont(g, false, 700, labelPx, -0.015);
    if (widthOf(g, sign.label, -0.015 * labelPx) > room) {
      labelPx = SIGN.labelWrap * u;
      setFont(g, false, 700, labelPx, -0.015);
      lines = wrapTwo(g, sign.label, room);
    }
  }

  // Handle: shrink a little, then drop the middle.
  let handlePx = SIGN.handleMax * u;
  setFont(g, true, 500, handlePx, 0);
  const handleWidth = widthOf(g, sign.handle);
  if (handleWidth > room) handlePx = Math.max(SIGN.handleMin * u, handlePx * (room / handleWidth) * 0.98);

  const kickerPx = 30 * u;
  const pillH = 58 * u;
  const labelPitch = labelPx * 1.02;
  const block = kickerPx + 26 * u + lines.length * labelPitch + 20 * u + handlePx + 36 * u + pillH;
  let y = (H - block) / 2;

  setFont(g, true, 600, kickerPx, 0.16);
  g.fillStyle = accent;
  g.fillText(sign.kicker.toUpperCase(), Math.round(x0), Math.round(y + kickerPx * 0.84));
  y += kickerPx + 26 * u;

  setFont(g, false, 700, labelPx, -0.015);
  g.fillStyle = PALETTE.uiInk;
  for (const line of lines) {
    g.fillText(line, Math.round(x0), Math.round(y + (labelPitch + CAP_HEIGHT * labelPx) / 2));
    y += labelPitch;
  }
  y += 20 * u;

  setFont(g, true, 500, handlePx, 0);
  g.fillStyle = PALETTE.glass;
  g.fillText(fitMiddle(g, sign.handle, room), Math.round(x0), Math.round(y + handlePx * 0.84));
  y += handlePx + 36 * u;

  // Call to action.
  const pillPx = 27 * u;
  setFont(g, true, 700, pillPx, 0.08);
  const action = sign.action.toUpperCase();
  const pillW = widthOf(g, action, 0.08 * pillPx) + 52 * u;
  g.fillStyle = accent;
  roundRect(g, x0, y, pillW, pillH, pillH / 2);
  g.fill();
  g.fillStyle = PALETTE.uiBg;
  g.fillText(action, Math.round(x0 + 26 * u), Math.round(y + pillH / 2 + pillPx * 0.35));
}

export interface SignBoard {
  /** Rectangle facing -Z, `width` × `height` metres, centred on its origin. */
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  dispose(): void;
}

/** A rectangle facing -Z whose texture reads left to right from the -Z side. */
function screenPlane(width: number, height: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, height);
  geometry.rotateY(Math.PI);
  return geometry;
}

/**
 * One screen per station, all sharing a label size (the largest at which the longest label
 * still fits) so the bank reads as one family. `resolution` is the texture width in pixels.
 */
export function makeStationSigns(signs: readonly StationSign[], width: number, height: number, accent: string, resolution: number): SignBoard[] {
  const probe = canvasOf(2, 2).g;
  let shared: number = SIGN.labelMax;
  for (const sign of signs) shared = Math.min(shared, labelFit(probe, sign.label));
  shared = Math.max(SIGN.labelMin, shared);

  return signs.map((sign) => {
    const { canvas, g } = canvasOf(resolution, (resolution * height) / width);
    drawStationSign(g, canvas.width, canvas.height, sign, accent, shared);
    const texture = toTexture(canvas);
    const material = makeTextMaterial(texture, { transparent: false, decal: true });
    const geometry = screenPlane(width, height);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'station-sign';
    return {
      mesh,
      material,
      dispose: () => {
        geometry.dispose();
        material.dispose();
        texture.dispose();
      },
    };
  });
}

/**
 * The entrance name board: place name, what the place holds, and the signal glyph. One mesh
 * carrying the same face on both sides (`depth` apart), so it reads on the way in and out.
 */
export function makeNameBoard(name: string, subtitle: string, width: number, height: number, depth: number, accent: string, resolution: number): SignBoard {
  const { canvas, g } = canvasOf(resolution, (resolution * height) / width);
  const W = canvas.width;
  const H = canvas.height;
  const u = W / 1024;
  drawBackdrop(g, W, H, accent, u);

  const glyph = H * 0.56;
  const gx = 60 * u + glyph / 2;
  drawGlyph(g, 'signal', gx, H / 2, glyph, PALETTE.uiInk, accent);

  const x0 = gx + glyph / 2 + 44 * u;
  const room = W - 60 * u - x0;
  const title = name.toUpperCase();
  let titlePx = H * 0.4;
  setFont(g, false, 700, titlePx, 0.04);
  const titleWidth = widthOf(g, title, 0.04 * titlePx);
  if (titleWidth > room) titlePx *= (room / titleWidth) * 0.98;
  const subPx = Math.min(H * 0.15, titlePx * 0.5);
  const gap = H * 0.07;
  const top = (H - (titlePx * CAP_HEIGHT + gap + subPx * CAP_HEIGHT)) / 2;

  setFont(g, false, 700, titlePx, 0.04);
  g.fillStyle = PALETTE.uiInk;
  g.fillText(fitEnd(g, title, room + 0.04 * titlePx), Math.round(x0), Math.round(top + titlePx * CAP_HEIGHT));
  setFont(g, true, 600, subPx, 0.2);
  g.fillStyle = accent;
  g.fillText(fitEnd(g, subtitle.toUpperCase(), room + 0.2 * subPx), Math.round(x0), Math.round(top + titlePx * CAP_HEIGHT + gap + subPx * CAP_HEIGHT));

  const texture = toTexture(canvas);
  const material = makeTextMaterial(texture, { transparent: false, decal: true });
  const front = screenPlane(width, height);
  front.translate(0, 0, -depth / 2);
  const back = new THREE.PlaneGeometry(width, height);
  back.translate(0, 0, depth / 2);
  const geometry = new THREE.BufferGeometry();
  for (const key of ['position', 'normal', 'uv'] as const) {
    const a = front.getAttribute(key);
    const b = back.getAttribute(key);
    const merged = new Float32Array(a.array.length + b.array.length);
    merged.set(a.array as Float32Array, 0);
    merged.set(b.array as Float32Array, a.array.length);
    geometry.setAttribute(key, new THREE.BufferAttribute(merged, a.itemSize));
  }
  const index = [...(front.getIndex()?.array ?? [])];
  for (const i of back.getIndex()?.array ?? []) index.push(i + front.getAttribute('position').count);
  geometry.setIndex(index);
  front.dispose();
  back.dispose();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'name-board';
  return {
    mesh,
    material,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

/**
 * Give a flat sign that faces -Z the same face towards +Z, in the one geometry: what the kit's
 * two-sided label does with a second mesh behind the first (the same plane turned half round
 * about Y), for one draw call where that is two. Done in place, so whoever owns the geometry
 * still releases all of it. Call it before the geometry is first drawn.
 */
export function faceBothWays(geometry: THREE.BufferGeometry): void {
  const index = geometry.getIndex();
  if (!index) return;
  const count = geometry.getAttribute('position').count;
  for (const key of ['position', 'normal', 'uv'] as const) {
    const front = geometry.getAttribute(key);
    const size = front.itemSize;
    const both = new Float32Array(front.array.length * 2);
    both.set(front.array, 0);
    both.set(front.array, front.array.length);
    // Half a turn about Y: x and z change sign, of places and of normals alike. The texture reads as it did.
    if (key !== 'uv') {
      for (let i = count; i < count * 2; i++) {
        both[i * size] = -both[i * size];
        both[i * size + 2] = -both[i * size + 2];
      }
    }
    geometry.setAttribute(key, new THREE.BufferAttribute(both, size));
  }
  const corners = [...index.array];
  for (let i = 0; i < index.count; i++) corners.push(index.getX(i) + count);
  geometry.setIndex(corners);
  // Whatever was measured was of the one face.
  geometry.boundingBox = null;
  geometry.boundingSphere = null;
}

/** V coordinate of the bright line in `makeBandTexture`. */
export const BAND_LINE = 0.9;

/**
 * A strip of brightness that tiles along V: one sharp line with a soft tail behind it. Scrolled
 * over a cone or a disc it becomes rings of signal travelling outwards. `floor` is the level
 * between the rings, `tail` how strong the glow trailing each ring is.
 */
export function makeBandTexture(floor: number, tail: number): THREE.CanvasTexture {
  const rows = 128;
  const { canvas, g } = canvasOf(4, rows);
  for (let y = 0; y < rows; y++) {
    const v = 1 - (y + 0.5) / rows;
    const line = Math.exp(-(((v - BAND_LINE) / 0.028) ** 2));
    const wake = v < BAND_LINE ? tail * Math.exp(-(BAND_LINE - v) / 0.16) : 0;
    const level = Math.round(255 * Math.min(1, floor + (1 - floor) * Math.min(1, line + wake)));
    g.fillStyle = `rgb(${level}, ${level}, ${level})`;
    g.fillRect(0, y, 4, 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}


/** Soft round dot for lamp halos. */
export function makeHaloTexture(): THREE.CanvasTexture {
  const { canvas, g } = canvasOf(64, 64);
  const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}
