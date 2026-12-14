/**
 * The plant kit: a world's own trees and small plants, in a few lines.
 *
 *   import { createPlants, makeFence } from '../../world/life/plants';
 *   import { VENUS_PLANTS } from '../../world/life/plants/worlds/venus';
 *
 *   // In the pack's `build`, after its ground and its water exist and its settlement is declared:
 *   const fence = makeFence(host.ctx, 'venus', { strips: [course] });      // one fence per world, shared with the beings
 *   await host.install('venus:plants', 'Lighting the ember trees', (ctx) => createPlants(ctx, 'venus', VENUS_PLANTS, { fence }));
 *
 * That is all: `createPlants` registers two layers with `ctx.stream` (what is drawn; what the
 * rover can touch), and what it returns is the system that keeps them alive. Nothing is built
 * until the rover comes near; a cell's plants are the same every time it is built.
 *
 * WHERE THINGS ARE
 *   species.ts      a species: a shape, a size range, where it grows, what it does when driven into
 *   archetypes.ts   thirteen parametric shapes (tiered, cap, crystal, ribbon, fern, puff, reeds,
 *                   bottle, conifer, coral, kelp, flake, mound) and `combine`
 *   worlds/<id>.ts  every world's own species, as a starting point for its builder
 *   layers.ts       the stream layers, the pooled instanced meshes, the touch tests
 *   roster.ts       who holds each world's plants (for what is stood by hand after the fact)
 *   ../fence.ts     where anything may grow or stand
 *   lab.ts          ?lifelab=1: `window.__plantlab` (use, orchard, visit, audit, stats, bench)
 *
 * WHAT IT COSTS, whatever is planted: two draw calls per species (one for a species that is
 * only drawn near), one more in the shadow pass for a species that casts, one shader program
 * for all of them, and triangles only for the cells in view. A cell is planned in pieces
 * of about a millisecond (the fence's part of it, the lattice, the trunks' colliders): 0.1 to
 * 0.5 ms in all with the species sets in `worlds/`. Keep the sum of a world's densities under
 * about 100 per 100 m2 all the same: a denser cell takes more frames to appear.
 *
 * WHAT TO KNOW
 *   - The fence keeps plants out of every liquid body of `ctx.water`, lava lakes included:
 *     pour the world's water before the plants are created.
 *   - A plumb plant on a slope is let into the ground until its downhill side meets it.
 *   - Each cell grows what stands on its own ground, and a trunk keeps its own width from a
 *     cell's edge: trees never stand in one another, nor small plants in a trunk.
 *   - A plant stood by hand (`spots`) is not fenced. Given a `y` it may hang over nothing
 *     (kelp past a deck's edge): it is built with the nearest cell that holds ground.
 */
export { makeFence, FENCE_REACH } from '../fence';
export type { Fence, FenceDisc, FenceOptions, FenceStrip } from '../fence';
export { bottle, cap, combine, conifer, coral, crystal, fern, flake, kelp, mound, puff, reeds, ribbon, shapeGeometry, tiered } from './archetypes';
export type {
  BottleParams,
  CapParams,
  ConiferParams,
  CoralParams,
  CrystalParams,
  FernParams,
  FlakeParams,
  KelpParams,
  MoundParams,
  PlantShape,
  PuffParams,
  ReedParams,
  RibbonParams,
  TieredParams,
} from './archetypes';
export { createPlants, plantLayers } from './layers';
export type { PlantByHand, PlantLayers, PlantOptions, PlantStats } from './layers';
export { onPlants, plantsOf } from './roster';
export type { PlantSpecies, PlantSpot, PlantTouch, PlantWhere } from './species';
export { Sprig } from './sprig';
