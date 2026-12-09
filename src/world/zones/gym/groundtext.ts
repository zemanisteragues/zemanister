/**
 * Words and numbers painted flat on the yard, like the markings on a sports floor. Every piece
 * shares ONE texture atlas and ONE mesh. The glyphs are stretched along the direction of travel,
 * the way road markings are, so they read from the low chase camera.
 *
 * Positions are in the gym frame (see frame.ts); the text reads the right way up for someone
 * driving into the yard.
 */
import * as THREE from 'three';
import { FONTS } from '../../../config';
import { makeTextMaterial } from '../../text';

interface Entry {
  text: string;
  f: number;
  r: number;
  /** Size on the ground: metres across the direction of travel, and along it. */
  width: number;
  length: number;
}

export interface GroundText {
  /** Queue text centred on (f, r), its capitals `length` metres long on the ground. `squeeze` narrows the glyphs. */
  add(text: string, f: number, r: number, length: number, squeeze?: number): void;
  /** Create the atlas and the mesh (in frame-local coordinates). Null when nothing was queued. */
  build(): THREE.Mesh | null;
  dispose(): void;
}

const FONT_PX = 96;
const ROW = 112;
const ATLAS_WIDTH = 1024;
const LIFT = 0.045;

export function makeGroundText(color: string): GroundText {
  const entries: Entry[] = [];
  const probe = document.createElement('canvas').getContext('2d');
  const font = `700 ${FONT_PX}px ${FONTS.display}`;
  const widthOf = (text: string): number => {
    if (!probe) return text.length * FONT_PX * 0.6;
    probe.font = font;
    return probe.measureText(text).width;
  };

  let geometry: THREE.BufferGeometry | null = null;
  let material: THREE.Material | null = null;
  let texture: THREE.CanvasTexture | null = null;

  return {
    add(text, f, r, length, squeeze = 0.5) {
      // Capitals are 0.7 of the font size; the painted cell is one ROW tall.
      const cell = (length * ROW) / (FONT_PX * 0.7);
      entries.push({ text, f, r, length: cell, width: ((cell * (widthOf(text) + 16)) / ROW) * squeeze });
    },

    build() {
      if (entries.length === 0 || geometry) return null;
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

      const positions = new Float32Array(entries.length * 12);
      const uvs = new Float32Array(entries.length * 8);
      const indices: number[] = [];
      entries.forEach((entry, i) => {
        const slot = slots.find((s) => s.text === entry.text);
        if (!slot) return;
        const u0 = slot.x / ATLAS_WIDTH;
        const u1 = (slot.x + slot.w) / ATLAS_WIDTH;
        const v0 = 1 - (slot.y + ROW) / height;
        const v1 = 1 - slot.y / height;
        const x0 = entry.r - entry.width / 2;
        const x1 = entry.r + entry.width / 2;
        const zNear = -(entry.f - entry.length / 2);
        const zFar = -(entry.f + entry.length / 2);
        // Near-left, near-right, far-right, far-left: counter-clockwise seen from above.
        positions.set([x0, LIFT, zNear, x1, LIFT, zNear, x1, LIFT, zFar, x0, LIFT, zFar], i * 12);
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
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'gym-ground-text';
      return mesh;
    },

    dispose() {
      geometry?.dispose();
      material?.dispose();
      texture?.dispose();
    },
  };
}
