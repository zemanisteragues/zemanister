/**
 * Neptune's code: fetched the first time the visitor goes there (WORLD_PACKS), never at boot.
 *
 * GALE PIER. For the whole world it installs the gale (the push on the rover, the gusts and
 * their streaks, the wind's sound), the Whistle that the pier points at, the ice of the
 * grove, the Kitefolk's herd and the plants. Its places are sites: the Lee (the port) and the
 * Kitefolk's village beside it, built with the world; and, built afterwards in slices with
 * programs the load has already drawn, the pier with the Gust dash, and the grove.
 */
import * as THREE from 'three';
import type { WorldPack } from '../../types';
import { dressWorld } from '../../world/dress';
import { createBeings } from '../../world/life/beings/beings';
import { makeFence } from '../../world/life/fence';
import { createPlants } from '../../world/life/plants';
import { NEPTUNE_PLANTS, NEPTUNE_WIND } from '../../world/life/plants/worlds/neptune';
import { paintMaterial } from '../../world/props';
import { GROVE, PIER } from './course';
import type { GustClock } from './pack/air';
import { createNeptuneExhibit } from './pack/exhibit';
import { createPier } from './pack/dash';
import { KITE, declareVillage } from './pack/folk';
import { createGale } from './pack/gale';
import { GROVE_CLAIMS, createGrove } from './pack/grove';
import { createLee } from './pack/lee';
import { createWhistle } from './pack/whistle';

const pack: WorldPack = {
  // The paint, the dressing, the gale, the Whistle, the Kitefolk, their mast, the plants; the port and its globe; and the village, which is eager.
  steps: 10,
  async build(host) {
    // Paint that lies on a deck: the kit's paint, pulled towards the eye so that it never
    // fights the slab under it. Made here and parked on a hidden swatch: the places that are
    // built later then draw with a material the load has already drawn.
    const deckPaint = paintMaterial().clone();
    deckPaint.polygonOffset = true;
    deckPaint.polygonOffsetFactor = -3;
    deckPaint.polygonOffsetUnits = -6;
    await host.install('neptune:paint', 'Mixing deck paint', (ctx) => {
      const chip = new THREE.BoxGeometry(0.1, 0.1, 0.1);
      chip.setAttribute('color', new THREE.BufferAttribute(new Float32Array(chip.getAttribute('position').count * 3).fill(1), 3));
      const swatch = new THREE.Mesh(chip, deckPaint);
      swatch.visible = false;
      swatch.receiveShadow = true;
      swatch.position.y = -60;
      ctx.scene.add(swatch);
      return {
        dispose() {
          swatch.removeFromParent();
          chip.dispose();
          deckPaint.dispose();
        },
      };
    });

    // Blocks of blue ice in the grove, and nowhere else: every other deck is a place or a road.
    const dressing = await host.install('neptune:dressing', 'Setting down the ice', (ctx) =>
      dressWorld(ctx, 'neptune', {
        rocks: {
          boulders: 60,
          piles: 0,
          pebbles: 480,
          loose: 0,
          size: [0.55, 1.2],
          patchy: 0.25,
          rim: 0,
          where: (x, z) => (Math.hypot(x - GROVE.x, z - GROVE.z) < GROVE.radius ? 1 : 0),
        },
        keep: { discs: GROVE_CLAIMS },
      }),
    );

    const gale = await host.install('neptune:gale', 'Raising the gale', createGale);
    // Without the gale the air stands still: everything that reads its clock still works.
    const clock: GustClock = gale ? gale.clock : { phase: 0 };
    await host.install('neptune:whistle', 'Tuning the Whistle', (ctx) => createWhistle(ctx, clock));

    // One fence for all that lives here: the world's data, the grove's own things, the ice.
    const fence = dressing ? dressing.lifeFence() : makeFence(host.ctx, 'neptune', { discs: GROVE_CLAIMS });
    const beings = await host.install('neptune:beings', 'Waking the Kitefolk', (ctx) => createBeings(ctx, 'neptune', { fence, species: [{ def: KITE, capacity: 20 }] }));
    const village = declareVillage(host, beings, clock);
    await host.install('neptune:kite-mast', 'Flying the village kite', village.skyline);
    await host.install('neptune:plants', 'Planting streamer trees', (ctx) => createPlants(ctx, 'neptune', NEPTUNE_PLANTS, { fence, wind: NEPTUNE_WIND }));

    host.site({ id: host.world.port, label: 'Raising the windbreak' }, async (site) => {
      const landing = await site.install('neptune:lee', 'Raising the windbreak', (ctx) => createLee(ctx, deckPaint, (label) => site.breath(label)));
      if (landing) await site.install('neptune:exhibit', 'Pinning the globe', (ctx) => createNeptuneExhibit(ctx, landing.port, landing.boards));
    });
    if (gale) {
      // The circle round the whole pier and the head: awake wherever the rover is on its course.
      host.site({ id: 'neptune:pier', center: [PIER.from[0], (PIER.from[1] + PIER.to[1]) / 2 - 8], radius: 150, label: 'Standing the fins' }, async (site) => {
        await site.install('neptune:dash', 'Standing the fins', (ctx) => createPier(ctx, { paint: deckPaint, gale, beings, breath: (label) => site.breath(label) }));
      });
    }
    host.site({ id: 'neptune:grove', center: [GROVE.x, GROVE.z], radius: GROVE.radius + 2, label: 'Stringing the wind harp' }, async (site) => {
      await site.install('neptune:grove', 'Stringing the wind harp', (ctx) => createGrove(ctx, beings));
    });
  },
};

export default pack;
