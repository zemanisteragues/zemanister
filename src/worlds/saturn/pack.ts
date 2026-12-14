/**
 * Saturn's code: fetched the first time the visitor goes there (WORLD_PACKS), never at boot.
 *
 * For the whole world it installs, in this order: the planet and the ring art (seen from
 * everywhere), the planet's pull on a rover that leaves the rings (pack/pull.ts), the wormhole
 * (src/world/wormhole.ts), the dressing (ice on the bands' margins), the Ringkeepers and their
 * camp's lantern, and the plants. One fence serves all the life: the dressing's, which knows the
 * groove's course and the ice works besides what the data says.
 *
 * Its places are sites. The raft is the port: the kit's pad, the chapter boards and the raft
 * round them. The camp is the settlement's. "Play the ring" and the ice works are built after
 * arrival, in slices, with the kit's programs. So are the notes of the circle: the content's
 * notes, floating round the ring to be collected, and the board they come home to.
 */
import type { WorldPack } from '../../types';
import { dressWorld, makeChapterBoards, makePort } from '../../world/dress';
import { createBeings, declareSettlement } from '../../world/life';
import { makeFence } from '../../world/life/fence';
import { createPlants } from '../../world/life/plants';
import { SATURN_PLANTS } from '../../world/life/plants/worlds/saturn';
import { createWormholeEnd, wormholeKeep } from '../../world/wormhole';
import { createIceWorks, createLaps } from './pack/extras';
import { createGlobe } from './pack/globe';
import { courseGap } from './pack/groove';
import { CAMP, ICE_WORKS, campLaneGap, polar } from './pack/layout';
import { RINGKEEPER, makeCampLantern, makeCatchRack, makeFishingHole, makeFishingHut } from './pack/people';
import { iceField } from './pack/ice';
import { createNotes } from './pack/notes';
import { notesKeep } from './pack/notes-layout';
import { createRaft } from './pack/raft';
import { createRecord } from './pack/record';
import { createPull } from './pack/pull';
import { createRings } from './pack/rings';

