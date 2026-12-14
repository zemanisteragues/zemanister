/**
 * Ceres's code: fetched the first time the visitor goes there (WORLD_PACKS), never at boot.
 *
 * The world kept for the admissions reader. For the whole world it installs the dressing
 * (lamps along the four walks, rim markers, a few rocks), the Ushers (of whom a handful roam
 * the open ground between the exhibits) and the plants. Its places are sites: the Commons (the
 * port, built with the world: the pad, the chapter boards and the fingerposts that name the
 * walks) and the four exhibits at the ends of the walks, each built on approach with two
 * Ushers of its own:
 *
 *   the project yard          a stand per project, switched on by the visitor   (pack/yard.ts)
 *   the hall of achievements  plinths under a colonnade                         (pack/exhibits.ts)
 *   why this subject          boards under the "Applying for …" sign, a telescope
 *   teams and leadership      boards in front of a dome
 *
 * Every word about the owner on them is the content's (`content.projects`, `content.college`);
 * a section that is still a placeholder is marked as one.
 *
 * Three things more stand on Ceres, none of them part of the application:
 *
 *   the stair of rocks   twelve rocks hung at the east and north rim, drawn with the world
 *                        (pack/hop/rocks.ts, 'ceres:hop-rocks'); what they do (their colliders,
 *                        their pulls, the timed climb 'ceres.hop') is a site of its own that
 *                        never sleeps while Ceres is on show (pack/hop.ts, 'ceres:hop')
 *   the workshop         east of the pad at the end of a short copper-studded walk: how the
 *                        site itself is built (pack/workshop.ts, 'ceres:workshop'), built on
 *                        approach like an exhibit
 *   the reader's         on the college link only (core/college.ts): a watcher installed first
 *   checklist            ('ceres:checklist'), told where each exhibit and the chapter boards
 *                        stand and, as each place is built, which pads carry its cards; and a
 *                        board west of the landing lane ('ceres:checklist-board')
 *                        (pack/checklist.ts)
 */
import { zoneById } from '../../config';
import { WORKSHOP } from '../../contract/workshop';
import { isCollegeLink, isCollegeVisit } from '../../core/college';
import type { WorldPack } from '../../types';
import { dressWorld, makeChapterBoards, makePort } from '../../world/dress';
import { createBeings } from '../../world/life';
import { makeFence } from '../../world/life/fence';
import { createPlants } from '../../world/life/plants';
import { CERES_PLANTS } from '../../world/life/plants/worlds/ceres';
import { createChecklistBoard, createChecklistWatch } from './pack/checklist';
import { createHall, createTeams, createWhy } from './pack/exhibits';
import { createHop } from './pack/hop';
import { HOP_KEEP, HOP_SITE } from './pack/hop/plan';
import { createHopRocks } from './pack/hop/rocks';
import { BETWEEN, COPPER, EXHIBITS, EXHIBIT_LIST, LIGHT, WORKSHOP_GROUND } from './pack/layout';
import { createWayOut } from './pack/signs';
import { USHER } from './pack/ushers';
import { createWorkshop } from './pack/workshop';
import { createYard } from './pack/yard';

const WORLD = 'ceres';

/** Ground of the pack's own that lamps, rocks, plants and roaming Ushers keep off: the four exhibits, the stair's three discs (its pad and ramp, its second rock, the foot of its way down) and the workshop. */
const KEEP = {
  discs: [
    ...EXHIBIT_LIST.map((place) => ({ center: [place.x, place.z] as const, radius: place.radius })),
    ...HOP_KEEP,
    { center: [WORKSHOP_GROUND.x, WORKSHOP_GROUND.z] as const, radius: WORKSHOP_GROUND.radius },
  ],
};

