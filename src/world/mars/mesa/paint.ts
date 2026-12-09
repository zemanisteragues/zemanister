/**
 * Paint on the ground of High Table: lines, chevrons, numbers and words, all on ONE texture
 * atlas and in ONE mesh, so the whole course costs a single draw call.
 *
 * Unlike the kit's ground text this follows the terrain: the ramp is a slope, the strip is
 * level only to within a few centimetres and the way back crosses rolling ground, so every
 * piece is laid as a small grid whose corners are set on the ground where they fall.
 */
import * as THREE from 'three';
import { FONTS } from '../../../config';
import { makeTextMaterial } from '../../text';

export interface PaintTextOptions {
  x: number;
  z: number;
  /** A traveller on this heading (types.ts convention) reads the text the right way up. */
  heading?: number;
  /** Height of the capitals as painted, measured along the direction of travel, metres. */
  length: number;
  /** Glyph width relative to natural proportions; below 1 stretches them along the travel. Default 0.5. */
  squeeze?: number;
  color: string;
}

export interface GroundPaint {
  /** A straight band from (ax, az) to (bx, bz), `width` across. */
  band(ax: number, az: number, bx: number, bz: number, width: number, color: string): void;
  /** A chevron whose point is at (x, z) and points along `heading`: `span` across, `depth` from point to tails. */
  chevron(x: number, z: number, heading: number, span: number, depth: number, thickness: number, color: string): void;
  text(text: string, opts: PaintTextOptions): void;
  /** Create the atlas and the mesh, once. */
  build(parent: THREE.Object3D): THREE.Mesh | null;
  dispose(): void;
}

const FONT_PX = 96;
const ROW = 112;
const ATLAS_WIDTH = 1024;
/** Capital height of the display face as a fraction of the font size. */
const CAP = 0.7;
/** A block of solid white in the corner of the atlas, for everything that is not text. */
const SOLID = 24;
/** Longest edge of a grid cell: the terrain's own cells are 1.72 m. */
const CELL = 1.1;

interface TextEntry extends Required<Omit<PaintTextOptions, 'color'>> {
  text: string;
  color: THREE.Color;
}

