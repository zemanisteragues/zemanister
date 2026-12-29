/**
 * In-world text: canvas-drawn textures and the unlit meshes that carry them.
 *
 *   makeTextTexture(text, opts)      → a crisp texture of one or more lines
 *   makeLabel(text, opts)            → a plane sized in metres, optionally on a backing plate
 *   makeTextPanelTexture(card, opts) → a designed card (kicker, title, body, chips …) as a texture
 *   makeTextPanel(card, opts)        → the same card on a plane, for billboards and screens
 *   makeTextPanelAtlas(cells, opts)  → several cards in ONE texture, for a row of boards drawn as one mesh
 *   makeGroundText(color)            → words painted flat on the ground, all in one mesh
 *
 * CONVENTIONS
 *  - Every mesh made here FACES -Z, like every prop with a front: it reads correctly for a viewer
 *    standing on its -Z side, so `object.rotation.y = heading` turns it to face `forward(heading)`.
 *    To lay one flat on the ground (text top towards +Z) set `object.rotation.x = Math.PI / 2`.
 *  - Everything is unlit (MeshBasicMaterial, not tone-mapped): legible in full sun and in shadow.
 *  - Textures are mip-mapped and anisotropic. Opaque screen art is decoded from sRGB after
 *    filtering. Transparent text uses premultiplied alpha to keep light strokes free of dark fringes.
 *  - Everything returned has `dispose()`; nothing here is cached or shared. Call it from your
 *    system's `dispose` (a PropSet from props.ts does it for you).
 *  - The bundled fonts must be loaded before any of this runs (main.ts guarantees it).
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../config';
import { InkTexture, LetteringMaterial } from '../render/lettering';
import type { CardData } from '../types';

export type TextFont = 'display' | 'mono';
export type TextAlign = 'left' | 'center' | 'right';

export interface TextStyle {
  /** 'display' = Space Grotesk (default), 'mono' = JetBrains Mono. */
  font?: TextFont;
  /** CSS font weight, 300 … 700. Default 600. */
  weight?: number;
  /** Text colour. Default PALETTE.uiInk. */
  color?: string;
  /** Alignment of the lines within the block. Default 'center'. */
  align?: TextAlign;
  /** Extra tracking in em (0.08 suits upper-case signage). Default 0. */
  letterSpacing?: number;
  /** Line pitch as a multiple of the font size. Default 1.18. */
  lineHeight?: number;
  uppercase?: boolean;
}

export interface TextTextureOptions extends TextStyle {
  /** Font size in texture pixels. Default 96, enough for a 0.5 m line seen from 5 m. */
  fontSize?: number;
  /** Wrap lines wider than this many em. Default: only explicit "\n" breaks. */
  maxWidth?: number;
  /** Margin around the text block in em: one number, or [horizontal, vertical]. Default 0.2. */
  padding?: number | readonly [number, number];
  /** Opaque fill behind the text. Omit for a transparent texture. */
  background?: string;
  /** Grow the canvas (text stays centred) until it has this width / height, e.g. to fill a flag. */
  aspect?: number;
  /** Largest texture edge in pixels; the font shrinks to fit. Default (and most) 2048. */
  maxSize?: number;
}

export interface TextTexture {
  texture: THREE.CanvasTexture;
  /** Texture size in pixels. */
  width: number;
  height: number;
  /** width / height. */
  aspect: number;
  /** Number of lines drawn. */
  lines: number;
  /** Pixels from one baseline to the next; world size per pixel = lineHeightInMetres / pitch. */
  pitch: number;
  /** False when the texture has an opaque background. */
  transparent: boolean;
  dispose(): void;
}

export interface LabelOptions extends TextStyle {
  /** Height of ONE LINE in metres (the line pitch; capitals are about 0.6 of it). Default 0.5. */
  height?: number;
  /** Wrap so the label is at most this wide, in metres. */
  maxWidth?: number;
  /** Backing plate: a colour, or `true` for the standard dark plate. Default none (floating text). */
  plate?: string | boolean;
  /** Corner radius of the plate as a fraction of the line height. Default 0.28. */
  plateRadius?: number;
  /** Margin between text and plate edge in em: one number, or [horizontal, vertical]. */
  padding?: number | readonly [number, number];
  /** Also readable from behind (adds a second face). Default false. */
  doubleSided?: boolean;
  /** Brightness multiplier; above 1 is HDR and blooms. Default 1. */
  intensity?: number;
  /** Where the origin sits, in the reader's terms. Default 'center' / 'middle'. */
  anchorX?: 'left' | 'center' | 'right';
  anchorY?: 'top' | 'middle' | 'bottom';
  /** Font size in texture pixels. Default 96. */
  fontSize?: number;
  /** Largest texture edge in pixels; the font shrinks to fit, the label keeps its size in metres. Default 2048. */
  maxSize?: number;
}

export interface Label {
  /** The plane. Faces -Z; its origin is set by anchorX / anchorY. */
  object: THREE.Mesh;
  texture: THREE.CanvasTexture;
  material: THREE.MeshBasicMaterial;
  /** World size in metres. */
  width: number;
  height: number;
  dispose(): void;
}

