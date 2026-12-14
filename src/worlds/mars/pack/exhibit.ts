/**
 * An acoustic guitar on the open side of the habitat. The two bouts and their waist
 * are one extruded outline, with a bound soundboard, sound hole and six strings on top.
 */
import type { GameContext } from '../../../types';
import type { CardBoards } from '../../../world/dress';
import { makeExhibit } from '../../../world/dress/exhibit';
import { KIT as C, PAD, blockedBy } from '../../../world/mars/base/layout';
import { kitSeg, type ColliderSpec, type Sculpt } from '../../../world/props';

function guitar(s: Sculpt, l: Sculpt): ColliderSpec[] {
  const n = kitSeg(28, 16);
  // The stand holds the lower bout between two padded arms.
  s.cyl(0.72, 0.86, 0.17, n, C.dark, { p: [0, 0.085, 0] });
  l.cyl(0.76, 0.77, 0.045, n, C.white, { p: [0, 0.145, 0] });
  s.beam([0, 0.13, 0.38], [0, 2.49, 0.32], 0.12, 0.1, C.dark);
  for (const x of [-0.39, 0.39]) {
    s.beam([x * 0.54, 0.12, 0], [x, 0.47, 0], 0.11, 0.14, C.darkLight);
    s.box(0.13, 0.105, 0.66, C.dark, { p: [x, 0.44, 0] });
    s.box(0.13, 0.16, 0.1, C.dark, { p: [x, 0.51, -0.3] });
  }
  const side: [number, number][] = [[0.29, 0.39], [0.52, 0.5], [0.67, 0.69], [0.72, 0.9], [0.69, 1.08], [0.59, 1.23], [0.47, 1.37], [0.44, 1.49], [0.49, 1.62], [0.55, 1.78], [0.53, 1.94], [0.44, 2.08], [0.28, 2.17]];
  const outline: [number, number][] = [[0, 0.35], ...side, [0, 2.2], ...side.reverse().map(([x, y]): [number, number] => [-x, y])];
  s.prism(outline, 0.43, C.darkLight);
  s.prism(outline, 0.03, C.white, { p: [0, 0, -0.225] });
  s.prism(outline, 0.022, C.amber, { p: [0, 0.04, -0.246], s: [0.945, 0.966, 1] });
  s.cyl(0.217, 0.217, 0.012, n, C.dark, { p: [0, 1.41, -0.26], r: [Math.PI / 2, 0, 0] });
  s.torus(0.255, 0.015, 5, n, C.darkLight, { p: [0, 1.41, -0.261] });
  l.torus(0.232, 0.009, 4, n, C.white, { p: [0, 1.41, -0.264] });
  s.box(0.56, 0.122, 0.05, C.dark, { p: [0, 0.91, -0.273] });
  s.box(0.23, 1.78, 0.18, C.dark, { p: [0, 2.63, -0.192] });
  s.prism([[-0.125, 3.43], [0.125, 3.43], [0.18, 3.93], [0.11, 4.02], [-0.11, 4.02], [-0.18, 3.93]], 0.158, C.darkLight, { p: [0, 0, -0.19] });
  for (let i = 0; i <= 14; i++) s.box(0.236, 0.015, 0.014, C.steel, { p: [0, 3.44 - 3 * (1 - 2 ** (-i / 12)), -0.284] });
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.034;
    const y = 3.58 + (i % 3) * 0.14;
    s.beam([x * 1.7, 0.92, -0.301], [x, 3.44, -0.3], 0.009, 0.009, C.white);
    s.beam([x, 3.44, -0.3], [Math.sign(x) * 0.1, y, -0.29], 0.01, 0.01, C.white);
    s.box(0.14, 0.038, 0.048, C.steel, { p: [Math.sign(x) * 0.18, y, -0.2] });
    s.box(0.065, 0.09, 0.094, C.white, { p: [Math.sign(x) * 0.251, y, -0.2] });
  }
  return [
    { shape: 'cylinder', radius: 0.81, halfHeight: 0.075, at: [0, 0.095, 0] },
    { shape: 'box', half: [0.67, 0.5, 0.26], at: [0, 0.9, 0] },
    { shape: 'box', half: [0.51, 0.38, 0.23], at: [0, 1.76, 0] },
    { shape: 'box', half: [0.13, 0.92, 0.105], at: [0, 3.07, -0.19] },
    { shape: 'box', half: [0.07, 1.16, 0.06], at: [0, 1.33, 0.35] },
  ];
}

export function createMarsExhibit(ctx: GameContext, boards: CardBoards) {
  return makeExhibit(ctx, { world: 'mars', pad: PAD, blocked: blockedBy }, boards, [
    { sound: 'guitar', card: 1, east: -18.3, south: 12.5, heading: -1.66, make: guitar },
  ]);
}
