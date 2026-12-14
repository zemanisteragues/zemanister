/**
 * The ground of Ceres: a small grey world of soft swells and shallow craters, with pale salt
 * flats (the bright spots seen from space) where the exhibits stand. It ends in its own curve.
 */
import type { FieldGroundDef, LandformDef } from '../../contract/ground';

export const LANDFORMS: readonly LandformDef[] = [];

export const GROUND: FieldGroundDef = {
  surface: 'field',
  // 330 m: holds the 110 m radius and the level ground the world is driven round on beyond it
  // (worlds/check.ts: 40 m solid, the far side drawn 48 m out; the grid ends 55 m out).
  cells: 192,
  size: 330,
  rimFadeStart: 142,
  rimEnd: 162,
  rim: { kind: 'curve', fall: 4 },
  paint: { peakHeight: 20, seed: 2718, strata: 0, tints: { salt: '#eef4fa' } },
  basins: [],
  landforms: LANDFORMS,
  craters: { count: 14, minRadius: 3, maxRadius: 8 },
  ground: {
    ground: '#7d7f88',
    groundDark: '#565862',
    groundLight: '#a6a9b3',
    crater: '#484a54',
    road: '#d5dde6',
    rock: '#8e939e',
    rockDark: '#5a5f6b',
    peak: '#e6eef6',
    horizon: '#0b1220',
  },
  // Salt.
  dust: '#e6eef6',
  fallY: -20,
  recall: 'zone',
};
