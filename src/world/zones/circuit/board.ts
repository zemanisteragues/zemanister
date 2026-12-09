/**
 * The circuit's displays, each one canvas redrawn only when a value changes:
 *
 *   the screens on the timing tower   the lap record in large figures with the medal it earned,
 *                                     the latest lap and the number of laps driven; for a few
 *                                     seconds after a lap, that lap instead, with its medal and
 *                                     how it compares with the best before it
 *   the readout on the gantry         the lap just driven, on the face a visitor sees when they
 *                                     pull up past the line and look back
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';
import type { Medal } from '../../../types';

/** A lap that was just driven. */
export interface LapResult {
  /** The lap time, formatted. */
  time: string;
  medal: Medal | null;
  /** Seconds against the best lap before this one (negative: faster); null for the first lap. */
  delta: number | null;
  record: boolean;
}

export interface LapBoardData {
  /** Formatted best lap, or null when none has been set. */
  best: string | null;
  last: string | null;
  laps: number;
  medal: Medal | null;
  /** The time to beat for the next medal up, formatted; null when gold is held. */
  target: { medal: Medal; time: string } | null;
  /** Shown in place of the record while it is news. */
  result: LapResult | null;
}

export interface LapBoard {
  texture: THREE.CanvasTexture;
  show(data: LapBoardData): void;
  dispose(): void;
}

export interface LapReadout {
  texture: THREE.CanvasTexture;
  /** Width over height of the canvas, for the plane that carries it. */
  aspect: number;
  show(result: LapResult): void;
  dispose(): void;
}

const W = 1024;
const H = 584;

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

/** A filled pill with its left edge at `x`, carrying `label`. Returns its width. */
function chip(g: Pen, label: string, x: number, y: number, height: number, px: number, tint: string): number {
  g.font = `700 ${px}px ${FONTS.mono}`;
  tracking(g, 0.12, px);
  const width = g.measureText(label).width + height * 0.9;
  g.fillStyle = tint;
  g.beginPath();
  // Older Safari has no roundRect: a square chip there.
  if ('roundRect' in g) g.roundRect(x, y, width, height, height / 2);
  else (g as Pen).rect(x, y, width, height);
  g.fill();
  g.fillStyle = PALETTE.uiBg;
  g.textAlign = 'left';
  g.fillText(label, x + height * 0.48, y + height / 2 + px * 0.36);
  return width;
}

/** "0.32 FASTER THAN YOUR BEST", in the words of a scoreboard. */
function verdict(result: LapResult): string {
  if (result.delta === null) return 'FIRST LAP ON THE BOARD';
  const gap = Math.abs(result.delta).toFixed(2);
  if (result.record) return `${gap} FASTER THAN YOUR BEST`;
  return result.delta === 0 ? 'LEVEL WITH YOUR BEST' : `${gap} SLOWER THAN YOUR BEST`;
}

export function makeLapBoard(accent: string): LapBoard {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let shown = '';

  const draw = (data: LapBoardData): void => {
    if (!g) return;
    const result = data.result;
    g.fillStyle = PALETTE.uiBg;
    g.fillRect(0, 0, W, H);
    const wash = g.createRadialGradient(W, 0, 0, W, 0, W * 0.85);
    wash.addColorStop(0, hexAlpha(accent, 0.34));
    wash.addColorStop(1, hexAlpha(accent, 0));
    g.fillStyle = wash;
    g.fillRect(0, 0, W, H);

    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.fillStyle = accent;
    g.font = `700 54px ${FONTS.mono}`;
    tracking(g, 0.16, 54);
    g.fillText(result ? (result.record ? 'NEW RECORD' : 'LAST LAP') : 'LAP RECORD', 60, 104);
    g.fillRect(60, 132, W - 120, 8);

    // The time itself, as large as the board allows.
    const value = result ? result.time : (data.best ?? 'NO LAP YET');
    let px = 250;
    g.font = `700 ${px}px ${FONTS.display}`;
    tracking(g, -0.02, px);
    const room = W - 120;
    const width = g.measureText(value).width;
    if (width > room) {
      px = Math.floor((px * room) / width);
      g.font = `700 ${px}px ${FONTS.display}`;
      tracking(g, -0.02, px);
    }
    g.fillStyle = result || data.best ? PALETTE.uiInk : PALETTE.uiMuted;
    g.fillText(value, 54, 392);

    // Medal chip, top right: the medal of whichever lap the big figure is.
    const medal = result ? result.medal : data.medal;
    if (medal) {
      const label = medal.toUpperCase();
      g.font = `700 40px ${FONTS.mono}`;
      tracking(g, 0.12, 40);
      chip(g, label, W - 60 - (g.measureText(label).width + 56), 56, 62, 40, MEDAL_TINT[medal]);
    }

    g.font = `600 44px ${FONTS.mono}`;
    tracking(g, 0.06, 44);
    if (result) {
      // Footer: how the lap compares with the best before it.
      g.fillStyle = result.record ? FASTER : result.delta === null ? PALETTE.uiMuted : SLOWER;
      g.fillText(verdict(result), 60, 508);
    } else {
      // Footer: latest lap on the left, what to aim for on the right.
      g.fillStyle = PALETTE.uiMuted;
      g.fillText(data.last ? `LAST ${data.last}` : 'CROSS THE LINE TO START', 60, 508);
      if (data.target && data.last) {
        g.textAlign = 'right';
        g.fillStyle = MEDAL_TINT[data.target.medal];
        g.fillText(`${data.target.medal.toUpperCase()} ${data.target.time}`, W - 60, 508);
        g.textAlign = 'left';
      }
    }
    g.fillStyle = accent;
    g.fillRect(60, 532, Math.min(W - 120, 90 + data.laps * 24), 8);
    texture.needsUpdate = true;
  };

  return {
    texture,
    show(data) {
      const result = data.result;
      const key = result
        ? `lap|${result.time}|${result.medal}|${result.delta}|${result.record}|${data.laps}`
        : `${data.best}|${data.last}|${data.laps}|${data.medal}|${data.target?.time}`;
      if (key === shown) return;
      shown = key;
      draw(data);
    },
    dispose() {
      texture.dispose();
    },
  };
}

