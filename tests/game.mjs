/**
 * Entry for Node tests that use the game's world data. Load the world checks first,
 * as in CI. Starting Vite's module runner at config.ts instead reaches the roads
 * through the crater validator before the Moon's road table is available.
 */
export { checkWorlds } from '../src/worlds/check.ts';
export { WORLD_IDS, WORLD_LIST, WORLDS } from '../src/config.ts';
export { BEND } from '../src/render/bend.ts';
export { worldSpec } from '../src/world/terrain/spec.ts';
export { buildField } from '../src/world/terrain/field.ts';
export { buildSurface } from '../src/world/terrain/surface.ts';
export { createAtmosphere } from '../src/world/sky/atmosphere.ts';
export { createClouds } from '../src/world/sky/clouds.ts';
export { cloneLook, lookOf, mixLook, spaceNear } from '../src/world/sky/looks.ts';
export * from '../src/vehicle/tuning.ts';
export * from '../src/contract/edge.ts';
export * from '../src/contract/ring.ts';
export { EventBus } from '../src/core/events.ts';
export { createWorlds } from '../src/core/worlds.ts';
export { createActivities, formatResult, medalFor } from '../src/core/activities.ts';
export { poseRun } from '../src/core/ghosts/replay.ts';
export { GhostRecorder } from '../src/core/ghosts/recorder.ts';
export { encodeGhost, decodeGhost, STRIDE } from '../src/core/ghosts/codec.ts';
export { GHOST } from '../src/contract/ghost.ts';
export { TOUR, TOUR_KEYS } from '../src/contract/tour.ts';
export * as tourStore from '../src/core/tour/store.ts';
export { planRoutes, routeFrom, suggest, legSeconds } from '../src/core/tour/route.ts';
export { makeCell, cellIndex, cellRandom, cellKey } from '../src/core/stream/cells.ts';
export { makeTextMaterial } from '../src/world/text.ts';
export { paintTextMaterial, signMaterial } from '../src/world/zones/landing/signage.ts';
export { fadeAsSheet, InkTexture } from '../src/render/lettering.ts';
export { PROJECTION_JITTER, SCREEN_INK_ALPHA } from '../src/render/screen.ts';
