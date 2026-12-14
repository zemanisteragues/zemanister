/**
 * Jupiter's code: fetched the first time the visitor goes there (WORLD_PACKS), never at boot.
 *
 * Stormwatch Deck: slate decks in the cloud tops of a giant. For the whole world it installs
 * the weather (the cloud sea, the drifting cloud tops, the Red Storm and its thunder), the
 * deck furniture (kerbs with gaps, rails, lamps, planters, the floats the decks hang from),
 * the airships, the Gasfarers and the plants. Its places are sites: the port, the floor the
 * Spark stomp is played on, the Gasfarers' moorings on the east deck, the Eye Balcony, the
 * weigh station on the west deck and the storm radio on the listening deck beside the port.
 *
 * Only the port is built before the world is ready. The others are cut into slices and draw
 * with the kit's programs (parked under the world by the dressing), so they are built in the
 * background, nearest first.
 */
import type { WorldPack } from '../../types';
import { dressWorld } from '../../world/dress';
import { createBeings, declareSettlement } from '../../world/life';
import { makeFence, type FenceOptions } from '../../world/life/fence';
import { createPlants } from '../../world/life/plants';
import { JUPITER_PLANTS, kelpRoots } from '../../world/life/plants/worlds/jupiter';
import { MAST, createAirships } from './pack/airships';
import { createJupiterExhibit } from './pack/exhibit';
import { createDecks } from './pack/decks';
import { WEIGH_KEEP, createEye, createWeigh } from './pack/extras';
import { EAST, EYE, TONE, WEST, WORLD, at } from './pack/layout';
import { GASFARER, makeBallast, makeBell, makeBench, makeBladderRack, makeMooringMast, makePump } from './pack/people';
import { createPort } from './pack/port';
import { RADIO, createRadio } from './pack/radio';
import { PLANTER, planterSpots } from './pack/rims';
import { createStomp } from './pack/stomp';
import { STORM_TURN, createWeather } from './pack/weather';

