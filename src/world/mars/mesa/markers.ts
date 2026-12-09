/**
 * The two marks on the landing strip: a line right across at the personal best, and a shorter
 * one where the last leap came down, each with its distance painted beside it. Flat paint,
 * one mesh, one small texture; redrawn only when a result changes.
 *
 * The mesh is in the scene from the start (with nothing in it), so showing the first mark
 * compiles nothing.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';
import { makeTextMaterial } from '../../text';
import { STRIP, X0, stripZ } from './layout';

export interface Mark {
  /** Metres from the lip. */
  distance: number;
  /** Scene x of the touchdown. */
  x: number;
  /** As painted, e.g. "41.6 m". */
  label: string;
}

export interface Markers {
  object: THREE.Mesh;
  show(best: Mark | null, last: Mark | null): void;
  dispose(): void;
}

const W = 1024;
const ROW = 128;
const SOLID = 24;
const LIFT = 0.07;
const BEST_TINT = PALETTE.accent3;
const LAST_TINT = PALETTE.accent2;

export function makeMarkers(heightAt: (x: number, z: number) => number): Markers {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = ROW * 2;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.premultiplyAlpha = true;
  const material = makeTextMaterial(texture, { transparent: true });
  material.vertexColors = true;

  let geometry = new THREE.BufferGeometry();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'mesa-marks';
  // Empty at first, and later long and thin: never worth culling.
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;

  const tint = new THREE.Color();
  let shown = '';

  /** Width in pixels of each row's text, for the quads that carry them. */
  const drawn = [0, 0];
  const draw = (rows: readonly (string | null)[]): void => {
    if (!g) return;
    g.clearRect(0, 0, W, ROW * 2);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, SOLID, SOLID);
    g.font = `700 92px ${FONTS.display}`;
    g.textBaseline = 'alphabetic';
    rows.forEach((text, i) => {
      drawn[i] = 0;
      if (!text) return;
      drawn[i] = Math.min(W - SOLID - 24, Math.ceil(g.measureText(text).width) + 16);
      g.fillText(text, SOLID + 16, i * ROW + 98, W - SOLID - 32);
    });
    texture.needsUpdate = true;
  };

  const build = (best: Mark | null, last: Mark | null): void => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const solidU = SOLID / 2 / W;
    const solidV = 1 - SOLID / 2 / (ROW * 2);

    /** A strip of quads from x0 to x1 at scene z, `depth` deep, following the ground. */
    const line = (x0: number, x1: number, z: number, depth: number): void => {
      const steps = Math.max(1, Math.ceil(Math.abs(x1 - x0) / 2));
      const base = positions.length / 3;
      for (let i = 0; i <= steps; i++) {
        const x = x0 + ((x1 - x0) * i) / steps;
        for (const dz of [depth / 2, -depth / 2]) {
          positions.push(x, heightAt(x, z + dz) + LIFT, z + dz);
          uvs.push(solidU, solidV);
          colors.push(tint.r, tint.g, tint.b);
        }
      }
      for (let i = 0; i < steps; i++) {
        const a = base + i * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    };

    /** Row `row` of the canvas, read by someone looking north, its left edge at x and its foot at z. */
    const label = (row: number, x: number, z: number, length: number): void => {
      if (drawn[row] === 0) return;
      const width = (length * drawn[row]) / ROW;
      const u0 = (SOLID + 8) / W;
      const u1 = (SOLID + 8 + drawn[row]) / W;
      const v0 = 1 - ((row + 1) * ROW) / (ROW * 2);
      const v1 = 1 - (row * ROW) / (ROW * 2);
      const steps = Math.max(1, Math.ceil(width / 1.5));
      const base = positions.length / 3;
      for (let i = 0; i <= steps; i++) {
        const s = i / steps;
        const px = x + width * s;
        positions.push(px, heightAt(px, z) + LIFT, z, px, heightAt(px, z - length) + LIFT, z - length);
        uvs.push(u0 + (u1 - u0) * s, v0, u0 + (u1 - u0) * s, v1);
        colors.push(tint.r, tint.g, tint.b, tint.r, tint.g, tint.b);
      }
      for (let i = 0; i < steps; i++) {
        const a = base + i * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    };

    if (best) {
      const z = stripZ(best.distance);
      tint.set(BEST_TINT);
      line(X0 - STRIP.half, X0 + STRIP.half, z, 0.34);
      // Its label lies beyond the line, between the numbers at the tens and the middle of the strip.
      label(0, X0 - STRIP.half + 4.5, z - 0.5, 2.2);
    }
    if (last) {
      const z = stripZ(last.distance);
      const x = THREE.MathUtils.clamp(last.x, X0 - STRIP.half + 3, X0 + STRIP.half - 3);
      tint.set(LAST_TINT);
      line(x - 3, x + 3, z, 0.3);
      // On the near side of its line, so it never lies under the best one's.
      label(1, THREE.MathUtils.clamp(x - 3, X0 - STRIP.half + 5, X0 + STRIP.half - 13), z + 2.4, 2);
    }

    const next = new THREE.BufferGeometry();
    next.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    next.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    next.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    next.setIndex(indices);
    geometry.dispose();
    geometry = next;
    mesh.geometry = next;
  };

  return {
    object: mesh,
    show(best, last) {
      const key = `${best?.distance}|${best?.x}|${last?.distance}|${last?.x}`;
      if (key === shown) return;
      shown = key;
      draw([best ? `BEST ${best.label}` : null, last ? `LAST ${last.label}` : null]);
      build(best, last);
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
