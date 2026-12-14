/**
 * Pluto's code: fetched the first time the visitor goes there (WORLD_PACKS), never at boot.
 *
 * For the whole world it installs the dressing (lamps along the two tracks, rim markers, the
 * streamed ice rocks of the highland), the Lanternkeepers, the great lantern of their village,
 * the plants, the geysers of the heart, which are this world's weather (seen and heard from
 * everywhere on it, and at work whether a run is on or not), and what the feel data cannot
 * say of its air and its ice (two pushes on the rover). Its places are sites: Far
 * Post (the port, built with the world), the village, the start of Hang time at the head of
 * the track, and the last post at the far rim.
 */
import type { WorldPack } from '../../types';
import { dressWorld, makeChapterBoards, makePort } from '../../world/dress';
import { createBeings, declareSettlement } from '../../world/life';
import { makeFence } from '../../world/life/fence';
import { createPlants } from '../../world/life/plants';
import { PLUTO_PLANTS } from '../../world/life/plants/worlds/pluto';
import { onHeart } from './ground';
import { createAir } from './pack/air';
import { createPlutoExhibit } from './pack/exhibit';
import { createLastPost } from './pack/extras';
import { createGeysers } from './pack/geysers';
import { createHang } from './pack/hang';
import { FAR_POST, HANG_BOARD, HANG_SITE, LAST_POST, LAST_POST_SITE } from './pack/layout';
import { LANTERNKEEPER, makeGreatLantern, makeIceHut, makeIceSeat, makeIceStack, makeLanternRack, makeSled } from './pack/people';
import { createFarPost, createPostHouse, createWayOn } from './pack/port';
import { WARM } from './pack/tones';

const WORLD = 'pluto';

/** Ground of the pack's own that rocks, plants and beings keep off: what stands outside the port's disc and off the tracks. */
const KEEP = {
  discs: [
    // Only the cairn's own ground: its two keepers walk about just outside it.
    { center: [FAR_POST.x, FAR_POST.z] as const, radius: 3.4 },
    { center: [LAST_POST.x, LAST_POST.z] as const, radius: 7 },
    { center: [HANG_BOARD.x, HANG_BOARD.z] as const, radius: 4 },
  ],
};

const pack: WorldPack = {
  // The dressing, the beings, the great lantern, the plants, the geysers and the air; and the port's six.
  steps: 12,
  async build(host) {
    const dressing = await host.install('pluto:dressing', 'Chipping ice', (ctx) =>
      dressWorld(ctx, WORLD, {
        roads: { lampColor: () => WARM, lampSpacing: 13 },
        markers: { count: 8 },
        // Rock only on the highland: the heart is a smooth plain, and where a thrown rover comes down.
        // (One loose stone a cell by the tracks, not two: both come to life in one step of the
        // touch ring, and two took 5.8 ms of the 6 a step may take.)
        rocks: { boulders: 6, piles: 0.5, pebbles: 150, loose: 1, rim: 0.6, where: (x, z) => (onHeart(x, z) ? 0 : 1) },
        keep: KEEP,
      }),
    );
    // One fence for everything that lives here: the data, the pack's own ground, and the dressing's rocks, lamps and signs.
    const fence = dressing ? dressing.lifeFence() : makeFence(host.ctx, WORLD, KEEP);

    const folk = await host.install('pluto:beings', 'Waking the Lanternkeepers', (ctx) => createBeings(ctx, WORLD, { fence, species: [{ def: LANTERNKEEPER, capacity: 24 }] }));
    const village = declareSettlement(host, {
      beings: folk,
      label: 'Lighting the village',
      // The ring opens to the south-east, where the track from the station comes in.
      layout: { kind: 'ring', at: 0.68, open: { bearing: 137, width: 80 } },
      dwellings: [
        { make: (i) => makeIceHut({ radius: 2.3, variant: i }), count: 4, radius: 2.6, door: 3.5 },
        { make: (i) => makeIceHut({ radius: 1.8, variant: i + 1 }), count: 2, radius: 2.1, door: 2.9 },
      ],
      furniture: [
        { make: (i) => makeLanternRack(i), count: 2, radius: 1.0, spot: 'tend' },
        // Beside the huts, not out at the rim: the rim's free ground is the gap the track comes in by.
        { make: (i) => makeIceStack(i), count: 2, radius: 0.95, spot: 'mend', where: 'doors' },
        { make: () => makeSled(), count: 1, radius: 0.9, spot: 'carry' },
        { make: () => makeIceSeat(), count: 2, radius: 0.7, spot: 'rest' },
      ],
      // No lamp posts of the kit's: every hut hangs its own lantern, and a short post in the gap
      // between two domes held up a rover that had climbed them, wheels in the air (at 4 m/s).
      people: [{ species: LANTERNKEEPER, count: 12 }],
      roam: { species: LANTERNKEEPER, count: 3, inner: 30, outer: 105 },
      skyline: [{ make: () => makeGreatLantern(), radius: 1.1, offset: [1.5, -1.5], heading: (-137 * Math.PI) / 180 }],
    });
    await host.install('pluto:village-skyline', 'Raising the great lantern', village.skyline);

    await host.install('pluto:plants', 'Seeding frost puffs', (ctx) => createPlants(ctx, WORLD, PLUTO_PLANTS, { fence }));

    const geysers = await host.install('pluto:geysers', 'Waking the geysers', createGeysers);
    await host.install('pluto:air', 'Thinning the air', (ctx) => createAir(ctx, geysers));

    // The port in six pieces, so that no one of them holds a frame of the flight for long.
    host.site({ id: host.world.port }, async (site) => {
      const port = await site.install('pluto:pad', 'Marking the pad', (ctx) => makePort(ctx, WORLD, { lights: WARM }));
      if (!port) return;
      const boards = await site.install('pluto:chapter', 'Standing the chapter boards', (ctx) => makeChapterBoards(ctx, WORLD, port.spots.boards));
      if (boards) await site.install('pluto:exhibit', 'Lighting the walking lantern', (ctx) => createPlutoExhibit(ctx, port, boards));
      await site.install('pluto:far-post', 'Raising Far Post', createFarPost);
      await site.install('pluto:post-house', 'Roofing the post house', (ctx) => createPostHouse(ctx, port));
      await site.install('pluto:way-on', 'Pointing the way on', (ctx) => createWayOn(ctx, port, folk));
    });
    if (geysers) {
      host.site({ id: 'pluto:hang', center: HANG_SITE.center, radius: HANG_SITE.radius, label: 'Hang time' }, async (site) => {
        await site.install('pluto:hang', 'Setting the start mark', (ctx) => createHang(ctx, geysers));
      });
    }
    host.site({ id: 'pluto:last-post', center: LAST_POST_SITE.center, radius: LAST_POST_SITE.radius, label: 'The last post' }, async (site) => {
      await site.install('pluto:last-post', 'Trimming the last lantern', createLastPost);
    });
  },
};

export default pack;
