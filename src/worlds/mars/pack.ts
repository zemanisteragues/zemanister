/**
 * Mars's code: fetched the first time the visitor goes there (WORLD_PACKS), never at boot.
 *
 * For the whole world it installs, in this order:
 *   the kit's programs, parked, so that what is built later compiles nothing;
 *   the dressing (rocks, markers, weather: seen from everywhere on Mars), and the
 *   tumbleweeds that roll with its dust devils;
 *   the life of Mars: the Canal folk (their herd, the great cairn of their village and the
 *   trail of cairns that leads to it), the herd of the settlers who live in the colony row,
 *   and the plants (bottle trees and rust thorns over the free ground, built by cell round
 *   the rover). All of it asks one fence, made after the dressing, which knows the rocks,
 *   the finds and the courses as well as the data.
 *
 * Its places are sites. The base is the port: built with the world, the chapter boards with
 * it. The canyon, the mesa and the dunes are single blocks (six to forty milliseconds each
 * on a fast desktop, over what may run while the visitor drives: STREAM.maxStep), and each
 * draws with programs of its own, so they are `eager` as well: built with the world, during
 * the flight or behind the curtain. The village is the one place written in slices with the
 * kit's programs: it is built in the background, nearest first. The colony row
 * (world/mars/colony.ts) is a place of its own on the disc the data keeps for it; it stands
 * in view of the port, so it is `eager` too, and is written in slices all the same.
 */
import { MARS_X } from '../../config';
import type { GameContext, System, WorldPack, ZoneId } from '../../types';
import { parkKit } from '../../world/dress';
import { createBeings } from '../../world/life';
import { createPlants } from '../../world/life/plants';
import { marsPlants } from '../../world/life/plants/worlds/mars';
import { createMarsBase } from '../../world/mars/base';
import { createCanyon } from '../../world/mars/canyon';
import { COLONY, SETTLER, SETTLER_CAPACITY, createColony } from '../../world/mars/colony';
import { createMarsDressing, type MarsDressing } from '../../world/mars/dressing';
import { createDunes } from '../../world/mars/dunes';
import { createMesa } from '../../world/mars/mesa';
import { createMarsChapter } from './pack/chapter';
import { createMarsExhibit } from './pack/exhibit';
import { CANAL_FOLK } from './pack/folk';
import { marsGround, warmFence } from './pack/ground';
import { createTumbleweeds } from './pack/tumbleweeds';
import { cairnTrail, createCairnTrail, declareVillage, rowRock, trailDiscs } from './pack/village';
import { MARS_COLONY } from './places';

interface Place {
  id: ZoneId;
  label: string;
  create: (ctx: GameContext) => System;
  /** The ground it really builds on, where that is more than its zone's disc. */
  center?: readonly [number, number];
  radius?: number;
}

/**
 * In the order their systems update, which is the order they were always installed in. The
 * courses of the three activity places run far out of their zones' discs (the canyon's right
 * across the plain): each is given the circle round everything it builds, so that it is awake
 * wherever the rover is on its course.
 */
const PLACES: readonly Place[] = [
  { id: 'base', label: 'Pitching Touchdown Base', create: createMarsBase },
  { id: 'canyon', label: 'Surveying the canyon', create: createCanyon, center: [MARS_X - 62, -44], radius: 190 },
  { id: 'mesa', label: 'Grading the mesa ramp', create: createMesa, center: [MARS_X + 92, -55], radius: 150 },
  { id: 'dunes', label: 'Burying samples in the dunes', create: createDunes, center: [MARS_X + 99, 105], radius: 86 },
];

/** The Canal folk of the village, their roamers and room to spare. */
const FOLK_CAPACITY = 18;

const pack: WorldPack = {
  // The kit, the dressing, the tumbleweeds, the folk, the cairn, the trail, the plants, the four places, the chapter boards, the guitar and the colony row.
  steps: 7 + PLACES.length + 3,
  async build(host) {
    await host.install('mars:kit', 'Unpacking the kit', (ctx): System => {
      const swatch = parkKit(ctx);
      return { dispose: () => swatch.dispose() };
    });
    const dressing = await host.install('mars:dressing', 'Dusting off Mars', createMarsDressing);
    await host.install('mars:tumbleweeds', 'Loosing the tumbleweeds', createTumbleweeds);

    // One fence for everything that lives here, made once the rocks and the finds stand.
    const { fence, patches } = marsGround(host.ctx, dressing);
    const trail = cairnTrail(fence);
    // The trail's cairns, and the cliff the village's houses are cut from: nobody's ground.
    fence.add({ discs: trailDiscs(trail), strips: rowRock() });

    // Two peoples: the Canal folk, whose world it is, and the settlers of the colony row (no shadow: two draw calls for all of them).
    const folk = await host.install('mars:folk', 'Waking the Canal folk', (ctx) =>
      createBeings(ctx, 'mars', {
        fence,
        species: [
          { def: CANAL_FOLK, capacity: FOLK_CAPACITY },
          { def: SETTLER, capacity: SETTLER_CAPACITY, shadow: false },
        ],
      }),
    );
    const village = declareVillage(host, folk, fence);
    await host.install('mars:great-cairn', 'Stacking the great cairn', village.skyline);
    // Nothing more is fenced from here on: the whole fence is worked out now, behind the curtain.
    await warmFence(host, fence);
    await host.install('mars:cairn-trail', 'Marking the way to the village', (ctx) => createCairnTrail(ctx, trail));
    await host.install('mars:plants', 'Planting bottle trees', (ctx) => createPlants(ctx, 'mars', marsPlants(patches), { fence }));

    for (const place of PLACES) {
      host.site({ id: place.id, center: place.center, radius: place.radius, eager: true }, async (site) => {
        await site.install(`mars:${place.id}`, place.label, place.create);
        // The chapter about the owner is read at the port.
        if (place.id === host.world.port) {
          const boards = await site.install('mars:chapter', 'Standing the chapter boards', createMarsChapter);
          if (boards) await site.install('mars:exhibit', 'Tuning the guitar', (ctx) => createMarsExhibit(ctx, boards));
        }
      });
    }

    // The colony row. Its disc is bare ground in the world's data (a `clear` strip), so the
    // fence above already keeps the plants and the Canal folk's roamers off it.
    host.site({ id: COLONY.id, center: MARS_COLONY.from, radius: MARS_COLONY.halfWidth, eager: true, wake: COLONY.wake, label: COLONY.label }, async (site) => {
      await site.install(COLONY.id, COLONY.label, (ctx) =>
        createColony(ctx, {
          center: MARS_COLONY.from,
          radius: MARS_COLONY.halfWidth,
          beings: folk,
          fence,
          census: (dressing as Partial<MarsDressing> | null)?.census?.() ?? null,
          breath: () => site.breath(),
        }),
      );
    });
  },
};

export default pack;
