/**
 * Scatter and wayfinding: everything on the open ground between the places.
 *
 *   scatter/wayfinding.ts   lamp posts, edge studs and direction signs along every road and at
 *                           every fork, and the stud trails that lead off them
 *   scatter/discoveries.ts  eight things to find off the roads, each with a beacon and a card
 *   scatter/rocks.ts        rock gardens on crater lips, boulders, pebbles, loose stones
 *   scatter/rubble.ts       the pebbles in one batch, thinned by size and distance
 *   scatter/stones.ts       the boulders themselves: kit shapes with their colliders
 *   scatter/ambient.ts      survey drones on patrol, marker lights on the far rises
 *   scatter/markers.ts      rim markers for any world (what `dressWorld` stands; the moon's are in ambient.ts)
 *   scatter/sectors.ts      the batches all of that is drawn through, one set per map sector
 *   scatter/glints.ts       all their light halos as one instanced draw call
 *   scatter/furniture.ts    what a lamp post, a sign or a marker needs to break when rammed
 *   scatter/shared.ts       the ground a layer is laid out on, placement queries and the
 *                           geometry merger they all build with
 *
 * Nothing here comes closer than 2 m to a zone disc: the discs belong to the zones. The layout
 * is seeded and derived from the roads, the craters and the terrain, so it follows them if they move.
 *
 * This file composes the MOON's scatter. The site, the sectors, the glints, the stones and the
 * wayfinding take the ground they work on as a parameter (`groundOf`), so another world's
 * dressing composes the same layers; the discoveries, the rock field and the ambient life
 * here are the moon's own.
 */
import * as THREE from 'three';
import { zoneById } from '../config';
import type { GameContext, System } from '../types';
import { createPropSet } from './props';
import { createAmbient } from './scatter/ambient';
import { createDiscoveries } from './scatter/discoveries';
import type { Furniture } from './scatter/furniture';
import { createGlints } from './scatter/glints';
import { createRocks } from './scatter/rocks';
import { createSectors } from './scatter/sectors';
import { createSite, groundOf, type Site } from './scatter/shared';
import { createStones } from './scatter/stones';
import { createWayfinding } from './scatter/wayfinding';

/** Half the angle between the two lanes rovers fly out of Crater Park on, either side of the line from its spawn through its centre. */
const JUMP_FAN = (18 * Math.PI) / 180;
/** A boosted jump comes down up to 15 m past the rim; the lanes stay bare a little further than that. */
const JUMP_RUNOUT = 24;

/** Keep the landing ground of the Crater Park jumps bare: no rock, lamp or sign where a rover comes down. */
function claimJumpLanes(site: Site): void {
  const park = zoneById('playground');
  const along = Math.atan2(park.center[1] - park.spawn.z, park.center[0] - park.spawn.x);
  for (const turn of [-JUMP_FAN, JUMP_FAN]) {
    const ux = Math.cos(along + turn);
    const uz = Math.sin(along + turn);
    // Walk out along the lane; claim from where it leaves the disc.
    let rim = -1;
    for (let d = 0; d < park.radius * 3 && (rim < 0 || d <= rim + JUMP_RUNOUT); d += 3) {
      const x = park.spawn.x + ux * d;
      const z = park.spawn.z + uz * d;
      const outside = Math.hypot(x - park.center[0], z - park.center[1]) > park.radius;
      if (rim < 0 && outside && d > park.radius * 0.5) rim = d;
      if (rim >= 0) site.claim(x, z, 6);
    }
  }
}

/** What stands where on the open ground: for checks that a change left the layout alone. */
export interface ScatterCensus {
  lamps: { x: number; z: number }[];
  /** Roadside signs, and the masts of the signs that hang over the road. */
  signs: { x: number; z: number; hanging: boolean }[];
  markers: { x: number; z: number }[];
  boulders: { x: number; z: number; size: number; pile: boolean }[];
}

export type ScatterSystem = System & {
  /**
   * Everything of the scatter that breaks when rammed, with the handle that breaks it and
   * puts it back: lamp posts ('post'), roadside signs ('sign'), marker lights ('mast').
   */
  readonly breakables: readonly Furniture[];
  census(): ScatterCensus;
};

export function createScatter(ctx: GameContext): ScatterSystem {
  const root = new THREE.Group();
  root.name = 'scatter';
  ctx.scene.add(root);

  // Also sets the kit's detail level and motion preference before anything is built from it.
  const props = createPropSet(ctx, 'scatter-props');
  const ground = groundOf(ctx, 'moon');
  const site = createSite(ctx, ground);
  const sectors = createSectors(ctx.quality.settings.detail, ground);
  const glints = createGlints(256, { still: ctx.reducedMotion });
  root.add(glints.mesh);

  // Order matters: each step claims ground the next ones keep clear of.
  claimJumpLanes(site);
  const wayfinding = createWayfinding(ctx, site, sectors, glints, root);
  const stones = createStones(ctx, sectors, { site });
  const discoveries = createDiscoveries(ctx, site, stones, props, glints, wayfinding, root);
  wayfinding.seal();
  const rocks = createRocks(ctx, site, stones, props, wayfinding.tracks, wayfinding.forks, root);
  const ambient = createAmbient(ctx, site, sectors, glints, wayfinding, discoveries.sites, root);
  sectors.build(root);
  glints.seal();

  const offQuality = ctx.events.on('quality:change', ({ settings }) => {
    sectors.applyDetail(settings.detail);
    ambient.applyDetail(settings.detail);
  });

  const breakables = [...wayfinding.furniture, ...ambient.markers];

  return {
    breakables,
    census() {
      const at = ({ x, z }: { x: number; z: number }): { x: number; z: number } => ({ x, z });
      return {
        lamps: wayfinding.furniture.filter((item) => item.kind === 'post').map(at),
        signs: [
          ...wayfinding.furniture.filter((item) => item.kind === 'sign').map((item) => ({ ...at(item), hanging: false })),
          ...wayfinding.hanging.map((mast) => ({ ...at(mast), hanging: true })),
        ],
        markers: ambient.markers.map(at),
        boulders: stones.placed.map((stone) => ({ ...stone })),
      };
    },
    update(dt, elapsed) {
      props.update(dt, elapsed);
      rocks.update();
      discoveries.update(dt, elapsed);
      ambient.update(dt, elapsed);
      glints.update(elapsed);
      sectors.update(ctx.camera);
    },
    dispose() {
      offQuality();
      breakables.length = 0;
      ambient.dispose();
      rocks.dispose();
      discoveries.dispose();
      stones.dispose();
      wayfinding.dispose();
      sectors.dispose();
      glints.dispose();
      props.dispose();
      root.removeFromParent();
    },
  };
}
