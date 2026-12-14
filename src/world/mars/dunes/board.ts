/**
 * The camp's field log: best and last time of the sample run, the medal held and the mark to
 * beat, and how many canisters the last run brought in. Drawn on a canvas texture for the
 * billboard by the lane; redrawn only when something on it changes.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';
import type { Medal } from '../../../types';

export interface LogData {
  /** Formatted best and last times, or null when there is none yet. */
  best: string | null;
  last: string | null;
  medal: Medal | null;
  /** The mark for the next medal up, e.g. "Silver at 31.00". */
  target: string;
  /** Marks for gold, silver and bronze, already formatted. */
  marks: readonly [string, string, string];
  /** Canisters out in the field, and how many the last run brought back (null: no run yet). */
  samples: number;
  brought: number | null;
  runs: number;
}

export interface LogBoard {
  texture: THREE.CanvasTexture;
  show(data: LogData): void;
  dispose(): void;
}

const W = 1024;
const H = 576;
const PANEL = '#17152b';
const INK = PALETTE.hull;
const MEDAL_TINT: Record<Medal, string> = { gold: PALETTE.accent3, silver: PALETTE.hullShade, bronze: PALETTE.accent };
const MEDAL_NAME: Record<Medal, string> = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };

export function makeLogBoard(accent: string): LogBoard {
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

  const draw = (data: LogData): void => {
    if (!g) return;
    g.fillStyle = PANEL;
    g.fillRect(0, 0, W, H);
    // A band of dune lines along the foot, in the sand colours.
    g.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      g.strokeStyle = i % 2 === 0 ? PALETTE.rust : PALETTE.sand;
      g.globalAlpha = 0.16 + i * 0.05;
      g.beginPath();
      for (let x = 0; x <= W; x += 16) {
        const y = H - 22 - i * 13 - Math.sin(x / 74 + i * 1.3) * 7;
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.globalAlpha = 1;

    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = accent;
    g.font = `700 30px ${FONTS.mono}`;
    tracking(0.16, 30);
    g.fillText('DUNE SEA / FIELD LOG', 52, 66);
    g.fillStyle = INK;
    g.font = `700 64px ${FONTS.display}`;
    tracking(0, 64);
    g.fillText('Sample run', 50, 140);
    g.fillStyle = accent;
    g.fillRect(52, 164, W - 104, 4);

    // Best, large on the left.
    g.fillStyle = PALETTE.uiMuted;
    g.font = `600 26px ${FONTS.mono}`;
    tracking(0.14, 26);
    g.fillText('BEST', 52, 222);
    g.fillStyle = data.best ? INK : PALETTE.uiMuted;
    g.font = `700 124px ${FONTS.mono}`;
    tracking(-0.02, 124);
    g.fillText(data.best ?? '--.--', 46, 338);
    const bestWidth = g.measureText(data.best ?? '--.--').width;
    if (data.medal) {
      g.fillStyle = MEDAL_TINT[data.medal];
      g.beginPath();
      g.arc(46 + bestWidth + 52, 292, 28, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = PANEL;
      g.font = `700 30px ${FONTS.display}`;
      tracking(0, 30);
      g.textAlign = 'center';
      g.fillText(MEDAL_NAME[data.medal][0], 46 + bestWidth + 52, 303);
      g.textAlign = 'left';
    }
    g.fillStyle = PALETTE.uiMuted;
    g.font = `500 28px ${FONTS.mono}`;
    tracking(0.06, 28);
    g.fillText(data.target, 52, 388);

    // Last run, samples and runs on the right.
    const column = 668;
    const fact = (label: string, value: string, y: number, muted: boolean): void => {
      g.fillStyle = PALETTE.uiMuted;
      g.font = `600 24px ${FONTS.mono}`;
      tracking(0.14, 24);
      g.fillText(label, column, y);
      g.fillStyle = muted ? PALETTE.uiMuted : INK;
      g.font = `700 50px ${FONTS.mono}`;
      tracking(0, 50);
      g.fillText(value, column, y + 52);
    };
    fact('LAST', data.last ?? '--.--', 222, data.last === null);
    fact('RUNS', String(data.runs), 330, data.runs === 0);

    // The canisters: filled for those the last run brought in.
    g.fillStyle = PALETTE.uiMuted;
    g.font = `600 24px ${FONTS.mono}`;
    tracking(0.14, 24);
    g.fillText(`SAMPLES ${data.brought ?? 0} / ${data.samples}`, 52, 452);
    for (let i = 0; i < data.samples; i++) {
      const x = 62 + i * 46;
      const full = data.brought !== null && i < data.brought;
      g.fillStyle = full ? accent : PANEL;
      g.strokeStyle = full ? accent : PALETTE.uiMuted;
      g.lineWidth = 3;
      g.beginPath();
      // Round corners where the browser has them.
      if ('roundRect' in g) g.roundRect(x - 13, 472, 26, 40, 7);
      else (g as CanvasRenderingContext2D).rect(x - 13, 472, 26, 40);
      g.fill();
      g.stroke();
    }

    // The three marks.
    const medals: Medal[] = ['gold', 'silver', 'bronze'];
    medals.forEach((medal, i) => {
      const y = 452 + i * 30;
      g.fillStyle = MEDAL_TINT[medal];
      g.beginPath();
      g.arc(column + 9, y - 9, 9, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = INK;
      g.font = `500 24px ${FONTS.mono}`;
      tracking(0.04, 24);
      g.fillText(`${MEDAL_NAME[medal]} ${data.marks[i]}`, column + 30, y);
    });
    tracking(0, 24);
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
