/**
 * A magnifier over a field of tiny diamonds. A raised, enlarged copy of the motif
 * inside the rim shows the one detail that differs, using the ordinary kit paint.
 */
import type { GameContext } from '../../../types';
import type { CardBoards, Port } from '../../../world/dress';
import { makeExhibit } from '../../../world/dress/exhibit';
import { KIT_COLORS as C, kitSeg, type ColliderSpec, type Sculpt } from '../../../world/props';
import { ICE, MINT, RUBBER_DARK, SIGNAL } from './tones';

function lens(s: Sculpt, l: Sculpt): ColliderSpec[] {
  const n = kitSeg(36, 18);
  s.cyl(0.59, 0.79, 0.18, n, RUBBER_DARK, { p: [0, 0.09, 0] });
  s.box(0.34, 1.51, 0.32, ICE.shade, { p: [0, 0.92, 0.21] });
  s.box(2.13, 1.55, 0.12, ICE.pale, { p: [0, 1.96, 0] });
  for (let i = -5; i <= 5; i++) {
    for (let j = -3; j <= 3; j++) {
      s.box(0.079, 0.079, 0.02, ICE.deep, { p: [i * 0.18, 1.96 + j * 0.19, -0.065], r: [0, 0, Math.PI / 4] });
    }
  }
  s.beam([-0.86, 0.48, -0.29], [-0.1, 1.55, -0.29], 0.23, 0.22, RUBBER_DARK);
  s.beam([-0.39, 1.14, -0.29], [-0.27, 1.31, -0.29], 0.256, 0.24, SIGNAL);
  s.torus(0.76, 0.104, 9, n, C.trim, { p: [0.36, 2.15, -0.29] });
  l.torus(0.71, 0.025, 5, n, C.hull, { p: [0.36, 2.15, -0.387] });
  s.cyl(0.698, 0.698, 0.078, n, RUBBER_DARK, { p: [0.36, 2.15, -0.28], r: [Math.PI / 2, 0, 0] });
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      if (i || j) s.box(0.19, 0.19, 0.042, MINT, { p: [0.36 + i * 0.36, 2.15 + j * 0.36, -0.325], r: [0, 0, Math.PI / 4] });
      else l.torus(0.112, 0.043, 5, 4, C.hull, { p: [0.36, 2.15, -0.354] });
    }
  }
  return [
    { shape: 'cylinder', radius: 0.68, halfHeight: 0.08, at: [0, 0.1, 0] },
    { shape: 'box', half: [0.17, 0.68, 0.16], at: [0, 0.8, 0.21] },
    { shape: 'box', half: [1.065, 0.775, 0.06], at: [0, 1.96, 0] },
    { shape: 'cylinder', radius: 0.85, halfHeight: 0.11, at: [0.36, 2.15, -0.29], rot: [Math.PI / 2, 0, 0] },
    { shape: 'box', half: [0.12, 0.67, 0.115], at: [-0.48, 1.02, -0.29], rot: [0, 0, -0.62] },
  ];
}

export function createUranusExhibit(ctx: GameContext, port: Port, boards: CardBoards) {
  return makeExhibit(ctx, port, boards, [{ sound: 'lens', card: 1, east: 21.4, south: 9.1, heading: 2.14, make: lens }]);
}
