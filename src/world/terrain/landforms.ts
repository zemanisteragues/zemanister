/**
 * The shapes a world has besides its plain, craters, discs and roads (LandformDef in
 * contract/ground.ts): a canyon, a mesa, a dune field, a river bed or lava flow, a volcano, a
 * scarp, a bowl, a level plain inside an outline, a massif, a painted shade; and the strips
 * that must stay bare.
 *
 * Everything here is a plain function of position, in the field's own coordinates (see
 * field.ts). The field adds `height` to the plain before it is faceted, so a landform is drawn
 * with the same chunky facets as the ground around it and costs no triangles of its own, and
 * the roads are graded to the same function: a road down a canyon lies on its floor.
 */
import type { ClearStrip, LandformDef, RoadDef, SurfaceKind } from '../../config';
import { controlSample, sampleRoad, type RoadPath } from '../roads';
import { clamp01, createNoise2D, createRandom, createZigzag, fbm, ridged, smoothstep } from './noise';

/** An axis-aligned patch of ground: x0 … x1, z0 … z1. */
export interface Box {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
}

/** One colour the landforms lay over the ground: every landform that paints with it, together. */
export interface ReliefTint {
  /** Key of the paint's tints ('ice', 'lava', 'grass' …), or 'sand' / 'bed' of the palette. */
  readonly key: string;
  /**
   * Dune sand: paler on the crests and darker in the troughs, and steep ground under it stays
   * sand (the lee of a dune is not a cliff).
   */
  readonly crestLit: boolean;
  /** How much of the ground's own colour it covers at full weight, 0 … 1. */
  readonly strength: number;
  /** Size of the polygon pattern drawn in it, metres; 0: none. */
  readonly pattern: number;
  /** 0 … 1 at (x, z). */
  weight(x: number, z: number): number;
}

export interface Relief {
  /** What the landforms add to the height of the plain at (x, z). Zero on every zone disc. */
  height(x: number, z: number): number;
  /** 0 … 1: how far the plain's own swells are pressed flat there (a mesa top, a canyon floor, a bare strip). */
  level(x: number, z: number): number;
  /** True if a crater that needs `clear` metres of open ground may not be centred at (x, z). */
  blocksCrater(x: number, z: number, clear: number): boolean;
  /** The colours the landforms paint with, in the order they are laid on. */
  readonly tints: readonly ReliefTint[];
  /** 0 … 1: bare rock, painted like the rim's (a massif, a cone without a tint). Null: none on this world. */
  readonly rock: ((x: number, z: number) => number) | null;
  /** 0 … 1: glowing ground (the floor of a lava flow). Null: none on this world. */
  readonly glow: ((x: number, z: number) => number) | null;
  /** 0 … 1: how much darker the paint is (a shade). Null: none on this world. */
  readonly shade: ((x: number, z: number) => number) | null;
  /** What the ground is where a landform names it; null elsewhere. Null: no landform of this world names any. */
  readonly surface: ((x: number, z: number) => SurfaceKind | null) | null;
  /** Ground a road must leave as it is: the face under a lip the road runs out to. */
  ungraded(x: number, z: number): boolean;
  /**
   * Work some shapes do once before they can answer (an outline's distance field). Run it to
   * the end before the first query; it yields between pieces so it can be spread over frames.
   */
  prepare(): Generator<void, void, void>;
  /** Where the ground stands or drops far enough to throw a shadow worth drawing. */
  readonly casters: readonly Box[];
  /** The landforms that were built, as declared. */
  readonly built: readonly LandformDef[];
}

export interface ReliefSpec {
  readonly landforms: readonly LandformDef[];
  readonly clear: readonly ClearStrip[];
  /** The world's centre: landforms are declared in scene coordinates. */
  readonly center: readonly [number, number];
  /** The world's drivable radius. */
  readonly radius: number;
  /** The world's roads as declared, and their centre-lines in field coordinates, in the same order. */
  readonly roads: readonly RoadDef[];
  readonly paths: readonly RoadPath[];
  /** Metres from (x, z) to the edge of the nearest zone disc. */
  outside(x: number, z: number): number;
  /** Discs stay level this far past their edge (the field's own margin). */
  readonly discMargin: number;
  readonly seed: number;
  /**
   * Spacing of the lattice the plain is faceted on. Its lines lie at whole steps of it from
   * the corner of the field, `half` from the centre.
   */
  readonly facet: number;
  readonly half: number;
}

/**
 * Cliffs come down to the level of a zone disc over this distance from it. The layout keeps
 * every ramp foot and canyon mouth at least this far from a disc, so nothing is squashed.
 */
const DISC_FADE = 12;
/** Dunes are low and can afford a longer, gentler run-out towards a disc. */
const DUNE_FADE = 24;
/** Canyon walls and mesa cliffs are set back by up to this much, at random: no ruled edges. */
const ROUGH = 1.8;
/**
 * Share of a dune's wavelength taken by its long windward side; the rest is the lee face,
 * which falls straight from the crest: the steepest thing in the field, and at this share
 * still a slope the rover takes in any direction.
 */
const WINDWARD = 0.74;
/** The swells of the plain return over this distance from ground that is pressed level. */
const LEVEL_BLEND = 12;
/** A dry bed shallows out over this distance at both ends. */
const BED_ENDS = 16;
/** Samples of a centre-line per piece when it is boxed for the shadows. */
const AXIS_PIECE = 24;

/** A dune's sand covers this much of the ground's colour, a bed's silt this much, any other tint this much. */
const SAND_COVER = 0.88;
const BED_COVER = 0.8;
const TINT_COVER = 0.9;
/** A lava flow dims out over this share of its bank beyond the floor. */
const GLOW_BANK = 0.4;
/** The notch a road enters a volcano's crater by has walls this wide. */
const BREACH_WALL = 4;
/** Low ring ridges round a bowl: metres apart, half as wide, this tall at the innermost. */
const RING_SPACING = 6;
const RING_HEIGHT = 0.5;
/** A scarp throws a shadow worth a pass from this height. */
const SCARP_CASTS = 6;
/** The ramp through a scarp's face blends into the face over this distance either side. */
const RAMP_BLEND = 3;
/** A massif's sides start to fall this far from its centre, as a share of its radius. */
const MASSIF_CORE = 0.25;
/** The ridges of a massif are this many metres from crest to crest. */
const MASSIF_GRAIN = 26;
/** The colour of a plain reaches this far past its outline, and starts to thin this far inside it. */
const PLAIN_PAINT_OUT = 2;
const PLAIN_PAINT_IN = 0.5;

