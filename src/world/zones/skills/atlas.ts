/**
 * One texture for many short labels. The Crystal Field tags every shard, which would be dozens
 * of textures with the kit's one-label-one-texture helper; here they share a canvas and the
 * plates that carry them share a mesh.
 *
 * The whole canvas is filled with the plate colour, so a label quad laid on a plate of the
 * same colour has no visible edge and neighbouring labels cannot bleed into each other.
 */
import * as THREE from 'three';
import { FONTS } from '../../../config';
import { makeTextMaterial } from '../../text';
import type { MeshBuilder, V3 } from './build';

export interface AtlasText {
  text: string;
  color: string;
  /** Font size in pixels before the atlas is fitted. */
  px: number;
  font?: 'display' | 'mono';
  weight?: number;
  /** Tracking in em. */
  tracking?: number;
  /** A small filled square in this colour before the text: the shard's colour chip. */
  chip?: string;
  /** Longest the entry may be, in em of its own size; a longer text is cut and ends in an ellipsis. */
  maxEm?: number;
}

export interface AtlasRegion {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** Width / height of the region. */
  aspect: number;
  /** Height of the region in em of its own text: world height = em size in metres × this. */
  emHeight: number;
}

export interface TextAtlas {
  texture: THREE.CanvasTexture;
  material: THREE.MeshBasicMaterial;
  regions: AtlasRegion[];
  /** Texture coordinate of a texel that is plain plate colour. */
  blank: readonly [number, number];
  dispose(): void;
}

const WIDTH = 1024;
const MAX_HEIGHT = 1024;
const GUTTER = 6;
/** Capital height of the bundled faces as a fraction of the font size (same figure as text.ts). */
const CAP_HEIGHT = 0.7;
/** Box around the text, in em. */
const BOX_HEIGHT = 1.3;
const MARGIN = 0.16;
const CHIP = 0.52;
const CHIP_GAP = 0.42;

interface Placed {
  x: number;
  y: number;
  w: number;
  h: number;
  px: number;
}

function fontOf(entry: AtlasText, px: number): string {
  return `${entry.weight ?? 600} ${px}px ${entry.font === 'mono' ? FONTS.mono : FONTS.display}`;
}

