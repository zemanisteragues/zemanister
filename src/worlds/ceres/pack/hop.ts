/**
 * ASTEROID HOP ('ceres.hop', a time, roaming): the stair of rocks at Ceres's east and north
 * rim, as a place. rocks.ts drew it with the world; this, built in the background and never
 * asleep while Ceres is, makes it DO something: it builds the field (hop/field.ts: the
 * colliders, the two pushes and their state), the start pad and the board at the foot, the
 * timed climb, the readout, the cues of a catch, the marker and the mark, the beacon on the
 * Lookout and the view's rest there. The numbers and the law are hop/plan.ts.
 *
 * WHAT THE VISITOR DOES. Drives up the ramp onto rock 0 (or hops onto it). Rocks 1 and 2 are
 * ordinary Ceres jumps. From rock 3 Ceres has let go: line up on the pulsing lip and the
 * marker over it, drive for the edge, hop; the next rock draws the rover across the gap and
 * down onto its crown, and the catch shows (salt from under the wheels, a shiver of the view,
 * a chime one step higher each rock, the lip going bright). Holding the throttle in the air is
 * the hurry. Rolling off an edge goes nowhere: the rock brings the rover back. A hop made away
 * from both neighbours drifts back. On the Lookout the view rests higher and all of Ceres is
 * drawn below; the cairn at its south lip takes "Light the beacon", which stays lit on every
 * later visit; the painted lane is the way down, a fall of twelve seconds that the rover
 * brakes, with the nose free to turn.
 *
 * THE TIMED CLIMB, exactly:
 *  - The pad's prompt "Start the climb" puts the rover on rock 0's crown, a short run from its
 *    lip and facing rock 1, and holds it for the count. GO releases it.
 *  - Each first landing on a higher rock is a split, measured against the best climb's.
 *  - Two wheels on the Lookout for a quarter of a second stop the clock.
 *  - It ends without a time on: the reset key or a recall, the wheels on Ceres's ground for a
 *    second after GO, five minutes on the clock, the rover going weightless, going aboard a
 *    ship or lifting off, and (the service's own) a quick trip or another world.
 *  - After a finish, or a cancel with which the rover is not leaving, "Climb again" rides with
 *    the rover for 45 s.
 *
 * RULES IT KEEPS. No cut-scene: the HUD is up, the camera and the controls are the visitor's
 * the whole time; the only thing asked of the rig is where the view RESTS on the Lookout, a
 * hint written on every frame the rover has it and given back once (RULE REST: the flight's
 * port view shares the one hint). RULE FREE: while the flight has the rover, or it is stowed,
 * weightless or held by another, nothing is fed to the readout, no notice, chime, miss or
 * split is sent, the beacon's prompt and "Climb again" are unlisted, the marker, the mark and
 * the puffs are hidden, and a climb is not started (the field's `free`). One readout slot:
 * 'ceres:hop' is fed only outside a climb (the run panel has the climb), on a rock above the
 * first or in the air on the stair. Every string is made once; nothing is allocated per step
 * or per frame. Under reduced motion: no shiver, no salt, the lips and the marker steady; the
 * law itself is calmer (plan.ts). `dispose` ends a climb under way, releases the rover, gives
 * the view's rest back and takes everything it added away. No word here is about the owner.
 * The medals are reckoned, not driven (../places.ts).
 *
 * DEBUG: `window.__zemanister.systems['ceres:hop'].debug`, there once the place is built
 * (`await __zemanister.ctx.worlds.site('ceres:hop').ensure()`):
 *   start()                    begin a timed climb, as the pad does; true if one began
 *   phase                      'idle' | 'countdown' | 'run'
 *   free                       RULE FREE, now
 *   on, lastOn, holder         the rock under the wheels, the last stood on, the one that pulls (-1: none)
 *   hop, tether, leaving       { from, to } or null; the rock a rover left without a hop, or -1; in the drop
 *   highest, top, beacon       highest rock this visit, highest ever (kept), the beacon lit (kept)
 *   inAir, letGo, reach        off its wheels on the stair; H and W where the rover is
 *   weight, pull, thrust       net downward m/s² of Ceres and the weight push; the pull towards the aim (with the thrust); the thrust is on
 *   field(x, y, z, vx?, vy?, vz?, holder?)
 *                              the law at any point for a rover in the air held by `holder` (default: the nearest):
 *                              { x, y, z } both pushes, `weight`, `pull`, `letGo`, `reach`, `holder`
 *   put(i)                     stand the rover on rock i
 *   launch(i, speed, offDegrees, hop, late?)
 *                              from rock i with the nose at the lip (the body 1.3 m inside the edge; `late`: at the
 *                              edge itself) towards rock i + 1 turned by `offDegrees` (clockwise from above), at
 *                              `speed` along the crown, with or without the hop's 5.37 m/s
 *   strand(i, forget?)         lay the rover across rock i's lip with no wheel on anything and hold it there until a
 *                              net takes it (4 s at most); `forget`: as a rover that has stood on no rock
 *   landings, cues, misses, rescues, putBacks, drops
 *                              counts this visit (`cues`: catches that got their salt and shiver)
 *   bumps                      times the rover's hull or deck box has touched a rock's hull while its wheels were under that plane
 *   farthest                   { rock, axis, centre }: the most a rover that left a crown has been from each
 *   again                      "Climb again" is on offer
 *   quiet (writable)           true switches both pushes off
 *   solids                     { hulls, balls } standing
 *   plan                       the rocks, the law's numbers and the drop as built, with `base`, `ground`, `tongue`, `failures`
 */