export function makeGroundPaint(heightAt: (x: number, z: number) => number, opts: { lift?: number; name?: string } = {}): GroundPaint {
  const lift = opts.lift ?? 0.045;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const texts: TextEntry[] = [];
  const tint = new THREE.Color();

  const probe = document.createElement('canvas').getContext('2d');
  const widthOf = (text: string): number => {
    if (!probe) return ROW;
    probe.font = `700 ${FONT_PX}px ${FONTS.display}`;
    return Math.min(ATLAS_WIDTH, Math.ceil(probe.measureText(text).width) + 16);
  };

  /**
   * A patch of `across` × `along` cells. `at(s, t)` gives the ground position of the point
   * `s` of the way across and `t` of the way along; `uv(s, t)` its place on the atlas.
   */
  const grid = (
    across: number,
    along: number,
    at: (s: number, t: number, out: { x: number; z: number }) => void,
    uv: ((s: number, t: number, out: { u: number; v: number }) => void) | null,
    color: THREE.Color,
    atlasHeight: number,
  ): void => {
    const base = positions.length / 3;
    const point = { x: 0, z: 0 };
    const texel = { u: 0, v: 0 };
    for (let j = 0; j <= along; j++) {
      for (let i = 0; i <= across; i++) {
        at(i / across, j / along, point);
        positions.push(point.x, heightAt(point.x, point.z) + lift, point.z);
        if (uv) uv(i / across, j / along, texel);
        else {
          texel.u = SOLID / 2 / ATLAS_WIDTH;
          texel.v = 1 - SOLID / 2 / atlasHeight;
        }
        uvs.push(texel.u, texel.v);
        colors.push(color.r, color.g, color.b);
      }
    }
    // Which way round the corners run seen from above decides the winding: the paint faces up.
    const p0 = base * 3;
    const p1 = (base + 1) * 3;
    const p2 = (base + across + 1) * 3;
    const cross =
      (positions[p1 + 2] - positions[p0 + 2]) * (positions[p2] - positions[p0]) - (positions[p1] - positions[p0]) * (positions[p2 + 2] - positions[p0 + 2]);
    const flip = cross < 0;
    for (let j = 0; j < along; j++) {
      for (let i = 0; i < across; i++) {
        const a = base + j * (across + 1) + i;
        const b = a + 1;
        const c = a + across + 1;
        const d = c + 1;
        if (flip) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
      }
    }
  };

  /** Bands are laid at once; their texel is fixed up when the atlas height is known. */
  const solids: { from: number; to: number }[] = [];

  const band = (ax: number, az: number, bx: number, bz: number, width: number, color: string): void => {
    const dx = bx - ax;
    const dz = bz - az;
    const length = Math.hypot(dx, dz);
    if (length < 1e-4 || width <= 0) return;
    const ux = dx / length;
    const uz = dz / length;
    const from = uvs.length / 2;
    grid(
      Math.max(1, Math.ceil(width / CELL)),
      Math.max(1, Math.ceil(length / CELL)),
      (s, t, out) => {
        out.x = ax + ux * length * t - uz * width * (s - 0.5);
        out.z = az + uz * length * t + ux * width * (s - 0.5);
      },
      null,
      tint.set(color),
      1,
    );
    solids.push({ from, to: uvs.length / 2 });
  };

  let mesh: THREE.Mesh | null = null;
  let geometry: THREE.BufferGeometry | null = null;
  let material: THREE.Material | null = null;
  let texture: THREE.CanvasTexture | null = null;

  return {
    band,

    chevron(x, z, heading, span, depth, thickness, color) {
      // Forward and right of a traveller on `heading`.
      const fx = -Math.sin(heading);
      const fz = -Math.cos(heading);
      const rx = Math.cos(heading);
      const rz = -Math.sin(heading);
      for (const side of [-1, 1]) {
        const tx = x + side * rx * (span / 2) - fx * depth;
        const tz = z + side * rz * (span / 2) - fz * depth;
        band(x, z, tx, tz, thickness, color);
      }
    },

    text(text, at) {
      texts.push({ text, x: at.x, z: at.z, heading: at.heading ?? 0, length: at.length, squeeze: at.squeeze ?? 0.5, color: new THREE.Color(at.color) });
    },

    build(parent) {
      if (mesh) return mesh;
      if (positions.length === 0 && texts.length === 0) return null;

      // Shelf-pack the distinct strings into rows, after the solid block.
      const cells = new Map<string, { x: number; y: number; w: number }>();
      let cursorX = SOLID + 8;
      let cursorY = 0;
      for (const { text } of texts) {
        if (cells.has(text)) continue;
        const w = widthOf(text);
        if (cursorX + w > ATLAS_WIDTH) {
          cursorX = 0;
          cursorY += ROW;
        }
        cells.set(text, { x: cursorX, y: cursorY, w });
        cursorX += w;
      }
      const canvas = document.createElement('canvas');
      canvas.width = ATLAS_WIDTH;
      canvas.height = Math.min(2048, cursorY + ROW);
      const g = canvas.getContext('2d');
      if (g) {
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, SOLID, SOLID);
        g.font = `700 ${FONT_PX}px ${FONTS.display}`;
        g.textBaseline = 'alphabetic';
        for (const [text, cell] of cells) g.fillText(text, cell.x + 8, cell.y + (ROW + FONT_PX * CAP) / 2, ATLAS_WIDTH - 16);
      }

      // The solid texel sits a fixed number of pixels from the top: now that is known in v.
      const solidV = 1 - SOLID / 2 / canvas.height;
      for (const { from, to } of solids) for (let i = from; i < to; i++) uvs[i * 2 + 1] = solidV;

      for (const entry of texts) {
        const cell = cells.get(entry.text);
        if (!cell) continue;
        // Capitals are CAP of the font size; the painted cell is one ROW tall.
        const length = (entry.length * ROW) / (FONT_PX * CAP);
        const width = ((length * cell.w) / ROW) * entry.squeeze;
        const u0 = cell.x / canvas.width;
        const u1 = (cell.x + cell.w) / canvas.width;
        const v0 = 1 - (cell.y + ROW) / canvas.height;
        const v1 = 1 - cell.y / canvas.height;
        const fx = -Math.sin(entry.heading);
        const fz = -Math.cos(entry.heading);
        const rx = Math.cos(entry.heading);
        const rz = -Math.sin(entry.heading);
        grid(
          Math.max(1, Math.ceil(width / CELL)),
          Math.max(1, Math.ceil(length / CELL)),
          (s, t, out) => {
            out.x = entry.x + rx * width * (s - 0.5) + fx * length * (t - 0.5);
            out.z = entry.z + rz * width * (s - 0.5) + fz * length * (t - 0.5);
          },
          (s, t, out) => {
            out.u = u0 + (u1 - u0) * s;
            out.v = v0 + (v1 - v0) * t;
          },
          entry.color,
          canvas.height,
        );
      }

      texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      texture.generateMipmaps = true;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      // The atlas is white on nothing: premultiplied, as every text texture here is.
      texture.premultiplyAlpha = true;
      const paint = makeTextMaterial(texture, { transparent: true });
      paint.vertexColors = true;
      material = paint;

      geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setIndex(indices);
      geometry.computeBoundingSphere();
      mesh = new THREE.Mesh(geometry, material);
      mesh.name = opts.name ?? 'ground-paint';
      parent.add(mesh);
      positions.length = uvs.length = colors.length = indices.length = 0;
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
