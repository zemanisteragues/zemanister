/**
 * HOW DEEP? ('blackhole.deep'): the dare at the head of the pier.
 *
 *   the pad      at the pier's head, between the two clocks. Using it puts the rover on the
 *                mark just outside the Safe Line, nose to the hole, with a full boost tank,
 *                and counts down.
 *   the dive     cross the line (the dashed pale circle 100 m from the centre), go in as far
 *                as you dare, and come back out over the line anywhere round it. Only then
 *                does the dive count. The score is how many metres past the line the rover
 *                was at its deepest, to a tenth. The fine rings on the disc are ten metres apart.
 *   void         a rover that goes over the disc's inner edge is the hole's (see hole.ts): the
 *                run is cancelled there and the rover falls; hole.ts says where it arrives.
 *   also ended   by the reset key or a recall, by standing still for eight seconds past the
 *                line, by not reaching the line in twenty seconds, after two minutes, and by
 *                leaving (a quick trip, the rocket): the activity service ends those itself.
 *   again        for a while after a dive ends "Dive again" rides with the rover, one key away
 *                (not during a fall, nor in the tesseract, nor afloat; it goes when another run
 *                of this world counts down, and for good when the rover goes weightless).
 *
 * THE CLOCKS. IN HERE keeps the rover's own time, OUTSIDE the time of everyone who stayed on
 * the station. They run together while the rover is on the station or the rim, and OUTSIDE
 * runs away the deeper the rover goes; back on the station IN HERE is wound forward to agree.
 *
 * MEASURED, with the rover as this world's feel makes it (14 m/s, 22 on boost) and the pull
 * of layout.ts, by scripted runs from the mark (depth in metres past the line; the disc ends
 * at 66):
 *   straight in, no boost, a full turn begun 3 / 8 / 14 / 20 / 30 m past the line
 *                                                     20.2 / 26.1 / 33.1 / 40.1 / 53.4
 *   the same, begun 33 m past the line or deeper      the hole has it (the pull carries the turn in)
 *   straight in on boost, turned anywhere past 30 m   the hole has it (35 to 40 m/s at the edge)
 *   in forwards, out backwards from 15 / 25 m         35.5 / the hole has it
 *   a pass on a chord aimed 70 / 60 / 50 / 40 m from the centre, boost or not
 *                                                     30.2 / 40.2 / 50.2 / 60.3
 *   a pass aimed at 38 / 36 m                         62.3 / 64.5
 *   a pass aimed at 35 m                              the hole has it (the tyres let go)
 * So a turn can earn bronze (25) and, begun in a window six metres wide, silver (45); gold
 * (58) takes a pass that clears the centre by no more than 42 m, seven from where the tyres
 * let go. The scripted driver holds its line against the pull without error; a hand on the
 * wheel will not, which is the dare. The medals are in the world's data.
 */
import * as THREE from 'three';
import { formatResult } from '../../../core/activities';
import { KIT_COLORS as C, Sculpt, asProp, createPropSet, lit, painted } from '../../../world/props';
import { makeLabel } from '../../../world/text';
import type { ActivityDef, AudioSystem, CardData, GameContext, Interactable, RoverSystem, SfxName, System, WorldHost } from '../../../types';
import { ACTIVITIES, ZONES } from '../places';
import type { Hole } from './hole';
import { ACCENT, CLOCKS, CX, DISC, DIVE, SAFE_LINE, WORLD, outsideRate, radiusAt } from './layout';
import { span } from './time';

const TAU = Math.PI * 2;
const DIVE_ID = ACTIVITIES[0].id;
/** The run is abandoned when the rover has not reached the line by then, has stood still past it this long, or has taken this long over it. Seconds. */
const APPROACH_LIMIT = 20;
const STILL_LIMIT = 8;
const RUN_LIMIT = 120;
/** Out again means this far outside the line, metres: a rover that turns on the line itself has not finished twice. */
const OUT = 0.6;
/** "Dive again": how long it is offered and how near the rover has to be. */
const AGAIN = { seconds: 45, radius: 4.5 } as const;
/** The start pad's prompt, and how much further than its radius a focused prompt keeps its focus (as core/interactions has it). */
const PAD_ID = 'blackhole:dive';
const PAD_SLACK = 1.12;

