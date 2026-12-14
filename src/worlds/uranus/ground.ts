/**
 * The ground of Uranus: a disc of almost flat pale-cyan ice that ends in its own curve, with
 * three wide shallow dishes of blue ice. In the middle the Rink: a plain pressed glass-smooth,
 * large enough for the curling sheet.
 *
 * The whole open ground answers 'ice' to `surfaceAt`. What is rubber answers something else,
 * and that is how the pack knows where the tyres hold: the port's disc ('pad': the grip mat)
 * and the walkway from it to the push-off of the sheet ('road'). The palette's `road` is the
 * rubber's colour, so the terrain paints both dark against the ice.
 *
 * The brief asks for about 360 m square with a drivable radius of 155. The grid is 495 m, as
 * Mars: it was laid out for a rim wall, which needed 60.5 m beyond the radius. The world ends
 * in its own curve now, which needs less (worlds/check.ts); the grid is kept, so nothing
 * inside the radius moved.
 */
import type { FieldGroundDef, LandformDef } from '../../contract/ground';
import { circleOutline } from '../../contract/ground';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.uranus;

/** Radius of the Rink, the level disc of smooth ice round the centre. */
export const RINK_RADIUS = 62;

/** The three dishes: wide, shallow, floored with blue ice. */
export const DISHES = {
  northWest: { center: [CX - 95, CZ - 40], radius: 30 },
  northEast: { center: [CX + 90, CZ - 55], radius: 30 },
  east: { center: [CX + 100, CZ + 45], radius: 28 },
} as const;

export const LANDFORMS: readonly LandformDef[] = [
  // No `surface`: the Rink is ice like the open ground (openSurface).
  { kind: 'plain', id: 'rink', outline: circleOutline([CX, CZ], RINK_RADIUS, 32), offset: 0, bankRun: 5, tint: 'rink' },
  // Deep enough to read as hollows from the rover's seat (1.4 to 1.6 m did not), and still a slope of 0.14 at most.
  { kind: 'bowl', id: 'dish-north-west', center: DISHES.northWest.center, radius: DISHES.northWest.radius, floorRadius: 11, depth: 2.6, rings: 1, tint: 'dish' },
  { kind: 'bowl', id: 'dish-north-east', center: DISHES.northEast.center, radius: DISHES.northEast.radius, floorRadius: 11, depth: 2.6, rings: 1, tint: 'dish' },
  { kind: 'bowl', id: 'dish-east', center: DISHES.east.center, radius: DISHES.east.radius, floorRadius: 10, depth: 2.3, rings: 1, tint: 'dish' },
];

export const GROUND: FieldGroundDef = {
  surface: 'field',
  cells: 288,
  size: 495,
  rimFadeStart: 190,
  rimEnd: 211,
  // A curved horizon: past the radius the world is drawn falling away, and the ice itself is
  // level (contract/edge.ts).
  rim: { kind: 'curve', fall: 4 },
  paint: { peakHeight: 12, seed: 4415, strata: 0.1, tints: { rink: '#dcf8f6', dish: '#74c2d6' } },
  basins: [],
  landforms: LANDFORMS,
  craters: { count: 6, minRadius: 3, maxRadius: 7 },
  openSurface: 'ice',
  ground: {
    ground: '#b4e0de',
    groundDark: '#84bcc2',
    groundLight: '#e0f6f2',
    crater: '#74aeb8',
    // The rubber of the grip mat and of the walkway: the one dark thing on the ice.
    road: '#1c343c',
    rock: '#9cc8cc',
    rockDark: '#6fa0a8',
    peak: '#e0f6f2',
    // The sky's horizon: mint haze.
    horizon: '#bfe0d8',
  },
  // Ice spray.
  dust: '#e0f6f2',
  fallY: -20,
  recall: 'zone',
};
