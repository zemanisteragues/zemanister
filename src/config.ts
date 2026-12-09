/**
 * Cross-module constants: art direction, world layout, simulation basics.
 *
 * Module-specific tunables (vehicle handling, camera feel, audio levels …) live inside
 * the module that owns them — keep this file for values several modules must agree on.
 */
import type { WorldId, ZoneId } from './types';

/** The single source of truth for colour. Hex strings so they work in CSS, canvas and three. */
export const PALETTE = {
  // Sky
  skyTop: '#04061a',
  skyMid: '#12113a',
  skyHorizon: '#3a2a66',
  sunGlow: '#ff9a62',
  // Regolith
  ground: '#9a94b8',
  groundDark: '#6b6690',
  groundLight: '#bdb7d6',
  crater: '#57537a',
  road: '#cbc5e0',
  rock: '#7d789e',
  rockDark: '#57537a',
  // Structures
  hull: '#f1eef9',
  hullShade: '#cfcae3',
  trim: '#2a2742',
  trimLight: '#4a4670',
  glass: '#9fe8ff',
  foil: '#e8b34b',
  // Accents
  accent: '#ff7a3d', // signal orange — primary
  accent2: '#35e0cf', // hologram teal
  accent3: '#ffd166', // warm lamp yellow
  accent4: '#b48cff', // violet
  danger: '#ff4d6d',
  // Activity places
  turf: '#6fdc8c', // stadium green
  water: '#5fc8ff', // lake blue
  race: '#ff5fa2', // circuit pink
  // Mars
  rust: '#c4623a', // the red ground, for markers and the map
  sand: '#e6b98a', // pale dune sand
  // UI
  uiBg: '#0a0b1e',
  uiPanel: '#14153099',
  uiInk: '#f3f1fb',
  uiMuted: '#a8a4c6',
} as const;

export type PaletteKey = keyof typeof PALETTE;

/** Font stacks (the variable fonts are bundled locally via @fontsource — no network requests). */
export const FONTS = {
  display: '"Space Grotesk Variable", system-ui, -apple-system, "Segoe UI", sans-serif',
  mono: '"JetBrains Mono Variable", ui-monospace, "SF Mono", Menlo, monospace',
  /** Bare family names for canvas `ctx.font` strings. */
  displayFamily: 'Space Grotesk Variable',
  monoFamily: 'JetBrains Mono Variable',
} as const;

export interface ZoneDef {
  id: ZoneId;
  /** The world it stands on (see WORLDS). */
  world: WorldId;
  /** Place name shown in the world and on the HUD. */
  name: string;
  /** What the place holds. */
  subtitle: string;
  /**
   * 'portfolio': a place that shows the owner's work. 'activity': a place to play at.
   * 'port': where the rocket stands (the launch complex on the moon, the base on Mars).
   */
  kind: 'portfolio' | 'activity' | 'port';
  /** Centre on the ground plane, metres: [x, z], in scene coordinates. North is -Z. */
  center: readonly [number, number];
  /**
   * Radius of the flattened, buildable disc. The disc is level at y = 0 on every world. On the
   * moon nothing of a zone may sit outside its disc; on Mars a place's course may run out over
   * the landforms (see MARS_LANDFORMS), which it reaches with `terrain.heightAt`.
   */
  radius: number;
  /** Where the rover is placed when teleported/respawned here. Heading in radians (0 faces -Z). */
  spawn: { x: number; z: number; heading: number };
  /** Signature colour used for the zone's beacons, signage and minimap dot. */
  color: string;
}