const DEPTH_TEXT: readonly string[] = Array.from({ length: 70 }, (_, m) => `${m} m past the line`);

type Phase = 'idle' | 'countdown' | 'approach' | 'inside';

interface LineClock {
  object: THREE.Group;
  hand: THREE.Mesh;
}

/**
 * One of the two clocks at the line: a dial on a tall post, read from both sides, with its
 * name under it. The hand is its own mesh; whoever owns the clock turns it.
 */
function makeLineClock(name: string): LineClock {
  const H = 5.6;
  const R = 1.55;
  /** How far in front of the post's axis each name plate hangs: the post is 0.2 m thick there. */
  const PLATE_OFF = 0.26;
  const s = new Sculpt();
  const l = new Sculpt();
  s.box(1.5, 0.3, 1.5, C.trim, { p: [0, 0.18, 0] });
  s.box(1.0, 0.16, 1.0, C.hull, { p: [0, 0.41, 0] });
  s.cyl(0.16, 0.26, H - R - 0.4, 6, C.hull, { p: [0, 0.49 + (H - R - 0.4) / 2, 0] });
  s.cyl(R, R, 0.36, 20, C.trim, { p: [0, H, 0], r: [Math.PI / 2, 0, 0] });
  for (const face of [-1, 1]) {
    l.torus(R * 0.98, 0.06, 4, 28, '#ffffff', { p: [0, H, face * 0.19] });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      l.box(0.07, i % 3 === 0 ? 0.36 : 0.18, 0.04, '#ffffff', { p: [Math.sin(a) * R * 0.8, H + Math.cos(a) * R * 0.8, face * 0.2], r: [0, 0, -a] });
    }
  }
  const body = s.build();
  const light = l.build();
  const hands = new Sculpt();
  for (const face of [-1, 1]) {
    hands.box(0.1, R * 0.82, 0.04, '#ffffff', { p: [0, R * 0.33, face * 0.23] });
    hands.cyl(0.13, 0.13, 0.05, 8, '#ffffff', { p: [0, 0, face * 0.23], r: [Math.PI / 2, 0, 0] });
  }
  const handGeometry = hands.build();
  const hand = lit(handGeometry, '#ffffff', 1.7);
  hand.position.y = H;
  // Its name, on a plate either side of the post and clear of it: one plate in the post's own
  // plane had the post standing through the middle of the word.
  const label = makeLabel(name, { height: 0.46, weight: 700, letterSpacing: 0.1, plate: true, fontSize: 64 });
  label.object.position.set(0, H - R - 0.5, -PLATE_OFF);
  const back = new THREE.Mesh(label.object.geometry, label.material);
  back.name = 'label';
  back.rotation.y = Math.PI;
  back.position.set(0, H - R - 0.5, PLATE_OFF);
  const group = new THREE.Group();
  group.add(painted(body), lit(light, ACCENT, 1.6), hand, label.object, back);
  asProp(
    group,
    'line-clock',
    [
      // The plinth, as tall as the rover's nose: at its own height the front wheels climbed it and the rover hung on the post.
      { shape: 'box', half: [0.75, 0.5, 0.75], at: [0, 0.53, 0] },
      { shape: 'cylinder', halfHeight: (H - R) / 2, radius: 0.28, at: [0, (H - R) / 2 + 0.3, 0] },
      { shape: 'box', half: [R, R, 0.2], at: [0, H, 0] },
    ],
    { owned: [body, light, handGeometry, label] },
  );
  return { object: group, hand };
}

export interface DiveSystem extends System {
  readonly debug: {
    start(): void;
    readonly phase: Phase;
    readonly again: boolean;
    readonly deepest: number;
    readonly clocks: { inHere: number; outside: number };
  };
}

