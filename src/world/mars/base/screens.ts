/**
 * The two screens of the base, drawn on ONE canvas and shown by ONE mesh:
 *
 *   the records of Mars   on the south face of the arrivals board: the best result and the
 *                         medal for each of the three activities, a dash until one is set.
 *                         Redrawn only when a value changes.
 *   the postcard          on the kiosk by the lane: a picture of the place and a few words
 *                         home. Drawn once.
 *
 * The canvas is 1024 square: the records fill its top (1024 x 448), the postcard its bottom
 * left (728 x 512), with a gap between so neither bleeds into the other when minified.
 */
import * as THREE from 'three';
import { FONTS, PALETTE, WORLDS } from '../../../config';
import type { Medal } from '../../../types';
import type { ScreenQuad } from './furniture';
import { KIT } from './layout';

export interface RecordRow {
  /** What you do there, e.g. "Canyon run", and where. */
  title: string;
  place: string;
  /** The place's colour. */
  color: string;
  /** The best result, formatted; null until there is one. */
  value: string | null;
  medal: Medal | null;
}

export interface PostcardText {
  /** Printed across the picture. */
  caption: string;
  /** Who it is addressed to, and where they are. */
  to: string;
  where: string;
  message: string;
  signature: string;
}

export interface BaseScreens {
  readonly mesh: THREE.Mesh;
  showRecords(rows: readonly RecordRow[]): void;
  dispose(): void;
}

const SIZE = 1024;
const RECORDS = { x: 0, y: 0, w: 1024, h: 448 } as const;
const CARD = { x: 0, y: 512, w: 728, h: 512 } as const;

const INK = PALETTE.uiInk;
const MUTED = '#b9a79a';
const BACK = '#1b1310';
const MEDAL_TINT: Record<Medal, string> = { gold: PALETTE.accent3, silver: PALETTE.hullShade, bronze: PALETTE.accent };

type Pen = CanvasRenderingContext2D;

function rgba(hex: string, a: number): string {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function font(g: Pen, mono: boolean, weight: number, px: number, tracking = 0): void {
  g.font = `${weight} ${px}px ${mono ? FONTS.mono : FONTS.display}`;
  // Older Safari has no canvas letter-spacing; the text is simply set tighter there.
  if ('letterSpacing' in g) g.letterSpacing = `${(tracking * px).toFixed(1)}px`;
}

function rounded(g: Pen, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  if ('roundRect' in g) g.roundRect(x, y, w, h, r);
  else (g as Pen).rect(x, y, w, h);
}

/** Text shrunk until it is at most `room` pixels wide. Returns the size used. */
function fit(g: Pen, text: string, mono: boolean, weight: number, px: number, tracking: number, room: number): number {
  font(g, mono, weight, px, tracking);
  const width = g.measureText(text).width;
  if (width <= room) return px;
  const size = Math.max(10, Math.floor((px * room) / width));
  font(g, mono, weight, size, tracking);
  return size;
}

function drawRecords(g: Pen, rows: readonly RecordRow[], accent: string): void {
  const { x, y, w, h } = RECORDS;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = BACK;
  g.fillRect(x, y, w, h);
  const wash = g.createRadialGradient(x + w, y, 0, x + w, y, w * 0.8);
  wash.addColorStop(0, rgba(accent, 0.3));
  wash.addColorStop(1, rgba(accent, 0));
  g.fillStyle = wash;
  g.fillRect(x, y, w, h);

  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.fillStyle = accent;
  font(g, true, 700, 36, 0.16);
  g.fillText('MARS RECORDS', x + 40, y + 58);
  g.textAlign = 'right';
  g.fillStyle = MUTED;
  font(g, true, 600, 24, 0.14);
  g.fillText('YOUR BEST SO FAR', x + w - 40, y + 56);
  g.fillStyle = accent;
  g.fillRect(x + 40, y + 76, w - 80, 5);

  const top = y + 92;
  // The rows stop 38 px short of the foot, so the last one's place name stands clear of the footer.
  const pitch = (h - 92 - 38) / Math.max(1, rows.length);
  rows.forEach((row, i) => {
    const y0 = top + i * pitch;
    g.textAlign = 'left';
    g.fillStyle = row.color;
    g.fillRect(x + 40, y0 + 12, 10, pitch - 26);
    g.fillStyle = INK;
    fit(g, row.title, false, 700, 52, 0, 420);
    g.fillText(row.title, x + 72, y0 + 56);
    g.fillStyle = row.color;
    fit(g, row.place, true, 600, 23, 0.12, 420);
    g.fillText(row.place, x + 72, y0 + 90);

    // Right-hand side: the result, with its medal if it earned one.
    let right = x + w - 40;
    if (row.medal) {
      const label = row.medal.toUpperCase();
      font(g, true, 700, 26, 0.12);
      const chip = g.measureText(label).width + 40;
      g.fillStyle = MEDAL_TINT[row.medal];
      rounded(g, right - chip, y0 + 26, chip, 44, 22);
      g.fill();
      g.fillStyle = PALETTE.uiBg;
      g.textAlign = 'left';
      g.fillText(label, right - chip + 21, y0 + 58);
      right -= chip + 22;
    }
    g.textAlign = 'right';
    if (row.value) {
      g.fillStyle = INK;
      fit(g, row.value, false, 700, 72, -0.01, right - (x + 520));
      g.fillText(row.value, right, y0 + 74);
    } else {
      g.fillStyle = MUTED;
      font(g, false, 700, 72, 0);
      g.fillText('—', right, y0 + 70);
      font(g, true, 600, 20, 0.12);
      // One wording for a time, a distance and a count: a leap is not a run.
      g.fillText('NOT SET YET', right - 84, y0 + 58);
    }
    if (i + 1 < rows.length) {
      g.fillStyle = 'rgba(255, 255, 255, 0.12)';
      g.fillRect(x + 40, y0 + pitch - 2, w - 80, 2);
    }
  });
  g.textAlign = 'left';
  g.fillStyle = MUTED;
  font(g, true, 500, 19, 0.14);
  g.fillText('EACH ROAD OUT OF THE BASE LEADS TO ONE OF THESE', x + 40, y + h - 13);
  g.restore();
}

/** Greedy word wrap into at most `lines` lines. */
function wrap(g: Pen, text: string, room: number, lines: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > room) {
      out.push(line);
      line = word;
      if (out.length === lines) return out;
    } else {
      line = next;
    }
  }
  if (line && out.length < lines) out.push(line);
  return out;
}

