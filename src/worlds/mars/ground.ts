/**
 * The ground of Mars: a disc of rust-red plain that ends in its own curve, on a grid 495 m
 * square, cut by a canyon, with a mesa, a dune sea and a dry river bed. Moved here from config
 * (the grid, the landforms, the crater field, the palette) and from the terrain's own tables
 * (the rim's style, the paint's look).
 */
import type { FieldGroundDef, LandformDef } from '../../contract/ground';
import { PALETTE } from '../palette';
import { MARS_X } from './places';

export const MARS_LANDFORMS: readonly LandformDef[] = [
  { kind: 'canyon', id: 'split-canyon', road: 'canyon-run', from: 1, to: 6, floorWidth: 14, depth: 11, wallRun: 5, mouth: 42 },
  {
    kind: 'mesa',
    id: 'high-table',
    center: [MARS_X + 105, -55],
    topRadius: 30,
    height: 15,
    cliffRun: 4,
    // Due south, down to High Table's disc: a 0.34 slope the rover climbs at any speed.
    ramp: { bearing: 180, length: 44, width: 18 },
  },
  { kind: 'dunes', id: 'dune-sea', center: [MARS_X + 118, 118], radius: 62, wavelength: 26, height: 2 },
  { kind: 'channel', id: 'dry-run', points: [[MARS_X - 150, 70], [MARS_X - 105, 100], [MARS_X - 70, 150]], floorWidth: 8, depth: 1.5, bankRun: 4.5 },
];

export const GROUND: FieldGroundDef = {
  surface: 'field',
  // The moon's 1.72 m cell, so every margin the terrain was tuned with still holds.
  cells: 288,
  size: 495,
  rimFadeStart: 222,
  rimEnd: 243,
  // A curved horizon: past the radius the world is drawn falling away, and the ground itself
  // is level (contract/edge.ts).
  rim: { kind: 'curve', fall: 4 },
  paint: { peakHeight: 20, seed: 5309, strata: 0.3 },
  basins: [],
  landforms: MARS_LANDFORMS,
  craters: { count: 34, minRadius: 3, maxRadius: 11 },
  ground: {
    ground: '#b4674a',
    groundDark: '#8a4a36',
    groundLight: '#d08a64',
    crater: '#7a4030',
    road: '#dba780',
    rock: '#8f5038',
    rockDark: '#6a3828',
    peak: '#b87452',
    horizon: '#d9b38f',
    sand: PALETTE.sand,
    bed: '#c9a488',
  },
  dust: '#d89a72',
  // The rover's own fall floor until now (TUNING.fallY). The canyon's floor is at -11.
  fallY: -20,
  recall: 'zone',
};