function createDive(ctx: GameContext, hole: Hole | null): DiveSystem {
  const zone = ZONES[0];
  const props = createPropSet(ctx, 'blackhole-dive');
  const roverOf = (): RoverSystem | undefined => ctx.rover as RoverSystem | undefined;
  const play = (name: SfxName, opts?: { volume?: number; rate?: number }): void => {
    (ctx.audio as AudioSystem | undefined)?.play(name, opts);
  };
  // The definition is the world's data: looked up, not declared.
  const def: ActivityDef = ctx.activities.defs.find((candidate) => candidate.id === DIVE_ID) ?? ACTIVITIES[0];

  /* -------------------------------------------------------------- clocks */
  const inHere = makeLineClock('IN HERE');
  const outside = makeLineClock('OUTSIDE');
  props.place(inHere.object, { x: CX - CLOCKS.east, z: CLOCKS.z });
  props.place(outside.object, { x: CX + CLOCKS.east, z: CLOCKS.z });
  const time = { inHere: 0, outside: 0 };

  /* --------------------------------------------------------------- cards */
  const facts = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(DIVE_ID);
    const medals = def.medals;
    return [
      { label: 'Your deepest', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) },
      ...(medals ? [{ label: 'Gold', value: formatResult(def, medals[0]) }, { label: 'Silver', value: formatResult(def, medals[1]) }, { label: 'Bronze', value: formatResult(def, medals[2]) }] : []),
    ];
  };
  const card: CardData = {
    kicker: zone.name,
    title: def.title,
    body: 'A dare. Cross the Safe Line, go in as far as you dare and come back out over the line: only then does the dive count. The score is how far past the line you went; the fine rings are ten metres apart. The pull grows with every metre, and past the edge of the disc there is no floor.',
    facts: facts(),
    tags: ['Scored', 'Depth'],
    accent: ACCENT,
  };

  /* ------------------------------------------------------------- the run */
  let phase: Phase = 'idle';
  let holding = false;
  const run = { clock: 0, still: 0, deepest: SAFE_LINE, metres: -1, inHere: 0, outside: 0 };
  /** The hole took the rover in the middle of a dive. */
  let taken = false;

  const hold = (on: boolean): void => {
    const rover = roverOf();
    if (!rover) return;
    if (on) {
      rover.setHeld(true);
      holding = true;
    } else if (holding) {
      rover.setHeld(false);
      holding = false;
    }
  };

  const endRun = (): void => {
    if (phase === 'idle') return;
    phase = 'idle';
    hold(false);
  };

  const counting = (): boolean => {
    const current = ctx.activities.current;
    return current !== null && current.def.id === DIVE_ID && current.phase === 'countdown';
  };

  const startDive = (): void => {
    const rover = roverOf();
    // (Nor from where a fall took the rover: a dive starts on the disc.)
    if (!rover || counting() || hole?.falling || hole?.away || ctx.state.cinematic) return;
    // Cancels whatever was running, a dive of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(DIVE_ID);
    again.withdraw();
    rover.teleport(DIVE.mark.x, DIVE.mark.z, DIVE.mark.heading);
    rover.refillBoost();
    hold(true);
    phase = 'countdown';
    run.clock = run.still = run.inHere = run.outside = 0;
    run.deepest = SAFE_LINE;
    run.metres = -1;
    ctx.activities.setStatus('Over the line, as deep as you dare, and back out');
  };

  const foul = (reason: string): void => {
    ctx.activities.cancel(reason);
  };

  /* --------------------------------------------------------------- again */
  // A prompt without a pad that rides with the rover, so it is there wherever a dive ended. It
  // goes when its time is up, and before that whenever the rover is at some other prompt:
  // riding with the rover it would always be the nearest and hide every card on the pier.
  const againItem: Interactable = { id: 'blackhole:dive-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: 'Dive again', yields: true, onActivate: () => startDive() };
  let againLeft = 0;
  let againListed = false;
  const atAnother = (x: number, z: number): boolean => {
    const all = ctx.interactions.all;
    for (let i = 0; i < all.length; i++) {
      const item = all[i];
      if (item === againItem || item.id === againItem.id) continue;
      // A margin round every other prompt, so this one does not flash up between two panels of
      // the pier. Not round the dive's own pad: a dive that never left the mark ends three
      // metres from it, on the very edge of its reach, and one of the two must be there. For
      // the pad the test is the one the prompts themselves are focused by.
      const reach = item.id === PAD_ID ? item.radius * (item === ctx.interactions.focused ? PAD_SLACK : 1) : item.radius + 1.5;
      const dx = item.position.x - x;
      const dz = item.position.z - z;
      if (dx * dx + dz * dz < reach * reach) return true;
    }
    return false;
  };
  const list = (on: boolean): void => {
    if (on === againListed) return;
    againListed = on;
    if (on) ctx.interactions.add(againItem);
    else ctx.interactions.remove(againItem.id);
  };
  const again = {
    offer(): void {
      if (ctx.worlds.current.id !== WORLD) return;
      againLeft = AGAIN.seconds;
    },
    withdraw(): void {
      againLeft = 0;
      list(false);
    },
    update(dt: number, rover: RoverSystem): void {
      if (againLeft <= 0) return;
      againLeft -= dt;
      const p = rover.position;
      // Not in a fall (from the lip on the rover is the hole's, and no dive starts there), nor
      // where a fall took the rover (the tesseract), nor afloat (the throat, the dock adrift):
      // the offer is for the disc.
      if (againLeft <= 0 || rover.stowed || rover.weightless || ctx.state.cinematic || hole?.falling || hole?.away) {
        list(false);
        return;
      }
      againItem.position.set(p.x, p.y, p.z);
      list(!atAnother(p.x, p.z));
    },
  };

  /* ---------------------------------------------------------------- pad */
  props.beacon(
    { id: PAD_ID, position: new THREE.Vector3(DIVE.pad.x, 0, DIVE.pad.z), radius: 3, prompt: 'Start the dive', card, onActivate: startDive },
    { color: ACCENT, radius: 1.9, focusGlow: 0.5 },
  );

  /* -------------------------------------------------------------- events */
  const offs = [
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== DIVE_ID) return;
      hold(false);
      if (phase !== 'countdown') return;
      phase = 'approach';
      run.clock = run.still = 0;
    }),
    ctx.events.on('activity:finish', (result) => {
      if (result.id !== DIVE_ID) return;
      endRun();
      card.facts = facts();
      ctx.events.emit('ui:notice', { text: `In here: ${span(run.inHere)}. Outside: ${span(run.outside)}.` });
      again.offer();
    }),
    ctx.events.on('activity:cancel', ({ id, restart }) => {
      if (id !== DIVE_ID) return;
      endRun();
      // Replaced by a fresh start: that one is on its way. Taken by the hole: offered once the rover is back.
      if (restart) return;
      if (hole?.falling) taken = true;
      else again.offer();
    }),
    ctx.events.on('activity:records', () => {
      card.facts = facts();
    }),
    // The reset key or a recall: that dive is over.
    ctx.events.on('rover:respawn', ({ cause }) => {
      if (phase !== 'idle') foul(cause === 'reset' ? 'Rover reset' : 'Rover recalled');
    }),
    // Boarding the rocket in the middle of a dive ends it there, before the flight's pictures.
    ctx.events.on('flight:phase', ({ phase: flight, from }) => {
      if (flight === 'board' && from === WORLD && phase !== 'idle') foul('Boarded the rocket');
    }),
    ctx.events.on('world:change', () => again.withdraw()),
    ctx.events.on('rover:travel', () => again.withdraw()),
    // Another run of this world has begun (the orbit, the dock): the offer to dive again goes.
    ctx.events.on('activity:countdown', ({ id }) => {
      if (id !== DIVE_ID) again.withdraw();
    }),
    // Afloat (the wormhole's throat is seven seconds' drive from where a dive can end): the offer goes, and does not come back.
    ctx.events.on('rover:weightless', ({ active }) => {
      if (active) again.withdraw();
    }),
  ];
  const offReturn = hole?.onReturn(() => {
    // Only a dive the hole took is offered again; a rover that simply drove in is left in peace.
    if (taken) again.offer();
    taken = false;
  });

  const stepRun = (dt: number, rover: RoverSystem): void => {
    const p = rover.position;
    const r = radiusAt(p.x, p.z);
    run.clock += dt;
    if (run.clock > RUN_LIMIT) {
      foul('Out of time');
      return;
    }
    if (phase === 'approach') {
      if (r < SAFE_LINE) {
        phase = 'inside';
        run.deepest = r;
        run.still = 0;
        play('ping', { volume: 0.5, rate: 0.8 });
      } else if (run.clock > APPROACH_LIMIT) {
        foul('Never crossed the Safe Line');
      } else if (r > SAFE_LINE + 60) {
        foul('Drove away from the hole');
      }
      return;
    }

    // Past the line.
    run.inHere += dt;
    run.outside += dt * outsideRate(r);
    if (r < run.deepest) run.deepest = r;
    const depth = Math.max(0, Math.round((SAFE_LINE - run.deepest) * 10) / 10);
    ctx.activities.setScore(depth);
    const metres = Math.min(DEPTH_TEXT.length - 1, Math.floor(Math.max(0, SAFE_LINE - r)));
    if (metres !== run.metres) {
      run.metres = metres;
      ctx.activities.setStatus(DEPTH_TEXT[metres]);
    }
    if (r > SAFE_LINE + OUT) {
      // Out over the line: the dive counts.
      ctx.activities.finish(depth);
      return;
    }
    run.still = Math.abs(rover.speed) < 0.6 && rover.grounded ? run.still + dt : 0;
    if (run.still > STILL_LIMIT) foul('Stopped for too long');
  };

  return {
    fixedUpdate(dt) {
      const rover = roverOf();
      if (!rover || phase === 'idle') return;
      const current = ctx.activities.current;
      if (!current || current.def.id !== DIVE_ID) {
        // Ended without telling us (should not happen: the events above cover it).
        endRun();
        return;
      }
      if (current.phase !== 'running') return;
      hold(false);
      stepRun(dt, rover);
    },

    update(dt, elapsed) {
      props.update(dt, elapsed);
      const rover = roverOf();
      if (!rover) return;
      again.update(dt, rover);

      // The clocks. On the station the rover's own is wound forward to the one outside.
      const r = rover.stowed ? DISC.outer + 1 : radiusAt(rover.position.x, rover.position.z);
      time.inHere += dt;
      time.outside += dt * outsideRate(r);
      if (r > DISC.outer) time.inHere += (time.outside - time.inHere) * (1 - Math.exp(-dt * 1.6));
      // One turn a minute, clockwise for whoever stands on the pier.
      inHere.hand.rotation.z = -(time.inHere / 60) * TAU;
      outside.hand.rotation.z = -(time.outside / 60) * TAU;
    },

    dispose() {
      if (phase !== 'idle') ctx.activities.cancel('The dive closed');
      hold(false);
      again.withdraw();
      offReturn?.();
      for (const off of offs) off();
      props.dispose();
    },

    debug: {
      start: startDive,
      get phase(): Phase {
        return phase;
      },
      get again(): boolean {
        return againListed;
      },
      get deepest(): number {
        return run.deepest;
      },
      clocks: time,
    },
  };
}

/** Build the dive: one install inside its own site. */
export async function buildDive(site: WorldHost, hole: Hole | null): Promise<void> {
  await site.install('blackhole:dive', 'Winding the two clocks', (ctx) => createDive(ctx, hole));
}
