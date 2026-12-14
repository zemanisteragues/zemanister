/**
 * Every world's plants in one table, for the lab (which shows them all on the moon). A world's
 * pack imports its own file from `./worlds`, so that it carries only its own species.
 */
import type { WorldId } from '../../../types';
import type { PlantSpecies } from './species';
import { BLACKHOLE_PLANTS } from './worlds/blackhole';
import { CERES_PLANTS } from './worlds/ceres';
import { EARTH_PLANTS } from './worlds/earth';
import { JUPITER_PLANTS } from './worlds/jupiter';
import { MARS_PLANTS } from './worlds/mars';
import { MERCURY_PLANTS } from './worlds/mercury';
import { MOON_PLANTS } from './worlds/moon';
import { NEPTUNE_PLANTS } from './worlds/neptune';
import { PLUTO_PLANTS } from './worlds/pluto';
import { SATURN_PLANTS } from './worlds/saturn';
import { URANUS_PLANTS } from './worlds/uranus';
import { VENUS_PLANTS } from './worlds/venus';
import { WHEEL_PLANTS } from './worlds/wheel';

export const WORLD_PLANTS: Readonly<Record<WorldId, readonly PlantSpecies[]>> = {
  mercury: MERCURY_PLANTS,
  venus: VENUS_PLANTS,
  earth: EARTH_PLANTS,
  moon: MOON_PLANTS,
  wheel: WHEEL_PLANTS,
  mars: MARS_PLANTS,
  ceres: CERES_PLANTS,
  jupiter: JUPITER_PLANTS,
  saturn: SATURN_PLANTS,
  uranus: URANUS_PLANTS,
  neptune: NEPTUNE_PLANTS,
  pluto: PLUTO_PLANTS,
  blackhole: BLACKHOLE_PLANTS,
};
