/**
 * Where things stand at Touchdown Base.
 *
 * The plan is drawn around three fixed things: the rocket's pad, the lane its ramp opens onto
 * (pad to spawn, due south) and the four roads that meet the disc. Everything solid is kept
 * out of the pad, the lane, a ring round the pad wide enough to drive round a standing rocket,
 * and a corridor from the ring to each road mouth; the camp fills the wedges between them.
 *
 *   north-west   fuel farm, comms mast          north-east   cargo yard, weather station
 *   west         the canyon run comes in        east         solar field
 *   south-west   habitat, airlock, greenhouse   south-east   open: the way to the dunes
 *
 * Positions are written as offsets from the disc centre, (east, south) in metres, and turned
 * into scene coordinates by `spot`. Road mouths are read from the config, so signs and flags
 * follow the roads if those move.
 */
import { MARS_ZONES, PALETTE, ROCKET, WORLDS, zoneById, type ZoneDef } from '../../../config';
import { roadPaths } from '../../roads';

export const BASE = zoneById('base');
export const CX = BASE.center[0];
export const CZ = BASE.center[1];
export const SPAWN = BASE.spawn;
export const PAD = { x: ROCKET.pads.mars.x, z: ROCKET.pads.mars.z, radius: ROCKET.padRadius } as const;
/** Nothing of ours stands further out than this: beyond it the ground stops being level. */
export const LIMIT = 33.5;

export type XZ = readonly [number, number];

/** Scene coordinates of a point `east` and `south` metres from the disc centre. */
export const spot = (east: number, south: number): { x: number; z: number } => ({ x: CX + east, z: CZ + south });

/** Heading (types.ts convention) of a direction on the ground. */
export const headingOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz);

/* ---------------------------------------------------------------- colours */

/** The camp's own kit: warm white fabric and amber markings, so it reads against rust. */
export const KIT = {
  white: '#f3ead8',
  shade: '#d2c0a6',
  amber: '#ffae2b',
  amberDeep: '#e8871e',
  dark: '#3a2c2a',
  darkLight: '#6d564b',
  foil: PALETTE.foil,
  steel: '#9a8f88',
  panel: '#223a5e',
  panelLight: '#35598a',
  leaf: '#4fae62',
  leafLight: '#86d17a',
  soil: '#5a3a2a',
  /** Self-lit parts. */
  window: '#ffd9a0',
  grow: '#ff6fd8',
  /** What settles on everything. */
  dust: WORLDS.mars.dust,
  ground: WORLDS.mars.ground.ground,
  scorch: '#4a2a22',
} as const;

/* ------------------------------------------------------------------ roads */

export interface Mouth {
  /** The place the road leads to. */
  zone: ZoneDef;
  /** Where the road meets the disc. */
  x: number;
  z: number;
  /** Unit direction of the road as it leaves, and its right-hand side when driving out. */
  dir: XZ;
  right: XZ;
}

function mouthOf(roadId: string, zoneId: ZoneDef['id'], atEnd: boolean): Mouth | null {
  const path = roadPaths('mars').find((road) => road.id === roadId);
  const zone = MARS_ZONES.find((z) => z.id === zoneId);
  if (!path || !zone || path.points.length < 6) return null;
  const pts = path.points;
  const a = atEnd ? pts[pts.length - 1] : pts[0];
  const b = atEnd ? pts[pts.length - 6] : pts[5];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const dir: XZ = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  return { zone, x: a[0], z: a[1], dir, right: [-dir[1], dir[0]] };
}

/** The three roads out, clockwise from north: canyon, mesa, dunes. */
export const MOUTHS: readonly Mouth[] = [
  mouthOf('base-canyon', 'canyon', false),
  mouthOf('base-mesa', 'mesa', false),
  mouthOf('base-dunes', 'dunes', false),
].filter((mouth): mouth is Mouth => mouth !== null);

/** Where the canyon run comes in from the west; `dir` points back out along it. */
export const ARRIVAL: Mouth | null = mouthOf('canyon-run', 'canyon', true);

/** A point beside a road mouth: `along` metres out along the road, `across` metres to its right. */
export function besideMouth(mouth: Mouth, along: number, across: number): { x: number; z: number } {
  return { x: mouth.x + mouth.dir[0] * along + mouth.right[0] * across, z: mouth.z + mouth.dir[1] * along + mouth.right[1] * across };
}

/* -------------------------------------------------------------- clear ground */

interface Strip {
  name: string;
  a: XZ;
  b: XZ;
  half: number;
}

/** The ring round the pad that stays open, measured from the pad centre. */
export const RING = PAD.radius + 7;

/** Where the rover waits at the foot of the ramp, and the foot itself (rocket space, ramp to +Z). */
const RAMP_FOOT: XZ = [PAD.x, PAD.z + 6.16];

