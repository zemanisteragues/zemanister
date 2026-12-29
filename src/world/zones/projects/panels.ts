/**
 * The bay screens: one designed panel per project (bay number, kicker, title, year, tags), drawn
 * to canvas and packed into as few atlas textures as possible. All screens that share an atlas
 * are a single mesh, so six bays cost two draw calls and two textures.
 *
 * The bay number sits in a solid block of the project's colour, like a gate number: it is the
 * part that has to read from the far side of the plaza. The title takes the largest size that
 * fits in up to three lines.
 */
import * as THREE from 'three';
import { InkTexture } from '../../../render/lettering';
import { FONTS, PALETTE } from '../../../config';
import type { Project } from '../../../content';
import { makeTextMaterial } from '../../text';
import { inkOn } from './sculpt';

type Ctx2D = CanvasRenderingContext2D;

/** Texture pixels per metre of screen: 1024 px across the widest screen. */
const DENSITY = 122;
/** Clear pixels between cells so mip levels never bleed a neighbour's colours in. */
const GUTTER = 16;
const MAX_HEIGHT = 2048;
/** Capital height of both bundled faces as a fraction of the font size. */
const CAP = 0.7;

function setFont(g: Ctx2D, font: 'display' | 'mono', weight: number, px: number, trackingEm = 0): void {
  g.font = `${weight} ${px}px ${font === 'mono' ? FONTS.mono : FONTS.display}`;
  // Older Safari has no canvas letter-spacing; text there is simply set a little tighter.
  if ('letterSpacing' in g) g.letterSpacing = `${(trackingEm * px).toFixed(2)}px`;
  g.textBaseline = 'alphabetic';
}

/** Width of `text` without the tracking canvas adds after the last glyph. */
function measure(g: Ctx2D, text: string, trackingPx = 0): number {
  return Math.max(0, g.measureText(text).width - (text.length > 0 ? trackingPx : 0));
}

function wrap(g: Ctx2D, text: string, maxWidth: number, trackingPx = 0): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && measure(g, candidate, trackingPx) > maxWidth) {
      out.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line || out.length === 0) out.push(line);
  return out;
}

