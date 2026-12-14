/**
 * Dawnline's video camera. Three telescoping legs meet a pan head under the recorder.
 * The separate lens barrel, eyepiece, fold-out finder and tally light face the lane.
 */
import type { GameContext } from '../../../types';
import type { CardBoards, Port } from '../../../world/dress';
import { makeExhibit } from '../../../world/dress/exhibit';
import { KIT_COLORS as C, kitSeg, type ColliderSpec, type Sculpt } from '../../../world/props';
import { AMBER } from './layout';

function camera(s: Sculpt, l: Sculpt): ColliderSpec[] {
  const n = kitSeg(24, 12);
  const legs: number[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + 0.25;
    const x = Math.sin(a), z = Math.cos(a);
    s.cyl(0.085, 0.13, 0.12, 8, C.trim, { p: [x, 0.06, z] });
    s.beam([x, 0.09, z], [x * 0.5, 1.16, z * 0.5], 0.08, 0.08, C.trimLight);
    s.beam([x * 0.61, 0.93, z * 0.61], [x * 0.12, 1.97, z * 0.12], 0.135, 0.135, C.trim);
    s.beam([x * 0.59, 0.96, z * 0.59], [x * 0.54, 1.06, z * 0.54], 0.152, 0.152, AMBER);
    s.beam([x * 0.69, 0.75, z * 0.69], [0, 1, 0], 0.052, 0.052, C.trim);
    legs.push(x * 1.08, 0.02, z * 1.08, x * 0.22, 1.96, z * 0.22);
  }
  s.cyl(0.105, 0.07, 1.15, 8, C.trim, { p: [0, 1.42, 0] });
  s.cyl(0.32, 0.26, 0.24, n, C.trimLight, { p: [0, 1.99, 0] });
  l.cyl(0.323, 0.323, 0.047, n, C.hull, { p: [0, 2.05, 0] });
  s.box(0.94, 0.84, 1.22, C.trim, { p: [0, 2.52, 0.12] });
  s.box(0.98, 0.64, 0.83, C.shade, { p: [0, 2.56, 0.07] });
  s.box(0.81, 0.65, 0.26, C.trimLight, { p: [0, 2.49, 0.8] });
  // Grooved focus ring, sun hood, recessed glass and a glint on the front element.
  for (const [z, r, h, c] of [[-0.57, 0.37, 0.19, C.trimLight], [-0.77, 0.41, 0.23, C.trim], [-0.89, 0.413, 0.05, AMBER], [-0.99, 0.44, 0.16, C.trim], [-1.08, 0.36, 0.036, C.glass]] as const) {
    s.cyl(r, r, h, n, c, { p: [0, 2.52, z], r: [Math.PI / 2, 0, 0] });
  }
  s.torus(0.288, 0.022, 5, n, C.trimLight, { p: [0, 2.52, -1.1] });
  s.ball(0.245, n, 8, C.glass, { p: [0, 2.52, -1.098], s: [1, 1, 0.24] });
  l.ball(0.058, 8, 5, C.hull, { p: [0.1, 2.63, -1.146] });
  for (const z of [-0.24, 0.45]) s.box(0.17, 0.23, 0.15, C.trim, { p: [0, 3.04, z] });
  s.box(0.21, 0.13, 0.92, C.trim, { p: [0, 3.18, 0.12] });
  s.box(0.37, 0.26, 0.48, C.trim, { p: [0, 3.13, 0.73] });
  s.box(0.71, 0.48, 0.11, C.trim, { p: [0.812, 2.55, -0.18] });
  s.box(0.6, 0.37, 0.12, C.glass, { p: [0.812, 2.55, -0.18] });
  l.box(0.21, 0.028, 0.012, C.hull, { p: [0.935, 2.68, -0.243] });
  l.box(0.15, 0.09, 0.09, C.hull, { p: [0.31, 2.98, -0.45] });
  return [
    { shape: 'hull', points: legs },
    { shape: 'box', half: [0.49, 0.45, 0.71], at: [0, 2.51, 0.22] },
    { shape: 'cylinder', radius: 0.43, halfHeight: 0.32, at: [0, 2.52, -0.8], rot: [Math.PI / 2, 0, 0] },
    { shape: 'box', half: [0.35, 0.24, 0.06], at: [0.812, 2.55, -0.18] },
  ];
}

export function createMercuryExhibit(ctx: GameContext, port: Port, boards: CardBoards) {
  return makeExhibit(ctx, port, boards, [{ sound: 'camera', card: 4, east: 21, south: 10, heading: 2.18, make: camera }], AMBER);
}