interface ShapeTint {
  readonly key: string;
  readonly crestLit: boolean;
  readonly strength: number;
  readonly pattern: number;
  weight(x: number, z: number): number;
}

interface Shape {
  readonly box: Box;
  height(x: number, z: number): number;
  level(x: number, z: number): number;
  blocks(x: number, z: number, clear: number): boolean;
  readonly tint?: ShapeTint;
  rock?(x: number, z: number): number;
  glow?(x: number, z: number): number;
  shade?(x: number, z: number): number;
  surface?(x: number, z: number): SurfaceKind | null;
  ungraded?(x: number, z: number): boolean;
  prepare?(): Generator<void, void, void>;
  readonly casters?: readonly Box[];
}

const none = (): number => 0;

/** A centre-line with the distance along it, and the nearest-point query the shapes are made of. */
interface Axis {
  readonly length: number;
  readonly box: Box;
  /** The same in pieces a few tens of metres long: a bent line's own box is mostly empty ground. */
  readonly boxes: readonly Box[];
  /** Finds the point of the line nearest (x, z); read `distance`, `along`, `side` and the direction afterwards. */
  nearest(x: number, z: number): void;
  distance: number;
  along: number;
  /** +1 if (x, z) lies to the left of the line's direction there, -1 to the right. */
  side: number;
  /** Unit direction of the line at the nearest point. */
  dirX: number;
  dirZ: number;
}