const pack: WorldPack = {
  // The planet, the rings, the pull, the wormhole, the dressing, the beings, the lantern, the plants, the lap counter; then the port's pad, boards and raft, and the groove.
  steps: 13,
  async build(host) {
    // (The kit's programs are parked under the world's group by the dressing, which owns that
    // swatch. Everything of the pack's own draws with those programs: its materials are the
    // kit's paint, glow and light with other numbers.)
    await host.install('saturn:globe', 'Raising the planet', createGlobe);
    await host.install('saturn:rings', 'Laying the ringlets', createRings);
    // What a rover that leaves the rings falls towards: the planet, not "down".
    await host.install('saturn:pull', 'Feeling the planet pull', createPull);
    // The ball off the south-east of the rings, its pull, and the passage it plays to the black hole (src/world/wormhole.ts).
    await host.install('saturn:wormhole', 'Opening the wormhole', (ctx) => createWormholeEnd(ctx, 'saturn'));

    // The dressing first: its fence is the one fence of the world's life, so plants and
    // beings keep off the ice blocks as well as off the groove.
    const course = courseGap(4.6);
    // Nothing grows or lies under a note of the circle, or along the board they come home to.
    const notes = notesKeep(host.ctx.content.college.notes.items.length);
    const keep = {
      // The groove, and the lane past the camp on the planet side of the outer band.
      gap: (x: number, z: number): number => Math.min(course(x, z), campLaneGap(x, z)),
      discs: [{ center: polar(ICE_WORKS.bearing, ICE_WORKS.radius), radius: 10 }, wormholeKeep('saturn'), ...notes.discs],
      strips: notes.strips,
    };
    const dressing = await host.install('saturn:dressing', 'Chipping ice', (ctx) => dressWorld(ctx, 'saturn', { roads: false, markers: false, rocks: iceField(), keep }));
    const fence = dressing ? dressing.lifeFence() : makeFence(host.ctx, 'saturn', keep);

    const folk = await host.install('saturn:beings', 'Waking the Ringkeepers', (ctx) => createBeings(ctx, 'saturn', { fence, species: [{ def: RINGKEEPER, capacity: 20 }] }));
    const camp = declareSettlement(host, {
      beings: folk,
      fence,
      id: 'saturn:camp',
      label: 'Pitching the fishing camp',
      // Huts along the outer rim of the band, doors towards the planet. The fence keeps the
      // planet side of the band bare past them (campLaneGap), so the band can still be lapped.
      layout: { kind: 'edge', bearing: CAMP.bearing, arc: 160 },
      dwellings: [{ make: (i) => makeFishingHut(i), count: 4, radius: 1.55, door: 2.3 }],
      furniture: [
        // Two holes and the rack are what the half of the yard that is not the lane holds.
        { make: (i) => makeFishingHole(i * 1.7), count: 2, radius: 0.95, spot: 'tend' },
        { make: () => makeCatchRack(), count: 1, radius: 1.1, spot: 'mend', where: 'doors' },
      ],
      lights: { color: '#ffcf7a', count: 3, height: 1.5 },
      people: [{ species: RINGKEEPER, count: 9 }],
      roam: { species: RINGKEEPER, count: 2, inner: 22, outer: 90 },
      skyline: [{ make: () => makeCampLantern(), radius: 0.7, offset: CAMP.lantern }],
    });
    await host.install('saturn:camp-lantern', 'Raising the camp lantern', camp.skyline);

    await host.install('saturn:plants', 'Growing frost', (ctx) => createPlants(ctx, 'saturn', SATURN_PLANTS, { fence }));
    // The lap counter watches the rover all round the ring: it belongs to no place.
    const laps = await host.install('saturn:laps', 'Opening the station log', createLaps);

    // The port is built with the world in any case. It is marked eager because the kit's pad is
    // one block of work (5 to 16 ms measured: it cannot be cut from here); the raft round it is sliced.
    host.site({ id: host.world.port, eager: true }, async (site) => {
      const port = await site.install('saturn:pad', 'Marking the pad', (ctx) => makePort(ctx, 'saturn'));
      const boards = port ? await site.install('saturn:chapter', 'Standing the chapter boards', (ctx) => makeChapterBoards(ctx, 'saturn', port.spots.boards)) : null;
      await site.install('saturn:raft', 'Mooring the raft', (ctx) => createRaft(ctx, { port, boards: boards?.spots ?? [], folk, fence, laps, breath: () => site.breath() }));
    });

    // The groove runs half-way round the planet: its site is the whole ring. Eager, because its
    // first draw is one step of 18 ms on a desktop and 36 to 63 ms on a phone: built after the
    // world was ready, that step fell in the first seconds of driving on a world entered
    // without the rocket (the flight alone waits for it).
    host.site({ id: 'saturn:record', center: host.world.center, radius: host.world.radius, eager: true, label: 'Cutting the groove' }, async (site) => {
      await site.install('saturn:record', 'Cutting the groove', (ctx) => createRecord(ctx, () => site.breath()));
    });

    const [worksX, worksZ] = polar(ICE_WORKS.bearing, ICE_WORKS.radius);
    host.site({ id: 'saturn:ice-works', center: [worksX, worksZ], radius: 14, label: 'Cutting ice' }, async (site) => {
      await site.install('saturn:ice-works', 'Cutting ice', (ctx) => createIceWorks(ctx, () => site.breath()));
    });

    // The notes float all round the ring, so their site is the whole ring, as the groove's is:
    // the rover is always in it and they are collected wherever it drives. Not eager: three
    // instanced meshes and the kit's card boards, built in slices once the world is ready.
    host.site({ id: 'saturn:notes', center: host.world.center, radius: host.world.radius, label: 'Notes from the circle' }, async (site) => {
      await site.install('saturn:notes', 'Setting the notes afloat', (ctx) => createNotes(ctx, () => site.breath()));
    });
  },
};

export default pack;
