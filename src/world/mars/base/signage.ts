/**
 * All the fixed lettering of Touchdown Base in ONE texture and two draw calls.
 *
 * Every string (the welcome board, the road signs, the stencils on tanks and habitats, the
 * words painted on the ground) is packed into one coverage atlas, white on black, used as an
 * alpha map; each use is a quad tinted by its vertex colour. Signs are unlit, so they read in
 * sun and in shade; ground paint is lit, so shadows fall across it like across the pad.
 *
 * The atlas is laid out once every string is known (`finish`), tallest first, and is exactly
 * as tall as its content.
 */
import * as THREE from 'three';
import { FONTS } from '../../../config';
import { LetteringMaterial, PaintedLetteringMaterial } from '../../../render/lettering';
import { tintOf, type V3 } from './sculpt';

export interface AtlasEntry {
  /** Where the string sits in the texture. Zero until `TextAtlas.finish` has laid the atlas out. */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** Width / height of the box the string was drawn in. */
  aspect: number;
}

export interface AtlasStyle {
  font?: 'display' | 'mono';
  weight?: number;
  /** Font size in texture pixels. */
  size: number;
  /** Tracking in em. */
  tracking?: number;
  /** Shrink the font until the string is at most this many pixels wide. */
  maxWidth?: number;
}

/**
 * The three styles everything at the base is set in. Sharing them matters: a string is stored
 * once per style, so the name on a sign, on the ground and on the board is one piece of atlas.
 */
export const TEXT = {
  display: { size: 96, weight: 700, tracking: 0.04, maxWidth: 1000 },
  mono: { font: 'mono', size: 56, weight: 700, tracking: 0.12, maxWidth: 1000 },
  big: { size: 128, weight: 700, tracking: 0.02, maxWidth: 1000 },
} as const satisfies Record<string, AtlasStyle>;

/** Box height and baseline as multiples of the font size; capitals are 0.7 of it. */
const BOX = 1.12;
const BASELINE = 0.82;
/** Height of a quad that shows capitals `cap` metres tall. */
export const boxForCap = (cap: number): number => (cap * BOX) / 0.7;

const GUTTER = 6;
/** Every WebGL 2 device takes a texture this tall. */
const MAX_HEIGHT = 2048;

interface Slot {
  entry: AtlasEntry;
  text: string;
  font: string;
  spacing: string;
  px: number;
  w: number;
  h: number;
  x: number;
  y: number;
}

export class TextAtlas {
  private readonly probe: CanvasRenderingContext2D;
  private readonly slots: Slot[] = [];
  private readonly known = new Map<string, AtlasEntry>();
  private texture: THREE.CanvasTexture | null = null;

  constructor(private readonly width = 1024) {
    const probe = document.createElement('canvas').getContext('2d');
    if (!probe) throw new Error('2D canvas is unavailable');
    this.probe = probe;
  }

  /** Queue a string (the same string in the same style is stored once). Call before `finish`. */
  add(text: string, style: AtlasStyle): AtlasEntry {
    const g = this.probe;
    const tracking = style.tracking ?? 0;
    const limit = Math.min(style.maxWidth ?? Infinity, this.width - 2 * GUTTER - 4);
    let px = style.size;
    let width = 0;
    let font = '';
    let spacing = '0px';
    for (let attempt = 0; attempt < 8; attempt++) {
      font = `${style.weight ?? 700} ${px}px ${style.font === 'mono' ? FONTS.mono : FONTS.display}`;
      spacing = `${(tracking * px).toFixed(2)}px`;
      g.font = font;
      if ('letterSpacing' in g) g.letterSpacing = spacing;
      width = Math.max(1, g.measureText(text).width - (text.length > 0 ? tracking * px : 0));
      if (width <= limit) break;
      px = Math.max(8, Math.floor((px * limit) / width));
    }
    const key = `${font}|${spacing}|${text}`;
    const found = this.known.get(key);
    if (found) return found;
    const w = Math.ceil(width) + 4;
    const h = Math.ceil(px * BOX);
    const entry: AtlasEntry = { u0: 0, v0: 0, u1: 0, v1: 0, aspect: w / h };
    this.known.set(key, entry);
    this.slots.push({ entry, text, font, spacing, px, w, h, x: 0, y: 0 });
    return entry;
  }

