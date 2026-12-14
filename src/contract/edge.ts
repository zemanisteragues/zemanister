/**
 * The edge of a world that ends in its own curve (a field world whose rim is 'curve'), and how
 * it is driven round: the numbers and the pure functions everything agrees on. A leaf module:
 * the terrain, the rover, the stream, the shaders and the checks all read it, and it reads
 * nothing but types.
 *
 * WHAT THE VISITOR SEES. From the outpost the ground falls away past the radius, a near
 * horizon with open sky all round. Driving out over it, the curve rolls with the rover: within
 * `ramp` metres the rover is on top of its own small dome of bare ground and the outpost has
 * sunk below the horizon behind it. It drives on, and the other side of the outpost rises over
 * the horizon ahead. One unbroken drive round a small planet: nothing blinks, nothing is
 * announced, the rover never leaves the ground.
 *
 * HOW. Three things that must agree to the centimetre:
 *
 *  1. THE GROUND IS LEVEL. Round the radius the heightfield is blended to y = 0 between
 *     `blendFrom` (a little inside it) and `level` and is exactly level from there on, at every bearing. Nothing
 *     stands, grows or roams past the radius. So the ground under the rover is the same ground
 *     wherever it is out there, and there is nothing to launch it.
 *
 *  2. THE PICTURE IS BENT, not the world. Every vertex of the world is drawn lower than it
 *     stands, by `dropAt`: a mix of the world's own curve (`worldDrop`: what falls away past
 *     the radius, as the outpost sees it) and the rover's dome (`roverDrop`: nothing near the
 *     rover, a little further off, everything beyond about 20 m), weighted by how far past the
 *     radius the rover is (`edgeWeight`: 0 on the plain, 1 from `ramp` on). Only the projected
 *     position is bent: light, shadow and fog are worked out in the world as it stands. The sky
 *     is never bent. (The shader's copy of these functions is src/render/bend.ts; the two are
 *     kept the same by hand.)
 *
 *     THE DOME HAS A BROW AND A FAR SLOPE, and they come on separately. Within `hinge` metres
 *     of the rover the dome is the curve above, times the weight. Beyond `hinge` the ground
 *     goes on straight, down a slope of its own (`edgeTail`): nothing at the radius, rising
 *     slowly at first, and as steep as the dome's own edge by `tailRun` metres out. So the
 *     far world tips away behind the brow like ground left behind over a crest, a little more
 *     with every metre driven, and comes up the same way on the way in. (With the weight on
 *     the whole dome, cube and all, a hill 160 m off was drawn hundreds of metres down by the
 *     time the rover was half a metre past the radius: the whole plain vanished, and came back,
 *     inside a metre of driving. Three reviewers found it; the carry itself never showed it.)
 *
 *  3. THE ROVER IS CARRIED ROUND WHERE NOTHING CAN TELL. `reach` metres past the radius, where
 *     the weight has long been 1 and all there is to see is bare level ground under the same
 *     sky, the rover is moved to the far side of the world (`edgeImage`: just short of
 *     `reach` there), with its heading, its speed and its spin as they were. Everything that
 *     follows the rover is moved by the same vector in the same step ('rover:shift').
 *
 *     THE VECTOR IS A WHOLE NUMBER OF `lattice` STEPS on both axes: two ground cells. Out
 *     there the ground is drawn as one triangle pair per cell, every cell alike, and painted
 *     one plain colour with a faint mottle that repeats every `lattice` metres along both
 *     axes. So the ground the rover is put down on is, triangle for triangle and pixel for
 *     pixel, the ground it was taken from: the picture before and after is the same picture,
 *     to the horizon's last facet and the mottle's last patch. (A carry to the exact mirror
 *     point put the mesh at another phase under the rover, and the dome's horizon, which is
 *     cut by those facets, shifted by a pixel or two; a mottle with a longer period than the
 *     step jumped.) Rounding to the lattice can move the rover up to 2.5 m along its way, so
 *     it is aimed `short` metres short of the mirror point: always short of `reach`, never
 *     carried straight back.
 */
import type { WorldDef } from './world';

