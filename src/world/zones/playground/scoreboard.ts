/**
 * The arena scoreboard: three big numbers on a canvas texture, shown on a kit billboard.
 * It is redrawn only when a number changes.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';

export interface Scores {
  hoops: number;
  goals: number;
  /** Longest and latest leap in metres; 0 when there is none yet. */
  best: number;
  last: number;
}

export interface Scoreboard {
  texture: THREE.CanvasTexture;
  /** Redraws if anything changed. */
  show(scores: Readonly<Scores>): void;
  dispose(): void;
}

const W = 1024;
const H = 512;

function hexAlpha(hex: string, a: number): string {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export function formatMetres(value: number): string {
  return value > 0 ? value.toFixed(1) : '–';
}

export function makeScoreboard(title: string, accent: string): Scoreboard {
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

  const draw = (scores: Readonly<Scores>): void => {
    if (!g) return;
    g.fillStyle = PALETTE.uiBg;
    g.fillRect(0, 0, W, H);
    const wash = g.createRadialGradient(W, 0, 0, W, 0, W * 0.8);
    wash.addColorStop(0, hexAlpha(accent, 0.3));
    wash.addColorStop(1, hexAlpha(accent, 0));
    g.fillStyle = wash;
    g.fillRect(0, 0, W, H);

    // Header.
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = accent;
    g.font = `700 44px ${FONTS.mono}`;
    tracking(0.16, 44);
    g.fillText(title.toUpperCase(), 56, 86);
    g.fillRect(56, 112, W - 112, 6);

    const columns: { label: string; value: string; unit?: string; tint: string }[] = [
      { label: 'HOOPS', value: String(scores.hoops), tint: PALETTE.accent2 },
      { label: 'GOALS', value: String(scores.goals), tint: PALETTE.accent3 },
      { label: 'BEST LEAP', value: formatMetres(scores.best), unit: scores.best > 0 ? 'm' : undefined, tint: PALETTE.accent },
    ];
    const edges = [56, 296, 536, W - 56];
    columns.forEach((column, i) => {
      const x = edges[i];
      const room = edges[i + 1] - x - 24;
      g.fillStyle = PALETTE.uiMuted;
      g.font = `600 34px ${FONTS.mono}`;
      tracking(0.12, 34);
      g.fillText(column.label, x, 176);

      let px = 200;
      tracking(-0.02, px);
      g.font = `700 ${px}px ${FONTS.display}`;
      const unitWidth = column.unit ? 74 : 0;
      const width = g.measureText(column.value).width;
      if (width + unitWidth > room) {
        px = Math.floor((px * room) / (width + unitWidth));
        tracking(-0.02, px);
        g.font = `700 ${px}px ${FONTS.display}`;
      }
      g.fillStyle = PALETTE.uiInk;
      g.fillText(column.value, x - 6, 384);
      if (column.unit) {
        const end = x - 6 + g.measureText(column.value).width;
        g.font = `600 72px ${FONTS.display}`;
        tracking(0, 72);
        g.fillStyle = column.tint;
        g.fillText(column.unit, end + 10, 384);
      }
      g.fillStyle = column.tint;
      g.fillRect(x, 404, Math.min(room, 150), 8);
    });

    // Footer: the latest leap, so every jump shows up even when it is no record.
    g.fillStyle = PALETTE.uiMuted;
    g.font = `500 36px ${FONTS.mono}`;
    tracking(0.08, 36);
    g.textAlign = 'right';
    g.fillText(scores.last > 0 ? `LAST LEAP ${formatMetres(scores.last)} M` : 'TAKE THE RAMP AT SPEED', W - 56, 474);
    g.textAlign = 'left';
    texture.needsUpdate = true;
  };

  return {
    texture,
    show(scores) {
      const key = `${scores.hoops}|${scores.goals}|${scores.best.toFixed(1)}|${scores.last.toFixed(1)}`;
      if (key === shown) return;
      shown = key;
      draw(scores);
    },
    dispose() {
      texture.dispose();
    },
  };
}
