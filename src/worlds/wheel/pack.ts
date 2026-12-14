/**
 * The Wheel's code: fetched the first time the visitor goes there (WORLD_PACKS), never at boot.
 *
 * The Wheel's ground is its pack's own ('custom'), so the first thing built is the ground
 * itself, which is handed to the terrain before anything is placed on it (pack/ground.ts).
 * Then, for the whole world, because the whole ring is in the picture from everywhere on it:
 *
 *   the hull      the rim walls, the sunline, the outer skin, the glass walk    (pack/hull.ts)
 *   the land      groves, cabins, the Rise's rails, the lap's gates, the pond   (pack/land.ts)
 *   the dressing  lamps and studs along the loop road, and no sign (the kit: below)
 *   the Turners   a few of them, roaming the middle of the strip
 *   the plants    a meadow, grown by cell near the rover
 *   the spin      the weight that the turning makes, and what is told of it     (pack/spin.ts)
 *
 * Its places are sites: the Roundhouse (the port, built with the world: the pad, the chapter
 * boards, the Weigh pad and the Wheel's own board) and the lap (built with the world too, and
 * never asleep: its gates stand all the way round and its run goes all the way round).
 *
 * WHY NO SIGN. The kit is given the loop road alone (`only`). Given the spur as well it makes
 * a fork of where the spur joins and hangs a sign to the Roundhouse over the loop road each
 * way from it. A hung plate is not solid (its mast alone is), and it hangs at the height a
 * float at a boost's end flies: on this world, and on no other, a rover would go through
 * what the picture shows in its way. So the spur has no studs either; it is 22 m of road
 * that begins on the landing place's disc. The lamp posts still keep off it (the kit's road
 * distances answer for every road), and off its mouth: the kit keeps its posts 16 m from a
 * fork, and shown no fork it would stand one on the loop road's far verge 10 m past the
 * mouth, 1.8 m off the line of a rover that comes out of the spur and runs wide. So the
 * dressing keeps that much bare itself (MOUTH). Reckoned from the kit's rules, not seen.
 *
 * WHAT KEEPS OFF WHAT. The lamp posts keep RING.stand from an end, as everything the lens's
 * probe avoids does; plants and Turners come up to RING.clear of one. So the life has a fence
 * of its own here (the world's data, the land's discs, the pack's strips and whatever the
 * dressing put down), not the dressing's, which would keep it the lamps' distance.
 */
import type { WorldPack } from '../../types';
import { dressWorld, makeChapterBoards, makePort, scatterClaims } from '../../world/dress';
import { createBeings } from '../../world/life';
import { TURNER } from '../../world/life/beings/peoples';
import { makeFence } from '../../world/life/fence';
import { createPlants } from '../../world/life/plants';
import { WHEEL_PLANTS } from '../../world/life/plants/worlds/wheel';
import { createGround } from './pack/ground';
import { createWheelExhibit } from './pack/exhibit';
import { createHull } from './pack/hull';
import { createLand } from './pack/land';
import { createLap } from './pack/lap';
import { CX, CZ, LIGHT, STRIPS, TURNERS, WORLD, tierOf } from './pack/layout';
import { createRoundhouse } from './pack/roundhouse';
import { createSpin } from './pack/spin';
import { GATES, LOOP, SPUR, at } from './places';

/** Where the spur meets the loop road, and how far round it the dressing stands no lamp post: the kit's own berth round a fork (FORK_CLEAR in world/scatter/wayfinding.ts). */
const MOUTH = { center: at(SPUR[SPUR.length - 1][0], SPUR[SPUR.length - 1][1]), radius: 16 };

const pack: WorldPack = {
  // The ground, the hull, the land, the dressing, the Turners, the plants and the spin; the port's four; the lap's one.
  steps: 12,
  async build(host) {
    const breath = (label?: string): Promise<void> => host.breath(label);
    // The ground FIRST: nothing can be placed on the Wheel before the terrain has it.
    await host.install('wheel:ground', 'Rolling out the meadow', (ctx) => createGround(ctx, breath));
    await host.install('wheel:hull', 'Raising the rim walls', (ctx) => createHull(ctx, breath));
    // The land pours the pond: before anything asks a fence.
    const land = await host.install('wheel:land', 'Planting the groves', (ctx) => createLand(ctx, breath));
    const discs = land ? land.discs : [];

    await host.install('wheel:dressing', 'Lighting the loop road', (ctx) =>
      dressWorld(ctx, WORLD, {
        roads: { lampColor: () => LIGHT, lampSpacing: 14, only: [LOOP.id] },
        markers: false,
        rocks: false,
        keep: { discs: [...discs, MOUTH], strips: STRIPS.dressing },
      }),
    );
    // One fence for everything that lives here: the data, the land's own ground, and the dressing's lamps.
    const fence = makeFence(host.ctx, WORLD, { discs, strips: STRIPS.life, gap: scatterClaims(WORLD) });

    const folk = await host.install('wheel:beings', 'Waking the Turners', (ctx) => createBeings(ctx, WORLD, { fence, species: [{ def: TURNER, capacity: 8 }] }));
    if (folk) {
      try {
        // Round the strip's middle, none with its patch near the Meridian: fewer where detail is low.
        folk.roam({ species: TURNER, around: [CX, CZ], inner: 0, outer: TURNERS.outer, count: TURNERS.count[tierOf(host.ctx.quality.settings.detail)] });
      } catch (err) {
        console.error('[zemanister] wheel: the Turners could not be sent roaming', err);
      }
    }

    await host.install('wheel:plants', 'Sowing the meadow', (ctx) => createPlants(ctx, WORLD, WHEEL_PLANTS, { fence }));
    await host.install('wheel:spin', 'Setting the Wheel turning', (ctx) => createSpin(ctx));

    host.site({ id: host.world.port }, async (site) => {
      // No mast north-east of the pad: the loop road crosses the disc there. The boards stand
      // nearer their reader than the kit's rule puts them, for the same road, which passes behind them.
      const port = await site.install('wheel:pad', 'Marking the pad', (ctx) => makePort(ctx, WORLD, { lights: LIGHT, marker: false }));
      if (!port) return;
      const boards = await site.install('wheel:chapter', 'Standing the chapter boards', (ctx) => makeChapterBoards(ctx, WORLD, { ...port.spots.boards, radius: 6 }));
      if (boards) await site.install('wheel:exhibit', 'Closing the loop', (ctx) => createWheelExhibit(ctx, port, boards));
      await site.install('wheel:roundhouse', 'Setting the Weigh pad', (ctx) => createRoundhouse(ctx, port));
    });

    // The lap: its gates are the world's and its run goes all the way round, so it is built with the world and never sleeps.
    const start = land ? land.gates.spots[0] : null;
    host.site({ id: 'wheel:lap', center: start ? [start.x, start.z] : [CX, CZ + GATES.first], radius: 40, eager: true, wake: 0, label: 'Once round' }, async (site) => {
      if (land) await site.install('wheel:lap', 'Lighting the gates', (ctx) => createLap(ctx, land));
    });
  },
};

export default pack;
