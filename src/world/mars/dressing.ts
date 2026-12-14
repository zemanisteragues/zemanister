/**
 * Dressing Mars: everything between the places.
 *
 *   dressing/fence.ts    whose ground is whose: what the dressing keeps off, from config
 *   dressing/rocks.ts    the rust-coloured rock field, pebbles and loose stones
 *   dressing/markers.ts  blinking masts round the edge of the drivable ground
 *   dressing/weather.ts  dust devils on the open plain
 *   dressing/finds.ts    three small things to find off the roads
 *
 * The roadside furniture is the moon's own code (world/scatter): amber lamps, studs in the
 * colour of the place ahead and a sign at each end, on the three roads out of the base. The
 * canyon road and the runway up the mesa are courses, and their places dress them.
 *
 * It adds no shader of its own: every material here is one the moon already draws (the kit's
 * paint, the scatter's light and pool materials, glints, sign faces, the hologram additive),
 * so arriving on Mars compiles nothing.
 *
 * Installed for Mars: updated only while the rover is there, drawn only while Mars is shown.
 */
import * as THREE from 'three';
import { zoneById } from '../../config';
import type { GameContext, System } from '../../types';
import { createPropSet } from '../props';
import type { Furniture } from '../scatter/furniture';
import { createGlints } from '../scatter/glints';
import { createSectors } from '../scatter/sectors';
import { createSite, groundOf } from '../scatter/shared';
import { createStones } from '../scatter/stones';
import { createWayfinding } from '../scatter/wayfinding';
import { DRESSED_ROADS, createFence, fenced } from './dressing/fence';
import { createFinds } from './dressing/finds';
import { createRimMarkers } from './dressing/markers';
import { createMarsRocks } from './dressing/rocks';
import { createWeather } from './dressing/weather';

/** Every lamp on Mars burns the same amber: in this haze a far lamp is a point of colour, and one colour reads as "road". */
const LAMP_COLOR = '#ffb061';
/** Further apart than the moon's 10.5 m. */
const LAMP_SPACING = 16;
/** Multiplies the kit's moon-grey rock into the rust of WORLDS.mars.ground. */
const ROCK_TINT = '#ffa468';
/**
 * Clear ground kept between the village's yard and the nearest boulder or pile, metres: the
 * passage the rock field keeps between any two of its own. The yard has no kerb; a boulder a
 * few metres off its edge stands in the way in.
 */
const YARD_BERTH = 5;
/** A broken lamp, sign or marker this close to the rover is not put back when a run starts, metres (as on every dressed world). */
const RESTORE_BERTH = 5.5;

/** What stands where, for checks that nothing strayed onto a place's ground. */
export interface MarsCensus {
  lamps: { x: number; z: number }[];
  signs: { x: number; z: number }[];
  markers: { x: number; z: number }[];
  boulders: { x: number; z: number; size: number; pile: boolean }[];
  loose: { x: number; z: number }[];
  pebbles: number;
  finds: { id: string; x: number; z: number; pad: { x: number; z: number } }[];
  /** Where each dust devil is now, the middle of its patch and how far it strays from it. */
  devils: { x: number; z: number; home: { x: number; z: number }; reach: number }[];
  devilsDrawn: number;
  /** The ground kept off, by name, with a function for measuring any point against it. */
  keeps: { id: string; gap(x: number, z: number): number }[];
}

export type MarsDressing = System & {
  /** Everything of the dressing that breaks when rammed: lamp posts ('post'), signs ('sign'), rim markers ('mast'). */
  readonly breakables: readonly Furniture[];
  census(): MarsCensus;
};