export const EDGE = {
  /**
   * The plain is brought level between these two distances past the radius (`blendFrom` is 6 m
   * INSIDE it), and is level from `level` on. The run is long on purpose: squeezed into the
   * few metres past the radius, a swell of the plain became a ramp that threw the rover into
   * the air on a light world (measured on Ceres: half a metre, for a quarter of a second).
   */
  blendFrom: -6,
  level: 10,
  /** The bend passes from the world's curve to the rover's dome over this many metres past the radius. */
  ramp: 15,
  /**
   * Metres past the radius at which the rover is carried round. From there, and from where it
   * is put down (at most `short` + 2.5 m nearer the radius), the dome hides everything but
   * level ground: the ground is level from `level` on, more than the dome's 21 m of visible
   * ground away on the near side, and drawn to the rim's end on the far one (worlds/check.ts).
   */
  reach: 30,
  /** The carry aims this far short of the mirror point, metres: more than rounding to the lattice can add (2.43). */
  short: 2.75,
  /**
   * The step a carry is counted in, metres: two ground cells (a cell is 1.71875 m on every
   * field world; worlds/check.ts holds this to the grids). The vector of a carry is a whole
   * number of these on both axes, and the far side's mottle repeats every one of them.
   */
  lattice: 3.4375,
  /** A rover found further past `reach` than this did not drive there: it is recalled instead of carried. */
  slack: 8,
  /** Loose things (a ball, a broken post) are fetched home this far past the radius: before the bend is whole. */
  loose: 12,
  /**
   * The world's curve as the outpost sees it: `fall` metres down (the rim's own number) at
   * `fallRun` past the radius, growing with the square, and past that a plunge with the cube.
   */
  fallRun: 18,
  plunge: 0.004,
  /**
   * The rover's dome: level within `flat` metres of the rover (the rover, its shadow and its
   * companion are never bent), then `gentle` x d², and from `steepFrom` further on `steep` x
   * d³ on top: what stands 24 m off is some 37 m down, under the dome from any view the
   * camera can take.
   */
  flat: 4,
  gentle: 0.006,
  steepFrom: 8,
  steep: 0.02,
  /**
   * Where the dome's curve ends, metres from the rover, and the straight far slope begins;
   * and how many metres past the radius the rover has driven when that slope is whole (as
   * steep as the curve is at `hinge`). Less than the nearest a carry can put the rover to the
   * radius (`reach` - `short` - 2.5), so the picture is whole on both sides of every carry.
   */
  hinge: 24,
  tailRun: 22,
  /**
   * The mottle of the far side: light and dark patches in a chequer that repeats every
   * `lattice` metres along either axis (so a carry puts the rover down on the patch it was
   * taken from), this much lighter and darker than the plain colour. It is what shows the
   * ground moving under the rover out there, whichever way it drives.
   */
  mottleDepth: 0.06,
  /**
   * The world's own curve can be rolled out of the picture, for a place that shows how the
   * bend works (`claimFlat` in src/core/edge.ts; the workshop on Ceres): the radius the shaders
   * count the drop from is moved outward until no drawn ground lies past it. `flatten`: seconds
   * the roll takes either way (a cut with reduced motion). `flatGuard`: metres inside the
   * radius from which a rover is given the true picture back, whatever was asked: all of it at
   * the radius, so the dome and the carry never meet a flattened world. `flatSpare`: metres
   * past the rim's end the radius is moved to.
   */
  flatten: 2,
  flatGuard: 8,
  flatSpare: 4,
} as const;

/** The `fall` of a world that ends in its own curve; null for every other kind of edge. */
export function edgeFall(world: WorldDef): number | null {
  return world.surface === 'field' && world.rim.kind === 'curve' ? world.rim.fall : null;
}