import * as THREE from 'three';
import { formatResult } from '../../../core/activities';
import { createPropSet, headingTo, makeBillboard } from '../../../world/props';
import type { ActivityDef, CameraSystem, CardData, GameContext, GameEvents, InputDevice, Interactable, System } from '../../../types';
import { createHopField, type HopField } from './hop/field';
import { CAIRN, DROP, FOOT, HOP, HOP_ID, LANE, LOOKOUT, ROCKS, TURN, aimOf, type Vec } from './hop/plan';
import { MARKER, type HopRocks } from './hop/rocks';
import { readHop, writeHop } from './hop/store';
import { LIGHT } from './layout';

const WORLD = 'ceres';
const READOUT_ID = 'ceres:hop';
const COUNTDOWN = 3;
/** A climb that takes longer than this is stopped, seconds. */
const LIMIT = 300;
/** Seconds the wheels may be on Ceres's ground after GO, and on the Lookout before the clock stops. */
const GROUND = 1;
const ARRIVE = 0.25;
/** The wheels are on Ceres's ground: this near it, metres. */
const ON_GROUND = 0.7;
/** How near the start pad its prompt is offered, metres. */
const START_REACH = 4.5;
/**
 * Where the climb begins on rock 0: this far AHEAD of its middle, towards rock 1. WHY AHEAD. The hop to rock 1 is Ceres's
 * own (plan.ts): the rover leaves at whatever its run gave it, and rock 1 is 7.6 m across. Begun 1.8 m BEHIND the middle,
 * as this first stood, a rover floored from GO left at 7.0 m/s with its nose at the lip and came down 2.6 m past rock 1's
 * middle at 4.8 m/s, with 0.2 m of crown left for its front wheels: it rolled off the far side, and every scripted climb
 * ended there ("Back on Ceres"). Only a hop made with the nose still two metres short of the lip stayed on. From here the
 * same floored run leaves at 3.8 to 5.0 m/s for a hop made with the nose anywhere from 0.4 m short of the lip to 0.7 m
 * past it, and comes down 2.4 m short of rock 1's middle to 0.4 m past it at 3.3 to 3.9 m/s: every wheel on the crown and
 * 2.3 m or more of it ahead of the front wheels, where the brakes stop the rover in 1.2 m (in 2.3 m, a third of a second
 * late). With the throttle held through the air it comes down 0.7 m further on at 4.1 to 4.4 m/s, and the same holds from
 * 0.6 m short of the lip to 0.2 m past it. Reckoned, not driven: the law of plan.ts stepped as a point, which gave the
 * times of the first driven hops to 0.05 s.
 */
const START_AHEAD = 1.2;
/** "Climb again", where a climb ended: how long it is offered and how near the rover has to be to the prompt that rides along with it. */
const AGAIN = { seconds: 45, radius: 4.5 } as const;
/** How long the board shows the climb just made before it goes back to the record, and how long "Down on Ceres" stands. Seconds. */
const NEWS_SECONDS = 10;
const DOWN_SECONDS = 2.5;
/** The view's rest on the Lookout, RADIANS (30 degrees): the lens is then over the far-cull's line and all of Ceres is drawn. */
const REST = { pitch: 0.52 } as const;
/** The catch's cue above rock 2: puffs of salt, and the shiver. The first rock that has them. */
const CUE = { from: 3, puffs: 8, shake: 0.12, out: 0.9, speed: 2.2, lift: 0.6 } as const;
/**
 * The thrust's puffs: how many a frame, how far from the rover on the side away from the aim, how fast they leave; and
 * `from`, the least reach of the rocks (W, 0 … 1) at which they are drawn. The thrust is the pull again, times W: it is
 * drawn only where the rocks have at least half their reach. An ordinary hop on Ceres's ground under the stair has under
 * a tenth, a thrust of 0.2 to 0.4 m/s²: thrusters drawn firing there showed a force the numbers do not have. (W is a
 * half from 6.25 m over Ceres's ground: nothing shows on the first hop, the top of the second does, nearly all of the
 * hop off rock 2, and from rock 3 up all of every hop. Reckoned, not driven.) The brake's: how many a second at full
 * brake.
 */
const JET = { each: 2, off: 1.2, speed: 4, from: 0.5, brake: 20 } as const;

