/**
 * CRUST CROSSING ('venus.crust'): shore to shore across the lava lake, on crust that will not wait.
 *
 *   the start    where the road from Cinder Rest meets the west shore: a gate over the road, a
 *                pad, a board with the times to beat. The pad puts the rover on its mark, a
 *                short run-up from the lava, and counts down.
 *   the lake     four legs that zigzag north, south and north again: fourteen slabs and, at
 *                the end of each of the first three legs, an islet (see slabs.ts).
 *   the finish   dry ground on the east shore between two lit posts, a pad that takes the
 *                rover back for another go, and a sign for the way home round the lake.
 *
 * THE RULES. The clock runs from GO until the wheels stand on the east shore. The three islets
 * are taken in order, each over the slabs of its leg (an islet hopped onto from the shore does
 * not count, nor does a far shore reached without a slab of the last leg). A slab starts down
 * a second after the wheels touch it and is under at two and a half; the lava then puts the
 * rover back on the last islet it reached (on its mark, before the first) with four seconds
 * added, and every slab comes straight back up for it.
 * The run is given up when the rover leaves the lake, is reset or recalled, stands still for
 * half a minute or takes four minutes.
 *
 * WHY IT IS FAIR. In this air a hop is flown, not thrown (weather.ts): with the throttle held
 * it carries about 10 m, a slab's spacing, whatever the run-up, because the crust is soft and
 * holds the rover to a crawl; let go, the hop stops short, and the wheel steers it all the
 * way down. So a crossing is two seconds of flying at a time: aim, hold or ease, land, hop.
 */
import * as THREE from 'three';
import { PALETTE, WORLDS } from '../../../config';
import { formatResult } from '../../../core/activities';
import type { ActivityDef, CardData, GameContext, Interactable, Medal, System } from '../../../types';
import { Sculpt, asProp, createPropSet, lit, makeGateway, makeSignpost, painted } from '../../../world/props';
import { makeTextPanel } from '../../../world/text';
import type { DipKind, Lava } from './lava';
import { FINISH, LAKE, LEG_COUNT, START, STONES, TONE, WORLD, facing, scene } from './layout';
import { createStoneField, type StoneField } from './slabs';

export const CROSSING_ID = 'venus.crust';
/** Seconds a dip costs. */
const PENALTY = 4;
/** The run is abandoned when the rover has stood still this long, or has taken this long. Seconds. */
const STILL_LIMIT = 30;
const RUN_LIMIT = 240;
/** A rover this far beyond the shore has left the lake. Metres. */
const LEFT = 26;
/** "Again", where a run ended: how long it is offered and how near the rover has to be. */
const AGAIN = { seconds: 40, radius: 4.5 } as const;
/** How long a dip's line stays in the status. Seconds. */
const DIP_HINT = 2.6;
const MEDAL_ORDER: readonly Medal[] = ['gold', 'silver', 'bronze'];

const LEG_STATUS: readonly string[] = ['Leg 1 of 4 · to the first islet', 'Leg 2 of 4 · to the second islet', 'Leg 3 of 4 · to the third islet', 'Last leg · to the east shore'];

type Phase = 'idle' | 'countdown' | 'run';

export interface Crossing extends System {
  readonly field: StoneField;
  readonly debug: {
    readonly phase: Phase;
    readonly leg: number;
    readonly dips: number;
    readonly again: boolean;
    start(): void;
  };
}

/** A finish post: a basalt stump with a cold lamp on it. */
function makePost(): THREE.Group {
  const s = new Sculpt();
  const l = new Sculpt();
  s.cyl(0.34, 0.46, 0.5, 7, TONE.basaltDark, { p: [0, 0.25, 0] });
  s.cyl(0.1, 0.14, 2.6, 6, TONE.basalt, { p: [0, 1.8, 0] });
  s.cyl(0.26, 0.2, 0.16, 6, TONE.basaltLight, { p: [0, 3.14, 0] });
  l.cyl(0.24, 0.17, 0.42, 6, '#ffffff', { p: [0, 3.42, 0] });
  for (const y of [1.2, 2.0]) l.cyl(0.13, 0.13, 0.08, 6, '#ffffff', { p: [0, y, 0] });
  const body = s.build();
  const lamp = l.build();
  const group = new THREE.Group();
  group.add(painted(body), lit(lamp, PALETTE.accent2, 1.5));
  return asProp(group, 'finish-post', [{ shape: 'cylinder', halfHeight: 1.6, radius: 0.2, at: [0, 1.6, 0] }], { owned: [body, lamp] });
}