const READOUT_W = 1280;
const READOUT_H = 124;

/** One line for the header of the gantry: "LAST LAP 31.24 [GOLD] -0.32". */
export function makeLapReadout(accent: string): LapReadout {
  const canvas = document.createElement('canvas');
  canvas.width = READOUT_W;
  canvas.height = READOUT_H;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let shown = '';

  const draw = (result: LapResult): void => {
    if (!g) return;
    g.fillStyle = PALETTE.uiBg;
    g.fillRect(0, 0, READOUT_W, READOUT_H);
    g.fillStyle = accent;
    g.fillRect(0, READOUT_H - 6, READOUT_W, 6);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';

    const label = result.record ? 'NEW RECORD' : 'LAST LAP';
    const medal = result.medal ? result.medal.toUpperCase() : '';
    const gap = result.delta === null || result.record ? '' : `+${result.delta.toFixed(2)}`;
    const gain = result.delta !== null && result.record ? `−${Math.abs(result.delta).toFixed(2)}` : '';
    const delta = gap || gain;
    const space = 44;
    const base = 88;

    // Measure the row first, so it sits in the middle of the header whatever it holds.
    g.font = `700 46px ${FONTS.mono}`;
    tracking(g, 0.14, 46);
    const labelWidth = g.measureText(label).width;
    g.font = `700 92px ${FONTS.display}`;
    tracking(g, -0.01, 92);
    const timeWidth = g.measureText(result.time).width;
    g.font = `700 36px ${FONTS.mono}`;
    tracking(g, 0.12, 36);
    const chipWidth = medal ? g.measureText(medal).width + 56 * 0.9 : 0;
    g.font = `700 56px ${FONTS.mono}`;
    tracking(g, 0.02, 56);
    const deltaWidth = delta ? g.measureText(delta).width : 0;
    const total = labelWidth + space + timeWidth + (medal ? space + chipWidth : 0) + (delta ? space + deltaWidth : 0);

    let x = (READOUT_W - total) / 2;
    g.font = `700 46px ${FONTS.mono}`;
    tracking(g, 0.14, 46);
    g.fillStyle = result.record ? FASTER : accent;
    g.fillText(label, x, base - 8);
    x += labelWidth + space;
    g.font = `700 92px ${FONTS.display}`;
    tracking(g, -0.01, 92);
    g.fillStyle = PALETTE.uiInk;
    g.fillText(result.time, x, base);
    x += timeWidth + space;
    if (result.medal) x += chip(g, medal, x, 32, 56, 36, MEDAL_TINT[result.medal]) + space;
    if (delta) {
      g.font = `700 56px ${FONTS.mono}`;
      tracking(g, 0.02, 56);
      g.fillStyle = gain ? FASTER : SLOWER;
      g.fillText(delta, x, base - 5);
    }
    texture.needsUpdate = true;
  };

  return {
    texture,
    aspect: READOUT_W / READOUT_H,
    show(result) {
      const key = `${result.time}|${result.medal}|${result.delta}|${result.record}`;
      if (key === shown) return;
      shown = key;
      draw(result);
    },
    dispose() {
      texture.dispose();
    },
  };
}
