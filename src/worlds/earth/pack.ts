/**
 * Earth's code: fetched the first time the visitor goes there (WORLD_PACKS), never at boot.
 *
 * Home Shore is an island in a sea. For the whole world the pack pours the sea, lays the
 * dressing, wakes the Holiday-makers and the sheep, plants the island and installs what is
 * seen or felt from everywhere (the lighthouse, the buoys and the current, the light on the
 * Moon, the big wave (pack/wave.ts)). Its places are sites: the port with its beach (built with the world), the Round-up
 * on the meadow, the fishing village and its jetty, the lookout, the field walls and the
 * five-a-side pitch (built afterwards, nearest first, in slices).
 */
import type { FieldWorldDef, RimDef, System, WorldPack } from '../../types';
import { dressWorld } from '../../world/dress';
import { createBeings, type SpeciesEntry } from '../../world/life';
import { makeFence } from '../../world/life/fence';
import { createPlants } from '../../world/life/plants';
import { EARTH_PLANTS } from '../../world/life/plants/worlds/earth';
import { waterReady } from '../../world/water';
import { declareFootball } from './pack/football';
import { createEarthExhibit } from './pack/exhibit';
import { CX, CZ, KEEP, MEADOW, PASTURE, WOODS_FROM, at, fromCentre, fromMeadow } from './pack/layout';
import { createLighthouse, declareLookout, declareWalls } from './pack/lookout';
import { SHEEP, visitors } from './pack/people';
import { createBeach, createBoards, createPad, createWaySign, createYard } from './pack/port';
import { createPen, createRoundup, shapePen } from './pack/roundup';
import { createShoreline } from './pack/shoreline';
import { createShapes } from './pack/things';
import { declareJetty, declareVillage, shapeVillage } from './pack/village';
import { createWave, type WaveShore } from './pack/wave';

const WORLD = 'earth';

