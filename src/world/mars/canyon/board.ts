/**
 * The results board at the trailhead: one canvas, redrawn only when a value changes.
 *
 * It shows the best run in large figures with the medal it earned, the latest run, what to
 * beat for the next medal, and the clock at every checkpoint of both runs. For a few seconds
 * after a run it shows that run instead, and how it compares with the best before it.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';
import type { Medal } from '../../../types';

/** A run that was just driven. */
export interface RunResult {
  /** The time, formatted. */
  time: string;
  medal: Medal | null;
  /** Seconds against the best run before this one (negative: faster); null for the first run. */
  delta: number | null;
  record: boolean;
}

export interface BoardData {
  /** Formatted best run, or null when none has been set. */
  best: string | null;
  last: string | null;
  runs: number;
  medal: Medal | null;
  /** The time to beat for the next medal up, formatted; null when gold is held. */
  target: { medal: Medal; time: string } | null;
  /** Clock at each checkpoint and at the finish, best run and latest run (seconds). */
  bestSplits: readonly number[];
  lastSplits: readonly number[];
  /** Shown in place of the record while it is news. */
  result: RunResult | null;
}

export interface RunBoard {
  texture: THREE.CanvasTexture;
  /** Width over height of the canvas, for the plane that carries it. */
  aspect: number;
  show(data: BoardData): void;
  dispose(): void;
}

const W = 1024;
const H = 620;

const MEDAL_TINT: Record<Medal, string> = { gold: PALETTE.accent3, silver: PALETTE.hullShade, bronze: PALETTE.accent };
const FASTER = PALETTE.turf;
const SLOWER = PALETTE.accent3;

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

/** "0.32 faster than your best", in the words of a scoreboard. */
function verdict(result: RunResult): string {
  if (result.delta === null) return 'FIRST RUN ON THE BOARD';
  const gap = Math.abs(result.delta).toFixed(2);
  if (result.record) return `${gap} FASTER THAN YOUR BEST`;
  return result.delta === 0 ? 'LEVEL WITH YOUR BEST' : `${gap} SLOWER THAN YOUR BEST`;
}

const cell = (value: number | undefined): string => (value === undefined ? '–' : value.toFixed(1));

export function makeRunBoard(accent: string, checkpoints: number): RunBoard {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let shown = '';

  const draw = (data: BoardData): void => {
    if (!g) return;
    const result = data.result;
    g.fillStyle = PALETTE.uiBg;
    g.fillRect(0, 0, W, H);
    const wash = g.createRadialGradient(W, 0, 0, W, 0, W * 0.85);
    wash.addColorStop(0, hexAlpha(accent, 0.36));
    wash.addColorStop(1, hexAlpha(accent, 0));
    g.fillStyle = wash;
    g.fillRect(0, 0, W, H);

    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = accent;
    g.font = `700 46px ${FONTS.mono}`;
    tracking(g, 0.16, 46);
    g.fillText(result ? (result.record ? 'NEW BEST' : 'LAST RUN') : 'CANYON RUN · BEST', 56, 92);
    g.fillRect(56, 116, W - 112, 7);

    // The time itself, as large as the space beside the side column allows.
    const value = result ? result.time : (data.best ?? 'NO RUN YET');
    let px = 196;
    const room = result || !data.best ? W - 112 : 560;
    g.font = `700 ${px}px ${FONTS.display}`;
    tracking(g, -0.02, px);
    const width = g.measureText(value).width;
    if (width > room) {
      px = Math.floor((px * room) / width);
      g.font = `700 ${px}px ${FONTS.display}`;
      tracking(g, -0.02, px);
    }
    g.fillStyle = result || data.best ? PALETTE.uiInk : PALETTE.uiMuted;
    g.fillText(value, 50, 300);

    // Medal chip, top right: the medal of whichever run the big figure is.
    const medal = result ? result.medal : data.medal;
    if (medal) chip(g, medal.toUpperCase(), W - 56, 44, 60, 38, MEDAL_TINT[medal]);

    g.font = `600 40px ${FONTS.mono}`;
    tracking(g, 0.06, 40);
    if (result) {
      g.fillStyle = result.record ? FASTER : result.delta === null ? PALETTE.uiMuted : SLOWER;
      g.fillText(verdict(result), 56, 372);
    } else if (data.best) {
      // Side column: the latest run, and what to aim for.
      g.textAlign = 'right';
      g.fillStyle = PALETTE.uiMuted;
      g.fillText(data.last ? `LAST ${data.last}` : '', W - 56, 216);
      if (data.target) {
        g.fillStyle = MEDAL_TINT[data.target.medal];
        g.fillText(`${data.target.medal.toUpperCase()} ${data.target.time}`, W - 56, 276);
      }
      g.fillStyle = PALETTE.uiMuted;
      g.font = `600 30px ${FONTS.mono}`;
      tracking(g, 0.06, 30);
      g.fillText(`${data.runs} ${data.runs === 1 ? 'RUN' : 'RUNS'}`, W - 56, 324);
      g.textAlign = 'left';
    } else {
      g.fillStyle = PALETTE.uiMuted;
      g.fillText('START FROM THE PAD UNDER THE GANTRY', 56, 372);
    }

    // The checkpoint table: one column per checkpoint and one for the finish.
    const top = 408;
    g.fillStyle = hexAlpha(PALETTE.uiInk, 0.07);
    g.fillRect(56, top, W - 112, 170);
    const columns = checkpoints + 1;
    const left = 190;
    const pitch = (W - 56 - left - 14) / columns;
    g.font = `600 27px ${FONTS.mono}`;
    tracking(g, 0.04, 27);
    g.textAlign = 'right';
    g.fillStyle = accent;
    for (let i = 0; i < columns; i++) g.fillText(i < checkpoints ? `CP${i + 1}` : 'END', left + (i + 1) * pitch, top + 46);
    g.textAlign = 'left';
    g.fillText('SPLITS', 76, top + 46);
    const rows: readonly { label: string; values: readonly number[]; tint: string }[] = [
      { label: 'BEST', values: data.bestSplits, tint: PALETTE.uiInk },
      { label: 'LAST', values: data.lastSplits, tint: PALETTE.uiMuted },
    ];
    rows.forEach((row, r) => {
      const y = top + 98 + r * 50;
      g.textAlign = 'left';
      g.fillStyle = PALETTE.uiMuted;
      g.fillText(row.label, 76, y);
      g.textAlign = 'right';
      g.fillStyle = row.tint;
      for (let i = 0; i < columns; i++) g.fillText(cell(row.values[i]), left + (i + 1) * pitch, y);
    });
    g.textAlign = 'left';
    texture.needsUpdate = true;
  };

  return {
    texture,
    aspect: W / H,
    show(data) {
      const result = data.result;
      const key = [
        result ? `run|${result.time}|${result.medal}|${result.delta}|${result.record}` : `${data.best}|${data.last}|${data.medal}|${data.target?.time}`,
        data.runs,
        data.bestSplits.join(','),
        data.lastSplits.join(','),
      ].join('|');
      if (key === shown) return;
      shown = key;
      draw(data);
    },
    dispose() {
      texture.dispose();
    },
  };
}
