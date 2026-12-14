/**
 * The moon's code: the home world's pack. It is imported statically by main.ts and built at
 * boot behind the loading card (every other world's pack is fetched on arrival).
 *
 * For the whole world it installs the scatter (the road furniture and the rocks of the open
 * ground, visible from everywhere) and the moon's life (pack/life.ts: the Burrowers, their
 * burrows as a site of their own, the plants of the open ground, streamed). Each of the
 * twelve places is one site, built by the installer it always had.
 *
 * Every one of the twelve is `eager`. Each installer is a single block of eight to thirty-five
 * milliseconds on a fast desktop, more than may run while the visitor drives (STREAM.maxStep),
 * and each brings shader programs of its own, whose first draw is another stall. Built behind
 * the start screen instead (tried, and measured), they made the opening view stutter for two
 * to three seconds. A place that is to be built in the background must be written in slices
 * and draw with programs its world has already drawn: the burrows are, and they are the one
 * place of the moon that is built after the loading card has gone (some ten milliseconds
 * of work, in pieces of three or less).
 *
 * So are the bugs of the bug hunt (world/zones/bughunt): the hunt itself is one step with the
 * world, and the bugs of each place are a small site apiece, a bug or two drawn with the kit's
 * own materials, built in the background and asleep while the rover is far.
 *
 * And the meteor showers (world/meteors, with the Moon's table in ./showers.ts): one system
 * for the whole world, after the scatter and the life, because a rock lands clear of what
 * they put down. It is built here, BEFORE the rover, the camera rig and the audio exist: it
 * reads none of them until it is stepped.
 */
import type { GameContext, System, WorldPack, ZoneId } from '../../types';
import { createMeteorShower, slotsNamed } from '../../world/meteors';
import { createScatter } from '../../world/scatter';
import { createAboutZone } from '../../world/zones/about';
import { BUGHUNT_STEPS, installBugHunt } from '../../world/zones/bughunt';
import { createCircuitZone } from '../../world/zones/circuit';
import { createContactZone } from '../../world/zones/contact';
import { createGardenZone } from '../../world/zones/garden';
import { createGymZone } from '../../world/zones/gym';
import { createLakeZone } from '../../world/zones/lake';
import { createLandingZone } from '../../world/zones/landing';
import { createLaunchZone } from '../../world/zones/launch';
import { createPlaygroundZone } from '../../world/zones/playground';
import { createProjectsZone } from '../../world/zones/projects';
import { createSkillsZone } from '../../world/zones/skills';
import { createStadiumZone } from '../../world/zones/stadium';
import { createMoonLab } from './pack/lab';
import { LIFE_STEPS, installMoonLife } from './pack/life';
import { SHOWERS } from './showers';

interface Place {
  id: ZoneId;
  /** What the loading card says while it is built. */
  label: string;
  create: (ctx: GameContext) => System;
  /**
   * True: it never sleeps. Its landmark moves or blinks (the tower's lamps, the dome, the
   * crystals, the signal lights, the pennants, the slipway's index) and is large enough to be
   * drawn from right across the map, where a sleeping place would show it standing still.
   * The other places' moving parts are all small enough to be culled before they sleep.
   */
  seenFromAfar?: boolean;
}

/** In the order their systems update, which is the order they were always installed in. */
const PLACES: readonly Place[] = [
  { id: 'landing', label: 'Clearing the landing pad', create: createLandingZone },
  { id: 'projects', label: 'Raising Hangar Row', create: createProjectsZone, seenFromAfar: true },
  { id: 'about', label: 'Opening the observatory', create: createAboutZone, seenFromAfar: true },
  { id: 'skills', label: 'Growing the crystal field', create: createSkillsZone, seenFromAfar: true },
  { id: 'contact', label: 'Aligning the comms array', create: createContactZone, seenFromAfar: true },
  { id: 'playground', label: 'Digging Crater Park', create: createPlaygroundZone, seenFromAfar: true },
  { id: 'stadium', label: 'Marking out the pitch', create: createStadiumZone },
  { id: 'lake', label: 'Roping off the swim lanes', create: createLakeZone },
  { id: 'circuit', label: 'Laying out the circuit', create: createCircuitZone },
  { id: 'garden', label: 'Tuning the echo garden', create: createGardenZone },
  { id: 'gym', label: 'Racking the weights', create: createGymZone },
  { id: 'launch', label: 'Raising the launch tower', create: createLaunchZone, seenFromAfar: true },
];

const pack: WorldPack = {
  // The scatter, the bug hunt, the life, the meteor showers, the prototype bay and the twelve places.
  steps: 3 + BUGHUNT_STEPS + LIFE_STEPS + PLACES.length,
  async build(host) {
    const scatter = await host.install('scatter', 'Scattering rocks', createScatter);
    // After the scatter and before the life: the hunt hides its bugs clear of what the scatter
    // put down, and the life keeps off the ground the hunt takes. Its bugs are places of their
    // own, built in the background like the burrows.
    await installBugHunt(host);
    // After the scatter: the life keeps off what the scatter put down.
    const life = await installMoonLife(host);
    // After the scatter and the life: a rock lands clear of what they put down. Built before the
    // rover, the rig and the audio: the shower reads none of them until it is stepped.
    await host.install('moon:meteors', 'Watching the sky', (ctx) =>
      createMeteorShower(ctx, SHOWERS, {
        fence: life.fence,
        plants: life.plants,
        clutter: ['scatter-rubble'],
        furniture: scatter?.breakables ?? [],
        // The spare instances of the scatter's own loose-stone mesh: asked at the first landing that digs.
        stones: () => slotsNamed(ctx.scene, 'scatter-loose-rocks'),
      }),
    );
    await host.install('moon:lab', 'Wiring the return lift', createMoonLab);
    for (const place of PLACES) {
      host.site({ id: place.id, eager: true, wake: place.seenFromAfar ? 0 : undefined }, async (site) => {
        await site.install(`zone:${place.id}`, place.label, place.create);
      });
    }
  },
};

export default pack;
