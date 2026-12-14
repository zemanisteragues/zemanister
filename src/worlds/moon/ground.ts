/**
 * The moon's ground: a disc of regolith that ends in its own curve, on a grid 660 m square,
 * with one flooded crater.
 * Moved here from config (the grid, the basin, the crater field, the palette, the founding
 * layout) and from the terrain's own tables (the rim's style, the paint's look).
 */
import type { BasinDef, FieldGroundDef, RoadDef } from '../../contract/ground';
import { HOME_PLANET } from '../layout';
import { PALETTE } from '../palette';

/** Edge length of the moon's terrain square, centred on the origin (CONFIG.world.size). */
export const MOON_SIZE = 660;
/**
 * Drivable radius (CONFIG.world.radius). Beyond it the ground is level and bare, and the world
 * is drawn falling away in its own curve: the rover drives out over it and is carried round
 * (src/contract/edge.ts).
 */
export const MOON_RADIUS = 252;
/**
 * Every world declares the distance past which its rover is recalled (CONFIG.world.recallRadius).
 * A world that ends in its own curve does not use it: there the rover is carried round
 * `EDGE.reach` past the radius, and recalled only if it is found well beyond that.
 */
export const MOON_RECALL_RADIUS = 270;
/** Low gravity (m/s²): floaty hops, but still drivable. Also the physics world's own (CONFIG.physics.gravity). */
export const MOON_GRAVITY = -7.5;

/**
 * Hollows the terrain digs into the moon's zone discs after levelling them. The terrain only
 * shapes the ground; the zone that owns a basin fills it (see `ctx.water`).
 */
export const BASINS: readonly BasinDef[] = [
  { id: 'lake', center: [-116, -163], radius: 29, floorRadius: 14, depth: 3.4, waterLevel: -0.45 },
];

/**
 * The layout the moon's crater field was first laid out against: the eleven founding discs
 * [x, z, radius] and the seventeen founding roads. The crater sampler is one seeded stream, so
 * placing craters against a changed layout would move every one of them (and the scatter that
 * follows them). It places them against THIS, then drops the few a later disc or road blocks.
 */
export const MOON_FOUNDING = {
  discs: [
    [0, 0, 24],
    [0, -100, 36],
    [-92, -30, 24],
    [90, -36, 26],
    [-70, 74, 24],
    [72, 80, 40],
    [110, -158, 42],
    [-112, -158, 42],
    [-4, 176, 60],
    [186, 40, 28],
    [-188, 34, 28],
  ],
  roads: [
    { id: 'landing-projects', points: [[0, -20], [7, -42], [0, -66]], width: 7 },
    { id: 'landing-about', points: [[-20, -5], [-46, -22], [-70, -29]], width: 6 },
    { id: 'landing-skills', points: [[20, -7], [46, -27], [66, -35]], width: 6 },
    { id: 'landing-contact', points: [[-16, 17], [-36, 42], [-54, 59]], width: 6 },
    { id: 'landing-playground', points: [[17, 18], [36, 42], [47, 55]], width: 6 },
    { id: 'about-projects', points: [[-82, -52], [-56, -84], [-34, -98]], width: 5 },
    { id: 'skills-projects', points: [[80, -60], [56, -88], [34, -99]], width: 5 },
    { id: 'landing-circuit', points: [[0, 21], [-3, 62], [-3, 119]], width: 7 },
    { id: 'link-stadium', points: [[57, -89], [72.8, -108.4], [86, -126]], width: 6 },
    { id: 'link-lake', points: [[-54, -86], [-71, -108], [-88, -127]], width: 6 },
    { id: 'link-garden', points: [[50, -28], [78, 2], [116, 28], [160, 36]], width: 6 },
    { id: 'link-gym', points: [[-50, -24], [-78, 6], [-120, 22], [-162, 31]], width: 6 },
    { id: 'ring-north', points: [[-74, -172], [-38, -186], [0, -190], [38, -186], [72, -172]], width: 6 },
    { id: 'ring-east', points: [[132, -124], [176, -62], [191, 14]], width: 6 },
    { id: 'ring-south-east', points: [[167, 59], [128, 110], [90, 142], [53, 165]], width: 6 },
    { id: 'ring-south-west', points: [[-61, 165], [-96, 142], [-132, 108], [-170, 54]], width: 6 },
    { id: 'ring-west', points: [[-191, 8], [-178, -62], [-140, -129]], width: 6 },
  ],
} as const satisfies { discs: readonly (readonly [number, number, number])[]; roads: readonly RoadDef[] };

export const GROUND: FieldGroundDef = {
  surface: 'field',
  cells: 384,
  size: MOON_SIZE,
  rimFadeStart: 287,
  rimEnd: 308,
  // A curved horizon, open sky all round: past the radius the world is drawn falling away,
  // and the ground itself is level (contract/edge.ts).
  rim: { kind: 'curve', fall: 4 },
  paint: { peakHeight: 27, seed: 911, strata: 0 },
  basins: BASINS,
  landforms: [],
  // `fresh`: meteors dig this ground (./showers.ts), and its newest twelve bowls are kept between visits.
  craters: { count: 84, minRadius: 3, maxRadius: 14, founding: MOON_FOUNDING, fresh: { keep: 12 } },
  ground: {
    ground: PALETTE.ground,
    groundDark: PALETTE.groundDark,
    groundLight: PALETTE.groundLight,
    crater: PALETTE.crater,
    road: PALETTE.road,
    rock: PALETTE.rock,
    rockDark: PALETTE.rockDark,
    peak: PALETTE.skyMid,
    horizon: PALETTE.skyHorizon,
  },
  dust: PALETTE.groundLight,
  fallY: -20,
  recall: 'zone',
};
