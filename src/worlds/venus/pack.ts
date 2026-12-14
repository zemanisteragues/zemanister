/**
 * Venus's code: fetched the first time the visitor goes there (WORLD_PACKS), never at boot.
 *
 * For the whole world it installs, in this order: the lava (the lake, the crater's pond and
 * the rule for a rover that drives into either, or onto a channel's glowing floor); the thick
 * air (and, hidden, the one material of the pack's own, so that it compiles with the load);
 * the dressing (road furniture, rim markers, the streamed rock field; it parks the kit's
 * programs under the world, so that places built later compile nothing); the Drifters; the
 * lantern mast of their settlement; and the plants. One fence, the dressing's, keeps all of
 * that life off the rocks, the crossing's shores, the trails, the arch's approaches and the
 * lookout.
 *
 * Its places are sites:
 *   cinder            the port: the standard pad, the chapter's boards, Cinder Rest round them
 *   venus:crossing    the activity: the slabs and islets in the lake, its start and its finish
 *   venus:settlement  the Drifters' kilns (declared by the life kit; built in the background)
 *   venus:trails      cairns from the port to the volcano and to the arch (background)
 *   venus:arch        the basalt bridge over the west channel (background)
 *   venus:lookout     the scope under the crater's lip (background)
 *
 * The crossing is `eager`, though it is built in slices: its slabs lie in plain view of the
 * pad from the moment the ramp comes down, and its start gate stands in the ground east of
 * the pad where the flight picks its cameras when the load resolves.
 */
import type { WorldPack } from '../../types';
import { dressWorld } from '../../world/dress';
import { makeFence } from '../../world/life/fence';
import { createPlants } from '../../world/life/plants';
import { VENUS_PLANTS } from '../../world/life/plants/worlds/venus';
import { createCrossing } from './pack/crossing';
import { createVenusExhibit } from './pack/exhibit';
import { createArch, createLookout, createTrailMarks } from './pack/extras';
import { createLava, type Lava } from './pack/lava';
import { ARCH, CX, CZ, FINISH, LAKE, LOOKOUT, START, TRAILS, TRAIL_CAIRNS, WORLD, scene } from './pack/layout';
import { declareDrifters } from './pack/people';
import { STATION_KEEP, createChapter, createPad, createStation } from './pack/port';
import { createWeather } from './pack/weather';

const pack: WorldPack = {
  // The lava, the air, the dressing, the Drifters, their mast and the plants; the port's pad, boards, lane rope and station; the crossing.
  steps: 11,
  async build(host) {
    const lava = await host.install<Lava>('venus:lava', 'Pouring the lava lake', createLava);
    await host.install('venus:air', 'Thickening the air', createWeather);

    // Ground the pack builds on outside the port's disc: nothing of the dressing or of the world's life stands there.
    const gate = scene(31.2, 63.4);
    const keep = {
      discs: [
        { center: [START.pad.x, START.pad.z] as const, radius: 9 },
        { center: [gate.x, gate.z] as const, radius: 7 },
        { center: [FINISH.again.x, FINISH.again.z] as const, radius: 9 },
        { center: [LOOKOUT.x, LOOKOUT.z] as const, radius: 6 },
        ...STATION_KEEP,
        ...TRAIL_CAIRNS.map(([east, south]) => ({ center: [scene(east, south).x, scene(east, south).z] as const, radius: 1.5 })),
      ],
      strips: [
        // The shores the run leaves and reaches, and the arch with a run-up at both ends.
        { from: [START.x, START.z] as const, to: [START.pad.x, START.pad.z] as const, halfWidth: 6 },
        { from: [FINISH.shore.x, FINISH.shore.z] as const, to: [FINISH.again.x, FINISH.again.z] as const, halfWidth: 9 },
        {
          from: [ARCH.x + Math.sin(ARCH.heading) * (ARCH.length / 2 + 9), ARCH.z + Math.cos(ARCH.heading) * (ARCH.length / 2 + 9)] as const,
          to: [ARCH.x - Math.sin(ARCH.heading) * (ARCH.length / 2 + 9), ARCH.z - Math.cos(ARCH.heading) * (ARCH.length / 2 + 9)] as const,
          halfWidth: 4.5,
        },
        // The ways through the groves.
        ...TRAILS.map((trail) => ({ from: [scene(trail.from[0], trail.from[1]).x, scene(trail.from[0], trail.from[1]).z] as const, to: [scene(trail.to[0], trail.to[1]).x, scene(trail.to[0], trail.to[1]).z] as const, halfWidth: trail.halfWidth })),
      ],
    };
    const dressing = await host.install('venus:dressing', 'Scattering cinders', (ctx) =>
      dressWorld(ctx, WORLD, {
        roads: { lampColor: () => '#ffb36a', lampSpacing: 9 },
        markers: { count: 10 },
        rocks: { boulders: 7, piles: 0.8, pebbles: 150, rim: 0.6 },
        keep,
      }),
    );
    const fence = dressing ? dressing.lifeFence() : makeFence(host.ctx, WORLD, keep);

    await declareDrifters(host, fence);
    await host.install('venus:plants', 'Lighting the ember trees', (ctx) => createPlants(ctx, WORLD, VENUS_PLANTS, { fence }));

    host.site({ id: host.world.port, center: [CX - 12, CZ + 72], radius: 44 }, async (site) => {
      const pad = await site.install('venus:port', 'Marking out the pad', createPad);
      if (!pad) return;
      const boards = await site.install('venus:chapter', 'Standing the chapter boards', (ctx) => createChapter(ctx, pad.port));
      if (boards) await site.install('venus:exhibit', 'Hanging the lane rope', (ctx) => createVenusExhibit(ctx, pad.port, boards));
      await site.install('venus:station', 'Raising Cinder Rest', (ctx) => createStation(ctx, pad.port, () => site.breath()));
    });
    host.site({ id: 'venus:crossing', center: [LAKE.x, LAKE.z], radius: 62, eager: true, label: 'Crust crossing' }, async (site) => {
      await site.install('venus:crust', 'Floating the crust', (ctx) => createCrossing(ctx, lava, () => site.breath()));
    });
    host.site({ id: 'venus:trails', center: [CX - 30, CZ - 10], radius: 52, label: 'Trail cairns' }, async (site) => {
      await site.install('venus:trails', 'Stacking cairns', createTrailMarks);
    });
    host.site({ id: 'venus:arch', center: [ARCH.x, ARCH.z], radius: 18, label: 'Basalt arch' }, async (site) => {
      await site.install('venus:arch', 'Raising the arch', (ctx) => createArch(ctx, () => site.breath()));
    });
    host.site({ id: 'venus:lookout', center: [LOOKOUT.x, LOOKOUT.z], radius: 10, label: 'Crater lookout' }, async (site) => {
      await site.install('venus:lookout', 'Setting up the scope', (ctx) => createLookout(ctx, () => site.breath()));
    });
  },
};

export default pack;
