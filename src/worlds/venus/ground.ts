/**
 * The ground of Venus: a disc of dark rolling basalt that ends in its own curve, with few
 * craters, one volcano in the north with two glowing channels running down from it, and a
 * broad bowl beside the station that the pack fills with lava (a water body with a lava look
 * that is not swimmable; the rule for what goes into it is the pack's: pack/lava.ts). The pack
 * also fills the floor of the volcano's crater with a pond of the same.
 *
 * The brief asks for about 400 m square with a drivable radius of 165. The grid is 495 m, as
 * Mars: it was laid out for a rim wall, which needed 60.5 m beyond the radius. The world ends
 * in its own curve now, which needs less (worlds/check.ts); the grid is kept, so nothing
 * inside the radius moved. The lake is a 'bowl' landform, not a basin: a basin must lie
 * inside a zone disc, and this lake is about 86 m across.
 *
 * THE EAST CHANNEL runs from the cone to the lake along the grid's diagonal, the one way the
 * grid cannot draw a bank, so the terrain lays it as a staircase of short legs: a ragged
 * fissure. Its floor is kept narrow (3 m) so that the fissure reads as a crack and a hop
 * clears it anywhere. The west channel runs clear of the diagonal and is a smooth bed.
 */
import type { FieldGroundDef, LandformDef } from '../../contract/ground';
import { CENTERS } from '../layout';

const [CX, CZ] = CENTERS.venus;

/**
 * The bowl the lava lake lies in: its centre, the radius of its rim, and the level the pack
 * fills it to. The shore (where the bowl's slope crosses the level) lies 41.75 to 42.75 m from
 * the centre. Where 'lava-run' enters, the rim stands only 12 cm above the level, so the pack
 * pours the body 4 m wider than the rim. The bed's `surfaceAt` is 'regolith': whatever must
 * keep off the lava asks `ctx.water.bodyAt`.
 */
export const LAVA_LAKE = { center: [CX + 85, CZ + 55] as const, radius: 48, level: -1.2 } as const;

export const LANDFORMS: readonly LandformDef[] = [
  // Flank slope 18 / (70 - 18) = 0.35: drivable all the way up to the lip. Crater wall 5 / (18 - 6) = 0.42:
  // under the 0.5 above which a wall needs the terrain's fold to come out clean.
  { kind: 'volcano', id: 'cinder-cone', center: [CX - 20, CZ - 85], radius: 70, height: 18, craterRadius: 18, craterDepth: 5, floorRadius: 6, tint: 'basalt' },
  // Down the south-east flank and into the lake.
  { kind: 'channel', id: 'lava-run', points: [[CX + 2, CZ - 45], [CX + 35, CZ - 5], [CX + 72, CZ + 42]], floorWidth: 3, depth: 1.2, bankRun: 3, glow: true, tint: 'lava' },
  // Down the south-west flank, dying out on the plain.
  { kind: 'channel', id: 'lava-west', points: [[CX - 50, CZ - 35], [CX - 80, CZ + 10], [CX - 95, CZ + 55]], floorWidth: 4, depth: 1, bankRun: 3, glow: true, tint: 'lava' },
  // Painted as lava, so the lake shows on the map before the pack has filled it.
  { kind: 'bowl', id: 'lava-lake', center: LAVA_LAKE.center, radius: LAVA_LAKE.radius, floorRadius: 30, depth: 4, tint: 'lava' },
];

export const GROUND: FieldGroundDef = {
  surface: 'field',
  cells: 288,
  size: 495,
  rimFadeStart: 200,
  rimEnd: 221,
  // A curved horizon under the haze: past the radius the world is drawn falling away, and
  // the ground itself is level (contract/edge.ts).
  rim: { kind: 'curve', fall: 4 },
  paint: { peakHeight: 18, seed: 2207, strata: 0.5, tints: { lava: '#ff6a1c', basalt: '#2a2228' }, glow: '#ff5a14' },
  basins: [],
  landforms: LANDFORMS,
  craters: { count: 10, minRadius: 4, maxRadius: 9 },
  // Basalt: near black with a little violet in it, so that under the amber light it reads as
  // dark rock and not as sand, and the lava and the plants' bulbs stand out against it.
  ground: {
    ground: '#3a2f34',
    groundDark: '#282026',
    groundLight: '#54433f',
    crater: '#211a1f',
    road: '#6f5a4a',
    rock: '#3c2f30',
    rockDark: '#261d20',
    peak: '#6a4e38',
    // The sky's horizon: the bright amber of the overcast.
    horizon: '#dcc06a',
    bed: '#ff6a1c',
  },
  dust: '#8a6a4c',
  fallY: -20,
  recall: 'zone',
};
