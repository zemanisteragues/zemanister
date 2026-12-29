/**
 * The "how to drive" board shows the active device's controls and two driving tips.
 * The bindings come from the same table as the HUD.
 *
 * Built in its own space: origin on the ground between the posts, screen facing -Z.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';
import { ESSENTIALS, INTERACT_CAP, type Binding } from '../../../ui/controls';
import { makeTextMaterial } from '../../text';
import type { InputDevice } from '../../../types';
import { hdr, type Sculpt } from './sculpt';
import { InkTexture } from '../../../render/lettering';

export const BOARD = {
  /** Screen size, metres. */
  width: 2.7,
  height: 1.62,
  /** Height of the screen centre and how far the board leans back, radians. */
  centre: 1.9,
  tilt: 0.14,
} as const;

export function sculptBoard(solid: Sculpt, lamps: Sculpt, color: string): void {
  const C = PALETTE;
  const { width: w, height: h, centre, tilt } = BOARD;
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 0.3);
    solid.box(0.5, 0.2, 1.2, C.trim, { p: [x, 0.1, 0.3] });
    solid.box(0.16, centre - 0.1, 0.16, C.trimLight, { p: [x, 0.2 + (centre - 0.1) / 2, 0.16] });
    solid.beam([x, 0.2, 0.78], [x, centre + 0.25, 0.2], 0.1, 0.1, C.trimLight);
  }
  solid.push({ p: [0, centre, 0], r: [tilt, 0, 0] });
  solid.box(w + 0.34, h + 0.34, 0.2, C.hull, { p: [0, 0, 0] });
  solid.box(w + 0.1, h + 0.1, 0.04, C.trim, { p: [0, 0, -0.105] });
  solid.box(w * 0.86, h * 0.7, 0.06, C.hullShade, { p: [0, 0, 0.12] });
  solid.box(w + 0.46, 0.1, 0.56, C.trim, { p: [0, h / 2 + 0.22, -0.14] });
  solid.box(w + 0.36, 0.14, 0.24, color, { p: [0, -h / 2 - 0.2, 0] });
  solid.pop();
  lamps.push({ p: [0, centre, 0], r: [tilt, 0, 0] });
  lamps.box(w - 0.1, 0.04, 0.07, hdr(C.accent3, 1.8), { p: [0, h / 2 + 0.15, -0.32] });
  lamps.pop();
}

type G = CanvasRenderingContext2D;