/** Shorten `text` with an ellipsis until it fits `maxWidth`. */
function fit(g: Ctx2D, text: string, maxWidth: number, trackingPx = 0): string {
  if (measure(g, text, trackingPx) <= maxWidth) return text;
  let cut = text.length;
  while (cut > 1 && measure(g, `${text.slice(0, cut).trimEnd()}…`, trackingPx) > maxWidth) cut--;
  return `${text.slice(0, cut).trimEnd()}…`;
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

/** '#rrggbb' (or '#rgb') with an alpha, as a CSS colour. */
export function alpha(hex: string, a: number): string {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = Number.parseInt(h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Use display-space mips for opaque screens and premultiplied coverage for decals. */
export function canvasTexture(canvas: HTMLCanvasElement, transparent: boolean): THREE.CanvasTexture {
  if (!transparent) return new InkTexture(canvas);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  // Straight alpha would filter the (black) transparent texels into the glyph edges.
  texture.premultiplyAlpha = true;
  return texture;
}

export function bayNumber(index: number): string {
  return String(index + 1).padStart(2, '0');
}

/** The largest title size (and its lines) that fits `width` × `height` in at most three lines. */
function fitTitle(g: Ctx2D, title: string, width: number, height: number, largest: number, smallest: number): { px: number; lines: string[] } {
  let px = largest;
  let lines: string[] = [];
  for (; ; px -= Math.max(2, largest * 0.04)) {
    px = Math.max(px, smallest);
    setFont(g, 'display', 700, px, -0.015);
    lines = wrap(g, title, width, -0.015 * px);
    const room = Math.max(1, Math.min(3, Math.floor(height / (px * 1.06))));
    const fits = lines.length <= room && lines.every((line) => measure(g, line, -0.015 * px) <= width);
    if (fits) break;
    if (px <= smallest) {
      // Still too long at the smallest size: keep what fits and end on an ellipsis.
      if (lines.length > room) {
        lines = lines.slice(0, room);
        lines[room - 1] = `${lines[room - 1]} …`;
      }
      lines = lines.map((line) => fit(g, line, width, -0.015 * px));
      break;
    }
  }
  return { px, lines };
}

/** Tag chips in one row from `x0`; whatever does not fit is summed up in a "+n" chip. */
function drawChips(g: Ctx2D, tags: readonly string[], x0: number, x1: number, y: number, h: number, px: number, accent: string): void {
  if (tags.length === 0) return;
  setFont(g, 'mono', 600, px, 0.02);
  const padX = px * 0.62;
  const gap = px * 0.42;
  const widths = tags.map((tag) => measure(g, tag, 0.02 * px) + 2 * padX);
  let shown = 0;
  let used = 0;
  for (let i = 0; i < tags.length; i++) {
    const more = tags.length - (i + 1);
    const reserve = more > 0 ? gap + measure(g, `+${more}`, 0.02 * px) + 2 * padX : 0;
    if (used + widths[i] + reserve > x1 - x0) break;
    used += widths[i] + gap;
    shown++;
  }
  const labels: string[] = tags.slice(0, shown);
  if (shown === 0) labels.push(fit(g, tags[0], x1 - x0 - 2 * padX - (tags.length > 1 ? gap + px * 2.6 : 0), 0.02 * px));
  const hidden = tags.length - labels.length;
  if (hidden > 0) labels.push(`+${hidden}`);
  let x = x0;
  labels.forEach((label, i) => {
    const width = measure(g, label, 0.02 * px) + 2 * padX;
    const counter = hidden > 0 && i === labels.length - 1;
    g.fillStyle = alpha(accent, counter ? 0.32 : 0.16);
    roundRect(g, x, y, width, h, h * 0.22);
    g.fill();
    g.lineWidth = Math.max(1.5, px * 0.07);
    g.strokeStyle = alpha(accent, 0.8);
    roundRect(g, x + 1, y + 1, width - 2, h - 2, h * 0.2);
    g.stroke();
    g.fillStyle = PALETTE.uiInk;
    g.fillText(label, Math.round(x + padX), Math.round(y + h / 2 + px * CAP * 0.5));
    x += width + gap;
  });
}

/** Draw one project's panel into the rectangle (0, 0, W, H) of `g`. */
export function drawBayPanel(g: Ctx2D, W: number, H: number, project: Project, index: number): void {
  const accent = project.accent || PALETTE.accent2;
  const onAccent = inkOn(accent, PALETTE.uiBg, PALETTE.uiInk);
  const number = bayNumber(index);
  const wide = W / H >= 1.6;
  const u = H / 512;

  g.fillStyle = PALETTE.uiBg;
  g.fillRect(0, 0, W, H);
  const wash = g.createRadialGradient(W, 0, 0, W, 0, Math.max(W, H) * 0.8);
  wash.addColorStop(0, alpha(accent, 0.3));
  wash.addColorStop(1, alpha(accent, 0));
  g.fillStyle = wash;
  g.fillRect(0, 0, W, H);

  const margin = 44 * u;
  let x0 = margin;
  let top = margin;
  const x1 = W - margin;

  if (wide) {
    // Gate-number block down the left edge.
    const block = Math.round(W * 0.268);
    g.fillStyle = accent;
    g.fillRect(0, 0, block, H);
    g.fillStyle = onAccent;
    setFont(g, 'mono', 700, 30 * u, 0.24);
    g.fillText('BAY', Math.round(36 * u), Math.round(40 * u + 30 * u * CAP));
    let px = 216 * u;
    for (; px > 60 * u; px -= 6 * u) {
      setFont(g, 'display', 700, px, -0.03);
      if (measure(g, number, -0.03 * px) <= block - 64 * u) break;
    }
    g.fillText(number, Math.round(32 * u), Math.round(H / 2 + px * CAP * 0.5));
    // Keep the whole range readable in the narrow bay-number column.
    const width = block - 64 * u;
    setFont(g, 'mono', 700, 32 * u, 0.02);
    const lines = wrap(g, project.year, width, 0.02 * 32 * u);
    for (let i = 0; i < lines.length; i++) {
      const y = H - (42 + (lines.length - i - 1) * 38) * u;
      g.fillText(lines[i], Math.round(36 * u), Math.round(y), width);
    }
    x0 = block + margin;
  } else {
    // Tall panel: the block becomes a band across the top.
    const band = Math.round(H * 0.31);
    g.fillStyle = accent;
    g.fillRect(0, 0, W, band);
    g.fillStyle = onAccent;
    const px = band * 0.92;
    setFont(g, 'display', 700, px, -0.03);
    g.fillText(number, Math.round(30 * u), Math.round(band / 2 + px * CAP * 0.5));
    const numberWidth = measure(g, number, -0.03 * px);
    setFont(g, 'mono', 700, 30 * u, 0.24);
    g.fillText('BAY', Math.round(30 * u + numberWidth + 26 * u), Math.round(band / 2 - 10 * u));
    setFont(g, 'mono', 700, 32 * u, 0.02);
    g.fillText(
      project.year,
      Math.round(30 * u + numberWidth + 26 * u),
      Math.round(band / 2 + 14 * u + 32 * u * CAP),
      W - numberWidth - 90 * u,
    );
    top = band + 30 * u;
  }

  // Kicker.
  if (project.kicker) {
    const px = (wide ? 34 : 38) * u;
    setFont(g, 'mono', 600, px, 0.14);
    g.fillStyle = accent;
    g.fillText(fit(g, project.kicker.toUpperCase(), x1 - x0, 0.14 * px), Math.round(x0), Math.round(top + px * CAP + 2 * u));
    top += px * CAP + 2 * u + 26 * u;
  }

  // Tag chips along the bottom edge.
  let bottom = H - margin;
  if (project.tags.length > 0) {
    const chipH = (wide ? 58 : 64) * u;
    drawChips(g, project.tags, x0, x1, bottom - chipH, chipH, (wide ? 29 : 32) * u, accent);
    bottom -= chipH + 24 * u;
  }

  // Title, centred in what is left.
  const room = bottom - top;
  const { px, lines } = fitTitle(g, project.title, x1 - x0, room, (wide ? 158 : 132) * u, (wide ? 54 : 50) * u);
  const pitch = px * 1.06;
  const blockHeight = (lines.length - 1) * pitch + px * CAP;
  let baseline = top + Math.max(0, (room - blockHeight) / 2) + px * CAP;
  setFont(g, 'display', 700, px, -0.015);
  g.fillStyle = PALETTE.uiInk;
  for (const line of lines) {
    g.fillText(line, Math.round(x0), Math.round(baseline));
    baseline += pitch;
  }
}

export interface ScreenSpec {
  project: Project;
  /** Where the screen surface is: XY plane, facing local -Z, centred (from `buildDock`). */
  matrix: THREE.Matrix4;
}

export interface BayScreens {
  meshes: THREE.Mesh[];
  /** Number of atlas textures in use. */
  textures: number;
  dispose(): void;
}

const _v = new THREE.Vector3();

/** Draw every panel and build the screen meshes (one per atlas) in the space of the matrices. */
export function buildBayScreens(specs: readonly ScreenSpec[], width: number, height: number): BayScreens {
  const meshes: THREE.Mesh[] = [];
  const disposables: { dispose(): void }[] = [];
  if (specs.length === 0) return { meshes, textures: 0, dispose: () => undefined };

  // Narrow screens drop to half-width cells, so two columns share one atlas no wider than 1024.
  const half = (1024 - GUTTER) / 2;
  const cellW = width * DENSITY > 700 ? Math.min(1024, Math.round(width * DENSITY)) : half;
  const cellH = Math.round((cellW * height) / width);
  const columns = cellW <= half ? 2 : 1;
  const rows = Math.max(1, Math.floor(MAX_HEIGHT / (cellH + GUTTER)));
  const perAtlas = columns * rows;

  for (let first = 0; first < specs.length; first += perAtlas) {
    const batch = specs.slice(first, first + perAtlas);
    const usedRows = Math.ceil(batch.length / columns);
    const canvas = document.createElement('canvas');
    canvas.width = columns * cellW + (columns - 1) * GUTTER;
    canvas.height = usedRows * cellH + (usedRows - 1) * GUTTER;
    const g = canvas.getContext('2d');
    if (!g) continue;
    g.fillStyle = PALETTE.uiBg;
    g.fillRect(0, 0, canvas.width, canvas.height);

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    batch.forEach((spec, i) => {
      const px = (i % columns) * (cellW + GUTTER);
      const py = Math.floor(i / columns) * (cellH + GUTTER);
      g.save();
      g.beginPath();
      g.rect(px, py, cellW, cellH);
      g.clip();
      g.translate(px, py);
      drawBayPanel(g, cellW, cellH, spec.project, first + i);
      g.restore();

      const u0 = px / canvas.width;
      const u1 = (px + cellW) / canvas.width;
      const vTop = 1 - py / canvas.height;
      const vBottom = 1 - (py + cellH) / canvas.height;
      // The screen faces local -Z, so the reader's left is +X.
      const corners: [number, number, number, number][] = [
        [width / 2, height / 2, u0, vTop],
        [width / 2, -height / 2, u0, vBottom],
        [-width / 2, -height / 2, u1, vBottom],
        [-width / 2, height / 2, u1, vTop],
      ];
      const base = positions.length / 3;
      for (const [x, y, cu, cv] of corners) {
        _v.set(x, y, 0).applyMatrix4(spec.matrix);
        positions.push(_v.x, _v.y, _v.z);
        uvs.push(cu, cv);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });

    const texture = canvasTexture(canvas, false);
    const material = makeTextMaterial(texture, { transparent: false, decal: true });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'bay-screens';
    meshes.push(mesh);
    disposables.push(texture, material, geometry);
  }

  return {
    meshes,
    textures: meshes.length,
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}