  /** Lay the atlas out, draw it and return it. Coverage only: use it as an `alphaMap`. */
  finish(): THREE.CanvasTexture {
    if (this.texture) return this.texture;
    // Tallest first: every shelf is then at least as tall as whatever is put on it later.
    const order = [...this.slots].sort((a, b) => b.h - a.h);
    const shelves: { y: number; x: number }[] = [];
    const placed: Slot[] = [];
    let bottom = GUTTER;
    for (const slot of order) {
      let shelf = shelves.find((candidate) => candidate.x + slot.w + GUTTER <= this.width);
      if (!shelf) {
        if (bottom + slot.h + GUTTER > MAX_HEIGHT) {
          console.warn(`[zemanister] base: text atlas is full, "${slot.text}" was left out`);
          continue;
        }
        shelf = { y: bottom, x: GUTTER };
        shelves.push(shelf);
        bottom += slot.h + GUTTER;
      }
      slot.x = shelf.x;
      slot.y = shelf.y;
      shelf.x += slot.w + GUTTER;
      placed.push(slot);
    }

    const canvas = document.createElement('canvas');
    canvas.width = this.width;
    canvas.height = Math.max(4, Math.ceil(bottom / 4) * 4);
    const g = canvas.getContext('2d');
    if (!g) throw new Error('2D canvas is unavailable');
    g.fillStyle = '#000000';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#ffffff';
    g.textBaseline = 'alphabetic';
    for (const slot of placed) {
      g.font = slot.font;
      if ('letterSpacing' in g) g.letterSpacing = slot.spacing;
      g.fillText(slot.text, slot.x + 2, Math.round(slot.y + slot.px * BASELINE));
      slot.entry.u0 = slot.x / canvas.width;
      slot.entry.u1 = (slot.x + slot.w) / canvas.width;
      // Canvas rows run downwards, texture V upwards.
      slot.entry.v0 = 1 - (slot.y + slot.h) / canvas.height;
      slot.entry.v1 = 1 - slot.y / canvas.height;
    }

    this.texture = new THREE.CanvasTexture(canvas);
    // Three reads alphaMap coverage from green. RG8 preserves it at half
    // the bandwidth of RGBA8, including the mip chain, with no CPU readback.
    this.texture.format = THREE.RGFormat;
    this.texture.anisotropy = 8;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    return this.texture;
  }

  dispose(): void {
    this.texture?.dispose();
    this.texture = null;
  }
}

const _c = new THREE.Color();

export interface QuadPlacement {
  /** Where the anchor point of the text box goes. */
  at: V3;
  /** Unit vectors of the reader's right and of "up" on the page. */
  right: V3;
  up: V3;
  /** Height of the text box in metres (see `boxForCap`). */
  height: number;
  /** Width in metres; default follows the text's own proportions. Narrower squeezes, never wraps. */
  maxWidth?: number;
  /** Stretch along `up` (words painted on the ground are drawn long, the way road markings are). */
  stretch?: number;
  color: string;
  anchor?: 'left' | 'center' | 'right';
}

/** Collects text quads that share the atlas into one geometry. */
export class LabelBatch {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  /** One per quad; its texture coordinates are read in `build`, after the atlas is laid out. */
  private readonly entries: AtlasEntry[] = [];

  get empty(): boolean {
    return this.idx.length === 0;
  }

  /** Returns the width the text ended up with, metres. */
  add(entry: AtlasEntry, place: QuadPlacement): number {
    const height = place.height * (place.stretch ?? 1);
    const width = Math.min(place.height * entry.aspect, place.maxWidth ?? Infinity);
    const [rx, ry, rz] = place.right;
    const [ux, uy, uz] = place.up;
    const shift = place.anchor === 'left' ? 0 : place.anchor === 'right' ? -width : -width / 2;
    const base = this.pos.length / 3;
    tintOf(place.color, _c);
    // Bottom-left, bottom-right, top-right, top-left.
    const corners: readonly (readonly [number, number])[] = [
      [shift, -height / 2],
      [shift + width, -height / 2],
      [shift + width, height / 2],
      [shift, height / 2],
    ];
    for (const [a, b] of corners) {
      this.pos.push(place.at[0] + rx * a + ux * b, place.at[1] + ry * a + uy * b, place.at[2] + rz * a + uz * b);
      this.col.push(_c.r, _c.g, _c.b);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.entries.push(entry);
    return width;
  }

  /** Call after `TextAtlas.finish`. */
  build(): THREE.BufferGeometry {
    const uv: number[] = [];
    for (const { u0, v0, u1, v1 } of this.entries) uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geometry.setIndex(this.idx);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** Unlit, tinted per quad: signs and stencils that must read in sun and in shade. */
export function signMaterial(atlas: THREE.Texture): THREE.MeshBasicMaterial {
  return new LetteringMaterial({
    alphaMap: atlas,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/** Lit, tinted per quad: lettering painted on the ground, shaded like the ground around it. */
export function paintTextMaterial(atlas: THREE.Texture): THREE.MeshStandardMaterial {
  return new PaintedLetteringMaterial({
    alphaMap: atlas,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    roughness: 0.9,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
}

/**
 * A frame for placing things on something that stands at (x, z) turned to `heading`: its own
 * space (front towards -Z, the reader's right towards -X when they face that front) to the scene.
 */
export interface Frame {
  x: number;
  z: number;
  heading: number;
  point(lx: number, ly: number, lz: number): V3;
  dir(lx: number, lz: number): V3;
}

export function frameAt(x: number, z: number, heading: number): Frame {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  return {
    x,
    z,
    heading,
    point: (lx, ly, lz) => [x + lx * cos + lz * sin, ly, z - lx * sin + lz * cos],
    dir: (lx, lz) => [lx * cos + lz * sin, 0, -lx * sin + lz * cos],
  };
}