const pack: WorldPack = {
  // The weather, the dressing, the decks, the airships, the beings, the mooring mast, the plants; the port and its exhibits.
  steps: 9,
  async build(host) {
    const settlement = host.world.life.settlement;

    // The cloud sea draws with a shader of its own: installed with the world, it is compiled by the load.
    const weather = await host.install('jupiter:weather', 'Stirring the cloud bands', (ctx) => createWeather(ctx, kelpRoots()));

    // No road furniture, rim markers or rock field on decks: the dressing parks the kit's
    // programs and keeps the fence every living thing asks.
    const dressing = await host.install('jupiter:dressing', 'Checking the plating', (ctx) => dressWorld(ctx, WORLD, { roads: false, markers: false, rocks: false }));
    const decks = await host.install('jupiter:decks', 'Bolting down the kerbs', createDecks);
    await host.install('jupiter:airships', 'Mooring the airships', createAirships);

    // ONE fence for everything that lives here. The world's data keeps it off the port, the
    // bridges and the stomp's floor; these are the things the pack itself has stood on the
    // plating that is left.
    const keep: FenceOptions = {
      discs: [...WEIGH_KEEP, { center: [EYE.x, EYE.z - 6], radius: 6 }, ...planterSpots().map((planter) => ({ center: [planter.x, planter.z] as const, radius: PLANTER.halfLength + 0.3 }))],
      // The way into the moorings, from the end of the bridge to the middle of the yard: the
      // settlement stands its furniture where it finds room, and without this a stack of
      // ballast stood in the gateway.
      strips: settlement ? [{ from: [EAST.x - 19, EAST.z + 2], to: settlement.center, halfWidth: 2.6 }] : [],
    };
    const fence = dressing ? dressing.lifeFence(keep) : makeFence(host.ctx, WORLD, keep);

    const folk = await host.install('jupiter:beings', 'Waking the Gasfarers', (ctx) => createBeings(ctx, WORLD, { fence, species: [{ def: GASFARER, capacity: 24 }] }));
    // Their moorings, on the east deck: bells along the far rim, their trade in the yard, the
    // mast and its airship where the bridge comes in.
    const moorings = declareSettlement(host, {
      beings: folk,
      id: 'jupiter:moorings',
      label: 'Setting down the diving bells',
      layout: { kind: 'edge', bearing: 95, arc: 205 },
      dwellings: [
        { make: (i) => makeBell({ radius: 1.9, variant: i }), count: 4, radius: 2.05, door: 2.9 },
        { make: (i) => makeBell({ radius: 1.45, variant: i + 1 }), count: 2, radius: 1.6, door: 2.35 },
      ],
      furniture: [
        { make: (i) => makeBladderRack(i), count: 2, radius: 1.0, spot: 'tend' },
        { make: () => makePump(), count: 1, radius: 0.8, spot: 'mend' },
        { make: (i) => makeBallast(i), count: 2, radius: 0.75, spot: 'carry', where: 'rim' },
        { make: () => makeBench(), count: 2, radius: 0.95, spot: 'rest', where: 'doors' },
      ],
      lights: { color: TONE.lamp, count: 4, height: 1.4 },
      people: [{ species: GASFARER, count: 10 }],
      skyline: settlement ? [{ make: makeMooringMast, radius: 1.3, offset: [MAST.x - settlement.center[0], MAST.z - settlement.center[1]], heading: MAST.heading }] : [],
    });
    await host.install('jupiter:skyline', 'Raising the mooring mast', moorings.skyline);

    // Created here and nowhere later: the loader then compiles the plants' program and their
    // shadow programs before the curtain lifts. The kelp of the next deck over is seen across
    // the gap, so the full shape (the one with leaves) is kept further out than the kit's 70 m,
    // and the layers reach further than the kit's 150 m: the whole world is 300 m across and
    // holds some seventy stalks, and at the lowest tier's reach the main deck's far rim stood bare.
    await host.install('jupiter:plants', 'Seeding the sky kelp', (ctx) => createPlants(ctx, WORLD, JUPITER_PLANTS, { fence, lod: 120, near: 260, far: 310 }));

    host.site({ id: host.world.port }, async (site) => {
      const landing = await site.install('jupiter:port', 'Raising Stormwatch Deck', (ctx) => createPort(ctx, { folk, fence, breath: () => site.breath() }));
      if (landing) await site.install('jupiter:exhibit', 'Setting up the turntable and easel', (ctx) => createJupiterExhibit(ctx, landing.port, landing.boards));
    });
    // The floor on the main deck and its second pad at the port: the circle round both.
    const floor = at(0, 14);
    host.site({ id: 'jupiter:stomp', center: [floor.x, floor.z], radius: 58, label: 'Charging the main deck' }, async (site) => {
      await site.install('jupiter:stomp', 'Charging the main deck', (ctx) => createStomp(ctx, { breath: () => site.breath(), restore: () => decks?.restore() }));
    });
    // The listening deck west of the port: the dial of the storm radio, and the playlist it tunes in.
    host.site({ id: 'jupiter:radio', center: [RADIO.x, RADIO.z], radius: RADIO.radius + 3, label: 'Raising the aerial' }, async (site) => {
      await site.install('jupiter:radio', 'Raising the aerial', (ctx) => createRadio(ctx, { folk, fence, breath: () => site.breath() }));
    });
    host.site({ id: 'jupiter:eye', center: [EYE.x, EYE.z], radius: EYE.radius + 3, label: 'Hanging the storm bell' }, async (site) => {
      await site.install('jupiter:eye', 'Hanging the storm bell', (ctx) => createEye(ctx, { folk, fence, breath: () => site.breath(), call: () => weather?.call() ?? false, turn: STORM_TURN }));
    });
    host.site({ id: 'jupiter:weigh', center: [WEST.x, WEST.z], radius: WEST.radius + 2, label: 'Zeroing the scale' }, async (site) => {
      await site.install('jupiter:weigh', 'Zeroing the scale', (ctx) => createWeigh(ctx, { folk, fence, breath: () => site.breath() }));
    });
  },
};

export default pack;