export function makeTextAtlas(entries: readonly AtlasText[], background: string, intensity = 1): TextAtlas {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g) throw new Error('2D canvas is unavailable');
  const tracked = 'letterSpacing' in g;

  const measure = (entry: AtlasText, px: number): number => {
    g.font = fontOf(entry, px);
    const tracking = (entry.tracking ?? 0) * px;
    if (tracked) g.letterSpacing = `${tracking.toFixed(2)}px`;
    const text = Math.max(0, g.measureText(entry.text).width - (entry.text.length > 0 && tracked ? tracking : 0));
    return text + (entry.chip ? (CHIP + CHIP_GAP) * px : 0) + 2 * MARGIN * px;
  };

  // Cut what is too long to be worth shrinking onto its plate.
  const fitted = entries.map((entry) => {
    if (entry.maxEm === undefined) return entry;
    let text = entry.text;
    while (text.length > 2 && measure({ ...entry, text }, 100) > entry.maxEm * 100) text = `${text.slice(0, -2).trimEnd()}…`;
    return text === entry.text ? entry : { ...entry, text };
  });

  // Shelf-pack; shrink everything together until the sheet fits.
  let placed: Placed[] = [];
  let height = 0;
  let scale = 1;
  for (let attempt = 0; attempt < 24; attempt++) {
    placed = [];
    let x = GUTTER;
    let y = GUTTER;
    let shelf = 0;
    for (const entry of fitted) {
      let px = Math.max(10, Math.floor(entry.px * scale));
      let w = measure(entry, px);
      const room = WIDTH - 2 * GUTTER;
      if (w > room) {
        px = Math.max(10, Math.floor((px * room) / w));
        w = Math.min(room, measure(entry, px));
      }
      const h = Math.ceil(BOX_HEIGHT * px);
      w = Math.ceil(w);
      if (x + w > WIDTH - GUTTER) {
        x = GUTTER;
        y += shelf + GUTTER;
        shelf = 0;
      }
      placed.push({ x, y, w, h, px });
      x += w + GUTTER;
      shelf = Math.max(shelf, h);
    }
    height = y + shelf + GUTTER;
    if (height <= MAX_HEIGHT) break;
    scale *= Math.max(0.7, Math.sqrt(MAX_HEIGHT / height) * 0.97);
  }

  canvas.width = WIDTH;
  canvas.height = Math.max(8, Math.min(MAX_HEIGHT, Math.ceil(height / 4) * 4));
  g.fillStyle = background;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.textBaseline = 'alphabetic';

  const regions: AtlasRegion[] = fitted.map((entry, i) => {
    const at = placed[i];
    const px = at.px;
    g.font = fontOf(entry, px);
    if (tracked) g.letterSpacing = `${((entry.tracking ?? 0) * px).toFixed(2)}px`;
    let x = at.x + MARGIN * px;
    const middle = at.y + at.h / 2;
    if (entry.chip) {
      const size = CHIP * px;
      g.fillStyle = entry.chip;
      g.save();
      g.translate(x + size / 2, middle);
      g.rotate(Math.PI / 4);
      g.fillRect(-size * 0.36, -size * 0.36, size * 0.72, size * 0.72);
      g.restore();
      x += (CHIP + CHIP_GAP) * px;
    }
    g.fillStyle = entry.color;
    g.fillText(entry.text, Math.round(x), Math.round(middle + (CAP_HEIGHT * px) / 2));
    return {
      u0: at.x / canvas.width,
      u1: (at.x + at.w) / canvas.width,
      v0: 1 - (at.y + at.h) / canvas.height,
      v1: 1 - at.y / canvas.height,
      aspect: at.w / at.h,
      emHeight: at.h / px,
    };
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  const material = makeTextMaterial(texture, { transparent: false, decal: false, intensity });

  return {
    texture,
    material,
    regions,
    // The gutter in the corner is never drawn on.
    blank: [2 / canvas.width, 1 - 2 / canvas.height],
    dispose() {
      material.dispose();
      texture.dispose();
    },
  };
}

export interface PlateText {
  region: AtlasRegion;
  /** Height of the text box in metres; its width follows from the region. */
  height: number;
  /** Offset of the text's centre from the plate's centre: to the reader's right, and up. */
  x?: number;
  y?: number;
}

export interface PlateOptions {
  /** Centre of the plate in the builder's frame. */
  at: V3;
  width: number;
  height: number;
  /** Size of the cut corners, metres. */
  chamfer?: number;
  thickness?: number;
}

/**
 * A dark slab with cut corners carrying atlas regions on both faces. It stands in the
 * builder's XY plane, front towards -Z like every label of the kit, and reads the right way
 * round from either side.
 */
export function addPlate(builder: MeshBuilder, atlas: TextAtlas, texts: readonly PlateText[], opts: PlateOptions): void {
  const [cx, cy, cz] = opts.at;
  const w = opts.width / 2;
  const h = opts.height / 2;
  const c = Math.min(opts.chamfer ?? 0.08, w, h);
  const t = (opts.thickness ?? 0.05) / 2;
  const blank = atlas.blank;
  // Outline in the reader's terms (x to the reader's right), counter-clockwise.
  const outline: [number, number][] = [
    [-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c],
  ];
  for (const face of [-1, 1]) {
    // A reader on the -Z side has +X on the left, so that face mirrors X.
    const toLocal = (x: number, y: number, lift: number): V3 => [cx + face * x, cy + y, cz + face * (t + lift)];
    builder.fan(outline.map(([x, y]) => toLocal(x, y, 0)), '#ffffff', { uv: blank });
    for (const text of texts) {
      const { region } = text;
      const th = text.height / 2;
      const tw = th * region.aspect;
      const x = text.x ?? 0;
      const y = text.y ?? 0;
      builder.fan(
        [toLocal(x - tw, y - th, 0.006), toLocal(x + tw, y - th, 0.006), toLocal(x + tw, y + th, 0.006), toLocal(x - tw, y + th, 0.006)],
        '#ffffff',
        { uvs: [[region.u0, region.v0], [region.u1, region.v0], [region.u1, region.v1], [region.u0, region.v1]] },
      );
    }
  }
  // Rim, so the slab is solid seen edge-on.
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % outline.length];
    builder.fan([[cx - x0, cy + y0, cz - t], [cx - x0, cy + y0, cz + t], [cx - x1, cy + y1, cz + t], [cx - x1, cy + y1, cz - t]], '#ffffff', { uv: blank });
  }
}
