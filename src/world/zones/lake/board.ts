/**
 * The timing board over the start: one long canvas texture for both of the lake's activities.
 * It names the one in hand, shows its countdown, running clock or distance, then the result,
 * and always the best of each. Redrawn only when what it shows has changed (ten times a
 * second while a clock or a distance runs, never otherwise).
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';
import type { Medal } from '../../../types';

/** One activity's best result, as text, with the medal it earned. */
export interface BoardBest {
  label: string;
  value: string | null;
  medal: Medal | null;
}

export interface BoardView {
  /** The activity the middle of the board is about. */
  title: string;
  /** The big line in the middle: a time, a distance, a count, a word. */
  headline: string;
  /** Colour of the headline. */
  tone: string;
  /** Small line over the headline. */
  note: string;
  bests: readonly [BoardBest, BoardBest];
}

export interface Board {
  texture: THREE.CanvasTexture;
  show(view: Readonly<BoardView>): void;
  dispose(): void;
}

const W = 1024;
const H = 128;
/** Where the middle and the right-hand part begin, and the two columns of bests. */
const MIDDLE = 332;
const RIGHT = 692;
const COLUMNS = [714, 872] as const;
const COLUMN_WIDTH = 140;

const MEDAL_COLORS: Record<Medal, string> = { gold: '#ffd166', silver: '#d9dcec', bronze: '#e0935a' };

export function makeBoard(place: string, accent: string): Board {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let shown = '';

  const type = (weight: number, px: number, family: string, tracking: number): void => {
    if (!g) return;
    g.font = `${weight} ${px}px ${family}`;
    // Older Safari has no canvas letter-spacing; the text is simply set tighter there.
    if ('letterSpacing' in g) g.letterSpacing = `${(tracking * px).toFixed(1)}px`;
  };

  /** Set the display face at `px`, or smaller if `text` would be wider than `room`. */
  const fit = (text: string, px: number, room: number): number => {
    if (!g) return px;
    type(700, px, FONTS.display, 0);
    const width = g.measureText(text).width;
    if (width <= room) return px;
    const smaller = Math.floor((px * room) / width);
    type(700, smaller, FONTS.display, 0);
    return smaller;
  };

  const draw = (view: Readonly<BoardView>): void => {
    if (!g) return;
    g.fillStyle = PALETTE.uiBg;
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'alphabetic';

    // Left: what this is.
    g.textAlign = 'left';
    g.fillStyle = accent;
    type(700, 22, FONTS.mono, 0.16);
    g.fillText(place.toUpperCase(), 28, 44);
    g.fillStyle = PALETTE.uiInk;
    const title = view.title.toUpperCase();
    fit(title, 46, MIDDLE - 26 - 22);
    g.fillText(title, 26, 98);
    g.fillStyle = accent;
    g.fillRect(MIDDLE - 2, 22, 4, H - 44);

    // Middle: the headline.
    const middle = (MIDDLE + RIGHT) / 2;
    g.textAlign = 'center';
    g.fillStyle = PALETTE.uiMuted;
    type(600, 20, FONTS.mono, 0.16);
    g.fillText(view.note.toUpperCase(), middle, 32);
    g.fillStyle = view.tone;
    const px = fit(view.headline, 84, RIGHT - MIDDLE - 32);
    g.fillText(view.headline, middle, 72 + px * 0.42);
    g.fillStyle = accent;
    g.fillRect(RIGHT - 2, 22, 4, H - 44);

    // Right: the best of each activity, with its medal.
    g.textAlign = 'left';
    view.bests.forEach((best, i) => {
      const x = COLUMNS[i];
      g.fillStyle = PALETTE.uiMuted;
      type(600, 18, FONTS.mono, 0.1);
      g.fillText(best.label.toUpperCase(), x, 44);
      if (best.value && best.medal) {
        const end = x + g.measureText(best.label.toUpperCase()).width;
        g.fillStyle = MEDAL_COLORS[best.medal];
        g.beginPath();
        g.arc(end + 12, 37, 8, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = best.value ? PALETTE.uiInk : PALETTE.uiMuted;
      const value = best.value ?? '–';
      fit(value, 42, COLUMN_WIDTH);
      g.fillText(value, x, 98);
    });
    texture.needsUpdate = true;
  };

  return {
    texture,
    show(view) {
      const [a, b] = view.bests;
      const key = `${view.title}|${view.headline}|${view.tone}|${view.note}|${a.value}|${a.medal}|${b.value}|${b.medal}`;
      if (key === shown) return;
      shown = key;
      draw(view);
    },
    dispose() {
      texture.dispose();
    },
  };
}
