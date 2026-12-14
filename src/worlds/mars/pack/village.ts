/**
 * The Canal folk's village: a row of houses cut into the foot of the east rim, away from the
 * mesa's runway, with a yard in front of it and the great cairn in the yard.
 *
 * The ground is Mars's `life.settlement`: the plain east of High Table, between the mesa and
 * the dune sea, the one stretch of open ground that is clear of every place, road and course
 * and far from all three dust devils' patches. The rim rises sheer a few metres behind the
 * disc; each house's rock runs back to it, so the row reads as cut from the cliff and there is
 * no way round behind it, out where the signal fades.
 *
 * A line of small cairns leads there from High Table's foot, and the great cairn's lantern
 * shows from the mesa and from the road.
 *
 *   rowRock()                             the ground under the row's rock: fenced first of all
 *   declareVillage(host, beings, fence)   from `WorldPack.build`, before the plants: the
 *                                         settlement (a site) and its skyline (the cairn)
 *   cairnTrail(fence)                     where the trail cairns stand: fenced before the plants
 *   createCairnTrail                      the trail itself, installed with the world
 */
import * as THREE from 'three';
import { WORLDS, zoneById } from '../../../config';
import type { GameContext, System, WorldHost } from '../../../types';
import { declareSettlement, type Beings, type Settlement } from '../../../world/life';
import type { Fence, FenceDisc, FenceStrip } from '../../../world/life/fence';
import { Sculpt, painted } from '../../../world/props';
import { CANAL_FOLK, FOLK_TONES } from './folk';
import { HOUSE_RADIUS, TOWER_RADIUS, makeCairn, makeCairnTower, makeChannel, makeCliffHouse, makeJars, makeSeat, sculptCairn } from './stonework';

const HOUSES = 4;
/** The row runs north to south and looks west, across the yard, at whoever drives up. */
const ROW_BEARING = 0;
const ROW_FACING = 270;
/**
 * The great cairn stands at the south-west of the yard, this far (east, south) of its middle:
 * beside the way in from High Table, and out of the view of the row from there.
 */
const TOWER_AT = [-4.6, 9.4] as const;
/** The ground counts as the rim once it has risen this much above a house's own floor. */
const RIM_RISE = 3.6;
/**
 * The row as the settlement helper lays it out ('row'): set back from the middle of the disc
 * by the widest footprint and 2.2 m, pitched at two footprints and 0.7 m. What is measured
 * from the houses here follows it.
 */
const ROW_BACK = HOUSE_RADIUS + 2.2;
const ROW_PITCH = 2 * HOUSE_RADIUS + 0.7;
/** From the back of the houses' round footprints to well up the rim: further than their rock can run. */
const ROCK_DEPTH = 12.4;

/** How far the rock behind the `index`th house of the row runs before it is in the rim. */
function rockBehind(ctx: GameContext, center: readonly [number, number], index: number): number {
  const x = center[0] + ROW_BACK;
  const z = center[1] - (index - (HOUSES - 1) / 2) * ROW_PITCH;
  const floor = ctx.terrain.heightAt(x, z);
  for (let back = 2; back <= 18; back += 0.5) {
    if (ctx.terrain.heightAt(x + back, z) - floor > RIM_RISE) return back + 1.4;
  }
  return 8;
}

/**
 * The ground under the rock the houses are cut from, behind their fronts: for the fence,
 * before the village is declared. The settlement helper knows a house only as the round
 * footprint of its front room, and the east side of the yard's disc lies under that rock:
 * left unfenced, a seat or a lamp is stood inside the cliff and the folk walk in through the
 * walls to reach it.
 */
export function rowRock(): FenceStrip[] {
  const ground = WORLDS.mars.life.settlement;
  if (!ground) return [];
  const half = ROCK_DEPTH / 2;
  const x = ground.center[0] + ROW_BACK + HOUSE_RADIUS + half;
  const reach = ((HOUSES - 1) / 2) * ROW_PITCH + 1.5;
  return [{ from: [x, ground.center[1] - reach], to: [x, ground.center[1] + reach], halfWidth: half }];
}

