/**
 * The board by the Echo ring: whose turn it is, how far into the melody the visitor has got,
 * and the best so far. A canvas texture for a kit billboard, redrawn only when something changes.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';

export interface BoardState {
  /** Big word: whose turn it is. */
  status: string;
  /** Line under it. */
  hint: string;
  /** Notes in the melody being played, and how many of them have been repeated. 0 hides the row. */
  length: number;
  done: number;
  /** "7 notes", or "–" before the first run. */
  best: string;
  medal: string | null;
  /** Colour of the status word. */
  tint: string;
}

export interface EchoBoard {
  texture: THREE.CanvasTexture;
  show(state: Readonly<BoardState>): void;
  dispose(): void;
}

const W = 1024;
const H = 512;
const MEDAL_TINT: Record<string, string> = { gold: PALETTE.accent3, silver: PALETTE.hullShade, bronze: PALETTE.accent };

function hexAlpha(hex: string, a: number): string {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export function makeEchoBoard(title: string, accent: string): EchoBoard {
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

  const draw = (state: Readonly<BoardState>): void => {
    if (!g) return;
    g.fillStyle = PALETTE.uiBg;
    g.fillRect(0, 0, W, H);
    const wash = g.createRadialGradient(W, 0, 0, W, 0, W * 0.8);
    wash.addColorStop(0, hexAlpha(accent, 0.32));
    wash.addColorStop(1, hexAlpha(accent, 0));
    g.fillStyle = wash;
    g.fillRect(0, 0, W, H);

    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = accent;
    g.font = `700 40px ${FONTS.mono}`;
    tracking(0.16, 40);
    g.fillText(title.toUpperCase(), 56, 84);
    g.fillRect(56, 108, W - 112, 6);

    // Left: whose turn it is.
    let px = 132;
    g.font = `700 ${px}px ${FONTS.display}`;
    tracking(-0.01, px);
    const room = 600;
    const width = g.measureText(state.status).width;
    if (width > room) {
      px = Math.floor((px * room) / width);
      g.font = `700 ${px}px ${FONTS.display}`;
      tracking(-0.01, px);
    }
    g.fillStyle = state.tint;
    g.fillText(state.status, 52, 262);

    // Progress: one pip per note of the melody.
    if (state.length > 0) {
      const size = Math.min(44, Math.floor(600 / state.length) - 10);
      for (let i = 0; i < state.length; i++) {
        const x = 56 + i * (size + 10);
        g.fillStyle = i < state.done ? state.tint : hexAlpha(PALETTE.uiMuted, 0.3);
        g.beginPath();
        g.arc(x + size / 2, 330, size / 2, 0, Math.PI * 2);
        g.fill();
      }
    }

    g.fillStyle = PALETTE.uiMuted;
    g.font = `500 34px ${FONTS.mono}`;
    tracking(0.06, 34);
    g.fillText(state.hint, 56, 448, W - 112);

    // Right: the best so far.
    const x = 720;
    g.fillStyle = PALETTE.uiMuted;
    g.font = `600 32px ${FONTS.mono}`;
    tracking(0.14, 32);
    g.fillText('BEST', x, 176);
    g.fillStyle = PALETTE.uiInk;
    g.font = `700 76px ${FONTS.display}`;
    tracking(-0.01, 76);
    g.fillText(state.best, x - 3, 262, W - 56 - x);
    if (state.medal) {
      const tint = MEDAL_TINT[state.medal] ?? accent;
      g.fillStyle = tint;
      g.beginPath();
      g.arc(x + 18, 318, 18, 0, Math.PI * 2);
      g.fill();
      g.font = `600 32px ${FONTS.mono}`;
      tracking(0.1, 32);
      g.fillText(state.medal.toUpperCase(), x + 48, 330);
    }
    texture.needsUpdate = true;
  };

  return {
    texture,
    show(state) {
      const key = `${state.status}|${state.hint}|${state.length}|${state.done}|${state.best}|${state.medal}|${state.tint}`;
      if (key === shown) return;
      shown = key;
      draw(state);
    },
    dispose() {
      texture.dispose();
    },
  };
}
