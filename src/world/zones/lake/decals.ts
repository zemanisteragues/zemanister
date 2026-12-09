/**
 * Every painted word and number of the lake (lane numbers, the distance marking, ground
 * lettering) on ONE texture atlas and ONE mesh, so all of it costs a single draw call.
 * Positions are in the lake frame (see frame.ts); headings are local to it.
 */
import * as THREE from 'three';
import { FONTS } from '../../../config';
import { makeTextMaterial } from '../../text';

interface Entry {
  key: string;
  /** Four corners, counter-clockwise from the bottom-left as the reader sees it. */
  corners: number[];
}

export interface FlatOptions {
  x: number;
  z: number;
  /** Height of the surface it is painted on. Default the level ground. */
  y?: number;
  /** A traveller on this heading reads it the right way up. */
  heading: number;
  /** Height of the capitals, measured along the direction of travel, metres. */
  length: number;
  /** Glyph width relative to natural proportions; below 1 stretches them along the travel, as road markings are. Default 0.5. */
  squeeze?: number;
  /** How much higher the far edge is than the near one, for text painted on a slope. Default 0. */
  rise?: number;
  color: string;
}

export interface UprightOptions {
  x: number;
  y: number;
  z: number;
  /** Heading the text looks along: a reader stands in front of it, on that side. */
  facing: number;
  /** Height of the capitals, metres. */
  height: number;
  color: string;
}

export interface Decals {
  flat(text: string, opts: FlatOptions): void;
  upright(text: string, opts: UprightOptions): void;
  /** Create the atlas and the mesh, parented to `parent`. */
  build(parent: THREE.Object3D): void;
  dispose(): void;
}

const FONT_PX = 96;
const ROW = 112;
const ATLAS_WIDTH = 1024;
/** Capital height of the display face as a fraction of the font size. */
const CAP = 0.7;
/** Clear of z-fighting with the surface underneath, too low to see as a step. */
const LIFT = 0.035;

export function makeDecals(): Decals {
  const entries: Entry[] = [];
  const colors = new Map<string, { text: string; color: string }>();
  const probe = document.createElement('canvas').getContext('2d');
  const font = `700 ${FONT_PX}px ${FONTS.display}`;
  const widthOf = (text: string): number => {
    if (!probe) return text.length * FONT_PX * 0.6;
    probe.font = font;
    return probe.measureText(text).width;
  };
  const register = (text: string, color: string): string => {
    const key = `${color}|${text}`;
    if (!colors.has(key)) colors.set(key, { text, color });
    return key;
  };
  /** Size of a text cell (width, height) whose capitals are `capital` metres tall. */
  const cellOf = (text: string, capital: number): [number, number] => {
    const height = (capital * ROW) / (FONT_PX * CAP);
    return [(height * (widthOf(text) + 16)) / ROW, height];
  };

  let geometry: THREE.BufferGeometry | null = null;
  let material: THREE.Material | null = null;
  let texture: THREE.CanvasTexture | null = null;
  let mesh: THREE.Mesh | null = null;

  return {
    flat(text, opts) {
      const [natural, length] = cellOf(text, opts.length);
      const width = natural * (opts.squeeze ?? 0.5);
      const y = (opts.y ?? 0) + LIFT;
      const lift = (opts.rise ?? 0) / 2;
      // Right and forward of a traveller on `heading` (types.ts convention).
      const rx = (Math.cos(opts.heading) * width) / 2;
      const rz = (-Math.sin(opts.heading) * width) / 2;
      const fx = (-Math.sin(opts.heading) * length) / 2;
      const fz = (-Math.cos(opts.heading) * length) / 2;
      entries.push({
        key: register(text, opts.color),
        corners: [
          opts.x - rx - fx, y - lift, opts.z - rz - fz,
          opts.x + rx - fx, y - lift, opts.z + rz - fz,
          opts.x + rx + fx, y + lift, opts.z + rz + fz,
          opts.x - rx + fx, y + lift, opts.z - rz + fz,
        ],
      });
    },

    upright(text, opts) {
      const [width, height] = cellOf(text, opts.height);
      // The reader's right, and a nudge off the surface towards the reader.
      const ux = (-Math.cos(opts.facing) * width) / 2;
      const uz = (Math.sin(opts.facing) * width) / 2;
      const x = opts.x - Math.sin(opts.facing) * LIFT;
      const z = opts.z - Math.cos(opts.facing) * LIFT;
      const y0 = opts.y - height / 2;
      const y1 = opts.y + height / 2;
      entries.push({
        key: register(text, opts.color),
        corners: [x - ux, y0, z - uz, x + ux, y0, z + uz, x + ux, y1, z + uz, x - ux, y1, z - uz],
      });
    },

    build(parent) {
      if (entries.length === 0 || mesh) return;
      // Shelf-pack the distinct strings into rows.
      const cells = new Map<string, { x: number; y: number; w: number }>();
      let cursorX = 0;
      let cursorY = 0;
      for (const [key, { text }] of colors) {
        const w = Math.min(ATLAS_WIDTH, Math.ceil(widthOf(text)) + 16);
        if (cursorX + w > ATLAS_WIDTH) {
          cursorX = 0;
          cursorY += ROW;
        }
        cells.set(key, { x: cursorX, y: cursorY, w });
        cursorX += w;
      }
      const height = THREE.MathUtils.ceilPowerOfTwo(cursorY + ROW);
      const canvas = document.createElement('canvas');
      canvas.width = ATLAS_WIDTH;
      canvas.height = height;
      const g = canvas.getContext('2d');
      if (g) {
        g.font = font;
        g.textBaseline = 'alphabetic';
        for (const [key, cell] of cells) {
          const entry = colors.get(key);
          if (!entry) continue;
          g.fillStyle = entry.color;
          g.fillText(entry.text, cell.x + 8, cell.y + (ROW + FONT_PX * CAP) / 2, ATLAS_WIDTH - 16);
        }
      }

      const positions = new Float32Array(entries.length * 12);
      const uvs = new Float32Array(entries.length * 8);
      const indices: number[] = [];
      entries.forEach((entry, i) => {
        const cell = cells.get(entry.key);
        if (!cell) return;
        positions.set(entry.corners, i * 12);
        const u0 = cell.x / ATLAS_WIDTH;
        const u1 = (cell.x + cell.w) / ATLAS_WIDTH;
        const v0 = 1 - (cell.y + ROW) / height;
        const v1 = 1 - cell.y / height;
        uvs.set([u0, v0, u1, v0, u1, v1, u0, v1], i * 8);
        indices.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      });

      texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      // Matches text.ts: premultiplied, so minified glyph edges do not pick up dark fringes.
      texture.premultiplyAlpha = true;
      material = makeTextMaterial(texture, { transparent: true });
      geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geometry.setIndex(indices);
      geometry.computeBoundingSphere();
      mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'lake-decals';
      parent.add(mesh);
    },

    dispose() {
      mesh?.removeFromParent();
      geometry?.dispose();
      material?.dispose();
      texture?.dispose();
      mesh = null;
    },
  };
}
