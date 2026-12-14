/**
 * Mercury's ground: a disc of dark, cratered rock that ends in its own curve, with a central
 * massif (it carries the Gnomon; a rover with speed runs some way up it), three low wrinkle
 * scarps crossing the Rim Run as crests to fly off, one cold-trap bowl, and the night side:
 * the half of the world west of the dawn line, which runs north and south through the Gnomon
 * and the station.
 *
 * The brief asks for a 413 m square with a drivable radius of 160. The grid is the next size
 * up (495 m, as Mars): it was laid out for a rim wall, which needed 60.5 m beyond the radius.
 * The world ends in its own curve now, which needs 40 m of level ground out there and the far
 * side drawn 48 m out (worlds/check.ts); the grid is kept, so nothing inside the radius moved.
 */
import type { FieldGroundDef, LandformDef } from '../../contract/ground';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.mercury;

/** A point at `radius` metres from the centre on `bearing` (degrees clockwise from north). */
function polar(bearing: number, radius: number): [number, number] {
  const turn = (bearing * Math.PI) / 180;
  return [CX + Math.sin(turn) * radius, CZ - Math.cos(turn) * radius];
}

/** A wrinkle scarp lying radially across the Rim Run on `bearing`. Its high side faces a rover lapping clockwise. */
function wrinkle(id: string, bearing: number): LandformDef {
  return {
    kind: 'scarp',
    id,
    points: [polar(bearing, 104), polar(bearing, 158)],
    height: 2.2,
    faceRun: 3,
    top: 4,
    backRun: 26,
    ends: 14,
    // None: the Rim Run is graded over each as a crest, which a rover on boost leaves the ground on.
    ramps: [],
  };
}

/** The cold trap, north-north-east of the massif: the pack lays the ice on its floor. */
export const COLD_TRAP = { center: polar(20, 92), radius: 22, floorRadius: 9 } as const;

export const LANDFORMS: readonly LandformDef[] = [
  { kind: 'massif', id: 'gnomon-massif', center: [CX, CZ], radius: 42, height: 26, ridges: 0.8 },
  wrinkle('wrinkle-east', 60),
  wrinkle('wrinkle-south-west', 225),
  wrinkle('wrinkle-north-west', 310),
  // The cold trap: a bowl whose floor never sees the light (the pack lays the blue ice in it).
  { kind: 'bowl', id: 'cold-trap', center: COLD_TRAP.center, radius: COLD_TRAP.radius, floorRadius: COLD_TRAP.floorRadius, depth: 3.5, tint: 'ice' },
  // The night side: everything west of the dawn line. Paint only; the plants read it too.
  { kind: 'shade', id: 'night-side', center: [CX, CZ], bearing: 270, blend: 10, strength: 0.9 },
];

export const GROUND: FieldGroundDef = {
  surface: 'field',
  cells: 288,
  size: 495,
  rimFadeStart: 195,
  rimEnd: 216,
  rim: { kind: 'curve', fall: 4 },
  // 'ice' is the cold trap's floor. (The brief's pale rays on some craters are not in the contract.)
  paint: { peakHeight: 22, seed: 1088, strata: 0.15, tints: { ice: '#9fd0ff' } },
  basins: [],
  landforms: LANDFORMS,
  // 200 are tried; the dial, the rays and the places leave room for about 34.
  // `fresh`: meteors dig this ground (./showers.ts), and its newest six bowls are kept between visits.
  craters: { count: 200, minRadius: 2.6, maxRadius: 10, fresh: { keep: 6 } },
  ground: {
    ground: '#6b645c',
    groundDark: '#48433d',
    groundLight: '#8c8378',
    crater: '#3a3632',
    road: '#a59a8a',
    rock: '#5a544c',
    rockDark: '#3a3632',
    peak: '#9a8f80',
    // The sky's horizon: almost black, a little warm.
    horizon: '#16120e',
  },
  dust: '#8c8378',
  fallY: -20,
  recall: 'zone',
};
