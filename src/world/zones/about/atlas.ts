/**
 * One texture for every sign in the Observatory.
 *
 * The kit's labels each own a texture, which is right for a prop but would mean a dozen
 * textures here (eight timeline signs, the entrance totems, the deck sign). Instead the signs
 * are drawn side by side on one canvas and shown by one mesh of plates: one texture, one draw.
 * The plates are opaque, like the kit's plated labels, and unlit, so they read in sun and shade.
 */
import * as THREE from 'three';
import { FONTS } from '../../../config';
import { makeTextMaterial } from '../../text';
import type { V3 } from './sculpt';

export type Ctx2D = CanvasRenderingContext2D;

export interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Capital height of both bundled faces as a fraction of the font size. */
export const CAP_HEIGHT = 0.7;

export function setFont(g: Ctx2D, font: 'display' | 'mono', weight: number, px: number, trackingEm = 0): void {
  g.font = `${weight} ${px}px ${font === 'mono' ? FONTS.mono : FONTS.display}`;
  // Older Safari has no canvas letter-spacing; text there is simply set a little tighter.
  if ('letterSpacing' in g) g.letterSpacing = `${(trackingEm * px).toFixed(2)}px`;
  g.textBaseline = 'alphabetic';
}

/** Shorten `text` with an ellipsis until it fits `maxWidth`. */
export function fitText(g: Ctx2D, text: string, maxWidth: number): string {
  if (g.measureText(text).width <= maxWidth) return text;
  let cut = text.length;
  while (cut > 1 && g.measureText(`${text.slice(0, cut).trimEnd()}…`).width > maxWidth) cut--;
  return `${text.slice(0, cut).trimEnd()}…`;
}

/** Greedy word wrap. */
export function wrapText(g: Ctx2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && g.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** '#rrggbb' with an alpha, as a CSS colour. */
export function withAlpha(hex: string, a: number): string {
  const n = Number.parseInt(hex.replace('#', '').slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export function roundRect(g: Ctx2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + radius, y);
  g.arcTo(x + w, y, x + w, y + h, radius);
  g.arcTo(x + w, y + h, x, y + h, radius);
  g.arcTo(x, y + h, x, y, radius);
  g.arcTo(x, y, x + w, y, radius);
  g.closePath();
}

export class TextAtlas {
  readonly width: number;
  readonly height: number;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: Ctx2D;
  private cursorX = 0;
  private cursorY = 0;
  private rowHeight = 0;
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];

  /** `background` fills the whole sheet, so neighbouring cells never bleed a foreign colour into the mip-maps. */
  constructor(width: number, height: number, background: string) {
    this.width = Math.max(2, Math.ceil(width));
    this.height = Math.max(2, Math.ceil(height));
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    const g = this.canvas.getContext('2d');
    if (!g) throw new Error('2D canvas is unavailable');
    this.g = g;
    g.fillStyle = background;
    g.fillRect(0, 0, this.width, this.height);
  }

  /** Reserve the next free `w` × `h` pixels and draw into them; `draw` sees the cell at (0, 0). */
  cell(w: number, h: number, draw: (g: Ctx2D, w: number, h: number) => void): Cell {
    if (this.cursorX + w > this.width) {
      this.cursorX = 0;
      this.cursorY += this.rowHeight;
      this.rowHeight = 0;
    }
    const cell: Cell = { x: this.cursorX, y: this.cursorY, w, h };
    this.cursorX += w;
    this.rowHeight = Math.max(this.rowHeight, h);
    const g = this.g;
    g.save();
    g.beginPath();
    g.rect(cell.x, cell.y, w, h);
    g.clip();
    g.translate(cell.x, cell.y);
    draw(g, w, h);
    g.restore();
    return cell;
  }

  /**
   * Show `cell` on a plate. `normal` is the way the plate faces, `right` the direction its text
   * runs for someone reading it (both unit vectors): up, for the lettering on a totem.
   */
  plate(cell: Cell, centre: V3, normal: V3, right: V3, width: number, height: number): void {
    // up = normal × right, so that right × up faces the reader.
    const ux = normal[1] * right[2] - normal[2] * right[1];
    const uy = normal[2] * right[0] - normal[0] * right[2];
    const uz = normal[0] * right[1] - normal[1] * right[0];
    const hw = width / 2;
    const hh = height / 2;
    const base = this.pos.length / 3;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      this.pos.push(
        centre[0] + right[0] * hw * sx + ux * hh * sy,
        centre[1] + right[1] * hw * sx + uy * hh * sy,
        centre[2] + right[2] * hw * sx + uz * hh * sy,
      );
      // Half a texel in from the cell edge.
      const u = (sx < 0 ? cell.x + 0.5 : cell.x + cell.w - 0.5) / this.width;
      const v = 1 - (sy > 0 ? cell.y + 0.5 : cell.y + cell.h - 0.5) / this.height;
      this.uv.push(u, v);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** The mesh carrying every plate, and what releases it. */
  build(): { mesh: THREE.Mesh; dispose(): void } {
    const texture = new THREE.CanvasTexture(this.canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setIndex(this.idx);
    geometry.computeBoundingSphere();
    const material = makeTextMaterial(texture, { transparent: false, decal: true });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'signs';
    return {
      mesh,
      dispose() {
        geometry.dispose();
        material.dispose();
        texture.dispose();
      },
    };
  }
}
