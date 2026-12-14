/**
 * The moon's life, for its pack: the Burrowers and their burrows by the western rim, and the
 * Moonshrooms and glass lilies of the open ground.
 *
 * ONE FENCE for all of it. The world's data keeps life off the twelve discs (the lake and the
 * circuit lie inside theirs), the roads, the pad's apron and the burrows' own ground. What
 * the data does not say is what the scatter put on the open ground long before there was
 * any life: the eight finds, the lamps, the signs and their sight lines, the stud trails, the
 * landing lanes of Crater Park, every boulder and pile, and the loose standing stones. All
 * of that goes into the fence here, before anything is planted or stood.
 */
import * as THREE from 'three';
import { zoneById } from '../../../config';
import type { GameContext, WorldHost } from '../../../types';
import { makeFence, type Fence, type FenceDisc } from '../../../world/life/fence';
import { MOON_LIFE_STEPS, declareMoonLife } from '../../../world/life/moon';
import { createPlants } from '../../../world/life/plants';
import type { PlantLayers, PlantSpecies } from '../../../world/life/plants';
import { MOON_PLANTS, MOON_TRUNK_ROAD_BERTH } from '../../../world/life/plants/worlds/moon';
import { scatterClaims } from '../../../world/scatter/shared';
import { createCrowns } from './crowns';

/** `host.install` calls made here: those of the burrows and their people, the plants, and the elders' caps for the camera. */
export const LIFE_STEPS = MOON_LIFE_STEPS + 2;

/**
 * Room kept round a loose stone, metres. The stone itself is 0.4 m wide; the fence reads its
 * ground on a 2 m lattice, and a circle of less than 1.42 m can lie between four lattice
 * points and never be seen.
 */
const LOOSE_STONE_ROOM = 1.5;

/**
 * The loose standing stones beside the roads. The scatter claims no ground for them (they
 * are knocked away), so they are read off the instanced mesh they are drawn from, where they
 * stand when the moon is built.
 */
function looseStones(root: THREE.Object3D): FenceDisc[] {
  const mesh = root.getObjectByName('scatter-loose-rocks');
  if (!(mesh instanceof THREE.InstancedMesh)) return [];
  const discs: FenceDisc[] = [];
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    discs.push({ center: [matrix.elements[12], matrix.elements[14]], radius: LOOSE_STONE_ROOM });
  }
  return discs;
}

/** The moon's fence. Make it after the scatter is built: it reads what the scatter claimed. */
export function moonFence(ctx: GameContext): Fence {
  const claimed = scatterClaims('moon');
  // The scatter files its claims for lookup on the first question: asked here, with the load, not by the first cell planted.
  claimed(0, 0);
  return makeFence(ctx, 'moon', { gap: claimed, discs: looseStones(ctx.scene) });
}

/**
 * The moon's species as its pack plants them: what stops the rover (the elders' trunks) keeps
 * its berth from the roads, which takes the fence to measure.
 */
function moonPlants(fence: Fence): readonly PlantSpecies[] {
  const offRoads = (x: number, z: number): boolean => fence.roadGap(x, z) >= MOON_TRUNK_ROAD_BERTH;
  return MOON_PLANTS.map((species) => (species.touch === 'solid' && species.where ? { ...species, where: { ...species.where, only: offRoads } } : species));
}

/**
 * Install the moon's life with the world: call it from the pack's `build`, after the scatter.
 * The beings, the plants and what keeps the camera out of the elders' caps (crowns.ts) are
 * installed here; the burrows are declared as a site.
 *
 * Then the cells round the landing pad are asked for, behind the loading card. Every visit
 * starts there, and nothing else warms the home world's cells before its first frame: left
 * to the stream they are built in the first frames the visitor sees, forty-odd milliseconds
 * of work, eight of them in each of the two heaviest frames of the visit. The warm is not
 * waited for: it works at the pace of frames, and while the twelve places are built after
 * this it has all the frames it needs and adds nothing to the wait.
 *
 * It hands back the fence and the plants: the pack's meteor showers (world/meteors) keep
 * their craters clear of both.
 */
export async function installMoonLife(host: WorldHost): Promise<{ fence: Fence; plants: PlantLayers | null }> {
  const fence = moonFence(host.ctx);
  await declareMoonLife(host, fence);
  const species = moonPlants(fence);
  const plants = (await host.install('moon:plants', 'Seeding the moonshrooms', (ctx) => createPlants(ctx, 'moon', species, { fence }))) as PlantLayers | null;
  // Nothing to mind where nothing was planted (the plants left out by ?skip).
  await host.install('moon:crowns', 'Minding the caps', (ctx) => (plants ? createCrowns(ctx, plants, species) : {}));
  const { spawn } = zoneById(host.world.home);
  void host.ctx.stream.warm({ world: 'moon', x: spawn.x, z: spawn.z });
  return { fence, plants };
}
