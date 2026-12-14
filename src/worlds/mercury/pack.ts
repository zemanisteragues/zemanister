/**
 * Mercury's code: fetched the first time the visitor goes there (WORLD_PACKS), never at boot.
 *
 * For the whole world it installs the dressing (the Rim Run's lamps, the streamed rock field),
 * the Sunchasers and the heliograph of their caravan, the plants, the Gnomon, and the dawn:
 * the hand of light and the rules of the run, which are seen and judged wherever the rover is.
 * Its places are sites: Dawnline Station (the port) and the mirror field beside it, built
 * with the world; the caravan, the cold trap and the way in to the caravan, built in the
 * background in slices and drawn with the kit's programs. So is the memory trail, round the
 * east side of the station: the content's early-life milestones as a line of waystones.
 *
 * And the meteor showers (world/meteors, with Mercury's table in ./showers.ts): one system for
 * the whole world, after the dressing and the plants, whose fence and rocks it keeps clear of.
 * Its craters lie where the world itself lets solid things stand: in the ring between the dial
 * and the Rim Run, off every ray's berth.
 */
import { FRESH } from '../../contract/meteors';
import type { WorldPack } from '../../types';
import { dressWorld } from '../../world/dress';
import { makeFence, type FenceOptions } from '../../world/life/fence';
import { createPlants } from '../../world/life/plants';
import { MERCURY_PLANTS } from '../../world/life/plants/worlds/mercury';
import { createMeteorShower } from '../../world/meteors';
import { createDawnRun } from './pack/dawn';
import { createMercuryExhibit } from './pack/exhibit';
import { WAYS, createCaravanWay, createColdTrap, createMirrorField } from './pack/extras';
import { createGnomon } from './pack/gnomon';
import { AMBER, COLD_TRAP, CX, CZ, MIRROR_FIELD, RAY_STARTS, START, START_PAD, mouthLines, rayAt, stoneAt } from './pack/layout';
import { declareCaravan } from './pack/people';
import { createStation } from './pack/station';
import { createTrail } from './pack/trail';
import { TRAIL_SITE } from './pack/trail-course';
import { SOLID_RING, onRayBerth } from './places';
import { SHOWERS } from './showers';

/** Metres either side of a way in from the Rim Run that stay bare. */
const WAY_HALF = 2.2;

/** Metres either side of a line of studs at a ray's mouth that stay bare. */
const MOUTH_HALF = 3.2;

/**
 * Where rock may lie: nowhere on the berth of a ray (a boulder's companions lean out from
 * its middle, so a little more than a cactus keeps), nor between the dial and the ring the
 * solid things keep to. A boulder there stops a rover dead, or throws it.
 */
function rockShare(x: number, z: number): number {
  if (onRayBerth(x, z, 3)) return 0;
  return Math.hypot(x - CX, z - CZ) < SOLID_RING[0] ? 0 : 1;
}

/**
 * Ground of the pack's own, besides what the world's data keeps bare: the ice, the mark the
 * run starts from and the pad that starts it, the stones of the dial, the mouths of the rays,
 * the ways in to the caravan and the cold trap and their posts.
 */
function ownGround(): FenceOptions {
  const discs: { center: readonly [number, number]; radius: number }[] = [
    { center: COLD_TRAP.center, radius: COLD_TRAP.floorRadius + 2 },
    { center: [START.x, START.z], radius: 9 },
    { center: [START_PAD.x, START_PAD.z], radius: 5 },
  ];
  for (let i = 0; i < 12; i++) discs.push({ center: stoneAt(i), radius: 1.8 });
  const strips: { from: readonly [number, number]; to: readonly [number, number]; halfWidth: number }[] = [];
  // The mouth of every ray: its two lines of studs, and the ground between them and the ray.
  for (const start of RAY_STARTS) {
    for (const line of mouthLines(start)) strips.push({ from: line.from, to: line.to, halfWidth: MOUTH_HALF });
    discs.push({ center: rayAt(start, 7), radius: 7 });
  }
  for (const way of [WAYS.caravan, WAYS.coldTrap]) {
    if (!way) continue;
    discs.push({ center: way.from, radius: 2.6 });
    strips.push({ from: way.from, to: way.end, halfWidth: WAY_HALF });
  }
  return { discs, strips };
}