/* The words, made once. None is about the owner: all of it is the site's own copy. */
const WORDS = {
  start: 'Start the climb',
  again: 'Climb again',
  light: 'Light the beacon',
  ready: 'On the first rock: hop for the next',
  noteHop: 'Hop for the next rock',
  noteBeacon: 'The Lookout: light the beacon',
  noteLane: 'The Lookout: the marked lane is the way down',
  noteBack: 'Back to Ceres',
  noteDown: 'Down on Ceres',
  sayLeaving: 'Leaving the Lookout. Falling to Ceres, braked.',
  sayDown: 'Down on Ceres.',
  reset: 'Rover reset',
  recalled: 'Rover recalled',
  ground: 'Back on Ceres',
  late: 'Out of time',
  aboard: 'Went aboard',
  afloat: 'Set weightless',
  closed: 'The stair closed',
} as const;
/** Reasons a climb is cancelled with which the rover is leaving: no retry is offered then (nor to a rover the flight has, whatever the reason reads). */
const LEAVING: readonly string[] = ['Fast travel', 'Left for another world', WORDS.aboard];
const LET_GO: Readonly<Record<InputDevice, string>> = {
  keyboard: 'Ceres has let go. Only a hop lets go of a rock; in the air hold W to thrust for the next one.',
  gamepad: 'Ceres has let go. Only a hop lets go of a rock; in the air hold RT to thrust for the next one.',
  touch: 'Ceres has let go. Only a hop lets go of a rock; in the air push the stick up to thrust for the next one.',
};
const OF: readonly string[] = ROCKS.map((_rock, i) => `${i} of ${LOOKOUT}`);
const STATUS: readonly string[] = ROCKS.map((_rock, i) => `Rock ${i} of ${LOOKOUT}`);
const SPLITS: readonly string[] = ROCKS.map((_rock, i) => (i === LOOKOUT ? 'The Lookout' : `Rock ${i}`));
const DRIFT: readonly string[] = ROCKS.map((_rock, i) => `Drifting back to rock ${i}`);
const SAY_ROCK: readonly string[] = ROCKS.map((rock, i) => `Rock ${i} of ${LOOKOUT}, ${Math.round(rock.top)} metres up.`);
const SAY_MISS: readonly string[] = ROCKS.map((_rock, i) => `Missed. Drifting back to rock ${i}.`);
const SAY_LOOKOUT = `The Lookout, ${Math.round(ROCKS[LOOKOUT].top)} metres over Ceres. The beacon is at the south lip; the marked lane beside it is the way down.`;
/** Whole metres up, for the readout. */
const HEIGHTS: readonly string[] = Array.from({ length: 121 }, (_unused, metres) => `${metres} m`);

type Phase = 'idle' | 'countdown' | 'run';

export interface Hop extends System {
  readonly debug: {
    start(): boolean;
    readonly phase: Phase;
    readonly free: boolean;
    readonly on: number;
    readonly lastOn: number;
    readonly holder: number;
    readonly hop: { from: number; to: number } | null;
    readonly tether: number;
    readonly leaving: boolean;
    readonly highest: number;
    readonly top: number;
    readonly beacon: boolean;
    readonly inAir: boolean;
    readonly letGo: number;
    readonly reach: number;
    readonly weight: number;
    readonly pull: { x: number; y: number; z: number };
    readonly thrust: boolean;
    field: HopField['field'];
    put(i: number): boolean;
    launch: HopField['launch'];
    strand: HopField['strand'];
    readonly landings: number;
    readonly cues: number;
    readonly misses: number;
    readonly rescues: number;
    readonly putBacks: number;
    readonly drops: number;
    readonly bumps: number;
    readonly farthest: Readonly<{ rock: number; axis: number; centre: number }>;
    readonly again: boolean;
    quiet: boolean;
    readonly solids: { readonly hulls: number; readonly balls: number };
    readonly plan: {
      readonly rocks: typeof ROCKS;
      readonly hop: typeof HOP;
      readonly drop: typeof DROP;
      readonly lane: typeof LANE;
      readonly foot: typeof FOOT;
      readonly turn: number;
      readonly base: number;
      readonly ground: readonly number[];
      readonly tongue: { readonly slope: number };
      readonly failures: readonly string[];
    };
  };
}