function createAxis(points: readonly (readonly [number, number])[]): Axis {
  const count = points.length;
  const starts = new Float64Array(count);
  for (let i = 1; i < count; i++) {
    starts[i] = starts[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  const boxOf = (from: number, to: number): Box => {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (let i = from; i <= to; i++) {
      x0 = Math.min(x0, points[i][0]);
      x1 = Math.max(x1, points[i][0]);
      z0 = Math.min(z0, points[i][1]);
      z1 = Math.max(z1, points[i][1]);
    }
    return { x0, z0, x1, z1 };
  };
  const boxes: Box[] = [];
  for (let i = 0; i < count - 1; i += AXIS_PIECE) boxes.push(boxOf(i, Math.min(i + AXIS_PIECE, count - 1)));
  let askedX = NaN;
  let askedZ = NaN;
  const axis: Axis = {
    length: starts[count - 1],
    box: boxOf(0, count - 1),
    boxes,
    distance: Infinity,
    along: 0,
    side: 1,
    dirX: 1,
    dirZ: 0,
    nearest(x, z) {
      // Height, level and paint all ask about the same point in turn: search once.
      if (x === askedX && z === askedZ) return;
      askedX = x;
      askedZ = z;
      let best = Infinity;
      let along = 0;
      let segment = 0;
      for (let i = 0; i < count - 1; i++) {
        const ax = points[i][0];
        const az = points[i][1];
        const abx = points[i + 1][0] - ax;
        const abz = points[i + 1][1] - az;
        const lengthSq = abx * abx + abz * abz;
        const t = lengthSq > 0 ? clamp01(((x - ax) * abx + (z - az) * abz) / lengthSq) : 0;
        const dx = x - (ax + abx * t);
        const dz = z - (az + abz * t);
        const d = dx * dx + dz * dz;
        if (d < best) {
          best = d;
          along = starts[i] + (starts[i + 1] - starts[i]) * t;
          segment = i;
        }
      }
      axis.distance = Math.sqrt(best);
      axis.along = along;
      const dx = points[segment + 1][0] - points[segment][0];
      const dz = points[segment + 1][1] - points[segment][1];
      const length = Math.hypot(dx, dz) || 1;
      axis.dirX = dx / length;
      axis.dirZ = dz / length;
      // Left of a heading is west when it faces north (-Z): the vector (dz, -dx).
      axis.side = (x - points[segment][0]) * dz - (z - points[segment][1]) * dx >= 0 ? 1 : -1;
    },
  };
  return axis;
}

function grow(box: Box, by: number): Box {
  return { x0: box.x0 - by, z0: box.z0 - by, x1: box.x1 + by, z1: box.z1 + by };
}

function inside(box: Box, x: number, z: number): boolean {
  return x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1;
}

/**
 * A trench along a stretch of road: a level floor, a wall either side, and the floor ramping
 * up to the plain over `mouth` metres at both ends. The road's own centre-line is the axis, so
 * the graded track and the floor are one and the same.
 */
function canyon(def: Extract<LandformDef, { kind: 'canyon' }>, spec: ReliefSpec, fade: (x: number, z: number) => number): Shape | null {
  const index = spec.roads.findIndex((road) => road.id === def.road);
  if (index < 0) return null;
  const from = controlSample(spec.roads[index], def.from);
  const to = controlSample(spec.roads[index], def.to);
  if (to - from < 2) return null;
  const axis = createAxis(spec.paths[index].points.slice(from, to + 1));
  // A facet that straddles the foot of a wall tilts up with it, so the walls stand half a
  // facet back: what is drawn level is then no narrower than the floor asked for.
  const foot = def.floorWidth / 2 + spec.facet / 2;
  const lip = foot + def.wallRun;
  const noise = createNoise2D(spec.seed + 33);
  const reach = lip + ROUGH;

  return {
    box: grow(axis.box, reach + LEVEL_BLEND + 4),
    casters: axis.boxes.map((box) => grow(box, reach)),
    height(x, z) {
      axis.nearest(x, z);
      if (axis.distance >= reach) return 0;
      const depth = def.depth * clamp01(Math.min(axis.along, axis.length - axis.along) / def.mouth);
      if (depth <= 0) return 0;
      // Set back only, and only above the foot: the floor keeps its width.
      const setBack = ROUGH * (0.5 + 0.5 * fbm(noise, x / 13, z / 13, 2)) * smoothstep(foot, foot + 2, axis.distance);
      return -depth * (1 - clamp01((axis.distance - setBack - foot) / def.wallRun)) * fade(x, z);
    },
    level(x, z) {
      axis.nearest(x, z);
      return 1 - smoothstep(reach + 2, reach + 2 + LEVEL_BLEND, axis.distance);
    },
    blocks(x, z, clear) {
      axis.nearest(x, z);
      return axis.distance < reach + 4 + clear;
    },
  };
}

/**
 * A flat-topped hill with a cliff all round and one straight ramp up. Opposite the ramp the
 * top ends in a straight lip, for whatever is driven up the ramp and across.
 */
function mesa(def: Extract<LandformDef, { kind: 'mesa' }>, spec: ReliefSpec, fade: (x: number, z: number) => number): Shape {
  const cx = def.center[0] - spec.center[0];
  const cz = def.center[1] - spec.center[1];
  const step = spec.facet;
  // As for the canyon floor, but a whole facet: the top is level out to the radius asked for
  // on every bearing, which matters more here than a few metres of extra mesa.
  const top = def.topRadius + step;
  const foot = top + def.cliffRun;
  /** Buttresses stand out by up to this many folds of the zigzag below. */
  const folds = 3;
  const fold = step * Math.SQRT1_2;
  const outer = foot + Math.max(folds * fold, ROUGH);

  // Unit vector down the ramp (bearings run clockwise from north, which is -Z).
  const bearing = (def.ramp.bearing * Math.PI) / 180;
  let ux = Math.sin(bearing);
  let uz = -Math.cos(bearing);
  const halfWidth = def.ramp.width / 2;
  const length = def.ramp.length;

  // The lip opposite the ramp. Where the ramp runs along a grid axis the lip is laid on a
  // lattice line and the face under it on the next, so it is one straight edge with one sheer
  // facet below: no chamfer, and the same drop all along.
  let lipAt = def.topRadius;
  let lipRun = def.cliffRun;
  if (Math.abs(ux) < 1e-6 || Math.abs(uz) < 1e-6) {
    ux = Math.round(ux);
    uz = Math.round(uz);
    const alongZ = uz !== 0;
    const centre = alongZ ? cz : cx;
    const outward = alongZ ? -uz : -ux;
    const wanted = (centre + outward * def.topRadius + spec.half) / step;
    const line = (outward > 0 ? Math.ceil(wanted - 1e-6) : Math.floor(wanted + 1e-6)) * step - spec.half;
    lipAt = Math.abs(line - centre);
    lipRun = step;
  }

  // A cliff that faces along the split diagonal of the grid would come out as a comb of thin
  // pleats (see the rim in field.ts). There the outline is folded into buttresses instead,
  // whose faces look along the grid axes; elsewhere it just wanders. Both only ever push the
  // cliff outwards, so the top never gets smaller.
  const buttress = createZigzag(createRandom(spec.seed + 35), fold, spec.half * Math.SQRT2, 0, folds);
  const noise = createNoise2D(spec.seed + 34);

  const rampBox: Box = {
    x0: Math.min(cx, cx + ux * (def.topRadius + length)) - halfWidth - def.cliffRun,
    x1: Math.max(cx, cx + ux * (def.topRadius + length)) + halfWidth + def.cliffRun,
    z0: Math.min(cz, cz + uz * (def.topRadius + length)) - halfWidth - def.cliffRun,
    z1: Math.max(cz, cz + uz * (def.topRadius + length)) + halfWidth + def.cliffRun,
  };
  const body: Box = { x0: cx - outer, z0: cz - outer, x1: cx + outer, z1: cz + outer };
  const caster: Box = {
    x0: Math.min(body.x0, rampBox.x0),
    z0: Math.min(body.z0, rampBox.z0),
    x1: Math.max(body.x1, rampBox.x1),
    z1: Math.max(body.z1, rampBox.z1),
  };

  return {
    box: grow(caster, LEVEL_BLEND + 6),
    casters: [caster],
    height(x, z) {
      const dx = x - cx;
      const dz = z - cz;
      const r = Math.hypot(dx, dz);
      // Metres down the ramp's bearing from the centre; negative towards the far lip.
      const down = dx * ux + dz * uz;
      const across = Math.abs(dx * uz - dz * ux);
      const onRamp = down > def.topRadius && across < halfWidth + def.cliffRun;
      if (r >= outer && !onRamp) return 0;

      const diagonal = r > 1e-6 ? smoothstep(0.6, 0.92, (Math.abs(dx - dz) / r) * Math.SQRT1_2) : 0;
      const pushed =
        diagonal * buttress((x + z) * Math.SQRT1_2) + (1 - diagonal) * ROUGH * (0.5 + 0.5 * fbm(noise, x / 15, z / 15, 2));
      const cliff = 1 - clamp01((r - pushed - top) / def.cliffRun);
      const lip = clamp01((lipAt + lipRun + down) / lipRun);
      let height = def.height * Math.min(cliff, lip);
      if (onRamp) {
        // The ramp starts where the level top was asked to end, and cuts its own way through
        // the facet of spare top beyond that: no step where it meets the cliff line.
        const ramp = def.height * clamp01(1 - (down - def.topRadius) / length);
        height += (ramp - height) * (1 - clamp01((across - halfWidth) / def.cliffRun));
      }
      return height * fade(x, z);
    },
    level(x, z) {
      const dx = x - cx;
      const dz = z - cz;
      const round = 1 - smoothstep(outer + 2, outer + 2 + LEVEL_BLEND, Math.hypot(dx, dz));
      const down = dx * ux + dz * uz;
      if (down <= 0) return round;
      const across = Math.abs(dx * uz - dz * ux);
      const ramp =
        (1 - smoothstep(halfWidth + def.cliffRun, halfWidth + def.cliffRun + LEVEL_BLEND, across)) *
        (1 - smoothstep(def.topRadius + length + 4, def.topRadius + length + 4 + LEVEL_BLEND, down));
      return Math.max(round, ramp);
    },
    blocks(x, z, clear) {
      const dx = x - cx;
      const dz = z - cz;
      if (Math.hypot(dx, dz) < outer + 4 + clear) return true;
      const down = dx * ux + dz * uz;
      return down > 0 && down < def.topRadius + length + 6 + clear && Math.abs(dx * uz - dz * ux) < halfWidth + def.cliffRun + 4 + clear;
    },
    ungraded(x, z) {
      const dx = x - cx;
      const dz = z - cz;
      return -(dx * ux + dz * uz) > lipAt + 1e-3 && Math.hypot(dx, dz) < outer + step;
    },
  };
}

/** Long dunes with east-west crests: a gentle windward side, a shorter lee face. */
function dunes(def: Extract<LandformDef, { kind: 'dunes' }>, spec: ReliefSpec): Shape {
  const cx = def.center[0] - spec.center[0];
  const cz = def.center[1] - spec.center[1];
  const noise = createNoise2D(spec.seed + 31);
  const reach = def.radius;

  // How much dune there is: full in the heart of the field, dying away towards its edge,
  // towards any zone disc and under the rim.
  const amount = (x: number, z: number): number => {
    const r = Math.hypot(x - cx, z - cz);
    if (r >= reach) return 0;
    return (
      (1 - smoothstep(reach * 0.66, reach, r)) *
      smoothstep(spec.discMargin, DUNE_FADE, spec.outside(x, z)) *
      (1 - smoothstep(spec.radius - 10, spec.radius + 2, Math.hypot(x, z)))
    );
  };

  return {
    box: { x0: cx - reach, z0: cz - reach, x1: cx + reach, z1: cz + reach },
    height(x, z) {
      const share = amount(x, z);
      if (share <= 0) return 0;
      // The crests wander a little, so no two dunes run dead parallel.
      const phase = (z - cz) / def.wavelength + 0.22 * fbm(noise, x / 55, z / 55, 2);
      const along = phase - Math.floor(phase);
      // Hollow on the way up, so the crest is an edge and not a hump.
      const rise = along < WINDWARD ? Math.pow(along / WINDWARD, 1.5) : (1 - along) / (1 - WINDWARD);
      return def.height * share * rise * (0.85 + 0.15 * noise(x / 40, z / 90));
    },
    level: none,
    blocks(x, z, clear) {
      return Math.hypot(x - cx, z - cz) < reach - 6 + clear;
    },
    tint: {
      key: 'sand',
      crestLit: true,
      strength: SAND_COVER,
      pattern: 0,
      weight(x, z) {
        return smoothstep(0, 0.3, amount(x, z));
      },
    },
  };
}

/**
 * A shallow dry river bed, or a lava flow: a level floor between two banks low enough to
 * drive across. A flow's floor glows (see `glow`), and that is where the ground is 'lava'.
 *
 * A bed that runs along the main diagonal of the grid would have both banks facing the split
 * diagonal, the one way the grid cannot draw a slope (see the mesa). Such a bed is laid out
 * in steps instead: legs that run due east and due south by turns, wandering either side of
 * the course asked for. Every corner then falls on a lattice point and every bank looks
 * along a grid axis.
 */
function channel(def: Extract<LandformDef, { kind: 'channel' }>, spec: ReliefSpec, fade: (x: number, z: number) => number): Shape | null {
  if (def.points.length < 2) return null;
  const local = def.points.map(([x, z]) => [x - spec.center[0], z - spec.center[1]] as const);
  const course = sampleRoad({ id: def.id, width: def.floorWidth, points: local }, 2).points;
  const half = def.floorWidth / 2;
  const reach = half + def.bankRun;

  // A glowing flow is seen from far off as one bright line: its legs are kept short, so the
  // staircase reads as a ragged edge and not as a bolt of lightning.
  const stepped = steppedCourse(course, spec.facet * Math.SQRT1_2, createRandom(spec.seed + 37), def.glow === true);
  const axis = stepped ? null : createAxis(course);
  /** Metres from the middle of the bed, and metres from its nearer end (negative past the ends). */
  let distance = 0;
  let inward = 0;
  const locate = (x: number, z: number): void => {
    if (stepped) {
      const along = (x + z) * Math.SQRT1_2;
      // Across a leg, the diagonal coordinate changes √2 times as fast as the distance does.
      distance = Math.abs((x - z) * Math.SQRT1_2 - stepped.at(along)) * Math.SQRT1_2;
      inward = Math.min(along - stepped.from, stepped.to - along);
    } else if (axis) {
      axis.nearest(x, z);
      distance = axis.distance;
      inward = Math.min(axis.along, axis.length - axis.along);
    }
  };

  let box = axis ? axis.box : { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  if (stepped) {
    for (const [x, z] of course) {
      box = { x0: Math.min(box.x0, x), z0: Math.min(box.z0, z), x1: Math.max(box.x1, x), z1: Math.max(box.z1, z) };
    }
    box = grow(box, stepped.strays);
  }

  return {
    box: grow(box, reach + 2),
    height(x, z) {
      locate(x, z);
      if (distance >= reach || inward <= 0) return 0;
      return -def.depth * smoothstep(0, BED_ENDS, inward) * (1 - clamp01((distance - half) / def.bankRun)) * fade(x, z);
    },
    level: none,
    blocks(x, z, clear) {
      locate(x, z);
      return inward > -clear && distance < reach + 3 + clear;
    },
    tint: {
      key: def.tint ?? 'bed',
      crestLit: false,
      strength: BED_COVER,
      pattern: 0,
      weight(x, z) {
        locate(x, z);
        return inward > 0 ? smoothstep(0, BED_ENDS, inward) * (1 - smoothstep(half * 0.5, reach, distance)) : 0;
      },
    },
    glow: def.glow
      ? (x, z) => {
          locate(x, z);
          return inward > 0 ? smoothstep(0, BED_ENDS, inward) * (1 - smoothstep(half, half + def.bankRun * GLOW_BANK, distance)) : 0;
        }
      : undefined,
  };
}

/**
 * A course that runs along the main diagonal, redrawn as a staircase: `at(along)` gives its
 * position across the diagonal for a position along it, in slopes of exactly ±1 that turn on
 * multiples of `unit`. Null if the course does not run that way.
 */
function steppedCourse(
  course: readonly (readonly [number, number])[],
  unit: number,
  random: () => number,
  short = false,
): { at(along: number): number; from: number; to: number; strays: number } | null {
  let points = course;
  const first = points[0];
  const last = points[points.length - 1];
  const run = Math.hypot(last[0] - first[0], last[1] - first[1]);
  const heading = ((last[0] - first[0] + last[1] - first[1]) * Math.SQRT1_2) / run;
  if (!(Math.abs(heading) > 0.85)) return null;
  if (heading < 0) points = points.slice().reverse();
  // Along and across the diagonal, for every sample of the course.
  const along = points.map(([x, z]) => (x + z) * Math.SQRT1_2);
  const across = points.map(([x, z]) => (x - z) * Math.SQRT1_2);
  for (let i = 1; i < along.length; i++) if (along[i] <= along[i - 1]) return null;

  let sample = 0;
  const courseAt = (position: number): number => {
    while (sample < along.length - 2 && along[sample + 1] < position) sample++;
    const t = clamp01((position - along[sample]) / (along[sample + 1] - along[sample]));
    return across[sample] + (across[sample + 1] - across[sample]) * t;
  };

  const start = Math.ceil(along[0] / unit);
  const end = Math.floor(along[along.length - 1] / unit);
  if (end - start < 4) return null;
  const steps = new Float32Array(end - start + 1);
  // A corner at (start + i, level) units lies on a lattice point when the two add up to an even number.
  let level = Math.round(courseAt(start * unit) / unit);
  if ((start + level) & 1) level++;
  let turn = 1;
  /**
   * How far, in units, the staircase may run past the course before it turns back: half the
   * length of a leg. Kept under the half-width of a bed, so the course asked for stays in it.
   */
  const nextStray = short ? (): number => 0.4 + random() * 0.5 : (): number => 1.5 + random() * 1.5;
  let stray = nextStray();
  let widest = 0;
  for (let i = 0; i < steps.length; i++) {
    steps[i] = level * unit;
    const off = level - courseAt((start + i + 1) * unit) / unit;
    widest = Math.max(widest, Math.abs(off));
    if (off * turn > stray) {
      turn = -turn;
      stray = nextStray();
    }
    level += turn;
  }
  return {
    from: start * unit,
    to: end * unit,
    strays: (widest + 1) * unit,
    at(position) {
      const at = Math.min(Math.max(position / unit - start, 0), steps.length - 1.001);
      const index = at | 0;
      return steps[index] + (steps[index + 1] - steps[index]) * (at - index);
    },
  };
}

/**
 * A cone with a crater in its top. The flank climbs in a straight line from the foot to the
 * lip, the crater wall falls in a straight line to a level floor, and a road may enter by a
 * notch cut through the lip at the height of the floor.
 */
function volcano(def: Extract<LandformDef, { kind: 'volcano' }>, spec: ReliefSpec, fade: (x: number, z: number) => number): Shape {
  const cx = def.center[0] - spec.center[0];
  const cz = def.center[1] - spec.center[1];
  const foot = def.radius;
  const lip = Math.min(def.craterRadius, foot - 1);
  const floor = Math.min(def.floorRadius, lip - 0.5);
  const floorHeight = def.height - def.craterDepth;
  const breach = def.breach;
  const bearing = breach ? (breach.bearing * Math.PI) / 180 : 0;
  const ux = Math.sin(bearing);
  const uz = -Math.cos(bearing);

  const profile = (r: number): number => {
    if (r >= foot) return 0;
    if (r >= lip) return (def.height * (foot - r)) / (foot - lip);
    if (r > floor) return floorHeight + (def.craterDepth * (r - floor)) / (lip - floor);
    return floorHeight;
  };
  const cover = (x: number, z: number): number => 1 - smoothstep(foot - 8, foot, Math.hypot(x - cx, z - cz));
  const box: Box = { x0: cx - foot, z0: cz - foot, x1: cx + foot, z1: cz + foot };

  return {
    box: grow(box, LEVEL_BLEND + 2),
    casters: [box],
    height(x, z) {
      const dx = x - cx;
      const dz = z - cz;
      const r = Math.hypot(dx, dz);
      if (r >= foot) return 0;
      let height = profile(r);
      if (breach && height > floorHeight) {
        const down = dx * ux + dz * uz;
        if (down > 0) {
          const across = Math.abs(dx * uz - dz * ux);
          height += (floorHeight - height) * (1 - smoothstep(breach.width / 2, breach.width / 2 + BREACH_WALL, across));
        }
      }
      return height * fade(x, z);
    },
    level(x, z) {
      return 1 - smoothstep(foot, foot + LEVEL_BLEND, Math.hypot(x - cx, z - cz));
    },
    blocks(x, z, clear) {
      return Math.hypot(x - cx, z - cz) < foot + 4 + clear;
    },
    tint: def.tint ? { key: def.tint, crestLit: false, strength: TINT_COVER, pattern: 0, weight: cover } : undefined,
    rock: def.tint ? undefined : cover,
  };
}

/**
 * A tilted block: a line with a steep face on its low side, level ground behind the face and
 * a long back slope down again. The high side lies to the left of the line's direction. It
 * dies out towards both ends, and a road may cross the face on a declared ramp.
 */
function scarp(def: Extract<LandformDef, { kind: 'scarp' }>, spec: ReliefSpec, fade: (x: number, z: number) => number): Shape | null {
  if (def.points.length < 2) return null;
  const local = def.points.map(([x, z]) => [x - spec.center[0], z - spec.center[1]] as const);
  const axis = createAxis(sampleRoad({ id: def.id, width: 1, points: local }, 2).points);
  if (!(axis.length > 0)) return null;
  const faceRun = Math.max(def.faceRun, 0.5);
  const crest = faceRun + def.top;
  const reach = crest + def.backRun;
  // A face that looks along the split diagonal of the grid is folded, as a mesa's cliff is.
  const fold = spec.facet * Math.SQRT1_2;
  const folds = 2;
  const buttress = createZigzag(createRandom(spec.seed + 39), fold, spec.half * Math.SQRT2, 0, folds);
  const longest = def.ramps.reduce((most, ramp) => Math.max(most, ramp.length), 0);
  const outer = reach + folds * fold + longest;

  const block = (s: number): number => {
    if (s <= 0 || s >= reach) return 0;
    if (s < faceRun) return (def.height * s) / faceRun;
    if (s <= crest) return def.height;
    return def.height * (1 - (s - crest) / def.backRun);
  };

  return {
    box: grow(axis.box, outer + 2),
    casters: def.height >= SCARP_CASTS ? axis.boxes.map((box) => grow(box, reach)) : undefined,
    height(x, z) {
      axis.nearest(x, z);
      if (axis.distance >= outer) return 0;
      const ends = smoothstep(0, def.ends, Math.min(axis.along, axis.length - axis.along));
      if (ends <= 0) return 0;
      // Metres into the high side, measured square to the line.
      const across = axis.side * axis.distance;
      const diagonal = smoothstep(0.6, 0.92, Math.abs(axis.dirX + axis.dirZ) * Math.SQRT1_2);
      let height = block(across - diagonal * buttress((x + z) * Math.SQRT1_2));
      for (const ramp of def.ramps) {
        const off = Math.abs(axis.along - ramp.at) - ramp.width / 2;
        if (off >= RAMP_BLEND || across >= faceRun) continue;
        // Straight down from the top of the face to the low ground in front of it.
        const slope = def.height * clamp01(1 - (faceRun - across) / ramp.length);
        height += (Math.max(height, slope) - height) * (1 - smoothstep(0, RAMP_BLEND, off));
      }
      return height * ends * fade(x, z);
    },
    level: none,
    blocks(x, z, clear) {
      axis.nearest(x, z);
      return axis.distance < outer + 4 + clear;
    },
  };
}

/** A broad shallow depression with a level floor, optionally with low ring ridges round it. */
function bowl(def: Extract<LandformDef, { kind: 'bowl' }>, spec: ReliefSpec, fade: (x: number, z: number) => number): Shape {
  const cx = def.center[0] - spec.center[0];
  const cz = def.center[1] - spec.center[1];
  const rim = def.radius;
  const floor = Math.min(def.floorRadius, rim - 0.5);
  const rings = Math.max(0, Math.round(def.rings ?? 0));
  const outer = rim + rings * RING_SPACING;
  const tint = def.tint;

  return {
    box: { x0: cx - outer - LEVEL_BLEND - 2, z0: cz - outer - LEVEL_BLEND - 2, x1: cx + outer + LEVEL_BLEND + 2, z1: cz + outer + LEVEL_BLEND + 2 },
    height(x, z) {
      const r = Math.hypot(x - cx, z - cz);
      if (r >= outer) return 0;
      let height = 0;
      if (r < rim) height = -def.depth * (r <= floor ? 1 : (rim - r) / (rim - floor));
      else {
        // Ring k crests half a spacing past the one before it, each lower than the last.
        const k = Math.floor((r - rim) / RING_SPACING);
        const within = (r - rim) / RING_SPACING - k;
        const lobe = Math.sin(within * Math.PI);
        height = RING_HEIGHT * (1 - k / (rings + 1)) * lobe * lobe;
      }
      return height * fade(x, z);
    },
    level(x, z) {
      return 1 - smoothstep(outer, outer + LEVEL_BLEND, Math.hypot(x - cx, z - cz));
    },
    blocks(x, z, clear) {
      return Math.hypot(x - cx, z - cz) < outer + 4 + clear;
    },
    tint: tint
      ? {
          key: tint,
          crestLit: false,
          strength: TINT_COVER,
          pattern: 0,
          // The floor and the foot of the slope: where a lake a pack fills would lie.
          weight: (x, z) => 1 - smoothstep(floor, floor + (rim - floor) * 0.7, Math.hypot(x - cx, z - cz)),
        }
      : undefined,
  };
}

/** Paint only: the ground on the side of a line that faces `bearing` is darker. */
function shade(def: Extract<LandformDef, { kind: 'shade' }>, spec: ReliefSpec): Shape {
  const cx = def.center[0] - spec.center[0];
  const cz = def.center[1] - spec.center[1];
  const bearing = (def.bearing * Math.PI) / 180;
  const ux = Math.sin(bearing);
  const uz = -Math.cos(bearing);
  // Not sharper than two texels of the paint, which is one facet.
  const blend = Math.max(def.blend, spec.facet);
  const radius = def.radius;
  const reach = radius === undefined ? spec.half * 2 : radius;
  return {
    box: { x0: cx - reach, z0: cz - reach, x1: cx + reach, z1: cz + reach },
    height: none,
    level: none,
    blocks: () => false,
    shade(x, z) {
      const dx = x - cx;
      const dz = z - cz;
      let amount = def.strength * smoothstep(-blend / 2, blend / 2, dx * ux + dz * uz);
      if (radius !== undefined) amount *= 1 - smoothstep(radius - blend, radius, Math.hypot(dx, dz));
      return amount;
    },
  };
}

/**
 * A smooth plain inside a closed outline, pressed level. The distance to the outline is worked
 * out once, on the lattice the plain is faceted on, and looked up from there: the edge of the
 * plain is as soft as a facet whatever is asked of it.
 */
function plain(def: Extract<LandformDef, { kind: 'plain' }>, spec: ReliefSpec, fade: (x: number, z: number) => number): Shape | null {
  const outline = def.outline.map(([x, z]) => [x - spec.center[0], z - spec.center[1]] as const);
  const count = outline.length;
  if (count < 3) return null;
  const bank = Math.max(def.bankRun, 0.5);
  const margin = Math.max(bank, LEVEL_BLEND) + 8;
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const [x, z] of outline) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  // Lattice lines lie at whole steps from the corner of the field: the baked grid lies on them.
  const step = spec.facet;
  const gx0 = Math.floor((x0 - margin + spec.half) / step);
  const gz0 = Math.floor((z0 - margin + spec.half) / step);
  const cols = Math.ceil((x1 + margin + spec.half) / step) - gx0 + 1;
  const rows = Math.ceil((z1 + margin + spec.half) / step) - gz0 + 1;
  const originX = gx0 * step - spec.half;
  const originZ = gz0 * step - spec.half;
  const field = new Float32Array(cols * rows);
  let baked = false;

  /** Metres to the outline at (x, z), negative inside it. */
  const exact = (x: number, z: number): number => {
    let best = Infinity;
    let within = false;
    for (let i = 0, j = count - 1; i < count; j = i++) {
      const ax = outline[j][0];
      const az = outline[j][1];
      const bx = outline[i][0];
      const bz = outline[i][1];
      const abx = bx - ax;
      const abz = bz - az;
      const lengthSq = abx * abx + abz * abz;
      const t = lengthSq > 0 ? clamp01(((x - ax) * abx + (z - az) * abz) / lengthSq) : 0;
      const dx = x - (ax + abx * t);
      const dz = z - (az + abz * t);
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
      // Even-odd: does a ray towards +x cross this edge?
      if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * abx) within = !within;
    }
    return within ? -Math.sqrt(best) : Math.sqrt(best);
  };
  function* bake(): Generator<void, void, void> {
    if (baked) return;
    for (let row = 0; row < rows; row++) {
      const z = originZ + row * step;
      for (let col = 0; col < cols; col++) field[row * cols + col] = exact(originX + col * step, z);
      if ((row & 3) === 3) yield;
    }
    baked = true;
  }
  const signed = (x: number, z: number): number => {
    if (!baked) for (const _ of bake()) void _;
    const fx = (x - originX) / step;
    const fz = (z - originZ) / step;
    if (!(fx >= 0 && fz >= 0 && fx <= cols - 1 && fz <= rows - 1)) return margin;
    const col = Math.min(fx | 0, cols - 2);
    const row = Math.min(fz | 0, rows - 2);
    const tx = fx - col;
    const tz = fz - row;
    const index = row * cols + col;
    const near = field[index] + (field[index + 1] - field[index]) * tx;
    const far = field[index + cols] + (field[index + cols + 1] - field[index + cols]) * tx;
    return near + (far - near) * tz;
  };
  const kind = def.surface;

  return {
    box: { x0: x0 - margin, z0: z0 - margin, x1: x1 + margin, z1: z1 + margin },
    prepare: bake,
    height(x, z) {
      if (def.offset === 0) return 0;
      return def.offset * (1 - smoothstep(0, bank, signed(x, z))) * fade(x, z);
    },
    level(x, z) {
      return 1 - smoothstep(0, LEVEL_BLEND, signed(x, z));
    },
    blocks(x, z, clear) {
      return signed(x, z) < 4 + clear;
    },
    tint: {
      key: def.tint,
      crestLit: false,
      strength: TINT_COVER,
      pattern: def.pattern ?? 0,
      weight: (x, z) => 1 - smoothstep(-PLAIN_PAINT_IN, PLAIN_PAINT_OUT, signed(x, z)),
    },
    surface: kind ? (x, z) => (signed(x, z) < 0 ? kind : null) : undefined,
  };
}

/**
 * Ridged rock under a round envelope, steepest half-way up. It is no wall: its foot is gentle,
 * so a rover that arrives with speed runs some way up it before it slides back (on Mercury,
 * whose rover out-pulls its gravity, two thirds of the way and stays there). What must keep
 * the rover off a massif has to stand on it. Where its sides would face along the split
 * diagonal of the grid they are folded, as the rim's are.
 */
function massif(def: Extract<LandformDef, { kind: 'massif' }>, spec: ReliefSpec, fade: (x: number, z: number) => number, index: number): Shape {
  const cx = def.center[0] - spec.center[0];
  const cz = def.center[1] - spec.center[1];
  const radius = def.radius;
  const fold = spec.facet * Math.SQRT1_2;
  const folds = 2;
  const push = Math.max(folds * fold, ROUGH);
  const buttress = createZigzag(createRandom(spec.seed + 43 + index), fold, spec.half * Math.SQRT2, 0, folds);
  const noise = createNoise2D(spec.seed + 41 + index);
  const ridges = Math.min(Math.max(def.ridges, 0), 1.5);

  /** 1 in the core, 0 from the foot outwards. The folds and the wander only ever pull the foot in. */
  const envelope = (x: number, z: number): number => {
    const dx = x - cx;
    const dz = z - cz;
    const r = Math.hypot(dx, dz);
    if (r >= radius) return 0;
    const diagonal = r > 1e-6 ? smoothstep(0.6, 0.92, (Math.abs(dx - dz) / r) * Math.SQRT1_2) : 0;
    const pushed = diagonal * buttress((x + z) * Math.SQRT1_2) + (1 - diagonal) * ROUGH * (0.5 + 0.5 * fbm(noise, x / 15, z / 15, 2));
    return 1 - smoothstep(radius * MASSIF_CORE, radius, r + push - pushed);
  };
  const box: Box = { x0: cx - radius, z0: cz - radius, x1: cx + radius, z1: cz + radius };

  return {
    box: grow(box, LEVEL_BLEND + 2),
    casters: [box],
    height(x, z) {
      const share = envelope(x, z);
      if (share <= 0) return 0;
      const crest = ridged(noise, x / MASSIF_GRAIN, z / MASSIF_GRAIN, 3);
      return def.height * share * (1 - 0.5 * ridges * (1 - crest)) * fade(x, z);
    },
    level(x, z) {
      return 1 - smoothstep(radius, radius + LEVEL_BLEND, Math.hypot(x - cx, z - cz));
    },
    blocks(x, z, clear) {
      return Math.hypot(x - cx, z - cz) < radius + 4 + clear;
    },
    rock(x, z) {
      return smoothstep(0, 0.2, envelope(x, z));
    },
  };
}

/** Ground that stays bare and smooth: no swells, no craters. */
function strip(def: ClearStrip, spec: ReliefSpec): Shape {
  const ax = def.from[0] - spec.center[0];
  const az = def.from[1] - spec.center[1];
  const bx = def.to[0] - spec.center[0];
  const bz = def.to[1] - spec.center[1];
  const length = Math.hypot(bx - ax, bz - az);
  const ux = length > 0 ? (bx - ax) / length : 1;
  const uz = length > 0 ? (bz - az) / length : 0;
  /** Metres outside the strip, which runs `halfWidth` past both ends as well as to both sides. */
  const beyond = (x: number, z: number): number => {
    const along = (x - ax) * ux + (z - az) * uz;
    const across = Math.abs((x - ax) * uz - (z - az) * ux);
    return Math.max(across, -along, along - length) - def.halfWidth;
  };
  const reach = def.halfWidth + LEVEL_BLEND + 2;
  return {
    box: {
      x0: Math.min(ax, bx) - reach,
      z0: Math.min(az, bz) - reach,
      x1: Math.max(ax, bx) + reach,
      z1: Math.max(az, bz) + reach,
    },
    height: none,
    level(x, z) {
      return 1 - smoothstep(0, LEVEL_BLEND, beyond(x, z));
    },
    blocks(x, z, clear) {
      return beyond(x, z) < clear;
    },
  };
}

function build(def: LandformDef, spec: ReliefSpec, fade: (x: number, z: number) => number, index: number): Shape | null {
  switch (def.kind) {
    case 'canyon':
      return canyon(def, spec, fade);
    case 'mesa':
      return mesa(def, spec, fade);
    case 'dunes':
      return dunes(def, spec);
    case 'channel':
      return channel(def, spec, fade);
    case 'volcano':
      return volcano(def, spec, fade);
    case 'scarp':
      return scarp(def, spec, fade);
    case 'bowl':
      return bowl(def, spec, fade);
    case 'shade':
      return shade(def, spec);
    case 'plain':
      return plain(def, spec, fade);
    case 'massif':
      return massif(def, spec, fade, index);
    default: {
      // A kind added to LandformDef and not built here must not compile.
      const unknown: never = def;
      return unknown;
    }
  }
}

/** The landforms and bare strips of one world, or null if it has none. */
export function buildRelief(spec: ReliefSpec): Relief | null {
  const fade = (x: number, z: number): number => smoothstep(spec.discMargin, DISC_FADE, spec.outside(x, z));
  const shapes: Shape[] = [];
  const built: LandformDef[] = [];
  spec.landforms.forEach((def, index) => {
    const shape = build(def, spec, fade, index);
    if (!shape) return;
    shapes.push(shape);
    built.push(def);
  });
  for (const def of spec.clear) shapes.push(strip(def, spec));
  if (shapes.length === 0) return null;

  const casters: Box[] = [];
  for (const shape of shapes) if (shape.casters) casters.push(...shape.casters);

  // Landforms that paint in one colour, the same way, share a layer: where two of them meet
  // the stronger shows, as two dune fields or two beds would.
  const tints: ReliefTint[] = [];
  const layers = new Map<string, Shape[]>();
  for (const shape of shapes) {
    const tint = shape.tint;
    if (!tint) continue;
    const id = `${tint.key}|${tint.crestLit}|${tint.strength}|${tint.pattern}`;
    let members = layers.get(id);
    if (!members) {
      members = [];
      layers.set(id, members);
      const group = members;
      tints.push({
        key: tint.key,
        crestLit: tint.crestLit,
        strength: tint.strength,
        pattern: tint.pattern,
        weight(x, z) {
          let weight = 0;
          for (const member of group) if (member.tint && inside(member.box, x, z)) weight = Math.max(weight, member.tint.weight(x, z));
          return weight;
        },
      });
    }
    members.push(shape);
  }

  /** The strongest answer among the shapes that have one, or null if none has. */
  const strongest = (pick: (shape: Shape) => ((x: number, z: number) => number) | undefined): ((x: number, z: number) => number) | null => {
    const sources: { box: Box; at: (x: number, z: number) => number }[] = [];
    for (const shape of shapes) {
      const at = pick(shape);
      if (at) sources.push({ box: shape.box, at: at.bind(shape) });
    }
    if (sources.length === 0) return null;
    return (x, z) => {
      let most = 0;
      for (const source of sources) if (inside(source.box, x, z)) most = Math.max(most, source.at(x, z));
      return most;
    };
  };
  const named = shapes.filter((shape) => shape.surface);

  return {
    built,
    casters,
    tints,
    rock: strongest((shape) => shape.rock),
    glow: strongest((shape) => shape.glow),
    shade: strongest((shape) => shape.shade),
    surface:
      named.length > 0
        ? (x, z) => {
            for (const shape of named) {
              if (!inside(shape.box, x, z)) continue;
              const kind = shape.surface ? shape.surface(x, z) : null;
              if (kind) return kind;
            }
            return null;
          }
        : null,
    height(x, z) {
      let height = 0;
      for (const shape of shapes) if (inside(shape.box, x, z)) height += shape.height(x, z);
      return height;
    },
    level(x, z) {
      let level = 0;
      for (const shape of shapes) if (inside(shape.box, x, z)) level = Math.max(level, shape.level(x, z));
      return level;
    },
    blocksCrater(x, z, clear) {
      for (const shape of shapes) if (shape.blocks(x, z, clear)) return true;
      return false;
    },
    ungraded(x, z) {
      for (const shape of shapes) if (shape.ungraded && inside(shape.box, x, z) && shape.ungraded(x, z)) return true;
      return false;
    },
    *prepare() {
      for (const shape of shapes) if (shape.prepare) yield* shape.prepare();
    },
  };
}
