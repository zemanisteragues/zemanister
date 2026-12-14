/**
 * Two stands on Stormwatch Deck. A tilted turntable exposes the grooves to the
 * chase camera. The other stand pairs an open clapper with a painter's easel.
 * Both the label and the picture are made of plain shapes in the deck's colours.
 */
import type { GameContext } from '../../../types';
import type { CardBoards, Port } from '../../../world/dress';
import { makeExhibit } from '../../../world/dress/exhibit';
import { KIT_COLORS as C, kitSeg, type ColliderSpec, type Sculpt } from '../../../world/props';
import { TONE as T } from './layout';

function turntable(s: Sculpt, l: Sculpt): ColliderSpec[] {
  const n = kitSeg(40, 20);
  const tilt = -0.47;
  s.cyl(0.55, 0.85, 0.19, 12, T.hullDark, { p: [0, 0.095, 0] });
  s.cyl(0.51, 0.42, 1.13, 12, T.brass, { p: [0, 0.75, 0] });
  s.push({ p: [0, 1.36, 0], r: [tilt, 0, 0] });
  l.push({ p: [0, 1.36, 0], r: [tilt, 0, 0] });
  s.box(2.3, 0.31, 1.85, T.hullDark);
  s.box(2.33, 0.085, 1.88, T.brass, { p: [0, 0.11, 0] });
  s.box(2.21, 0.075, 1.76, T.canvas, { p: [0, 0.17, 0] });
  s.cyl(0.801, 0.812, 0.09, n, T.glass, { p: [0.23, 0.24, 0] });
  s.cyl(0.772, 0.772, 0.042, n, C.trim, { p: [0.23, 0.302, 0] });
  for (const r of [0.35, 0.43, 0.45, 0.58, 0.68, 0.7]) s.torus(r, 0.008, 4, n, T.glass, { p: [0.23, 0.324, 0], r: [Math.PI / 2, 0, 0] });
  s.cyl(0.25, 0.25, 0.018, n, T.suit, { p: [0.23, 0.329, 0] });
  s.cyl(0.044, 0.044, 0.12, 8, C.hull, { p: [0.23, 0.37, 0] });
  s.cyl(0.14, 0.15, 0.27, 12, T.hullDark, { p: [-0.84, 0.34, 0.55] });
  s.beam([-0.94, 0.49, 0.76], [-0.52, 0.49, -0.29], 0.064, 0.064, C.trimLight);
  s.beam([-0.52, 0.49, -0.29], [-0.32, 0.41, -0.35], 0.085, 0.07, T.brass);
  s.box(0.16, 0.1, 0.105, T.glass, { p: [-0.31, 0.386, -0.35] });
  for (const z of [-0.61, -0.18]) s.cyl(0.087, 0.1, 0.09, 12, C.trim, { p: [-0.87, 0.25, z] });
  l.cyl(0.06, 0.06, 0.05, 8, C.hull, { p: [-0.87, 0.228, -0.389] });
  for (let i = 0; i < 7; i++) l.box(0.075, 0.042, 0.012, C.hull, { p: [-0.93 + i * 0.106, -0.04, -0.926] });
  s.pop();
  l.pop();
  return [
    { shape: 'cylinder', halfHeight: 0.61, radius: 0.52, at: [0, 0.63, 0] },
    { shape: 'box', half: [1.16, 0.24, 0.94], at: [0, 1.43, -0.04], rot: [tilt, 0, 0] },
  ];
}

function easel(s: Sculpt, l: Sculpt): ColliderSpec[] {
  for (const x of [-1, 1]) s.beam([x * 0.94, 0.04, -0.18], [x * 0.21, 3.11, 0.2], 0.13, 0.14, T.brass);
  s.beam([0, 0.04, 0.94], [0, 2.95, 0.21], 0.14, 0.12, T.hullDark);
  s.box(2.25, 0.14, 0.38, T.hullDark, { p: [0, 1, -0.3] });
  s.box(2.05, 1.61, 0.12, T.canvas, { p: [0, 1.87, -0.17] });
  // An original study of rings and wedges.
  s.cyl(0.47, 0.47, 0.032, 22, T.suit, { p: [0.44, 2.06, -0.24], r: [Math.PI / 2, 0, 0] });
  s.prism([[-0.91, 1.17], [0.9, 1.17], [-0.17, 2.47]], 0.025, T.glass, { p: [0, 0, -0.268] });
  l.torus(0.35, 0.026, 5, 22, C.hull, { p: [0.4, 2.03, -0.3] });
  for (let i = 0; i < 3; i++) {
    const x = 0.65 + i * 0.1;
    s.beam([0.77, 1.09, -0.39], [x, 1.59, -0.39], 0.047, 0.04, T.brass);
    s.cyl(0.018, 0.054, 0.15, 6, [C.teal, T.suit, C.violet][i], { p: [x, 1.64, -0.39] });
  }
  s.cyl(0.18, 0.145, 0.31, 12, T.glass, { p: [0.77, 1.225, -0.39] });
  s.ball(0.4, 15, 7, T.canvasShade, { p: [0.61, 0.82, -0.55], s: [1, 0.69, 0.16] });
  for (let i = 0; i < 4; i++) s.ball(0.063, 8, 5, [C.teal, T.suit, C.violet, T.glass][i], { p: [0.38 + i * 0.15, 0.83 + Math.sin(i) * 0.13, -0.605] });
  // Both slats turn around the hinge at the left edge of the slate.
  s.box(1.25, 0.8, 0.12, C.trim, { p: [-0.42, 1.48, -0.46] });
  for (const angle of [0, -0.28]) {
    s.push({ p: [0.19, angle ? 1.99 : 1.79, -0.54], r: [0, 0, angle] });
    s.box(1.24, 0.18, 0.078, C.trim, { p: [-0.61, 0, 0] });
    for (let i = 0; i < 4; i++) s.box(0.13, 0.186, 0.012, C.hull, { p: [-0.23 - i * 0.274, 0, -0.044], r: [0, 0, angle ? 0.45 : -0.45] });
    s.pop();
  }
  for (const y of [1.27, 1.5]) s.box(1.07, 0.026, 0.017, T.cream, { p: [-0.42, y, -0.523] });
  return [
    { shape: 'hull', points: [-0.98, 0.02, -0.25, 0.98, 0.02, -0.25, 0, 0.02, 1, 0.72, 1.08, -0.21, -0.72, 1.08, -0.21, 0, 2.9, 0.24] },
    { shape: 'box', half: [1.08, 0.87, 0.25], at: [0, 1.81, -0.31] },
  ];
}

export function createJupiterExhibit(ctx: GameContext, port: Port, boards: CardBoards) {
  return makeExhibit(ctx, port, boards, [
    { sound: 'turntable', card: 1, east: 19, south: 10, heading: 2.15, make: turntable },
    { sound: 'easel', card: 0, east: 27, south: 15.7, heading: 1.54, make: easel },
  ]);
}
