/**
 * The big scoreboard over the main stand, drawn to one canvas texture and shown on a kit
 * billboard. Free play: goals scored this visit and the best shoot-out. During a shoot-out:
 * one lamp per shot, the count, the shot clock. It is redrawn only when something changes.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';

export type ShotResult = 'goal' | 'saved' | 'missed' | 'time';

export interface BoardState {
  mode: 'free' | 'shootout';
  /** Free play: goals this visit. */
  goals: number;
  /** Best shoot-out so far, already formatted; empty when there is none. */
  best: string;
  /** Shoot-out: results so far, how many shots there are, and the one being taken (1-based). */
  shots: readonly ShotResult[];
  total: number;
  shot: number;
  scored: number;
  /** Big line under the lamps, e.g. "GOAL!". */
  note: string;
  /** Whole seconds left on the shot clock; negative hides it. */
  clock: number;
}

export interface Scoreboard {
  readonly texture: THREE.CanvasTexture;
  show(state: Readonly<BoardState>): void;
  dispose(): void;
}

const W = 1024;
const H = 512;
const CLOCK_SECONDS = 8;

export const RESULT_COLOUR: Record<ShotResult, string> = {
  goal: PALETTE.turf,
  saved: PALETTE.danger,
  missed: PALETTE.accent3,
  time: PALETTE.uiMuted,
};

function hexAlpha(hex: string, a: number): string {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export function makeScoreboard(title: string): Scoreboard {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const accent = PALETTE.turf;
  let shown = '';

  const font = (weight: number, px: number, mono: boolean, tracking = 0): void => {
    if (!g) return;
    g.font = `${weight} ${px}px ${mono ? FONTS.mono : FONTS.display}`;
    // Older Safari has no canvas letter-spacing; the text is simply set tighter there.
    if ('letterSpacing' in g) g.letterSpacing = `${(tracking * px).toFixed(1)}px`;
  };

  const draw = (state: Readonly<BoardState>): void => {
    if (!g) return;
    g.fillStyle = PALETTE.uiBg;
    g.fillRect(0, 0, W, H);
    const wash = g.createRadialGradient(W, 0, 0, W, 0, W * 0.8);
    wash.addColorStop(0, hexAlpha(accent, 0.3));
    wash.addColorStop(1, hexAlpha(accent, 0));
    g.fillStyle = wash;
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'alphabetic';

    // Header: what is on, and the best shoot-out.
    g.textAlign = 'left';
    g.fillStyle = accent;
    font(700, 42, true, 0.14);
    g.fillText(state.mode === 'free' ? title.toUpperCase() : 'PENALTY SHOOT-OUT', 56, 84);
    g.textAlign = 'right';
    g.fillStyle = PALETTE.uiMuted;
    font(600, 32, true, 0.1);
    g.fillText(state.best ? `BEST ${state.best.toUpperCase()}` : 'NO BEST YET', W - 56, 82);
    g.fillStyle = accent;
    g.fillRect(56, 110, W - 112, 6);

    // The big number: goals this visit, or goals in this shoot-out.
    g.textAlign = 'left';
    g.fillStyle = PALETTE.uiMuted;
    font(600, 34, true, 0.12);
    g.fillText(state.mode === 'free' ? 'GOALS' : 'SCORED', 56, 174);
    g.fillStyle = PALETTE.uiInk;
    font(700, 250, false, -0.02);
    const value = String(state.mode === 'free' ? state.goals : state.scored);
    g.fillText(value, 46, 404);
    g.fillStyle = accent;
    g.fillRect(56, 428, 150, 8);

    const left = 400;
    if (state.mode === 'free') {
      // The invitation, big enough to read from the gate; the rest can wait until the visitor is on the pitch.
      const room = W - 56 - left;
      g.fillStyle = PALETTE.uiInk;
      font(700, 104, false, -0.01);
      g.fillText('Shoot-out', left - 4, 262, room);
      g.fillStyle = PALETTE.accent;
      font(700, 42, true, 0.04);
      g.fillText('START: ORANGE PAD', left, 332, room);
      g.fillStyle = PALETTE.uiMuted;
      font(500, 30, true, 0.04);
      g.fillText('FREE PLAY: EITHER NET COUNTS', left, 434, room);
    } else {
      // One lamp per shot.
      const pitch = (W - 56 - left) / state.total;
      const radius = Math.min(40, pitch * 0.36);
      for (let i = 0; i < state.total; i++) {
        const cx = left + pitch * (i + 0.5);
        const cy = 196;
        const result = state.shots[i];
        g.beginPath();
        g.arc(cx, cy, radius, 0, Math.PI * 2);
        if (result) {
          g.fillStyle = RESULT_COLOUR[result];
          g.fill();
        } else {
          g.lineWidth = i === state.shot - 1 ? 9 : 5;
          g.strokeStyle = i === state.shot - 1 ? PALETTE.uiInk : hexAlpha(PALETTE.uiMuted, 0.6);
          g.stroke();
        }
      }
      g.fillStyle = PALETTE.uiInk;
      font(700, 78, false, 0);
      g.fillText(state.note, left, 348, W - 56 - left);
      // Shot clock: one block a second.
      if (state.clock >= 0) {
        const block = (W - 56 - left) / CLOCK_SECONDS;
        for (let i = 0; i < CLOCK_SECONDS; i++) {
          g.fillStyle = i < state.clock ? (state.clock <= 3 ? PALETTE.danger : accent) : hexAlpha(PALETTE.uiMuted, 0.25);
          g.fillRect(left + i * block, 396, block - 10, 40);
        }
      }
    }
    g.textAlign = 'left';
    texture.needsUpdate = true;
  };

  return {
    texture,
    show(state) {
      const key = `${state.mode}|${state.goals}|${state.best}|${state.shots.join(',')}|${state.shot}|${state.scored}|${state.note}|${state.clock}`;
      if (key === shown) return;
      shown = key;
      draw(state);
    },
    dispose() {
      texture.dispose();
    },
  };
}
