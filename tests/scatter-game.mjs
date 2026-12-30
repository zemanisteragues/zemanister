// Load the world tables in the same order as tests/game.mjs.
import '../src/worlds/check.ts';
export { distanceToRoad } from '../src/world/roads.ts';
export { createRandom, createSite, Mold } from '../src/world/scatter/shared.ts';
export { Sculpt } from '../src/world/props.ts';
export { buildTracks } from '../src/world/scatter/wayfinding.ts';
export { createRocks } from '../src/world/scatter/rocks.ts';
