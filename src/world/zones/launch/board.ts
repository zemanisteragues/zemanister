/**
 * The status board on the crane's mast: which sections stand on the pad and what to do next,
 * drawn on a canvas texture. It is repainted only when what it says changes.
 *
 * It is read from thirty metres away, so it says little and says it large: a drawing of the
 * lander with the sections that stand filled in, the count, and one line of instruction. The
 * drawing is the lander's own outline at 25 px to the metre: a drum on four splayed legs, its
 * top a dome under a flat deck. Reckoned, not driven.
 */
import * as THREE from 'three';
import { FONTS, PALETTE, ROCKET } from '../../../config';
import { makeTextMaterial } from '../../text';

/**
 * 'landing': the lander is coming down on this pad, back from the ship above. 'away': it is
 * up with that ship (the rover is on another world).
 */
export type BoardMode = 'build' | 'ready' | 'launch' | 'landing' | 'away';

export interface BoardState {
  mode: BoardMode;
  /** Sections standing on the pad. */
  stages: number;
  /** The crane has the next section in hand. */
  lifting: boolean;
}

export interface StatusBoard {
  /** The lit screen: a plane facing +Z, centred on its origin. */
  readonly object: THREE.Mesh;
  show(state: BoardState): void;
  dispose(): void;
}

const W = 1024;
const H = 576;

type G = CanvasRenderingContext2D;

function font(g: G, family: 'display' | 'mono', weight: number, px: number, tracking = 0): void {
  g.font = `${weight} ${px}px ${family === 'mono' ? FONTS.mono : FONTS.display}`;
  // Older Safari has no canvas letter-spacing; the text is simply set tighter there.
  if ('letterSpacing' in g) g.letterSpacing = `${(tracking * px).toFixed(1)}px`;
  g.textBaseline = 'alphabetic';
}

/**
 * The tank's dome in outline, from its foot to its flat deck: how far from the axis (a share
 * of the hull's radius) at which share of the way up. The model's own: 3.1 m to 0.5 m up,
 * 2.85 at 1.3, 2.3 at 2.2 and 1.5 m at the deck, 2.9 m up (world/rocket/model.ts).
 */
const DOME: readonly (readonly [number, number])[] = [
  [1, 0.17],
  [0.92, 0.45],
  [0.74, 0.76],
  [0.48, 1],
];

/** The outline of one section of the drawn lander: bottom first, the last one the dome under its flat deck. */
function sectionPath(g: G, index: number, x: number, y0: number, y1: number, half: number): void {
  g.beginPath();
  if (index === 2) {
    g.moveTo(x - half, y0);
    g.lineTo(x + half, y0);
    for (let i = 0; i < DOME.length; i++) g.lineTo(x + half * DOME[i][0], y0 + (y1 - y0) * DOME[i][1]);
    for (let i = DOME.length - 1; i >= 0; i--) g.lineTo(x - half * DOME[i][0], y0 + (y1 - y0) * DOME[i][1]);
  } else {
    g.rect(x - half, y1, half * 2, y0 - y1);
  }
  g.closePath();
}

/**
 * The drawn lander, in pixels: half its hull's width, how far its hull stands off the pad's
 * line (the thrust plate, 0.8 m up), the length of each section as drawn (the cabin's hull
 * from there to 5.2 m, the tank's 7 m, the dome to its deck) and its legs. A leg: from where
 * it leaves the hull (off the axis, above the pad's line) to its foot (off the axis), and half
 * its foot pad. The near pair stands wide; the pair behind shows under the hull between them.
 */
const DRAWN = {
  half: 78,
  lift: 20,
  lengths: [111, 176, 73],
  legs: [
    [78, 90, 108, 15],
    [35, 20, 52, 11],
  ],
} as const;

const SHORT = ['Crew cabin', 'Tank section', 'Top deck'] as const;