export function createMarsDressing(ctx: GameContext): System {
  // Mars may have failed to build (the moon then answers for it): nothing to dress.
  if (ctx.terrain.of('mars').world !== 'mars') return {};

  const root = new THREE.Group();
  root.name = 'mars-dressing';
  // The sector batches range-cull themselves; core/farcull must leave them alone.
  root.userData.selfCulled = true;
  ctx.scene.add(root);

  // Also sets the kit's detail level and motion preference before anything is built from it.
  const props = createPropSet(ctx, 'mars-dressing-props');
  const whole = groundOf(ctx, 'mars');
  const fence = createFence('mars');
  // The layers are laid out on the roads the dressing dresses, and treat the fence as zone ground.
  const site = fenced(createSite(ctx, whole), { ...whole, paths: whole.paths.filter((path) => DRESSED_ROADS.includes(path.id)) }, fence);
  const sectors = createSectors(ctx.quality.settings.detail, whole);
  const glints = createGlints(96, { still: ctx.reducedMotion, name: 'mars-glints' });
  root.add(glints.mesh);

  // Order matters: each step claims ground the next ones keep clear of.
  const wayfinding = createWayfinding(ctx, site, sectors, glints, root, { lampColor: () => LAMP_COLOR, lampSpacing: LAMP_SPACING, signReach: 6 });
  const stones = createStones(ctx, sectors, { site, tint: ROCK_TINT, berth: YARD_BERTH });
  const finds = createFinds(ctx, site, fence, props, glints, wayfinding);
  wayfinding.seal();
  const rocks = createMarsRocks(ctx, site, fence, sectors, stones, props, wayfinding.tracks, root);
  const rim = createRimMarkers(ctx, site, sectors, glints);
  const weather = createWeather(ctx, site, fence, root, finds.sites);
  finds.setDevils(() => weather.active);
  sectors.build(root);
  glints.seal();

  const breakables = [...wayfinding.furniture, ...rim.markers];

  const offQuality = ctx.events.on('quality:change', ({ settings }) => {
    sectors.applyDetail(settings.detail);
    weather.applyDetail(settings.detail);
  });
  // The service puts back what lies broken on a place's disc when a run starts there. The
  // dressing stands outside every disc, so it puts its own back, for any run on Mars.
  const offActivity = ctx.events.on('activity:start', ({ id }) => {
    const def = ctx.activities.defs.find((candidate) => candidate.id === id);
    if (!def || zoneById(def.zone).world !== 'mars') return;
    const rover = ctx.rover?.position;
    for (const item of breakables) {
      if (!item.handle.broken) continue;
      // Not the one the rover stands on or beside: it would come back through the hull and
      // throw the rover aside. The service puts that one back later, when the rover has gone.
      if (rover && (item.x - rover.x) ** 2 + (item.z - rover.z) ** 2 < RESTORE_BERTH * RESTORE_BERTH) continue;
      item.handle.restore();
    }
  });

  const system: MarsDressing = {
    breakables,
    census() {
      const at = ({ x, z }: { x: number; z: number }): { x: number; z: number } => ({ x, z });
      return {
        lamps: wayfinding.furniture.filter((item) => item.kind === 'post').map(at),
        signs: wayfinding.furniture.filter((item) => item.kind === 'sign').map(at),
        markers: rim.markers.map(at),
        boulders: stones.placed.map((stone) => ({ ...stone })),
        loose: rocks.loose.map(at),
        pebbles: rocks.pebbles,
        finds: finds.sites.map((find) => ({ id: find.id, x: find.x, z: find.z, pad: { ...find.pad } })),
        devils: weather.devils.map((devil) => ({ x: devil.px, z: devil.pz, home: { x: devil.x, z: devil.z }, reach: devil.reach })),
        devilsDrawn: weather.active,
        keeps: fence.keeps.map((keep) => ({ id: keep.id, gap: keep.gap })),
      };
    },
    // What the dust devils do to the rover and to loose things belongs in the physics step.
    fixedUpdate(dt) {
      weather.fixedUpdate(dt);
    },
    update(dt, elapsed) {
      props.update(dt, elapsed);
      rocks.update();
      finds.update(dt, elapsed);
      weather.update(dt, elapsed);
      glints.update(elapsed);
      sectors.update(ctx.camera);
    },
    dispose() {
      offQuality();
      offActivity();
      breakables.length = 0;
      weather.dispose();
      rim.dispose();
      rocks.dispose();
      finds.dispose();
      stones.dispose();
      wayfinding.dispose();
      sectors.dispose();
      glints.dispose();
      props.dispose();
      root.removeFromParent();
    },
  };
  return system;
}