export const ZONES: readonly ZoneDef[] = [
  {
    id: 'landing',
    world: 'moon',
    kind: 'portfolio',
    name: 'Landing Pad',
    subtitle: 'Start here',
    center: [0, 0],
    radius: 24,
    spawn: { x: 0, z: 9, heading: 0 },
    color: PALETTE.accent,
  },
  {
    id: 'projects',
    world: 'moon',
    kind: 'portfolio',
    name: 'Hangar Row',
    subtitle: 'Projects',
    center: [0, -100],
    radius: 36,
    spawn: { x: 0, z: -70, heading: 0 },
    color: PALETTE.accent2,
  },
  {
    id: 'about',
    world: 'moon',
    kind: 'portfolio',
    name: 'Observatory',
    subtitle: 'About',
    center: [-92, -30],
    radius: 24,
    spawn: { x: -72, z: -28, heading: Math.PI / 2 },
    color: PALETTE.accent4,
  },
  {
    id: 'skills',
    world: 'moon',
    kind: 'portfolio',
    name: 'Crystal Field',
    subtitle: 'Skills',
    center: [90, -36],
    radius: 26,
    spawn: { x: 68, z: -34, heading: -Math.PI / 2 },
    color: PALETTE.accent3,
  },
  {
    id: 'contact',
    world: 'moon',
    kind: 'portfolio',
    name: 'Comms Array',
    subtitle: 'Contact',
    center: [-70, 74],
    radius: 24,
    spawn: { x: -55, z: 59, heading: (Math.PI * 3) / 4 },
    color: PALETTE.accent,
  },
  {
    id: 'playground',
    world: 'moon',
    kind: 'portfolio',
    name: 'Crater Park',
    subtitle: 'Playground',
    center: [72, 80],
    radius: 40,
    spawn: { x: 48, z: 56, heading: (-Math.PI * 3) / 4 },
    color: PALETTE.danger,
  },
  // The activity places, on the outer ring. Each spawn sits on the road in, facing the centre.
  {
    id: 'stadium',
    world: 'moon',
    kind: 'activity',
    name: 'Low-G Stadium',
    subtitle: 'Football',
    center: [110, -158],
    radius: 42,
    spawn: { x: 89, z: -130, heading: -0.6435 },
    color: PALETTE.turf,
  },
  {
    id: 'lake',
    world: 'moon',
    kind: 'activity',
    name: 'Crater Lake',
    subtitle: 'Swimming',
    center: [-112, -158],
    radius: 42,
    spawn: { x: -90.5, z: -130, heading: 0.659 },
    color: PALETTE.water,
  },
  {
    id: 'circuit',
    world: 'moon',
    kind: 'activity',
    name: 'Dust Circuit',
    subtitle: 'Racing',
    center: [-4, 176],
    radius: 60,
    spawn: { x: -3, z: 124, heading: Math.PI },
    color: PALETTE.race,
  },
  {
    id: 'garden',
    world: 'moon',
    kind: 'activity',
    name: 'Echo Garden',
    subtitle: 'Music',
    center: [186, 40],
    radius: 28,
    spawn: { x: 164, z: 36.6, heading: -1.724 },
    color: PALETTE.accent4,
  },
  {
    id: 'gym',
    world: 'moon',
    kind: 'activity',
    name: 'The Gym',
    subtitle: 'Fitness',
    center: [-188, 34],
    radius: 28,
    spawn: { x: -166, z: 31.5, heading: 1.686 },
    color: PALETTE.accent3,
  },
  // Where the rocket to Mars is put together and flown from: a node on the north ring road,
  // under the home planet. The spawn faces the rocket; the two ring roads come in either side.
  {
    id: 'launch',
    world: 'moon',
    kind: 'port',
    name: 'Launch Complex',
    subtitle: 'To Mars',
    center: [0, -216],
    radius: 30,
    spawn: { x: 0, z: -196, heading: 0 },
    color: PALETTE.accent,
  },
] as const;

/** Scene x of the centre of Mars. Far enough that neither world is ever in the other's view. */
export const MARS_X = 3000;

/**
 * The places on Mars. Their discs are level at y = 0 like the moon's; the courses of the three
 * activity places run out over the landforms (MARS_LANDFORMS). Coordinates are scene
 * coordinates: MARS_X plus the offset from the centre of Mars.
 */
