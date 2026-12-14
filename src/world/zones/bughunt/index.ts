/**
 * THE BUG HUNT: ten bugs got loose from somebody's build and hid round the moon's portfolio
 * places and beside its roads. Each is a classic programming bug (an off-by-one, a null
 * reference, a race condition ...). Driving into one, or using it from beside it, files it:
 * the card beside it becomes its bug report, with the one-line fix. The bug board by the gate
 * of Crater Park keeps count and gives a line on where each of the missing ones hides.
 *
 * It builds on what the moon already has for things to find off the roads (scatter/discoveries):
 * spots worked out from the layout and the terrain instead of written down, a card and a small
 * reaction to the interact key apiece, ground claimed so that nothing grows through a find.
 * What it adds is that these finds are kept: the list of filed bugs in the browser (store.ts),
 * and their number with the activity service, as an untimed collection ('playground.bughunt',
 * bronze at 4, silver at 7, gold at all ten), so that the hunt shows with the other records,
 * earns its medals there, and is let loose again when the records are cleared.
 *
 * HOW IT IS BUILT (see the files beside this one):
 *  - bugs.ts     the ten bugs and their reports, as data
 *  - plan.ts     where each hides, and where the board stands
 *  - store.ts    which are filed, between visits
 *  - critter.ts  the bug itself: four shared geometries, one draw call apiece
 *  - site.ts     the bugs of one place: how they behave and what files them
 *  - board.ts    the bug board
 * The hunt itself (below) is installed with the world: it plans the spots, owns what every
 * bug shares and keeps the count. The bugs of each place are a site of the moon's pack, built
 * in the background once the rover is near and asleep while it is far.
 *
 * WHEN THE LAST ONE IS FILED the board lights, a notice says so, and 'bughunt:complete' goes
 * out on the bus for whoever wants to answer it.
 *
 * FOR TESTS: `window.__zemanister.state().bugs` is `{ caught, total }`, and
 * `window.__zemanister.systems['moon:bughunt'].debug` lists every bug with where it is and where
 * a rover can be stood within reach of it, files one by id, and lets them all loose.
 */
import * as THREE from 'three';
import { zoneById } from '../../../config';
import { medalFor } from '../../../core/activities';
import type { ActivityDef, AudioSystem, GameContext, System, WorldHost } from '../../../types';
import { CLAIM_REACH, registerClaims, scatterClaims } from '../../scatter/shared';
import { BUGS, HUNT_ACTIVITY } from './bugs';
import { makeCritterKit } from './critter';
import { planHunt, type HuntPlan, type Placed } from './plan';
import { createBugSite, type HuntSource } from './site';
import { bugStore } from './store';

/** `host.install` calls `installBugHunt` makes with the world: the hunt itself. */
export const BUGHUNT_STEPS = 1;
/** Metres beyond a place's own ground at which its bugs go to sleep. */
const WAKE = 70;

/** One bug as the debug handle reports it. */
export interface BugReport {
  id: string;
  title: string;
  site: string;
  /** How it behaves at large: 'still', 'loop' or 'field'. */
  manner: string;
  /** Where it is now (where it is planned to stand, while its place is not built). */
  x: number;
  z: number;
  /** Driving into it files it; otherwise only the interact key does, from `park`. */
  touch: boolean;
  /** A spot within reach of it where a rover can be stood. */
  park: { x: number; z: number };
  caught: boolean;
}

export interface HuntSystem extends System {
  readonly hunt: HuntSource;
  readonly plan: HuntPlan;
  readonly debug: {
    readonly bugs: BugReport[];
    /** Where the board stands and where its pad lies. */
    readonly board: { x: number; z: number; pad: { x: number; z: number } } | null;
    /** File a bug as if the rover had caught it. False for one already filed, or an id that is no bug. */
    file(id: string): boolean;
    /** Let every bug loose again (the record of the hunt stays as it is). */
    reset(): void;
  };
}

