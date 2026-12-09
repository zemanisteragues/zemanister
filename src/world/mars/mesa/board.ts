/**
 * The results board at the far end of the landing strip: the best leap in figures large
 * enough to read from the lip, 67 m away, with its medal, the last leap and the next mark to
 * beat. For a few seconds after a leap it shows that leap instead, or why it did not count.
 * One canvas, redrawn only when what it shows changes.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';
import type { Medal } from '../../../types';

export interface LeapBoardData {
  /** Formatted best leap, or null when none has been made. */
  best: string | null;
  last: string | null;
  medal: Medal | null;
  /** The next medal up and its mark, formatted; null when gold is held. */
  target: { medal: Medal; mark: string } | null;
  /** News, shown in place of the record for a while. */
  news: { kind: 'leap'; value: string; medal: Medal | null; headline: string; detail: string; record: boolean } | { kind: 'foul'; reason: string } | null;
}

export interface LeapBoard {
  texture: THREE.CanvasTexture;
  show(data: LeapBoardData): void;
  dispose(): void;
}

const W = 1024;
const H = 512;
const MEDAL_TINT: Record<Medal, string> = { gold: PALETTE.accent3, silver: PALETTE.hullShade, bronze: PALETTE.accent };

type Pen = CanvasRenderingContext2D;

function hexAlpha(hex: string, a: number): string {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

function tracking(g: Pen, em: number, px: number): void {
  // Older Safari has no canvas letter-spacing; the text is simply set tighter there.
  if ('letterSpacing' in g) g.letterSpacing = `${(em * px).toFixed(1)}px`;
}

/** A filled pill with its right edge at `right`, carrying `label`. */
function chip(g: Pen, label: string, right: number, y: number, height: number, px: number, tint: string): void {
  g.font = `700 ${px}px ${FONTS.mono}`;
  tracking(g, 0.12, px);
  const width = g.measureText(label).width + height * 0.9;
  const x = right - width;
  g.fillStyle = tint;
  g.beginPath();
  // Older Safari has no roundRect: a square chip there.
  if ('roundRect' in g) g.roundRect(x, y, width, height, height / 2);
  else (g as Pen).rect(x, y, width, height);
  g.fill();
  g.fillStyle = PALETTE.uiBg;
  g.textAlign = 'left';
  g.fillText(label, x + height * 0.48, y + height / 2 + px * 0.36);
}

/** Write `text` at (x, baseline) as large as `px`, smaller if it would be wider than `room`. */
function fitted(g: Pen, text: string, x: number, baseline: number, px: number, room: number, family: string, track: number): void {
  let size = px;
  g.font = `700 ${size}px ${family}`;
  tracking(g, track, size);
  const width = g.measureText(text).width;
  if (width > room) {
    size = Math.floor((size * room) / width);
    g.font = `700 ${size}px ${family}`;
    tracking(g, track, size);
  }
  g.fillText(text, x, baseline);
}

export function makeLeapBoard(accent: string): LeapBoard {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let shown = '';

  const draw = (data: LeapBoardData): void => {
    if (!g) return;
    const news = data.news;
    g.fillStyle = PALETTE.uiBg;
    g.fillRect(0, 0, W, H);
    const wash = g.createRadialGradient(W, 0, 0, W, 0, W * 0.85);
    wash.addColorStop(0, hexAlpha(accent, 0.3));
    wash.addColorStop(1, hexAlpha(accent, 0));
    g.fillStyle = wash;
    g.fillRect(0, 0, W, H);

    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    const foul = news?.kind === 'foul';
    const header = !news ? 'BIG AIR · BEST LEAP' : news.kind === 'foul' ? 'NO DISTANCE' : news.headline.toUpperCase();
    g.fillStyle = foul ? PALETTE.danger : accent;
    fitted(g, header, 56, 92, 50, W - 360, FONTS.mono, 0.14);
    g.fillRect(56, 116, W - 112, 8);

    // The figure, as large as the board allows.
    const value = !news ? (data.best ?? 'NO LEAP YET') : news.kind === 'leap' ? news.value : 'FOUL';
    g.fillStyle = foul ? PALETTE.danger : news || data.best ? PALETTE.uiInk : PALETTE.uiMuted;
    fitted(g, value, 50, 348, 236, W - 110, FONTS.display, -0.02);

    // The medal of whichever leap the big figure is.
    const medal = !news ? data.medal : news.kind === 'leap' ? news.medal : null;
    if (medal) chip(g, medal.toUpperCase(), W - 56, 44, 58, 38, MEDAL_TINT[medal]);

    g.textAlign = 'left';
    if (news?.kind === 'foul') {
      g.fillStyle = PALETTE.uiInk;
      fitted(g, news.reason.toUpperCase(), 56, 446, 40, W - 112, FONTS.mono, 0.06);
    } else if (news) {
      g.fillStyle = news.record ? PALETTE.turf : PALETTE.uiMuted;
      fitted(g, news.detail.toUpperCase(), 56, 446, 40, W - 112, FONTS.mono, 0.06);
    } else {
      // Latest leap on the left, what to aim for on the right.
      g.fillStyle = PALETTE.uiMuted;
      fitted(g, data.last ? `LAST ${data.last}` : 'OFF THE LIP, ONTO THE STRIP', 56, 446, 40, W - (data.target && data.last ? 470 : 112), FONTS.mono, 0.06);
      if (data.target && data.last) {
        g.textAlign = 'right';
        g.fillStyle = MEDAL_TINT[data.target.medal];
        g.font = `700 40px ${FONTS.mono}`;
        tracking(g, 0.06, 40);
        g.fillText(`${data.target.medal.toUpperCase()} ${data.target.mark}`, W - 56, 446);
        g.textAlign = 'left';
      }
    }
    g.fillStyle = foul ? PALETTE.danger : accent;
    g.fillRect(56, 474, W - 112, 6);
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
