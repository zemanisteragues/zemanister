/**
 * The ground of Earth: an island with a 'shore' rim instead of a wall. A green island about
 * 260 m across with a beach all round, a level meadow in the middle and one hill with a ramp
 * up to a lookout (the lighthouse stands on it). The sea is one swimmable, ring-shaped water
 * body the pack adds (inner radius at the top of the beach, level `SEA_LEVEL`); out at the
 * world's radius a current carries the rover back to the beach, which is the pack's rule.
 *
 * No craters: the sea level must stay below every inland hollow. The lagoon in the brief is
 * left out (it is on the cut list).
 */
import type { FieldGroundDef, LandformDef } from '../../contract/ground';
import { circleOutline } from '../../contract/ground';
import { CENTERS } from '../layout';
import { PITCH_SAND } from './pitch';

const [CX, CZ] = CENTERS.earth;

/** Mean distance of the waterline from the centre, and the still sea level. */
export const COAST = 130;
export const SEA_LEVEL = -0.6;

export const LANDFORMS: readonly LandformDef[] = [
  // The meadow: pressed level, where the sheep graze.
  { kind: 'plain', id: 'meadow', outline: circleOutline([CX, CZ - 25], 38, 24), offset: 0, bankRun: 6, tint: 'grass' },
  // The lighthouse hill: a small level top with gentle sides and one ramp down to the south
  // (slope 0.32). The ramp's foot lies outside the meadow, so the track up never crosses it.
  { kind: 'mesa', id: 'lighthouse-hill', center: [CX + 60, CZ - 50], topRadius: 12, height: 9, cliffRun: 14, ramp: { bearing: 190, length: 28, width: 8 } },
  // The five-a-side pitch east of the port (pitch.ts): a rectangle pressed level and laid with
  // sand, which is sand to the wheels as well (the pack's drag and dust, as on the beach).
  { kind: 'plain', id: 'fives-pitch', outline: PITCH_SAND, offset: 0, bankRun: 4, tint: 'sand', surface: 'sand' },
];

export const GROUND: FieldGroundDef = {
  surface: 'field',
  cells: 288,
  size: 495,
  // The sea bed runs level to these distances, then fades out at the edge of the grid.
  rimFadeStart: 226,
  rimEnd: 247,
  rim: { kind: 'shore', level: SEA_LEVEL, coast: COAST, wander: 10, beachRun: 14, bedRun: 30, depth: 5 },
  paint: { peakHeight: 14, seed: 3301, strata: 0.2, tints: { grass: '#6aa554', sand: '#e6d3a0' } },
  basins: [],
  landforms: LANDFORMS,
  craters: { count: 0, minRadius: 3, maxRadius: 6, within: COAST - 30 },
  ground: {
    ground: '#5f9a4e',
    groundDark: '#3f7438',
    groundLight: '#86bd68',
    crater: '#4a7a3c',
    road: '#c8b88a',
    rock: '#8a8a80',
    rockDark: '#5c5c58',
    peak: '#d0d0c8',
    // The sky's horizon: pale blue haze over the sea.
    horizon: '#b4d6e0',
    sand: '#e6d3a0',
    bed: '#3a7a8a',
  },
  dust: '#c8b88a',
  fallY: -20,
  recall: 'zone',
};