export function createHunt(ctx: GameContext): HuntSystem {
  const park = zoneById('playground');
  const total = BUGS.length;
  // Declared with the moon's challenges; should that entry be missing, the hunt still keeps count.
  const declared = ctx.activities.defs.find((candidate) => candidate.id === HUNT_ACTIVITY);
  const def: ActivityDef = declared ?? { id: HUNT_ACTIVITY, zone: park.id, title: 'Bug hunt', kind: 'score', unit: 'bugs', unitOne: 'bug', medals: [total, 7, 4] };
  if (!declared) ctx.activities.register(def);

  // After the scatter, before the life: the spots are found against what the scatter put down.
  const plan = planHunt(ctx);
  const placed: Placed[] = plan.sites.flatMap((site) => [...site.bugs]);
  const kit = makeCritterKit();

  // The hunt's light, parked on a hidden mesh under the world: the load draws with it once, so
  // the bugs, built later in the background, bring nothing new to the frame they first show in.
  const swatch = new THREE.Mesh(kit.wild[0], kit.light);
  swatch.name = 'moon:bughunt-light';
  swatch.visible = false;
  ctx.scene.add(swatch);

  /**
   * The open ground the hunt keeps (a runner's field, a bug's own spot) joins what the scatter
   * has claimed, so that the moon's fence plants nothing there. The hunt's own questions about
   * that ground must not be answered with the hunt's own claims: while it asks, they stand aside.
   */
  let asking = false;
  const claimed = scatterClaims('moon');
  const unclaim = registerClaims('moon', (x, z) => {
    let nearest: number = CLAIM_REACH;
    if (asking) return nearest;
    for (const spot of plan.keep) {
      const gap = Math.hypot(x - spot.x, z - spot.z) - spot.radius;
      if (gap < nearest) nearest = gap;
    }
    return nearest;
  });

  let version = 0;
  const watched = new Map<string, { x: number; z: number }>();

  /** The count as the records have it. A list that outlived its record (a full disk, another build) is reported again. */
  const report = (): void => {
    const count = bugStore.count;
    const best = ctx.activities.record(HUNT_ACTIVITY).best;
    if (count > 0 && (best === null || best < count)) ctx.activities.report(HUNT_ACTIVITY, count);
  };
  report();

  const hunt: HuntSource = {
    kit,
    light: kit.light,
    def,
    total,
    get count() {
      return bugStore.count;
    },
    get version() {
      return version;
    },
    caught: (id) => bugStore.has(id),
    leads: () => placed.filter((bug) => !bugStore.has(bug.def.id)).sort((a, b) => a.index - b.index).map((bug) => bug.hint),
    file(bug, at) {
      if (!bugStore.add(bug.def.id)) return false;
      version++;
      const count = bugStore.count;
      const before = medalFor(def, count - 1);
      const medal = medalFor(def, count);
      report();

      const done = count >= total;
      const audio = ctx.audio as AudioSystem | undefined;
      // Each one a step higher up the scale, so a hunt is heard climbing.
      audio?.play('collect', { rate: 1 + count * 0.07, at });
      let text = `Bug filed: ${bug.def.title}. ${count} of ${total}`;
      if (done) text = `All ${total} bugs filed${medal ? `, a ${medal} medal,` : ''} and the board at ${park.name} is lit.`;
      else if (medal && medal !== before) text += `, and a ${medal} medal.`;
      else if (count === 1) text += `. The bug board at ${park.name} has leads on the rest.`;
      else text += '.';
      ctx.events.emit('ui:notice', { text });
      if (done) {
        // A rising figure, in tune with whatever is playing.
        [13, 15, 16, 18].forEach((degree, i) => audio?.tone(degree, { voice: 'chime', delay: 0.2 + i * 0.14, volume: 0.6, duration: 1.8 }));
        ctx.events.emit('bughunt:complete', { total });
      } else if (medal && medal !== before) {
        audio?.play('score');
      }
      return true;
    },
    free(x, z) {
      asking = true;
      const gap = claimed(x, z);
      asking = false;
      return gap;
    },
    watch(id, live) {
      if (live) watched.set(id, live);
      else watched.delete(id);
    },
  };

  const offRecords = ctx.events.on('activity:records', () => {
    // The hunt goes with the records: when they are cleared, the bugs are loose again.
    if (bugStore.count === 0 || ctx.activities.record(HUNT_ACTIVITY).plays > 0) return;
    bugStore.clear();
    version++;
  });

  const round = (n: number): number => Math.round(n * 100) / 100;
  const board = plan.sites.find((site) => site.board)?.board ?? null;

  return {
    hunt,
    plan,
    debug: {
      get bugs(): BugReport[] {
        return plan.sites.flatMap((site) =>
          site.bugs.map((bug) => {
            const live = watched.get(bug.def.id);
            return {
              id: bug.def.id,
              title: bug.def.title,
              site: site.id,
              manner: bug.manner.kind,
              x: round(live ? live.x : bug.x),
              z: round(live ? live.z : bug.z),
              touch: bug.touch,
              park: { x: round(bug.park.x), z: round(bug.park.z) },
              caught: bugStore.has(bug.def.id),
            };
          }),
        );
      },
      board: board ? { x: round(board.x), z: round(board.z), pad: { x: round(board.pad.x), z: round(board.pad.z) } } : null,
      file(id) {
        const bug = placed.find((candidate) => candidate.def.id === id);
        if (!bug) return false;
        const live = watched.get(id);
        const x = live ? live.x : bug.x;
        const z = live ? live.z : bug.z;
        return hunt.file(bug, { x, y: ctx.terrain.heightAt(x, z) + bug.lift, z });
      },
      reset() {
        bugStore.clear();
        version++;
      },
    },
    dispose() {
      offRecords();
      unclaim();
      watched.clear();
      swatch.removeFromParent();
      kit.dispose();
    },
  };
}

/**
 * Install the hunt with the moon: call it from the pack's `build`, after the scatter (the hunt
 * keeps off what the scatter put down) and before the life (which keeps off the hunt's ground).
 * The hunt itself is one step of the load; the bugs of each place are declared as sites.
 */
export async function installBugHunt(host: WorldHost): Promise<void> {
  const system = await host.install('moon:bughunt', 'Letting the bugs out', createHunt);
  if (!system) return;
  for (const site of system.plan.sites) {
    host.site({ id: site.id, center: site.center, radius: site.radius, wake: WAKE, label: site.label }, async (place) => {
      await place.install(site.id, site.label, (ctx) => createBugSite(ctx, system.hunt, site));
    });
  }
}
