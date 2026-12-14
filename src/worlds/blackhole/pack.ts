/**
 * The black hole's code: fetched the first time the visitor goes there (WORLD_PACKS), never at
 * boot. Last Stable Orbit: a station on the rim of a disc of light with a hole in the middle.
 *
 * For the whole world it installs, in this order: the light of the disc and the hole itself
 * (the ground's look: there from the first frame), the lens that bends that light round the
 * hole (pack/lens.ts), what the hole does (the pull, the drone, the fall), the tesseract a fall
 * arrives in (nothing of it is built before the first fall), the tide (what the hole does to
 * everything else: the pull's floor right across the world, the lean of the picture, the dust
 * that streams in, the drag on whatever lies loose), the wormhole's far mouth off the disc's
 * rim (src/world/wormhole.ts), the pastimes adrift on the disc, the rock field, the Watchers'
 * herd and their gnomon, their posts along the Safe Line, and the plants. One fence, made from
 * the dressing, serves the beings and the plants, so that neither stands in a rock.
 *
 * Its places are sites:
 *   horizon              the port: pad, chapter boards, station, gate and pier. Built with
 *                        the world, in four slices. It never sleeps: its lights and its dish
 *                        show right across the disc.
 *   blackhole:dive       the dare at the pier's head. `eager`: its two clocks stand in the
 *                        middle of the view a visitor arrives to, so they are there when the
 *                        curtain lifts instead of appearing a moment later. One short slice.
 *   blackhole:dock       the spinning module off the station's south-west rim, to be docked
 *                        with. In the background.
 *   blackhole:orbit      the second dare, on the Safe Line east of the pier's head: a minute
 *                        in orbit on slick tyres (pack/orbit.ts). In the background.
 *   blackhole:settlement the Watchers' houses (declared by the life kit), in the background.
 *   blackhole:far-side   a lookout across the hole, in the background.
 *   blackhole:finale     the passport's sign and pad on the station, and the finale that plays
 *                        there once every world is stamped. In the background.
 */
import type { WorldPack } from '../../types';
import { dressWorld } from '../../world/dress';
import { makeFence } from '../../world/life/fence';
import { createPlants } from '../../world/life/plants';
import { BLACKHOLE_PLANTS } from '../../world/life/plants/worlds/blackhole';
import { createWormholeEnd, wormholeKeep } from '../../world/wormhole';
import { createDisc } from './pack/disc';
import { buildDive } from './pack/dive';
import { DOCK_SITE, buildDock } from './pack/dock';
import { buildFarSide } from './pack/farside';
import { FINALE_SITE, buildFinale } from './pack/finale';
import { createHole } from './pack/hole';
import { createIcons } from './pack/icons';
import { CENTER, DIVE, FAR_SIDE, PIER, SAFE_LINE, STATION, WORLD, radiusAt } from './pack/layout';
import { createLens } from './pack/lens';
import { ORBIT_SITE, buildOrbit } from './pack/orbit';
import { buildPort } from './pack/port';
import { createTesseract } from './pack/tesseract';
import { createTide, tideElsewhere } from './pack/tide';
import { createWatchPosts, declareWatchers } from './pack/watchers';

const pack: WorldPack = {
  // Twelve for the world (the lens and the wormhole's far mouth among them), four for the port, one for the dive.
  steps: 17,
  async build(host) {
    const disc = await host.install('blackhole:disc', 'Lighting the disc', createDisc);
    // After the disc, whose light it bends and whose far side it has step aside. (Off on the low tier: the modelled rim and arch stay.)
    await host.install('blackhole:lens', 'Bending the light', (ctx) => createLens(ctx, disc));
    const hole = await host.install('blackhole:hole', 'Waking the hole', createHole);
    // After the hole, which hands it the rover at the end of a fall. (Without the hole there are no falls.)
    await host.install('blackhole:tesseract', 'Folding the tesseract', (ctx) => createTesseract(ctx, hole));
    // After both: it stands down while the rover is in the fall's well or in the tesseract, and asks the hole which.
    await host.install('blackhole:tide', 'Turning the tide', (ctx) => createTide(ctx, hole));
    // The wormhole's far mouth, off the disc's rim east of south, and the passage back to Saturn (src/world/wormhole.ts).
    // After the tide, which stands down while a rover is in its throat (tideElsewhere).
    await host.install('blackhole:wormhole', 'Opening the wormhole', (ctx) => createWormholeEnd(ctx, 'blackhole', { elsewhere: tideElsewhere }));
    await host.install('blackhole:pastimes', 'Setting the pastimes adrift', createIcons);

    // Rock in the world's tones on the outer disc only, thickening towards the rim. (The
    // course inside the line is fenced by the world's data.) A deck has no verge: no road
    // furniture, no rim markers; the pier and the station are lined with deck pieces instead.
    // No loose stones: the tide drags whatever lies loose into the hole, and the physics
    // fetches a stone that fell back to its spot awake, where the tide would take it again.
    // A stone popping back onto the disc every minute is worse than none; the dust's dark
    // grit stands for what is small enough to be carried off.
    const dressing = await host.install('blackhole:dressing', 'Strewing the rim', (ctx) =>
      dressWorld(ctx, WORLD, {
        roads: false,
        markers: false,
        rocks: { boulders: 5, piles: 0.4, pebbles: 110, loose: 0, rim: 0.7, patchy: 0.7, where: (x, z) => Math.min(1, Math.max(0, (radiusAt(x, z) - SAFE_LINE - 8) / 30)) },
        keep: { discs: [{ center: [FAR_SIDE.x, FAR_SIDE.z], radius: FAR_SIDE.radius }, wormholeKeep('blackhole')] },
      }),
    );
    const fence = dressing ? dressing.lifeFence() : makeFence(host.ctx, WORLD, { discs: [{ center: [FAR_SIDE.x, FAR_SIDE.z], radius: FAR_SIDE.radius }, wormholeKeep('blackhole')] });

    const { beings } = await declareWatchers(host, fence);
    await host.install('blackhole:watch', 'Posting the watch', (ctx) => createWatchPosts(ctx, beings));
    await host.install('blackhole:plants', 'Growing the glass reeds', (ctx) => createPlants(ctx, WORLD, BLACKHOLE_PLANTS, { fence }));

    // The port's circle takes in the station and the whole pier.
    const middle = (STATION.z + STATION.radius + PIER.to) / 2;
    host.site({ id: host.world.port, center: [STATION.x, middle], radius: STATION.z + STATION.radius - middle + 4, wake: 0 }, buildPort);
    host.site({ id: 'blackhole:dive', center: CENTER, radius: DIVE.course + 10, eager: true, label: 'How deep?' }, (site) => buildDive(site, hole));
    host.site({ id: 'blackhole:dock', ...DOCK_SITE, label: 'The dock' }, (site) => buildDock(site, hole));
    host.site({ id: 'blackhole:orbit', ...ORBIT_SITE, label: 'Hold an orbit' }, (site) => buildOrbit(site, hole, disc));
    host.site({ id: 'blackhole:far-side', center: [FAR_SIDE.x, FAR_SIDE.z], radius: FAR_SIDE.radius + 4, label: 'The far side' }, buildFarSide);
    host.site({ id: 'blackhole:finale', ...FINALE_SITE, label: 'The finale' }, buildFinale);
  },
};

export default pack;