/** The stair as a place. `breath` is the slice point between its pieces (the site's own), told what comes next. */
export async function createHop(ctx: GameContext, rocks: HopRocks, breath: (label?: string) => Promise<void>): Promise<Hop> {
  const found = ctx.activities.defs.find((candidate) => candidate.id === HOP_ID);
  // Its activity is the world's data: without that line there is no climb to offer, and the place says so by failing to build.
  if (!found) throw new Error(`${HOP_ID} is not among Ceres's activities`);
  const def: ActivityDef = found;
  const medals = def.medals ?? null;
  const calm = ctx.reducedMotion;
  const { x: X, y: Y, z: Z } = rocks.crowns;
  const audioOf = (): GameContext['audio'] | undefined => ctx.audio;
  const rigOf = (): CameraSystem | undefined => ctx.cameraRig;

  /* -------------------------------------------------- 1. what the stair does */
  const field = createHopField(ctx, rocks);
  const state = field.state;

  await breath('ceres:hop pad and board');

  /* ---------------------------------------------------- 2. the pad, the board */
  const props = createPropSet(ctx, 'ceres-hop-foot');
  const board = makeBillboard({ width: 4.4, height: 2.5, clearance: 1.25, color: LIGHT });
  // Beside the pad, turned to whoever comes to it: towards a point 4 m beyond the pad and 2 m to its far side.
  props.place(board, { x: FOOT.boardX, z: FOOT.boardZ, heading: headingTo(FOOT.boardX, FOOT.boardZ, FOOT.padX + 4 * FOOT.x - 2 * FOOT.z, FOOT.padZ + 4 * FOOT.z + 2 * FOOT.x) });

  await breath('ceres:hop cards');

  /* ------------------------------------------------------------- 3. the cards */
  const facts = (): { label: string; value: string }[] => {
    const record = ctx.activities.record(HOP_ID);
    const list = [{ label: 'Your best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) }];
    if (medals) {
      list.push({ label: 'Gold', value: formatResult(def, medals[0]) }, { label: 'Silver', value: formatResult(def, medals[1]) }, { label: 'Bronze', value: formatResult(def, medals[2]) });
    }
    return list;
  };
  const card: CardData = {
    kicker: 'Ceres · The east rim',
    title: def.title,
    body: 'Twelve rocks climb off Ceres into the belt, and each has a little gravity of its own. Drive onto the first and hop for the next. Higher up Ceres lets go: a rock keeps what rolls off it, only a hop lets go, and the next rock catches. In the air, hold the throttle to hurry. The clock stops on the Lookout.',
    facts: facts(),
    tags: ['Timed', 'First crown to the Lookout'],
    accent: LIGHT,
  };
  const lookoutCard: CardData = {
    kicker: 'Ceres · Over the north rim',
    title: 'The Lookout',
    body: 'All of Ceres from above: the Commons and the ship on the pad, the yard, the hall, the telescope and the dome. Light the beacon and it burns on every later visit. The marked lane is the way down: roll off its end and Ceres takes you back.',
    accent: LIGHT,
  };

  await breath('ceres:hop store');

  /* ------------------------------------------------------ 4. what is kept */
  const kept = readHop();
  // The splits belong to the record: cleared on another world, or before this place was built, the record went and they did not.
  if (kept.splits.length > 0 && ctx.activities.record(HOP_ID).best === null) {
    kept.splits = [];
    writeHop(kept);
  }
  rocks.beacon(kept.lit);
  /** Highest rock this visit; catches that got their cue; whether rock 3's notice was said. */
  let highest = -1;
  let cues = 0;
  let told = false;

  /* -------------------------------------------------------------- board */
  let news: { headline: string; value: string; detail: string } | null = null;
  let newsFor = 0;
  let boardDirty = true;
  const showBoard = (): void => {
    if (news) {
      board.setCard({ kicker: `${def.title} · ${news.headline}`, title: news.value, body: news.detail, accent: LIGHT });
      return;
    }
    const record = ctx.activities.record(HOP_ID);
    const rows = [{ label: 'Best', value: record.best === null ? 'Not set yet' : formatResult(def, record.best) }];
    if (record.last !== null) rows.push({ label: 'Last', value: formatResult(def, record.last) });
    if (medals) rows.push({ label: 'Gold · Silver · Bronze', value: `${medals[0]} · ${medals[1]} · ${medals[2]} s` });
    rows.push({ label: 'Highest rock', value: kept.top < 0 ? 'None yet' : kept.top === LOOKOUT ? 'The Lookout' : OF[kept.top] }, { label: 'Beacon', value: kept.lit ? 'Lit' : 'Not lit yet' });
    board.setCard({ kicker: 'Ceres · The stair of rocks', title: def.title, body: 'From the first crown to the Lookout, against the clock.', facts: rows, accent: LIGHT });
  };

  /* ------------------------------------------------------------ the climb */
  let phase: Phase = 'idle';
  /** The highest rock of this climb, and the clock at each rock's first landing. */
  let reached = 0;
  const times = new Float64Array(ROCKS.length);
  /** Seconds the wheels have been on Ceres's ground, and on the Lookout. */
  let groundFor = 0;
  let topFor = 0;

  /** A climb of ours is over, however it ended. */
  const endRun = (): void => {
    if (phase === 'idle') return;
    phase = 'idle';
    field.hold(false);
  };

  const counting = (): boolean => {
    const current = ctx.activities.current;
    return current !== null && current.def.id === HOP_ID && current.phase === 'countdown';
  };

  const start = (): boolean => {
    if (counting() || ctx.worlds.current.id !== WORLD) return false;
    // RULE FREE, and nothing that owns the rover or the screen.
    if (ctx.flight?.busy || ctx.state.transit || ctx.state.cinematic || ctx.rover.stowed || ctx.rover.weightless) return false;
    // Cancels whatever was running, a climb of ours included; `endRun` has tidied up by the time this returns.
    ctx.activities.start(HOP_ID, { countdown: COUNTDOWN });
    again.withdraw();
    // On rock 0's crown, a short run from its lip (START_AHEAD), facing rock 1.
    const way = Math.hypot(X[1] - X[0], Z[1] - Z[0]);
    const x = X[0] + ((X[1] - X[0]) / way) * START_AHEAD;
    const z = Z[0] + ((Z[1] - Z[0]) / way) * START_AHEAD;
    ctx.rover.teleport(x, z, headingTo(x, z, X[1], Z[1]), Y[0]);
    field.hold(true);
    phase = 'countdown';
    reached = 0;
    times.fill(0);
    groundFor = topFor = 0;
    news = null;
    newsFor = 0;
    boardDirty = true;
    ctx.activities.setStatus(WORDS.ready);
    return true;
  };

  /* ---------------------------------------------------------------- again */
  // An offer without a pad that rides with the rover (`yields`: wherever the rover is at
  // another prompt, that one has the key), listed only while the rover is free.
  const againItem: Interactable = { id: 'ceres-hop-again', position: new THREE.Vector3(), radius: AGAIN.radius, prompt: WORDS.again, yields: true, onActivate: () => void start() };
  let againLeft = 0;
  let againListed = false;
  const crowded = (x: number, z: number): boolean => {
    const all = ctx.interactions.all;
    for (let i = 0; i < all.length; i++) {
      const item = all[i];
      if (item.id === againItem.id) continue;
      const span = item.radius + 1.5;
      if ((item.position.x - x) ** 2 + (item.position.z - z) ** 2 < span * span) return true;
    }
    return false;
  };
  const listAgain = (on: boolean): void => {
    if (on === againListed) return;
    againListed = on;
    if (on) ctx.interactions.add(againItem);
    else ctx.interactions.remove(againItem.id);
  };
  const again = {
    offer(): void {
      if (ctx.worlds.current.id !== WORLD || !field.free() || ctx.state.cinematic) return;
      againLeft = AGAIN.seconds;
    },
    withdraw(): void {
      againLeft = 0;
      listAgain(false);
    },
    update(dt: number): void {
      if (againLeft <= 0) return;
      againLeft -= dt;
      if (againLeft <= 0) {
        again.withdraw();
        return;
      }
      const p = ctx.rover.position;
      againItem.position.set(p.x, p.y, p.z);
      listAgain(field.free() && !crowded(p.x, p.z));
    },
  };

  /* --------------------------------------------------------------- beacon */
  // Prompts reach in plan only: this one is listed only while the wheels are on the Lookout, so it is never offered from the ground 66 m under it.
  const beaconItem: Interactable = {
    id: 'ceres-hop-beacon',
    position: new THREE.Vector3(CAIRN.x, rocks.spots.cairn.y, CAIRN.z),
    radius: CAIRN.reach,
    prompt: WORDS.light,
    card: lookoutCard,
    onActivate: () => {
      if (kept.lit || !field.free() || state.on !== LOOKOUT) return;
      kept.lit = true;
      writeHop(kept);
      rocks.beacon(true);
      boardDirty = true;
      // Three rising notes.
      const audio = audioOf();
      audio?.tone(13, { voice: 'chime', volume: 0.7, duration: 1.8 });
      audio?.tone(15, { voice: 'chime', volume: 0.7, duration: 1.8, delay: 0.22 });
      audio?.tone(18, { voice: 'chime', volume: 0.75, duration: 2.6, delay: 0.44 });
    },
  };
  let beaconListed = false;
  const listBeacon = (on: boolean): void => {
    if (on === beaconListed) return;
    beaconListed = on;
    if (on) ctx.interactions.add(beaconItem);
    else ctx.interactions.remove(beaconItem.id);
  };

  /* ------------------------------------------------------------------ pad */
  props.beacons([{ id: 'ceres-hop', position: new THREE.Vector3(FOOT.padX, 0, FOOT.padZ), radius: START_REACH, prompt: WORDS.start, card, onActivate: () => void start() }], { color: LIGHT, radius: 1.8 });

  /* -------------------------------------------------------------- readout */
  const rockCell = { label: 'Rock', value: OF[0] };
  const heightCell = { label: 'Height', value: HEIGHTS[0] };
  const readout: GameEvents['ui:readout'] & { note: string; say: string } = { id: READOUT_ID, title: def.title, cells: [rockCell, heightCell], note: WORDS.noteHop, say: '' };
  /** Which stretch of the stair was last spoken (rocks 1 to 3, 4 to 6, 7 to 9, 10; the Lookout): a new line only on a new stretch. */
  let stretch = -1;
  /** The rover has stood on a rock above the first since it last stood on Ceres's ground: its flights are the stair's. */
  let climbing = false;
  /** The rover has stood on something that is no crown since it last stood on a rock: a hop from there is Ceres's own, and the marker and the pulsing lip stay hidden through it. */
  let ashore = true;
  /** Seconds "Down on Ceres" still stands after the drop. */
  let downFor = 0;
  /** A hop ran out in the air: until the next landing the line is "Drifting back". */
  let adrift = false;

  /* --------------------------------------------------------- the view's rest */
  let rested = false;
  /** Give the view's rest back, once, and only what was asked from here: the rig keeps one rest, and a hint somebody else has set since stands. */
  const unrest = (): void => {
    if (!rested) return;
    rested = false;
    const rig = rigOf();
    if (!rig) return;
    const held = rig.rest;
    if (held.pitch === REST.pitch && held.fov === 0 && held.lift === 0) rig.setRest(null);
  };

  /* ---------------------------------------------------------------- cues */
  const AIM: Vec = { x: 0, y: 0, z: 0 };
  /** Salt from under the wheels along the crown: a hop off a high rock, and a catch on one. */
  const salt = (rock: number): void => {
    const p = ctx.rover.position;
    for (let n = 0; n < CUE.puffs; n++) {
      const angle = (n / CUE.puffs) * Math.PI * 2 + rock;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      rocks.puff('salt', p.x + cos * CUE.out, Y[rock] + 0.15, p.z + sin * CUE.out, cos * CUE.speed, CUE.lift, sin * CUE.speed);
    }
  };
  /** The brake's puffs still owed, as a count that grows with the brake's strength. */
  let owed = 0;

  /* -------------------------------------------------------------- events */
  const offs = [
    field.onLand((rock, flew) => {
      adrift = false;
      rocks.light(rock, true);
      if (rock > highest) highest = rock;
      if (rock > kept.top) {
        kept.top = rock;
        writeHop(kept);
        boardDirty = true;
      }
      if (rock >= 1) climbing = true;
      // One line for a screen reader on each new stretch of the stair.
      const now = rock === LOOKOUT ? 9 : rock >= 1 ? Math.floor((rock - 1) / 3) : -1;
      if (now >= 0 && now !== stretch) {
        stretch = now;
        readout.say = rock === LOOKOUT ? SAY_LOOKOUT : SAY_ROCK[rock];
      }
      if (flew) {
        // Each rock a step higher up the scale, so a climb is heard climbing.
        audioOf()?.tone(8 + rock, { voice: 'chime', volume: 0.7, duration: 1.6 });
        if (rock >= CUE.from && !calm) {
          salt(rock);
          rigOf()?.shake(CUE.shake);
          cues++;
        }
      }
      if (rock >= CUE.from && !told) {
        told = true;
        ctx.events.emit('ui:notice', { text: LET_GO[ctx.input.lastDevice] });
      }
      if (phase !== 'run') return;
      const current = ctx.activities.current;
      if (!current || current.def.id !== HOP_ID || current.phase !== 'running') return;
      if (rock > reached) {
        reached = rock;
        times[rock] = current.time;
        const best = kept.splits[rock - 1];
        ctx.activities.split(SPLITS[rock], best === undefined ? undefined : current.time - best);
      }
      ctx.activities.setStatus(reached === 0 ? WORDS.ready : STATUS[reached]);
    }),
    field.onHop((rock) => {
      if (rock >= CUE.from && !calm) salt(rock);
    }),
    field.onMiss((rock) => {
      adrift = true;
      stretch = -1;
      readout.say = SAY_MISS[rock];
      // One soft falling figure.
      const audio = audioOf();
      audio?.tone(9, { voice: 'pad', volume: 0.3, duration: 0.9 });
      audio?.tone(7, { voice: 'pad', volume: 0.3, duration: 1.3, delay: 0.24 });
      if (phase === 'run') ctx.activities.setStatus(DRIFT[rock]);
    }),
    field.onDrop((part) => {
      stretch = -1;
      climbing = false;
      if (part === 'leave') {
        readout.say = WORDS.sayLeaving;
        owed = 0;
      } else {
        readout.say = WORDS.sayDown;
        downFor = DOWN_SECONDS;
      }
    }),
    ctx.events.on('activity:start', ({ id }) => {
      if (id !== HOP_ID) return;
      field.hold(false);
      if (phase === 'countdown') phase = 'run';
    }),
    ctx.events.on('activity:finish', (result) => {
      if (result.id !== HOP_ID) return;
      endRun();
      const gap = result.previous === null ? 0 : Math.abs(result.value - result.previous);
      news = {
        headline: result.previous === null ? 'First climb' : result.improved ? 'New best' : 'Last climb',
        value: formatResult(def, result.value),
        detail: result.previous === null || gap === 0 ? 'From the first crown to the Lookout' : result.improved ? `${formatResult(def, gap)} quicker than before` : `${formatResult(def, gap)} off your best`,
      };
      newsFor = NEWS_SECONDS;
      if (result.improved) {
        // The best climb's time at each rock: what the next climb's splits are measured against.
        kept.splits = Array.from(times.subarray(1));
        writeHop(kept);
      }
      card.facts = facts();
      boardDirty = true;
      again.offer();
    }),
    ctx.events.on('activity:cancel', ({ id, reason, restart }) => {
      if (id !== HOP_ID) return;
      endRun();
      // Not when a fresh start replaced it, nor when the rover is on its way elsewhere or the flight has it.
      if (!restart && !LEAVING.includes(reason) && !ctx.flight?.busy) again.offer();
    }),
    ctx.events.on('activity:records', () => {
      // "Clear records": the splits go with the record they belong to; the highest rock and the beacon stay.
      if (kept.splits.length > 0) {
        kept.splits = [];
        writeHop(kept);
      }
      card.facts = facts();
      boardDirty = true;
    }),
    // The reset key or a recall puts the rover back at the Commons: that climb is over.
    ctx.events.on('rover:respawn', ({ cause }) => {
      climbing = false;
      if (phase !== 'idle' && ctx.activities.current?.def.id === HOP_ID) ctx.activities.cancel(cause === 'reset' ? WORDS.reset : WORDS.recalled);
    }),
    ctx.events.on('rover:weightless', ({ active }) => {
      if (active && phase !== 'idle' && ctx.activities.current?.def.id === HOP_ID) ctx.activities.cancel(WORDS.afloat);
    }),
    ctx.events.on('world:change', () => {
      climbing = false;
      again.withdraw();
    }),
    ctx.events.on('rover:travel', () => again.withdraw()),
  ];

  /** Something of the stair threw: said once, and the frame goes on. */
  let complained = false;
  const complain = (where: string, err: unknown): void => {
    if (complained) return;
    complained = true;
    console.error(`[zemanister] ceres:hop: ${where} failed`, err);
  };

  /** The climb's own watch, once a fixed step. */
  const watch = (dt: number): void => {
    if (phase === 'idle') return;
    const current = ctx.activities.current;
    if (!current || current.def.id !== HOP_ID) {
      // Ended without telling us (should not happen: the events above cover it).
      endRun();
      return;
    }
    // The net under the flight's own cancel: nobody else has the rover from the step it is aboard or lifting off.
    if (ctx.flight?.busy) {
      ctx.activities.cancel(WORDS.aboard);
      return;
    }
    if (current.phase !== 'running') return;
    field.hold(false);
    const rover = ctx.rover;
    const p = rover.position;
    if (rover.grounded && state.on < 0 && p.y - HOP.ride - ctx.terrain.heightAt(p.x, p.z) < ON_GROUND) {
      groundFor += dt;
      if (groundFor >= GROUND) {
        ctx.activities.cancel(WORDS.ground);
        return;
      }
    } else {
      groundFor = 0;
    }
    if (current.time > LIMIT) {
      ctx.activities.cancel(WORDS.late);
      return;
    }
    if (state.on === LOOKOUT) {
      topFor += dt;
      if (topFor >= ARRIVE) ctx.activities.finish();
    } else {
      topFor = 0;
    }
  };

  /** What shows, once a frame: the readout, the marker and the pulsing lip, the mark, the puffs, the beacon's prompt, the view's rest. */
  const show = (dt: number): void => {
    const rover = ctx.rover;
    const p = rover.position;
    const free = field.free();
    const on = state.on;
    if (free && rover.grounded && on < 1) climbing = false;
    if (downFor > 0) downFor -= dt;

    listBeacon(free && on === LOOKOUT && !kept.lit);

    // The view's rest on the Lookout, also through its own hop: written on every frame it holds.
    if (free && (on === LOOKOUT || state.tether === LOOKOUT)) {
      const rig = rigOf();
      if (rig) {
        rig.setRest(REST);
        rested = true;
      }
    } else {
      unrest();
    }

    if (!free) {
      rocks.hideMarker();
      rocks.beckon(-1);
      rocks.hideMark();
      rocks.clearPuffs();
      return;
    }

    // The marker and the pulsing lip: the next rock up from the one under the wheels, or, in a flight off the stair, from
    // the one last stood on. Not in a hop from Ceres's ground under the stair, which the rocks' reach also calls the air.
    const from = on >= 0 ? on : field.inAir && !state.leaving && !ashore ? state.lastOn : -1;
    if (from < 0) {
      rocks.hideMarker();
      rocks.beckon(-1);
    } else if (from === LOOKOUT) {
      const spot = kept.lit ? rocks.spots.laneEnd : rocks.spots.cairn;
      rocks.marker(spot.x, spot.y, spot.z);
      rocks.beckon(-1);
    } else {
      rocks.marker(X[from + 1], Y[from + 1] + MARKER.over, Z[from + 1]);
      rocks.beckon(from + 1);
    }

    // The mark: where the drop comes down; the rover's own blob on a crown where there is no shadow map; where a flight over the holder's crown comes down.
    const holder = state.holder;
    if (state.leaving) {
      rocks.mark('ring', p.x, ctx.terrain.heightAt(p.x, p.z), p.z);
    } else if (on >= 0) {
      if (ctx.quality.settings.shadows) rocks.hideMark();
      else rocks.mark('disc', p.x, Y[on], p.z, rover.heading);
    } else if (field.inAir && holder >= 0 && p.y - HOP.ride > Y[holder] && (p.x - X[holder]) ** 2 + (p.z - Z[holder]) ** 2 <= ROCKS[holder].crown ** 2) {
      rocks.mark('ring', p.x, Y[holder], p.z);
    } else {
      rocks.hideMark();
    }

    // The thrust shows on the rover's side away from where it is driven, and only where there is a thrust to show: not
    // where the rocks have under half their reach (JET.from), nor over the Lookout's crown in its own hop, where the pull
    // is silent (plan.ts: pullAt, the same test) and the throttle drives nothing.
    const silent = state.own && holder === LOOKOUT && (p.x - X[LOOKOUT]) ** 2 + (p.z - Z[LOOKOUT]) ** 2 <= ROCKS[LOOKOUT].crown ** 2;
    if (state.thrust && holder >= 0 && !silent && field.reach >= JET.from) {
      aimOf(holder, p, rocks.base, AIM);
      const dx = AIM.x - p.x;
      const dy = AIM.y - p.y;
      const dz = AIM.z - p.z;
      const far = Math.max(1e-3, Math.hypot(dx, dy, dz));
      const v = rover.velocity;
      for (let n = 0; n < JET.each; n++) {
        const wide = (Math.random() - 0.5) * 0.7;
        rocks.puff('thrust', p.x - (dx / far) * JET.off + (dz / far) * wide, p.y - (dy / far) * JET.off, p.z - (dz / far) * JET.off - (dx / far) * wide, v.x - (dx / far) * JET.speed, v.y - (dy / far) * JET.speed, v.z - (dz / far) * JET.speed);
      }
    }
    // The drop's brake, under the belly, by how hard it brakes.
    if (state.leaving) {
      const v = rover.velocity;
      const share = Math.max(0, -v.y) / (calm ? DROP.calm : DROP.speed);
      owed += dt * JET.brake * Math.min(1, share * share);
      while (owed >= 1) {
        owed -= 1;
        rocks.puff('brake', p.x + (Math.random() - 0.5) * 1.1, p.y - 0.5, p.z + (Math.random() - 0.5) * 1.6, v.x, v.y - JET.speed, v.z);
      }
    }

    // The readout: outside a climb, on a rock above the first or in the air on the stair.
    if (phase !== 'idle') return;
    const flying = field.inAir && (climbing || state.leaving);
    if (!(on >= 1 || flying || downFor > 0)) return;
    const at = on >= 0 ? on : Math.max(0, state.lastOn);
    rockCell.value = OF[at];
    heightCell.value = HEIGHTS[Math.min(HEIGHTS.length - 1, Math.max(0, Math.round(p.y - HOP.ride - ctx.terrain.heightAt(p.x, p.z))))];
    if (state.leaving) readout.note = WORDS.noteBack;
    else if (on === LOOKOUT || state.own) readout.note = kept.lit ? WORDS.noteLane : WORDS.noteBeacon;
    else if (on >= 0) readout.note = WORDS.noteHop;
    else if (flying && (adrift || state.tether >= 0) && holder >= 0) readout.note = DRIFT[holder];
    else if (flying) readout.note = WORDS.noteHop;
    else readout.note = WORDS.noteDown;
    ctx.events.emit('ui:readout', readout);
  };

  const system: Hop = {
    fixedUpdate(dt) {
      try {
        field.step(dt);
        // Asked here, of the wheels the walk has just read: by the frame the rover's own step has moved on, and a landing
        // on a crown would read for that frame as wheels on something that is no crown.
        if (state.on >= 0) ashore = false;
        else if (ctx.rover.grounded && field.free()) ashore = true;
        watch(dt);
      } catch (err) {
        complain('a step', err);
      }
    },

    update(dt, elapsed) {
      try {
        props.update(dt, elapsed);
        again.update(dt);
        if (newsFor > 0) {
          newsFor -= dt;
          if (newsFor <= 0) {
            news = null;
            boardDirty = true;
          }
        }
        if (boardDirty) {
          boardDirty = false;
          showBoard();
        }
        show(dt);
      } catch (err) {
        complain('a frame', err);
      }
    },

    dispose() {
      if (phase !== 'idle' && ctx.activities.current?.def.id === HOP_ID) ctx.activities.cancel(WORDS.closed);
      endRun();
      again.withdraw();
      listBeacon(false);
      unrest();
      for (const off of offs) off();
      rocks.hideMarker();
      rocks.hideMark();
      rocks.beckon(-1);
      props.dispose();
      field.dispose();
    },

    debug: {
      start,
      get phase(): Phase {
        return phase;
      },
      get free(): boolean {
        return field.free();
      },
      get on(): number {
        return state.on;
      },
      get lastOn(): number {
        return state.lastOn;
      },
      get holder(): number {
        return state.holder;
      },
      get hop(): { from: number; to: number } | null {
        return state.hopFrom >= 0 ? { from: state.hopFrom, to: state.hopTo } : null;
      },
      get tether(): number {
        return state.tether;
      },
      get leaving(): boolean {
        return state.leaving;
      },
      get highest(): number {
        return highest;
      },
      get top(): number {
        return kept.top;
      },
      get beacon(): boolean {
        return kept.lit;
      },
      get inAir(): boolean {
        return field.inAir;
      },
      get letGo(): number {
        return field.letGo;
      },
      get reach(): number {
        return field.reach;
      },
      get weight(): number {
        return field.weight;
      },
      get pull(): { x: number; y: number; z: number } {
        const line = field.pull;
        return { x: line.x, y: line.y, z: line.z };
      },
      get thrust(): boolean {
        return state.thrust;
      },
      field: (x, y, z, vx, vy, vz, holder) => field.field(x, y, z, vx, vy, vz, holder),
      put: (i) => field.put(i),
      launch: (i, speed, offDegrees, hop, late) => field.launch(i, speed, offDegrees, hop, late),
      strand: (i, forget) => field.strand(i, forget),
      get landings(): number {
        return field.counts.landings;
      },
      get cues(): number {
        return cues;
      },
      get misses(): number {
        return field.counts.misses;
      },
      get rescues(): number {
        return field.counts.rescues;
      },
      get putBacks(): number {
        return field.counts.putBacks;
      },
      get drops(): number {
        return field.counts.drops;
      },
      get bumps(): number {
        return field.counts.bumps;
      },
      farthest: field.farthest,
      get again(): boolean {
        return againLeft > 0 && againListed;
      },
      get quiet(): boolean {
        return field.quiet;
      },
      set quiet(on: boolean) {
        field.quiet = on;
      },
      get solids(): { readonly hulls: number; readonly balls: number } {
        return field.solids;
      },
      plan: { rocks: ROCKS, hop: HOP, drop: DROP, lane: LANE, foot: FOOT, turn: TURN, base: rocks.plan.base, ground: rocks.plan.ground, tongue: rocks.plan.tongue, failures: rocks.plan.failures },
    },
  };
  return system;
}
