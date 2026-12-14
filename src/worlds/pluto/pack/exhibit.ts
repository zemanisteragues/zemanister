/**
 * A pot and a portable walking light at Far Post. Each sword-shaped leaf has a
 * different tilt, a pale edge and transverse markings. A smaller shoot is just
 * clearing the rim. The lantern uses the warm light of the post house.
 */
import type { GameContext } from '../../../types';
import type { CardBoards, Port } from '../../../world/dress';
import { makeExhibit } from '../../../world/dress/exhibit';
import { KIT_COLORS as C, kitSeg, type ColliderSpec, type Sculpt } from '../../../world/props';
import { FROST, ICE, ICE_DEEP, IRON, TIMBER, WARM, WOOL } from './tones';

function plant(s: Sculpt, l: Sculpt): ColliderSpec[] {
  const n = kitSeg(24, 12);
  s.cyl(0.57, 0.44, 0.79, n, WOOL, { p: [0, 0.395, 0] });
  s.cyl(0.604, 0.604, 0.17, n, FROST, { p: [0, 0.78, 0] });
  s.cyl(0.52, 0.52, 0.09, n, TIMBER, { p: [0, 0.846, 0] });
  l.cyl(0.552, 0.549, 0.032, n, FROST, { p: [0, 0.655, 0] });
  const blade: [number, number][] = [[-0.048, 0], [0.048, 0], [0.15, 0.46], [0.103, 0.8], [0, 1], [-0.104, 0.74], [-0.148, 0.34]];
  for (const [x, z, height, lean, twist] of [[0, 0.18, 2.49, 0.04, -0.13], [-0.2, 0.19, 2.1, 0.22, 0.48], [0.25, 0.08, 1.97, -0.32, -0.35], [-0.32, 0, 1.42, 0.47, -0.22], [0.22, -0.17, 1.43, -0.14, 0.22], [-0.13, -0.24, 1.75, 0.13, -0.42], [0, -0.34, 0.67, -0.18, 0.18]]) {
    s.push({ p: [x, 0.84, z], r: [0, twist, lean], s: [height < 1 ? 0.68 : 1, height, 1] });
    s.prism(blade, 0.044, WARM);
    s.prism(blade, 0.054, C.teal, { p: [0, 0.022, 0], s: [0.76, 0.934, 1] });
    for (let i = 0; i < 6; i++) {
      const width = 0.062 + 0.032 * Math.sin(i * 0.61);
      const h = 0.2 + 0.109 * i;
      s.prism([[-width, h], [width, h + 0.04], [width, h + 0.058], [-width, h + 0.032]], 0.06, height < 1 ? ICE : C.glass);
    }
    s.pop();
  }
  return [
    { shape: 'cylinder', radius: 0.56, halfHeight: 0.42, at: [0, 0.44, 0] },
    { shape: 'box', half: [0.44, 0.79, 0.27], at: [0, 1.62, 0] },
  ];
}

function lantern(s: Sculpt, l: Sculpt): ColliderSpec[] {
  const n = kitSeg(20, 12);
  s.cyl(0.55, 0.68, 0.26, n, IRON, { p: [0, 0.13, 0] });
  s.cyl(0.63, 0.55, 0.15, n, WOOL, { p: [0, 0.325, 0] });
  s.cyl(0.49, 0.56, 0.13, n, ICE_DEEP, { p: [0, 0.465, 0] });
  l.cyl(0.35, 0.405, 1.01, 12, FROST, { p: [0, 1.02, 0] });
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) * Math.PI / 3;
    s.box(0.055, 1.16, 0.058, IRON, { p: [0.475 * Math.sin(a), 1.02, 0.475 * Math.cos(a)] });
  }
  for (const y of [0.7, 1.36]) s.torus(0.467, 0.023, 4, n, IRON, { p: [0, y, 0], r: [Math.PI / 2, 0, 0] });
  s.cyl(0.27, 0.69, 0.28, n, WOOL, { p: [0, 1.65, 0] });
  s.cyl(0.24, 0.27, 0.13, n, IRON, { p: [0, 1.855, 0] });
  s.torus(0.572, 0.048, 6, n, ICE, { p: [0, 1.95, 0] });
  for (const side of [-1, 1]) s.box(0.19, 0.16, 0.17, IRON, { p: [side * 0.46, 1.59, 0] });
  s.box(0.18, 0.15, 0.14, WARM, { p: [0, 0.253, -0.598] });
  return [
    { shape: 'cylinder', radius: 0.6, halfHeight: 0.24, at: [0, 0.26, 0] },
    { shape: 'cylinder', radius: 0.49, halfHeight: 0.55, at: [0, 1.05, 0] },
    { shape: 'cylinder', radius: 0.59, halfHeight: 0.14, at: [0, 1.65, 0] },
  ];
}

export function createPlutoExhibit(ctx: GameContext, port: Port, boards: CardBoards) {
  return makeExhibit(ctx, port, boards, [
    { sound: 'plant', card: 5, east: 19.7, south: 4.2, heading: 2.19, make: plant },
    { sound: 'lantern', card: 1, east: 22, south: 12.9, heading: 1.29, make: lantern },
  ], WARM);
}
