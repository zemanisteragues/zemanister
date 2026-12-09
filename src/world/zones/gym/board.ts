/**
 * The trainer's chalkboard: personal bests of the gym's activities and today's reps, drawn on
 * a canvas texture in chalk on slate. It is redrawn only when something on it changes.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';
import type { Medal } from '../../../types';

export interface BoardRow {
  title: string;
  /** Formatted best, or null when the activity has not been finished yet. */
  best: string | null;
  medal: Medal | null;
  /** The mark to beat for the next medal up, already formatted, e.g. "gold 5.50". */
  target: string;
}

export interface BoardData {
  rows: readonly BoardRow[];
  reps: readonly { label: string; value: number }[];
}

export interface Chalkboard {
  texture: THREE.CanvasTexture;
  show(data: BoardData): void;
  dispose(): void;
}

const W = 1024;
const H = 576;
const SLATE = '#1b1a30';
const CHALK = PALETTE.hull;
const MEDAL_TINT: Record<Medal, string> = { gold: PALETTE.accent3, silver: PALETTE.hullShade, bronze: PALETTE.accent };

export function makeChalkboard(accent: string): Chalkboard {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let shown = '';

  const tracking = (em: number, px: number): void => {
    // Older Safari has no canvas letter-spacing; the text is simply set tighter there.
    if (g && 'letterSpacing' in g) g.letterSpacing = `${(em * px).toFixed(1)}px`;
  };

  /** A chalk stroke: a slightly uneven line. */
  const stroke = (x0: number, y: number, x1: number, tint: string, width: number): void => {
    if (!g) return;
    g.strokeStyle = tint;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x0, y);
    const steps = 8;
    for (let i = 1; i <= steps; i++) g.lineTo(x0 + ((x1 - x0) * i) / steps, y + Math.sin(i * 2.4 + y) * 1.6);
    g.stroke();
  };

  const draw = (data: BoardData): void => {
    if (!g) return;
    g.fillStyle = SLATE;
    g.fillRect(0, 0, W, H);
    // Wiped-board smears.
    g.globalAlpha = 0.05;
    g.fillStyle = CHALK;
    for (let i = 0; i < 7; i++) g.fillRect(40 + i * 137, 60 + ((i * 97) % 380), 260, 34);
    g.globalAlpha = 1;

    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = accent;
    g.font = `700 40px ${FONTS.mono}`;
    tracking(0.16, 40);
    g.fillText('PERSONAL BESTS', 52, 80);
    stroke(52, 102, W - 52, accent, 5);

    data.rows.forEach((row, i) => {
      const y = 190 + i * 112;
      g.fillStyle = CHALK;
      g.font = `600 58px ${FONTS.display}`;
      tracking(0, 58);
      g.textAlign = 'left';
      g.fillText(row.title, 52, y);
      g.font = `500 26px ${FONTS.mono}`;
      tracking(0.08, 26);
      g.fillStyle = PALETTE.uiMuted;
      g.fillText(row.target.toUpperCase(), 54, y + 40);

      g.textAlign = 'right';
      g.font = `700 76px ${FONTS.mono}`;
      tracking(0, 76);
      g.fillStyle = row.best ? CHALK : PALETTE.uiMuted;
      g.fillText(row.best ?? '--', W - 52, y + 8);
      if (row.medal) {
        const width = g.measureText(row.best ?? '--').width;
        g.fillStyle = MEDAL_TINT[row.medal];
        g.beginPath();
        g.arc(W - 52 - width - 44, y - 18, 20, 0, Math.PI * 2);
        g.fill();
      }
    });

    stroke(52, 190 + data.rows.length * 112 - 26, W - 52, PALETTE.uiMuted, 3);

    const top = 190 + data.rows.length * 112 + 22;
    const column = (W - 104) / Math.max(1, data.reps.length);
    data.reps.forEach((rep, i) => {
      const x = 52 + i * column;
      g.textAlign = 'left';
      g.fillStyle = PALETTE.uiMuted;
      g.font = `600 26px ${FONTS.mono}`;
      tracking(0.12, 26);
      g.fillText(rep.label.toUpperCase(), x, top + 6);
      g.fillStyle = CHALK;
      g.font = `700 92px ${FONTS.display}`;
      tracking(-0.02, 92);
      g.fillText(String(rep.value), x - 4, top + 104);
      stroke(x, top + 124, x + 120, accent, 5);
    });
    g.textAlign = 'left';
    texture.needsUpdate = true;
  };

  return {
    texture,
    show(data) {
      const key = JSON.stringify(data);
      if (key === shown) return;
      shown = key;
      draw(data);
    },
    dispose() {
      texture.dispose();
    },
  };
}
