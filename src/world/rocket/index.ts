/**
 * The rocket between the worlds, as parts for the flight and the launch complex to direct:
 *
 *   makeRocket(ctx)           the whole rocket: sections, ramp, shutter, legs, exhaust, lights
 *   makeSection(id)           one loose section, for the crane
 *   makeRocketColliders(ctx)  what is solid about it while it stands
 *   createPadEffects(ctx)     smoke and dust at the pad, and the trail of a climb
 *   makeLaunchTower(ctx)      the service tower with its swing arm
 *   ROCKET_ANCHORS / ROCKET_SHOTS / ROCKET_ENGINES   where things are, and where to look from
 *
 * `?rocketlab=1` (lab.ts) stands all of it on the moon pad.
 */
export { makeRocket, makeSection, ROCKET_ANCHORS, ROCKET_ENGINES, ROCKET_FOOT_RING, ROCKET_SHOTS } from './rocket';
export type { Rocket, RocketAnchor, RocketSection, RocketShot } from './rocket';
export { makeRocketColliders } from './colliders';
export type { RocketColliders } from './colliders';
export { createPadEffects } from './pad-effects';
export type { PadBurstOptions, PadEffects, PadTrailOptions } from './pad-effects';
export { makeLaunchTower, TOWER } from './tower';
export type { LaunchTower } from './tower';
export { BAY, RAMP_FOOT_Z, RAMP_SLOPE, STACK_HEIGHT, STAGE_BASE, configureRocket, disposeHaloTexture, disposeLampPaint } from './shared';
export { disposeSectionGeometry } from './model';