export type TextPanelTheme = 'dark' | 'light' | 'holo';

export interface TextPanelStyle {
  /** 'dark' (screens, default), 'light' (hull-coloured board), 'holo' (transparent, for holo screens). */
  theme?: TextPanelTheme;
  /** Accent colour. Default: `card.accent`, then PALETTE.accent2. */
  accent?: string;
  /** Large numeral in the top-right corner, e.g. 1 → "01". */
  index?: string | number;
  /** Short call to action in a filled pill, bottom right, e.g. "Open ↗". */
  footer?: string;
  /** Texture pixels across the panel width. Default 1024. */
  resolution?: number;
  /** A word in a filled pill in the top-right corner, e.g. the mark of a placeholder. */
  tag?: string;
  /**
   * A card that is waiting for its text: a dashed border and a faint hatch, so that it reads
   * as set aside on purpose and never as broken. Default false.
   */
  draft?: boolean;
}

export interface TextPanelTextureOptions extends TextPanelStyle {
  /** width / height of the panel. Default 16 / 9. */
  aspect?: number;
}

export interface TextPanelOptions extends TextPanelStyle {
  /** World size in metres. Default 4 × 2.25. */
  width?: number;
  height?: number;
  /** Corner radius in metres. Default 0 (square corners). */
  cornerRadius?: number;
  /** Show the card on the back as well. Default false. */
  doubleSided?: boolean;
}

/** A card drawn to a texture; `redraw` repaints it in place with other content. */
export interface PanelTexture {
  texture: THREE.CanvasTexture;
  /** Texture size in pixels. */
  width: number;
  height: number;
  /** width / height. */
  aspect: number;
  /** True for the 'holo' theme (no background). */
  transparent: boolean;
  redraw(card: CardData): void;
  dispose(): void;
}

/** One card of an atlas: what to print, the proportions of the board it goes on, and its style. */
export interface PanelAtlasCell {
  card: CardData;
  /** width / height of the board. */
  aspect: number;
  style?: TextPanelStyle;
  /** Pixels across this cell, where it should differ from the atlas's `cellWidth` (a title board). */
  width?: number;
}

/** Several cards drawn into one opaque texture. */
export interface PanelAtlas {
  texture: THREE.CanvasTexture;
  width: number;
  height: number;
  /** Where each cell lies in the texture, in the order given: UVs of its left, bottom, right and top edges. */
  cells: readonly { u0: number; v0: number; u1: number; v1: number }[];
  dispose(): void;
}

export interface TextPanel {
  /** The plane. Faces -Z, centred on its origin. */
  object: THREE.Mesh;
  texture: THREE.CanvasTexture;
  material: THREE.MeshBasicMaterial;
  width: number;
  height: number;
  /** Redraw with different content (same size). */
  setCard(card: CardData): void;
  dispose(): void;
}

/* ---------------------------------------------------------------- internals */

const MAX_TEXTURE_SIZE = 2048;
/** Clamped by three to what the GPU supports. */
const ANISOTROPY = 8;
/** Capital height of both bundled faces as a fraction of the font size. */
const CAP_HEIGHT = 0.7;

type Ctx2D = CanvasRenderingContext2D;

function createCanvas(width: number, height: number): { canvas: HTMLCanvasElement; g: Ctx2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.ceil(width));
  canvas.height = Math.max(2, Math.ceil(height));
  const g = canvas.getContext('2d');
  if (!g) throw new Error('2D canvas is unavailable');
  return { canvas, g };
}

function setFont(g: Ctx2D, font: TextFont, weight: number, px: number, trackingEm = 0): void {
  g.font = `${weight} ${px}px ${font === 'mono' ? FONTS.mono : FONTS.display}`;
  // Older Safari has no canvas letter-spacing; text there is simply set a little tighter.
  if ('letterSpacing' in g) g.letterSpacing = `${(trackingEm * px).toFixed(2)}px`;
  g.textBaseline = 'alphabetic';
}

/** Width of `text` without the tracking that canvas adds after the last glyph. */
function measure(g: Ctx2D, text: string, trackingPx = 0): number {
  return Math.max(0, g.measureText(text).width - (text.length > 0 ? trackingPx : 0));
}

/** Greedy word wrap; explicit "\n" always breaks. */
function wrap(g: Ctx2D, text: string, maxWidth: number, trackingPx = 0): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (!Number.isFinite(maxWidth)) {
      out.push(paragraph);
      continue;
    }
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && measure(g, candidate, trackingPx) > maxWidth) {
        out.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    out.push(line);
  }
  return out;
}

/** Shorten `text` with an ellipsis until it fits `maxWidth`. */
function fit(g: Ctx2D, text: string, maxWidth: number): string {
  if (measure(g, text) <= maxWidth) return text;
  let cut = text.length;
  while (cut > 1 && measure(g, `${text.slice(0, cut).trimEnd()}…`) > maxWidth) cut--;
  return `${text.slice(0, cut).trimEnd()}…`;
}

