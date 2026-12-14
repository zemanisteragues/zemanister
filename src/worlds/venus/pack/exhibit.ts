/**
 * A short length of swimming lane at Cinder Rest. The rope sags between the two
 * cleats, with fluted floats in the station's orange and cream on each section.
 */
import type { GameContext } from '../../../types';
import type { CardBoards, Port } from '../../../world/dress';
import { makeExhibit } from '../../../world/dress/exhibit';
import { KIT_COLORS as C, kitSeg, type ColliderSpec, type Sculpt } from '../../../world/props';
import { TONE } from './layout';

function lane(s: Sculpt, l: Sculpt): ColliderSpec[] {
  const shapes: ColliderSpec[] = [];
  const n = kitSeg(16, 8);
  for (const x of [-1.07, 1.07]) {
    s.cyl(0.17, 0.24, 0.22, n, C.trim, { p: [x, 0.11, 0] });
    s.cyl(0.094, 0.13, 1.5, n, TONE.cream, { p: [x, 0.96, 0] });
    s.cyl(0.145, 0.145, 0.2, n, TONE.basaltLight, { p: [x, 1.44, 0] });
    l.cyl(0.123, 0.123, 0.11, n, C.hull, { p: [x, 1.69, 0] });
    shapes.push({ shape: 'cylinder', radius: 0.135, halfHeight: 0.85, at: [x, 0.87, 0] });
  }
  const y = (x: number) => 1.15 + x * x * 0.25;
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.212;
    const color = i % 2 ? TONE.cream : TONE.signal;
    s.push({ p: [x, y(x), 0], r: [0, 0, Math.atan(x / 2) - Math.PI / 2] });
    s.cyl(0.029, 0.029, 0.27, 6, C.trim);
    s.cyl(0.14, 0.14, 0.17, n, color);
    for (const h of [-0.065, 0, 0.065]) s.cyl(0.197, 0.197, 0.029, n, color, { p: [0, h, 0] });
    s.pop();
  }
  for (const side of [-1, 1]) {
    s.beam([side * 0.86, y(0.86), 0], [side * 1.07, 1.44, 0], 0.05, 0.05, C.trim);
    shapes.push({ shape: 'box', half: [0.51, 0.18, 0.18], at: [side * 0.49, 1.23, 0], rot: [0, 0, side * 0.22] });
    // Two little waves on the blocks under the line.
    for (let i = 0; i < 6; i++) {
      const h = 0.21 + side * 0.09;
      l.beam([-0.84 + i * 0.28, h + (i % 2) * 0.1, -0.08], [-0.56 + i * 0.28, h + (1 - i % 2) * 0.1, -0.08], 0.035, 0.035, C.hull);
    }
  }
  s.box(1.94, 0.46, 0.15, C.glass, { p: [0, 0.25, 0] });
  shapes.push({ shape: 'box', half: [0.97, 0.23, 0.075], at: [0, 0.25, 0] });
  return shapes;
}

export function createVenusExhibit(ctx: GameContext, port: Port, boards: CardBoards) {
  return makeExhibit(ctx, port, boards, [{ sound: 'buoys', card: 1, east: 21, south: 10, heading: 1.74, make: lane }]);
}
