/**
 * Uranus's code: fetched the first time the visitor goes there (WORLD_PACKS), never at boot.
 *
 * A world of ice lying on its side. For the whole world the pack installs the rings standing
 * over the sky, the rule of ice and rubber, the leaning lamps that mark the ways, the
 * dressing (ice blocks, rim markers), the Sidlers, the leaning pole over their settlement and
 * the flat pines. Its places are sites:
 *
 *   tiltyard       the port, on its grip mat: built with the world.
 *   uranus:rink    the curling sheet and the long slide, with the spin dial beside it. Eager:
 *                  the sheet begins 46 m north of the pad, square in the first view of whoever
 *                  arrives on the spawn or turns round at the foot of the ramp, and it is what
 *                  that view is for. It is built in slices all the same (3.5 ms at most).
 *   uranus:settlement  the Sidlers' houses (the life kit's site), in the background.
 *   uranus:pole    the fallen pole in the north-east dish, in the background.
 *
 * There is no liquid on Uranus: nothing to pour before the dressing.
 */
import type { WorldPack } from '../../types';
import { dressWorld } from '../../world/dress';
import { createBeings, declareSettlement } from '../../world/life';
import { makeFence } from '../../world/life/fence';
import { createPlants } from '../../world/life/plants';
import { URANUS_PLANTS } from '../../world/life/plants/worlds/uranus';
import { createPropSet } from '../../world/props';
import { createRingArch } from './pack/arch';
import { createUranusExhibit } from './pack/exhibit';
import { createRink } from './pack/curl';
import { createDial, createPole } from './pack/extras';
import { createIce } from './pack/ice';
import { KEEP, LAMPS, MAT, POLE, VILLAGE, rockShare } from './pack/layout';
import { SIDLERS, makeIceHole, makeLeaningPole, makePineTray, makeSideDome, makeStoneRack } from './pack/people';
import { createTiltyard } from './pack/port';
import { leaningLampParts, makeLeaningLamp } from './pack/props';
import { CX, CZ, TILT, WARM, WORLD } from './pack/tones';

const pack: WorldPack = {
  // Seven for the whole world, two for the port, two for the Rink (eager).
  steps: 11,
  async build(host) {
    await host.install('uranus:arch', 'Standing the rings up', createRingArch);
    const ice = await host.install('uranus:ice', 'Freezing the ground', createIce);

    // The leaning lamps: round the mat, down the walkway, out to the settlement. Seen from
    // everywhere, so they are the world's; one row, two draw calls.
    await host.install('uranus:lamps', 'Leaning the lamp posts', (ctx) => {
      const props = createPropSet(ctx, 'uranus-lamps');
      const parts = leaningLampParts();
      props.row(() => makeLeaningLamp(parts, WARM), LAMPS);
      return {
        update: (dt, elapsed) => props.update(dt, elapsed),
        dispose() {
          props.dispose();
          parts.dispose();
        },
      };
    });

    // Ice blocks in the world's own tones and the rim's markers. No road furniture: the
    // walkway's lamps are the leaning ones, and no sign here stands the right way up.
    const dressing = await host.install('uranus:dressing', 'Breaking up the pack ice', (ctx) =>
      dressWorld(ctx, WORLD, {
        roads: false,
        markers: { count: 10 },
        rocks: { boulders: 7, piles: 0.8, pebbles: 150, rim: 0.75, patchy: 0.7, loose: 0, where: rockShare },
        keep: KEEP,
      }),
    );
    const fence = dressing ? dressing.lifeFence() : makeFence(host.ctx, WORLD, KEEP);

    const beings = await host.install('uranus:beings', 'Waking the Sidlers', (ctx) => createBeings(ctx, WORLD, { fence, species: [{ def: SIDLERS, capacity: 22 }] }));
    // The yard opens towards the mat, where visitors come from along the lamps.
    const towardsMat = (Math.atan2(MAT.x - VILLAGE.x, -(MAT.z - VILLAGE.z)) * 180) / Math.PI;
    const village = declareSettlement(host, {
      beings,
      fence,
      label: 'Tipping the ice houses over',
      layout: { kind: 'ring', at: 0.68, open: { bearing: towardsMat, width: 84 } },
      dwellings: [
        { make: (i) => makeSideDome({ radius: 2.2, variant: i }), count: 4, radius: 2.7, door: 3.2 },
        { make: (i) => makeSideDome({ radius: 1.7, variant: i + 1 }), count: 2, radius: 2.2, door: 2.7 },
      ],
      furniture: [
        { make: (i) => makeStoneRack(i), count: 2, radius: 1.1, spot: 'mend' },
        { make: (i) => makePineTray(i), count: 2, radius: 1.05, spot: 'tend' },
        { make: () => makeIceHole(), count: 2, radius: 0.85, spot: 'burrow', solid: false },
      ],
      lights: { color: WARM, count: 4, height: 1.3 },
      people: [{ species: SIDLERS, count: 12 }],
      roam: { species: SIDLERS, count: 2, inner: 24, outer: 95 },
      skyline: [{ make: () => makeLeaningPole(), radius: 1.1, heading: TILT }],
    });
    await host.install('uranus:skyline', 'Propping up the leaning pole', village.skyline);

    await host.install('uranus:plants', 'Laying the flat pines down', (ctx) => createPlants(ctx, WORLD, URANUS_PLANTS, { fence, wind: TILT }));

    host.site({ id: host.world.port }, async (site) => {
      const landing = await site.install('uranus:tiltyard', 'Rolling out the grip mat', (ctx) => createTiltyard(ctx, (label) => site.breath(label)));
      if (landing) await site.install('uranus:exhibit', 'Focusing the lens', (ctx) => createUranusExhibit(ctx, landing.port, landing.boards));
    });
    host.site({ id: 'uranus:rink', center: [CX, CZ], radius: 70, eager: true, label: 'The Rink' }, async (site) => {
      await site.install('uranus:rink', 'Pebbling the curling sheet', (ctx) => createRink(ctx, ice, beings, (label) => site.breath(label)));
      await site.install('uranus:dial', 'Painting the spin dial', (ctx) => createDial(ctx, (label) => site.breath(label)));
    });
    host.site({ id: 'uranus:pole', center: [POLE.x, POLE.z], radius: 16, label: 'The fallen pole' }, async (site) => {
      await site.install('uranus:pole', 'Propping up the north pole', (ctx) => createPole(ctx, (label) => site.breath(label)));
    });
  },
};

export default pack;