function clampLines(g: Ctx2D, lines: string[], maxLines: number, maxWidth: number): string[] {
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, Math.max(1, maxLines));
  kept[kept.length - 1] = fit(g, `${kept[kept.length - 1]} …`, maxWidth);
  return kept;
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
function alpha(hex: string, a: number): string {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = Number.parseInt(h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function toTexture(canvas: HTMLCanvasElement, transparent: boolean): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = ANISOTROPY;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  // Straight alpha would filter the (black) transparent texels into the glyph edges.
  texture.premultiplyAlpha = transparent;
  return texture;
}

function pad2(padding: number | readonly [number, number] | undefined, fallback: number): [number, number] {
  if (padding === undefined) return [fallback, fallback];
  return typeof padding === 'number' ? [padding, padding] : [padding[0], padding[1]];
}

/**
 * A rectangle in the XY plane facing -Z, optionally with rounded corners, UVs 0 … 1 so that
 * the texture reads left to right for a viewer on the -Z side. `ox`/`oy` shift the origin.
 */
function facePlane(width: number, height: number, radius = 0, ox = 0, oy = 0): THREE.BufferGeometry {
  const outline: [number, number][] = [];
  const r = Math.min(radius, width / 2, height / 2);
  if (r <= 1e-4) {
    outline.push([-width / 2, -height / 2], [width / 2, -height / 2], [width / 2, height / 2], [-width / 2, height / 2]);
  } else {
    const steps = 4;
    const corners: [number, number, number][] = [
      [width / 2 - r, -height / 2 + r, -Math.PI / 2],
      [width / 2 - r, height / 2 - r, 0],
      [-width / 2 + r, height / 2 - r, Math.PI / 2],
      [-width / 2 + r, -height / 2 + r, Math.PI],
    ];
    for (const [cx, cy, start] of corners) {
      for (let i = 0; i <= steps; i++) {
        const a = start + (i / steps) * (Math.PI / 2);
        outline.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    }
  }
  // Triangle fan around the centre. X is mirrored so the face (and its winding) looks towards -Z.
  const count = outline.length;
  const positions = new Float32Array((count + 1) * 3);
  const normals = new Float32Array((count + 1) * 3);
  const uvs = new Float32Array((count + 1) * 2);
  const indices: number[] = [];
  const put = (i: number, x: number, y: number): void => {
    positions[i * 3] = -x + ox;
    positions[i * 3 + 1] = y + oy;
    positions[i * 3 + 2] = 0;
    normals[i * 3 + 2] = -1;
    uvs[i * 2] = x / width + 0.5;
    uvs[i * 2 + 1] = y / height + 0.5;
  };
  put(0, 0, 0);
  for (let i = 0; i < count; i++) {
    put(i + 1, outline[i][0], outline[i][1]);
    indices.push(0, 1 + i, 1 + ((i + 1) % count));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/** A second face showing the same thing to a viewer on the +Z side. */
function addBackFace(mesh: THREE.Mesh): void {
  const back = new THREE.Mesh(mesh.geometry, mesh.material);
  back.rotation.y = Math.PI;
  back.renderOrder = mesh.renderOrder;
  mesh.add(back);
}

/* ------------------------------------------------------------------ public */

/**
 * Unlit material for a texture made in this module (or any opaque texture).
 * Transparent text textures are premultiplied, so they need this exact blend state;
 * a plain `MeshBasicMaterial({ map, transparent: true })` would darken their edges.
 */
export function makeTextMaterial(
  texture: THREE.Texture | null,
  opts: { transparent?: boolean; intensity?: number; decal?: boolean } = {},
): THREE.MeshBasicMaterial {
  const transparent = opts.transparent ?? true;
  const material = new LetteringMaterial({ map: texture, toneMapped: false });
  if (opts.intensity !== undefined && opts.intensity !== 1) material.color.setScalar(opts.intensity);
  if (transparent) {
    material.transparent = true;
    material.blending = THREE.CustomBlending;
    material.blendEquation = THREE.AddEquation;
    material.blendSrc = THREE.OneFactor;
    material.blendDst = THREE.OneMinusSrcAlphaFactor;
    material.depthWrite = false;
  }
  if (opts.decal ?? transparent) {
    // Text usually sits a hair in front of a surface; this keeps it from z-fighting far away.
    material.polygonOffset = true;
    material.polygonOffsetFactor = -2;
    material.polygonOffsetUnits = -2;
  }
  return material;
}

/** One or more lines of text as a texture. The texture is exactly as large as the text needs. */
export function makeTextTexture(text: string, opts: TextTextureOptions = {}): TextTexture {
  const font = opts.font ?? 'display';
  const weight = opts.weight ?? 600;
  const align = opts.align ?? 'center';
  const tracking = opts.letterSpacing ?? 0;
  const lineHeight = opts.lineHeight ?? 1.18;
  const [padX, padY] = pad2(opts.padding, 0.2);
  const content = opts.uppercase ? text.toUpperCase() : text;

  const probe = createCanvas(2, 2).g;
  const limit = Math.min(MAX_TEXTURE_SIZE, Math.max(16, opts.maxSize ?? MAX_TEXTURE_SIZE));
  let px = Math.max(8, Math.round(opts.fontSize ?? 96));
  let lines: string[] = [];
  let blockWidth = 0;
  // Shrink the font until the texture fits the limit (at most the size every GPU supports).
  for (let attempt = 0; attempt < 6; attempt++) {
    setFont(probe, font, weight, px, tracking);
    lines = wrap(probe, content, opts.maxWidth !== undefined ? opts.maxWidth * px : Infinity, tracking * px);
    blockWidth = 0;
    for (const line of lines) blockWidth = Math.max(blockWidth, measure(probe, line, tracking * px));
    let width = blockWidth + 2 * padX * px;
    let height = lines.length * lineHeight * px + 2 * padY * px;
    // The canvas grows to the requested proportions, so that is what has to fit.
    if (opts.aspect !== undefined && opts.aspect > 0) {
      if (width / height < opts.aspect) width = height * opts.aspect;
      else height = width / opts.aspect;
    }
    // One pixel of slack for the rounding up to whole pixels below.
    const over = Math.max((width + 1) / limit, (height + 1) / limit);
    if (over <= 1) break;
    px = Math.max(8, Math.floor(px / over) - 1);
  }

  const pitch = Math.round(lineHeight * px);
  let width = Math.ceil(blockWidth + 2 * padX * px);
  let height = Math.ceil(lines.length * pitch + 2 * padY * px);
  const textHeight = height;
  if (opts.aspect !== undefined && opts.aspect > 0) {
    if (width / height < opts.aspect) width = Math.ceil(height * opts.aspect);
    else height = Math.ceil(width / opts.aspect);
  }
  const { canvas, g } = createCanvas(width, height);

  if (opts.background) {
    g.fillStyle = opts.background;
    g.fillRect(0, 0, canvas.width, canvas.height);
  }
  setFont(g, font, weight, px, tracking);
  g.fillStyle = opts.color ?? PALETTE.uiInk;
  const left = (canvas.width - blockWidth) / 2;
  const topEdge = (canvas.height - textHeight) / 2 + padY * px;
  for (let i = 0; i < lines.length; i++) {
    const lineWidth = measure(g, lines[i], tracking * px);
    const x = align === 'left' ? left : align === 'right' ? left + blockWidth - lineWidth : left + (blockWidth - lineWidth) / 2;
    // Centre the capitals in the line box: that is what reads as "centred" on a sign.
    const baseline = topEdge + i * pitch + (pitch + CAP_HEIGHT * px) / 2;
    g.fillText(lines[i], Math.round(x), Math.round(baseline));
  }

  const transparent = !opts.background;
  const texture = toTexture(canvas, transparent);
  return {
    texture,
    width: canvas.width,
    height: canvas.height,
    aspect: canvas.width / canvas.height,
    lines: lines.length,
    pitch,
    transparent,
    dispose: () => texture.dispose(),
  };
}

/**
 * Text on a plane sized in world units: `height` metres per line, width from the text.
 * Without a plate the text floats (alpha-blended); with one the label is a single opaque
 * rounded rectangle, which is the cheapest and most legible form. Faces -Z.
 */
export function makeLabel(text: string, opts: LabelOptions = {}): Label {
  const lineMetres = opts.height ?? 0.5;
  const lineHeight = opts.lineHeight ?? 1.18;
  const plate = opts.plate === true ? PALETTE.trim : opts.plate || undefined;
  const padding = pad2(opts.padding, plate ? 0.55 : 0.2);
  if (plate && opts.padding === undefined) padding[1] = 0.3;

  const tex = makeTextTexture(text, {
    font: opts.font,
    weight: opts.weight,
    color: opts.color ?? (plate ? PALETTE.uiInk : PALETTE.trim),
    align: opts.align,
    letterSpacing: opts.letterSpacing,
    lineHeight,
    uppercase: opts.uppercase,
    fontSize: opts.fontSize,
    maxSize: opts.maxSize,
    maxWidth: opts.maxWidth !== undefined ? (opts.maxWidth / lineMetres) * lineHeight - 2 * padding[0] : undefined,
    padding,
    background: plate,
  });

  const metresPerPixel = lineMetres / tex.pitch;
  const width = tex.width * metresPerPixel;
  const height = tex.height * metresPerPixel;
  const ox = opts.anchorX === 'left' ? -width / 2 : opts.anchorX === 'right' ? width / 2 : 0;
  const oy = opts.anchorY === 'bottom' ? height / 2 : opts.anchorY === 'top' ? -height / 2 : 0;
  const geometry = facePlane(width, height, plate ? (opts.plateRadius ?? 0.28) * lineMetres : 0, ox, oy);
  const material = makeTextMaterial(tex.texture, { transparent: tex.transparent, intensity: opts.intensity });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'label';
  if (opts.doubleSided) addBackFace(mesh);

  return {
    object: mesh,
    texture: tex.texture,
    material,
    width,
    height,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      tex.dispose();
    },
  };
}

/* -------------------------------------------------------------- text panels */

interface PanelTheme {
  background: string | null;
  ink: string;
  muted: string;
  /** Text colour on top of an accent-filled pill. */
  onAccent: string;
}

const PANEL_THEMES: Record<TextPanelTheme, PanelTheme> = {
  dark: { background: PALETTE.uiBg, ink: PALETTE.uiInk, muted: PALETTE.uiMuted, onAccent: PALETTE.uiBg },
  light: { background: PALETTE.hull, ink: PALETTE.trim, muted: PALETTE.trimLight, onAccent: PALETTE.trim },
  holo: { background: null, ink: PALETTE.uiInk, muted: PALETTE.glass, onAccent: PALETTE.uiBg },
};

function drawPanel(g: Ctx2D, W: number, H: number, card: CardData, style: TextPanelStyle): void {
  const theme = PANEL_THEMES[style.theme ?? 'dark'];
  const accent = style.accent ?? card.accent ?? PALETTE.accent2;
  // Every measure below is in design units of a 1024 × 576 panel. Scaling by area (not width)
  // keeps type a sensible size on tall and on letterbox panels alike.
  const u = Math.sqrt(W * H) / 768;
  const pad = 52 * u;

  g.clearRect(0, 0, W, H);
  if (theme.background) {
    g.fillStyle = theme.background;
    g.fillRect(0, 0, W, H);
    const wash = g.createRadialGradient(W, 0, 0, W, 0, Math.max(W, H) * 0.75);
    wash.addColorStop(0, alpha(accent, style.theme === 'light' ? 0.22 : 0.26));
    wash.addColorStop(1, alpha(accent, 0));
    g.fillStyle = wash;
    g.fillRect(0, 0, W, H);
  }

  if (style.draft) {
    // Set aside, not broken: a faint hatch across the card and a dashed line round it.
    g.save();
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
    g.strokeStyle = alpha(accent, 0.09);
    g.lineWidth = 10 * u;
    for (let x = -H; x < W; x += 44 * u) {
      g.beginPath();
      g.moveTo(x, H);
      g.lineTo(x + H, 0);
      g.stroke();
    }
    g.restore();
    g.save();
    g.strokeStyle = alpha(accent, 0.8);
    g.lineWidth = 4 * u;
    g.setLineDash([22 * u, 14 * u]);
    roundRect(g, pad * 0.42, pad * 0.42, W - pad * 0.84, H - pad * 0.84, 14 * u);
    g.stroke();
    g.restore();
  }

  // Accent bar down the left edge.
  g.fillStyle = accent;
  roundRect(g, pad, pad, 10 * u, H - 2 * pad, 5 * u);
  g.fill();

  const x0 = pad + 38 * u;
  const x1 = W - pad;
  let top = pad;
  let reserved = 0;
  /** Room the tag takes from the kicker's line. */
  let tagged = 0;
  if (style.tag) {
    const px = 22 * u;
    const pillH = 40 * u;
    setFont(g, 'mono', 700, px, 0.1);
    const label = style.tag.toUpperCase();
    const width = measure(g, label, 0.1 * px) + 36 * u;
    g.fillStyle = accent;
    roundRect(g, x1 - width, pad - 6 * u, width, pillH, pillH / 2);
    g.fill();
    g.fillStyle = theme.onAccent;
    g.fillText(label, Math.round(x1 - width + 18 * u), Math.round(pad - 6 * u + pillH / 2 + px * 0.35));
    tagged = width + 20 * u;
  }

  // Large index numeral, top right, outlined so it never competes with the title.
  if (style.index !== undefined && style.index !== '') {
    const numeral = typeof style.index === 'number' ? String(style.index).padStart(2, '0') : style.index;
    const px = 128 * u;
    setFont(g, 'display', 700, px, -0.02);
    const width = measure(g, numeral, -0.02 * px);
    g.lineWidth = 3 * u;
    g.lineJoin = 'round';
    g.strokeStyle = alpha(accent, 0.9);
    g.strokeText(numeral, Math.round(x1 - width), Math.round(pad + CAP_HEIGHT * px));
    reserved = Math.min(width + 28 * u, (x1 - x0) * 0.4);
  }

  // Kicker: a long one (a role at two places, say) wraps onto a second line before it is cut.
  if (card.kicker) {
    const px = 25 * u;
    const pitch = px * 1.34;
    const room = x1 - x0 - Math.max(reserved, tagged);
    setFont(g, 'mono', 600, px, 0.14);
    g.fillStyle = accent;
    const lines = clampLines(g, wrap(g, card.kicker.toUpperCase(), room, 0.14 * px), 2, room);
    lines.forEach((line, n) => g.fillText(fit(g, line, room), Math.round(x0), Math.round(top + px * 0.86 + n * pitch)));
    top += px + (lines.length - 1) * pitch + 18 * u;
  }

  // The chip row is anchored to the bottom edge; the title must leave room for it.
  let bottom = H - pad;
  const tags = card.tags ?? [];
  const chipH = 46 * u;
  const hasChips = tags.length > 0 || Boolean(style.footer);
  if (hasChips) bottom -= chipH + 22 * u;

  // Title: as large as fits on two lines without running into the chips.
  const titleWidth = x1 - x0 - reserved;
  let titlePx = 94 * u;
  let titleLines: string[] = [];
  for (; ; titlePx -= 6 * u) {
    setFont(g, 'display', 700, titlePx, -0.015);
    titleLines = wrap(g, card.title, titleWidth, -0.015 * titlePx);
    const fitsWidth = titleLines.length <= 2 && titleLines.every((line) => measure(g, line) <= titleWidth);
    const fitsHeight = top + titleLines.length * titlePx * 1.06 <= bottom;
    if ((fitsWidth && fitsHeight) || titlePx <= 40 * u) break;
  }
  const titleRoom = Math.max(1, Math.min(2, Math.floor((bottom - top) / (titlePx * 1.06))));
  titleLines = clampLines(g, titleLines, titleRoom, titleWidth);
  g.fillStyle = theme.ink;
  for (const line of titleLines) {
    g.fillText(fit(g, line, titleWidth), Math.round(x0), Math.round(top + titlePx * 0.84));
    top += titlePx * 1.06;
  }
  top += 14 * u;

  if (hasChips) {
    const y = H - pad - chipH;
    let right = x1;
    if (style.footer) {
      const px = 23 * u;
      setFont(g, 'mono', 700, px, 0.06);
      const label = style.footer.toUpperCase();
      const width = measure(g, label, 0.06 * px) + 44 * u;
      g.fillStyle = accent;
      roundRect(g, right - width, y, width, chipH, chipH / 2);
      g.fill();
      g.fillStyle = theme.onAccent;
      g.fillText(label, Math.round(right - width + 22 * u), Math.round(y + chipH / 2 + px * 0.35));
      right -= width + 16 * u;
    }
    const px = 22 * u;
    setFont(g, 'mono', 500, px, 0.02);
    let x = x0;
    for (const tag of tags) {
      const width = measure(g, tag, 0.02 * px) + 34 * u;
      if (x + width > right) break;
      g.fillStyle = alpha(accent, 0.14);
      roundRect(g, x, y, width, chipH, 11 * u);
      g.fill();
      g.lineWidth = 2 * u;
      g.strokeStyle = alpha(accent, 0.7);
      roundRect(g, x + u, y + u, width - 2 * u, chipH - 2 * u, 10 * u);
      g.stroke();
      g.fillStyle = theme.ink;
      g.fillText(tag, Math.round(x + 17 * u), Math.round(y + chipH / 2 + px * 0.35));
      x += width + 12 * u;
    }
  }

  // Facts sit above the chips, but only if a line of body still fits over them.
  const facts = (card.facts ?? []).slice(0, 3);
  const factsH = 66 * u;
  const bodyLine = 35 * u * 1.36;
  const needed = factsH + (card.body ? 20 * u + bodyLine : 0);
  if (facts.length > 0 && bottom - top >= needed) {
    const y = bottom - factsH;
    const column = (x1 - x0) / facts.length;
    facts.forEach((fact, i) => {
      const x = x0 + i * column;
      setFont(g, 'mono', 500, 18 * u, 0.12);
      g.fillStyle = theme.muted;
      g.fillText(fit(g, fact.label.toUpperCase(), column - 18 * u), Math.round(x), Math.round(y + 18 * u));
      setFont(g, 'display', 600, 30 * u, 0);
      g.fillStyle = theme.ink;
      g.fillText(fit(g, fact.value, column - 18 * u), Math.round(x), Math.round(y + 56 * u));
    });
    bottom = y - 20 * u;
  }

  // Body fills whatever is left, in the largest size that shows all of it.
  if (card.body) {
    const sizes = [46, 40, 35];
    for (let i = 0; i < sizes.length; i++) {
      const px = sizes[i] * u;
      const pitch = px * 1.36;
      const room = Math.floor((bottom - top) / pitch);
      setFont(g, 'display', 500, px, 0);
      const wrapped = wrap(g, card.body, x1 - x0);
      const last = i === sizes.length - 1;
      if (wrapped.length > room && !last) continue;
      if (room >= 1) {
        const lines = clampLines(g, wrapped, room, x1 - x0);
        g.fillStyle = theme.muted;
        lines.forEach((line, n) => g.fillText(line, Math.round(x0), Math.round(top + px * 0.9 + n * pitch)));
      }
      break;
    }
  }
}

/** A designed card as a texture, for a holo screen, a billboard or your own mesh. */
export function makeTextPanelTexture(card: CardData, opts: TextPanelTextureOptions = {}): PanelTexture {
  const aspect = opts.aspect ?? 16 / 9;
  let width = Math.round(opts.resolution ?? 1024);
  let height = Math.round(width / aspect);
  const over = Math.max(width / MAX_TEXTURE_SIZE, height / MAX_TEXTURE_SIZE);
  if (over > 1) {
    width = Math.floor(width / over);
    height = Math.floor(height / over);
  }
  const { canvas, g } = createCanvas(width, height);
  drawPanel(g, canvas.width, canvas.height, card, opts);
  const transparent = (opts.theme ?? 'dark') === 'holo';
  const texture = transparent ? toTexture(canvas, true) : new InkTexture(canvas);
  return {
    texture,
    width: canvas.width,
    height: canvas.height,
    aspect: canvas.width / canvas.height,
    transparent,
    redraw: (next) => {
      drawPanel(g, canvas.width, canvas.height, next, opts);
      texture.needsUpdate = true;
    },
    dispose: () => texture.dispose(),
  };
}

/**
 * Several cards in one opaque texture, laid out in rows: a set of boards then costs one
 * texture and, with their faces merged into one geometry, one draw call. `cellWidth` is the
 * pixels across an ordinary cell (default 640: a 2.7 m board read from six metres); the atlas
 * is at most 2048 px either way, and the cells shrink together to fit.
 */
export function makeTextPanelAtlas(cells: readonly PanelAtlasCell[], opts: { cellWidth?: number } = {}): PanelAtlas {
  const GUTTER = 8;
  let scale = 1;
  let boxes: { x: number; y: number; w: number; h: number }[] = [];
  let width = 2;
  let height = 2;
  // Shelf-pack; if the shelves run past the limit, shrink every cell and pack again.
  for (let attempt = 0; attempt < 8; attempt++) {
    boxes = [];
    let x = GUTTER;
    let y = GUTTER;
    let row = 0;
    width = 2;
    for (const cell of cells) {
      const w = Math.max(64, Math.round((cell.width ?? opts.cellWidth ?? 640) * scale));
      const h = Math.max(32, Math.round(w / cell.aspect));
      if (x + w + GUTTER > MAX_TEXTURE_SIZE && x > GUTTER) {
        x = GUTTER;
        y += row + GUTTER;
        row = 0;
      }
      boxes.push({ x, y, w, h });
      x += w + GUTTER;
      row = Math.max(row, h);
      width = Math.max(width, x);
    }
    height = y + row + GUTTER;
    if (width <= MAX_TEXTURE_SIZE && height <= MAX_TEXTURE_SIZE) break;
    scale *= 0.84;
  }
  const { canvas, g } = createCanvas(Math.min(width, MAX_TEXTURE_SIZE), Math.min(height, MAX_TEXTURE_SIZE));
  g.fillStyle = PALETTE.uiBg;
  g.fillRect(0, 0, canvas.width, canvas.height);
  cells.forEach((cell, i) => {
    const at = boxes[i];
    g.save();
    g.translate(at.x, at.y);
    g.beginPath();
    g.rect(0, 0, at.w, at.h);
    g.clip();
    drawPanel(g, at.w, at.h, cell.card, cell.style ?? {});
    g.restore();
  });
  const texture = new InkTexture(canvas);
  return {
    texture,
    width: canvas.width,
    height: canvas.height,
    // Half a pixel in from each edge: the neighbour never bleeds in.
    cells: boxes.map((at) => ({
      u0: (at.x + 0.5) / canvas.width,
      v0: 1 - (at.y + at.h - 0.5) / canvas.height,
      u1: (at.x + at.w - 0.5) / canvas.width,
      v1: 1 - (at.y + 0.5) / canvas.height,
    })),
    dispose: () => texture.dispose(),
  };
}

/**
 * A card on a plane: kicker, title, wrapped body, facts, tag chips, accent bar and an optional
 * large index numeral. Takes the same CardData the HUD shows for an interactable. Faces -Z.
 */
export function makeTextPanel(card: CardData, opts: TextPanelOptions = {}): TextPanel {
  const width = opts.width ?? 4;
  const height = opts.height ?? 2.25;
  const tex = makeTextPanelTexture(card, { ...opts, aspect: width / height });
  const geometry = facePlane(width, height, opts.cornerRadius ?? 0);
  const material = makeTextMaterial(tex.texture, { transparent: tex.transparent, decal: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'text-panel';
  if (opts.doubleSided) addBackFace(mesh);
  return {
    object: mesh,
    texture: tex.texture,
    material,
    width,
    height,
    setCard: tex.redraw,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      tex.dispose();
    },
  };
}

/* -------------------------------------------------------------- ground text */

export interface GroundTextOptions {
  /** Centre of the text, in the space of whatever the mesh is added to. */
  x: number;
  z: number;
  /** A traveller on this heading (types.ts convention) reads the text the right way up. Default 0. */
  heading?: number;
  /** Height of the capitals as painted, measured ALONG the direction of travel, metres. */
  length: number;
  /**
   * Width of the glyphs relative to their natural proportions. The default 0.5 paints them
   * twice as long as usual, the way road markings are, so they read from a low camera.
   */
  squeeze?: number;
}

export interface GroundText {
  /** Queue a piece of text. Nothing is drawn until `build`; the same string is stored once. */
  add(text: string, opts: GroundTextOptions): void;
  /** Create the atlas and the mesh, once. Returns null when nothing was queued; adds the mesh to `parent` if given. */
  build(parent?: THREE.Object3D): THREE.Mesh | null;
  dispose(): void;
}

/**
 * Lettering painted flat on level ground: lane names, start lines, distance marks. Every
 * piece queued here shares ONE texture atlas and ONE mesh, so twenty words cost one draw call.
 *
 *   const paint = makeGroundText(PALETTE.hull);
 *   paint.add('START', { x: 4, z: -12, heading: 0, length: 1.2 });
 *   paint.build(props.group);
 *   …
 *   paint.dispose();
 *
 * Positions are in the space of the mesh's parent: world metres under a group at the origin,
 * or a place's own frame. The mesh lies `lift` metres above y = 0 (zone discs are level), is
 * unlit like all text here, and has no collider. The atlas holds eighteen rows of 1024 px:
 * some sixty distinct words; whatever is queued beyond that stays blank.
 */
export function makeGroundText(color: string, opts: { lift?: number; name?: string } = {}): GroundText {
  const FONT_PX = 96;
  const ROW = 112;
  const WIDTH = 1024;
  const lift = opts.lift ?? 0.04;
  const entries: { text: string; x: number; z: number; heading: number; width: number; length: number }[] = [];
  const probe = createCanvas(2, 2).g;
  setFont(probe, 'display', 700, FONT_PX);
  const widthOf = (text: string): number => Math.min(WIDTH, Math.ceil(probe.measureText(text).width) + 16);

  let geometry: THREE.BufferGeometry | null = null;
  let material: THREE.Material | null = null;
  let texture: THREE.CanvasTexture | null = null;
  let mesh: THREE.Mesh | null = null;

  return {
    add(text, at) {
      // Capitals are CAP_HEIGHT of the font size; the painted cell is one ROW tall.
      const cell = (at.length * ROW) / (FONT_PX * CAP_HEIGHT);
      entries.push({ text, x: at.x, z: at.z, heading: at.heading ?? 0, length: cell, width: ((cell * widthOf(text)) / ROW) * (at.squeeze ?? 0.5) });
    },

    build(parent) {
      if (mesh || entries.length === 0) return mesh;
      // Shelf-pack the distinct strings into rows.
      const cells = new Map<string, { x: number; y: number; w: number }>();
      let cursorX = 0;
      let cursorY = 0;
      for (const { text } of entries) {
        if (cells.has(text)) continue;
        const w = widthOf(text);
        if (cursorX + w > WIDTH) {
          cursorX = 0;
          cursorY += ROW;
        }
        cells.set(text, { x: cursorX, y: cursorY, w });
        cursorX += w;
      }
      const { canvas, g } = createCanvas(WIDTH, Math.min(MAX_TEXTURE_SIZE, cursorY + ROW));
      setFont(g, 'display', 700, FONT_PX);
      g.fillStyle = color;
      for (const [text, cell] of cells) g.fillText(text, cell.x + 8, cell.y + (ROW + FONT_PX * CAP_HEIGHT) / 2, WIDTH - 16);

      const positions = new Float32Array(entries.length * 12);
      const uvs = new Float32Array(entries.length * 8);
      const indices: number[] = [];
      entries.forEach((entry, i) => {
        const cell = cells.get(entry.text);
        if (!cell) return;
        const u0 = cell.x / canvas.width;
        const u1 = (cell.x + cell.w) / canvas.width;
        const v0 = 1 - (cell.y + ROW) / canvas.height;
        const v1 = 1 - cell.y / canvas.height;
        // Half-extents to the right of and ahead of a traveller on `heading`.
        const rx = Math.cos(entry.heading) * (entry.width / 2);
        const rz = -Math.sin(entry.heading) * (entry.width / 2);
        const fx = -Math.sin(entry.heading) * (entry.length / 2);
        const fz = -Math.cos(entry.heading) * (entry.length / 2);
        // Near-left, near-right, far-right, far-left: counter-clockwise seen from above.
        positions.set(
          [
            entry.x - rx - fx, lift, entry.z - rz - fz,
            entry.x + rx - fx, lift, entry.z + rz - fz,
            entry.x + rx + fx, lift, entry.z + rz + fz,
            entry.x - rx + fx, lift, entry.z - rz + fz,
          ],
          i * 12,
        );
        uvs.set([u0, v0, u1, v0, u1, v1, u0, v1], i * 8);
        indices.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      });

      texture = toTexture(canvas, true);
      material = makeTextMaterial(texture, { transparent: true });
      geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geometry.setIndex(indices);
      geometry.computeBoundingSphere();
      mesh = new THREE.Mesh(geometry, material);
      mesh.name = opts.name ?? 'ground-text';
      parent?.add(mesh);
      return mesh;
    },

    dispose() {
      mesh?.removeFromParent();
      geometry?.dispose();
      material?.dispose();
      texture?.dispose();
      mesh = null;
      geometry = null;
      material = null;
      texture = null;
    },
  };
}