export const MARS_ZONES: readonly ZoneDef[] = [
  {
    id: 'base',
    world: 'mars',
    kind: 'port',
    name: 'Touchdown Base',
    subtitle: 'Arrivals',
    center: [MARS_X, 70],
    radius: 30,
    // South of the pad, facing the rocket and the roads out.
    spawn: { x: MARS_X, z: 94, heading: 0 },
    color: PALETTE.accent,
  },
  {
    id: 'canyon',
    world: 'mars',
    kind: 'activity',
    name: 'Split Canyon',
    subtitle: 'Canyon run',
    center: [MARS_X + 40, -135],
    radius: 16,
    // Facing west, into the mouth of the canyon.
    spawn: { x: MARS_X + 47, z: -135, heading: Math.PI / 2 },
    color: PALETTE.danger,
  },
  {
    id: 'mesa',
    world: 'mars',
    kind: 'activity',
    name: 'High Table',
    subtitle: 'Big air',
    center: [MARS_X + 105, 49],
    radius: 18,
    // Facing north, up the ramp.
    spawn: { x: MARS_X + 105, z: 58, heading: 0 },
    color: PALETTE.accent3,
  },
  {
    id: 'dunes',
    world: 'mars',
    kind: 'activity',
    name: 'Dune Sea',
    subtitle: 'Sample run',
    center: [MARS_X + 60, 125],
    radius: 16,
    // Facing east, out over the dunes.
    spawn: { x: MARS_X + 52, z: 123, heading: -Math.PI / 2 },
    color: PALETTE.accent2,
  },
] as const;

/** Every place on every world. `ZONES` stays the moon's list: most modules only want that. */
export const ALL_ZONES: readonly ZoneDef[] = [...ZONES, ...MARS_ZONES];

/** A place on any world. */
export function zoneById(id: ZoneId): ZoneDef {
  const zone = ALL_ZONES.find((z) => z.id === id);
  if (!zone) throw new Error(`Unknown zone: ${id}`);
  return zone;
}

export interface RoadDef {
  id: string;
  /** Control points [x, z] on the ground plane; smooth them (e.g. Catmull-Rom) before use. */
  points: readonly (readonly [number, number])[];
  /** Full width of the packed track in metres. */
  width: number;
}

/** The moon's packed-regolith tracks. The terrain flattens and tints the ground along these. */
export const ROADS: readonly RoadDef[] = [
  { id: 'landing-projects', points: [[0, -20], [7, -42], [0, -66]], width: 7 },
  { id: 'landing-about', points: [[-20, -5], [-46, -22], [-70, -29]], width: 6 },
  { id: 'landing-skills', points: [[20, -7], [46, -27], [66, -35]], width: 6 },
  { id: 'landing-contact', points: [[-16, 17], [-36, 42], [-54, 59]], width: 6 },
  { id: 'landing-playground', points: [[17, 18], [36, 42], [47, 55]], width: 6 },
  { id: 'about-projects', points: [[-82, -52], [-56, -84], [-34, -98]], width: 5 },
  { id: 'skills-projects', points: [[80, -60], [56, -88], [34, -99]], width: 5 },
  // Out to the activity places: one spoke south, four links that fork off the inner roads.
  { id: 'landing-circuit', points: [[0, 21], [-3, 62], [-3, 119]], width: 7 },
  // The last stretch lies on the line through the stadium's spawn and gate (heading -0.6435).
  { id: 'link-stadium', points: [[57, -89], [72.8, -108.4], [86, -126]], width: 6 },
  { id: 'link-lake', points: [[-54, -86], [-71, -108], [-88, -127]], width: 6 },
  { id: 'link-garden', points: [[50, -28], [78, 2], [116, 28], [160, 36]], width: 6 },
  { id: 'link-gym', points: [[-50, -24], [-78, 6], [-120, 22], [-162, 31]], width: 6 },
  // The outer ring, joining the activity places to each other.
  // The north ring calls at the launch complex. The east half keeps the old name: the stadium
  // finds its western approach by it (its last point).
  { id: 'ring-north-west', points: [[-74, -172], [-38, -186], [-25, -204]], width: 6 },
  { id: 'ring-north', points: [[25, -204], [38, -186], [72, -172]], width: 6 },
  { id: 'ring-east', points: [[132, -124], [176, -62], [191, 14]], width: 6 },
  { id: 'ring-south-east', points: [[167, 59], [128, 110], [90, 142], [53, 165]], width: 6 },
  { id: 'ring-south-west', points: [[-61, 165], [-96, 142], [-132, 108], [-170, 54]], width: 6 },
  { id: 'ring-west', points: [[-191, 8], [-178, -62], [-140, -129]], width: 6 },
] as const;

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