/** Declare the village as a site of Mars, and give back the settlement (its `skyline` is installed by the pack). */
export function declareVillage(host: WorldHost, beings: Beings | null, fence: Fence): Settlement {
  const ground = WORLDS.mars.life.settlement;
  const center = ground?.center ?? WORLDS.mars.center;
  return declareSettlement(host, {
    beings,
    fence,
    id: 'mars:canal-row',
    label: 'Cutting houses into the rim',
    layout: { kind: 'row', bearing: ROW_BEARING, facing: ROW_FACING },
    dwellings: [{ make: (i) => makeCliffHouse({ variant: i, back: rockBehind(host.ctx, center, i) }), count: HOUSES, radius: HOUSE_RADIUS, door: HOUSE_RADIUS + 1.5 }],
    furniture: [
      { make: (i) => makeChannel(i), count: 2, radius: 1.8, spot: 'tend', solid: false },
      { make: (i) => makeCairn(i), count: 2, radius: 0.8, spot: 'mend' },
      { make: (i) => makeJars(i), count: 2, radius: 0.75, spot: 'carry', where: 'rim' },
      { make: () => makeSeat(), count: 1, radius: 0.85, spot: 'rest', where: 'rim' },
    ],
    lights: { color: FOLK_TONES.light, count: 4, height: 1.3 },
    people: [{ species: CANAL_FOLK, count: 12 }],
    roam: { species: CANAL_FOLK, count: 2, inner: 30, outer: 105 },
    skyline: [{ make: () => makeCairnTower(), radius: TOWER_RADIUS, offset: TOWER_AT }],
  });
}

/* -------------------------------------------------------------- the trail */

/** Cairns between High Table's foot and the yard, and how far each keeps from anything else. */
const TRAIL = { count: 4, keep: 1.6, from: 30, short: 6 } as const;

export interface TrailCairn {
  x: number;
  z: number;
  variant: number;
  size: number;
}

/**
 * Where the trail's cairns stand: evenly along the line from High Table's foot disc to the
 * village's yard, each moved to the nearest ground that is nobody's (`fence`). Pure: the same
 * every time Mars is built.
 */
export function cairnTrail(fence: Fence): TrailCairn[] {
  const ground = WORLDS.mars.life.settlement;
  if (!ground) return [];
  const foot = zoneById('mesa').center;
  const dx = ground.center[0] - foot[0];
  const dz = ground.center[1] - foot[1];
  const length = Math.hypot(dx, dz);
  const to = length - ground.radius - TRAIL.short;
  const cairns: TrailCairn[] = [];
  for (let i = 0; i < TRAIL.count; i++) {
    const along = TRAIL.from + ((to - TRAIL.from) * i) / (TRAIL.count - 1);
    const spot = fence.nearest(foot[0] + (dx / length) * along, foot[1] + (dz / length) * along, TRAIL.keep, 8);
    if (spot) cairns.push({ x: spot.x, z: spot.z, variant: i, size: 0.8 + 0.12 * (i % 2) });
  }
  return cairns;
}

/** The ground the trail takes, for the fence. */
export function trailDiscs(cairns: readonly TrailCairn[]): FenceDisc[] {
  return cairns.map((cairn) => ({ center: [cairn.x, cairn.z] as const, radius: 0.9 }));
}

/** The trail: every cairn in one mesh, each solid. Installed with the world, so it shows from High Table at once. */
export function createCairnTrail(ctx: GameContext, cairns: readonly TrailCairn[]): System {
  const sculpt = new Sculpt();
  const colliders: ReturnType<GameContext['physics']['addStatic']>[] = [];
  for (const cairn of cairns) {
    const y = ctx.terrain.heightAt(cairn.x, cairn.z);
    const top = sculptCairn(sculpt, cairn.x, y, cairn.z, cairn.variant, cairn.size);
    const half = (top - y) / 2;
    colliders.push(ctx.physics.addStatic(ctx.rapier.ColliderDesc.cylinder(half, 0.5 * cairn.size), { position: { x: cairn.x, y: y + half, z: cairn.z } }));
  }
  const geometry = sculpt.build();
  const mesh: THREE.Mesh | null = cairns.length > 0 ? painted(geometry) : null;
  if (mesh) {
    mesh.name = 'mars-cairn-trail';
    ctx.scene.add(mesh);
  }
  return {
    dispose() {
      for (const collider of colliders) ctx.physics.removeStatic(collider);
      colliders.length = 0;
      mesh?.removeFromParent();
      geometry.dispose();
    },
  };
}