const pack: WorldPack = {
  // The shapes, the sea, the dressing, the beings, the village's mast, the plants, the
  // lighthouse, the shoreline and the wave; then the port's pad, its boards, training gear, yard, its
  // notice board and its beach.
  steps: 15,
  async build(host) {
    const world = host.world as FieldWorldDef;
    const rim = world.rim as Extract<RimDef, { kind: 'shore' }>;
    const detail = host.ctx.quality.settings.detail;
    // What the beach hands the wave: the furniture it knocks over, the way to send the bathers up the sand, and the horn.
    const shore: WaveShore = { furniture: [] };

    // What the village's huts and mast are made of. First in, so last out: everything built
    // from it is gone by the time it is disposed.
    const shapes = createShapes();
    await host.install('earth:shapes', 'Unpacking the island', (): System => ({ dispose: () => shapes.dispose() }));
    // Cut ahead of the places that use it, a piece at a time: a place built while the visitor
    // drives then only has to stand things up.
    for (const piece of [() => shapePen(host.ctx, shapes), ...shapeVillage(shapes)]) {
      piece();
      await host.breath();
    }

    await host.install('earth:sea', 'Filling the sea', async (ctx) => {
      const sea = ctx.water.add({
        id: 'earth:sea',
        x: world.center[0],
        z: world.center[1],
        // Out past the recall radius, so the rover floats wherever it can be; inside the grid.
        radius: 240,
        // The top of the beach: dry land all round inside it.
        innerRadius: rim.coast - rim.wander - rim.beachRun,
        level: rim.level,
        horizon: 1700,
        surf: 1,
        sound: 'water',
        look: { shallow: '#63d2d6', deep: '#145a94', sheen: world.ground.horizon, foam: '#ffffff', alpha: [0.3, 0.92], swell: 1.8, maxSpacing: 8 },
      });
      await waterReady(sea);
      return { dispose: () => sea.remove() };
    });

    const dressing = await host.install('earth:dressing', 'Laying out the lanes', (ctx) =>
      dressWorld(ctx, WORLD, {
        roads: { lampColor: () => '#ffe2a6', lampSpacing: 13 },
        // An island has no rim to mark: the buoys do it, out in the sea.
        markers: false,
        rocks: {
          boulders: 3.5,
          piles: 0.3,
          pebbles: 90,
          rim: 0.8,
          // The rocks' shadows are five draw calls: for full detail only.
          shadows: detail >= 0.9,
          // None on the pasture: a flock that bolts must be fetched at speed.
          where: (x, z) => (fromMeadow(x, z) < WOODS_FROM ? 0 : 1),
        },
        keep: KEEP,
      }),
    );
    // One fence for all of the island's life: the world's data, the ground the pack's own
    // places take, and what the dressing put down.
    const fence = dressing ? dressing.lifeFence() : makeFence(host.ctx, WORLD, KEEP);
    // Work the fence out for the whole island now, a cell at a time (the rock field plans its
    // cells as it goes). Left to the stream, a cell nobody had asked about yet cost the first
    // layer to reach it 12 to 19 ms in one step while the visitor drove, on a short reach.
    const cell = host.ctx.stream.cell;
    const span = Math.ceil(world.radius / cell);
    for (let ix = -span; ix < span; ix++) {
      for (let iz = -span; iz < span; iz++) {
        const x = CX + (ix + 0.5) * cell;
        const z = CZ + (iz + 0.5) * cell;
        if (fromCentre(x, z) > world.radius + cell * 0.71) continue;
        fence.clear(x, z);
        await host.breath();
      }
    }

    // Who is on the island at this level of detail: each people one draw call, two or three of each at most.
    const people = visitors(detail);
    // Their shadows are a draw call a people: kept only at full detail.
    const species: SpeciesEntry[] = people.map((def) => ({ def, capacity: 3, merged: true, shadow: detail >= 0.9 }));
    species.push({ def: SHEEP, capacity: 6 });
    const beings = await host.install('earth:beings', 'Waking the Holiday-makers', (ctx) => createBeings(ctx, WORLD, { fence, species }));

    // The quiet ones took the huts; the rest are on the beach.
    const villagers = people.filter((_, i) => i % 2 === 0 && i !== 4);
    const bathers = people.filter((_, i) => i % 2 === 1 || i === 4);
    const village = declareVillage(host, beings, villagers, shapes);
    // Two who would rather walk: one with a camera, one with an ice cream. Each keeps to a patch
    // in one stream cell whose middle lies within `outer` of `around`: the reach is chosen so
    // that no such cell touches the pasture, where a walker would stand in the way of a run.
    if (beings) {
      for (const [id, around, outer] of [['earth:duster', at(46, 62), 30], ['earth:ringlet', at(-30, 52), 70]] as const) {
        if (!people.some((def) => def.id === id)) continue;
        try {
          beings.roam({ species: id, around, inner: 0, outer, count: 1 });
        } catch (err) {
          console.error(`[zemanister] earth: "${id}" could not be sent roaming`, err);
        }
      }
    }
    await host.install('earth:village-skyline', 'Raising the signal mast', village.skyline);

    await host.install('earth:plants', 'Planting the island', (ctx) => createPlants(ctx, WORLD, EARTH_PLANTS, { fence }));

    await host.install('earth:lighthouse', 'Lighting the lighthouse', createLighthouse);
    await host.install('earth:shoreline', 'Mooring the buoys', createShoreline);
    // The big wave that rolls onto the beach (pack/wave.ts). Before the port, whose beach asks it for the horn.
    await host.install('earth:wave', 'Raising the swell', (ctx) => createWave(ctx, shore));

    // The port, with the beach the ramp looks down to: built with the world.
    host.site({ id: world.port, center: [CX, CZ + 91.5], radius: 52 }, async (site) => {
      const pad = await site.install('earth:port', 'Marking out the pad at Home Shore', createPad);
      if (pad) {
        const boards = await site.install('earth:chapter', 'Standing the chapter boards', (ctx) => createBoards(ctx, pad.port));
        if (boards) await site.install('earth:exhibit', 'Setting out the training gear', (ctx) => createEarthExhibit(ctx, pad.port, boards));
      }
      await site.install('earth:yard', 'Painting the changing huts', (ctx) => createYard(ctx, pad ? pad.port : null));
      await site.install('earth:waysign', 'Pinning up the notice', (ctx) => createWaySign(ctx, pad ? pad.port : null));
      await site.install('earth:beach', 'Putting out the deck chairs', (ctx) => createBeach(ctx, beings, bathers, shore));
    });
    host.site({ id: 'earth:roundup', center: [MEADOW.x, MEADOW.z], radius: PASTURE + 6, label: 'Counting the sheep' }, async (site) => {
      await site.install('earth:pen', 'Walling the pen', (ctx) => createPen(ctx, shapes));
      await site.install('earth:roundup', 'Counting the sheep', (ctx) => createRoundup(ctx, beings));
    });
    declareJetty(host, shapes);
    declareLookout(host);
    declareWalls(host);
    declareFootball(host);
  },
};

export default pack;