function smooth(t: number): number {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

/** How much of the bend is the rover's dome, 0 … 1, for a rover `past` metres beyond the radius. */
export function edgeWeight(past: number): number {
  return smooth(past / EDGE.ramp);
}

/** How level the ground is, 0 … 1, `past` metres beyond the radius: the share of the plain's own height taken away. */
export function edgeLevel(past: number): number {
  return smooth((past - EDGE.blendFrom) / (EDGE.level - EDGE.blendFrom));
}

/** How much of an asked-for flattening a rover `past` metres beyond the radius is given, 1 … 0: all of it `flatGuard` inside the radius and further in, none from the radius on. */
export function edgeFlatGuard(past: number): number {
  return 1 - smooth((past + EDGE.flatGuard) / EDGE.flatGuard);
}

/** The world's own curve: metres a point `past` the radius is drawn below where it stands, before the weight. */
export function worldDrop(past: number, fall: number): number {
  if (past <= 0) return 0;
  const t = past / EDGE.fallRun;
  const over = Math.max(0, past - EDGE.fallRun);
  return fall * t * t + EDGE.plunge * over * over * over;
}

/**
 * The rover's dome, its curved part: metres a point `distance` from the rover (on the ground
 * plane) is drawn below where it stands, before the weight. Past `hinge` it grows no more:
 * the far slope takes over from there (`edgeTail`).
 */
export function roverDrop(distance: number): number {
  const d = Math.max(0, Math.min(distance, EDGE.hinge) - EDGE.flat);
  const e = Math.max(0, d - EDGE.steepFrom);
  return EDGE.gentle * d * d + EDGE.steep * e * e * e;
}

/** The slope of the dome's curve where it ends, at `hinge`: what the far slope grows to. */
const BROW_SLOPE = (() => {
  const d = EDGE.hinge - EDGE.flat;
  const e = d - EDGE.steepFrom;
  return 2 * EDGE.gentle * d + 3 * EDGE.steep * e * e;
})();
const BROW_ANGLE = Math.atan(BROW_SLOPE);

/**
 * The far slope: metres of drop per metre beyond `hinge` from the rover, for a rover `past`
 * metres beyond the radius. It is an angle that opens with the square of the way driven, so
 * the far world tips away slowly at first; whole (the dome's own slope at `hinge`) from
 * `tailRun` on. Zero at the radius and inside it.
 */
export function edgeTail(past: number): number {
  if (past <= 0) return 0;
  const t = Math.min(1, past / EDGE.tailRun);
  return Math.tan(BROW_ANGLE * t * t);
}

/**
 * Metres the point (x, z) is drawn below where it stands, for a rover at (roverX, roverZ) on
 * `world`, with the bend's `weight` and far slope `tail` as src/core/edge.ts has them (both 0
 * while the picture is not the rover's own). Zero on a world with another kind of edge. For
 * the few things that place something on the drawn ground from the CPU; the shaders have
 * their own copy.
 */
export function dropAt(world: WorldDef, x: number, z: number, roverX: number, roverZ: number, weight: number, tail: number): number {
  const fall = edgeFall(world);
  if (fall === null) return 0;
  const past = Math.hypot(x - world.center[0], z - world.center[1]) - world.radius;
  let drop = (1 - weight) * worldDrop(past, fall);
  if (weight > 0) {
    const distance = Math.hypot(x - roverX, z - roverZ);
    drop += weight * roverDrop(distance) + tail * Math.max(0, distance - EDGE.hinge);
  }
  return drop;
}

/**
 * Where a point is carried to when it goes round: across the world's centre to the far side,
 * `short` metres short of the mirror point about the circle the rover is carried at, by a
 * vector that is a whole number of `lattice` steps on both axes (see point 3 above). A point
 * just past `reach` lands between 0.3 and 5.2 m short of it. Written to `out`; false on a
 * world with another kind of edge, or at the centre. (It is not its own inverse: it is where
 * a rover going out comes in, and near enough the same place for anything that only wants to
 * know what lies over there.)
 */
export function edgeImage(world: WorldDef, x: number, z: number, out: { x: number; z: number }): boolean {
  if (edgeFall(world) === null) return false;
  const dx = x - world.center[0];
  const dz = z - world.center[1];
  const r = Math.hypot(dx, dz);
  if (r < 1e-6) return false;
  const span = (2 * (world.radius + EDGE.reach) - EDGE.short) / r;
  out.x = x - Math.round((dx * span) / EDGE.lattice) * EDGE.lattice;
  out.z = z - Math.round((dz * span) / EDGE.lattice) * EDGE.lattice;
  return true;
}
