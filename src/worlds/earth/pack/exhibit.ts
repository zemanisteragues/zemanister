/**
 * Home Shore's two training objects. The ball uses the very same panels as the one
 * on the pitch, here held on a cup. Across the gap a rack supports a plated dumbbell.
 */
import type { GameContext } from '../../../types';
import type { CardBoards, Port } from '../../../world/dress';
import { makeExhibit } from '../../../world/dress/exhibit';
import { KIT_COLORS as C, kitSeg, type ColliderSpec, type Sculpt } from '../../../world/props';
import { footballGeometry } from '../../../world/zones/stadium/ball';

function football(s: Sculpt, l: Sculpt): ColliderSpec[] {
  const n = kitSeg(24, 12);
  s.cyl(0.63, 0.76, 0.18, n, C.trim, { p: [0, 0.09, 0] });
  s.cyl(0.31, 0.55, 0.54, n, C.shade, { p: [0, 0.43, 0] });
  s.cyl(0.53, 0.31, 0.16, n, C.trim, { p: [0, 0.78, 0] });
  l.cyl(0.57, 0.56, 0.065, n, C.hull, { p: [0, 0.853, 0] });
  s.add(footballGeometry(0.94), null, { p: [0, 1.65, 0], r: [0.24, -0.25, 0.3] });
  return [
    { shape: 'cylinder', radius: 0.54, halfHeight: 0.43, at: [0, 0.45, 0] },
    { shape: 'ball', radius: 0.94, at: [0, 1.65, 0] },
  ];
}

function dumbbell(s: Sculpt, l: Sculpt): ColliderSpec[] {
  const n = kitSeg(24, 12);
  const shapes: ColliderSpec[] = [];
  for (const side of [-1, 1]) {
    const x = 0.77 * side;
    s.box(0.64, 0.15, 0.83, C.trim, { p: [x, 0.075, 0] });
    s.box(0.31, 0.57, 0.43, C.shade, { p: [x, 0.42, 0] });
    s.box(0.67, 0.17, 0.61, C.trim, { p: [x, 0.7, 0] });
    l.box(0.37, 0.052, 0.46, C.hull, { p: [x, 0.53, 0] });
    shapes.push({ shape: 'box', half: [0.21, 0.37, 0.27], at: [x, 0.39, 0] });
  }
  s.push({ p: [0, 1.33, 0], r: [0, 0, Math.PI / 2] });
  s.cyl(0.116, 0.116, 2.55, n, C.trimLight);
  for (let i = -5; i <= 5; i++) s.cyl(0.134, 0.134, 0.055, n, C.hull, { p: [0, i * 0.075, 0] });
  for (const side of [-1, 1]) {
    for (const [offset, radius, width, color] of [[0.54, 0.39, 0.14, C.orange], [0.75, 0.56, 0.25, C.trim], [0.99, 0.49, 0.18, C.trim], [1.14, 0.29, 0.1, C.orange]] as const) {
      s.cyl(radius, radius, width, n, color, { p: [0, offset * side, 0] });
    }
    s.torus(0.392, 0.021, 5, n, C.shade, { p: [0, 1.084 * side, 0], r: [Math.PI / 2, 0, 0] });
    shapes.push({ shape: 'cylinder', radius: 0.55, halfHeight: 0.32, at: [side * 0.81, 1.33, 0], rot: [0, 0, Math.PI / 2] });
  }
  s.pop();
  shapes.push({ shape: 'cylinder', radius: 0.13, halfHeight: 1.27, at: [0, 1.33, 0], rot: [0, 0, Math.PI / 2] });
  return shapes;
}

export function createEarthExhibit(ctx: GameContext, port: Port, boards: CardBoards) {
  return makeExhibit(ctx, port, boards, [
    { sound: 'football', card: 3, east: 19, south: 7, heading: 2.13, make: football },
    { sound: 'dumbbell', card: 3, east: 24.5, south: 13.6, heading: 1.37, make: dumbbell },
  ]);
}
