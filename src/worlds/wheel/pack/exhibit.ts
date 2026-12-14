/**
 * At the Roundhouse a continuous band runs through four repeating sets of inlaid
 * chevrons, one for each card. Short box colliders follow the rim around its opening.
 */
import type { GameContext } from '../../../types';
import type { CardBoards, Port } from '../../../world/dress';
import { makeExhibit } from '../../../world/dress/exhibit';
import { KIT_COLORS as C, kitSeg, type ColliderSpec, type Sculpt } from '../../../world/props';
import { LIGHT } from './layout';

function loop(s: Sculpt, l: Sculpt): ColliderSpec[] {
  const n = kitSeg(48, 24);
  const shapes: ColliderSpec[] = [{ shape: 'box', half: [0.75, 0.23, 0.4], at: [0, 0.25, 0] }];
  s.box(1.63, 0.18, 0.9, C.trim, { p: [0, 0.09, 0] });
  s.box(1.25, 0.36, 0.66, C.hull, { p: [0, 0.33, 0] });
  s.torus(1.15, 0.21, 10, n, C.trimLight, { p: [0, 1.73, 0] });
  for (const z of [-0.136, 0.136]) s.torus(1.21, 0.081, 7, n, LIGHT, { p: [0, 1.73, z] });
  l.torus(1, 0.038, 6, n, C.hull, { p: [0, 1.73, -0.14] });
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    const x = -Math.sin(a) * 1.15, y = 1.73 + Math.cos(a) * 1.15;
    shapes.push({ shape: 'box', half: [0.23, 0.21, 0.21], at: [x, y, 0], rot: [0, 0, a] });
    if (i % 4 !== 2) continue;
    s.box(0.66, 0.47, 0.5, C.trim, { p: [x, y, 0], r: [0, 0, a] });
    l.push({ p: [x, y, -0.26], r: [0, 0, a] });
    for (const offset of [-0.19, 0, 0.19]) {
      for (const side of [-1, 1]) l.beam([offset - 0.052, 0.13 * side, 0], [offset + 0.05, 0, 0], 0.048, 0.032, C.hull);
    }
    l.pop();
  }
  return shapes;
}

export function createWheelExhibit(ctx: GameContext, port: Port, boards: CardBoards) {
  return makeExhibit(ctx, port, boards, [{ sound: 'loop', card: 0, east: 20, south: 10, heading: 2.09, make: loop }]);
}