function drawPostcard(g: Pen, text: PostcardText, accent: string): void {
  const { x, y, w, h } = CARD;
  const ground = WORLDS.mars.ground;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = BACK;
  g.fillRect(x, y, w, h);
  g.fillStyle = '#f7ecd9';
  rounded(g, x + 16, y + 16, w - 32, h - 32, 14);
  g.fill();

  // The picture: sky, two small moons, the mesa, the rocket on its pad, the rover and a flag.
  const px = x + 34;
  const py = y + 34;
  const pw = 372;
  const ph = h - 68;
  g.save();
  rounded(g, px, py, pw, ph, 8);
  g.clip();
  const sky = g.createLinearGradient(0, py, 0, py + ph * 0.66);
  sky.addColorStop(0, '#e6b58a');
  sky.addColorStop(1, ground.horizon);
  g.fillStyle = sky;
  g.fillRect(px, py, pw, ph);
  const sun = g.createRadialGradient(px + 292, py + 86, 0, px + 292, py + 86, 70);
  sun.addColorStop(0, 'rgba(255, 246, 226, 1)');
  sun.addColorStop(0.2, 'rgba(255, 240, 214, 0.9)');
  sun.addColorStop(1, 'rgba(255, 240, 214, 0)');
  g.fillStyle = sun;
  g.fillRect(px, py, pw, ph);
  g.fillStyle = '#f3dcc2';
  g.beginPath();
  g.arc(px + 70, py + 62, 8, 0, Math.PI * 2);
  g.arc(px + 112, py + 86, 5, 0, Math.PI * 2);
  g.fill();
  const horizon = py + ph * 0.62;
  g.fillStyle = ground.rock;
  g.beginPath();
  g.moveTo(px + 196, horizon);
  g.lineTo(px + 218, horizon - 62);
  g.lineTo(px + 330, horizon - 62);
  g.lineTo(px + 352, horizon);
  g.fill();
  g.fillStyle = ground.ground;
  g.fillRect(px, horizon, pw, ph);
  g.fillStyle = ground.groundLight;
  g.beginPath();
  g.moveTo(px, horizon + 70);
  g.quadraticCurveTo(px + 110, horizon + 34, px + 230, horizon + 72);
  g.quadraticCurveTo(px + 310, horizon + 96, px + pw, horizon + 60);
  g.lineTo(px + pw, py + ph);
  g.lineTo(px, py + ph);
  g.fill();
  // Rocket: a plain stout stack on four legs.
  const rx = px + 108;
  g.fillStyle = '#f4efe6';
  rounded(g, rx - 15, horizon - 118, 30, 112, 8);
  g.fill();
  g.beginPath();
  g.moveTo(rx - 15, horizon - 104);
  g.quadraticCurveTo(rx, horizon - 162, rx + 15, horizon - 104);
  g.fill();
  g.fillStyle = accent;
  g.fillRect(rx - 15, horizon - 70, 30, 9);
  g.strokeStyle = KIT.dark;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(rx - 13, horizon - 16);
  g.lineTo(rx - 30, horizon + 4);
  g.moveTo(rx + 13, horizon - 16);
  g.lineTo(rx + 30, horizon + 4);
  g.stroke();
  // Flag and rover.
  g.fillStyle = '#f4efe6';
  g.fillRect(px + 196, horizon - 24, 3, 66);
  g.fillStyle = accent;
  g.beginPath();
  g.moveTo(px + 199, horizon - 24);
  g.lineTo(px + 236, horizon - 13);
  g.lineTo(px + 199, horizon - 2);
  g.fill();
  const vx = px + 268;
  const vy = horizon + 62;
  g.fillStyle = '#f4efe6';
  rounded(g, vx - 28, vy - 22, 56, 18, 5);
  g.fill();
  g.fillStyle = accent;
  g.fillRect(vx - 6, vy - 31, 20, 10);
  g.fillStyle = KIT.dark;
  for (const dx of [-20, 0, 20]) {
    g.beginPath();
    g.arc(vx + dx, vy, 8, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = rgba(BACK, 0.82);
  g.fillRect(px, py + ph - 58, pw, 58);
  g.fillStyle = '#ffffff';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  fit(g, text.caption, false, 700, 28, 0.08, pw - 36);
  g.fillText(text.caption, px + 18, py + ph - 21);
  g.restore();

  // The written side: a stamp, who it is for, a few words and a name.
  const tx = px + pw + 26;
  const tw = x + w - 34 - tx;
  g.strokeStyle = rgba(KIT.dark, 0.22);
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(tx - 13, py + 6);
  g.lineTo(tx - 13, py + ph - 6);
  g.stroke();
  const sw = 92;
  const sh = 108;
  const sx = tx + tw - sw;
  g.fillStyle = '#ffffff';
  g.fillRect(sx, py, sw, sh);
  g.setLineDash([5, 5]);
  g.strokeStyle = rgba(KIT.dark, 0.55);
  g.strokeRect(sx, py, sw, sh);
  g.setLineDash([]);
  g.fillStyle = ground.ground;
  g.beginPath();
  g.arc(sx + sw / 2, py + 44, 26, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = ground.groundDark;
  g.beginPath();
  g.arc(sx + sw / 2 - 8, py + 38, 7, 0, Math.PI * 2);
  g.arc(sx + sw / 2 + 10, py + 54, 5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = KIT.dark;
  g.textAlign = 'center';
  font(g, true, 700, 17, 0.16);
  g.fillText('MARS', sx + sw / 2 + 1, py + 96);
  g.strokeStyle = rgba(KIT.dark, 0.4);
  g.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.moveTo(tx, py + 26 + i * 14);
    g.bezierCurveTo(tx + 22, py + 16 + i * 14, tx + 44, py + 36 + i * 14, tx + 70, py + 26 + i * 14);
    g.stroke();
  }

  g.textAlign = 'left';
  g.fillStyle = rgba(KIT.dark, 0.6);
  font(g, true, 600, 15, 0.16);
  g.fillText('TO', tx, py + 150);
  g.fillStyle = KIT.dark;
  fit(g, text.to, false, 700, 30, 0, tw);
  g.fillText(text.to, tx, py + 184);
  g.fillStyle = rgba(KIT.dark, 0.7);
  fit(g, text.where, true, 600, 17, 0.12, tw);
  g.fillText(text.where, tx, py + 210);
  g.fillStyle = rgba(KIT.dark, 0.25);
  g.fillRect(tx, py + 226, tw, 2);

  g.fillStyle = KIT.dark;
  font(g, false, 500, 25, 0);
  const lines = wrap(g, text.message, tw, 5);
  lines.forEach((line, i) => g.fillText(line, tx, py + 264 + i * 33));
  g.fillStyle = accent;
  fit(g, text.signature, false, 700, 28, 0, tw);
  g.fillText(text.signature, tx, py + ph - 12);
  g.restore();
}

/** The mesh that shows both screens: the records on `records`, the postcard on `postcard`. */
export function makeScreens(records: ScreenQuad, postcard: ScreenQuad, card: PostcardText, accent: string): BaseScreens {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (g) {
    g.fillStyle = BACK;
    g.fillRect(0, 0, SIZE, SIZE);
    drawPostcard(g, card, accent);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const quad = (at: ScreenQuad, region: { x: number; y: number; w: number; h: number }): void => {
    const base = positions.length / 3;
    const u0 = region.x / SIZE;
    const u1 = (region.x + region.w) / SIZE;
    // Canvas rows run downwards, texture V upwards.
    const v0 = 1 - (region.y + region.h) / SIZE;
    const v1 = 1 - region.y / SIZE;
    positions.push(...at.bottomLeft, ...at.bottomRight, ...at.topRight, ...at.topLeft);
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  quad(records, RECORDS);
  quad(postcard, CARD);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  // A little under full brightness: a screen that is mostly pale (the postcard) would otherwise
  // cross the bloom threshold and wash itself out.
  const material = new THREE.MeshBasicMaterial({ map: texture, color: '#d6d6d6', toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'base-screens';

  let shown = '';
  return {
    mesh,
    showRecords(rows) {
      let key = '';
      for (const row of rows) key += `${row.title}|${row.place}|${row.value}|${row.medal};`;
      if (key === shown || !g) return;
      shown = key;
      drawRecords(g, rows, accent);
      texture.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