/**
 * The tracks of Mars. `canyon-run` leaves Split Canyon's disc, drops into the canyon (its
 * control points 1 … 6 are the canyon's axis, see MARS_LANDFORMS), comes out in the west and
 * swings round to the base. `mesa-runway` climbs the ramp of High Table and crosses its top to
 * the north lip: it ends in the air.
 */
export const MARS_ROADS: readonly RoadDef[] = [
  { id: 'base-canyon', points: [[MARS_X + 2, 42], [MARS_X + 18, -20], [MARS_X + 34, -80], [MARS_X + 40, -121]], width: 6 },
  { id: 'base-mesa', points: [[MARS_X + 24, 53], [MARS_X + 60, 44], [MARS_X + 89, 49]], width: 6 },
  { id: 'base-dunes', points: [[MARS_X + 22, 89], [MARS_X + 36, 108], [MARS_X + 46, 120]], width: 6 },
  {
    id: 'canyon-run',
    points: [
      [MARS_X + 26, -135],
      [MARS_X + 10, -135],
      [MARS_X - 50, -135],
      [MARS_X - 85, -100],
      [MARS_X - 125, -100],
      [MARS_X - 150, -75],
      [MARS_X - 150, -25],
      [MARS_X - 135, 12],
      [MARS_X - 90, 46],
      [MARS_X - 45, 62],
      [MARS_X - 28, 67],
    ],
    width: 6,
  },
  { id: 'mesa-runway', points: [[MARS_X + 105, 33], [MARS_X + 105, 19], [MARS_X + 105, -25], [MARS_X + 105, -83]], width: 8 },
] as const;

/**
 * Shapes the terrain raises or digs on a world besides its plain, craters, discs and roads.
 * Declared here so the map, the dressing and the places can find them; the terrain builds them
 * (world/terrain) and keeps craters off them. Positions are scene coordinates. Heights are
 * design values: read the real ground with `terrain.heightAt`.
 */
export type LandformDef =
  | {
      kind: 'canyon';
      id: string;
      /** The road whose centre-line is the canyon's axis, and the control points it runs between. */
      road: string;
      from: number;
      to: number;
      /** Level floor, metres across. */
      floorWidth: number;
      /** Depth of the floor below the plain. */
      depth: number;
      /** Horizontal run of each wall, floor to lip. */
      wallRun: number;
      /** Length of the ramp down at each end. */
      mouth: number;
    }
  | {
      kind: 'mesa';
      id: string;
      center: readonly [number, number];
      /** Radius of the level top. */
      topRadius: number;
      height: number;
      /** Horizontal run of the cliff, foot to lip. */
      cliffRun: number;
      /** The one way up: a straight ramp leaving the top on `bearing` (degrees clockwise from north). */
      ramp: { bearing: number; length: number; width: number };
    }
  | {
      kind: 'dunes';
      id: string;
      center: readonly [number, number];
      radius: number;
      /** Crest to crest, metres. Crests run east-west. */
      wavelength: number;
      /** Trough to crest. */
      height: number;
    }
  | {
      kind: 'channel';
      id: string;
      /** Control points [x, z] of a dry river bed; smooth them like a road. */
      points: readonly (readonly [number, number])[];
      floorWidth: number;
      depth: number;
      bankRun: number;
    };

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
] as const;

/**
 * Ground that must stay bare on a world: no crater, rock, lamp or sign. Each is a strip from
 * `from` to `to` [x, z], `halfWidth` either side (and that far past both ends).
 */
export interface ClearStrip {
  id: string;
  from: readonly [number, number];
  to: readonly [number, number];
  halfWidth: number;
}

export const MARS_CLEAR: readonly ClearStrip[] = [
  // Where rovers that leap off the north lip of High Table come down.
  { id: 'leap-landing', from: [MARS_X + 105, -92], to: [MARS_X + 105, -152], halfWidth: 17 },
] as const;

export interface BasinDef {
  id: string;
  /** Centre on the ground plane, metres: [x, z]. Must lie inside a zone disc, rim and all. */
  center: readonly [number, number];
  /** Where the basin meets the level ground of its zone. */
  radius: number;
  /** The floor is level out to this radius, then slopes up to the edge: a ramp all the way round. */
  floorRadius: number;
  /** Depth of the floor below the zone's level ground. */
  depth: number;
  /** Height of the water surface (the zone's level ground is at 0). */
  waterLevel: number;
}