export function makeStatusBoard(width: number, height: number, accent: string): StatusBoard {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const material = makeTextMaterial(texture, { transparent: false, decal: true });
  const geometry = new THREE.PlaneGeometry(width, height);
  const object = new THREE.Mesh(geometry, material);
  object.name = 'launch-board';
  let shown = '';

  const teal = PALETTE.accent2;
  const ink = PALETTE.uiInk;
  const muted = PALETTE.uiMuted;
  const total = ROCKET.stages.length;

  const draw = (state: BoardState): void => {
    if (!g) return;
    const { mode, stages } = state;
    const tint = mode === 'build' ? accent : mode === 'away' ? muted : teal;
    g.fillStyle = PALETTE.uiBg;
    g.fillRect(0, 0, W, H);
    const wash = g.createRadialGradient(W, 0, 0, W, 0, W * 0.8);
    wash.addColorStop(0, mode === 'build' ? 'rgba(255, 122, 61, 0.24)' : mode === 'away' ? 'rgba(168, 164, 198, 0.16)' : 'rgba(53, 224, 207, 0.26)');
    wash.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = wash;
    g.fillRect(0, 0, W, H);

    // The lander, drawn up the left of the board, standing off the pad's line on its legs.
    const x = 150;
    const half = DRAWN.half;
    const foot = H - 62;
    let y = foot - DRAWN.lift;
    for (let i = 0; i < total; i++) {
      const y1 = y - DRAWN.lengths[i];
      sectionPath(g, i, x, y, y1, half);
      const stands = mode !== 'away' && i < stages;
      const next = mode === 'build' && i === stages;
      if (stands) {
        g.fillStyle = mode === 'build' ? teal : tint;
        g.fill();
      } else if (next) {
        g.fillStyle = 'rgba(255, 122, 61, 0.2)';
        g.fill();
        g.setLineDash([16, 10]);
        g.lineWidth = 7;
        g.strokeStyle = accent;
        g.stroke();
        g.setLineDash([]);
      } else {
        g.lineWidth = 4;
        g.strokeStyle = 'rgba(168, 164, 198, 0.5)';
        g.stroke();
      }
      y = y1 - 10;
    }
    // Its four legs (they come with the cabin), and the pad line under them.
    const legs = mode !== 'away' && stages > 0 ? (mode === 'build' ? teal : tint) : 'rgba(168, 164, 198, 0.5)';
    g.fillStyle = legs;
    g.strokeStyle = legs;
    g.lineWidth = 9;
    g.lineCap = 'round';
    for (const side of [-1, 1]) {
      for (const [from, up, to, pad] of DRAWN.legs) {
        g.beginPath();
        g.moveTo(x + side * from, foot - up);
        g.lineTo(x + side * to, foot - 5);
        g.stroke();
        g.fillRect(x + side * to - pad, foot - 6, pad * 2, 6);
      }
    }
    // (The sections' outlines are drawn with square ends: put the pen back.)
    g.lineCap = 'butt';
    g.fillStyle = muted;
    g.fillRect(x - 130, foot + 10, 260, 6);

    const left = 318;
    font(g, 'mono', 700, 34, 0.16);
    g.fillStyle = tint;
    g.fillText('LAUNCH COMPLEX', left, 78);
    g.fillRect(left, 98, W - left - 52, 4);

    let headline: string;
    let line: string;
    if (mode === 'away') {
      headline = 'Pad clear';
      line = 'The lander is up with the ship.';
    } else if (mode === 'launch' || mode === 'landing') {
      headline = mode === 'launch' ? 'Lift-off' : 'Landing';
      line = 'Stand clear of the pad.';
    } else if (mode === 'ready') {
      headline = 'Ready to fly';
      line = 'Drive up the ramp to board.';
    } else {
      headline = `${stages} of ${total} stacked`;
      line = state.lifting ? `Stay on the plate: ${SHORT[stages].toLowerCase()} going up.` : `Next: park on plate ${stages + 1}.`;
    }
    font(g, 'display', 700, mode === 'build' ? 112 : 100, -0.02);
    g.fillStyle = ink;
    g.fillText(headline, left - 4, 222, W - left - 40);

    // One row per section.
    const top = 286;
    for (let i = 0; i < total; i++) {
      const rowY = top + i * 62;
      const stands = mode !== 'away' && i < stages;
      const next = mode === 'build' && i === stages;
      g.fillStyle = stands ? teal : next ? accent : 'rgba(168, 164, 198, 0.35)';
      g.beginPath();
      g.arc(left + 20, rowY - 15, 20, 0, Math.PI * 2);
      g.fill();
      font(g, 'mono', 700, 28, 0);
      g.fillStyle = PALETTE.uiBg;
      g.textAlign = 'center';
      g.fillText(String(i + 1), left + 20, rowY - 5);
      g.textAlign = 'left';
      font(g, 'display', 600, 44, 0);
      g.fillStyle = stands || next ? ink : muted;
      g.fillText(SHORT[i], left + 58, rowY);
      font(g, 'mono', 600, 26, 0.1);
      g.textAlign = 'right';
      g.fillStyle = stands ? teal : next ? accent : muted;
      g.fillText(mode === 'away' ? 'AWAY' : stands ? 'STANDS' : next ? (state.lifting ? 'LIFTING' : 'NEXT') : 'WAITING', W - 52, rowY - 4);
      g.textAlign = 'left';
    }

    font(g, 'display', 600, 40, 0);
    g.fillStyle = tint;
    g.fillText(line, left, H - 50, W - left - 40);
    texture.needsUpdate = true;
  };

  return {
    object,
    show(state) {
      const key = `${state.mode}|${state.stages}|${state.lifting ? 1 : 0}`;
      if (key === shown) return;
      shown = key;
      draw(state);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