const pack: WorldPack = {
  // The dressing, the beings, the heliograph, the plants, the Gnomon, the dawn, the meteor showers; the station, its camera and the mirror field.
  steps: 10,
  async build(host) {
    const keep = ownGround();
    const dressing = await host.install('mercury:dressing', 'Lighting the Rim Run', (ctx) =>
      dressWorld(ctx, 'mercury', {
        // Only the Rim Run. The spur is the station's own (its gate and its pad stand on it), and
        // the gantries the kit hangs where roads fork would stand at the mark the run starts
        // from and in the mouth of the first ray.
        roads: { lampColor: () => AMBER, lampSpacing: 15, only: ['rim-run'] },
        // The Rim Run hugs the rim: markers would stand inside the loop, on the driving line.
        markers: false,
        rocks: { boulders: 6, piles: 0.6, pebbles: 150, patchy: 0.65, rim: 0.4, where: rockShare },
        keep,
      }),
    );
    // One fence for all of the world's life: its data, the pack's own ground, and the dressing's rocks and lamps.
    const fence = dressing ? dressing.lifeFence() : makeFence(host.ctx, 'mercury', keep);

    await declareCaravan(host, fence);
    const plants = await host.install('mercury:plants', 'Opening the Shutterblooms', (ctx) => createPlants(ctx, 'mercury', MERCURY_PLANTS, { fence }));
    await host.install('mercury:gnomon', 'Raising the Gnomon', createGnomon);
    const dawn = await host.install('mercury:dawn', 'Winding the dawn', createDawnRun);
    await host.install('mercury:meteors', 'Watching the sky', (ctx) =>
      createMeteorShower(ctx, SHOWERS, {
        fence,
        plants,
        clutter: ['mercury:rocks:pebbles'],
        furniture: dressing?.breakables ?? [],
        // Where the world itself lets solid things stand: the ring between the dial and the Rim Run, off every ray's berth.
        where: (x, z, reach) => {
          const r = Math.hypot(x - CX, z - CZ);
          return r - reach >= SOLID_RING[0] && r + reach <= SOLID_RING[1] && !onRayBerth(x, z, reach);
        },
        // Slots of the rock field's own loose-stone pool, each taken as a stone is stood in it: asked at the first landing that digs.
        stones: () => dressing?.rocks?.spare(FRESH.stones * SHOWERS.dig) ?? null,
      }),
    );

    // The station's site reaches out to the mark on the Rim Run, which it also builds.
    host.site({ id: 'dawnline', radius: 52 }, async (site) => {
      const station = await site.install('mercury:station', 'Raising Dawnline Station', (ctx) => createStation(ctx, dawn, () => site.breath()));
      if (station) await site.install('mercury:exhibit', 'Setting up the camera', (ctx) => createMercuryExhibit(ctx, station.port, station.boards));
    });
    // Eager: it stands 54 m east of the pad, where the flight picks its ground cameras when the
    // load resolves, and a place built later could rise in front of one. It is a millisecond.
    host.site({ id: 'mercury:mirrors', center: MIRROR_FIELD.center, radius: MIRROR_FIELD.radius + 4, eager: true, label: 'The mirror field' }, async (site) => {
      await site.install('mercury:mirror-field', 'Turning the mirrors', createMirrorField);
    });
    host.site({ id: 'mercury:cold-trap', center: COLD_TRAP.center, radius: 46, label: 'The cold trap' }, async (site) => {
      await site.install('mercury:ice', 'Freezing the cold trap', createColdTrap);
    });
    const way = WAYS.caravan;
    if (way) {
      host.site({ id: 'mercury:caravan-way', center: way.from, radius: 26, label: 'The way to the caravan' }, async (site) => {
        await site.install('mercury:way', 'Marking the way to the caravan', createCaravanWay);
      });
    }
    // The memory trail: its ground is in the world's data (the `clear` strips of places.ts), so
    // the rocks and the plants above already keep off it. Not eager: it stands east of every
    // ground camera of the flight and of their lines to the rocket.
    host.site({ id: 'mercury:trail', center: TRAIL_SITE.center, radius: TRAIL_SITE.radius, label: 'The memory trail' }, async (site) => {
      await site.install('mercury:trail', 'Standing the waystones', (ctx) => createTrail(ctx, () => site.breath()));
    });
  },
};

export default pack;
