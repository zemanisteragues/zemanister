/**
 * Gale Pier's tilted globe. The grid and the pin stems share a spherical projection,
 * with the Indian Ocean facing the lane. The pin heads mark Mumbai, Bhutan and Singapore.
 */
import type { GameContext } from '../../../types';
import type { CardBoards, Port } from '../../../world/dress';
import { makeExhibit } from '../../../world/dress/exhibit';
import { KIT_COLORS as C, kitSeg, type ColliderSpec, type Sculpt } from '../../../world/props';
import { TONE as T } from './tones';

const RAD = Math.PI / 180;
function point(lon: number, lat: number, radius: number): [number, number, number] {
  const a = (lon - 86) * RAD, b = lat * RAD;
  return [-Math.sin(a) * Math.cos(b) * radius, Math.sin(b) * radius, -Math.cos(a) * Math.cos(b) * radius];
}

function globe(s: Sculpt, l: Sculpt): ColliderSpec[] {
  const n = kitSeg(36, 24);
  s.cyl(0.5, 0.76, 0.21, n, T.steel, { p: [0, 0.105, 0] });
  s.cyl(0.095, 0.26, 0.56, 12, T.ice, { p: [0, 0.46, 0] });
  const centre = { p: [0, 1.83, 0], r: [0, 0, 23.4 * RAD] } as const;
  s.push(centre);
  l.push(centre);
  s.torus(1.21, 0.052, 7, n, T.amber);
  s.cyl(0.046, 0.046, 2.64, 8, T.ice);
  s.ball(1, n, n / 2, T.steel);
  for (let i = 0; i < 6; i++) s.torus(1, 0.011, 4, n, T.blue, { r: [0, i * Math.PI / 6, 0] });
  for (let i = -2; i <= 2; i++) {
    const a = i * Math.PI / 6;
    s.torus(Math.cos(a), 0.011, 4, n, T.blue, { p: [0, Math.sin(a), 0], r: [Math.PI / 2, 0, 0] });
  }
  // Low relief land masses, built from short rows of coloured facets.
  for (const [lon, lat, w, h] of [[73, 51, 79, 23], [112, 32, 16, 13], [78, 25, 12, 17], [102, 17, 7, 13], [46, 24, 13, 11], [18, 17, 33, 20], [25, -8, 18, 27], [133, -25, 20, 13], [117, -4, 19, 4], [-108, 50, 48, 23], [-92, 26, 13, 16], [-60, -13, 21, 25], [-68, -34, 9, 20]]) {
    for (let j = -h; j < h; j += 5) {
      const top = Math.min(h, j + 5);
      const width = (y: number) => w * Math.sqrt(Math.max(0, 1 - (y / h) ** 2));
      const cols = Math.ceil(w / 4);
      for (let i = -cols; i < cols; i++) {
        const at = (x: number, y: number) => point(lon + x * width(y) / cols, lat + y, 1.017);
        s.quad(at(i, j), at(i + 1, j), at(i + 1, top), at(i, top), T.frost);
      }
    }
  }
  for (const [lon, lat] of [[72.9, 19.1], [90.4, 27.5], [103.8, 1.35]]) {
    const tip = point(lon, lat, 1.29);
    s.beam(point(lon, lat, 1), tip, 0.04, 0.04, T.white);
    s.ball(0.108, 12, 8, T.flag, { p: tip });
    l.ball(0.051, 8, 5, C.hull, { p: point(lon, lat, 1.38) });
  }
  s.pop();
  l.pop();
  return [
    { shape: 'cylinder', radius: 0.63, halfHeight: 0.1, at: [0, 0.12, 0] },
    { shape: 'cylinder', radius: 0.2, halfHeight: 0.33, at: [0, 0.5, 0] },
    { shape: 'ball', radius: 1, at: [0, 1.83, 0] },
    { shape: 'cylinder', radius: 1.25, halfHeight: 0.055, at: [0, 1.83, 0], rot: [Math.PI / 2, 0, 0] },
  ];
}

export function createNeptuneExhibit(ctx: GameContext, port: Port, boards: CardBoards) {
  return makeExhibit(ctx, port, boards, [{ sound: 'globe', card: 2, east: 21, south: 10, heading: 1.89, make: globe }]);
}
