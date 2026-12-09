/**
 * Words and numbers painted flat on the ground, like the markings on a sports field. Every
 * piece of text shares ONE texture atlas and ONE mesh, so twenty labels cost a single draw call.
 * The glyphs are stretched along the direction of travel, the way road markings are, so they
 * read from the low chase camera.
 */
import * as THREE from 'three';
import { FONTS } from '../../../config';
import { makeTextMaterial } from '../../text';

interface Entry {
  text: string;
  x: number;
  z: number;
  heading: number;
  /** Size on the ground: metres across the direction of travel, and along it. */
  width: number;
  length: number;
}

export interface GroundTextOptions {
  /** World position of the centre. */
  x: number;
  z: number;
  /** A traveller on this heading reads the text the right way up. */
  heading: number;
  /** Height of the capitals as painted, measured ALONG the direction of travel, metres. */
  length: number;
  /** Width of the glyphs relative to their natural proportions: 0.5 paints them twice as long as usual. Default 0.5. */
  squeeze?: number;
}

export interface GroundText {
  /** Queue a piece of text. Nothing is drawn until `build`. */
  add(text: string, opts: GroundTextOptions): void;
  /** Create the atlas and the mesh, parented to `parent`. */
  build(parent: THREE.Object3D): void;
  dispose(): void;
}

const FONT_PX = 96;
const ROW = 112;
const ATLAS_WIDTH = 1024;
/** Height above the ground: clear of z-fighting with the level disc, too low to see as a step. */
const LIFT = 0.035;

export function makeGroundText(color: string): GroundText {
  const entries: Entry[] = [];
  const measureCanvas = document.createElement('canvas');
  const probe = measureCanvas.getContext('2d');
  const font = `700 ${FONT_PX}px ${FONTS.display}`;
  const widthOf = (text: string): number => {
    if (!probe) return text.length * FONT_PX * 0.6;
    probe.font = font;
    return probe.measureText(text).width;
  };

  let geometry: THREE.BufferGeometry | null = null;
  let material: THREE.Material | null = null;
  let texture: THREE.CanvasTexture | null = null;
  let mesh: THREE.Mesh | null = null;

  return {
    add(text, opts) {
      // Capitals are 0.7 of the font size; the painted cell is one ROW tall.
      const cell = (opts.length * ROW) / (FONT_PX * 0.7);
      const natural = (widthOf(text) + 16) / ROW;
      entries.push({ text, x: opts.x, z: opts.z, heading: opts.heading, length: cell, width: cell * natural * (opts.squeeze ?? 0.5) });
    },

    build(parent) {
      if (entries.length === 0 || mesh) return;
      // Shelf-pack the distinct strings into rows.
      const cells = new Map<string, { u0: number; u1: number; v0: number; v1: number }>();
      const slots: { text: string; x: number; y: number; w: number }[] = [];
      let cursorX = 0;
      let cursorY = 0;
      for (const { text } of entries) {
        if (slots.some((slot) => slot.text === text)) continue;
        const w = Math.min(ATLAS_WIDTH, Math.ceil(widthOf(text)) + 16);
        if (cursorX + w > ATLAS_WIDTH) {
          cursorX = 0;
          cursorY += ROW;
        }
        slots.push({ text, x: cursorX, y: cursorY, w });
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
        g.fillStyle = color;
        for (const slot of slots) g.fillText(slot.text, slot.x + 8, slot.y + (ROW + FONT_PX * 0.7) / 2, ATLAS_WIDTH - 16);
      }
      for (const slot of slots) {
        cells.set(slot.text, {
          u0: slot.x / ATLAS_WIDTH,
          u1: (slot.x + slot.w) / ATLAS_WIDTH,
          v0: 1 - (slot.y + ROW) / height,
          v1: 1 - slot.y / height,
        });
      }

      const positions = new Float32Array(entries.length * 12);
      const uvs = new Float32Array(entries.length * 8);
      const indices: number[] = [];
      entries.forEach((entry, i) => {
        const cell = cells.get(entry.text);
        if (!cell) return;
        // Right and forward of a traveller on `heading` (types.ts convention).
        const rx = Math.cos(entry.heading) * (entry.width / 2);
        const rz = -Math.sin(entry.heading) * (entry.width / 2);
        const fx = -Math.sin(entry.heading) * (entry.length / 2);
        const fz = -Math.cos(entry.heading) * (entry.length / 2);
        // Near-left, near-right, far-right, far-left: counter-clockwise seen from above.
        const corners = [
          [entry.x - rx - fx, entry.z - rz - fz, cell.u0, cell.v0],
          [entry.x + rx - fx, entry.z + rz - fz, cell.u1, cell.v0],
          [entry.x + rx + fx, entry.z + rz + fz, cell.u1, cell.v1],
          [entry.x - rx + fx, entry.z - rz + fz, cell.u0, cell.v1],
        ];
        corners.forEach(([x, z, u, v], k) => {
          positions.set([x, LIFT, z], (i * 4 + k) * 3);
          uvs.set([u, v], (i * 4 + k) * 2);
        });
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
      mesh.name = 'park-ground-text';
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