const pack: WorldPack = {
  // The dressing, the Ushers, the plants and the stair's rocks; and the port's three. On the college link two more: the checklist's watch and its board.
  get steps() {
    return isCollegeLink() ? 9 : 7;
  },
  async build(host) {
    // The reader's checklist, on the college link: the watcher first, before anything it watches is built.
    const watch = isCollegeVisit(host.ctx.params) ? await host.install('ceres:checklist', "Opening the reader's checklist", (ctx) => createChecklistWatch(ctx)) : null;
    // Where the exhibits stand is data: the pointer can name one before its site is built.
    if (watch) for (const place of EXHIBIT_LIST) watch.place(place.id, { x: place.x, z: place.z, radius: place.radius, color: place.accent });

    const dressing = await host.install('ceres:dressing', 'Sweeping the salt', (ctx) =>
      dressWorld(ctx, WORLD, {
        // The lamps are the world's pale blue on every walk; the studs of the workshop's walk are copper, like its mast and its gate.
        roads: { lampColor: () => LIGHT, studColor: (zone, track) => (track.path.id === WORKSHOP.road ? COPPER : zone), lampSpacing: 12 },
        markers: { count: 8 },
        rocks: { boulders: 4, piles: 0.4, pebbles: 90, loose: 1, rim: 0.4 },
        keep: KEEP,
      }),
    );
    // One fence for everything that lives here: the data, the exhibits' ground, and the dressing's rocks, lamps and signs.
    const fence = dressing ? dressing.lifeFence() : makeFence(host.ctx, WORLD, KEEP);

    // Two by each exhibit and the handful between them: sixteen is room to spare.
    const folk = await host.install('ceres:beings', 'Waking the Ushers', (ctx) => createBeings(ctx, WORLD, { fence, species: [{ def: USHER, capacity: 16 }] }));
    if (folk) {
      // The handful who mind no exhibit keep to the open ground between the four: fewer where detail is low.
      const detail = host.ctx.quality.settings.detail;
      try {
        folk.roam({ species: USHER, around: BETWEEN.center, inner: 0, outer: BETWEEN.reach, count: detail >= 0.9 ? 5 : detail >= 0.6 ? 4 : 3 });
      } catch (err) {
        console.error('[zemanister] ceres: the Ushers could not be sent roaming', err);
      }
    }

    await host.install('ceres:plants', 'Lighting salt lanterns', (ctx) => createPlants(ctx, WORLD, CERES_PLANTS, { fence }));

    // The stair of rocks at the east and north rim: drawn with the world, so it stands in the sky from the first frame.
    const stair = await host.install('ceres:hop-rocks', 'Hanging the stair of rocks', (ctx) => createHopRocks(ctx));

    host.site({ id: host.world.port }, async (site) => {
      const port = await site.install('ceres:pad', 'Marking the pad', (ctx) => makePort(ctx, WORLD, { lights: LIGHT }));
      if (!port) return;
      const boards = await site.install('ceres:chapter', 'Standing the chapter boards', (ctx) => makeChapterBoards(ctx, WORLD, port.spots.boards));
      if (watch && boards) {
        // The chapter's ground: the boards' arc of 9 m and the title board 3.2 m behind it. Its pads are registered by now: the watcher looks each up as it is told.
        watch.place('chapter', { x: port.spots.boards.at.x, z: port.spots.boards.at.z, radius: 12, color: LIGHT });
        watch.stand('chapter', boards.ids);
      }
      await site.install('ceres:way-out', 'Pointing the way out', (ctx) => createWayOut(ctx, port));
      // The checklist's own board, west of the landing lane and turned to the spawn: last, so that it takes a spot the others left free.
      if (watch) await site.install('ceres:checklist-board', 'Standing the checklist', (ctx) => createChecklistBoard(ctx, port, zoneById(host.world.port).spawn));
    });

    // The exhibits, each built when the rover comes near (the nearest first) and asleep when it is far.
    // Each tells the checklist's watcher which pads carry its cards, once its install has returned (the watcher looks the ids up at that call).
    const yard = EXHIBITS.projects;
    host.site({ id: yard.site, center: [yard.x, yard.z], radius: yard.radius, label: yard.label }, async (site) => {
      const made = await site.install(yard.site, 'Wiring the project yard', (ctx) => createYard(ctx, folk, (label) => site.breath(label)));
      if (watch && made) watch.stand('projects', made.stands.map((stand) => stand.interactable));
    });
    const hall = EXHIBITS.achievements;
    host.site({ id: hall.site, center: [hall.x, hall.z], radius: hall.radius, label: hall.label }, async (site) => {
      const made = await site.install(hall.site, 'Raising the colonnade', (ctx) => createHall(ctx, folk));
      // (The first board is the exhibit's title: its entries follow.)
      if (watch && made) watch.stand('achievements', made.boards.ids.slice(1));
    });
    const why = EXHIBITS.why;
    host.site({ id: why.site, center: [why.x, why.z], radius: why.radius, label: why.label }, async (site) => {
      const made = await site.install(why.site, 'Setting the telescope', (ctx) => createWhy(ctx, folk));
      if (watch && made) watch.stand('why', made.boards.ids.slice(1));
    });
    const teams = EXHIBITS.teams;
    host.site({ id: teams.site, center: [teams.x, teams.z], radius: teams.radius, label: teams.label }, async (site) => {
      const made = await site.install(teams.site, 'Roofing the dome', (ctx) => createTeams(ctx, folk));
      if (watch && made) watch.stand('teams', made.boards.ids.slice(1));
    });

    // The workshop: how the site itself is built, east of the pad. The default wake, like the exhibits: its meters and its cells may be driven round the world with.
    const shop = WORKSHOP_GROUND;
    host.site({ id: shop.site, center: [shop.x, shop.z], radius: shop.radius, label: shop.label }, async (site) => {
      await site.install(shop.site, 'Wiring the workshop', (ctx) => createWorkshop(ctx, folk, (label) => site.breath(label)));
    });

    // What the stair does (its colliders, its pulls, the climb): built in the background, never asleep while Ceres is.
    host.site({ ...HOP_SITE, label: 'The stair of rocks' }, async (site) => {
      if (stair) await site.install(HOP_SITE.id, 'Waking the rocks', (ctx) => createHop(ctx, stair, (label) => site.breath(label)));
    });
  },
};

export default pack;