/**
 * Hollows the terrain digs into zone discs after levelling them. The terrain only shapes the
 * ground; the zone that owns a basin fills it (see `ctx.water`).
 */
export const BASINS: readonly BasinDef[] = [
  { id: 'lake', center: [-116, -163], radius: 29, floorRadius: 14, depth: 3.4, waterLevel: -0.45 },
] as const;

export function basinById(id: string): BasinDef {
  const basin = BASINS.find((b) => b.id === id);
  if (!basin) throw new Error(`Unknown basin: ${id}`);
  return basin;
}

/**
 * Distance from a basin's centre to its waterline: where the ramp (a smoothstep from the floor
 * up to the rim, as the terrain digs it) crosses the water level. The beach lies beyond it.
 */
export function basinShoreRadius(basin: BasinDef): number {
  // Height of the ramp above the floor, as a share of the depth, at the waterline.
  const rise = Math.min(1, Math.max(0, 1 + basin.waterLevel / basin.depth));
  // Invert smoothstep (3t^2 - 2t^3 = rise) by bisection; it is monotonic on 0 … 1.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2;
    if (t * t * (3 - 2 * t) < rise) lo = t;
    else hi = t;
  }
  return basin.floorRadius + (basin.radius - basin.floorRadius) * ((lo + hi) / 2);
}

export const CONFIG = {
  world: {
    /** Edge length of the terrain square, centred on the origin. */
    size: 660,
    /** Drivable radius. Beyond it the terrain rises into the rim mountains. */
    radius: 252,
    /**
     * Past this distance from the origin the rover is recalled to the nearest zone. The rim
     * wall stops a driving rover well short of it (see world/terrain/field.ts), so the rover
     * also counts the seconds it spends beyond `radius` and recalls itself on those.
     */
    recallRadius: 270,
  },
  /**
   * Where the two things in the sky hang. Bearings are degrees clockwise from north (-Z),
   * elevations degrees above the horizon. The sky draws them, the lighting follows the sun,
   * the terrain keeps the rim low under the planet and the camera frames the start screen on it.
   */
  sky: {
    /** East-south-east and low, so shadows run long across a northbound view. */
    sunBearing: 115,
    sunElevation: 31,
    /** A little west of north, so the home planet hangs over the road out of the landing pad. */
    planetBearing: -9,
    planetElevation: 18.5,
    /** Angular radius of the home planet, degrees. */
    planetAngularRadius: 12,
  },
  physics: {
    /** Fixed simulation step, seconds. */
    fixedDt: 1 / 60,
    /** Max fixed steps per rendered frame before time is dropped. */
    maxSubSteps: 4,
    /** Low gravity (m/s²): floaty hops, but still drivable. */
    gravity: -7.5,
    /** Anything dynamic falling below this height is returned to where it started. */
    killY: -40,
  },
  camera: {
    fov: 42,
    near: 0.2,
    far: 1800,
  },
} as const;

/* ------------------------------------------------------------------ worlds */

/** The colours the terrain paints a world's ground with. */
export interface GroundPalette {
  ground: string;
  groundDark: string;
  groundLight: string;
  crater: string;
  road: string;
  rock: string;
  rockDark: string;
  /** Tint of the highest rock. */
  peak: string;
  /** The sky's colour at the horizon: the far rim fades towards it. */
  horizon: string;
  /** Dune sand and dry river beds, where a world has them. */
  sand?: string;
  bed?: string;
}

/**
 * A surface the rover can drive on. Every world lives in the one scene and the one physics
 * world, each around its own centre, in plain scene coordinates: Mars is simply 3 km east of
 * the moon. Zone discs are level at y = 0 on every world.
 */
