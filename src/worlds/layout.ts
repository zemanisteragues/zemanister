/**
 * Where every world stands in the one scene, and the two directions in the sky that every
 * world shares.
 *
 * A leaf module: it reads only the ids. Each world's data files take their centre from
 * CENTERS and write positions as centre plus offset.
 *
 * THE LATTICE. Every centre is a point of a 1000 m square lattice. A world's whole ground is
 * at most 900 m square, so two neighbours' grounds are never nearer than 100 m, each ground
 * lies inside its own nearest-centre cell (which is what makes `worldAt` right), and
 * everything stays below 4096 m on both axes: beyond that a 32-bit float steps by half a
 * millimetre and the physics is worse than on Mars, which is the furthest world tested.
 * The moon stays at the origin and Mars where it always was, 3 km east.
 */
import type { WorldId } from '../contract/ids';

/** Spacing of the lattice the centres stand on, metres. */
export const LATTICE = 1000;
/** No ground may be wider than this, metres. */
export const MAX_GROUND = 900;
/** No ground may reach this far from the scene's origin on either axis, metres. */
export const MAX_COORDINATE = 4096;

/** Centre of every world in scene coordinates: [x, z]. North is -Z, east is +X. */
export const CENTERS = {
  mercury: [2000, 0],
  venus: [-1000, -1000],
  earth: [0, -1000],
  moon: [0, 0],
  // The Wheel (a strip 756 m long from north to south, rolled up in the picture): north of Mercury, east of Jupiter.
  wheel: [2000, -1000],
  mars: [3000, 0],
  jupiter: [1000, -1000],
  saturn: [1000, 0],
  uranus: [1000, 1000],
  neptune: [0, 1000],
  pluto: [-1000, 1000],
  blackhole: [-1000, 0],
  ceres: [2000, 1000],
} as const satisfies Record<WorldId, readonly [number, number]>;

/**
 * Where the sun stands, on EVERY world: bearing in degrees clockwise from north (-Z),
 * elevation in degrees above the horizon. East-south-east and low, so shadows run long across
 * a northbound view. A world's look sets the sun's size and colour, never its direction.
 */
export const SUN = { bearing: 115, elevation: 31 } as const;

/**
 * Where the home planet hangs in the moon's sky and how large it is (angular radius), degrees.
 * A little west of north, so it hangs over the road out of the landing pad. The moon's rim
 * dips under it, the start screen is framed on it, and it is the default direction of a
 * look's second light (`shineFrom`).
 */
export const HOME_PLANET = { bearing: -9, elevation: 18.5, angularRadius: 12 } as const;