function roundRect(g: G, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function setFont(g: G, family: 'display' | 'mono', weight: number, px: number, tracking = 0): void {
  g.font = `${weight} ${px}px ${family === 'mono' ? FONTS.mono : FONTS.display}`;
  if ('letterSpacing' in g) g.letterSpacing = `${(tracking * px).toFixed(2)}px`;
  g.textBaseline = 'alphabetic';
}

/** A key cap with its legend centred; returns the cap's width. */
function keyCap(g: G, label: string, x: number, y: number, height: number, minWidth = height): number {
  const px = Math.round(height * (label.length > 1 ? 0.62 : 0.68));
  setFont(g, 'mono', 700, px);
  const text = label.toUpperCase();
  const textWidth = g.measureText(text).width;
  const width = Math.max(minWidth, textWidth + height * 0.45);
  // Broad light faces keep the dark legends distinct even when the key edges shrink away.
  g.fillStyle = PALETTE.uiMuted;
  roundRect(g, x, y + 4, width, height, height * 0.16);
  g.fill();
  g.fillStyle = PALETTE.uiInk;
  roundRect(g, x, y, width, height, height * 0.16);
  g.fill();
  g.fillStyle = PALETTE.uiBg;
  g.fillText(text, Math.round(x + (width - textWidth) / 2), Math.round(y + height / 2 + px * 0.36));
  return width;
}

export interface HowToScreen {
  /** The lit screen; add it at the board, in board space. */
  object: THREE.Mesh;
  dispose(): void;
}

export function makeHowToScreen(device: InputDevice, accent: string): HowToScreen {
  const W = 800;
  const H = 480;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('2D canvas is unavailable');

  g.fillStyle = PALETTE.uiBg;
  g.fillRect(0, 0, W, H);
  const wash = g.createRadialGradient(W, 0, 0, W, 0, W * 0.8);
  wash.addColorStop(0, 'rgba(53, 224, 207, 0.22)');
  wash.addColorStop(1, 'rgba(53, 224, 207, 0)');
  g.fillStyle = wash;
  g.fillRect(0, 0, W, H);

  const pad = 32;
  setFont(g, 'mono', 700, 46, 0.1);
  g.fillStyle = accent;
  g.textAlign = 'center';
  g.fillText('HOW TO DRIVE', W / 2, 55);
  g.textAlign = 'left';
  g.fillRect(pad, 72, W - 2 * pad, 3);

  const bindings: Binding[] = [...ESSENTIALS[device]];
  if (!bindings.some((binding) => /use|interact/i.test(binding.action))) {
    bindings.splice(Math.min(2, bindings.length), 0, { caps: [INTERACT_CAP[device]], action: 'Use' });
  }
  const first = bindings[0];
  const cluster = first !== undefined && first.caps.length === 4 && first.caps.every((cap) => cap.length === 1);
  const rows = cluster ? bindings.slice(1) : bindings;
  const top = 84;
  const bottom = 374;
  const pitch = (bottom - top) / rows.length;
  const capHeight = Math.round(pitch - 13);
  const capWidth = cluster ? 164 : 216;
  const actionSize = Math.round(capHeight * 0.9);
  const gutter = 26;
  let rowsX: number;

  if (cluster && first) {
    // The four drive keys as they lie on a keyboard: one above three.
    const key = 92;
    const gap = 10;
    const x0 = pad + 8;
    const y0 = 98;
    keyCap(g, first.caps[0], x0 + key + gap, y0, key);
    keyCap(g, first.caps[1], x0, y0 + key + gap, key);
    keyCap(g, first.caps[2], x0 + key + gap, y0 + key + gap, key);
    keyCap(g, first.caps[3], x0 + 2 * (key + gap), y0 + key + gap, key);
    setFont(g, 'display', 700, 54, 0.02);
    g.fillStyle = PALETTE.uiInk;
    const label = first.action.toUpperCase();
    g.fillText(label, Math.round(x0 + (3 * key + 2 * gap - g.measureText(label).width) / 2), y0 + 2 * key + gap + 63);
    rowsX = x0 + 3 * key + 2 * gap + 66;
  } else {
    setFont(g, 'display', 700, actionSize);
    const widest = rows.reduce((width, row) => Math.max(width, g.measureText(row.action).width), 0);
    rowsX = Math.round((W - capWidth - gutter - widest) / 2);
  }

  rows.forEach((binding, i) => {
    const y = Math.round(top + i * pitch + (pitch - capHeight) / 2);
    let x = rowsX;
    for (const cap of binding.caps) {
      if (x > rowsX) x += 10;
      x += keyCap(g, cap, x, y, capHeight, capWidth);
    }
    setFont(g, 'display', 700, actionSize);
    g.fillStyle = PALETTE.uiInk;
    g.fillText(binding.action, x + gutter, Math.round(y + capHeight / 2 + actionSize * 0.33), W - pad - x - gutter);
  });

  const help = device === 'touch' ? 'HELP' : device === 'gamepad' ? 'START' : 'ESC';
  g.textAlign = 'center';
  g.fillStyle = accent;
  g.fillRect(pad, 385, W - 2 * pad, 3);
  setFont(g, 'display', 700, 35);
  g.fillText(`${help}  ·  All controls, map & fast travel`, W / 2, 422, W - 2 * pad);
  g.fillStyle = PALETTE.uiInk;
  setFont(g, 'display', 600, 35);
  g.fillText('Smash lamps, signs and flags at speed.', W / 2, 461, W - 2 * pad);

  const texture = new InkTexture(canvas);
  const material = makeTextMaterial(texture, { transparent: false, decal: true });
  const geometry = new THREE.PlaneGeometry(BOARD.width, BOARD.height);
  // Turned to face -Z, like every prop with a front; the texture then reads left to right from there.
  geometry.rotateY(Math.PI);
  const object = new THREE.Mesh(geometry, material);
  object.name = 'how-to-screen';
  object.position.set(0, BOARD.centre, 0);
  object.rotation.x = BOARD.tilt;
  object.translateZ(-0.13);
  return {
    object,
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