/**
 * Build the crossing. `breath` is the site's slice point: awaited between the pieces, so that no
 * stretch of the build is longer than a few milliseconds.
 */
export async function createCrossing(ctx: GameContext, lava: Lava | null, breath: () => Promise<void>): Promise<Crossing> {
  const zone = WORLDS[WORLD].zones[0];
  const color = PALETTE.accent2;
  const props = createPropSet(ctx, 'venus-crossing');
  const field = await createStoneField(ctx, breath);
  await breath();
  const def: ActivityDef = ctx.activities.defs.find((candidate) => candidate.id === CROSSING_ID) ?? { id: CROSSING_ID, zone: zone.id, title: 'Crust crossing', kind: 'time', roaming: true };
  const medals = def.medals;

  /* ------------------------------------------------------------ furniture */

  // The gate stands over the end of the road, behind the mark: nothing overhead where the rover hops.
  const gateAt = scene(31.2, 63.4);
  props.place(makeGateway({ label: 'CRUST CROSSING', sublabel: 'Shore to shore on sinking slabs', color: zone.color, span: 7.5, height: 4.6 }), {
    x: gateAt.x,
    z: gateAt.z,
    heading: facing(gateAt.x, gateAt.z, START.x, START.z),
  });

  await breath();
  // The finish: two posts either side of where the last hop comes ashore.
  const out = { x: FINISH.x - FINISH.shore.x, z: FINISH.z - FINISH.shore.z };
  const outLength = Math.hypot(out.x, out.z);
  const sideX = -out.z / outLength;
  const sideZ = out.x / outLength;
  for (const side of [-1, 1]) {
    props.place(makePost(), { x: FINISH.shore.x + (out.x / outLength) * 2.5 + sideX * side * 7, z: FINISH.shore.z + (out.z / outLength) * 2.5 + sideZ * side * 7 });
  }
  await breath();
  // The way home: round the south of the lake.
  const homeAt = { x: FINISH.again.x + sideX * 5, z: FINISH.again.z + sideZ * 5 };
  props.place(makeSignpost({ boards: [{ text: 'Cinder Rest', direction: facing(homeAt.x, homeAt.z, zone.center[0], zone.center[1] + 60), color: zone.color }] }), homeAt);

  await breath();

  /* -------------------------------------------------------------- records */

  const facts = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(CROSSING_ID);
    const list = [{ label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) }];
    if (medals) {
      list.push({ label: 'Gold', value: formatResult(def, medals[0]) }, { label: 'Silver', value: formatResult(def, medals[1]) }, { label: 'Bronze', value: formatResult(def, medals[2]) });
    }
    return list;
  };
  const card: CardData = {
    kicker: `${zone.name} · ${zone.subtitle}`,
    title: def.title,
    body: 'Cross the lava lake on its crust. Hold the throttle through each hop to reach the next slab, ease off to drop short, and steer in the air. A slab sinks soon after the wheels touch it; the three islets with the cold lamps never do. Lava puts the rover back on the last islet and adds four seconds.',
    facts: facts(),
    tags: ['Timed', 'Shore to shore'],
    accent: color,
  };
  const boardCard = (): CardData => {
    const record = ctx.activities.record(CROSSING_ID);
    const held = record.medal ? MEDAL_ORDER.indexOf(record.medal) : MEDAL_ORDER.length;
    const next = held > 0 && medals ? MEDAL_ORDER[held - 1] : null;
    return {
      kicker: 'Crust crossing',
      title: record.best === null ? 'No time yet' : formatResult(def, record.best),
      body: record.best === null ? 'Hop the slabs to the far shore.' : record.medal ? `Best crossing: ${record.medal}.` : 'Best crossing.',
      facts: [
        { label: 'Last', value: record.last === null ? 'none' : formatResult(def, record.last) },
        ...(next && medals ? [{ label: `For ${next}`, value: formatResult(def, medals[MEDAL_ORDER.indexOf(next)]) }] : []),
      ],
      accent: color,
    };
  };
  // The board: beside the pad, turned to whoever comes down the road.
  const boardAt = scene(33.4, 68.6);
  const board = makeTextPanel(boardCard(), { width: 3.2, height: 1.8, theme: 'dark', accent: color, resolution: ctx.quality.settings.detail >= 0.9 ? 640 : 512 });
  const stand = new Sculpt();
  stand.box(0.5, 0.2, 0.5, TONE.basaltDark, { p: [0, 0.1, 0] });
  stand.box(0.14, 1.3, 0.14, TONE.basalt, { p: [0, 0.75, 0] });
  stand.box(3.4, 2.0, 0.12, TONE.basaltDark, { p: [0, 2.3, 0.07] });
  const standGeometry = stand.build();
  const boardGroup = new THREE.Group();
  boardGroup.add(painted(standGeometry), board.object);
  board.object.position.set(0, 2.3, 0);
  props.place(asProp(boardGroup, 'crossing-board', [{ shape: 'box', half: [1.7, 1.65, 0.1], at: [0, 1.65, 0.07] }], { owned: [standGeometry, board] }), {
    x: boardAt.x,
    z: boardAt.z,
    heading: facing(boardAt.x, boardAt.z, gateAt.x - 6, gateAt.z - 2),
  });
  await breath();
  let boardDirty = false;
  const refresh = (): void => {
    card.facts = facts();
    boardDirty = true;
  };

  /* ---------------------------------------------------------------- the run */

  let phase: Phase = 'idle';
  let holding = false;
  /** Islets reached so far: the leg being driven. */
  let leg = 0;
  let dips = 0;
  let stillFor = 0;
  let hint = 0;
  let statusLeg = -1;
  let statusDips = -1;
  /** The leg of the slab the wheels last stood on, -1 once they have stood on dry ground since. */
  let via = -1;
  /** A slab of the last leg has carried the rover. */
  let lastLegCrossed = false;

  const hold = (on: boolean): void => {
    if (holding === on) return;
    holding = on;
    ctx.rover?.setHeld(on);
  };

  const isletOf = (count: number): { x: number; z: number } | null => {
    let seen = 0;
    for (const stone of STONES) {
      if (!stone.islet) continue;
      seen++;
      if (seen === count) return stone;
    }
    return null;
  };
  /** The stone after the `count`th islet (the first slab of the next leg). */
  const afterIslet = (count: number): { x: number; z: number } => {
    let seen = 0;
    for (let i = 0; i < STONES.length; i++) {
      if (!STONES[i].islet) continue;
      seen++;
      if (seen === count) return STONES[i + 1];
    }
    return STONES[0];
  };

  const showStatus = (): void => {
    if (hint > 0 || (statusLeg === leg && statusDips === dips)) return;
    statusLeg = leg;
    statusDips = dips;
    const base = LEG_STATUS[Math.min(leg, LEG_STATUS.length - 1)];
    ctx.activities.setStatus(dips === 0 ? base : `${base} · ${dips} ${dips === 1 ? 'dip' : 'dips'}`);
  };

  /** A line in the status for a moment, in place of the leg's. */
  const remind = (text: string): void => {
    if (hint > 0) return;
    hint = DIP_HINT;
    statusLeg = -1;
    ctx.activities.setStatus(text);
  };

  const endRun = (): void => {
    if (phase === 'idle') return;
    phase = 'idle';
    hold(false);
    if (lava) lava.intercept = null;
  };

  const counting = (): boolean => {
    const current = ctx.activities.current;
    return current !== null && current.def.id === CROSSING_ID && current.phase === 'countdown';
  };

  const startRun = (): void => {
    const rover = ctx.rover;
    if (!rover || ctx.worlds.current.id !== WORLD || counting()) return;
    // Replaces whatever was running, a crossing included: its cancel has settled the place by the time this returns.
    ctx.activities.start(CROSSING_ID, { countdown: 3 });
    again.withdraw();
    field.raise();
    rover.teleport(START.x, START.z, START.heading);
    rover.refillBoost();
    hold(true);
    phase = 'countdown';
    leg = 0;
    dips = 0;
    stillFor = 0;
    hint = 0;
    statusLeg = statusDips = -1;
    via = -1;
    lastLegCrossed = false;
    if (lava) lava.intercept = onDip;
    ctx.activities.setStatus('Hold the throttle through each hop. The slabs sink.');
  };

  /** The lava has the rover during a run: back to the last islet, four seconds on the clock. */
  const onDip = (kind: DipKind): boolean => {
    if (phase !== 'run' || kind !== 'lake') return false;
    const rover = ctx.rover;
    dips++;
    ctx.activities.addTime(PENALTY);
    field.raise();
    const islet = isletOf(leg);
    if (islet) {
      const next = afterIslet(leg);
      rover.teleport(islet.x, islet.z, facing(islet.x, islet.z, next.x, next.z), field.isletTop);
    } else {
      rover.teleport(START.x, START.z, START.heading);
    }
    hint = DIP_HINT;
    statusLeg = -1;
    ctx.activities.setStatus(islet ? `Lava! +${PENALTY} s · back on the islet` : `Lava! +${PENALTY} s · back on the shore`);
    return true;
  };

  /* --------------------------------------------------------------- again */

  const againItem: Interactable = { id: 'venus-crossing-retry', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Cross again', yields: true, onActivate: () => startRun() };
  let againLeft = 0;
  const lakeX = LAKE.x;
  const lakeZ = LAKE.z;
  const nearLake = (x: number, z: number): boolean => Math.hypot(x - lakeX, z - lakeZ) < LAKE.shore + LEFT;
  /**
   * Where "again" is offered: a little beyond where a run is given up, so that leaving the lake
   * still ends with the offer, and short of the port, whose boards have prompts of their own.
   */
  const inReach = (x: number, z: number): boolean => Math.hypot(x - lakeX, z - lakeZ) < LAKE.shore + LEFT + 8;
  const nearPad = (x: number, z: number): boolean => (x - START.pad.x) ** 2 + (z - START.pad.z) ** 2 < 36 || (x - FINISH.again.x) ** 2 + (z - FINISH.again.z) ** 2 < 36;
  const again = {
    offer(): void {
      const rover = ctx.rover;
      if (!rover || ctx.worlds.current.id !== WORLD) return;
      const p = rover.position;
      if (!inReach(p.x, p.z) || nearPad(p.x, p.z)) return;
      againItem.position.set(p.x, p.y, p.z);
      if (againLeft <= 0) ctx.interactions.add(againItem);
      againLeft = AGAIN.seconds;
    },
    withdraw(): void {
      if (againLeft <= 0) return;
      againLeft = 0;
      ctx.interactions.remove(againItem.id);
    },
    update(dt: number): void {
      if (againLeft <= 0) return;
      const p = ctx.rover.position;
      if (!inReach(p.x, p.z) || nearPad(p.x, p.z)) {
        again.withdraw();
        return;
      }
      againItem.position.set(p.x, p.y, p.z);
      againLeft -= dt;
      if (againLeft <= 0) ctx.interactions.remove(againItem.id);
    },
  };

  /* --------------------------------------------------------------- pads */

  await breath();
  props.beacon(
    { id: 'venus-crossing-start', position: new THREE.Vector3(START.pad.x, 0, START.pad.z), radius: 3.2, prompt: 'Start the crossing', card, onFocus: refresh, onActivate: startRun },
    { color, radius: 1.9 },
  );
  await breath();
  props.beacon(
    { id: 'venus-crossing-again', position: new THREE.Vector3(FINISH.again.x, 0, FINISH.again.z), radius: 3.4, prompt: 'Back to the start and cross again', card, onFocus: refresh, onActivate: startRun },
    { color, radius: 1.7 },
  );

  /* -------------------------------------------------------------- events */

  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== CROSSING_ID) return;
      hold(false);
      if (phase !== 'countdown') return;
      phase = 'run';
      stillFor = 0;
      // A slab touched while the lights counted is back for the run.
      field.raise();
      showStatus();
    }),
    ctx.events.on('activity:finish', (result) => {
      if (result.id !== CROSSING_ID) return;
      endRun();
      refresh();
      again.offer();
    }),
    ctx.events.on('activity:cancel', ({ id, restart }) => {
      if (id !== CROSSING_ID) return;
      endRun();
      // Replaced by a fresh start: that one is already on its way.
      if (!restart) again.offer();
    }),
    ctx.events.on('activity:records', refresh),
    // The reset key, or a recall from beyond the rim: the rover is at the port and the run is over.
    ctx.events.on('rover:respawn', ({ cause }) => {
      if (phase !== 'idle' && ctx.activities.current?.def.id === CROSSING_ID) ctx.activities.cancel(cause === 'reset' ? 'Rover reset' : 'Rover recalled');
      again.withdraw();
    }),
    ctx.events.on('world:change', () => again.withdraw()),
    ctx.events.on('rover:travel', () => again.withdraw()),
  ];

  const system: Crossing = {
    field,
    fixedUpdate(dt) {
      field.step(dt);
      if (phase === 'idle') return;
      const current = ctx.activities.current;
      if (!current || current.def.id !== CROSSING_ID) {
        // Ended without telling us (the events above cover every way known).
        endRun();
        return;
      }
      if (current.phase !== 'running') return;
      hold(false);
      const rover = ctx.rover;
      const p = rover.position;

      if (hint > 0) hint -= dt;
      // Progress: the islets, in order, each reached over the slabs of its leg. Round by the
      // shore is not a crossing: dry ground forgets the slabs behind it.
      const on = field.under;
      const dry = on < 0 && rover.grounded && ctx.terrain.heightAt(p.x, p.z) > LAKE.level + 0.05;
      if (on >= 0) {
        const stone = STONES[on];
        if (!stone.islet) {
          via = stone.leg;
          if (stone.leg === LEG_COUNT - 1 && leg >= LEG_COUNT - 1) lastLegCrossed = true;
        } else if (stone.leg === leg) {
          if (via === leg) {
            leg++;
            ctx.activities.split(`Islet ${leg}`);
          } else {
            remind('Islets count when reached over the slabs');
          }
        }
      } else if (dry) {
        via = -1;
      }
      showStatus();

      if (leg >= LEG_COUNT - 1 && dry && Math.hypot(p.x - FINISH.shore.x, p.z - FINISH.shore.z) < FINISH.reach) {
        if (lastLegCrossed) {
          ctx.activities.finish();
          return;
        }
        remind('The far shore counts when reached over the slabs');
      }
      if (!nearLake(p.x, p.z)) {
        ctx.activities.cancel('Left the lake');
        return;
      }
      stillFor = Math.abs(rover.speed) < 0.5 ? stillFor + dt : 0;
      if (stillFor > STILL_LIMIT) ctx.activities.cancel('Run abandoned');
      else if (current.time > RUN_LIMIT) ctx.activities.cancel('Out of time');
    },
    update(dt, elapsed) {
      props.update(dt, elapsed);
      field.draw(dt, elapsed);
      again.update(dt);
      // The board is repainted between runs only: a canvas redraw is not for the middle of a hop.
      if (boardDirty && phase === 'idle') {
        boardDirty = false;
        board.setCard(boardCard());
      }
    },
    dispose() {
      if (phase !== 'idle' && ctx.activities.current?.def.id === CROSSING_ID) ctx.activities.cancel('The crossing closed');
      endRun();
      again.withdraw();
      for (const off of offs) off();
      field.dispose();
      props.dispose();
    },
    debug: {
      get phase(): Phase {
        return phase;
      },
      get leg(): number {
        return leg;
      },
      get dips(): number {
        return dips;
      },
      get again(): boolean {
        return againLeft > 0;
      },
      start: startRun,
    },
  };
  return system;
}
