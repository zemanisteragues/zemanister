/** Load the world checks first, as in tests/game.mjs, then the live vehicle. */
export { WORLDS, EventBus } from './game.mjs';
export { Physics } from '../src/core/physics.ts';
export { createRover } from '../src/vehicle/rover.ts';