function buildStrips(): Strip[] {
  const strips: Strip[] = [
    // The lane the ramp opens onto, and on past the spawn to the edge of the disc.
    { name: 'lane', a: [PAD.x, PAD.z], b: [SPAWN.x, CZ + BASE.radius + 3], half: 5.6 },
  ];
  for (const mouth of MOUTHS) {
    const out: XZ = [mouth.x + mouth.dir[0] * 12, mouth.z + mouth.dir[1] * 12];
    // The road's own line, carried in to the ring; the straight line from the spawn; the line from the ramp.
    const dx = mouth.x - PAD.x;
    const dz = mouth.z - PAD.z;
    const reach = Math.hypot(dx, dz) || 1;
    strips.push({ name: `${mouth.zone.id} road`, a: [PAD.x + (dx / reach) * PAD.radius, PAD.z + (dz / reach) * PAD.radius], b: [mouth.x, mouth.z], half: 4.5 });
    strips.push({ name: `${mouth.zone.id} road out`, a: [mouth.x, mouth.z], b: out, half: 4.5 });
    if (mouth.zone.id !== 'canyon') {
      strips.push({ name: `spawn to ${mouth.zone.id}`, a: [SPAWN.x, SPAWN.z], b: [mouth.x, mouth.z], half: 3.4 });
      strips.push({ name: `ramp to ${mouth.zone.id}`, a: RAMP_FOOT, b: [mouth.x, mouth.z], half: 3.4 });
    }
  }
  if (ARRIVAL) {
    // The canyon run finishes here: its last 20 m stay 8 m clear either side, and the run-off
    // carries on across the disc to the foot of the ramp.
    strips.push({ name: 'canyon run', a: [ARRIVAL.x + ARRIVAL.dir[0] * 21, ARRIVAL.z + ARRIVAL.dir[1] * 21], b: [ARRIVAL.x, ARRIVAL.z], half: 8 });
    strips.push({ name: 'canyon run-off', a: [ARRIVAL.x, ARRIVAL.z], b: [PAD.x - ARRIVAL.dir[0] * 2, PAD.z + 6 - ARRIVAL.dir[1] * 2], half: 5.6 });
  }
  return strips;
}

const STRIPS = buildStrips();

function distanceToSegment(x: number, z: number, a: XZ, b: XZ): number {
  const abx = b[0] - a[0];
  const abz = b[1] - a[1];
  const lengthSq = abx * abx + abz * abz;
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - a[0]) * abx + (z - a[1]) * abz) / lengthSq)) : 0;
  return Math.hypot(x - (a[0] + abx * t), z - (a[1] + abz * t));
}

/**
 * Why something solid of radius `radius` may not stand at (x, z): the name of the clear
 * ground it would reach into, or null if the spot is free.
 */
export function blockedBy(x: number, z: number, radius: number): string | null {
  const fromPad = Math.hypot(x - PAD.x, z - PAD.z);
  if (fromPad - radius < RING) return fromPad - radius < PAD.radius ? 'pad' : 'ring round the pad';
  if (Math.hypot(x - CX, z - CZ) + radius > LIMIT + 0.01) return 'beyond the level ground';
  for (const strip of STRIPS) {
    if (distanceToSegment(x, z, strip.a, strip.b) - radius < strip.half) return strip.name;
  }
  return null;
}

/* ------------------------------------------------------------------- spots */

/**
 * Hand-placed set-pieces as (east, south) of the disc centre. Composed for two views: looking
 * south from the ramp as it comes down, and looking north from the spawn at the rocket.
 */
export const SPOTS = {
  /** Welcome on its north face, the records of Mars on its south face. West of the lane. */
  board: { east: -10.4, south: 13.4 },
  /** Habitat (its middle), the airlock hub it ends in and the greenhouse beyond. */
  habitat: { east: -24.9, south: 13.4 },
  hub: { east: -21.6, south: 20.2 },
  dome: { east: -14.6, south: 25.6 },
  /** Fuel farm (its middle) and the comms mast on the rim behind it. */
  fuel: { east: -15.2, south: -20.8 },
  mast: { east: -24.8, south: -13.6 },
  /** Cargo yard (its middle) and the weather station on the rim. */
  cargo: { east: 13.6, south: -23.2 },
  weather: { east: 20.4, south: -25.6 },
  /** Solar field: three arrays and the battery shed. */
  solar: [
    { east: 26.6, south: -4.6 },
    { east: 28.2, south: 1.6 },
    { east: 26.4, south: 7.8 },
  ],
  shed: { east: 22.6, south: 2.2 },
  /** Things to touch, either side of the lane's south end, and the way-home pad by the ramp. */
  flag: { east: -8.6, south: 28.2 },
  flagPad: { east: -7.3, south: 25.6 },
  kiosk: { east: 8.6, south: 28.6 },
  kioskPad: { east: 6.9, south: 26.4 },
  homePad: { east: 7.4, south: 9.8 },
} as const;