export interface WorldDef {
  id: WorldId;
  name: string;
  /** Centre in scene coordinates: [x, z]. */
  center: readonly [number, number];
  /** Terrain grid: cells along one edge (a multiple of 48) and the edge length in metres. */
  cells: number;
  size: number;
  /** Drivable radius from the centre. Beyond it the terrain rises into the rim. */
  radius: number;
  /** Past this distance from the centre the rover is recalled. */
  recallRadius: number;
  /** The rim fades out into nothing between these distances from the centre. */
  rimFadeStart: number;
  rimEnd: number;
  /** m/s², negative. Bodies get it through a per-body gravity scale (see PhysicsApi). */
  gravity: number;
  /** Seed of the terrain and of everything laid out from it. */
  seed: number;
  zones: readonly ZoneDef[];
  roads: readonly RoadDef[];
  basins: readonly BasinDef[];
  landforms: readonly LandformDef[];
  clear: readonly ClearStrip[];
  /** The crater field: how many are tried, and their radii. */
  craters: { count: number; minRadius: number; maxRadius: number };
  ground: GroundPalette;
  /** Colour of the dust the rover kicks up. */
  dust: string;
  /** The zone a lost rover is sent to when no other is nearer, and where a quick trip arrives. */
  home: ZoneId;
  /** The zone the rocket stands in. */
  port: ZoneId;
}

export const WORLDS: Readonly<Record<WorldId, WorldDef>> = {
  moon: {
    id: 'moon',
    name: 'The Moon',
    center: [0, 0],
    cells: 384,
    size: CONFIG.world.size,
    radius: CONFIG.world.radius,
    recallRadius: CONFIG.world.recallRadius,
    rimFadeStart: 287,
    rimEnd: 308,
    gravity: CONFIG.physics.gravity,
    seed: 20417,
    zones: ZONES,
    roads: ROADS,
    basins: BASINS,
    landforms: [],
    clear: [],
    craters: { count: 84, minRadius: 3, maxRadius: 14 },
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
    home: 'landing',
    port: 'launch',
  },
  mars: {
    id: 'mars',
    name: 'Mars',
    center: [MARS_X, 0],
    // The moon's 1.72 m cell, so every margin and wall the terrain was tuned with still holds.
    cells: 288,
    size: 495,
    radius: 187,
    recallRadius: 205,
    rimFadeStart: 222,
    rimEnd: 243,
    // Half as heavy again as the moon: lower hops, more grip, a rover that feels its weight.
    gravity: -11.5,
    seed: 4172,
    zones: MARS_ZONES,
    roads: MARS_ROADS,
    basins: [],
    landforms: MARS_LANDFORMS,
    clear: MARS_CLEAR,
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
    home: 'base',
    port: 'base',
  },
};

export const WORLD_LIST: readonly WorldDef[] = [WORLDS.moon, WORLDS.mars];

export function worldById(id: WorldId): WorldDef {
  return WORLDS[id];
}

/** The world whose ground lies under (x, z): the one whose centre is nearest. Never null. */
export function worldAt(x: number, z: number): WorldDef {
  let best = WORLD_LIST[0];
  let bestDistance = Infinity;
  for (const world of WORLD_LIST) {
    const dx = x - world.center[0];
    const dz = z - world.center[1];
    const distance = dx * dx + dz * dz;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = world;
    }
  }
  return best;
}

/**
 * The rocket that flies between the worlds. The flight system (world/flight) owns the one
 * rocket; the launch complex on the moon is where the visitor stacks it, section by section;
 * the base on Mars is where it lands. Shared here so the three agree to the centimetre.
 */
export const ROCKET = {
  /**
   * Where it stands on each world: the centre of its pad on the ground (y = 0, inside the
   * port's disc). The boarding ramp comes down on the +Z (south) side of the pad.
   */
  pads: {
    moon: { x: 0, z: -226 },
    mars: { x: MARS_X, z: 66 },
  },
  /** Radius of the round pad it stands on. The places keep this disc clear. */
  padRadius: 10,
  /** Radius of the hull. */
  radius: 3.1,
  /** The sections the visitor stacks on the moon pad, bottom first, with their heights. */
  stages: [
    { id: 'bay', name: 'Cargo bay and engines', height: 8 },
    { id: 'tanks', name: 'Tank section', height: 11 },
    { id: 'nose', name: 'Cabin and nose', height: 12 },
  ],
} as const;

export type RocketStageId = (typeof ROCKET.stages)[number]['id'];
